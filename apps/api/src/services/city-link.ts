import type { Request } from "express";
import { cityKeyOf, type CityLinkInput, type CityLinkSummary, type UnlinkedCityRecord } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { cityRowFor, matchCity, resolveCityId, uniqueIds } from "../lib/city-resolver.js";
import { AppError, notFound } from "../lib/errors.js";
import { Booking, Quote, WorkOrder } from "../models/booking.js";
import { cityIdsOfListings } from "../models/city-link.js";
import { Campaign } from "../models/execution.js";
import { Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";

/**
 * Priority 1, City Master linking for records saved before the link existed. Safe to run again and again:
 * it only fills empty links, never changes one, and leaves unknown or ambiguous names for a person to decide.
 */
const NO_CITIES = { $or: [{ cityIds: { $exists: false } }, { cityIds: { $size: 0 } }] };
const BATCH = 2000;

type OfficeAt = { business?: { officeAddress?: { stateCode?: string; pin?: string } } | null };
const officeOf = (v: OfficeAt) => v.business?.officeAddress;

async function linkDeals() {
  let n = 0;
  for (const M of [Quote, Booking, WorkOrder] as unknown as (typeof Booking)[]) {
    for (const d of await M.find(NO_CITIES).select("items.inventoryId").limit(BATCH).lean<{ _id: string; items?: { inventoryId: string }[] }[]>()) {
      const cityIds = await cityIdsOfListings((d.items ?? []).map((i) => i.inventoryId));
      if (cityIds.length) n += (await M.updateOne({ _id: d._id }, { $set: { cityIds } })).modifiedCount;
    }
  }
  for (const M of [Campaign, ServiceWorkOrder] as unknown as (typeof Campaign)[]) {
    for (const d of await M.find(NO_CITIES).select("bookingId").limit(BATCH).lean<{ _id: string; bookingId: string }[]>()) {
      const b = await Booking.findById(d.bookingId).select("cityIds").lean<{ cityIds?: string[] }>();
      if (b?.cityIds?.length) n += (await M.updateOne({ _id: d._id }, { $set: { cityIds: b.cityIds } })).modifiedCount;
    }
  }
  return n;
}

async function linkLead(l: { _id: string; inventoryIds?: string[]; city?: string | null; stateCode?: string | null }) {
  const sites = await cityIdsOfListings(l.inventoryIds ?? []);
  if (l.inventoryIds?.length && !sites.length) return 0;
  const cityIds = uniqueIds([...sites, l.city ? await resolveCityId(l.city, { stateCode: l.stateCode }) : null]);
  return cityIds.length ? (await Lead.updateOne({ _id: l._id }, { $set: { cityIds } })).modifiedCount : 0;
}

/** Background job `city_link` (also run once at start): fills every link that has exactly one answer. */
export async function runCityLink() {
  let processedCount = 0;
  for (const i of await Inventory.find({ cityId: null }).select("city pin").limit(BATCH).lean<{ _id: string; city: string; pin: string }[]>()) {
    const cityId = await resolveCityId(i.city, { pin: i.pin });
    if (cityId) processedCount += (await Inventory.updateOne({ _id: i._id, cityId: null }, { $set: { cityId } }, { timestamps: false })).modifiedCount;
  }
  for (const v of await Vendor.find({ cityId: null }).select("city business.officeAddress").limit(BATCH).lean<({ _id: string; city: string } & OfficeAt)[]>()) {
    const office = officeOf(v);
    const cityId = (await resolveCityId(v.city, { stateCode: office?.stateCode })) ?? (office?.stateCode ? null : await resolveCityId(v.city));
    if (cityId) processedCount += (await Vendor.updateOne({ _id: v._id, cityId: null }, { $set: { cityId } }, { timestamps: false })).modifiedCount;
  }
  for (const l of await Lead.find(NO_CITIES).select("inventoryIds city stateCode").limit(BATCH).lean<{ _id: string; inventoryIds?: string[]; city?: string | null; stateCode?: string | null }[]>()) {
    processedCount += await linkLead(l);
  }
  processedCount += await linkDeals();
  return { processedCount };
}

/** How many records are linked, and the ones a person has to decide. */
export async function cityLinkSummary(): Promise<CityLinkSummary> {
  const noCity = { cityId: null };
  const [inv, invNo, ven, venNo, lead, leadNo, quote, quoteNo, book, bookNo, wo, woNo, cmp, cmpNo] = await Promise.all([
    Inventory.countDocuments({}), Inventory.countDocuments(noCity), Vendor.countDocuments({}), Vendor.countDocuments(noCity),
    Lead.countDocuments({}), Lead.countDocuments(NO_CITIES), Quote.countDocuments({}), Quote.countDocuments(NO_CITIES),
    Booking.countDocuments({}), Booking.countDocuments(NO_CITIES), WorkOrder.countDocuments({}), WorkOrder.countDocuments(NO_CITIES),
    Campaign.countDocuments({}), Campaign.countDocuments(NO_CITIES),
  ]);
  const records: UnlinkedCityRecord[] = [];
  const add = async (kind: UnlinkedCityRecord["kind"], id: string, title: string, cityText: string | null, hint: { stateCode?: string | undefined; pin?: string | undefined }) => {
    const m = await matchCity(cityText, hint);
    records.push({
      kind, id, title, cityText, reason: !cityText ? "missing" : m.status === "ambiguous" ? "ambiguous" : "unknown",
      options: m.status === "ambiguous" ? m.options : m.status === "linked" ? [m.match] : [],
    });
  };
  for (const i of await Inventory.find(noCity).select("title city pin").limit(200).lean<{ _id: string; title: string; city: string; pin: string }[]>()) await add("inventory", i._id, i.title, i.city, { pin: i.pin });
  for (const v of await Vendor.find(noCity).select("legalName city business.officeAddress").limit(200).lean<({ _id: string; legalName: string; city: string } & OfficeAt)[]>()) await add("vendor", v._id, v.legalName, v.city, { stateCode: officeOf(v)?.stateCode });
  for (const l of await Lead.find({ $and: [NO_CITIES, { status: { $nin: ["lost", "closed"] } }] }).select("requirement city inventoryIds").limit(200).lean<{ _id: string; requirement?: string; city?: string | null; inventoryIds?: string[] }[]>()) {
    await add("lead", l._id, (l.requirement || l._id).slice(0, 80), l.city ?? null, {});
  }
  return {
    linked: { inventory: inv - invNo, vendors: ven - venNo, leads: lead - leadNo, quotes: quote - quoteNo, bookings: book - bookNo, workOrders: wo - woNo, campaigns: cmp - cmpNo },
    unlinked: { inventory: invNo, vendors: venNo, leads: leadNo, quotes: quoteNo, bookings: bookNo, workOrders: woNo, campaigns: cmpNo },
    records,
  };
}

/**
 * A person links one record to a master city. The record's city text is set to the master's spelling, so search,
 * filters and reports agree; the old text stays in the audit log. Deals on a newly linked site are linked right after.
 */
export async function linkRecordToCity(req: Request, input: CityLinkInput) {
  const m = await matchCity(input.city, { stateCode: input.stateCode });
  if (m.status !== "linked") throw new AppError(409, "CONFLICT", "This city isn't in the location master. Add it there first, then link the record.");
  const Model = { inventory: Inventory, vendor: Vendor, lead: Lead }[input.kind] as unknown as typeof Inventory;
  const before = await Model.findById(input.id).select("city cityId cityIds").lean<{ _id: string; city?: string | null; cityId?: string | null; cityIds?: string[] }>();
  if (!before) throw notFound("Record not found");
  const cityId = await cityRowFor(m.match);
  if (input.kind === "lead") await Lead.updateOne({ _id: input.id }, { $set: { city: m.match.city, stateCode: m.match.stateCode, cityIds: uniqueIds([cityId]) } });
  else await Model.updateOne({ _id: input.id }, { $set: { city: m.match.city, cityId } });
  await audit(req, {
    action: "city.link", entity: input.kind, entityId: input.id,
    before: { city: before.city ?? null, cityId: before.cityId ?? before.cityIds ?? null }, after: { city: m.match.city, cityId }, reason: input.reason,
  });
  if (input.kind === "inventory") {
    for (const l of await Lead.find({ $and: [NO_CITIES, { inventoryIds: input.id }] }).select("inventoryIds city stateCode").lean<{ _id: string; inventoryIds?: string[]; city?: string | null; stateCode?: string | null }[]>()) await linkLead(l);
    await linkDeals();
  }
  return { kind: input.kind, id: input.id, city: m.match.city, cityId, cityKey: cityKeyOf(m.match.city) };
}
