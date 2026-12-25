import { Router } from "express";
import type { z } from "zod";
import { can, BOOKING_TRANSITIONS, assignWorkOrderFieldInput, bookingCancelInput, campaignProgressStep, fromDay, quoteDecisionInput, rupees, todayIST, type BookingStatus } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { withTransaction } from "../lib/tx.js";
import { requireAuth, requirePermission, requireVendorRole } from "../middleware/auth.js";
import { currentVendor } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { Booking, BookingHistory, Quote, WorkOrder } from "../models/booking.js";
import { Campaign } from "../models/execution.js";
import { ProofReport } from "../models/proof-report.js";
import { CreditNote, Invoice } from "../models/finance.js";
import { Client, VendorUser } from "../models/foundation.js";
import { nextId } from "../lib/ids.js";
import { releaseBookingBlocks } from "../services/availability.js";
import { clientDecision, quoteView, renderQuotePdf, serviceLineView, type QuoteDoc } from "../services/quotes.js";
import { creditNoteAmounts, syncPayables } from "../services/finance.js";
import { cancellationPreview, closeBookingWork } from "../services/cancellation.js";
import { staffRecipients } from "../services/city-scope.js";
import { notify, recipientsForOrgs } from "../services/notifications.js";

type Item = QuoteDoc["items"][number];
export type BookingDoc = {
  _id: string; quoteId: string; leadId: string; clientId?: string | null; status: string; items: Item[]; services?: QuoteDoc["services"]; start: Date; end: Date;
  subtotal: number; serviceFee: number; gst: number; total: number; blockIds: string[]; cityIds?: string[]; cancellation?: Record<string, unknown> | null; createdAt: Date; updatedAt: Date;
};
type WorkOrderDoc = { _id: string; bookingId: string; vendorId: string; items: Item[]; instructions: string; creativeNote?: string | null; creatives?: { fileId: string; name: string; mime: string; size: number; uploadedAt: Date }[]; status: string; issuedAt: Date; acknowledgedAt?: Date | null; assignedUserId?: string | null };

const itemView = (i: Item, audience: "admin" | "client" | "vendor" | "field") => ({
  inventoryId: i.inventoryId, title: i.title, category: i.category, city: i.city, from: fromDay(i.from.getTime()), to: fromDay(i.to.getTime()), qty: i.qty,
  ...(audience !== "vendor" && audience !== "field" ? { rate: i.rate, billableUnits: i.billableUnits, media: i.media, production: i.production, installation: i.installation, lineTotal: i.lineTotal } : {}),
  ...(audience === "admin" ? { vendorId: i.vendorId, vendorCost: i.vendorCost } : {}),
});

/** Tells everyone a cancelled booking concerns, once each. Vendors and partners read neither the client's reason nor the money. */
async function tellCancelled(b: BookingDoc, reason: string, money: { fee: number; received: number; refund: number }, work: Awaited<ReturnType<typeof closeBookingWork>>) {
  const sums = `Cancellation fee: ${rupees(money.fee)}. Paid so far: ${rupees(money.received)}. Refund: ${rupees(money.refund)}.`;
  const dates = { bookingId: b._id, start: fromDay(b.start.getTime()), end: fromDay(b.end.getTime()) };
  const staff = await staffRecipients(money.refund > 0 ? ["admin", "ops", "finance"] : ["admin", "ops"], b.cityIds ?? []);
  await notify("booking.cancelled", await recipientsForOrgs([b.clientId]), { ...dates, note: sums });
  const owners = new Set(b.items.map((i) => i.vendorId));
  for (const org of new Set([...owners, ...work.stopped.map((w) => w.vendorId)])) {
    const mine = work.stopped.filter((w) => w.vendorId === org).map((w) => `${w.id} (${w.type})`);
    const note = [...(owners.has(org) ? ["Its dates are free again and its open work orders are cancelled."] : []), ...(mine.length ? [`Please stop the work on ${mine.join(", ")}: cancelled with the booking.`] : [])].join(" ");
    await notify("booking.cancelled", await recipientsForOrgs([org]), { ...dates, note });
  }
  await notify("booking.cancelled", staff, { ...dates, note: `Reason: ${reason}. ${sums}${work.begun.length ? ` Work already begun: ${work.begun.join(", ")}.` : ""}` });
}

