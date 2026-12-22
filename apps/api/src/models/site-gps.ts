import { Schema, model } from "mongoose";
import { GPS_SOURCES, ROAD_SIDES, ROAD_TYPES } from "@oohrena/shared";

/**
 * How a listing's pin was captured (Vendor Blueprint V1.9). Keyed by inventoryId and kept beside the listing,
 * so the VBCC Inventory record is not re-shaped. The listing's own pin stays the one clients see.
 */
const siteGpsSchema = new Schema(
  {
    _id: { type: String, required: true }, // = inventoryId
    vendorId: { type: String, required: true, index: true },
    source: { type: String, enum: GPS_SOURCES, required: true },
    /** Device fix (null for a typed pin). */
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracyM: { type: Number, default: null },
    capturedAt: { type: Date, required: true },
    capturedBy: { type: String, required: true },
    roadName: { type: String, default: null },
    roadType: { type: String, enum: [...ROAD_TYPES, null], default: null },
    sideOfRoad: { type: String, enum: [...ROAD_SIDES, null], default: null },
    visibilityDistanceM: { type: Number, default: null },
    /** Admin field check: where the pin was when it was checked, so a later move needs a new check. */
    fieldCheckedBy: { type: String, default: null },
    fieldCheckedAt: { type: Date, default: null },
    fieldCheckNote: { type: String, default: null },
    fieldCheckedLat: { type: Number, default: null },
    fieldCheckedLng: { type: Number, default: null },
    /** D43: approved without a verified site GPS — who, when and the Admin's note. Cleared by a new capture. */
    waivedBy: { type: String, default: null },
    waivedAt: { type: Date, default: null },
    waiverNote: { type: String, default: null },
  },
  { collection: "site_gps", timestamps: true, versionKey: false },
);

export const SiteGps = model("SiteGps", siteGpsSchema);
