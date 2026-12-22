/**
 * P4-5 load-test server (local only, never staging / production). Starts an in-memory MongoDB replica set,
 * seeds the test accounts plus a large dataset, runs every background job once and times it, then serves the API
 * twice on the same data:
 *   - "fast" instance (LOAD_PORT_FAST, default 4100) with rate limits raised, to measure the application itself;
 *   - "real" instance (LOAD_PORT_REAL, default 4101) with the production defaults (300 / min, sign-in 10 / min).
 * Prints one line `LOAD_READY {json}` when ready. Used by scripts/load-test.mjs; data is lost on exit.
 *
 *   SEED_PASSWORD=… LOAD_LISTINGS=5000 LOAD_LEADS=3000 npx tsx scripts/load-server.ts
 */
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { CATEGORY_IDS, LEAD_SOURCES, LEAD_STATUSES, categoryDef, password as passwordPolicy } from "@oohrena/shared";
import { loadConfig } from "../src/config.js";
import { connectDb } from "../src/db.js";
import { createApp } from "../src/app.js";
import { seedTestAccounts, seedTestEmployees } from "../src/seed-accounts.js";
import { User, Vendor } from "../src/models/foundation.js";
import { Inventory } from "../src/models/inventory.js";
import { Lead } from "../src/models/lead.js";
import { executeJob, getRegisteredJobs, registerDefaultJobs } from "../src/services/job-runner.js";

process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL("../../../node_modules/.cache/mongodb-memory-server", import.meta.url));

const pw = passwordPolicy.safeParse(process.env.SEED_PASSWORD ?? "");
if (!pw.success) throw new Error("Set SEED_PASSWORD (10+ chars, upper, lower, digit, symbol)");
const LISTINGS = Number(process.env.LOAD_LISTINGS ?? 5000);
const LEADS = Number(process.env.LOAD_LEADS ?? 3000);
const PORT_FAST = Number(process.env.LOAD_PORT_FAST ?? 4100);
const PORT_REAL = Number(process.env.LOAD_PORT_REAL ?? 4101);

const CITIES = [
  { city: "Orai", lat: 25.99, lng: 79.45, pin: "285001" },
  { city: "Jhansi", lat: 25.45, lng: 78.57, pin: "284001" },
  { city: "Gwalior", lat: 26.22, lng: 78.18, pin: "474001" },
  { city: "Kanpur", lat: 26.45, lng: 80.33, pin: "208001" },
  { city: "Lucknow", lat: 26.85, lng: 80.95, pin: "226001" },
  { city: "Agra", lat: 27.18, lng: 78.01, pin: "282001" },
  { city: "Indore", lat: 22.72, lng: 75.86, pin: "452001" },
  { city: "Bhopal", lat: 23.26, lng: 77.41, pin: "462001" },
  { city: "Prayagraj", lat: 25.44, lng: 81.85, pin: "211001" },
  { city: "Varanasi", lat: 25.32, lng: 82.97, pin: "221001" },
];
const LOCALITIES = ["Station Road", "Civil Lines", "Bus Stand", "Main Market", "Collectorate", "Ring Road", "College Chowk", "Hospital Road"];

const t0 = Date.now();
const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const base = { NODE_ENV: "development", MONGODB_URI: rs.getUri("oohrena_load") };
const cfgFast = loadConfig({ ...base, AUTH_RATE_LIMIT_PER_MINUTE: 1_000_000, RATE_LIMIT_PER_MINUTE: 10_000_000 });
const cfgReal = loadConfig({ ...base, AUTH_RATE_LIMIT_PER_MINUTE: 10, RATE_LIMIT_PER_MINUTE: 300 });
await connectDb(cfgFast.MONGODB_URI);
const quiet = () => undefined;
await seedTestAccounts(cfgFast, pw.data, quiet);
await seedTestEmployees(cfgFast);

