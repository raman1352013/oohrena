import { Schema, model } from "mongoose";
import { ALL_CLEAR_DEADLINE_KINDS, ALL_CLEAR_STATUSES } from "@oohrena/shared";

/** One submitted report. Every submission is kept; a correction adds a new one and never overwrites. */
const submissionSchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: String, required: true },
    byVendorId: { type: String, default: null },
    basis: { type: String, enum: ["responsible_vendor", "admin_on_behalf"], required: true },
    onBehalfReason: { type: String, default: null },
    declarantName: { type: String, required: true },
    checks: {
      creativeAsAgreed: { type: Boolean, required: true },
      visibleFromRoad: { type: Boolean, required: true },
      noDamageOrTampering: { type: Boolean, required: true },
      structureAndLighting: { type: Boolean, required: true },
      noDisputePending: { type: Boolean, required: true },
    },
    remarks: { type: String, default: null },
    late: { type: Boolean, required: true },
    capturedAt: { type: Date, default: null },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    accuracyM: { type: Number, default: null },
    gpsSource: { type: String, enum: ["device", "none"], required: true },
    distanceM: { type: Number, default: null },
    flags: {
      type: [new Schema({ code: { type: String, required: true }, detail: { type: String, default: null } }, { _id: false })],
      default: [],
    },
    photos: {
      type: [new Schema({ fileId: { type: String, required: true }, mime: { type: String, required: true }, sha256: { type: String, required: true } }, { _id: false })],
      default: [],
    },
  },
  { _id: false },
);

/** D-07: every deadline move is kept with who, when and why (extension within the limit, or an Admin override). */
const deadlineChangeSchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: String, required: true },
    role: { type: String, required: true },
    kind: { type: String, enum: ALL_CLEAR_DEADLINE_KINDS, required: true },
    fromDue: { type: Date, required: true },
    toDue: { type: Date, required: true },
    reason: { type: String, required: true },
  },
  { _id: false },
);

/** P-9 Layer 2 All Clear, one per campaign × site (ALC-2026-000001). */
const allClearSchema = new Schema(
  {
    _id: { type: String, required: true },
    campaignId: { type: String, required: true },
    bookingId: { type: String, required: true },
    workOrderId: { type: String, required: true },
    inventoryId: { type: String, required: true },
    installationSubmissionId: { type: String, required: true },
    /** From allClearVendorFor() when the task was created; null = owner not on OOHRENA, Admin follows up. */
    responsibleVendorId: { type: String, default: null },
    windowDays: { type: Number, required: true },
    /** D-07 day 0: the day the approved installation proof was uploaded (null on tasks made before D-07). */
    installedOn: { type: Date, default: null },
    dueDate: { type: Date, required: true },
    deadlineChanges: { type: [deadlineChangeSchema], default: [] },
    status: { type: String, enum: ALL_CLEAR_STATUSES, default: "due" },
    wasLate: { type: Boolean, default: false },
    remindersSent: { type: [Number], default: [] },
    overdueAt: { type: Date, default: null },
    escalatedAt: { type: Date, default: null },
    issueId: { type: String, default: null },
    submissions: { type: [submissionSchema], default: [] },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    decisionReason: { type: String, default: null },
    createdBy: { type: String, required: true },
  },
  { collection: "all_clears", timestamps: true, versionKey: false },
);
allClearSchema.index({ campaignId: 1, inventoryId: 1 }, { unique: true });
allClearSchema.index({ status: 1, dueDate: 1 });
allClearSchema.index({ responsibleVendorId: 1, status: 1 });
allClearSchema.index({ "submissions.photos.sha256": 1 });
export const AllClear = model("AllClear", allClearSchema);
