import { Router, type Request } from "express";
import { z } from "zod";
import {
  CREATIVE_MIME,
  MAX_CREATIVE_BYTES,
  MAX_PROOF_BYTES,
  PROOF_MIME,
  SWO_CATEGORY,
  SWO_STATUSES,
  SWO_TYPES,
  SWO_TYPE_LABEL,
  canSwoTransition,
  creativeDecisionInput,
  deliveryInput,
  dispatchInput,
  monitoringInspectionInput,
  qcInput,
  swoCreateInput,
  swoNoteInput,
  swoReasonInput,
  type CreativeDecisionInput,
  type CreativeItem,
  type DispatchInput,
  type SwoCreateInput,
  type SwoItem,
  type SwoStatus,
  type SwoType,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { signFileUrl } from "../lib/signed-url.js";
import { saveUpload } from "../lib/storage.js";
import { requirePermission, requireVendorRole } from "../middleware/auth.js";
import { currentVendor, fileUpload } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { Booking } from "../models/booking.js";
import { Vendor } from "../models/foundation.js";
import { OfficialPartnerApplication } from "../models/official-partner.js";
import { Creative, ServiceWorkOrder } from "../models/service-work-order.js";
import { withIdempotency } from "../lib/idempotency.js";
import { assertIndependent, listInspections, missingInspections, submitInspection } from "../services/monitoring.js";
import { allOf, byVendor, cityScopeOf, recordScope } from "../services/city-scope.js";
import { assertBodyInCities } from "../middleware/city-guard.js";
import { notify, recipientsForOrgs, recipientsForUsers } from "../services/notifications.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = any;

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const creativeUpload = fileUpload({ fileSize: MAX_CREATIVE_BYTES, files: 1, fields: 5 });
const qcUpload = fileUpload({ fileSize: MAX_PROOF_BYTES, files: 10, fields: 5 });

function shape(cfg: Config, d: Doc, vendorName?: string): SwoItem {
  return {
    serviceWorkOrderId: d._id,
    type: d.type,
    status: d.status,
    bookingId: d.bookingId,
    inventoryIds: d.inventoryIds ?? [],
    vendorId: d.vendorId,
    ...(vendorName ? { vendorName } : {}),
    partnerApplicationId: d.partnerApplicationId,
    instructions: d.instructions ?? null,
    dueDate: d.dueDate ? iso(d.dueDate)!.slice(0, 10) : null,
    creativeException: d.creativeException ? { reason: d.creativeException.reason, by: d.creativeException.by, at: iso(d.creativeException.at)! } : null,
    quantity: d.quantity ?? null,
    parentSwoId: d.parentSwoId ?? null,
    qc: {
      result: d.qc?.result ?? "pending",
      note: d.qc?.note ?? null,
      by: d.qc?.by ?? null,
      at: iso(d.qc?.at),
      photos: (d.qc?.photos ?? []).map((id: string) => signFileUrl(cfg, id)),
      acceptedQty: d.qc?.acceptedQty ?? null,
      rejectedQty: d.qc?.rejectedQty ?? null,
      reprintSwoId: d.qc?.reprintSwoId ?? null,
    },
    dispatch: d.dispatch
      ? { carrier: d.dispatch.carrier, reference: d.dispatch.reference ?? null, note: d.dispatch.note ?? null, by: d.dispatch.by, at: iso(d.dispatch.at)!, quantity: d.dispatch.quantity ?? null }
      : null,
    delivery: d.delivery
      ? { receivedBy: d.delivery.receivedBy, damage: d.delivery.damage ?? null, note: d.delivery.note ?? null, by: d.delivery.by, at: iso(d.delivery.at)!, photos: (d.delivery.photos ?? []).map((id: string) => signFileUrl(cfg, id)) }
      : null,
    history: (d.history ?? []).map((h: Doc) => ({ from: h.from ?? null, to: h.to, by: h.by, at: iso(h.at)!, reason: h.reason ?? null })),
    createdAt: iso(d.createdAt)!,
  };
}

function shapeCreative(cfg: Config, c: Doc): CreativeItem {
  return {
    creativeId: c._id,
    bookingId: c.bookingId,
    version: c.version,
    name: c.name,
    mime: c.mime,
    status: c.status,
    url: signFileUrl(cfg, c.fileId),
    uploadedAt: iso(c.createdAt)!,
    decidedBy: c.decidedBy ?? null,
    decidedByRole: c.decidedByRole ?? null,
    decidedAt: iso(c.decidedAt),
    reason: c.reason ?? null,
  };
}

async function withVendorNames(cfg: Config, rows: Doc[]) {
  const ids = [...new Set(rows.map((d) => d.vendorId))];
  const vendors = await Vendor.find({ _id: { $in: ids } }, { legalName: 1 }).lean();
  const by = new Map(vendors.map((v) => [v._id, v.legalName]));
  return rows.map((d) => shape(cfg, d, by.get(d.vendorId) ?? d.vendorId));
}

/** Compare-and-set status change with history + audit. 409 on an invalid jump or a concurrent change. */
async function moveStatus(req: Request, w: Doc, to: SwoStatus, reason: string | null, set: Record<string, unknown> = {}) {
  const from = w.status as SwoStatus;
  if (!canSwoTransition(from, to)) throw new AppError(409, "INVALID_TRANSITION", `Can't move a work order from ${from} to ${to}`);
  const updated = await ServiceWorkOrder.findOneAndUpdate(
    { _id: w._id, status: from as never },
    { $set: { status: to, ...set }, $push: { history: { from, to, by: req.user!.userId, at: new Date(), reason } } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw conflict("The work order changed. Refresh and try again.");
  await audit(req, {
    action: `service_work_order.${to}`,
    entity: "service_work_order",
    entityId: w._id,
    before: { status: from },
    after: { status: to, type: w.type, vendorId: w.vendorId, bookingId: w.bookingId },
    ...(reason ? { reason } : {}),
  });
  return updated;
}

/** Latest artwork version for the booking must be approved. */
async function hasApprovedCreative(bookingId: string) {
  const latest = await Creative.findOne({ bookingId }).sort({ version: -1 }).lean();
  return latest?.status === "approved";
}

/** Every site of an installation must be covered by a printing work order whose QC passed. */
async function qcPassedFor(bookingId: string, inventoryIds: string[]) {
  const printed = await ServiceWorkOrder.find({ bookingId, type: "printing" as never, "qc.result": "passed" as never }, { inventoryIds: 1 }).lean();
  const covered = new Set(printed.flatMap((p) => p.inventoryIds));
  return inventoryIds.filter((id) => !covered.has(id));
}

const listQuery = z.object({
  status: z.enum(SWO_STATUSES).optional(),
  type: z.enum(SWO_TYPES).optional(),
  bookingId: z.string().trim().max(60).optional(),
  vendorId: z.string().trim().max(60).optional(),
});

/** Admin / Ops: /api/v1/admin/service-work-orders */
export function serviceWorkOrderAdminRoutes(cfg: Config) {
  const r = Router();

  async function load(id: string) {
    const w = await ServiceWorkOrder.findById(id).lean();
    if (!w) throw notFound("Work order not found");
    return w;
  }

  r.get("/", requirePermission("serviceorders.read"), async (req, res) => {
    if (req.user!.role === "vendor") throw notFound();
    const q = listQuery.safeParse(req.query);
    if (!q.success) throw badRequest("Invalid filter", q.error.flatten());
    const rows = await ServiceWorkOrder.find(allOf(q.data, recordScope(cityScopeOf(req))) as never).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ data: await withVendorNames(cfg, rows) });
  });

  /** Active Official Partners who can receive this type of work. */
  r.get("/partners", requirePermission("serviceorders.manage"), async (req, res) => {
    const type = z.enum(SWO_TYPES).safeParse(req.query.type);
    if (!type.success) throw badRequest("Choose a work order type");
    const apps = await OfficialPartnerApplication.find(allOf({ category: SWO_CATEGORY[type.data], status: "active" }, await byVendor(cityScopeOf(req))) as never, { vendorId: 1 }).lean();
    const vendors = await Vendor.find({ _id: { $in: apps.map((a) => a.vendorId) } }, { legalName: 1 }).lean();
    const by = new Map(vendors.map((v) => [v._id, v.legalName]));
    res.json({ data: apps.map((a) => ({ vendorId: a.vendorId, vendorName: by.get(a.vendorId) ?? a.vendorId, applicationId: a._id })) });
  });

  r.get("/:id", requirePermission("serviceorders.read"), async (req, res) => {
    if (req.user!.role === "vendor") throw notFound();
    res.json({ data: (await withVendorNames(cfg, [await load(String(req.params.id))]))[0] });
  });

  /** Issue a typed work order to an Active Official Partner in the matching category. */
  r.post("/", requirePermission("serviceorders.manage"), validateBody(swoCreateInput), async (req, res) => {
    const doc = await issueServiceWorkOrder(req, req.body as SwoCreateInput);
    res.status(201).json({ data: (await withVendorNames(cfg, [doc]))[0] });
  });

  r.post("/:id/cancel", requirePermission("serviceorders.manage"), validateBody(swoReasonInput), async (req, res) => {
    const w = await load(String(req.params.id));
    const { reason } = req.body as { reason: string };
    const updated = await moveStatus(req, w, "cancelled", reason);
    await notify("serviceorder.cancelled", await recipientsForOrgs([w.vendorId]), { serviceOrderId: w._id, work: SWO_TYPE_LABEL[w.type as SwoType], reason });
    res.json({ data: (await withVendorNames(cfg, [updated]))[0] });
  });

  /** P-7: allow printing to start without approved artwork. Admin only, reason required, audited. */
  r.post("/:id/creative-exception", requirePermission("serviceorders.manage"), validateBody(swoReasonInput), async (req, res) => {
    const w = await load(String(req.params.id));
    if (w.type !== "printing") throw badRequest("Exceptions apply to printing work orders only");
    if (!["issued", "accepted"].includes(w.status)) throw new AppError(409, "INVALID_TRANSITION", "Printing has already started or ended");
    const reason = (req.body as { reason: string }).reason;
    const value = { reason, by: req.user!.userId, at: new Date() };
    const updated = await ServiceWorkOrder.findOneAndUpdate({ _id: w._id, status: w.status as never }, { $set: { creativeException: value } }, { returnDocument: "after" }).lean();
    if (!updated) throw conflict("The work order changed. Refresh and try again.");
    await audit(req, { action: "service_work_order.creative_exception", entity: "service_work_order", entityId: w._id, before: { creativeException: w.creativeException ?? null }, after: { creativeException: value }, reason });
    res.json({ data: (await withVendorNames(cfg, [updated]))[0] });
  });

  /** P-7: QC of a completed printing job, with photos. A failed QC can be re-checked after a reprint. */
  r.post("/:id/qc", requirePermission("serviceorders.manage"), qcUpload.array("photos", 10), async (req, res) => {
    const w = await load(String(req.params.id));
    if (w.type !== "printing") throw badRequest("QC applies to printing work orders only");
    if (w.status !== "completed") throw new AppError(409, "INVALID_TRANSITION", "QC is recorded after printing is completed");
    if (w.qc?.result === "passed" || w.qc?.result === "partial" || w.dispatch) throw new AppError(409, "INVALID_TRANSITION", "QC is already recorded");
    // With a piece count, QC is recorded once: rejected pieces go to a reprint work order, not a re-check.
    if (w.quantity && w.qc?.result === "failed") throw new AppError(409, "INVALID_TRANSITION", `QC is already recorded; the reprint is ${w.qc.reprintSwoId ?? "issued separately"}`);
    const parsed = qcInput.safeParse(req.body ?? {});
    if (!parsed.success) throw badRequest("Check the QC details", parsed.error.flatten());
    const counts = qcCounts(w.quantity ?? null, parsed.data);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) throw badRequest("Attach at least one QC photo", { fieldErrors: { photos: ["Attach at least one photo"] } });
    const photos: string[] = [];
    for (const f of files) {
      const stored = await saveUpload(cfg, f.buffer, { kind: "proof", allowed: PROOF_MIME, maxBytes: MAX_PROOF_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, vendorId: w.vendorId, originalName: f.originalname });
      photos.push(String(stored._id));
    }
    const result = parsed.data.result === "pass" ? "passed" : parsed.data.result === "partial" ? "partial" : "failed";
    // T-034: rejected pieces are reprinted on a new printing work order linked to this one.
    let reprintSwoId: string | null = null;
    if (counts && counts.rejectedQty > 0) {
      const reprint = await issueServiceWorkOrder(
        req,
        {
          type: "printing", bookingId: w.bookingId, inventoryIds: w.inventoryIds, vendorId: w.vendorId, quantity: counts.rejectedQty,
          instructions: `Reprint of ${w._id}: ${counts.rejectedQty} of ${w.quantity} pieces rejected at QC. ${parsed.data.note ?? ""}`.trim(),
        },
        { parentSwoId: w._id, ...(w.issueId ? { issueId: w.issueId } : {}) },
      );
      reprintSwoId = reprint._id;
    }
    const qc = { result, note: parsed.data.note ?? null, by: req.user!.userId, at: new Date(), photos, acceptedQty: counts?.acceptedQty ?? null, rejectedQty: counts?.rejectedQty ?? null, reprintSwoId };
    const updated = await ServiceWorkOrder.findOneAndUpdate({ _id: w._id, "qc.result": (w.qc?.result ?? "pending") as never, dispatch: null }, { $set: { qc } }, { returnDocument: "after" }).lean();
    if (!updated) throw conflict("The work order changed. Refresh and try again.");
    await audit(req, { action: `service_work_order.qc_${result}`, entity: "service_work_order", entityId: w._id, before: { qc: w.qc?.result ?? "pending" }, after: { qc: result, photos: photos.length, acceptedQty: qc.acceptedQty, rejectedQty: qc.rejectedQty, reprintSwoId }, ...(qc.note ? { reason: qc.note } : {}) });
    res.json({ data: (await withVendorNames(cfg, [updated]))[0] });
  });

  r.post("/:id/dispatch", requirePermission("serviceorders.manage"), validateBody(dispatchInput), async (req, res) => {
    const w = await load(String(req.params.id));
    if (w.type !== "printing") throw badRequest("Dispatch applies to printing work orders only");
    if (w.qc?.result !== "passed" && w.qc?.result !== "partial") throw new AppError(409, "QC_NOT_PASSED", "QC must pass before dispatch");
    if (w.dispatch) throw new AppError(409, "INVALID_TRANSITION", "Already dispatched");
    const input = req.body as DispatchInput;
    // T-035: only pieces accepted at QC can leave.
    const accepted = w.qc?.acceptedQty ?? null;
    if (accepted !== null && input.quantity !== undefined && input.quantity > accepted) {
      throw new AppError(409, "QC_NOT_PASSED", `Only ${accepted} piece${accepted === 1 ? "" : "s"} passed QC; you can't dispatch ${input.quantity}`);
    }
    const quantity = input.quantity ?? accepted;
    const value = { carrier: input.carrier, reference: input.reference ?? null, note: input.note ?? null, by: req.user!.userId, at: new Date(), quantity };
    const updated = await ServiceWorkOrder.findOneAndUpdate({ _id: w._id, dispatch: null }, { $set: { dispatch: value } }, { returnDocument: "after" }).lean();
    if (!updated) throw conflict("The work order changed. Refresh and try again.");
    await audit(req, { action: "service_work_order.dispatched", entity: "service_work_order", entityId: w._id, after: value });
    res.json({ data: (await withVendorNames(cfg, [updated]))[0] });
  });

  /** Delivery confirmation at site or installer (Blueprint §13.1): who received it, when, a photo, damage notes. */
  r.post("/:id/delivery", requirePermission("serviceorders.manage"), qcUpload.array("photos", 10), async (req, res) => {
    const w = await load(String(req.params.id));
    if (w.type !== "printing") throw badRequest("Delivery applies to printing work orders only");
    if (!w.dispatch) throw new AppError(409, "INVALID_TRANSITION", "Dispatch it before confirming delivery");
    if (w.delivery) throw new AppError(409, "INVALID_TRANSITION", "Delivery is already confirmed");
    const parsed = deliveryInput.safeParse(req.body ?? {});
    if (!parsed.success) throw badRequest("Check the delivery details", parsed.error.flatten());
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) throw badRequest("Attach at least one delivery photo", { fieldErrors: { photos: ["Attach at least one photo"] } });
    const photos: string[] = [];
    for (const f of files) {
      const stored = await saveUpload(cfg, f.buffer, { kind: "proof", allowed: PROOF_MIME, maxBytes: MAX_PROOF_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, vendorId: w.vendorId, originalName: f.originalname });
      photos.push(String(stored._id));
    }
    const value = { receivedBy: parsed.data.receivedBy, damage: parsed.data.damage ?? null, note: parsed.data.note ?? null, by: req.user!.userId, at: new Date(), photos };
    const updated = await ServiceWorkOrder.findOneAndUpdate({ _id: w._id, delivery: null }, { $set: { delivery: value } }, { returnDocument: "after" }).lean();
    if (!updated) throw conflict("The work order changed. Refresh and try again.");
    await audit(req, { action: "service_work_order.delivered", entity: "service_work_order", entityId: w._id, after: { receivedBy: value.receivedBy, damage: value.damage, photos: photos.length } });
    res.json({ data: (await withVendorNames(cfg, [updated]))[0] });
  });

  return r;
}

