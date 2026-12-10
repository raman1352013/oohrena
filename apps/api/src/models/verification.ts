import mongoose, { Schema } from "mongoose";
import {
  ALL_CLEAR_STATUSES,
  CLIENT_ACCEPTANCE_STATUSES,
  MONITORING_STATUSES,
  PROOF_REPORT_COMPLETENESS,
} from "@oohrena/shared";

/**
 * Layer 1 Installation Checklist per (workOrderId, inventoryId).
 * Required alongside minimum before/after photos for Layer 1 completeness.
 */
const checklistSchema = new Schema(
  {
    campaignId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    workOrderId: { type: String, required: true },
    vendorId: { type: String, required: true, index: true },
    inventoryId: { type: String, required: true },
    flexTensionOk: { type: Boolean, required: true, default: true },
    illuminationChecked: { type: Boolean, required: true, default: true },
    creativeMatchVerified: { type: Boolean, required: true, default: true },
    siteCleanlinessOk: { type: Boolean, required: true, default: true },
    obstructionFree: { type: Boolean, required: true, default: true },
    remarks: { type: String, default: null },
    savedBy: { type: String, required: true },
    savedAt: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: true, versionKey: false },
);
checklistSchema.index({ workOrderId: 1, inventoryId: 1 }, { unique: true });
checklistSchema.index({ campaignId: 1, inventoryId: 1 });
export const InstallationChecklist = mongoose.model(
  "InstallationChecklist",
  checklistSchema,
  "installation_checklists",
);

const submissionHistorySchema = new Schema(
  {
    fileId: { type: String, required: true },
    mime: { type: String, required: true },
    sha256: { type: String, required: true },
    uploadedAt: { type: Date, required: true },
    capturedAt: { type: Date, default: null },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracyM: { type: Number, default: null },
    gpsSource: { type: String, enum: ["device", "none"], required: true },
    distanceM: { type: Number, default: null },
    gpsWithinTolerance: { type: Boolean, default: null },
    freshnessOk: { type: Boolean, default: true },
    submittedByUserId: { type: String, required: true },
    submittedByVendorId: { type: String, default: null },
    note: { type: String, default: null },
  },
  { _id: false },
);

/**
 * Layer 2 — Media Owner / Authorized Vendor All Clear (Blueprint Rule #9 & #10).
 * - Never auto-cleared on silence; overdue triggers escalation + mandatory exception ticket.
 * - Blocks reuse of any Layer 1 photo SHA-256 hash on the campaign.
 */
const allClearSchema = new Schema(
  {
    _id: { type: String, required: true }, // ALC-2026-000001
    campaignId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    inventoryId: { type: String, required: true, index: true },
    workOrderId: { type: String, default: null },
    assignedVendorId: { type: String, default: null, index: true },
    ownerVendorId: { type: String, required: true, index: true },
    submittedByVendorId: { type: String, default: null },
    submittedByUserId: { type: String, default: null },
    authorityBasis: {
      type: String,
      enum: ["media_owner", "authorized_vendor", "admin_on_behalf", null],
      default: null,
    },
    ownerAuthorizationId: { type: String, default: null },
    windowDays: { type: Number, required: true, default: 10 },
    dueDate: { type: Date, required: true, index: true },
    status: { type: String, enum: ALL_CLEAR_STATUSES, default: "pending", index: true },
    fileId: { type: String, default: null },
    mime: { type: String, default: null },
    sha256: { type: String, default: null, index: true },
    uploadedAt: { type: Date, default: null },
    capturedAt: { type: Date, default: null },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracyM: { type: Number, default: null },
    gpsSource: { type: String, enum: ["device", "none"], default: "none" },
    distanceM: { type: Number, default: null },
    gpsWithinTolerance: { type: Boolean, default: null },
    freshnessOk: { type: Boolean, default: true },
    confirmationNote: { type: String, default: null },
    conditionOk: { type: Boolean, default: true },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    rejectReason: { type: String, default: null },
    remindersSent: { type: Number, default: 0 },
    lastEscalatedAt: { type: Date, default: null },
    overdueExceptionId: { type: String, default: null },
    submissions: { type: [submissionHistorySchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);
allClearSchema.index({ campaignId: 1, inventoryId: 1 }, { unique: true });
export const AllClearSubmission = mongoose.model(
  "AllClearSubmission",
  allClearSchema,
  "all_clear_submissions",
);

/**
 * Layer 3 — Independent Monitoring Inspection.
 * Hard conflict-of-interest guard: installer org cannot be sole independent verifier for the same asset.
 */
const monitoringSchema = new Schema(
  {
    _id: { type: String, required: true }, // MON-2026-000001
    campaignId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    inventoryId: { type: String, required: true, index: true },
    workOrderId: { type: String, default: null },
    monitoringVendorId: { type: String, default: null, index: true },
    submittedByUserId: { type: String, default: null },
    installerVendorIds: { type: [String], default: [] },
    status: { type: String, enum: MONITORING_STATUSES, default: "pending", index: true },
    fileId: { type: String, default: null },
    mime: { type: String, default: null },
    sha256: { type: String, default: null, index: true },
    uploadedAt: { type: Date, default: null },
    capturedAt: { type: Date, default: null },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracyM: { type: Number, default: null },
    gpsSource: { type: String, enum: ["device", "none"], default: "none" },
    distanceM: { type: Number, default: null },
    gpsWithinTolerance: { type: Boolean, default: null },
    freshnessOk: { type: Boolean, default: true },
    visibilityRating: { type: Number, min: 1, max: 5, default: 5 },
    illuminationWorking: { type: Boolean, default: true },
    damageObserved: { type: Boolean, default: false },
    obstructionObserved: { type: Boolean, default: false },
    findings: { type: String, default: null },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    rejectReason: { type: String, default: null },
    submissions: { type: [submissionHistorySchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);
monitoringSchema.index({ campaignId: 1, inventoryId: 1 }, { unique: true });
export const MonitoringInspection = mongoose.model(
  "MonitoringInspection",
  monitoringSchema,
  "monitoring_inspections",
);

/**
 * Immutable Versioned Digital Proof Report (DPR-2026-000001, v1, v2...) + Client Digital Acceptance.
 */
const proofReportSchema = new Schema(
  {
    _id: { type: String, required: true }, // DPR-2026-000001
    campaignId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    clientId: { type: String, default: null, index: true },
    version: { type: Number, required: true, immutable: true },
    completeness: {
      type: String,
      enum: PROOF_REPORT_COMPLETENESS,
      required: true,
      immutable: true,
    },
    blockingReasons: { type: [String], default: [], immutable: true },
    summaryNote: { type: String, default: null, immutable: true },
    /** Immutable DB snapshot captured at generation time. */
    snapshot: { type: Schema.Types.Mixed, required: true, immutable: true },
    generatedBy: { type: String, required: true, immutable: true },
    generatedByRole: { type: String, required: true, immutable: true },
    generatedAt: { type: Date, required: true, default: () => new Date(), immutable: true },
    clientAcceptance: {
      status: { type: String, enum: CLIENT_ACCEPTANCE_STATUSES, default: "pending" },
      decidedByUserId: { type: String, default: null },
      decidedByName: { type: String, default: null },
      decidedAt: { type: Date, default: null },
      note: { type: String, default: null },
      revisionIssueId: { type: String, default: null },
    },
  },
  { versionKey: false },
);
proofReportSchema.index({ campaignId: 1, version: 1 }, { unique: true });
export const ProofReportVersion = mongoose.model(
  "ProofReportVersion",
  proofReportSchema,
  "proof_report_versions",
);
