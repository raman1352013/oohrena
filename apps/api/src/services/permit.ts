import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  DOC_MIME,
  MAX_DOC_BYTES,
  daysUntil,
  permitCovers,
  permitStateOf,
  dayText,
  todayIST,
  type PermitInput,
  type PermitView,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { AssetPermit } from "../models/asset-permit.js";
import { Inventory } from "../models/inventory.js";
import { writeHistory } from "./inventory.js";
import { Booking } from "../models/booking.js";
import { Campaign, Issue } from "../models/execution.js";
import { User } from "../models/foundation.js";
import { notify, type Recipient } from "./notifications.js";
import { getSetting } from "./settings.js";
import { staffForListing } from "./city-scope.js";

type PermitDoc = {
  _id: string; vendorId: string; required: boolean; permitNumber?: string | null; authority?: string | null;
  validFrom?: string | null; validTo?: string | null; fileId?: string | null; remindersSent?: number[];
  expiredNotifiedFor?: string | null; updatedAt?: Date;
};

const warnDays = async () => Math.max(...((await getSetting("inventory.permit.reminder_days")) ?? [60]), 0);

export function permitView(inventoryId: string, p: PermitDoc | null, warn: number, today = todayIST()): PermitView {
  const lite = p ? { required: p.required, validTo: p.validTo ?? null } : null;
  const state = permitStateOf(lite, today, warn);
  return {
    inventoryId,
    required: p?.required ?? false,
    permitNumber: p?.permitNumber ?? null,
    authority: p?.authority ?? null,
    validFrom: p?.validFrom ?? null,
    validTo: p?.validTo ?? null,
    hasFile: !!p?.fileId,
    fileId: p?.fileId ?? null,
    state,
    daysLeft: p?.required && p.validTo ? daysUntil(p.validTo, today) : null,
    updatedAt: p?.updatedAt ? p.updatedAt.toISOString() : null,
  };
}

export async function getPermitView(inventoryId: string) {
  const p = await AssetPermit.findById(inventoryId).lean<PermitDoc>();
  return permitView(inventoryId, p, await warnDays());
}

/**
 * Vendor declares the permit for an own listing. A required permit needs a document: on first declaration,
 * and again whenever the permit number or expiry changes (a renewal), so an old file never backs a new date.
 */
export async function savePermit(cfg: Config, req: Request, inv: { _id: string; vendorId: string }, input: PermitInput, file: Express.Multer.File | undefined) {
  const before = await AssetPermit.findById(inv._id).lean<PermitDoc>();
  let fileId = before?.fileId ?? null;
  if (input.required) {
    const changed = !before || !before.required || before.permitNumber !== input.permitNumber || before.validTo !== input.validTo;
    if (changed && !file) throw badRequest("Attach the permit document", { fieldErrors: { file: ["Permit document is required"] } });
    if (input.validTo && input.validTo < todayIST()) throw badRequest("This permit has already expired; upload the renewed permit", { fieldErrors: { validTo: ["Already expired"] } });
  }
  if (file) {
    const stored = await saveUpload(cfg, file.buffer, {
      kind: "permit_document", allowed: DOC_MIME, maxBytes: MAX_DOC_BYTES, encryptAtRest: true,
      ownerUserId: req.user!.userId, vendorId: inv.vendorId, originalName: file.originalname,
    });
    fileId = stored._id;
  }
  const renewed = before?.validTo !== (input.validTo ?? null);
  const set = {
    vendorId: inv.vendorId,
    required: input.required,
    permitNumber: input.required ? input.permitNumber! : null,
    authority: input.required ? input.authority! : null,
    validFrom: input.required ? (input.validFrom ?? null) : null,
    validTo: input.required ? input.validTo! : null,
    fileId: input.required ? fileId : null,
    updatedBy: req.user!.userId,
    ...(renewed ? { remindersSent: [], expiredNotifiedFor: null } : {}),
  };
  const after = await AssetPermit.findOneAndUpdate({ _id: inv._id }, { $set: set }, { upsert: true, returnDocument: "after" }).lean<PermitDoc>();
  const pick = (p: PermitDoc | null) => (p ? { required: p.required, permitNumber: p.permitNumber ?? null, authority: p.authority ?? null, validFrom: p.validFrom ?? null, validTo: p.validTo ?? null, fileId: p.fileId ?? null } : null);
  await audit(req, { action: before ? "permit.update" : "permit.declare", entity: "inventory", entityId: inv._id, before: pick(before), after: pick(after) });
  return permitView(inv._id, after, await warnDays());
}

/**
 * T-018: nothing can be held, booked or approved for days past the permit's expiry.
 * A listing with no declaration is not blocked (it predates permits); declaring "required" turns the guard on.
 */
export async function assertPermitCovers(inventoryId: string, to: string, session?: ClientSession) {
  const p = await AssetPermit.findById(inventoryId).session(session ?? null).lean<PermitDoc>();
  const lite = p ? { required: p.required, validTo: p.validTo ?? null } : null;
  if (!permitCovers(lite, to)) {
    throw new AppError(409, "PERMIT_EXPIRED", `The permit for ${inventoryId} ends on ${p!.validTo ? dayText(p!.validTo) : "an unknown date"}; it can't be booked up to ${dayText(to)}`, { inventoryId, validTo: p!.validTo ?? null });
  }
}

/** Listing approval checks the permit is valid today (Blueprint §5.5). */
export async function assertPermitValidToday(inventoryId: string, session?: ClientSession) {
  await assertPermitCovers(inventoryId, todayIST(), session);
}

