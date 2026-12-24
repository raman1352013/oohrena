import mongoose, { Schema } from "mongoose";
import { BOOKING_STATUSES, PRICING_UNITS, QUOTE_STATUSES, WORK_ORDER_STATUSES } from "@oohrena/shared";
import { citiesFromItems } from "./city-link.js";

/** Module 3: lead → approved vendor assignment history. */
const assignmentSchema = new Schema(
  {
    leadId: { type: String, required: true, index: true },
    vendorId: { type: String, required: true },
    assignedBy: { type: String, required: true },
    assignedAt: { type: Date, required: true, default: () => new Date() },
    status: { type: String, enum: ["active", "removed"], default: "active" },
    reason: { type: String, default: null },
  },
  { versionKey: false },
);
assignmentSchema.index({ leadId: 1, vendorId: 1, status: 1 });
export const LeadAssignment = mongoose.model("LeadAssignment", assignmentSchema, "lead_assignments");

const quoteItemSchema = new Schema(
  {
    inventoryId: { type: String, required: true },
    vendorId: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, required: true },
    city: { type: String, required: true },
    pricingUnit: { type: String, enum: PRICING_UNITS, required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    qty: { type: Number, required: true },
    rate: { type: Number, required: true },
    /** Approved media rate version this line was priced from (Module 08). null on quotes made before it existed. */
    mediaRateVersion: { type: Number, default: null },
    billableUnits: { type: Number, required: true },
    production: { type: Number, required: true },
    installation: { type: Number, required: true },
    media: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
    /** Private: vendor cost for margin and vendor payable. Never returned to clients. */
    vendorCost: { type: Number, required: true },
    description: { type: String, default: null },
  },
  { _id: false },
);

/**
 * P-5: a partner service line priced from an approved rate-card version. The version is stored so a later rate
 * change never alters this quote. procurement / partner fields are private to OOHRENA staff.
 */
const quoteServiceSchema = new Schema(
  {
    lineId: { type: String, required: true },
    category: { type: String, required: true }, // printing | execution | monitoring
    itemId: { type: String, required: true },
    itemName: { type: String, required: true },
    unit: { type: String, required: true },
    spec: { type: String, required: true },
    rateCardId: { type: String, required: true },
    rateVersion: { type: Number, required: true },
    applicationId: { type: String, required: true },
    partnerVendorId: { type: String, required: true },
    inventoryId: { type: String, default: null },
    qty: { type: Number, required: true },
    unitPrice: { type: Number, required: true }, // client selling at that version
    procurement: { type: Number, required: true }, // private
    gstPct: { type: Number, required: true },
    amount: { type: Number, required: true },
    cost: { type: Number, required: true }, // private: procurement × qty
    description: { type: String, default: null },
  },
  { _id: false },
);

