// End-to-end run of one campaign through the real API (default localhost:4000, e.g. `npm run dev:api:memory`).
// Usage: node apps/api/scripts/e2e-campaign.mjs <path-to-apps/api/.env | -> <out.json>
//   SEED_PASSWORD comes from that .env file, or from the environment when the path is "-" or missing.
//   E2E_API (default http://localhost:4000/api/v1) points at another API.
//   TEST_CITY (default Gwalior, the city of the demo data) is the city of the campaign; see test-place.mjs.
//   E2E_AUTH_WAIT=0 skips the pause every 9 logins (use it when the API's AUTH_RATE_LIMIT_PER_MINUTE is raised).
// Exits with code 1 when any flow step or check fails, so CI can rely on it.
import fs from "node:fs";
import { deflateSync } from "node:zlib";
import { testPlace } from "./test-place.mjs";

const [, , envPath, outPath = "e2e-result.json"] = process.argv;
const env = envPath && envPath !== "-" && fs.existsSync(envPath)
  ? Object.fromEntries(fs.readFileSync(envPath, "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]))
  : {};
const PW = env.SEED_PASSWORD ?? process.env.SEED_PASSWORD;
if (!PW) throw new Error("Set SEED_PASSWORD (in the .env file given as the first argument, or in the environment)");
const API = process.env.E2E_API ?? "http://localhost:4000/api/v1";
const AUTH_WAIT = process.env.E2E_AUTH_WAIT !== "0";
const PLACE = testPlace("Gwalior");
const RUN = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const results = [];
const ids = {};
let section = "";

// ---------- PNG generator (distinct images so duplicate checks don't trip) ----------
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "ascii"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
function photo(seed) {
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const W = 800, H = 500; const raw = Buffer.alloc((W * 3 + 1) * H);
  const rects = Array.from({ length: 6 }, () => [rnd() * W, rnd() * H, rnd() * 300 + 40, rnd() * 200 + 30, [rnd() * 255, rnd() * 255, rnd() * 255]]);
  const a = [rnd() * 255, rnd() * 255, rnd() * 255], b = [rnd() * 255, rnd() * 255, rnd() * 255];
  for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) {
    let c = a.map((v, i) => v + (b[i] - v) * ((x + y) / (W + H)));
    for (const [rx, ry, rw, rh, rc] of rects) if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) c = rc;
    const o = y * (W * 3 + 1) + 1 + x * 3; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
let pseq = Math.floor(Math.random() * 100000);
const png = () => new Blob([photo(++pseq)], { type: "image/png" });
const PDF = new Blob([Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], { type: "application/pdf" });
const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

// ---------- HTTP with timing ----------
async function raw(token, method, path, body) {
  const headers = { "x-auth-mode": "token" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const t0 = performance.now();
  const res = await fetch(API + path, { method, headers, body: payload });
  const buf = Buffer.from(await res.arrayBuffer());
  const ms = Math.round(performance.now() - t0);
  let json = {};
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("json") && buf.length) json = JSON.parse(buf.toString());
  return { status: res.status, ms, json, buf, ct };
}
const fd = (fields, files = []) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, String(v)); for (const [k, blob, name] of files) f.append(k, blob, name); return f; };

