import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { TRAINING_AUDIENCES, TRAINING_MODES, TRAINING_STATUSES } from "@oohrena/shared";

/** P3B-6 training. New collections beside the vendor and employee records; neither is changed. */
const topicSchema = new Schema(
  {
    _id: { type: String, required: true }, // TRT-000001
    name: { type: String, required: true },
    nameKey: { type: String, required: true, unique: true },
    audience: { type: String, enum: TRAINING_AUDIENCES, required: true },
    description: { type: String, default: "" },
    active: { type: Boolean, default: true },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);
export const TrainingTopic = mongoose.model("TrainingTopic", topicSchema, "training_topics");

const step = new Schema({ at: { type: Date, required: true }, by: { type: String, required: true }, what: { type: String, required: true }, note: { type: String, default: null } }, { _id: false });

const recordSchema = new Schema(
  {
    _id: { type: String, required: true }, // TRR-2026-000001
    topicId: { type: String, required: true, index: true },
    audience: { type: String, enum: TRAINING_AUDIENCES, required: true },
    vendorId: { type: String, default: null, index: true },
    attendees: { type: [String], default: [] },
    participantId: { type: String, default: null, index: true },
    day: { type: String, required: true, index: true },
    mode: { type: String, enum: TRAINING_MODES, required: true },
    status: { type: String, enum: TRAINING_STATUSES, required: true, index: true },
    notes: { type: String, default: "" },
    trainerId: { type: String, required: true, index: true },
    cityId: { type: String, default: null, index: true },
    files: { type: [new Schema({ fileId: String, name: String, mime: String, by: String, at: Date }, { _id: false })], default: [] },
    history: { type: [step], default: [] },
  },
  { timestamps: true, versionKey: false },
);
recordSchema.index({ day: -1 });
export const TrainingRecord = mongoose.model("TrainingRecord", recordSchema, "training_records");
export type TrainingRecordDoc = InferSchemaType<typeof recordSchema> & { _id: string; createdAt: Date };
