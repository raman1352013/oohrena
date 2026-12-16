import { Schema, model, type InferSchemaType } from "mongoose";
import { REVERIFY_REQUEST_SOURCES } from "@oohrena/shared";

/**
 * V1.17 re-verification schedule of one listing (Vendor Blueprint). Keyed by inventoryId, beside the listing, so the
 * VBCC Inventory record is not re-shaped. Every approval sets `dueOn`; the daily job sends reminders and, past
 * `dueOn`, moves an approved listing to Expired (`expiredFor` records which due date did that, so it happens once).
 */
const assetReverifySchema = new Schema(
  {
    _id: { type: String, required: true }, // inventoryId
    vendorId: { type: String, required: true, index: true },
    /** Due date (UTC midnight of the IST day). */
    dueOn: { type: Date, default: null },
    /** Reminder days already sent for the current dueOn. */
    remindersSent: { type: [Number], default: [] },
    requestedAt: { type: Date, default: null },
    requestedBy: { type: String, default: null },
    requestSource: { type: String, enum: [...REVERIFY_REQUEST_SOURCES, null], default: null },
    requestReason: { type: String, default: null },
    /** The dueOn that expired the listing; cleared when it is approved again. */
    expiredFor: { type: Date, default: null },
    /** Round whose approval set dueOn (null for an approval outside the console or a started cycle). */
    lastRoundId: { type: String, default: null },
  },
  { collection: "asset_reverify", timestamps: true, versionKey: false },
);
assetReverifySchema.index({ dueOn: 1 });
assetReverifySchema.index({ requestedAt: 1 });

export type AssetReverifyDoc = InferSchemaType<typeof assetReverifySchema> & { _id: string };
export const AssetReverify = model("AssetReverify", assetReverifySchema);