/**
 * Issues a typed work order to an Active Official Partner in the matching category (P-6). Used by the route and by
 * F-1 corrective work; the partner, booking and independence checks are the same for both.
 */
/** T-034: with a piece count, accepted + rejected must add up and agree with the result. Without one, no counts. */
function qcCounts(quantity: number | null, v: { result: "pass" | "fail" | "partial"; acceptedQty?: number | undefined; rejectedQty?: number | undefined }) {
  if (!quantity) {
    if (v.result === "partial" || v.acceptedQty !== undefined || v.rejectedQty !== undefined) {
      throw badRequest("This work order has no piece count; record pass or fail", { fieldErrors: { result: ["Pass or fail only"] } });
    }
    return null;
  }
  const acceptedQty = v.acceptedQty ?? (v.result === "pass" ? quantity : v.result === "fail" ? 0 : undefined);
  const rejectedQty = v.rejectedQty ?? (v.result === "pass" ? 0 : v.result === "fail" ? quantity : undefined);
  if (acceptedQty === undefined || rejectedQty === undefined || acceptedQty + rejectedQty !== quantity) {
    throw badRequest(`Accepted and rejected pieces must add up to ${quantity}`, { fieldErrors: { acceptedQty: [`Accepted + rejected = ${quantity}`] } });
  }
  const expected = rejectedQty === 0 ? "pass" : acceptedQty === 0 ? "fail" : "partial";
  if (expected !== v.result) throw badRequest(`With ${acceptedQty} accepted and ${rejectedQty} rejected the result is "${expected}"`, { fieldErrors: { result: [`Should be ${expected}`] } });
  return { acceptedQty, rejectedQty };
}

