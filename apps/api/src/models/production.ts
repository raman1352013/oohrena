import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { DISPATCH_STATUSES, PRINT_BATCH_STATUSES, PRINT_MATERIALS, QC_VERDICTS } from "@oohrena/shared";

/**
 * Blueprint Phase 2 — Printing, QC (Partial Reject → Auto-Reprint), Dispatch/Delivery & Idempotency Models.
 */

const printBatchSchema = new Schema(
  {
    _id: { type: String, required: true }, // PRB-2026-000001
    workOrderId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    campaignId: { type: String, default: null, index: true },
    vendorId: { type: String, required: true, index: true },
    inventoryIds: { type: [String], default: [] },
    material: { type: String, enum: PRINT_MATERIALS, default: "flex_star" },
    finish: { type: String, default: "matte" },
    dimensions: { type: String, required: true },
    orderedQty: { type: Number, required: true, min: 1 },
    printedQty: { type: Number, default: 0, min: 0 },
    qcPassedQty: { type: Number, default: 0, min: 0 },
    qcRejectedQty: { type: Number, default: 0, min: 0 },
    dispatchedQty: { type: Number, default: 0, min: 0 },
    deliveredQty: { type: Number, default: 0, min: 0 },
    reprintOfBatchId: { type: String, default: null, index: true },
    status: { type: String, enum: PRINT_BATCH_STATUSES, default: "spec_ready", index: true },
    specNotes: { type: String, default: null },
    artworkFileIds: { type: [String], default: [] },
    createdBy: { type: String, required: true },
  },
  { timestamps: true as const, versionKey: false },
);
printBatchSchema.index({ bookingId: 1, createdAt: -1 });
printBatchSchema.index({ vendorId: 1, status: 1 });
export type PrintBatchDoc = InferSchemaType<typeof printBatchSchema>;
export const PrintBatch = mongoose.model("PrintBatch", printBatchSchema, "print_batches");

const qcInspectionSchema = new Schema(
  {
    _id: { type: String, required: true }, // QCI-2026-000001
    printBatchId: { type: String, required: true, index: true },
    workOrderId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    vendorId: { type: String, required: true, index: true },
    inspectorUserId: { type: String, required: true },
    inspectedQty: { type: Number, required: true, min: 1 },
    passedQty: { type: Number, required: true, min: 0 },
    rejectedQty: { type: Number, required: true, min: 0 },
    verdict: { type: String, enum: QC_VERDICTS, required: true },
    checklist: {
      type: new Schema(
        {
          colorAccuracy: { type: Boolean, default: true },
          dimensionsOk: { type: Boolean, default: true },
          materialGradeOk: { type: Boolean, default: true },
          finishingOk: { type: Boolean, default: true },
        },
        { _id: false },
      ),
      required: true,
    },
    defectNotes: { type: String, default: null },
    photoFileIds: { type: [String], default: [] },
    reprintWorkOrderId: { type: String, default: null },
    reprintBatchId: { type: String, default: null },
  },
  { timestamps: true as const, versionKey: false },
);
qcInspectionSchema.index({ printBatchId: 1, createdAt: -1 });
export type QcInspectionDoc = InferSchemaType<typeof qcInspectionSchema>;
export const QcInspection = mongoose.model("QcInspection", qcInspectionSchema, "qc_inspections");

const dispatchManifestSchema = new Schema(
  {
    _id: { type: String, required: true }, // DSP-2026-000001
    printBatchId: { type: String, required: true, index: true },
    workOrderId: { type: String, required: true, index: true },
    bookingId: { type: String, required: true, index: true },
    fromVendorId: { type: String, required: true, index: true },
    toVendorId: { type: String, required: true, index: true },
    inventoryIds: { type: [String], default: [] },
    dispatchedQty: { type: Number, required: true, min: 1 },
    receivedQty: { type: Number, default: 0, min: 0 },
    transporterName: { type: String, required: true },
    vehicleNo: { type: String, default: null },
    driverName: { type: String, default: null },
    driverMobile: { type: String, default: null },
    trackingNo: { type: String, default: null },
    note: { type: String, default: null },
    status: { type: String, enum: DISPATCH_STATUSES, default: "in_transit", index: true },
    dispatchedAt: { type: Date, required: true, default: () => new Date() },
    dispatchedBy: { type: String, required: true },
    deliveredAt: { type: Date, default: null },
    deliveredBy: { type: String, default: null },
    deliveryNote: { type: String, default: null },
  },
  { timestamps: true as const, versionKey: false },
);
dispatchManifestSchema.index({ fromVendorId: 1, createdAt: -1 });
dispatchManifestSchema.index({ toVendorId: 1, status: 1 });
export type DispatchManifestDoc = InferSchemaType<typeof dispatchManifestSchema>;
export const DispatchManifest = mongoose.model("DispatchManifest", dispatchManifestSchema, "dispatch_manifests");

/** Reusable idempotency cache for financial / booking write endpoints (24h TTL). */
const idempotencyRecordSchema = new Schema(
  {
    key: { type: String, required: true },
    userId: { type: String, required: true },
    method: { type: String, required: true },
    path: { type: String, required: true },
    requestHash: { type: String, required: true },
    statusCode: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, default: () => new Date(Date.now() + 24 * 60 * 60 * 1000) },
  },
  { timestamps: true as const, versionKey: false },
);
idempotencyRecordSchema.index({ key: 1, userId: 1, method: 1, path: 1 }, { unique: true });
idempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const IdempotencyRecord = mongoose.model("IdempotencyRecord", idempotencyRecordSchema, "idempotency_records");
