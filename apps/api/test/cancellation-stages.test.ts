import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CancellationPreview } from "@oohrena/shared";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking, WorkOrder } from "../src/models/booking.js";
import { Payment } from "../src/models/finance.js";
import { ServiceWorkOrder } from "../src/models/service-work-order.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { PDF, approvedVendor, bookedWorkOrder, dayPlus } from "./fixtures.js";

/** D16 (owner, 24 Dec 2026): six cancellation stages; stage % pending CA, days-before-start fee until then. */
const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-d16-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string; userId: string };
let admin2: { token: string; userId: string };
let ops: { token: string };
let finance: { token: string };
let vendor: { token: string; vendorId: string };
let chain: Awaited<ReturnType<typeof bookedWorkOrder>>;

const KEY = "/api/v1/admin/settings/cancellation.stage_fee_pct";
const ALL_SET = { quote_approved: 5, advance_paid: 15, creative_approved: 25, printing_started: 40, installed: 60, campaign_live: 90 };
const preview = (id: string, token: string) => request(app).get(`/api/v1/bookings/${id}/cancellation`).set(bearer(token));
const data = (r: request.Response) => r.body.data as CancellationPreview;

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  admin2 = await createStaff(app, cfg, "admin");
  ops = await createStaff(app, cfg, "ops");
  finance = await createStaff(app, cfg, "finance");
  vendor = await approvedVendor(app, admin.token);
  chain = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(40), to: dayPlus(69) });
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("D16 cancellation stages", () => {
  it("a new booking is at 'Quote approved' and uses the days-before-start fee while every stage % is pending CA", async () => {
    const r = await preview(chain.bookingId, chain.client.token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const p = data(r);
    const total = (await Booking.findById(chain.bookingId).lean())!.total!;
    expect(p).toMatchObject({ bookingId: chain.bookingId, total, stage: "quote_approved", stageLabel: "Quote approved", basis: "days", daysBefore: 40, feePct: 10, fee: Math.round(total * 0.1) });
    expect(p.stages.map((s) => [s.stage, s.pct, s.reached])).toEqual([
      ["quote_approved", null, true], ["advance_paid", null, false], ["creative_approved", null, false],
      ["printing_started", null, false], ["installed", null, false], ["campaign_live", null, false],
    ]);
    // Staff who read deals see it too.
    expect((await preview(chain.bookingId, admin.token)).status).toBe(200);
    expect((await preview(chain.bookingId, ops.token)).status).toBe(200);
  });

  it("only the owning client and deal staff can see it; others get 404", async () => {
    const other = await registerClient(app);
    expect((await preview(chain.bookingId, other.token)).status).toBe(404);
    expect((await preview(chain.bookingId, vendor.token)).status).toBe(404);
    expect((await preview(chain.bookingId, finance.token)).status).toBe(404);
    expect((await preview("BK-2026-999999", admin.token)).status).toBe(404);
    expect((await request(app).get(`/api/v1/bookings/${chain.bookingId}/cancellation`)).status).toBe(401);
  });

  it("the stage follows the booking's own records, furthest stage first", async () => {
    const stage = async () => data(await preview(chain.bookingId, admin.token)).stage;
    // Advance paid: only a verified client receipt counts.
    const pay = { bookingId: chain.bookingId, clientId: null, amount: 1000, mode: "neft" as const, reference: "D16TEST", paidOn: new Date(), proofFileId: "FILE-TEST", recordedBy: "USR-TEST", recordedByRole: "finance" };
    await Payment.create({ _id: "PAY-2026-990001", direction: "client_receipt", status: "unverified", ...pay });
    expect(await stage()).toBe("quote_approved");
    await Payment.updateOne({ _id: "PAY-2026-990001" }, { $set: { status: "verified" } });
    expect(await stage()).toBe("advance_paid");

    // Creative approved: through the real artwork flow (Admin uploads, the client approves).
    const up = await request(app).post("/api/v1/creatives").set(bearer(admin.token)).field("bookingId", chain.bookingId).attach("file", PDF, { filename: "art.pdf", contentType: "application/pdf" });
    expect(up.status, JSON.stringify(up.body)).toBe(201);
    expect(await stage()).toBe("advance_paid");
    expect((await request(app).post(`/api/v1/creatives/${up.body.data.creativeId}/decision`).set(bearer(chain.client.token)).send({ decision: "approve" })).status).toBe(200);
    expect(await stage()).toBe("creative_approved");

    // Printing started: a printing service work order in progress (accepted isn't started yet).
    await ServiceWorkOrder.create({ _id: "SWO-2026-990001", type: "printing", status: "accepted", bookingId: chain.bookingId, inventoryIds: [chain.inv], vendorId: vendor.vendorId, partnerApplicationId: "OPA-2026-990001", createdBy: "USR-TEST" });
    expect(await stage()).toBe("creative_approved");
    await ServiceWorkOrder.updateOne({ _id: "SWO-2026-990001" }, { $set: { status: "in_progress" } });
    expect(await stage()).toBe("printing_started");

    // Installed: the vendor work order installed.
    await WorkOrder.updateOne({ _id: chain.woId }, { $set: { status: "installed" } });
    const p = data(await preview(chain.bookingId, chain.client.token));
    expect(p.stage).toBe("installed");
    expect(p.stages.filter((s) => s.reached).map((s) => s.stage)).toEqual(["quote_approved", "advance_paid", "creative_approved", "printing_started", "installed"]);
    // Still the days-before-start fee: the CA hasn't signed the stage %.
    expect(p).toMatchObject({ basis: "days", feePct: 10 });
  });

  it("stage % are checked, need a second Admin, and apply only once every stage has one", async () => {
    // 400: not every stage, out of range, not whole numbers, unknown stage.
    for (const value of [{ quote_approved: 5 }, { ...ALL_SET, installed: 120 }, { ...ALL_SET, installed: 12.5 }, { ...ALL_SET, extra: 1 }, "10"]) {
      const bad = await request(app).put(KEY).set(bearer(admin.token)).send({ value, reason: "CA letter 24 Dec" });
      expect(bad.status, JSON.stringify(value)).toBe(400);
    }
    // 403: only Admin changes settings.
    expect((await request(app).put(KEY).set(bearer(ops.token)).send({ value: ALL_SET, reason: "CA letter" })).status).toBe(403);

    // Some stages signed: proposed, approved by a second Admin, still days-based.
    const partial = { ...ALL_SET, installed: null, campaign_live: null };
    const prop = await request(app).put(KEY).set(bearer(admin.token)).send({ value: partial, reason: "CA letter CA/2026/14, first four stages" });
    expect(prop.status, JSON.stringify(prop.body)).toBe(200);
    expect(prop.body.data.status).toBe("pending_approval");
    expect((await request(app).post(`${KEY}/approve`).set(bearer(admin.token)).send({})).status).toBe(400); // maker can't approve
    expect((await request(app).post(`${KEY}/approve`).set(bearer(admin2.token)).send({})).status).toBe(200);
    const p1 = data(await preview(chain.bookingId, admin.token));
    expect(p1).toMatchObject({ basis: "days", feePct: 10 });
    expect(p1.stages.map((s) => s.pct)).toEqual([5, 15, 25, 40, null, null]);

    // Every stage signed: the stage fee applies.
    expect((await request(app).put(KEY).set(bearer(admin.token)).send({ value: ALL_SET, reason: "CA letter CA/2026/15, all stages" })).status).toBe(200);
    expect((await request(app).post(`${KEY}/approve`).set(bearer(admin2.token)).send({})).status).toBe(200);
    const total = (await Booking.findById(chain.bookingId).lean())!.total!;
    expect(data(await preview(chain.bookingId, chain.client.token))).toMatchObject({ basis: "stage", stage: "installed", feePct: 60, fee: Math.round(total * 0.6), rule: 'Stage "Installed": 60% fee' });
  });

  it("cancelling records the stage and its fee; a cancelled booking answers 409", async () => {
    const total = (await Booking.findById(chain.bookingId).lean())!.total!;
    const c = await request(app).post(`/api/v1/bookings/${chain.bookingId}/cancel`).set(bearer(chain.client.token)).send({ reason: "Campaign dropped" });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.data.cancellation).toMatchObject({ stage: "installed", basis: "stage", feePct: 60, fee: Math.round(total * 0.6), refundable: total - Math.round(total * 0.6), rule: 'Stage "Installed": 60% fee', reason: "Campaign dropped" });
    const a = await AuditLog.findOne({ action: "booking.cancel", entityId: chain.bookingId }).lean();
    expect(a?.after).toMatchObject({ status: "cancelled", stage: "installed", basis: "stage", feePct: 60 });
    expect((await preview(chain.bookingId, admin.token)).status).toBe(409);
    expect((await request(app).post(`/api/v1/bookings/${chain.bookingId}/cancel`).set(bearer(admin.token)).send({ reason: "Again" })).status).toBe(409);
  });

  it("a fresh booking with stage % set is charged the 'Quote approved' %", async () => {
    const fresh = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(50), to: dayPlus(79) });
    const total = (await Booking.findById(fresh.bookingId).lean())!.total!;
    expect((await request(app).post(`/api/v1/bookings/${fresh.bookingId}/cancel`).set(bearer(admin.token)).send({})).status).toBe(400); // reason required
    const c = await request(app).post(`/api/v1/bookings/${fresh.bookingId}/cancel`).set(bearer(admin.token)).send({ reason: "Client changed plans" });
    expect(c.body.data.cancellation).toMatchObject({ stage: "quote_approved", basis: "stage", feePct: 5, fee: Math.round(total * 0.05) });
  });
});
