import { createHash } from "node:crypto";
import type { Request } from "express";
import {
  MAX_PROOF_BYTES, PROOF_MIME,
  type InstallationPhase, type InstallationProofInput, type ProofFlag,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { computePerceptualHash, hammingDistance } from "../lib/phash.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { Booking } from "../models/booking.js";
import { Issue, Proof, ProofSchedule } from "../models/execution.js";
import { StoredFile } from "../models/files.js";
import { User } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { createAllClearTask } from "./all-clear.js";
import { syncPayables } from "./finance.js";
import { haversineM, loadWorkOrderFor, markLiveOnInstallation } from "./execution.js";
import { notify } from "./notifications.js";
import { getSetting } from "./settings.js";
import { assertNotOwn } from "./own-work.js";

type Upload = Express.Multer.File;
type Flag = { code: ProofFlag; detail: string | null; refProofId: string | null };

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/**
 * Continuation §17.7: the same file submitted for two layers or two sites is rejected and logged.
 * The one exception is a correction of the same slot (same work order, site and schedule) re-using a good photo.
 */
export async function assertFreshEvidence(req: Request, buffers: Buffer[], same: { workOrderId: string; inventoryId: string; scheduleId: string | null }) {
  const hashes = buffers.map(sha);
  if (new Set(hashes).size !== hashes.length) throw badRequest("The same photo was attached twice", { fieldErrors: { files: ["Each photo must be different"] } });
  // Older proofs may predate Proof.sha256, so the stored-file checksum is checked too.
  const fileIds = (await StoredFile.find({ kind: "proof", sha256: { $in: hashes } }).select("_id").lean()).map((f) => String(f._id));
  const earlier = await Proof.find({ $or: [{ sha256: { $in: hashes } }, { fileId: { $in: fileIds } }] })
    .select("_id workOrderId inventoryId scheduleId").lean();
  const clash = earlier.find((p) => !(p.workOrderId === same.workOrderId && p.inventoryId === same.inventoryId && (p.scheduleId ?? null) === same.scheduleId));
  if (clash) {
    await audit(req, { action: "proof.duplicate_rejected", entity: "work_order", entityId: same.workOrderId, after: { inventoryId: same.inventoryId, matchesProofId: clash._id } });
    throw new AppError(409, "CONFLICT", `This photo was already submitted as proof ${clash._id}. Take a fresh photo at this site.`, { matchesProofId: clash._id });
  }
  return hashes;
}

/** GPS flags: missing, or farther from the listing than the configured distance. Labels elsewhere stay honest. */
export async function gpsFor(inventoryId: string, meta: { lat?: number | undefined; lng?: number | undefined; accuracyM?: number | undefined }) {
  const inv = await Inventory.findById(inventoryId).select("location").lean();
  const has = meta.lat !== undefined && meta.lng !== undefined;
  const [lng, lat] = (inv?.location?.coordinates ?? []) as number[];
  const distanceM = has && lat !== undefined && lng !== undefined ? haversineM({ lat: meta.lat!, lng: meta.lng! }, { lat, lng }) : null;
  const flags: Flag[] = [];
  if (!has) flags.push({ code: "gps_missing", detail: null, refProofId: null });
  else if (distanceM !== null) {
    const limit = await getSetting("proof.gps_mismatch_m");
    if (distanceM > limit) flags.push({ code: "gps_mismatch", detail: `${distanceM} m from site (limit ${limit} m)`, refProofId: null });
  }
  return {
    lat: has ? meta.lat! : null, lng: has ? meta.lng! : null, accuracyM: has ? (meta.accuracyM ?? null) : null,
    gpsSource: has ? ("device" as const) : ("none" as const), distanceM, flags,
  };
}

/** A photo that looks like evidence from another site is flagged (not rejected): the hash is approximate. */
async function nearDuplicate(pHash: string | null, inventoryId: string): Promise<Flag | null> {
  if (!pHash) return null;
  const max = await getSetting("proof.near_duplicate_max_distance");
  const others = await Proof.find({ pHash: { $ne: null }, inventoryId: { $ne: inventoryId } }).sort({ uploadedAt: -1 }).limit(2000).select("_id pHash").lean();
  const hit = others.find((o) => hammingDistance(o.pHash!, pHash) <= max);
  return hit ? { code: "near_duplicate", detail: null, refProofId: hit._id } : null;
}

/**
 * Layer 1 submission: before[] and after[] photos for one site of a work order, with the installer's identity.
 * Files are saved first (storage isn't transactional); the proofs and the slot change in one transaction.
 */
export async function submitInstallationProof(
  cfg: Config, req: Request, woId: string,
  files: { before: Upload[]; after: Upload[] },
  meta: InstallationProofInput,
) {
  const w = await loadWorkOrderFor(req, woId);
  if (req.user!.role === "vendor" && req.user!.vendorRole === "field" && w.assignedUserId !== req.user!.userId) {
    throw forbidden("You are not assigned to this work order");
  }
  if (["completed", "cancelled"].includes(w.status)) throw new AppError(409, "CONFLICT", `Proof can't be added to a ${w.status} work order`);
  if (!w.campaignId) throw new AppError(409, "CONFLICT", "This work order has no campaign yet");
  if (!w.items.some((i) => i.inventoryId === meta.inventoryId)) throw badRequest("That media item is not on this work order");

  const slot = await ProofSchedule.findOne({ workOrderId: woId, inventoryId: meta.inventoryId, type: "before" }).lean();
  if (!slot) throw new AppError(409, "CONFLICT", "This site has no installation proof slot");
  if (slot.status === "verified") throw new AppError(409, "INVALID_TRANSITION", "Installation proof for this site is already approved");
  if (slot.status === "uploaded") throw new AppError(409, "INVALID_TRANSITION", "Installation proof for this site is waiting for admin review");
  if (slot.status === "cancelled") throw new AppError(409, "INVALID_TRANSITION", "This proof slot is cancelled");

  const [minBefore, minAfter] = await Promise.all([getSetting("proof.layer1.min_before_photos"), getSetting("proof.layer1.min_after_photos")]);
  const fieldErrors: Record<string, string[]> = {};
  if (files.before.length < minBefore) fieldErrors.before = [`Add at least ${minBefore} before-installation photo${minBefore > 1 ? "s" : ""}`];
  if (files.after.length < minAfter) fieldErrors.after = [`Add at least ${minAfter} after-installation photo${minAfter > 1 ? "s" : ""}`];
  if (Object.keys(fieldErrors).length) throw badRequest("Installation proof needs before and after photos", { fieldErrors });

  const all: { file: Upload; phase: InstallationPhase }[] = [
    ...files.before.map((file) => ({ file, phase: "before_installation" as const })),
    ...files.after.map((file) => ({ file, phase: "after_installation" as const })),
  ];
  const hashes = await assertFreshEvidence(req, all.map((x) => x.file.buffer), { workOrderId: woId, inventoryId: meta.inventoryId, scheduleId: String(slot._id) });
  const gps = await gpsFor(meta.inventoryId, meta);

  // Store every file before writing any record, so a bad file (wrong type, too big) leaves no half-submission.
  const stored: { file: Upload; phase: InstallationPhase; fileId: string; mime: string; sha256: string; pHash: string | null; flags: Flag[] }[] = [];
  for (const [i, x] of all.entries()) {
    const s = await saveUpload(cfg, x.file.buffer, { kind: "proof", allowed: PROOF_MIME, maxBytes: MAX_PROOF_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, vendorId: w.vendorId, originalName: x.file.originalname });
    const pHash = s.mime.startsWith("image/") ? await computePerceptualHash(x.file.buffer) : null;
    const near = await nearDuplicate(pHash, meta.inventoryId);
    stored.push({ ...x, fileId: String(s._id), mime: s.mime, sha256: hashes[i]!, pHash, flags: [...gps.flags, ...(near ? [near] : [])] });
  }

  const capturedAt = meta.capturedAt ? new Date(meta.capturedAt) : null;
  const replaces = slot.status === "rejected" ? (slot.latestSubmissionId ?? null) : null;
  const result = await withTransaction(async (session) => {
    const submissionId = await nextId("INS", session);
    const proofIds: string[] = [];
    for (const x of stored) {
      const id = await nextId("PRF", session);
      proofIds.push(id);
      await Proof.create([{
        _id: id, campaignId: w.campaignId!, bookingId: w.bookingId, workOrderId: woId, vendorId: w.vendorId, inventoryId: meta.inventoryId,
        scheduleId: String(slot._id), type: "before", fileId: x.fileId, mime: x.mime, capturedAt,
        lat: gps.lat, lng: gps.lng, accuracyM: gps.accuracyM, gpsSource: gps.gpsSource, distanceM: gps.distanceM,
        uploadedBy: req.user!.userId, note: meta.note ?? null, replacesProofId: null,
        submissionId, phase: x.phase, installerName: meta.installerName, installerMobile: meta.installerMobile ?? null,
        quantityInstalled: meta.quantityInstalled ?? null, sha256: x.sha256, pHash: x.pHash, flags: x.flags,
      }], { session });
    }
    const upd = await ProofSchedule.updateOne(
      { _id: slot._id, status: slot.status },
      { $set: { status: "uploaded", latestProofId: proofIds[proofIds.length - 1], latestSubmissionId: submissionId } },
      { session },
    );
    if (!upd.modifiedCount) throw new AppError(409, "CONFLICT", "Proof for this site changed meanwhile; refresh and try again");
    const flagCodes = [...new Set(stored.flatMap((x) => x.flags.map((f) => f.code)))];
    await audit(req, {
      action: replaces ? "proof.layer1.resubmit" : "proof.layer1.submit", entity: "proof", entityId: submissionId,
      after: { workOrderId: woId, bookingId: w.bookingId, campaignId: w.campaignId, inventoryId: meta.inventoryId, proofIds, before: files.before.length, after: files.after.length, installerName: meta.installerName, quantityInstalled: meta.quantityInstalled ?? null, gpsSource: gps.gpsSource, distanceM: gps.distanceM, flags: flagCodes, replaces },
    }, session);
    return { submissionId, proofIds };
  });
  return result;
}

/** Admin approves the whole set (Layer 1 Approved) or asks for correction with a reason. Flagged evidence needs a reason to approve. */
export async function decideInstallationProof(req: Request, submissionId: string, decision: "approve" | "correction", reason?: string) {
  const proofs = await Proof.find({ submissionId }).lean();
  if (!proofs.length) throw notFound("Installation proof not found");
  if (proofs.some((p) => p.status !== "uploaded")) throw new AppError(409, "INVALID_TRANSITION", "This installation proof is already decided");
  for (const p of proofs) assertNotOwn(req, p.uploadedBy);
  const flagged = proofs.some((p) => (p.flags ?? []).length > 0);
  if (decision === "approve" && flagged && !(reason && reason.length >= 3)) {
    throw badRequest("This proof has flags; give a reason to approve it", { fieldErrors: { reason: ["Required when approving flagged proof"] } });
  }
  const first = proofs[0]!;
  const status = decision === "approve" ? "verified" : "rejected";
  await withTransaction(async (session) => {
    const res = await Proof.updateMany(
      { submissionId, status: "uploaded" },
      { $set: { status, verifiedBy: req.user!.userId, decidedAt: new Date(), rejectReason: decision === "correction" ? reason : null } },
      { session },
    );
    if (res.modifiedCount !== proofs.length) throw new AppError(409, "CONFLICT", "This proof changed meanwhile; refresh and try again");
    await ProofSchedule.updateOne(
      { _id: first.scheduleId, latestSubmissionId: submissionId, status: { $ne: "cancelled" } },
      { $set: decision === "approve" ? { status: "verified", receivedProofId: first._id, approvedSubmissionId: submissionId } : { status: "rejected" } },
      { session },
    );
    await audit(req, {
      action: decision === "approve" ? "proof.layer1.approve" : "proof.layer1.correction", entity: "proof", entityId: submissionId,
      before: { status: "under_review" }, after: { status: decision === "approve" ? "approved" : "correction_required", workOrderId: first.workOrderId, inventoryId: first.inventoryId, flagged },
      reason: reason ?? null,
    }, session);
  });
  // A cancelled booking has no work left: no All Clear to give, and nothing the vendor could upload again.
  const cancelled = !!(await Booking.exists({ _id: first.bookingId, status: "cancelled" }));
  if (decision === "approve") {
    await syncPayables(first.bookingId);
    await markLiveOnInstallation(req, first.bookingId);
    // P-9: approving Layer 1 opens the site's Layer 2 All Clear task (never an All Clear itself).
    // D-07: day 0 of the All Clear window is the day this installation set was uploaded.
    const installedAt = new Date(Math.min(...proofs.map((x) => new Date(x.uploadedAt).getTime())));
    if (!cancelled) await createAllClearTask(req, { campaignId: first.campaignId, bookingId: first.bookingId, workOrderId: first.workOrderId, inventoryId: first.inventoryId, submissionId, installedAt });
  }
  let corrections = 0;
  let escalationIssueId: string | null = null;
  if (decision === "correction" && !cancelled) {
    const vUser = await User.findOne({ orgId: first.vendorId }).select("_id email mobile").lean();
    if (vUser) await notify("proof.rejected", [{ userId: vUser._id, email: vUser.email, mobile: vUser.mobile }], { proofId: submissionId, workOrderId: first.workOrderId, reason: reason ?? "" });
    // T-040: count correction cycles for this site's slot; past the threshold, open one exception for Admin.
    corrections = (await Proof.distinct("submissionId", { scheduleId: first.scheduleId, status: "rejected" })).length;
    const limit = (await getSetting("proof.layer1.escalate_after_corrections")) ?? 3;
    if (corrections >= limit) {
      const open = await Issue.findOne({ campaignId: first.campaignId, inventoryId: first.inventoryId, category: "installation", raisedBy: "SYSTEM", status: { $ne: "resolved" } }).select("_id").lean();
      if (open) escalationIssueId = open._id;
      else {
        escalationIssueId = await nextId("ISS");
        await Issue.create({
          _id: escalationIssueId, campaignId: first.campaignId, bookingId: first.bookingId, workOrderId: first.workOrderId, raisedBy: "SYSTEM", raisedByRole: "system",
          category: "installation", description: `Installation proof for ${first.inventoryId} was sent back ${corrections} times (latest ${submissionId}: ${reason ?? ""}).`,
          owner: null, dueDate: null, status: "open", inventoryId: first.inventoryId, mandatory: false,
        });
        await audit(req, { action: "proof.layer1.escalated", entity: "proof", entityId: submissionId, after: { corrections, issueId: escalationIssueId, inventoryId: first.inventoryId } });
      }
    }
  }
  return { submissionId, status: decision === "approve" ? "approved" : "correction_required", reason: reason ?? null, corrections, escalationIssueId };
}
