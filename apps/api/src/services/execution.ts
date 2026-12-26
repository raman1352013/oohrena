import { assertCorrectiveDone } from "./verification.js";
import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  MAX_PROOF_BYTES, PROOF_MIME, PROOF_TYPE_LABEL, SWO_OPEN_STATUSES, WO_FLOW, canRaiseIssueFrom, dayText, fromDay, gpsLabel, proofScheduleFor, toDay, todayIST,
  type WorkOrderStatus,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { signFileUrl } from "../lib/signed-url.js";
import { saveUpload } from "../lib/storage.js";
import { Booking, BookingHistory, WorkOrder } from "../models/booking.js";
import { Campaign, ExecutionUpdate, Issue, Proof, ProofSchedule } from "../models/execution.js";
import { User } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { campaignIdFor } from "./campaign-stages.js";
import { assertNotOwn } from "./own-work.js";
import { syncPayables } from "./finance.js";
import { notify, recipientsForOrgs, type Recipient } from "./notifications.js";
import { staffRecipients } from "./city-scope.js";
import { assertFreshEvidence, gpsFor } from "./installation-proof.js";

type WO = { _id: string; bookingId: string; vendorId: string; status: string; previousStatus?: string | null; campaignId?: string | null; assignedUserId?: string | null; items: { inventoryId: string; from: Date; to: Date }[] };

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
}

/** Creates the booking's campaign (once) and each new work order's proof schedule. Called when work orders are issued. */
export async function startExecution(bookingId: string, woIds: string[], session?: ClientSession) {
  const b = await Booking.findById(bookingId).session(session ?? null).lean();
  if (!b) throw notFound("Booking not found");
  let c = (await Campaign.findOne({ bookingId }).session(session ?? null).lean()) as { _id: string } | null;
  if (!c) {
    const id = await campaignIdFor(b.leadId, session);
    const [created] = await Campaign.create([{ _id: id, bookingId, clientId: b.clientId ?? null, start: b.start, end: b.end }], { session });
    c = { _id: created!._id };
  }
  for (const woId of woIds) {
    const w = await WorkOrder.findByIdAndUpdate(woId, { $set: { campaignId: c!._id } }, { returnDocument: "after", session }).lean<WO>();
    const rows = w!.items.flatMap((it) => proofScheduleFor(fromDay(it.from.getTime()), fromDay(it.to.getTime())).map((s) => ({
      campaignId: c!._id, bookingId, workOrderId: woId, vendorId: w!.vendorId, inventoryId: it.inventoryId, type: s.type, dueDate: new Date(toDay(s.dueDate)),
    })));
    await ProofSchedule.insertMany(rows, { session });
  }
  return c!._id;
}

/**
 * The other half of a reschedule: the campaign and all its open work move by the same days as the booking (`b`, already on
 * its new dates). Approved proof keeps its day; a partner's due date never moves into the past. Returns those partners.
 */
export async function moveExecution(req: Request, b: { _id: string; start: Date; end: Date; items: { vendorId: string }[] }, shift: number, session: ClientSession) {
  await Campaign.updateOne({ bookingId: b._id }, { $set: { start: b.start, end: b.end } }, { session });
  // Each work order carries only its own vendor's items. One installed before the start date (D46) moves too.
  for (const w of await WorkOrder.find({ bookingId: b._id, status: { $nin: ["completed", "cancelled"] } }).select("vendorId").session(session).lean()) {
    await WorkOrder.updateOne({ _id: w._id }, { $set: { items: b.items.filter((i) => i.vendorId === w.vendorId) } } as never, { session });
  }
  await ProofSchedule.updateMany({ bookingId: b._id, status: { $nin: ["verified", "cancelled"] } }, [{ $set: { dueDate: { $add: ["$dueDate", shift] } } }], { session, updatePipeline: true });
  const orders = await ServiceWorkOrder.find({ bookingId: b._id, status: { $in: SWO_OPEN_STATUSES } }).select("vendorId dueDate").session(session).lean();
  for (const w of orders) {
    if (!w.dueDate) continue;
    const dueDate = new Date(Math.max(w.dueDate.getTime() + shift, toDay(todayIST())));
    await ServiceWorkOrder.updateOne({ _id: w._id }, { $set: { dueDate } }, { session });
    await audit(req, { action: "service_work_order.rescheduled", entity: "service_work_order", entityId: w._id, before: { dueDate: fromDay(w.dueDate.getTime()) }, after: { dueDate: fromDay(dueDate.getTime()) } }, session);
  }
  return orders.map((w) => w.vendorId);
}

