import type { Request } from "express";
import { csvSafe } from "../lib/csv.js";
import {
  DOC_MIME, INVOICE_DUE_DAYS, MAX_DOC_BYTES, PAYMENT_DIRECTION_LABEL, SWO_CATEGORY, dayIST, fromDay, gstParts, gstWithin, isBookingDone, payableFor, placeOfSupplyLabel, platformRows, refundDue,
  rupees, splitGst, stateName, timeIST, toDay, todayIST,
  type CompanyDetails, type PaymentDirection, type PayableStatus, type Reconciliation,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { renderPdf, pdfMoney, type PdfBlock } from "../lib/pdf.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { Booking } from "../models/booking.js";
import { Proof } from "../models/execution.js";
import { Invoice, Payment, PaymentHistory, VendorPayable } from "../models/finance.js";
import { Client, User, Vendor } from "../models/foundation.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { VendorBank } from "../models/vendor-kyc.js";
import { notify } from "./notifications.js";
import { getSetting } from "./settings.js";

type ServiceLine = { category: string; partnerVendorId: string; inventoryId?: string | null; cost: number };
type BookingDoc = { _id: string; clientId?: string | null; status: string; items: { inventoryId: string; title: string; vendorId: string; lineTotal: number; vendorCost: number; from: Date; to: Date }[]; services?: ServiceLine[]; subtotal: number; serviceFee: number; gst: number; total: number; end: Date; cancellation?: { fee: number; feePct: number; refundable: number; rule: string } | null };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function loadBooking(id: string) {
  const b = await Booking.findById(id).lean<BookingDoc>();
  if (!b) throw notFound("Booking not found");
  return b;
}

/* ---------- Invoices ---------- */
export async function createInvoice(cfg: Pick<Config, "NODE_ENV">, req: Request, bookingId: string, advancePct: number, dueDate?: string) {
  const b = await loadBooking(bookingId);
  if (!["confirmed", "live", "completed", "closed"].includes(b.status)) throw new AppError(409, "CONFLICT", `Invoices are raised for confirmed bookings (this one is ${b.status})`);
  if (await Invoice.exists({ bookingId })) throw new AppError(409, "CONFLICT", "This booking already has an invoice");
  const supplier = await getSetting("company.details");
  if (!supplier && cfg.NODE_ENV === "production") {
    throw new AppError(409, "COMPANY_DETAILS_MISSING", "An invoice needs the company's GSTIN and bank account. An Admin enters them in Admin → System → Company details; a second Admin approves.");
  }
  const client = b.clientId ? await Client.findById(b.clientId).lean() : null;
  const { place, isInterState, cgst, sgst, igst } = splitGst(b.gst, supplier?.address.stateCode ?? null, { gstin: client?.gstin, state: client?.billingAddress?.state });

  const due = dueDate ?? fromDay(toDay(todayIST()) + INVOICE_DUE_DAYS * 86_400_000);
  if (toDay(due) < toDay(todayIST())) throw badRequest("Due date can't be in the past");
  const id = await nextId("TXI");
  const inv = await Invoice.create({
    _id: id, bookingId, clientId: b.clientId ?? null,
    billTo: { companyName: client?.companyName ?? null, gstin: client?.gstin ?? null, address: client?.billingAddress ?? null },
    supplier,
    lines: [...b.items.map((i) => ({ description: `${i.title} (${fromDay(i.from.getTime())} – ${fromDay(i.to.getTime())})`, inventoryId: i.inventoryId, amount: i.lineTotal })), { description: "Platform / service fee", inventoryId: null, amount: b.serviceFee }],
    subtotal: b.subtotal, serviceFee: b.serviceFee,
    cgst, sgst, igst, gst: b.gst,
    sacCode: "998361",
    placeOfSupply: place ? placeOfSupplyLabel(place) : null,
    isInterState,
    total: b.total,
    advancePct, advanceAmount: Math.round((b.total * advancePct) / 100), dueDate: new Date(toDay(due)), issuedBy: req.user!.userId,
  });
  await audit(req, { action: "invoice.issue", entity: "invoice", entityId: id, after: { bookingId, total: b.total, advancePct, supplierGstin: supplier?.gstin ?? null, isInterState, igst, cgst, sgst } });
  return inv.toObject();
}

async function refreshInvoice(bookingId: string) {
  const inv = await Invoice.findOne({ bookingId }).lean();
  if (!inv) return;
  const received = sum((await Payment.find({ bookingId, direction: "client_receipt", status: "verified" }).lean()).map((p) => p.amount));
  const status = received >= inv.total ? "paid" : received > 0 ? "partially_paid" : "issued";
  if (inv.status !== "cancelled" && inv.status !== status) await Invoice.updateOne({ _id: inv._id }, { $set: { status } });
}

/* ---------- Vendor payables ---------- */
/**
 * Keeps one payable per vendor per booking in step with the booking:
 * pending until execution is evidenced (a verified proof) → due; paid / partially paid from verified payouts;
 * cancelled bookings cancel unpaid payables.
 */
export async function syncPayables(bookingId: string) {
  const b = await Booking.findById(bookingId).lean<BookingDoc>();
  if (!b) return;
  const vendorIds = [...new Set(b.items.map((i) => i.vendorId))];
  const vendors = await Vendor.find({ _id: { $in: vendorIds } }).select("_id gstin").lean();
  for (const vendorId of vendorIds) {
    const p = payableFor(sum(b.items.filter((i) => i.vendorId === vendorId).map((i) => i.vendorCost)), !!vendors.find((v) => v._id === vendorId)?.gstin);
    const paid = sum((await Payment.find({ bookingId, vendorId, direction: "vendor_payout", status: "verified" }).lean()).map((x) => x.amount));
    const evidenced = isBookingDone(b.status) || !!(await Proof.exists({ bookingId, vendorId, status: "verified" }));
    let status: PayableStatus = paid >= p.total ? "paid" : paid > 0 ? "partially_paid" : evidenced ? "due" : "pending";
    if (b.status === "cancelled" && paid === 0) status = "cancelled";
    await VendorPayable.updateOne(
      { bookingId, vendorId },
      { $set: { base: p.base, gst: p.gst, amount: p.total, paid, status }, $setOnInsert: { dueDate: new Date(b.end.getTime() + 15 * 86_400_000) } },
      { upsert: true },
    );
  }
}

/* ---------- Payments (maker) ---------- */
export const referenceKeyOf = (ref: string) => ref.toUpperCase().replace(/[^A-Z0-9]/g, "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** T-048: a reference already used by a live (unverified or verified) payment in the same direction is refused. */
async function assertReferenceFree(direction: string, reference: string, exceptId?: string) {
  const key = referenceKeyOf(reference);
  if (!key) throw badRequest("Enter the UTR / cheque / transaction reference");
  const dup = await Payment.findOne({
    direction: direction as never,
    status: { $in: ["unverified", "verified"] },
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
    // Rows saved before referenceKey existed are matched on the raw reference.
    $or: [{ referenceKey: key }, { referenceKey: null, reference: new RegExp(`^\\s*${escapeRe(reference.trim())}\\s*$`, "i") }],
  }).select("_id").lean();
  if (dup) throw new AppError(409, "DUPLICATE_REFERENCE", `Reference ${reference.trim()} is already recorded on ${dup._id}`);
}

/**
 * Test report 14 Dec: a payout could be recorded while the client had paid only the advance and the vendor's
 * bank was unverified. Money only goes out against money already in (verified receipts less verified refunds),
 * and only to a bank account Finance has verified.
 */
export async function payoutGuard(bookingId: string, vendorId: string) {
  const [bank, rows] = await Promise.all([
    VendorBank.findOne({ vendorId }).select("verifiedAt").lean(),
    Payment.find({ bookingId, status: { $in: ["unverified", "verified"] } }).select("direction status amount vendorId").lean(),
  ]);
  const total = (f: (p: (typeof rows)[number]) => boolean) => sum(rows.filter(f).map((p) => p.amount));
  const netReceived = total((p) => p.direction === "client_receipt" && p.status === "verified") - total((p) => p.direction === "refund" && p.status === "verified");
  const payoutsRecorded = total((p) => p.direction === "vendor_payout");
  const room = Math.max(0, round2(netReceived - payoutsRecorded));
  const waiting = total((p) => p.direction === "vendor_payout" && p.status === "unverified" && p.vendorId === vendorId);
  const bankVerified = !!bank?.verifiedAt;
  const blockers = [
    ...(bank ? (bankVerified ? [] : ["Vendor's bank account is not verified"]) : ["Vendor has no bank account on file"]),
    ...(room > 0 ? [] : [waiting > 0 ? `A payout of ${rupees(waiting)} waits for verification` : "Client payments received don't cover a payout yet"]),
  ];
  return { bankVerified, netReceived, payoutsRecorded, room, waiting, blockers };
}

type Meta = { bookingId: string; amount: number; mode: string; reference: string; paidOn: string; note?: string | undefined; vendorId?: string | undefined; reason?: string | undefined };

/** Records a payment as Unverified. A proof file (UTR screenshot / receipt / bank advice) is mandatory. */
export async function recordPayment(cfg: Config, req: Request, direction: PaymentDirection, meta: Meta, file: Express.Multer.File | undefined) {
  if (!file) throw badRequest("Attach the payment proof (UTR screenshot, receipt or bank advice)", { fieldErrors: { file: ["Payment proof is required"] } });
  if (toDay(meta.paidOn) > toDay(todayIST())) throw badRequest("Payment date can't be in the future");
  const b = await loadBooking(meta.bookingId);
  const pending = async (filter: Record<string, unknown>) => sum((await Payment.find({ bookingId: b._id, direction, status: { $in: ["unverified", "verified"] }, ...filter }).lean()).map((p) => p.amount));
  let invoiceId: string | null = null;
  let ruleApplied: string | null = null;

  if (direction === "client_receipt") {
    const inv = await Invoice.findOne({ bookingId: b._id }).lean();
    if (!inv) throw new AppError(409, "CONFLICT", "Raise the invoice before recording client payments");
    invoiceId = inv._id;
    const outstanding = inv.total - (await pending({}));
    if (meta.amount > outstanding + 0.5) throw new AppError(409, "CONFLICT", `Amount is more than the outstanding ${rupees(Math.round(outstanding))} (including entries waiting for verification)`);
  } else if (direction === "vendor_payout") {
    await syncPayables(b._id);
    const pay = await VendorPayable.findOne({ bookingId: b._id, vendorId: meta.vendorId }).lean();
    if (!pay) throw notFound("No payable for this vendor on this booking");
    if (pay.status === "pending" || pay.status === "cancelled") throw new AppError(409, "CONFLICT", pay.status === "pending" ? "The payable isn't due yet — it becomes due once proof of display is verified" : "This payable was cancelled");
    const left = pay.amount - (await pending({ vendorId: meta.vendorId }));
    if (meta.amount > left + 0.5) throw new AppError(409, "CONFLICT", `Amount is more than the ${rupees(Math.round(left))} still payable`);
    const guard = await payoutGuard(b._id, meta.vendorId!);
    if (!guard.bankVerified) throw new AppError(409, "CONFLICT", "Verify the vendor's bank account before recording a payout");
    if (meta.amount > guard.room + 0.5) throw new AppError(409, "CONFLICT", `The client has paid ${rupees(Math.round(guard.netReceived))} (verified) on this booking and ${rupees(Math.round(guard.payoutsRecorded))} is already paid out; at most ${rupees(Math.round(guard.room))} can go to vendors now`);
  } else {
    if (b.status !== "cancelled" || !b.cancellation) throw new AppError(409, "CONFLICT", "Refunds are recorded against a cancelled booking");
    const received = sum((await Payment.find({ bookingId: b._id, direction: "client_receipt", status: "verified" }).lean()).map((p) => p.amount));
    const owed = refundDue(b.cancellation, received) - (await pending({}));
    if (meta.amount > owed + 0.5) throw new AppError(409, "CONFLICT", `At most ${rupees(Math.max(0, Math.round(owed)))} can be refunded: the client's verified payments (${rupees(Math.round(received))}) less the cancellation fee (${rupees(Math.round(b.cancellation.fee))}) and refunds already recorded`);
    ruleApplied = `${b.cancellation.rule} (fee ${b.cancellation.feePct}%)`;
  }

  await assertReferenceFree(direction, meta.reference);
  const stored = await saveUpload(cfg, file.buffer, { kind: "payment_proof", allowed: DOC_MIME, maxBytes: MAX_DOC_BYTES, encryptAtRest: true, ownerUserId: req.user!.userId, ...(meta.vendorId ? { vendorId: meta.vendorId } : {}), originalName: file.originalname });
  const id = await nextId("PAY");
  const p = await Payment.create({
    _id: id, direction, bookingId: b._id, invoiceId, clientId: b.clientId ?? null, vendorId: direction === "vendor_payout" ? meta.vendorId : null,
    amount: round2(meta.amount), mode: meta.mode as never, reference: meta.reference, referenceKey: referenceKeyOf(meta.reference), paidOn: new Date(toDay(meta.paidOn)), proofFileId: stored._id,
    note: meta.note ?? null, reason: meta.reason ?? null, ruleApplied, recordedBy: req.user!.userId, recordedByRole: req.user!.role,
  });
  await audit(req, { action: `payment.record.${direction}`, entity: "payment", entityId: id, after: { bookingId: b._id, amount: p.amount, mode: p.mode, reference: p.reference, status: "unverified" } });
  return p.toObject();
}

/** Edits are allowed only before verification; every changed field is written to payment history. */
export async function editPayment(req: Request, id: string, patch: { amount?: number | undefined; mode?: string | undefined; reference?: string | undefined; paidOn?: string | undefined; note?: string | undefined; reason: string }) {
  const p = await Payment.findById(id).lean();
  if (!p) throw notFound("Payment not found");
  if (p.status !== "unverified") throw new AppError(409, "CONFLICT", `A ${p.status} payment can't be edited`);
  const next: Record<string, unknown> = {};
  if (patch.amount !== undefined) next.amount = round2(patch.amount);
  if (patch.mode) next.mode = patch.mode;
  if (patch.reference && patch.reference !== p.reference) {
    await assertReferenceFree(p.direction, patch.reference, id);
    next.reference = patch.reference;
  }
  if (patch.paidOn) next.paidOn = new Date(toDay(patch.paidOn));
  if (patch.note !== undefined) next.note = patch.note;
  const changes = Object.entries(next).filter(([k, v]) => JSON.stringify((p as Record<string, unknown>)[k] ?? null) !== JSON.stringify(v ?? null));
  if (!changes.length) return p;
  const after = await Payment.findOneAndUpdate({ _id: id, status: "unverified" }, { $set: { ...next, ...(next.reference ? { referenceKey: referenceKeyOf(String(next.reference)) } : {}) } }, { returnDocument: "after" }).lean();
  await PaymentHistory.insertMany(changes.map(([field, v]) => ({ paymentId: id, field, old: (p as Record<string, unknown>)[field] ?? null, new: v, changedBy: req.user!.userId, reason: patch.reason })));
  await audit(req, { action: "payment.edit", entity: "payment", entityId: id, before: Object.fromEntries(changes.map(([k]) => [k, (p as Record<string, unknown>)[k] ?? null])), after: Object.fromEntries(changes), reason: patch.reason });
  return after!;
}

/** Checker: Finance only, and never the person who recorded the payment. */
export async function decidePayment(req: Request, id: string, decision: "verify" | "reject", reason?: string) {
  const p = await Payment.findById(id).lean();
  if (!p) throw notFound("Payment not found");
  if (req.user!.role !== "finance") throw forbidden("Only Finance / Audit can verify payments");
  if (p.recordedBy === req.user!.userId) throw new AppError(403, "FORBIDDEN", "Maker-checker: you recorded this payment, so a different Finance user must verify it");
  if (p.status !== "unverified") throw new AppError(409, "INVALID_TRANSITION", `This payment is already ${p.status}`);
  const status = decision === "verify" ? "verified" : "rejected";
  await withTransaction(async (session) => {
    const r = await Payment.updateOne({ _id: id, status: "unverified" }, { $set: { status, verifiedBy: req.user!.userId, decidedAt: new Date(), rejectReason: decision === "reject" ? reason : null } }, { session });
    if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "Payment changed meanwhile; refresh and try again");
    await PaymentHistory.create([{ paymentId: id, field: "status", old: "unverified", new: status, changedBy: req.user!.userId, reason: reason ?? null }], { session });
    await audit(req, { action: `payment.${decision}`, entity: "payment", entityId: id, before: { status: "unverified" }, after: { status, amount: p.amount, direction: p.direction }, reason: reason ?? null }, session);
  });
  await refreshInvoice(p.bookingId);
  await syncPayables(p.bookingId);
  if (decision === "verify") {
    const targetOrgId = p.direction === "client_receipt" ? p.clientId : p.vendorId;
    if (targetOrgId) {
      const user = await User.findOne({ orgId: targetOrgId }).select("_id email mobile").lean();
      if (user) {
        await notify("payment.verified", [{ userId: user._id, email: user.email, mobile: user.mobile }], {
          paymentId: id,
          amount: p.amount,
        });
      }
    }
  }
  return { paymentId: id, status };
}

export function paymentView(p: { _id: string; direction: string; bookingId: string; invoiceId?: string | null; vendorId?: string | null; amount: number; mode: string; reference: string; paidOn: Date; note?: string | null; ruleApplied?: string | null; reason?: string | null; status: string; recordedBy: string; recordedByRole: string; verifiedBy?: string | null; decidedAt?: Date | null; rejectReason?: string | null; createdAt?: Date }, audience: "finance" | "client" | "vendor" | "admin") {
  const base = { paymentId: p._id, direction: p.direction, label: PAYMENT_DIRECTION_LABEL[p.direction as PaymentDirection], bookingId: p.bookingId, amount: p.amount, paidOn: fromDay(p.paidOn.getTime()), status: p.status, decidedAt: p.decidedAt ?? null };
  if (audience === "admin") return base; // Admin sees status only
  if (audience === "client" || audience === "vendor") return { ...base, mode: p.mode, reference: p.reference, invoiceId: p.invoiceId ?? null };
  return { ...base, invoiceId: p.invoiceId ?? null, vendorId: p.vendorId ?? null, mode: p.mode, reference: p.reference, note: p.note ?? null, ruleApplied: p.ruleApplied ?? null, reason: p.reason ?? null, recordedBy: p.recordedBy, recordedByRole: p.recordedByRole, verifiedBy: p.verifiedBy ?? null, rejectReason: p.rejectReason ?? null, createdAt: p.createdAt ?? null };
}

/* ---------- Reconciliation ---------- */
export type PricedBooking = Pick<BookingDoc, "status" | "subtotal" | "serviceFee" | "gst" | "total"> & { items: { vendorCost: number }[]; services?: { cost: number }[] | null; cancellation?: { fee?: number | null } | null };
/**
 * What a booking is worth to OOHRENA. After a cancellation the client owes the cancellation fee and nothing else; it is a
 * share of the total with GST (D16), so its GST is inside it, and there is no commission or service fee.
 */
export function bookingIncome(b: PricedBooking) {
  if (b.status === "cancelled") {
    const value = Math.min(b.cancellation?.fee ?? 0, b.total);
    const gst = gstWithin(value);
    return { value, gst, commission: 0, serviceFee: 0, cancellationFee: value - gst };
  }
  // P-5 partner service lines cost OOHRENA their procurement price.
  const cost = Math.round(sum(b.items.map((i) => i.vendorCost))) + sum((b.services ?? []).map((l) => l.cost));
  return { value: b.total, gst: b.gst, commission: b.subtotal - cost, serviceFee: b.serviceFee, cancellationFee: 0 };
}

/**
 * What cancelled bookings still cost OOHRENA, by booking: the media owners' payables that stay, and the service lines whose
 * partner had finished the work. Artwork is not a priced line, so a finished design order counts for none.
 */
export async function cancelledWorkCosts(bookings: Pick<BookingDoc, "_id" | "status" | "services">[]) {
  const cancelled = bookings.filter((b) => b.status === "cancelled");
  const on = { bookingId: { $in: cancelled.map((b) => b._id) } };
  const [owed, done] = cancelled.length
    ? await Promise.all([
        VendorPayable.find({ ...on, status: { $ne: "cancelled" } }).select("bookingId base").lean(),
        ServiceWorkOrder.find({ ...on, status: "completed", type: { $ne: "design" } }).select("bookingId type vendorId inventoryIds").lean(),
      ])
    : [[], []];
  const finished = (l: ServiceLine, bookingId: string) => done.some((w) => w.bookingId === bookingId && SWO_CATEGORY[w.type] === l.category && w.vendorId === l.partnerVendorId && (!l.inventoryId || w.inventoryIds.includes(l.inventoryId)));
  const cost = (b: (typeof cancelled)[number]) => sum(owed.filter((p) => p.bookingId === b._id).map((p) => p.base)) + sum((b.services ?? []).filter((l) => finished(l, b._id)).map((l) => l.cost));
  return new Map(cancelled.map((b) => [b._id, cost(b)]));
}

export async function reconcile(bookingId: string): Promise<Reconciliation> {
  const b = await loadBooking(bookingId);
  await syncPayables(bookingId);
  const [inv, payments, payables] = await Promise.all([Invoice.findOne({ bookingId }).lean(), Payment.find({ bookingId, status: "verified" }).lean(), VendorPayable.find({ bookingId }).lean()]);
  const by = (d: string) => sum(payments.filter((p) => p.direction === d).map((p) => p.amount));
  const received = by("client_receipt");
  const refunded = by("refund");
  const cancelled = b.status === "cancelled";
  const income = bookingIncome(b);
  const billed = cancelled ? income.value : (inv?.total ?? 0);
  const vendorCost = sum(b.items.map((i) => i.vendorCost));
  const owed = payables.filter((p) => p.status !== "cancelled");
  const workCost = (await cancelledWorkCosts([b])).get(b._id) ?? 0;
  const inputGst = sum(owed.map((p) => p.gst));
  const outputGst = cancelled ? income.gst : (inv?.gst ?? 0);
  const vendors = payables.map((p) => ({ vendorId: p.vendorId, payable: p.amount, payableGst: p.gst, paid: p.paid, balance: p.amount - p.paid, status: p.status as PayableStatus, payoutBlockers: [] as string[], payoutNow: 0 }));
  for (const v of vendors) {
    if (v.balance <= 0 || (v.status !== "due" && v.status !== "partially_paid")) continue;
    const guard = await payoutGuard(bookingId, v.vendorId);
    const left = round2(v.balance - guard.waiting);
    v.payoutBlockers = guard.blockers.length || left > 0 ? guard.blockers : [`A payout of ${rupees(guard.waiting)} waits for verification`];
    v.payoutNow = v.payoutBlockers.length ? 0 : Math.min(left, guard.room);
  }
  const banks = await VendorBank.find({ vendorId: { $in: vendors.map((v) => v.vendorId) } }).select("vendorId verifiedAt updatedAt").lean<{ vendorId: string; verifiedAt?: Date | null; updatedAt?: Date }[]>();
  const verifiedBanks = new Set(banks.filter((x) => x.verifiedAt).map((x) => x.vendorId));
  // A vendor who changes bank after being paid waits for Finance again; the payout already made was still right.
  const lastPayout = (vendorId: string) => Math.max(0, ...payments.filter((p) => p.direction === "vendor_payout" && p.vendorId === vendorId).map((p) => p.decidedAt?.getTime() ?? 0));
  const changedSince = new Set(banks.filter((x) => !x.verifiedAt && x.updatedAt && lastPayout(x.vendorId) > 0 && x.updatedAt.getTime() > lastPayout(x.vendorId)).map((x) => x.vendorId));
  const checks = [
    { name: "Invoice total equals booking total", ok: !inv || inv.total === b.total, detail: inv ? `invoice ${inv.total} vs booking ${b.total}` : "No invoice yet" },
    { name: "Subtotal + fee + GST equals total", ok: b.subtotal + b.serviceFee + b.gst === b.total, detail: `${b.subtotal} + ${b.serviceFee} + ${b.gst} = ${b.total}` },
    { name: "Client not over-collected", ok: received - refunded <= Math.max(billed, inv?.total ?? 0) + 1, detail: `net received ${received - refunded} vs billable ${billed}` },
    { name: "Refunds within the cancellation rule", ok: refunded <= (b.cancellation ? refundDue(b.cancellation, received) : 0) + 1, detail: `refunded ${refunded} of ${b.cancellation ? refundDue(b.cancellation, received) : 0}` },
    { name: "No vendor overpaid", ok: vendors.every((v) => v.paid <= v.payable + 1), detail: vendors.map((v) => `${v.vendorId}: ${v.paid}/${v.payable}`).join(", ") || "No payables" },
    { name: "Vendor payouts covered by client receipts", ok: sum(vendors.map((v) => v.paid)) <= received - refunded + 1, detail: `paid out ${sum(vendors.map((v) => v.paid))} vs net received ${received - refunded}` },
    {
      name: "Vendor bank verified before payout", ok: vendors.every((v) => v.paid <= 0 || verifiedBanks.has(v.vendorId) || changedSince.has(v.vendorId)),
      // Live test 17 Dec (F3): "ok" with "not verified" beside it read as a contradiction; say no payout was made yet.
      detail: vendors.map((v) => `${v.vendorId}: ${verifiedBanks.has(v.vendorId) ? "verified" : changedSince.has(v.vendorId) ? "changed after the last payout, waits for Finance" : v.paid > 0 ? "NOT verified" : "not verified (no payout yet)"}`).join(", ") || "No payables",
    },
    { name: "Vendor payables match vendor cost", ok: sum(payables.map((p) => p.base)) === Math.round(vendorCost), detail: `${sum(payables.map((p) => p.base))} vs ${Math.round(vendorCost)}` },
  ];
  const advanceDue = inv?.advanceAmount ?? 0;
  return {
    bookingId, status: b.status, currency: "INR",
    client: { billed, billedGst: outputGst, received, refunded, balanceDue: billed - (received - refunded), advanceDue, advanceReceived: received >= advanceDue && advanceDue > 0 },
    vendors,
    platform: {
      commission: income.commission, serviceFee: income.serviceFee, cancellationFee: income.cancellationFee, workCost, outputGst, inputGst, netGst: outputGst - inputGst,
      grossMargin: income.commission + income.serviceFee + income.cancellationFee - workCost,
    },
    cancellation: b.cancellation ? { feePct: b.cancellation.feePct, fee: b.cancellation.fee, refundable: b.cancellation.refundable, rule: b.cancellation.rule } : null,
    checks, generatedAt: new Date().toISOString(),
  };
}

export function reconciliationCsv(r: Reconciliation) {
  const rows: (string | number)[][] = [
    ["Booking", r.bookingId], ["Status", r.status], ["Generated", timeIST(r.generatedAt)], [],
    ["Client billed", r.client.billed], ["Client GST (output)", r.client.billedGst], ["Client received (verified)", r.client.received], ["Refunded (verified)", r.client.refunded], ["Client balance due", r.client.balanceDue], ["Advance due", r.client.advanceDue], [],
    ["Vendor", "Payable", "Payable GST", "Paid", "Balance", "Status"], ...r.vendors.map((v) => [v.vendorId, v.payable, v.payableGst, v.paid, v.balance, v.status]), [],
    ...platformRows(r), [],
    ["Check", "OK", "Detail"], ...r.checks.map((c) => [c.name, c.ok ? "yes" : "NO", c.detail]),
  ];
  const cell = (v: string | number) => {
    if (typeof v === "number") return String(v);
    const t = csvSafe(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Who issued it. Without approved company details the document says that it is only a test and names no bank account. */
function supplierRows(s: CompanyDetails | null | undefined): [string, string][] {
  if (!s) return [["Supplier", "Company details not entered: this is a test, not a tax document"]];
  const a = s.address;
  return [
    ["Supplier", s.legalName],
    ["Supplier GSTIN", s.gstin],
    ["Supplier Address", [a.line1, a.line2, a.city, stateName(a.stateCode), a.pin].filter(Boolean).join(", ")],
  ];
}

/** Who it is for, on an invoice and on its credit note. */
const recipientRows = (to: any): [string, string][] => [
  ["Company Name", to?.companyName || "Client"],
  ...(to?.gstin ? ([["GSTIN", to.gstin]] as [string, string][]) : []),
  ...(to?.address ? ([["Billing Address", [to.address.line1, to.address.city, to.address.state, to.address.pin].filter(Boolean).join(", ")]] as [string, string][]) : []),
];
const taxRows = (isInterState: boolean, t: { cgst: number; sgst: number; igst: number }): [string, string][] =>
  isInterState ? [["IGST (18%)", pdfMoney(t.igst)]] : [["CGST (9%)", pdfMoney(t.cgst)], ["SGST (9%)", pdfMoney(t.sgst)]];

export async function renderInvoicePdf(inv: any): Promise<Buffer> {
  const supplier = inv.supplier as CompanyDetails | null | undefined;

  const blocks: PdfBlock[] = [
    {
      kind: "kv",
      rows: [
        ["Invoice Number", inv._id],
        ["Invoice Date", dayIST(inv.issuedAt)],
        ["Due Date", fromDay(new Date(inv.dueDate).getTime())],
        ["Booking Reference", inv.bookingId],
        ...(inv.placeOfSupply ? ([["Place of Supply", inv.placeOfSupply]] as [string, string][]) : []),
        ...supplierRows(supplier),
      ],
    },
    { kind: "heading", text: "Recipient Details (Bill To)" },
    {
      kind: "kv",
      rows: recipientRows(inv.billTo),
    },
    { kind: "heading", text: "Particulars & Services" },
    {
      kind: "table",
      head: ["Description", "SAC", "Amount"],
      widths: [300, 80, 119],
      rows: (inv.lines || []).map((l: any) => [l.description, inv.sacCode || "998361", pdfMoney(l.amount)]),
    },
    { kind: "heading", text: "Tax & Amount Computation" },
    {
      kind: "kv",
      rows: [
        ["Subtotal", pdfMoney(inv.subtotal)],
        ["Platform / Service Fee", pdfMoney(inv.serviceFee)],
        ...taxRows(!!inv.isInterState, { cgst: inv.cgst, sgst: inv.sgst, igst: inv.igst || inv.gst }),
        ["Total Invoice Value (INR)", pdfMoney(inv.total)],
        ["Advance Required", `${inv.advancePct}% (${pdfMoney(inv.advanceAmount)})`],
      ],
    },
    {
      kind: "text",
      text: supplier
        ? `Payment Terms: Please pay the advance amount by the due date via NEFT / RTGS / IMPS to ${supplier.bank.accountName}, ${supplier.bank.bankName}, A/C: ${supplier.bank.accountNo}, IFSC: ${supplier.bank.ifsc}. Quote invoice number as payment reference.`
        : "TEST DOCUMENT. Do not pay anything on it: the company's GSTIN and bank account are not entered yet.",
    },
  ];

  return renderPdf(`${supplier ? "TAX INVOICE" : "TEST INVOICE"} — ${inv._id}`, `Status: ${inv.status.toUpperCase()} · Booking ${inv.bookingId}`, blocks);
}

/** What a credit note gives back: the invoice less the cancellation fee, and the invoice's GST less the GST inside that fee. */
export function creditNoteAmounts(inv: { gst: number; isInterState?: boolean | null }, c: { fee: number; refundable: number }) {
  const gstAdjusted = gstWithin(c.fee);
  const gst = Math.max(0, Math.min(c.refundable, inv.gst - gstAdjusted));
  return { cancellationFee: c.fee, refundAmount: c.refundable, gstAdjusted, taxableAmount: c.refundable - gst, ...gstParts(gst, !!inv.isInterState), totalCredit: c.refundable };
}

export async function renderCreditNotePdf(cn: any): Promise<Buffer> {
  const inv = await Invoice.findById(cn.invoiceId).select("billTo issuedAt isInterState").lean();
  const blocks: PdfBlock[] = [
    {
      kind: "kv",
      rows: [
        ["Credit Note Number", cn._id],
        ["Date of Issue", dayIST(cn.issuedAt)],
        ["Against Tax Invoice", inv ? `${cn.invoiceId} (${dayIST(inv.issuedAt)})` : cn.invoiceId],
        ["Booking Reference", cn.bookingId],
        ...supplierRows(cn.supplier),
      ],
    },
    { kind: "heading", text: "Recipient Details" },
    { kind: "kv", rows: recipientRows(inv?.billTo) },
    { kind: "heading", text: "Credit Note Particulars" },
    {
      kind: "kv",
      rows: [
        ["Original Invoiced Amount", pdfMoney(cn.originalAmount)],
        ["Cancellation Fee", pdfMoney(cn.cancellationFee)],
        ["GST in Cancellation Fee", pdfMoney(cn.gstAdjusted)],
        ...(cn.taxableAmount == null ? [] : ([["Taxable Value Credited", pdfMoney(cn.taxableAmount)], ...taxRows(!!inv?.isInterState, cn)] as [string, string][])),
        ["Amount Credited", pdfMoney(cn.refundAmount)],
        ["Reason for Cancellation", cn.reason],
      ],
    },
    {
      kind: "text",
      text: "Note: This credit note is issued in accordance with GST statutory requirements for booking cancellation and service fee adjustment.",
    },
  ];

  return renderPdf(`${cn.supplier ? "CREDIT NOTE" : "TEST CREDIT NOTE"} — ${cn._id}`, `Linked to Invoice ${cn.invoiceId}`, blocks);
}
