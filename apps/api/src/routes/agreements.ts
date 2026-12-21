import { Router, type Request } from "express";
import { z } from "zod";
import {
  agreementAcceptInput,
  agreementEndInput,
  agreementIssueInput,
  agreementTemplateDecisionInput,
  agreementTemplateInput,
  vendorActivationInput,
  type AgreementAcceptInput,
  type AgreementIssueInput,
  type AgreementTemplateDecisionInput,
  type AgreementTemplateInput,
  type VendorActivationInput,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { forbidden } from "../lib/errors.js";
import { requirePermission, requireVendorRole } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { currentVendor } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { allOf, byVendor, cityScopeOf } from "../services/city-scope.js";
import {
  acceptAgreement, activationView, addTemplate, agreementPdf, agreementView, decideTemplate, endAgreement, issueAgreement, listAgreements, listTemplates, setActivation,
} from "../services/agreements.js";

allowCityRoutes(["GET /agreements", "POST /agreements", "GET /agreements/templates"]);

const isVendor = (req: Request) => req.user!.role === "vendor";
const own = async (req: Request) => (isVendor(req) ? (await currentVendor(req))._id : undefined);
const staffOnly = (req: Request) => { if (isVendor(req)) throw forbidden(); };

/** /api/v1/agreements — Module 06. Vendors see and accept their own; staff write the text, issue and end. */
export function agreementRoutes() {
  const r = Router();
  r.use(requirePermission("agreements.read"));

  r.get("/templates", async (req, res) => {
    staffOnly(req);
    res.json({ data: await listTemplates() });
  });
  r.post("/templates", requirePermission("agreements.manage"), validateBody(agreementTemplateInput), async (req, res) => {
    await addTemplate(req, req.body as AgreementTemplateInput);
    res.status(201).json({ data: await listTemplates() });
  });
  r.post("/templates/:id/decision", requirePermission("agreements.manage"), validateBody(agreementTemplateDecisionInput), async (req, res) => {
    await decideTemplate(req, String(req.params.id), req.body as AgreementTemplateDecisionInput);
    res.json({ data: await listTemplates() });
  });

  r.get("/", async (req, res) => {
    const q = parseQuery(z.object({ vendorId: z.string().trim().max(40).optional(), cityId: z.string().trim().max(40).optional() }), req);
    const vendorId = await own(req);
    const filter = vendorId ? { vendorId } : allOf(q.vendorId ? { vendorId: q.vendorId } : {}, await byVendor(cityScopeOf(req)));
    res.json({ data: await listAgreements(filter, !vendorId) });
  });
  r.post("/", requirePermission("agreements.manage"), validateBody(agreementIssueInput), async (req, res) => {
    const id = await issueAgreement(req, req.body as AgreementIssueInput);
    res.status(201).json({ data: await agreementView(id) });
  });

  r.get("/:id", async (req, res) => {
    const a = await agreementView(String(req.params.id), await own(req));
    if (req.query.format === "pdf") {
      await audit(req, { action: "agreement.export.pdf", entity: "agreement", entityId: a.agreementId });
      res.setHeader("Content-Disposition", `inline; filename="${a.agreementId}.pdf"`);
      return res.type("application/pdf").send(await agreementPdf(a));
    }
    res.json({ data: a });
  });
  /** Only the vendor's owner can bind the company. */
  r.post("/:id/accept", requirePermission("agreements.accept"), requireVendorRole("owner"), validateBody(agreementAcceptInput), async (req, res) => {
    const vendorId = (await currentVendor(req))._id;
    await acceptAgreement(req, String(req.params.id), vendorId, req.body as AgreementAcceptInput);
    res.json({ data: await agreementView(String(req.params.id), vendorId) });
  });
  r.post("/:id/terminate", requirePermission("agreements.manage"), validateBody(agreementEndInput), async (req, res) => {
    await endAgreement(req, String(req.params.id), (req.body as { reason: string }).reason);
    res.json({ data: await agreementView(String(req.params.id)) });
  });
  return r;
}

/** /api/v1/vendor-activation — Registered, Verified and Active are separate (UAT-VO-03, UAT-AV-01/02). */
export function vendorActivationRoutes() {
  const r = Router();
  r.get("/me", requirePermission("vendor.profile"), async (req, res) => {
    res.json({ data: await activationView((await currentVendor(req))._id, false) });
  });
  r.get("/:vendorId", requirePermission("vendors.read"), async (req, res) => {
    res.json({ data: await activationView(String(req.params.vendorId), true) });
  });
  r.post("/:vendorId", requirePermission("vendors.activate"), validateBody(vendorActivationInput), async (req, res) => {
    await setActivation(req, String(req.params.vendorId), req.body as VendorActivationInput);
    res.json({ data: await activationView(String(req.params.vendorId), true) });
  });
  return r;
}
