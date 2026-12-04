import { z } from "zod";
import { STATE_CODES } from "./geo.js";

/**
 * Master MVP Blueprint Part 3 / A09: city rollout status. One platform, many cities;
 * a city's visibility is configuration, never a separate app or database.
 *
 * - inactive: nothing in this city is shown to anyone in search.
 * - internal: staff only (Orai internal validation).
 * - pilot:    staff and signed-in clients (controlled external pilot).
 * - public:   everyone, including anonymous visitors.
 *
 * The gate is only enforced when the setting `marketplace.city_gating` is on, so existing
 * live cities keep working until Admin has entered them here.
 */
export const CITY_STATUSES = ["inactive", "internal", "pilot", "public"] as const;
export type CityStatus = (typeof CITY_STATUSES)[number];

export const CITY_STATUS_LABEL: Record<CityStatus, string> = {
  inactive: "Inactive",
  internal: "Internal",
  pilot: "Pilot",
  public: "Public",
};

/** A city can move between any two statuses (rollback included); a reason is always required. */
export const CITY_TRANSITIONS: Record<CityStatus, readonly CityStatus[]> = {
  inactive: ["internal", "pilot", "public"],
  internal: ["inactive", "pilot", "public"],
  pilot: ["inactive", "internal", "public"],
  public: ["inactive", "internal", "pilot"],
};

/** Which statuses a viewer may see in search when gating is on. */
export type CityViewer = "anonymous" | "client" | "staff" | "other";
export function visibleCityStatuses(viewer: CityViewer): CityStatus[] {
  if (viewer === "staff") return ["internal", "pilot", "public"];
  if (viewer === "client") return ["pilot", "public"];
  return ["public"];
}

/** Proposed five-city pilot (Part 3). Admin adds them; nothing is switched on automatically. */
export const PILOT_CITIES = [
  { stateCode: "UP", city: "Orai", order: 1 },
  { stateCode: "UP", city: "Jhansi", order: 2 },
  { stateCode: "MP", city: "Gwalior", order: 3 },
  { stateCode: "MP", city: "Guna", order: 4 },
  { stateCode: "MP", city: "Shivpuri", order: 5 },
] as const;

const reason = z.string().trim().min(3, "Give a reason (at least 3 characters)").max(500);

export const cityRolloutCreateInput = z
  .object({
    stateCode: z.enum(STATE_CODES),
    city: z.string().trim().min(2, "Enter the city").max(80),
    status: z.enum(CITY_STATUSES).default("inactive"),
    reason,
  })
  .strict();
export type CityRolloutCreateInput = z.infer<typeof cityRolloutCreateInput>;

export const cityStatusChangeInput = z
  .object({
    status: z.enum(CITY_STATUSES),
    reason,
  })
  .strict();
export type CityStatusChangeInput = z.infer<typeof cityStatusChangeInput>;

export type CityRolloutItem = {
  cityId: string;
  stateCode: string;
  city: string;
  status: CityStatus;
  updatedAt: string;
  history: { from: CityStatus | null; to: CityStatus; by: string; at: string; reason: string }[];
};
