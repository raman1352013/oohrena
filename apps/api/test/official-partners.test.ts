import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { Inventory } from "../src/models/inventory.js";
import { Vendor } from "../src/models/foundation.js";
import { isActivePartner } from "../src/routes/official-partners.js";
import { approvedVendor, liveListing, PDF } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";

const capability = {
  category: "printing",
  facilityAddress: "Plot 12, Industrial Area",
  facilityCity: "Orai",
  machines: "2 x Konica 10ft solvent",
  maxPrintWidthFt: 10,
  materials: ["flex", "vinyl"],
  dailyCapacitySqft: 5000,
  turnaroundH: 24,
  inHouseQc: true,
  citiesDelivered: ["Orai", "Jhansi"],
};
const rateCard = [
  { item: "Flex print (star)", unit: "per_sqft", rate: 9, gstPct: 18 },
  { item: "Vinyl print", unit: "per_sqft", rate: 22, gstPct: 18 },
];

/** Directive: Official Partner = Verified Service Provider; each category is applied for and verified separately. */
describe("Official Partner applications", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let ops = "";
  let verifier = "";
  let auditor = "";
  let client = "";
  let vendor: { token: string; vendorId: string };
  let other: { token: string; vendorId: string };
  let appId = "";

  const base = "/api/v1/official-partners/me/applications";
  const adminBase = "/api/v1/admin/official-partners";
  const doc = (id: string, type: string, token = vendor.token) =>
    request(app).post(`${base}/${id}/documents`).set(bearer(token)).field("type", type).attach("file", PDF, { filename: "d.pdf", contentType: "application/pdf" });

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    verifier = (await createStaff(app, cfg, "verifier")).token;
    auditor = (await createStaff(app, cfg, "auditor")).token;
    client = (await registerClient(app)).token;
    vendor = await approvedVendor(app, admin);
    other = await approvedVendor(app, admin);
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it("VBCC registration and listings never grant a partner category", async () => {
    await liveListing(app, vendor.token, admin);
    expect(await isActivePartner(vendor.vendorId, "printing")).toBe(false);
    const list = await request(app).get(base).set(bearer(vendor.token));
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual([]);
  });

  it("only vendors apply; one open application per category; OPA- ID", async () => {
    expect((await request(app).post(base).set(bearer(client)).send({ category: "printing" })).status).toBe(403);
    expect((await request(app).post(base).set(bearer(vendor.token)).send({ category: "media_owner" })).status).toBe(400);

    const res = await request(app).post(base).set(bearer(vendor.token)).send({ category: "printing" });
    expect(res.status).toBe(201);
    expect(res.body.data.applicationId).toMatch(/^OPA-\d{4}-\d{6}$/);
    expect(res.body.data.status).toBe("draft");
    appId = res.body.data.applicationId;

    expect((await request(app).post(base).set(bearer(vendor.token)).send({ category: "printing" })).status).toBe(409);
    // A second category is a separate application.
    expect((await request(app).post(base).set(bearer(vendor.token)).send({ category: "monitoring" })).status).toBe(201);
  });

  it("another vendor's application is 404; drafts are invisible to Admin", async () => {
    expect((await request(app).get(`${base}/${appId}`).set(bearer(other.token))).status).toBe(404);
    expect((await request(app).patch(`${base}/${appId}`).set(bearer(other.token)).send({ rateCard })).status).toBe(404);
    expect((await request(app).get(`${adminBase}/${appId}`).set(bearer(admin))).status).toBe(404);
  });

  it("submit is refused until capability, rate card and required documents are in", async () => {
    const early = await request(app).post(`${base}/${appId}/submit`).set(bearer(vendor.token));
    expect(early.status).toBe(400);
    expect(early.body.error.details.gaps).toEqual(expect.arrayContaining(["Capability details", "Rate card"]));

    const wrongCat = await request(app).patch(`${base}/${appId}`).set(bearer(vendor.token)).send({ capability: { ...capability, category: "monitoring" } });
    expect(wrongCat.status).toBe(400);
    const unknownField = await request(app).patch(`${base}/${appId}`).set(bearer(vendor.token)).send({ rateCard, status: "active" });
    expect(unknownField.status).toBe(400);

    const saved = await request(app).patch(`${base}/${appId}`).set(bearer(vendor.token)).send({ capability, rateCard });
    expect(saved.status).toBe(200);
    expect(saved.body.data.rateCardVersion).toBe(1);

    for (const t of ["facility_photo", "equipment_list"]) expect((await doc(appId, t)).status).toBe(201);
    const stillMissing = await request(app).post(`${base}/${appId}/submit`).set(bearer(vendor.token));
    expect(stillMissing.status).toBe(400);
    expect(stillMissing.body.error.details.gaps).toEqual(["Past work sample"]);

    expect((await doc(appId, "work_sample")).status).toBe(201);
    const ok = await request(app).post(`${base}/${appId}/submit`).set(bearer(vendor.token));
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe("submitted");
    // Locked after submission.
    expect((await request(app).patch(`${base}/${appId}`).set(bearer(vendor.token)).send({ rateCard })).status).toBe(409);
  });

  it("review roles: auditor reads only; ops/verifier review; only Admin approves", async () => {
    expect((await request(app).get(adminBase).set(bearer(auditor))).body.data.map((a: { applicationId: string }) => a.applicationId)).toContain(appId);
    expect((await request(app).get(adminBase).set(bearer(client))).status).toBe(403);
    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(auditor)).send({ to: "under_review" })).status).toBe(403);

    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(ops)).send({ to: "active" })).status).toBe(403);
    expect((await request(app).post(`${adminBase}/${appId}/checks`).set(bearer(verifier)).send({ check: "kyc", result: "verified" })).status).toBe(409);

    const review = await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(verifier)).send({ to: "under_review" });
    expect(review.status).toBe(200);
    expect(review.body.data.status).toBe("under_review");
  });

  it("approval needs all three checks verified; a rejected check needs a reason", async () => {
    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(admin)).send({ to: "approved" })).status).toBe(409);
    expect((await request(app).post(`${adminBase}/${appId}/checks`).set(bearer(verifier)).send({ check: "rateCard", result: "rejected" })).status).toBe(400);

    const rejected = await request(app).post(`${adminBase}/${appId}/checks`).set(bearer(verifier)).send({ check: "rateCard", result: "rejected", note: "Vinyl rate above Orai market" });
    expect(rejected.status).toBe(200);
    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(ops)).send({ to: "documents_required" })).status).toBe(400);
    const docsReq = await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(ops)).send({ to: "documents_required", reason: "Revise vinyl rate" });
    expect(docsReq.status).toBe(200);

    // Vendor revises the rate card (new version) and resubmits.
    const revised = await request(app).patch(`${base}/${appId}`).set(bearer(vendor.token)).send({ rateCard: [rateCard[0], { ...rateCard[1], rate: 18 }] });
    expect(revised.body.data.rateCardVersion).toBe(2);
    expect(revised.body.data.checks.rateCard.result).toBe("pending");
    expect((await request(app).post(`${base}/${appId}/submit`).set(bearer(vendor.token))).status).toBe(200);
    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(verifier)).send({ to: "under_review" })).status).toBe(200);

    for (const check of ["kyc", "capability", "rateCard"]) {
      expect((await request(app).post(`${adminBase}/${appId}/checks`).set(bearer(verifier)).send({ check, result: "verified" })).status).toBe(200);
    }
    const approved = await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(admin)).send({ to: "approved" });
    expect(approved.status).toBe(200);
    expect(await isActivePartner(vendor.vendorId, "printing")).toBe(false); // approved ≠ active
  });

  it("activation is a separate step; suspension needs a reason; history and audit are kept", async () => {
    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(admin)).send({ to: "suspended", reason: "x y z" })).status).toBe(409);
    const active = await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(admin)).send({ to: "active" });
    expect(active.status).toBe(200);
    expect(active.body.data.activatedAt).not.toBeNull();
    expect(await isActivePartner(vendor.vendorId, "printing")).toBe(true);
    expect(await isActivePartner(vendor.vendorId, "execution")).toBe(false);

    expect((await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(admin)).send({ to: "suspended" })).status).toBe(400);
    const sus = await request(app).post(`${adminBase}/${appId}/decision`).set(bearer(admin)).send({ to: "suspended", reason: "QC failure on 3 jobs" });
    expect(sus.status).toBe(200);
    expect(await isActivePartner(vendor.vendorId, "printing")).toBe(false);

    expect(sus.body.data.history.map((h: { to: string }) => h.to)).toEqual([
      "draft", "submitted", "under_review", "documents_required", "submitted", "under_review", "approved", "active", "suspended",
    ]);
    const log = await AuditLog.findOne({ action: "partner_application.suspended", entityId: appId }).lean();
    expect(log?.reason).toBe("QC failure on 3 jobs");
  });

  it("KYC must be approved: an unapproved vendor's KYC check can't be verified", async () => {
    const reg = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload());
    const fresh = { token: reg.body.data.token as string, vendorId: reg.body.data.vendorId as string };
    const a = (await request(app).post(base).set(bearer(fresh.token)).send({ category: "monitoring" })).body.data.applicationId as string;
    await request(app).patch(`${base}/${a}`).set(bearer(fresh.token)).send({
      capability: { category: "monitoring", citiesCovered: ["Orai"], monitorsCount: 2, visitsPerDay: 10, gpsCamera: true, nightChecks: false, turnaroundH: 48, independenceDeclared: true },
      rateCard: [{ item: "Site check visit", unit: "per_visit", rate: 150, gstPct: 18 }],
    });
    expect((await doc(a, "team_list", fresh.token)).status).toBe(201);
    expect((await request(app).post(`${base}/${a}/submit`).set(bearer(fresh.token))).status).toBe(200);
    await request(app).post(`${adminBase}/${a}/decision`).set(bearer(ops)).send({ to: "under_review" });
    const kyc = await request(app).post(`${adminBase}/${a}/checks`).set(bearer(ops)).send({ check: "kyc", result: "verified" });
    expect(kyc.status).toBe(409);
  });

  it("monitoring partners must declare independence from installation", async () => {
    const list = await request(app).get(base).set(bearer(vendor.token));
    const mon = list.body.data.find((a: { category: string }) => a.category === "monitoring").applicationId as string;
    const res = await request(app).patch(`${base}/${mon}`).set(bearer(vendor.token)).send({
      capability: { category: "monitoring", citiesCovered: ["Orai"], monitorsCount: 1, visitsPerDay: 5, gpsCamera: true, nightChecks: true, turnaroundH: 24, independenceDeclared: false },
    });
    expect(res.status).toBe(400);
  });

  it("rejection is final and frees the category for a new application; VBCC records are untouched", async () => {
    const before = await Vendor.findById(other.vendorId).lean();
    const a = (await request(app).post(base).set(bearer(other.token)).send({ category: "execution" })).body.data.applicationId as string;
    await request(app).patch(`${base}/${a}`).set(bearer(other.token)).send({
      capability: { category: "execution", work: ["mounting"], teamSize: 4, citiesCovered: ["Orai"], sitesPerDay: 6, maxHeightFt: 40, equipment: "Ladders, harness", safetyGear: true, turnaroundH: 24 },
      rateCard: [{ item: "Flex mounting", unit: "per_sqft", rate: 3, gstPct: 18 }],
    });
    await doc(a, "team_list", other.token);
    await doc(a, "work_sample", other.token);
    expect((await request(app).post(`${base}/${a}/submit`).set(bearer(other.token))).status).toBe(200);
    expect((await request(app).post(`${adminBase}/${a}/decision`).set(bearer(admin)).send({ to: "rejected" })).status).toBe(400);
    expect((await request(app).post(`${adminBase}/${a}/decision`).set(bearer(admin)).send({ to: "rejected", reason: "No safety record" })).status).toBe(200);
    expect((await request(app).post(`${adminBase}/${a}/decision`).set(bearer(admin)).send({ to: "under_review" })).status).toBe(409);
    expect((await request(app).post(base).set(bearer(other.token)).send({ category: "execution" })).status).toBe(201);

    const after = await Vendor.findById(other.vendorId).lean();
    expect(after?.kycStatus).toBe(before?.kycStatus);
    expect(after?.categories).toEqual(before?.categories);
    expect(await Inventory.countDocuments({ vendorId: other.vendorId })).toBe(0);
  });
});
