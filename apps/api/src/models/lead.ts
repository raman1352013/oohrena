import mongoose, { Schema } from "mongoose";
import { CATEGORY_IDS, LEAD_SOURCES, LEAD_STATUSES } from "@oohrena/shared";
import { resolveCityId, uniqueIds } from "../lib/city-resolver.js";
import { openCampaignStages } from "./campaign-stage.js";
import { cityIdsOfListings } from "./city-link.js";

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
    /** The state chosen with the city: tells two cities of one name apart. */
    stateCode: { type: String, default: null },
    /** City master links: the cities of the chosen sites plus the typed city. */
    cityIds: { type: [String], default: [], index: true },
    category: { type: String, enum: [...CATEGORY_IDS, null], default: null },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    qty: { type: Number, default: 1 },
    budget: { type: Number, default: null },
    requirement: { type: String, default: "" },
    status: { type: String, enum: LEAD_STATUSES, default: "new", index: true },
    contact: { name: String, email: String, mobile: String, company: String },
  },
  { timestamps: true, versionKey: false },
);
leadSchema.index({ createdAt: -1 });
leadSchema.pre("save", async function () {
  if (this.isNew || this.isModified("inventoryIds") || this.isModified("city")) {
    const sites = await cityIdsOfListings(this.inventoryIds, this.$session());
    const typed = this.city ? await resolveCityId(this.city, { stateCode: this.stateCode }) : null;
    // A site without a city link keeps the whole lead "not linked" (see cityIdsOfListings).
    this.cityIds = this.inventoryIds.length && !sites.length ? [] : uniqueIds([...sites, typed]);
  }
});
/** Module 10: the Campaign ID exists from the inquiry on, whichever way the inquiry came in. */
leadSchema.pre("save", function () {
  this.$locals.opened = this.isNew;
});
leadSchema.post("save", async function () {
  if (!this.$locals.opened) return;
  this.$locals.opened = false;
  await openCampaignStages({ _id: this._id, createdAt: (this as { createdAt?: Date }).createdAt ?? null, createdBy: this.createdBy }, this.$session());
});
export const Lead = mongoose.model("Lead", leadSchema, "leads");
