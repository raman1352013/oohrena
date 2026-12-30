import type { Request } from "express";
import { ROLES, can, isCentralRole, isCityBoundRole, type Permission, type Role } from "@oohrena/shared";
import { AppError } from "../lib/errors.js";
import { Booking } from "../models/booking.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";

/**
 * Priority 1, City-wise data restriction. Every staff list goes through one of the filters below.
 *  - own:   the cities this person is limited to (null = every city);
 *  - asked: a city chosen in the filter (?cityId=CTY-…), for people who may see more than one.
 * A deal or campaign is open to a limited person only when every city on it is theirs; a vendor when any of its cities is.
 */
export type CityScope = { own: string[] | null; asked: string | null };
type Filter = Record<string, unknown>;

/** Background jobs and checks that must see everything. */
export const EVERY_CITY: CityScope = { own: null, asked: null };
export const CITY_ID_RE = /^CTY-\d{6}$/;

export function cityScopeOf(req: Request): CityScope {
  const q = req.query.cityId;
  return { own: req.user?.cityIds ?? null, asked: typeof q === "string" && CITY_ID_RE.test(q) ? q : null };
}
export const isLimited = (s: CityScope) => !!(s.own || s.asked);

/** Joins filters without one overwriting another's keys. */
export function allOf(...filters: Filter[]): Filter {
  const list = filters.filter((f) => Object.keys(f).length);
  return list.length > 1 ? { $and: list } : (list[0] ?? {});
}

/** Inventory documents (one city each). */
export const listingScope = (s: CityScope): Filter =>
  allOf(s.own ? { cityId: { $in: s.own } } : {}, s.asked ? { cityId: s.asked } : {});

/** Documents with `cityIds`: leads, quotes, bookings, work orders, campaigns, service work orders. */
export const recordScope = (s: CityScope): Filter =>
  allOf(s.own ? { cityIds: { $in: s.own, $not: { $elemMatch: { $nin: s.own } } } } : {}, s.asked ? { cityIds: s.asked } : {});

/** Vendors: home city, or any city where they have a listing. */
export async function vendorScope(s: CityScope): Promise<Filter> {
  const one = async (cities: string[]): Promise<Filter> => ({
    $or: [{ cityId: { $in: cities } }, { _id: { $in: await Inventory.distinct("vendorId", { cityId: { $in: cities } }) } }],
  });
  return allOf(s.own ? await one(s.own) : {}, s.asked ? await one([s.asked]) : {});
}

/** Child records, filtered through the booking / listing / vendor they belong to. */
export async function byBooking(s: CityScope, field = "bookingId"): Promise<Filter> {
  return isLimited(s) ? { [field]: { $in: await Booking.distinct("_id", recordScope(s)) } } : {};
}
export async function byListing(s: CityScope, field = "inventoryId"): Promise<Filter> {
  return isLimited(s) ? { [field]: { $in: await Inventory.distinct("_id", listingScope(s)) } } : {};
}
export async function byVendor(s: CityScope, field = "vendorId"): Promise<Filter> {
  return isLimited(s) ? { [field]: { $in: await Vendor.distinct("_id", await vendorScope(s)) } } : {};
}

/** Duplicate flags name two records; both must be in the person's cities, so a flag never reveals another city's record. */
export async function duplicateScope(s: CityScope): Promise<Filter> {
  if (!isLimited(s)) return {};
  const [sites, leads] = await Promise.all([Inventory.distinct("_id", listingScope(s)), Lead.distinct("_id", recordScope(s))]);
  const ids = [...(sites as string[]), ...(leads as string[])];
  return { entityA: { $in: ids }, entityB: { $in: ids } };
}

/** May this person work on a record with these cities? Unlinked records ([]) are for people with every city. */
export function coversCities(own: string[] | null | undefined, cityIds: readonly string[]): boolean {
  if (!own) return true;
  return cityIds.length > 0 && cityIds.every((c) => own.includes(c));
}

/** New records made by a limited person must be in their cities (400 with the field, so the form can show it). */
export function assertNewRecordCities(req: Request, cityIds: readonly string[], field = "city") {
  if (coversCities(req.user?.cityIds ?? null, cityIds)) return;
  const message = cityIds.length ? "This city is outside your area" : "Choose a city from the list";
  throw new AppError(400, "VALIDATION_ERROR", message, { fieldErrors: { [field]: [message] } });
}

/**
 * Staff to tell about a record: the given roles, active, and allowed to see its city. Without this, a person limited
 * to one city would get another city's work in their inbox.
 */
export async function staffRecipients(roles: Role[], cityIds: readonly (string | null | undefined)[]) {
  const cities = cityIds.filter((x): x is string => !!x);
  const users = await User.find({ role: { $in: roles }, status: "active" }).select("_id email mobile role cityIds").lean();
  return users
    .filter((u) => coversCities(Array.isArray(u.cityIds) ? u.cityIds : null, cities))
    .map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile }));
}

/** Names of the active staff who may decide something in these cities, without the people who asked for it. */
export async function deciderNames(permission: Permission, cityIds: readonly (string | null | undefined)[], notBy: readonly (string | null | undefined)[]) {
  const cities = cityIds.filter((x): x is string => !!x);
  const roles = ROLES.filter((r) => can(r, permission));
  const users = await User.find({ role: { $in: roles }, status: "active", _id: { $nin: notBy.filter((x): x is string => !!x) } }).select("fullName role cityIds").sort({ fullName: 1 }).lean();
  return users.filter((u) => isCentralRole(u.role) || coversCities(Array.isArray(u.cityIds) ? u.cityIds : isCityBoundRole(u.role) ? [] : null, cities)).map((u) => u.fullName);
}

/** Same, for work on one listing. */
export async function staffForListing(roles: Role[], inventoryId: string) {
  const i = await Inventory.findById(inventoryId).select("cityId").lean<{ cityId?: string | null }>();
  return staffRecipients(roles, [i?.cityId]);
}
