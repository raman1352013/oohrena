import type { Request } from "express";
import { CLOSURE_CHECK_LABEL, type CampaignCloseInput, type CampaignClosureView, type ClosureCheck } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { withTransaction } from "../lib/tx.js";
import { Booking, BookingHistory, Override } from "../models/booking.js";
import { Campaign, Issue } from "../models/execution.js";
import { Payment } from "../models/finance.js";
import { ProofReport } from "../models/proof-report.js";
import { reconcile } from "./finance.js";
import { getSetting } from "./settings.js";

const DAY = 86_400_000;

/** D-10 closure checks, each read from the records. */
export async function campaignClosure(campaignId: string, now = new Date()): Promise<CampaignClosureView> {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const b = await Booking.findById(c.bookingId).select("status").lean();
  const fv = c.finalVerification?.status ?? "pending";
  const openMandatory = await Issue.countDocuments({ campaignId, mandatory: true, status: { $ne: "resolved" } });
  const unverified = await Payment.countDocuments({ bookingId: c.bookingId, status: "unverified" });
  const rec = await reconcile(c.bookingId);
  const failedChecks = rec.checks.filter((x) => !x.ok).map((x) => x.name);
  const vendorDue = rec.vendors.reduce((s, v) => s + Math.max(0, v.balance), 0);
  const financeOk = !failedChecks.length && unverified === 0 && rec.client.balanceDue <= 1 && vendorDue <= 1;
  const latest = await ProofReport.findOne({ campaignId }).sort({ version: -1 }).lean();
  const windowDays = (await getSetting("dispute.window_days")) ?? 5;
  const elapsed = !!latest && now.getTime() - new Date(latest.createdAt as Date).getTime() >= windowDays * DAY;
  const accepted = latest?.acceptance?.decision === "accepted";
  const revision = latest?.acceptance?.decision === "revision_requested";

  const row = (key: ClosureCheck, ok: boolean, detail: string) => ({ key, label: CLOSURE_CHECK_LABEL[key], ok, detail });
  const checks = [
    row("final_verification", fv !== "pending", fv === "pending" ? "Not verified" : fv.replace(/_/g, " ")),
    row("no_open_mandatory", openMandatory === 0, openMandatory ? `${openMandatory} open` : "None open"),
    row("booking_completed", b?.status === "completed" || b?.status === "closed", `Booking is ${b?.status ?? "missing"}`),
    row(
      "finance_reconciled", financeOk,
      financeOk ? "Balanced" : [failedChecks.join("; "), unverified ? `${unverified} payment(s) awaiting verification` : "", rec.client.balanceDue > 1 ? `client owes ₹${Math.round(rec.client.balanceDue)}` : "", vendorDue > 1 ? `₹${Math.round(vendorDue)} still payable to vendors` : ""].filter(Boolean).join("; "),
    ),
    row("report_issued", latest?.completeness === "COMPLETE", latest ? `${latest._id} v${latest.version} ${latest.completeness}` : "No report"),
    row("client_acceptance", accepted || (elapsed && !revision && latest?.completeness === "COMPLETE"), accepted ? "Accepted" : revision ? "Client asked for a revision" : elapsed ? `${windowDays}-day window elapsed` : `Waiting (${windowDays}-day window)`),
  ];
  const closure = (c as { closure?: { by: string; at: Date; note?: string | null; overrideReason?: string | null } | null }).closure ?? null;
  return {
    campaignId, status: c.status as string, checks, ready: checks.every((x) => x.ok),
    closed: closure ? { by: closure.by, at: new Date(closure.at).toISOString(), note: closure.note ?? null, overrideReason: closure.overrideReason ?? null } : null,
  };
}

/** Close the campaign (and its completed booking). Blocked unless every check passes, or Admin overrides with a reason. */
export async function closeCampaign(req: Request, campaignId: string, input: CampaignCloseInput) {
  const view = await campaignClosure(campaignId);
  if (view.closed || view.status === "closed") throw new AppError(409, "INVALID_TRANSITION", "This campaign is already closed");
  if (view.status === "cancelled") throw new AppError(409, "INVALID_TRANSITION", "A cancelled campaign can't be closed");
  const blockers = view.checks.filter((x) => !x.ok).map((x) => `${x.label}: ${x.detail}`);
  if (blockers.length && !input.override) throw new AppError(409, "VERIFICATION_INCOMPLETE", "The campaign can't be closed yet", { blockers });
  const overriding = blockers.length > 0;
  const c = await Campaign.findById(campaignId).lean();
  await withTransaction(async (session) => {
    const r = await Campaign.updateOne(
      { _id: campaignId, status: c!.status },
      { $set: { status: "closed", closure: { by: req.user!.userId, at: new Date(), note: input.note ?? null, overrideReason: overriding ? input.overrideReason : null, checks: view.checks } } },
      { session },
    );
    if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This campaign changed meanwhile; refresh and try again");
    const b = await Booking.findOneAndUpdate({ _id: c!.bookingId, status: "completed" }, { $set: { status: "closed" } }, { session }).lean();
    if (b) await BookingHistory.create([{ bookingId: b._id, fromStatus: "completed", toStatus: "closed", changedBy: req.user!.userId, reason: `Campaign ${campaignId} closed` }], { session });
    if (overriding) {
      await Override.create([{ entity: "campaign", entityId: campaignId, field: "status", oldValue: { status: c!.status, blockers }, newValue: "closed", reason: input.overrideReason!, adminUserId: req.user!.userId }], { session });
    }
    await audit(req, {
      action: overriding ? "campaign.close_override" : "campaign.close", entity: "campaign", entityId: campaignId,
      before: { status: c!.status }, after: { status: "closed", checks: view.checks.map((x) => ({ [x.key]: x.ok })), blockers },
      reason: overriding ? input.overrideReason! : (input.note ?? null),
    }, session);
  });
  return campaignClosure(campaignId);
}
