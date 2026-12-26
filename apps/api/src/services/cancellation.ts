import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  ALL_CLEAR_STATUSES,
  CANCELLATION_STAGES,
  CANCELLATION_STAGE_LABEL,
  SWO_OPEN_STATUSES,
  SWO_STATUS_LABEL,
  SWO_TYPE_LABEL,
  WO_STATUS_LABEL,
  canMoveAllClear,
  cancellationQuote,
  cancellationStageOf,
  fromDay,
  refundDue,
  todayIST,
  type CancellationPreview,
  type CancellationStage,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AllClear } from "../models/all-clear.js";
import { Booking, WorkOrder } from "../models/booking.js";
import { Campaign, ExecutionUpdate, Issue, ProofSchedule } from "../models/execution.js";
import { Payment } from "../models/finance.js";
import { Creative, ServiceWorkOrder } from "../models/service-work-order.js";
import { getSetting } from "./settings.js";

type BookingLike = { _id: string; status: string; start: Date; total: number };

/**
 * D16: which of the six stages a booking has reached, from its own records (no stage is typed by hand):
 * advance paid = a verified client receipt; creative approved = an approved artwork version (CRV-); printing started =
 * a printing service work order in progress or done; installed = a vendor work order installed or later, or an
 * approved Layer 1 installation proof; campaign live = the booking is Live.
 */
export async function stagesReached(b: BookingLike, session?: ClientSession): Promise<Record<CancellationStage, boolean>> {
  const s = session ?? null;
  // One after another: operations inside one transaction must not run in parallel.
  const paid = await Payment.exists({ bookingId: b._id, direction: "client_receipt", status: "verified" }).session(s);
  const creative = await Creative.exists({ bookingId: b._id, status: "approved" }).session(s);
  const printing = await ServiceWorkOrder.exists({ bookingId: b._id, type: "printing", status: { $in: ["in_progress", "completed"] } }).session(s);
  const installedWo = await WorkOrder.exists({ bookingId: b._id, status: { $in: ["installed", "inspection_due", "completed"] } }).session(s);
  const installedProof = installedWo ? null : await ProofSchedule.exists({ bookingId: b._id, type: "before", approvedSubmissionId: { $ne: null } }).session(s);
  return {
    quote_approved: true,
    advance_paid: !!paid,
    creative_approved: !!creative,
    printing_started: !!printing,
    installed: !!installedWo || !!installedProof,
    campaign_live: b.status === "live",
  };
}

/** Today's cancellation fee for a booking (by stage once every stage % is set, by days before start until then). */
export async function cancellationPreview(b: BookingLike, session?: ClientSession, today = todayIST()): Promise<CancellationPreview> {
  const reached = await stagesReached(b, session);
  const fees = await getSetting("cancellation.stage_fee_pct");
  const q = cancellationQuote(b.total, fromDay(b.start.getTime()), today, cancellationStageOf(reached), fees);
  const receipts = await Payment.find({ bookingId: b._id, direction: "client_receipt", status: "verified" }).select("amount").session(session ?? null).lean();
  const received = receipts.reduce((n, p) => n + p.amount, 0);
  return {
    ...q,
    bookingId: b._id,
    total: b.total,
    received,
    refund: Math.round(refundDue(q, received)),
    stages: CANCELLATION_STAGES.map((stage) => ({ stage, label: CANCELLATION_STAGE_LABEL[stage], pct: fees[stage] ?? null, reached: reached[stage] })),
  };
}

const OPEN_ALL_CLEAR = ALL_CLEAR_STATUSES.filter((s) => canMoveAllClear(s, "cancelled"));
/** What vendors and partners read on their records; the client's own reason is for staff (audit log) only. */
export const BOOKING_CANCELLED = "Booking cancelled";

/** The bookings among these records that were cancelled: what still waits for a decision on them is shown as such. */
export async function cancelledAmong(rows: { bookingId: string }[]) {
  return new Set(await Booking.distinct("_id", { _id: { $in: [...new Set(rows.map((r) => r.bookingId))] }, status: "cancelled" }));
}

/**
 * A cancelled booking leaves nobody with work. Vendor and partner work orders, proof dates and All Clear tasks that are
 * still open are cancelled with it, also when the site was installed before the start date (D46), and so is the campaign;
 * exceptions the system raised about that work are resolved. What is finished or approved stays, and what a person
 * raised or uploaded waits for a person. Returns the partner orders it stopped and the work that had already begun.
 */
export async function closeBookingWork(req: Request, bookingId: string, reason: string, session: ClientSession) {
  const by = req.user!.userId;
  const log = (entity: string, action: string, id: string, from: string) =>
    audit(req, { action, entity, entityId: id, before: { status: from }, after: { status: "cancelled", bookingId }, reason }, session);
  const begun: string[] = [];

  // One after another: operations inside one transaction must not run in parallel.
  for (const w of await WorkOrder.find({ bookingId, status: { $nin: ["completed", "cancelled"] } }).session(session).lean()) {
    const reached = w.status === "issue_raised" ? (w.previousStatus ?? "scheduled") : w.status;
    if (reached !== "scheduled") begun.push(`${w._id} (${WO_STATUS_LABEL[reached]})`);
    await WorkOrder.updateOne({ _id: w._id }, { $set: { status: "cancelled" } }, { session });
    await ExecutionUpdate.create([{ workOrderId: w._id, fromStatus: w.status, status: "cancelled", note: BOOKING_CANCELLED, byUser: by }], { session });
    await log("work_order", "workorder.status", w._id, w.status);
  }

  const stopped: { id: string; type: string; vendorId: string }[] = [];
  for (const w of await ServiceWorkOrder.find({ bookingId, status: { $in: [...SWO_OPEN_STATUSES, "completed"] } }).sort({ createdAt: 1 }).session(session).lean()) {
    if (w.status === "in_progress" || w.status === "completed") begun.push(`${w._id} (${SWO_TYPE_LABEL[w.type]}, ${SWO_STATUS_LABEL[w.status]})`);
    if (w.status === "completed") continue;
    await ServiceWorkOrder.updateOne({ _id: w._id }, { $set: { status: "cancelled" }, $push: { history: { from: w.status, to: "cancelled", by, at: new Date(), reason: BOOKING_CANCELLED } } }, { session });
    await log("service_work_order", "service_work_order.cancelled", w._id, w.status);
    stopped.push({ id: w._id, type: SWO_TYPE_LABEL[w.type], vendorId: w.vendorId });
  }

  await ProofSchedule.updateMany({ bookingId, status: { $in: ["due", "uploaded", "rejected"] } }, { $set: { status: "cancelled" } }, { session });
  for (const a of await AllClear.find({ bookingId, status: { $in: OPEN_ALL_CLEAR } }).select("status").session(session).lean()) {
    await AllClear.updateOne({ _id: a._id }, { $set: { status: "cancelled" } }, { session });
    await log("all_clear", "allclear.cancel", a._id, a.status);
  }
  await Issue.updateMany({ bookingId, raisedBy: "SYSTEM", status: { $ne: "resolved" } }, { $set: { status: "resolved", resolutionNote: BOOKING_CANCELLED, resolvedAt: new Date(), resolvedBy: by } }, { session });

  const c = await Campaign.findOneAndUpdate({ bookingId, status: { $in: ["scheduled", "live"] } }, { $set: { status: "cancelled" } }, { session }).select("status").lean();
  if (c) await log("campaign", "campaign.cancel", c._id, c.status);
  return { stopped, begun };
}
