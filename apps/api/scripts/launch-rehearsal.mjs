// Launch rehearsal: the BUILT API in NODE_ENV=production on a brand-new, empty database — the first day of a production.
// No seed and no demo data. Every account is made the real way: the first Admin with create-staff, staff by invite email
// (read from a small local mail server), clients and vendors by signing up. Then vendor onboarding and KYC, the launch city,
// the whole campaign (e2e-campaign.mjs), the daily work of the city team (daily-work.mjs: employees, tasks, sales leads, site
// survey, support, training, agreement, a vendor's own booking), and last a mail server that stops answering, which must not
// hold anybody up.
// The database asks for a login, and the API gets the same limited user as on Atlas (db-role.ts). Files and the backup go to
// a pretend Cloudflare R2 that refuses what the real one doesn't implement (fake-r2.mjs).
//
// Usage (repo root):
//   npm run rehearse                      checks everything and stops
//   npm run rehearse -- --no-campaign     only the first-day set-up and the mail check
//   npm run practice                      (--by-hand) makes only the first Admin and leaves it running with the website: the
//                                         first day of production, to click through (docs/GO_LIVE_RUNBOOK.md, "Ghar par practice")
//   npm run rehearse -- --stay            checks everything, then leaves it running with the website: records for every role
// The website is built as on Vercel and opens on http://localhost:8090; the emails are written to a file. Ctrl+C stops it.
// It all happens in Orai, the launch city; TEST_CITY=Gwalior takes another one (test-place.mjs).
// REHEARSAL_MONGODB_URI = a replica set you started yourself; the default is an in-memory one. Exit code 1 on any failure.
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { MongoClient } from "mongodb";
import { dailyWork } from "./daily-work.mjs";
import { startFakeR2 } from "./fake-r2.mjs";
import { testPlace } from "./test-place.mjs";

const PLACE = testPlace("Orai");
const BY_HAND = process.argv.includes("--by-hand");
const CAMPAIGN = !process.argv.includes("--no-campaign");
const STAY = BY_HAND || process.argv.includes("--stay");
const API_PORT = Number(process.env.REHEARSAL_PORT ?? 4100);
const SMTP_PORT = API_PORT + 1;
const WEB_PORT = 8090;
const WEB = STAY ? `http://localhost:${WEB_PORT}` : "https://oohrena.example";
const PASSWORD = `Rehearse!${crypto.randomBytes(8).toString("hex")}A1`;
let DB = `oohrena_rehearsal_${Date.now().toString(36)}`;
const out = fs.mkdtempSync(path.join(os.tmpdir(), "oohrena-rehearsal-"));
const mailFile = path.join(out, "emails.txt");
const at = (name) => `${name}@test.oohrena.local`; // the addresses e2e-campaign.mjs signs in with

