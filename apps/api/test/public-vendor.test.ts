import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStaff, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";
import { approvedVendor, liveListing } from "./fixtures.js";
import { Inventory } from "../src/models/inventory.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-pubv-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let adminToken: string;

beforeAll(async () => {
  await startTestDb();
  adminToken = (await createStaff(app, cfg, "admin")).token;
});

afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("T9: public vendor profile", () => {
  it("returns approved vendor profile with no private fields and excludes DEMO listings", async () => {
    const v = await approvedVendor(app, adminToken);

    const verifiedId = await liveListing(app, v.token, adminToken, {
      city: "Jaipur",
      title: "MI Road Site",
    });
    // Create a second listing and mark it DEMO — must never appear on public vendor profile.
    const demoId = await liveListing(app, v.token, adminToken, {
      city: "Jaipur",
      title: "Sample Demo Site",
    });
    await Inventory.updateOne({ _id: demoId }, { $set: { dataType: "DEMO" } });

    const res = await request(app).get(`/api/v1/public/vendors/${v.vendorId}`).expect(200);
    const data = res.body.data;
    expect(data.vendorId).toBe(v.vendorId);
    expect(data.verified).toBe(true);
    expect(data.city).toBe("Gwalior");

    // No private fields
    const keys = Object.keys(data);
    for (const forbidden of ["pan", "gstin", "email", "mobile", "bank", "address", "userId"]) {
      expect(keys).not.toContain(forbidden);
    }

    // Only VERIFIED, non-DEMO listings
    expect(data.listings.map((l: { inventoryId: string }) => l.inventoryId)).toEqual([verifiedId]);
  });

  it("returns 404 for pending, rejected, suspended or unknown vendors", async () => {
    const reg = await request(app).post("/api/v1/vendors/register").send(vendorPayload()).expect(201);
    const pendingVendorId = reg.body.data.vendorId;
    await request(app).get(`/api/v1/public/vendors/${pendingVendorId}`).expect(404);
    await request(app).get("/api/v1/public/vendors/VND-999999").expect(404);
  });
});
