import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Inventory } from "../src/models/inventory.js";
import { approvedVendor, liveListing } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp, clientPayload } from "./helpers.js";

/** P2 items from the live app test report of 14 Dec 2026. */
const { app, cfg } = testApp();
let admin = "";
beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
});
afterAll(async () => {
  await stopTestDb();
});

describe("City filter lists only cities that have public sites", () => {
  it("returns each city with a live verified listing once, with a count", async () => {
    const v = await approvedVendor(app, admin);
    await liveListing(app, v.token, admin);
    await liveListing(app, v.token, admin);
    const r = await request(app).get("/api/v1/inventory/cities");
    expect(r.status).toBe(200);
    const rows = r.body.data as { city: string; count: number }[];
    expect(rows.find((x) => x.city === "Gwalior")?.count).toBe(2);
    expect(rows.some((x) => x.city === "Nowhere Town")).toBe(false);
  });

  it("live test 17 Dec (P3): one spelling per city, and only cities in the location master", async () => {
    const { LocationMaster } = await import("../src/models/location-master.js");
    await LocationMaster.create({ _id: "LOC-990001", locationId: "LOC-990001", stateCode: "MP", district: "Gwalior", districtKey: "gwalior", city: "Gwalior", cityKey: "gwalior", createdBy: "test" });
    const v = await approvedVendor(app, admin);
    await liveListing(app, v.token, admin, { city: "gwalior" });
    // Approved before a listing needed a city from the master (20 Dec): the old text must still stay out of the list.
    const old = await liveListing(app, v.token, admin, { city: "Morena" });
    await Inventory.updateOne({ _id: old }, { $set: { city: "Kuala Lumpur", cityId: null } });
    const rows = (await request(app).get("/api/v1/inventory/cities")).body.data as { city: string; count: number }[];
    expect(rows.filter((x) => x.city.toLowerCase() === "gwalior")).toEqual([{ city: "Gwalior", count: 3 }]);
    expect(rows.some((x) => /kuala/i.test(x.city))).toBe(false);
  });

  it("24 Dec: an Admin's own location entry doesn't hide the built-in cities (the live list was empty)", async () => {
    const { LocationMaster } = await import("../src/models/location-master.js");
    await LocationMaster.create({ _id: "LOC-990002", locationId: "LOC-990002", stateCode: "UP", district: "Jalaun", districtKey: "jalaun", city: "Kalpi Test Town", cityKey: "kalpi test town", createdBy: "test" });
    const v = await approvedVendor(app, admin);
    await liveListing(app, v.token, admin, { city: "Morena" }); // built-in MP city, no custom entry
    const rows = (await request(app).get("/api/v1/inventory/cities")).body.data as { city: string; count: number }[];
    expect(rows.find((x) => x.city === "Morena")?.count).toBeGreaterThanOrEqual(1);
  });
});

describe("Names can't carry markup", () => {
  it("refuses a sign-up name with < or >", async () => {
    const r = await request(app)
      .post("/api/v1/auth/register")
      .set("x-auth-mode", "token")
      .send(clientPayload({ fullName: "<b>Bold</b>" }));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain("fullName");
  });
});

describe("Admin screens show user names", () => {
  it("looks up names for USR- IDs; admin only", async () => {
    const fin = await createStaff(app, cfg, "finance");
    const r = await request(app).get(`/api/v1/admin/users/names?ids=${fin.userId},USR-999999,junk`).set(bearer(admin));
    expect(r.status).toBe(200);
    expect(r.body.data[fin.userId].name).toBe("Test finance");
    expect(r.body.data["USR-999999"]).toBeUndefined();
    expect((await request(app).get(`/api/v1/admin/users/names?ids=${fin.userId}`).set(bearer(fin.token))).status).toBe(403);
  });
});
