import { Router } from "express";
import { z } from "zod";
import { CAMPAIGN_OUTCOMES, CAMPAIGN_STAGES, can, campaignPlanInput, campaignPrintingInput, type CampaignPlanInput, type CampaignPrintingInput } from "@oohrena/shared";
import { forbidden } from "../lib/errors.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { campaignStagesView, listCampaignStages, recordPrinting, savePlan } from "../services/campaign-stages.js";
import { cityScopeOf } from "../services/city-scope.js";

allowCityRoutes(["GET /campaign-stages"]);

const listQuery = z.object({
  stage: z.enum(CAMPAIGN_STAGES).optional(),
  outcome: z.enum(CAMPAIGN_OUTCOMES).optional(),
  cityId: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/** /api/v1/campaign-stages — Module 10, one Campaign ID and its stages from the inquiry to completion. */
export function campaignStageRoutes() {
  const r = Router();

  r.get("/", requirePermission("campaigns.monitor"), async (req, res) => {
    const { cityId: _city, ...q } = parseQuery(listQuery, req);
    res.json({ data: await listCampaignStages({ ...q, scope: cityScopeOf(req) }) });
  });

  /** Campaign ID or Lead ID. A client sees the stages of their own campaigns, without names and notes. */
  r.get("/:id", requireAuth, async (req, res) => {
    const u = req.user!;
    const staff = can(u.role, "campaigns.monitor");
    if (!staff && u.role !== "client") throw forbidden();
    res.json({ data: await campaignStagesView(String(req.params.id), staff ? undefined : (u.orgId ?? null)) });
  });

  r.put("/:id/plan", requirePermission("quotes.manage"), validateBody(campaignPlanInput), async (req, res) => {
    await savePlan(req, String(req.params.id), (req.body as CampaignPlanInput).text);
    res.json({ data: await campaignStagesView(String(req.params.id)) });
  });

  r.post("/:id/printing", requirePermission("quotes.manage"), validateBody(campaignPrintingInput), async (req, res) => {
    await recordPrinting(req, String(req.params.id), (req.body as CampaignPrintingInput).note);
    res.json({ data: await campaignStagesView(String(req.params.id)) });
  });

  return r;
}
