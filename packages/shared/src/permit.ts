import { z } from "zod";

/**
 * Asset permit / permission (Master Blueprint §5.4, V1.12). Kept beside the listing (keyed by inventoryId),
 * so the VBCC Inventory record is never re-shaped. A site that needs permission must carry a permit number,
 * the issuing authority and an expiry date; nothing can be booked past that date.
 */
export const PERMIT_STATES = ["not_declared", "not_required", "valid", "expiring", "expired"] as const;
export type PermitState = (typeof PERMIT_STATES)[number];

export const PERMIT_STATE_LABEL: Record<PermitState, string> = {
  not_declared: "Not declared",
  not_required: "Not required",
  valid: "Valid",
  expiring: "Expiring",
  expired: "Expired",
};

/** Reminders go out this many days before expiry (proposal: 60 / 30 / 7). */
export const DEFAULT_PERMIT_REMINDER_DAYS = [60, 30, 7] as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date (YYYY-MM-DD)");
const flag = z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());

/** Multipart fields for PUT /vendors/me/inventory/:id/permit (the file is the `file` part). */
export const permitInput = z
  .object({
    required: flag,
    permitNumber: z.string().trim().min(2, "Enter the permit number").max(100).optional(),
    authority: z.string().trim().min(2, "Enter the issuing authority").max(160).optional(),
    validFrom: day.optional(),
    validTo: day.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.required) return;
    if (!v.permitNumber) ctx.addIssue({ code: "custom", path: ["permitNumber"], message: "Enter the permit number" });
    if (!v.authority) ctx.addIssue({ code: "custom", path: ["authority"], message: "Enter the issuing authority" });
    if (!v.validTo) ctx.addIssue({ code: "custom", path: ["validTo"], message: "Enter the expiry date" });
    if (v.validFrom && v.validTo && v.validTo < v.validFrom) ctx.addIssue({ code: "custom", path: ["validTo"], message: "Expiry must be after the start date" });
  });
export type PermitInput = z.infer<typeof permitInput>;

export const permitListQuery = z.object({ state: z.enum(["expiring", "expired"]).optional() }).strict();

/** Whole days from `today` to `validTo` (both YYYY-MM-DD); negative once expired. */
export function daysUntil(validTo: string, today: string): number {
  return Math.round((Date.parse(`${validTo}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Expiring = within the first (largest) reminder window; expired = the day after validTo. */
export function permitStateOf(p: { required: boolean; validTo: string | null } | null, today: string, warnDays: number = DEFAULT_PERMIT_REMINDER_DAYS[0]): PermitState {
  if (!p) return "not_declared";
  if (!p.required) return "not_required";
  if (!p.validTo) return "expired";
  const left = daysUntil(p.validTo, today);
  if (left < 0) return "expired";
  return left <= warnDays ? "expiring" : "valid";
}

/** A booking or hold ending on `to` is allowed only while the permit covers that day (inclusive). */
export const permitCovers = (p: { required: boolean; validTo: string | null } | null, to: string) => !p || !p.required || (!!p.validTo && to <= p.validTo);

export type PermitView = {
  inventoryId: string;
  required: boolean;
  permitNumber: string | null;
  authority: string | null;
  validFrom: string | null;
  validTo: string | null;
  hasFile: boolean;
  fileId: string | null;
  state: PermitState;
  daysLeft: number | null;
  updatedAt: string | null;
};
