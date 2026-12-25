import type { ClientSession } from "mongoose";
import {
  CANCELLATION_STAGES,
  CANCELLATION_STAGE_LABEL,
  cancellationQuote,
  cancellationStageOf,
  fromDay,
  refundDue,
  todayIST,
  type CancellationPreview,
  type CancellationStage,
} from "@oohrena/shared";
import { WorkOrder } from "../models/booking.js";
import { ProofSchedule } from "../models/execution.js";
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
