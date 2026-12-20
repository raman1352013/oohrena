import { uniqueIds } from "./city-resolver.js";
import { CityRollout } from "../models/city-rollout.js";
import { User } from "../models/foundation.js";

/** Display names for IDs, one query per list. */
export async function userNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = uniqueIds(ids);
  const rows = list.length ? await User.find({ _id: { $in: list } }).select("fullName").lean() : [];
  return new Map(rows.map((u) => [u._id, u.fullName]));
}
export async function cityNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = uniqueIds(ids);
  const rows = list.length ? await CityRollout.find({ _id: { $in: list } }).select("city").lean() : [];
  return new Map(rows.map((c) => [c._id, c.city]));
}

/** The start and end of a calendar day in India, for "done today" counts. */
export function istDay(day: string): { $gte: Date; $lt: Date } {
  const from = Date.parse(`${day}T00:00:00+05:30`);
  return { $gte: new Date(from), $lt: new Date(from + 86_400_000) };
}
