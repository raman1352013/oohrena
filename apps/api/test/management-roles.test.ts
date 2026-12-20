import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MANAGEMENT_METRICS, can, type ApprovalItem, type CityComparisonRow, type ManagementOverview } from "@oohrena/shared";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking } from "../src/models/booking.js";
import { Campaign, Issue } from "../src/models/execution.js";
import { Invoice, Payment } from "../src/models/finance.js";
import { User, Vendor } from "../src/models/foundation.js";
import { Inventory } from "../src/models/inventory.js";
import { Lead } from "../src/models/lead.js";
import { bearer, createStaff, mobileFor, startTestDb, stopTestDb, testApp, uniq, vendorPayload } from "./helpers.js";
import { limitedStaff, twoCities } from "./two-cities.js";

/** Priority 1, Founder / Director roles (acceptance 1–2, UAT-FD-01…03, UAT-RR-02). */
describe("Founder, Director and City Manager", () => {
  const { app, cfg } = testApp();
  let D: Awaited<ReturnType<typeof twoCities>>;
  let founder = "";
  let director = "";
  let manager: { token: string; userId: string };
  const get = (url: string, token: string) => request(app).get(`/api/v1${url}`).set(bearer(token));
  const post = (url: string, token: string, body: object = {}) => request(app).post(`/api/v1${url}`).set(bearer(token)).send(body);
  const overview = async (token: string, q = "") => {
    const r = await get(`/management/overview${q}`, token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const d = r.body.data as ManagementOverview;
    return { ...d, v: Object.fromEntries(d.metrics.map((m) => [m.key, m.value])) as Record<string, number> };
  };

  beforeAll(async () => {
    await startTestDb();
    D = await twoCities(app, cfg);
    founder = (await createStaff(app, cfg, "founder")).token;
    director = (await createStaff(app, cfg, "director")).token;
    manager = await limitedStaff(app, cfg, "city_manager", [D.b.cityId]);
  }, 180_000);
  afterAll(stopTestDb);

  it("UAT-FD-01/03: the Founder's figures equal the records", async () => {
    const o = await overview(founder);
    expect(o.allCities).toBe(true);
    expect(o.cities.map((c) => c.city)).toEqual(["Gwalior", "Jhansi"]);
    expect(o.v).toMatchObject({
      vendorsRegistered: await Vendor.countDocuments({}), vendorsApproved: 2, vendorsPending: 0,
      sitesLive: await Inventory.countDocuments({ status: "approved" }),
      leadsOpen: await Lead.countDocuments({ status: { $in: ["under_review", "assigned", "quoted"] } }),
      bookingsActive: await Booking.countDocuments({ status: { $in: ["confirmed", "live"] } }),
      issuesOpen: await Issue.countDocuments({ status: { $ne: "resolved" } }),
      staffActive: await User.countDocuments({ isStaff: true, status: "active" }),
    });
    const inv = await Invoice.find({}).lean();
    expect(o.v.moneyInvoiced).toBe(Math.round(inv.reduce((n, i) => n + i.total!, 0)));
    expect(o.v.moneyReceived).toBe(0); // both payments still wait for verification
    expect(o.v.moneyOutstanding).toBe(o.v.moneyInvoiced);
    // Every figure says where it comes from.
    for (const m of o.metrics) expect(m.source.length, m.key).toBeGreaterThan(10);
    const doc = await get("/management/metrics", founder);
    expect(doc.body.data.map((x: { key: string }) => x.key)).toEqual(expect.arrayContaining(o.metrics.map((m) => m.key)));
  });

  it("one city: the figures of both cities add up, and a City Manager gets only theirs", async () => {
    const [all, a, b, mine] = [await overview(founder), await overview(founder, `?cityId=${D.a.cityId}`), await overview(founder, `?cityId=${D.b.cityId}`), await overview(manager.token)];
    for (const k of ["sitesLive", "bookingsActive", "issuesOpen", "vendorsApproved", "moneyInvoiced"]) expect(a.v[k]! + b.v[k]!, k).toBe(all.v[k]);
    for (const k of ["sitesLive", "bookingsActive", "issuesOpen", "vendorsApproved"]) expect(mine.v[k], k).toBe(b.v[k]);
    expect(mine.cities.map((c) => c.city)).toEqual(["Jhansi"]);
    expect(mine.allCities).toBe(false);
    // A City Manager sees no money, staff or security figures.
    for (const k of ["moneyInvoiced", "staffActive", "accessDenied", "jobsFailed"]) expect(mine.v[k], k).toBeUndefined();
    expect((await get(`/management/overview?cityId=${D.a.cityId}`, manager.token)).status).toBe(404);
  });

  it("city comparison: one row per city, values match the bookings", async () => {
    const rows = (await get("/management/cities", founder)).body.data as CityComparisonRow[];
    expect(rows.map((r) => r.city)).toEqual(["Gwalior", "Jhansi"]);
    const total = (await Booking.find({}).lean()).reduce((n, b) => n + b.total!, 0);
    expect(rows.reduce((n, r) => n + r.bookingValue!, 0)).toBeCloseTo(total, -1);
    // Staff: the City Manager and the city's own Field Executive.
    expect(rows[1]).toMatchObject({ vendorsApproved: 1, sitesLive: 2, campaignsRunning: 1, openIssues: 1, staff: 2 });
    const mine = (await get("/management/cities", manager.token)).body.data as CityComparisonRow[];
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ city: "Jhansi", bookingValue: null });
  });

  it("the Founder reads everything, including the audit log, but doesn't do the daily work", async () => {
    for (const url of ["/audit-logs", "/admin/settings", "/admin/jobs", "/admin/system/overview", "/admin/system/backups", "/admin/users", "/admin/vendors", "/admin/inventory", "/admin/leads", "/admin/quotes", "/admin/bookings", "/admin/dashboard", "/admin/issues", "/admin/proofs", "/admin/verifications/queue", "/admin/cities", "/reports/revenue", "/reports/funnel", "/rate-cards", `/bookings/${D.a.bookingId}`, `/work-orders/${D.a.woId}`, `/quotes/${D.a.quoteId}`, `/bookings/${D.a.bookingId}/proofs`, `/campaigns/${D.a.campaignId}/verification`]) {
      expect((await get(url, founder)).status, url).toBe(200);
    }
    expect((await post(`/admin/vendors/${D.a.vendor.vendorId}/kyc-decision`, founder, { decision: "suspend", reason: "try" })).status).toBe(403);
    expect((await post(`/finance/payments/${D.a.paymentId}/verify`, founder, { decision: "verify" })).status).toBe(403);
    expect((await post("/admin/quotes", founder, {})).status).toBe(403);
    expect((await get("/finance/payments", founder)).status).toBe(403);
  });

  it("UAT-FD-02: a Director sees operations and approvals; security, settings and daily actions are refused", async () => {
    for (const url of ["/management/overview", "/management/approvals?mine=false", "/admin/vendors", "/admin/campaigns", "/reports/revenue", "/admin/users"]) expect((await get(url, director)).status, url).toBe(200);
    for (const url of ["/audit-logs", "/admin/settings", "/admin/jobs", "/admin/system/overview", "/wallet/USR-000001"]) expect((await get(url, director)).status, url).toBe(403);
    expect((await post("/admin/users", director, { fullName: "X Y", email: "x@example.test", mobile: mobileFor(), role: "ops" })).status).toBe(403);
    const o = await overview(director);
    expect(o.v.accessDenied).toBeUndefined();
    expect(o.v.moneyInvoiced).toBeGreaterThan(0);
  });

  it("other roles can't open the command centre", async () => {
    const ops = await createStaff(app, cfg, "ops");
    expect((await get("/management/overview", ops.token)).status).toBe(403);
    expect((await get("/management/overview", D.a.vendor.token)).status).toBe(403);
    expect((await get("/management/overview", D.a.client.token)).status).toBe(403);
    expect((await request(app).get("/api/v1/management/overview")).status).toBe(401);
  });

  it("one approval queue: each person gets what they can decide; nobody their own entry", async () => {
    const reg = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload({ city: "Jhansi", legalName: "Waiting Media" }));
    await Vendor.updateOne({ _id: reg.body.data.vendorId }, { $set: { "onboarding.submittedAt": new Date(Date.now() - 80 * 3600_000) } });
    const queue = async (token: string, q = "") => (await get(`/management/approvals${q}`, token)).body.data as { items: ApprovalItem[] };

    const admin = await queue(D.staff.admin);
    const kyc = admin.items.find((i) => i.type === "vendor_kyc")!;
    expect(kyc).toMatchObject({ title: "Waiting Media", city: "Jhansi", canDecide: true, late: true, tab: "vendors" });
    expect(admin.items.some((i) => i.type === "payment")).toBe(false); // only Finance verifies money

    // The finance person who recorded the payments can't verify them; the second one can.
    expect((await queue(D.staff.finance)).items.filter((i) => i.type === "payment")).toHaveLength(0);
    expect((await queue(D.staff.finance2)).items.filter((i) => i.type === "payment")).toHaveLength(2);

    // Management sees what waits for other roles, marked as not theirs; the City Manager only for Jhansi.
    const all = await queue(founder, "?mine=false");
    expect(all.items.find((i) => i.type === "payment")).toMatchObject({ canDecide: false, blockedBy: "Another role decides this", approve: null });
    const cm = await queue(manager.token, "?mine=false");
    expect(cm.items.filter((i) => i.type === "payment").map((i) => i.title)).toEqual([D.b.bookingId]);
    expect((await overview(founder)).v.vendorsPending).toBe(1);
    expect((await overview(D.staff.admin)).alerts.map((a) => a.key)).toContain("approvals_late");
  });

  it("a staff change is approved from the queue by the Founder, with the reason in the audit log", async () => {
    const ops = await createStaff(app, cfg, "ops");
    const ask = await post(`/admin/users/${ops.userId}/role`, D.staff.admin, { role: "verifier", reason: "Moves to verification" });
    expect(ask.status).toBe(202);
    const item = ((await get("/management/approvals", founder)).body.data.items as ApprovalItem[]).find((i) => i.type === "staff_change" && i.id === ops.userId)!;
    expect(item.detail).toContain("Operations → Asset & KYC Verifier");
    expect(((await get("/management/approvals", D.staff.admin)).body.data.items as ApprovalItem[]).some((i) => i.id === ops.userId)).toBe(false);
    const done = await post(item.approve!.path, founder, { ...item.approve!.body, reason: "Agreed" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect((await User.findById(ops.userId).lean())!.role).toBe("verifier");
    expect(await AuditLog.findOne({ action: "user.role.assign", entityId: ops.userId }).lean()).toMatchObject({ role: "founder", reason: "Moves to verification (Approved: Agreed)" });
  });

  it("a sensitive setting: proposed by Admin, refused or approved by the Founder, never by the proposer", async () => {
    const key = "rate.change_guard_pct";
    expect((await request(app).put(`/api/v1/admin/settings/${key}`).set(bearer(D.staff.admin)).send({ value: 40, reason: "Festival season" })).status).toBe(200);
    expect((await post(`/admin/settings/${key}/approve`, D.staff.admin, { reason: "self" })).status).toBe(400);
    expect((await post(`/admin/settings/${key}/reject`, director, { reason: "no" })).status).toBe(403);
    const no = await post(`/admin/settings/${key}/reject`, founder, { reason: "Too high" });
    expect(no.status).toBe(200);
    expect(no.body.data).toMatchObject({ value: 25, status: "active", pendingValue: null });
    expect(await AuditLog.findOne({ action: "setting.reject", entityId: key }).lean()).toMatchObject({ reason: "Too high" });
  });

  it("creating top accounts: cities rule, first Founder only, and a role change to Founder needs the Founder", async () => {
    const person = (role: string, o: object = {}) => ({ fullName: "New Person", email: `p-${uniq()}@example.test`, mobile: mobileFor(), role, ...o });
    expect((await post("/admin/users", D.staff.admin, person("city_manager"))).status).toBe(400);
    expect((await post("/admin/users", D.staff.admin, person("director", { cityIds: [D.a.cityId] }))).status).toBe(400);
    expect((await post("/admin/users", D.staff.admin, person("field_executive", { cityIds: ["CTY-999999"] }))).status).toBe(400);
    const cm = await post("/admin/users", D.staff.admin, person("city_manager", { cityIds: [D.a.cityId] }));
    expect(cm.status, JSON.stringify(cm.body)).toBe(201);
    expect(cm.body.data.user).toMatchObject({ role: "city_manager", cityIds: [D.a.cityId], isStaff: true });

    // A Founder exists, so nobody else can make another one directly.
    expect((await post("/admin/users", D.staff.admin, person("founder"))).status).toBe(403);
    const d2 = await createStaff(app, cfg, "director");
    expect((await post(`/admin/users/${d2.userId}/role`, D.staff.admin, { role: "founder", reason: "Co-founder joins" })).status).toBe(202);
    expect((await post(`/admin/users/${d2.userId}/approve-action`, D.staff.admin2, {})).status).toBe(403);
    expect((await post(`/admin/users/${d2.userId}/approve-action`, director, {})).status).toBe(403);
    expect((await post(`/admin/users/${d2.userId}/approve-action`, founder, {})).status).toBe(200);
    // A role change to City Manager carries the city.
    const aud = await createStaff(app, cfg, "auditor");
    expect((await post(`/admin/users/${aud.userId}/role`, D.staff.admin, { role: "city_manager", reason: "Takes Jhansi" })).status).toBe(400);
    expect((await post(`/admin/users/${aud.userId}/role`, D.staff.admin, { role: "city_manager", cityIds: [D.b.cityId], reason: "Takes Jhansi" })).status).toBe(202);
    expect((await post(`/admin/users/${aud.userId}/approve-action`, director, {})).status).toBe(200);
    expect(await User.findById(aud.userId).lean()).toMatchObject({ role: "city_manager", cityIds: [D.b.cityId] });
  });

  it("the matrix keeps management away from maker work", () => {
    for (const p of ["finance.record", "finance.verify", "quotes.manage", "vendors.kyc.decide", "inventory.decide", "users.manage", "settings.manage", "proofs.decide", "rates.approve"] as const) {
      for (const role of ["founder", "director", "city_manager", "field_executive"] as const) expect(can(role, p), `${role} ${p}`).toBe(false);
    }
    expect(Object.keys(MANAGEMENT_METRICS).length).toBeGreaterThan(30);
    void Campaign; void Payment;
  });
});
