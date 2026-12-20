import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { approvedVendor, liveListing } from "./fixtures.js";
import { bearer, createStaff, overrideSettings, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Master MVP Blueprint A09 / TC39: city rollout status gates what each viewer sees. */
describe("City rollout (Inactive / Internal / Pilot / Public)", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let admin2 = "";
  let ops = "";
  let auditor = "";
  let client = "";
  let vendor: { token: string; vendorId: string };
  let oraiId = "";
  let jhansiId = "";
  let gwaliorId = "";
  let oraiCity = "";

  const ids = (body: { data: { items: { inventoryId: string }[] } }) => body.data.items.map((i) => i.inventoryId);

  beforeAll(async () => {
    await startTestDb();
    // This file is about who sees which city; the readiness review before opening is covered in city-link.test.ts.
    await overrideSettings({ "city.readiness_required": false });
    admin = (await createStaff(app, cfg, "admin")).token;
    admin2 = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    auditor = (await createStaff(app, cfg, "auditor")).token;
    client = (await registerClient(app)).token;
    vendor = await approvedVendor(app, admin);
    oraiId = await liveListing(app, vendor.token, admin, { city: "Orai", pin: "285001" });
    jhansiId = await liveListing(app, vendor.token, admin, { city: "Jhansi", pin: "284001" });
    gwaliorId = await liveListing(app, vendor.token, admin, { city: "Gwalior" });
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it("everything stays visible while city gating is off (default)", async () => {
    const res = await request(app).get("/api/v1/inventory/search");
    expect(res.status).toBe(200);
    expect(ids(res.body)).toEqual(expect.arrayContaining([oraiId, jhansiId, gwaliorId]));
  });

  it("only Admin / Ops manage cities; auditors read; clients get 403", async () => {
    const body = { stateCode: "UP", city: "Orai", status: "internal", reason: "Orai internal validation" };
    expect((await request(app).post("/api/v1/admin/cities").set(bearer(client)).send(body)).status).toBe(403);
    expect((await request(app).post("/api/v1/admin/cities").set(bearer(auditor)).send(body)).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/cities").set(bearer(client))).status).toBe(403);

    const noReason = await request(app).post("/api/v1/admin/cities").set(bearer(admin)).send({ stateCode: "UP", city: "Orai" });
    expect(noReason.status).toBe(400);

    const created = await request(app).post("/api/v1/admin/cities").set(bearer(admin)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data.cityId).toMatch(/^CTY-\d{6}$/);
    expect(created.body.data.status).toBe("internal");
    oraiCity = created.body.data.cityId;

    const dup = await request(app).post("/api/v1/admin/cities").set(bearer(ops)).send({ ...body, city: "orai" });
    expect(dup.status).toBe(409);

    const jh = await request(app).post("/api/v1/admin/cities").set(bearer(ops)).send({ stateCode: "UP", city: "Jhansi", status: "public", reason: "Jhansi gate passed" });
    expect(jh.status).toBe(201);

    const list = await request(app).get("/api/v1/admin/cities").set(bearer(auditor));
    expect(list.status).toBe(200);
    // Gwalior came from its listing: linked to the city master, and Inactive until someone sets it up.
    expect(list.body.data.map((c: { city: string; status: string; auto: boolean }) => [c.city, c.status, c.auto])).toEqual([["Gwalior", "inactive", true], ["Jhansi", "public", false], ["Orai", "internal", false]]);
  });

  it("turning gating on needs a second admin (maker-checker)", async () => {
    const propose = await request(app).put("/api/v1/admin/settings/marketplace.city_gating").set(bearer(admin)).send({ value: true, reason: "Start five-city pilot" });
    expect(propose.status).toBe(200);
    expect(propose.body.data.status).toBe("pending_approval");
    expect((await request(app).post("/api/v1/admin/settings/marketplace.city_gating/approve").set(bearer(admin)).send({ reason: "self" })).status).toBe(400);
    const ok = await request(app).post("/api/v1/admin/settings/marketplace.city_gating/approve").set(bearer(admin2)).send({ reason: "Founder approved pilot" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.value).toBe(true);
  });

  it("TC39: public sees Public only; staff also see Internal; a city nobody has opened is hidden", async () => {
    const anon = await request(app).get("/api/v1/inventory/search");
    expect(ids(anon.body)).toEqual([jhansiId]);

    const asClient = await request(app).get("/api/v1/inventory/search").set(bearer(client));
    expect(ids(asClient.body)).toEqual([jhansiId]);

    const asOps = await request(app).get("/api/v1/inventory/search").set(bearer(ops));
    expect(ids(asOps.body).sort()).toEqual([oraiId, jhansiId].sort());

    // Catalogue, detail, compare and the public vendor profile use the same gate.
    expect(ids((await request(app).get("/api/v1/inventory")).body)).toEqual([jhansiId]);
    expect((await request(app).get(`/api/v1/inventory/${oraiId}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/inventory/${gwaliorId}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/inventory/${jhansiId}`)).status).toBe(200);
    const profile = await request(app).get(`/api/v1/public/vendors/${vendor.vendorId}`);
    expect(profile.body.data.listings.map((l: { inventoryId: string }) => l.inventoryId)).toEqual([jhansiId]);
  });

  it("clients can't shortlist or enquire on a listing in a hidden city", async () => {
    expect((await request(app).post("/api/v1/shortlists").set(bearer(client)).send({ inventoryId: oraiId })).status).toBe(404);
    expect((await request(app).post("/api/v1/shortlists").set(bearer(client)).send({ inventoryId: jhansiId })).status).toBe(201);
  });

  it("Pilot cities are visible to signed-in clients but not to anonymous visitors", async () => {
    const res = await request(app).patch(`/api/v1/admin/cities/${oraiCity}/status`).set(bearer(admin)).send({ status: "pilot", reason: "Orai stage 1 gate passed" });
    expect(res.status).toBe(200);
    expect(res.body.data.history.map((h: { to: string }) => h.to)).toEqual(["inactive", "internal", "pilot"]);

    expect(ids((await request(app).get("/api/v1/inventory/search")).body)).toEqual([jhansiId]);
    expect(ids((await request(app).get("/api/v1/inventory/search").set(bearer(client))).body).sort()).toEqual([oraiId, jhansiId].sort());

    const logged = await AuditLog.findOne({ action: "city.status_change", entityId: oraiCity }).lean();
    expect(logged?.reason).toBe("Orai stage 1 gate passed");
  });

  it("status change needs a reason, rejects a no-op (409) and 404s an unknown city", async () => {
    expect((await request(app).patch(`/api/v1/admin/cities/${oraiCity}/status`).set(bearer(admin)).send({ status: "public" })).status).toBe(400);
    expect((await request(app).patch(`/api/v1/admin/cities/${oraiCity}/status`).set(bearer(admin)).send({ status: "pilot", reason: "again" })).status).toBe(409);
    expect((await request(app).patch("/api/v1/admin/cities/CTY-999999/status").set(bearer(admin)).send({ status: "public", reason: "nope" })).status).toBe(404);
    expect((await request(app).patch(`/api/v1/admin/cities/${oraiCity}/status`).set(bearer(client)).send({ status: "public", reason: "nope" })).status).toBe(403);
  });

  it("a city can be rolled back to Inactive without deleting anything", async () => {
    const res = await request(app).patch(`/api/v1/admin/cities/${oraiCity}/status`).set(bearer(ops)).send({ status: "inactive", reason: "Incident rollback" });
    expect(res.status).toBe(200);
    expect(ids((await request(app).get("/api/v1/inventory/search").set(bearer(ops))).body)).toEqual([jhansiId]);
    // The listing itself is untouched; the vendor still sees it.
    const own = await request(app).get(`/api/v1/vendors/me/inventory/${oraiId}`).set(bearer(vendor.token));
    expect(own.status).toBe(200);
    expect(own.body.data.status).toBe("approved");
  });
});
