import { Router, type Request } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  DOC_MIME,
  MAX_DOC_BYTES,
  PARTNER_APP_EDITABLE,
  PARTNER_CATEGORIES,
  PARTNER_CHECKS,
  PARTNER_DOC_TYPES,
  PARTNER_APP_STATUSES,
  canPartnerAppTransition,
  partnerApplicationCreateInput,
  partnerApplicationGaps,
  partnerApplicationUpdateInput,
  partnerCheckInput,
  partnerDecisionInput,
  type PartnerAppStatus,
  type PartnerApplicationItem,
  type PartnerApplicationUpdateInput,
  type PartnerCategory,
  type PartnerCheckInput,
  type PartnerDecisionInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { saveUpload } from "../lib/storage.js";
import { requirePermission, requireVendorRole } from "../middleware/auth.js";
import { currentVendor, upload } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { Vendor } from "../models/foundation.js";
import { OfficialPartnerApplication } from "../models/official-partner.js";
import { allOf, byVendor, cityScopeOf } from "../services/city-scope.js";
import { assertNotOwn } from "../services/own-work.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = any;

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

function shape(d: Doc, extra: { vendorName?: string; vendorKycStatus?: string } = {}): PartnerApplicationItem {
  const check = (c: Doc) => ({ result: c?.result ?? "pending", by: c?.by ?? null, at: iso(c?.at), note: c?.note ?? null });
  return {
    applicationId: d._id,
    vendorId: d.vendorId,
    ...(extra.vendorName ? { vendorName: extra.vendorName } : {}),
    ...(extra.vendorKycStatus ? { vendorKycStatus: extra.vendorKycStatus } : {}),
    category: d.category,
    status: d.status,
    capability: d.capability ?? null,
    rateCard: d.rateCard ?? [],
    rateCardVersion: d.rateCardVersion ?? 0,
    documents: (d.documents ?? []).map((x: Doc) => ({ docId: x.docId, type: x.type, fileId: x.fileId, uploadedAt: iso(x.uploadedAt)! })),
    checks: { kyc: check(d.checks?.kyc), capability: check(d.checks?.capability), rateCard: check(d.checks?.rateCard) },
    history: (d.history ?? []).map((h: Doc) => ({ from: h.from ?? null, to: h.to, by: h.by, at: iso(h.at)!, reason: h.reason ?? null })),
    submittedAt: iso(d.submittedAt),
    activatedAt: iso(d.activatedAt),
    createdAt: iso(d.createdAt)!,
  };
}

const CLOSED: readonly PartnerAppStatus[] = ["rejected", "deactivated"];

/**
 * Compare-and-set status change: only succeeds if the application is still in `from`.
 * Returns the updated document or throws 409 when someone else changed it first.
 */
