import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  dayMs,
  dayText,
  fromDay,
  reverifyDaysLeft,
  reverifyState,
  toDay,
  todayIST,
  type ReverifyItem,
  type ReverifyOverview,
  type ReverifyRequestSource,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { withTransaction } from "../lib/tx.js";
import { AssetReverify, type AssetReverifyDoc } from "../models/asset-reverify.js";
import { AssetVerification, type AssetVerificationDoc } from "../models/asset-verification.js";
import { Booking } from "../models/booking.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { writeHistory } from "./inventory.js";
import { notify, type Recipient } from "./notifications.js";
import { getSetting } from "./settings.js";
import { staffForListing } from "./city-scope.js";

const dayOf = (d: Date | null | undefined) => (d ? fromDay(d.getTime()) : null);

async function cycleDays() {
  return Number((await getSetting("reverify.cycle_days")) ?? 90);
}
async function reminderDays(): Promise<number[]> {
  return [...(((await getSetting("reverify.reminders")) ?? [30, 14, 7, 1]) as number[])].sort((a, b) => b - a);
}
/** Due date for an approval made today. */
export async function nextDueFromToday(today = todayIST()) {
  return new Date(toDay(today) + (await cycleDays()) * dayMs);
}

async function vendorRecipients(vendorId: string): Promise<Recipient[]> {
  const users = await User.find({ orgId: vendorId, status: "active" }).select("_id email mobile").lean();
  return users.map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile }));
}
const staffRecipients = (inventoryId: string): Promise<Recipient[]> => staffForListing(["admin", "ops", "verifier"], inventoryId);

/**
 * Every approval (console round, one-click approve, or a passed re-verification round) starts a new cycle:
 * due date = today + reverify.cycle_days, reminders and any request cleared. Runs in the caller's transaction.
 */
export async function scheduleAfterApproval(inventoryId: string, vendorId: string, session: ClientSession, roundId: string | null = null) {
  const dueOn = await nextDueFromToday();
  await AssetReverify.updateOne(
    { _id: inventoryId },
    {
      $set: { vendorId, dueOn, remindersSent: [], requestedAt: null, requestedBy: null, requestSource: null, requestReason: null, expiredFor: null, lastRoundId: roundId },
    },
    { upsert: true, session },
  );
  return dueOn;
}

/** Builds the vendor / Admin view of listings' re-verification. */
async function toItems(listings: Pick<InventoryDoc, "_id" | "title" | "city" | "vendorId" | "status">[], schedules: AssetReverifyDoc[], windowDays: number): Promise<ReverifyItem[]> {
  const ids = listings.map((l) => l._id);
  const [vendors, rounds] = await Promise.all([
    Vendor.find({ _id: { $in: [...new Set(listings.map((l) => l.vendorId))] } }).select("_id legalName").lean(),
    AssetVerification.find({ inventoryId: { $in: ids }, kind: "reverify" }).sort({ roundNo: -1 }).lean<AssetVerificationDoc[]>(),
  ]);
  const today = todayIST();
  return listings.map((l) => {
    const s = schedules.find((x) => x._id === l._id);
    const dueOn = dayOf(s?.dueOn);
    const mine = rounds.filter((r) => r.inventoryId === l._id);
    const open = mine.find((r) => r.status === "open");
    const last = mine.find((r) => r.status !== "open" && r.status !== "cancelled");
    return {
      inventoryId: l._id,
      title: l.title,
      city: l.city,
      vendorId: l.vendorId,
      vendorName: vendors.find((v) => v._id === l.vendorId)?.legalName ?? null,
      listingStatus: l.status,
      dueOn,
      daysLeft: dueOn ? reverifyDaysLeft(dueOn, today) : null,
      state: reverifyState(l.status, dueOn, dayOf(s?.expiredFor), today, windowDays),
      requestedAt: s?.requestedAt ? s.requestedAt.toISOString() : null,
      requestSource: (s?.requestSource ?? null) as ReverifyRequestSource | null,
      requestReason: s?.requestReason ?? null,
      lastRound: last ? { roundId: last._id, result: last.status, remarks: last.remarks ?? null, decidedAt: last.decidedAt ? last.decidedAt.toISOString() : null } : null,
      openRound: open ? { roundId: open._id, verifierId: open.verifierId } : null,
    };
  });
}

const LIST_FIELDS = "_id title city vendorId status";

/**
 * Listings to re-verify, soonest first: live listings due inside the reminder window, those with a request
 * (vendor or Admin), and listings that expired because the date passed. `vendorId` limits it to one vendor
 * (the vendor's own page), which also lists every live listing with its date.
 */
