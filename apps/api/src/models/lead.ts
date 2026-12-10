import mongoose, { Schema } from "mongoose";
import { CATEGORY_IDS, CREATIVE_STATUSES, LEAD_SOURCES, LEAD_STATUSES } from "@oohrena/shared";

const briefSchema = new Schema(
  {
    campaignName: { type: String, default: null },
    objective: { type: String, default: null },
    targetAudience: { type: String, default: null },
    creativeStatus: { type: String, enum: [...CREATIVE_STATUSES, null], default: null },
    printingRequired: { type: Boolean, default: null },
    mountingRequired: { type: Boolean, default: null },
    monitoringRequired: { type: Boolean, default: null },
    zone: { type: String, default: null },
    area: { type: String, default: null },
  },
  { _id: false },
);

/** Module 1/3: every inquiry, from any source, gets one never-reused Lead ID. */
const leadSchema = new Schema(
  {
    _id: { type: String, required: true }, // LD-2026-000001
    source: { type: String, enum: LEAD_SOURCES, required: true },
    clientId: { type: String, default: null, index: true },
    partnerId: { type: String, default: null, index: true },
    createdBy: { type: String, required: true },
    inventoryIds: { type: [String], default: [] },
    city: { type: String, default: null },
    category: { type: String, enum: [...CATEGORY_IDS, null], default: null },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    qty: { type: Number, default: 1 },
    budget: { type: Number, default: null },
    requirement: { type: String, default: "" },
    brief: { type: briefSchema, default: null },
    status: { type: String, enum: LEAD_STATUSES, default: "new", index: true },
    contact: { name: String, email: String, mobile: String, company: String },
  },
  { timestamps: true, versionKey: false },
);
leadSchema.index({ createdAt: -1 });
export const Lead = mongoose.model("Lead", leadSchema, "leads");