export function bookingView(b: BookingDoc, audience: "admin" | "client") {
  return {
    bookingId: b._id, quoteId: b.quoteId, leadId: b.leadId, status: b.status, start: fromDay(b.start.getTime()), end: fromDay(b.end.getTime()),
    items: b.items.map((i) => itemView(i, audience)), services: (b.services ?? []).map((l) => serviceLineView(l, audience)), subtotal: b.subtotal, serviceFee: b.serviceFee, gst: b.gst, total: b.total,
    cancellation: b.cancellation ?? null, createdAt: b.createdAt, updatedAt: b.updatedAt,
    ...(audience === "admin" ? { clientId: b.clientId ?? null } : {}),
  };
}

/** Vendors see campaign details for their own items only — no client price, client identity or other vendors. Field users see no financial details. */
export function workOrderView(w: WorkOrderDoc, audience: "admin" | "client" | "vendor" | "field") {
  return {
    workOrderId: w._id, bookingId: w.bookingId, status: w.status, instructions: w.instructions, creativeNote: w.creativeNote ?? null,
    creatives: (w.creatives ?? []).map((c) => ({ fileId: c.fileId, name: c.name, mime: c.mime, size: c.size, uploadedAt: c.uploadedAt })),
    items: w.items.map((i) => itemView(i, audience === "client" ? "client" : audience)),
    issuedAt: w.issuedAt, acknowledgedAt: w.acknowledgedAt ?? null,
    assignedUserId: w.assignedUserId ?? null,
    ...(audience === "admin" ? { vendorId: w.vendorId } : {}),
  };
}

