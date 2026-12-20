import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from "@oohrena/shared";

const evidenceSchema = new Schema(
  {
    fileId: { type: String, required: true }, name: { type: String, required: true }, mime: { type: String, required: true }, note: { type: String, default: null },
    lat: { type: Number, default: null }, lng: { type: Number, default: null }, accuracyM: { type: Number, default: null },
    by: { type: String, required: true }, at: { type: Date, required: true },
  },
  { _id: false },
);

/** Priority 2, central tasks. "Overdue" is never stored: it follows from status and due date. */
const taskSchema = new Schema(
  {
    _id: { type: String, required: true }, // TSK-2026-000001
    title: { type: String, required: true },
    description: { type: String, default: "" },
    type: { type: String, enum: TASK_TYPES, default: "general" },
    priority: { type: String, enum: TASK_PRIORITIES, default: "normal" },
    status: { type: String, enum: TASK_STATUSES, required: true, index: true },
    assigneeId: { type: String, default: null, index: true },
    reviewerId: { type: String, default: null, index: true },
    createdBy: { type: String, required: true, index: true },
    cityId: { type: String, default: null, index: true },
    relatedId: { type: String, default: null, index: true },
    dueAt: { type: Date, required: true, index: true },
    evidenceNeeded: { type: Boolean, default: false },
    evidence: { type: [evidenceSchema], default: [] },
    /** Everyone who worked on it; they can never review it, even after it is given to someone else. */
    workedBy: { type: [String], default: [] },
    blockedReason: { type: String, default: null },
    blockedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    approvedBy: { type: String, default: null },
    completedAt: { type: Date, default: null },
    /** 0 = with the assignee; 1 = their manager; 2 = the manager's manager… Cleared when the task moves on. */
    escalationLevel: { type: Number, default: 0 },
    escalatedTo: { type: [String], default: [] },
    escalatedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);
taskSchema.index({ status: 1, dueAt: 1 });
export const Task = mongoose.model("Task", taskSchema, "tasks");
export type TaskDoc = InferSchemaType<typeof taskSchema> & { _id: string; createdAt: Date; updatedAt: Date };

/** History of a task. Append-only like the audit log: every way to change or delete a row through Mongoose throws. */
const activitySchema = new Schema(
  {
    taskId: { type: String, required: true, immutable: true },
    at: { type: Date, required: true, default: () => new Date(), immutable: true },
    by: { type: String, default: null, immutable: true }, // null = the system
    type: { type: String, enum: ["created", "assigned", "status", "comment", "evidence", "due", "escalated", "handover"], required: true, immutable: true },
    from: { type: String, default: null, immutable: true },
    to: { type: String, default: null, immutable: true },
    text: { type: String, default: null, immutable: true },
  },
  { versionKey: false },
);
activitySchema.index({ taskId: 1, at: 1 });
activitySchema.index({ by: 1, at: -1 });
const APPEND_ONLY = "Task history is append-only";
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  activitySchema.pre(op, function () { throw new Error(APPEND_ONLY); });
}
activitySchema.pre("save", function () { if (!this.isNew) throw new Error(APPEND_ONLY); });
activitySchema.pre("deleteOne", { document: true, query: false }, function () { throw new Error(APPEND_ONLY); });
activitySchema.pre("bulkWrite", function () { throw new Error(APPEND_ONLY); });
export const TaskActivity = mongoose.model("TaskActivity", activitySchema, "task_activity");

const reportBody = { summary: { type: String, required: true }, problems: { type: String, default: "" }, plan: { type: String, default: "" }, figures: { type: Schema.Types.Mixed, required: true } };
/** One report per person and day. Sending it again the same day keeps the earlier text in `versions`. */
const dailyReportSchema = new Schema(
  {
    _id: { type: String, required: true }, // DRP-2026-000001
    userId: { type: String, required: true, immutable: true },
    day: { type: String, required: true, immutable: true }, // YYYY-MM-DD, Indian time
    /** The person's cities on that day (null = every city). */
    cityIds: { type: [String], default: null },
    ...reportBody,
    submittedAt: { type: Date, required: true },
    versions: { type: [new Schema({ ...reportBody, at: { type: Date, required: true } }, { _id: false })], default: [] },
  },
  { timestamps: true, versionKey: false },
);
dailyReportSchema.index({ userId: 1, day: 1 }, { unique: true });
dailyReportSchema.index({ day: 1 });
export const DailyReport = mongoose.model("DailyReport", dailyReportSchema, "daily_reports");
