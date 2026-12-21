import { Schema, model } from "mongoose";
import { MEDIA_RATE_STATUSES, PRICING_UNITS } from "@oohrena/shared";

/* ---------- Module 08: rates of a media listing. One document per listing, beside it; the listing itself isn't changed. ---------- */
const offerSchema = new Schema(
  {
    side: { type: String, enum: ["vendor", "oohrena"], required: true },
    amount: { type: Number, required: true },
    note: { type: String, default: null },
    by: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const versionSchema = new Schema(
  {
    version: { type: Number, required: true },
    status: { type: String, enum: MEDIA_RATE_STATUSES, required: true },
    /** The listing's pricing unit when the version was made; a version in another unit isn't usable. */
    unit: { type: String, enum: PRICING_UNITS, required: true },
    vendorRate: { type: Number, required: true },
    negotiated: { type: Number, default: null },
    clientRate: { type: Number, default: null },
    /** Calendar days in India, both included. */
    validFrom: { type: String, required: true },
    validUntil: { type: String, required: true },
    offers: { type: [offerSchema], default: [] },
    /** Client rate in use when this one was priced. */
    previousClientRate: { type: Number, default: null },
    pricedBy: { type: String, default: null },
    pricedAt: { type: Date, default: null },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    /** Acceptance item 7 / Module 06: the vendor's agreement in force when this version was approved (AGR-), if any. */
    agreementId: { type: String, default: null },
    reason: { type: String, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
);

const mediaRateSchema = new Schema(
  {
    _id: { type: String, required: true }, // = inventoryId
    vendorId: { type: String, required: true, index: true },
    versions: { type: [versionSchema], default: [] },
  },
  { collection: "media_rates", timestamps: true, versionKey: false },
);
mediaRateSchema.index({ "versions.status": 1, updatedAt: 1 });
export const MediaRate = model("MediaRate", mediaRateSchema);