/** Vendor (own) or Admin may act on a work order; anyone else gets 404. */
export async function loadWorkOrderFor(req: Request, id: string) {
  const w = await WorkOrder.findById(id).lean<WO>();
  const u = req.user!;
  if (!w || !(u.role === "admin" || (u.role === "vendor" && u.orgId === w.vendorId))) throw notFound("Work order not found");
  return w;
}

/** First moment after the given IST day: a booking whose start is before it has started. */
const dayAfter = (today: string) => new Date(new Date(`${today}T00:00:00Z`).getTime() + 86_400_000);

/**
 * D46 (owner, 24 Dec 2026): a booking shows Confirmed until its start date, then Live. Installing early changes
 * nothing else (work orders, proofs, All Clear move as before); the hourly `booking_start` job turns it Live that day.
 */
export const hasStarted = (start: Date, today = todayIST()) => start.getTime() < dayAfter(today).getTime();

/** Booking/campaign follow their work orders: first site live → Live (from the start date, D46); every site completed → Completed. */
async function syncBooking(req: Request, bookingId: string) {
  const wos = await WorkOrder.find({ bookingId, status: { $ne: "cancelled" } }).lean<WO[]>();
  const b = await Booking.findById(bookingId).lean();
  if (!b || !wos.length) return;
  const anyLive = wos.some((w) => w.status !== "scheduled");
  const allDone = wos.every((w) => w.status === "completed");
  const move = async (to: "live" | "completed") => {
    const from = b.status;
    const res = await Booking.updateOne({ _id: bookingId, status: from }, { $set: { status: to } });
    if (!res.modifiedCount) return;
    await Campaign.updateOne({ bookingId }, { $set: { status: to } });
    await BookingHistory.create({ bookingId, fromStatus: from, toStatus: to, changedBy: req.user!.userId, reason: to === "live" ? "First site installed" : "All sites completed" });
    await audit(req, { action: `booking.${to}`, entity: "booking", entityId: bookingId, before: { status: from }, after: { status: to } });
  };
  // Every site completed means the campaign ran, so completion isn't held back by the start-date rule.
  if (b.status === "confirmed" && anyLive && (hasStarted(b.start) || allDone)) { await move("live"); b.status = "live"; }
  if (b.status === "live" && allDone) await move("completed");
}

/**
 * Live test 17 Dec (A7): F13 says a booking turns Live at its first accepted installation. Approving Layer 1 proof
 * didn't move it (only the vendor's "installed" step did), so campaigns stayed "Scheduled" after start.
 */
export async function markLiveOnInstallation(req: Request | null, bookingId: string, reason = "First installation proof approved", today = todayIST()) {
  // D46: before the start date it stays Confirmed; `runBookingStart` turns it Live on the day.
  const res = await Booking.updateOne({ _id: bookingId, status: "confirmed", start: { $lt: dayAfter(today) } }, { $set: { status: "live" } });
  if (!res.modifiedCount) return false;
  await Campaign.updateOne({ bookingId, status: "scheduled" }, { $set: { status: "live" } });
  await BookingHistory.create({ bookingId, fromStatus: "confirmed", toStatus: "live", changedBy: req?.user?.userId ?? "SYSTEM", reason });
  await audit(req, { action: "booking.live", entity: "booking", entityId: bookingId, before: { status: "confirmed" }, after: { status: "live" }, ...(req ? {} : { userId: null, role: "system" }) } as never);
  return true;
}

