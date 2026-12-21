import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_SOURCES, TICKET_STATUSES } from "@oohrena/shared";

/**
 * P3B-3 support tickets (Mandate 5.11). New collection beside the existing records: a ticket only points at a vendor,
 * client or record by ID, it never changes them. "Past SLA" is never stored: it follows from the dates and the settings.
 */
const supportTicketSchema = new Schema(
  {
    _id: { type: String, required: true }, // TKT-2026-000001
    subject: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    priority: { type: String, enum: TICKET_PRIORITIES, default: "normal" },
    status: { type: String, enum: TICKET_STATUSES, required: true, index: true },
    source: { type: String, enum: TICKET_SOURCES, required: true, immutable: true },
    /** VND- or CLT- the ticket belongs to; null for an employee's own ticket. */
    orgId: { type: String, default: null, index: true, immutable: true },
    /** The login that raised it (for a ticket typed by staff for a caller: that staff member). */
    raisedBy: { type: String, required: true, index: true, immutable: true },
    /** Typed in by staff for a vendor or advertiser who called or wrote in. */
    recordedForOrg: { type: Boolean, default: false, immutable: true },
    departmentId: { type: String, default: null, index: true },
    assigneeId: { type: String, default: null, index: true },
    cityId: { type: String, default: null, index: true },
    relatedId: { type: String, default: null, index: true },
    /** First time somebody at OOHRENA took it up (assigned, answered or resolved). */
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: String, default: null },
    resolution: { type: String, default: null },
    closedAt: { type: Date, default: null },
    closedBy: { type: String, default: null },
    reopenCount: { type: Number, default: 0 },
    reopenedAt: { type: Date, default: null },
    /** 0 = with the department; 1 = its head; 2 = the head's manager… Cleared when the ticket is resolved or reassigned. */
    escalationLevel: { type: Number, default: 0 },
    escalatedTo: { type: [String], default: [] },
    escalatedAt: { type: Date, default: null },
    /** The response-time alert was sent once for this ticket. */
    responseAlertAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);
supportTicketSchema.index({ status: 1, createdAt: 1 });
supportTicketSchema.index({ createdAt: -1 });
export const SupportTicket = mongoose.model("SupportTicket", supportTicketSchema, "support_tickets");
export type SupportTicketDoc = InferSchemaType<typeof supportTicketSchema> & { _id: string; createdAt: Date; updatedAt: Date };

const fileSchema = new Schema({ fileId: { type: String, required: true }, name: { type: String, required: true }, mime: { type: String, required: true } }, { _id: false });

/**
 * Everything that happened to a ticket, messages included. Append-only like the audit log: every way to change or
 * delete a row through Mongoose throws.
 */
const ticketActivitySchema = new Schema(
  {
    ticketId: { type: String, required: true, immutable: true },
    at: { type: Date, required: true, default: () => new Date(), immutable: true },
    by: { type: String, default: null, immutable: true }, // null = the system
    byStaff: { type: Boolean, default: true, immutable: true },
    type: { type: String, enum: ["created", "assigned", "status", "escalated", "message"], required: true, immutable: true },
    /** "assigned": previous and new department (DPT-); "escalated": to = the person (USR-); "status": the statuses. */
    from: { type: String, default: null, immutable: true },
    to: { type: String, default: null, immutable: true },
    /** "assigned": the person it was given to inside the department, if any. */
    toUser: { type: String, default: null, immutable: true },
    text: { type: String, default: null, immutable: true },
    internal: { type: Boolean, default: false, immutable: true },
    files: { type: [fileSchema], default: [], immutable: true },
  },
  { versionKey: false },
);
ticketActivitySchema.index({ ticketId: 1, at: 1 });
const APPEND_ONLY = "Ticket history is append-only";
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  ticketActivitySchema.pre(op, function () {
    throw new Error(APPEND_ONLY);
  });
}
ticketActivitySchema.pre("save", function () {
  if (!this.isNew) throw new Error(APPEND_ONLY);
});
ticketActivitySchema.pre("deleteOne", { document: true, query: false }, function () {
  throw new Error(APPEND_ONLY);
});
ticketActivitySchema.pre("bulkWrite", function () {
  throw new Error(APPEND_ONLY);
});
export const TicketActivity = mongoose.model("TicketActivity", ticketActivitySchema, "ticket_activity");
