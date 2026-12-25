import { buildLocationEntries } from "@oohrena/shared";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { AuditLog } from "../src/models/audit-log.js";
import { bearer, createStaff, ORIGIN, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { GWALIOR, limitedStaff } from "./two-cities.js";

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
    // The website reads only the added rows and puts them on its built-in list: the same result, a few bytes instead of 230 KB.
    const added = await request(app).get("/api/v1/geo/locations/added");
    expect(added.body.data).toEqual([expect.objectContaining({ locationId: locId, stateCode: "MP", city: "Badagaon", active: false })]);
    expect(buildLocationEntries(added.body.data).filter((e) => e.active)).toEqual(pub2.body.data.entries);

    // Staff limited to a city fill the same forms: they get the list too, and nothing is logged as refused.
    const manager = await limitedStaff(app, cfg, "city_manager", [await cityRowFor(GWALIOR)]);
    const seen = await request(app).get("/api/v1/geo/locations/added").set(bearer(manager.token));
    expect(seen.body.data).toEqual(added.body.data);
    expect(await AuditLog.countDocuments({ action: "access.city_denied" })).toBe(0);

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

  it("adds Zone and Area levels: Orai sits in Bundelkhand, and an area can be added under a built-in city", async () => {
    const pub = await request(app).get("/api/v1/geo/locations");
    const orai = pub.body.data.entries.find((e: { district: string; city: string; area?: string }) => e.district === "Jalaun" && e.city === "Orai" && !e.area);
    expect(orai.zone).toBe("Bundelkhand");

    const area = await request(app).post("/api/v1/admin/locations").set(bearer(adminToken)).set("Origin", ORIGIN)
      .send({ stateCode: "UP", district: "Jalaun", city: "Orai", area: "Station Road" });
    expect(area.status).toBe(201);
    expect(area.body.data).toMatchObject({ zone: "Bundelkhand", city: "Orai", area: "Station Road" });

    const dup = await request(app).post("/api/v1/admin/locations").set(bearer(adminToken)).set("Origin", ORIGIN)
      .send({ stateCode: "UP", district: "Jalaun", city: "Orai", area: " station road " });
    expect(dup.status).toBe(409);

    const custom = await request(app).post("/api/v1/admin/locations").set(bearer(adminToken)).set("Origin", ORIGIN)
      .send({ stateCode: "UP", zone: "Pilot", district: "Jalaun", city: "Kuthaund" });
    expect(custom.status).toBe(201);
    expect(custom.body.data.zone).toBe("Pilot");

    const unknown = await request(app).post("/api/v1/admin/locations").set(bearer(adminToken)).set("Origin", ORIGIN)
      .send({ stateCode: "UP", district: "Jalaun", city: "Orai", region: "x" });
    expect(unknown.status).toBe(400);

    const pub2 = await request(app).get("/api/v1/geo/locations");
    const areas = pub2.body.data.entries.filter((e: { city: string; area?: string }) => e.city === "Orai" && e.area);
    expect(areas.map((e: { area: string }) => e.area)).toEqual(["Station Road"]);
    const log = await AuditLog.findOne({ action: "location.create", entityId: area.body.data.locationId }).lean();
    expect(log?.after).toMatchObject({ zone: "Bundelkhand", area: "Station Road" });
  });
});