/** A step that must succeed. Throws (stopping the section) on failure. */
async function step(role, name, token, method, path, body, expect = [200, 201]) {
  const r = await raw(token, method, path, body);
  const ok = expect.includes(r.status);
  results.push({ section, role, name, method, path: path.replace(/[A-Z]{2,4}-[\d-]+(-V\d+)?/g, ":id"), status: r.status, ms: r.ms, ok, kind: "flow", error: ok ? undefined : JSON.stringify(r.json?.error ?? r.json).slice(0, 300) });
  console.log(`${ok ? "PASS" : "FAIL"} ${String(r.ms).padStart(5)}ms ${r.status} [${role}] ${name}`);
  if (!ok) throw new Error(`${name}: ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
  return r.json.data ?? r.json;
}
/** A security / rule check: the call must be refused with this status. Never throws. */
async function deny(role, name, token, method, path, body, want) {
  const r = await raw(token, method, path, body);
  const ok = r.status === want;
  results.push({ section, role, name, method, path: path.replace(/[A-Z]{2,4}-[\d-]+(-V\d+)?/g, ":id"), status: r.status, ms: r.ms, ok, kind: "check", want, error: ok ? undefined : JSON.stringify(r.json?.error ?? r.json).slice(0, 300) });
  console.log(`${ok ? "PASS" : "FAIL"} ${String(r.ms).padStart(5)}ms ${r.status} (want ${want}) [${role}] ${name}`);
}
async function run(name, fn) {
  section = name;
  console.log(`\n== ${name}`);
  try { await fn(); return true; } catch (e) { console.log("   section stopped:", e.message); results.push({ section, kind: "stopped", ok: false, error: e.message.slice(0, 400) }); return false; }
}

let nLogin = 0;
async function login(role, email) {
  if (AUTH_WAIT && ++nLogin % 9 === 0) { console.log("   (waiting 61s: auth rate limit is 10/min per IP)"); await new Promise((r) => setTimeout(r, 61_000)); }
  const d = await step(role, `Login (${email})`, null, "POST", "/auth/login", { email, password: PW });
  if (!d.token) throw new Error(`No token for ${email} (2FA?) ${JSON.stringify(d).slice(0, 200)}`);
  return d.token;
}

const T = {};
const started = Date.now();
const chain = [];

chain.push(await run("0. System health + logins", async () => {
  await step("public", "API health", null, "GET", "/system/health");
  T.admin = await login("Admin", "admin@test.oohrena.local");
  T.ops = await login("Ops", "ops@test.oohrena.local");
  T.finance = await login("Finance", "finance@test.oohrena.local");
  T.finance2 = await login("Finance B", "finance2@test.oohrena.local");
  T.client = await login("Client A", "client@test.oohrena.local");
  T.client2 = await login("Client B", "client2@test.oohrena.local");
  T.vendor = await login("Vendor A (media owner)", "vendor@test.oohrena.local");
  T.vendor2 = await login("Vendor B (KYC pending)", "vendor2@test.oohrena.local");
  T.auditor = await login("Auditor", "auditor@test.oohrena.local");
  T.verifier = await login("Verifier", "verifier@test.oohrena.local");
  T.partner = await login("Growth partner", "partner@test.oohrena.local");
  ids.vendorA = (await step("Vendor A (media owner)", "Read own vendor profile", T.vendor, "GET", "/vendors/me")).vendorId;
  await deny("public", "Wrong password refused", null, "POST", "/auth/login", { email: "client@test.oohrena.local", password: "Wrong-pass-123!" }, 401);
  await deny("public", "No session → admin API refused", null, "GET", "/admin/leads", undefined, 401);
}));

chain.push(await run("1. Vendor lists a site, Admin verifies it", async () => {
  const lat = PLACE.lat + Math.random() * 0.01, lng = PLACE.lng + Math.random() * 0.01;
  ids.geo = { lat, lng };
  const inv = await step("Vendor A (media owner)", "Create listing (draft)", T.vendor, "POST", "/vendors/me/inventory", {
    category: "hoarding", title: `TEST E2E ${RUN} ${PLACE.area} Hoarding`, city: PLACE.city, locality: PLACE.area, landmark: `Near ${PLACE.area}`,
    address: `${PLACE.area}, ${PLACE.city}`, pin: PLACE.pin, lat, lng, rate: 40000, pricingUnit: "per_month", quantity: 1, attributes: { widthFt: 40, heightFt: 20 },
  });
  ids.inv = inv.inventoryId;
  await step("Vendor A (media owner)", "Upload 3 site photos", T.vendor, "POST", `/vendors/me/inventory/${ids.inv}/photos`, fd({}, [["photos", png(), "s1.png"], ["photos", png(), "s2.png"], ["photos", png(), "s3.png"]]));
  // A listing leaves Draft only with permit, site owner and site GPS declared (14–15 Dec rules).
  await deny("Vendor A (media owner)", "Submit without permit / owner / GPS → 400", T.vendor, "POST", `/vendors/me/inventory/${ids.inv}/submit`, undefined, 400);
  await step("Vendor A (media owner)", "Declare permit (not required)", T.vendor, "PUT", `/vendors/me/inventory/${ids.inv}/permit`, fd({ required: "false" }));
  await step("Vendor A (media owner)", "Declare ownership (self)", T.vendor, "PUT", `/asset-ownership/me/${ids.inv}`, { ownerType: "self" });
  await step("Vendor A (media owner)", "Attach ownership document", T.vendor, "POST", `/asset-ownership/me/${ids.inv}/documents`, fd({}, [["file", PDF, "ownership.pdf"]]));
  await step("Vendor A (media owner)", "Capture site GPS on the device", T.vendor, "PUT", `/vendors/me/inventory/${ids.inv}/gps`, { source: "device", lat, lng, accuracyM: 8 });
  await step("Vendor A (media owner)", "Submit listing for review", T.vendor, "POST", `/vendors/me/inventory/${ids.inv}/submit`);
  await step("Verifier", "Verify ownership declaration", T.verifier, "POST", `/asset-ownership/${ids.inv}/verify`, { result: "verified" });
  await deny("Vendor B (KYC pending)", "Other vendor edits this listing → 404", T.vendor2, "POST", `/vendors/me/inventory/${ids.inv}/submit`, undefined, 404);
  await deny("Client A", "Client approves a listing → 403", T.client, "POST", `/admin/inventory/${ids.inv}/decision`, { decision: "approve", indicativePrice: 1 }, 403);
  await deny("Admin", "Reject listing without reason → 400", T.admin, "POST", `/admin/inventory/${ids.inv}/decision`, { decision: "reject" }, 400);
  await step("Admin", "Approve listing (goes live)", T.admin, "POST", `/admin/inventory/${ids.inv}/decision`, { decision: "approve", indicativePrice: 40000 }); // D41: no margin on media
  await step("Vendor A (media owner)", "Set availability to managed", T.vendor, "PATCH", `/vendors/me/inventory/${ids.inv}/availability-mode`, { mode: "managed" });
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  await step("Vendor A (media owner)", "Propose a media rate", T.vendor, "POST", `/media-rates/${ids.inv}`, { vendorRate: 40000, validFrom: today, validUntil: new Date(Date.now() + 300 * 86400_000).toISOString().slice(0, 10) });
  await deny("Ops", "D41: a client rate above the negotiated rate → 400", T.ops, "POST", `/media-rates/${ids.inv}/price`, { negotiated: 40000, clientRate: 48000 }, 400);
  await step("Ops", "Set negotiated rate (client rate follows it, D41)", T.ops, "POST", `/media-rates/${ids.inv}/price`, { negotiated: 40000 });
  await deny("Ops", "Ops approves a rate → 403", T.ops, "POST", `/media-rates/${ids.inv}/decision`, { decision: "approve" }, 403);
  await step("Admin", "Approve media rate", T.admin, "POST", `/media-rates/${ids.inv}/decision`, { decision: "approve" });
  await step("public", "Listing visible in public search", null, "GET", `/inventory/search?city=${PLACE.city}`);
}));

chain.push(await run("2. Official partners (printing, execution, monitoring)", async () => {
  const caps = {
    printing: { category: "printing", facilityAddress: "Plot 12, Industrial Area", facilityCity: PLACE.city, machines: "2 x 10 ft solvent printers", maxPrintWidthFt: 10, materials: ["flex", "vinyl"], dailyCapacitySqft: 5000, turnaroundH: 24, inHouseQc: true, citiesDelivered: [PLACE.city] },
    execution: { category: "execution", work: ["mounting", "dismantling"], teamSize: 6, citiesCovered: [PLACE.city], sitesPerDay: 4, maxHeightFt: 60, equipment: "Ladders, harness", safetyGear: true, turnaroundH: 48 },
    monitoring: { category: "monitoring", citiesCovered: [PLACE.city], monitorsCount: 3, visitsPerDay: 10, gpsCamera: true, nightChecks: true, turnaroundH: 24, independenceDeclared: true },
  };
  const docs = { printing: ["facility_photo", "equipment_list", "work_sample"], execution: ["team_list", "work_sample"], monitoring: ["team_list"] };
  // A separate monitoring vendor: the installer may not be the only verifier (Layer 3 rule).
  const mob = "+9198" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  if (AUTH_WAIT) { console.log("   (waiting 61s: registration shares the auth rate limit)"); await new Promise((r) => setTimeout(r, 61_000)); }
  const reg = await step("New vendor (monitoring)", "Self-register as vendor", null, "POST", "/vendors/register", {
    fullName: "TEST E2E Monitor", email: `e2e-monitor-${RUN}@test.oohrena.local`, mobile: mob, password: PW,
    legalName: `TEST E2E ${RUN} Monitoring Services`, categories: ["media_owner"], city: PLACE.city, acceptTerms: true,
  });
  T.monitor = reg.token; ids.vendorM = reg.vendorId;
  await step("New vendor (monitoring)", "Upload PAN document", T.monitor, "POST", "/vendors/me/documents", fd({ type: "pan" }, [["file", PDF, "pan.pdf"]]));
  await step("New vendor (monitoring)", "Upload GST document", T.monitor, "POST", "/vendors/me/documents", fd({ type: "gst" }, [["file", PDF, "gst.pdf"]]));
  const pan = "AAAC" + "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)] + String(Math.floor(Math.random() * 9000) + 1000) + "F";
  await step("New vendor (monitoring)", "Onboarding: business details + PAN", T.monitor, "PATCH", "/vendors/me/onboarding/business", {
    legalName: `TEST E2E ${RUN} Monitoring Services`, designation: "Director", businessType: "pvt_ltd", yearEstablished: 2018, pan, language: "hindi",
    officeAddress: { line1: `12 ${PLACE.area}`, city: PLACE.city, district: PLACE.district, stateCode: PLACE.stateCode, pin: PLACE.pin },
  });
  await deny("New vendor (monitoring)", "Vendor approves own KYC → 403", T.monitor, "POST", `/admin/vendors/${ids.vendorM}/kyc-decision`, { decision: "approve" }, 403);
  await step("Admin", "Approve monitoring vendor KYC", T.admin, "POST", `/admin/vendors/${ids.vendorM}/kyc-decision`, { decision: "approve" });

  const existing = (await raw(T.vendor, "GET", "/official-partners/me/applications")).json.data ?? [];
  for (const [who, tok, category] of [["Vendor A (media owner)", T.vendor, "printing"], ["Vendor A (media owner)", T.vendor, "execution"], ["New vendor (monitoring)", T.monitor, "monitoring"]]) {
    const have = who.startsWith("Vendor A") && existing.find?.((a) => a.category === category && a.status === "active");
    if (have) { console.log(`   Vendor A already Active ${category}`); ids[`opa_${category}`] = have.applicationId ?? have._id; continue; }
    const opa = (await step(who, `Apply as ${category} partner`, tok, "POST", "/official-partners/me/applications", { category })).applicationId;
    ids[`opa_${category}`] = opa;
    await step(who, `Add ${category} capability + rate card`, tok, "PATCH", `/official-partners/me/applications/${opa}`, { capability: caps[category], rateCard: [{ item: category === "printing" ? "Flex print" : category === "execution" ? "Mounting" : "Site visit", unit: category === "monitoring" ? "per_visit" : "per_sqft", rate: category === "printing" ? 9 : category === "execution" ? 4 : 350, gstPct: 18 }] });
    for (const type of docs[category]) await step(who, `Upload ${type}`, tok, "POST", `/official-partners/me/applications/${opa}/documents`, fd({ type }, [["file", PDF, `${type}.pdf`]]));
    await step(who, `Submit ${category} application`, tok, "POST", `/official-partners/me/applications/${opa}/submit`);
    await step("Admin", `${category}: move to under review`, T.admin, "POST", `/admin/official-partners/${opa}/decision`, { to: "under_review" });
    for (const check of ["kyc", "capability", "rateCard"]) await step("Admin", `${category}: verify ${check}`, T.admin, "POST", `/admin/official-partners/${opa}/checks`, { check, result: "verified" });
    await step("Admin", `${category}: approve`, T.admin, "POST", `/admin/official-partners/${opa}/decision`, { to: "approved" });
    await step("Admin", `${category}: activate`, T.admin, "POST", `/admin/official-partners/${opa}/decision`, { to: "active" });
  }
}));

chain.push(await run("3. Client inquiry → Admin quote → Client approval → Booking", async () => {
  const from = day(3), to = day(32);
  ids.from = from; ids.to = to;
  await step("Client A", `Search ${PLACE.city} listings`, T.client, "GET", `/inventory/search?city=${PLACE.city}`);
  ids.lead = (await step("Client A", "Send inquiry (lead)", T.client, "POST", "/leads", { inventoryIds: [ids.inv], from, to, budget: 120000, requirement: `TEST E2E ${RUN} — ${PLACE.city} launch campaign, front-lit` })).leadId;
  await deny("Client B", "Other client opens this lead → 404", T.client2, "GET", `/leads/${ids.lead}`, undefined, 404);
  await step("Admin", "Lead → under review", T.admin, "POST", `/admin/leads/${ids.lead}/status`, { status: "under_review" });
  await deny("Admin", "Unknown lead status → 400", T.admin, "POST", `/admin/leads/${ids.lead}/status`, { status: "new" }, 400);
  await step("Admin", "Assign lead to vendor A", T.admin, "POST", `/admin/leads/${ids.lead}/assign`, { vendorId: ids.vendorA });
  const q = await step("Admin", "Build quote (server computes totals)", T.admin, "POST", "/admin/quotes", { leadId: ids.lead, items: [{ inventoryId: ids.inv, from, to, production: 8000, installation: 4000 }] });
  ids.quote = q.quoteId; ids.quoteTotal = q.total ?? q.grandTotal;
  await step("Admin", "Approve quote (release to client)", T.admin, "POST", `/admin/quotes/${ids.quote}/approve`);
  await deny("Client B", "Other client approves this quote → 404", T.client2, "POST", `/quotes/${ids.quote}/decision`, { decision: "approve" }, 404);
  await step("Client A", "Download quote PDF", T.client, "GET", `/quotes/${ids.quote}?format=pdf`);
  await step("Client A", "Approve quote", T.client, "POST", `/quotes/${ids.quote}/decision`, { decision: "approve" });
  await deny("Client A", "Client creates booking → 403", T.client, "POST", "/admin/bookings", { quoteId: ids.quote }, 403);
  ids.booking = (await step("Admin", "Create booking (transaction, holds capacity)", T.admin, "POST", "/admin/bookings", { quoteId: ids.quote })).bookingId;
  await deny("Admin", "Book the same quote twice → 409", T.admin, "POST", "/admin/bookings", { quoteId: ids.quote }, 409);
  const wos = await step("Admin", "Issue vendor work order (WO-)", T.admin, "POST", `/admin/bookings/${ids.booking}/work-order`, { instructions: "Mount flex; upload geo-tagged installation proof within 48h." });
  ids.wo = (Array.isArray(wos) ? wos[0] : wos).workOrderId;
  await step("Client A", "See booking in My bookings", T.client, "GET", "/bookings");
}));

chain.push(await run("4. Invoice + payment (maker-checker)", async () => {
  const inv = await step("Admin", "Create invoice", T.admin, "POST", "/finance/invoices", { bookingId: ids.booking });
  ids.invoice = inv.invoiceId ?? inv._id;
  const amount = Number(inv.advanceDue ?? inv.advance ?? 0) || Math.round(Number(inv.total ?? inv.grandTotal ?? 10000) / 2);
  await deny("Finance", "Payment without proof file → 400", T.finance, "POST", "/finance/payments", fd({ bookingId: ids.booking, amount, mode: "neft", reference: `E2E${RUN}X`, paidOn: day(0) }), 400);
  const p = await step("Finance", "Record advance payment with UTR proof (maker)", T.finance, "POST", "/finance/payments", fd({ bookingId: ids.booking, amount, mode: "neft", reference: `E2E${RUN}`, paidOn: day(0), note: "TEST E2E advance" }, [["file", PDF, "utr.pdf"]]));
  ids.payment = p.paymentId; ids.amount = amount;
  await deny("Finance", "Maker verifies own payment → refused", T.finance, "POST", `/finance/payments/${ids.payment}/verify`, { decision: "verify" }, 403);
  await deny("Client A", "Client verifies payment → 403", T.client, "POST", `/finance/payments/${ids.payment}/verify`, { decision: "verify" }, 403);
  await step("Finance B", "Verify payment (checker)", T.finance2, "POST", `/finance/payments/${ids.payment}/verify`, { decision: "verify" });
  await step("Client A", "See own payments", T.client, "GET", "/clients/me/payments");
}));

chain.push(await run("5. Creative approval → Printing → QC → Dispatch", async () => {
  ids.swoPrint = (await step("Admin", "Issue printing work order to Active printing partner", T.admin, "POST", "/admin/service-work-orders", { type: "printing", bookingId: ids.booking, inventoryIds: [ids.inv], vendorId: ids.vendorA, instructions: "Star flex 40x20 ft, eyelets every 2 ft" })).serviceWorkOrderId;
  await deny("Admin", "Monitoring order to a non-monitoring partner → 409", T.admin, "POST", "/admin/service-work-orders", { type: "monitoring", bookingId: ids.booking, inventoryIds: [ids.inv], vendorId: ids.vendorA }, 409);
  ids.swoInstall = (await step("Admin", "Issue installation work order to Active execution partner", T.admin, "POST", "/admin/service-work-orders", { type: "installation", bookingId: ids.booking, inventoryIds: [ids.inv], vendorId: ids.vendorA, instructions: "Mount after QC" })).serviceWorkOrderId;
  const V = "/vendors/me/service-work-orders", A = "/admin/service-work-orders";
  await step("Vendor A (printing partner)", "Accept printing order", T.vendor, "POST", `${V}/${ids.swoPrint}/accept`);
  await deny("Vendor A (printing partner)", "Start printing before artwork approved → 409", T.vendor, "POST", `${V}/${ids.swoPrint}/start`, undefined, 409);
  const c1 = await step("Admin", "Upload artwork v1", T.admin, "POST", "/creatives", fd({ bookingId: ids.booking }, [["file", PDF, "artwork-v1.pdf"]]));
  await deny("Client A", "Reject artwork without reason → 400", T.client, "POST", `/creatives/${c1.creativeId}/decision`, { decision: "reject" }, 400);
  await step("Client A", "Reject artwork v1 with reason", T.client, "POST", `/creatives/${c1.creativeId}/decision`, { decision: "reject", reason: "Logo too small" });
  const c2 = await step("Admin", "Upload artwork v2", T.admin, "POST", "/creatives", fd({ bookingId: ids.booking }, [["file", PDF, "artwork-v2.pdf"]]));
  await deny("Client B", "Other client approves artwork → 404", T.client2, "POST", `/creatives/${c2.creativeId}/decision`, { decision: "approve" }, 404);
  await step("Client A", "Approve artwork v2", T.client, "POST", `/creatives/${c2.creativeId}/decision`, { decision: "approve" });
  await step("Vendor A (printing partner)", "Start printing", T.vendor, "POST", `${V}/${ids.swoPrint}/start`);
  await step("Vendor A (execution partner)", "Accept installation order", T.vendor, "POST", `${V}/${ids.swoInstall}/accept`);
  await deny("Vendor A (execution partner)", "Start installation before QC passed → 409", T.vendor, "POST", `${V}/${ids.swoInstall}/start`, undefined, 409);
  await step("Vendor A (printing partner)", "Complete printing", T.vendor, "POST", `${V}/${ids.swoPrint}/complete`, { note: "Printed 1 flex" });
  await deny("Ops", "QC fail without note → 400", T.ops, "POST", `${A}/${ids.swoPrint}/qc`, fd({ result: "fail" }, [["photos", png(), "q.png"]]), 400);
  await step("Ops", "QC fail with note + photo", T.ops, "POST", `${A}/${ids.swoPrint}/qc`, fd({ result: "fail", note: "Colour banding on left panel" }, [["photos", png(), "qc1.png"]]));
  await deny("Ops", "Dispatch after failed QC → 409", T.ops, "POST", `${A}/${ids.swoPrint}/dispatch`, { carrier: "Own van" }, 409);
  await step("Ops", "QC pass after reprint (2 photos)", T.ops, "POST", `${A}/${ids.swoPrint}/qc`, fd({ result: "pass", note: "Reprinted" }, [["photos", png(), "qc2.png"], ["photos", png(), "qc3.png"]]));
  await step("Ops", "Dispatch flex", T.ops, "POST", `${A}/${ids.swoPrint}/dispatch`, { carrier: "Own van", reference: "MP07 T 1234" });
  await step("Vendor A (execution partner)", "Start installation", T.vendor, "POST", `${V}/${ids.swoInstall}/start`);
  await step("Vendor A (execution partner)", "Complete installation order", T.vendor, "POST", `${V}/${ids.swoInstall}/complete`, {});
}));

chain.push(await run("6. Layer 1 installation proof → Layer 2 All Clear", async () => {
  await step("Vendor A (media owner)", "Acknowledge work order", T.vendor, "POST", `/work-orders/${ids.wo}/acknowledge`);
  const base = { inventoryId: ids.inv, installerName: "Ramesh Kumar", installerMobile: "+919800000001", quantityInstalled: 1, capturedAt: new Date().toISOString(), lat: ids.geo.lat + 0.0002, lng: ids.geo.lng + 0.0002, accuracyM: 12 };
  await deny("Vendor A (media owner)", "Proof without 'after' photos → 400", T.vendor, "POST", `/work-orders/${ids.wo}/installation-proof`, fd(base, [["before", png(), "b.png"]]), 400);
  await deny("Vendor B (KYC pending)", "Other vendor uploads proof → 404", T.vendor2, "POST", `/work-orders/${ids.wo}/installation-proof`, fd(base, [["before", png(), "b.png"], ["after", png(), "a.png"]]), 404);
  const ins = await step("Vendor A (media owner)", "Upload installation proof (2 before, 3 after, GPS)", T.vendor, "POST", `/work-orders/${ids.wo}/installation-proof`,
    fd(base, [["before", png(), "b1.png"], ["before", png(), "b2.png"], ["after", png(), "a1.png"], ["after", png(), "a2.png"], ["after", png(), "a3.png"]]));
  ids.ins = ins.submissionId;
  await deny("Admin", "Reject proof without reason → 400", T.admin, "POST", `/admin/installation-proofs/${ids.ins}/decision`, { decision: "reject" }, 400);
  await step("Admin", "Approve installation proof (Layer 1)", T.admin, "POST", `/admin/installation-proofs/${ids.ins}/decision`, { decision: "approve", reason: "Photos and GPS checked" });
  const list = await step("Vendor A (media owner)", "See All Clear task", T.vendor, "GET", "/all-clears");
  const alc = (Array.isArray(list) ? list : list.items ?? []).find((a) => a.workOrderId === ids.wo || a.bookingId === ids.booking);
  if (!alc) throw new Error("All Clear task not created for this work order");
  ids.alc = alc.allClearId ?? alc._id ?? alc.id; ids.campaign = alc.campaignId;
  await deny("New vendor (monitoring)", "Other vendor submits All Clear → 404", T.monitor, "POST", `/all-clears/${ids.alc}/submit`, fd({ creativeAsAgreed: "true", visibleFromRoad: "true", noDamageOrTampering: "true", structureAndLighting: "true", noDisputePending: "true", declarantName: "Intruder", declaration: "true" }, [["photos", png(), "x.png"]]), 404);
  await step("Vendor A (media owner)", "Submit All Clear (owner declaration + photo)", T.vendor, "POST", `/all-clears/${ids.alc}/submit`,
    fd({ creativeAsAgreed: "true", visibleFromRoad: "true", noDamageOrTampering: "true", structureAndLighting: "true", noDisputePending: "true", declarantName: "Suresh Gupta", declaration: "true", lat: ids.geo.lat, lng: ids.geo.lng }, [["photos", png(), "ac1.png"], ["photos", png(), "ac2.png"]]));
  await step("Admin", "Verify All Clear (Layer 2)", T.admin, "POST", `/all-clears/${ids.alc}/decision`, { decision: "verify", reason: "Declaration and photos fine" });
}));

chain.push(await run("7. Layer 3 independent monitoring", async () => {
  const V = "/vendors/me/service-work-orders";
  ids.swoMon = (await step("Admin", "Issue monitoring order to independent monitoring partner", T.admin, "POST", "/admin/service-work-orders", { type: "monitoring", bookingId: ids.booking, inventoryIds: [ids.inv], vendorId: ids.vendorM, instructions: "Day + night check" })).serviceWorkOrderId;
  await deny("Vendor A (media owner)", "Installer opens monitoring order → 404", T.vendor, "POST", `${V}/${ids.swoMon}/accept`, undefined, 404);
  await step("Monitoring partner", "Accept monitoring order", T.monitor, "POST", `${V}/${ids.swoMon}/accept`);
  await step("Monitoring partner", "Start monitoring", T.monitor, "POST", `${V}/${ids.swoMon}/start`);
  await deny("Monitoring partner", "Complete before inspecting every site → 409", T.monitor, "POST", `${V}/${ids.swoMon}/complete`, {}, 409);
  const insp = await step("Monitoring partner", "Submit site inspection (2 photos, GPS)", T.monitor, "POST", `${V}/${ids.swoMon}/inspections`,
    fd({ inventoryId: ids.inv, creativeCondition: "true", placementAndVisibility: "true", structureAndLighting: "true", severity: "none", reinspectionRequired: "false", inspectorName: "Anil Verma", lat: ids.geo.lat, lng: ids.geo.lng }, [["photos", png(), "m1.png"], ["photos", png(), "m2.png"]]));
  ids.mon = insp.inspectionId;
  await step("Monitoring partner", "Complete monitoring order", T.monitor, "POST", `${V}/${ids.swoMon}/complete`, {});
  await deny("Ops", "Send inspection back without reason → 400", T.ops, "POST", `/admin/monitoring-inspections/${ids.mon}/decision`, { decision: "reject" }, 400);
  await step("Ops", "Verify monitoring inspection (Layer 3)", T.ops, "POST", `/admin/monitoring-inspections/${ids.mon}/decision`, { decision: "verify" });
}));

chain.push(await run("8. Exception → corrective work → closed", async () => {
  const iss = await step("Client A", "Raise issue: flex torn", T.client, "POST", `/campaigns/${ids.campaign}/issues`, { category: "damage", description: "TEST E2E — flex torn at bottom right corner" });
  ids.issue = iss.issueId;
  await deny("Client B", "Other client raises issue on this campaign → 404", T.client2, "POST", `/campaigns/${ids.campaign}/issues`, { category: "damage", description: "Not mine at all" }, 404);
  await step("Admin", "Triage issue as mandatory", T.admin, "POST", `/admin/issues/${ids.issue}/triage`, { mandatory: true, inventoryId: ids.inv, reason: "Damage visible from road" });
  await deny("Admin", "Final verification with open exception → 409", T.admin, "POST", `/admin/campaigns/${ids.campaign}/final-verification`, {}, 409);
  ids.swoFix = (await step("Admin", "Issue corrective maintenance order", T.admin, "POST", `/admin/issues/${ids.issue}/corrective`, { type: "maintenance", vendorId: ids.vendorA, instructions: "Replace the torn flex panel" })).serviceWorkOrderId;
  await deny("Admin", "Close issue while corrective order open → 409", T.admin, "PATCH", `/admin/issues/${ids.issue}`, { status: "resolved", resolutionNote: "Flex replaced" }, 409);
  const W = `/vendors/me/service-work-orders/${ids.swoFix}`;
  await step("Vendor A (execution partner)", "Accept corrective order", T.vendor, "POST", `${W}/accept`);
  await step("Vendor A (execution partner)", "Start corrective order", T.vendor, "POST", `${W}/start`);
  await step("Vendor A (execution partner)", "Complete corrective order", T.vendor, "POST", `${W}/complete`, { note: "Flex replaced" });
  await step("Admin", "Resolve issue", T.admin, "PATCH", `/admin/issues/${ids.issue}`, { status: "resolved", resolutionNote: "Flex replaced and checked" });
}));

chain.push(await run("9. Admin final verification → Proof report → Client acceptance", async () => {
  await step("Admin", "Campaign verification status", T.admin, "GET", `/campaigns/${ids.campaign}/verification`);
  await deny("Vendor A (media owner)", "Vendor reads campaign verification → 403", T.vendor, "GET", `/campaigns/${ids.campaign}/verification`, undefined, 403);
  await deny("Client A", "Client does final verification → 403", T.client, "POST", `/admin/campaigns/${ids.campaign}/final-verification`, {}, 403);
  await step("Admin", "Final verification (sign-off)", T.admin, "POST", `/admin/campaigns/${ids.campaign}/final-verification`, {});
  const rep = await step("Ops", "Generate proof report", T.ops, "POST", `/admin/campaigns/${ids.campaign}/proof-reports`);
  ids.report = rep.reportId; ids.reportCompleteness = rep.completeness;
  const pdf = await raw(T.client, "GET", `/proof-reports/${ids.report}/pdf`);
  const isPdf = pdf.buf.subarray(0, 4).toString() === "%PDF";
  results.push({ section, role: "Client A", name: "Download proof report PDF", method: "GET", path: "/proof-reports/:id/pdf", status: pdf.status, ms: pdf.ms, ok: pdf.status === 200 && isPdf, kind: "flow", bytes: pdf.buf.length });
  console.log(`${pdf.status === 200 && isPdf ? "PASS" : "FAIL"} ${pdf.ms}ms ${pdf.status} [Client A] Download proof report PDF (${pdf.buf.length} bytes)`);
  if (isPdf) { fs.writeFileSync(outPath.replace(/\.json$/, "-proof-report.pdf"), pdf.buf); ids.reportBytes = pdf.buf.length; }
  await deny("Client B", "Other client downloads report → 404", T.client2, "GET", `/proof-reports/${ids.report}/pdf`, undefined, 404);
  await deny("Vendor A (media owner)", "Vendor downloads report → 403", T.vendor, "GET", `/proof-reports/${ids.report}/pdf`, undefined, 403);
  await deny("Client A", "Request revision without remarks → 400", T.client, "POST", `/proof-reports/${ids.report}/acceptance`, { decision: "revision_requested" }, 400);
  await step("Client A", "Accept proof report", T.client, "POST", `/proof-reports/${ids.report}/acceptance`, { decision: "accepted", remarks: "TEST E2E — all sites look right" });
  await deny("Client A", "Accept the same report twice → 409", T.client, "POST", `/proof-reports/${ids.report}/acceptance`, { decision: "accepted" }, 409);
}));

chain.push(await run("10. Oversight: audit trail, auditor, growth partner", async () => {
  await step("Auditor", "Read audit log", T.auditor, "GET", "/admin/audit-logs?limit=50");
  await deny("Auditor", "Auditor approves a listing → 403", T.auditor, "POST", `/admin/inventory/${ids.inv}/decision`, { decision: "approve", indicativePrice: 1 }, 403);
  await step("Growth partner", "Open own referral dashboard", T.partner, "GET", "/partner/leads");
  await deny("Growth partner", "Growth partner reads admin leads → 403", T.partner, "GET", "/admin/leads", undefined, 403);
  await step("Vendor A (media owner)", "Vendor payables view", T.vendor, "GET", "/vendors/me/payables");
}));

const out = { run: RUN, startedAt: new Date(started).toISOString(), totalMs: Date.now() - started, ids, results };
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
const flow = results.filter((r) => r.kind === "flow"), checks = results.filter((r) => r.kind === "check");
console.log(`\nFlow steps: ${flow.filter((r) => r.ok).length}/${flow.length} passed · Checks: ${checks.filter((r) => r.ok).length}/${checks.length} passed · Sections stopped: ${results.filter((r) => r.kind === "stopped").length} · ${Math.round(out.totalMs / 1000)}s`);
console.log(JSON.stringify(ids));
if (flow.some((r) => !r.ok) || checks.some((r) => !r.ok) || results.some((r) => r.kind === "stopped")) process.exitCode = 1;
