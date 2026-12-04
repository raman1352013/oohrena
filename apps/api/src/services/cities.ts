import { isStaffRole, visibleCityStatuses, type CityViewer, type Role } from "@oohrena/shared";
import { CityRollout } from "../models/city-rollout.js";
import { getSetting } from "./settings.js";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function viewerFor(role: Role | undefined): CityViewer {
  if (!role) return "anonymous";
  if (isStaffRole(role)) return "staff";
  if (role === "client") return "client";
  return "other";
}

/**
 * Master MVP Blueprint A09 / TC39: an extra Inventory filter that keeps listings to the cities
 * this viewer may see. Returns null when city gating is off (every approved listing stays visible).
 * When gating is on, a city that has no rollout row is treated as inactive.
 */
export async function cityVisibilityFilter(role: Role | undefined): Promise<Record<string, unknown> | null> {
  if (!(await getSetting("marketplace.city_gating"))) return null;
  const rows = await CityRollout.find({ status: { $in: visibleCityStatuses(viewerFor(role)) } }).select("city").lean();
  if (!rows.length) return { _id: { $in: [] } };
  return { city: { $in: rows.map((r) => new RegExp(`^${esc(r.city)}$`, "i")) } };
}

/** Merge the city filter into an Inventory query without overwriting an existing `city` condition. */
export function withCityFilter(filter: Record<string, unknown>, cityFilter: Record<string, unknown> | null) {
  if (!cityFilter) return filter;
  const and = Array.isArray(filter.$and) ? [...(filter.$and as unknown[])] : [];
  return { ...filter, $and: [...and, cityFilter] };
}
