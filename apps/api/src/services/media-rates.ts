import type { Request } from "express";
import {
  MEDIA_RATE_FILTERS,
  PRICING_UNIT_LABEL,
  fromDay,
  mediaRateOn,
  mediaRateState,
  rateChangePct,
  rupees,
  toDay,
  dayText,
  todayIST,
  type ListingStatus,
  type MediaRateFilter,
  type MediaRateItem,
  type MediaRateList,
  type MediaRatePriceInput,
  type MediaRateState,
  type PricingUnit,
  type RateDecisionInput,
  type RateOfferInput,
  type RateVersionStatus,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { MediaRate } from "../models/media-rate.js";
import { agreementInForce } from "./agreements.js";
import { registerApprovalSource } from "./approvals.js";
import { writeHistory } from "./inventory.js";
import { allOf, byListing, deciderNames, listingScope, type CityScope } from "./city-scope.js";
import { getSetting } from "./settings.js";

/**
 * Module 08, rates of a media listing. A revised rate is a new version and a decided version is never edited, so the
 * history stays readable. The person who sets the prices can't approve them.
 */
type Listing = Pick<InventoryDoc, "_id" | "title" | "category" | "city" | "locality" | "status" | "dataType" | "rate" | "pricingUnit" | "vendorId" | "cityId" | "rateValidUntil">;
const LISTING_FIELDS = "title category city locality status dataType rate pricingUnit vendorId cityId rateValidUntil";
type Version = NonNullable<Awaited<ReturnType<typeof loadRate>>>["versions"][number];
const loadRate = (id: string) => MediaRate.findById(id).lean();
type RateDoc = NonNullable<Awaited<ReturnType<typeof loadRate>>>;
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Listings OOHRENA can agree a rate for: everything the vendor has sent in, and not turned down. */
const PRICEABLE: readonly ListingStatus[] = ["pending", "correction_requested", "approved", "suspended", "expired"];

const dated = (versions: Version[]) =>
  versions.map((v) => ({ version: v.version, status: v.status as RateVersionStatus, unit: v.unit as PricingUnit, validFrom: v.validFrom, validUntil: v.validUntil }));

const expiringDays = async () => Number(await getSetting("rate.expiring_days"));

/** Where a listing stands today, for the filters and counts. */
function standing(l: Pick<Listing, "pricingUnit" | "status" | "dataType">, rate: RateDoc | undefined, today: string, soonDays: number) {
  const versions = dated(rate?.versions ?? []);
  const unit = l.pricingUnit as PricingUnit;
  const current = mediaRateOn(versions, today, unit);
  const last = versions[versions.length - 1];
  const expiring = !!current && !mediaRateOn(versions, fromDay(toDay(today) + soonDays * 86_400_000), unit);
  const states = new Set<MediaRateState>(versions.map((v) => mediaRateState(versions, v, today, unit)));
  const is: Record<MediaRateFilter, boolean> = {
    none: !last,
    negotiating: last?.status === "negotiating",
    pending_approval: last?.status === "pending_approval",
    current: !!current,
    expiring,
    expired: !current && states.has("expired"),
    // D45: on the marketplace as "Price on request" until a rate is in use.
    needs_rate: !current && l.status === "approved" && l.dataType === "VERIFIED",
  };
  return { current, expiring, is };
}

async function shape(rows: { l: Listing; rate: RateDoc | undefined }[], forVendor: boolean): Promise<MediaRateItem[]> {
  const today = todayIST();
  const soon = await expiringDays();
  const guard = forVendor ? 0 : Number(await getSetting("rate.change_guard_pct"));
  const vendors = forVendor ? [] : await Vendor.find({ _id: { $in: [...new Set(rows.map((r) => r.l.vendorId))] } }).select("legalName").lean();
  const vendorName = new Map(vendors.map((v) => [v._id, v.legalName]));
  const who = forVendor ? [] : await User.find({ _id: { $in: [...new Set(rows.flatMap((r) => (r.rate?.versions ?? []).flatMap((v) => [v.pricedBy, v.decidedBy])).filter((x): x is string => !!x))] } }).select("fullName").lean();
  const person = new Map(who.map((u) => [u._id, u.fullName]));
  return rows.map(({ l, rate }) => {
    const versions = rate?.versions ?? [];
    const d = dated(versions);
    const s = standing(l, rate, today, soon);
    return {
      inventoryId: l._id, title: l.title, category: l.category, city: l.city, locality: l.locality, listingStatus: l.status as ListingStatus,
      unit: l.pricingUnit as PricingUnit, listingRate: l.rate, vendorId: l.vendorId,
      ...(forVendor ? {} : { vendorName: vendorName.get(l.vendorId) ?? l.vendorId }),
      currentVersion: s.current?.version ?? null, expiring: s.expiring,
      versions: versions.map((v, i) => {
        const changePct = rateChangePct(v.previousClientRate, v.clientRate);
        return {
          version: v.version, status: v.status as RateVersionStatus, state: mediaRateState(d, d[i]!, today, l.pricingUnit as PricingUnit), unit: v.unit as PricingUnit,
          vendorRate: v.vendorRate, negotiated: v.negotiated ?? null, validFrom: v.validFrom, validUntil: v.validUntil,
          offers: (v.offers ?? []).map((o) => ({ side: o.side as "vendor" | "oohrena", amount: o.amount, note: o.note ?? null, at: iso(o.at)! })),
          reason: v.reason ?? null, createdAt: iso(v.createdAt)!, decidedAt: iso(v.decidedAt), agreementId: v.agreementId ?? null,
          ...(forVendor ? {} : {
            clientRate: v.clientRate ?? null, changePct, bigChange: changePct !== null && Math.abs(changePct) > guard,
            pricedBy: v.pricedBy ?? null, pricedByName: v.pricedBy ? (person.get(v.pricedBy) ?? null) : null,
            decidedBy: v.decidedBy ?? null, decidedByName: v.decidedBy ? (person.get(v.decidedBy) ?? null) : null,
          }),
        };
      }),
    };
  });
}

export async function listMediaRates(q: { scope: CityScope; vendorId?: string | undefined; forVendor: boolean; state?: MediaRateFilter | undefined; q?: string | undefined; page: number; pageSize: number }): Promise<MediaRateList> {
  const text = q.q?.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const filter = allOf(
    q.forVendor ? {} : listingScope(q.scope),
    q.vendorId ? { vendorId: q.vendorId } : {},
    q.forVendor ? { status: { $ne: "rejected" } } : { status: { $in: PRICEABLE } },
    text ? { $or: [{ _id: { $regex: `^${text}`, $options: "i" } }, { title: { $regex: text, $options: "i" } }, { locality: { $regex: text, $options: "i" } }] } : {},
  );
  const listings = await Inventory.find(filter).sort({ updatedAt: -1, _id: 1 }).select(LISTING_FIELDS).lean<Listing[]>();
  const rates = new Map((await MediaRate.find({ _id: { $in: listings.map((l) => l._id) } }).lean()).map((r) => [r._id, r]));
  const today = todayIST();
  const soon = await expiringDays();
  const counts = Object.fromEntries(MEDIA_RATE_FILTERS.map((f) => [f, 0])) as Record<MediaRateFilter, number>;
  const rows = listings
    .map((l) => ({ l, rate: rates.get(l._id), is: standing(l, rates.get(l._id), today, soon).is }))
    .filter((r) => {
      for (const f of MEDIA_RATE_FILTERS) if (r.is[f]) counts[f]++;
      return !q.state || r.is[q.state];
    });
  const page = rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
  return { items: await shape(page, q.forVendor), total: rows.length, page: q.page, pageSize: q.pageSize, counts };
}

/** `vendorId` set = the caller is that vendor; anybody else's listing answers 404. */
export async function rateListing(inventoryId: string, vendorId?: string): Promise<Listing> {
  const l = await Inventory.findOne({ _id: inventoryId, ...(vendorId ? { vendorId } : {}) }).select(LISTING_FIELDS).lean<Listing>();
  if (!l) throw notFound("Listing not found");
  return l;
}

export async function mediaRateView(l: Listing, forVendor: boolean): Promise<MediaRateItem> {
  const rate = (await loadRate(l._id)) ?? undefined;
  const view = (await shape([{ l, rate }], forVendor))[0]!;
  const last = rate?.versions[rate.versions.length - 1];
  if (!forVendor && last?.status === "pending_approval") view.approvers = await deciderNames("rates.approve", [l.cityId], [last.pricedBy]);
  return view;
}

export type UsableRate = { version: number; negotiated: number; clientRate: number; validUntil: string };
/** The approved rate in use today for each listing; a listing without one is missing from the map. */
export async function currentMediaRates(inventoryIds: string[]): Promise<Map<string, UsableRate>> {
  const listings = await Inventory.find({ _id: { $in: inventoryIds } }).select("pricingUnit").lean();
  return usableRates(listings);
}

/** Same as `currentMediaRates` for listings already loaded (one query for the rates). */
async function usableRates(listings: { _id: string; pricingUnit?: string | null }[]): Promise<Map<string, UsableRate>> {
  const out = new Map<string, UsableRate>();
  if (!listings.length) return out;
  const unit = new Map(listings.map((l) => [l._id, l.pricingUnit as PricingUnit]));
  const rates = await MediaRate.find({ _id: { $in: [...unit.keys()] } }).lean();
  const today = todayIST();
  for (const r of rates) {
    const on = unit.has(r._id) ? mediaRateOn(dated(r.versions), today, unit.get(r._id)!) : null;
    const v = on && r.versions.find((x) => x.version === on.version);
    if (v && v.negotiated != null && v.clientRate != null) out.set(r._id, { version: v.version, negotiated: v.negotiated, clientRate: v.clientRate, validUntil: v.validUntil });
  }
  return out;
}

/** D45: which of these listings can be quoted today (an approved rate is in use). The rest show "Price on request". */
export async function priceableIds(listings: { _id: string; pricingUnit?: string | null }[]): Promise<Set<string>> {
  return new Set((await usableRates(listings)).keys());
}

/** D45: every listing with a rate in use, for price filters (a listing on request has no price to compare). */
export async function allPriceableIds(): Promise<string[]> {
  const ids = (await MediaRate.distinct("_id", { "versions.status": "approved" })) as string[];
  const listings = await Inventory.find({ _id: { $in: ids } }).select("pricingUnit").lean();
  return [...(await priceableIds(listings))];
}

/**
 * The marketplace shows the client rate in use, so clients see the price they will be quoted. Runs after an approval and
 * once an hour for rates that start later. A listing without a rate in use keeps its price.
 */
export async function runMediaRateSync(only?: string[], by = "system") {
  const ids = only ?? (await MediaRate.distinct("_id", { "versions.status": "approved" }));
  const rates = await currentMediaRates(ids as string[]);
  const listings = await Inventory.find({ _id: { $in: [...rates.keys()] }, indicativePrice: { $ne: null } }).select("indicativePrice version").lean();
  let processedCount = 0;
  for (const l of listings) {
    const price = rates.get(l._id)!.clientRate;
    if (l.indicativePrice === price) continue;
    const done = await Inventory.updateOne({ _id: l._id, indicativePrice: l.indicativePrice }, { $set: { indicativePrice: price } });
    if (!done.modifiedCount) continue;
    await writeHistory(l._id, [{ field: "indicativePrice", old: l.indicativePrice, new: price }], by, l.version ?? 1);
    processedCount++;
  }
  return { processedCount };
}

/** Compare-and-set on the latest version; 409 if somebody else changed it first. */
async function updateLatest(rate: RateDoc, expected: string, update: Record<string, unknown>) {
  const idx = rate.versions.length - 1;
  const done = await MediaRate.findOneAndUpdate(
    { _id: rate._id, [`versions.${idx}.status`]: expected, [`versions.${idx + 1}`]: { $exists: false } } as never,
    update,
    { returnDocument: "after" },
  ).lean();
  if (!done) throw conflict("The rate changed. Refresh and try again.");
  return done;
}

/** New version, from the vendor's proposal or (for staff) from the rate on the listing. */
export async function proposeMediaRate(req: Request, l: Listing, input: { vendorRate?: number; validFrom: string; validUntil: string; note?: string | undefined }) {
  const byVendor = input.vendorRate !== undefined;
  if (byVendor ? l.status === "rejected" : !PRICEABLE.includes(l.status as ListingStatus)) throw conflict(`This listing is ${l.status}; a rate can't be started`);
  if (!byVendor && l.rateValidUntil && input.validUntil > l.rateValidUntil) {
    throw badRequest("The vendor's rate ends earlier", { fieldErrors: { validUntil: [`The vendor gave this rate until ${dayText(l.rateValidUntil)}`] } });
  }
  const vendorRate = input.vendorRate ?? l.rate;
  const now = new Date();
  const version = (n: number) => ({
    version: n, status: "negotiating", unit: l.pricingUnit, vendorRate, validFrom: input.validFrom, validUntil: input.validUntil,
    offers: [{ side: "vendor", amount: vendorRate, note: input.note ?? (byVendor ? null : "Rate on the listing"), by: req.user!.userId, at: now }],
    createdBy: req.user!.userId, createdAt: now,
  });
  const existing = await loadRate(l._id);
  const last = existing?.versions[existing.versions.length - 1];
  if (last && (last.status === "negotiating" || last.status === "pending_approval")) throw conflict("This listing already has a rate being agreed");
  const n = (last?.version ?? 0) + 1;
  if (!existing) {
    try {
      await MediaRate.create({ _id: l._id, vendorId: l.vendorId, versions: [version(1)] });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw conflict("The rate changed. Refresh and try again.");
      throw e;
    }
  } else {
    await updateLatest(existing, last!.status, { $push: { versions: version(n) } });
  }
  await audit(req, { action: "media_rate.propose", entity: "media_rate", entityId: l._id, after: { version: n, vendorRate, unit: l.pricingUnit, validFrom: input.validFrom, validUntil: input.validUntil, from: byVendor ? "vendor" : "listing" } });
}

async function openVersion(l: Listing, expected: RateVersionStatus, message: string) {
  const rate = await loadRate(l._id);
  const v = rate?.versions[rate.versions.length - 1];
  if (!rate || !v) throw notFound("This listing has no rate yet");
  if (v.status !== expected) throw new AppError(409, "INVALID_TRANSITION", message);
  return { rate, v, at: `versions.${rate.versions.length - 1}` };
}

export async function offerMediaRate(req: Request, l: Listing, side: "vendor" | "oohrena", input: RateOfferInput) {
  const { rate, v, at } = await openVersion(l, "negotiating", "Offers can be made only while negotiating");
  await updateLatest(rate, "negotiating", { $push: { [`${at}.offers`]: { side, amount: input.amount, note: input.note ?? null, by: req.user!.userId, at: new Date() } } });
  await audit(req, { action: "media_rate.offer", entity: "media_rate", entityId: l._id, after: { version: v.version, side, amount: input.amount } });
}

/** The agreed rate can't be more than the vendor last asked for. */
export async function priceMediaRate(req: Request, l: Listing, input: MediaRatePriceInput) {
  const { rate, v, at } = await openVersion(l, "negotiating", "Rates can be set only while negotiating");
  const asked = [...v.offers].reverse().find((o) => o.side === "vendor")?.amount ?? v.vendorRate;
  if (input.negotiated > asked) throw badRequest("The negotiated rate is above what the vendor asks", { fieldErrors: { negotiated: ["Can't be above the vendor's last offer"] } });
  if (v.validUntil < todayIST()) throw conflict("The dates of this rate have passed. Ask the vendor for a new one.");
  const before = mediaRateOn(rate.versions.map((x) => ({ ...x, status: x.status as RateVersionStatus, unit: x.unit as PricingUnit })), todayIST(), l.pricingUnit as PricingUnit);
  await updateLatest(rate, "negotiating", {
    $set: {
      // D41 (owner, 24 Dec 2026): the client pays the negotiated rate; OOHRENA's income is the platform fee on the quote.
      [`${at}.negotiated`]: input.negotiated, [`${at}.clientRate`]: input.negotiated, [`${at}.previousClientRate`]: before?.clientRate ?? null,
      [`${at}.pricedBy`]: req.user!.userId, [`${at}.pricedAt`]: new Date(), [`${at}.status`]: "pending_approval",
    },
  });
  await audit(req, { action: "media_rate.price", entity: "media_rate", entityId: l._id, before: { version: v.version, status: "negotiating", clientRate: before?.clientRate ?? null }, after: { version: v.version, status: "pending_approval", negotiated: input.negotiated, clientRate: input.negotiated } });
}

export async function decideMediaRate(req: Request, l: Listing, input: RateDecisionInput) {
  const { rate, v, at } = await openVersion(l, "pending_approval", "Only a rate pending approval can be decided");
  if (v.pricedBy === req.user!.userId) throw forbidden("The person who set the prices can't approve them");
  const approve = input.decision === "approve";
  if (approve && v.validUntil < todayIST()) throw conflict("The dates of this rate have passed; it can't be approved");
  if (approve && v.unit !== l.pricingUnit) throw conflict("The listing's pricing unit changed after this rate was made. Reject it and start a new one.");
  const status = approve ? "approved" : "rejected";
  // Module 06 / acceptance item 7: the rate is approved under the vendor's agreement in force today, if there is one.
  const agreementId = approve ? await agreementInForce(l.vendorId, todayIST()) : null;
  await updateLatest(rate, "pending_approval", {
    $set: { [`${at}.status`]: status, [`${at}.decidedBy`]: req.user!.userId, [`${at}.decidedAt`]: new Date(), [`${at}.reason`]: input.reason ?? null, [`${at}.agreementId`]: agreementId },
  });
  await audit(req, {
    action: `media_rate.${status}`, entity: "media_rate", entityId: l._id, before: { version: v.version, status: "pending_approval" },
    after: { version: v.version, status, vendorRate: v.vendorRate, negotiated: v.negotiated, clientRate: v.clientRate, validFrom: v.validFrom, validUntil: v.validUntil, agreementId }, ...(input.reason ? { reason: input.reason } : {}),
  });
  if (approve) await runMediaRateSync([l._id], req.user!.userId);
}

registerApprovalSource({
  permission: "rates.approve",
  load: async (s) => {
    const open = (await MediaRate.find(allOf({ "versions.status": "pending_approval" }, await byListing(s, "_id")) as never).sort({ updatedAt: 1 }).limit(300).lean());
    const inv = new Map((await Inventory.find({ _id: { $in: open.map((r) => r._id) } }).select("title cityId").lean()).map((i) => [i._id, i]));
    const guard = Number(await getSetting("rate.change_guard_pct"));
    return open.flatMap((r) => {
      const v = r.versions.find((x) => x.status === "pending_approval");
      if (!v) return [];
      const change = rateChangePct(v.previousClientRate, v.clientRate);
      const flag = change !== null && Math.abs(change) > guard ? `, ${change > 0 ? "+" : ""}${change}% against the rate in use` : "";
      return [{
        type: "media_rate", typeLabel: "Media rate", id: r._id, title: inv.get(r._id)?.title ?? r._id, detail: `${v.clientRate != null ? `${rupees(v.clientRate)} ${PRICING_UNIT_LABEL[v.unit as PricingUnit]} · ` : ""}Version ${v.version}${flag}`, cityIds: [inv.get(r._id)?.cityId],
        requestedBy: v.pricedBy ?? null, notBy: [v.pricedBy], requestedAt: v.pricedAt ?? r.updatedAt, permission: "rates.approve" as const, tab: "media-rates",
      }];
    });
  },
});
