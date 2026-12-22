import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CityComparisonRow, ManagementOverview } from "@oohrena/shared";
import { Booking } from "../src/models/booking.js";
import { Vendor } from "../src/models/foundation.js";
import { approvedVendor } from "./fixtures.js";
import { GOOD_PW, bearer, createStaff, mobileFor, startTestDb, stopTestDb, testApp, uniq } from "./helpers.js";
import { cityChain, marksOf, type CityData } from "./two-cities.js";

/**
 * Priority 1, Second City Test (acceptance 16, Mandate Part 4 "City Replication Test", UAT-SR).
 * Orai runs first. Jhansi is then added only through the admin API: no code, no new database. The same workflow runs in
 * both; each city team sees only its own city; HQ sees both. With CITY_EVIDENCE=1 the results are written to docs/evidence.
 */
describe("Second city by configuration only", () => {
  const { app, cfg } = testApp();
  const call = (m: "get" | "post" | "put" | "patch", url: string, token: string, body?: object) => {
    const r = (request(app) as unknown as Record<string, (u: string) => request.Test>)[m]!(`/api/v1${url}`).set(bearer(token));
    return body ? r.send(body) : r;
  };
  const steps: { step: string; result: string }[] = [];
  const note = (step: string, result: string) => steps.push({ step, result });
  let staff: { admin: string; admin2: string; finance: string; finance2: string };
  let founder = "";
  let orai: CityData;
  let jhansi: CityData;
  let collectionsBefore: string[] = [];
  let databaseBefore = "";
  const team: Record<string, { token: string; userId: string }> = {};
  const collections = async () => (await mongoose.connection.db!.listCollections().toArray()).map((c) => c.name).sort();

  /** A staff member added from the Users screen, who sets a password from the invite link and signs in. */
  async function join(role: string, cityIds: string[]) {
    const email = `${role}-${uniq()}@example.test`;
    const r = await call("post", "/admin/users", staff.admin, { fullName: `Jhansi ${role.replace("_", " ")}`, email, mobile: mobileFor(), role, cityIds });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const token = new URL(r.body.data.devInviteLink).searchParams.get("token");
    expect((await request(app).post("/api/v1/auth/reset-password").send({ token, password: GOOD_PW })).status).toBe(200);
    const login = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email, password: GOOD_PW });
    expect(login.status).toBe(200);
    return { token: login.body.data.token as string, userId: r.body.data.user.userId as string };
  }

  beforeAll(async () => {
    await startTestDb();
    staff = { admin: (await createStaff(app, cfg, "admin")).token, admin2: (await createStaff(app, cfg, "admin")).token, finance: (await createStaff(app, cfg, "finance")).token, finance2: (await createStaff(app, cfg, "finance")).token };
    founder = (await createStaff(app, cfg, "founder")).token;
  });
  afterAll(async () => {
    if (process.env.CITY_EVIDENCE === "1" && steps.length) {
      const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../docs/evidence");
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, "SECOND_CITY_TEST.md"), [
        "# Second city test (acceptance 16)", "", `Run on ${new Date().toISOString().slice(0, 10)} by \`apps/api/test/second-city.test.ts\` on a test database with dummy data.`, "",
        "| # | Check | Result |", "|---|---|---|", ...steps.map((s, i) => `| ${i + 1} | ${s.step} | ${s.result} |`), "",
        "Still to do by people: the same run on staging with the city team (UAT), and the Pass / Fail signature.", "",
      ].join("\n"));
    }
    await stopTestDb();
  });

  it("1. Orai runs the whole workflow", async () => {
    const c = await call("post", "/admin/cities", staff.admin, { stateCode: "UP", city: "Orai", status: "internal", reason: "First pilot city" });
    expect(c.status).toBe(201);
    orai = await cityChain(app, cfg, staff, { stateCode: "UP", district: "Jalaun", city: "Orai" } as never, "285001", 25.99);
    expect(orai.cityId).toBe(c.body.data.cityId);
    collectionsBefore = await collections();
    databaseBefore = mongoose.connection.name;
    note("Orai: vendor, two sites, inquiry, quote, booking, work order, proof, All Clear, invoice, payment, issue", `${orai.bookingId}, ${orai.campaignId}`);
  }, 120_000);

  it("2. Jhansi is set up from the admin screens' API: city, areas, team, manager, readiness, opening", async () => {
    const c = await call("post", "/admin/cities", staff.admin, { stateCode: "UP", city: "Jhansi", status: "internal", reason: "Second city" });
    expect(c.status).toBe(201);
    const cityId = c.body.data.cityId as string;
    for (const area of ["Sipri Bazar", "Elite Crossing"]) expect((await call("post", "/admin/locations", staff.admin, { stateCode: "UP", district: "Jhansi", city: "Jhansi", area })).status).toBe(201);
    team.manager = await join("city_manager", [cityId]);
    team.verifier = await join("verifier", [cityId]);
    team.ops = await join("ops", [cityId]);
    team.field = await join("field_executive", [cityId]);
    expect((await call("put", `/admin/cities/${cityId}/manager`, staff.admin, { userId: team.manager.userId, reason: "Runs Jhansi" })).status).toBe(200);
    // It can't open before the review, and the review needs an approved vendor.
    const open = () => call("patch", `/admin/cities/${cityId}/status`, staff.admin, { status: "pilot", reason: "Opening" });
    expect((await open()).status).toBe(409);
    const before = await call("get", `/admin/cities/${cityId}/readiness`, founder);
    expect(before.body.data.checks.filter((x: { ok: boolean }) => !x.ok).map((x: { key: string }) => x.key)).toEqual(["vendors", "process", "support"]);
    await approvedVendor(app, team.verifier.token, { city: "Jhansi", legalName: "Jhansi First Vendor" }); // KYC decided by the Jhansi verifier
    const review = await call("post", `/admin/cities/${cityId}/readiness`, founder, { process: true, support: true, note: "Team trained, support number shared" });
    expect(review.body.data.review.passed).toBe(true);
    expect((await open()).body.data.status).toBe("pilot");
    note("Jhansi created: city, 2 areas, City Manager, Verifier, Operations, Field Executive", cityId);
    note("Opening before the readiness review", "Refused (409); opened after the Founder's review");
  }, 120_000);

  it("3–4. the same workflow runs in Jhansi, on the same database and code", async () => {
    jhansi = await cityChain(app, cfg, staff, { stateCode: "UP", district: "Jhansi", city: "Jhansi" }, "284001", 25.45);
    expect(await collections()).toEqual(collectionsBefore); // no new collection, no new database
    expect(mongoose.connection.name).toBe(databaseBefore); // still the one test database
    note("Jhansi: the same workflow with the same API", `${jhansi.bookingId}, ${jhansi.campaignId}`);
    note("Database and collections before and after Jhansi", `Same database, same ${collectionsBefore.length} collections`);
  }, 120_000);

  it("5–6. the Jhansi team works in Jhansi and gets nothing from Orai", async () => {
    const other = marksOf(orai);
    let checked = 0;
    for (const who of ["manager", "ops", "verifier"]) {
      for (const url of ["/admin/leads", "/admin/vendors", "/admin/inventory", "/admin/bookings", "/admin/campaigns", "/admin/issues", "/admin/proofs", "/all-clears", "/admin/dashboard", "/admin/verifications/queue", "/management/overview", "/management/cities", "/management/approvals?mine=false", "/cities/mine", "/reports/vendor-performance"]) {
        const r = await call("get", url, team[who]!.token);
        if (r.status !== 200) continue;
        const text = JSON.stringify(r.body);
        for (const m of other) expect(text.includes(m), `${who} ${url} shows ${m}`).toBe(false);
        checked++;
      }
      for (const url of [`/admin/leads/${orai.leadId}`, `/admin/vendors/${orai.vendor.vendorId}`, `/bookings/${orai.bookingId}`, `/campaigns/${orai.campaignId}/verification`, `/admin/inventory/${orai.site}/history`]) {
        expect([403, 404], `${who} ${url}`).toContain((await call("get", url, team[who]!.token)).status);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(35);
    // Their own city's work is there.
    expect((await call("get", "/admin/campaigns", team.manager!.token)).body.data.map((c: { campaignId: string }) => c.campaignId)).toEqual([jhansi.campaignId]);
    expect((await call("get", `/admin/leads/${jhansi.leadId}`, team.ops!.token)).status).toBe(200);
    const mine = await call("get", "/cities/mine", team.manager!.token);
    expect(mine.body.data.map((c: { city: string }) => c.city)).toEqual(["Jhansi"]);
    note("Jhansi team opens Orai lists and records directly through the API", `${checked} checks, no Orai data`);
  }, 60_000);

  it("7. HQ sees both cities and the totals add up", async () => {
    const o = async (q = "") => {
      const d = (await call("get", `/management/overview${q}`, founder)).body.data as ManagementOverview;
      return Object.fromEntries(d.metrics.map((m) => [m.key, m.value])) as Record<string, number>;
    };
    const [all, a, b] = [await o(), await o(`?cityId=${orai.cityId}`), await o(`?cityId=${jhansi.cityId}`)];
    for (const k of ["vendorsApproved", "sitesLive", "bookingsActive", "campaignsLive", "issuesOpen", "moneyInvoiced"]) expect(a[k]! + b[k]!, k).toBe(all[k]);
    expect(all).toMatchObject({ vendorsApproved: await Vendor.countDocuments({ kycStatus: "approved" }), bookingsActive: await Booking.countDocuments({ status: { $in: ["confirmed", "live"] } }) });
    const rows = (await call("get", "/management/cities", founder)).body.data as CityComparisonRow[];
    expect(rows.map((r) => [r.city, r.status, r.sitesLive, r.managerName])).toEqual([["Jhansi", "pilot", 2, "Jhansi city manager"], ["Orai", "internal", 2, null]]);
    note("HQ totals = Orai + Jhansi", `Vendors ${a.vendorsApproved} + ${b.vendorsApproved} = ${all.vendorsApproved}, sites ${a.sitesLive} + ${b.sitesLive} = ${all.sitesLive}, invoiced ₹${a.moneyInvoiced} + ₹${b.moneyInvoiced} = ₹${all.moneyInvoiced}`);
  });
});
