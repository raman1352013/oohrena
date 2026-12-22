import { z } from "zod";

/**
 * Site GPS capture (Vendor Blueprint V1.9, Master Blueprint §4.6 / §5.1). Kept beside the listing (keyed by
 * inventoryId), so the VBCC Inventory record is never re-shaped: the listing keeps its pin, this record says
 * how that pin was captured. A pin captured on a device at the site, within the accuracy limit and near the
 * listing's pin, needs no field check; a typed pin, or one that doesn't match, needs an Admin field check
 * before the listing can be approved.
 */
export const GPS_SOURCES = ["device", "manual"] as const;
export type GpsSource = (typeof GPS_SOURCES)[number];

export const ROAD_TYPES = ["highway", "arterial", "local", "junction"] as const;
export type RoadType = (typeof ROAD_TYPES)[number];
export const ROAD_TYPE_LABEL: Record<RoadType, string> = { highway: "Highway", arterial: "Main road", local: "Local road", junction: "Junction" };

export const ROAD_SIDES = ["left", "right", "median"] as const;
export type RoadSide = (typeof ROAD_SIDES)[number];
export const ROAD_SIDE_LABEL: Record<RoadSide, string> = { left: "Left", right: "Right", median: "Median" };

/** approved_without_gps (D43, owner 22 Dec 2026): an Admin approved the listing from the office without a verified site GPS, with a note. */
export const SITE_GPS_STATES = ["not_declared", "captured", "field_check_pending", "field_checked", "approved_without_gps"] as const;
export type SiteGpsState = (typeof SITE_GPS_STATES)[number];
export const SITE_GPS_STATE_LABEL: Record<SiteGpsState, string> = {
  not_declared: "GPS not captured",
  captured: "GPS captured at site",
  field_check_pending: "GPS field check pending",
  field_checked: "GPS field checked",
  approved_without_gps: "Approved without a GPS check",
};

const num = (min: number, max: number, msg: string) => z.coerce.number({ message: msg }).min(min, msg).max(max, msg);

/** PUT /vendors/me/inventory/:id/gps */
export const siteGpsInput = z
  .object({
    source: z.enum(GPS_SOURCES),
    lat: num(-90, 90, "Latitude must be between -90 and 90").optional(),
    lng: num(-180, 180, "Longitude must be between -180 and 180").optional(),
    accuracyM: num(0, 100_000, "Accuracy must be a number of metres").optional(),
    roadName: z.string().trim().max(120).optional(),
    roadType: z.enum(ROAD_TYPES).optional(),
    sideOfRoad: z.enum(ROAD_SIDES).optional(),
    visibilityDistanceM: z.coerce.number().int("Whole metres").min(1).max(5000).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.source !== "device") return;
    if (v.lat === undefined) ctx.addIssue({ code: "custom", path: ["lat"], message: "Device latitude is missing" });
    if (v.lng === undefined) ctx.addIssue({ code: "custom", path: ["lng"], message: "Device longitude is missing" });
    if (v.accuracyM === undefined) ctx.addIssue({ code: "custom", path: ["accuracyM"], message: "Device accuracy is missing" });
  });
export type SiteGpsInput = z.infer<typeof siteGpsInput>;

/** D43: the note an Admin gives to approve a listing whose site GPS isn't verified (office / desk check). */
export const gpsNote = z.string().trim().min(5, "Say how the pin was checked (at least 5 characters)").max(500);

/** POST /admin/inventory/:id/gps/field-check */
export const gpsFieldCheckInput = z.object({ note: z.string().trim().min(3, "Say what was checked").max(500) }).strict();

export type SiteGpsView = {
  inventoryId: string;
  state: SiteGpsState;
  source: GpsSource | null;
  accuracyM: number | null;
  /** Distance from the device fix to the listing's current pin. */
  distanceM: number | null;
  capturedAt: string | null;
  roadName: string | null;
  roadType: RoadType | null;
  sideOfRoad: RoadSide | null;
  visibilityDistanceM: number | null;
  fieldCheck: { by: string; at: string; note: string } | null;
  /** D43: Admin approved without a verified site GPS (who, when, the note). */
  waiver: { by: string; at: string; note: string } | null;
};

/**
 * Captured = device fix within `pinLimitM` of the listing pin. A typed pin, a far fix, or a pin moved since
 * the field check (more than `pinLimitM` from where it was checked) needs a field check.
 */
export function siteGpsStateOf(
  r: { source: GpsSource; distanceM: number | null; checkedDistanceM: number | null; checked: boolean; waived?: boolean } | null,
  pinLimitM: number,
): SiteGpsState {
  if (!r) return "not_declared";
  if (r.checked && r.checkedDistanceM !== null && r.checkedDistanceM <= pinLimitM) return "field_checked";
  if (r.source === "device" && r.distanceM !== null && r.distanceM <= pinLimitM) return "captured";
  if (r.waived) return "approved_without_gps";
  return "field_check_pending";
}