/** One document per version: _id = QT-2026-000001-V2, quoteNo = QT-2026-000001. Approved versions are immutable. */
const quoteSchema = new Schema(
  {
    _id: { type: String, required: true },
    quoteNo: { type: String, required: true, index: true },
    version: { type: Number, required: true },
    leadId: { type: String, required: true, index: true },
    clientId: { type: String, default: null, index: true },
    status: { type: String, enum: QUOTE_STATUSES, default: "draft", index: true },
    validUntil: { type: Date, required: true },
    items: { type: [quoteItemSchema], default: [] },
    services: { type: [quoteServiceSchema], default: [] },
    mediaTotal: Number, productionTotal: Number, installationTotal: Number, servicesTotal: { type: Number, default: 0 }, subtotal: Number,
    serviceFeePct: Number, serviceFee: Number, taxable: Number, cgst: Number, sgst: Number, gst: Number, total: Number,
    currency: { type: String, default: "INR" },
    terms: { type: String, default: null },
    holdIds: { type: [String], default: [] },
    createdBy: { type: String, required: true },
    releasedAt: { type: Date, default: null }, releasedBy: { type: String, default: null },
    decision: { type: String, enum: ["approve", "reject", "revise", null], default: null },
    decisionComment: { type: String, default: null },
    decidedAt: { type: Date, default: null }, decidedBy: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);
quoteSchema.index({ quoteNo: 1, version: 1 }, { unique: true });
quoteSchema.plugin(citiesFromItems);
export const Quote = mongoose.model("Quote", quoteSchema, "quotes");

/** Created only from an approved quote. */
const bookingSchema = new Schema(
  {
    _id: { type: String, required: true }, // BK-2026-000001
    quoteId: { type: String, required: true, unique: true },
    leadId: { type: String, required: true, index: true },
    clientId: { type: String, default: null, index: true },
    status: { type: String, enum: BOOKING_STATUSES, default: "confirmed", index: true },
    items: { type: [quoteItemSchema], default: [] },
    services: { type: [quoteServiceSchema], default: [] },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    subtotal: Number, serviceFee: Number, gst: Number, total: Number,
    blockIds: { type: [String], default: [] },
    createdBy: { type: String, required: true },
    cancellation: {
      // D16: `stage` reached when cancelled and `basis` of the fee ("days" until the CA signs the stage %, then "stage").
      type: new Schema({ at: Date, by: String, reason: String, daysBefore: Number, feePct: Number, fee: Number, refundable: Number, rule: String, stage: String, basis: String }, { _id: false }),
      default: null,
    },
  },
  { timestamps: true, versionKey: false },
);
bookingSchema.plugin(citiesFromItems);
export const Booking = mongoose.model("Booking", bookingSchema, "bookings");

const bookingHistorySchema = new Schema(
  {
    bookingId: { type: String, required: true, index: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    changedBy: { type: String, required: true },
    reason: { type: String, default: null },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);
export const BookingHistory = mongoose.model("BookingHistory", bookingHistorySchema, "booking_history");

const workOrderSchema = new Schema(
  {
    _id: { type: String, required: true }, // WO-2026-000001
    bookingId: { type: String, required: true, index: true },
    vendorId: { type: String, required: true, index: true },
    items: { type: [quoteItemSchema], default: [] },
    instructions: { type: String, required: true },
    creativeNote: { type: String, default: null },
    /** Artwork files (StoredFile kind "creative"); served only to the assigned vendor and Admin. */
    creatives: {
      type: [
        new Schema(
          {
            fileId: { type: String, required: true },
            name: { type: String, required: true },
            mime: { type: String, required: true },
            size: { type: Number, required: true },
            uploadedBy: { type: String, required: true },
            uploadedAt: { type: Date, required: true, default: () => new Date() },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    status: { type: String, enum: WORK_ORDER_STATUSES, default: "scheduled", index: true },
    previousStatus: { type: String, enum: [...WORK_ORDER_STATUSES, null], default: null },
    campaignId: { type: String, default: null, index: true },
    assignedUserId: { type: String, default: null, index: true },
    issuedAt: { type: Date, required: true, default: () => new Date() },
    issuedBy: { type: String, required: true },
    acknowledgedAt: { type: Date, default: null },
    acknowledgedBy: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);
workOrderSchema.index({ bookingId: 1, vendorId: 1 }, { unique: true });
workOrderSchema.plugin(citiesFromItems);
export const WorkOrder = mongoose.model("WorkOrder", workOrderSchema, "work_orders");

/** Admin overrides: reason is mandatory and the row is permanent (also mirrored to the audit log). */
const overrideSchema = new Schema(
  {
    entity: { type: String, required: true },
    entityId: { type: String, required: true },
    field: { type: String, required: true },
    oldValue: { type: Schema.Types.Mixed, default: null },
    newValue: { type: Schema.Types.Mixed, default: null },
    reason: { type: String, required: true, minlength: 5 },
    adminUserId: { type: String, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);
export const Override = mongoose.model("Override", overrideSchema, "overrides");
