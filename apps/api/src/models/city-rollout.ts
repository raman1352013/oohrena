import { Schema, model } from "mongoose";
import { CITY_STATUSES, STATE_CODES } from "@oohrena/shared";

/** Master MVP Blueprint Part 3: one row per pilot/live city. Retired, never deleted. */
const historySchema = new Schema(
  {
    from: { type: String, enum: [...CITY_STATUSES, null], default: null },
    to: { type: String, enum: CITY_STATUSES, required: true },
    by: { type: String, required: true },
    at: { type: Date, required: true },
    reason: { type: String, required: true },
  },
  { _id: false },
);

const cityRolloutSchema = new Schema(
  {
    _id: { type: String, required: true }, // CTY-000001
    stateCode: { type: String, enum: STATE_CODES, required: true },
    city: { type: String, required: true },
    cityKey: { type: String, required: true },
    status: { type: String, enum: CITY_STATUSES, required: true, index: true },
    history: { type: [historySchema], default: [] },
    createdBy: { type: String, required: true },
    /** Made by the system with the first record in the city; a person's create or status change clears it. */
    auto: { type: Boolean, default: false },
    /** City manager (USR-). */
    managerId: { type: String, default: null },
    /** Latest readiness review (Mandate Part 4): needed before Pilot / Public. Older ones stay in the audit log. */
    readiness: { type: Schema.Types.Mixed, default: null },
  },
  { collection: "city_rollouts", timestamps: true },
);

cityRolloutSchema.index({ stateCode: 1, cityKey: 1 }, { unique: true });

export const CityRollout = model("CityRollout", cityRolloutSchema);
