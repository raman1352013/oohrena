import { z } from "zod";
import { isoDate, todayIST } from "./availability";
import type { ListingStatus, PricingUnit } from "./inventory";
import { RATE_VERSION_STATUSES, rateDecisionInput, rateOfferInput, type RateVersionStatus } from "./partner-network";

/**
 * Module 08 (Scope Clarification v1.0): versioned rates of a media listing, kept beside the listing (key: inventoryId).
 *
 *  vendorRate  what the vendor asks                 (vendor, OOHRENA)
 *  negotiated  what OOHRENA pays the vendor         (vendor, OOHRENA)
 *  clientRate  what OOHRENA quotes to clients       (OOHRENA only) — equal to `negotiated` since D41 (owner, 24 Dec 2026):
 *              the client pays the vendor's agreed rate and OOHRENA earns only the platform fee on the quote
 *
 * A revised rate is a new version; a decided version is never edited. Only an approved version inside its validity is usable.
 */
const rupees = z.number({ error: "Enter an amount" }).positive("Must be more than 0").max(100_000_000);

const period = { validFrom: isoDate, validUntil: isoDate };
type Period = { validFrom: string; validUntil: string };
function periodIssues(v: Period, ctx: z.RefinementCtx) {
  if (v.validFrom < todayIST()) ctx.addIssue({ code: "custom", path: ["validFrom"], message: "Start from today or later" });
  if (v.validUntil < v.validFrom) ctx.addIssue({ code: "custom", path: ["validUntil"], message: "The end date can't be before the start date" });
}
const note = z.string().trim().max(300, "Use 300 characters or fewer").optional();

/** The vendor proposes a rate (new version). */
export const mediaRateProposalInput = z.object({ vendorRate: rupees, ...period, note }).strict().superRefine(periodIssues);
export type MediaRateProposalInput = z.infer<typeof mediaRateProposalInput>;

/** OOHRENA starts a version from the rate the vendor already gave on the listing; the amount is never typed for the vendor. */
export const mediaRateStartInput = z.object({ ...period, note }).strict().superRefine(periodIssues);
export type MediaRateStartInput = z.infer<typeof mediaRateStartInput>;

export const mediaRateOfferInput = rateOfferInput;
export const mediaRateDecisionInput = rateDecisionInput;

/** D41: the client rate is the negotiated rate — OOHRENA earns only the platform fee shown on the quote. */
export const CLIENT_RATE_RULE = "The client rate is the negotiated rate: OOHRENA earns only the 5 % platform fee on the quote";

/** OOHRENA sets the agreed rate and sends the version for approval; the client rate follows it (D41). */
export const mediaRatePriceInput = z
  .object({ negotiated: rupees, clientRate: rupees.optional() })
  .strict()
  .superRefine((v, ctx) => {
    if (v.clientRate !== undefined && v.clientRate !== v.negotiated) ctx.addIssue({ code: "custom", path: ["clientRate"], message: CLIENT_RATE_RULE });
  });
export type MediaRatePriceInput = z.infer<typeof mediaRatePriceInput>;

/** What a version means today. `approved` in the record becomes scheduled, current, expired or superseded by date. */
export const MEDIA_RATE_STATES = ["negotiating", "pending_approval", "scheduled", "current", "expired", "superseded", "rejected"] as const;
export type MediaRateState = (typeof MEDIA_RATE_STATES)[number];
export const MEDIA_RATE_STATE_LABEL: Record<MediaRateState, string> = {
  negotiating: "Negotiating",
  pending_approval: "Pending approval",
  scheduled: "Starts later",
  current: "In use",
  expired: "Expired",
  superseded: "Replaced",
  rejected: "Rejected",
};
export const MEDIA_RATE_STATUSES = RATE_VERSION_STATUSES;

/**
 * List filter: where a listing stands today. `none` = no rate version yet. A listing can match more than one.
 * `needs_rate` (D45, 24 Dec 2026): on the marketplace (approved) with no rate in use, so it shows "Price on request".
 */
export const MEDIA_RATE_FILTERS = ["none", "negotiating", "pending_approval", "current", "expiring", "expired", "needs_rate"] as const;
export type MediaRateFilter = (typeof MEDIA_RATE_FILTERS)[number];

type Dated = { version: number; status: RateVersionStatus; unit: PricingUnit; validFrom: string; validUntil: string };

/** The version to use on a day: the newest approved one that has started, if it hasn't ended. Nothing older comes back. */
export function mediaRateOn<T extends Dated>(versions: readonly T[], day: string, unit: PricingUnit): T | null {
  const started = versions.filter((v) => v.status === "approved" && v.unit === unit && v.validFrom <= day).sort((a, b) => b.version - a.version)[0];
  return started && started.validUntil >= day ? started : null;
}

export function mediaRateState(versions: readonly Dated[], v: Dated, day: string, unit: PricingUnit): MediaRateState {
  if (v.status !== "approved") return v.status;
  const newer = versions.some((x) => x.status === "approved" && x.unit === unit && x.version > v.version && (x.validFrom <= day || x.validFrom <= v.validFrom));
  if (newer || v.unit !== unit) return "superseded";
  if (v.validFrom > day) return "scheduled";
  return v.validUntil < day ? "expired" : "current";
}

/** Change against an earlier rate in %, one decimal. null = nothing to compare with. */
export function rateChangePct(before: number | null | undefined, after: number | null | undefined): number | null {
  if (!before || !after) return null;
  return Math.round(((after - before) / before) * 1000) / 10;
}

export type MediaRateOffer = { side: "vendor" | "oohrena"; amount: number; note: string | null; at: string };
export type MediaRateVersion = {
  version: number;
  status: RateVersionStatus;
  state: MediaRateState;
  unit: PricingUnit;
  vendorRate: number;
  negotiated: number | null;
  validFrom: string;
  validUntil: string;
  offers: MediaRateOffer[];
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  /** The vendor's agreement in force when this version was approved. */
  agreementId: string | null;
  /** Staff only from here; left out for vendors. */
  clientRate?: number | null | undefined;
  /** Client rate against the one in use when this version was priced. */
  changePct?: number | null | undefined;
  /** The change is above the limit in settings (`rate.change_guard_pct`). */
  bigChange?: boolean | undefined;
  pricedBy?: string | null | undefined;
  pricedByName?: string | null | undefined;
  decidedBy?: string | null | undefined;
  decidedByName?: string | null | undefined;
};
export type MediaRateItem = {
  inventoryId: string;
  title: string;
  category: string;
  city: string;
  locality: string;
  listingStatus: ListingStatus;
  unit: PricingUnit;
  /** The rate on the listing form. */
  listingRate: number;
  vendorId: string;
  vendorName?: string | undefined;
  /** Version number in use today. */
  currentVersion: number | null;
  /** The rate in use ends soon and nothing follows it. */
  expiring: boolean;
  /** Staff only, while a rate waits for approval: names of the people who can approve it (never the one who priced it). */
  approvers?: string[] | undefined;
  /** Oldest first. */
  versions: MediaRateVersion[];
};
export type MediaRateList = { items: MediaRateItem[]; total: number; page: number; pageSize: number; counts: Record<MediaRateFilter, number> };
