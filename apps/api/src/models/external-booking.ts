import mongoose, { Schema, type InferSchemaType } from "mongoose";

/**
 * VBCC Basic: a vendor's own booking made outside OOHRENA (XBK-YYYY-NNNNNN).
 * It references the existing Inventory and Vendor by ID and owns exactly one AvailabilityBlock
 * (blockId) that takes the same days off the marketplace. Records are never deleted; cancel keeps history.
 */
const historySchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: String, required: true },
    action: { type: String, enum: ["created", "updated", "cancelled"], required: true },
    from: { type: String, default: null },
    to: { type: String, default: null },
    reason: { type: String, default: null },
  },
  { _id: false },
);

const externalBookingSchema = new Schema(
  {
    _id: { type: String, required: true },
    vendorId: { type: String, required: true },
    inventoryId: { type: String, required: true },
    clientName: { type: String, required: true },
    campaignName: { type: String, default: null },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    qty: { type: Number, required: true, min: 1 },
    amount: { type: Number, default: null },
    notes: { type: String, default: null },
    status: { type: String, enum: ["active", "cancelled"], required: true, default: "active" },
    blockId: { type: String, default: null },
    cancelReason: { type: String, default: null },
    history: { type: [historySchema], default: [] },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);
externalBookingSchema.index({ vendorId: 1, from: -1 });
externalBookingSchema.index({ vendorId: 1, inventoryId: 1, from: -1 });
externalBookingSchema.index({ vendorId: 1, status: 1, from: -1 });

export type ExternalBookingDoc = InferSchemaType<typeof externalBookingSchema> & { _id: string; createdAt: Date; updatedAt: Date };
export const ExternalBooking = mongoose.model("ExternalBooking", externalBookingSchema, "external_bookings");
