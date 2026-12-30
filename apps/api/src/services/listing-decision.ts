import type { Request } from "express";
import type { ClientSession } from "mongoose";
import { LISTING_TRANSITIONS, dayText, fromDay, todayIST, type ErrorFix, type ListingStatus } from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { AssetOwnership } from "../models/partner-network.js";
import { AssetVerification } from "../models/asset-verification.js";
import { toOwnerView, writeHistory } from "./inventory.js";
import { currentMediaRates } from "./media-rates.js";
import { notify } from "./notifications.js";
import { assertNotOwn } from "./own-work.js";
import { assertPermitValidToday } from "./permit.js";
import { assertGpsReady } from "./site-gps.js";
import { scheduleAfterApproval } from "./reverification.js";

export type ListingDecision = "approve" | "reject" | "suspend" | "reinstate" | "correction";
const NEXT: Record<ListingDecision, ListingStatus> = { approve: "approved", reject: "rejected", suspend: "suspended", reinstate: "approved", correction: "correction_requested" };

/** An ownership problem names the admin screen that solves it; the page shows that as a link beside the message. */
const ownershipProblem = (inventoryId: string, message: string) => {
  const fix: ErrorFix = { tab: "ownership", show: inventoryId, label: "Open Site Ownership" };
  return new AppError(409, "CONFLICT", message, { fix });
};

/**
 * Admin decision on a listing (moved here from routes/admin-inventory.ts so the V1.13 verifier console uses the
 * same gates): approve needs approved KYC, a valid permit, a verified site GPS or a GPS note (D43) and a declared owner. Runs inside the caller's
 * transaction. `fromRound` is set when the decision comes from a verification round; otherwise any open round
 * for the listing is cancelled, because the listing has left the state it was being verified in.
 */
export async function decideListing(
  req: Request,
  cfg: Config,
  inventoryId: string,
  d: { decision: ListingDecision; reason?: string | null; indicativePrice?: number; gpsNote?: string | null },
  session: ClientSession,
  fromRound?: string,
) {
  const { decision, indicativePrice } = d;
  const reason = d.reason ?? null;
  const i = await Inventory.findById(inventoryId).session(session).lean<InventoryDoc>();
  if (!i) throw notFound("Listing not found");
  const from = i.status as ListingStatus;
  const to = NEXT[decision];
  if (!LISTING_TRANSITIONS[from].includes(to)) throw new AppError(409, "INVALID_TRANSITION", `Can't ${decision} a listing that is ${from}`);
  if (decision === "approve") assertNotOwn(req, i.createdBy);
  if (to === "approved") {
    const v = await Vendor.findById(i.vendorId).session(session).lean();
    if (v?.kycStatus !== "approved") throw new AppError(409, "CONFLICT", "Approve the vendor's KYC before approving their listings");
    // Priority 1: a live listing always belongs to a city of the master (filters, reports and city limits depend on it).
    if (decision === "approve" && !i.cityId) throw new AppError(409, "CONFLICT", `"${i.city}" isn't linked to the city master yet. Link it in Cities, then approve`);
    await assertPermitValidToday(i._id, session);
    // V1.9 + D43: a verified site GPS, or an Admin's GPS note to approve from the office without one.
    if (decision === "approve") await assertGpsReady(req, i, session, d.gpsNote);
    // T-015: ownership or a valid owner authorisation must be on record (P-2), never rejected.
    const own = await AssetOwnership.findById(i._id).session(session).lean();
    if (!own) throw ownershipProblem(i._id, "Declare who owns this site (Site ownership) before approving it");
    if (own.status === "rejected") throw ownershipProblem(i._id, "The ownership declaration for this site was rejected; it can't be approved");
    if (own.ownerType === "third_party" && own.authorisedUntil && fromDay(own.authorisedUntil.getTime()) < todayIST()) {
      throw ownershipProblem(i._id, `The owner's authorisation ended on ${dayText(own.authorisedUntil)}`);
    }
    // G-08: the declaration and its document must be verified first (Admin / Verifier → Site ownership).
    if (own.status !== "verified") throw ownershipProblem(i._id, "Verify the site ownership and its document (Site ownership) before approving this listing");
  }
  const set: Record<string, unknown> = { status: to, statusReason: reason };
  if (to === "approved") {
    set.approvedBy = req.user!.userId;
    set.approvedAt = new Date();
    // D41 (owner, 24 Dec 2026): no OOHRENA margin on media, so the starting price is the vendor's own rate; the marketplace
    // shows a price only once a media rate is approved (D45), and then that rate, whatever was sent with this decision.
    const inUse = (await currentMediaRates([i._id])).get(i._id);
    set.indicativePrice = inUse?.clientRate ?? indicativePrice ?? i.indicativePrice ?? i.rate;
    // Approval verifies a real listing unless an admin has explicitly marked it as DEMO.
    if (i.dataType !== "DEMO") set.dataType = "VERIFIED";
  }
  const updated = await Inventory.findOneAndUpdate({ _id: i._id, status: from }, { $set: set }, { returnDocument: "after", session }).lean<InventoryDoc>();
  if (!updated) throw new AppError(409, "CONFLICT", "Listing changed while deciding; refresh and try again");
  const changes: { field: string; old: unknown; new: unknown; reason?: string | null }[] = [{ field: "status", old: from, new: to, reason }];
  if (set.indicativePrice !== undefined && set.indicativePrice !== i.indicativePrice) changes.push({ field: "indicativePrice", old: i.indicativePrice ?? null, new: set.indicativePrice });
  if (set.dataType && set.dataType !== i.dataType) changes.push({ field: "dataType", old: i.dataType ?? null, new: set.dataType });
  await writeHistory(i._id, changes, req.user!.userId, i.version, session);
  await audit(req, { action: `inventory.${decision}`, entity: "inventory", entityId: i._id, before: { status: from, indicativePrice: i.indicativePrice ?? null, dataType: i.dataType ?? null }, after: { status: to, indicativePrice: updated.indicativePrice ?? null, dataType: updated.dataType ?? null, roundId: fromRound ?? null }, reason }, session);
  // V1.17: an approval (not a reinstatement) starts the re-verification cycle.
  if (decision === "approve") await scheduleAfterApproval(i._id, i.vendorId, session, fromRound ?? null);
  if (!fromRound) {
    await AssetVerification.updateOne({ inventoryId: i._id, status: "open" }, { $set: { status: "cancelled", decidedAt: new Date(), remarks: `Listing ${to} outside the console` } }, { session });
  }
  const vUser = await User.findOne({ orgId: i.vendorId }).select("_id email mobile").session(session).lean();
  if (vUser) {
    await notify("inventory.decision", [{ userId: vUser._id, email: vUser.email, mobile: vUser.mobile }], { inventoryId: i._id, title: i.title, status: to, reason: reason ?? "" });
  }
  return { before: i, updated, view: toOwnerView(updated) };
}