const vendorUser = await User.findOne({ email: "vendor@test.oohrena.local" }).lean();
const clientUser = await User.findOne({ email: "client@test.oohrena.local" }).lean();
const vendor = await Vendor.findOne({ userId: vendorUser!._id }).lean();
if (!vendor || !clientUser) throw new Error("seeded vendor / client missing");

// Large dataset, inserted directly (the API path for one listing is exercised by the E2E script).
const listings = [];
const ids: string[] = [];
for (let i = 0; i < LISTINGS; i++) {
  const cat = CATEGORY_IDS[i % CATEGORY_IDS.length]!;
  const def = categoryDef(cat)!;
  const c = CITIES[i % CITIES.length]!;
  const loc = LOCALITIES[i % LOCALITIES.length]!;
  const lat = c.lat + ((i * 7919) % 1000) / 20000 - 0.025;
  const lng = c.lng + ((i * 104729) % 1000) / 20000 - 0.025;
  const id = `INV-${def.code}-${String(800000 + i).padStart(6, "0")}`;
  ids.push(id);
  const rate = 5000 + ((i * 37) % 60) * 1000;
  listings.push({
    _id: id, vendorId: vendor._id, category: cat, title: `LOAD ${loc} ${def.name} ${i}`, city: c.city, locality: loc, landmark: `Near ${loc}`,
    address: `${loc}, ${c.city}`, pin: c.pin, location: { type: "Point", coordinates: [lng, lat] }, rate, pricingUnit: def.units[0], quantity: 1,
    attributes: {}, status: "approved", dataType: "VERIFIED", indicativePrice: Math.round(rate * 1.2), createdBy: vendorUser!._id,
  });
}
for (let i = 0; i < listings.length; i += 1000) await Inventory.insertMany(listings.slice(i, i + 1000), { ordered: false });

const leads = [];
for (let i = 0; i < LEADS; i++) {
  const c = CITIES[i % CITIES.length]!;
  const from = new Date(Date.now() + ((i % 60) + 7) * 86_400_000);
  leads.push({
    _id: `LD-2026-${String(900000 + i).padStart(6, "0")}`, source: LEAD_SOURCES[i % LEAD_SOURCES.length], createdBy: clientUser._id, clientId: clientUser.orgId,
    from, to: new Date(from.getTime() + 30 * 86_400_000), status: LEAD_STATUSES[i % LEAD_STATUSES.length], city: c.city,
    inventoryIds: [ids[i % ids.length]], requirement: `LOAD inquiry ${i}`,
  });
}
for (let i = 0; i < leads.length; i += 1000) await Lead.insertMany(leads.slice(i, i + 1000), { ordered: false });
const seedMs = Date.now() - t0;

// Every background job once, on this dataset.
registerDefaultJobs();
const jobs: { name: string; status: string; durationMs: number; processed: number; error?: string }[] = [];
const names = getRegisteredJobs().map((j) => j.name);
for (const name of names) {
  const s = Date.now();
  try {
    const r = await executeJob(name);
    jobs.push({ name, status: r.status, durationMs: r.durationMs ?? Date.now() - s, processed: r.processedCount, ...(r.error ? { error: r.error.slice(0, 160) } : {}) });
  } catch (e) {
    jobs.push({ name, status: "threw", durationMs: Date.now() - s, processed: 0, error: (e as Error).message.slice(0, 160) });
  }
}

const fast = createApp(cfgFast).listen(PORT_FAST);
const real = createApp(cfgReal).listen(PORT_REAL);
await new Promise((r) => setTimeout(r, 300));
const counts = { listings: await Inventory.countDocuments(), leads: await Lead.countDocuments(), users: await User.countDocuments() };
console.log(`LOAD_READY ${JSON.stringify({ fast: PORT_FAST, real: PORT_REAL, seedMs, counts, jobs, sampleListing: ids[0] })}`);

const stop = async () => {
  fast.close();
  real.close();
  await rs.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
