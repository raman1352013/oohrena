import type { Request } from "express";
import { ROLE_LABELS, can, settingChange, settingName, type ApprovalCall, type ApprovalItem, type ApprovalQueue, type ApprovalType, type Permission, type Role } from "@oohrena/shared";
import { AllClear } from "../models/all-clear.js";
import { Booking } from "../models/booking.js";
import { CityRollout } from "../models/city-rollout.js";
import { Proof } from "../models/execution.js";
import { Payment } from "../models/finance.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { MonitoringInspection } from "../models/monitoring.js";
import { OfficialPartnerApplication } from "../models/official-partner.js";
import { AssetOwnership, RateCard } from "../models/partner-network.js";
import { SystemSetting } from "../models/settings.js";
import { VendorBank } from "../models/vendor-kyc.js";
import { BOOKING_CANCELLED, cancelledAmong } from "./cancellation.js";
import { allOf, deciderNames, byBooking, byListing, byVendor, cityScopeOf, listingScope, vendorScope, type CityScope } from "./city-scope.js";
import { getSetting } from "./settings.js";

/**
 * Module 2: one queue for everything that waits for a decision. It only reads: each item is decided by the endpoint that
 * already owns the rule (KYC, listing, proof, payment…), so the checks, permissions and audit entry stay in one place.
 */
export type ApprovalDraft = {
  type: ApprovalType; typeLabel: string; id: string; title: string; detail?: string | null;
  /** Master cities of the record (for the city column). */
  cityIds?: (string | null | undefined)[];
  requestedBy?: string | null; requestedAt: Date;
  /** Who may decide. */
  permission: Permission;
  /** People who may not decide this one even with the permission (they made the request). */
  notBy?: (string | null | undefined)[];
  /** When set, the queue offers it only to these people (a task's reviewer). */
  onlyBy?: string[] | undefined;
  tab: string; approve?: ApprovalCall; reject?: ApprovalCall;
};
export type ApprovalSource = { permission: Permission; load: (s: CityScope, req: Request) => Promise<ApprovalDraft[]> };

const LIMIT = 300;
type Filter = Record<string, unknown>;
/** The sender of the latest report; they can't decide it themselves. */
const sentBy = (s: { by: string }[]) => ({ requestedBy: s[s.length - 1]?.by ?? null, notBy: [s[s.length - 1]?.by] });
const when = (d: unknown) => (d instanceof Date ? d : new Date());