export async function issueServiceWorkOrder(req: Request, input: SwoCreateInput, extra: { issueId?: string | undefined; parentSwoId?: string | undefined } = {}) {
  const booking = await Booking.findById(input.bookingId, { status: 1, items: 1 }).lean();
  if (!booking) throw notFound("Booking not found");
  if (!["confirmed", "live"].includes(booking.status as string)) throw new AppError(409, "BOOKING_NOT_ACTIVE", "Work can only be issued on a confirmed or live booking");
  const sites = new Set((booking.items ?? []).map((i) => i.inventoryId));
  const outside = input.inventoryIds.filter((id) => !sites.has(id));
  if (outside.length) throw badRequest("These sites are not in the booking", { fieldErrors: { inventoryIds: outside } });
  const category = SWO_CATEGORY[input.type];
  const partnerApp = await OfficialPartnerApplication.findOne({ vendorId: input.vendorId, category: category as never, status: "active" as never }, { _id: 1 }).lean();
  if (!partnerApp) throw new AppError(409, "NOT_ACTIVE_PARTNER", `This vendor is not an Active ${category} partner`);
  // P-10: the installer of a site can never be its independent monitor (and the reverse).
  await assertIndependent(req, { type: input.type, bookingId: input.bookingId, inventoryIds: input.inventoryIds, vendorId: input.vendorId, ref: input.bookingId });

  const id = await nextId("SWO");
  const doc = await ServiceWorkOrder.create({
    _id: id,
    type: input.type,
    status: "issued",
    bookingId: input.bookingId,
    inventoryIds: [...new Set(input.inventoryIds)],
    vendorId: input.vendorId,
    partnerApplicationId: partnerApp._id,
    instructions: input.instructions ?? null,
    dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null,
    issueId: extra.issueId ?? null,
    quantity: input.type === "printing" ? (input.quantity ?? null) : null,
    parentSwoId: extra.parentSwoId ?? null,
    createdBy: req.user!.userId,
    history: [{ from: null, to: "issued", by: req.user!.userId, at: new Date(), reason: null }],
  });
  await audit(req, {
    action: "service_work_order.issued",
    entity: "service_work_order",
    entityId: id,
    after: { type: input.type, bookingId: input.bookingId, vendorId: input.vendorId, partnerApplicationId: partnerApp._id, inventoryIds: input.inventoryIds, issueId: extra.issueId ?? null, quantity: input.quantity ?? null, parentSwoId: extra.parentSwoId ?? null },
  });
  await notify("serviceorder.issued", await recipientsForOrgs([input.vendorId]), {
    serviceOrderId: id,
    work: SWO_TYPE_LABEL[input.type],
    sites: siteNames(booking.items.filter((i) => input.inventoryIds.includes(i.inventoryId))),
    dueDate: input.dueDate ?? null,
    instructions: input.instructions ?? null,
  });
  return doc.toObject();
}

