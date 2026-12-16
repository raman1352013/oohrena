import { z } from "zod";

/**
 * V1.17 — re-verification of live listings (Vendor Blueprint). Every approval sets a due date
 * (today + setting reverify.cycle_days). Reminders go out at the days in reverify.reminders; the vendor updates the
 * evidence (photos, permit) and asks for re-verification; a verifier runs a re-verification round in the console.
 * Past the due date an approved listing becomes Expired (D8 status, no new status), out of search, with running
 * bookings left as they are. The schedule lives in its own collection keyed by inventoryId (VBCC untouched).
 */

export const REVERIFY_STATES = ["no_date", "scheduled", "due_soon", "expired"] as const;
export type ReverifyState = (typeof REVERIFY_STATES)[number];
export const REVERIFY_STATE_LABEL: Record<ReverifyState, string> = {
  no_date: "No re-verification date",
  scheduled: "Verified",
  due_soon: "Re-verification due soon",
  expired: "Expired — re-verification missed",
};

export const ROUND_KINDS = ["first", "reverify"] as const;
export type RoundKind = (typeof ROUND_KINDS)[number];
export const ROUND_KIND_LABEL: Record<RoundKind, string> = { first: "Verification", reverify: "Re-verification" };

export const REVERIFY_REQUEST_SOURCES = ["vendor", "admin"] as const;
export type ReverifyRequestSource = (typeof REVERIFY_REQUEST_SOURCES)[number];

/** Vendor: evidence updated, please re-verify. */
export const reverifyRequestInput = z.object({ note: z.string().trim().max(500).optional() }).strict();
export type ReverifyRequestInput = z.infer<typeof reverifyRequestInput>;

/** Admin / verifier: ask for re-verification now (for example after a buyer complaint). A reason is required. */
export const adminReverifyRequestInput = z
  .object({ reason: z.string().trim().min(5, "Say why (at least 5 characters)").max(500) })
  .strict();
export type AdminReverifyRequestInput = z.infer<typeof adminReverifyRequestInput>;

/** Admin: give live listings that were approved before V1.17 (no due date yet) their first due date. */
export const startReverifyCycleInput = z
  .object({ reason: z.string().trim().min(5, "Say why (at least 5 characters)").max(500) })
  .strict();
export type StartReverifyCycleInput = z.infer<typeof startReverifyCycleInput>;

export type ReverifyItem = {
  inventoryId: string;
  title: string;
  city: string;
  vendorId: string;
  vendorName: string | null;
  listingStatus: string;
  /** YYYY-MM-DD, null for a live listing approved before V1.17 that has no cycle yet. */
  dueOn: string | null;
  /** Days until dueOn (negative once passed). */
  daysLeft: number | null;
  state: ReverifyState;
  requestedAt: string | null;
  requestSource: ReverifyRequestSource | null;
  requestReason: string | null;
  /** Latest decided re-verification round, so the vendor sees what to fix. */
  lastRound: { roundId: string; result: string; remarks: string | null; decidedAt: string | null } | null;
  openRound: { roundId: string; verifierId: string } | null;
};

export type ReverifyOverview = {
  items: ReverifyItem[];
  /** Live listings that have no due date yet (approved before V1.17). */
  withoutDate: number;
  windowDays: number;
  cycleDays: number;
};

/** Days from `today` to `dueOn`, both YYYY-MM-DD. */
export const reverifyDaysLeft = (dueOn: string, today: string) =>
  Math.round((Date.parse(`${dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

/** State shown to vendor and Admin. `windowDays` is the largest reminder day (the "due soon" window). */
export function reverifyState(listingStatus: string, dueOn: string | null, expiredFor: string | null, today: string, windowDays: number): ReverifyState {
  if (listingStatus === "expired" && expiredFor) return "expired";
  if (!dueOn) return "no_date";
  return reverifyDaysLeft(dueOn, today) <= windowDays ? "due_soon" : "scheduled";
}