/** Validated work-order transitions with the evidence each step needs. */
export async function changeWorkOrderStatus(req: Request, id: string, to: "installed" | "inspection_due" | "completed", note?: string) {
  const w = await loadWorkOrderFor(req, id);
  if (req.user!.role === "vendor" && req.user!.vendorRole === "field" && w.assignedUserId !== req.user!.userId) {
    throw forbidden("You are not assigned to this work order");
  }
  const from = w.status as WorkOrderStatus;
  if (!WO_FLOW[from].includes(to)) {
    throw new AppError(409, "INVALID_TRANSITION", from === "issue_raised" ? "Resolve the open issue first" : `A work order can't move from ${from.replace("_", " ")} to ${to.replace("_", " ")}`);
  }
  if (to === "installed") {
    const before = await Proof.find({ workOrderId: id, type: "before", status: { $in: ["uploaded", "verified"] } }).select("inventoryId").lean();
    const missing = w.items.filter((i) => !before.some((p) => p.inventoryId === i.inventoryId)).map((i) => i.inventoryId);
    if (missing.length) throw new AppError(409, "CONFLICT", `Upload installation proof first for ${missing.join(", ")}`);
  }
  if (to === "completed") {
    const end = Math.max(...w.items.map((i) => i.to.getTime()));
    if (toDay(todayIST()) < end) throw new AppError(409, "CONFLICT", `The campaign runs until ${dayText(end)}; complete it after that date`);
  }
  const res = await WorkOrder.updateOne({ _id: id, status: from }, { $set: { status: to } });
  if (!res.modifiedCount) throw new AppError(409, "CONFLICT", "Work order changed meanwhile; refresh and try again");
  await ExecutionUpdate.create({ workOrderId: id, fromStatus: from, status: to, note: note ?? null, byUser: req.user!.userId });
  await audit(req, { action: "workorder.status", entity: "work_order", entityId: id, before: { status: from }, after: { status: to }, reason: note ?? null });
  await syncBooking(req, w.bookingId);
  return { workOrderId: id, status: to };
}

/** Proof upload: server timestamp is authoritative; device time and GPS are stored as reported, labelled honestly. */
export async function uploadProof(cfg: Config, req: Request, woId: string, file: Express.Multer.File | undefined, meta: { inventoryId: string; scheduleId?: string | undefined; capturedAt?: string | undefined; lat?: number | undefined; lng?: number | undefined; accuracyM?: number | undefined; note?: string | undefined }) {
  const w = await loadWorkOrderFor(req, woId);
  if (req.user!.role === "vendor" && req.user!.vendorRole === "field" && w.assignedUserId !== req.user!.userId) {
    throw forbidden("You are not assigned to this work order");
  }
  if (["completed", "cancelled"].includes(w.status)) throw new AppError(409, "CONFLICT", `Proof can't be added to a ${w.status} work order`);
  if (!w.campaignId) throw new AppError(409, "CONFLICT", "This work order has no campaign yet");
  if (!w.items.some((i) => i.inventoryId === meta.inventoryId)) throw badRequest("That media item is not on this work order");
  if (!file) throw badRequest("Attach a photo or video", { fieldErrors: { file: ["Attach a photo or video"] } });

  const slotFilter = { workOrderId: woId, inventoryId: meta.inventoryId };
  const slot = meta.scheduleId
    ? await ProofSchedule.findOne({ _id: meta.scheduleId, ...slotFilter }).lean().catch(() => null)
    : await ProofSchedule.findOne({ ...slotFilter, status: { $in: ["due", "rejected"] } }).sort({ dueDate: 1 }).lean();
  if (meta.scheduleId && !slot) throw notFound("Proof slot not found");
  if (slot && slot.status === "verified") throw new AppError(409, "CONFLICT", "This proof slot is already verified");
  // Layer 1 (P-8): installation proof is a before/after set with the installer's identity, never a single file.
  if (slot?.type === "before") {
    throw badRequest("Installation proof needs before and after photos; use Installation proof for this site", { fieldErrors: { file: ["Use installation proof (before and after photos)"] } });
  }

  const [sha256] = await assertFreshEvidence(req, [file.buffer], { workOrderId: woId, inventoryId: meta.inventoryId, scheduleId: slot ? String(slot._id) : null });
  const stored = await saveUpload(cfg, file.buffer, { kind: "proof", allowed: PROOF_MIME, maxBytes: MAX_PROOF_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, vendorId: w.vendorId, originalName: file.originalname });
  const gps = await gpsFor(meta.inventoryId, meta);
  const hasGps = gps.gpsSource === "device";
  const distanceM = gps.distanceM;
  const capturedAt = meta.capturedAt ? new Date(meta.capturedAt) : null;
  const id = await nextId("PRF");
  const replaces = slot?.status === "rejected" ? slot.latestProofId : null;
  const p = await Proof.create({
    _id: id, campaignId: w.campaignId, bookingId: w.bookingId, workOrderId: woId, vendorId: w.vendorId, inventoryId: meta.inventoryId,
    scheduleId: slot ? String(slot._id) : null, type: slot?.type ?? "periodic", fileId: stored._id, mime: stored.mime,
    capturedAt, lat: hasGps ? meta.lat : null, lng: hasGps ? meta.lng : null, accuracyM: hasGps ? (meta.accuracyM ?? null) : null,
    gpsSource: hasGps ? "device" : "none", distanceM, uploadedBy: req.user!.userId, note: meta.note ?? null, replacesProofId: replaces,
    sha256, flags: gps.flags,
  });
  if (slot) await ProofSchedule.updateOne({ _id: slot._id }, { $set: { latestProofId: id, status: "uploaded" } });
  await audit(req, { action: replaces ? "proof.reupload" : "proof.upload", entity: "proof", entityId: id, after: { workOrderId: woId, bookingId: w.bookingId, campaignId: w.campaignId, type: p.type, gpsSource: p.gpsSource, distanceM, replaces } });
  return p.toObject();
}

