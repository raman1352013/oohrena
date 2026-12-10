import { z } from "zod";
import { isoDate, toDay } from "./availability.js";
import { PRICING_UNITS } from "./inventory.js";
import { PARTNER_CATEGORIES } from "./vendor.js";
import { mobile } from "./schemas/auth.js";

/* ========================================================================== */
/* Media Owner → Media Vendor Authorization Letters (Blueprint Rule #10)      */
/* ========================================================================== */

export const OWNER_AUTH_STATUSES = ["pending", "approved", "rejected", "revoked", "expired"] as const;
export type OwnerAuthStatus = (typeof OWNER_AUTH_STATUSES)[number];

export const OWNER_AUTH_TRANSITIONS: Record<OwnerAuthStatus, readonly OwnerAuthStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["revoked", "expired"],
  rejected: [],
  revoked: [],
  expired: [],
};

export const OWNER_AUTH_SCOPES = ["selected_assets", "all_owner_assets"] as const;
export type OwnerAuthScope = (typeof OWNER_AUTH_SCOPES)[number];

export const ownerAuthorizationCreateInput = z
  .object({
    ownerVendorId: z.string().trim().max(30).optional(),
    ownerName: z.string({ error: "Owner name is required" }).trim().min(2, "Owner name is required").max(160),
    ownerMobile: mobile.optional(),
    authorizedVendorId: z.string().trim().min(1).max(30).optional(), // Admin may specify; vendor route derives own vendorId
    scope: z.enum(OWNER_AUTH_SCOPES).default("selected_assets"),
    inventoryIds: z.array(z.string().trim().min(1).max(30)).max(200).default([]),
    canListInventory: z.boolean().default(true),
    canSubmitAllClear: z.boolean().default(false),
    validFrom: isoDate,
    validTo: isoDate,
    documentFileId: z.string({ error: "Attach the signed authorization letter" }).trim().min(1, "Attach the signed authorization letter").max(100),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => toDay(v.validTo) >= toDay(v.validFrom), {
    path: ["validTo"],
    message: "Valid-to date must be on or after valid-from date",
  })
  .refine((v) => v.scope === "all_owner_assets" || v.inventoryIds.length > 0, {
    path: ["inventoryIds"],
    message: "Select at least one asset or choose 'all owner assets'",
  });
export type OwnerAuthorizationCreateInput = z.infer<typeof ownerAuthorizationCreateInput>;

export const ownerAuthorizationDecisionInput = z
  .object({
    decision: z.enum(["approve", "reject", "revoke"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.decision === "approve" || (v.reason && v.reason.length >= 3), {
    path: ["reason"],
    message: "Give a reason (at least 3 characters)",
  });
export type OwnerAuthorizationDecisionInput = z.infer<typeof ownerAuthorizationDecisionInput>;

/* ========================================================================== */
/* Immutable 4-Level Rate Card Versioning (Blueprint Rule #5 & #14)           */
/* ========================================================================== */

export const RATE_CARD_TARGET_TYPES = ["inventory", "partner_service"] as const;
export type RateCardTargetType = (typeof RATE_CARD_TARGET_TYPES)[number];

export const RATE_CARD_UNITS = [
  ...PRICING_UNITS,
  "per_unit",
  "per_visit",
  "per_job",
] as const;
export type RateCardUnit = (typeof RATE_CARD_UNITS)[number];

export const RATE_CARD_STATUSES = ["active", "superseded"] as const;
export type RateCardStatus = (typeof RATE_CARD_STATUSES)[number];

const positiveRate = (label: string) =>
  z.coerce.number({ error: `Enter ${label}` }).positive(`${label} must be more than 0`).max(1e9);

export const rateCardCreateInput = z
  .object({
    targetType: z.enum(RATE_CARD_TARGET_TYPES),
    inventoryId: z.string().trim().min(1).max(40).optional(),
    vendorId: z.string().trim().min(1).max(40),
    partnerCategory: z.enum(PARTNER_CATEGORIES).optional(),
    serviceName: z.string().trim().min(2).max(140).optional(),
    pricingUnit: z.enum(RATE_CARD_UNITS),
    /** Level 1: Partner's quoted base rate */
    partnerBaseRate: positiveRate("partner base rate"),
    /** Level 2: OOHRENA negotiated rate with partner */
    negotiatedRate: positiveRate("negotiated rate").optional(),
    /** Level 3: Admin/Procurement approved procurement cost */
    approvedProcurementRate: positiveRate("approved procurement rate").optional(),
    /** Level 4: Client-facing selling rate (strictly hidden from partner) */
    clientSellingRate: positiveRate("client selling rate").optional(),
    effectiveFrom: isoDate,
    effectiveTo: isoDate.optional(),
    reason: z.string({ error: "Give a reason for this rate version" }).trim().min(3, "Give a reason (at least 3 characters)").max(1000),
    syncToInventory: z.boolean().default(true),
  })
  .strict()
  .refine((v) => v.targetType !== "inventory" || !!v.inventoryId, {
    path: ["inventoryId"],
    message: "Inventory ID is required for an inventory rate card",
  })
  .refine((v) => v.targetType !== "partner_service" || (!!v.partnerCategory && !!v.serviceName), {
    path: ["serviceName"],
    message: "Partner category and service name are required for a service rate card",
  })
  .refine((v) => !v.effectiveTo || toDay(v.effectiveTo) >= toDay(v.effectiveFrom), {
    path: ["effectiveTo"],
    message: "Effective-to date must be on or after effective-from date",
  });
export type RateCardCreateInput = z.infer<typeof rateCardCreateInput>;

/** Pure margin calculator for Admin/Finance previews (never exposed to partners). */
export function computeRateMargin(r: {
  partnerBaseRate: number;
  negotiatedRate?: number | null;
  approvedProcurementRate?: number | null;
  clientSellingRate?: number | null;
}) {
  const procurement = r.approvedProcurementRate ?? r.negotiatedRate ?? r.partnerBaseRate;
  if (r.clientSellingRate == null) return { procurement, marginAmount: null, marginPct: null };
  const marginAmount = Math.round((r.clientSellingRate - procurement) * 100) / 100;
  const marginPct = procurement > 0 ? Math.round((marginAmount / procurement) * 10000) / 100 : null;
  return { procurement, marginAmount, marginPct };
}

/* ========================================================================== */
/* Asset Permit & Independent Availability Status (Blueprint Rule #2)         */
/* ========================================================================== */

export const PERMIT_STATUSES = ["not_required", "active", "expiring_soon", "expired", "pending_renewal"] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export const ASSET_AVAILABILITY_STATUSES = ["available", "partially_booked", "booked", "maintenance", "unavailable"] as const;
export type AssetAvailabilityStatus = (typeof ASSET_AVAILABILITY_STATUSES)[number];

export const inventoryPermitInput = z
  .object({
    authorityName: z.string().trim().max(160).optional(),
    permitNumber: z.string().trim().max(100).optional(),
    validFrom: isoDate.optional(),
    validTo: isoDate.optional(),
    status: z.enum(PERMIT_STATUSES).optional(),
    documentFileId: z.string().trim().max(100).optional(),
  })
  .strict()
  .refine((v) => !v.validFrom || !v.validTo || toDay(v.validTo) >= toDay(v.validFrom), {
    path: ["validTo"],
    message: "Permit valid-to date must be on or after valid-from date",
  });
export type InventoryPermitInput = z.infer<typeof inventoryPermitInput>;
