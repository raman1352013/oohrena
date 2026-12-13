import { Router } from "express";
import {
  CITY_TRANSITIONS,
  cityRolloutCreateInput,
  cityStatusChangeInput,
  type CityRolloutCreateInput,
  type CityRolloutItem,
  type CityStatus,
  type CityStatusChangeInput,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, conflict, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { CityRollout } from "../models/city-rollout.js";

type Row = {
  _id: string;
  stateCode: string;
  city: string;
  status: string;
  updatedAt?: Date;
  history?: { from?: string | null; to: string; by: string; at: Date; reason: string }[];
};

const shape = (d: Row): CityRolloutItem => ({
  cityId: d._id,
  stateCode: d.stateCode,
  city: d.city,
  status: d.status as CityStatus,
  updatedAt: (d.updatedAt ?? new Date()).toISOString(),
  history: (d.history ?? []).map((h) => ({
    from: (h.from ?? null) as CityStatus | null,
    to: h.to as CityStatus,
    by: h.by,
    at: new Date(h.at).toISOString(),
    reason: h.reason,
  })),
});

/** F7: GET /api/v1/cities/rollout — public names of Pilot and Public cities, so headers and filters read the rollout data. */
export function publicCityRoutes() {
  const r = Router();
  r.get("/rollout", async (_req, res) => {
    const rows = await CityRollout.find({ status: { $in: ["pilot", "public"] } }).sort({ city: 1 }).select("city stateCode status").lean<Row[]>();
    res.json({ data: rows.map((c) => ({ city: c.city, stateCode: c.stateCode, status: c.status as CityStatus })) });
  });
  return r;
}

/** Master MVP Blueprint A09: /api/v1/admin/cities — city rollout status (Inactive, Internal, Pilot, Public). */
export function adminCityRoutes() {
  const r = Router();

  r.get("/", requirePermission("cities.read"), async (_req, res) => {
    const rows = await CityRollout.find().sort({ stateCode: 1, city: 1 }).lean<Row[]>();
    res.json({ data: rows.map(shape) });
  });

  r.post("/", requirePermission("cities.manage"), validateBody(cityRolloutCreateInput), async (req, res) => {
    const input = req.body as CityRolloutCreateInput;
    const cityKey = input.city.toLowerCase();
    if (await CityRollout.exists({ stateCode: input.stateCode, cityKey })) throw conflict("This city is already in the rollout list");
    const cityId = await nextId("CTY");
    const now = new Date();
    const doc = await CityRollout.create({
      _id: cityId,
      stateCode: input.stateCode,
      city: input.city,
      cityKey,
      status: input.status,
      createdBy: req.user!.userId,
      history: [{ from: null, to: input.status, by: req.user!.userId, at: now, reason: input.reason }],
    });
    await audit(req, {
      action: "city.create",
      entity: "city_rollout",
      entityId: cityId,
      after: { stateCode: input.stateCode, city: input.city, status: input.status },
      reason: input.reason,
    });
    res.status(201).json({ data: shape(doc.toObject() as Row) });
  });

  r.patch("/:id/status", requirePermission("cities.manage"), validateBody(cityStatusChangeInput), async (req, res) => {
    const id = String(req.params.id);
    const { status, reason } = req.body as CityStatusChangeInput;
    const cur = await CityRollout.findById(id).lean<Row>();
    if (!cur) throw notFound("City not found");
    const from = cur.status as CityStatus;
    if (!CITY_TRANSITIONS[from].includes(status)) {
      throw new AppError(409, "INVALID_TRANSITION", `City is already ${from}`);
    }
    // Compare-and-set on the old status so two admins can't race each other.
    const updated = await CityRollout.findOneAndUpdate(
      { _id: id, status: from as never },
      { $set: { status }, $push: { history: { from, to: status, by: req.user!.userId, at: new Date(), reason } } },
      { returnDocument: "after" },
    ).lean<Row>();
    if (!updated) throw new AppError(409, "INVALID_TRANSITION", "City status changed meanwhile; reload and try again");
    await audit(req, {
      action: "city.status_change",
      entity: "city_rollout",
      entityId: id,
      before: { status: from },
      after: { status },
      reason,
    });
    res.json({ data: shape(updated) });
  });

  return r;
}
