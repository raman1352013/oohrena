import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import type { Config } from "../src/config.js";
import { RateCardVersion } from "../src/models/governance.js";
import { Inventory } from "../src/models/inventory.js";
import { hasActiveAllClearAuthority } from "../src/services/governance.js";
import { executeJob, registerDefaultJobs } from "../src/services/job-runner.js";
import { approvedVendor, dayPlus, listingBody, liveListing, PDF } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";

let app: Express;
let cfg: Config;
let adminToken: string;

beforeAll(async () => {
  await startTestDb();
  ({ app, cfg } = testApp());
  registerDefaultJobs();
  adminToken = (await createStaff(app, cfg, "admin")).token;
});

afterAll(stopTestDb);

describe("Phase 1 Governance Foundation", () => {
  it("enforces 16-role RBAC permissions and maker-checker for new Blueprint staff roles", async () => {
    const partnerMgr = await createStaff(app, cfg, "partner_manager");
    const procurementMgr = await createStaff(app, cfg, "procurement_manager");
    const support = await createStaff(app, cfg, "support_staff");
    const secondAdmin = await createStaff(app, cfg, "admin");

    // Partner manager can view vendor KYC queue & authorizations, but CANNOT manage rate cards or finance
    expect((await request(app).get("/api/v1/admin/vendors").set(bearer(partnerMgr.token))).status).toBe(200);
    expect((await request(app).get("/api/v1/admin/authorizations").set(bearer(partnerMgr.token))).status).toBe(200);
    expect((await request(app).post("/api/v1/admin/rate-cards").set(bearer(partnerMgr.token)).send({})).status).toBe(403);
    expect((await request(app).get("/api/v1/finance/invoices").set(bearer(partnerMgr.token))).status).toBe(403);

    // Procurement manager can view rate cards, but CANNOT decide KYC or approve finance
    expect((await request(app).get("/api/v1/admin/rate-cards").set(bearer(procurementMgr.token))).status).toBe(200);
    expect((await request(app).get("/api/v1/admin/vendors").set(bearer(procurementMgr.token))).status).toBe(403);

    // Support staff cannot decide KYC or manage rate cards
    expect((await request(app).get("/api/v1/admin/vendors").set(bearer(support.token))).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/rate-cards").set(bearer(support.token))).status).toBe(403);

    // Maker-checker applies when changing a user's role to a new Blueprint staff role (e.g. media_manager)
    const propose = await request(app)
      .post(`/api/v1/admin/users/${support.userId}/role`)
      .set(bearer(adminToken))
      .send({ role: "media_manager", reason: "Assigning to media onboarding team" });
    expect(propose.status).toBe(202);
    expect(propose.body.data.pending).toBe(true);

    // Maker cannot self-approve
    const selfApprove = await request(app)
      .post(`/api/v1/admin/users/${support.userId}/approve-action`)
      .set(bearer(adminToken))
      .send({ reason: "Self check" });
    expect(selfApprove.status).toBe(400);

    // Second admin (checker) approves
    const checkerApprove = await request(app)
      .post(`/api/v1/admin/users/${support.userId}/approve-action`)
      .set(bearer(secondAdmin.token))
      .send({ reason: "Verified team assignment" });
    expect(checkerApprove.status).toBe(200);
    expect(checkerApprove.body.data.role).toBe("media_manager");
  });

  it("supports multi-category partner registration, category application, and independent per-category approval", async () => {
    // 1. Vendor registers with pending KYC — cannot approve category until base KYC is approved
    const reg = await request(app)
      .post("/api/v1/vendors/register")
      .set("x-auth-mode", "token")
      .send(vendorPayload({ categories: ["media_owner", "printing_partner"] }));
    expect(reg.status).toBe(201);
    const pendingVendorId = reg.body.data.vendorId as string;

    const premature = await request(app)
      .post(`/api/v1/admin/vendors/${pendingVendorId}/categories/printing_partner/decision`)
      .set(bearer(adminToken))
      .send({ decision: "approve" });
    expect(premature.status).toBe(409);

    // 2. Approved vendor applies for printing_partner & monitoring_partner independently
    const v = await approvedVendor(app, adminToken);
    const partnerMgr = await createStaff(app, cfg, "partner_manager");

    const applyPrint = await request(app)
      .post("/api/v1/vendors/me/categories/apply")
      .set(bearer(v.token))
      .send({ category: "printing_partner", serviceAreas: ["Orai", "Jhansi"], capabilityNote: "Large format flex & vinyl" });
    expect(applyPrint.status).toBe(201);

    const applyMon = await request(app)
      .post("/api/v1/vendors/me/categories/apply")
      .set(bearer(v.token))
      .send({ category: "monitoring_partner", serviceAreas: ["Orai"] });
    expect(applyMon.status).toBe(201);

    // Reject without reason fails validation (400)
    const badReject = await request(app)
      .post(`/api/v1/admin/vendors/${v.vendorId}/categories/monitoring_partner/decision`)
      .set(bearer(partnerMgr.token))
      .send({ decision: "reject" });
    expect(badReject.status).toBe(400);

    // Approve printing_partner, reject monitoring_partner independently
    const approvePrint = await request(app)
      .post(`/api/v1/admin/vendors/${v.vendorId}/categories/printing_partner/decision`)
      .set(bearer(partnerMgr.token))
      .send({ decision: "approve" });
    expect(approvePrint.status).toBe(200);
    expect(approvePrint.body.data.status).toBe("approved");

    const rejectMon = await request(app)
      .post(`/api/v1/admin/vendors/${v.vendorId}/categories/monitoring_partner/decision`)
      .set(bearer(partnerMgr.token))
      .send({ decision: "reject", reason: "No field inspection staff in district" });
    expect(rejectMon.status).toBe(200);
    expect(rejectMon.body.data.status).toBe("rejected");

    // Verify GET /vendors/me returns both statuses accurately
    const me = await request(app).get("/api/v1/vendors/me").set(bearer(v.token));
    expect(me.status).toBe(200);
    const approvals = me.body.data.categoryApprovals as Array<{ category: string; status: string }>;
    expect(approvals.find((a) => a.category === "printing_partner")?.status).toBe("approved");
    expect(approvals.find((a) => a.category === "monitoring_partner")?.status).toBe("rejected");
  });

  it("supports 5-level territory hierarchy (State -> Zone -> District -> City -> Area) including Bundelkhand / Orai", async () => {
    // Built-in Orai exists with Bundelkhand zone
    const pub = await request(app).get("/api/v1/geo/locations");
    expect(pub.status).toBe(200);
    const orai = (pub.body.data.entries as Array<{ stateCode: string; zone: string; district: string; city: string }>).find(
      (e) => e.city === "Orai",
    );
    expect(orai).toBeDefined();
    expect(orai?.stateCode).toBe("UP");
    expect(orai?.zone).toBe("Bundelkhand");
    expect(orai?.district).toBe("Jalaun");

    // Admin can add a 5th-level Area under built-in Orai
    const createArea = await request(app)
      .post("/api/v1/admin/locations")
      .set(bearer(adminToken))
      .send({ stateCode: "UP", zone: "Bundelkhand", district: "Jalaun", city: "Orai", area: "Station Road" });
    expect(createArea.status).toBe(201);
    expect(createArea.body.data.zone).toBe("Bundelkhand");
    expect(createArea.body.data.area).toBe("Station Road");

    // Duplicate of same 5-level Area is rejected (409)
    const dupArea = await request(app)
      .post("/api/v1/admin/locations")
      .set(bearer(adminToken))
      .send({ stateCode: "UP", zone: "Bundelkhand", district: "Jalaun", city: "Orai", area: "Station Road" });
    expect(dupArea.status).toBe(409);
  });

  it("manages Media Owner -> Media Vendor Authorization Letters (OAZ) and All Clear authority guard", async () => {
    const owner = await approvedVendor(app, adminToken);
    const agent = await approvedVendor(app, adminToken);
    const invId = await liveListing(app, owner.token, adminToken);

    // Upload authorization PDF as agent (using KYC upload endpoint)
    const uploadRes = await request(app)
      .post("/api/v1/vendors/me/documents")
      .set(bearer(agent.token))
      .field("type", "authorization")
      .attach("file", PDF, { filename: "auth-letter.pdf", contentType: "application/pdf" });
    // Note: approvedVendor already has kycStatus === 'approved' so /me/documents returns 409; let's upload before KYC or use an unapproved vendor file
    // Instead let's register a fresh vendor for agent doc upload, then approve KYC
    const freshReg = await request(app)
      .post("/api/v1/vendors/register")
      .set("x-auth-mode", "token")
      .send(vendorPayload({ categories: ["media_vendor"] }));
    const freshToken = freshReg.body.data.token as string;
    const freshVendorId = freshReg.body.data.vendorId as string;

    const docRes = await request(app)
      .post("/api/v1/vendors/me/documents")
      .set(bearer(freshToken))
      .field("type", "authorisation")
      .attach("file", PDF, { filename: "owner-auth.pdf", contentType: "application/pdf" });
    expect(docRes.status, JSON.stringify(docRes.body)).toBe(201);
    const fileId = docRes.body.data.fileId as string;

    // Cross-vendor file isolation: another vendor referencing freshVendor's fileId gets 404
    const foreignRef = await request(app)
      .post("/api/v1/vendors/me/authorizations")
      .set(bearer(agent.token))
      .send({
        ownerVendorId: owner.vendorId,
        ownerName: "Owner Pvt Ltd",
        scope: "selected_assets",
        inventoryIds: [invId],
        canListInventory: true,
        canSubmitAllClear: true,
        validFrom: dayPlus(-1),
        validTo: dayPlus(30),
        documentFileId: fileId,
      });
    expect(foreignRef.status).toBe(404);

    // Fresh vendor creates OAZ letter with canSubmitAllClear: true
    const created = await request(app)
      .post("/api/v1/vendors/me/authorizations")
      .set(bearer(freshToken))
      .send({
        ownerVendorId: owner.vendorId,
        ownerName: "Owner Pvt Ltd",
        scope: "selected_assets",
        inventoryIds: [invId],
        canListInventory: true,
        canSubmitAllClear: true,
        validFrom: dayPlus(-1),
        validTo: dayPlus(30),
        documentFileId: fileId,
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const authId = created.body.data.authorizationId as string;
    expect(authId).toMatch(/^OAZ-\d{4}-\d{6}$/);

    // Before Admin approval, All Clear authority is FALSE
    expect(await hasActiveAllClearAuthority(freshVendorId, invId)).toBe(false);

    // Admin approves OAZ
    const approved = await request(app)
      .post(`/api/v1/admin/authorizations/${authId}/decision`)
      .set(bearer(adminToken))
      .send({ decision: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("approved");

    // Now All Clear authority is TRUE for invId, FALSE for unrelated asset
    expect(await hasActiveAllClearAuthority(freshVendorId, invId)).toBe(true);
    expect(await hasActiveAllClearAuthority(freshVendorId, "INV-HRD-999999")).toBe(false);

    // Admin revokes OAZ (requires reason)
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/authorizations/${authId}/decision`)
          .set(bearer(adminToken))
          .send({ decision: "revoke" })
      ).status,
    ).toBe(400);

    const revoked = await request(app)
      .post(`/api/v1/admin/authorizations/${authId}/decision`)
      .set(bearer(adminToken))
      .send({ decision: "revoke", reason: "Owner withdrew agency authority" });
    expect(revoked.status).toBe(200);
    expect(revoked.body.data.status).toBe("revoked");
    expect(await hasActiveAllClearAuthority(freshVendorId, invId)).toBe(false);

    // Silence unused uploadRes lint
    expect(uploadRes.status).toBe(409);
  });

  it("tracks asset permits, independent availabilityStatus, and runs permit_expiry_check job", async () => {
    const v = await approvedVendor(app, adminToken);
    const c = await request(app)
      .post("/api/v1/vendors/me/inventory")
      .set(bearer(v.token))
      .send(
        listingBody({
          city: "Orai",
          zone: "Bundelkhand",
          area: "Station Road",
          permit: {
            authorityName: "Nagar Palika Parishad Orai",
            permitNumber: "NPP-ORAI-2026-88",
            validFrom: dayPlus(-60),
            validTo: dayPlus(10),
            status: "active",
          },
        }),
      );
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const invId = c.body.data.inventoryId as string;
    expect(c.body.data.zone).toBe("Bundelkhand");
    expect(c.body.data.area).toBe("Station Road");
    expect(c.body.data.availabilityStatus).toBe("available");

    // Expiring permits endpoint detects it within 30 days
    const exp = await request(app)
      .get("/api/v1/admin/inventory/expiring-permits?withinDays=30")
      .set(bearer(adminToken));
    expect(exp.status).toBe(200);
    expect((exp.body.data as Array<{ inventoryId: string }>).some((x) => x.inventoryId === invId)).toBe(true);

    // Run permit_expiry_check job -> marks permit.status as expiring_soon
    const jobRes = await executeJob("permit_expiry_check");
    expect(jobRes.status).toBe("completed");
    const updatedDoc = await Inventory.findById(invId).lean();
    expect(updatedDoc?.permit?.status).toBe("expiring_soon");

    // Admin updates availabilityStatus independently of approval status (Rule #2)
    const avail = await request(app)
      .patch(`/api/v1/admin/inventory/${invId}/availability-status`)
      .set(bearer(adminToken))
      .send({ availabilityStatus: "maintenance", reason: "Structure painting scheduled" });
    expect(avail.status).toBe(200);
    expect(avail.body.data.availabilityStatus).toBe("maintenance");
    expect(avail.body.data.status).toBe("draft");
  });

  it("enforces immutable 4-level rate cards (RTV) and hides selling rate & margin from partners (Rule #5 & #14)", async () => {
    const v = await approvedVendor(app, adminToken);
    const invId = await liveListing(app, v.token, adminToken);
    const procurement = await createStaff(app, cfg, "procurement_manager");
    const client = await registerClient(app);

    // Version 1 created by Procurement Manager
    const v1 = await request(app)
      .post("/api/v1/admin/rate-cards")
      .set(bearer(procurement.token))
      .send({
        targetType: "inventory",
        inventoryId: invId,
        vendorId: v.vendorId,
        pricingUnit: "per_month",
        partnerBaseRate: 40000,
        negotiatedRate: 36000,
        approvedProcurementRate: 35000,
        clientSellingRate: 49000,
        effectiveFrom: dayPlus(0),
        reason: "Initial Bundelkhand negotiated rate card",
      });
    expect(v1.status, JSON.stringify(v1.body)).toBe(201);
    expect(v1.body.data.rateVersionId).toMatch(/^RTV-\d{4}-\d{6}$/);
    expect(v1.body.data.version).toBe(1);
    expect(v1.body.data.marginAmount).toBe(14000);
    expect(v1.body.data.marginPct).toBe(40);

    // Version 2 supersedes Version 1
    const v2 = await request(app)
      .post("/api/v1/admin/rate-cards")
      .set(bearer(procurement.token))
      .send({
        targetType: "inventory",
        inventoryId: invId,
        vendorId: v.vendorId,
        pricingUnit: "per_month",
        partnerBaseRate: 40000,
        negotiatedRate: 35000,
        approvedProcurementRate: 34000,
        clientSellingRate: 51000,
        effectiveFrom: dayPlus(1),
        reason: "Festive season pricing revision",
      });
    expect(v2.status).toBe(201);
    expect(v2.body.data.version).toBe(2);

    const oldDoc = await RateCardVersion.findById(v1.body.data.rateVersionId).lean();
    expect(oldDoc?.status).toBe("superseded");

    // Immutability check: direct mutation of rate values or deletion throws error at Mongoose layer
    await expect(
      RateCardVersion.updateOne({ _id: v2.body.data.rateVersionId }, { $set: { partnerBaseRate: 1 } }),
    ).rejects.toThrow(/immutable/i);
    await expect(
      RateCardVersion.deleteOne({ _id: v2.body.data.rateVersionId }),
    ).rejects.toThrow(/immutable/i);

    // Partner view strictly strips clientSellingRate, approvedProcurementRate, marginAmount, marginPct
    const partnerRates = await request(app).get("/api/v1/vendors/me/rate-cards").set(bearer(v.token));
    expect(partnerRates.status).toBe(200);
    expect(partnerRates.body.data.length).toBeGreaterThanOrEqual(2);
    for (const row of partnerRates.body.data as Record<string, unknown>[]) {
      expect(row).toHaveProperty("partnerBaseRate");
      expect(row).not.toHaveProperty("clientSellingRate");
      expect(row).not.toHaveProperty("approvedProcurementRate");
      expect(row).not.toHaveProperty("marginAmount");
      expect(row).not.toHaveProperty("marginPct");
    }

    // Client cannot access admin rate cards (403)
    expect((await request(app).get("/api/v1/admin/rate-cards").set(bearer(client.token))).status).toBe(403);
  });
});