const SOURCES: ApprovalSource[] = [
  {
    permission: "vendors.kyc.decide",
    load: async (s) =>
      (await Vendor.find(allOf({ kycStatus: "pending", "onboarding.submittedAt": { $ne: null } }, await vendorScope(s))).sort({ "onboarding.submittedAt": 1 }).limit(LIMIT).lean()).map((v) => ({
        type: "vendor_kyc", typeLabel: "Vendor KYC", id: v._id, title: v.legalName, cityIds: [v.cityId], requestedBy: v.userId, requestedAt: when(v.onboarding?.submittedAt), permission: "vendors.kyc.decide", tab: "vendors",
      })),
  },
  {
    permission: "inventory.decide",
    load: async (s) =>
      (await Inventory.find(allOf({ status: "pending" }, listingScope(s))).sort({ submittedAt: 1 }).limit(LIMIT).select("title cityId createdBy submittedAt updatedAt").lean()).map((i) => ({
        type: "listing", typeLabel: "Media listing", id: i._id, title: i.title, cityIds: [i.cityId], requestedBy: i.createdBy, notBy: [i.createdBy], requestedAt: when(i.submittedAt ?? i.updatedAt), permission: "inventory.decide", tab: "verify",
      })),
  },
  {
    permission: "ownership.verify",
    load: async (s) => {
      const rows = await AssetOwnership.find(allOf({ status: "declared" }, await byListing(s, "_id")) as never).sort({ updatedAt: 1 }).limit(LIMIT).lean();
      const inv = new Map((await Inventory.find({ _id: { $in: rows.map((o) => o._id) } }).select("title cityId").lean()).map((i) => [i._id, i]));
      return rows.filter((o) => inv.has(o._id)).map((o) => ({
        type: "ownership", typeLabel: "Site ownership", id: o._id, title: inv.get(o._id)!.title, cityIds: [inv.get(o._id)!.cityId], requestedBy: o.declaredBy, notBy: [o.declaredBy], requestedAt: when((o as { updatedAt?: Date }).updatedAt), permission: "ownership.verify", tab: "ownership",
      }));
    },
  },
  {
    permission: "partners.review",
    load: async (s) => {
      const rows = await OfficialPartnerApplication.find(allOf({ status: { $in: ["submitted", "under_review"] } }, await byVendor(s)) as never).sort({ submittedAt: 1 }).limit(LIMIT).lean();
      const names = await vendorNames(rows.map((a) => a.vendorId));
      return rows.map((a) => ({
        type: "partner_application", typeLabel: "Official Partner", id: a._id, title: names.get(a.vendorId)?.legalName ?? a.vendorId, detail: a.category as string, cityIds: [names.get(a.vendorId)?.cityId], requestedBy: a.createdBy, notBy: [a.createdBy], requestedAt: when(a.submittedAt ?? (a as { createdAt?: Date }).createdAt), permission: "partners.review", tab: "partners",
      }));
    },
  },
  {
    permission: "rates.approve",
    load: async (s) => {
      const rows = (await RateCard.find(await byVendor(s) as never).limit(2000).lean()).filter((c) => c.versions[c.versions.length - 1]?.status === "pending_approval");
      const names = await vendorNames(rows.map((c) => c.vendorId));
      return rows.map((c) => {
        const v = c.versions[c.versions.length - 1]!;
        return {
          type: "rate_card", typeLabel: "Partner rate", id: c._id, title: names.get(c.vendorId)?.legalName ?? c.vendorId, detail: `Version ${v.version}`, cityIds: [names.get(c.vendorId)?.cityId],
          requestedBy: v.pricedBy ?? null, notBy: [v.pricedBy], requestedAt: when((c as { updatedAt?: Date }).updatedAt), permission: "rates.approve" as const, tab: "rates",
        };
      });
    },
  },
  {
    permission: "proofs.decide",
    load: async (s) => {
      const rows = await Proof.find(allOf({ status: "uploaded" }, await byBooking(s))).sort({ uploadedAt: 1 }).limit(1000).select("submissionId bookingId inventoryId type uploadedBy uploadedAt").lean();
      const cancelled = await cancelledAmong(rows);
      const inv = new Map((await Inventory.find({ _id: { $in: [...new Set(rows.map((p) => p.inventoryId))] } }).select("title cityId").lean()).map((i) => [i._id, i]));
      const seen = new Set<string>();
      const out: ApprovalDraft[] = [];
      for (const p of rows) {
        const id = p.submissionId ?? p._id;
        if (seen.has(id)) continue; // a before/after set is one decision
        seen.add(id);
        out.push({
          type: p.submissionId ? "installation_proof" : "proof", typeLabel: p.submissionId ? "Installation proof" : "Display proof", id, title: inv.get(p.inventoryId)?.title ?? p.inventoryId,
          detail: cancelled.has(p.bookingId) ? BOOKING_CANCELLED : null, cityIds: [inv.get(p.inventoryId)?.cityId], requestedBy: p.uploadedBy, notBy: [p.uploadedBy], requestedAt: when(p.uploadedAt), permission: "proofs.decide", tab: "proofs",
        });
      }
      return out;
    },
  },
  {
    permission: "allclear.decide",
    load: async (s) => {
      const rows = await AllClear.find(allOf({ status: "submitted" }, await byBooking(s)) as never).sort({ updatedAt: 1 }).limit(LIMIT).lean();
      const inv = new Map((await Inventory.find({ _id: { $in: rows.map((a) => a.inventoryId) } }).select("title cityId").lean()).map((i) => [i._id, i]));
      return rows.map((a) => ({ type: "all_clear", typeLabel: "All Clear", id: a._id, title: inv.get(a.inventoryId)?.title ?? a.inventoryId, cityIds: [inv.get(a.inventoryId)?.cityId], ...sentBy(a.submissions), requestedAt: when((a as { updatedAt?: Date }).updatedAt), permission: "allclear.decide" as const, tab: "allclear" }));
    },
  },
  {
    permission: "monitoring.decide",
    load: async (s) => {
      const rows = await MonitoringInspection.find(allOf({ status: "submitted" }, await byBooking(s)) as never).sort({ createdAt: 1 }).limit(LIMIT).lean();
      const cancelled = await cancelledAmong(rows);
      const inv = new Map((await Inventory.find({ _id: { $in: rows.map((a) => a.inventoryId) } }).select("title cityId").lean()).map((i) => [i._id, i]));
      return rows.map((a) => ({ type: "monitoring", typeLabel: "Monitoring report", id: a._id, title: inv.get(a.inventoryId)?.title ?? a.inventoryId, detail: cancelled.has(a.bookingId) ? BOOKING_CANCELLED : null, cityIds: [inv.get(a.inventoryId)?.cityId], ...sentBy(a.submissions), requestedAt: when((a as { createdAt?: Date }).createdAt), permission: "monitoring.decide" as const, tab: "monitoring" }));
    },
  },
  {
    permission: "finance.verify",
    load: async (s) => {
      const rows = await Payment.find(allOf({ status: "unverified" }, await byBooking(s))).sort({ createdAt: 1 }).limit(LIMIT).lean();
      const cities = new Map((await Booking.find({ _id: { $in: rows.map((p) => p.bookingId) } }).select("cityIds").lean<{ _id: string; cityIds?: string[] }[]>()).map((b) => [b._id, b.cityIds ?? []]));
      return rows.map((p) => ({
        type: "payment", typeLabel: p.direction === "client_receipt" ? "Client payment" : p.direction === "refund" ? "Refund" : "Vendor payment", id: p._id, title: p.bookingId, cityIds: cities.get(p.bookingId) ?? [],
        requestedBy: p.recordedBy, notBy: [p.recordedBy], requestedAt: when((p as { createdAt?: Date }).createdAt), permission: "finance.verify" as const, tab: "finance",
      }));
    },
  },
  {
    permission: "finance.verify",
    load: async (s) => {
      const rows = await VendorBank.find(allOf({ verifiedAt: null }, await byVendor(s))).sort({ updatedAt: 1 }).limit(LIMIT).lean();
      const names = await vendorNames(rows.map((b) => b.vendorId));
      return rows.map((b) => ({ type: "bank_account", typeLabel: "Vendor bank account", id: b.vendorId, title: names.get(b.vendorId)?.legalName ?? b.vendorId, cityIds: [names.get(b.vendorId)?.cityId], requestedBy: null, requestedAt: when((b as { updatedAt?: Date }).updatedAt), permission: "finance.verify" as const, tab: "finance" }));
    },
  },
  {
    permission: "users.approve",
    load: async (s) =>
      s.own || s.asked ? [] : (await User.find({ pendingAction: { $ne: null } }).limit(LIMIT).lean()).map((u) => {
        const a = u.pendingAction!;
        const what = a.type === "role_change" ? `Role: ${ROLE_LABELS[u.role as Role]} → ${ROLE_LABELS[a.targetRole as Role] ?? a.targetRole}` : a.type === "suspend" ? "Suspend account" : a.type === "exit" ? `Leaves on ${a.exit?.lastDay ?? "?"}` : "Reinstate account";
        return {
          type: "staff_change", typeLabel: "Staff change", id: u._id, title: u.fullName, detail: `${what} — ${a.reason}`, cityIds: [], requestedBy: a.proposedBy, notBy: [a.proposedBy, u._id], requestedAt: when(a.proposedAt), permission: "users.approve" as const, tab: "users",
          approve: { method: "POST" as const, path: `/admin/users/${u._id}/approve-action`, body: {} }, reject: { method: "POST" as const, path: `/admin/users/${u._id}/reject-action`, body: {} },
        };
      }),
  },
  {
    permission: "settings.approve",
    load: async (s) =>
      s.own || s.asked ? [] : (await SystemSetting.find({ pendingChangedBy: { $ne: null } }).limit(LIMIT).lean()).filter((d) => d.pendingValue !== null && d.pendingValue !== undefined).map((d) => ({
        type: "setting", typeLabel: "Setting change", id: d.key, title: settingName(d.key), detail: `${settingChange(d.key, d.value, d.pendingValue)} — ${d.pendingReason ?? ""}`, cityIds: [], requestedBy: d.pendingChangedBy ?? null, notBy: [d.pendingChangedBy], requestedAt: when(d.pendingRequestedAt), permission: "settings.approve" as const, tab: "system",
        approve: { method: "POST" as const, path: `/admin/settings/${encodeURIComponent(d.key)}/approve`, body: {} }, reject: { method: "POST" as const, path: `/admin/settings/${encodeURIComponent(d.key)}/reject`, body: {} },
      })),
  },
];
/** Later modules (tasks, advance terms, media rates) add what they need decided. */
export function registerApprovalSource(source: ApprovalSource) {
  SOURCES.push(source);
}

