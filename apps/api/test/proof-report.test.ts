import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AuditLog } from "../src/models/audit-log.js";
import { AllClear } from "../src/models/all-clear.js";
import { ProofReport } from "../src/models/proof-report.js";
import { approveInstallation, approvedVendor, bookedWorkOrder, installationProof, png } from "./fixtures.js";
import { setPhotoMinimums, bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-f2-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin = "";
let ops = "";
let vendor: { token: string; vendorId: string };

const gen = (campaignId: string, token = admin) => request(app).post(`/api/v1/admin/campaigns/${campaignId}/proof-reports`).set(bearer(token));
const list = (campaignId: string, token = admin) => request(app).get(`/api/v1/campaigns/${campaignId}/proof-reports`).set(bearer(token));
const pdf = (id: string, token = admin) => request(app).get(`/api/v1/proof-reports/${id}/pdf`).set(bearer(token)).buffer(true).parse((res, cb) => {
  const chunks: Buffer[] = [];
  res.on("data", (c: Buffer) => chunks.push(c));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
});
const accept = (id: string, token: string, body: Record<string, unknown>) => request(app).post(`/api/v1/proof-reports/${id}/acceptance`).set(bearer(token)).send(body);

/** One site taken through Layer 1 and Layer 2; optionally finally verified. */
async function campaign(verify: boolean) {
  const x = await bookedWorkOrder(app, admin, vendor);
  const ins = await installationProof(app, vendor.token, x.woId, x.inv, {}, { before: 1, after: 1 });
  await approveInstallation(app, admin, ins.body.data.submissionId);
  const alc = (await AllClear.findOne({ workOrderId: x.woId }).lean())!;
  let r = request(app).post(`/api/v1/all-clears/${alc._id}/submit`).set(bearer(vendor.token));
  for (const [k, v] of Object.entries({ creativeAsAgreed: "true", visibleFromRoad: "true", noDamageOrTampering: "true", structureAndLighting: "true", noDisputePending: "true", declarantName: "Suresh Gupta", declaration: "true" })) r = r.field(k, v);
  await r.attach("photos", png(Math.random()), { filename: "a.png", contentType: "image/png" });
  await request(app).post(`/api/v1/all-clears/${alc._id}/decision`).set(bearer(admin)).send({ decision: "verify", reason: "GPS missing, photos fine" });
  if (verify) expect((await request(app).post(`/api/v1/admin/campaigns/${alc.campaignId}/final-verification`).set(bearer(admin)).send({})).status).toBe(200);
  return { ...x, campaignId: alc.campaignId, alc: alc._id };
}

beforeAll(async () => {
  await startTestDb();
  await setPhotoMinimums(1, 1);
  admin = (await createStaff(app, cfg, "admin")).token;
  ops = (await createStaff(app, cfg, "ops")).token;
  vendor = await approvedVendor(app, admin);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("F-2 Campaign Completion & Digital Proof Report", () => {
  it("before final verification a report is INCOMPLETE (stamped) and can't be accepted", async () => {
    const x = await campaign(false);
    const r = await gen(x.campaignId, ops);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data).toMatchObject({ version: 1, completeness: "INCOMPLETE", latest: true });
    expect(r.body.data.reportId).toMatch(/^PRR-\d{4}-\d{6}$/);
    const snap = (await ProofReport.findById(r.body.data.reportId).lean())!.snapshot as { blockers: string[]; sites: { layer1: { status: string; afterPhotos: number }; layer2: { status: string } }[] };
    expect(snap.blockers).toEqual(["Admin final verification pending"]);
    expect(snap.sites[0]).toMatchObject({ layer1: { status: "approved", afterPhotos: 1 }, layer2: { status: "verified" } });
    const file = await pdf(r.body.data.reportId);
    expect(file.status).toBe(200);
    expect((file.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
    expect((await accept(r.body.data.reportId, x.client.token, { decision: "accepted" })).status).toBe(409);
  });

  it("after final verification: COMPLETE version 2 (v1 kept); client downloads (audited) and accepts once", async () => {
    const x = await campaign(true);
    const step = async () =>
      ((await request(app).get("/api/v1/bookings").set(bearer(x.client.token))).body.data as { bookingId: string; progressStep: number }[])
        .find((b) => b.bookingId === x.bookingId)!.progressStep;
    expect(await step()).toBe(4); // verified, no report yet → Report stage
    await gen(x.campaignId);
    const v2 = await gen(x.campaignId);
    expect(v2.body.data).toMatchObject({ version: 2, completeness: "COMPLETE" });
    expect(await step()).toBe(5); // client tracker: every stage done
    const rows = (await list(x.campaignId, x.client.token)).body.data;
    expect(rows.map((r: { version: number; latest: boolean }) => [r.version, r.latest])).toEqual([[2, true], [1, false]]);

    const id = v2.body.data.reportId as string;
    expect((await pdf(id, x.client.token)).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "proof_report.download", entityId: id })).toBe(1);

    expect((await accept(rows[1].reportId, x.client.token, { decision: "accepted" })).status).toBe(409); // older version
    expect((await accept(id, x.client.token, { decision: "revision_requested" })).status).toBe(400); // needs remarks
    const ok = await accept(id, x.client.token, { decision: "accepted", remarks: "All sites look right" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.acceptance).toMatchObject({ decision: "accepted", remarks: "All sites look right" });
    expect((await accept(id, x.client.token, { decision: "accepted" })).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "proof_report.accepted", entityId: id })).toBe(1);
    // The snapshot never changes after acceptance.
    const doc = (await ProofReport.findById(id).lean())!;
    expect(doc.sha256).toBe(v2.body.data.sha256);
  });

  it("GET /proof-reports: latest per campaign; staff see all, a client only their own", async () => {
    const x = await campaign(true);
    await gen(x.campaignId);
    const v2 = (await gen(x.campaignId)).body.data.reportId as string;
    const staff = await request(app).get("/api/v1/proof-reports").set(bearer(ops));
    expect(staff.status).toBe(200);
    const mine = staff.body.data.filter((r: { campaignId: string }) => r.campaignId === x.campaignId);
    expect(mine.map((r: { reportId: string }) => r.reportId)).toEqual([v2]);
    const own = await request(app).get("/api/v1/proof-reports").set(bearer(x.client.token));
    expect(own.body.data.map((r: { campaignId: string }) => r.campaignId)).toEqual([x.campaignId]);
    const other = await registerClient(app);
    expect((await request(app).get("/api/v1/proof-reports").set(bearer(other.token))).body.data).toEqual([]);
    expect((await request(app).get("/api/v1/proof-reports").set(bearer(vendor.token))).status).toBe(403);
  });

  it("health reports the running commit", async () => {
    const r = await request(app).get("/api/v1/system/health");
    expect(r.body.data).toHaveProperty("commit");
    expect(r.body.data.startedAt).toMatch(/^\d{4}-/);
  });

  it("permissions: another client → 404, vendor → 403, client can't generate (403), staff can't accept", async () => {
    const x = await campaign(true);
    const id = (await gen(x.campaignId)).body.data.reportId as string;
    const other = await registerClient(app);
    expect((await pdf(id, other.token)).status).toBe(404);
    expect((await list(x.campaignId, other.token)).status).toBe(404);
    expect((await accept(id, other.token, { decision: "accepted" })).status).toBe(404);
    expect((await pdf(id, vendor.token)).status).toBe(403);
    expect((await gen(x.campaignId, x.client.token)).status).toBe(403);
    expect((await accept(id, admin, { decision: "accepted" })).status).toBe(403);
    expect((await gen("CMP-2026-999999")).status).toBe(404);
  });
});
