import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { consentInput } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { buildInfo } from "../lib/build-info.js";
import type { Config } from "../config.js";
import { AppError } from "../lib/errors.js";
import { bytesExist } from "../lib/storage.js";
import { StoredFile } from "../models/files.js";
import { requireAuth, requirePermission, requireRecentAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { Consent, SystemEvent } from "../models/foundation.js";
import { backupName, backupStatus, runBackup, verifyBackupFile, withTempBackup } from "../services/backup.js";
import { emailDeliveryStatus, sendTestEmail } from "../services/notifications.js";

/**
 * GET /api/v1/system/health — no sensitive data. `ip` is the caller's own address as this server sees it: rate limits and the
 * audit log use it, and with a wrong TRUST_PROXY every visitor would share one (and so one limit: 300 calls and 10 sign-ins a minute).
 */
export function healthRoutes() {
  const r = Router();
  r.get("/health", (req, res) => {
    const db = mongoose.connection.readyState === 1 ? "up" : "down";
    res.status(db === "up" ? 200 : 503).json({ data: { status: db === "up" ? "ok" : "degraded", db, time: new Date().toISOString(), ip: req.ip ?? null, ...buildInfo() } });
  });
  return r;
}

/** GET/POST /api/v1/consents — the caller's own policy/agreement acceptances. */
export function consentRoutes() {
  const r = Router();
  r.get("/", requireAuth, async (req, res) => {
    const items = await Consent.find({ userId: req.user!.userId }).sort({ acceptedAt: -1 }).lean();
    res.json({ data: items.map(({ _id, ...c }) => ({ consentId: String(_id), ...c })) });
  });
  r.post("/", requireAuth, validateBody(consentInput), async (req, res) => {
    const { document, version } = req.body as z.infer<typeof consentInput>;
    const doc = await Consent.findOneAndUpdate(
      { userId: req.user!.userId, document, version },
      { $setOnInsert: { userId: req.user!.userId, document, version, acceptedAt: new Date(), ip: req.ip } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    await audit(req, { action: "consent.accept", entity: "consent", entityId: String(doc!._id), after: { document, version } });
    res.status(201).json({ data: { consentId: String(doc!._id), document, version, acceptedAt: doc!.acceptedAt } });
  });
  return r;
}

/** GET /api/v1/admin/system/deployments — read-only deployment history. */
export function adminSystemRoutes(cfg: Config) {
  const r = Router();
  r.get("/system/deployments", requirePermission("system.deployments.read"), async (_req, res) => {
    const items = await SystemEvent.find({ type: { $in: ["deploy", "backup", "restore"] } }).sort({ at: -1 }).limit(100).lean();
    res.json({ data: items });
  });

  /** System overview: deployments, backups, error counts. */
  r.get("/system/overview", requirePermission("system.deployments.read"), async (_req, res) => {
    const [deployments, backups, errorCount, recentErrors, email] = await Promise.all([
      SystemEvent.find({ type: "deploy" }).sort({ at: -1 }).limit(20).lean(),
      SystemEvent.find({ type: { $in: ["backup", "restore"] } }).sort({ at: -1 }).limit(20).lean(),
      SystemEvent.countDocuments({ type: "error" }),
      SystemEvent.find({ type: "error" }).sort({ at: -1 }).limit(10).lean(),
      emailDeliveryStatus(cfg),
    ]);
    res.json({
      data: {
        running: { ...buildInfo(), storage: cfg.fileStorage, environment: cfg.NODE_ENV },
        email,
        deployments,
        backups,
        errorCount,
        recentErrors,
      },
    });
  });

  /** Sends a test email to the caller's own address, so the SMTP settings on the host can be checked after a change. */
  r.post("/system/test-email", requirePermission("settings.manage"), async (req, res) => {
    const out = await sendTestEmail(req.user!.email);
    await audit(req, { action: "system.test_email", entity: "system", entityId: null, after: { to: req.user!.email, sent: out.sent, error: out.error } });
    res.json({ data: { to: req.user!.email, ...out } });
  });

  /** Files whose metadata exists but whose bytes are gone (e.g. saved to a host disk a deploy wiped). Re-upload is the only fix. */
  r.get("/system/missing-files", requirePermission("system.deployments.read"), async (req, res) => {
    const files = await StoredFile.find().sort({ uploadedAt: -1 }).limit(5000).select("kind storage storagePath vendorId ownerUserId uploadedAt").lean();
    const missing = [];
    for (const f of files) {
      if (!(await bytesExist(cfg, f))) {
        missing.push({ fileId: f._id, kind: f.kind, storage: f.storage, vendorId: f.vendorId ?? null, ownerUserId: f.ownerUserId, uploadedAt: f.uploadedAt });
      }
    }
    await audit(req, { action: "system.missing_files.check", entity: "system", entityId: null, after: { checked: files.length, missing: missing.length } });
    res.json({ data: { checked: files.length, missing } });
  });

  /* ---------- Priority 1: backups ---------- */
  r.get("/system/backups", requirePermission("system.deployments.read"), async (_req, res) => {
    res.json({ data: await backupStatus(cfg) });
  });
  r.post("/system/backups/run", requirePermission("system.backup"), requireRecentAuth(), async (req, res) => {
    const r2 = await runBackup(cfg, req.user!.userId);
    await audit(req, { action: "system.backup.run", entity: "system", after: r2 });
    if (!r2.ok) throw new AppError(409, "CONFLICT", "No backup storage is set on the server. Download a backup instead, or set BACKUP_S3_BUCKET.");
    res.status(201).json({ data: await backupStatus(cfg) });
  });
  /**
   * An encrypted copy of the database to keep outside the server. It can only be opened with the server's
   * DATA_ENCRYPTION_KEY, so the file alone reveals nothing. Recent re-authentication and audit.
   */
  r.post("/system/backups/download", requirePermission("system.backup"), requireRecentAuth(), async (req, res) => {
    await withTempBackup(cfg, async (file, r2) => {
      await verifyBackupFile(cfg, file);
      const name = backupName();
      await audit(req, { action: "system.backup.download", entity: "system", after: { name, bytes: r2.bytes, sha256: r2.sha256, documents: r2.documents } });
      await SystemEvent.create({ type: "backup", detail: { ok: true, by: req.user!.userId, where: "download", key: name, bytes: r2.bytes, sha256: r2.sha256, documents: r2.documents, collections: r2.collections.length, consistent: r2.consistent, durationMs: r2.durationMs } });
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
      res.setHeader("Content-Length", String(r2.bytes));
      await pipeline(createReadStream(file), res);
    });
  });

  /** Record deploy or backup event (e.g. from CI or backup job). Admin only: these rows are evidence. */
  r.post(
    "/system/events",
    requirePermission("jobs.manage"),
    validateBody(
      z.object({
        type: z.enum(["deploy", "backup", "restore", "error"]),
        detail: z.record(z.string(), z.unknown()).default({}),
      }),
    ),
    async (req, res) => {
      const { type, detail } = req.body as { type: "deploy" | "backup" | "restore" | "error"; detail: Record<string, unknown> };
      const event = await SystemEvent.create({ type, detail, at: new Date() });
      await audit(req, { action: `system.${type}`, entity: "system", entityId: String(event._id), after: { detail } });
      res.status(201).json({ data: event });
    },
  );

  return r;
}
