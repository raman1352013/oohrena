import { Router } from "express";
import { can } from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { notFound } from "../lib/errors.js";
import { sendFile } from "../lib/send-file.js";
import { requireAuth } from "../middleware/auth.js";
import { StoredFile } from "../models/files.js";
import { verifyFileSignature } from "../lib/signed-url.js";
import { assertIdInCities } from "../middleware/city-guard.js";

/**
 * GET /api/v1/files/:id — private file download with an object-level check:
 * the owning vendor, Admin, or (KYC documents) Finance/Audit. Anyone else gets 404.
 * KYC document access is audit-logged.
 */
export function fileRoutes(cfg: Config) {
  const r = Router();
  r.get("/signed/:id", async (req, res) => {
    const { exp, sig } = req.query as { exp?: string; sig?: string };
    const id = String(req.params.id);
    if (!exp || !sig || !verifyFileSignature(cfg, id, exp, sig)) throw notFound("Link expired or invalid");
    const f = await StoredFile.findById(id).lean();
    if (!f || (f.kind !== "proof" && f.kind !== "creative")) throw notFound("File not found");
    await sendFile(cfg, req, res, f, { cache: "private, max-age=300" });
  });

  r.get("/:id", requireAuth, async (req, res) => {
    const f = await StoredFile.findById(String(req.params.id)).lean();
    if (!f) throw notFound("File not found");
    const u = req.user!;
    const isOwnerVendor = u.role === "vendor" && !!f.vendorId && f.vendorId === u.orgId;
    // G-08: whoever reviews site ownership (verifier, ops, auditor) may open its documents; every view is logged.
    const ownershipReviewer = f.kind === "ownership_document" && (u.role === "verifier" || u.role === "ops" || u.role === "auditor");
    // Whoever decides KYC / listings must be able to open the documents and photos they decide on.
    const reviewer = (f.kind === "kyc_document" && can(u.role, "vendors.kyc.decide")) || (["inventory_photo", "permit_document"].includes(f.kind) && can(u.role, "inventory.read"));
    const allowed = isOwnerVendor || u.role === "admin" || (u.role === "finance" && f.kind === "kyc_document") || ownershipReviewer || reviewer;
    if (!allowed) {
      // The answer doesn't tell that the file exists; an attempt on private papers is written to the audit log (UAT-KY-04).
      if (["kyc_document", "ownership_document", "permit_document"].includes(f.kind)) await audit(req, { action: "access.denied", entity: "file", entityId: f._id, after: { kind: f.kind, vendorId: f.vendorId } });
      throw notFound("File not found");
    }
    // Staff limited to some cities: only files of vendors in their cities.
    if (u.cityIds) {
      if (!f.vendorId) throw notFound("File not found");
      await assertIdInCities(req, f.vendorId);
    }
    if (f.kind === "kyc_document") await audit(req, { action: "vendor.document.view", entity: "file", entityId: f._id, after: { vendorId: f.vendorId } });
    if (f.kind === "ownership_document") await audit(req, { action: "asset_ownership.document.view", entity: "file", entityId: f._id, after: { vendorId: f.vendorId } });
    if (f.kind === "permit_document") await audit(req, { action: "permit.document.view", entity: "file", entityId: f._id, after: { vendorId: f.vendorId } });
    await sendFile(cfg, req, res, f, { cache: "private, no-store", name: true });
  });
  return r;
}