export async function decideProof(req: Request, id: string, decision: "verify" | "reject", reason?: string) {
  const p = await Proof.findById(id).lean();
  if (!p) throw notFound("Proof not found");
  if (p.status !== "uploaded") throw new AppError(409, "INVALID_TRANSITION", `This proof is already ${p.status}`);
  assertNotOwn(req, p.uploadedBy);
  if (p.submissionId) throw new AppError(409, "CONFLICT", `This photo is part of installation proof ${p.submissionId}; decide the whole set`);
  const status = decision === "verify" ? "verified" : "rejected";
  await Proof.updateOne({ _id: id, status: "uploaded" }, { $set: { status, verifiedBy: req.user!.userId, decidedAt: new Date(), rejectReason: decision === "reject" ? reason : null } });
  if (p.scheduleId) {
    await ProofSchedule.updateOne({ _id: p.scheduleId, latestProofId: id, status: { $ne: "cancelled" } }, { $set: decision === "verify" ? { status: "verified", receivedProofId: id } : { status: "rejected" } });
  }
  if (decision === "verify") await syncPayables(p.bookingId); // execution evidenced → vendor payable becomes due
  await audit(req, { action: `proof.${decision}`, entity: "proof", entityId: id, before: { status: "uploaded" }, after: { status, workOrderId: p.workOrderId }, reason: reason ?? null });
  // On a cancelled booking the vendor can't upload again and the client has no campaign to hear about.
  if (await Booking.exists({ _id: p.bookingId, status: "cancelled" })) return { proofId: id, status, rejectReason: decision === "reject" ? reason ?? null : null };
  if (decision === "reject") {
    const vUser = await User.findOne({ orgId: p.vendorId }).select("_id email mobile").lean();
    if (vUser) {
      await notify("proof.rejected", [{ userId: vUser._id, email: vUser.email, mobile: vUser.mobile }], {
        proofId: id,
        workOrderId: p.workOrderId,
        reason: reason ?? "Proof does not meet quality standards",
      });
    }
  } else if (decision === "verify") {
    const campaign = await Campaign.findById(p.campaignId).lean();
    if (campaign?.clientId) {
      const cUser = await User.findOne({ orgId: campaign.clientId }).select("_id email mobile").lean();
      if (cUser) {
        await notify("proof.verified", [{ userId: cUser._id, email: cUser.email, mobile: cUser.mobile }], {
          proofId: id,
          bookingId: p.bookingId,
          inventoryId: p.inventoryId,
        });
      }
    }
  }
  return { proofId: id, status, rejectReason: decision === "reject" ? reason ?? null : null };
}

