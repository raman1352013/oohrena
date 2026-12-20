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
  /** true = the system made this row when the first record in the city was saved; nobody has set it up yet. */
  auto: boolean;
  managerId: string | null;
  managerName: string | null;
  readiness: CityReadinessReview | null;
};

/* ---------- Priority 1: set up a city from the screen, then review it before it opens ---------- */
/** What a city needs before it opens (Mandate Part 4, steps 3–8). The first five are counted from records. */
export const CITY_READINESS_CHECKS = ["manager", "territories", "staff", "verifier", "vendors", "process", "support"] as const;
export type CityReadinessCheck = (typeof CITY_READINESS_CHECKS)[number];
export const CITY_READINESS_LABEL: Record<CityReadinessCheck, string> = {
  manager: "City manager assigned",
  territories: "Areas added in the location master",
  staff: "Staff assigned to the city",
  verifier: "A verifier covers the city",
  vendors: "At least one approved vendor",
  process: "Team trained on onboarding, verification and proof",
  support: "Support contact shared with vendors",
};
/** Checks a person confirms; the rest come from the records. */
export const MANUAL_READINESS_CHECKS: readonly CityReadinessCheck[] = ["process", "support"];

export type CityReadinessReview = {
  checks: Partial<Record<CityReadinessCheck, boolean>>;
  note: string;
  passed: boolean;
  by: string;
  at: string;
};
export type CityReadinessView = {
  cityId: string;
  city: string;
  checks: { key: CityReadinessCheck; label: string; ok: boolean; detail: string; manual: boolean }[];
  ready: boolean;
  review: CityReadinessReview | null;
};

export const cityReadinessInput = z
  .object({ process: z.boolean(), support: z.boolean(), note: z.string().trim().min(3, "Write what was checked").max(1000) })
  .strict();
export type CityReadinessInput = z.infer<typeof cityReadinessInput>;

export const cityManagerInput = z
  .object({ userId: z.string().trim().regex(/^USR-\d{6}$/, "Choose a person").nullable(), reason })
  .strict();
export type CityManagerInput = z.infer<typeof cityManagerInput>;

/** Statuses that open a city to people outside the company; they need a passed readiness review. */
export const REVIEWED_CITY_STATUSES: readonly CityStatus[] = ["pilot", "public"];

/* ---------- Priority 1: every record is linked to a city in the master ---------- */
export type UnlinkedCityRecord = {
  kind: "inventory" | "vendor" | "lead";
  id: string;
  title: string;
  cityText: string | null;
  /** unknown = the name isn't in the location master; ambiguous = two states have a city with this name. */
  reason: "unknown" | "ambiguous" | "missing";
  options: { stateCode: string; city: string; district: string }[];
};
type LinkCounts = { inventory: number; vendors: number; leads: number; quotes: number; bookings: number; workOrders: number; campaigns: number };
export type CityLinkSummary = { linked: LinkCounts; unlinked: LinkCounts; records: UnlinkedCityRecord[] };

export const cityLinkInput = z
  .object({
    kind: z.enum(["inventory", "vendor", "lead"]),
    id: z.string().trim().min(3).max(40),
    stateCode: z.enum(STATE_CODES, { error: "Choose a state" }),
    city: z.string().trim().min(2, "Choose a city").max(80),
    reason,
  })
  .strict();
export type CityLinkInput = z.infer<typeof cityLinkInput>;

/** A city the signed-in person may filter by. */
export type CityOption = { cityId: string; city: string; stateCode: string; status: CityStatus };
