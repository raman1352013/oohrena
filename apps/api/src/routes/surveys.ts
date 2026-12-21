import { Router } from "express";
import { z } from "zod";
import {
  MAX_SURVEY_PHOTOS, SURVEY_STATUSES, surveyCancelInput, surveyCreateInput, surveyDecisionInput, surveyGpsInput, surveyPhotoKindInput, surveyUpdateInput,
  type SurveyCreateInput, type SurveyDecisionInput, type SurveyGpsInput, type SurveyUpdateInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { badRequest, notFound } from "../lib/errors.js";
import { readUpload } from "../lib/storage.js";
import { requirePermission } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { upload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { StoredFile } from "../models/files.js";
import { SiteSurvey, type SiteSurveyDoc } from "../models/survey.js";
import { allOf, cityScopeOf } from "../services/city-scope.js";
import {
  addSurveyPhotos, cancelSurvey, createSurvey, decideSurvey, loadSurvey, removeSurveyPhoto, saveSurveyGps, submitSurvey, surveyDetail, surveyScope, surveyVendors, surveyViews, updateSurvey,
} from "../services/survey.js";

allowCityRoutes(["GET /surveys", "POST /surveys", "GET /surveys/vendors"]);

const listQuery = z.object({ status: z.enum(SURVEY_STATUSES).optional(), vendorId: z.string().trim().regex(/^VND-\d{6}$/).optional() });

/**
 * /api/v1/surveys — P3B-4 site surveys (Mandate EMP-006). Field staff record a vendor's site; somebody else accepts it.
 * Who sees what is decided in services/survey.ts.
 */
export function surveyRoutes(cfg: Config) {
  const r = Router();
  r.use(requirePermission("surveys.read"));
  const detail = async (req: Parameters<typeof loadSurvey>[0], id: string) => surveyDetail(await loadSurvey(req, id), req.user!);

  r.get("/", async (req, res) => {
    const q = parseQuery(listQuery, req);
    const rows = await SiteSurvey.find(allOf(surveyScope(req.user!, cityScopeOf(req)), q.status ? { status: q.status } : {}, q.vendorId ? { vendorId: q.vendorId } : {}))
      .sort({ updatedAt: -1 })
      .limit(1000)
      .lean<SiteSurveyDoc[]>();
    res.json({ data: await surveyViews(rows) });
  });

  /** Vendors to survey: in the person's cities, by name or ID. */
  r.get("/vendors", requirePermission("surveys.work"), async (req, res) => {
    const q = parseQuery(z.object({ q: z.string().trim().max(80).default("") }), req);
    res.json({ data: await surveyVendors(cityScopeOf(req), q.q) });
  });

  r.post("/", requirePermission("surveys.work"), validateBody(surveyCreateInput), async (req, res) => {
    const id = await createSurvey(req, req.body as SurveyCreateInput);
    res.status(201).json({ data: await detail(req, id) });
  });

  r.get("/:id", async (req, res) => {
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.patch("/:id", requirePermission("surveys.work"), validateBody(surveyUpdateInput), async (req, res) => {
    await updateSurvey(req, await loadSurvey(req, String(req.params.id)), req.body as SurveyUpdateInput);
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.put("/:id/gps", requirePermission("surveys.work"), validateBody(surveyGpsInput), async (req, res) => {
    await saveSurveyGps(req, await loadSurvey(req, String(req.params.id)), req.body as SurveyGpsInput);
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.post("/:id/photos", requirePermission("surveys.work"), upload.array("photos", MAX_SURVEY_PHOTOS), async (req, res) => {
    const kind = surveyPhotoKindInput.safeParse({ kind: req.body?.kind ? String(req.body.kind) : null });
    if (!kind.success) throw badRequest("Pick day, night, near or far", { fieldErrors: { kind: ["Pick day, night, near or far"] } });
    const capturedAt = req.body?.capturedAt ? new Date(String(req.body.capturedAt)) : null;
    const s = await loadSurvey(req, String(req.params.id));
    await addSurveyPhotos(req, cfg, s, (req.files as Express.Multer.File[] | undefined) ?? [], kind.data.kind, capturedAt && !isNaN(capturedAt.getTime()) ? capturedAt : null);
    res.status(201).json({ data: await detail(req, s._id) });
  });

  r.delete("/:id/photos/:fileId", requirePermission("surveys.work"), async (req, res) => {
    await removeSurveyPhoto(req, await loadSurvey(req, String(req.params.id)), String(req.params.fileId));
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  /** A survey's photo, for whoever can see the survey. */
  r.get("/:id/photos/:fileId", async (req, res) => {
    const s = await loadSurvey(req, String(req.params.id));
    const fileId = String(req.params.fileId);
    if (!s.photos.some((p) => p.fileId === fileId)) throw notFound("Photo not found");
    const f = await StoredFile.findById(fileId).lean();
    if (!f) throw notFound("Photo not found");
    res.setHeader("Content-Type", f.mime);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(await readUpload(cfg, f));
  });

  r.post("/:id/submit", requirePermission("surveys.work"), async (req, res) => {
    await submitSurvey(req, await loadSurvey(req, String(req.params.id)));
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.post("/:id/cancel", requirePermission("surveys.work"), validateBody(surveyCancelInput), async (req, res) => {
    await cancelSurvey(req, await loadSurvey(req, String(req.params.id)), (req.body as { reason: string }).reason);
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.post("/:id/decision", requirePermission("surveys.review"), validateBody(surveyDecisionInput), async (req, res) => {
    await decideSurvey(req, await loadSurvey(req, String(req.params.id)), req.body as SurveyDecisionInput);
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  return r;
}
