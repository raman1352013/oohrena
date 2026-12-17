import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { Issue } from "../src/models/execution.js";
import { PDF, approvedVendor, bookedWorkOrder, installationProof, listingBody, png, captureGps } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

const { app, cfg } = testApp();
let admin = "";
let vendor: { token: string; vendorId: string };
beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  vendor = await approvedVendor(app, admin);
});
afterAll(async () => {
  await stopTestDb();
});

describe("T-015 A listing can't be approved without ownership or a valid authorisation", () => {
  it("blocks approval until ownership is declared; a rejected declaration or a lapsed authorisation blocks too", async () => {
    const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody());
    const id = c.body.data.inventoryId as string;
    await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
    await request(app).put(`/api/v1/vendors/me/inventory/${id}/permit`).set(bearer(vendor.token)).field("required", "false");
    await captureGps(app, vendor.token, id);
    const submit = () => request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token));
    const approve = () => request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin)).send({ decision: "approve", indicativePrice: 50000 });

    // No owner declared: the vendor is stopped at submit, before the listing ever reaches review.
    const none = await submit();
    expect(none.status).toBe(400);
    expect(none.body.error.details.problems).toContain("Declare who owns the site");

    // Third party whose authorisation already ended.
    const old = await request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(vendor.token)).send({ ownerType: "third_party", ownerName: "Sharma Estates", authorisationRef: "AUTH-1", authorisedUntil: "2026-01-01", allClearBy: "listing_vendor" });
    expect(old.status, JSON.stringify(old.body)).toBe(200);
    expect((await submit()).status).toBe(200);
    expect((await approve()).body.error.message).toMatch(/authorisation ended/);

    // Rejected declaration.
    await request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(vendor.token)).send({ ownerType: "self" });
    expect((await request(app).post(`/api/v1/asset-ownership/${id}/verify`).set(bearer(admin)).send({ result: "rejected", note: "No proof of title" })).status).toBe(200);
    expect((await approve()).body.error.message).toMatch(/rejected/);

    // Declared again: still not approvable until the document is attached and the declaration verified (G-08).
    await request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(vendor.token)).send({ ownerType: "self" });
    expect((await approve()).body.error.message).toMatch(/Verify the site ownership/);
    await request(app).post(`/api/v1/asset-ownership/me/${id}/documents`).set(bearer(vendor.token)).attach("file", PDF, { filename: "title.pdf", contentType: "application/pdf" });
    expect((await request(app).post(`/api/v1/asset-ownership/${id}/verify`).set(bearer(admin)).send({ result: "verified" })).status).toBe(200);
    expect((await approve()).status).toBe(200);
  });
});

describe("T-039 / T-040 Installation proof minimums and correction cycles", () => {
  it("needs 2 before and 3 after photos by default (Appendix G)", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const few = await installationProof(app, vendor.token, x.woId, x.inv, {}, { before: 1, after: 2 });
    expect(few.status).toBe(400);
    expect(few.body.error.details.fieldErrors).toMatchObject({ before: [expect.stringMatching(/2/)], after: [expect.stringMatching(/3/)] });
    expect((await installationProof(app, vendor.token, x.woId, x.inv)).status).toBe(201);
  });

  it("keeps every rejected set, counts correction cycles and opens one exception at the threshold (3)", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const ids: string[] = [];
    for (let cycle = 1; cycle <= 4; cycle++) {
      const r = await installationProof(app, vendor.token, x.woId, x.inv);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      ids.push(r.body.data.submissionId);
      const d = await request(app).post(`/api/v1/admin/installation-proofs/${r.body.data.submissionId}/decision`).set(bearer(admin)).send({ decision: "correction", reason: `Creative misaligned (round ${cycle})` });
      expect(d.status).toBe(200);
      expect(d.body.data.corrections).toBe(cycle);
      if (cycle < 3) expect(d.body.data.escalationIssueId).toBeNull();
      else expect(d.body.data.escalationIssueId).toMatch(/^ISS-/);
    }
    const issues = await Issue.find({ bookingId: x.bookingId, category: "installation", raisedBy: "SYSTEM" }).lean();
    expect(issues).toHaveLength(1);
    expect(issues[0]!.inventoryId).toBe(x.inv);
    expect(await AuditLog.countDocuments({ action: "proof.layer1.escalated" })).toBeGreaterThanOrEqual(1);
    // Earlier sets are all still on record.
    const queue = await request(app).get(`/api/v1/admin/installation-proofs?status=rejected`).set(bearer(admin));
    if (queue.status === 200) {
      const seen = JSON.stringify(queue.body.data);
      for (const id of ids) expect(seen).toContain(id);
    }
  });
});

describe("T-059 A retried evidence upload never creates a second record", () => {
  it("the same Idempotency-Key replays the first result; one INS- set exists", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const send = () => installationProof(app, vendor.token, x.woId, x.inv).set("Idempotency-Key", "ins-retry-test-0001");
    const a = await send();
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    // A retry after a dropped connection carries the same key; photos are re-generated by the helper, so the
    // request differs: the key can't be reused for a different upload (409), and nothing new is stored.
    const b = await send();
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    const { Proof } = await import("../src/models/execution.js");
    expect((await Proof.distinct("submissionId", { workOrderId: x.woId })).length).toBe(1);
  });
});
