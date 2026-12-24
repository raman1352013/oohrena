// P4-5 load test (Mandate UAT-LP-01 concurrent users, LP-02 upload load, LP-03 search and report performance).
// Pass marks are D36's suggested pilot numbers until the owner sets others: 25 people at once, 95 % of list pages under
// 2 s, no failed uploads, no server errors. Run it against a local or staging API — never the live site without the
// owner's OK (it creates draft listings and photos, and one IP would also hit the rate limits).
//
// Usage: node apps/api/scripts/load-test.mjs [--api URL] [--users 25] [--seconds 60] [--uploaders 10] [--out file.json] [--md file.md]
//   Sign-ins use the seeded test accounts; SEED_PASSWORD comes from the environment. With the default rate limits
//   (300 / min per IP) start the API with RATE_LIMIT_PER_MINUTE and AUTH_RATE_LIMIT_PER_MINUTE raised (`api-memory-e2e`).
import fs from "node:fs";
import { deflateSync } from "node:zlib";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : dflt;
};
const API = opt("api", "http://localhost:4000/api/v1").replace(/\/$/, "");
const USERS = Number(opt("users", "25"));
const SECONDS = Number(opt("seconds", "60"));
const UPLOADERS = Number(opt("uploaders", "10"));
const OUT = opt("out", null);
const MD = opt("md", null);
const PW = process.env.SEED_PASSWORD;
if (!PW) throw new Error("Set SEED_PASSWORD (the seeded test accounts' password)");
const P95_LIMIT_MS = 2000;

// ---------- distinct PNGs, so duplicate-photo checks don't trip ----------
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "ascii"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
function photo(seed) {
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const W = 800, H = 500; const raw = Buffer.alloc((W * 3 + 1) * H);
  const rects = Array.from({ length: 6 }, () => [rnd() * W, rnd() * H, rnd() * 300 + 40, rnd() * 200 + 30, [rnd() * 255, rnd() * 255, rnd() * 255]]);
  for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) {
    let c = [(x * 255) / W, (y * 255) / H, 128];
    for (const [rx, ry, rw, rh, rc] of rects) if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) c = rc;
    const o = y * (W * 3 + 1) + 1 + x * 3; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
let pseq = Math.floor(Math.random() * 1e6);

