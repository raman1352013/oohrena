import { Router } from "express";
import { correctiveInput, finalVerificationInput, issueTriageInput, isStaffRole, proofReportAcceptanceInput, verificationConfigInput, type CorrectiveInput, type FinalVerificationInput, type IssueTriageInput, type ProofReportAcceptanceInput } from "@oohrena/shared";
import { acceptProofReport, generateProofReport, listAllProofReports, listProofReports, proofReportPdf } from "../services/proof-report.js";
import { requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { campaignCloseInput, type CampaignCloseInput } from "@oohrena/shared";
import { campaignClosure, closeCampaign } from "../services/closure.js";
import { notFound } from "../lib/errors.js";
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

  /** D-10 closure checks and close (Admin; override with a reason). */
  r.get("/admin/campaigns/:id/closure", requirePermission("campaigns.verification.read"), async (req, res) => {
    if (req.user!.role === "client") throw notFound("Campaign not found");
    res.json({ data: await campaignClosure(String(req.params.id)) });
  });
  r.post("/admin/campaigns/:id/close", requirePermission("campaigns.verify"), validateBody(campaignCloseInput), async (req, res) => {
    res.json({ data: await closeCampaign(req, String(req.params.id), req.body as CampaignCloseInput) });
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

  /* ---------- F-2 Digital Proof Report: versions, audited PDF download, client acceptance ---------- */
  r.post("/admin/campaigns/:id/proof-reports", requirePermission("proofreports.generate"), async (req, res) => {
    res.status(201).json({ data: await generateProofReport(req, String(req.params.id)) });
  });

  r.get("/proof-reports", requirePermission("proofreports.read"), async (req, res) => {
    res.json({ data: await listAllProofReports(req) });
  });

  r.get("/campaigns/:id/proof-reports", requirePermission("proofreports.read"), async (req, res) => {
    res.json({ data: await listProofReports(req, String(req.params.id)) });
  });

  r.get("/proof-reports/:id/pdf", requirePermission("proofreports.read"), async (req, res) => {
    const { filename, pdf } = await proofReportPdf(req, String(req.params.id));
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.type("application/pdf").send(pdf);
  });

  r.post("/proof-reports/:id/acceptance", requirePermission("proofreports.accept"), validateBody(proofReportAcceptanceInput), async (req, res) => {
    res.json({ data: await acceptProofReport(req, String(req.params.id), req.body as ProofReportAcceptanceInput) });
  });

  return r;
}