/** The sites of an order as the partner reads them in a message; a long list ends with how many more there are. */
function siteNames(items: { inventoryId: string; title: string; city: string }[]) {
  const names = items.slice(0, 10).map((i) => `${i.title}, ${i.city} (${i.inventoryId})`);
  return [...names, ...(items.length > 10 ? [`and ${items.length - 10} more`] : [])].join("; ");
}

const inspectionUpload = fileUpload({ fileSize: MAX_PROOF_BYTES, files: 10, fields: 30 });

/** Partner side, mounted inside routes/vendors.ts at /vendors/me/service-work-orders. Another vendor's ID → 404. */
export function vendorServiceWorkOrderRoutes(cfg: Config) {
  const r = Router();

  async function own(req: Request) {
    const v = await currentVendor(req);
    const w = await ServiceWorkOrder.findOne({ _id: String(req.params.id), vendorId: v._id }).lean();
    if (!w) throw notFound("Work order not found");
    return w;
  }

  r.get("/", requirePermission("serviceorders.read"), async (req, res) => {
    const v = await currentVendor(req);
    const rows = await ServiceWorkOrder.find({ vendorId: v._id }).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ data: rows.map((d) => shape(cfg, d)) });
  });

  /** Detail; printing/design partners also get the approved artwork. */
  r.get("/:id", requirePermission("serviceorders.read"), async (req, res) => {
    const w = await own(req);
    const creatives = ["printing", "design"].includes(w.type)
      ? (await Creative.find({ bookingId: w.bookingId, status: "approved" as never }).sort({ version: -1 }).lean()).map((c) => shapeCreative(cfg, c))
      : [];
    res.json({ data: { ...shape(cfg, w), creatives } });
  });

  r.post("/:id/accept", requirePermission("serviceorders.execute"), requireVendorRole("owner", "manager"), async (req, res) => {
    const w = await own(req);
    res.json({ data: shape(cfg, await moveStatus(req, w, "accepted", null)) });
  });

  r.post("/:id/reject", requirePermission("serviceorders.execute"), requireVendorRole("owner", "manager"), validateBody(swoReasonInput), async (req, res) => {
    const w = await own(req);
    const { reason } = req.body as { reason: string };
    const updated = await moveStatus(req, w, "rejected", reason);
    // The work stands still until somebody gives it to another partner.
    const partner = (await currentVendor(req)).legalName;
    await notify("serviceorder.rejected", await recipientsForUsers([w.createdBy]), { serviceOrderId: w._id, work: SWO_TYPE_LABEL[w.type as SwoType], bookingId: w.bookingId, partner, reason });
    res.json({ data: shape(cfg, updated) });
  });

  r.post("/:id/start", requirePermission("serviceorders.execute"), requireVendorRole("owner", "manager", "field"), async (req, res) => {
    const w = await own(req);
    if (w.status !== "accepted") throw new AppError(409, "INVALID_TRANSITION", `Can't start a work order that is ${w.status}`);
    const type = w.type as SwoType;
    if (type === "printing" && !w.creativeException && !(await hasApprovedCreative(w.bookingId))) {
      throw new AppError(409, "CREATIVE_NOT_APPROVED", "Artwork is not approved yet");
    }
    if (type === "installation") {
      const missing = await qcPassedFor(w.bookingId, w.inventoryIds);
      if (missing.length) throw new AppError(409, "QC_NOT_PASSED", "Printing QC has not passed for every site", { missing });
    }
    const reason = type === "printing" && w.creativeException && !(await hasApprovedCreative(w.bookingId)) ? `Started under artwork exception: ${w.creativeException.reason}` : null;
    res.json({ data: shape(cfg, await moveStatus(req, w, "in_progress", reason)) });
  });

  r.post("/:id/complete", requirePermission("serviceorders.execute"), requireVendorRole("owner", "manager", "field"), validateBody(swoNoteInput), async (req, res) => {
    const w = await own(req);
    if (w.type === "monitoring" && w.status === "in_progress") {
      const missing = await missingInspections(w._id, w.inventoryIds);
      if (missing.length) throw new AppError(409, "INVALID_TRANSITION", "Submit an inspection for every site first", { missing });
    }
    res.json({ data: shape(cfg, await moveStatus(req, w, "completed", (req.body as { note?: string }).note ?? null)) });
  });

  /* ---------- P-10 Layer 3: inspections on a monitoring work order ---------- */
  r.get("/:id/inspections", requirePermission("serviceorders.read"), async (req, res) => {
    const w = await own(req);
    res.json({ data: await listInspections(cfg, req, { serviceWorkOrderId: w._id }) });
  });

  /** multipart: photos[] (2–10) + inventoryId, the Appendix I checks, severity, findings?, reinspectionRequired, reinspectionReason?, inspectorName, capturedAt?, lat?, lng?, accuracyM? */
  r.post("/:id/inspections", requirePermission("serviceorders.execute"), requireVendorRole("owner", "manager", "field"), inspectionUpload.array("photos", 10), async (req, res) => {
    const meta = monitoringInspectionInput.safeParse(req.body ?? {});
    if (!meta.success) throw badRequest("Please check the inspection details", meta.error.flatten());
    await withIdempotency(req, res, 201, () => submitInspection(cfg, req, String(req.params.id), (req.files ?? []) as Express.Multer.File[], meta.data));
  });

  return r;
}

