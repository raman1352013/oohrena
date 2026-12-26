import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { approvedMediaRate, approvedVendor, dayPlus, liveListing } from "./fixtures.js";
import { Inventory } from "../src/models/inventory.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** D45 (owner, 24 Dec 2026): an approved listing without a media rate in use shows "Price on request" and still takes inquiries. */
const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-d45-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin = "";
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  vendor = await approvedVendor(app, admin);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const searchIds = async (qs: string) =>
  ((await request(app).get(`/api/v1/inventory/search?${qs}`)).body.data.items as { inventoryId: string }[]).map((x) => x.inventoryId);

describe("D45 price on request", () => {
  it("shows no price without a rate in use, still takes an inquiry, and shows the price once a rate is approved", async () => {
    const id = await liveListing(app, vendor.token, admin, {}, 48000, false);

    const pub = (await request(app).get(`/api/v1/inventory/${id}`)).body.data;
    expect(pub).toMatchObject({ verified: true, bookable: true, priceOnRequest: true, indicativePrice: null });
    expect(await searchIds("pageSize=100")).toContain(id);
    // No price to compare: a price filter leaves it out.
    expect(await searchIds("maxPrice=1000000&pageSize=100")).not.toContain(id);
    const list = (await request(app).get("/api/v1/inventory?maxPrice=1000000&pageSize=100")).body.data.items as { inventoryId: string }[];
    expect(list.map((x) => x.inventoryId)).not.toContain(id);

    // The client can still ask; the quote waits for a rate (existing rule).
    const client = await registerClient(app);
    const lead = await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [id], from: dayPlus(10), to: dayPlus(39), requirement: "D45 inquiry on a price-on-request site" });
    expect(lead.status, JSON.stringify(lead.body)).toBe(201);

    // Admin → Media Rates lists it under "Needs a rate"; the vendor sees why the marketplace shows no price.
    const needs = (await request(app).get("/api/v1/media-rates?state=needs_rate&pageSize=100").set(bearer(admin))).body.data;
    expect(needs.items.map((x: { inventoryId: string }) => x.inventoryId)).toContain(id);
    expect(needs.counts.needs_rate).toBeGreaterThanOrEqual(1);
    const own = (await request(app).get("/api/v1/vendors/me/inventory?pageSize=100").set(bearer(vendor.token))).body.data.items as { inventoryId: string; priceOnRequest: boolean }[];
    expect(own.find((x) => x.inventoryId === id)?.priceOnRequest).toBe(true);

    await approvedMediaRate(id, 48000);
    expect((await request(app).get(`/api/v1/inventory/${id}`)).body.data).toMatchObject({ priceOnRequest: false, indicativePrice: 48000, bookable: true });
    expect(await searchIds("maxPrice=1000000&pageSize=100")).toContain(id);
    const after = (await request(app).get("/api/v1/media-rates?state=needs_rate&pageSize=100").set(bearer(admin))).body.data;
    expect(after.items.map((x: { inventoryId: string }) => x.inventoryId)).not.toContain(id);
    const own2 = (await request(app).get("/api/v1/vendors/me/inventory?pageSize=100").set(bearer(vendor.token))).body.data.items as { inventoryId: string; priceOnRequest: boolean }[];
    expect(own2.find((x) => x.inventoryId === id)?.priceOnRequest).toBe(false);
  });

  it("the approved media rate is the client price, whatever was sent with a later approval; the admin list says what clients see (UAT U8)", async () => {
    const id = await liveListing(app, vendor.token, admin, {}, 45000, false);
    const row = async () => ((await request(app).get(`/api/v1/admin/inventory?vendorId=${vendor.vendorId}&pageSize=100`).set(bearer(admin))).body.data.items as { inventoryId: string }[]).find((x) => x.inventoryId === id);
    expect(await row()).toMatchObject({ priceOnRequest: true });
    await approvedMediaRate(id, 40000);
    expect(await row()).toMatchObject({ priceOnRequest: false });

    // Back in review (the vendor changed something important), then approved again with another number.
    await Inventory.updateOne({ _id: id }, { $set: { status: "pending" } });
    const again = await request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin)).send({ decision: "approve", indicativePrice: 99000 });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect((await request(app).get(`/api/v1/inventory/${id}`)).body.data).toMatchObject({ priceOnRequest: false, indicativePrice: 40000 });

    // UAT U1: who changed it, by name, for a Verifier who can't read the user list.
    const verifier = await createStaff(app, cfg, "verifier");
    const history = (await request(app).get(`/api/v1/admin/inventory/${id}/history`).set(bearer(verifier.token))).body.data as { field: string; changedByName: string | null }[];
    expect(history.find((h) => h.field === "status")?.changedByName).toBe("Test admin");
  });

  it("a vendor sees only their own listings under Needs a rate; a client can't read the list", async () => {
    const other = await approvedVendor(app, admin);
    const id = await liveListing(app, other.token, admin, {}, 30000, false);
    const mine = (await request(app).get("/api/v1/media-rates?state=needs_rate&pageSize=100").set(bearer(vendor.token))).body.data;
    expect(mine.items.map((x: { inventoryId: string }) => x.inventoryId)).not.toContain(id);
    const client = await registerClient(app);
    expect((await request(app).get("/api/v1/media-rates?state=needs_rate").set(bearer(client.token))).status).toBe(403);
    expect((await request(app).get("/api/v1/media-rates?state=not_a_filter").set(bearer(admin))).status).toBe(400);
  });
});
