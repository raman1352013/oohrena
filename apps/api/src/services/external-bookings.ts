import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  capacityFor, dayMs, externalBookingStage, fromDay, toDay, todayIST, EXTERNAL_BOOKING_MAX_PAST_DAYS,
  type ExternalBookingCreateInput, type ExternalBookingItem, type ExternalBookingStatus, type ExternalBookingUpdateInput,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { withTransaction } from "../lib/tx.js";
import { AvailabilityBlock } from "../models/availability.js";
import { ExternalBooking, type ExternalBookingDoc } from "../models/external-booking.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { assertCapacity, lockListing } from "./availability.js";

type Listing = Pick<InventoryDoc, "_id" | "title" | "city">;

export function toExternalBookingView(e: ExternalBookingDoc, listing: Listing | undefined, today = todayIST()): ExternalBookingItem {
  const from = fromDay(e.from.getTime());
  const to = fromDay(e.to.getTime());
  return {
    externalBookingId: e._id,
    inventoryId: e.inventoryId,
    listingTitle: listing?.title ?? e.inventoryId,
    city: listing?.city ?? "",
    clientName: e.clientName,
    campaignName: e.campaignName ?? null,
    from, to, qty: e.qty,
    amount: e.amount ?? null,
    notes: e.notes ?? null,
    status: e.status as ExternalBookingStatus,
    stage: externalBookingStage(e.status as ExternalBookingStatus, from, to, today),
    cancelReason: e.cancelReason ?? null,
    history: (e.history ?? []).map((h) => ({ at: h.at.toISOString(), by: h.by, action: h.action, from: h.from ?? null, to: h.to ?? null, reason: h.reason ?? null })),
    createdAt: e.createdAt.toISOString(),
  };
}

/** A listing owned by this vendor. Another vendor's listing returns 404 so IDs can't be probed. */
async function ownListing(vendorId: string, inventoryId: string, session?: ClientSession) {
  const i = await Inventory.findOne({ _id: inventoryId, vendorId }).session(session ?? null).select("_id title city status").lean<InventoryDoc>();
  if (!i) throw notFound("Listing not found");
  return i;
}

function checkDates(from: string) {
  const earliest = toDay(todayIST()) - EXTERNAL_BOOKING_MAX_PAST_DAYS * dayMs;
  if (toDay(from) < earliest) throw badRequest("Start date is more than a year back", { fieldErrors: { from: ["Start date is more than a year back"] } });
}

/** Locks the listing, checks capacity against every OOHRENA hold, booking and block, and writes the marketplace block. */
async function placeBlock(req: Request, inventoryId: string, externalBookingId: string, from: string, to: string, qtyIn: number | undefined, session: ClientSession) {
  const inv = await lockListing(inventoryId, session);
  const { capacity } = capacityFor(inv.category, inv.quantity, inv.attributes as Record<string, unknown>);
  const qty = qtyIn ?? capacity;
  if (qty > capacity) throw badRequest(`This listing has ${capacity} unit(s) per day`, { fieldErrors: { qty: [`At most ${capacity}`] } });
  await assertCapacity(inv, from, to, qty, session);
  const [b] = await AvailabilityBlock.create([{
    inventoryId: inv._id, vendorId: inv.vendorId, kind: "block", from: new Date(toDay(from)), to: new Date(toDay(to)), qty,
    status: "blocked", reason: `External booking ${externalBookingId}`, externalBookingId, source: "vendor", createdBy: req.user!.userId,
  }], { session });
  return { blockId: String(b!._id), qty };
}

async function releaseBlock(req: Request, blockId: string | null | undefined, session: ClientSession) {
  if (!blockId) return;
  await AvailabilityBlock.updateOne(
    { _id: blockId, status: "blocked" },
    { $set: { status: "released", endedAt: new Date(), endedBy: req.user!.userId } },
    { session },
  );
}

export async function createExternalBooking(req: Request, vendorId: string, input: ExternalBookingCreateInput) {
  checkDates(input.from);
  const listing = await ownListing(vendorId, input.inventoryId);
  const doc = await withTransaction(async (session) => {
    const id = await nextId("XBK", session);
    const { blockId, qty } = await placeBlock(req, listing._id, id, input.from, input.to, input.qty, session);
    const [e] = await ExternalBooking.create([{
      _id: id, vendorId, inventoryId: listing._id, clientName: input.clientName, campaignName: input.campaignName ?? null,
      from: new Date(toDay(input.from)), to: new Date(toDay(input.to)), qty, amount: input.amount ?? null, notes: input.notes ?? null,
      status: "active", blockId, createdBy: req.user!.userId,
      history: [{ at: new Date(), by: req.user!.userId, action: "created", from: input.from, to: input.to }],
    }], { session });
    await audit(req, {
      action: "external_booking.create", entity: "external_booking", entityId: id,
      after: { vendorId, inventoryId: listing._id, from: input.from, to: input.to, qty, clientName: input.clientName, amount: input.amount ?? null, blockId },
    }, session);
    return e!.toObject() as ExternalBookingDoc;
  });
  return toExternalBookingView(doc, listing);
}

