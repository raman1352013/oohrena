import { Schema, model } from "mongoose";
import { STATE_CODES } from "@oohrena/shared";

const locationMasterSchema = new Schema(
  {
    _id: { type: String, required: true }, // LOC-000001
    locationId: { type: String, required: true, unique: true },
    stateCode: { type: String, enum: STATE_CODES, required: true, index: true },
    zone: { type: String, default: "" },
    zoneKey: { type: String, default: "" },
    district: { type: String, required: true },
    city: { type: String, required: true },
    area: { type: String, default: "" },
    districtKey: { type: String, required: true },
    cityKey: { type: String, required: true },
    areaKey: { type: String, default: "" },
    active: { type: Boolean, default: true, index: true },
    createdBy: { type: String, required: true },
  },
  { collection: "location_masters", timestamps: true },
);

locationMasterSchema.index({ stateCode: 1, districtKey: 1, cityKey: 1, areaKey: 1 }, { unique: true });

export const LocationMaster = model("LocationMaster", locationMasterSchema);
