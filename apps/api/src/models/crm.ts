import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { APPOINTMENT_STATUSES, CONSENT_METHODS, SALES_LEAD_KINDS, SALES_LEAD_STATUSES, SALES_SOURCES, VISIT_OUTCOMES } from "@oohrena/shared";

const followUpSchema = new Schema(
  {
    followUpId: { type: String, required: true }, dueAt: { type: Date, required: true }, note: { type: String, default: "" },
    status: { type: String, enum: ["open", "done", "cancelled"], default: "open" }, outcome: { type: String, default: null }, doneAt: { type: Date, default: null },
    by: { type: String, required: true }, doneBy: { type: String, default: null },
  },
  { _id: false },
);
/** Consent is never overwritten: a withdrawal or a new consent is one more row (UAT-CN-03). */
const consentSchema = new Schema(
  {
    status: { type: String, enum: ["given", "withdrawn"], required: true }, version: { type: String, required: true }, text: { type: String, required: true },
    name: { type: String, required: true }, method: { type: String, enum: CONSENT_METHODS, required: true }, note: { type: String, default: "" },
    by: { type: String, required: true }, at: { type: Date, required: true },
  },
  { _id: false },
);
const historySchema = new Schema({ at: { type: Date, required: true }, by: { type: String, default: null }, what: { type: String, required: true }, note: { type: String, default: null } }, { _id: false });

/** Priority 2, sales CRM: a media owner or advertiser to win. A client's request for media stays in `leads` (LD-). */
const salesLeadSchema = new Schema(
  {
    _id: { type: String, required: true }, // SLD-2026-000001
    kind: { type: String, enum: SALES_LEAD_KINDS, required: true },
    status: { type: String, enum: SALES_LEAD_STATUSES, default: "open", index: true },
    stage: { type: String, required: true },
    stageAt: { type: Date, required: true },
    businessName: { type: String, required: true },
    contactName: { type: String, required: true },
    mobile: { type: String, required: true, index: true },
    email: { type: String, default: null },
    /** City master link; always set. */
    cityId: { type: String, required: true, index: true },
    area: { type: String, default: "" },
    /** Location master row of the area, when the name matches one (LOC-). */
    areaId: { type: String, default: null },
    categories: { type: [String], default: [] },
    industry: { type: String, default: "" },
    source: { type: String, enum: SALES_SOURCES, required: true },
    campaign: { type: String, default: "" },
    expectedValue: { type: Number, default: null },
    ownerId: { type: String, required: true, index: true },
    createdBy: { type: String, required: true },
    /** contact + kind + city + area (Mandate Part 8). */
    dupKey: { type: String, required: true, index: true },
    followUps: { type: [followUpSchema], default: [] },
    /** Earliest open follow-up, kept in step on every change. */
    nextFollowUpAt: { type: Date, default: null, index: true },
    consents: { type: [consentSchema], default: [] },
    lostReason: { type: String, default: null },
    closedAt: { type: Date, default: null },
    converted: { type: new Schema({ type: { type: String, enum: ["vendor", "inquiry"], required: true }, id: { type: String, required: true }, by: String, at: { type: Date, required: true } }, { _id: false }), default: null },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);
salesLeadSchema.index({ createdAt: -1 });
salesLeadSchema.index({ "converted.id": 1 }, { partialFilterExpression: { "converted.id": { $type: "string" } } });
export const SalesLead = mongoose.model("SalesLead", salesLeadSchema, "sales_leads");
export type SalesLeadDoc = InferSchemaType<typeof salesLeadSchema> & { _id: string; createdAt: Date; updatedAt: Date };

/** Appointments and field visits. Moving one closes it as "rescheduled" and opens a new one, so nothing is overwritten. */
const appointmentSchema = new Schema(
  {
    _id: { type: String, required: true }, // APT-2026-000001
    salesLeadId: { type: String, required: true, index: true },
    cityId: { type: String, required: true, index: true },
    assigneeId: { type: String, required: true, index: true },
    at: { type: Date, required: true, index: true },
    place: { type: String, default: "" },
    purpose: { type: String, required: true },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: "scheduled", index: true },
    walkIn: { type: Boolean, default: false },
    rescheduledTo: { type: String, default: null },
    /** Why it was moved or cancelled. */
    reason: { type: String, default: null },
    visit: {
      type: new Schema(
        {
          outcome: { type: String, enum: VISIT_OUTCOMES, required: true }, metWith: { type: String, default: "" }, notes: { type: String, required: true },
          lat: { type: Number, default: null }, lng: { type: Number, default: null }, accuracyM: { type: Number, default: null },
          photos: { type: [String], default: [] }, at: { type: Date, required: true }, by: { type: String, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);
export const Appointment = mongoose.model("Appointment", appointmentSchema, "appointments");
export type AppointmentDoc = InferSchemaType<typeof appointmentSchema> & { _id: string; createdAt: Date };