type ProofDoc = Awaited<ReturnType<typeof uploadProof>>;
export function proofView(cfg: Config, p: ProofDoc, audience: "admin" | "vendor" | "client") {
  return {
    proofId: p._id, campaignId: p.campaignId, bookingId: p.bookingId, workOrderId: p.workOrderId, inventoryId: p.inventoryId, type: p.type,
    url: signFileUrl(cfg, p.fileId), mime: p.mime, uploadedAt: p.uploadedAt, capturedAt: p.capturedAt ?? null,
    gpsSource: p.gpsSource, gpsLabel: gpsLabel({ gpsSource: p.gpsSource as "device" | "none", distanceM: p.distanceM, accuracyM: p.accuracyM }),
    status: p.status, decidedAt: p.decidedAt ?? null,
    submissionId: p.submissionId ?? null, phase: p.phase ?? null,
    ...(audience !== "client" ? {
      installerName: p.installerName ?? null, installerMobile: p.installerMobile ?? null, quantityInstalled: p.quantityInstalled ?? null,
      flags: (p.flags ?? []).map((f) => ({ code: f.code, detail: f.detail ?? null, refProofId: f.refProofId ?? null })), lat: p.lat ?? null, lng: p.lng ?? null, distanceM: p.distanceM ?? null, rejectReason: p.rejectReason ?? null, note: p.note ?? null, vendorId: p.vendorId, scheduleId: p.scheduleId ?? null } : {}),
  };
}

/** Proof slots past their due date with nothing accepted yet (open or rejected). */
export async function overdueSlots(filter: Record<string, unknown> = {}) {
  const today = new Date(toDay(todayIST()));
  const activeWOs = (await WorkOrder.find({ status: { $nin: ["cancelled", "completed"] } }).select("_id").lean()).map((w) => w._id);
  return ProofSchedule.find({ ...filter, workOrderId: { $in: activeWOs }, dueDate: { $lt: today }, status: { $in: ["due", "rejected"] } }).sort({ dueDate: 1 }).lean();
}

/** Daily job: every vendor with overdue proof gets one message that lists it all, and so do the Admins and Operations of each city. */
export async function checkOverdueProofsAndNotify() {
  const slots = await overdueSlots();
  const sites = new Map((await Inventory.find({ _id: { $in: slots.map((s) => s.inventoryId) } }).select("title cityId").lean()).map((i) => [i._id, i]));
  const cityOf = (s: (typeof slots)[number]) => sites.get(s.inventoryId)?.cityId ?? null;
  let notificationsSent = 0;
  const tell = async (to: Recipient[], mine: typeof slots) => {
    if (!to.length) return;
    const line = (s: (typeof slots)[number]) => `${dayText(s.dueDate)}: ${PROOF_TYPE_LABEL[s.type]}, ${sites.get(s.inventoryId)?.title ?? s.inventoryId}, work order ${s.workOrderId}`;
    await notify("proof.overdue", to, { count: mine.length, list: mine.map(line).join("\n") });
    notificationsSent++;
  };
  for (const vendorId of new Set(slots.map((s) => s.vendorId))) await tell(await recipientsForOrgs([vendorId]), slots.filter((s) => s.vendorId === vendorId));
  for (const cityId of new Set(slots.map(cityOf))) await tell(await staffRecipients(["admin", "ops"], [cityId]), slots.filter((s) => cityOf(s) === cityId));
  return { overdueSlotsFound: slots.length, notificationsSent };
}

