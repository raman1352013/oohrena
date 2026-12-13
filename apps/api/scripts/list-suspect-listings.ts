/**
 * F7: lists live (approved) listings that look like test data, for the team to review.
 * Read-only: it changes nothing. Removing or suspending a listing is a separate, audited Admin action.
 *
 *   npx tsx scripts/list-suspect-listings.ts            (MONGODB_URI from apps/api/.env)
 *
 * Signals: test-like title, rate under ₹1,000, city not in Admin → Cities, city spelled in a
 * different case from another listing's city.
 */
import "dotenv/config";
import mongoose from "mongoose";
import { Inventory } from "../src/models/inventory.js";
import { CityRollout } from "../src/models/city-rollout.js";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("Set MONGODB_URI");
await mongoose.connect(uri);

const live = await Inventory.find({ status: "approved" }).select("_id vendorId title city rate").lean();
const known = new Set((await CityRollout.find().select("city").lean()).map((c) => c.city.trim().toLowerCase()));
const spellings = new Map<string, Set<string>>();
for (const i of live) {
  const k = i.city.trim().toLowerCase();
  spellings.set(k, (spellings.get(k) ?? new Set()).add(i.city.trim()));
}

const TEST_TITLE = /^(test|qa|demo|sample|dummy|asd|qwe|xyz)|^(.)\2{2,}|^[a-z]{1,8}$/i;
const rows = [];
for (const i of live) {
  const why: string[] = [];
  if (TEST_TITLE.test(i.title.trim())) why.push("test-like title");
  if (i.rate < 1000) why.push(`rate ₹${i.rate}`);
  if (known.size && !known.has(i.city.trim().toLowerCase())) why.push("city not in Cities master");
  if ((spellings.get(i.city.trim().toLowerCase())?.size ?? 0) > 1) why.push("city spelled differently elsewhere");
  if (why.length) rows.push({ inventoryId: i._id, vendorId: i.vendorId, title: i.title, city: i.city, rate: i.rate, why: why.join("; ") });
}

console.table(rows);
console.log(`${rows.length} of ${live.length} live listings flagged. Nothing was changed.`);
await mongoose.disconnect();
