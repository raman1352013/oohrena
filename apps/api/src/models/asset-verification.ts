import { Schema, model, type InferSchemaType } from "mongoose";
import { ROUND_KINDS, ROUND_STATUSES, VERIFY_ITEMS, VERIFY_ITEM_RESULTS, VERIFY_METHODS } from "@oohrena/shared";

/**
 * V1.13 listing verification round (Vendor Blueprint `asset_verifications`). Keyed by inventoryId + roundNo,
 * beside the listing, so the VBCC Inventory record is not re-shaped. One open round per listing at a time.
 */
const checklistRowSchema = new Schema(
  {
    item: { type: String, enum: VERIFY_ITEMS, required: true },
    result: { type: String, enum: [...VERIFY_ITEM_RESULTS, null], default: null },
    note: { type: String, default: null },
    markedAt: { type: Date, default: null },
  },
  { _id: false },
);

const assetVerificationSchema = new Schema(
  {
    _id: { type: String, required: true }, // AVR-2026-000001
    inventoryId: { type: String, required: true },
    vendorId: { type: String, required: true, index: true },
    roundNo: { type: Number, required: true },
    /** V1.17: "reverify" when the round re-checks a live (approved) listing. Older rounds read as "first". */
    kind: { type: String, enum: ROUND_KINDS, default: "first" },
    method: { type: String, enum: VERIFY_METHODS, required: true },
    verifierId: { type: String, required: true },
    status: { type: String, enum: ROUND_STATUSES, required: true },
    checklist: { type: [checklistRowSchema], default: [] },
    reasonCode: { type: String, default: null },
    remarks: { type: String, default: null },
    startedAt: { type: Date, required: true },
    decidedAt: { type: Date, default: null },
    /** Re-verification due date set on approval. */
    nextDue: { type: Date, default: null },
  },
  { collection: "asset_verifications", timestamps: true, versionKey: false },
);
assetVerificationSchema.index({ inventoryId: 1, roundNo: 1 }, { unique: true });
// At most one open round per listing.
assetVerificationSchema.index({ inventoryId: 1 }, { name: "one_open_round", unique: true, partialFilterExpression: { status: "open" } });
assetVerificationSchema.index({ status: 1, nextDue: 1 });

export type AssetVerificationDoc = InferSchemaType<typeof assetVerificationSchema> & { _id: string };
export const AssetVerification = model("AssetVerification", assetVerificationSchema);
