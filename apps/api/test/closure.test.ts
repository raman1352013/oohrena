import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { AllClear } from "../src/models/all-clear.js";
import { Booking, Override, WorkOrder } from "../src/models/booking.js";
import { Campaign, Issue, ProofSchedule } from "../src/models/execution.js";
import { ProofReport } from "../src/models/proof-report.js";
import { ServiceWorkOrder } from "../src/models/service-work-order.js";
import { campaignClosure } from "../src/services/closure.js";
import { approvedVendor, bookedWorkOrder } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

describe("D-10 Campaign closure", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let ops = "";
  let vendor: { token: string; vendorId: string };
  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    vendor = await approvedVendor(app, admin);
  });
  afterAll(async () => {
    await stopTestDb();
  });

  it("lists every closure check from records and blocks closing until they pass", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const c = await Campaign.findOne({ bookingId: x.bookingId }).lean();
    const id = c!._id;

    const view = await request(app).get(`/api/v1/admin/campaigns/${id}/closure`).set(bearer(ops));
    expect(view.status).toBe(200);
    expect(view.body.data.ready).toBe(false);
    // Founder D-10's eight conditions first, then the two older checks and the stage order (Module 10).
    expect(view.body.data.checks.map((k: { key: string }) => k.key)).toEqual([
      "work_orders_completed", "proof_verified", "all_clear_verified", "monitoring_verified", "exceptions_resolved",
      "finance_reconciled", "report_issued", "client_acceptance", "final_verification", "booking_completed", "stages_in_order",
    ]);
    expect(view.body.data.checks.find((k: { key: string }) => k.key === "exceptions_resolved").ok).toBe(true);
    expect(view.body.data.checks.find((k: { key: string }) => k.key === "monitoring_verified")).toMatchObject({ ok: true, detail: "Not required for this campaign" });

    expect((await request(app).get(`/api/v1/admin/campaigns/${id}/closure`).set(bearer(x.client.token))).status).toBe(404);
    expect((await request(app).post(`/api/v1/admin/campaigns/${id}/close`).set(bearer(ops)).send({})).status).toBe(403);
    expect((await request(app).post(`/api/v1/admin/campaigns/${id}/close`).set(bearer(vendor.token)).send({})).status).toBe(403);

    const blocked = await request(app).post(`/api/v1/admin/campaigns/${id}/close`).set(bearer(admin)).send({});
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("VERIFICATION_INCOMPLETE");
    expect(blocked.body.error.details.blockers.length).toBeGreaterThan(0);
    expect((await request(app).post(`/api/v1/admin/campaigns/${id}/close`).set(bearer(admin)).send({ override: true })).status).toBe(400); // reason
  });

  it("checks turn green from the records; acceptance or an elapsed window counts; a revision request blocks", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const c = await Campaign.findOne({ bookingId: x.bookingId }).lean();
    await Campaign.updateOne({ _id: c!._id }, { $set: { "finalVerification.status": "verified" } });
    await Booking.updateOne({ _id: x.bookingId }, { $set: { status: "completed" } });
    await ProofReport.create({ _id: "PRR-TEST-1", campaignId: c!._id, version: 1, completeness: "COMPLETE", snapshot: {}, sha256: "x", generatedBy: "t", acceptance: { decision: "revision_requested", by: "u", at: new Date(), remarks: "Fix the photo" } });
    let v = await campaignClosure(c!._id);
    const ok = (k: string) => v.checks.find((y) => y.key === k)!.ok;
    expect(ok("final_verification")).toBe(true);
    expect(ok("booking_completed")).toBe(true);
    expect(ok("report_issued")).toBe(true);
    expect(ok("client_acceptance")).toBe(false);

    await ProofReport.create({ _id: "PRR-TEST-2", campaignId: c!._id, version: 2, completeness: "COMPLETE", snapshot: {}, sha256: "y", generatedBy: "t" });
    v = await campaignClosure(c!._id);
    expect(ok("client_acceptance")).toBe(false); // window still open
    v = await campaignClosure(c!._id, new Date(Date.now() + 10 * 86_400_000));
    expect(ok("client_acceptance")).toBe(true); // window elapsed, no revision asked
    expect(ok("finance_reconciled")).toBe(false); // nothing invoiced/paid out yet
  });

  it("G-14: each D-10 condition reads its own records — work orders, Layer 1, All Clear, monitoring, every exception", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const c = (await Campaign.findOne({ bookingId: x.bookingId }).lean())!;
    const id = c._id;
    const check = async (k: string) => (await campaignClosure(id)).checks.find((y) => y.key === k)!;

    // 1. Work orders: the vendor work order and any open service work order must be done.
    expect((await check("work_orders_completed")).ok).toBe(false);
    await WorkOrder.updateOne({ _id: x.woId }, { $set: { status: "completed" } });
    expect((await check("work_orders_completed")).ok).toBe(true);
    await ServiceWorkOrder.create({ _id: "SWO-TEST-0001", type: "printing", status: "in_progress", bookingId: x.bookingId, inventoryIds: [x.inv], vendorId: vendor.vendorId, partnerApplicationId: "OPA-TEST", createdBy: "test" });
    expect(await check("work_orders_completed")).toMatchObject({ ok: false, detail: expect.stringContaining("SWO-TEST-0001 in progress") });
    await ServiceWorkOrder.updateOne({ _id: "SWO-TEST-0001" }, { $set: { status: "completed" } });
    expect((await check("work_orders_completed")).ok).toBe(true);

    // 2. Layer 1 proof approved for every site.
    expect(await check("proof_verified")).toMatchObject({ ok: false, detail: expect.stringContaining(x.inv) });
    await ProofSchedule.updateMany({ campaignId: id, type: "before" }, { $set: { status: "verified" } });
    expect((await check("proof_verified")).ok).toBe(true);

    // 3. All Clear verified for every site.
    expect((await check("all_clear_verified")).ok).toBe(false);
    await AllClear.create({ _id: "ALC-TEST-0001", campaignId: id, bookingId: x.bookingId, workOrderId: x.woId, inventoryId: x.inv, installationSubmissionId: "INS-TEST", windowDays: 10, dueDate: new Date(), status: "verified", createdBy: "test" });
    expect((await check("all_clear_verified")).ok).toBe(true);

    // 4. Monitoring only where the campaign requires it.
    await Campaign.updateOne({ _id: id }, { $set: { layer3Required: true } });
    expect(await check("monitoring_verified")).toMatchObject({ ok: false, detail: expect.stringContaining(x.inv) });
    await Campaign.updateOne({ _id: id }, { $set: { layer3Required: false } });
    expect((await check("monitoring_verified")).ok).toBe(true);

    // 5. Every exception resolved, not only mandatory ones.
    await Issue.create({ _id: "ISS-TEST-0001", campaignId: id, bookingId: x.bookingId, workOrderId: x.woId, raisedBy: "test", raisedByRole: "client", category: "other", description: "Light not working at night", status: "open", mandatory: false });
    expect(await check("exceptions_resolved")).toMatchObject({ ok: false, detail: "1 open" });
    await Issue.updateOne({ _id: "ISS-TEST-0001" }, { $set: { status: "resolved" } });
    expect((await check("exceptions_resolved")).ok).toBe(true);

    // Any open condition keeps normal closing blocked and names the condition.
    const blocked = await request(app).post(`/api/v1/admin/campaigns/${id}/close`).set(bearer(admin)).send({});
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.details.blockers.join(" | ")).toMatch(/Finance reconciled/);
    expect(blocked.body.error.details.blockers.join(" | ")).not.toMatch(/Work orders completed|Installation proof verified|All Clear verified|Exceptions resolved/);
  });

  it("Admin override with a reason closes the campaign and its completed booking; recorded and audited; once only", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const c = await Campaign.findOne({ bookingId: x.bookingId }).lean();
    await Booking.updateOne({ _id: x.bookingId }, { $set: { status: "completed" } });
    const res = await request(app).post(`/api/v1/admin/campaigns/${c!._id}/close`).set(bearer(admin)).send({ override: true, overrideReason: "Pilot: finance settled offline, CA review pending" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.status).toBe("closed");
    expect(res.body.data.closed.overrideReason).toContain("Pilot");
    expect((await Booking.findById(x.bookingId).lean())!.status).toBe("closed");
    expect(await Override.countDocuments({ entity: "campaign", entityId: c!._id, field: "status" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "campaign.close_override", entityId: c!._id })).toBe(1);
    expect((await request(app).post(`/api/v1/admin/campaigns/${c!._id}/close`).set(bearer(admin)).send({ override: true, overrideReason: "again please" })).status).toBe(409);
  });
});
