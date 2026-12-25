import { Router } from "express";
import { z } from "zod";
import {
  DOC_MIME, KYC_DOC_TYPES, MAX_DOC_BYTES, MAX_VISIT_PHOTOS, appointmentCancelInput, appointmentInput, appointmentMoveInput, appointmentQuery, followUpDoneInput, followUpInput, inquiryFromLeadInput, registerVendorFromLeadInput,
  salesAssignInput, salesConsentInput, salesLeadCreateInput, salesLeadQuery, salesLeadUpdateInput, salesLostInput, salesNoteInput, salesReopenInput, salesReportQuery, salesStageInput, todayIST, visitInput,
  type AppointmentInput, type InquiryFromLeadInput, type RegisterVendorFromLeadInput, type SalesConsentInput, type SalesLeadCreateInput, type SalesLeadUpdateInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { istDay } from "../lib/names.js";
import { sendFile } from "../lib/send-file.js";
import { saveUpload } from "../lib/storage.js";
import { requirePermission } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { fileUpload, upload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Appointment, SalesLead, type AppointmentDoc, type SalesLeadDoc } from "../models/crm.js";
import { StoredFile } from "../models/files.js";
import { Vendor } from "../models/foundation.js";
import { VendorDocument } from "../models/vendor-kyc.js";
import { allOf, cityScopeOf } from "../services/city-scope.js";
import {
  addFollowUp, appointmentViews, bookAppointment, cancelAppointment, changeLead, closeLead, createSalesLead, finishFollowUp, giveLead, inquiryFromLead, inviteVendorAgain, loadAppointment, loadSalesLead, moveAppointment, moveStage,
  MAX_VISIT_PHOTO_BYTES, recordConsent, recordVisit, registerVendorFromLead, reopenLead, salesDetail, salesReport, salesScope, salesStages, salesViews, updateSalesLead,
} from "../services/crm.js";
import { teamBelow } from "../services/employees.js";

const visitPhotos = fileUpload({ fileSize: MAX_VISIT_PHOTO_BYTES, files: MAX_VISIT_PHOTOS, fields: 20 });

allowCityRoutes(["GET /crm/stages", "GET /crm/leads", "POST /crm/leads", "GET /crm/appointments", "GET /crm/report"]);

/** Priority 2, sales and marketing CRM — /api/v1/crm. */
export function crmRoutes(cfg: Config) {
  const r = Router();
  r.use(requirePermission("crm.read"));
  const work = requirePermission("crm.work");
  const id = (req: { params: Record<string, unknown> }) => String(req.params.id);

  r.get("/stages", async (_req, res) => {
    res.json({ data: await salesStages() });
  });

  /* ---------- Leads ---------- */
  r.get("/leads", async (req, res) => {
    const q = parseQuery(salesLeadQuery, req);
    const u = req.user!;
    const scope = salesScope(u, cityScopeOf(req), await teamBelow(u.userId));
    const now = new Date();
    const due = q.due === "late" ? { status: "open", nextFollowUpAt: { $lt: now } } : q.due === "today" ? { status: "open", nextFollowUpAt: { $lt: istDay(todayIST()).$lt, $ne: null } } : {};
    const where = allOf(scope, q.view === "mine" ? { ownerId: u.userId } : {}, q.status ? { status: q.status } : {}, q.kind ? { kind: q.kind } : {}, due);
    const rows = await SalesLead.find(where).sort({ createdAt: -1 }).limit(2000).lean<SalesLeadDoc[]>();
    res.json({ data: await salesViews(rows) });
  });

  r.post("/leads", work, validateBody(salesLeadCreateInput), async (req, res) => {
    const l = await createSalesLead(req, req.body as SalesLeadCreateInput);
    res.status(201).json({ data: await salesDetail(l, req.user!) });
  });

  r.get("/leads/:id", async (req, res) => {
    res.json({ data: await salesDetail(await loadSalesLead(req, id(req)), req.user!) });
  });

  r.patch("/leads/:id", work, validateBody(salesLeadUpdateInput), async (req, res) => {
    const l = await updateSalesLead(req, await loadSalesLead(req, id(req), true), req.body as SalesLeadUpdateInput);
    res.json({ data: await salesDetail(l, req.user!) });
  });

  r.post("/leads/:id/stage", work, validateBody(salesStageInput), async (req, res) => {
    const { stage, note } = req.body as { stage: string; note?: string };
    res.json({ data: await salesDetail(await moveStage(req, await loadSalesLead(req, id(req), true), stage, note), req.user!) });
  });
  r.post("/leads/:id/assign", requirePermission("crm.assign"), validateBody(salesAssignInput), async (req, res) => {
    const { ownerId, reason } = req.body as { ownerId: string; reason: string };
    res.json({ data: await salesDetail(await giveLead(req, await loadSalesLead(req, id(req), true), ownerId, reason), req.user!) });
  });
  r.post("/leads/:id/lost", work, validateBody(salesLostInput), async (req, res) => {
    res.json({ data: await salesDetail(await closeLead(req, await loadSalesLead(req, id(req), true), (req.body as { reason: string }).reason), req.user!) });
  });
  r.post("/leads/:id/reopen", work, validateBody(salesReopenInput), async (req, res) => {
    res.json({ data: await salesDetail(await reopenLead(req, await loadSalesLead(req, id(req), true), (req.body as { reason: string }).reason), req.user!) });
  });
  r.post("/leads/:id/notes", work, validateBody(salesNoteInput), async (req, res) => {
    const l = await loadSalesLead(req, id(req), true);
    res.status(201).json({ data: await salesDetail(await changeLead(req, l, {}, "Note", (req.body as { text: string }).text), req.user!) });
  });

  /* ---------- Follow-ups ---------- */
  r.post("/leads/:id/follow-ups", work, validateBody(followUpInput), async (req, res) => {
    const l = await addFollowUp(req, await loadSalesLead(req, id(req), true), req.body as { dueAt: string; note: string });
    res.status(201).json({ data: await salesDetail(l, req.user!) });
  });
  r.post("/leads/:id/follow-ups/:followUpId/done", work, validateBody(followUpDoneInput), async (req, res) => {
    const { outcome, next } = req.body as z.infer<typeof followUpDoneInput>;
    const l = await finishFollowUp(req, await loadSalesLead(req, id(req), true), String(req.params.followUpId), outcome, next);
    res.json({ data: await salesDetail(l, req.user!) });
  });

  /* ---------- Consent and winning ---------- */
  r.post("/leads/:id/consent", work, validateBody(salesConsentInput), async (req, res) => {
    res.status(201).json({ data: await salesDetail(await recordConsent(req, await loadSalesLead(req, id(req), true), req.body as SalesConsentInput), req.user!) });
  });
  r.post("/leads/:id/register-vendor", work, validateBody(registerVendorFromLeadInput), async (req, res) => {
    const out = await registerVendorFromLead(req, cfg, await loadSalesLead(req, id(req), true), req.body as RegisterVendorFromLeadInput);
    res.status(201).json({ data: { ...out, lead: await salesDetail(await loadSalesLead(req, id(req)), req.user!) } });
  });
  r.post("/leads/:id/invite", work, async (req, res) => {
    res.json({ data: await inviteVendorAgain(req, cfg, await loadSalesLead(req, id(req), true)) });
  });
  /** KYC papers collected in the field. They go to the same encrypted store and the same review; whoever uploads can't approve. */
  r.post("/leads/:id/kyc-documents", work, upload.single("file"), async (req, res) => {
    const l = await loadSalesLead(req, id(req), true);
    if (l.converted?.type !== "vendor") throw conflict("Register the vendor first");
    const v = await Vendor.findById(l.converted.id).select("kycStatus").lean();
    if (!v) throw notFound("Vendor not found");
    if (v.kycStatus === "approved") throw conflict("KYC is already approved");
    const type = z.enum(KYC_DOC_TYPES).safeParse(req.body?.type);
    if (!type.success) throw badRequest("Choose a document type", { fieldErrors: { type: ["Choose a document type"] } });
    if (!req.file) throw badRequest("Attach a file", { fieldErrors: { file: ["Attach a file"] } });
    const f = await saveUpload(cfg, req.file.buffer, { kind: "kyc_document", allowed: DOC_MIME, maxBytes: MAX_DOC_BYTES, encryptAtRest: true, ownerUserId: req.user!.userId, vendorId: v._id, originalName: req.file.originalname });
    await VendorDocument.create({ vendorId: v._id, type: type.data, fileId: f._id, uploadedBy: req.user!.userId });
    await audit(req, { action: "vendor.document.upload", entity: "vendor", entityId: v._id, after: { type: type.data, fileId: f._id, size: f.size, mime: f.mime, salesLeadId: l._id } });
    await changeLead(req, l, {}, `KYC document added: ${type.data.replace(/_/g, " ")}`, null);
    res.status(201).json({ data: { type: type.data, uploaded: [...new Set((await VendorDocument.find({ vendorId: v._id }).select("type").lean()).map((d) => d.type))] } });
  });
  r.post("/leads/:id/inquiry", work, validateBody(inquiryFromLeadInput), async (req, res) => {
    const leadId = await inquiryFromLead(req, await loadSalesLead(req, id(req), true), req.body as InquiryFromLeadInput);
    res.status(201).json({ data: { leadId, lead: await salesDetail(await loadSalesLead(req, id(req)), req.user!) } });
  });

  /* ---------- Appointments and visits ---------- */
  r.get("/appointments", async (req, res) => {
    const q = parseQuery(appointmentQuery, req);
    const u = req.user!;
    const scope = salesScope(u, cityScopeOf(req), await teamBelow(u.userId), "assigneeId");
    const today = istDay(todayIST()).$gte;
    const when = q.when === "upcoming" ? { status: "scheduled" } : q.when === "past" ? { $or: [{ status: { $ne: "scheduled" } }, { at: { $lt: today } }] } : {};
    const rows = await Appointment.find(allOf(scope, q.view === "mine" ? { assigneeId: u.userId } : {}, when)).sort({ at: q.when === "upcoming" ? 1 : -1 }).limit(1000).lean<AppointmentDoc[]>();
    res.json({ data: await appointmentViews(rows, u) });
  });
  r.post("/leads/:id/appointments", work, validateBody(appointmentInput), async (req, res) => {
    const l = await loadSalesLead(req, id(req), true);
    await bookAppointment(req, l, req.body as AppointmentInput);
    res.status(201).json({ data: await salesDetail(await loadSalesLead(req, l._id), req.user!) });
  });
  r.post("/appointments/:id/reschedule", work, validateBody(appointmentMoveInput), async (req, res) => {
    const { a, l } = await loadAppointment(req, id(req), true);
    const { at, reason } = req.body as { at: string; reason: string };
    res.json({ data: (await appointmentViews([await moveAppointment(req, a, l, at, reason)], req.user!))[0] });
  });
  r.post("/appointments/:id/cancel", work, validateBody(appointmentCancelInput), async (req, res) => {
    const { a, l } = await loadAppointment(req, id(req), true);
    await cancelAppointment(req, a, l, (req.body as { reason: string }).reason);
    res.json({ data: { ok: true } });
  });
  const visit = (body: unknown) => {
    const b = { ...(body as Record<string, unknown>) };
    for (const k of ["lat", "lng", "accuracyM"]) if (b[k] === "") delete b[k];
    const v = visitInput.safeParse(b);
    if (!v.success) throw badRequest("Please check the highlighted fields", v.error.flatten());
    return v.data;
  };
  r.post("/appointments/:id/visit", work, visitPhotos.array("photos", MAX_VISIT_PHOTOS), async (req, res) => {
    const { a, l } = await loadAppointment(req, id(req), true);
    await recordVisit(req, cfg, l, a, visit(req.body), (req.files as Express.Multer.File[] | undefined) ?? []);
    res.json({ data: { ok: true } });
  });
  r.post("/leads/:id/visits", work, visitPhotos.array("photos", MAX_VISIT_PHOTOS), async (req, res) => {
    const l = await loadSalesLead(req, id(req), true);
    await recordVisit(req, cfg, l, null, visit(req.body), (req.files as Express.Multer.File[] | undefined) ?? []);
    res.status(201).json({ data: await salesDetail(await loadSalesLead(req, l._id), req.user!) });
  });
  r.get("/appointments/:id/photos/:fileId", async (req, res) => {
    const { a } = await loadAppointment(req, id(req));
    const f = a.visit?.photos.includes(String(req.params.fileId)) ? await StoredFile.findById(String(req.params.fileId)).lean() : null;
    if (!f) throw notFound("File not found");
    await sendFile(cfg, req, res, f, { cache: "private, no-store" });
  });

  r.get("/report", requirePermission("crm.report"), async (req, res) => {
    res.json({ data: await salesReport(req.user!, cityScopeOf(req), parseQuery(salesReportQuery, req)) });
  });
  return r;
}
