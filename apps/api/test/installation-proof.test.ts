import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AuditLog } from "../src/models/audit-log.js";
import { Proof } from "../src/models/execution.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, bookedWorkOrder, installationProof, png, restOfSet } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-l1-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string };
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const A = () => bearer(admin.token);
const exec = (woId: string, token = vendor.token) => request(app).get(`/api/v1/work-orders/${woId}/execution`).set(bearer(token));
const decide = (id: string, body: Record<string, unknown>) => request(app).post(`/api/v1/admin/installation-proofs/${id}/decision`).set(A()).send(body);
const installSlot = async (woId: string) => (await exec(woId)).body.data.schedule.find((s: { type: string }) => s.type === "before");

describe("P-8 Layer 1 installation proof", () => {
  it("needs before and after photos and the installer's name; single-file upload is refused for the installation slot", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const noAfter = await installationProof(app, vendor.token, x.woId, x.inv, {}, { after: 0 });
    expect(noAfter.status).toBe(400);
    expect(noAfter.body.error.details.fieldErrors.after).toBeDefined();
    for (const few of [{ before: 1 }, { after: 2 }]) expect((await installationProof(app, vendor.token, x.woId, x.inv, {}, few)).status, JSON.stringify(few)).toBe(400);
    const noName = await restOfSet(request(app).post(`/api/v1/work-orders/${x.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", x.inv)
      .attach("before", png(Math.random()), { filename: "b.png", contentType: "image/png" }).attach("after", png(Math.random()), { filename: "a.png", contentType: "image/png" }));
    expect(noName.status).toBe(400);
    const single = await request(app).post(`/api/v1/work-orders/${x.woId}/proofs`).set(bearer(vendor.token)).field("inventoryId", x.inv)
      .attach("file", png(Math.random()), { filename: "p.png", contentType: "image/png" });
    expect(single.status).toBe(400);
    expect(await Proof.countDocuments({ workOrderId: x.woId })).toBe(0);
    expect((await installSlot(x.woId)).layer1Status).toBe("scheduled");
  });

  it("a submission is one INS- set of PRF- photos with phases; the slot goes under review and can't take a second set", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const r = await installationProof(app, vendor.token, x.woId, x.inv, { installerMobile: "+919876543210", quantityInstalled: 1, lat: 26.2, lng: 78.17 }, { before: 2, after: 3 });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data.submissionId).toMatch(/^INS-\d{4}-\d{6}$/);
    expect(r.body.data.proofIds).toHaveLength(5);
    const e = (await exec(x.woId)).body.data;
    const slot = e.schedule.find((s: { type: string }) => s.type === "before");
    expect(slot).toMatchObject({ status: "uploaded", layer1Status: "under_review", latestSubmissionId: r.body.data.submissionId });
    const phases = e.proofs.map((p: { phase: string }) => p.phase).sort();
    expect(phases).toEqual([...Array(3).fill("after_installation"), ...Array(2).fill("before_installation")]);
    expect(e.proofs[0]).toMatchObject({ installerName: "Ramesh Kumar", installerMobile: "+919876543210", quantityInstalled: 1 });
    expect((await installationProof(app, vendor.token, x.woId, x.inv)).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "proof.layer1.submit", entityId: r.body.data.submissionId })).toBe(1);
  });

  it("the same file can't be evidence for another site (409, logged), nor twice in one set (400)", async () => {
    const a = await bookedWorkOrder(app, admin.token, vendor);
    const b = await bookedWorkOrder(app, admin.token, vendor);
    const shared = png(Math.random());
    const first = await restOfSet(request(app).post(`/api/v1/work-orders/${a.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", a.inv).field("installerName", "Ramesh Kumar")
      .attach("before", png(Math.random()), { filename: "b.png", contentType: "image/png" }).attach("after", shared, { filename: "a.png", contentType: "image/png" }));
    expect(first.status).toBe(201);
    const reused = await restOfSet(request(app).post(`/api/v1/work-orders/${b.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", b.inv).field("installerName", "Ramesh Kumar")
      .attach("before", png(Math.random()), { filename: "b.png", contentType: "image/png" }).attach("after", shared, { filename: "a.png", contentType: "image/png" }));
    expect(reused.status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "proof.duplicate_rejected", entityId: b.woId })).toBe(1);
    const twice = png(Math.random());
    const dup = await restOfSet(request(app).post(`/api/v1/work-orders/${b.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", b.inv).field("installerName", "Ramesh Kumar")
      .attach("before", twice, { filename: "b.png", contentType: "image/png" }).attach("after", twice, { filename: "a.png", contentType: "image/png" }));
    expect(dup.status).toBe(400);
  });

  it("GPS is flagged when missing or far from the site; approving flagged proof needs a reason", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const far = await installationProof(app, vendor.token, x.woId, x.inv, { lat: 28.61, lng: 77.2 }); // Delhi, site is in Gwalior
    const e = (await exec(x.woId)).body.data;
    const codes = e.proofs[0].flags.map((f: { code: string }) => f.code);
    expect(codes).toContain("gps_mismatch");
    expect(e.proofs[0].gpsLabel).not.toMatch(/verified/i);
    expect((await decide(far.body.data.submissionId, { decision: "approve" })).status).toBe(400);

    const y = await bookedWorkOrder(app, admin.token, vendor);
    await installationProof(app, vendor.token, y.woId, y.inv);
    const ey = (await exec(y.woId)).body.data;
    expect(ey.proofs.every((p: { flags: { code: string }[] }) => p.flags.some((f) => f.code === "gps_missing"))).toBe(true);
  });

  it("admin queue groups a set; approve moves Layer 1 to approved and the set can't be decided again or photo by photo", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const r = await installationProof(app, vendor.token, x.woId, x.inv);
    const q = (await request(app).get("/api/v1/admin/installation-proofs").set(A())).body.data;
    const row = q.find((s: { submissionId: string }) => s.submissionId === r.body.data.submissionId);
    expect(row).toMatchObject({ workOrderId: x.woId, inventoryId: x.inv, title: expect.stringMatching(/^Fixture Hoarding/), installerName: "Ramesh Kumar", flagged: true });
    expect(row.proofs).toHaveLength(5);
    const single = (await request(app).get("/api/v1/admin/proofs").set(A())).body.data;
    expect(single.some((p: { submissionId: string | null }) => p.submissionId === r.body.data.submissionId)).toBe(false);
    expect((await request(app).post(`/api/v1/admin/proofs/${r.body.data.proofIds[0]}/decision`).set(A()).send({ decision: "verify" })).status).toBe(409);

    const ok = await decide(r.body.data.submissionId, { decision: "approve", reason: "Site matches listing photos" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data.status).toBe("approved");
    expect(await installSlot(x.woId)).toMatchObject({ status: "verified", layer1Status: "approved", approvedSubmissionId: r.body.data.submissionId });
    expect((await decide(r.body.data.submissionId, { decision: "approve", reason: "again" })).status).toBe(409);
    expect((await installationProof(app, vendor.token, x.woId, x.inv)).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "proof.layer1.approve", entityId: r.body.data.submissionId })).toBe(1);
  });

  it("correction needs a reason; the vendor resubmits a new set that keeps the earlier one", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const keep = png(Math.random());
    const first = await restOfSet(request(app).post(`/api/v1/work-orders/${x.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", x.inv).field("installerName", "Ramesh Kumar")
      .attach("before", keep, { filename: "b.png", contentType: "image/png" }).attach("after", png(Math.random()), { filename: "a.png", contentType: "image/png" }));
    const id = first.body.data.submissionId as string;
    expect((await decide(id, { decision: "correction" })).status).toBe(400);
    const c = await decide(id, { decision: "correction", reason: "After photo doesn't show the full creative" });
    expect(c.body.data.status).toBe("correction_required");
    expect((await installSlot(x.woId)).layer1Status).toBe("correction_required");

    // A good before photo may be re-used in the correction of the same slot.
    const again = await restOfSet(request(app).post(`/api/v1/work-orders/${x.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", x.inv).field("installerName", "Ramesh Kumar")
      .attach("before", keep, { filename: "b.png", contentType: "image/png" }).attach("after", png(Math.random()), { filename: "a2.png", contentType: "image/png" }));
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    expect(again.body.data.submissionId).not.toBe(id);
    expect(await Proof.countDocuments({ submissionId: id, status: "rejected" })).toBe(5);
    expect(await AuditLog.countDocuments({ action: "proof.layer1.resubmit", entityId: again.body.data.submissionId })).toBe(1);
    const e = (await exec(x.woId)).body.data;
    expect(e.proofs.find((p: { submissionId: string }) => p.submissionId === id).rejectReason).toMatch(/full creative/);
  });

  it("permissions: other vendor gets 404, client and other roles 403, unknown set 404", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const other = await approvedVendor(app, admin.token);
    expect((await installationProof(app, other.token, x.woId, x.inv)).status).toBe(404);
    const client = await registerClient(app);
    expect((await installationProof(app, client.token, x.woId, x.inv)).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/installation-proofs").set(bearer(vendor.token))).status).toBe(403);
    const r = await installationProof(app, vendor.token, x.woId, x.inv);
    expect((await request(app).post(`/api/v1/admin/installation-proofs/${r.body.data.submissionId}/decision`).set(bearer(vendor.token)).send({ decision: "approve", reason: "x yz" })).status).toBe(403);
    expect((await decide("INS-2026-999999", { decision: "approve", reason: "nope" })).status).toBe(404);
  });
});
