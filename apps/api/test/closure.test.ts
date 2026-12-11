import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking, Override } from "../src/models/booking.js";
import { Campaign } from "../src/models/execution.js";
import { ProofReport } from "../src/models/proof-report.js";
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
    expect(view.body.data.checks.map((k: { key: string }) => k.key)).toEqual(["final_verification", "no_open_mandatory", "booking_completed", "finance_reconciled", "report_issued", "client_acceptance"]);
    expect(view.body.data.checks.find((k: { key: string }) => k.key === "no_open_mandatory").ok).toBe(true);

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
