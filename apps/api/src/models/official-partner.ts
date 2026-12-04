import { Schema, model } from "mongoose";
import { PARTNER_APP_STATUSES, PARTNER_CATEGORIES, PARTNER_CHECK_RESULTS, PARTNER_DOC_TYPES } from "@oohrena/shared";

/**
 * Official Partner application (OPA-2026-000001). One per vendor per category while open.
 * Built on top of VBCC: it references the existing Vendor ID and never changes the vendor record.
 * Never deleted; status history and the audit log keep every change.
 */
const checkSchema = new Schema(
  {
    result: { type: String, enum: PARTNER_CHECK_RESULTS, default: "pending" },
    by: { type: String, default: null },
    at: { type: Date, default: null },
    note: { type: String, default: null },
  },
  { _id: false },
);

const historySchema = new Schema(
  {
    from: { type: String, enum: [...PARTNER_APP_STATUSES, null], default: null },
    to: { type: String, enum: PARTNER_APP_STATUSES, required: true },
    by: { type: String, required: true },
    at: { type: Date, required: true },
    reason: { type: String, default: null },
  },
  { _id: false },
);

const docSchema = new Schema(
  {
    docId: { type: String, required: true },
    type: { type: String, enum: PARTNER_DOC_TYPES, required: true },
    fileId: { type: String, required: true },
    uploadedBy: { type: String, required: true },
    uploadedAt: { type: Date, required: true },
  },
  { _id: false },
);

const officialPartnerApplicationSchema = new Schema(
  {
    _id: { type: String, required: true }, // OPA-2026-000001
    vendorId: { type: String, required: true },
    category: { type: String, enum: PARTNER_CATEGORIES, required: true },
    status: { type: String, enum: PARTNER_APP_STATUSES, required: true, default: "draft" },
    // true until Rejected / Deactivated; a unique partial index allows one open application per vendor per category.
    open: { type: Boolean, required: true, default: true },
    capability: { type: Schema.Types.Mixed, default: null },
    rateCard: { type: [Schema.Types.Mixed], default: [] },
    rateCardVersion: { type: Number, default: 0 },
    documents: { type: [docSchema], default: [] },
    checks: {
      kyc: { type: checkSchema, default: () => ({}) },
      capability: { type: checkSchema, default: () => ({}) },
      rateCard: { type: checkSchema, default: () => ({}) },
    },
    history: { type: [historySchema], default: [] },
    submittedAt: { type: Date, default: null },
    activatedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
  },
  { collection: "official_partner_applications", timestamps: true, versionKey: false },
);

officialPartnerApplicationSchema.index(
  { vendorId: 1, category: 1 },
  { name: "one_open_per_category", unique: true, partialFilterExpression: { open: true } },
);
officialPartnerApplicationSchema.index({ status: 1, category: 1, submittedAt: 1 });
// Work orders (P-6) look up active partners by category.
officialPartnerApplicationSchema.index({ category: 1, status: 1 });

export const OfficialPartnerApplication = model("OfficialPartnerApplication", officialPartnerApplicationSchema);
