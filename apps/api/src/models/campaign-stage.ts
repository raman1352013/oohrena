import { Schema, model, type ClientSession } from "mongoose";
import { CAMPAIGN_OUTCOMES, CAMPAIGN_STAGES } from "@oohrena/shared";
import { nextId } from "../lib/ids.js";

/**
 * Module 10: the Campaign ID and stage history of every inquiry. Kept beside the lead, quote, booking and campaign
 * records, which stay as they are; the running campaign (`campaigns`) takes over the ID reserved here.
 */
const entrySchema = new Schema(
  {
    stage: { type: String, enum: CAMPAIGN_STAGES, required: true },
    at: { type: Date, required: true },
    by: { type: String, default: null },
    /** The record that shows it: QT-, BK-, WO-, SWO-… */
    ref: { type: String, default: null },
    note: { type: String, default: null },
    recordedAt: { type: Date, required: true },
  },
  { _id: false },
);

const campaignStageSchema = new Schema(
  {
    _id: { type: String, required: true }, // CMP-2026-000001
    leadId: { type: String, required: true, unique: true },
    stage: { type: String, enum: CAMPAIGN_STAGES, default: "inquiry" },
    outcome: { type: String, enum: CAMPAIGN_OUTCOMES, default: "open" },
    /** Only ever added to. */
    history: { type: [entrySchema], default: [] },
    plan: { type: new Schema({ text: String, by: String, at: Date }, { _id: false }), default: null },
    /** Who printed when printing was quoted but no printing work order was issued. */
    printing: { type: new Schema({ note: String, by: String, at: Date }, { _id: false }), default: null },
  },
  { collection: "campaign_stages", timestamps: true, versionKey: false },
);
campaignStageSchema.index({ outcome: 1, stage: 1, updatedAt: -1 });
export const CampaignStageRecord = model("CampaignStageRecord", campaignStageSchema);

/** Opens the stage record of an inquiry. `campaignId` is given for campaigns that already run. */
export async function openCampaignStages(l: { _id: string; createdAt?: Date | null; createdBy?: string | null }, session?: ClientSession | null, campaignId?: string) {
  const now = new Date();
  const [doc] = await CampaignStageRecord.create(
    [{ _id: campaignId ?? (await nextId("CMP", session ?? undefined)), leadId: l._id, history: [{ stage: "inquiry", at: l.createdAt ?? now, by: l.createdBy ?? null, ref: l._id, recordedAt: now }] }],
    { session: session ?? undefined },
  );
  return doc!._id;
}
