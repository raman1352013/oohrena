import { cityKeyOf, matchMasterCity, type CityMatch, type CustomLocationRow, type MasterCity, type StateCode } from "@oohrena/shared";
import { CityRollout } from "../models/city-rollout.js";
import { LocationMaster } from "../models/location-master.js";
import { nextId } from "./ids.js";

/**
 * Priority 1, City Master linking. A record's city text becomes a CTY- id of the city master; the text itself is kept.
 * Only imports the two master collections, so models can use it in their save hooks.
 */
export type CityHint = { stateCode?: string | null | undefined; pin?: string | null | undefined };

/** Matches a typed name against the built-in geography plus the admin-added rows (LOC-). */
export async function matchCity(city: string | null | undefined, hint: CityHint = {}): Promise<CityMatch> {
  const key = cityKeyOf(city ?? "");
  if (!key) return { status: "unknown" };
  const rows = await LocationMaster.find({ cityKey: key }).lean();
  return matchMasterCity(
    city,
    hint,
    rows.map((d): CustomLocationRow => ({
      locationId: d.locationId, stateCode: d.stateCode as StateCode, zone: d.zone || undefined, district: d.district, city: d.city,
      area: d.area || undefined, active: d.active,
    })),
  );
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

export const uniqueIds = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x))].sort();
