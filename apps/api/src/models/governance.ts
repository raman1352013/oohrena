import mongoose, { Schema, type InferSchemaType } from "mongoose";
import {
  OWNER_AUTH_SCOPES,
  OWNER_AUTH_STATUSES,
  PARTNER_CATEGORIES,
  RATE_CARD_STATUSES,
  RATE_CARD_TARGET_TYPES,
  RATE_CARD_UNITS,
} from "@oohrena/shared";

const ts = { timestamps: { createdAt: "createdAt", updatedAt: "updatedAt" } } as const;

/* ========================================================================== */
/* Owner-to-Vendor Authorization Letters (Blueprint Rule #10)                 */
/* ========================================================================== */

const ownerAuthorizationSchema = new Schema(
  {
    _id: { type: String, required: true }, // OAZ-2026-000001
    ownerVendorId: { type: String, default: null, index: true },
    ownerName: { type: String, required: true },
    ownerMobile: { type: String, default: null },
    authorizedVendorId: { type: String, required: true, index: true },
    scope: { type: String, enum: OWNER_AUTH_SCOPES, default: "selected_assets" },
    inventoryIds: { type: [String], default: [] },
    canListInventory: { type: Boolean, default: true },
    canSubmitAllClear: { type: Boolean, default: false },
    validFrom: { type: Date, required: true },
    validTo: { type: Date, required: true, index: true },
    documentFileId: { type: String, required: true },
    note: { type: String, default: null },
    status: { type: String, enum: OWNER_AUTH_STATUSES, default: "pending", index: true },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    decisionReason: { type: String, default: null },
    createdBy: { type: String, required: true },
  },
  ts,
);

ownerAuthorizationSchema.index({ authorizedVendorId: 1, status: 1, validTo: 1 });
ownerAuthorizationSchema.index({ inventoryIds: 1, status: 1 });

export const OwnerAuthorization = mongoose.model("OwnerAuthorization", ownerAuthorizationSchema, "owner_authorizations");
export type OwnerAuthorizationDoc = InferSchemaType<typeof ownerAuthorizationSchema> & { _id: string };

/* ========================================================================== */
/* Immutable 4-Level Rate Card Versioning (Blueprint Rules #5 & #14)          */
/* ========================================================================== */

const rateCardVersionSchema = new Schema(
  {
    _id: { type: String, required: true }, // RTV-2026-000001
    targetType: { type: String, enum: RATE_CARD_TARGET_TYPES, required: true, immutable: true },
    /** Unique logical target key: "inv:<inventoryId>" or "svc:<vendorId>:<partnerCategory>:<serviceKey>" */
    targetKey: { type: String, required: true, immutable: true, index: true },
    inventoryId: { type: String, default: null, immutable: true, index: true },
    vendorId: { type: String, required: true, immutable: true, index: true },
    partnerCategory: { type: String, enum: [...PARTNER_CATEGORIES, null], default: null, immutable: true },
    serviceName: { type: String, default: null, immutable: true },
    version: { type: Number, required: true, immutable: true },
    pricingUnit: { type: String, enum: RATE_CARD_UNITS, required: true, immutable: true },
    /** Level 1: Partner's quoted base rate */
    partnerBaseRate: { type: Number, required: true, immutable: true },
    /** Level 2: OOHRENA negotiated rate */
    negotiatedRate: { type: Number, default: null, immutable: true },
    /** Level 3: Admin/Procurement approved procurement rate */
    approvedProcurementRate: { type: Number, default: null, immutable: true },
    /** Level 4: Client-facing selling rate (NEVER exposed to vendor/partner) */
    clientSellingRate: { type: Number, default: null, immutable: true },
    effectiveFrom: { type: Date, required: true, immutable: true },
    effectiveTo: { type: Date, default: null, immutable: true },
    status: { type: String, enum: RATE_CARD_STATUSES, default: "active", index: true },
    reason: { type: String, required: true, immutable: true },
    createdBy: { type: String, required: true, immutable: true },
    approvedBy: { type: String, default: null, immutable: true },
  },
  { timestamps: { createdAt: "createdAt", updatedAt: false }, versionKey: false } as const,
);

rateCardVersionSchema.index({ targetKey: 1, version: 1 }, { unique: true });
rateCardVersionSchema.index({ vendorId: 1, status: 1, createdAt: -1 });

// Enforce Blueprint Rule #5: Rate versions are immutable — never deleted or have rates overwritten.
const IMMUTABLE_ERR = "Rate card versions are immutable; create a new version instead";
const IMMUTABLE_PRICE_FIELDS = [
  "partnerBaseRate",
  "negotiatedRate",
  "approvedProcurementRate",
  "clientSellingRate",
  "version",
  "effectiveFrom",
  "effectiveTo",
  "pricingUnit",
  "reason",
];

for (const op of ["deleteOne", "deleteMany", "findOneAndDelete", "replaceOne", "findOneAndReplace"] as const) {
  rateCardVersionSchema.pre(op, function () {
    throw new Error(IMMUTABLE_ERR);
  });
}

for (const op of ["updateOne", "updateMany", "findOneAndUpdate"] as const) {
  rateCardVersionSchema.pre(op, function () {
    const update = this.getUpdate() as Record<string, unknown> | null;
    if (!update) return;
    const setObj = (update.$set ?? update) as Record<string, unknown>;
    const keys = Object.keys(setObj).filter((k) => !k.startsWith("$"));
    if (keys.some((k) => IMMUTABLE_PRICE_FIELDS.includes(k))) {
      throw new Error(IMMUTABLE_ERR);
    }
  });
}

export const RateCardVersion = mongoose.model("RateCardVersion", rateCardVersionSchema, "rate_card_versions");
export type RateCardVersionDoc = InferSchemaType<typeof rateCardVersionSchema> & { _id: string };
