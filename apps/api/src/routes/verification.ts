import { Router } from "express";
import { correctiveInput, finalVerificationInput, issueTriageInput, isStaffRole, verificationConfigInput, type CorrectiveInput, type FinalVerificationInput, type IssueTriageInput } from "@oohrena/shared";
import { requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { campaignVerification, finalVerify, issueCorrective, loadCampaignFor, setVerificationConfig, triageIssue } from "../services/verification.js";

/** F-1: exceptions + corrective work (/admin/issues/:id/…) and campaign final verification (/campaigns/:id/verification). */
export function verificationRoutes() {
  const r = Router();

  /** Per-site Layer 1/2/3 status and blockers. A client gets only their own campaign and client-safe exception text. */
  r.get("/campaigns/:id/verification", requirePermission("campaigns.verification.read"), async (req, res) => {
    const c = await loadCampaignFor(req, String(req.params.id));
    res.json({ data: await campaignVerification(c._id, isStaffRole(req.user!.role) ? "staff" : "client") });
  });

  r.post("/admin/campaigns/:id/verification-config", requirePermission("campaigns.verify"), validateBody(verificationConfigInput), async (req, res) => {
    res.json({ data: await setVerificationConfig(req, String(req.params.id), req.body as { layer3Required: boolean; reason: string }) });
  });

  r.post("/admin/campaigns/:id/final-verification", requirePermission("campaigns.verify"), validateBody(finalVerificationInput), async (req, res) => {
    res.json({ data: await finalVerify(req, String(req.params.id), req.body as FinalVerificationInput) });
  });

  r.post("/admin/issues/:id/triage", requirePermission("issues.manage"), validateBody(issueTriageInput), async (req, res) => {
    res.json({ data: await triageIssue(req, String(req.params.id), req.body as IssueTriageInput) });
  });

  r.post("/admin/issues/:id/corrective", requirePermission("issues.manage"), validateBody(correctiveInput), async (req, res) => {
    res.status(201).json({ data: await issueCorrective(req, String(req.params.id), req.body as CorrectiveInput) });
  });

  return r;
}
