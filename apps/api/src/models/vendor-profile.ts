import { Schema, model } from "mongoose";

/**
 * Public vendor profile (test report 14 Dec 2026). Keyed by Vendor ID beside the VBCC Vendor record,
 * which it never changes (AGENTS.md rule 14).
 */
const vendorProfileSchema = new Schema(
  {
    _id: { type: String, required: true }, // = vendorId
    displayName: { type: String, default: null },
    about: { type: String, default: null },
    contactPhone: { type: String, default: null },
    contactEmail: { type: String, default: null },
    website: { type: String, default: null },
    cities: { type: [String], default: [] },
    logoFileId: { type: String, default: null },
    updatedBy: { type: String, default: null },
  },
  { timestamps: true, versionKey: false, collection: "vendor_profiles" },
);
export const VendorProfile = model("VendorProfile", vendorProfileSchema);
