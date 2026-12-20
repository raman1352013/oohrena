import { Schema, model } from "mongoose";
import { CREATIVE_STATUSES, QC_RESULTS, SWO_STATUSES, SWO_TYPES } from "@oohrena/shared";
import { citiesFromBooking } from "./booking-cities.js";

/**
 * P-6 typed service work order (SWO-2026-000001). References Booking, Inventory and the partner's
 * Official Partner application by ID only; never changes VBCC records or the vendor work order (WO-).
 */
const historySchema = new Schema(
  {
    from: { type: String, enum: [...SWO_STATUSES, null], default: null },
    to: { type: String, enum: SWO_STATUSES, required: true },
    by: { type: String, required: true },
    at: { type: Date, required: true },
    reason: { type: String, default: null },
  },
  { _id: false },
);

const serviceWorkOrderSchema = new Schema(
  {
    _id: { type: String, required: true },
    type: { type: String, enum: SWO_TYPES, required: true },
    status: { type: String, enum: SWO_STATUSES, required: true, default: "issued" },
    bookingId: { type: String, required: true },
    inventoryIds: { type: [String], required: true },
    vendorId: { type: String, required: true },
    partnerApplicationId: { type: String, required: true },
    instructions: { type: String, default: null },
    dueDate: { type: Date, default: null },
    /** P-7: Admin-recorded exception that lets printing start without approved artwork. */
    creativeException: {
      type: new Schema({ reason: String, by: String, at: Date }, { _id: false }),
      default: null,
    },
    /** P-7: quality check of a printing work order (photos are StoredFile ids, kind "proof"). */
    /** Printing: pieces ordered; reprints point at the work order whose rejected pieces they replace. */
    quantity: { type: Number, default: null },
    parentSwoId: { type: String, default: null, index: true },
    qc: {
      result: { type: String, enum: QC_RESULTS, default: "pending" },
      acceptedQty: { type: Number, default: null },
      rejectedQty: { type: Number, default: null },
      reprintSwoId: { type: String, default: null },
      note: { type: String, default: null },
      by: { type: String, default: null },
      at: { type: Date, default: null },
      photos: { type: [String], default: [] },
    },
    dispatch: {
      type: new Schema({ carrier: String, reference: String, note: String, by: String, at: Date, quantity: Number }, { _id: false }),
      default: null,
    },
    delivery: {
      type: new Schema({ receivedBy: String, damage: String, note: String, by: String, at: Date, photos: [String] }, { _id: false }),
      default: null,
    },
    history: { type: [historySchema], default: [] },
    /** F-1: set when this is corrective work for an exception (ISS-). */
    issueId: { type: String, default: null, index: true },
    createdBy: { type: String, required: true },
  },
  { collection: "service_work_orders", timestamps: true, versionKey: false },
);

serviceWorkOrderSchema.index({ vendorId: 1, createdAt: -1 });
serviceWorkOrderSchema.index({ bookingId: 1, type: 1 });
serviceWorkOrderSchema.index({ status: 1, type: 1, createdAt: -1 });

serviceWorkOrderSchema.plugin(citiesFromBooking);

export const ServiceWorkOrder = model("ServiceWorkOrder", serviceWorkOrderSchema);

/** P-7 artwork version for a booking (CRV-2026-000001). Each upload is a new version; nothing is overwritten. */
const creativeSchema = new Schema(
  {
    _id: { type: String, required: true },
    bookingId: { type: String, required: true },
    version: { type: Number, required: true },
    fileId: { type: String, required: true },
    name: { type: String, required: true },
    mime: { type: String, required: true },
    status: { type: String, enum: CREATIVE_STATUSES, required: true, default: "pending" },
    uploadedBy: { type: String, required: true },
    decidedBy: { type: String, default: null },
    decidedByRole: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    reason: { type: String, default: null },
  },
  { collection: "creatives", timestamps: true, versionKey: false },
);

creativeSchema.index({ bookingId: 1, version: 1 }, { unique: true });
creativeSchema.index({ bookingId: 1, status: 1 });

export const Creative = model("Creative", creativeSchema);
