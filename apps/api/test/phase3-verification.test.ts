import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AllClearSubmission } from "../src/models/verification.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Override } from "../src/models/booking.js";
import { Inventory } from "../src/models/inventory.js";
import { OwnerAuthorization } from "../src/models/governance.js";
import { Proof } from "../src/models/execution.js";
import { Vendor } from "../src/models/foundation.js";
import { approvedVendor, bookedWorkOrder, dayPlus, PDF, png } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

describe("Blueprint Phase 3 — Three-Layer Verification, Exceptions, Corrective WOs & Versioned Proof Reports", () => {
  let s: ReturnType<typeof testApp>;

  beforeAll(async () => {
    await startTestDb();
    s = testApp();
  });
  afterAll(stopTestDb);

  it("enforces L1 (2 before + 3 after + dedup + checklist), L2 (no L1 hash reuse + OAZ authority + overdue escalation), L3 (conflict-of-interest guard), Exceptions/Corrective WO preserving proof history, and Versioned DPR + Client Acceptance", async () => {
    const admin = await createStaff(s.app, s.cfg, "admin");
    const monitoringMgr = await createStaff(s.app, s.cfg, "monitoring_manager");
    const ownerVendor = await approvedVendor(s.app, admin.token);
    const otherVendor = await approvedVendor(s.app, admin.token);
    const monitoringPartner = await approvedVendor(s.app, admin.token);
    const foreignClient = await registerClient(s.app);

    // Mark monitoringPartner as approved monitoring_partner category
    await Vendor.updateOne(
      { _id: monitoringPartner.vendorId },
      {
        $set: {
          categories: ["monitoring_partner"],
          categoryApprovals: [{ category: "monitoring_partner", status: "approved", decidedAt: new Date() }],
        },
      },
    );

    const { inv, client, bookingId, woId } = await bookedWorkOrder(s.app, admin.token, ownerVendor);
    // Ensure inventory ownership is "owned" for Media Owner All Clear test
    await Inventory.updateOne({ _id: inv }, { $set: { ownership: "owned" } });

    // Resolve campaignId
    const campRes = await request(s.app)
      .get(`/api/v1/campaigns/by-booking/${bookingId}`)
      .set(bearer(admin.token));
    expect(campRes.status).toBe(200);
    const campaignId = campRes.body.data.campaignId as string;

    // Enable Layer 3 Mandatory Monitoring on this campaign
    const cfgRes = await request(s.app)
      .patch(`/api/v1/admin/verification/campaigns/${campaignId}/config`)
      .set(bearer(monitoringMgr.token))
      .send({ layer3Required: true, reason: "High-value Orai pilot campaign" });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.layer3Required).toBe(true);

    // Foreign client and unrelated vendor get 404 on campaign summary
    const foreignRead = await request(s.app)
      .get(`/api/v1/verification/campaigns/${campaignId}`)
      .set(bearer(foreignClient.token));
    expect(foreignRead.status).toBe(404);

    const unrelatedVendorRead = await request(s.app)
      .get(`/api/v1/verification/campaigns/${campaignId}`)
      .set(bearer(otherVendor.token));
    expect(unrelatedVendorRead.status).toBe(404);

    // Vendors cannot call listVerificationCampaigns (403)
    const vendorListAttempt = await request(s.app)
      .get("/api/v1/verification/campaigns")
      .set(bearer(ownerVendor.token));
    expect(vendorListAttempt.status).toBe(403);

    // ------------------------------------------------------------------
    // 1. LAYER 1: Installation Proof (2 before + 3 after + dedup + checklist)
    // ------------------------------------------------------------------
    const invDoc = await Inventory.findById(inv).select("location").lean();
    const [siteLng, siteLat] = (invDoc?.location?.coordinates ?? [78.17, 26.2]) as number[];

    const l1Before1Buf = png(101);
    const l1ProofIds: string[] = [];

    const uploadL1 = async (stage: "before" | "after", buf: Buffer) => {
      const res = await request(s.app)
        .post(`/api/v1/verification/work-orders/${woId}/l1/proofs`)
        .set(bearer(ownerVendor.token))
        .field("inventoryId", inv)
        .field("photoStage", stage)
        .field("lat", String(siteLat))
        .field("lng", String(siteLng))
        .field("accuracyM", "12")
        .field("capturedAt", new Date().toISOString())
        .attach("file", buf, { filename: `${stage}.png`, contentType: "image/png" });
      return res;
    };

    const pB1 = await uploadL1("before", l1Before1Buf);
    expect(pB1.status, JSON.stringify(pB1.body)).toBe(201);
    expect(pB1.body.data.gpsWithinTolerance).toBe(true);
    expect(pB1.body.data.freshnessOk).toBe(true);
    l1ProofIds.push(pB1.body.data.proofId);

    // Hard SHA-256 deduplication blocks uploading identical photo on same campaign
    const dupAttempt = await uploadL1("before", l1Before1Buf);
    expect(dupAttempt.status).toBe(409);
    expect(dupAttempt.body.error.code).toBe("DUPLICATE_PHOTO_HASH");

    // Upload remaining 1 before + 3 after photos with distinct bytes
    for (const [stage, num] of [
      ["before", 102],
      ["after", 103],
      ["after", 104],
      ["after", 105],
    ] as const) {
      const r = await uploadL1(stage, png(num));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      l1ProofIds.push(r.body.data.proofId);
    }

    // Save L1 5-point checklist
    const chkRes = await request(s.app)
      .post("/api/v1/verification/l1/checklist")
      .set(bearer(ownerVendor.token))
      .send({
        workOrderId: woId,
        inventoryId: inv,
        checklist: {
          flexTensionOk: true,
          illuminationChecked: true,
          creativeMatchVerified: true,
          siteCleanlinessOk: true,
          obstructionFree: true,
          remarks: "Tight flex mounting verified on site",
        },
      });
    expect(chkRes.status, JSON.stringify(chkRes.body)).toBe(200);

    // Admin verifies all 5 L1 photos
    for (const pid of l1ProofIds) {
      const dec = await request(s.app)
        .post(`/api/v1/admin/proofs/${pid}/decision`)
        .set(bearer(admin.token))
        .send({ decision: "verify" });
      expect(dec.status).toBe(200);
    }

    // ------------------------------------------------------------------
    // 2. LAYER 2: All Clear (No L1 Hash Reuse, OAZ guard, Overdue Escalation)
    // ------------------------------------------------------------------
    const initL2 = await request(s.app)
      .post("/api/v1/admin/verification/l2/init")
      .set(bearer(admin.token))
      .send({ campaignId, inventoryId: inv, windowDays: 10 });
    expect(initL2.status, JSON.stringify(initL2.body)).toBe(201);
    const allClearId = initL2.body.data._id as string;

    // Backdate dueDate to yesterday and run overdue SLA escalation (NEVER auto-clears!)
    await AllClearSubmission.updateOne(
      { _id: allClearId },
      { $set: { dueDate: new Date(Date.now() - 2 * 86_400_000) } },
    );
    const overdueRes = await request(s.app)
      .post("/api/v1/admin/verification/l2/check-overdue")
      .set(bearer(admin.token));
    expect(overdueRes.status).toBe(200);
    expect(overdueRes.body.data.escalated).toBeGreaterThanOrEqual(1);
    expect(overdueRes.body.data.exceptionsOpened).toBeGreaterThanOrEqual(1);

    const overdueDoc = await AllClearSubmission.findById(allClearId).lean();
    expect(overdueDoc?.status).toBe("overdue");
    expect(overdueDoc?.overdueExceptionId).toBeTruthy();

    // Unrelated Media Vendor WITHOUT approved OAZ is blocked (403 ALL_CLEAR_UNAUTHORIZED)
    const unauthL2 = await request(s.app)
      .post("/api/v1/verification/l2/all-clear")
      .set(bearer(otherVendor.token))
      .field("campaignId", campaignId)
      .field("inventoryId", inv)
      .field("confirmationNote", "Trying without owner authorization letter")
      .attach("file", png(201), { filename: "l2.png", contentType: "image/png" });
    expect(unauthL2.status).toBe(403);
    expect(unauthL2.body.error.code).toBe("ALL_CLEAR_UNAUTHORIZED");

    // Reusing a Layer 1 photo hash for Layer 2 All Clear is BLOCKED (409 L1_HASH_REUSE_BLOCKED)
    const reuseL1 = await request(s.app)
      .post("/api/v1/verification/l2/all-clear")
      .set(bearer(ownerVendor.token))
      .field("campaignId", campaignId)
      .field("inventoryId", inv)
      .field("confirmationNote", "Attempting to reuse installer photo")
      .attach("file", l1Before1Buf, { filename: "reused.png", contentType: "image/png" });
    expect(reuseL1.status).toBe(409);
    expect(reuseL1.body.error.code).toBe("L1_HASH_REUSE_BLOCKED");

    // Grant active approved OAZ with canSubmitAllClear: true to otherVendor and let them submit fresh L2 photo
    await OwnerAuthorization.create({
      _id: "OAZ-2026-900001",
      ownerVendorId: ownerVendor.vendorId,
      ownerName: "Owner Media Pvt Ltd",
      authorizedVendorId: otherVendor.vendorId,
      scope: "selected_assets",
      inventoryIds: [inv],
      canListInventory: true,
      canSubmitAllClear: true,
      validFrom: new Date(Date.now() - 86_400_000),
      validTo: new Date(Date.now() + 30 * 86_400_000),
      documentFileId: "FIL-TEST-OAZ-1",
      status: "approved",
      createdBy: admin.userId,
    });

    const l2FreshBuf = png(202);
    const l2Sub = await request(s.app)
      .post("/api/v1/verification/l2/all-clear")
      .set(bearer(otherVendor.token))
      .field("campaignId", campaignId)
      .field("inventoryId", inv)
      .field("lat", String(siteLat))
      .field("lng", String(siteLng))
      .field("confirmationNote", "Authorized vendor inspected hoarding and confirms All Clear")
      .attach("file", l2FreshBuf, { filename: "all-clear.png", contentType: "image/png" });
    expect(l2Sub.status, JSON.stringify(l2Sub.body)).toBe(201);
    expect(l2Sub.body.data.authorityBasis).toBe("authorized_vendor");
    expect(l2Sub.body.data.ownerAuthorizationId).toBe("OAZ-2026-900001");

    // Admin verifies Layer 2 All Clear (automatically resolves the overdue exception)
    const l2Dec = await request(s.app)
      .post(`/api/v1/admin/verification/l2/${allClearId}/decision`)
      .set(bearer(monitoringMgr.token))
      .send({ decision: "verify" });
    expect(l2Dec.status, JSON.stringify(l2Dec.body)).toBe(200);
    expect(l2Dec.body.data.status).toBe("verified");

    // ------------------------------------------------------------------
    // 3. LAYER 3: Independent Monitoring (Conflict-of-Interest + Hash Block)
    // ------------------------------------------------------------------
    // Installer org (ownerVendor) CANNOT submit L3 Independent Monitoring (403 CONFLICT_OF_INTEREST)
    const coiAttempt = await request(s.app)
      .post("/api/v1/verification/l3/monitoring")
      .set(bearer(ownerVendor.token))
      .field("campaignId", campaignId)
      .field("inventoryId", inv)
      .field("visibilityRating", "5")
      .field("findings", "Installer attempting to self-verify")
      .attach("file", png(301), { filename: "mon.png", contentType: "image/png" });
    expect(coiAttempt.status).toBe(403);
    expect(coiAttempt.body.error.code).toBe("CONFLICT_OF_INTEREST");

    // Reusing L2 photo hash in L3 is blocked (409 PHOTO_HASH_REUSE_BLOCKED)
    const l3Reuse = await request(s.app)
      .post("/api/v1/verification/l3/monitoring")
      .set(bearer(monitoringPartner.token))
      .field("campaignId", campaignId)
      .field("inventoryId", inv)
      .field("visibilityRating", "5")
      .field("findings", "Trying to reuse All Clear photo")
      .attach("file", l2FreshBuf, { filename: "reuse-l2.png", contentType: "image/png" });
    expect(l3Reuse.status).toBe(409);
    expect(l3Reuse.body.error.code).toBe("PHOTO_HASH_REUSE_BLOCKED");

    // Independent monitoring partner submits fresh L3 inspection
    const l3Sub = await request(s.app)
      .post("/api/v1/verification/l3/monitoring")
      .set(bearer(monitoringPartner.token))
      .field("campaignId", campaignId)
      .field("inventoryId", inv)
      .field("lat", String(siteLat))
      .field("lng", String(siteLng))
      .field("visibilityRating", "5")
      .field("illuminationWorking", "true")
      .field("findings", "Independent night audit confirms bright illumination and zero obstruction")
      .attach("file", png(302), { filename: "l3-audit.png", contentType: "image/png" });
    expect(l3Sub.status, JSON.stringify(l3Sub.body)).toBe(201);
    const monitoringId = l3Sub.body.data.monitoringId as string;

    // Admin verifies L3
    const l3Dec = await request(s.app)
      .post(`/api/v1/admin/verification/l3/${monitoringId}/decision`)
      .set(bearer(monitoringMgr.token))
      .send({ decision: "verify" });
    expect(l3Dec.status).toBe(200);
    expect(l3Dec.body.data.status).toBe("verified");

    // ------------------------------------------------------------------
    // 4. EXCEPTIONS & CORRECTIVE WORK ORDER (Blocks Final Verify & Preserves History)
    // ------------------------------------------------------------------
    const excRes = await request(s.app)
      .post(`/api/v1/admin/verification/campaigns/${campaignId}/exceptions`)
      .set(bearer(monitoringMgr.token))
      .send({
        workOrderId: woId,
        inventoryId: inv,
        layer: "l3_monitoring",
        severity: "mandatory",
        category: "visibility",
        description: "Bottom right corner flex flap loosened after wind gust",
        linkedProofIds: [l1ProofIds[0]],
      });
    expect(excRes.status, JSON.stringify(excRes.body)).toBe(201);
    const issueId = excRes.body.data.issueId as string;

    // Final verification is BLOCKED while mandatory exception is open
    const blockedFinal = await request(s.app)
      .post(`/api/v1/admin/verification/campaigns/${campaignId}/final-verify`)
      .set(bearer(monitoringMgr.token))
      .send({});
    expect(blockedFinal.status).toBe(409);
    expect(blockedFinal.body.error.code).toBe("VERIFICATION_INCOMPLETE");

    // Non-Super-Admin CANNOT override incomplete verification (403)
    const nonSuperOverride = await request(s.app)
      .post(`/api/v1/admin/verification/campaigns/${campaignId}/final-verify`)
      .set(bearer(monitoringMgr.token))
      .send({ overrideIncomplete: true, overrideReason: "Monitoring manager attempting override" });
    expect(nonSuperOverride.status).toBe(403);

    // Generating COMPLETE report is BLOCKED (409 REPORT_INCOMPLETE), but allowIncomplete=true creates v1 INCOMPLETE
    const blockedReport = await request(s.app)
      .post(`/api/v1/admin/campaigns/${campaignId}/proof-reports`)
      .set(bearer(monitoringMgr.token))
      .send({ allowIncomplete: false });
    expect(blockedReport.status).toBe(409);
    expect(blockedReport.body.error.code).toBe("REPORT_INCOMPLETE");

    const v1Report = await request(s.app)
      .post(`/api/v1/admin/campaigns/${campaignId}/proof-reports`)
      .set(bearer(monitoringMgr.token))
      .send({ allowIncomplete: true, summaryNote: "Interim report while corrective WO runs" });
    expect(v1Report.status, JSON.stringify(v1Report.body)).toBe(201);
    expect(v1Report.body.data.version).toBe(1);
    expect(v1Report.body.data.completeness).toBe("INCOMPLETE");
    expect(v1Report.body.data.blockingReasons.length).toBeGreaterThan(0);

    // Spawn linked Corrective Work Order — original 5 L1 proofs MUST remain intact!
    const proofsBeforeCorrective = await Proof.countDocuments({ campaignId });
    const corrRes = await request(s.app)
      .post(`/api/v1/admin/issues/${issueId}/corrective-work-order`)
      .set(bearer(admin.token))
      .send({
        vendorId: ownerVendor.vendorId,
        instructions: "Re-tension lower right corner and upload fresh proof",
        dueDate: dayPlus(2),
      });
    expect(corrRes.status, JSON.stringify(corrRes.body)).toBe(201);
    expect(corrRes.body.data.workOrderType).toBe("corrective_action");
    expect(corrRes.body.data.parentWorkOrderId).toBe(woId);
    expect(await Proof.countDocuments({ campaignId })).toBe(proofsBeforeCorrective);

    // Resolve the exception
    const resolveRes = await request(s.app)
      .patch(`/api/v1/admin/issues/${issueId}`)
      .set(bearer(admin.token))
      .send({ status: "resolved", resolutionNote: "Corner re-tensioned and confirmed" });
    expect(resolveRes.status).toBe(200);

    // ------------------------------------------------------------------
    // 5. FINAL VERIFICATION + COMPLETE DPR v2 + PDF + CLIENT ACCEPTANCE
    // ------------------------------------------------------------------
    const finalOk = await request(s.app)
      .post(`/api/v1/admin/verification/campaigns/${campaignId}/final-verify`)
      .set(bearer(monitoringMgr.token))
      .send({ note: "All three layers verified with zero open exceptions" });
    expect(finalOk.status, JSON.stringify(finalOk.body)).toBe(200);
    expect(finalOk.body.data.finalVerificationStatus).toBe("verified");

    // Generate v2 COMPLETE report
    const v2Report = await request(s.app)
      .post(`/api/v1/admin/campaigns/${campaignId}/proof-reports`)
      .set(bearer(admin.token))
      .send({ allowIncomplete: false, summaryNote: "Final verified digital proof report" });
    expect(v2Report.status, JSON.stringify(v2Report.body)).toBe(201);
    expect(v2Report.body.data.version).toBe(2);
    expect(v2Report.body.data.completeness).toBe("COMPLETE");
    const reportIdV2 = v2Report.body.data.reportId as string;

    // PDF download works for client
    const pdfRes = await request(s.app)
      .get(`/api/v1/proof-reports/${reportIdV2}?format=pdf`)
      .set(bearer(client.token));
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");

    // Foreign client gets 404 on report read & acceptance
    expect(
      (await request(s.app).get(`/api/v1/proof-reports/${reportIdV2}`).set(bearer(foreignClient.token))).status,
    ).toBe(404);
    expect(
      (
        await request(s.app)
          .post(`/api/v1/proof-reports/${reportIdV2}/acceptance`)
          .set(bearer(foreignClient.token))
          .send({ decision: "accept" })
      ).status,
    ).toBe(404);

    // Client lists their campaigns via /verification/campaigns
    const clientCamps = await request(s.app)
      .get("/api/v1/verification/campaigns")
      .set(bearer(client.token));
    expect(clientCamps.status).toBe(200);
    expect(clientCamps.body.data.some((c: { campaignId: string }) => c.campaignId === campaignId)).toBe(true);

    // Client requests revision on v1 (creates blocking issue), then accepts v2
    const revRes = await request(s.app)
      .post(`/api/v1/proof-reports/${v1Report.body.data.reportId}/acceptance`)
      .set(bearer(client.token))
      .send({ decision: "request_revision", note: "Waiting for complete report after corner fix" });
    expect(revRes.status, JSON.stringify(revRes.body)).toBe(200);
    expect(revRes.body.data.clientAcceptance.status).toBe("revision_requested");
    expect(revRes.body.data.clientAcceptance.revisionIssueId).toBeTruthy();

    const acceptRes = await request(s.app)
      .post(`/api/v1/proof-reports/${reportIdV2}/acceptance`)
      .set(bearer(client.token))
      .send({ decision: "accept", acceptedByName: "Ananya Brand Manager", note: "Verified and accepted" });
    expect(acceptRes.status, JSON.stringify(acceptRes.body)).toBe(200);
    expect(acceptRes.body.data.clientAcceptance.status).toBe("accepted");

    // Re-accepting an already accepted report version returns 409
    const dupAccept = await request(s.app)
      .post(`/api/v1/proof-reports/${reportIdV2}/acceptance`)
      .set(bearer(client.token))
      .send({ decision: "accept" });
    expect(dupAccept.status).toBe(409);

    // Partner verification tasks endpoint returns scoped tasks
    const partnerTasks = await request(s.app)
      .get("/api/v1/vendors/me/verification/tasks")
      .set(bearer(ownerVendor.token));
    expect(partnerTasks.status).toBe(200);
    expect(partnerTasks.body.data.allClears.length).toBeGreaterThanOrEqual(1);
    expect(partnerTasks.body.data.workOrders.length).toBeGreaterThanOrEqual(2);
  });

  it("allows Super Admin override on incomplete verification with mandatory reason and permanent Override + AuditLog records", async () => {
    const admin = await createStaff(s.app, s.cfg, "admin");
    const vendor = await approvedVendor(s.app, admin.token);
    const { bookingId } = await bookedWorkOrder(s.app, admin.token, vendor);
    const campRes = await request(s.app)
      .get(`/api/v1/campaigns/by-booking/${bookingId}`)
      .set(bearer(admin.token));
    const campaignId = campRes.body.data.campaignId as string;

    const overrideRes = await request(s.app)
      .post(`/api/v1/admin/verification/campaigns/${campaignId}/final-verify`)
      .set(bearer(admin.token))
      .send({
        overrideIncomplete: true,
        overrideReason: "Client approved early campaign closure via signed mail",
      });
    expect(overrideRes.status, JSON.stringify(overrideRes.body)).toBe(200);
    expect(overrideRes.body.data.finalVerificationStatus).toBe("verified_with_override");
    expect(overrideRes.body.data.blockersOverridden.length).toBeGreaterThan(0);

    const ov = await Override.findOne({ entity: "campaign", entityId: campaignId }).lean();
    expect(ov?.field).toBe("finalVerificationStatus");
    expect(ov?.adminUserId).toBe(admin.userId);

    const log = await AuditLog.findOne({ action: "verification.final_override", entityId: campaignId }).lean();
    expect(log).toBeTruthy();
  });
});
