import { createHash } from "node:crypto";
import type { Request } from "express";
import {
  ALL_CLEAR_TRANSITIONS,
  DEFAULT_ALL_CLEAR_WINDOW_DAYS,
  DEFAULT_GPS_TOLERANCE_M,
  L1_DEFAULT_MIN_AFTER,
  L1_DEFAULT_MIN_BEFORE,
  MAX_PROOF_BYTES,
  MONITORING_TRANSITIONS,
  PROOF_MIME,
  canRaiseIssueFrom,
  dayMs,
  evaluateGpsTolerance,
  evaluatePhotoFreshness,
  evaluateSiteVerification,
  fromDay,
  gpsLabel,
  isStaffRole,
  proofScheduleFor,
  toDay,
  todayIST,
  type AllClearDecisionInput,
  type AllClearInitInput,
  type AllClearStatus,
  type AllClearSubmitMetaInput,
  type CampaignVerificationConfigInput,
  type ClientProofAcceptanceInput,
  type CorrectiveWorkOrderInput,
  type ExceptionCreateInput,
  type FinalVerificationInput,
  type L1ChecklistSaveInput,
  type L1ProofUploadMetaInput,
  type MonitoringDecisionInput,
  type MonitoringStatus,
  type MonitoringSubmitMetaInput,
  type ProofReportGenerateInput,
  type WorkOrderStatus,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { renderPdf, type PdfBlock } from "../lib/pdf.js";
import { signFileUrl } from "../lib/signed-url.js";
import { saveUpload } from "../lib/storage.js";
import { Booking, Override, WorkOrder } from "../models/booking.js";
import { Campaign, ExecutionUpdate, Issue, Proof, ProofSchedule } from "../models/execution.js";
import { User, Vendor } from "../models/foundation.js";
import { OwnerAuthorization } from "../models/governance.js";
import { Inventory } from "../models/inventory.js";
import {
  AllClearSubmission,
  InstallationChecklist,
  MonitoringInspection,
  ProofReportVersion,
} from "../models/verification.js";
import { hasActiveAllClearAuthority } from "./governance.js";
import { notify } from "./notifications.js";
import { getSetting } from "./settings.js";

function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
}