export async function getExternalBooking(vendorId: string, id: string) {
  const e = await ExternalBooking.findOne({ _id: id, vendorId }).lean<ExternalBookingDoc>();
  if (!e) throw notFound("Booking not found");
  const listing = await Inventory.findById(e.inventoryId).select("_id title city").lean<Listing>();
  return toExternalBookingView(e, listing ?? undefined);
}

export async function listExternalBookings(vendorId: string, q: { inventoryId?: string | undefined; status?: ExternalBookingStatus | undefined }) {
  const rows = await ExternalBooking.find({ vendorId, ...(q.inventoryId ? { inventoryId: q.inventoryId } : {}), ...(q.status ? { status: q.status as never } : {}) })
    .sort({ from: -1, _id: -1 }).limit(1000).lean<ExternalBookingDoc[]>();
  const listings = await Inventory.find({ _id: { $in: [...new Set(rows.map((r) => r.inventoryId))] } }).select("_id title city").lean<Listing[]>();
  const byId = new Map(listings.map((l) => [l._id, l]));
  const today = todayIST();
  return rows.map((r) => toExternalBookingView(r, byId.get(r.inventoryId), today));
}

/** Changing dates or units releases the old block and re-checks the calendar in one transaction: on conflict nothing changes. */
export async function updateExternalBooking(req: Request, vendorId: string, id: string, input: ExternalBookingUpdateInput) {
  checkDates(input.from);
  const doc = await withTransaction(async (session) => {
    const e = await ExternalBooking.findOne({ _id: id, vendorId }).session(session).lean<ExternalBookingDoc>();
    if (!e) throw notFound("Booking not found");
    if (e.status !== "active") throw new AppError(409, "INVALID_TRANSITION", "A cancelled booking can't be edited");
    const before = { from: fromDay(e.from.getTime()), to: fromDay(e.to.getTime()), qty: e.qty, clientName: e.clientName, campaignName: e.campaignName ?? null, amount: e.amount ?? null, notes: e.notes ?? null };
    await releaseBlock(req, e.blockId, session);
    const { blockId, qty } = await placeBlock(req, e.inventoryId, id, input.from, input.to, input.qty ?? e.qty, session);
    const after = { from: input.from, to: input.to, qty, clientName: input.clientName, campaignName: input.campaignName ?? null, amount: input.amount ?? null, notes: input.notes ?? null };
    const updated = await ExternalBooking.findOneAndUpdate(
      { _id: id, vendorId, status: "active" },
      {
        $set: { ...after, from: new Date(toDay(input.from)), to: new Date(toDay(input.to)), blockId },
        $push: { history: { at: new Date(), by: req.user!.userId, action: "updated", from: input.from, to: input.to, reason: input.reason } },
      },
      { returnDocument: "after", session },
    ).lean<ExternalBookingDoc>();
    await audit(req, { action: "external_booking.update", entity: "external_booking", entityId: id, before, after: { ...after, blockId }, reason: input.reason }, session);
    return updated!;
  });
  const listing = await Inventory.findById(doc.inventoryId).select("_id title city").lean<Listing>();
  return toExternalBookingView(doc, listing ?? undefined);
}

export async function cancelExternalBooking(req: Request, vendorId: string, id: string, reason: string) {
  const doc = await withTransaction(async (session) => {
    const e = await ExternalBooking.findOne({ _id: id, vendorId }).session(session).lean<ExternalBookingDoc>();
    if (!e) throw notFound("Booking not found");
    if (e.status !== "active") throw new AppError(409, "INVALID_TRANSITION", "This booking is already cancelled");
    await lockListing(e.inventoryId, session);
    await releaseBlock(req, e.blockId, session);
    const updated = await ExternalBooking.findOneAndUpdate(
      { _id: id, vendorId, status: "active" },
      { $set: { status: "cancelled", cancelReason: reason }, $push: { history: { at: new Date(), by: req.user!.userId, action: "cancelled", reason } } },
      { returnDocument: "after", session },
    ).lean<ExternalBookingDoc>();
    await audit(req, { action: "external_booking.cancel", entity: "external_booking", entityId: id, before: { status: "active" }, after: { status: "cancelled", releasedBlockId: e.blockId ?? null }, reason }, session);
    return updated!;
  });
  const listing = await Inventory.findById(doc.inventoryId).select("_id title city").lean<Listing>();
  return toExternalBookingView(doc, listing ?? undefined);
}
