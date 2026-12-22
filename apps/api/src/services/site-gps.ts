import type { Request } from "express";
import type { ClientSession } from "mongoose";
import { siteGpsStateOf, type GpsSource, type RoadSide, type RoadType, type SiteGpsInput, type SiteGpsView } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest } from "../lib/errors.js";
import { SiteGps } from "../models/site-gps.js";
import { haversineM } from "./execution.js";
import { getSetting } from "./settings.js";

type Pin = { _id: string; vendorId: string; location?: { coordinates: number[] } | null };
type GpsDoc = {
  _id: string; source: GpsSource; lat: number | null; lng: number | null; accuracyM: number | null; capturedAt: Date;
  roadName: string | null; roadType: RoadType | null; sideOfRoad: RoadSide | null; visibilityDistanceM: number | null;
  fieldCheckedBy: string | null; fieldCheckedAt: Date | null; fieldCheckNote: string | null;
  fieldCheckedLat: number | null; fieldCheckedLng: number | null;
  waivedBy?: string | null; waivedAt?: Date | null; waiverNote?: string | null;
};

const pinOf = (i: Pin) => {
  const [lng, lat] = i.location?.coordinates ?? [];
  return lat === undefined || lng === undefined ? null : { lat, lng };
};
const dist = (lat: number | null, lng: number | null, i: Pin) => {
  const p = pinOf(i);
  return lat === null || lng === null || !p ? null : haversineM({ lat, lng }, p);
};

export function siteGpsView(i: Pin, g: GpsDoc | null, pinLimitM: number): SiteGpsView {
  const distanceM = g ? dist(g.lat, g.lng, i) : null;
  const checked = !!g?.fieldCheckedAt;
  const state = siteGpsStateOf(g ? { source: g.source, distanceM, checked, checkedDistanceM: checked ? dist(g.fieldCheckedLat, g.fieldCheckedLng, i) : null, waived: !!g.waivedAt } : null, pinLimitM);
  return {
    inventoryId: i._id,
    state,
    source: g?.source ?? null,
    accuracyM: g?.accuracyM ?? null,
    distanceM,
    capturedAt: g ? g.capturedAt.toISOString() : null,
    roadName: g?.roadName ?? null,
    roadType: g?.roadType ?? null,
    sideOfRoad: g?.sideOfRoad ?? null,
    visibilityDistanceM: g?.visibilityDistanceM ?? null,
    fieldCheck: g?.fieldCheckedAt ? { by: g.fieldCheckedBy!, at: g.fieldCheckedAt.toISOString(), note: g.fieldCheckNote ?? "" } : null,
    waiver: g?.waivedAt ? { by: g.waivedBy!, at: g.waivedAt.toISOString(), note: g.waiverNote ?? "" } : null,
  };
}

export async function getSiteGpsView(i: Pin, session?: ClientSession) {
  const g = await SiteGps.findById(i._id).session(session ?? null).lean<GpsDoc>();
  return siteGpsView(i, g, await getSetting("gps.photo_pin_max_m"));
}

/** One view per listing, for lists (one query). */
export async function siteGpsViews(items: Pin[]) {
  const [rows, limit] = await Promise.all([SiteGps.find({ _id: { $in: items.map((i) => i._id) } }).lean<GpsDoc[]>(), getSetting("gps.photo_pin_max_m")]);
  const byId = new Map(rows.map((r) => [r._id, r]));
  return new Map(items.map((i) => [i._id, siteGpsView(i, byId.get(i._id) ?? null, limit)]));
}

/**
 * Vendor records how the pin was captured. A device fix worse than `gps.max_accuracy_m` is refused (stand at
 * the site and try again, or declare the pin as typed). A new capture clears any earlier field check.
 */
