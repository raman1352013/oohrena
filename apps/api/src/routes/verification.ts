import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  MAX_PROOF_BYTES,
  allClearDecisionInput,
  allClearInitInput,
  allClearSubmitMetaInput,
  campaignVerificationConfigInput,
  clientProofAcceptanceInput,
  correctiveWorkOrderInput,
  exceptionCreateInput,
  finalVerificationInput,
  fromDay,
  l1ChecklistSaveInput,
  l1ProofUploadMetaInput,
  monitoringDecisionInput,
  monitoringSubmitMetaInput,
  proofReportGenerateInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { badRequest } from "../lib/errors.js";
import { requirePermission, requireVendorRole } from "../middleware/auth.js";
import { currentVendor } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { WorkOrder } from "../models/booking.js";
import { AllClearSubmission, MonitoringInspection } from "../models/verification.js";
import { logReportExport } from "../services/reports.js";
import {
  checkOverdueAllClears,
  createVerificationException,
  decideAllClear,
  decideMonitoringInspection,
  finalizeCampaignVerification,
  generateProofReportVersion,
  getCampaignVerificationSummary,
  getProofReportById,
  initAllClear,
  listProofReports,
  listVerificationCampaigns,
  recordClientProofAcceptance,
  renderProofReportPdf,
  saveL1Checklist,
  spawnCorrectiveWorkOrder,
  submitAllClear,
  submitMonitoringInspection,
  updateCampaignVerificationConfig,
  uploadL1Proof,
} from "../services/verification.js";

const proofUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PROOF_BYTES, files: 1, fields: 25 },
});

/**
 * Phase 3 — Three-Layer Verification (L1 / L2 / L3), Exceptions & Corrective WOs,
 * and Versioned Digital Proof Report + Client Digital Acceptance.
 */
