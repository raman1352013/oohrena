import { Schema, model } from "mongoose";
import { AGREEMENT_STATUSES, AGREEMENT_TEMPLATE_STATUSES } from "@oohrena/shared";

/** Module 06: agreement text, one document per version (AGT-000001). Earlier versions stay. */
const templateSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    version: { type: Number, required: true },
    status: { type: String, enum: AGREEMENT_TEMPLATE_STATUSES, default: "draft" },
    body: { type: String, required: true },
    createdBy: { type: String, required: true },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    reason: { type: String, default: null },
  },
  { collection: "agreement_templates", timestamps: true, versionKey: false },
);
templateSchema.index({ nameKey: 1, version: 1 }, { unique: true });
export const AgreementTemplateDoc = model("AgreementTemplate", templateSchema);

/** One agreement with one vendor (AGR-2026-000001), with its own copy of the approved text. */
const agreementSchema = new Schema(
  {
    _id: { type: String, required: true },
    vendorId: { type: String, required: true, index: true },
    templateId: { type: String, required: true },
    templateName: { type: String, required: true },
    templateVersion: { type: Number, required: true },
    body: { type: String, required: true, immutable: true },
    /** Calendar days in India, both included. */
    effectiveFrom: { type: String, required: true },
    expiresOn: { type: String, required: true },
    status: { type: String, enum: AGREEMENT_STATUSES, default: "issued" },
    issuedBy: { type: String, required: true },
    issuedAt: { type: Date, required: true },
    accepted: { type: new Schema({ by: String, name: String, at: Date, ip: String }, { _id: false }), default: null },
    ended: { type: new Schema({ by: String, at: Date, reason: String }, { _id: false }), default: null },
  },
  { collection: "vendor_agreements", timestamps: true, versionKey: false },
);
agreementSchema.index({ status: 1, expiresOn: 1 });
export const VendorAgreement = model("VendorAgreement", agreementSchema);

/** Activation beside the vendor record (key: vendorId); the vendor itself isn't changed. */
const activationSchema = new Schema(
  {
    _id: { type: String, required: true }, // = vendorId
    active: { type: Boolean, default: false },
    history: {
      type: [new Schema({ action: { type: String, enum: ["activate", "deactivate"], required: true }, by: { type: String, required: true }, at: { type: Date, required: true }, reason: { type: String, default: null } }, { _id: false })],
      default: [],
    },
  },
  { collection: "vendor_activations", timestamps: true, versionKey: false },
);
export const VendorActivation = model("VendorActivation", activationSchema);