// ---------- timing ----------
const samples = new Map(); // label → { ms: number[], errors: number, codes: Record<string, number> }
async function hit(label, method, path, token, body) {
  const headers = { "x-auth-mode": "token" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  const t0 = performance.now();
  let status = 0, data = null;
  try {
    const res = await fetch(`${API}${path}`, { method, headers, body: payload, signal: AbortSignal.timeout(30_000) });
    status = res.status;
    data = await res.json().catch(() => null);
  } catch { status = 0; }
  const ms = performance.now() - t0;
  const s = samples.get(label) ?? { ms: [], errors: 0, codes: {} };
  s.ms.push(ms);
  s.codes[status] = (s.codes[status] ?? 0) + 1;
  if (status === 0 || status >= 400) s.errors++;
  samples.set(label, s);
  return { status, data: data?.data ?? data };
}
const pct = (arr, p) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

async function login(email) {
  const r = await hit("sign-in", "POST", "/auth/login", null, { email, password: PW });
  if (!r.data?.token) throw new Error(`Sign-in failed for ${email}: HTTP ${r.status} (2FA on, wrong SEED_PASSWORD or rate limit)`);
  return r.data.token;
}

console.log(`Load test · ${API} · ${USERS} users for ${SECONDS}s · ${UPLOADERS} uploaders\n`);
const health = await hit("health", "GET", "/system/health");
if (health.status !== 200) throw new Error(`API not reachable: HTTP ${health.status}`);
const tokens = { client: await login("client@test.oohrena.local"), vendor: await login("vendor@test.oohrena.local"), admin: await login("admin@test.oohrena.local") };
const listing = await hit("warm-up", "GET", "/inventory/search?pageSize=50");
const ids = (listing.data?.items ?? []).map((i) => i.inventoryId);
const cities = [...new Set((listing.data?.items ?? []).map((i) => i.city))];
if (!ids.length) throw new Error("No public listing to browse");

// ---------- LP-01 / LP-03: people browsing and working at the same time ----------
// Mix: 50 % visitors, 20 % clients, 15 % vendors, 15 % staff (lists and the funnel report).
const scenarios = [
  ...Array(10).fill(async () => {
    await hit("Marketplace list", "GET", `/inventory/search?pageSize=24${Math.random() < 0.5 ? `&city=${encodeURIComponent(pick(cities))}` : ""}`);
    const id = pick(ids);
    await hit("Listing detail", "GET", `/inventory/${id}`);
    if (Math.random() < 0.5) await hit("Listing availability", "GET", `/inventory/${id}/availability?from=${day(7)}&to=${day(37)}`);
    if (Math.random() < 0.3) await hit("City list", "GET", "/inventory/cities");
  }),
  ...Array(4).fill(async () => {
    await hit("Client inquiries", "GET", "/leads", tokens.client);
    await hit("Client quotes", "GET", "/quotes", tokens.client);
    await hit("Client bookings", "GET", "/bookings", tokens.client);
  }),
  ...Array(3).fill(async () => {
    await hit("Vendor inventory", "GET", "/vendors/me/inventory?pageSize=50", tokens.vendor);
    await hit("Vendor work orders", "GET", "/vendors/me/work-orders", tokens.vendor);
  }),
  ...Array(3).fill(async () => {
    await hit("Admin inbox", "GET", "/admin/leads", tokens.admin);
    await hit("Admin bookings", "GET", "/admin/bookings", tokens.admin);
    if (Math.random() < 0.3) await hit("Funnel report", "GET", "/reports/funnel", tokens.admin);
  }),
];
const until = Date.now() + SECONDS * 1000;
const t0 = Date.now();
await Promise.all(Array.from({ length: USERS }, async (_, u) => {
  await sleep(u * 100); // ramp up over a few seconds
  while (Date.now() < until) {
    await pick(scenarios)();
    await sleep(500 + Math.random() * 1500); // think time between pages
  }
}));
const browseSeconds = (Date.now() - t0) / 1000;

// ---------- LP-02: several vendors uploading photos at once ----------
const uploads = await Promise.all(Array.from({ length: UPLOADERS }, async (_, u) => {
  const lat = 26.2183 + Math.random() * 0.02, lng = 78.1828 + Math.random() * 0.02;
  const c = await hit("Create draft listing", "POST", "/vendors/me/inventory", tokens.vendor, {
    category: "hoarding", title: `TEST LOAD ${u + 1} Gwalior hoarding`, city: "Gwalior", locality: "Lashkar", address: "Load test road, Gwalior",
    pin: "474001", lat, lng, rate: 30000, pricingUnit: "per_month", quantity: 1, attributes: { widthFt: 20, heightFt: 10 },
  });
  if (!c.data?.inventoryId) return { ok: false, status: c.status };
  const fd = new FormData();
  for (let k = 0; k < 3; k++) fd.append("photos", new Blob([photo(++pseq)], { type: "image/png" }), `p${k}.png`);
  const up = await hit("Upload 3 photos", "POST", `/vendors/me/inventory/${c.data.inventoryId}/photos`, tokens.vendor, fd);
  return { ok: up.status === 201, status: up.status };
}));

// ---------- report ----------
const LIST_PAGES = ["Marketplace list", "Listing detail", "Listing availability", "City list", "Client inquiries", "Client quotes", "Client bookings", "Vendor inventory", "Vendor work orders", "Admin inbox", "Admin bookings", "Funnel report"];
const rows = [...samples.entries()].filter(([k]) => !["health", "warm-up"].includes(k)).map(([label, s]) => ({
  label, requests: s.ms.length, errors: s.errors, p50: Math.round(pct(s.ms, 50)), p95: Math.round(pct(s.ms, 95)), p99: Math.round(pct(s.ms, 99)), max: Math.round(Math.max(...s.ms)), codes: s.codes,
}));
const allList = [...samples.entries()].filter(([k]) => LIST_PAGES.includes(k)).flatMap(([, s]) => s.ms);
const listP95 = Math.round(pct(allList, 95));
const serverErrors = rows.reduce((n, r) => n + Object.entries(r.codes).filter(([c]) => c === "0" || Number(c) >= 500).reduce((m, [, v]) => m + v, 0), 0);
const limited = rows.reduce((n, r) => n + (r.codes["429"] ?? 0), 0);
const failedUploads = uploads.filter((u) => !u.ok).length;
const checks = [
  { mark: `${USERS} people at once`, result: `${USERS} virtual users for ${Math.round(browseSeconds)} s`, pass: true },
  { mark: `95 % of list pages under ${P95_LIMIT_MS / 1000} s`, result: `p95 ${listP95} ms over ${allList.length} list requests`, pass: listP95 < P95_LIMIT_MS },
  { mark: "No failed uploads", result: `${UPLOADERS - failedUploads} of ${UPLOADERS} vendors uploaded 3 photos`, pass: failedUploads === 0 },
  { mark: "No server errors", result: `${serverErrors} server errors / timeouts${limited ? `, ${limited} rate-limited (429)` : ""}`, pass: serverErrors === 0 && limited === 0 },
];
console.table(rows.map(({ codes, ...r }) => r));
for (const c of checks) console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.mark} — ${c.result}`);
const total = rows.reduce((n, r) => n + r.requests, 0);
console.log(`\n${total} requests · ${(total / browseSeconds).toFixed(1)} per second during browsing`);

const summary = { at: new Date().toISOString(), api: API, users: USERS, seconds: SECONDS, uploaders: UPLOADERS, listP95, checks, rows };
if (OUT) fs.writeFileSync(OUT, JSON.stringify(summary, null, 2));
if (MD) {
  const md = [
    `| Pass mark (D36 suggested) | Result | Pass |`, `|---|---|---|`,
    ...checks.map((c) => `| ${c.mark} | ${c.result} | ${c.pass ? "Yes" : "**No**"} |`),
    "", `| Page / action | Requests | Errors | p50 ms | p95 ms | p99 ms | Max ms |`, `|---|---:|---:|---:|---:|---:|---:|`,
    ...rows.map((r) => `| ${r.label} | ${r.requests} | ${r.errors} | ${r.p50} | ${r.p95} | ${r.p99} | ${r.max} |`),
  ].join("\n");
  fs.writeFileSync(MD, md + "\n");
}
process.exit(checks.every((c) => c.pass) ? 0 : 1);
