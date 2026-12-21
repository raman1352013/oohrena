import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { PHOTO_KINDS, SURVEY_STATUSES } from "@oohrena/shared";

/**
 * P3B-4 site surveys (Mandate "Inventory Survey"). Own collection beside the VBCC records: a survey points at a vendor
 * and, once there is one, at the site (INV-). It never changes a listing the vendor already has.
 */
const surveySchema = new Schema(
  {
    _id: { type: String, required: true }, // SRV-2026-000001
    vendorId: { type: String, required: true, index: true },
    /** The site: given for another look at an existing one, or set when a new site is accepted. */
    inventoryId: { type: String, default: null, index: true },
    /** Details of a new site, in the same shape a vendor types a listing in. */
    site: { type: Schema.Types.Mixed, default: null },
    cityId: { type: String, default: null, index: true },
    status: { type: String, enum: SURVEY_STATUSES, required: true, index: true },
    surveyedBy: { type: String, required: true, index: true, immutable: true },
    /** Day of the survey in India (YYYY-MM-DD); one survey per site and day (Mandate: unique site + survey date). */
    surveyDay: { type: String, required: true },
    metWith: { type: String, default: "" },
    notes: { type: String, default: "" },
    gps: {
      type: new Schema({ lat: Number, lng: Number, accuracyM: Number, at: Date }, { _id: false }),
      default: null,
    },
    photos: {
      type: [
        new Schema(
          {
            fileId: { type: String, required: true },
            sha256: { type: String, required: true },
            pHash: { type: String, default: null },
            kind: { type: String, enum: [...PHOTO_KINDS, null], default: null },
            capturedAt: { type: Date, default: null },
            at: { type: Date, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    submittedAt: { type: Date, default: null },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    /** Why it was returned or cancelled. */
    reason: { type: String, default: null },
    history: {
      type: [new Schema({ at: { type: Date, required: true }, by: { type: String, required: true }, what: { type: String, required: true }, note: { type: String, default: null } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true, versionKey: false },
);
surveySchema.index({ inventoryId: 1, surveyDay: 1 }, { unique: true, partialFilterExpression: { inventoryId: { $type: "string" }, status: { $in: ["draft", "submitted", "accepted", "returned"] } } });
surveySchema.index({ createdAt: -1 });
export const SiteSurvey = mongoose.model("SiteSurvey", surveySchema, "site_surveys");
export type SiteSurveyDoc = InferSchemaType<typeof surveySchema> & { _id: string; createdAt: Date; updatedAt: Date };