/* ---------- Issues ---------- */
export async function raiseIssue(req: Request, campaignId: string, input: { workOrderId?: string | undefined; category: string; description: string }) {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const u = req.user!;
  let wo: WO | null = null;
  if (input.workOrderId) {
    wo = await WorkOrder.findOne({ _id: input.workOrderId, bookingId: c.bookingId }).lean<WO>();
    if (!wo) throw notFound("Work order not found on this campaign");
  }
  // Who may raise: Admin; the vendor on this campaign (own work order); the booking's client.
  const allowed = u.role === "admin"
    || (u.role === "vendor" && (wo ? wo.vendorId === u.orgId : await WorkOrder.exists({ bookingId: c.bookingId, vendorId: u.orgId })))
    || (u.role === "client" && c.clientId === u.orgId);
  if (!allowed) throw notFound("Campaign not found");
  const id = await nextId("ISS");
  const issue = await Issue.create({ _id: id, campaignId, bookingId: c.bookingId, workOrderId: wo?._id ?? null, raisedBy: u.userId, raisedByRole: u.role, category: input.category as never, description: input.description });
  if (wo && canRaiseIssueFrom(wo.status as WorkOrderStatus)) {
    await WorkOrder.updateOne({ _id: wo._id, status: wo.status as never }, { $set: { status: "issue_raised", previousStatus: wo.status as never } });
    await ExecutionUpdate.create({ workOrderId: wo._id, fromStatus: wo.status as never, status: "issue_raised", note: `${id}: ${input.description.slice(0, 200)}`, byUser: u.userId });
  }
  await audit(req, { action: "issue.raise", entity: "issue", entityId: id, after: { campaignId, workOrderId: wo?._id ?? null, category: input.category } });
  const admins = await User.find({ role: "admin" }).select("_id email mobile").lean();
  await notify("issue.raised", admins.map((a) => ({ userId: a._id, email: a.email, mobile: a.mobile })), {
    issueId: id,
    campaignId,
    category: input.category,
    description: input.description,
  });
  return issue.toObject();
}

export async function updateIssue(req: Request, id: string, patch: { owner?: string | undefined; dueDate?: string | undefined; status?: "open" | "in_progress" | "resolved" | undefined; resolutionNote?: string | undefined }) {
  const before = await Issue.findById(id).lean();
  if (!before) throw notFound("Issue not found");
  if (before.status === "resolved") throw new AppError(409, "CONFLICT", "This issue is already resolved");
  if (patch.status === "resolved") await assertCorrectiveDone(before);
  const set: Record<string, unknown> = {};
  if (patch.owner !== undefined) set.owner = patch.owner;
  if (patch.dueDate) set.dueDate = new Date(toDay(patch.dueDate));
  if (patch.status) set.status = patch.status;
  if (patch.resolutionNote !== undefined) set.resolutionNote = patch.resolutionNote;
  if (patch.status === "resolved") { set.resolvedAt = new Date(); set.resolvedBy = req.user!.userId; }
  const after = await Issue.findByIdAndUpdate(id, { $set: set }, { returnDocument: "after" }).lean();
  // Resolving the last open issue on a work order returns it to where it was.
  if (patch.status === "resolved" && before.workOrderId && !(await Issue.exists({ workOrderId: before.workOrderId, status: { $ne: "resolved" } }))) {
    const w = await WorkOrder.findOne({ _id: before.workOrderId, status: "issue_raised" }).lean<WO>();
    if (w?.previousStatus) {
      await WorkOrder.updateOne({ _id: w._id, status: "issue_raised" }, { $set: { status: w.previousStatus as never, previousStatus: null } });
      await ExecutionUpdate.create({ workOrderId: w._id, fromStatus: "issue_raised", status: w.previousStatus as never, note: `${id} resolved`, byUser: req.user!.userId });
    }
  }
  await audit(req, { action: "issue.update", entity: "issue", entityId: id, before: { status: before.status, owner: before.owner, dueDate: before.dueDate }, after: { status: after!.status, owner: after!.owner, dueDate: after!.dueDate }, reason: patch.resolutionNote ?? null });
  if (patch.status === "resolved") {
    const raiser = await User.findById(before.raisedBy).select("_id email mobile").lean();
    if (raiser) {
      await notify("issue.resolved", [{ userId: raiser._id, email: raiser.email, mobile: raiser.mobile }], {
        issueId: id,
        resolution: patch.resolutionNote ?? "Issue resolved",
      });
    }
  }
  return after!;
}
