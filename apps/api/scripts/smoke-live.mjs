// Launch-morning smoke test (docs/GO_LIVE_RUNBOOK.md §6, the parts that need no login). Read-only: it never signs in,
// never writes, and sends no wrong passwords (those would count towards a lockout).
//
// Usage: node apps/api/scripts/smoke-live.mjs [--web URL] [--api URL] [--commit SHA] [--production] [--out file.json]
//   --web         web app (default https://oohrena-kappa.vercel.app)
//   --api         API base (default https://oohrena-api.onrender.com/api/v1)
//   --commit      commit the API should run (default: `git rev-parse origin/main`, skipped if git isn't there)
//   --production  test / demo listings on the marketplace fail the run (G1); without it they are a warning (D40)
// Exit code 1 when any check fails; warnings don't fail the run.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : dflt;
};
const WEB = opt("web", "https://oohrena-kappa.vercel.app").replace(/\/$/, "");
const API = opt("api", "https://oohrena-api.onrender.com/api/v1").replace(/\/$/, "");
const API_ORIGIN = new URL(API).origin;
const PRODUCTION = args.includes("--production");
const OUT = opt("out", null);
let expectedCommit = opt("commit", null);
if (!expectedCommit) {
  try {
    execSync("git fetch -q origin main", { stdio: "ignore", timeout: 30_000 });
    expectedCommit = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
  } catch {
    expectedCommit = null;
  }
}

const results = [];
const record = (level, check, detail = "") => {
  results.push({ level, check, detail });
  console.log(`${level.padEnd(4)}  ${check}${detail ? ` — ${detail}` : ""}`);
};
const pass = (c, d) => record("PASS", c, d);
const warn = (c, d) => record("WARN", c, d);
const fail = (c, d) => record("FAIL", c, d);

async function get(url, init = {}) {
  const started = Date.now();
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(90_000), ...init });
    return { res, ms: Date.now() - started };
  } catch (e) {
    return { res: null, ms: Date.now() - started, error: e instanceof Error ? e.message : String(e) };
  }
}
async function json(url, init) {
  const r = await get(url, init);
  if (!r.res) return { ...r, body: null };
  let body = null;
  try {
    body = await r.res.json();
  } catch {
    /* not JSON */
  }
  return { ...r, body };
}
async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

const started = Date.now();
console.log(`Smoke test · web ${WEB} · api ${API}${PRODUCTION ? " · production rules" : ""}\n`);

// 1. API health and the deployed commit (the first call can wake a sleeping Render instance).
const health = await json(`${API}/system/health`);
const h = health.body?.data;
if (!h) fail("API health", health.error ?? `HTTP ${health.res?.status}`);
else if (h.status !== "ok" || h.db !== "up") fail("API health", `status ${h.status}, db ${h.db}`);
else pass("API health", `ok, db up, ${health.ms} ms`);
if (h?.commit && expectedCommit) {
  if (expectedCommit.startsWith(h.commit) || h.commit.startsWith(expectedCommit.slice(0, 7))) pass("API runs GitHub main", h.commit);
  else fail("API runs GitHub main", `API ${h.commit}, main ${expectedCommit.slice(0, 7)} — deploy not finished or failed`);
} else warn("API commit", h?.commit ? `${h.commit} (main unknown — pass --commit)` : "health shows no commit");

// The browser never calls the API's own address: it goes through the web host (/api → API_PROXY_ORIGIN). Without that
// setting nobody can sign in, and with the wrong one real clients would write into the testing database.
const viaWeb = await json(`${WEB}/api/v1/system/health`);
const w = viaWeb.body?.data;
if (w?.status !== "ok") fail("Website reaches the API (/api)", `${viaWeb.error ?? `HTTP ${viaWeb.res?.status}`} — set API_PROXY_ORIGIN=${API_ORIGIN} in Vercel and redeploy`);
else if (h?.startedAt && w.startedAt !== h.startedAt) fail("Website reaches the API (/api)", `it reaches ANOTHER API (started ${w.startedAt}, commit ${w.commit}), not ${API_ORIGIN} — check API_PROXY_ORIGIN in Vercel`);
else pass("Website reaches the API (/api)", `the same server as ${API_ORIGIN}, ${viaWeb.ms} ms`);

