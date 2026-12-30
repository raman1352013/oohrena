import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIST, type ApprovalItem, type ApprovalQueue, type MediaRateItem, type MediaRateList } from "@oohrena/shared";
import { AuditLog } from "../src/models/audit-log.js";
import { User } from "../src/models/foundation.js";
import { Inventory } from "../src/models/inventory.js";
import { MediaRate } from "../src/models/media-rate.js";
import { runMediaRateSync } from "../src/services/media-rates.js";
import { approvedVendor, dayPlus, liveListing } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Module 08 (Scope Clarification v1.0): versions, approval by a second person, validity, history, audit. */
describe("media rates per listing (acceptance 7)", () => {
  const { app, cfg } = testApp();
  const R = "/api/v1/media-rates";
  let admin = "", admin2 = "", admin2Id = "", ops = "", auditor = "", client = "";
  let vA: { token: string; vendorId: string };
  let vB: { token: string; vendorId: string };
  let inv = "", inv2 = "";
  const post = (path: string, token: string, body: object = {}) => request(app).post(`${R}/${path}`).set(bearer(token)).send(body);
  const view = async (id: string, token: string) => (await request(app).get(`${R}/${id}`).set(bearer(token))).body.data as MediaRateItem;
  const list = async (token: string, q = "") => (await request(app).get(`${R}${q}`).set(bearer(token))).body.data as MediaRateList;
  const today = todayIST();
  const until = dayPlus(200);

  beforeAll(async () => {
    await startTestDb();
    [admin, admin2, ops, auditor] = (await Promise.all((["admin", "admin", "ops", "auditor"] as const).map((r) => createStaff(app, cfg, r)))).map((s) => s.token) as [string, string, string, string];
    admin2Id = (await request(app).get("/api/v1/auth/me").set(bearer(admin2))).body.data.user.userId;
    client = (await registerClient(app)).token;
    vA = await approvedVendor(app, admin);
    vB = await approvedVendor(app, admin);
    inv = await liveListing(app, vA.token, admin);
    inv2 = await liveListing(app, vA.token, admin);
    await MediaRate.deleteMany({}); // the fixture gives every live listing a rate; here it goes through the real steps
  });
  afterAll(stopTestDb);

  it("checks the vendor's proposal; other vendors, clients and read-only staff can't make one", async () => {
    const body = { vendorRate: 40000, validFrom: today, validUntil: until };
    expect((await request(app).post(`${R}/${inv}`).send(body)).status).toBe(401);
    expect((await post(inv, client, body)).status).toBe(403);
    expect((await post(inv, auditor, { validFrom: today, validUntil: until })).status).toBe(403);
    expect((await post(inv, vB.token, body)).status).toBe(404);
    expect((await post("INV-HRD-999999", vA.token, body)).status).toBe(404);
    for (const bad of [{ ...body, vendorRate: 0 }, { ...body, validFrom: dayPlus(-3) }, { ...body, validFrom: until, validUntil: today }, { validFrom: today, validUntil: until }, { ...body, clientRate: 1 }]) {
      expect((await post(inv, vA.token, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const ok = await post(inv, vA.token, body);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.data).toMatchObject({ inventoryId: inv, currentVersion: null, versions: [{ version: 1, state: "negotiating", vendorRate: 40000, unit: "per_month" }] });
    expect((await post(inv, vA.token, body)).status).toBe(409);
  });

  it("negotiates with offers from both sides; the client rate is the negotiated rate (D41)", async () => {
    expect((await post(`${inv}/offers`, ops, { amount: 35000, note: "Long campaign" })).status).toBe(200);
    expect((await post(`${inv}/offers`, vA.token, { amount: 37000 })).status).toBe(200);
    expect((await post(`${inv}/offers`, vB.token, { amount: 1 })).status).toBe(404);
    expect((await post(`${inv}/offers`, auditor, { amount: 1 })).status).toBe(403);
    expect((await post(`${inv}/price`, vA.token, { negotiated: 37000 })).status).toBe(403);
    // D41 (owner, 24 Dec 2026): no OOHRENA margin on media — a different client rate is refused, above or below.
    for (const clientRate of [50000, 36000]) {
      const bad = await post(`${inv}/price`, ops, { negotiated: 37000, clientRate });
      expect(bad.status).toBe(400);
      expect(bad.body.error.details.fieldErrors.clientRate[0]).toMatch(/negotiated rate/);
    }
    expect((await post(`${inv}/price`, ops, { negotiated: 38000 })).status).toBe(400); // above the vendor's last offer
    expect((await post(`${inv}/decision`, admin, { decision: "approve" })).status).toBe(409);
    const p = await post(`${inv}/price`, admin, { negotiated: 37000 });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.data.versions[0]).toMatchObject({ state: "pending_approval", negotiated: 37000, clientRate: 37000, changePct: null, bigChange: false });
    expect((await post(`${inv}/offers`, vA.token, { amount: 36000 })).status).toBe(409);
  });

  it("needs a second person to approve, and the vendor never sees the client rate", async () => {
    const queue = async (t: string) => ((await request(app).get("/api/v1/management/approvals").set(bearer(t))).body.data.items as ApprovalItem[]).filter((i) => i.type === "media_rate");
    expect((await queue(admin2)).map((i) => [i.id, i.canDecide])).toEqual([[inv, true]]);
    expect(await queue(admin)).toEqual([]); // own request
    // Both Admins are called "Test admin": the one who priced it isn't in the list, and the queue says it waits.
    await User.updateOne({ _id: admin2Id }, { $set: { fullName: "Second Admin" } });
    expect((await view(inv, admin)).approvers).toEqual(["Second Admin"]);
    expect((await view(inv, vA.token)).approvers).toBeUndefined();
    const all = async () => (await request(app).get("/api/v1/management/approvals?mine=false").set(bearer(admin))).body.data as ApprovalQueue;
    expect((await request(app).get("/api/v1/management/approvals").set(bearer(admin))).body.data.ownWaiting).toBeGreaterThanOrEqual(1);
    expect((await all()).items.find((i) => i.type === "media_rate")).toMatchObject({ id: inv, canDecide: false, deciders: ["Second Admin"], detail: "₹37,000 per month · Version 1" });
    await User.updateOne({ _id: admin2Id }, { $set: { status: "suspended" } });
    expect((await view(inv, admin)).approvers).toEqual([]);
    expect((await all()).items.find((i) => i.type === "media_rate")!.deciders).toEqual([]);
    await User.updateOne({ _id: admin2Id }, { $set: { status: "active" } });
    expect((await post(`${inv}/decision`, ops, { decision: "approve" })).status).toBe(403);
    expect((await post(`${inv}/decision`, admin, { decision: "approve" })).status).toBe(403);
    expect((await post(`${inv}/decision`, admin2, { decision: "reject" })).status).toBe(400);
    expect((await post(`${inv}/decision`, admin2, { decision: "approve" })).status).toBe(200);
    expect((await post(`${inv}/decision`, admin2, { decision: "approve" })).status).toBe(409);

    const staff = await view(inv, auditor);
    expect(staff).toMatchObject({ currentVersion: 1, versions: [{ state: "current", clientRate: 37000 }] });
    const own = await view(inv, vA.token);
    expect(own).toMatchObject({ currentVersion: 1, versions: [{ state: "current", negotiated: 37000 }] });
    expect(JSON.stringify([own, await list(vA.token)])).not.toMatch(/clientRate|pricedBy|changePct/);
    expect((await request(app).get(`${R}/${inv}`).set(bearer(vB.token))).status).toBe(404);
    expect((await request(app).get(R).set(bearer(client))).status).toBe(403);
    const actions = (await AuditLog.find({ entity: "media_rate", entityId: inv }).sort({ _id: 1 }).lean()).map((a) => a.action);
    expect(actions).toEqual(["media_rate.propose", "media_rate.offer", "media_rate.offer", "media_rate.price", "media_rate.approved"]);
  });

  it("a revised rate is a new version; the old one stays in use until the new one starts and stays readable", async () => {
    expect((await post(inv, vA.token, { vendorRate: 48000, validFrom: dayPlus(60), validUntil: dayPlus(300) })).status).toBe(201);
    const p = await post(`${inv}/price`, ops, { negotiated: 48000 });
    expect(p.body.data.versions[1]).toMatchObject({ changePct: 29.7, bigChange: true }); // 37,000 → 48,000, above rate.change_guard_pct (25)
    expect((await post(`${inv}/decision`, admin, { decision: "approve" })).status).toBe(200);
    expect((await view(inv, ops)).versions.map((v) => v.state)).toEqual(["current", "scheduled"]);

    await MediaRate.updateOne({ _id: inv }, { $set: { "versions.1.validFrom": today } });
    const now = await view(inv, ops);
    expect(now.currentVersion).toBe(2);
    expect(now.versions.map((v) => [v.state, v.clientRate])).toEqual([["superseded", 37000], ["current", 48000]]);
    // The listing itself is untouched (VBCC is not re-shaped); its price followed version 1 when that was approved.
    expect(await Inventory.findById(inv).lean()).toMatchObject({ rate: 40000, status: "approved", indicativePrice: 37000 });
    // The marketplace price follows once the new rate has started.
    expect(await runMediaRateSync()).toEqual({ processedCount: 1 });
    expect(await Inventory.findById(inv).lean()).toMatchObject({ rate: 40000, indicativePrice: 48000 });
    expect(await runMediaRateSync()).toEqual({ processedCount: 0 });
  });

  it("a rejected version keeps its reason and changes nothing in use", async () => {
    await post(inv, vA.token, { vendorRate: 90000, validFrom: today, validUntil: until });
    await post(`${inv}/price`, ops, { negotiated: 90000 });
    expect((await post(`${inv}/decision`, admin, { decision: "reject", reason: "Too high for this road" })).status).toBe(200);
    const v = await view(inv, vA.token);
    expect(v.currentVersion).toBe(2);
    expect(v.versions[2]).toMatchObject({ state: "rejected", reason: "Too high for this road" });
  });

  it("OOHRENA can start from the listing's own rate, within the date the vendor gave", async () => {
    expect((await post(inv2, ops, { vendorRate: 1, validFrom: today, validUntil: until })).status).toBe(400); // can't type an amount for the vendor
    await Inventory.updateOne({ _id: inv2 }, { $set: { rateValidUntil: dayPlus(20) } });
    expect((await post(inv2, ops, { validFrom: today, validUntil: until })).status).toBe(400);
    const s = await post(inv2, ops, { validFrom: today, validUntil: dayPlus(20) });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    expect(s.body.data.versions[0]).toMatchObject({ vendorRate: 40000, offers: [{ side: "vendor", amount: 40000, note: "Rate on the listing" }] });
  });

  it("an ended rate is expired, not usable, and nothing older comes back; lists filter and count by state", async () => {
    await post(`${inv2}/price`, ops, { negotiated: 40000 });
    await post(`${inv2}/decision`, admin, { decision: "approve" });
    expect((await list(ops, "?state=expiring")).items.map((i) => i.inventoryId)).toEqual([inv2]); // ends in 20 days, reminder 30
    await MediaRate.updateOne({ _id: inv }, { $set: { "versions.1.validFrom": dayPlus(-30), "versions.1.validUntil": dayPlus(-2) } });
    const v = await view(inv, ops);
    expect(v.currentVersion).toBeNull();
    expect(v.versions.map((x) => x.state)).toEqual(["superseded", "expired", "rejected"]);
    expect((await list(ops, "?state=expired")).items.map((i) => i.inventoryId)).toEqual([inv]);
    expect((await list(ops)).counts).toMatchObject({ current: 1, expiring: 1, expired: 1, none: 0 });
    expect((await list(ops, "?q=INV-HRD")).total).toBe(2);
    expect((await list(vB.token)).total).toBe(0);
    expect((await request(app).get(`${R}?state=wrong`).set(bearer(ops))).status).toBe(400);
  });

  it("a rate whose dates passed, or whose pricing unit changed, can't be approved", async () => {
    await post(inv, vA.token, { vendorRate: 41000, validFrom: today, validUntil: until });
    await post(`${inv}/price`, ops, { negotiated: 41000 });
    await Inventory.updateOne({ _id: inv }, { $set: { pricingUnit: "per_day" } });
    expect((await post(`${inv}/decision`, admin, { decision: "approve" })).status).toBe(409);
    await Inventory.updateOne({ _id: inv }, { $set: { pricingUnit: "per_month" } });
    await MediaRate.updateOne({ _id: inv }, { $set: { "versions.3.validUntil": dayPlus(-2) } });
    expect((await post(`${inv}/decision`, admin, { decision: "approve" })).status).toBe(409);
    expect((await post(`${inv}/decision`, admin, { decision: "reject", reason: "Dates passed" })).status).toBe(200);
  });
});