/** Client-facing quotes, bookings and work orders, plus cancellation (admin or owning client). */
export function dealRoutes() {
  const r = Router();

  /* ---------- Quotes (client) ---------- */
  r.get("/quotes", requirePermission("quotes.decide"), async (req, res) => {
    const items = await Quote.find({ clientId: req.user!.orgId, status: { $ne: "draft" } }).sort({ quoteNo: -1, version: -1 }).limit(200).lean<QuoteDoc[]>();
    res.json({ data: items.map((q) => quoteView(q, "client")) });
  });
  /** Client sees every non-draft version of their own quotes; Admin/Finance sees all. format=pdf returns printable PDF. Another client's ID → 404. */
  r.get("/quotes/:id", requireAuth, async (req, res) => {
    const role = req.user!.role;
    let q: QuoteDoc | null = null;
    if (can(role, "deals.read") || role === "finance") {
      q = await Quote.findById(String(req.params.id)).lean<QuoteDoc>();
    } else if (role === "client") {
      q = await Quote.findOne({ _id: String(req.params.id), clientId: req.user!.orgId, status: { $ne: "draft" } }).lean<QuoteDoc>();
    }
    if (!q) throw notFound("Quote not found");

    if (req.query.format === "pdf") {
      await audit(req, { action: "quote.export.pdf", entity: "quote", entityId: q._id });
      const client = q.clientId ? await Client.findById(q.clientId).lean() : null;
      const pdf = await renderQuotePdf(q, client);
      res.setHeader("Content-Disposition", `inline; filename="quote-${q._id}.pdf"`);
      return res.type("application/pdf").send(pdf);
    }

    const versions = await Quote.find({ quoteNo: q.quoteNo, ...(role === "client" ? { status: { $ne: "draft" } } : {}) }).sort({ version: 1 }).select("_id version status validUntil total").lean();
    res.json({ data: { ...quoteView(q, can(role, "deals.read") ? "admin" : "client"), versions: versions.map((v) => ({ quoteId: v._id, version: v.version, status: v.status, total: v.total })) } });
  });
  r.post("/quotes/:id/decision", requirePermission("quotes.decide"), validateBody(quoteDecisionInput), async (req, res) => {
    const { decision, comment } = req.body as z.infer<typeof quoteDecisionInput>;
    // Company name is asked at the first point it is needed: the invoice that follows an approved quote.
    if (decision === "approve" && req.user!.role === "client") {
      const c = await Client.findById(req.user!.orgId).select("companyName").lean();
      if (!c?.companyName) throw badRequest("Add your company name for the invoice first", { field: "companyName" });
    }
    res.json({ data: quoteView(await clientDecision(req, String(req.params.id), decision, comment), "client") });
  });

  /* ---------- Bookings ---------- */
  r.get("/bookings", requireAuth, async (req, res) => {
    if (req.user!.role !== "client") throw forbidden();
    const items = await Booking.find({ clientId: req.user!.orgId }).sort({ createdAt: -1 }).lean<BookingDoc[]>();
    const campaigns = await Campaign.find({ bookingId: { $in: items.map((b) => b._id) } }).select("_id bookingId finalVerification.status").lean();
    const cmpMap = new Map(campaigns.map((c) => [c.bookingId, c]));
    const complete = new Set(
      await ProofReport.distinct("campaignId", { campaignId: { $in: campaigns.map((c) => c._id) }, completeness: "COMPLETE" }),
    );
    res.json({
      data: items.map((b) => {
        const c = cmpMap.get(b._id);
        const finalVerified = !!c && (c.finalVerification?.status ?? "pending") !== "pending";
        const progressStep = campaignProgressStep({ bookingStatus: b.status, finalVerified, reportComplete: !!c && complete.has(c._id) });
        return { ...bookingView(b, "client"), campaignId: c?._id ?? null, progressStep };
      }),
    });
  });
  /** Status and timeline, role-scoped: Admin all, client own; anyone else 404. */
  r.get("/bookings/:id", requireAuth, async (req, res) => {
    const b = await Booking.findById(String(req.params.id)).lean<BookingDoc>();
    const role = req.user!.role;
    if (!b || !(can(role, "deals.read") || (role === "client" && b.clientId === req.user!.orgId))) throw notFound("Booking not found");
    const [history, wos] = await Promise.all([BookingHistory.find({ bookingId: b._id }).sort({ at: 1 }).lean(), WorkOrder.find({ bookingId: b._id }).lean<WorkOrderDoc[]>()]);
    const audience = can(role, "deals.read") ? "admin" : "client";
    res.json({ data: { ...bookingView(b, audience), history: history.map(({ _id, ...h }) => h), workOrders: wos.map((w) => workOrderView(w, audience)) } });
  });

  /** D16: what cancelling today would cost — the stage reached, the fee and its basis. Staff who read deals, or the owning client. */
  r.get("/bookings/:id/cancellation", requireAuth, async (req, res) => {
    const b = await Booking.findById(String(req.params.id)).lean<BookingDoc>();
    const role = req.user!.role;
    if (!b || !(can(role, "deals.read") || (role === "client" && b.clientId === req.user!.orgId))) throw notFound("Booking not found");
    if (!BOOKING_TRANSITIONS[b.status as BookingStatus].includes("cancelled")) throw new AppError(409, "INVALID_TRANSITION", `A ${b.status} booking can't be cancelled`);
    res.json({ data: await cancellationPreview(b) });
  });

  /** Cancellation with the system fee (D16: by stage once the CA has signed every stage %, by days before start until then); dates are released and all open work is closed. */
  r.post("/bookings/:id/cancel", requireAuth, validateBody(bookingCancelInput), async (req, res) => {
    const { reason } = req.body as z.infer<typeof bookingCancelInput>;
    const b = await Booking.findById(String(req.params.id)).lean<BookingDoc>();
    const role = req.user!.role;
    if (!b || !(role === "admin" || (role === "client" && b.clientId === req.user!.orgId))) throw notFound("Booking not found");
    if (!BOOKING_TRANSITIONS[b.status as BookingStatus].includes("cancelled")) throw new AppError(409, "INVALID_TRANSITION", `A ${b.status} booking can't be cancelled`);
    const today = todayIST();
    const { out, money, work } = await withTransaction(async (session) => {
      const p = await cancellationPreview(b, session, today);
      const c = { daysBefore: p.daysBefore, feePct: p.feePct, fee: p.fee, refundable: p.refundable, rule: p.rule, stage: p.stage, basis: p.basis };
      const cancellation = { at: new Date(), by: req.user!.userId, reason, ...c };
      await releaseBookingBlocks(req, b._id, `Booking cancelled: ${reason}`, session);
      const after = await Booking.findOneAndUpdate({ _id: b._id, status: b.status as BookingStatus }, { $set: { status: "cancelled", cancellation } }, { returnDocument: "after", session }).lean<BookingDoc>();
      if (!after) throw new AppError(409, "CONFLICT", "Booking changed while cancelling; refresh and try again");
      const work = await closeBookingWork(req, b._id, reason, session);
      await BookingHistory.create([{ bookingId: b._id, fromStatus: b.status, toStatus: "cancelled", changedBy: req.user!.userId, reason: `${reason} — ${c.rule}` }], { session });

      const inv = await Invoice.findOne({ bookingId: b._id }).session(session);
      if (inv) {
        const crnId = await nextId("CRN");
        await CreditNote.create(
          [
            {
              _id: crnId,
              invoiceId: inv._id,
              bookingId: b._id,
              clientId: b.clientId ?? null,
              supplier: inv.supplier ?? null,
              originalAmount: inv.total,
              ...creditNoteAmounts(inv, c),
              reason: `${reason} (${c.rule})`,
              ruleApplied: c.rule,
              issuedAt: new Date(),
              issuedBy: req.user!.userId,
            },
          ],
          { session },
        );
        await Invoice.updateOne({ _id: inv._id }, { $set: { status: "cancelled" } }, { session });
        await audit(req, { action: "credit_note.issue", entity: "credit_note", entityId: crnId, after: { invoiceId: inv._id, refundAmount: c.refundable, fee: c.fee } }, session);
      }

      await audit(req, { action: "booking.cancel", entity: "booking", entityId: b._id, before: { status: b.status }, after: { status: "cancelled", ...c }, reason }, session);
      return { out: after, money: { fee: p.fee, received: p.received, refund: p.refund }, work };
    });
    await syncPayables(b._id);
    await tellCancelled(b, reason, money, work);
    res.json({ data: bookingView(out, role === "admin" ? "admin" : "client") });
  });

  /* ---------- Work orders ---------- */
  /** Assigned vendor, Admin, or the booking's client (view). Everyone else 404. */
  r.get("/work-orders/:id", requireAuth, async (req, res) => {
    const w = await WorkOrder.findById(String(req.params.id)).lean<WorkOrderDoc>();
    const u = req.user!;
    if (!w) throw notFound("Work order not found");
    if (can(u.role, "deals.read")) return res.json({ data: workOrderView(w, "admin") });
    if (u.role === "vendor" && u.orgId === w.vendorId) {
      if (u.vendorRole === "field") {
        if (w.assignedUserId !== u.userId) throw notFound("Work order not found");
        return res.json({ data: workOrderView(w, "field") });
      }
      return res.json({ data: workOrderView(w, "vendor") });
    }
    if (u.role === "client" && (await Booking.exists({ _id: w.bookingId, clientId: u.orgId }))) return res.json({ data: workOrderView(w, "client") });
    throw notFound("Work order not found");
  });

  r.post("/work-orders/:id/acknowledge", requirePermission("availability.respond"), async (req, res) => {
    const v = await currentVendor(req);
    const w = await WorkOrder.findOneAndUpdate(
      { _id: String(req.params.id), vendorId: v._id, acknowledgedAt: null, status: "scheduled" },
      { $set: { acknowledgedAt: new Date(), acknowledgedBy: req.user!.userId } },
      { returnDocument: "after" },
    ).lean<WorkOrderDoc>();
    if (!w) throw notFound("Open work order not found");
    await audit(req, { action: "workorder.acknowledge", entity: "work_order", entityId: w._id, after: { acknowledgedAt: w.acknowledgedAt } });
    res.json({ data: workOrderView(w, "vendor") });
  });

  return r;
}

