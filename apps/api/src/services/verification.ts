import type { Request } from "express";
import {
  layer1StatusOf,
  type AllClearStatus, type CampaignVerification, type CorrectiveInput, type FinalVerificationInput, type FinalVerificationStatus,
  type IssueTriageInput, type Layer1State, type MonitoringStatus, type SiteVerification,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { withTransaction } from "../lib/tx.js";
import { AllClear } from "../models/all-clear.js";
import { Booking, Override } from "../models/booking.js";
import { Campaign, Issue, ProofSchedule } from "../models/execution.js";
import { Inventory } from "../models/inventory.js";
import { MonitoringInspection } from "../models/monitoring.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { issueServiceWorkOrder } from "../routes/service-work-orders.js";

const OPEN_SWO = ["issued", "accepted", "in_progress"] as const;
/** Rank so a site with several monitoring reports shows the best one. */
const L3_RANK: Record<MonitoringStatus, number> = { verified: 3, submitted: 2, rejected: 1 };

/** Admin/Ops see any campaign; a client sees only their own (others: 404). */
export async function loadCampaignFor(req: Request, id: string) {
  const c = await Campaign.findById(id).lean();
  const u = req.user!;
  if (!c || (u.role === "client" && c.clientId !== u.orgId)) throw notFound("Campaign not found");
  return c;
}

/**
 * Blueprint §15.4: a site is ready when Layer 1 is approved, Layer 2 is verified, Layer 3 is verified when the
 * campaign requires it, and no mandatory exception is open for the site (or for the whole campaign).
 */
export async function campaignVerification(campaignId: string, audience: "staff" | "client"): Promise<CampaignVerification> {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const b = await Booking.findById(c.bookingId).select("items").lean();
  const siteIds = [...new Set((b?.items ?? []).map((i) => i.inventoryId))];
  const [slots, alcs, mons, issues, invs] = await Promise.all([
    ProofSchedule.find({ campaignId, type: "before" }).select("inventoryId status").lean(),
    AllClear.find({ campaignId }).select("inventoryId status").lean(),
    MonitoringInspection.find({ bookingId: c.bookingId }).select("inventoryId status").lean(),
    Issue.find({ campaignId }).lean(),
    Inventory.find({ _id: { $in: siteIds } }).select("title").lean(),
  ]);
  const title = new Map(invs.map((i) => [i._id, i.title as string]));
  const openMandatory = issues.filter((i) => i.mandatory && i.status !== "resolved");

  const sites: SiteVerification[] = siteIds.map((inv) => {
    const siteSlots = slots.filter((s) => s.inventoryId === inv);
    const layer1: Layer1State = siteSlots.some((s) => s.status === "verified")
      ? "approved"
      : siteSlots[0] ? (layer1StatusOf(siteSlots[0].status as never) as Layer1State) : "missing";
    const layer2 = (alcs.find((a) => a.inventoryId === inv)?.status as AllClearStatus | undefined) ?? "not_started";
    const siteMons = mons.filter((m) => m.inventoryId === inv).map((m) => m.status as MonitoringStatus).sort((x, y) => L3_RANK[y] - L3_RANK[x]);
    const layer3: SiteVerification["layer3"] = siteMons[0] ?? (c.layer3Required ? "not_started" : "not_required");
    const mandatory = openMandatory.filter((i) => !i.inventoryId || i.inventoryId === inv).map((i) => i._id);
    const blockers: string[] = [];
    if (layer1 !== "approved") blockers.push("Layer 1 installation proof not approved");
    if (layer2 !== "verified") blockers.push("Layer 2 All Clear not verified");
    if (c.layer3Required && layer3 !== "verified") blockers.push("Layer 3 monitoring not verified");
    for (const id of mandatory) blockers.push(`Mandatory exception ${id} is open`);
    return { inventoryId: inv, title: title.get(inv) ?? null, layer1, layer2, layer3, openMandatoryIssues: mandatory, blockers };
  });
  const blockers = sites.flatMap((s) => s.blockers.map((x) => `${s.inventoryId}: ${x}`));
  if (!sites.length) blockers.push("This campaign has no sites");
  const fv = c.finalVerification;
  const shown = audience === "client" ? issues.filter((i) => i.clientVisible) : issues;
  return {
    campaignId: c._id, bookingId: c.bookingId, layer3Required: !!c.layer3Required,
    final: {
      status: (fv?.status ?? "pending") as FinalVerificationStatus, by: audience === "staff" ? (fv?.by ?? null) : null,
      at: fv?.at ? fv.at.toISOString() : null, note: fv?.note ?? null, overrideReason: audience === "staff" ? (fv?.overrideReason ?? null) : null,
    },
    sites,
    exceptions: shown.map((i) => ({
      issueId: i._id, inventoryId: i.inventoryId ?? null, category: i.category, status: i.status, mandatory: !!i.mandatory,
      text: audience === "client" ? (i.clientNote ?? "") : i.description,
    })),
    ready: blockers.length === 0,
    blockers,
  };
}

export async function setVerificationConfig(req: Request, campaignId: string, input: { layer3Required: boolean; reason: string }) {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  if (c.finalVerification?.status && c.finalVerification.status !== "pending") throw new AppError(409, "INVALID_TRANSITION", "This campaign is already finally verified");
  await Campaign.updateOne({ _id: c._id }, { $set: { layer3Required: input.layer3Required } });
  await audit(req, { action: "campaign.verification_config", entity: "campaign", entityId: c._id, before: { layer3Required: !!c.layer3Required }, after: { layer3Required: input.layer3Required }, reason: input.reason });
  return campaignVerification(c._id, "staff");
}

/**
 * Admin final verification. Incomplete → 409 VERIFICATION_INCOMPLETE with the blockers, unless the Super Admin
 * overrides with a reason (D-11): that writes an Override row and the audit log, and is labelled as an override.
 */
export async function finalVerify(req: Request, campaignId: string, input: FinalVerificationInput) {
  const summary = await campaignVerification(campaignId, "staff");
  if (summary.final.status !== "pending") throw new AppError(409, "INVALID_TRANSITION", "This campaign is already finally verified");
  if (!summary.ready && !input.override) {
    throw new AppError(409, "VERIFICATION_INCOMPLETE", "Final verification is blocked until every site is complete", { blockers: summary.blockers });
  }
  const overriding = !summary.ready;
  const status: FinalVerificationStatus = overriding ? "verified_with_override" : "verified";
  const basis = summary.sites.map((s) => ({ inventoryId: s.inventoryId, layer1: s.layer1, layer2: s.layer2, layer3: s.layer3, openMandatoryIssues: s.openMandatoryIssues }));
  await withTransaction(async (session) => {
    const r = await Campaign.updateOne(
      { _id: campaignId, "finalVerification.status": { $in: ["pending", null] } },
      { $set: { finalVerification: { status, by: req.user!.userId, at: new Date(), note: input.note ?? null, overrideReason: overriding ? input.overrideReason : null, basis } } },
      { session },
    );
    if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This campaign changed meanwhile; refresh and try again");
    if (overriding) {
      await Override.create([{ entity: "campaign", entityId: campaignId, field: "finalVerification", oldValue: { status: "pending", blockers: summary.blockers }, newValue: status, reason: input.overrideReason!, adminUserId: req.user!.userId }], { session });
    }
    await audit(req, {
      action: overriding ? "campaign.final_verify_override" : "campaign.final_verify", entity: "campaign", entityId: campaignId,
      before: { status: "pending" }, after: { status, basis, blockers: overriding ? summary.blockers : [] },
      reason: overriding ? input.overrideReason! : (input.note ?? null),
    }, session);
  });
  return campaignVerification(campaignId, "staff");
}

/** Admin/Ops triage an exception: site, mandatory flag, client-safe text and who bears the cost. */
export async function triageIssue(req: Request, issueId: string, input: IssueTriageInput) {
  const i = await Issue.findById(issueId).lean();
  if (!i) throw notFound("Issue not found");
  if (i.status === "resolved") throw new AppError(409, "INVALID_TRANSITION", "This issue is already resolved");
  if (input.inventoryId) {
    const b = await Booking.findById(i.bookingId).select("items").lean();
    if (!b?.items.some((x) => x.inventoryId === input.inventoryId)) throw badRequest("That site is not in this campaign", { fieldErrors: { inventoryId: ["Not in this campaign"] } });
  }
  const set = {
    ...(input.inventoryId !== undefined ? { inventoryId: input.inventoryId } : {}),
    mandatory: input.mandatory, clientVisible: input.clientVisible, clientNote: input.clientVisible ? (input.clientNote ?? null) : null,
    costResponsibility: input.costResponsibility, triagedBy: req.user!.userId, triagedAt: new Date(),
  };
  const after = await Issue.findOneAndUpdate({ _id: i._id, status: { $ne: "resolved" } }, { $set: set }, { returnDocument: "after" }).lean();
  if (!after) throw new AppError(409, "CONFLICT", "This issue changed meanwhile; refresh and try again");
  await audit(req, {
    action: "issue.triage", entity: "issue", entityId: i._id,
    before: { inventoryId: i.inventoryId ?? null, mandatory: !!i.mandatory, clientVisible: !!i.clientVisible, costResponsibility: i.costResponsibility ?? "undecided" },
    after: { inventoryId: after.inventoryId ?? null, mandatory: after.mandatory, clientVisible: after.clientVisible, costResponsibility: after.costResponsibility },
    reason: input.reason,
  });
  return after;
}

/** Corrective work for an exception: a P-6 service work order linked to it. The original evidence stays as it is. */
export async function issueCorrective(req: Request, issueId: string, input: CorrectiveInput) {
  const i = await Issue.findById(issueId).lean();
  if (!i) throw notFound("Issue not found");
  if (i.status === "resolved") throw new AppError(409, "INVALID_TRANSITION", "This issue is already resolved");
  const inventoryIds = input.inventoryIds ?? (i.inventoryId ? [i.inventoryId] : []);
  if (!inventoryIds.length) throw badRequest("Choose the sites to correct", { fieldErrors: { inventoryIds: ["Choose at least one site"] } });
  const swo = await issueServiceWorkOrder(req, {
    type: input.type, bookingId: i.bookingId, inventoryIds, vendorId: input.vendorId,
    instructions: `Corrective for ${i._id}: ${input.instructions}`, ...(input.dueDate ? { dueDate: input.dueDate } : {}),
  }, { issueId: i._id });
  const swoId = (swo as { _id: string })._id;
  await Issue.updateOne(
    { _id: i._id },
    { $push: { correctiveWorkOrderIds: swoId }, ...(i.status === "open" ? { $set: { status: "in_progress" } } : {}) },
  );
  await audit(req, { action: "issue.corrective", entity: "issue", entityId: i._id, after: { serviceWorkOrderId: swoId, type: input.type, vendorId: input.vendorId, inventoryIds } });
  return { issueId: i._id, serviceWorkOrderId: swoId };
}

/** An exception can't be closed while its corrective work is still open (Blueprint §16: Admin approval closes it). */
export async function assertCorrectiveDone(issue: { _id: string; correctiveWorkOrderIds?: string[] | null }) {
  const ids = issue.correctiveWorkOrderIds ?? [];
  if (!ids.length) return;
  const open = await ServiceWorkOrder.find({ _id: { $in: ids }, status: { $in: [...OPEN_SWO] as never } }, { _id: 1 }).lean<{ _id: string }[]>();
  if (open.length) throw new AppError(409, "INVALID_TRANSITION", "Corrective work is still open", { open: open.map((o) => o._id) });
}
