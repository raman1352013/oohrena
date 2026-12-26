import type { Request } from "express";
import {
  MAX_PROOF_BYTES, MIN_MONITORING_PHOTOS, MONITORING_CHECKS, MONITORING_TRANSITIONS, PROOF_MIME, isStaffRole, monitoringOutcomeOf,
  type MonitoringCheck, type MonitoringDecisionInput, type MonitoringInspectionInput, type MonitoringOutcome, type MonitoringStatus, type MonitoringView,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { signFileUrl } from "../lib/signed-url.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { WorkOrder } from "../models/booking.js";
import { Campaign, Proof } from "../models/execution.js";
import { MonitoringInspection } from "../models/monitoring.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { assertNeverUsed } from "./evidence.js";
import { gpsFor } from "./installation-proof.js";
import { cancelledAmong } from "./cancellation.js";
import { allOf, byBooking, cityScopeOf } from "./city-scope.js";
import { assertNotOwn } from "./own-work.js";

type Upload = Express.Multer.File;
const findLean = (id: string) => MonitoringInspection.findById(id).lean();
type Lean = NonNullable<Awaited<ReturnType<typeof findLean>>>;

/**
 * Organisations that installed any of these sites on this booking: the media work order's vendor (it uploads Layer 1),
 * an installation service work order's partner, or whoever uploaded Layer 1 proof for the site.
 */
export async function installersOf(bookingId: string, inventoryIds: string[]) {
  const [wos, swos, proofs] = await Promise.all([
    WorkOrder.find({ bookingId, status: { $ne: "cancelled" }, "items.inventoryId": { $in: inventoryIds } }).select("vendorId").lean(),
    ServiceWorkOrder.find({ bookingId, type: "installation", status: { $nin: ["cancelled", "rejected"] }, inventoryIds: { $in: inventoryIds } }).select("vendorId").lean(),
    Proof.find({ bookingId, inventoryId: { $in: inventoryIds }, submissionId: { $ne: null } }).select("vendorId").lean(),
  ]);
  return new Set([...wos, ...swos, ...proofs].map((x) => x.vendorId));
}

/** Monitoring partners already assigned to these sites (open monitoring work orders). */
async function monitorsOf(bookingId: string, inventoryIds: string[]) {
  const rows = await ServiceWorkOrder.find({ bookingId, type: "monitoring", status: { $nin: ["cancelled", "rejected"] }, inventoryIds: { $in: inventoryIds } }).select("vendorId").lean();
  return new Set(rows.map((r) => r.vendorId));
}

/**
 * Blueprint §15.3: the installer can never be the independent verifier of the same site, and a site's monitor can't
 * then be given its installation. Checked when the work order is issued and again when the report is submitted.
 */
export async function assertIndependent(req: Request, p: { type: string; bookingId: string; inventoryIds: string[]; vendorId: string; ref: string }) {
  let clash = false;
  if (p.type === "monitoring") clash = (await installersOf(p.bookingId, p.inventoryIds)).has(p.vendorId);
  else if (p.type === "installation") clash = (await monitorsOf(p.bookingId, p.inventoryIds)).has(p.vendorId);
  if (!clash) return;
  await audit(req, { action: "monitoring.conflict_blocked", entity: "service_work_order", entityId: p.ref, after: { type: p.type, bookingId: p.bookingId, vendorId: p.vendorId, inventoryIds: p.inventoryIds } });
  throw new AppError(
    409,
    "CONFLICT_OF_INTEREST",
    p.type === "monitoring"
      ? "This partner installed one of these sites, so it can't be the independent monitor"
      : "This partner monitors one of these sites, so it can't install it",
  );
}

/** A monitoring work order can be completed only when every site has a report (under review or verified). */
export async function missingInspections(swoId: string, inventoryIds: string[]) {
  const done = await MonitoringInspection.find({ serviceWorkOrderId: swoId, status: { $in: ["submitted", "verified"] } }).select("inventoryId").lean();
  const have = new Set(done.map((d) => d.inventoryId));
  return inventoryIds.filter((i) => !have.has(i));
}

export async function submitInspection(cfg: Config, req: Request, swoId: string, photos: Upload[], input: MonitoringInspectionInput) {
  const u = req.user!;
  const w = await ServiceWorkOrder.findOne({ _id: swoId, vendorId: u.orgId ?? "-", type: "monitoring" }).lean();
  if (!w) throw notFound("Work order not found");
  if (!w.inventoryIds.includes(input.inventoryId)) throw badRequest("That site is not on this work order", { fieldErrors: { inventoryId: ["Not on this work order"] } });
  const existing = await MonitoringInspection.findOne({ serviceWorkOrderId: w._id, inventoryId: input.inventoryId }).lean();
  const from = (existing?.status ?? null) as MonitoringStatus | null;
  // A report sent back after the partner marked the work order completed can still be corrected.
  const correcting = w.status === "completed" && from === "rejected";
  if (w.status !== "in_progress" && !correcting) throw new AppError(409, "INVALID_TRANSITION", `Start the work order first (it is ${w.status})`);
  await assertIndependent(req, { type: "monitoring", bookingId: w.bookingId, inventoryIds: [input.inventoryId], vendorId: w.vendorId, ref: w._id });

  if (from && !MONITORING_TRANSITIONS[from].includes("submitted")) {
    throw new AppError(409, "INVALID_TRANSITION", from === "submitted" ? "This inspection is waiting for review" : "This inspection is already verified");
  }
  if (photos.length < MIN_MONITORING_PHOTOS) throw badRequest(`Add at least ${MIN_MONITORING_PHOTOS} fresh photos (wide and close; night if lit)`, { fieldErrors: { photos: [`At least ${MIN_MONITORING_PHOTOS} photos`] } });

  const id = existing?._id ?? (await nextId("MON"));
  const hashes = await assertNeverUsed(req, { action: "monitoring.duplicate_rejected", entity: "monitoring_inspection", entityId: id }, photos.map((p) => p.buffer));
  const gps = await gpsFor(input.inventoryId, input);
  const stored: { fileId: string; mime: string; sha256: string }[] = [];
  for (const [i, p] of photos.entries()) {
    const s = await saveUpload(cfg, p.buffer, { kind: "proof", allowed: PROOF_MIME, maxBytes: MAX_PROOF_BYTES, encryptAtRest: false, ownerUserId: u.userId, vendorId: w.vendorId, originalName: p.originalname });
    stored.push({ fileId: String(s._id), mime: s.mime, sha256: hashes[i]! });
  }
  const checks = Object.fromEntries(MONITORING_CHECKS.map((k) => [k, input[k]])) as Record<MonitoringCheck, boolean>;
  const outcome = monitoringOutcomeOf(checks, input.severity);
  const submission = {
    at: new Date(), by: u.userId, inspectorName: input.inspectorName, checks, severity: input.severity, findings: input.findings ?? null,
    reinspectionRequired: input.reinspectionRequired, reinspectionReason: input.reinspectionRequired ? (input.reinspectionReason ?? null) : null,
    capturedAt: input.capturedAt ? new Date(input.capturedAt) : null, lat: gps.lat, lng: gps.lng, accuracyM: gps.accuracyM, gpsSource: gps.gpsSource, distanceM: gps.distanceM,
    flags: gps.flags.map((f) => ({ code: f.code, detail: f.detail })), photos: stored,
  };
  const campaign = await Campaign.findOne({ bookingId: w.bookingId }).select("_id").lean();

  await withTransaction(async (session) => {
    if (!existing) {
      await MonitoringInspection.create([{
        _id: id, serviceWorkOrderId: w._id, bookingId: w.bookingId, campaignId: campaign?._id ?? null, inventoryId: input.inventoryId,
        vendorId: w.vendorId, status: "submitted", outcome, submissions: [submission],
      }], { session });
    } else {
      const r = await MonitoringInspection.updateOne(
        { _id: id, status: from },
        { $set: { status: "submitted", outcome, decidedBy: null, decidedAt: null, decisionReason: null }, $push: { submissions: submission } },
        { session },
      );
      if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This inspection changed meanwhile; refresh and try again");
    }
    await audit(req, {
      action: existing ? "monitoring.resubmit" : "monitoring.submit", entity: "monitoring_inspection", entityId: id,
      before: existing ? { status: from } : null,
      after: { status: "submitted", serviceWorkOrderId: w._id, inventoryId: input.inventoryId, outcome, severity: input.severity, reinspectionRequired: input.reinspectionRequired, photos: stored.length, gpsSource: gps.gpsSource, flags: submission.flags.map((f) => f.code) },
    }, session);
  });
  return monitoringView(cfg, (await findLean(id))!);
}

export async function decideInspection(cfg: Config, req: Request, id: string, input: MonitoringDecisionInput) {
  const d = await findLean(id);
  if (!d) throw notFound("Inspection not found");
  const to: MonitoringStatus = input.decision === "verify" ? "verified" : "rejected";
  if (!MONITORING_TRANSITIONS[d.status as MonitoringStatus].includes(to)) throw new AppError(409, "INVALID_TRANSITION", `Can't ${input.decision} an inspection that is ${d.status}`);
  const latest = d.submissions[d.submissions.length - 1]!;
  assertNotOwn(req, latest.by);
  if (to === "verified" && (latest.flags ?? []).length > 0 && !(input.reason && input.reason.length >= 5)) {
    throw badRequest("This report has a GPS flag; give a reason to verify it", { fieldErrors: { reason: ["Required"] } });
  }
  await withTransaction(async (session) => {
    const r = await MonitoringInspection.updateOne(
      { _id: d._id, status: "submitted" },
      { $set: { status: to, decidedBy: req.user!.userId, decidedAt: new Date(), decisionReason: input.reason ?? null } },
      { session },
    );
    if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This inspection changed meanwhile; refresh and try again");
    await audit(req, { action: to === "verified" ? "monitoring.verify" : "monitoring.reject", entity: "monitoring_inspection", entityId: d._id, before: { status: d.status }, after: { status: to, outcome: d.outcome }, reason: input.reason ?? null }, session);
  });
  return monitoringView(cfg, (await findLean(d._id))!);
}

export async function listInspections(cfg: Config, req: Request, filter: Record<string, unknown>) {
  const u = req.user!;
  const f = { ...filter, ...(isStaffRole(u.role) ? {} : { vendorId: u.orgId ?? "-" }) };
  const rows = await MonitoringInspection.find(allOf(f, await byBooking(cityScopeOf(req)))).sort({ createdAt: -1 }).limit(500).lean();
  const cancelled = await cancelledAmong(rows);
  return rows.map((r) => ({ ...monitoringView(cfg, r), bookingCancelled: cancelled.has(r.bookingId) }));
}

export function monitoringView(cfg: Config, d: Lean): MonitoringView {
  const s = d.submissions[d.submissions.length - 1]!;
  return {
    inspectionId: d._id, serviceWorkOrderId: d.serviceWorkOrderId, bookingId: d.bookingId, campaignId: d.campaignId ?? null,
    inventoryId: d.inventoryId, vendorId: d.vendorId, status: d.status as MonitoringStatus, outcome: d.outcome as MonitoringOutcome,
    latest: {
      submittedAt: s.at.toISOString(), inspectorName: s.inspectorName,
      checks: Object.fromEntries(MONITORING_CHECKS.map((k) => [k, !!s.checks?.[k]])) as Record<MonitoringCheck, boolean>,
      severity: s.severity as MonitoringView["latest"]["severity"], findings: s.findings ?? null,
      reinspectionRequired: s.reinspectionRequired, reinspectionReason: s.reinspectionReason ?? null,
      gpsSource: s.gpsSource as "device" | "none", distanceM: s.distanceM ?? null,
      flags: (s.flags ?? []).map((f) => ({ code: f.code, detail: f.detail ?? null })),
      photos: (s.photos ?? []).map((p) => ({ fileId: p.fileId, mime: p.mime, url: signFileUrl(cfg, p.fileId) })),
    },
    submissions: d.submissions.length,
    decidedAt: d.decidedAt ? d.decidedAt.toISOString() : null,
    decisionReason: d.decisionReason ?? null,
  };
}
