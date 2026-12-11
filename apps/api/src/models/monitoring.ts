import { Schema, model } from "mongoose";
import { ISSUE_SEVERITIES, MONITORING_OUTCOMES, MONITORING_STATUSES } from "@oohrena/shared";

/** One inspection report. Corrections add a submission; earlier ones are kept. */
const submissionSchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: String, required: true },
    inspectorName: { type: String, required: true },
    checks: {
      creativeCondition: { type: Boolean, required: true },
      placementAndVisibility: { type: Boolean, required: true },
      structureAndLighting: { type: Boolean, required: true },
    },
    severity: { type: String, enum: ISSUE_SEVERITIES, required: true },
    findings: { type: String, default: null },
    reinspectionRequired: { type: Boolean, required: true },
    reinspectionReason: { type: String, default: null },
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

/** P-10 Layer 3 inspection (MON-2026-000001): one per monitoring work order × site. */
const monitoringSchema = new Schema(
  {
    _id: { type: String, required: true },
    serviceWorkOrderId: { type: String, required: true },
    bookingId: { type: String, required: true },
    campaignId: { type: String, default: null },
    inventoryId: { type: String, required: true },
    vendorId: { type: String, required: true },
    status: { type: String, enum: MONITORING_STATUSES, required: true },
    outcome: { type: String, enum: MONITORING_OUTCOMES, required: true },
    submissions: { type: [submissionSchema], default: [] },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    decisionReason: { type: String, default: null },
  },
  { collection: "monitoring_inspections", timestamps: true, versionKey: false },
);
monitoringSchema.index({ serviceWorkOrderId: 1, inventoryId: 1 }, { unique: true });
monitoringSchema.index({ status: 1, createdAt: 1 });
monitoringSchema.index({ bookingId: 1, inventoryId: 1 });
monitoringSchema.index({ "submissions.photos.sha256": 1 });
export const MonitoringInspection = model("MonitoringInspection", monitoringSchema);
