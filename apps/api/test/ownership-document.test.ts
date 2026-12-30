import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { PDF, approvedVendor, captureGps, listingBody, png } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

const { app, cfg } = testApp();
let admin = "";
let verifier = "";
let ops = "";
let finance = "";
let vendor: { token: string; vendorId: string };
let other: { token: string; vendorId: string };
beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  verifier = (await createStaff(app, cfg, "verifier")).token;
  ops = (await createStaff(app, cfg, "ops")).token;
  finance = (await createStaff(app, cfg, "finance")).token;
  vendor = await approvedVendor(app, admin);
  other = await approvedVendor(app, admin);
});
afterAll(async () => {
  await stopTestDb();
});

async function draftWithEverythingButOwner() {
  const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody());
  const id = c.body.data.inventoryId as string;
  await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
  await request(app).put(`/api/v1/vendors/me/inventory/${id}/permit`).set(bearer(vendor.token)).field("required", "false");
  await captureGps(app, vendor.token, id);
  return id;
}
const attach = (id: string, token = vendor.token, file: Buffer = PDF, name = "owner.pdf", type = "application/pdf") =>
  request(app).post(`/api/v1/asset-ownership/me/${id}/documents`).set(bearer(token)).attach("file", file, { filename: name, contentType: type });
const verify = (id: string, body: Record<string, unknown>, token = admin) => request(app).post(`/api/v1/asset-ownership/${id}/verify`).set(bearer(token)).send(body);
const approve = (id: string) => request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin)).send({ decision: "approve", indicativePrice: 50000 });
const declareSelf = (id: string) => request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(vendor.token)).send({ ownerType: "self" });

describe("G-08 Ownership / authorisation document, verified before approval", () => {
  it("a document is needed to verify, and only a verified declaration lets the listing be approved", async () => {
    const id = await draftWithEverythingButOwner();
    // Attaching before declaring is refused.
    expect((await attach(id)).status).toBe(409);
    await declareSelf(id);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token))).status).toBe(200);

    // Declared without a document: can't be verified, the listing can't be approved.
    expect((await verify(id, { result: "verified" })).body.error.message).toMatch(/No ownership document/);
    const refused = await approve(id);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/Verify the site ownership/);
    // The error names the screen that solves it, and the review row shows where the check stands.
    expect(refused.body.error.details.fix).toEqual({ tab: "ownership", show: id, label: "Open Site Ownership" });
    const row = async () => (await request(app).get("/api/v1/admin/inventory?status=pending").set(bearer(admin))).body.data.items.find((x: { inventoryId: string }) => x.inventoryId === id).siteOwner;
    expect(await row()).toEqual({ status: "declared", documents: 0, authorisationEnded: false });

    // Missing file 400, wrong type 400, another vendor's listing 404, staff can't upload 403.
    expect((await request(app).post(`/api/v1/asset-ownership/me/${id}/documents`).set(bearer(vendor.token))).status).toBe(400);
    expect((await attach(id, vendor.token, Buffer.from("just text"), "x.txt", "text/plain")).status).toBe(400);
    expect((await attach(id, other.token)).status).toBe(404);
    expect((await attach(id, admin)).status).toBe(403);

    const up = await attach(id);
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    expect(up.body.data.documents).toHaveLength(1);
    expect(up.body.data.status).toBe("declared");
    const fileId = up.body.data.documents[0].fileId as string;

    // Who may open it: the owning vendor, Admin, Verifier, Ops (each staff view logged); not Finance or another vendor.
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(vendor.token))).status).toBe(200);
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(verifier))).status).toBe(200);
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(ops))).status).toBe(200);
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(finance))).status).toBe(404);
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(other.token))).status).toBe(404);
    expect(await AuditLog.countDocuments({ action: "asset_ownership.document.view", entityId: fileId })).toBeGreaterThanOrEqual(3);

    // Verifier verifies; the listing is approved.
    expect((await verify(id, { result: "verified" }, verifier)).status).toBe(200);
    expect(await row()).toEqual({ status: "verified", documents: 1, authorisationEnded: false });
    const one = (token: string, listing = id) => request(app).get(`/api/v1/asset-ownership?inventoryId=${listing}`).set(bearer(token));
    expect((await one(ops)).body.data.map((o: { inventoryId: string }) => o.inventoryId)).toEqual([id]);
    expect((await one(ops, "INV-HRD-999999")).body.data).toEqual([]);
    expect((await one(finance)).status).toBe(403);
    expect((await one(other.token)).status).toBe(404);
    expect((await approve(id)).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "asset_ownership.document.add", entityId: id })).toBe(1);
  });

  it("a new document re-opens a verified declaration; a different owner clears the old documents", async () => {
    const id = await draftWithEverythingButOwner();
    await declareSelf(id);
    await attach(id);
    expect((await verify(id, { result: "verified" })).status).toBe(200);

    // The same declaration saved again keeps its documents (and goes back to declared, as before).
    const same = await declareSelf(id);
    expect(same.body.data.documents).toHaveLength(1);
    expect((await verify(id, { result: "verified" })).status).toBe(200);

    // Another document after verification sends it back for a fresh check.
    const more = await attach(id);
    expect(more.body.data.status).toBe("declared");
    expect(more.body.data.documents).toHaveLength(2);

    // A different owner: the old documents no longer prove it.
    const changed = await request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(vendor.token)).send({
      ownerType: "third_party", ownerName: "Verma Estates", authorisationRef: "NOC-77", authorisedUntil: "2030-12-31", allClearBy: "listing_vendor",
    });
    expect(changed.body.data.documents).toHaveLength(0);
    expect((await verify(id, { result: "verified" })).status).toBe(409);
    // Rejecting still works without a document, with a reason.
    expect((await verify(id, { result: "rejected", note: "No NOC from the owner" })).status).toBe(200);
  });
});