/** `scope` filters by listing (`_id`) for staff limited to some cities. */
export async function listPermits(state?: "expiring" | "expired", scope: Record<string, unknown> = {}) {
  const warn = await warnDays();
  const today = todayIST();
  const rows = await AssetPermit.find({ required: true, ...scope }).sort({ validTo: 1 }).limit(2000).lean<PermitDoc[]>();
  return rows
    .map((p) => permitView(p._id, p, warn, today))
    .filter((v) => (state ? v.state === state : v.state === "expiring" || v.state === "expired"));
}

async function vendorRecipients(vendorId: string): Promise<Recipient[]> {
  const users = await User.find({ orgId: vendorId, status: "active" }).select("_id email mobile").lean();
  return users.map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile }));
}
const staffRecipients = (inventoryId: string): Promise<Recipient[]> => staffForListing(["admin", "ops"], inventoryId);

/**
 * T-019 daily job: reminders at the configured days before expiry (vendor + Admin/Ops), then on expiry an
 * alert plus one exception per running booking that still needs the site after the permit ended.
 */
export async function runPermitExpiry(now = new Date()) {
  const today = todayIST(now.getTime());
  const days = [...((await getSetting("inventory.permit.reminder_days")) ?? [60, 30, 7])].sort((a, b) => b - a);
  const permits = await AssetPermit.find({ required: true, validTo: { $ne: null } }).lean<PermitDoc[]>();
  let processed = 0;
  for (const p of permits) {
    const left = daysUntil(p.validTo!, today);
    const ctxBase = { inventoryId: p._id, permitNumber: p.permitNumber ?? "", validTo: p.validTo! };

    if (left >= 0) {
      // Send the tightest reminder whose window has opened and that hasn't gone out for this validTo yet.
      const due = days.filter((d) => left <= d && !(p.remindersSent ?? []).includes(d));
      if (!due.length) continue;
      const claimed = await AssetPermit.updateOne({ _id: p._id, validTo: p.validTo, remindersSent: { $nin: due } }, { $addToSet: { remindersSent: { $each: due } } });
      if (!claimed.modifiedCount) continue;
      await notify("permit.expiring", [...(await vendorRecipients(p.vendorId)), ...(await staffRecipients(p._id))], { ...ctxBase, daysLeft: left });
      await audit(null, { action: "permit.reminder", entity: "inventory", entityId: p._id, after: { validTo: p.validTo, daysLeft: left, reminderDays: due }, userId: null, role: "system" });
      processed++;
      continue;
    }

    if (p.expiredNotifiedFor === p.validTo) continue;
    const claimed = await AssetPermit.updateOne({ _id: p._id, validTo: p.validTo, expiredNotifiedFor: { $ne: p.validTo } }, { $set: { expiredNotifiedFor: p.validTo } });
    if (!claimed.modifiedCount) continue;

    // Existing bookings that run past the expiry are raised for Admin review (Blueprint §5.4).
    const after = new Date(Date.parse(`${p.validTo}T00:00:00Z`));
    const bookings = await Booking.find({ status: { $in: ["confirmed", "live"] }, items: { $elemMatch: { inventoryId: p._id, to: { $gt: after } } } }).select("_id").lean();
    const issueIds: string[] = [];
    for (const b of bookings) {
      const campaign = await Campaign.findOne({ bookingId: b._id }).select("_id").lean();
      if (!campaign) continue;
      const open = await Issue.findOne({ bookingId: b._id, inventoryId: p._id, category: "site_unavailable", status: { $ne: "resolved" }, raisedBy: "SYSTEM" }).select("_id").lean();
      if (open) { issueIds.push(open._id); continue; }
      const iid = await withTransaction(async (session) => {
        const id = await nextId("ISS");
        await Issue.create([{
          _id: id, campaignId: campaign._id, bookingId: b._id, workOrderId: null, raisedBy: "SYSTEM", raisedByRole: "system",
          category: "site_unavailable", description: `Permit ${p.permitNumber ?? ""} for ${p._id} expired on ${p.validTo}, before booking ${b._id} ends.`,
          owner: null, dueDate: null, status: "open", inventoryId: p._id, mandatory: false,
        }], { session });
        await audit(null, { action: "permit.expired.issue", entity: "inventory", entityId: p._id, after: { issueId: id, bookingId: b._id, validTo: p.validTo }, userId: null, role: "system" }, session);
        return id;
      });
      issueIds.push(iid);
    }
    // D8: an approved listing whose permit lapsed leaves the marketplace as Expired (Master Blueprint §5.2).
    // Running bookings stay; they were raised above for Admin review.
    const listingExpired = await withTransaction(async (session) => {
      const inv = await Inventory.findOneAndUpdate(
        { _id: p._id, status: "approved" },
        { $set: { status: "expired", statusReason: `Permit expired on ${p.validTo}` } },
        { session },
      ).lean<{ version: number }>();
      if (!inv) return false;
      await writeHistory(p._id, [{ field: "status", old: "approved", new: "expired", reason: `Permit expired on ${p.validTo}` }], "SYSTEM", inv.version, session);
      await audit(null, { action: "inventory.expired", entity: "inventory", entityId: p._id, before: { status: "approved" }, after: { status: "expired" }, reason: `Permit expired on ${p.validTo}`, userId: null, role: "system" }, session);
      return true;
    });
    await notify("permit.expired", [...(await vendorRecipients(p.vendorId)), ...(await staffRecipients(p._id))], { ...ctxBase, issues: issueIds.length ? issueIds.join(", ") : "none" });
    await audit(null, { action: "permit.expired", entity: "inventory", entityId: p._id, after: { validTo: p.validTo, issues: issueIds, listingExpired }, userId: null, role: "system" });
    processed++;
  }
  return { processedCount: processed };
}