/* ---------- a small mail server that keeps what it receives ---------- */
const mailbox = [];
let smtpUser = null;
let silent = false;
const smtp = net.createServer((s) => {
  s.on("error", () => {});
  if (silent) return; // takes the call and says nothing: what a wrong or blocked port often looks like
  let buf = "";
  let inData = false;
  let msg = { to: [], raw: "" };
  const say = (line) => s.write(`${line}\r\n`);
  say("220 rehearsal ESMTP");
  s.on("data", (d) => {
    buf += d.toString("utf8");
    for (;;) {
      const end = buf.indexOf(inData ? "\r\n.\r\n" : "\r\n");
      if (end < 0) return;
      const chunk = buf.slice(0, end);
      buf = buf.slice(end + (inData ? 5 : 2));
      if (inData) {
        // SMTP doubles a dot at the start of a line; whoever receives the message takes it away again.
        mailbox.push({ ...msg, raw: chunk.replace(/^\.\./gm, ".") });
        if (STAY) fs.appendFileSync(mailFile, `${textOf(mailbox.at(-1))}\n\n${"-".repeat(60)}\n`);
        msg = { to: [], raw: "" };
        inData = false;
        say("250 queued");
        continue;
      }
      const verb = chunk.slice(0, 4).toUpperCase();
      if (verb === "EHLO") say("250-rehearsal\r\n250 AUTH PLAIN");
      else if (verb === "AUTH") {
        smtpUser = Buffer.from(chunk.split(" ")[2] ?? "", "base64").toString().split("\0")[1];
        say("235 ok");
      } else if (verb === "RCPT") {
        msg.to.push(/<([^>]+)>/.exec(chunk)?.[1]);
        say("250 ok");
      } else if (verb === "DATA") {
        inData = true;
        say("354 go on");
      } else if (verb === "QUIT") {
        say("221 bye");
        s.end();
      } else say("250 ok");
    }
  });
});
/** The message as text; quoted-printable is undone so that links are whole and "₹" and "—" read as written. */
const bytesToText = (s) => s.replace(/(?:=[0-9A-F]{2})+/g, (b) => Buffer.from(b.replaceAll("=", ""), "hex").toString("utf8"));
const textOf = (m) => {
  const cut = m.raw.indexOf("\r\n\r\n");
  const head = m.raw.slice(0, cut)
    .replace(/\?=\r\n\s+=\?UTF-8\?Q\?/gi, "")
    .replace(/=\?UTF-8\?Q\?(.*?)\?=/gi, (_, t) => bytesToText(t.replaceAll("_", " ")))
    .replace(/=\?UTF-8\?B\?(.*?)\?=/gi, (_, t) => Buffer.from(t, "base64").toString("utf8"));
  return head + bytesToText(m.raw.slice(cut).replace(/=\r\n/g, ""));
};
const linksOf = (m) => [...textOf(m).matchAll(/https?:\/\/[^\s<>"]+/g)].map((x) => x[0]);
const lastLinkTo = (email) => {
  const m = mailbox.findLast((x) => x.to.includes(email) && textOf(x).includes("/reset-password?token="));
  return m ? linksOf(m).find((l) => l.includes("token=")) : undefined;
};

/* ---------- API helpers ---------- */
const BASE = `http://127.0.0.1:${API_PORT}/api/v1`;
let passed = 0;
let failed = 0;
const check = (label, ok, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
async function call(label, token, method, url, body, want = [200, 201]) {
  const headers = { "x-auth-mode": "token", ...(token ? { authorization: `Bearer ${token}` } : {}) };
  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const started = Date.now();
  const res = await fetch(BASE + url, { method, headers, body: payload });
  const json = await res.json().catch(() => ({}));
  const ms = Date.now() - started;
  const ok = want.includes(res.status);
  check(label, ok, ok ? `${res.status}, ${ms} ms` : `${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  return { status: res.status, data: json.data, ms };
}
const signIn = async (email) => (await call(`Sign in ${email}`, null, "POST", "/auth/login", { email, password: PASSWORD })).data?.token;
const PDF = new Blob([Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], { type: "application/pdf" });

function withLogin(address, user) {
  const u = new URL(address);
  u.username = user;
  u.password = encodeURIComponent(PASSWORD);
  u.searchParams.set("authSource", "admin");
  return u.href;
}

/* ---------- start ---------- */
if (!fs.existsSync("apps/api/dist/server.js")) throw new Error("Build the API first (npm run rehearse does it), and run this from the repo root");
// The website, before anything else runs: building it keeps this process busy for a few minutes.
const webLog = STAY ? fs.openSync(path.join(out, "web.log"), "w") : null;
if (STAY) {
  console.log("Building the website, a few minutes …");
  const built = spawnSync("npm run build -w @oohrena/web", { shell: true, stdio: ["ignore", webLog, webLog], env: { ...process.env, NITRO_PRESET: "node-server", API_PROXY_ORIGIN: `http://127.0.0.1:${API_PORT}` } });
  if (built.status !== 0) throw new Error(`The website didn't build: ${path.join(out, "web.log")}`);
}
let site = null;
let memory = null;
let uri = process.env.REHEARSAL_MONGODB_URI;
if (!uri) {
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  memory = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger", auth: { enable: true, customRootName: "root", customRootPwd: PASSWORD } } });
  uri = memory.getUri();
  // Like Atlas: the role and the user live in "admin", the data in "oohrena".
  DB = "oohrena";
  const role = spawnSync(process.execPath, ["apps/api/dist/scripts/db-role.js", "--json", "--db", DB], { encoding: "utf8" });
  const root = await MongoClient.connect(withLogin(uri, "root"));
  await root.db("admin").command(JSON.parse(role.stdout));
  await root.db("admin").command({ createUser: "oohrena_app", pwd: PASSWORD, roles: [{ role: "oohrenaApp", db: "admin" }] });
  await root.close();
  uri = withLogin(uri, "oohrena_app");
}
const dbUrl = new URL(uri);
dbUrl.pathname = `/${DB}`;
await new Promise((r) => smtp.listen(SMTP_PORT, "127.0.0.1", r));
const r2 = await startFakeR2();

// Only these variables, so nothing from this computer's own .env or shell helps the API along.
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: os.tmpdir(), DOTENV_CONFIG_PATH: path.join(out, "none"),
  NODE_ENV: "production", PORT: String(API_PORT), MONGODB_URI: dbUrl.href, RENDER: "true", TRUST_PROXY: "3", BCRYPT_COST: "12",
  DATA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"), CORS_ORIGINS: WEB, PUBLIC_WEB_URL: WEB,
  // Gmail and Workspace sign in with the whole address, so the user name has an @ in it.
  SMTP_URL: `smtp://company%40mail.example:app-password@127.0.0.1:${SMTP_PORT}`, EMAIL_FROM: "OOHRENA <company@mail.example>",
  S3_BUCKET: "files", S3_REGION: "auto", S3_ENDPOINT: r2.endpoint, S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "secret", BACKUP_S3_BUCKET: "backups",
  // One computer plays everybody here; the real limits are tested in apps/api/test.
  AUTH_RATE_LIMIT_PER_MINUTE: "1000", RATE_LIMIT_PER_MINUTE: "5000",
};
const apiLog = path.join(out, "api.log");
const logFd = fs.openSync(apiLog, "w");
const api = spawn(process.execPath, ["apps/api/dist/server.js"], { env, stdio: ["ignore", logFd, logFd] });
let stopped = null;
api.on("exit", (code) => (stopped = code ?? "signal"));

async function finish() {
  site?.kill();
  if (stopped === null) {
    const gone = new Promise((r) => api.once("exit", r));
    api.kill();
    await gone;
  }
  smtp.close();
  r2.stop();
  if (memory) await memory.stop();
  else {
    const c = await MongoClient.connect(uri);
    await c.db(DB).dropDatabase();
    await c.close();
  }
}

/** Everything after the first Admin: staff, sign-ups, the city, the campaign, files and backup, a dead mail server. */
async function restOfTheDay(admin) {
  console.log("\n== Screens of an empty system");
  await call("Marketplace", null, "GET", "/inventory/search");
  await call("City list", null, "GET", "/inventory/cities");
  for (const p of ["/admin/dashboard", "/management/overview", "/management/approvals", "/admin/leads", "/admin/bookings", "/admin/vendors", "/admin/inventory", "/admin/campaigns", "/media-rates", "/agreements", "/support/tickets", "/reports/funnel", "/reports/revenue", "/admin/settings", "/service-catalogue", "/admin/cities"])
    await call(`Admin ${p}`, admin, "GET", p, undefined, [200]);

  console.log("\n== Staff by invite email");
  const city = (await call("Add the launch city (Internal)", admin, "POST", "/admin/cities", { stateCode: PLACE.stateCode, city: PLACE.city, status: "internal", reason: "Launch city" })).data;
  await call("Add a locality", admin, "POST", "/admin/locations", { stateCode: PLACE.stateCode, district: PLACE.district, city: PLACE.city, area: PLACE.area });
  const staff = { admin2: "admin", ops: "ops", finance: "finance", finance2: "finance", verifier: "verifier", auditor: "auditor", partner: "growth_partner", citymanager: "city_manager", field: "field_executive", founder: "founder", director: "director" };
  const userIds = {};
  for (const [i, [name, role]] of Object.entries(staff).entries()) {
    const invited = await call(`Invite ${name}`, admin, "POST", "/admin/users", {
      fullName: `Staff ${name}`, email: at(name), mobile: `+9190000001${String(i).padStart(2, "0")}`, role, ...(role === "city_manager" || role === "field_executive" ? { cityIds: [city?.cityId] } : {}),
    });
    userIds[name] = invited.data?.user?.userId;
    const link = lastLinkTo(at(name));
    check("  the email arrives with a link to our website, and the Admin doesn't see the link", invited.data?.inviteSent === true && !invited.data?.devInviteLink && !!link?.startsWith(`${WEB}/reset-password?token=`), link?.replace(/token=.*/, "token=…"));
    if (link) await call("  sets a password from it", null, "POST", "/auth/reset-password", { token: new URL(link).searchParams.get("token"), password: PASSWORD });
  }
  check("The mail server gets a user name with an @ in it (Gmail, Workspace)", smtpUser === "company@mail.example", String(smtpUser));

  console.log("\n== Clients and vendors sign up");
  for (const [i, name] of ["client", "client2"].entries())
    await call(`${name} registers`, null, "POST", "/auth/register", { fullName: `Test ${name}`, email: at(name), mobile: `+91900000020${i}`, password: PASSWORD, companyName: `${name} Pvt Ltd`, acceptTerms: true });
  const vendorIds = {};
  for (const [i, name] of ["vendor", "vendor2"].entries()) {
    const mobile = `+91900000030${i}`;
    const v = (await call(`${name} registers`, null, "POST", "/vendors/register", { fullName: `Test ${name}`, email: at(name), mobile, password: PASSWORD, legalName: `${name} Media`, categories: ["media_owner"], city: PLACE.city, acceptTerms: true })).data;
    vendorIds[name] = v?.vendorId;
    const steps = {
      business: { legalName: `${name} Media`, designation: "Owner", officeAddress: { line1: `12 ${PLACE.area}`, city: PLACE.city, district: PLACE.district, stateCode: PLACE.stateCode, pin: PLACE.pin }, businessType: "proprietorship", yearEstablished: 2015, pan: `ABCDE100${i}F`, language: "hindi" },
      category: { categories: ["media_owner"] },
      territory: { primaryCity: PLACE.city, primaryDistrict: PLACE.district, stateCode: PLACE.stateCode, networkSize: 5, approxSites: 10, outsideCity: false, responseTimeH: 24 },
      execution: { services: ["mounting"], teamSize: 4, dailyCapacity: 2, emergencyResponseH: 24, usesSubcontractors: false, executionContact: { name: "Ravi Kumar", mobile } },
      sla: { updateFrequency: "weekly", canHold: true, maxHoldH: 48, proofWithinSla: true, proofTimeH: 24 },
    };
    for (const [step, body] of Object.entries(steps)) await call(`  onboarding: ${step}`, v?.token, "PATCH", `/vendors/me/onboarding/${step}`, body);
    const pan = new FormData();
    pan.append("type", "pan");
    pan.append("file", PDF, "pan.pdf");
    await call("  uploads the PAN card", v?.token, "POST", "/vendors/me/documents", pan);
    await call("  bank details", v?.token, "PUT", "/vendors/me/bank", { accountName: `${name} Media`, accountNo: `12345678900${i}`, accountNoConfirm: `12345678900${i}`, ifsc: "HDFC0001234" });
    const accepted = Object.fromEntries(["infoTrue", "ownershipDisclosed", "permissions", "promptUpdates", "noFalseAvailability", "assetReviewSeparate", "contactConsent", "noBookingUntilConfirmed", "policies"].map((k) => [k, true]));
    await call("  signs and submits", v?.token, "POST", "/vendors/me/onboarding/submit", { accepted, signatoryName: "Ravi Kumar", designation: "Owner", place: PLACE.city });
  }
  await call("Admin approves the first vendor's KYC", admin, "POST", `/admin/vendors/${vendorIds.vendor}/kyc-decision`, { decision: "approve" });

  console.log("\n== Open the launch city");
  await call("Assign the City Manager", admin, "PUT", `/admin/cities/${city?.cityId}/manager`, { userId: userIds.citymanager, reason: "Launch" });
  const review = await call("Readiness review", admin, "POST", `/admin/cities/${city?.cityId}/readiness`, { process: true, support: true, note: "Launch review" });
  check("  every check passes", review.data?.ready === true, (review.data?.checks ?? []).filter((c) => !c.ok).map((c) => `${c.label}: ${c.detail}`).join(", "));
  await call("City → Pilot", admin, "PATCH", `/admin/cities/${city?.cityId}/status`, { status: "pilot", reason: "Launch" });

  console.log("\n== Company details for the invoices (Admin → System)");
  // Made up, with a right check digit; the city, state and GSTIN belong together.
  const company = {
    legalName: "Rehearsal Outdoor Pvt Ltd", gstin: PLACE.gstin, address: { line1: `1 ${PLACE.area}`, city: PLACE.city, stateCode: PLACE.stateCode, pin: PLACE.pin },
    bank: { accountName: "Rehearsal Outdoor Pvt Ltd", accountNo: "123456789012", ifsc: "ABCD0123456", bankName: "Rehearsal Bank" },
  };
  await call("One Admin enters them", admin, "PUT", "/admin/settings/company.details", { value: company, reason: "GST certificate" });
  await call("  and can't approve them alone", admin, "POST", "/admin/settings/company.details/approve", {}, [400]);
  await call("  a second Admin approves", await signIn(at("admin2")), "POST", "/admin/settings/company.details/approve", {});

  console.log("\n== Forgot password");
  await call("A client asks for a new password", null, "POST", "/auth/forgot-password", { email: at("client") });
  check("  the email arrives", !!lastLinkTo(at("client"))?.startsWith(WEB));

  if (CAMPAIGN) {
    console.log("\n== The whole campaign on this system (e2e-campaign.mjs)");
    // Not spawnSync: the mail server lives in this process and has to keep answering.
    const run = spawn(process.execPath, ["apps/api/scripts/e2e-campaign.mjs", "-", path.join(out, "e2e.json")], { env: { ...process.env, SEED_PASSWORD: PASSWORD, E2E_API: BASE, E2E_AUTH_WAIT: "0", TEST_CITY: PLACE.city } });
    let text = "";
    for (const s of [run.stdout, run.stderr]) s.on("data", (d) => (text += d));
    const code = await new Promise((r) => run.on("exit", r));
    const lines = text.split("\n");
    for (const l of lines.filter((x) => /^FAIL|section stopped/.test(x))) console.log(`      ${l}`);
    check("Listing → quote → booking → proof report", code === 0, lines.find((l) => l.startsWith("Flow steps")) ?? text.slice(-300));
  }
  if (CAMPAIGN) {
    const bill = (await call("The invoice", await signIn(at("finance")), "GET", "/finance/invoices")).data?.[0];
    check("  carries the company's GSTIN and bank account", bill?.supplier?.gstin === company.gstin && bill?.supplier?.bank?.accountNo === company.bank.accountNo, bill && `${bill.supplier?.gstin}, place of supply ${bill.placeOfSupply}`);
    const unheard = ["Printing", "Installation", "Monitoring"].filter((work) => !mailbox.some((m) => new RegExp(`^Subject: New partner work order SWO-[\\d-]+: ${work}`, "m").test(textOf(m))));
    check("Partners get an email for each printing, installation and monitoring order", unheard.length === 0, unheard.join(", "));
  }
  if (CAMPAIGN) {
    const as = {};
    for (const [who, name] of Object.entries({ admin2: "admin2", founder: "founder", director: "director", manager: "citymanager", field: "field", ops: "ops", verifier: "verifier", vendor: "vendor", vendor2: "vendor2", client: "client", client2: "client2" })) as[who] = await signIn(at(name));
    await dailyWork({ base: BASE, call, check, as: { admin, ...as }, users: userIds, vendorId: vendorIds.vendor, cityId: city?.cityId, place: PLACE, linkTo: lastLinkTo, password: PASSWORD });
  }
  const wrong = mailbox.flatMap(linksOf).filter((l) => !l.startsWith(WEB));
  check("Every link in every email opens our website", wrong.length === 0, wrong[0] ?? `${mailbox.length} emails`);

  console.log("\n== Files, backup and the database");
  const inBucket = (name) => [...r2.objects.keys()].filter((k) => k.startsWith(`${name}/`));
  check("Photos, KYC and proof are in the file bucket", inBucket("files").length >= (CAMPAIGN ? 20 : 2), `${inBucket("files").length} files`);
  await call("Admin confirms the password", admin, "POST", "/auth/reauth", { password: PASSWORD });
  await call("Admin → System → Back up now", admin, "POST", "/admin/system/backups/run", {});
  // Usually the second one: the daily job takes the first by itself soon after the start.
  const backups = inBucket("backups").map((k) => r2.objects.get(k).body.length);
  check("  it is in its own bucket", backups.at(-1) > 10_000, backups.map((b) => `${Math.round(b / 1024)} KB`).join(", "));
  check("The bucket refused nothing", r2.refused.length === 0, r2.refused[0]);
  if (memory) {
    const app = await MongoClient.connect(dbUrl.href);
    const log = app.db().collection("audit_logs");
    const refused = async (work) => /not authorized/i.test(await work.then(() => "done", (e) => e.message));
    check("It can't change, delete or drop the audit log", (await refused(log.updateOne({}, { $set: { action: "x" } }))) && (await refused(log.deleteOne({}))) && (await refused(log.drop())), `${await log.countDocuments()} entries`);
    check("It can't drop the database", await refused(app.db().dropDatabase()));
    await app.close();
  }

  console.log("\n== The mail server stops answering");
  const client = await signIn(at("client"));
  silent = true;
  const slow = [
    await call("A client sends an inquiry", client, "POST", "/leads", { city: PLACE.city, from: "2030-02-01", to: "2030-02-28", requirement: "Hoardings for a store opening" }),
    await call("Admin approves a vendor's KYC", admin, "POST", `/admin/vendors/${vendorIds.vendor2}/kyc-decision`, { decision: "approve" }),
    await call("A client asks for a new password", null, "POST", "/auth/forgot-password", { email: at("client2") }),
  ];
  check("Nobody waits longer than 3 s", slow.every((r) => r.ms < 3_000), slow.map((r) => `${r.ms} ms`).join(", "));
  silent = false;
}

try {
  const t0 = Date.now();
  for (;;) {
    if (stopped !== null) throw new Error(`the API stopped at start-up:\n${fs.readFileSync(apiLog, "utf8").slice(-1500)}`);
    if ((await fetch(`${BASE}/system/health`).catch(() => null))?.ok) break;
    if (Date.now() - t0 > 120_000) throw new Error("the API didn't answer within 2 minutes");
    await new Promise((r) => setTimeout(r, 300));
  }
  check("The API starts in production mode on an empty database", true, `${((Date.now() - t0) / 1000).toFixed(1)} s`);

  console.log("\n== First Admin (the built create-staff script, as in Render → Shell)");
  const made = spawnSync(process.execPath, ["apps/api/dist/scripts/create-staff.js", "--role", "admin", "--email", at("admin"), "--name", "First Admin", "--mobile", "+919000000001"], { env: { ...env, STAFF_PASSWORD: PASSWORD }, encoding: "utf8" });
  check("create-staff makes the first Admin", made.status === 0, (made.stdout + made.stderr).trim().split("\n").at(-1));
  const admin = await signIn(at("admin"));
  if (!BY_HAND) await restOfTheDay(admin);
  if (STAY) site = spawn(process.execPath, ["apps/web/.output/server/index.mjs"], { env: { ...process.env, PORT: String(WEB_PORT), HOST: "127.0.0.1" }, stdio: ["ignore", webLog, webLog] });
} catch (e) {
  check("The rehearsal runs to the end", false, e instanceof Error ? e.message : String(e));
}

console.log(`\n${passed} passed · ${failed} failed · API log: ${apiLog}`);
if (STAY && stopped === null) {
  console.log(`\nOpen ${WEB} and sign in as ${at("admin")}${BY_HAND ? "" : " (or finance, verifier, ops, client, vendor …)"} with ${PASSWORD}\nEmails: ${mailFile}\nCtrl+C stops everything and deletes this practice data.`);
  await new Promise((r) => process.once("SIGINT", r));
}
await finish();
process.exit(failed ? 1 : 0);
