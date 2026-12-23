// P4-5 load test (Mandate UAT-LP-01…04). Starts scripts/load-server.ts (in-memory MongoDB + large dataset),
// then measures: concurrent users (LP-01), document uploads (LP-02), search and reports on the dataset (LP-03),
// rate limits and background jobs (LP-04). Writes docs/load-test/results-<date>.{json,md}.
//
//   npm run load-test -w @oohrena/api                      (SEED_PASSWORD from apps/api/.env or the environment)
//   LOAD_USERS=25,50,100 LOAD_SECONDS=30 LOAD_UPLOADS=100 LOAD_LISTINGS=5000 LOAD_LEADS=3000 npm run load-test -w @oohrena/api
//
// Local only: it never targets staging or production. Pass marks are the suggestion in decision D36 until approved.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const here = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(here, "..");
const repo = path.resolve(apiDir, "../..");
const envFile = path.join(apiDir, ".env");
const fileEnv = fs.existsSync(envFile) ? Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")])) : {};
const PW = process.env.SEED_PASSWORD ?? fileEnv.SEED_PASSWORD;
if (!PW) throw new Error("Set SEED_PASSWORD (environment or apps/api/.env)");
const USERS = (process.env.LOAD_USERS ?? "25,50,100").split(",").map(Number);
const SECONDS = Number(process.env.LOAD_SECONDS ?? 30);
const UPLOADS = Number(process.env.LOAD_UPLOADS ?? 100);
const SUGGESTED = { users: 25, p95ListMs: 2000, errorRate: 0.01, failedUploads: 0 }; // D36 suggestion, not approved

// ---------- server
const tsxCli = path.join(repo, "node_modules/tsx/dist/cli.mjs");
const server = spawn(process.execPath, [tsxCli, "scripts/load-server.ts"], { cwd: apiDir, env: { ...process.env, SEED_PASSWORD: PW }, stdio: ["ignore", "pipe", "pipe"] });
let serverErr = "";
server.stderr.on("data", (d) => (serverErr += d.toString()));
const ready = await new Promise((resolve, reject) => {
  let buf = "";
  const timer = setTimeout(() => reject(new Error(`load server not ready after 10 min\n${serverErr.slice(-2000)}`)), 600_000);
  server.stdout.on("data", (d) => {
    buf += d.toString();
    const m = buf.match(/LOAD_READY (\{.*\})/);
    if (m) { clearTimeout(timer); resolve(JSON.parse(m[1])); }
  });
  server.on("exit", (code) => reject(new Error(`load server exited (${code})\n${serverErr.slice(-2000)}`)));
});
const FAST = `http://127.0.0.1:${ready.fast}/api/v1`;
const REAL = `http://127.0.0.1:${ready.real}/api/v1`;
console.log(`server ready: ${ready.counts.listings} listings, ${ready.counts.leads} inquiries, seeded in ${(ready.seedMs / 1000).toFixed(1)} s`);