export async function reverifyOverview(vendorId?: string, cities: Record<string, unknown> = {}): Promise<ReverifyOverview> {
  const windowDays = Math.max(0, ...(await reminderDays()));
  const cycle = await cycleDays();
  const horizon = new Date(toDay(todayIST()) + windowDays * dayMs);
  const scope = vendorId ? { vendorId } : {};
  const schedules = await AssetReverify.find(
    vendorId ? { vendorId } : { $or: [{ dueOn: { $lte: horizon } }, { requestedAt: { $ne: null } }, { expiredFor: { $ne: null } }] },
  ).lean<AssetReverifyDoc[]>();
  const listings = await Inventory.find({ _id: { $in: schedules.map((s) => s._id) }, ...scope, ...cities, status: { $in: ["approved", "expired"] } })
    .select(LIST_FIELDS)
    .lean<InventoryDoc[]>();
  // An expired listing counts here only when re-verification expired it (a lapsed permit has its own page).
  const relevant = listings.filter((l) => l.status === "approved" || schedules.find((s) => s._id === l._id)?.expiredFor);
  const scheduled = await AssetReverify.find({ ...scope }).select("_id").lean();
  const withoutDate = await Inventory.countDocuments({ ...scope, ...cities, status: "approved", _id: { $nin: scheduled.map((s) => s._id) } });
  const items = await toItems(relevant, schedules, windowDays);
  items.sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || (b.requestedAt ?? "").localeCompare(a.requestedAt ?? ""));
  return { items, withoutDate, windowDays, cycleDays: cycle };
}

/** The schedule of one listing, for the verifier console's case view. */
export async function reverifyItem(inventoryId: string): Promise<ReverifyItem | null> {
  const [l, s] = await Promise.all([
    Inventory.findById(inventoryId).select(LIST_FIELDS).lean<InventoryDoc>(),
    AssetReverify.findById(inventoryId).lean<AssetReverifyDoc>(),
  ]);
  if (!l || (!s && l.status !== "approved")) return null;
  const windowDays = Math.max(0, ...(await reminderDays()));
  return (await toItems([l], s ? [s] : [], windowDays))[0] ?? null;
}

/**
 * Vendor ("evidence updated") or Admin ("buyer complaint") asks for a re-verification now. The listing must be
 * live. It goes to the top of the re-verification queue; it stays live meanwhile.
 */
export async function requestReverify(req: Request, i: InventoryDoc, source: ReverifyRequestSource, reason: string | null) {
  if (i.status !== "approved") throw new AppError(409, "INVALID_TRANSITION", `Only a live listing can be re-verified (this one is ${i.status})`);
  const existing = await AssetReverify.findById(i._id).lean<AssetReverifyDoc>();
  if (existing?.requestedAt) throw new AppError(409, "CONFLICT", "Re-verification has already been asked for this listing");
  const open = await AssetVerification.exists({ inventoryId: i._id, status: "open" });
  if (open) throw new AppError(409, "CONFLICT", "A verifier is already re-verifying this listing");
  const now = new Date();
  await AssetReverify.updateOne(
    { _id: i._id },
    { $set: { vendorId: i.vendorId, requestedAt: now, requestedBy: req.user!.userId, requestSource: source, requestReason: reason }, $setOnInsert: { dueOn: null, remindersSent: [], expiredFor: null, lastRoundId: null } },
    { upsert: true },
  );
  await audit(req, { action: "reverify.request", entity: "inventory", entityId: i._id, after: { source, requestedAt: now.toISOString() }, reason });
  const ctx = { inventoryId: i._id, title: i.title, source, reason: reason ?? "" };
  await notify("reverify.requested", source === "vendor" ? await staffRecipients(i._id) : [...(await vendorRecipients(i.vendorId)), ...(await staffRecipients(i._id))], ctx);
  return reverifyItem(i._id);
}

/**
 * Live listings approved before V1.17 have no due date. Admin starts their cycle in one go (due date = today +
 * reverify.cycle_days); nothing is expired by this. Audited with the count and reason.
 */
