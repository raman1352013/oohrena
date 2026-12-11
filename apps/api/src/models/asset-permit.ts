import { Schema, model } from "mongoose";

/**
 * Permit / permission for a site (Master Blueprint §5.4). Keyed by inventoryId and kept beside the listing,
 * so the VBCC Inventory record is not re-shaped. The permit document is encrypted at rest.
 */
const assetPermitSchema = new Schema(
  {
    _id: { type: String, required: true }, // = inventoryId
    vendorId: { type: String, required: true, index: true },
    required: { type: Boolean, required: true },
    permitNumber: { type: String, default: null },
    authority: { type: String, default: null },
    validFrom: { type: String, default: null }, // YYYY-MM-DD
    validTo: { type: String, default: null }, // YYYY-MM-DD, inclusive
    fileId: { type: String, default: null },
    /** Reminder days (e.g. 60, 30, 7) already sent for the current validTo. */
    remindersSent: { type: [Number], default: [] },
    expiredNotifiedFor: { type: String, default: null }, // validTo the expiry alert was raised for
    updatedBy: { type: String, required: true },
  },
  { collection: "asset_permits", timestamps: true, versionKey: false },
);
assetPermitSchema.index({ required: 1, validTo: 1 });

export const AssetPermit = model("AssetPermit", assetPermitSchema);