// Phone photos are 3 to 8 MB. When the web host runs /api through a function it refuses more than 4.5 MB and the API never sees
// the photo. Without a session the API answers 401 and keeps nothing.
if (w?.status === "ok") {
  const form = new FormData();
  form.append("photos", new Blob([randomBytes(6 * 1024 * 1024)], { type: "image/jpeg" }), "photo.jpg");
  const up = await get(`${WEB}/api/v1/vendors/me/inventory/INV-HRD-000001/photos`, { method: "POST", body: form, signal: AbortSignal.timeout(150_000) });
  const label = "A 6 MB photo gets through the website";
  if (up.res?.status === 401) pass(label, `${Math.round(up.ms / 1000)} s on this connection`);
  else if (up.res?.status === 413) fail(label, "the web host refuses it (413): /api must be the first rule of the Vercel build — npm run check:vercel -w @oohrena/web");
  else warn(label, up.error ?? `HTTP ${up.res?.status}, expected 401 from the API`);
}

// Rate limits (10 sign-ins a minute) count per visitor address. If the API sees a proxy instead, all visitors share one limit.
if (w && !("ip" in w)) warn("API sees the visitor's own address", "this API is older than 24 Dec 2026 — can't be checked");
else if (w) {
  // Asks Cloudflare which address this computer has on the internet. Only an IPv4 one compares, as Vercel is reached over IPv4;
  // the second name is for networks that block 1.1.1.1.
  let own = null;
  for (const host of ["1.1.1.1", "www.cloudflare.com"]) {
    const trace = await get(`https://${host}/cdn-cgi/trace`, { signal: AbortSignal.timeout(8_000) });
    const ip = /^ip=(.+)$/m.exec((await trace.res?.text().catch(() => "")) ?? "")?.[1];
    if (ip && !ip.includes(":")) own = ip;
    if (own) break;
  }
  const net = (ip) => String(ip).replace(/^::ffff:/, "").split(".").slice(0, 2).join(".");
  const fix = "every visitor would share one rate limit: raise or lower TRUST_PROXY in Render by one, redeploy, run this again";
  if (!own) warn("API sees the visitor's own address", `it sees ${w.ip}; compare with "what is my ip" on this computer (${fix})`);
  else if (net(own) === net(w.ip)) pass("API sees the visitor's own address", "rate limits count per visitor");
  else (PRODUCTION ? fail : warn)("API sees the visitor's own address", `it sees ${w.ip}, this computer is ${own} — ${fix}`);
}

// 2. Public web pages open.
for (const p of ["/", "/marketplace", "/login", "/register", "/forgot-password", "/privacy", "/terms"]) {
  const r = await get(`${WEB}${p}`);
  if (r.res?.ok) pass(`Web ${p}`, `${r.res.status}, ${r.ms} ms`);
  else fail(`Web ${p}`, r.error ?? `HTTP ${r.res?.status}`);
}

// 3. Private API answers 401 without a session; API responses are not cached; the web origin may call the API.
for (const p of ["/admin/leads", "/bookings", "/finance/payments"]) {
  const r = await get(`${API}${p}`);
  if (r.res?.status === 401) pass(`No session → 401 ${p}`);
  else fail(`No session → 401 ${p}`, r.error ?? `HTTP ${r.res?.status}`);
}
const cats = await get(`${API}/inventory/categories`, { headers: { Origin: WEB } });
const cache = cats.res?.headers.get("cache-control") ?? "";
if (/no-store/.test(cache)) pass("API responses not cached", cache);
else warn("API responses not cached", `Cache-Control: ${cache || "none"}`);
const allowed = cats.res?.headers.get("access-control-allow-origin");
if (allowed === WEB || allowed === "*") pass("CORS allows the web app", allowed);
else fail("CORS allows the web app", `Access-Control-Allow-Origin: ${allowed ?? "none"} — add ${WEB} to CORS_ORIGINS`);