async function moveStatus(
  req: Request,
  app: Doc,
  to: PartnerAppStatus,
  reason: string | null,
  set: Record<string, unknown> = {},
) {
  const from = app.status as PartnerAppStatus;
  if (!canPartnerAppTransition(from, to)) {
    throw new AppError(409, "INVALID_TRANSITION", `Can't move an application from ${from} to ${to}`);
  }
  const now = new Date();
  const updated = await OfficialPartnerApplication.findOneAndUpdate(
    { _id: app._id, status: from as never },
    {
      $set: { status: to, open: !CLOSED.includes(to), ...set },
      $push: { history: { from, to, by: req.user!.userId, at: now, reason } },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw conflict("The application changed. Refresh and try again.");
  await audit(req, {
    action: `partner_application.${to}`,
    entity: "partner_application",
    entityId: app._id,
    before: { status: from },
    after: { status: to, category: app.category, vendorId: app.vendorId, ...set },
    ...(reason ? { reason } : {}),
  });
  return updated;
}

/** Vendor side: /api/v1/official-partners/me/... Each vendor sees only its own applications (others → 404). */
export function officialPartnerVendorRoutes(cfg: Config) {
  const r = Router();

  async function ownApp(req: Request) {
    const v = await currentVendor(req);
    const app = await OfficialPartnerApplication.findOne({ _id: String(req.params.id), vendorId: v._id }).lean();
    if (!app) throw notFound("Application not found");
    return { v, app };
  }

  r.get("/me/applications", requirePermission("partners.read"), async (req, res) => {
    const v = await currentVendor(req);
    const rows = await OfficialPartnerApplication.find({ vendorId: v._id }).sort({ createdAt: -1 }).lean();
    res.json({ data: rows.map((d) => shape(d, { vendorKycStatus: v.kycStatus })) });
  });

  r.get("/me/applications/:id", requirePermission("partners.read"), async (req, res) => {
    const { v, app } = await ownApp(req);
    res.json({ data: shape(app, { vendorKycStatus: v.kycStatus }) });
  });

  /** Start an application for one category. One open application per category. */
  r.post(
    "/me/applications",
    requirePermission("partners.apply"),
    requireVendorRole("owner", "manager"),
    validateBody(partnerApplicationCreateInput),
    async (req, res) => {
      const v = await currentVendor(req);
      const category = (req.body as { category: PartnerCategory }).category;
      if (await OfficialPartnerApplication.exists({ vendorId: v._id, category: category as never, open: true })) {
        throw conflict("You already have an open application for this category");
      }
      const applicationId = await nextId("OPA");
      const now = new Date();
      let doc;
      try {
        doc = await OfficialPartnerApplication.create({
          _id: applicationId,
          vendorId: v._id,
          category,
          status: "draft",
          createdBy: req.user!.userId,
          history: [{ from: null, to: "draft", by: req.user!.userId, at: now, reason: null }],
        });
      } catch (e) {
        if ((e as { code?: number }).code === 11000) throw conflict("You already have an open application for this category");
        throw e;
      }
      await audit(req, { action: "partner_application.create", entity: "partner_application", entityId: applicationId, after: { vendorId: v._id, category } });
      res.status(201).json({ data: shape(doc.toObject(), { vendorKycStatus: v.kycStatus }) });
    },
  );

  /** Save capability and/or rate card while the application is Draft or Documents required. */
  r.patch(
    "/me/applications/:id",
    requirePermission("partners.apply"),
    requireVendorRole("owner", "manager"),
    validateBody(partnerApplicationUpdateInput),
    async (req, res) => {
      const { v, app } = await ownApp(req);
      if (!PARTNER_APP_EDITABLE.includes(app.status as PartnerAppStatus)) {
        throw new AppError(409, "INVALID_TRANSITION", "This application can't be edited now");
      }
      const input = req.body as PartnerApplicationUpdateInput;
      if (input.capability && input.capability.category !== app.category) {
        throw badRequest("Capability details are for a different category", { fieldErrors: { capability: ["Wrong category"] } });
      }
      const set: Record<string, unknown> = {};
      if (input.capability) {
        set.capability = input.capability;
        set["checks.capability"] = { result: "pending", by: null, at: null, note: null };
      }
      if (input.rateCard) {
        set.rateCard = input.rateCard;
        set.rateCardVersion = (app.rateCardVersion ?? 0) + 1;
        set["checks.rateCard"] = { result: "pending", by: null, at: null, note: null };
      }
      const updated = await OfficialPartnerApplication.findOneAndUpdate(
        { _id: app._id, status: app.status as never },
        { $set: set },
        { returnDocument: "after" },
      ).lean();
      if (!updated) throw conflict("The application changed. Refresh and try again.");
      await audit(req, {
        action: "partner_application.update",
        entity: "partner_application",
        entityId: app._id,
        before: { capability: app.capability, rateCard: app.rateCard, rateCardVersion: app.rateCardVersion },
        after: { capability: updated.capability, rateCard: updated.rateCard, rateCardVersion: updated.rateCardVersion },
      });
      res.json({ data: shape(updated, { vendorKycStatus: v.kycStatus }) });
    },
  );

  /** multipart/form-data: type=<facility_photo|...>, file=<pdf/jpg/png ≤5 MB>. Stored encrypted. */
  r.post(
    "/me/applications/:id/documents",
    requirePermission("partners.apply"),
    requireVendorRole("owner", "manager"),
    upload.single("file"),
    async (req, res) => {
      const { v, app } = await ownApp(req);
      if (!PARTNER_APP_EDITABLE.includes(app.status as PartnerAppStatus)) {
        throw new AppError(409, "INVALID_TRANSITION", "Documents can't be added now");
      }
      const type = z.enum(PARTNER_DOC_TYPES, { error: "Choose a document type" }).safeParse(req.body?.type);
      if (!type.success) throw badRequest("Choose a document type", { fieldErrors: { type: [type.error.issues[0]!.message] } });
      if (!req.file) throw badRequest("Attach a file", { fieldErrors: { file: ["Attach a file"] } });
      if ((app.documents?.length ?? 0) >= 30) throw badRequest("At most 30 documents per application");
      const f = await saveUpload(cfg, req.file.buffer, {
        kind: "kyc_document", allowed: DOC_MIME, maxBytes: MAX_DOC_BYTES, encryptAtRest: true,
        ownerUserId: req.user!.userId, vendorId: v._id, originalName: req.file.originalname,
      });
      const doc = { docId: randomUUID(), type: type.data, fileId: f._id, uploadedBy: req.user!.userId, uploadedAt: new Date() };
      const updated = await OfficialPartnerApplication.findOneAndUpdate(
        { _id: app._id, status: app.status as never },
        { $push: { documents: doc }, $set: { "checks.capability": { result: "pending", by: null, at: null, note: null } } },
        { returnDocument: "after" },
      ).lean();
      if (!updated) throw conflict("The application changed. Refresh and try again.");
      await audit(req, { action: "partner_application.document_upload", entity: "partner_application", entityId: app._id, after: { type: type.data, fileId: f._id, size: f.size, mime: f.mime } });
      res.status(201).json({ data: shape(updated, { vendorKycStatus: v.kycStatus }) });
    },
  );

  /** Draft / Documents required → Submitted. Everything required must be present. */
  r.post("/me/applications/:id/submit", requirePermission("partners.apply"), requireVendorRole("owner", "manager"), async (req, res) => {
    const { v, app } = await ownApp(req);
    const gaps = partnerApplicationGaps({ category: app.category as PartnerCategory, capability: app.capability, rateCard: app.rateCard ?? [], documents: app.documents ?? [] });
    if (gaps.length) throw badRequest(`Add before submitting: ${gaps.join(", ")}`, { gaps });
    const updated = await moveStatus(req, app, "submitted", null, { submittedAt: new Date() });
    res.json({ data: shape(updated, { vendorKycStatus: v.kycStatus }) });
  });

  return r;
}

const listQuery = z.object({
  status: z.enum(PARTNER_APP_STATUSES).optional(),
  category: z.enum(PARTNER_CATEGORIES).optional(),
});

/** Admin side: /api/v1/admin/official-partners. Review = Admin / Ops / Verifier; approve, reject, activate, suspend = Admin. */
export function officialPartnerAdminRoutes() {
  const r = Router();

  async function withVendors(rows: Doc[]) {
    const ids = [...new Set(rows.map((d) => d.vendorId))];
    const vendors = await Vendor.find({ _id: { $in: ids } }, { legalName: 1, kycStatus: 1 }).lean();
    const by = new Map(vendors.map((v) => [v._id, v]));
    return rows.map((d) => shape(d, { vendorName: by.get(d.vendorId)?.legalName ?? d.vendorId, vendorKycStatus: by.get(d.vendorId)?.kycStatus ?? "pending" }));
  }

  async function load(id: string) {
    const app = await OfficialPartnerApplication.findById(id).lean();
    if (!app) throw notFound("Application not found");
    return app;
  }

  r.get("/", requirePermission("partners.read"), async (req, res) => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) throw badRequest("Invalid filter", q.error.flatten());
    const filter: Record<string, unknown> = { status: { $ne: "draft" } };
    if (q.data.status) filter.status = q.data.status;
    if (q.data.category) filter.category = q.data.category;
    const rows = await OfficialPartnerApplication.find(allOf(filter, await byVendor(cityScopeOf(req))) as never).sort({ submittedAt: 1, createdAt: 1 }).limit(500).lean();
    res.json({ data: await withVendors(rows) });
  });

  r.get("/:id", requirePermission("partners.read"), async (req, res) => {
    const app = await load(String(req.params.id));
    if (app.status === "draft") throw notFound("Application not found");
    res.json({ data: (await withVendors([app]))[0] });
  });

  /** Record one verification check (KYC, capability, rate card) while the application is under review. */
  r.post("/:id/checks", requirePermission("partners.review"), validateBody(partnerCheckInput), async (req, res) => {
    const app = await load(String(req.params.id));
    if (app.status !== "under_review") throw new AppError(409, "INVALID_TRANSITION", "Checks are recorded while the application is under review");
    const input = req.body as PartnerCheckInput;
    if (input.check === "kyc" && input.result === "verified") {
      const v = await Vendor.findById(app.vendorId, { kycStatus: 1 }).lean();
      if (v?.kycStatus !== "approved") throw conflict("The vendor's KYC must be approved before this check can be verified");
    }
    const value = { result: input.result, by: req.user!.userId, at: new Date(), note: input.note ?? null };
    const updated = await OfficialPartnerApplication.findOneAndUpdate(
      { _id: app._id, status: "under_review" as never },
      { $set: { [`checks.${input.check}`]: value } },
      { returnDocument: "after" },
    ).lean();
    if (!updated) throw conflict("The application changed. Refresh and try again.");
    await audit(req, {
      action: "partner_application.check",
      entity: "partner_application",
      entityId: app._id,
      before: { [input.check]: app.checks?.[input.check]?.result ?? "pending" },
      after: { [input.check]: input.result, rateCardVersion: app.rateCardVersion },
      ...(input.note ? { reason: input.note } : {}),
    });
    res.json({ data: (await withVendors([updated]))[0] });
  });

  /** Status decision. Approval needs every check verified and the vendor's KYC approved. */
  r.post("/:id/decision", requirePermission("partners.review"), validateBody(partnerDecisionInput), async (req, res) => {
    const app = await load(String(req.params.id));
    if (app.status === "draft") throw notFound("Application not found");
    const input = req.body as PartnerDecisionInput;
    const adminOnly: PartnerAppStatus[] = ["approved", "rejected", "active", "suspended", "deactivated"];
    if (adminOnly.includes(input.to) && req.user!.role !== "admin") throw forbidden("Only Central Admin can make this decision");
    if (input.to === "approved") assertNotOwn(req, app.createdBy);

    const set: Record<string, unknown> = {};
    if (input.to === "approved") {
      const notVerified = PARTNER_CHECKS.filter((c) => app.checks?.[c]?.result !== "verified");
      if (notVerified.length) throw conflict(`Verify first: ${notVerified.join(", ")}`, { notVerified });
      const v = await Vendor.findById(app.vendorId, { kycStatus: 1 }).lean();
      if (v?.kycStatus !== "approved") throw conflict("The vendor's KYC is not approved");
    }
    if (input.to === "active") {
      // Re-check at activation: KYC may have been suspended since approval.
      const v = await Vendor.findById(app.vendorId, { kycStatus: 1 }).lean();
      if (v?.kycStatus !== "approved") throw conflict("The vendor's KYC is not approved");
      if (!app.activatedAt) set.activatedAt = new Date();
    }
    const updated = await moveStatus(req, app, input.to, input.reason ?? null, set);
    res.json({ data: (await withVendors([updated]))[0] });
  });

  return r;
}

/** True when the vendor is an Active Official Partner in this category (used by work orders, P-6). */
export async function isActivePartner(vendorId: string, category: PartnerCategory) {
  return !!(await OfficialPartnerApplication.exists({ vendorId, category: category as never, status: "active" as never }));
}
