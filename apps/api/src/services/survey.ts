import type { Request } from "express";
import {
  MAX_SURVEY_PHOTOS, PHOTO_MIME, MAX_PHOTO_BYTES, SURVEY_EDITABLE, can, surveyProblems, todayIST,
  type InventoryCreateInput, type PhotoKind, type SessionUser, type SurveyAction, type SurveyCreateInput, type SurveyDecisionInput, type SurveyDetail,
  type SurveyGpsInput, type SurveyItem, type SurveyStatus, type SurveyUpdateInput, type SurveyVendor,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { chosenCity, resolveCityId } from "../lib/city-resolver.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { cityNames, userNames } from "../lib/names.js";
import { computePerceptualHash } from "../lib/phash.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { registerCityFinder } from "../middleware/city-guard.js";
import { Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { SiteGps } from "../models/site-gps.js";
import { SiteSurvey, type SiteSurveyDoc } from "../models/survey.js";
import { registerApprovalSource } from "./approvals.js";
import { allOf, coversCities, vendorScope, type CityScope } from "./city-scope.js";
import { nextInventoryId, toDoc, writeHistory } from "./inventory.js";
import { notify, recipientsForUsers } from "./notifications.js";
import { assertNotOwn } from "./own-work.js";
import { getSetting } from "./settings.js";

/** A survey without a city belongs to its surveyor; anybody else limited to cities gets 404. */
registerCityFinder("SRV", async (id, user) => {
  const s = await SiteSurvey.findById(id).select("cityId surveyedBy").lean();
  if (!s) return null;
  if (s.cityId) return { cityIds: [s.cityId] };
  return { cityIds: s.surveyedBy === user.userId ? (user.cityIds ?? []) : [], any: true };
});

/** Field executives see their own surveys; reviewers and management everybody's, inside their cities. */
const seesAll = (u: SessionUser) => can(u.role, "surveys.read") && u.role !== "field_executive";
export function canSeeSurvey(s: Pick<SiteSurveyDoc, "cityId" | "surveyedBy">, u: SessionUser) {
  const own = u.cityIds ?? null;
  if (s.surveyedBy === u.userId) return true;
  if (!seesAll(u)) return false;
  return !own || (!!s.cityId && own.includes(s.cityId));
}
export function surveyScope(u: SessionUser, s: CityScope): Record<string, unknown> {
  const mine = { surveyedBy: u.userId };
  if (!seesAll(u)) return allOf(mine, s.asked ? { cityId: s.asked } : {});
  return allOf(s.own ? { $or: [{ cityId: { $in: s.own } }, mine] } : {}, s.asked ? { cityId: s.asked } : {});
}
export async function loadSurvey(req: Request, id: string) {
  const s = await SiteSurvey.findById(id).lean<SiteSurveyDoc>();
  if (!s || !canSeeSurvey(s, req.user!)) throw notFound("Survey not found");
  return s;
}

/* ---------- Views ---------- */
type Gps = { lat: number; lng: number; accuracyM: number };
const gpsOf = (s: SiteSurveyDoc): Gps | null => (s.gps && typeof s.gps.lat === "number" ? { lat: s.gps.lat, lng: s.gps.lng!, accuracyM: s.gps.accuracyM! } : null);
const iso = (d?: Date | null) => (d ? d.toISOString() : null);

export async function surveyViews(rows: SiteSurveyDoc[]): Promise<SurveyItem[]> {
  const [vendors, names, cities, sites] = await Promise.all([
    Vendor.find({ _id: { $in: rows.map((s) => s.vendorId) } }).select("legalName").lean(),
    userNames(rows.flatMap((s) => [s.surveyedBy, s.decidedBy])),
    cityNames(rows.map((s) => s.cityId)),
    Inventory.find({ _id: { $in: rows.map((s) => s.inventoryId).filter((x): x is string => !!x) } }).select("title category").lean(),
  ]);
  const vendor = new Map(vendors.map((v) => [v._id, v.legalName]));
  const site = new Map(sites.map((i) => [i._id, i]));
  return rows.map((s) => {
    const typed = s.site as InventoryCreateInput | null;
    const listing = s.inventoryId ? site.get(s.inventoryId) : undefined;
    return {
      surveyId: s._id, status: s.status as SurveyStatus, vendorId: s.vendorId, vendorName: vendor.get(s.vendorId) ?? s.vendorId, inventoryId: s.inventoryId ?? null,
      title: typed?.title ?? listing?.title ?? null, category: typed?.category ?? listing?.category ?? null,
      cityId: s.cityId ?? null, city: s.cityId ? (cities.get(s.cityId) ?? null) : null, surveyDay: s.surveyDay,
      surveyedBy: s.surveyedBy, surveyedByName: names.get(s.surveyedBy) ?? null, photoCount: s.photos.length, gps: gpsOf(s),
      submittedAt: iso(s.submittedAt), decidedByName: s.decidedBy ? (names.get(s.decidedBy) ?? null) : null, decidedAt: iso(s.decidedAt), reason: s.reason ?? null,
    };
  });
}

export function actionsFor(s: SiteSurveyDoc, u: SessionUser): SurveyAction[] {
  const mine = s.surveyedBy === u.userId;
  const editable = (SURVEY_EDITABLE as readonly string[]).includes(s.status);
  const out: SurveyAction[] = [];
  if (mine && editable) out.push("edit", "submit", "cancel");
  if (!mine && s.status === "submitted" && can(u.role, "surveys.review")) out.push("accept", "return");
  return out;
}

export async function surveyDetail(s: SiteSurveyDoc, u: SessionUser): Promise<SurveyDetail> {
  const [[item], names, maxAcc] = await Promise.all([surveyViews([s]), userNames(s.history.map((h) => h.by)), getSetting("gps.max_accuracy_m")]);
  return {
    ...item!,
    site: (s.site as InventoryCreateInput | null) ?? null,
    metWith: s.metWith ?? "", notes: s.notes ?? "",
    photos: s.photos.map((p) => ({ fileId: p.fileId, kind: (p.kind as PhotoKind | null) ?? null, at: p.at.toISOString() })),
    history: s.history.map((h) => ({ at: h.at.toISOString(), byName: names.get(h.by) ?? h.by, what: h.what, note: h.note ?? null })),
    problems: surveyProblems({ inventoryId: s.inventoryId ?? null, site: (s.site as InventoryCreateInput | null) ?? null, gps: gpsOf(s), photos: s.photos }, Number(maxAcc)),
    actions: actionsFor(s, u),
  };
}

/* ---------- The surveyor's work ---------- */
const step = (by: string, what: string, note: string | null = null) => ({ at: new Date(), by, what, note });
const lost = () => new AppError(409, "CONFLICT", "This survey was changed by someone else. Open it again.");
function mustEdit(s: SiteSurveyDoc, u: SessionUser) {
  if (s.surveyedBy !== u.userId) throw forbidden("Only the person who did the survey can change it");
  if (!(SURVEY_EDITABLE as readonly string[]).includes(s.status)) throw new AppError(409, "INVALID_TRANSITION", "A submitted, accepted or cancelled survey can't be changed");
}

/** Vendors a surveyor may pick: in their cities, by name or ID. */
export async function surveyVendors(s: CityScope, q: string): Promise<SurveyVendor[]> {
  const term = q.trim();
  const match = term ? (/^VND-\d{6}$/i.test(term) ? { _id: term.toUpperCase() } : { legalName: { $regex: term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }) : {};
  const rows = await Vendor.find(allOf(await vendorScope(s), match)).select("legalName cityId").sort({ legalName: 1 }).limit(20).lean();
  const cities = await cityNames(rows.map((v) => v.cityId));
  return rows.map((v) => ({ vendorId: v._id, legalName: v.legalName, city: v.cityId ? (cities.get(v.cityId) ?? null) : null }));
}

/** A new site's city comes from the location master, as on a listing. */
async function siteFromMaster(site: InventoryCreateInput): Promise<InventoryCreateInput> {
  const at = await chosenCity(site.city, { stateCode: site.stateCode, pin: site.pin }, "site.city");
  return { ...site, city: at.city, ...(at.stateCode ? { stateCode: at.stateCode } : {}) };
}

export async function createSurvey(req: Request, input: SurveyCreateInput) {
  const u = req.user!;
  const fail = (field: string, m: string): never => {
    throw badRequest(m, { fieldErrors: { [field]: [m] } });
  };
  const v = await Vendor.findById(input.vendorId).select("cityId kycStatus").lean();
  if (!v) fail("vendorId", "No vendor with this ID");
  if (v!.kycStatus === "suspended" || v!.kycStatus === "rejected") fail("vendorId", "This vendor is suspended or rejected");
  if (input.inventoryId) {
    const i = await Inventory.findOne({ _id: input.inventoryId, vendorId: input.vendorId }).select("cityId").lean();
    if (!i) fail("inventoryId", "This vendor has no site with this ID");
    if (await SiteSurvey.exists({ inventoryId: input.inventoryId, surveyDay: todayIST(), status: { $ne: "cancelled" } })) fail("inventoryId", "This site already has a survey today");
  }
  // The survey belongs to the surveyor's city when they have one; otherwise to the vendor's.
  const cityId = u.cityIds?.length === 1 ? u.cityIds[0]! : (v!.cityId ?? null);
  if (u.cityIds && (!cityId || !coversCities(u.cityIds, [cityId]))) fail("vendorId", "This vendor is outside your area");
  const site = input.site ? await siteFromMaster(input.site) : null;
  const _id = await nextId("SRV");
  await SiteSurvey.create({
    _id, vendorId: input.vendorId, inventoryId: input.inventoryId, site, cityId, status: "draft", surveyedBy: u.userId, surveyDay: todayIST(),
    metWith: input.metWith, notes: input.notes, history: [step(u.userId, input.inventoryId ? `Survey of ${input.inventoryId} started` : "Survey of a new site started")],
  });
  await audit(req, { action: "survey.create", entity: "site_survey", entityId: _id, after: { vendorId: input.vendorId, inventoryId: input.inventoryId, cityId } });
  return _id;
}

export async function updateSurvey(req: Request, s: SiteSurveyDoc, input: SurveyUpdateInput) {
  mustEdit(s, req.user!);
  if (input.site && s.inventoryId) throw badRequest("This survey is of an existing site; its details stay with the vendor", { fieldErrors: { site: ["Not for an existing site"] } });
  const set: Record<string, unknown> = {};
  if (input.site) {
    const g = gpsOf(s);
    const site = await siteFromMaster(input.site);
    // The pin of a new site is the one taken on the device at the site.
    set.site = g ? { ...site, lat: g.lat, lng: g.lng } : site;
  }
  if (input.metWith !== undefined) set.metWith = input.metWith;
  if (input.notes !== undefined) set.notes = input.notes;
  const done = await SiteSurvey.updateOne({ _id: s._id, status: s.status }, { $set: set, $push: { history: step(req.user!.userId, "Details changed") } });
  if (!done.modifiedCount) throw lost();
  await audit(req, { action: "survey.update", entity: "site_survey", entityId: s._id, after: { fields: Object.keys(set) } });
}

export async function saveSurveyGps(req: Request, s: SiteSurveyDoc, input: SurveyGpsInput) {
  mustEdit(s, req.user!);
  const maxAcc = Number(await getSetting("gps.max_accuracy_m"));
  if (input.accuracyM > maxAcc)
    throw badRequest(`Location accuracy is ±${Math.round(input.accuracyM)} m; it must be ±${maxAcc} m or better. Try again at the site.`, { fieldErrors: { accuracyM: [`Must be ±${maxAcc} m or better`] } });
  const set: Record<string, unknown> = { gps: { ...input, at: new Date() } };
  if (s.site) set.site = { ...(s.site as InventoryCreateInput), lat: input.lat, lng: input.lng };
  const done = await SiteSurvey.updateOne({ _id: s._id, status: s.status }, { $set: set, $push: { history: step(req.user!.userId, `Location captured ±${Math.round(input.accuracyM)} m`) } });
  if (!done.modifiedCount) throw lost();
  await audit(req, { action: "survey.gps", entity: "site_survey", entityId: s._id, after: { accuracyM: input.accuracyM } });
}

export async function addSurveyPhotos(req: Request, cfg: Config, s: SiteSurveyDoc, files: Express.Multer.File[], kind: PhotoKind | null, capturedAt: Date | null) {
  mustEdit(s, req.user!);
  if (!files.length) throw badRequest("Attach at least one photo", { fieldErrors: { photos: ["Attach at least one photo"] } });
  if (s.photos.length + files.length > MAX_SURVEY_PHOTOS) throw badRequest(`A survey can have up to ${MAX_SURVEY_PHOTOS} photos`, { fieldErrors: { photos: [`Up to ${MAX_SURVEY_PHOTOS} photos`] } });
  const rows = [];
  for (const f of files) {
    // Stored like listing photos of this vendor, so they can become the site's photos unchanged.
    const saved = await saveUpload(cfg, f.buffer, { kind: "inventory_photo", allowed: PHOTO_MIME, maxBytes: MAX_PHOTO_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, vendorId: s.vendorId, originalName: f.originalname });
    rows.push({ fileId: saved._id, sha256: saved.sha256, pHash: await computePerceptualHash(f.buffer), kind, capturedAt, at: saved.uploadedAt });
  }
  const done = await SiteSurvey.updateOne({ _id: s._id, status: s.status }, { $push: { photos: { $each: rows }, history: step(req.user!.userId, `${rows.length} ${rows.length === 1 ? "photo" : "photos"} added`) } });
  if (!done.modifiedCount) throw lost();
  await audit(req, { action: "survey.photos.add", entity: "site_survey", entityId: s._id, after: { fileIds: rows.map((r) => r.fileId), kind } });
}

export async function removeSurveyPhoto(req: Request, s: SiteSurveyDoc, fileId: string) {
  mustEdit(s, req.user!);
  if (!s.photos.some((p) => p.fileId === fileId)) throw notFound("Photo not found");
  const done = await SiteSurvey.updateOne({ _id: s._id, status: s.status }, { $pull: { photos: { fileId } }, $push: { history: step(req.user!.userId, "Photo removed") } });
  if (!done.modifiedCount) throw lost();
  await audit(req, { action: "survey.photos.remove", entity: "site_survey", entityId: s._id, before: { fileId } });
}

export async function submitSurvey(req: Request, s: SiteSurveyDoc) {
  mustEdit(s, req.user!);
  const problems = surveyProblems({ inventoryId: s.inventoryId ?? null, site: (s.site as InventoryCreateInput | null) ?? null, gps: gpsOf(s), photos: s.photos }, Number(await getSetting("gps.max_accuracy_m")));
  if (problems.length) throw new AppError(409, "CONFLICT", problems.join(". "), { problems });
  const done = await SiteSurvey.updateOne(
    { _id: s._id, status: s.status },
    { $set: { status: "submitted", submittedAt: new Date(), reason: null }, $push: { history: step(req.user!.userId, s.status === "returned" ? "Submitted again" : "Submitted") } },
  );
  if (!done.modifiedCount) throw lost();
  await audit(req, { action: "survey.submit", entity: "site_survey", entityId: s._id, before: { status: s.status }, after: { status: "submitted" } });
}

export async function cancelSurvey(req: Request, s: SiteSurveyDoc, reason: string) {
  mustEdit(s, req.user!);
  const done = await SiteSurvey.updateOne({ _id: s._id, status: s.status }, { $set: { status: "cancelled", reason }, $push: { history: step(req.user!.userId, "Cancelled", reason) } });
  if (!done.modifiedCount) throw lost();
  await audit(req, { action: "survey.cancel", entity: "site_survey", entityId: s._id, before: { status: s.status }, after: { status: "cancelled" }, reason });
}

/* ---------- Somebody else decides ---------- */
/**
 * Accepting a survey of a new site gives the site its ID: a draft listing that belongs to the vendor, with the
 * survey's photos and its device location (SiteGps, captured by the surveyor). The vendor completes the rest and
 * sends it for verification; nothing is approved here.
 */
export async function decideSurvey(req: Request, s: SiteSurveyDoc, input: SurveyDecisionInput) {
  const u = req.user!;
  assertNotOwn(req, s.surveyedBy);
  if (s.status !== "submitted") throw new AppError(409, "INVALID_TRANSITION", "Only a submitted survey can be decided");
  const now = new Date();
  if (input.decision === "return") {
    const done = await SiteSurvey.updateOne(
      { _id: s._id, status: "submitted" },
      { $set: { status: "returned", reason: input.reason, decidedBy: u.userId, decidedAt: now }, $push: { history: step(u.userId, "Returned for correction", input.reason ?? null) } },
    );
    if (!done.modifiedCount) throw lost();
    await audit(req, { action: "survey.return", entity: "site_survey", entityId: s._id, before: { status: "submitted" }, after: { status: "returned" }, reason: input.reason ?? null });
    return null;
  }
  const site = s.site as InventoryCreateInput | null;
  const gps = gpsOf(s)!;
  const inventoryId = await withTransaction(async (session) => {
    let id = s.inventoryId ?? null;
    if (!id && site) {
      id = await nextInventoryId(site.category, session);
      await Inventory.create(
        [{
          _id: id, ...toDoc({ ...site, lat: gps.lat, lng: gps.lng }, s.vendorId, s.surveyedBy),
          cityId: await resolveCityId(site.city, { stateCode: site.stateCode, pin: site.pin }),
          photos: s.photos.map((p) => ({ fileId: p.fileId, sha256: p.sha256, pHash: p.pHash ?? null, uploadedBy: s.surveyedBy, uploadedAt: p.at, capturedAt: p.capturedAt ?? null, kind: p.kind ?? null })),
        }],
        { session },
      );
      await writeHistory(id, [{ field: "created", old: null, new: `From site survey ${s._id}` }], s.surveyedBy, 1, session);
      await SiteGps.create([{ _id: id, vendorId: s.vendorId, source: "device", lat: gps.lat, lng: gps.lng, accuracyM: gps.accuracyM, capturedAt: s.gps!.at ?? now, capturedBy: s.surveyedBy }], { session });
      await audit(req, { action: "inventory.create", entity: "inventory", entityId: id, after: { status: "draft", category: site.category, title: site.title, fromSurvey: s._id } }, session);
    }
    const done = await SiteSurvey.updateOne(
      { _id: s._id, status: "submitted" },
      { $set: { status: "accepted", inventoryId: id, decidedBy: u.userId, decidedAt: now, reason: null }, $push: { history: step(u.userId, id && !s.inventoryId ? `Accepted; site ${id} created` : "Accepted") } },
      { session },
    );
    if (!done.modifiedCount) throw lost();
    await audit(req, { action: "survey.accept", entity: "site_survey", entityId: s._id, before: { status: "submitted" }, after: { status: "accepted", inventoryId: id } }, session);
    return id;
  });
  if (inventoryId && !s.inventoryId && site) {
    const v = await Vendor.findById(s.vendorId).select("userId").lean();
    if (v) await notify("survey.accepted", await recipientsForUsers([v.userId]), { inventoryId, title: site.title, day: s.surveyDay });
  }
  return inventoryId;
}

registerApprovalSource({
  permission: "surveys.review",
  load: async (s, req) => {
    const rows = await SiteSurvey.find(allOf({ status: "submitted" }, surveyScope(req.user!, s))).sort({ submittedAt: 1 }).limit(300).lean<SiteSurveyDoc[]>();
    const views = await surveyViews(rows);
    return views.map((v) => ({
      type: "survey", typeLabel: "Site survey", id: v.surveyId, title: `${v.title ?? v.inventoryId ?? "Site"} · ${v.vendorName}`, cityIds: [v.cityId],
      requestedBy: v.surveyedBy, requestedAt: new Date(v.submittedAt ?? Date.now()), permission: "surveys.review" as const, notBy: [v.surveyedBy], tab: "surveys",
    }));
  },
});

/** The surveyor's own open work, for My day. */
export async function mySurveyCounts(userId: string) {
  const rows = await SiteSurvey.aggregate<{ _id: string; n: number }>([{ $match: { surveyedBy: userId, status: { $in: ["draft", "returned", "submitted"] } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]);
  const n = (k: string) => rows.find((r) => r._id === k)?.n ?? 0;
  return { draft: n("draft"), returned: n("returned"), submitted: n("submitted") };
}
