import type { Request } from "express";
import { CAMPAIGN_STAGE_LABEL, CLOSURE_CHECK_LABEL, rupees, type CampaignCloseInput, type CampaignClosureView, type ClosureCheck } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { withTransaction } from "../lib/tx.js";
import { Booking, BookingHistory, Override, WorkOrder } from "../models/booking.js";
import { Campaign, Issue } from "../models/execution.js";
import { Payment } from "../models/finance.js";
import { ProofReport } from "../models/proof-report.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { missingStages } from "./campaign-stages.js";
import { reconcile } from "./finance.js";
import { getSetting } from "./settings.js";
import { campaignVerification } from "./verification.js";

const DAY = 86_400_000;
const OPEN_SWO = ["issued", "accepted", "in_progress"] as const;
const list = (ids: string[]) => (ids.length > 3 ? `${ids.slice(0, 3).join(", ")} +${ids.length - 3} more` : ids.join(", "));

/**
 * D-10 closure checklist, each row read from the records. Founder D-10 (13 Dec 2026) lists eight conditions:
 * work orders, Layer 1 proof, All Clear, monitoring where required, exceptions, finance, report, client acceptance
 * (or the window). Admin final verification and the booking period are checked as well.
 */
export async function campaignClosure(campaignId: string, now = new Date()): Promise<CampaignClosureView> {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const b = await Booking.findById(c.bookingId).select("status").lean();
  const fv = c.finalVerification?.status ?? "pending";
  const [wos, openSwos, issues, ver] = await Promise.all([
    WorkOrder.find({ bookingId: c.bookingId }).select("_id status").lean(),
    ServiceWorkOrder.find({ bookingId: c.bookingId, status: { $in: [...OPEN_SWO] as never } }).select("_id status").lean(),
    Issue.find({ campaignId }).select("_id status mandatory").lean(),
    campaignVerification(campaignId, "staff"),
  ]);
  const openWos = wos.filter((w) => w.status !== "completed" && w.status !== "cancelled");
  const woOk = wos.some((w) => w.status === "completed") && !openWos.length && !openSwos.length;
  const open = [...openWos, ...openSwos].map((w) => `${w._id} ${String(w.status).replace(/_/g, " ")}`);
  const sites = ver.sites;
  const notL1 = sites.filter((s) => s.layer1 !== "approved").map((s) => s.inventoryId);
  const notL2 = sites.filter((s) => s.layer2 !== "verified").map((s) => s.inventoryId);
  const l3Required = !!c.layer3Required;
  const notL3 = l3Required ? sites.filter((s) => s.layer3 !== "verified").map((s) => s.inventoryId) : [];
  const openIssues = issues.filter((i) => i.status !== "resolved");
  const openMandatory = openIssues.filter((i) => i.mandatory).length;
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

  const missing = (await missingStages(campaignId)).filter((s) => s !== "verification"); // final verification has its own line

  const row = (key: ClosureCheck, ok: boolean, detail: string) => ({ key, label: CLOSURE_CHECK_LABEL[key], ok, detail });
  const checks = [
    row("work_orders_completed", woOk, !wos.length ? "No work orders" : open.length ? `Open: ${list(open)}` : woOk ? `${wos.length} completed` : "No work order completed"),
    row("proof_verified", sites.length > 0 && !notL1.length, !sites.length ? "No sites" : notL1.length ? `Not approved: ${list(notL1)}` : `${sites.length} site(s) approved`),
    row("all_clear_verified", sites.length > 0 && !notL2.length, !sites.length ? "No sites" : notL2.length ? `Not verified: ${list(notL2)}` : `${sites.length} site(s) verified`),
    row("monitoring_verified", !l3Required || (sites.length > 0 && !notL3.length), !l3Required ? "Not required for this campaign" : notL3.length ? `Not verified: ${list(notL3)}` : "Verified"),
    row("exceptions_resolved", openIssues.length === 0, openIssues.length ? `${openIssues.length} open${openMandatory ? ` (${openMandatory} mandatory)` : ""}` : "None open"),
    row(
      "finance_reconciled", financeOk,
      financeOk ? "Balanced" : [failedChecks.join("; "), unverified ? `${unverified} payment(s) awaiting verification` : "", rec.client.balanceDue > 1 ? `client owes ${rupees(Math.round(rec.client.balanceDue))}` : "", vendorDue > 1 ? `${rupees(Math.round(vendorDue))} still payable to vendors` : ""].filter(Boolean).join("; "),
    ),
    row("report_issued", latest?.completeness === "COMPLETE", latest ? `${latest._id} v${latest.version} ${latest.completeness}` : "No report"),
    row("client_acceptance", accepted || (elapsed && !revision && latest?.completeness === "COMPLETE"), accepted ? "Accepted" : revision ? "Client asked for a revision" : elapsed ? `${windowDays}-day window elapsed` : `Waiting (${windowDays}-day window)`),
    row("final_verification", fv !== "pending", fv === "pending" ? "Not verified" : fv.replace(/_/g, " ")),
    row("booking_completed", b?.status === "completed" || b?.status === "closed", `Booking is ${b?.status ?? "missing"}`),
    row("stages_in_order", !missing.length, missing.length ? `Not recorded: ${missing.map((s) => CAMPAIGN_STAGE_LABEL[s]).join(", ")}` : "Recorded"),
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