export async function saveSiteGps(req: Request, i: Pin, input: SiteGpsInput) {
  const maxAcc = await getSetting("gps.max_accuracy_m");
  if (input.source === "device" && input.accuracyM! > maxAcc) {
    throw badRequest(`Location accuracy is ±${Math.round(input.accuracyM!)} m; it must be ±${maxAcc} m or better. Try again at the site, or enter the pin by hand.`, {
      fieldErrors: { accuracyM: [`Must be ±${maxAcc} m or better`] },
    });
  }
  const before = await SiteGps.findById(i._id).lean<GpsDoc>();
  const device = input.source === "device";
  const set = {
    vendorId: i.vendorId,
    source: input.source,
    lat: device ? input.lat! : null,
    lng: device ? input.lng! : null,
    accuracyM: device ? input.accuracyM! : null,
    capturedAt: new Date(),
    capturedBy: req.user!.userId,
    roadName: input.roadName || null,
    roadType: input.roadType ?? null,
    sideOfRoad: input.sideOfRoad ?? null,
    visibilityDistanceM: input.visibilityDistanceM ?? null,
    fieldCheckedBy: null, fieldCheckedAt: null, fieldCheckNote: null, fieldCheckedLat: null, fieldCheckedLng: null,
    waivedBy: null, waivedAt: null, waiverNote: null,
  };
  const after = await SiteGps.findOneAndUpdate({ _id: i._id }, { $set: set }, { upsert: true, returnDocument: "after" }).lean<GpsDoc>();
  const view = siteGpsView(i, after, await getSetting("gps.photo_pin_max_m"));
  await audit(req, {
    action: "inventory.gps.capture", entity: "inventory", entityId: i._id,
    before: before ? { source: before.source, accuracyM: before.accuracyM, fieldChecked: !!before.fieldCheckedAt } : null,
    after: { source: view.source, accuracyM: view.accuracyM, distanceM: view.distanceM, state: view.state },
  });
  return view;
}

/** Admin confirms the pin after a field check (note required). Records where the pin was when checked. */
export async function fieldCheckSiteGps(req: Request, i: Pin, note: string) {
  const g = await SiteGps.findById(i._id).lean<GpsDoc>();
  if (!g) throw new AppError(409, "CONFLICT", "The vendor hasn't captured this site's GPS yet");
  const before = siteGpsView(i, g, await getSetting("gps.photo_pin_max_m"));
  if (before.state !== "field_check_pending") throw new AppError(409, "INVALID_TRANSITION", `No field check needed (${before.state})`);
  const pin = pinOf(i);
  if (!pin) throw new AppError(409, "CONFLICT", "This listing has no pin to check");
  const after = await SiteGps.findOneAndUpdate(
    { _id: i._id, capturedAt: g.capturedAt },
    { $set: { fieldCheckedBy: req.user!.userId, fieldCheckedAt: new Date(), fieldCheckNote: note, fieldCheckedLat: pin.lat, fieldCheckedLng: pin.lng } },
    { returnDocument: "after" },
  ).lean<GpsDoc>();
  if (!after) throw new AppError(409, "CONFLICT", "The vendor captured the GPS again; refresh and check the new pin");
  const view = siteGpsView(i, after, await getSetting("gps.photo_pin_max_m"));
  await audit(req, { action: "inventory.gps.field_check", entity: "inventory", entityId: i._id, before: { state: before.state }, after: { state: view.state, lat: pin.lat, lng: pin.lng }, reason: note });
  return view;
}

/**
 * Approval gate. A device fix at the pin or a field-checked pin passes. Otherwise (no site GPS, a typed pin or a far
 * fix) an Admin may still approve from the office with a note — decision D43 (owner, 22 Dec 2026) — and the
 * listing shows "Approved without a GPS check"; the note, the person and the time are kept and audited.
 */
export async function assertGpsReady(req: Request, i: Pin, session: ClientSession, note?: string | null) {
  const v = await getSiteGpsView(i, session);
  if (v.state !== "not_declared" && v.state !== "field_check_pending") return v;
  if (!note) {
    const why = v.state === "not_declared" ? "The site GPS hasn't been captured" : "The site GPS needs a field check";
    throw new AppError(409, "GPS_NOTE_REQUIRED", `${why}. Add a GPS note (how you checked the pin, e.g. on the map) to approve without it`, {
      fieldErrors: { gpsNote: ["Say how the pin was checked"] },
    });
  }
  const now = new Date();
  await SiteGps.updateOne(
    { _id: i._id },
    {
      $set: { waivedBy: req.user!.userId, waivedAt: now, waiverNote: note },
      // No GPS record yet: the listing's own pin counts as typed by hand.
      $setOnInsert: { vendorId: i.vendorId, source: "manual", lat: null, lng: null, accuracyM: null, capturedAt: now, capturedBy: req.user!.userId },
    },
    { upsert: true, session },
  );
  await audit(req, { action: "inventory.gps.waived", entity: "inventory", entityId: i._id, before: { state: v.state }, after: { state: "approved_without_gps" }, reason: note });
  return getSiteGpsView(i, session);
}
