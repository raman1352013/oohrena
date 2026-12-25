import { buildLocationEntries, cityKeyOf, findLocationByCity, matchMasterCity, type CityMatch, type CustomLocationRow, type MasterCity, type StateCode } from "@oohrena/shared";
import { CityRollout } from "../models/city-rollout.js";
import { LocationMaster } from "../models/location-master.js";
import { badRequest } from "./errors.js";
import { nextId } from "./ids.js";

/**
 * Priority 1, City Master linking. A record's city text becomes a CTY- id of the city master; the text itself is kept.
 * Only imports the two master collections, so models can use it in their save hooks.
 */
export type CityHint = { stateCode?: string | null | undefined; pin?: string | null | undefined };

/** The admin-added rows (LOC-) of these cities. */
export async function customRowsFor(cities: readonly string[]): Promise<CustomLocationRow[]> {
  const keys = [...new Set(cities.map(cityKeyOf))].filter(Boolean);
  if (!keys.length) return [];
  return (await LocationMaster.find({ cityKey: { $in: keys } }).lean()).map((d) => ({
    locationId: d.locationId, stateCode: d.stateCode as StateCode, zone: d.zone || undefined, district: d.district, city: d.city,
    area: d.area || undefined, active: d.active,
  }));
}

/** Matches a typed name against the built-in geography plus the admin-added rows (LOC-). */
export async function matchCity(city: string | null | undefined, hint: CityHint = {}): Promise<CityMatch> {
  return matchMasterCity(city, hint, await customRowsFor([city ?? ""]));
}

/** The city's CTY- row. The first record in a city makes the row as Inactive, so nothing becomes visible by itself. */
export async function cityRowFor(m: MasterCity): Promise<string> {
  const key = { stateCode: m.stateCode, cityKey: cityKeyOf(m.city) };
  const found = await CityRollout.findOne(key).select("_id").lean();
  if (found) return found._id;
  const _id = await nextId("CTY");
  try {
    await CityRollout.create({
      _id, ...key, city: m.city, status: "inactive", auto: true, createdBy: "system",
      history: [{ from: null, to: "inactive", by: "system", at: new Date(), reason: "Added by the system with the first record in this city" }],
    });
    return _id;
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e;
    return (await CityRollout.findOne(key).select("_id").lean())!._id;
  }
}

/** CTY- id for a typed city, or null when the name isn't in the master or two states share it. Never a guess. */
export async function resolveCityId(city: string | null | undefined, hint: CityHint = {}): Promise<string | null> {
  const m = await matchCity(city, hint);
  return m.status === "linked" ? cityRowFor(m.match) : null;
}

/** State, district and city of a linked record, for forms that start from it. */
export async function placeOf(cityId: string | null | undefined): Promise<MasterCity | null> {
  const row = cityId ? await CityRollout.findById(cityId).select("stateCode city").lean() : null;
  if (!row) return null;
  const at = findLocationByCity(row.city, buildLocationEntries(await customRowsFor([row.city])), [row.stateCode as StateCode]);
  return at?.stateCode === row.stateCode ? at : null;
}

export const uniqueIds = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x))].sort();

/* ---------- Choosing a city for a new record ---------- */
/*
 * A city comes from the location master, never from free text (owner, 24 Dec 2026): these refuse any other name with a
 * field error and give back the master's spelling. A missing city or area is added in Admin → Location Masters first.
 */
const refuse = (field: string, message: string) => badRequest(message, { fieldErrors: { [field]: [message] } });
export const notInMaster = (city: string) => (city.trim() ? `"${city.trim()}" is not in the city list` : "Choose a city from the list");

export type ChosenCity = { city: string; cityId: string | null; stateCode: StateCode | null };
/** One city and its CTY- row. Two states share a few names: without a state or a deciding PIN it stays unlinked for an Admin. */
export async function chosenCity(city: string, hint: CityHint = {}, field = "city"): Promise<ChosenCity> {
  const m = await matchCity(city, hint);
  if (m.status === "unknown") throw refuse(field, notInMaster(city));
  if (m.status === "ambiguous") return { city: m.options[0]!.city, cityId: null, stateCode: null };
  return { city: m.match.city, cityId: await cityRowFor(m.match), stateCode: m.match.stateCode };
}

/** A list of cities (where a vendor works), without repeats. */
export async function chosenCities(cities: readonly string[], field: string): Promise<string[]> {
  const rows = await customRowsFor(cities);
  const names = cities.map((c) => {
    const m = matchMasterCity(c, {}, rows);
    if (m.status === "unknown") throw refuse(field, notInMaster(c));
    return m.status === "linked" ? m.match.city : m.options[0]!.city;
  });
  return [...new Set(names)];
}

/** State → district → city as the forms ask for it; the three must belong together. */
export async function chosenPlace(p: { stateCode: StateCode; district: string; city: string }, fields = { district: "district", city: "city" }) {
  const here = buildLocationEntries(await customRowsFor([p.city])).filter((e) => e.active && e.stateCode === p.stateCode && cityKeyOf(e.city) === cityKeyOf(p.city));
  if (!here.length) throw refuse(fields.city, notInMaster(p.city));
  const hit = here.find((e) => cityKeyOf(e.district) === cityKeyOf(p.district));
  if (!hit) throw refuse(fields.district, `${here[0]!.city} is in ${here[0]!.district} district`);
  return { stateCode: p.stateCode, district: hit.district, city: hit.city };
}