export function verificationRoutes(cfg: Config) {
  const r = Router();

  /* ---------- Campaign Three-Layer Verification Summary ---------- */
  r.get(
    "/verification/campaigns",
    requirePermission("verification.read"),
    async (req, res) => {
      const data = await listVerificationCampaigns(cfg, req);
      res.json({ data });
    },
  );

  r.get(
    "/verification/campaigns/:campaignId",
    requirePermission("verification.read"),
    async (req, res) => {
      const data = await getCampaignVerificationSummary(cfg, req, String(req.params.campaignId));
      res.json({ data });
    },
  );

  /* ---------- Layer 1: Installation Proof (dedup + GPS + freshness) & Checklist ---------- */
  r.post(
    "/verification/work-orders/:workOrderId/l1/proofs",
    requirePermission("verification.l1.submit"),
    requireVendorRole("owner", "manager", "field"),
    proofUpload.single("file"),
    async (req, res) => {
      const meta = l1ProofUploadMetaInput.safeParse(req.body ?? {});
      if (!meta.success) throw badRequest("Please check the Layer 1 proof details", meta.error.flatten());
      const data = await uploadL1Proof(cfg, req, String(req.params.workOrderId), req.file, meta.data);
      res.status(201).json({ data });
    },
  );

  r.post(
    "/verification/l1/checklist",
    requirePermission("verification.l1.submit"),
    requireVendorRole("owner", "manager", "field"),
    validateBody(l1ChecklistSaveInput),
    async (req, res) => {
      const data = await saveL1Checklist(req, req.body);
      res.json({ data });
    },
  );

  /* ---------- Layer 2: Media Owner / Authorized Vendor All Clear ---------- */
  r.post(
    "/admin/verification/l2/init",
    requirePermission("verification.decide"),
    validateBody(allClearInitInput),
    async (req, res) => {
      const data = await initAllClear(req, req.body);
      res.status(201).json({ data });
    },
  );

  r.post(
    "/verification/l2/all-clear",
    requirePermission("verification.l2.submit"),
    requireVendorRole("owner", "manager", "field"),
    proofUpload.single("file"),
    async (req, res) => {
      const meta = allClearSubmitMetaInput.safeParse(req.body ?? {});
      if (!meta.success) throw badRequest("Please check the All Clear details", meta.error.flatten());
      const data = await submitAllClear(cfg, req, req.file, meta.data);
      res.status(201).json({ data });
    },
  );

  r.post(
    "/admin/verification/l2/:id/decision",
    requirePermission("verification.decide"),
    validateBody(allClearDecisionInput),
    async (req, res) => {
      const data = await decideAllClear(cfg, req, String(req.params.id), req.body);
      res.json({ data });
    },
  );

  r.post(
    "/admin/verification/l2/check-overdue",
    requirePermission("verification.decide"),
    async (_req, res) => {
      const data = await checkOverdueAllClears();
      res.json({ data });
    },
  );

  /* ---------- Layer 3: Independent Monitoring (Conflict-of-Interest Guard) ---------- */
  r.post(
    "/verification/l3/monitoring",
    requirePermission("verification.l3.submit"),
    requireVendorRole("owner", "manager", "field"),
    proofUpload.single("file"),
    async (req, res) => {
      const meta = monitoringSubmitMetaInput.safeParse(req.body ?? {});
      if (!meta.success) throw badRequest("Please check the monitoring inspection details", meta.error.flatten());
      const data = await submitMonitoringInspection(cfg, req, req.file, meta.data);
      res.status(201).json({ data });
    },
  );

  r.post(
    "/admin/verification/l3/:id/decision",
    requirePermission("verification.decide"),
    validateBody(monitoringDecisionInput),
    async (req, res) => {
      const data = await decideMonitoringInspection(cfg, req, String(req.params.id), req.body);
      res.json({ data });
    },
  );

  /* ---------- Campaign Verification Config & Final Verification Gate ---------- */
  r.patch(
    "/admin/verification/campaigns/:campaignId/config",
    requirePermission("verification.final_approve"),
    validateBody(campaignVerificationConfigInput),
    async (req, res) => {
      const data = await updateCampaignVerificationConfig(req, String(req.params.campaignId), req.body);
      res.json({ data });
    },
  );

  r.post(
    "/admin/verification/campaigns/:campaignId/final-verify",
    requirePermission("verification.final_approve"),
    validateBody(finalVerificationInput),
    async (req, res) => {
      const data = await finalizeCampaignVerification(cfg, req, String(req.params.campaignId), req.body);
      res.json({ data });
    },
  );

  /* ---------- Verification Exceptions & Corrective Work Orders ---------- */
  r.post(
    "/admin/verification/campaigns/:campaignId/exceptions",
    requirePermission("issues.manage"),
    validateBody(exceptionCreateInput),
    async (req, res) => {
      const i = await createVerificationException(req, String(req.params.campaignId), req.body);
      res.status(201).json({
        data: {
          ...i,
          issueId: i._id,
          _id: undefined,
          dueDate: i.dueDate ? fromDay(i.dueDate.getTime()) : null,
        },
      });
    },
  );

  r.post(
    "/admin/issues/:id/corrective-work-order",
    requirePermission("workorders.create"),
    validateBody(correctiveWorkOrderInput),
    async (req, res) => {
      const data = await spawnCorrectiveWorkOrder(req, String(req.params.id), req.body);
      res.status(201).json({ data });
    },
  );

  /* ---------- Versioned Digital Proof Report & Client Digital Acceptance ---------- */
  r.post(
    "/admin/campaigns/:campaignId/proof-reports",
    requirePermission("proof_reports.generate"),
    validateBody(proofReportGenerateInput),
    async (req, res) => {
      const data = await generateProofReportVersion(cfg, req, String(req.params.campaignId), req.body);
      res.status(201).json({ data });
    },
  );

  r.get(
    "/campaigns/:campaignId/proof-reports",
    requirePermission("proof_reports.read"),
    async (req, res) => {
      const data = await listProofReports(cfg, req, String(req.params.campaignId));
      res.json({ data });
    },
  );

  r.get(
    "/proof-reports/:reportId",
    requirePermission("proof_reports.read"),
    async (req, res) => {
      const q = parseQuery(z.object({ format: z.enum(["json", "pdf"]).default("json") }), req);
      const report = await getProofReportById(cfg, req, String(req.params.reportId));
      if (q.format === "pdf") {
        await logReportExport(
          req,
          "digital_proof_report",
          { reportId: report.reportId, campaignId: report.campaignId, version: report.version, completeness: report.completeness },
          "pdf",
        );
        const pdf = await renderProofReportPdf(report);
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="proof-report-${report.campaignId}-v${report.version}.pdf"`,
        );
        return res.type("application/pdf").send(pdf);
      }
      res.json({ data: report });
    },
  );

  r.post(
    "/proof-reports/:reportId/acceptance",
    requirePermission("proof_reports.accept"),
    validateBody(clientProofAcceptanceInput),
    async (req, res) => {
      const data = await recordClientProofAcceptance(cfg, req, String(req.params.reportId), req.body);
      res.json({ data });
    },
  );

  return r;
}

/**
 * Mounted inside routes/vendors.ts under /vendors/me/verification (before /me catch-all).
 * Returns the authenticated partner's verification tasks across L1, L2 All Clear, and L3 Monitoring.
 */
export function vendorVerificationRoutes() {
  const r = Router();

  r.get("/tasks", requireVendorRole("owner", "manager", "field"), async (req, res) => {
    const v = await currentVendor(req);
    const [allClears, monitorings, workOrders] = await Promise.all([
      AllClearSubmission.find({
        $or: [{ ownerVendorId: v._id }, { assignedVendorId: v._id }],
      })
        .sort({ dueDate: 1 })
        .limit(100)
        .lean(),
      MonitoringInspection.find({ monitoringVendorId: v._id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      WorkOrder.find({
        vendorId: v._id,
        status: { $ne: "cancelled" },
        workOrderType: { $in: ["installation", "owner_all_clear", "independent_monitoring", "corrective_action", "media_booking"] },
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ]);

    res.json({
      data: {
        allClears: allClears.map((a) => ({
          allClearId: a._id,
          campaignId: a.campaignId,
          bookingId: a.bookingId,
          inventoryId: a.inventoryId,
          status: a.status,
          dueDate: fromDay(a.dueDate.getTime()),
          remindersSent: a.remindersSent ?? 0,
          rejectReason: a.rejectReason ?? null,
          overdueExceptionId: a.overdueExceptionId ?? null,
        })),
        monitorings: monitorings.map((m) => ({
          monitoringId: m._id,
          campaignId: m.campaignId,
          bookingId: m.bookingId,
          inventoryId: m.inventoryId,
          status: m.status,
          visibilityRating: m.visibilityRating,
          findings: m.findings ?? null,
          rejectReason: m.rejectReason ?? null,
        })),
        workOrders: workOrders.map((w) => ({
          workOrderId: w._id,
          bookingId: w.bookingId,
          campaignId: w.campaignId ?? null,
          workOrderType: w.workOrderType ?? "installation",
          status: w.status,
          instructions: w.instructions,
          items: w.items.map((it) => ({
            inventoryId: it.inventoryId,
            title: it.title,
            from: fromDay(it.from.getTime()),
            to: fromDay(it.to.getTime()),
          })),
        })),
      },
    });
  });

  return r;
}
