import { Router } from "express";
import {
  CITY_READINESS_CHECKS,
  CITY_READINESS_LABEL,
  CITY_TRANSITIONS,
  MANUAL_READINESS_CHECKS,
  REVIEWED_CITY_STATUSES,
  cityKeyOf,
  cityLinkInput,
  cityManagerInput,
  cityReadinessInput,
  cityRolloutCreateInput,
  cityStatusChangeInput,
  isCentralRole,
  type CityLinkInput,
  type CityManagerInput,
  type CityOption,
  type CityReadinessCheck,
  type CityReadinessInput,
  type CityReadinessReview,
  type CityReadinessView,
  type CityRolloutCreateInput,
  type CityRolloutItem,
  type CityStatus,
  type CityStatusChangeInput,
  type StateCode,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { matchCity } from "../lib/city-resolver.js";
import { AppError, badRequest, conflict, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { CityRollout } from "../models/city-rollout.js";
import { User, Vendor } from "../models/foundation.js";
import { LocationMaster } from "../models/location-master.js";
import { cityLinkSummary, linkRecordToCity, runCityLink } from "../services/city-link.js";
import { getSetting } from "../services/settings.js";

type Row = {
  _id: string;
  stateCode: string;
  city: string;
  status: string;
  updatedAt?: Date;
  auto?: boolean;
  managerId?: string | null;
  readiness?: CityReadinessReview | null;
  history?: { from?: string | null; to: string; by: string; at: Date; reason: string }[];
};

const shape = (d: Row, managers: Map<string, string> = new Map()): CityRolloutItem => ({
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
  auto: !!d.auto,
  managerId: d.managerId ?? null,
  managerName: d.managerId ? (managers.get(d.managerId) ?? null) : null,
  readiness: d.readiness ?? null,
});
const shapeOne = async (d: Row) => {
  const m = d.managerId ? await User.findById(d.managerId).select("fullName").lean() : null;
  return shape(d, new Map(m ? [[m._id, m.fullName]] : []));
};

/** F7: GET /api/v1/cities/rollout — public names of Pilot and Public cities, so headers and filters read the rollout data. */
export function publicCityRoutes() {
  const r = Router();
  r.get("/rollout", async (_req, res) => {
    const rows = await CityRollout.find({ status: { $in: ["pilot", "public"] } }).sort({ city: 1 }).select("city stateCode status").lean<Row[]>();
    res.json({ data: rows.map((c) => ({ city: c.city, stateCode: c.stateCode, status: c.status as CityStatus })) });
  });

  /** The cities the signed-in staff member may work in (every city for central roles), for filters and headers. */
  r.get("/mine", requireAuth, requirePermission("cities.mine"), async (req, res) => {
    const own = req.user!.cityIds ?? null;
    const rows = await CityRollout.find(own ? { _id: { $in: own } } : {}).sort({ city: 1 }).select("city stateCode status").lean<Row[]>();
    res.json({ data: rows.map((c): CityOption => ({ cityId: c._id, city: c.city, stateCode: c.stateCode, status: c.status as CityStatus })) });
  });
  return r;
}

/** What the records say about a city's readiness; the two people-checks come from the saved review. */
async function readinessOf(c: Row): Promise<CityReadinessView> {
  const own = { cityIds: c._id, status: "active" as const };
  const [manager, areas, staff, verifiers, vendors] = await Promise.all([
    c.managerId ? User.findOne({ _id: c.managerId, status: "active" }).select("fullName").lean() : null,
    LocationMaster.countDocuments({ stateCode: c.stateCode as StateCode, cityKey: cityKeyOf(c.city), active: true, areaKey: { $ne: "" } }),
    User.countDocuments(own),
    User.countDocuments({ role: "verifier", status: "active", $or: [{ cityIds: c._id }, { cityIds: null }] }),
    Vendor.countDocuments({ cityId: c._id, kycStatus: "approved" }),
  ]);
  const said = c.readiness?.checks ?? {};
  const facts: Record<CityReadinessCheck, [boolean, string]> = {
    manager: [!!manager, manager?.fullName ?? "Not assigned"],
    territories: [areas > 0, `${areas} ${areas === 1 ? "area" : "areas"}`],
    staff: [staff > 0, `${staff} ${staff === 1 ? "person" : "people"}`],
    verifier: [verifiers > 0, `${verifiers} ${verifiers === 1 ? "person" : "people"}`],
    vendors: [vendors > 0, `${vendors} approved`],
    process: [!!said.process, said.process ? "Confirmed" : "Not confirmed"],
    support: [!!said.support, said.support ? "Confirmed" : "Not confirmed"],
  };
  const checks = CITY_READINESS_CHECKS.map((key) => ({ key, label: CITY_READINESS_LABEL[key], ok: facts[key][0], detail: facts[key][1], manual: MANUAL_READINESS_CHECKS.includes(key) }));
  return { cityId: c._id, city: c.city, checks, ready: checks.every((x) => x.ok), review: c.readiness ?? null };
}

/** Master MVP Blueprint A09: /api/v1/admin/cities — city rollout status (Inactive, Internal, Pilot, Public). */
export function adminCityRoutes() {
  const r = Router();
  const load = async (id: string) => {
    const c = await CityRollout.findById(id).lean<Row>();
    if (!c) throw notFound("City not found");
    return c;
  };

  r.get("/", requirePermission("cities.read"), async (req, res) => {
    const own = req.user!.cityIds ?? null;
    const rows = await CityRollout.find(own ? { _id: { $in: own } } : {}).sort({ stateCode: 1, city: 1 }).lean<Row[]>();
    const managers = await User.find({ _id: { $in: rows.map((c) => c.managerId).filter((x): x is string => !!x) } }).select("fullName").lean();
    const names = new Map(managers.map((m) => [m._id, m.fullName]));
    res.json({ data: rows.map((c) => shape(c, names)) });
  });

  /** A new city is only a row here: same app, same database, same modules (Mandate Part 4). The name must be in the location master. */
  r.post("/", requirePermission("cities.manage"), validateBody(cityRolloutCreateInput), async (req, res) => {
    const input = req.body as CityRolloutCreateInput;
    const m = await matchCity(input.city, { stateCode: input.stateCode });
    if (m.status !== "linked") {
      const message = "This city isn't in the location master for that state. Add it there first.";
      throw badRequest(message, { fieldErrors: { city: [message] } });
    }
    await assertReviewed(input.status, null);
    const cityKey = cityKeyOf(m.match.city);
    const by = req.user!.userId;
    const line = { to: input.status, by, at: new Date(), reason: input.reason };
    const existing = await CityRollout.findOne({ stateCode: input.stateCode, cityKey }).lean<Row>();
    if (existing && !existing.auto) throw conflict("This city is already in the rollout list");
    let doc: Row;
    if (existing) {
      // The system made this row with the first record in the city; a person now sets it up.
      const taken = await CityRollout.findOneAndUpdate(
        { _id: existing._id, auto: true },
        { $set: { auto: false, status: input.status, createdBy: by }, $push: { history: { from: existing.status, ...line } } },
        { returnDocument: "after" },
      ).lean<Row>();
      if (!taken) throw conflict("This city is already in the rollout list");
      doc = taken;
    } else {
      const created = await CityRollout.create({
        _id: await nextId("CTY"), stateCode: input.stateCode, city: m.match.city, cityKey, status: input.status, createdBy: by, history: [{ from: null, ...line }],
      });
      doc = created.toObject() as unknown as Row;
    }
    await audit(req, {
      action: "city.create",
      entity: "city_rollout",
      entityId: doc._id,
      after: { stateCode: input.stateCode, city: m.match.city, status: input.status },
      reason: input.reason,
    });
    res.status(201).json({ data: await shapeOne(doc) });
  });

  /* ---------- City Master linking ---------- */
  r.get("/links", requirePermission("cities.manage"), async (_req, res) => {
    res.json({ data: await cityLinkSummary() });
  });
  r.post("/links/run", requirePermission("cities.manage"), async (req, res) => {
    const out = await runCityLink();
    await audit(req, { action: "city.link_run", entity: "city_rollout", after: { linked: out.processedCount } });
    res.json({ data: { newlyLinked: out.processedCount, summary: await cityLinkSummary() } });
  });
  r.post("/links", requirePermission("cities.manage"), validateBody(cityLinkInput), async (req, res) => {
    res.json({ data: await linkRecordToCity(req, req.body as CityLinkInput) });
  });

  r.patch("/:id/status", requirePermission("cities.manage"), validateBody(cityStatusChangeInput), async (req, res) => {
    const id = String(req.params.id);
    const { status, reason } = req.body as CityStatusChangeInput;
    const cur = await load(id);
    const from = cur.status as CityStatus;
    if (!CITY_TRANSITIONS[from].includes(status)) {
      throw new AppError(409, "INVALID_TRANSITION", `City is already ${from}`);
    }
    await assertReviewed(status, cur);
    // Compare-and-set on the old status so two admins can't race each other.
    const updated = await CityRollout.findOneAndUpdate(
      { _id: id, status: from as never },
      { $set: { status, auto: false }, $push: { history: { from, to: status, by: req.user!.userId, at: new Date(), reason } } },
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
    res.json({ data: await shapeOne(updated) });
  });

  /** Assign or clear the city manager. A City Manager account must already have this city. */
  r.put("/:id/manager", requirePermission("cities.manage"), validateBody(cityManagerInput), async (req, res) => {
    const { userId, reason } = req.body as CityManagerInput;
    const cur = await load(String(req.params.id));
    if (userId) {
      const u = await User.findById(userId).select("role status cityIds").lean();
      if (!u || !u.role) throw notFound("Person not found");
      if (u.status !== "active") throw new AppError(409, "CONFLICT", "This account isn't active");
      const covers = isCentralRole(u.role) || (u.role === "city_manager" && (u.cityIds ?? []).includes(cur._id));
      if (!covers) throw new AppError(409, "CONFLICT", `Choose a City Manager who has ${cur.city} in their cities`);
    }
    const updated = await CityRollout.findByIdAndUpdate(cur._id, { $set: { managerId: userId, auto: false } }, { returnDocument: "after" }).lean<Row>();
    await audit(req, { action: "city.manager", entity: "city_rollout", entityId: cur._id, before: { managerId: cur.managerId ?? null }, after: { managerId: userId }, reason });
    res.json({ data: await shapeOne(updated!) });
  });

  /* ---------- Readiness review before a city opens ---------- */
  r.get("/:id/readiness", requirePermission("cities.read"), async (req, res) => {
    res.json({ data: await readinessOf(await load(String(req.params.id))) });
  });
  r.post("/:id/readiness", requirePermission("cities.approve"), validateBody(cityReadinessInput), async (req, res) => {
    const { process, support, note } = req.body as CityReadinessInput;
    const cur = await load(String(req.params.id));
    const draft: CityReadinessReview = { checks: { process, support }, note, passed: false, by: req.user!.userId, at: new Date().toISOString() };
    const view = await readinessOf({ ...cur, readiness: draft });
    const review: CityReadinessReview = { ...draft, checks: Object.fromEntries(view.checks.map((c) => [c.key, c.ok])), passed: view.ready };
    await CityRollout.updateOne({ _id: cur._id }, { $set: { readiness: review } });
    await audit(req, { action: "city.readiness", entity: "city_rollout", entityId: cur._id, before: { readiness: cur.readiness ?? null }, after: { readiness: review }, reason: note });
    res.json({ data: { ...view, review } });
  });

  return r;
}

/** Pilot / Public need a passed readiness review (setting `city.readiness_required`). */
async function assertReviewed(to: CityStatus, c: Row | null) {
  if (!REVIEWED_CITY_STATUSES.includes(to) || !(await getSetting("city.readiness_required"))) return;
  if (c && REVIEWED_CITY_STATUSES.includes(c.status as CityStatus)) return; // already open: Pilot ⇄ Public
  if (!c?.readiness?.passed) throw new AppError(409, "CONFLICT", "Do the readiness review first. The city can open after every check passes.");
}
