import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { bearer, createStaff, ORIGIN, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

describe("Location Master API (State -> District -> City)", () => {
  const { app, cfg } = testApp();
  let adminToken = "";
  let clientToken = "";

  beforeAll(async () => {
    await startTestDb();
    adminToken = (await createStaff(app, cfg, "admin")).token;
    clientToken = (await registerClient(app)).token;
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it("serves built-in India location master publicly", async () => {
    const res = await request(app).get("/api/v1/geo/locations");
    expect(res.status).toBe(200);
    expect(res.body.data.states.length).toBeGreaterThanOrEqual(36);
    const orai = res.body.data.entries.find(
      (e: { stateCode: string; district: string; city: string }) =>
        e.stateCode === "UP" && e.district === "Jalaun" && e.city === "Orai",
    );
    expect(orai).toBeTruthy();
  });

  it("lets Admin create and toggle custom location entries while blocking duplicates and non-admins", async () => {
    // Non-admin blocked (403)
    const unauth = await request(app)
      .post("/api/v1/admin/locations")
      .set(bearer(clientToken))
      .set("Origin", ORIGIN)
      .send({ stateCode: "MP", district: "Gwalior", city: "Badagaon" });
    expect(unauth.status).toBe(403);

    // Built-in duplicate blocked (409)
    const builtinDup = await request(app)
      .post("/api/v1/admin/locations")
      .set(bearer(adminToken))
      .set("Origin", ORIGIN)
      .send({ stateCode: "MP", district: "Gwalior", city: "Gwalior" });
    expect(builtinDup.status).toBe(409);

    // Create custom entry
    const created = await request(app)
      .post("/api/v1/admin/locations")
      .set(bearer(adminToken))
      .set("Origin", ORIGIN)
      .send({ stateCode: "MP", district: "Gwalior", city: "Badagaon" });
    expect(created.status).toBe(201);
    const locId = created.body.data.locationId as string;
    expect(locId).toMatch(/^LOC-/);

    // Appears in public locations
    const pub1 = await request(app).get("/api/v1/geo/locations");
    expect(pub1.body.data.entries.some((e: { city: string }) => e.city === "Badagaon")).toBe(true);

    // Deactivate custom entry
    const toggled = await request(app)
      .patch(`/api/v1/admin/locations/${locId}`)
      .set(bearer(adminToken))
      .set("Origin", ORIGIN)
      .send({ active: false });
    expect(toggled.status).toBe(200);
    expect(toggled.body.data.active).toBe(false);

    // Inactive custom entry hidden from public dropdowns, still visible in admin list
    const pub2 = await request(app).get("/api/v1/geo/locations");
    expect(pub2.body.data.entries.some((e: { city: string }) => e.city === "Badagaon")).toBe(false);

    const adminList = await request(app)
      .get("/api/v1/admin/locations")
      .set(bearer(adminToken));
    expect(adminList.status).toBe(200);
    expect(
      adminList.body.data.some((e: { locationId?: string; active: boolean }) => e.locationId === locId && !e.active),
    ).toBe(true);

    // Audit logged
    const logs = await AuditLog.find({ entity: "location_master", entityId: locId }).lean();
    expect(logs.length).toBe(2);
  });
});