// ---------- helpers
let netRetries = 0;
async function call(base, method, p, { token, body, form } = {}, retried = false) {
  const headers = { "x-auth-mode": "token" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  const t = performance.now();
  try {
    const r = await fetch(base + p, { method, headers, body: payload });
    const text = await r.text();
    return { status: r.status, ms: performance.now() - t, json: text.startsWith("{") ? JSON.parse(text) : null };
  } catch (e) {
    // A kept-alive socket the server has just closed (both on one machine) fails before the request reaches the app:
    // retry once on a fresh socket and count it, so network glitches are not reported as application failures.
    const code = e?.cause?.code ?? "";
    if (!retried && /ECONN|UND_ERR_SOCKET|other side closed/.test(`${code} ${e?.cause?.message ?? ""}`)) {
      netRetries++;
      return call(base, method, p, { token, body, form }, true);
    }
    return { status: 0, ms: performance.now() - t, error: `${e}${e?.cause ? ` (${code} ${e.cause.message ?? ""})` : ""}` };
  }
}
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const r0 = (n) => Math.round(n);
const stat = (ms) => ({ n: ms.length, p50: r0(pct(ms, 50)), p95: r0(pct(ms, 95)), p99: r0(pct(ms, 99)), max: r0(Math.max(0, ...ms)) });
const login = async (email) => { const r = await call(FAST, "POST", "/auth/login", { body: { email, password: PW } }); if (!r.json?.data?.token) throw new Error(`login ${email}: ${r.status}`); return r.json.data.token; };

const T = {};
for (const [k, e] of Object.entries({ admin: "admin", client: "client", vendor: "vendor", finance: "finance", field: "field", founder: "founder" })) T[k] = await login(`${e}@test.oohrena.local`);

const CITIES = ["Orai", "Jhansi", "Gwalior", "Kanpur", "Lucknow", "Agra", "Indore", "Bhopal", "Prayagraj", "Varanasi"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ACTIONS = {
  public: [
    ["search by city", () => `/inventory/search?city=${pick(CITIES)}`],
    ["search text", () => `/inventory/search?q=${pick(["Station", "Market", "Ring", "Civil"])}`],
    ["search near a point", () => "/inventory/search?lat=25.99&lng=79.45&radiusKm=5"],
    ["catalogue page", () => `/inventory?page=${1 + Math.floor(Math.random() * 5)}`],
    ["cities", () => "/inventory/cities"],
    ["listing detail", () => `/inventory/${ready.sampleListing}`],
  ],
  client: [["client inquiries", () => "/leads"], ["client bookings", () => "/bookings"]],
  vendor: [["vendor inventory", () => "/vendors/me/inventory"], ["vendor work orders", () => "/vendors/me/work-orders"], ["vendor own bookings", () => "/vendors/me/external-bookings"]],
  admin: [["admin inquiries", () => "/admin/leads"], ["admin inventory", () => "/admin/inventory"], ["admin vendors", () => "/admin/vendors"], ["admin campaigns", () => "/admin/campaigns"]],
  finance: [["finance payments", () => "/finance/payments"], ["finance bookings", () => "/finance/bookings"]],
  field: [["my day", () => "/my-day"], ["tasks", () => "/tasks"], ["sales leads", () => "/crm/leads"]],
  founder: [["command centre", () => "/management/overview"]],
};
const MIX = [["public", 50], ["client", 12], ["vendor", 10], ["admin", 10], ["finance", 5], ["field", 10], ["founder", 3]];
const pickRole = () => { let x = Math.random() * 100; for (const [r, w] of MIX) { if ((x -= w) < 0) return r; } return "public"; };

// ---------- LP-01 concurrent users
const lp01 = [];
for (const n of USERS) {
  const per = new Map();
  let total = 0, errors = 0;
  const end = Date.now() + SECONDS * 1000;
  const user = async () => {
    const role = pickRole();
    while (Date.now() < end) {
      const [name, url] = pick(ACTIONS[role]);
      const r = await call(FAST, "GET", url(), { token: T[role] });
      total++;
      if (r.status === 0 || r.status >= 400) errors++;
      const s = per.get(name) ?? { ms: [], err: 0 };
      s.ms.push(r.ms); if (r.status === 0 || r.status >= 400) s.err++;
      per.set(name, s);
      await new Promise((res) => setTimeout(res, 250 + Math.random() * 500)); // think time
    }
  };
  const started = Date.now();
  await Promise.all(Array.from({ length: n }, user));
  const all = [...per.values()].flatMap((s) => s.ms);
  const row = { users: n, seconds: (Date.now() - started) / 1000, requests: total, rps: +(total / SECONDS).toFixed(1), errorRate: +(errors / Math.max(1, total)).toFixed(4), ...stat(all), endpoints: Object.fromEntries([...per.entries()].map(([k, s]) => [k, { ...stat(s.ms), errors: s.err }])) };
  lp01.push(row);
  console.log(`LP-01 ${n} users: ${row.requests} req (${row.rps}/s), p95 ${row.p95} ms, errors ${(row.errorRate * 100).toFixed(2)}%`);
}

// ---------- LP-02 uploads
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "ascii"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
function png(seed) {
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const W = 1200, H = 800; const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3; raw[o] = (x * seed) & 255; raw[o + 1] = (y + seed * 7) & 255; raw[o + 2] = rnd() * 255; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
// Images are made before any upload so sockets don't sit idle (and get closed) while they are generated.
const images = Array.from({ length: UPLOADS * 2 }, (_, i) => png(i + 1));
const drafts = [];
for (let i = 0; i < Math.ceil(UPLOADS / 5); i++) {
  const r = await call(FAST, "POST", "/vendors/me/inventory", { token: T.vendor, body: { category: "hoarding", title: `LOAD upload draft ${i}`, city: "Orai", locality: "Station Road", landmark: "Near station", address: "Station Road, Orai", pin: "285001", lat: 25.99, lng: 79.45, rate: 20000, pricingUnit: "per_month", quantity: 1, attributes: { widthFt: 20, heightFt: 10 } } });
  if (r.json?.data?.inventoryId) drafts.push(r.json.data.inventoryId);
}
console.log(`LP-02 drafts created: ${drafts.length}`);
const lp02 = [];
let seed = 0;
for (const conc of [10, 25]) {
  const jobs = Array.from({ length: UPLOADS }, (_, i) => ({ inv: drafts[i % drafts.length], buf: images[seed++] }));
  const ms = []; let failed = 0; let bytes = 0; const failures = [];
  const started = performance.now();
  let next = 0;
  await Promise.all(Array.from({ length: conc }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      const form = new FormData();
      form.append("photos", new Blob([j.buf], { type: "image/png" }), "load.png");
      const r = await call(FAST, "POST", `/vendors/me/inventory/${j.inv}/photos`, { token: T.vendor, form });
      ms.push(r.ms); bytes += j.buf.length;
      if (r.status === 0 || r.status >= 400) { failed++; if (failures.length < 3) failures.push(`${r.status} ${JSON.stringify(r.json?.error ?? r.error ?? "").slice(0, 160)}`); }
    }
  }));
  const secs = (performance.now() - started) / 1000;
  const row = { concurrent: conc, uploads: jobs.length, avgKB: r0(bytes / jobs.length / 1024), failed, failures, seconds: +secs.toFixed(1), perSecond: +(jobs.length / secs).toFixed(1), MBps: +(bytes / 1048576 / secs).toFixed(2), ...stat(ms) };
  lp02.push(row);
  console.log(`LP-02 ${conc} at once: ${row.uploads} uploads, p95 ${row.p95} ms, failed ${failed}`);
}

// ---------- LP-03 search and reports on the dataset
const QUERIES = [
  ["public", "search by city (500 cap)", "/inventory/search?city=Orai"],
  ["public", "search text", "/inventory/search?q=Market"],
  ["public", "search 5 km around a point", "/inventory/search?lat=25.99&lng=79.45&radiusKm=5"],
  ["public", "search map box", "/inventory/search?bbox=79.4,25.9,79.5,26.1"],
  ["public", "search with dates", `/inventory/search?city=Jhansi&from=${new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10)}&to=${new Date(Date.now() + 50 * 86400000).toISOString().slice(0, 10)}`],
  ["public", "catalogue page", "/inventory?page=3"],
  ["admin", "admin inventory list", "/admin/inventory"],
  ["admin", "admin inquiries list", "/admin/leads"],
  ["admin", "report: funnel", "/reports/funnel"],
  ["admin", "report: exceptions", "/reports/exceptions"],
  ["finance", "report: revenue", "/reports/revenue"],
  ["founder", "command centre", "/management/overview"],
  ["admin", "audit log search", "/admin/audit-logs?limit=100"],
  ["vendor", "vendor inventory (vendor owns every listing)", "/vendors/me/inventory"],
];
const lp03 = [];
for (const [role, name, url] of QUERIES) {
  const ms = []; let status = 0;
  for (let i = 0; i < 15; i++) { const r = await call(FAST, "GET", url, { token: role === "public" ? undefined : T[role] }); ms.push(r.ms); status = r.status; }
  // the same query with 10 at once
  const conc = await Promise.all(Array.from({ length: 10 }, () => call(FAST, "GET", url, { token: role === "public" ? undefined : T[role] })));
  lp03.push({ name, url, status, ...stat(ms), p95At10: r0(pct(conc.map((c) => c.ms), 95)) });
  console.log(`LP-03 ${name}: p95 ${r0(pct(ms, 95))} ms (10 at once: ${r0(pct(conc.map((c) => c.ms), 95))} ms) [${status}]`);
}

// ---------- LP-04 rate limits (production defaults) and jobs
const login429 = { sent: 30, ok: 0, refused401: 0, limited429: 0, other: 0 };
for (let i = 0; i < login429.sent; i++) {
  const r = await call(REAL, "POST", "/auth/login", { body: { email: `nobody${i}@load.test`, password: "Wrong-pass-123!" } });
  if (r.status === 429) login429.limited429++; else if (r.status === 401) login429.refused401++; else if (r.status < 300) login429.ok++; else login429.other++;
}
const general = { sent: 350, ok: 0, limited429: 0, other: 0 };
await Promise.all(Array.from({ length: 10 }, async (_, w) => {
  for (let i = w; i < general.sent; i += 10) {
    const r = await call(REAL, "GET", "/inventory/categories");
    if (r.status === 429) general.limited429++; else if (r.status < 300) general.ok++; else general.other++;
  }
}));
const lp04 = { login: login429, general, jobs: ready.jobs };
console.log(`LP-04 sign-in burst: ${login429.refused401} refused, ${login429.limited429} limited · general burst: ${general.ok} ok, ${general.limited429} limited · ${ready.jobs.length} jobs timed`);

// ---------- verdict against the D36 suggestion
const at25 = lp01.find((r) => r.users === SUGGESTED.users) ?? lp01[0];
const listP95 = Math.max(...Object.entries(at25.endpoints).map(([, s]) => s.p95));
const verdict = {
  usersAtTarget: at25.users,
  worstEndpointP95: listP95,
  p95Pass: listP95 <= SUGGESTED.p95ListMs,
  errorRatePass: at25.errorRate <= SUGGESTED.errorRate,
  uploadsPass: lp02.every((r) => r.failed <= SUGGESTED.failedUploads),
  limitsEnforced: login429.limited429 > 0 && general.limited429 > 0,
  // db_backup needs BACKUP_S3_BUCKET, which a local run doesn't have: its "not configured" answer is the expected one.
  jobsOk: ready.jobs.every((j) => (j.status !== "threw" && j.status !== "failed") || (j.name === "db_backup" && /isn't configured/.test(j.error ?? ""))),
};

// ---------- write results
const date = new Date().toISOString().slice(0, 10);
const outDir = path.join(repo, "docs/load-test");
fs.mkdirSync(outDir, { recursive: true });
const machine = { cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memGB: +(os.totalmem() / 1073741824).toFixed(1), node: process.version, platform: `${os.platform()} ${os.release()}` };
const result = { date, machine, netRetries, dataset: ready.counts, seedMs: ready.seedMs, config: { USERS, SECONDS, UPLOADS }, suggested: SUGGESTED, verdict, lp01, lp02, lp03, lp04 };
fs.writeFileSync(path.join(outDir, `results-${date}.json`), JSON.stringify(result, null, 2));
const tbl = (h, rows) => [`| ${h.join(" | ")} |`, `|${h.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const md = `# Load test results — ${date}

Generated by \`apps/api/scripts/load-test.mjs\`. Machine: ${machine.cpus} × ${machine.cpu}, ${machine.memGB} GB, ${machine.platform}, Node ${machine.node}. API and in-memory MongoDB on the same machine as the load generator. Dataset: ${ready.counts.listings} listings, ${ready.counts.leads} inquiries.

## LP-01 concurrent users (think time 0.25–0.75 s, ${SECONDS} s each)

${tbl(["Users", "Requests", "Req/s", "p50 ms", "p95 ms", "p99 ms", "Max ms", "Errors"], lp01.map((r) => [r.users, r.requests, r.rps, r.p50, r.p95, r.p99, r.max, `${(r.errorRate * 100).toFixed(2)}%`]))}

Per screen at ${at25.users} users:

${tbl(["Endpoint", "n", "p50", "p95", "max", "errors"], Object.entries(at25.endpoints).sort((a, b) => b[1].p95 - a[1].p95).map(([k, s]) => [k, s.n, s.p50, s.p95, s.max, s.errors]))}

## LP-02 uploads (${UPLOADS} photos ≈ ${lp02[0]?.avgKB} KB each)

Connection-level retries during the whole run (a kept-alive socket closed by the server, retried once on a new socket): ${netRetries}.

${tbl(["At once", "Uploads", "Failed", "Per second", "MB/s", "p50 ms", "p95 ms", "Max ms"], lp02.map((r) => [r.concurrent, r.uploads, r.failed, r.perSecond, r.MBps, r.p50, r.p95, r.max]))}

## LP-03 search and reports on the dataset (15 runs each; then 10 at once)

${tbl(["Query", "Status", "p50 ms", "p95 ms", "Max ms", "p95 with 10 at once"], lp03.map((r) => [r.name, r.status, r.p50, r.p95, r.max, r.p95At10]))}

## LP-04 rate limits (production defaults) and background jobs

Sign-in burst (${login429.sent} wrong logins from one address): ${login429.refused401} refused (401), **${login429.limited429} rate-limited (429)**. General burst (${general.sent} requests): ${general.ok} served, **${general.limited429} rate-limited (429)**.

${tbl(["Job", "Status", "ms", "Processed"], ready.jobs.map((j) => [j.name, j.status + (j.error ? ` (${j.error})` : ""), j.durationMs, j.processed]))}

## Against the suggested pass marks (D36 — not yet approved)

${tbl(["Check", "Result"], [["Worst screen p95 at " + at25.users + " users ≤ " + SUGGESTED.p95ListMs + " ms", `${listP95} ms — ${verdict.p95Pass ? "pass" : "FAIL"}`], ["Error rate ≤ 1 %", `${(at25.errorRate * 100).toFixed(2)} % — ${verdict.errorRatePass ? "pass" : "FAIL"}`], ["No failed uploads", verdict.uploadsPass ? "pass" : "FAIL"], ["Rate limits enforced", verdict.limitsEnforced ? "yes" : "NO"], ["Every job ran", verdict.jobsOk ? "yes" : "NO"]])}
`;
fs.writeFileSync(path.join(outDir, `results-${date}.md`), md);
console.log(`\nwritten docs/load-test/results-${date}.md / .json`);
console.log(JSON.stringify(verdict));
server.kill("SIGTERM");
setTimeout(() => process.exit(0), 3000);
