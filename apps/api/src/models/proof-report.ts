import { Schema, model } from "mongoose";
import { CLIENT_ACCEPTANCE_DECISIONS, PROOF_REPORT_COMPLETENESS } from "@oohrena/shared";

/** F-2 Digital Proof Report version (PRR-2026-000001). The snapshot never changes; acceptance is recorded once. */
const proofReportSchema = new Schema(
  {
    _id: { type: String, required: true },
    campaignId: { type: String, required: true },
    clientId: { type: String, default: null },
    version: { type: Number, required: true },
    completeness: { type: String, enum: PROOF_REPORT_COMPLETENESS, required: true },
    snapshot: { type: Schema.Types.Mixed, required: true, immutable: true },
    sha256: { type: String, required: true, immutable: true },
    generatedBy: { type: String, required: true },
    acceptance: {
      type: new Schema(
        { decision: { type: String, enum: CLIENT_ACCEPTANCE_DECISIONS, required: true }, by: { type: String, required: true }, at: { type: Date, required: true }, remarks: { type: String, default: null } },
        { _id: false },
      ),
      default: null,
    },
  },
  { collection: "proof_reports", timestamps: true, versionKey: false },
);
proofReportSchema.index({ campaignId: 1, version: 1 }, { unique: true });
export const ProofReport = model("ProofReport", proofReportSchema);
