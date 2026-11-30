import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { dayMs, toDay, todayIST } from "@oohrena/shared";
import { AvailabilityBlock } from "../src/models/availability.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, listingBody, liveListing } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-sum-"));
const { app } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string };

beforeAll(async () => {
  await startTestDb();
  const { cfg } = testApp();
  admin = await createStaff(app, cfg, "admin");
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const block = (inventoryId: string, vendorId: string, status: string, fromOffset: number, toOffset: number) =>
  AvailabilityBlock.create({
    inventoryId, vendorId, kind: status === "booked" ? "booking" : "hold", status, qty: 1, source: "admin", createdBy: "test",
    from: new Date(toDay(todayIST()) + fromOffset * dayMs), to: new Date(toDay(todayIST()) + toOffset * dayMs),
  } as never);

describe("Admin inventory dashboard summary", () => {
  it("counts listings by status, category and city; booked/held/available for today; DEMO kept apart", async () => {
    const v = await approvedVendor(app, admin.token);
    const a = await liveListing(app, v.token, admin.token, { city: "Gwalior" });
    const b = await liveListing(app, v.token, admin.token, { city: "Gwalior" });
    const c = await liveListing(app, v.token, admin.token, { city: "Bhopal", category: "unipole", attributes: { widthFt: 20, heightFt: 10 } });
    const d = await liveListing(app, v.token, admin.token, { city: "Indore" });
    const demo = await liveListing(app, v.token, admin.token, { city: "Indore" });
    expect((await request(app).patch(`/api/v1/admin/inventory/${demo}/data-type`).set(bearer(admin.token)).send({ dataType: "DEMO", reason: "Sample record" })).status).toBe(200);
    // One draft listing
    expect((await request(app).post("/api/v1/vendors/me/inventory").set(bearer(v.token)).send(listingBody())).status).toBe(201);

    await block(a, v.vendorId, "booked", -2, 10); // booked today
    await block(b, v.vendorId, "held", 0, 3); // held today
    await block(c, v.vendorId, "booked", 5, 20); // booked later (day 5 onwards)
    await block(d, v.vendorId, "released", -1, 10); // no longer uses capacity
    await block(demo, v.vendorId, "booked", 0, 5); // DEMO never counts as live

    const r = await request(app).get("/api/v1/admin/inventory/summary").set(bearer(admin.token));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const s = r.body.data;
    expect(s.total).toBe(6);
    expect(s.status.approved).toBe(5);
    expect(s.status.draft).toBe(1);
    expect(s.demo).toBe(1);
    expect(s.live).toBe(4);
    expect(s.bookedToday).toBe(1);
    expect(s.heldToday).toBe(1);
    expect(s.availableToday).toBe(2);
    expect(s.byCity).toEqual([{ city: "Gwalior", count: 2 }, { city: "Bhopal", count: 1 }, { city: "Indore", count: 1 }]);
    expect(s.byCategory.find((x: { category: string }) => x.category === "hoarding").count).toBe(3);
    expect(s.byCategory.find((x: { category: string }) => x.category === "unipole").count).toBe(1);
    expect(s.days).toHaveLength(14);
    expect(s.days[0]).toEqual({ date: todayIST(), booked: 1 });
    expect(s.days[5].booked).toBe(2);
  });

  it("is staff-only: clients and vendors get 403", async () => {
    const client = await registerClient(app);
    expect((await request(app).get("/api/v1/admin/inventory/summary").set(bearer(client.token))).status).toBe(403);
    const v = await approvedVendor(app, admin.token);
    expect((await request(app).get("/api/v1/admin/inventory/summary").set(bearer(v.token))).status).toBe(403);
  });
});
