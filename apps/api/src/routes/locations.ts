import { Router } from "express";
import {
  buildLocationEntries,
  INDIA_GEO_MASTER,
  INDIAN_STATES,
  locationMasterCreateInput,
  locationMasterToggleInput,
  zoneForDistrict,
  type CustomLocationRow,
  type StateCode,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { conflict, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { LocationMaster } from "../models/location-master.js";
import { requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";

export async function loadCustomRows(): Promise<CustomLocationRow[]> {
  const docs = await LocationMaster.find().lean();
  return docs.map((d) => ({
    locationId: d.locationId,
    stateCode: d.stateCode as StateCode,
    zone: d.zone || undefined,
    district: d.district,
    city: d.city,
    area: d.area || undefined,
    active: d.active,
  }));
}

/** Public location master endpoint used by State -> Zone -> District -> City -> Area dropdowns across the portal. */
export function publicLocationRoutes() {
  const r = Router();

  r.get("/locations", async (_req, res) => {
    const custom = await loadCustomRows();
    const entries = buildLocationEntries(custom).filter((e) => e.active);
    res.json({ data: { states: INDIAN_STATES, entries } });
  });

  /** Only what Admins added or switched off: the website has the India list built in and puts these on top. */
  r.get("/locations/added", async (_req, res) => {
    res.json({ data: await loadCustomRows() });
  });

  return r;
}

/** Admin location master management (view all entries, add zones/districts/cities/areas, toggle active). */
export function adminLocationRoutes() {
  const r = Router();

  r.get("/", requirePermission("settings.read"), async (_req, res) => {
    const custom = await loadCustomRows();
    res.json({ data: buildLocationEntries(custom) });
  });

  r.post("/", requirePermission("settings.manage"), validateBody(locationMasterCreateInput), async (req, res) => {
    const { stateCode, zone, district, city, area } = req.body;
    const cleanDistrict = district.trim();
    const cleanCity = city.trim().replace(/\s+/g, " ");
    const cleanArea = (area ?? "").trim();
    const resolvedZone = (zone ?? "").trim() || zoneForDistrict(stateCode as StateCode, cleanDistrict);

    const districtKey = cleanDistrict.toLowerCase();
    const cityKey = cleanCity.toLowerCase();
    const areaKey = cleanArea.toLowerCase();
    const zoneKey = resolvedZone.toLowerCase();

    // Prevent city-level duplicates against the built-in India Geo master (areas under built-in cities ARE allowed).
    if (!areaKey) {
      const builtinDup = (INDIA_GEO_MASTER[stateCode as StateCode] ?? []).some(
        (d) =>
          d.district.trim().toLowerCase() === districtKey &&
          d.cities.some((c) => c.trim().toLowerCase() === cityKey),
      );
      if (builtinDup) {
        throw conflict("This state, district and city already exist in the built-in master");
      }
    }

    // Rows saved before areas existed have no areaKey: treat them as city-level ("").
    const areaMatch = areaKey ? areaKey : { $in: ["", null] };
    const existing = await LocationMaster.findOne({ stateCode, districtKey, cityKey, areaKey: areaMatch as never }).lean();
    if (existing) {
      throw conflict("This location already exists");
    }

    const locationId = await nextId("LOC");
    const doc = await LocationMaster.create({
      _id: locationId,
      locationId,
      stateCode,
      zone: resolvedZone,
      zoneKey,
      district: cleanDistrict,
      city: cleanCity,
      area: cleanArea,
      districtKey,
      cityKey,
      areaKey,
      active: true,
      createdBy: req.user!.userId,
    });

    await audit(req, {
      action: "location.create",
      entity: "location_master",
      entityId: locationId,
      after: { stateCode, zone: doc.zone, district: doc.district, city: doc.city, area: doc.area || undefined },
    });

    res.status(201).json({
      data: {
        locationId: doc.locationId,
        stateCode: doc.stateCode,
        zone: doc.zone,
        district: doc.district,
        city: doc.city,
        ...(doc.area ? { area: doc.area } : {}),
        source: "custom",
        active: doc.active,
      },
    });
  });

  r.patch("/:id", requirePermission("settings.manage"), validateBody(locationMasterToggleInput), async (req, res) => {
    const id = String(req.params.id);
    const existing = await LocationMaster.findById(id).lean();
    if (!existing) throw notFound("Location master entry not found");

    const updated = await LocationMaster.findByIdAndUpdate(
      id,
      { $set: { active: req.body.active } },
      { returnDocument: "after" },
    ).lean();

    await audit(req, {
      action: "location.toggle",
      entity: "location_master",
      entityId: id,
      before: { active: existing.active },
      after: { active: updated!.active },
    });

    res.json({
      data: {
        locationId: updated!.locationId,
        stateCode: updated!.stateCode,
        zone: updated!.zone || zoneForDistrict(updated!.stateCode as StateCode, updated!.district),
        district: updated!.district,
        city: updated!.city,
        ...(updated!.area ? { area: updated!.area } : {}),
        source: "custom",
        active: updated!.active,
      },
    });
  });

  return r;
}