/** GET /vendors/me/work-orders — assigned work orders only. */
export function vendorWorkOrderRoutes() {
  const r = Router();
  r.get("/", requirePermission("workorders.read"), async (req, res) => {
    const v = await currentVendor(req);
    const u = req.user!;
    const filter: Record<string, unknown> = { vendorId: v._id };
    if (u.vendorRole === "field") {
      filter.assignedUserId = u.userId;
    }
    const items = await WorkOrder.find(filter).sort({ issuedAt: -1 }).limit(200).lean<WorkOrderDoc[]>();
    res.json({ data: items.map((w) => workOrderView(w, u.vendorRole === "field" ? "field" : "vendor")) });
  });

  r.patch("/:id/assign", requirePermission("workorders.execute"), requireVendorRole("owner", "manager"), validateBody(assignWorkOrderFieldInput), async (req, res) => {
    const v = await currentVendor(req);
    const { assignedUserId } = req.body;
    if (assignedUserId) {
      const staff = await VendorUser.findOne({ vendorId: v._id, userId: assignedUserId, status: "active" });
      if (!staff || staff.role !== "field") {
        throw badRequest("Assigned user must be an active field staff member of your organisation");
      }
    }
    const w = await WorkOrder.findOneAndUpdate(
      { _id: String(req.params.id), vendorId: v._id },
      { $set: { assignedUserId: assignedUserId || null } },
      { returnDocument: "after" },
    ).lean<WorkOrderDoc>();
    if (!w) throw notFound("Work order not found");
    await audit(req, {
      action: "workorder.assign",
      entity: "work_order",
      entityId: w._id,
      after: { assignedUserId: w.assignedUserId },
    });
    res.json({ data: workOrderView(w, "vendor") });
  });

  return r;
}
