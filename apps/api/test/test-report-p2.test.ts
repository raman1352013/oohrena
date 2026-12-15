import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