export async function startCycleForUndated(req: Request, reason: string) {
  const scheduled = await AssetReverify.find({}).select("_id").lean();
  const listings = await Inventory.find({ status: "approved", _id: { $nin: scheduled.map((s) => s._id) } }).select("_id vendorId").lean();
  const dueOn = await nextDueFromToday();
  if (listings.length) {
    await AssetReverify.bulkWrite(
      listings.map((l) => ({
        updateOne: {
          filter: { _id: l._id },
          update: { $setOnInsert: { vendorId: l.vendorId, dueOn, remindersSent: [], requestedAt: null, requestedBy: null, requestSource: null, requestReason: null, expiredFor: null, lastRoundId: null } },
          upsert: true,
        },
      })),
    );
  }
  await audit(req, { action: "reverify.cycle_start", entity: "inventory", entityId: "ALL", after: { listings: listings.length, dueOn: fromDay(dueOn.getTime()) }, reason });
  return { started: listings.length, dueOn: fromDay(dueOn.getTime()) };
}

/** Vendor's own listing for a request; another vendor's ID is 404. */
export async function ownLiveListing(vendorId: string, id: string) {
  const i = await Inventory.findOne({ _id: id, vendorId }).lean<InventoryDoc>();
  if (!i) throw notFound("Listing not found");
  return i;
}

/**
 * Daily job (V1.17, AT-INV-11 / AT-INV-12). Live listings with a due date get the tightest reminder whose window
 * has opened (each day once per due date). Past the due date an approved listing becomes Expired: out of search,
 * running bookings untouched, any open round cancelled, vendor and Admin/Ops/verifiers told. Never runs twice for
 * the same due date.
 */
export async function runReverification(now = new Date()) {
  const today = todayIST(now.getTime());
  const days = await reminderDays();
  const schedules = await AssetReverify.find({ dueOn: { $ne: null } }).lean<AssetReverifyDoc[]>();
  const live = new Map(
    (await Inventory.find({ _id: { $in: schedules.map((s) => s._id) }, status: "approved" }).select("_id title vendorId").lean<InventoryDoc[]>()).map((l) => [l._id, l]),
  );
  let processed = 0;
  for (const s of schedules) {
    const l = live.get(s._id);
    if (!l) continue; // only live listings are reminded or expired
    const dueOn = dayOf(s.dueOn)!;
    const left = reverifyDaysLeft(dueOn, today);
    const ctx = { inventoryId: l._id, title: l.title, dueOn };

    if (left >= 0) {
      const due = days.filter((d) => left <= d && !(s.remindersSent ?? []).includes(d));
      if (!due.length) continue;
      const claimed = await AssetReverify.updateOne({ _id: s._id, dueOn: s.dueOn, remindersSent: { $nin: due } }, { $addToSet: { remindersSent: { $each: due } } });
      if (!claimed.modifiedCount) continue;
      await notify("reverify.due", await vendorRecipients(l.vendorId), { ...ctx, daysLeft: left });
      await audit(null, { action: "reverify.reminder", entity: "inventory", entityId: l._id, after: { dueOn, daysLeft: left, reminderDays: due }, userId: null, role: "system" });
      processed++;
      continue;
    }

    const expired = await withTransaction(async (session) => {
      const claimed = await AssetReverify.updateOne({ _id: s._id, dueOn: s.dueOn, expiredFor: { $ne: s.dueOn } }, { $set: { expiredFor: s.dueOn } }, { session });
      if (!claimed.modifiedCount) return false;
      const reason = `Re-verification was due on ${dayText(dueOn)}`;
      const inv = await Inventory.findOneAndUpdate({ _id: l._id, status: "approved" }, { $set: { status: "expired", statusReason: reason } }, { session }).lean<InventoryDoc>();
      if (!inv) return false;
      await writeHistory(l._id, [{ field: "status", old: "approved", new: "expired", reason }], "SYSTEM", inv.version, session);
      await AssetVerification.updateMany({ inventoryId: l._id, status: "open" }, { $set: { status: "cancelled", decidedAt: new Date(), remarks: reason } }, { session });
      await audit(null, { action: "inventory.expired", entity: "inventory", entityId: l._id, before: { status: "approved" }, after: { status: "expired" }, reason, userId: null, role: "system" }, session);
      return true;
    });
    if (!expired) continue;
    // Running bookings are not changed (Blueprint V1.17); Ops is told how many there are.
    const running = await Booking.countDocuments({ status: { $in: ["confirmed", "live"] }, "items.inventoryId": l._id });
    await notify("reverify.expired", [...(await vendorRecipients(l.vendorId)), ...(await staffRecipients(l._id))], { ...ctx, runningBookings: running });
    await audit(null, { action: "reverify.expired", entity: "inventory", entityId: l._id, after: { dueOn, runningBookings: running }, userId: null, role: "system" });
    processed++;
  }
  return { processedCount: processed };
}
