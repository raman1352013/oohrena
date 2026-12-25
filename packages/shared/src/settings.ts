import { z } from "zod";
import { CANCELLATION_STAGE_LABEL, CANCELLATION_STAGES, cancellationStageFeesInput, type CancellationStageFees } from "./cancellation";
import { companyDetailsInput, companyRows, type CompanyDetails } from "./company";

/**
 * Blueprint defaults for all platform thresholds and weights.
 * Rule: No hard-coded thresholds — all numbers are read from system_settings.
 */
export const DEFAULT_SYSTEM_SETTINGS = {
  // GPS & Location
  "gps.max_accuracy_m": 20,
  "gps.photo_pin_max_m": 50,
  "location.retention_days": 90,

  // Asset & Photos
  "asset.duplicate_radius_m": 15,
  "photo.max_age_days": 30,
  "photo.min_long_side_px": 1600,
  "photo.max_mb": 15,
  "photo.gallery_allowed": false,
  // D9 (owner to decide): photo kinds a listing needs before submit; none until set.
  "photo.required_kinds": [] as string[],
  "photo.night_required_if_lit": false as boolean,
  "rate.change_guard_pct": 25,
  // Module 08: a rate in use is shown as ending soon this many days before its last day.
  "rate.expiring_days": 30,

  // Verification & SLA
  "reverify.cycle_days": 90,
  "reverify.high_risk_days": 60,
  "reverify.reminders": [30, 14, 7, 1] as number[],
  "verifier.sla_days": 3,
  // V1.13 verifier console. D10: reason codes a reject / correction must pick (owner to confirm the list).
  "verifier.reject_reasons": ["photos_unclear", "location_mismatch", "size_mismatch", "permit_invalid", "ownership_unproven", "duplicate_site", "other"] as string[],
  // D11: when on, a pending listing can be approved only through a passed checklist round (off until the owner decides).
  "verifier.checklist_required": false as boolean,
  "enquiry.ack_sla_h": 24,
  "enquiry.quote_sla_h": 48,

  // Deals, Holds & Execution
  "hold.payment_window_h": 48,
  "quote.valid_days": 5,
  "availability.reminder_days": 14,
  "availability.unconfirmed_days": 30,
  "proof.max_upload_delay_h": 2,
  "proof.inspection_every_days": 7,
  // Layer 1 installation proof (Completion Blueprint §17): minimum photo counts and the GPS distance that flags evidence.
  // Blueprint §14.1 / Appendix G: at least 2 before (face, surroundings) and 3 after (wide, close, night if lit).
  "proof.layer1.min_before_photos": 2,
  "proof.layer1.min_after_photos": 3,
  // T-040: after this many correction cycles on one site, an exception is opened for Admin.
  "proof.layer1.escalate_after_corrections": 3,
  "proof.gps_mismatch_m": 100,
  "proof.near_duplicate_max_distance": 4,
  // Layer 2 All Clear. Founder D-07 (13 Dec 2026): due 10 calendar days after installation.
  "proof.layer2.window_days": 10,
  // D-07 "configurable extensions"; the limit is Founder question C-09 (pending): proposed 1 extension of up to 5 days
  // by Admin/Ops. Beyond it only Admin may move the deadline (an override), always with a reason.
  "proof.layer2.max_extensions": 1,
  "proof.layer2.extension_max_days": 5,
  "proof.layer2.reminder_days_before": [3, 1] as number[],
  "proof.layer2.escalate_after_days": 3,
  // Permit expiry reminders (Blueprint §5.4, proposal 60/30/7 days before).
  "inventory.permit.reminder_days": [60, 30, 7] as number[],
  "dispute.window_days": 5,
  // G-15: a failed email / SMS is sent again after these minutes (one retry per entry), then given up and logged.
  "notifications.retry_minutes": [5, 30, 120] as number[],

  // D16 (owner, 24 Dec 2026): cancellation fee % per lifecycle stage, null = pending CA. While any stage is null the
  // days-before-start schedule (10 / 25 / 50 / 100 %) is used. A change needs a second Admin; give the CA letter as the reason.
  "cancellation.stage_fee_pct": {
    quote_approved: null, advance_paid: null, creative_approved: null, printing_started: null, installed: null, campaign_live: null,
  } as CancellationStageFees,

  // OOHRENA's own name, GSTIN, address and bank account on tax invoices (company.ts). null = not entered yet: production
  // issues no invoice, and elsewhere an invoice says it is a test. A change needs a second Admin.
  "company.details": null as CompanyDetails | null,

  // Finance & Scoring
  "bank.payout_hold_h": 48,
  "score.weights": {
    inventory_accuracy: 25,
    response_time: 15,
    execution_timeliness: 20,
    proof_quality: 15,
    availability_reliability: 10,
    buyer_rating: 10,
    compliance: 5,
  } as Record<string, number>,

  // City rollout (Master MVP Blueprint Part 3). Off until Admin has entered the live cities.
  "marketplace.city_gating": false as boolean,
  // Priority 1 (Mandate Part 4): a city opens (Pilot / Public) only after a passed readiness review.
  "city.readiness_required": true as boolean,

  // Module 1 alerts on the management dashboard.
  "alerts.approval_wait_h": 48,

  // Priority 2: an overdue or blocked task goes to the reporting manager after these hours, then one level up each time.
  "task.escalate_overdue_h": 24,
  "task.escalate_blocked_h": 24,
  "task.escalate_next_level_h": 48,
  // Sales CRM pipeline (steps between a new lead and converted / lost), in order.
  "crm.vendor_stages": ["New", "Contacted", "Appointment fixed", "Visited", "Interested", "Documents awaited"] as string[],
  "crm.advertiser_stages": ["New", "Contacted", "Requirement taken", "Proposal discussed"] as string[],
  // P3B-3 support tickets (D39, owner to confirm): somebody takes a ticket up within this many hours, resolves it within
  // this many (counted again from a reopening); past that it goes to the department head, then one level up each time.
  "support.first_response_h": 24,
  "support.resolve_h": 72,
  "support.escalate_next_level_h": 24,

  // Referral coins (docs/VENDOR_ONBOARDING_ARCHITECTURE.md §3.5). Coins have no rupee value.
  "referral.enabled": true as boolean,
  "referral.coins.b2b": 100,
  "referral.coins.b2c": 50,
  "referral.coins.c2c": 25,
  "referral.coins.c2v": 50,
  "referral.coins.sv": 35,
  "referral.welcome_bonus": 25,
  "referral.daily_cap": 20,
  "referral.require_kyc_for_vendor": true as boolean,
};

