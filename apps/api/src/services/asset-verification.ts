import type { Request } from "express";
import {
  VERIFY_ITEMS,
  allItemsPass,
  dayMs,
  fromDay,
  type ChecklistMarkInput,
  type RoundKind,
  type RiskFlag,
  type RoundDecisionInput,
  type VerificationRoundView,
  type VerifyCaseView,
  type VerifyMethod,
  type VerifyQueueItem,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { withTransaction } from "../lib/tx.js";
import { User, Vendor, VendorUser } from "../models/foundation.js";
import { DuplicateFlag, Inventory, InventoryHistory, type InventoryDoc } from "../models/inventory.js";
import { AssetOwnership } from "../models/partner-network.js";
import { AssetVerification, type AssetVerificationDoc } from "../models/asset-verification.js";
import { SiteGps } from "../models/site-gps.js";
import { toOwnerView } from "./inventory.js";
import { decideListing } from "./listing-decision.js";
import { notify } from "./notifications.js";
import { getPermitView } from "./permit.js";
import { getSetting } from "./settings.js";
import { getSiteGpsView } from "./site-gps.js";
import { AssetReverify } from "../models/asset-reverify.js";
import { nextDueFromToday, reverifyItem, scheduleAfterApproval } from "./reverification.js";

/** Fields an admin writes on a listing as part of deciding it — not an edit of the vendor's data. */
const DECISION_FIELDS = ["status", "indicativePrice", "dataType"];

export function toRoundView(r: AssetVerificationDoc): VerificationRoundView {
  return {
    roundId: r._id,
    inventoryId: r.inventoryId,
    roundNo: r.roundNo,
    kind: ((r as { kind?: string }).kind ?? "first") as RoundKind,
    method: r.method as VerifyMethod,
    verifierId: r.verifierId,
    status: r.status as VerificationRoundView["status"],
    checklist: (r.checklist ?? []).map((c) => ({ item: c.item as never, result: (c.result ?? null) as never, note: c.note ?? null, markedAt: c.markedAt ? c.markedAt.toISOString() : null })),
    reasonCode: r.reasonCode ?? null,
    remarks: r.remarks ?? null,
    startedAt: r.startedAt.toISOString(),
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    nextDue: r.nextDue ? fromDay(r.nextDue.getTime()) : null,
  };
}

/** New vendor (no approved listing yet), typed GPS pin, open duplicate flag. */
async function riskFor(items: Pick<InventoryDoc, "_id" | "vendorId">[]): Promise<Map<string, RiskFlag[]>> {
  const ids = items.map((i) => i._id);
  const vendorIds = [...new Set(items.map((i) => i.vendorId))];
  const [approvedBy, gps, dups] = await Promise.all([
    Inventory.aggregate<{ _id: string }>([{ $match: { vendorId: { $in: vendorIds }, approvedAt: { $ne: null } } }, { $group: { _id: "$vendorId" } }]),
    SiteGps.find({ _id: { $in: ids }, source: "manual" }).select("_id").lean<{ _id: string }[]>(),
    DuplicateFlag.find({ entityType: "inventory", resolution: "open", $or: [{ entityA: { $in: ids } }, { entityB: { $in: ids } }] }).select("entityA entityB").lean(),
  ]);
  const seasoned = new Set(approvedBy.map((x) => x._id));
  const manual = new Set(gps.map((g) => g._id));
  const dupIds = new Set(dups.flatMap((d) => [d.entityA, d.entityB]));
  return new Map(
    items.map((i) => {
      const f: RiskFlag[] = [];
      if (!seasoned.has(i.vendorId)) f.push("new_vendor");
      if (manual.has(i._id)) f.push("manual_gps");
      if (dupIds.has(i._id)) f.push("duplicate");
      return [i._id, f];
    }),
  );
}

/** Pending listings, oldest SLA due first; risky ones first among the same due day. */
export async function verifyQueue(cities: Record<string, unknown> = {}): Promise<VerifyQueueItem[]> {
  const [items, slaDays] = await Promise.all([
    Inventory.find({ status: "pending", ...cities }).select("_id title city category vendorId rate submittedAt").sort({ submittedAt: 1 }).limit(500).lean<InventoryDoc[]>(),
    getSetting("verifier.sla_days"),
  ]);
  const ids = items.map((i) => i._id);
  const [vendors, rounds, risk] = await Promise.all([
    Vendor.find({ _id: { $in: [...new Set(items.map((i) => i.vendorId))] } }).select("_id legalName").lean(),
    AssetVerification.find({ inventoryId: { $in: ids }, status: "open" }).lean<AssetVerificationDoc[]>(),
    riskFor(items),
  ]);
  const now = Date.now();
  const rows = items.map((i): VerifyQueueItem => {
    const due = i.submittedAt ? new Date(i.submittedAt.getTime() + Number(slaDays) * dayMs) : null;
    const r = rounds.find((x) => x.inventoryId === i._id);
    return {
      inventoryId: i._id,
      title: i.title,
      city: i.city,
      category: i.category,
      vendorId: i.vendorId,
      vendorName: vendors.find((v) => v._id === i.vendorId)?.legalName ?? null,
      rate: i.rate,
      submittedAt: i.submittedAt ? i.submittedAt.toISOString() : null,
      slaDue: due ? due.toISOString() : null,
      overdue: !!due && due.getTime() < now,
      risk: risk.get(i._id) ?? [],
      openRound: r
        ? { roundId: r._id, verifierId: r.verifierId, method: r.method as VerifyMethod, passed: r.checklist.filter((c) => c.result === "pass").length, failed: r.checklist.filter((c) => c.result === "fail").length }
        : null,
    };
  });
  return rows.sort((a, b) => (a.slaDue ?? "").localeCompare(b.slaDue ?? "") || b.risk.length - a.risk.length);
}

export async function verifyCase(inventoryId: string): Promise<VerifyCaseView> {
  const i = await Inventory.findById(inventoryId).lean<InventoryDoc>();
  if (!i) throw notFound("Listing not found");
  const [vendor, gps, permit, owner, rounds, risk, reasons, required, reverify] = await Promise.all([
    Vendor.findById(i.vendorId).select("_id legalName kycStatus").lean(),
    getSiteGpsView(i),
    getPermitView(i._id),
    AssetOwnership.findById(i._id).lean(),
    AssetVerification.find({ inventoryId: i._id }).sort({ roundNo: -1 }).lean<AssetVerificationDoc[]>(),
    riskFor([i]),
    getSetting("verifier.reject_reasons"),
    getSetting("verifier.checklist_required"),
    reverifyItem(i._id),
  ]);
  const o = toOwnerView(i);
  return {
    listing: {
      inventoryId: o.inventoryId, title: o.title, category: o.category, categoryName: o.categoryName, status: o.status, city: o.city, locality: o.locality ?? null,
      address: o.address ?? null, landmark: o.landmark, lat: o.lat, lng: o.lng, attributes: (o.attributes ?? {}) as Record<string, unknown>,
      faces: o.faces, illumination: o.illumination, rate: o.rate, pricingUnit: o.pricingUnit,
      submittedAt: o.submittedAt ? new Date(o.submittedAt).toISOString() : null,
      photos: o.photos.map((p) => ({ fileId: p.fileId, url: p.url, kind: p.kind as never, capturedAt: p.capturedAt ? new Date(p.capturedAt).toISOString() : null, uploadedAt: new Date(p.uploadedAt).toISOString() })),
    },
    vendor: { vendorId: i.vendorId, legalName: vendor?.legalName ?? null, kycStatus: vendor?.kycStatus ?? null },
    gps: gps as VerifyCaseView["gps"],
    permit: permit as VerifyCaseView["permit"],
    owner: owner ? { ownerType: owner.ownerType, ownerName: owner.ownerName ?? null, status: owner.status, authorisedUntil: owner.authorisedUntil ? fromDay(owner.authorisedUntil.getTime()) : null } : null,
    risk: risk.get(i._id) ?? [],
    rounds: rounds.map(toRoundView),
    rejectReasons: (reasons ?? []) as string[],
    checklistRequired: !!required,
    reverify,
  };
}

/**
 * D12 conflict of interest: the verifier is on the vendor's team, shares the vendor owner's email or mobile,
 * or has edited this listing's data.
 */
async function conflictOfInterest(verifierId: string, i: InventoryDoc): Promise<string | null> {
  const [member, verifier, vendor, edited] = await Promise.all([
    VendorUser.exists({ vendorId: i.vendorId, userId: verifierId }),
    User.findById(verifierId).select("email mobile").lean(),
    Vendor.findById(i.vendorId).select("userId").lean(),
    InventoryHistory.exists({ inventoryId: i._id, changedBy: verifierId, field: { $nin: DECISION_FIELDS } }),
  ]);
  if (member) return "You are on this vendor's team";
  if (edited) return "You edited this listing, so someone else must verify it";
  if (vendor?.userId && verifier) {
    const owner = await User.findById(vendor.userId).select("email mobile").lean();
    if (owner && ((owner.email && owner.email === verifier.email) || (owner.mobile && owner.mobile === verifier.mobile))) return "You share contact details with this vendor";
  }
  return null;
}

export async function startRound(req: Request, inventoryId: string, method: VerifyMethod) {
  const verifierId = req.user!.userId;
  const i = await Inventory.findById(inventoryId).lean<InventoryDoc>();
  if (!i) throw notFound("Listing not found");
  // V1.17: a live listing gets a re-verification round; it stays live while the round runs.
  if (i.status !== "pending" && i.status !== "approved") throw new AppError(409, "INVALID_TRANSITION", `Only listings waiting for review, or live listings due for re-verification, can be verified (this one is ${i.status})`);
  const kind: RoundKind = i.status === "approved" ? "reverify" : "first";
  const coi = await conflictOfInterest(verifierId, i);
  if (coi) throw new AppError(409, "CONFLICT", coi);
  return withTransaction(async (session) => {
    const open = await AssetVerification.findOne({ inventoryId, status: "open" }).session(session).lean<AssetVerificationDoc>();
    if (open) {
      // A round left open from before the vendor withdrew and resubmitted is stale; anything else is in progress.
      if (i.submittedAt && open.startedAt < i.submittedAt) {
        await AssetVerification.updateOne({ _id: open._id, status: "open" }, { $set: { status: "cancelled", decidedAt: new Date(), remarks: "Listing was resubmitted" } }, { session });
      } else {
        throw new AppError(409, "CONFLICT", "A verification round is already open for this listing");
      }
    }
    const last = await AssetVerification.findOne({ inventoryId }).sort({ roundNo: -1 }).select("roundNo").session(session).lean();
    const doc = {
      _id: await nextId("AVR", session),
      inventoryId,
      vendorId: i.vendorId,
      roundNo: (last?.roundNo ?? 0) + 1,
      kind,
      method,
      verifierId,
      status: "open" as const,
      checklist: VERIFY_ITEMS.map((item) => ({ item, result: null, note: null, markedAt: null })),
      startedAt: new Date(),
    };
    await AssetVerification.create([doc], { session });
    await audit(req, { action: "asset_verification.start", entity: "asset_verification", entityId: doc._id, after: { inventoryId, roundNo: doc.roundNo, kind, method } }, session);
    return toRoundView((await AssetVerification.findById(doc._id).session(session).lean<AssetVerificationDoc>())!);
  });
}

/** The round must be open, belong to the caller, and its listing must still be pending. */
async function ownOpenRound(req: Request, roundId: string) {
  const r = await AssetVerification.findById(roundId).lean<AssetVerificationDoc>();
  if (!r) throw notFound("Verification round not found");
  if (r.verifierId !== req.user!.userId) throw forbidden("Only the verifier who opened this round can work on it");
  if (r.status !== "open") throw new AppError(409, "INVALID_TRANSITION", "This round is already closed");
  const i = await Inventory.findById(r.inventoryId).select("status").lean();
  if ((r.kind ?? "first") === "reverify") {
    if (i?.status !== "approved") throw new AppError(409, "CONFLICT", "The listing is no longer live; this re-verification round can't continue");
  } else if (i?.status !== "pending") {
    throw new AppError(409, "CONFLICT", "The listing is no longer waiting for review; start a new round when it is resubmitted");
  }
  return r;
}

export async function markItem(req: Request, roundId: string, m: ChecklistMarkInput) {
  const r = await ownOpenRound(req, roundId);
  const row = r.checklist.find((c) => c.item === m.item)!;
  const note = m.note ?? null;
  const updated = await AssetVerification.findOneAndUpdate(
    { _id: r._id, status: "open", "checklist.item": m.item },
    { $set: { "checklist.$.result": m.result, "checklist.$.note": note, "checklist.$.markedAt": new Date() } },
    { returnDocument: "after" },
  ).lean<AssetVerificationDoc>();
  if (!updated) throw new AppError(409, "CONFLICT", "This round changed; refresh and try again");
  await audit(req, { action: "asset_verification.mark", entity: "asset_verification", entityId: r._id, before: { item: m.item, result: row?.result ?? null }, after: { item: m.item, result: m.result, note } });
  return toRoundView(updated);
}

/**
 * Close the round and apply the listing decision in one transaction. Approve needs every item passed and sets
 * the re-verification due date (today + reverify.cycle_days). Reject / correction need a listed reason code.
 */
export async function decideRound(req: Request, cfg: Config, roundId: string, d: RoundDecisionInput) {
  const r = await ownOpenRound(req, roundId);
  if (d.result === "approved" && !allItemsPass(r.checklist as never)) throw new AppError(409, "CONFLICT", "Every checklist item must pass before approving");
  if (d.result !== "approved") {
    const codes = ((await getSetting("verifier.reject_reasons")) ?? []) as string[];
    if (!codes.includes(d.reasonCode!)) throw badRequest("Pick a reason from the list", { fieldErrors: { reasonCode: ["Pick a reason from the list"] } });
  }
  if ((r.kind ?? "first") === "reverify") return decideReverifyRound(req, r, d);
  const nextDue = d.result === "approved" ? await nextDueFromToday() : null;
  return withTransaction(async (session) => {
    const decision = d.result === "approved" ? "approve" : d.result === "rejected" ? "reject" : "correction";
    const reason = d.result === "approved" ? (d.remarks ?? null) : `${d.reasonCode}: ${d.remarks}`;
    const listing = await decideListing(req, cfg, r.inventoryId, { decision, reason, indicativePrice: d.indicativePrice, gpsNote: d.gpsNote }, session, r._id);
    const closed = await AssetVerification.findOneAndUpdate(
      { _id: r._id, status: "open" },
      { $set: { status: d.result, reasonCode: d.reasonCode ?? null, remarks: d.remarks ?? null, decidedAt: new Date(), nextDue } },
      { returnDocument: "after", session },
    ).lean<AssetVerificationDoc>();
    if (!closed) throw new AppError(409, "CONFLICT", "This round changed; refresh and try again");
    await audit(req, { action: `asset_verification.${d.result}`, entity: "asset_verification", entityId: r._id, after: { inventoryId: r.inventoryId, result: d.result, reasonCode: d.reasonCode ?? null, nextDue: nextDue ? fromDay(nextDue.getTime()) : null }, reason: d.remarks ?? null }, session);
    return { round: toRoundView(closed), listing: listing.view };
  });
}

/**
 * V1.17: a re-verification round on a live listing. Approve (every item passed) starts a new cycle and the listing
 * stays live; a correction keeps the due date and tells the vendor what to fix. Reject isn't offered here: a live
 * listing that must leave the marketplace is suspended from Admin → Listings, which keeps its own reason and audit.
 */
async function decideReverifyRound(req: Request, r: AssetVerificationDoc, d: RoundDecisionInput) {
  if (d.result === "rejected") throw new AppError(409, "INVALID_TRANSITION", "A re-verification can be approved or sent for correction; suspend the listing if it must leave the marketplace");
  return withTransaction(async (session) => {
    const nextDue = d.result === "approved" ? await scheduleAfterApproval(r.inventoryId, r.vendorId, session, r._id) : null;
    if (d.result === "correction_requested") {
      await AssetReverify.updateOne({ _id: r.inventoryId }, { $set: { requestedAt: null, requestedBy: null, requestSource: null, requestReason: null } }, { session });
    }
    const closed = await AssetVerification.findOneAndUpdate(
      { _id: r._id, status: "open" },
      { $set: { status: d.result, reasonCode: d.reasonCode ?? null, remarks: d.remarks ?? null, decidedAt: new Date(), nextDue } },
      { returnDocument: "after", session },
    ).lean<AssetVerificationDoc>();
    if (!closed) throw new AppError(409, "CONFLICT", "This round changed; refresh and try again");
    await audit(req, { action: `asset_verification.${d.result}`, entity: "asset_verification", entityId: r._id, after: { inventoryId: r.inventoryId, kind: "reverify", result: d.result, reasonCode: d.reasonCode ?? null, nextDue: nextDue ? fromDay(nextDue.getTime()) : null }, reason: d.remarks ?? null }, session);
    return closed;
  }).then(async (closed) => {
    const [inv, vUser, sched] = await Promise.all([
      Inventory.findById(r.inventoryId).lean<InventoryDoc>(),
      User.findOne({ orgId: r.vendorId }).select("_id email mobile").lean(),
      AssetReverify.findById(r.inventoryId).select("dueOn").lean(),
    ]);
    if (vUser && d.result === "correction_requested") {
      await notify("reverify.correction", [{ userId: vUser._id, email: vUser.email, mobile: vUser.mobile }], {
        inventoryId: r.inventoryId,
        title: inv?.title ?? "",
        reason: `${d.reasonCode}: ${d.remarks}`,
        dueOn: sched?.dueOn ? fromDay(sched.dueOn.getTime()) : "the due date",
      });
    }
    return { round: toRoundView(closed), listing: toOwnerView(inv!) };
  });
}