/** P-7 artwork versions: /api/v1/creatives. Admin uploads; the booking's client or Admin approves/rejects. */
export function creativeRoutes(cfg: Config) {
  const r = Router();

  /** Admin/Ops see any booking; a client sees only their own (others → 404). */
  async function visibleBooking(req: Request, bookingId: string) {
    const b = await Booking.findById(bookingId, { clientId: 1, status: 1 }).lean();
    const u = req.user!;
    if (!b || (u.role === "client" && b.clientId !== u.orgId)) throw notFound("Booking not found");
    return b;
  }

  r.get("/", requirePermission("creatives.read"), async (req, res) => {
    const bookingId = z.string().trim().min(1).max(60).safeParse(req.query.bookingId);
    if (!bookingId.success) throw badRequest("bookingId is required");
    await visibleBooking(req, bookingId.data);
    const rows = await Creative.find({ bookingId: bookingId.data }).sort({ version: -1 }).lean();
    res.json({ data: rows.map((c) => shapeCreative(cfg, c)) });
  });

  /** multipart/form-data: bookingId, file. Each upload is a new version (pending). */
  r.post("/", requirePermission("serviceorders.manage"), creativeUpload.single("file"), async (req, res) => {
    const bookingId = z.string().trim().min(1).max(60).safeParse(req.body?.bookingId);
    if (!bookingId.success) throw badRequest("bookingId is required", { fieldErrors: { bookingId: ["Required"] } });
    await assertBodyInCities(req);
    const b = await visibleBooking(req, bookingId.data);
    if (["cancelled", "closed"].includes(b.status as string)) throw new AppError(409, "BOOKING_NOT_ACTIVE", "This booking is closed");
    if (!req.file) throw badRequest("Attach a file", { fieldErrors: { file: ["Attach a file"] } });
    const name = (req.file.originalname || "artwork").slice(0, 200);
    const stored = await saveUpload(cfg, req.file.buffer, { kind: "creative", allowed: CREATIVE_MIME, maxBytes: MAX_CREATIVE_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, originalName: name });
    const last = await Creative.findOne({ bookingId: b._id }).sort({ version: -1 }).lean();
    const version = (last?.version ?? 0) + 1;
    const id = await nextId("CRV");
    let doc;
    try {
      doc = await Creative.create({ _id: id, bookingId: b._id, version, fileId: String(stored._id), name, mime: stored.mime, status: "pending", uploadedBy: req.user!.userId });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw conflict("Another version was just uploaded. Refresh and try again.");
      throw e;
    }
    await audit(req, { action: "creative.upload", entity: "creative", entityId: id, after: { bookingId: b._id, version, fileId: String(stored._id), mime: stored.mime } });
    res.status(201).json({ data: shapeCreative(cfg, doc.toObject()) });
  });

  r.post("/:id/decision", requirePermission("creatives.decide"), validateBody(creativeDecisionInput), async (req, res) => {
    const c = await Creative.findById(String(req.params.id)).lean();
    if (!c) throw notFound("Artwork not found");
    await visibleBooking(req, c.bookingId);
    if (c.status !== "pending") throw new AppError(409, "INVALID_TRANSITION", `This version is already ${c.status}`);
    const latest = await Creative.findOne({ bookingId: c.bookingId }).sort({ version: -1 }).lean();
    if (latest?._id !== c._id) throw new AppError(409, "INVALID_TRANSITION", "A newer version exists");
    const input = req.body as CreativeDecisionInput;
    const status = input.decision === "approve" ? "approved" : "rejected";
    const updated = await Creative.findOneAndUpdate(
      { _id: c._id, status: "pending" as never },
      { $set: { status, decidedBy: req.user!.userId, decidedByRole: req.user!.role, decidedAt: new Date(), reason: input.reason ?? null } },
      { returnDocument: "after" },
    ).lean();
    if (!updated) throw conflict("This version changed. Refresh and try again.");
    await audit(req, { action: `creative.${status}`, entity: "creative", entityId: c._id, before: { status: "pending" }, after: { status, bookingId: c.bookingId, version: c.version }, ...(input.reason ? { reason: input.reason } : {}) });
    res.json({ data: shapeCreative(cfg, updated) });
  });

  return r;
}
