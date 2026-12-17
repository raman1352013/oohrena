import { Schema, model } from "mongoose";
import {
  ALL_CLEAR_PARTIES,
  OWNER_TYPES,
  OWNERSHIP_STATUSES,
  PARTNER_CATEGORIES,
  RATE_UNITS,
  RATE_VERSION_STATUSES,
} from "@oohrena/shared";

/* ---------- P-3 Service catalogue (SVC-000001). Deactivated, never deleted. ---------- */
const serviceItemSchema = new Schema(
  {
    _id: { type: String, required: true },
    category: { type: String, enum: PARTNER_CATEGORIES, required: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    unit: { type: String, enum: RATE_UNITS, required: true },
    spec: { type: String, required: true },
    active: { type: Boolean, default: true },
    createdBy: { type: String, required: true },
  },
  { collection: "service_catalogue", timestamps: true, versionKey: false },
);
serviceItemSchema.index({ category: 1, nameKey: 1, unit: 1 }, { unique: true });
serviceItemSchema.index({ active: 1, category: 1 });
export const ServiceItem = model("ServiceItem", serviceItemSchema);

/* ---------- P-4 Rate cards (RTC-2026-000001): one per partner application × catalogue item. ---------- */
const offerSchema = new Schema(
  {
    side: { type: String, enum: ["partner", "oohrena"], required: true },
    amount: { type: Number, required: true },
    note: { type: String, default: null },
    by: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const rateVersionSchema = new Schema(
  {
    version: { type: Number, required: true },
    status: { type: String, enum: RATE_VERSION_STATUSES, required: true },
    partnerBase: { type: Number, required: true },
    negotiated: { type: Number, default: null },
    procurement: { type: Number, default: null },
    clientSelling: { type: Number, default: null },
    gstPct: { type: Number, required: true },
    offers: { type: [offerSchema], default: [] },
    pricedBy: { type: String, default: null },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    reason: { type: String, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const rateCardSchema = new Schema(
  {
    _id: { type: String, required: true },
    vendorId: { type: String, required: true },
    applicationId: { type: String, required: true },
    category: { type: String, enum: PARTNER_CATEGORIES, required: true },
    itemId: { type: String, required: true },
    approvedVersion: { type: Number, default: null },
    versions: { type: [rateVersionSchema], default: [] },
  },
  { collection: "rate_cards", timestamps: true, versionKey: false },
);
rateCardSchema.index({ applicationId: 1, itemId: 1 }, { unique: true });
rateCardSchema.index({ vendorId: 1, updatedAt: -1 });
// Like-for-like comparison: all partners' cards for one catalogue item.
rateCardSchema.index({ itemId: 1, approvedVersion: 1 });
export const RateCard = model("RateCard", rateCardSchema);

/* ---------- P-2 Asset owner vs listing vendor. Keyed by inventoryId; the listing isn't changed. ---------- */
const assetOwnershipSchema = new Schema(
  {
    _id: { type: String, required: true }, // = inventoryId
    listingVendorId: { type: String, required: true },
    ownerType: { type: String, enum: OWNER_TYPES, required: true },
    ownerName: { type: String, default: null },
    ownerVendorId: { type: String, default: null },
    ownerContact: { type: String, default: null },
    authorisationRef: { type: String, default: null },
    authorisedUntil: { type: Date, default: null },
    allClearBy: { type: String, enum: ALL_CLEAR_PARTIES, required: true },
    status: { type: String, enum: OWNERSHIP_STATUSES, required: true },
    note: { type: String, default: null },
    verifiedBy: { type: String, default: null },
    verifiedAt: { type: Date, default: null },
    declaredBy: { type: String, required: true },
    /** G-08: ownership / authorisation documents (StoredFile kind "ownership_document", encrypted at rest). */
    documents: {
      type: [{ _id: false, fileId: { type: String, required: true }, uploadedAt: { type: Date, required: true }, uploadedBy: { type: String, required: true } }],
      default: [],
    },
  },
  { collection: "asset_ownership", timestamps: true, versionKey: false },
);
assetOwnershipSchema.index({ listingVendorId: 1 });
assetOwnershipSchema.index({ status: 1, updatedAt: 1 });
assetOwnershipSchema.index({ ownerVendorId: 1 });
export const AssetOwnership = model("AssetOwnership", assetOwnershipSchema);
