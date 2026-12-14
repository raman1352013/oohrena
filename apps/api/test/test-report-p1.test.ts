import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bearer, createStaff, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";

/** P1 items from the live app test report of 14 Dec 2026. */
const { app, cfg } = testApp();
let admin = "";
beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
});
afterAll(async () => {
  await stopTestDb();
});

async function vendor(o: Record<string, unknown>) {
  const r = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload(o));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.data as { vendorId: string; token: string };
}

describe("Admin vendor list flags likely duplicate vendors", () => {
  it("flags the same owner name, and reports a missing PAN", async () => {
    const a = await vendor({ fullName: "Harish Duplicate", legalName: "hhh media" });
    const b = await vendor({ fullName: "harish duplicate ", legalName: "hhh outdoor" });
    const c = await vendor({ fullName: "Someone Else Unique" });
    const list = async () =>
      (await request(app).get("/api/v1/admin/vendors?pageSize=100").set(bearer(admin))).body.data.items as { vendorId: string; duplicateFlags: string[]; hasPan: boolean }[];
    const rows = await list();
    expect(rows.find((r) => r.vendorId === a.vendorId)?.duplicateFlags).toEqual([`Same owner name as ${b.vendorId}`]);
    expect(rows.find((r) => r.vendorId === c.vendorId)?.duplicateFlags).toEqual([]);
    expect(rows.find((r) => r.vendorId === c.vendorId)?.hasPan).toBe(false);

    // Vendors can't read the list.
    expect((await request(app).get("/api/v1/admin/vendors").set(bearer(a.token))).status).toBe(403);
  });
});