async function vendorNames(ids: string[]) {
  const rows = await Vendor.find({ _id: { $in: [...new Set(ids)] } } as Filter).select("legalName cityId").lean();
  return new Map(rows.map((v) => [v._id, { legalName: v.legalName, cityId: v.cityId ?? null }]));
}

/** `mineOnly`: just what this person can decide. Otherwise everything in their cities, marked with who can. */
export async function approvalQueue(req: Request, mineOnly: boolean): Promise<ApprovalQueue> {
  const s = cityScopeOf(req);
  const u = req.user!;
  const role = u.role as Role;
  const wide = can(role, "management.view");
  const drafts = (await Promise.all(SOURCES.filter((x) => (mineOnly ? can(role, x.permission) : wide || can(role, x.permission))).map((x) => x.load(s, req)))).flat();
  const people = new Map((await User.find({ _id: { $in: [...new Set(drafts.flatMap((d) => [d.requestedBy, ...(d.onlyBy ?? [])]).filter((x): x is string => !!x))] } }).select("fullName").lean()).map((p) => [p._id, p.fullName]));
  const cities = new Map((await CityRollout.find({ _id: { $in: [...new Set(drafts.flatMap((d) => d.cityIds ?? []).filter((x): x is string => !!x))] } }).select("city").lean()).map((c) => [c._id, c.city]));
  const lateAfterHours = Number(await getSetting("alerts.approval_wait_h")) || 48;
  const now = Date.now();
  // Who can decide the viewer's own requests, so they know whom to ask.
  const ownDrafts = drafts.filter((d) => (d.notBy ?? []).includes(u.userId) && can(role, d.permission) && !d.onlyBy);
  const deciders = new Map(await Promise.all((mineOnly ? [] : ownDrafts).map(async (d) => [d, await deciderNames(d.permission, d.cityIds ?? [], d.notBy ?? [])] as const)));
  const items = drafts
    .map((d): ApprovalItem => {
      const allowed = can(role, d.permission);
      const own = (d.notBy ?? []).includes(u.userId);
      const named = !d.onlyBy || d.onlyBy.includes(u.userId);
      const waitingHours = Math.max(0, Math.floor((now - d.requestedAt.getTime()) / 3600_000));
      return {
        type: d.type, typeLabel: d.typeLabel, id: d.id, title: d.title, detail: d.detail ?? null,
        city: [...new Set((d.cityIds ?? []).map((c) => (c ? cities.get(c) : null)).filter(Boolean))].join(", ") || null,
        requestedBy: d.requestedBy ?? null, requestedByName: d.requestedBy ? (people.get(d.requestedBy) ?? null) : null, requestedAt: d.requestedAt.toISOString(),
        waitingHours, late: waitingHours >= lateAfterHours, canDecide: allowed && !own && named,
        blockedBy: own ? "Your own request; someone else decides" : !allowed ? "Another role decides this" : named ? null : `Waiting for ${d.onlyBy!.map((id) => people.get(id) ?? id).join(", ")}`,
        deciders: deciders.get(d) ?? null,
        approve: allowed && !own && named ? (d.approve ?? null) : null, reject: allowed && !own && named ? (d.reject ?? null) : null, tab: d.tab,
      };
    })
    .filter((i) => !mineOnly || i.canDecide)
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  const counts = new Map<string, { type: string; label: string; count: number }>();
  for (const i of items) counts.set(i.type, { type: i.type, label: i.typeLabel, count: (counts.get(i.type)?.count ?? 0) + 1 });
  return { items, counts: [...counts.values()].sort((a, b) => b.count - a.count), lateAfterHours, ownWaiting: ownDrafts.length };
}