function sha256Buf(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

async function computeGpsAndFreshness(
  inventoryId: string,
  meta: { lat?: number | undefined; lng?: number | undefined; accuracyM?: number | undefined; capturedAt?: string | undefined },
) {
  const [inv, toleranceSetting, maxAgeSetting] = await Promise.all([
    Inventory.findById(inventoryId).select("location vendorId ownership title city").lean(),
    getSetting("gps.tolerance_m"),
    getSetting("photo.max_age_days"),
  ]);
  if (!inv) throw notFound("Inventory asset not found");

  const hasGps = meta.lat !== undefined && meta.lng !== undefined;
  const coords = (inv.location?.coordinates ?? []) as number[];
  const [siteLng, siteLat] = coords;
  const distanceM =
    hasGps && siteLat !== undefined && siteLng !== undefined
      ? haversineM({ lat: meta.lat!, lng: meta.lng! }, { lat: siteLat, lng: siteLng })
      : null;

  const uploadedAt = new Date();
  const capturedAt = meta.capturedAt ? new Date(meta.capturedAt) : null;
  const toleranceM = Number(toleranceSetting ?? DEFAULT_GPS_TOLERANCE_M);
  const maxAgeDays = Number(maxAgeSetting ?? 30);
  const gpsWithinTolerance = evaluateGpsTolerance(distanceM, toleranceM);
  const freshness = evaluatePhotoFreshness(capturedAt, uploadedAt, maxAgeDays);

  return {
    inv,
    hasGps,
    distanceM,
    gpsWithinTolerance,
    uploadedAt,
    capturedAt,
    freshnessOk: freshness.freshnessOk,
    clockSkewWarning: freshness.clockSkewWarning,
    toleranceM,
  };
}

/** Ensures caller can access a campaign (Staff: all, Client: own, Vendor: assigned WO or asset owner/authorized). */
async function assertCampaignAccess(req: Request, campaignId: string) {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const u = req.user!;
  if (isStaffRole(u.role)) return c;
  if (u.role === "client") {
    if (c.clientId !== u.orgId) throw notFound("Campaign not found");
    return c;
  }
  if (u.role === "vendor" && u.orgId) {
    const hasWo = await WorkOrder.exists({ bookingId: c.bookingId, vendorId: u.orgId });
    if (hasWo) return c;
    const booking = await Booking.findById(c.bookingId).select("items.inventoryId").lean();
    const invIds = (booking?.items ?? []).map((i) => i.inventoryId);
    const ownsAsset = await Inventory.exists({ _id: { $in: invIds }, vendorId: u.orgId });
    if (ownsAsset) return c;
    const assignedTask = await AllClearSubmission.exists({
      campaignId: c._id,
      $or: [{ ownerVendorId: u.orgId }, { assignedVendorId: u.orgId }],
    });
    if (assignedTask) return c;
    for (const invId of invIds) {
      if (await hasActiveAllClearAuthority(u.orgId, invId)) return c;
    }
  }
  throw notFound("Campaign not found");
}

/* ========================================================================== */
/* Layer 1 — Installation Proof (Min 2 Before + 3 After, Dedup, Checklist)    */
/* ========================================================================== */

export async function uploadL1Proof(
  cfg: Config,
  req: Request,
  workOrderId: string,
  file: Express.Multer.File | undefined,
  meta: L1ProofUploadMetaInput,
) {
  const wo = await WorkOrder.findById(workOrderId).lean();
  const u = req.user!;
  if (!wo || (!isStaffRole(u.role) && !(u.role === "vendor" && u.orgId === wo.vendorId))) {
    throw notFound("Work order not found");
  }
  if (u.role === "vendor" && u.vendorRole === "field" && wo.assignedUserId !== u.userId) {
    throw forbidden("You are not assigned to this work order");
  }
  if (["completed", "cancelled"].includes(wo.status)) {
    throw new AppError(409, "CONFLICT", `Proof cannot be added to a ${wo.status} work order`);
  }
  if (!wo.campaignId) {
    throw new AppError(409, "CONFLICT", "This work order is not linked to a campaign yet");
  }
  if (!wo.items.some((i) => i.inventoryId === meta.inventoryId)) {
    throw badRequest("That media site is not on this work order");
  }
  if (!file) {
    throw badRequest("Attach a photo or video", { fieldErrors: { file: ["Attach a photo or video"] } });
  }

  // Hard SHA-256 deduplication across the campaign (prevents re-uploading the exact same image)
  const fileHash = sha256Buf(file.buffer);
  const dup = await Proof.exists({ campaignId: wo.campaignId, sha256: fileHash });
  if (dup) {
    throw new AppError(
      409,
      "DUPLICATE_PHOTO_HASH",
      "Duplicate photo detected: this exact image has already been uploaded on this campaign",
    );
  }

  const stored = await saveUpload(cfg, file.buffer, {
    kind: "proof",
    allowed: PROOF_MIME,
    maxBytes: MAX_PROOF_BYTES,
    encryptAtRest: false,
    ownerUserId: u.userId,
    vendorId: wo.vendorId,
    originalName: file.originalname,
  });

  const geo = await computeGpsAndFreshness(meta.inventoryId, meta);
  const id = await nextId("PRF");

  const doc = await Proof.create({
    _id: id,
    campaignId: wo.campaignId,
    bookingId: wo.bookingId,
    workOrderId: wo._id,
    vendorId: wo.vendorId,
    inventoryId: meta.inventoryId,
    scheduleId: meta.scheduleId ?? null,
    layer: "l1_installation",
    type: meta.photoStage,
    fileId: stored._id,
    mime: stored.mime,
    sha256: stored.sha256,
    uploadedAt: geo.uploadedAt,
    capturedAt: geo.capturedAt,
    lat: geo.hasGps ? meta.lat : null,
    lng: geo.hasGps ? meta.lng : null,
    accuracyM: geo.hasGps ? (meta.accuracyM ?? null) : null,
    gpsSource: geo.hasGps ? "device" : "none",
    distanceM: geo.distanceM,
    gpsWithinTolerance: geo.gpsWithinTolerance,
    freshnessOk: geo.freshnessOk,
    clockSkewWarning: geo.clockSkewWarning,
    uploadedBy: u.userId,
    note: meta.note ?? null,
    replacesProofId: meta.replacesProofId ?? null,
  });

  // Update matching ProofSchedule slot if one is open/rejected for this stage
  const slot = meta.scheduleId
    ? await ProofSchedule.findOne({ _id: meta.scheduleId, workOrderId: wo._id, inventoryId: meta.inventoryId }).lean()
    : await ProofSchedule.findOne({
        workOrderId: wo._id,
        inventoryId: meta.inventoryId,
        type: meta.photoStage,
        status: { $in: ["due", "rejected"] },
      })
        .sort({ dueDate: 1 })
        .lean();
  if (slot && slot.status !== "verified") {
    await ProofSchedule.updateOne(
      { _id: slot._id },
      { $set: { latestProofId: id, status: "uploaded" } },
    );
  }

  await audit(req, {
    action: "verification.l1.upload",
    entity: "proof",
    entityId: id,
    after: {
      campaignId: wo.campaignId,
      workOrderId: wo._id,
      inventoryId: meta.inventoryId,
      photoStage: meta.photoStage,
      sha256: stored.sha256,
      distanceM: geo.distanceM,
      gpsWithinTolerance: geo.gpsWithinTolerance,
      freshnessOk: geo.freshnessOk,
    },
  });

  return {
    proofId: doc._id,
    campaignId: doc.campaignId,
    bookingId: doc.bookingId,
    workOrderId: doc.workOrderId,
    inventoryId: doc.inventoryId,
    layer: doc.layer,
    type: doc.type,
    sha256: doc.sha256,
    url: signFileUrl(cfg, doc.fileId),
    mime: doc.mime,
    uploadedAt: doc.uploadedAt,
    capturedAt: doc.capturedAt,
    gpsSource: doc.gpsSource,
    distanceM: doc.distanceM,
    gpsWithinTolerance: doc.gpsWithinTolerance,
    freshnessOk: doc.freshnessOk,
    clockSkewWarning: doc.clockSkewWarning,
    gpsLabel: gpsLabel({
      gpsSource: doc.gpsSource as "device" | "none",
      distanceM: doc.distanceM,
      accuracyM: doc.accuracyM,
    }),
    status: doc.status,
    note: doc.note,
  };
}

export async function saveL1Checklist(req: Request, input: L1ChecklistSaveInput) {
  const wo = await WorkOrder.findById(input.workOrderId).lean();
  const u = req.user!;
  if (!wo || (!isStaffRole(u.role) && !(u.role === "vendor" && u.orgId === wo.vendorId))) {
    throw notFound("Work order not found");
  }
  if (!wo.campaignId) throw new AppError(409, "CONFLICT", "Work order has no campaign yet");
  if (!wo.items.some((i) => i.inventoryId === input.inventoryId)) {
    throw badRequest("Inventory asset is not part of this work order");
  }

  const saved = await InstallationChecklist.findOneAndUpdate(
    { workOrderId: wo._id, inventoryId: input.inventoryId },
    {
      $set: {
        campaignId: wo.campaignId,
        bookingId: wo.bookingId,
        workOrderId: wo._id,
        vendorId: wo.vendorId,
        inventoryId: input.inventoryId,
        ...input.checklist,
        remarks: input.checklist.remarks ?? null,
        savedBy: u.userId,
        savedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();

  await audit(req, {
    action: "verification.l1.checklist",
    entity: "work_order",
    entityId: wo._id,
    after: {
      campaignId: wo.campaignId,
      inventoryId: input.inventoryId,
      checklist: input.checklist,
    },
  });

  return saved;
}

/* ========================================================================== */
/* Layer 2 — Media Owner / Authorized Vendor All Clear                        */
/* ========================================================================== */

export async function initAllClear(req: Request, input: AllClearInitInput) {
  const c = await Campaign.findById(input.campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const booking = await Booking.findById(c.bookingId).lean();
  if (!booking || !booking.items.some((i) => i.inventoryId === input.inventoryId)) {
    throw badRequest("Site is not part of this campaign's booking");
  }
  const inv = await Inventory.findById(input.inventoryId).select("vendorId").lean();
  if (!inv) throw notFound("Inventory asset not found");

  const defaultWindow = Number((await getSetting("all_clear.window_days")) ?? DEFAULT_ALL_CLEAR_WINDOW_DAYS);
  const windowDays = input.windowDays ?? defaultWindow;
  const dueDate = input.dueDate
    ? new Date(toDay(input.dueDate))
    : new Date(toDay(todayIST()) + windowDays * dayMs);

  const existing = await AllClearSubmission.findOne({
    campaignId: c._id,
    inventoryId: input.inventoryId,
  }).lean();
  if (existing) {
    return existing;
  }

  const id = await nextId("ALC");
  const created = await AllClearSubmission.create({
    _id: id,
    campaignId: c._id,
    bookingId: c.bookingId,
    inventoryId: input.inventoryId,
    ownerVendorId: inv.vendorId,
    assignedVendorId: input.assignedVendorId ?? inv.vendorId,
    windowDays,
    dueDate,
    status: "pending",
  });

  await audit(req, {
    action: "verification.l2.init",
    entity: "all_clear",
    entityId: id,
    after: {
      campaignId: c._id,
      inventoryId: input.inventoryId,
      dueDate: fromDay(dueDate.getTime()),
      windowDays,
    },
  });

  return created.toObject();
}

export async function submitAllClear(
  cfg: Config,
  req: Request,
  file: Express.Multer.File | undefined,
  meta: AllClearSubmitMetaInput,
) {
  if (!file) {
    throw badRequest("Attach a freshly captured All Clear site photo", {
      fieldErrors: { file: ["Attach a photo"] },
    });
  }

  const c = await Campaign.findById(meta.campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const booking = await Booking.findById(c.bookingId).lean();
  if (!booking || !booking.items.some((i) => i.inventoryId === meta.inventoryId)) {
    throw badRequest("Inventory asset is not part of this campaign");
  }

  const geo = await computeGpsAndFreshness(meta.inventoryId, meta);
  const u = req.user!;

  // Blueprint Rule #10: Media Owner OR Media Vendor with Admin-approved active OAZ (canSubmitAllClear: true)
  let authorityBasis: "media_owner" | "authorized_vendor" | "admin_on_behalf" = "admin_on_behalf";
  let ownerAuthorizationId: string | null = null;
  let submittedByVendorId: string | null = null;

  if (u.role === "vendor") {
    if (!u.orgId) throw notFound("Vendor profile not found");
    submittedByVendorId = u.orgId;
    const isMediaOwner = geo.inv.vendorId === u.orgId && geo.inv.ownership === "owned";
    if (isMediaOwner) {
      authorityBasis = "media_owner";
    } else {
      const authorized = await hasActiveAllClearAuthority(u.orgId, meta.inventoryId);
      if (!authorized) {
        throw new AppError(
          403,
          "ALL_CLEAR_UNAUTHORIZED",
          "Only the verified Media Owner or a Media Vendor with an active Admin-approved Owner Authorization (canSubmitAllClear) can submit Layer 2 All Clear",
        );
      }
      const now = new Date();
      const authDoc = await OwnerAuthorization.findOne({
        ownerVendorId: geo.inv.vendorId,
        authorizedVendorId: u.orgId,
        status: "approved",
        canSubmitAllClear: true,
        validFrom: { $lte: now },
        validTo: { $gte: now },
        $or: [{ scope: "all_owner_assets" }, { inventoryIds: meta.inventoryId }],
      })
        .select("_id")
        .lean();
      authorityBasis = "authorized_vendor";
      ownerAuthorizationId = authDoc?._id ?? null;
    }
  } else if (!isStaffRole(u.role)) {
    throw forbidden("Not authorized to submit Layer 2 All Clear");
  }

  // Hard Hash-Reuse Block: Layer 2 CANNOT reuse any Layer 1 installation photo SHA-256
  const fileHash = sha256Buf(file.buffer);
  const l1Reuse = await Proof.exists({
    campaignId: c._id,
    layer: "l1_installation",
    sha256: fileHash,
  });
  if (l1Reuse) {
    throw new AppError(
      409,
      "L1_HASH_REUSE_BLOCKED",
      "Layer 2 All Clear cannot reuse a Layer 1 installation photo (matching SHA-256 detected). Upload a fresh owner verification photo.",
    );
  }

  let doc = await AllClearSubmission.findOne({
    campaignId: c._id,
    inventoryId: meta.inventoryId,
  });
  if (doc && doc.status === "verified") {
    throw new AppError(409, "INVALID_TRANSITION", "Layer 2 All Clear is already verified for this site");
  }

  const stored = await saveUpload(cfg, file.buffer, {
    kind: "proof",
    allowed: PROOF_MIME,
    maxBytes: MAX_PROOF_BYTES,
    encryptAtRest: false,
    ownerUserId: u.userId,
    vendorId: submittedByVendorId ?? geo.inv.vendorId,
    originalName: file.originalname,
  });

  const historyEntry = {
    fileId: stored._id,
    mime: stored.mime,
    sha256: stored.sha256,
    uploadedAt: geo.uploadedAt,
    capturedAt: geo.capturedAt,
    lat: geo.hasGps ? meta.lat : null,
    lng: geo.hasGps ? meta.lng : null,
    accuracyM: geo.hasGps ? (meta.accuracyM ?? null) : null,
    gpsSource: (geo.hasGps ? "device" : "none") as "device" | "none",
    distanceM: geo.distanceM,
    gpsWithinTolerance: geo.gpsWithinTolerance,
    freshnessOk: geo.freshnessOk,
    submittedByUserId: u.userId,
    submittedByVendorId,
    note: meta.confirmationNote,
  };

  if (!doc) {
    const windowDays = Number((await getSetting("all_clear.window_days")) ?? DEFAULT_ALL_CLEAR_WINDOW_DAYS);
    const id = await nextId("ALC");
    doc = await AllClearSubmission.create({
      _id: id,
      campaignId: c._id,
      bookingId: c.bookingId,
      inventoryId: meta.inventoryId,
      workOrderId: meta.workOrderId ?? null,
      ownerVendorId: geo.inv.vendorId,
      assignedVendorId: submittedByVendorId ?? geo.inv.vendorId,
      submittedByVendorId,
      submittedByUserId: u.userId,
      authorityBasis,
      ownerAuthorizationId,
      windowDays,
      dueDate: new Date(toDay(todayIST()) + windowDays * dayMs),
      status: "submitted",
      fileId: stored._id,
      mime: stored.mime,
      sha256: stored.sha256,
      uploadedAt: geo.uploadedAt,
      capturedAt: geo.capturedAt,
      lat: geo.hasGps ? meta.lat : null,
      lng: geo.hasGps ? meta.lng : null,
      accuracyM: geo.hasGps ? (meta.accuracyM ?? null) : null,
      gpsSource: geo.hasGps ? "device" : "none",
      distanceM: geo.distanceM,
      gpsWithinTolerance: geo.gpsWithinTolerance,
      freshnessOk: geo.freshnessOk,
      confirmationNote: meta.confirmationNote,
      conditionOk: meta.conditionOk,
      submissions: [historyEntry],
    });
  } else {
    const from = doc.status as AllClearStatus;
    if (!ALL_CLEAR_TRANSITIONS[from].includes("submitted") && from !== "submitted") {
      throw new AppError(409, "INVALID_TRANSITION", `Cannot submit All Clear from status ${from}`);
    }
    doc.workOrderId = meta.workOrderId ?? doc.workOrderId;
    doc.submittedByVendorId = submittedByVendorId;
    doc.submittedByUserId = u.userId;
    doc.authorityBasis = authorityBasis;
    doc.ownerAuthorizationId = ownerAuthorizationId;
    doc.status = "submitted";
    doc.fileId = stored._id;
    doc.mime = stored.mime;
    doc.sha256 = stored.sha256;
    doc.uploadedAt = geo.uploadedAt;
    doc.capturedAt = geo.capturedAt;
    doc.lat = geo.hasGps ? (meta.lat ?? null) : null;
    doc.lng = geo.hasGps ? (meta.lng ?? null) : null;
    doc.accuracyM = geo.hasGps ? (meta.accuracyM ?? null) : null;
    doc.gpsSource = geo.hasGps ? "device" : "none";
    doc.distanceM = geo.distanceM;
    doc.gpsWithinTolerance = geo.gpsWithinTolerance;
    doc.freshnessOk = geo.freshnessOk;
    doc.confirmationNote = meta.confirmationNote;
    doc.conditionOk = meta.conditionOk;
    doc.rejectReason = null;
    doc.submissions.push(historyEntry);
    await doc.save();
  }

  await audit(req, {
    action: "verification.l2.submit",
    entity: "all_clear",
    entityId: doc._id,
    after: {
      campaignId: c._id,
      inventoryId: meta.inventoryId,
      authorityBasis,
      ownerAuthorizationId,
      sha256: stored.sha256,
      distanceM: geo.distanceM,
      gpsWithinTolerance: geo.gpsWithinTolerance,
    },
  });

  return formatAllClear(cfg, doc.toObject());
}

export async function decideAllClear(
  cfg: Config,
  req: Request,
  allClearId: string,
  input: AllClearDecisionInput,
) {
  const doc = await AllClearSubmission.findById(allClearId);
  if (!doc) throw notFound("All Clear submission not found");

  const from = doc.status as AllClearStatus;
  const to: AllClearStatus = input.decision === "verify" ? "verified" : "rejected";
  if (!ALL_CLEAR_TRANSITIONS[from].includes(to)) {
    throw new AppError(409, "INVALID_TRANSITION", `Cannot ${input.decision} All Clear when status is ${from}`);
  }

  doc.status = to;
  doc.decidedBy = req.user!.userId;
  doc.decidedAt = new Date();
  doc.rejectReason = input.decision === "reject" ? (input.reason ?? null) : null;
  await doc.save();

  // If verifying an All Clear that previously had an auto-opened overdue exception, resolve that exception cleanly
  if (to === "verified" && doc.overdueExceptionId) {
    await Issue.updateOne(
      { _id: doc.overdueExceptionId, status: { $ne: "resolved" } },
      {
        $set: {
          status: "resolved",
          resolutionNote: `Resolved upon Layer 2 All Clear verification (${doc._id})`,
          resolvedAt: new Date(),
          resolvedBy: req.user!.userId,
        },
      },
    );
  }

  await audit(req, {
    action: `verification.l2.${input.decision}`,
    entity: "all_clear",
    entityId: doc._id,
    before: { status: from },
    after: { status: to },
    reason: input.reason ?? null,
  });

  return formatAllClear(cfg, doc.toObject());
}

/**
 * Background SLA check (Blueprint Rule #9):
 * Marks expired All Clear submissions as OVERDUE, escalates with notifications,
 * and opens a mandatory blocking exception ticket. NEVER auto-clears!
 */
export async function checkOverdueAllClears() {
  const now = new Date();
  const overdue = await AllClearSubmission.find({
    status: { $in: ["pending", "rejected", "overdue"] },
    dueDate: { $lt: now },
  });

  const admins = await User.find({ role: { $in: ["admin", "monitoring_manager"] }, status: "active" })
    .select("_id email mobile")
    .lean();

  let escalated = 0;
  let exceptionsOpened = 0;

  for (const doc of overdue) {
    const prevStatus = doc.status;
    if (doc.status !== "overdue") {
      doc.status = "overdue";
    }
    doc.remindersSent = (doc.remindersSent ?? 0) + 1;
    doc.lastEscalatedAt = now;

    if (!doc.overdueExceptionId) {
      const issId = await nextId("ISS");
      await Issue.create({
        _id: issId,
        campaignId: doc.campaignId,
        bookingId: doc.bookingId,
        workOrderId: doc.workOrderId ?? null,
        inventoryId: doc.inventoryId,
        layer: "l2_all_clear",
        severity: "mandatory",
        blocksVerification: true,
        raisedBy: "SYSTEM",
        raisedByRole: "system",
        category: "all_clear_overdue",
        description: `Layer 2 Owner All Clear (${doc._id}) for site ${doc.inventoryId} missed its SLA deadline (${fromDay(doc.dueDate.getTime())}). Silence never auto-clears — obtain explicit owner verification.`,
        status: "open",
      });
      doc.overdueExceptionId = issId;
      exceptionsOpened += 1;
    }

    await doc.save();

    await audit(null, {
      action: "verification.l2.overdue_escalated",
      entity: "all_clear",
      entityId: doc._id,
      before: { status: prevStatus },
      after: {
        status: "overdue",
        overdueExceptionId: doc.overdueExceptionId,
        remindersSent: doc.remindersSent,
      },
      userId: null,
      role: "system",
    });

    const vendorUsers = await User.find({ orgId: doc.assignedVendorId ?? doc.ownerVendorId })
      .select("_id email mobile")
      .lean();
    const recipients = [...vendorUsers, ...admins].map((u) => ({
      userId: u._id,
      email: u.email,
      mobile: u.mobile,
    }));
    if (recipients.length > 0) {
      await notify("all_clear.overdue", recipients, {
        allClearId: doc._id,
        campaignId: doc.campaignId,
        inventoryId: doc.inventoryId,
        dueDate: fromDay(doc.dueDate.getTime()),
        exceptionId: doc.overdueExceptionId,
      });
    }
    escalated += 1;
  }

  return { processedCount: escalated, escalated, exceptionsOpened };
}

/* ========================================================================== */
/* Layer 3 — Independent Monitoring (Hard Conflict-of-Interest Guard)         */
/* ========================================================================== */

export async function submitMonitoringInspection(
  cfg: Config,
  req: Request,
  file: Express.Multer.File | undefined,
  meta: MonitoringSubmitMetaInput,
) {
  if (!file) {
    throw badRequest("Attach a freshly captured monitoring inspection photo", {
      fieldErrors: { file: ["Attach a photo"] },
    });
  }

  const c = await Campaign.findById(meta.campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const booking = await Booking.findById(c.bookingId).lean();
  if (!booking || !booking.items.some((i) => i.inventoryId === meta.inventoryId)) {
    throw badRequest("Inventory asset is not part of this campaign");
  }

  const u = req.user!;
  const geo = await computeGpsAndFreshness(meta.inventoryId, meta);

  // Resolve ALL installer organization(s) for this (campaignId, inventoryId)
  const [installWos, l1Proofs] = await Promise.all([
    WorkOrder.find({
      bookingId: c.bookingId,
      status: { $ne: "cancelled" },
      workOrderType: { $in: ["installation", "media_booking", "corrective_action"] },
      "items.inventoryId": meta.inventoryId,
    })
      .select("vendorId")
      .lean(),
    Proof.find({
      campaignId: c._id,
      inventoryId: meta.inventoryId,
      layer: "l1_installation",
    })
      .select("vendorId")
      .lean(),
  ]);
  const installerVendorIds = [
    ...new Set([
      ...installWos.map((w) => w.vendorId),
      ...l1Proofs.map((p) => p.vendorId),
    ]),
  ];

  // Hard Conflict-of-Interest Block: Installer org CANNOT perform Layer 3 Independent Monitoring on the same site
  const monitoringVendorId = u.role === "vendor" ? u.orgId : null;
  if (monitoringVendorId && installerVendorIds.includes(monitoringVendorId)) {
    throw new AppError(
      403,
      "CONFLICT_OF_INTEREST",
      "Conflict of interest: the organization that installed this site cannot submit Layer 3 Independent Monitoring verification for the same asset",
    );
  }
  if (u.role === "vendor") {
    if (!monitoringVendorId) throw notFound("Vendor profile not found");
    const [hasMonitoringWo, vendorDoc] = await Promise.all([
      WorkOrder.exists({
        bookingId: c.bookingId,
        vendorId: monitoringVendorId,
        workOrderType: "independent_monitoring",
        status: { $ne: "cancelled" },
      }),
      Vendor.findById(monitoringVendorId).select("kycStatus categories categoryApprovals").lean(),
    ]);
    const isApprovedMonitoringPartner =
      vendorDoc?.kycStatus === "approved" &&
      ((vendorDoc.categoryApprovals ?? []).some(
        (ca: { category: string; status: string }) =>
          ca.category === "monitoring_partner" && ca.status === "approved",
      ) ||
        (vendorDoc.categories ?? []).includes("monitoring_partner"));
    if (!hasMonitoringWo && !isApprovedMonitoringPartner) {
      throw forbidden(
        "Only an assigned independent monitoring partner or approved Monitoring Partner organization can submit Layer 3 inspection",
      );
    }
  }

  // Hard Hash-Reuse Block: Cannot reuse any Layer 1 or Layer 2 photo hash
  const fileHash = sha256Buf(file.buffer);
  const [l1Dup, l2Dup] = await Promise.all([
    Proof.exists({ campaignId: c._id, sha256: fileHash }),
    AllClearSubmission.exists({
      campaignId: c._id,
      $or: [{ sha256: fileHash }, { "submissions.sha256": fileHash }],
    }),
  ]);
  if (l1Dup || l2Dup) {
    throw new AppError(
      409,
      "PHOTO_HASH_REUSE_BLOCKED",
      "Layer 3 Independent Monitoring cannot reuse Layer 1 or Layer 2 photos; upload a freshly captured inspection photo",
    );
  }

  let doc = await MonitoringInspection.findOne({
    campaignId: c._id,
    inventoryId: meta.inventoryId,
  });
  if (doc && doc.status === "verified") {
    throw new AppError(409, "INVALID_TRANSITION", "Layer 3 monitoring inspection is already verified for this site");
  }

  const stored = await saveUpload(cfg, file.buffer, {
    kind: "proof",
    allowed: PROOF_MIME,
    maxBytes: MAX_PROOF_BYTES,
    encryptAtRest: false,
    ownerUserId: u.userId,
    vendorId: monitoringVendorId ?? undefined,
    originalName: file.originalname,
  });

  const historyEntry = {
    fileId: stored._id,
    mime: stored.mime,
    sha256: stored.sha256,
    uploadedAt: geo.uploadedAt,
    capturedAt: geo.capturedAt,
    lat: geo.hasGps ? meta.lat : null,
    lng: geo.hasGps ? meta.lng : null,
    accuracyM: geo.hasGps ? (meta.accuracyM ?? null) : null,
    gpsSource: (geo.hasGps ? "device" : "none") as "device" | "none",
    distanceM: geo.distanceM,
    gpsWithinTolerance: geo.gpsWithinTolerance,
    freshnessOk: geo.freshnessOk,
    submittedByUserId: u.userId,
    submittedByVendorId: monitoringVendorId,
    note: meta.findings,
  };

  if (!doc) {
    const id = await nextId("MON");
    doc = await MonitoringInspection.create({
      _id: id,
      campaignId: c._id,
      bookingId: c.bookingId,
      inventoryId: meta.inventoryId,
      workOrderId: meta.workOrderId ?? null,
      monitoringVendorId,
      submittedByUserId: u.userId,
      installerVendorIds,
      status: "submitted",
      fileId: stored._id,
      mime: stored.mime,
      sha256: stored.sha256,
      uploadedAt: geo.uploadedAt,
      capturedAt: geo.capturedAt,
      lat: geo.hasGps ? meta.lat : null,
      lng: geo.hasGps ? meta.lng : null,
      accuracyM: geo.hasGps ? (meta.accuracyM ?? null) : null,
      gpsSource: geo.hasGps ? "device" : "none",
      distanceM: geo.distanceM,
      gpsWithinTolerance: geo.gpsWithinTolerance,
      freshnessOk: geo.freshnessOk,
      visibilityRating: meta.visibilityRating,
      illuminationWorking: meta.illuminationWorking,
      damageObserved: meta.damageObserved,
      obstructionObserved: meta.obstructionObserved,
      findings: meta.findings,
      submissions: [historyEntry],
    });
  } else {
    const from = doc.status as MonitoringStatus;
    if (!MONITORING_TRANSITIONS[from].includes("submitted") && from !== "submitted") {
      throw new AppError(409, "INVALID_TRANSITION", `Cannot submit monitoring from status ${from}`);
    }
    doc.workOrderId = meta.workOrderId ?? doc.workOrderId;
    doc.monitoringVendorId = monitoringVendorId;
    doc.submittedByUserId = u.userId;
    doc.installerVendorIds = installerVendorIds;
    doc.status = "submitted";
    doc.fileId = stored._id;
    doc.mime = stored.mime;
    doc.sha256 = stored.sha256;
    doc.uploadedAt = geo.uploadedAt;
    doc.capturedAt = geo.capturedAt;
    doc.lat = geo.hasGps ? (meta.lat ?? null) : null;
    doc.lng = geo.hasGps ? (meta.lng ?? null) : null;
    doc.accuracyM = geo.hasGps ? (meta.accuracyM ?? null) : null;
    doc.gpsSource = geo.hasGps ? "device" : "none";
    doc.distanceM = geo.distanceM;
    doc.gpsWithinTolerance = geo.gpsWithinTolerance;
    doc.freshnessOk = geo.freshnessOk;
    doc.visibilityRating = meta.visibilityRating;
    doc.illuminationWorking = meta.illuminationWorking;
    doc.damageObserved = meta.damageObserved;
    doc.obstructionObserved = meta.obstructionObserved;
    doc.findings = meta.findings;
    doc.rejectReason = null;
    doc.submissions.push(historyEntry);
    await doc.save();
  }

  await audit(req, {
    action: "verification.l3.submit",
    entity: "monitoring_inspection",
    entityId: doc._id,
    after: {
      campaignId: c._id,
      inventoryId: meta.inventoryId,
      monitoringVendorId,
      installerVendorIds,
      sha256: stored.sha256,
      visibilityRating: meta.visibilityRating,
      damageObserved: meta.damageObserved,
    },
  });

  return formatMonitoring(cfg, doc.toObject());
}

export async function decideMonitoringInspection(
  cfg: Config,
  req: Request,
  monitoringId: string,
  input: MonitoringDecisionInput,
) {
  const doc = await MonitoringInspection.findById(monitoringId);
  if (!doc) throw notFound("Monitoring inspection not found");

  const from = doc.status as MonitoringStatus;
  const to: MonitoringStatus = input.decision === "verify" ? "verified" : "rejected";
  if (!MONITORING_TRANSITIONS[from].includes(to)) {
    throw new AppError(409, "INVALID_TRANSITION", `Cannot ${input.decision} monitoring inspection when status is ${from}`);
  }

  doc.status = to;
  doc.decidedBy = req.user!.userId;
  doc.decidedAt = new Date();
  doc.rejectReason = input.decision === "reject" ? (input.reason ?? null) : null;
  await doc.save();

  await audit(req, {
    action: `verification.l3.${input.decision}`,
    entity: "monitoring_inspection",
    entityId: doc._id,
    before: { status: from },
    after: { status: to },
    reason: input.reason ?? null,
  });

  return formatMonitoring(cfg, doc.toObject());
}

/* ========================================================================== */
/* Exceptions & Corrective Work Orders (History Preserved)                    */
/* ========================================================================== */

export async function createVerificationException(
  req: Request,
  campaignId: string,
  input: ExceptionCreateInput,
) {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");

  let wo: { _id: string; status: string } | null = null;
  if (input.workOrderId) {
    wo = await WorkOrder.findOne({ _id: input.workOrderId, bookingId: c.bookingId })
      .select("_id status")
      .lean();
    if (!wo) throw notFound("Work order not found on this campaign");
  }

  const id = await nextId("ISS");
  const blocksVerification = input.severity === "mandatory";
  const issue = await Issue.create({
    _id: id,
    campaignId: c._id,
    bookingId: c.bookingId,
    workOrderId: wo?._id ?? null,
    inventoryId: input.inventoryId ?? null,
    layer: input.layer,
    severity: input.severity,
    blocksVerification,
    linkedProofIds: input.linkedProofIds,
    raisedBy: req.user!.userId,
    raisedByRole: req.user!.role,
    category: input.category,
    description: input.description,
    dueDate: input.dueDate ? new Date(toDay(input.dueDate)) : null,
    status: "open",
  });

  if (wo && canRaiseIssueFrom(wo.status as WorkOrderStatus)) {
    await WorkOrder.updateOne(
      { _id: wo._id, status: wo.status as never },
      { $set: { status: "issue_raised", previousStatus: wo.status as never } },
    );
    await ExecutionUpdate.create({
      workOrderId: wo._id,
      fromStatus: wo.status as never,
      status: "issue_raised",
      note: `${id}: ${input.description.slice(0, 200)}`,
      byUser: req.user!.userId,
    });
  }

  await audit(req, {
    action: "exception.create",
    entity: "issue",
    entityId: id,
    after: {
      campaignId: c._id,
      inventoryId: input.inventoryId ?? null,
      layer: input.layer,
      severity: input.severity,
      blocksVerification,
      category: input.category,
    },
  });

  return issue.toObject();
}

/**
 * Spawns a linked Corrective Work Order (`workOrderType: "corrective_action"`)
 * while strictly preserving ALL existing Proof records and history.
 */
export async function spawnCorrectiveWorkOrder(
  req: Request,
  issueId: string,
  input: CorrectiveWorkOrderInput,
) {
  const issue = await Issue.findById(issueId);
  if (!issue) throw notFound("Exception/issue not found");
  if (issue.status === "resolved") {
    throw new AppError(409, "CONFLICT", "Cannot spawn a corrective work order for a resolved issue");
  }

  const [booking, vendor] = await Promise.all([
    Booking.findById(issue.bookingId).lean(),
    Vendor.findById(input.vendorId).select("_id legalName").lean(),
  ]);
  if (!booking) throw notFound("Booking not found");
  if (!vendor) throw notFound("Target partner vendor not found");

  const targetIds =
    input.inventoryIds && input.inventoryIds.length > 0
      ? input.inventoryIds
      : issue.inventoryId
        ? [issue.inventoryId]
        : booking.items.map((i) => i.inventoryId);

  const items = booking.items.filter((i) => targetIds.includes(i.inventoryId));
  if (!items.length) throw badRequest("No matching campaign sites found for corrective work order");

  const woId = await nextId("WO");
  const wo = await WorkOrder.create({
    _id: woId,
    bookingId: booking._id,
    campaignId: issue.campaignId,
    vendorId: input.vendorId,
    workOrderType: "corrective_action",
    parentWorkOrderId: issue.workOrderId ?? null,
    items,
    instructions: `[Corrective for ${issue._id}] ${input.instructions}`,
    status: "scheduled",
    dueDate: input.dueDate ? new Date(toDay(input.dueDate)) : null,
    issuedBy: req.user!.userId,
  });

  const scheduleRows = items.flatMap((it) =>
    proofScheduleFor(fromDay(it.from.getTime()), fromDay(it.to.getTime())).map((s) => ({
      campaignId: issue.campaignId,
      bookingId: booking._id,
      workOrderId: woId,
      vendorId: input.vendorId,
      inventoryId: it.inventoryId,
      type: s.type,
      dueDate: new Date(toDay(s.dueDate)),
    })),
  );
  if (scheduleRows.length) await ProofSchedule.insertMany(scheduleRows);

  issue.correctiveWorkOrderId = woId;
  if (issue.status === "open") issue.status = "in_progress";
  await issue.save();

  await audit(req, {
    action: "workorder.corrective.create",
    entity: "work_order",
    entityId: woId,
    after: {
      issueId: issue._id,
      parentWorkOrderId: issue.workOrderId ?? null,
      bookingId: booking._id,
      campaignId: issue.campaignId,
      vendorId: input.vendorId,
      workOrderType: "corrective_action",
    },
  });

  const vUser = await User.findOne({ orgId: input.vendorId }).select("_id email mobile").lean();
  if (vUser) {
    await notify("workorder.issued", [{ userId: vUser._id, email: vUser.email, mobile: vUser.mobile }], {
      workOrderId: woId,
      bookingId: booking._id,
      instructions: wo.instructions,
    });
  }

  return {
    workOrderId: wo._id,
    workOrderType: wo.workOrderType,
    parentWorkOrderId: wo.parentWorkOrderId,
    issueId: issue._id,
    vendorId: wo.vendorId,
    status: wo.status,
    instructions: wo.instructions,
  };
}

/* ========================================================================== */
/* Three-Layer Summary & Final Verification Gate                              */
/* ========================================================================== */

function formatAllClear(cfg: Config, doc: Record<string, any>) {
  return {
    allClearId: doc._id,
    campaignId: doc.campaignId,
    bookingId: doc.bookingId,
    inventoryId: doc.inventoryId,
    workOrderId: doc.workOrderId ?? null,
    ownerVendorId: doc.ownerVendorId,
    assignedVendorId: doc.assignedVendorId ?? null,
    submittedByVendorId: doc.submittedByVendorId ?? null,
    authorityBasis: doc.authorityBasis ?? null,
    ownerAuthorizationId: doc.ownerAuthorizationId ?? null,
    windowDays: doc.windowDays,
    dueDate: doc.dueDate ? fromDay(new Date(doc.dueDate).getTime()) : null,
    status: doc.status as AllClearStatus,
    url: doc.fileId ? signFileUrl(cfg, doc.fileId) : null,
    fileId: doc.fileId ?? null,
    mime: doc.mime ?? null,
    sha256: doc.sha256 ?? null,
    uploadedAt: doc.uploadedAt ?? null,
    capturedAt: doc.capturedAt ?? null,
    distanceM: doc.distanceM ?? null,
    gpsWithinTolerance: doc.gpsWithinTolerance ?? null,
    freshnessOk: doc.freshnessOk ?? true,
    gpsLabel: gpsLabel({
      gpsSource: (doc.gpsSource ?? "none") as "device" | "none",
      distanceM: doc.distanceM ?? null,
      accuracyM: doc.accuracyM ?? null,
    }),
    confirmationNote: doc.confirmationNote ?? null,
    conditionOk: doc.conditionOk ?? true,
    decidedBy: doc.decidedBy ?? null,
    decidedAt: doc.decidedAt ?? null,
    rejectReason: doc.rejectReason ?? null,
    remindersSent: doc.remindersSent ?? 0,
    overdueExceptionId: doc.overdueExceptionId ?? null,
    attemptsCount: Array.isArray(doc.submissions) ? doc.submissions.length : 0,
  };
}

function formatMonitoring(cfg: Config, doc: Record<string, any>) {
  return {
    monitoringId: doc._id,
    campaignId: doc.campaignId,
    bookingId: doc.bookingId,
    inventoryId: doc.inventoryId,
    workOrderId: doc.workOrderId ?? null,
    monitoringVendorId: doc.monitoringVendorId ?? null,
    installerVendorIds: doc.installerVendorIds ?? [],
    status: doc.status as MonitoringStatus,
    url: doc.fileId ? signFileUrl(cfg, doc.fileId) : null,
    fileId: doc.fileId ?? null,
    mime: doc.mime ?? null,
    sha256: doc.sha256 ?? null,
    uploadedAt: doc.uploadedAt ?? null,
    capturedAt: doc.capturedAt ?? null,
    distanceM: doc.distanceM ?? null,
    gpsWithinTolerance: doc.gpsWithinTolerance ?? null,
    freshnessOk: doc.freshnessOk ?? true,
    gpsLabel: gpsLabel({
      gpsSource: (doc.gpsSource ?? "none") as "device" | "none",
      distanceM: doc.distanceM ?? null,
      accuracyM: doc.accuracyM ?? null,
    }),
    visibilityRating: doc.visibilityRating ?? 5,
    illuminationWorking: doc.illuminationWorking ?? true,
    damageObserved: doc.damageObserved ?? false,
    obstructionObserved: doc.obstructionObserved ?? false,
    findings: doc.findings ?? null,
    decidedBy: doc.decidedBy ?? null,
    decidedAt: doc.decidedAt ?? null,
    rejectReason: doc.rejectReason ?? null,
    attemptsCount: Array.isArray(doc.submissions) ? doc.submissions.length : 0,
  };
}

export async function buildCampaignVerificationSummary(cfg: Config, campaignId: string, audience: "admin" | "vendor" | "client" = "admin") {
  const c = await Campaign.findById(campaignId).lean();
  if (!c) throw notFound("Campaign not found");
  const booking = await Booking.findById(c.bookingId).lean();
  if (!booking) throw notFound("Booking not found");

  const [proofs, checklists, allClears, monitorings, issues, workOrders, minBeforeSetting, minAfterSetting] =
    await Promise.all([
      Proof.find({ campaignId: c._id }).sort({ uploadedAt: 1 }).lean(),
      InstallationChecklist.find({ campaignId: c._id }).lean(),
      AllClearSubmission.find({ campaignId: c._id }).lean(),
      MonitoringInspection.find({ campaignId: c._id }).lean(),
      Issue.find({ campaignId: c._id }).sort({ createdAt: -1 }).lean(),
      WorkOrder.find({ bookingId: c.bookingId }).sort({ createdAt: 1 }).lean(),
      getSetting("verification.l1_min_before"),
      getSetting("verification.l1_min_after"),
    ]);

  const minBefore = Number(minBeforeSetting ?? L1_DEFAULT_MIN_BEFORE);
  const minAfter = Number(minAfterSetting ?? L1_DEFAULT_MIN_AFTER);
  const l3Required = Boolean(c.layer3Required);

  const openCampaignMandatoryExceptions = issues.filter(
    (i) => i.status !== "resolved" && i.blocksVerification && !i.inventoryId,
  );

  const sites = booking.items.map((item) => {
    const siteProofs = proofs.filter(
      (p) => p.inventoryId === item.inventoryId && (p.layer ?? "l1_installation") === "l1_installation",
    );
    const beforeAll = siteProofs.filter((p) => p.type === "before" && p.status !== "rejected");
    const afterAll = siteProofs.filter((p) => p.type === "after" && p.status !== "rejected");
    const beforeVerified = siteProofs.filter((p) => p.type === "before" && p.status === "verified");
    const afterVerified = siteProofs.filter((p) => p.type === "after" && p.status === "verified");

    const checklist = checklists.find((ch) => ch.inventoryId === item.inventoryId) ?? null;
    const allClear = allClears.find((a) => a.inventoryId === item.inventoryId) ?? null;
    const monitoring = monitorings.find((m) => m.inventoryId === item.inventoryId) ?? null;
    const siteOpenMandatory = issues.filter(
      (i) => i.inventoryId === item.inventoryId && i.status !== "resolved" && i.blocksVerification,
    );

    const evaluation = evaluateSiteVerification({
      inventoryId: item.inventoryId,
      l1BeforeCount: beforeAll.length,
      l1AfterCount: afterAll.length,
      l1BeforeVerifiedCount: beforeVerified.length,
      l1AfterVerifiedCount: afterVerified.length,
      l1ChecklistSaved: Boolean(checklist),
      l2Status: (allClear?.status as AllClearStatus) ?? "pending",
      l3Required,
      l3Status: l3Required ? ((monitoring?.status as MonitoringStatus) ?? "pending") : "not_required",
      openMandatoryExceptions: siteOpenMandatory.length,
      minBefore,
      minAfter,
    });

    const visibleProofs = (audience === "client" ? siteProofs.filter((p) => p.status === "verified") : siteProofs).map((p) => ({
      proofId: p._id,
      workOrderId: p.workOrderId,
      type: p.type,
      status: p.status,
      sha256: p.sha256 ?? null,
      fileId: p.fileId,
      url: signFileUrl(cfg, p.fileId),
      mime: p.mime,
      uploadedAt: p.uploadedAt,
      capturedAt: p.capturedAt ?? null,
      distanceM: p.distanceM ?? null,
      gpsWithinTolerance: p.gpsWithinTolerance ?? null,
      freshnessOk: p.freshnessOk ?? true,
      gpsLabel: gpsLabel({
        gpsSource: p.gpsSource as "device" | "none",
        distanceM: p.distanceM,
        accuracyM: p.accuracyM,
      }),
      replacesProofId: p.replacesProofId ?? null,
      ...(audience !== "client" ? { rejectReason: p.rejectReason ?? null, vendorId: p.vendorId } : {}),
    }));

    return {
      inventoryId: item.inventoryId,
      title: item.title,
      city: item.city,
      category: item.category,
      from: fromDay(item.from.getTime()),
      to: fromDay(item.to.getTime()),
      evaluation,
      layer1: {
        requiredBefore: minBefore,
        requiredAfter: minAfter,
        beforeUploaded: beforeAll.length,
        afterUploaded: afterAll.length,
        beforeVerified: beforeVerified.length,
        afterVerified: afterVerified.length,
        checklist: checklist
          ? {
              flexTensionOk: checklist.flexTensionOk,
              illuminationChecked: checklist.illuminationChecked,
              creativeMatchVerified: checklist.creativeMatchVerified,
              siteCleanlinessOk: checklist.siteCleanlinessOk,
              obstructionFree: checklist.obstructionFree,
              remarks: checklist.remarks ?? null,
              savedAt: checklist.savedAt,
            }
          : null,
        proofs: visibleProofs,
      },
      layer2: allClear ? formatAllClear(cfg, allClear) : null,
      layer3: monitoring ? formatMonitoring(cfg, monitoring) : null,
    };
  });

  const allBlockers = [
    ...sites.flatMap((s) => s.evaluation.blockers),
    ...openCampaignMandatoryExceptions.map(
      (i) => `Open mandatory campaign exception ${i._id} (${i.category})`,
    ),
  ];

  const correctiveWorkOrders = workOrders
    .filter((w) => w.workOrderType === "corrective_action")
    .map((w) => ({
      workOrderId: w._id,
      parentWorkOrderId: w.parentWorkOrderId ?? null,
      vendorId: w.vendorId,
      status: w.status,
      instructions: w.instructions,
      createdAt: w.createdAt,
    }));

  return {
    campaignId: c._id,
    bookingId: c.bookingId,
    clientId: c.clientId ?? null,
    campaignStatus: c.status,
    start: fromDay(c.start.getTime()),
    end: fromDay(c.end.getTime()),
    layer3Required: l3Required,
    finalVerificationStatus: c.finalVerificationStatus ?? "pending",
    finalVerifiedAt: c.finalVerifiedAt ?? null,
    finalVerifiedBy: c.finalVerifiedBy ?? null,
    finalOverrideReason: c.finalOverrideReason ?? null,
    readyForFinalVerification: allBlockers.length === 0,
    allBlockers,
    sites,
    exceptions: issues.map((i) => ({
      issueId: i._id,
      workOrderId: i.workOrderId ?? null,
      inventoryId: i.inventoryId ?? null,
      layer: i.layer ?? "general",
      severity: i.severity ?? "advisory",
      blocksVerification: Boolean(i.blocksVerification),
      correctiveWorkOrderId: i.correctiveWorkOrderId ?? null,
      linkedProofIds: i.linkedProofIds ?? [],
      category: i.category,
      status: i.status,
      description: i.description,
      resolutionNote: i.resolutionNote ?? null,
      resolvedAt: i.resolvedAt ?? null,
      createdAt: i.createdAt,
    })),
    correctiveWorkOrders,
  };
}

export async function getCampaignVerificationSummary(cfg: Config, req: Request, campaignId: string) {
  await assertCampaignAccess(req, campaignId);
  const audience = req.user!.role === "client" ? "client" : req.user!.role === "vendor" ? "vendor" : "admin";
  return buildCampaignVerificationSummary(cfg, campaignId, audience);
}

export async function updateCampaignVerificationConfig(
  req: Request,
  campaignId: string,
  input: CampaignVerificationConfigInput,
) {
  const c = await Campaign.findById(campaignId);
  if (!c) throw notFound("Campaign not found");
  const before = { layer3Required: Boolean(c.layer3Required) };
  c.layer3Required = input.layer3Required;
  await c.save();

  await audit(req, {
    action: "campaign.verification.config",
    entity: "campaign",
    entityId: c._id,
    before,
    after: { layer3Required: c.layer3Required },
    reason: input.reason ?? null,
  });

  return { campaignId: c._id, layer3Required: c.layer3Required };
}

export async function finalizeCampaignVerification(
  cfg: Config,
  req: Request,
  campaignId: string,
  input: FinalVerificationInput,
) {
  const summary = await buildCampaignVerificationSummary(cfg, campaignId, "admin");

  if (!summary.readyForFinalVerification) {
    if (!input.overrideIncomplete) {
      throw new AppError(
        409,
        "VERIFICATION_INCOMPLETE",
        "Final verification blocked: resolve all mandatory verification layers and open exceptions first",
        { blockers: summary.allBlockers },
      );
    }
    // Blueprint D-11: Only Super Admin (`admin`) may override incomplete verification
    if (req.user!.role !== "admin") {
      throw forbidden("Only Super Admin may override incomplete verification");
    }
    const reason = input.overrideReason?.trim() ?? "";
    if (reason.length < 5) {
      throw badRequest("Super Admin override requires a mandatory reason (at least 5 characters)");
    }

    await Override.create({
      entity: "campaign",
      entityId: campaignId,
      field: "finalVerificationStatus",
      oldValue: { status: summary.finalVerificationStatus, blockers: summary.allBlockers },
      newValue: "verified_with_override",
      reason,
      adminUserId: req.user!.userId,
    });

    await Campaign.updateOne(
      { _id: campaignId },
      {
        $set: {
          finalVerificationStatus: "verified_with_override",
          finalVerifiedAt: new Date(),
          finalVerifiedBy: req.user!.userId,
          finalOverrideReason: reason,
        },
      },
    );

    await audit(req, {
      action: "verification.final_override",
      entity: "campaign",
      entityId: campaignId,
      before: { finalVerificationStatus: summary.finalVerificationStatus },
      after: { finalVerificationStatus: "verified_with_override", blockers: summary.allBlockers },
      reason,
    });

    return {
      campaignId,
      finalVerificationStatus: "verified_with_override" as const,
      overrideReason: reason,
      blockersOverridden: summary.allBlockers,
    };
  }

  await Campaign.updateOne(
    { _id: campaignId },
    {
      $set: {
        finalVerificationStatus: "verified",
        finalVerifiedAt: new Date(),
        finalVerifiedBy: req.user!.userId,
        finalOverrideReason: null,
      },
    },
  );

  await audit(req, {
    action: "verification.final_approve",
    entity: "campaign",
    entityId: campaignId,
    before: { finalVerificationStatus: summary.finalVerificationStatus },
    after: { finalVerificationStatus: "verified" },
    reason: input.note ?? null,
  });

  return {
    campaignId,
    finalVerificationStatus: "verified" as const,
    overrideReason: null,
    blockersOverridden: [] as string[],
  };
}

/* ========================================================================== */
/* Versioned Digital Proof Report & Client Digital Acceptance                 */
/* ========================================================================== */

function formatProofReport(cfg: Config, doc: Record<string, any>, audience: "admin" | "client") {
  const snapshot = doc.snapshot as Record<string, any>;
  // Re-sign all fileIds inside snapshot so links stay fresh without mutating immutable snapshot
  const sites = Array.isArray(snapshot?.sites)
    ? snapshot.sites.map((s: Record<string, any>) => ({
        ...s,
        layer1: {
          ...s.layer1,
          proofs: (s.layer1?.proofs ?? []).map((p: Record<string, any>) => ({
            proofId: p.proofId,
            type: p.type,
            status: p.status,
            sha256: p.sha256 ?? null,
            uploadedAt: p.uploadedAt,
            capturedAt: p.capturedAt ?? null,
            gpsLabel: p.gpsLabel,
            gpsWithinTolerance: p.gpsWithinTolerance ?? null,
            freshnessOk: p.freshnessOk ?? true,
            mime: p.mime,
            url: p.fileId ? signFileUrl(cfg, p.fileId) : null,
          })),
        },
        layer2: s.layer2
          ? {
              allClearId: s.layer2.allClearId,
              status: s.layer2.status,
              authorityBasis: s.layer2.authorityBasis,
              sha256: s.layer2.sha256 ?? null,
              uploadedAt: s.layer2.uploadedAt,
              gpsLabel: s.layer2.gpsLabel,
              confirmationNote: s.layer2.confirmationNote,
              decidedAt: s.layer2.decidedAt,
              url: s.layer2.fileId ? signFileUrl(cfg, s.layer2.fileId) : null,
            }
          : null,
        layer3: s.layer3
          ? {
              monitoringId: s.layer3.monitoringId,
              status: s.layer3.status,
              visibilityRating: s.layer3.visibilityRating,
              illuminationWorking: s.layer3.illuminationWorking,
              damageObserved: s.layer3.damageObserved,
              obstructionObserved: s.layer3.obstructionObserved,
              findings: s.layer3.findings,
              sha256: s.layer3.sha256 ?? null,
              uploadedAt: s.layer3.uploadedAt,
              gpsLabel: s.layer3.gpsLabel,
              decidedAt: s.layer3.decidedAt,
              url: s.layer3.fileId ? signFileUrl(cfg, s.layer3.fileId) : null,
            }
          : null,
      }))
    : [];

  return {
    reportId: doc._id,
    campaignId: doc.campaignId,
    bookingId: doc.bookingId,
    clientId: doc.clientId ?? null,
    version: doc.version,
    completeness: doc.completeness as "COMPLETE" | "INCOMPLETE",
    blockingReasons: doc.blockingReasons ?? [],
    summaryNote: doc.summaryNote ?? null,
    generatedBy: audience === "client" ? undefined : doc.generatedBy,
    generatedByRole: audience === "client" ? undefined : doc.generatedByRole,
    generatedAt: doc.generatedAt,
    clientAcceptance: doc.clientAcceptance ?? { status: "pending" },
    snapshot: {
      ...snapshot,
      sites,
    },
  };
}

export async function generateProofReportVersion(
  cfg: Config,
  req: Request,
  campaignId: string,
  input: ProofReportGenerateInput,
) {
  const summary = await buildCampaignVerificationSummary(cfg, campaignId, "admin");

  const isComplete = summary.readyForFinalVerification;
  if (!isComplete && !input.allowIncomplete) {
    throw new AppError(
      409,
      "REPORT_INCOMPLETE",
      "Cannot generate a COMPLETE digital proof report while mandatory verification layers or exceptions are pending. Resolve blockers or pass allowIncomplete=true to issue an INCOMPLETE stamped report.",
      { blockers: summary.allBlockers },
    );
  }

  const latest = await ProofReportVersion.findOne({ campaignId })
    .sort({ version: -1 })
    .select("version")
    .lean();
  const nextVersion = (latest?.version ?? 0) + 1;
  const reportId = await nextId("DPR");

  // Freeze strictly real DB facts into immutable snapshot (no ephemeral signed URLs persisted)
  const snapshot = {
    campaignId: summary.campaignId,
    bookingId: summary.bookingId,
    start: summary.start,
    end: summary.end,
    campaignStatus: summary.campaignStatus,
    layer3Required: summary.layer3Required,
    finalVerificationStatus: summary.finalVerificationStatus,
    sites: summary.sites.map((s) => ({
      inventoryId: s.inventoryId,
      title: s.title,
      city: s.city,
      category: s.category,
      from: s.from,
      to: s.to,
      evaluation: s.evaluation,
      layer1: {
        ...s.layer1,
        proofs: s.layer1.proofs.map(({ url: _u, ...rest }) => rest),
      },
      layer2: s.layer2 ? (({ url: _u, ...rest }) => rest)(s.layer2) : null,
      layer3: s.layer3 ? (({ url: _u, ...rest }) => rest)(s.layer3) : null,
    })),
    exceptions: summary.exceptions,
    correctiveWorkOrders: summary.correctiveWorkOrders,
  };

  const created = await ProofReportVersion.create({
    _id: reportId,
    campaignId: summary.campaignId,
    bookingId: summary.bookingId,
    clientId: summary.clientId,
    version: nextVersion,
    completeness: isComplete ? "COMPLETE" : "INCOMPLETE",
    blockingReasons: isComplete ? [] : summary.allBlockers,
    summaryNote: input.summaryNote ?? null,
    snapshot,
    generatedBy: req.user!.userId,
    generatedByRole: req.user!.role,
    generatedAt: new Date(),
  });

  await audit(req, {
    action: "proof_report.generate",
    entity: "proof_report",
    entityId: reportId,
    after: {
      campaignId: summary.campaignId,
      version: nextVersion,
      completeness: created.completeness,
      blockersCount: created.blockingReasons.length,
    },
  });

  if (summary.clientId) {
    const cUser = await User.findOne({ orgId: summary.clientId }).select("_id email mobile").lean();
    if (cUser) {
      await notify("proof_report.issued", [{ userId: cUser._id, email: cUser.email, mobile: cUser.mobile }], {
        reportId,
        campaignId: summary.campaignId,
        version: nextVersion,
        completeness: created.completeness,
      });
    }
  }

  return formatProofReport(cfg, created.toObject(), "admin");
}

export async function listProofReports(cfg: Config, req: Request, campaignId: string) {
  await assertCampaignAccess(req, campaignId);
  const audience = req.user!.role === "client" ? "client" : "admin";
  const docs = await ProofReportVersion.find({ campaignId }).sort({ version: -1 }).lean();
  return docs.map((d) => formatProofReport(cfg, d, audience));
}

export async function getProofReportById(cfg: Config, req: Request, reportId: string) {
  const doc = await ProofReportVersion.findById(reportId).lean();
  if (!doc) throw notFound("Digital proof report not found");
  const u = req.user!;
  if (u.role === "client" && doc.clientId !== u.orgId) {
    throw notFound("Digital proof report not found");
  }
  if (!isStaffRole(u.role) && u.role !== "client") {
    throw notFound("Digital proof report not found");
  }
  const audience = u.role === "client" ? "client" : "admin";
  return formatProofReport(cfg, doc, audience);
}

export async function renderProofReportPdf(report: ReturnType<typeof formatProofReport>): Promise<Buffer> {
  const snap = report.snapshot as Record<string, any>;
  const sites = (snap.sites ?? []) as Record<string, any>[];
  const exceptions = (snap.exceptions ?? []) as Record<string, any>[];

  const blocks: PdfBlock[] = [
    {
      kind: "heading",
      text:
        report.completeness === "COMPLETE"
          ? `STATUS: COMPLETE — THREE-LAYER VERIFIED (v${report.version})`
          : `STATUS: INCOMPLETE — MANDATORY VERIFICATION PENDING (v${report.version})`,
    },
    {
      kind: "kv",
      rows: [
        ["Report ID", `${report.reportId} (Version v${report.version})`],
        ["Campaign ID", report.campaignId],
        ["Booking ID", report.bookingId],
        ["Campaign Period", `${snap.start} to ${snap.end}`],
        ["Completeness", report.completeness],
        ["Final Verification", String(snap.finalVerificationStatus ?? "pending").toUpperCase()],
        ["Client Acceptance", String(report.clientAcceptance?.status ?? "pending").toUpperCase()],
        ["Generated At", new Date(report.generatedAt).toISOString()],
      ],
    },
  ];

  if (report.completeness === "INCOMPLETE" && report.blockingReasons.length > 0) {
    blocks.push({ kind: "heading", text: "INCOMPLETE — Pending Mandatory Blockers" });
    blocks.push({
      kind: "table",
      head: ["#", "Blocking Item"],
      rows: report.blockingReasons.map((r: string, idx: number) => [idx + 1, r]),
    });
  }

  blocks.push({ kind: "heading", text: "Site-by-Site Three-Layer Verification Matrix" });
  blocks.push({
    kind: "table",
    head: ["Site ID", "City", "L1 (Before/After)", "L2 All Clear", "L3 Monitoring", "Ready"],
    rows: sites.map((s) => [
      s.inventoryId,
      s.city,
      `${s.layer1?.beforeVerified ?? 0}/${s.layer1?.requiredBefore ?? 2} B · ${s.layer1?.afterVerified ?? 0}/${s.layer1?.requiredAfter ?? 3} A`,
      s.layer2?.status ?? "pending",
      snap.layer3Required ? (s.layer3?.status ?? "pending") : "N/A",
      s.evaluation?.readyForFinalVerification ? "YES" : "NO",
    ]),
  });

  if (exceptions.length > 0) {
    blocks.push({ kind: "heading", text: "Exceptions & Corrective Work Orders" });
    blocks.push({
      kind: "table",
      head: ["Issue ID", "Layer", "Severity", "Status", "Corrective WO"],
      rows: exceptions.map((e) => [
        e.issueId,
        e.layer,
        e.severity,
        e.status,
        e.correctiveWorkOrderId ?? "—",
      ]),
    });
  }

  return renderPdf(
    `Digital Proof Report — ${report.campaignId} (v${report.version}) [${report.completeness}]`,
    `Booking ${report.bookingId} · Immutable Snapshot ${report.reportId}`,
    blocks,
  );
}

export async function recordClientProofAcceptance(
  cfg: Config,
  req: Request,
  reportId: string,
  input: ClientProofAcceptanceInput,
) {
  const doc = await ProofReportVersion.findById(reportId);
  if (!doc) throw notFound("Digital proof report not found");
  const u = req.user!;
  if (u.role !== "client" || doc.clientId !== u.orgId) {
    throw notFound("Digital proof report not found");
  }
  if (doc.clientAcceptance?.status === "accepted") {
    throw new AppError(409, "CONFLICT", "This digital proof report version has already been accepted");
  }

  let revisionIssueId: string | null = null;
  if (input.decision === "request_revision") {
    const issId = await nextId("ISS");
    await Issue.create({
      _id: issId,
      campaignId: doc.campaignId,
      bookingId: doc.bookingId,
      layer: "general",
      severity: "mandatory",
      blocksVerification: true,
      raisedBy: u.userId,
      raisedByRole: u.role,
      category: "other",
      description: `[Client Revision Request on ${doc._id} v${doc.version}] ${input.note ?? ""}`,
      status: "open",
    });
    revisionIssueId = issId;
  }

  doc.clientAcceptance = {
    status: input.decision === "accept" ? "accepted" : "revision_requested",
    decidedByUserId: u.userId,
    decidedByName: input.acceptedByName ?? u.fullName,
    decidedAt: new Date(),
    note: input.note ?? null,
    revisionIssueId,
  };
  await doc.save();

  await audit(req, {
    action: input.decision === "accept" ? "proof_report.accept" : "proof_report.revision_requested",
    entity: "proof_report",
    entityId: doc._id,
    after: {
      version: doc.version,
      decision: input.decision,
      revisionIssueId,
    },
    reason: input.note ?? null,
  });

  const admins = await User.find({
    role: { $in: ["admin", "campaign_manager", "monitoring_manager"] },
    status: "active",
  })
    .select("_id email mobile")
    .lean();
  if (admins.length > 0) {
    await notify(
      "proof_report.decision",
      admins.map((a) => ({ userId: a._id, email: a.email, mobile: a.mobile })),
      {
        reportId: doc._id,
        campaignId: doc.campaignId,
        version: doc.version,
        decision: input.decision,
        note: input.note ?? "",
      },
    );
  }

  return formatProofReport(cfg, doc.toObject(), "client");
}

/**
 * Lists campaigns with concise Three-Layer Verification + Proof Report status for Admin or Client panels.
 */
export async function listVerificationCampaigns(cfg: Config, req: Request) {
  const u = req.user!;
  if (!isStaffRole(u.role) && u.role !== "client") {
    throw forbidden("Only staff or clients can list campaign verification summaries");
  }
  const filter = u.role === "client" ? { clientId: u.orgId } : {};
  const campaigns = await Campaign.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  const audience = u.role === "client" ? "client" : "admin";

  const out = [];
  for (const c of campaigns) {
    const [summary, latestReport] = await Promise.all([
      buildCampaignVerificationSummary(cfg, c._id, audience),
      ProofReportVersion.findOne({ campaignId: c._id }).sort({ version: -1 }).lean(),
    ]);
    const l1VerifiedSites = summary.sites.filter((s) => s.evaluation.l1Verified).length;
    const l2VerifiedSites = summary.sites.filter((s) => s.evaluation.l2Verified).length;
    const l3VerifiedSites = summary.sites.filter((s) => s.evaluation.l3Verified).length;
    const overdueAllClears = summary.sites.filter((s) => s.layer2?.status === "overdue").length;
    const openMandatoryExceptions = summary.exceptions.filter(
      (e) => e.status !== "resolved" && e.blocksVerification,
    ).length;

    out.push({
      campaignId: summary.campaignId,
      bookingId: summary.bookingId,
      campaignStatus: summary.campaignStatus,
      start: summary.start,
      end: summary.end,
      siteCount: summary.sites.length,
      layer3Required: summary.layer3Required,
      l1VerifiedSites,
      l2VerifiedSites,
      l3VerifiedSites,
      overdueAllClears,
      openMandatoryExceptions,
      readyForFinalVerification: summary.readyForFinalVerification,
      finalVerificationStatus: summary.finalVerificationStatus,
      latestReport: latestReport
        ? {
            reportId: latestReport._id,
            version: latestReport.version,
            completeness: latestReport.completeness,
            generatedAt: latestReport.generatedAt,
            clientAcceptanceStatus: latestReport.clientAcceptance?.status ?? "pending",
          }
        : null,
    });
  }
  return out;
}