// 4. Marketplace: listings, prices (D45), photos, test / demo data (G1).
const search = await json(`${API}/inventory/search?pageSize=100`);
const items = search.body?.data?.items ?? [];
if (!search.res?.ok) fail("Marketplace search", search.error ?? `HTTP ${search.res?.status}`);
else if (!items.length) fail("Marketplace search", "no public listing");
else pass("Marketplace search", `${search.body.data.total} public listings, ${search.ms} ms`);
const onRequest = items.filter((i) => i.priceOnRequest);
if (items.length && !("priceOnRequest" in items[0])) warn("Price on request (D45)", "this API is older than D45 (24 Dec 2026) — prices can't be checked");
else if (items.length) {
  if (onRequest.length) warn("Listings without an approved media rate (Price on request)", `${onRequest.length}: ${onRequest.map((i) => i.inventoryId).join(", ")}`);
  else pass("Every public listing has a rate in use");
}
const testLike = /\b(test|demo|sample|dummy|qa)\b|listing title|lorem/i;
const suspicious = items.filter((i) => testLike.test(i.title) || i.dataType !== "VERIFIED");
if (suspicious.length) {
  const list = suspicious.map((i) => `${i.inventoryId} "${i.title.slice(0, 40)}"`).join("; ");
  (PRODUCTION ? fail : warn)("Test / demo listings on the marketplace (G1)", `${suspicious.length}: ${list}`);
} else pass("No test / demo listing on the marketplace (G1)");

const photos = items.flatMap((i) => (i.photos ?? []).map((p) => ({ id: i.inventoryId, url: p.startsWith("http") ? p : `${API_ORIGIN}${p}` })));
const noPhoto = items.filter((i) => !(i.photos ?? []).length);
const checked = await inBatches(photos, 4, async (p) => ({ ...p, status: (await get(p.url)).res?.status ?? 0 }));
const broken = checked.filter((p) => p.status !== 200);
const brokenListings = [...new Set(broken.map((p) => p.id))];
if (!photos.length) warn("Listing photos", "no photos at all");
else if (broken.length) (PRODUCTION ? fail : warn)("Listing photos open", `${broken.length} of ${photos.length} broken, on ${brokenListings.length} listings: ${brokenListings.join(", ")} — Admin → System → Missing files; the vendor uploads again`);
else pass("Listing photos open", `${photos.length} photos`);
const sample = checked.find((p) => p.status === 200);
if (sample) {
  // A page asks for a small copy; the photo itself is 3 to 8 MB from a phone. The width stands in the JPEG's own header.
  const width = (b) => { for (let i = 2; i < b.length - 8 && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return b.readUInt16BE(i + 7); return 0; };
  const r = await get(`${sample.url}?w=320`);
  const copy = Buffer.from(r.res?.ok ? await r.res.arrayBuffer() : []);
  if (width(copy) > 0 && width(copy) <= 320) pass("Pages get small photos", `${Math.round(copy.length / 1024)} KB`);
  else fail("Pages get small photos", `asked for 320 dots, got ${width(copy) || r.error || `HTTP ${r.res?.status}`}: the API's log says "The image library doesn't load" when sharp isn't installed for this server`);
}
if (noPhoto.length) warn("Listings without a photo", noPhoto.map((i) => i.inventoryId).join(", "));

// 5. City list: one spelling per city.
const cities = await json(`${API}/inventory/cities`);
const names = (cities.body?.data ?? []).map((c) => c.city);
const odd = names.filter((n) => n !== n.trim() || n === n.toLowerCase() || n === n.toUpperCase());
if (!cities.res?.ok) fail("City list", cities.error ?? `HTTP ${cities.res?.status}`);
else if (!names.length && items.length) fail("City list", "empty although listings are public — the marketplace city filter has nothing to offer");
else if (odd.length) warn("City list", `odd spelling: ${odd.join(", ")}`);
else pass("City list", names.join(", ") || "none");

// 6. A listing page and its availability answer (what a client opens first).
if (items[0]) {
  const one = await json(`${API}/inventory/${items[0].inventoryId}`);
  if (one.res?.ok) pass("Listing detail", `${items[0].inventoryId}, ${one.ms} ms`);
  else fail("Listing detail", one.error ?? `HTTP ${one.res?.status}`);
}

const summary = {
  at: new Date().toISOString(), web: WEB, api: API, production: PRODUCTION, commit: h?.commit ?? null, expectedCommit,
  pass: results.filter((r) => r.level === "PASS").length, warn: results.filter((r) => r.level === "WARN").length,
  fail: results.filter((r) => r.level === "FAIL").length, seconds: Math.round((Date.now() - started) / 1000), results,
};
console.log(`\n${summary.pass} passed · ${summary.warn} warnings · ${summary.fail} failed · ${summary.seconds}s`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify(summary, null, 2));
process.exit(summary.fail ? 1 : 0);
