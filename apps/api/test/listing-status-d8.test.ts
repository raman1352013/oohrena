import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AuditLog } from "../src/models/audit-log.js";
import { AssetPermit } from "../src/models/asset-permit.js";
import { InventoryHistory } from "../src/models/inventory.js";
import { runPermitExpiry } from "../src/services/permit.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { PDF, approvedVendor, dayPlus, declareSite, listingBody, liveListing, png } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-d8-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string; userId: string };
let vendor: { token: string; vendorId: string };
let other: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  vendor = await approvedVendor(app, admin.token);
  other = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

async function pending() {
  const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody());
  const id = c.body.data.inventoryId as string;
  await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
  await declareSite(app, vendor.token, id);
  expect((await submit(id)).status).toBe(200);
  return id;
}
const submit = (id: string, token = vendor.token) => request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(token));
const decide = (id: string, body: Record<string, unknown>) => request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin.token)).send(body);
const status = async (id: string) => (await request(app).get(`/api/v1/vendors/me/inventory/${id}`).set(bearer(vendor.token))).body.data.status as string;
const search = async (id: string) => ((await request(app).get(`/api/v1/inventory/search?q=${id}`)).body.data.items as { inventoryId: string }[]).some((x) => x.inventoryId === id);

describe("D8 Correction Requested (Master Blueprint §4.4, §5.2)", () => {
  it("Admin sends a pending listing back with a reason; vendor edits and resubmits; history + audit kept", async () => {
    const id = await pending();
    expect((await decide(id, { decision: "correction" })).status).toBe(400); // reason required
    const r = await decide(id, { decision: "correction", reason: "Night photo is missing" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.status).toBe("correction_requested");
    expect(r.body.data.statusReason).toBe("Night photo is missing");
    expect(await AuditLog.exists({ action: "inventory.correction", entityId: id })).toBeTruthy();

    // Not approvable while waiting on the vendor; a second correction is an invalid jump.
    expect((await decide(id, { decision: "approve", indicativePrice: 50000 })).status).toBe(409);
    expect((await decide(id, { decision: "correction", reason: "again" })).status).toBe(409);

    // Vendor can edit and add photos, then resubmit; another vendor can't.
    const e = await request(app).patch(`/api/v1/vendors/me/inventory/${id}`).set(bearer(vendor.token)).send({ landmark: "Opposite the bus stand" });
    expect(e.status, JSON.stringify(e.body)).toBe(200);
    expect(e.body.data.status).toBe("correction_requested");
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "n.png", contentType: "image/png" })).status).toBe(201);
    expect((await submit(id, other.token)).status).toBe(404);
    expect((await submit(id)).status).toBe(200);
    expect(await status(id)).toBe("pending");
    const h = await InventoryHistory.find({ inventoryId: id, field: "status" }).lean();
    expect(h.map((x) => `${x.old}>${x.new}`)).toEqual(expect.arrayContaining(["pending>correction_requested", "correction_requested>pending"]));
    // UAT-VF-04: the history keeps who decided and why.
    expect(h.find((x) => x.new === "correction_requested")).toMatchObject({ changedBy: expect.stringMatching(/^USR-/), reason: expect.stringMatching(/\w/) });
    expect((await decide(id, { decision: "approve", indicativePrice: 50000 })).status).toBe(200);
  });
});

describe("D8 Expired (permit lapsed)", () => {
  it("the permit job expires an approved listing, hides it, and the vendor resubmits after renewing", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    const put = (validTo: string) =>
      request(app).put(`/api/v1/vendors/me/inventory/${id}/permit`).set(bearer(vendor.token))
        .field("required", "true").field("permitNumber", `NN/${validTo}`).field("authority", "Nagar Palika Orai").field("validTo", validTo)
        .attach("file", PDF, { filename: "p.pdf", contentType: "application/pdf" });
    expect((await put(dayPlus(200))).status).toBe(200);
    expect(await search(id)).toBe(true);
    await AssetPermit.updateOne({ _id: id }, { $set: { validTo: dayPlus(-1) } });
    await runPermitExpiry();
    expect(await status(id)).toBe("expired");
    expect(await search(id)).toBe(false);
    expect(await AuditLog.exists({ action: "inventory.expired", entityId: id })).toBeTruthy();
    await runPermitExpiry(); // idempotent
    expect(await InventoryHistory.countDocuments({ inventoryId: id, field: "status", new: "expired", reason: /^Permit expired on / })).toBe(1);

    // Admin can't re-approve it directly; vendor must renew and resubmit.
    expect((await decide(id, { decision: "reinstate" })).status).toBe(409);
    const s1 = await submit(id);
    expect(s1.status).toBe(400);
    expect(s1.body.error.details.problems).toContain("Upload the renewed permit");
    expect((await put(dayPlus(365))).status).toBe(200);
    expect((await submit(id)).status).toBe(200);
    expect(await status(id)).toBe("pending");
    expect((await decide(id, { decision: "approve", indicativePrice: 50000 })).status).toBe(200);
    expect(await search(id)).toBe(true);
  });
});