export type SystemSettingKey = keyof typeof DEFAULT_SYSTEM_SETTINGS;

/**
 * Approved minimums: proof photos from Blueprint 14.1 / Appendix G, All Clear 10 days from Founder D-07. A setting may ask
 * for more, never for less; a lower value stored earlier counts as the minimum.
 */
export const SETTING_MINIMUMS: Partial<Record<SystemSettingKey, number>> = {
  "proof.layer1.min_before_photos": 2,
  "proof.layer1.min_after_photos": 3,
  "proof.layer2.window_days": 10,
};
export function atLeastMinimum<T>(key: string, value: T): T {
  const min = SETTING_MINIMUMS[key as SystemSettingKey];
  if (min === undefined) return value;
  return (typeof value === "number" && value >= min ? value : min) as T;
}

/**
 * Sensitive keys requiring maker-checker approval (cannot be applied by the same admin who proposed them).
 */
export const SENSITIVE_SETTING_KEYS: SystemSettingKey[] = [
  "bank.payout_hold_h",
  "rate.change_guard_pct",
  "score.weights",
  "marketplace.city_gating",
  "cancellation.stage_fee_pct",
  "company.details",
];

/** Settings whose value has a fixed shape; anything else is refused with 400. */
export const SETTING_SCHEMAS: Partial<Record<SystemSettingKey, z.ZodType>> = {
  "cancellation.stage_fee_pct": cancellationStageFeesInput,
  "company.details": companyDetailsInput,
};

const SETTING_NAMES: Partial<Record<string, string>> = { "company.details": "Company details", "cancellation.stage_fee_pct": "Cancellation stages" };
export const settingName = (key: string) => SETTING_NAMES[key] ?? key;

function settingRows(key: string, value: unknown): [string, string][] {
  if (value === null || value === undefined) return [["", "Not entered"]];
  if (key === "company.details") return companyRows(value as CompanyDetails);
  if (key === "cancellation.stage_fee_pct") {
    const fees = value as Partial<CancellationStageFees>;
    return CANCELLATION_STAGES.map((s) => [CANCELLATION_STAGE_LABEL[s], typeof fees[s] === "number" ? `${fees[s]}%` : "pending CA"]);
  }
  if (typeof value === "boolean") return [["", value ? "On" : "Off"]];
  if (Array.isArray(value)) return [["", value.join(", ") || "None"]];
  if (typeof value === "object") return Object.entries(value).map(([k, v]) => [k.replaceAll("_", " "), String(v)]);
  return [["", String(value)]];
}
/** The value of a setting in words. */
export const settingText = (key: string, value: unknown): string =>
  settingRows(key, value)
    .map(([k, v]) => (k ? `${k}: ${v}` : v))
    .join(" · ");
/** What a change does, in words, for the person who approves it: only the lines that differ. */
export function settingChange(key: string, from: unknown, to: unknown): string {
  const was = new Map(settingRows(key, from));
  return settingRows(key, to)
    .filter(([k, v]) => was.get(k) !== v)
    .map(([k, v]) => `${k && `${k}: `}${was.has(k) ? `${was.get(k)} → ` : ""}${v}`)
    .join(" · ");
}

/** Every referral.* key changes what people earn, so all of them need a second admin. */
export const isSensitiveSetting = (key: string): boolean =>
  SENSITIVE_SETTING_KEYS.includes(key as SystemSettingKey) || key.startsWith("referral.");

export const settingUpdateInput = z
  .object({
    value: z.unknown(),
    reason: z.string().trim().min(3, "Give a reason (at least 3 characters)").max(500),
  })
  .strict();
export type SettingUpdateInput = z.infer<typeof settingUpdateInput>;

export const settingApproveInput = z
  .object({
    reason: z.string().trim().min(3, "Give a reason").max(500).optional(),
  })
  .strict();
export type SettingApproveInput = z.infer<typeof settingApproveInput>;

export type SystemSettingItem = {
  key: string;
  value: unknown;
  version: number;
  effectiveFrom: string;
  changedBy: string;
  pendingValue?: unknown | null;
  pendingChangedBy?: string | null;
  pendingReason?: string | null;
  pendingRequestedAt?: string | null;
  status: "active" | "pending_approval";
};
