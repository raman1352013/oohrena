import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fromDay, toDay, todayIST } from "@oohrena/shared";
import { nextId } from "../src/lib/ids.js";
import { AllClear } from "../src/models/all-clear.js";
import { AuditLog } from "../src/models/audit-log.js";
import { WorkOrder } from "../src/models/booking.js";
import { CampaignStageRecord } from "../src/models/campaign-stage.js";
import { Campaign, Issue, Proof, ProofSchedule } from "../src/models/execution.js";
import { User } from "../src/models/foundation.js";
import { MonitoringInspection } from "../src/models/monitoring.js";
import { OfficialPartnerApplication } from "../src/models/official-partner.js";
import { ServiceWorkOrder } from "../src/models/service-work-order.js";
import { runAllClearSla } from "../src/services/all-clear.js";
import { runCampaignStages } from "../src/services/campaign-stages.js";
import { ConsoleNotificationProvider, setNotificationProvider } from "../src/services/notifications.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approveInstallation, approvedVendor, bookedWorkOrder, dayPlus, installationProof } from "./fixtures.js";

/**
 * A booking can be printed for and even installed before its start date (D46), and then be cancelled or moved.
 * Then nobody may be left with work, reminders or dates of a campaign that isn't there any more.
 */
const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-cancel-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
const DAY = 86_400_000;
const PARTNER = "/api/v1/vendors/me/service-work-orders";
type Org = { token: string; vendorId: string };
let admin: { token: string; userId: string };
let vendor: Org;
let printer: Org;
let installer: Org;

async function partner(category: "printing" | "execution") {
  const v = await approvedVendor(app, admin.token);
  await OfficialPartnerApplication.create({ _id: await nextId("OPA"), vendorId: v.vendorId, category, status: "active", open: true, createdBy: "test", activatedAt: new Date() });
  return v;
}

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  vendor = await approvedVendor(app, admin.token);
  printer = await partner("printing");
  installer = await partner("execution");
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const A = () => bearer(admin.token);
type Chain = Awaited<ReturnType<typeof bookedWorkOrder>>;

async function order(x: Chain, type: string, to: Org, more: Record<string, unknown> = {}) {
  const r = await request(app).post("/api/v1/admin/service-work-orders").set(A()).send({ type, bookingId: x.bookingId, inventoryIds: [x.inv], vendorId: to.vendorId, ...more });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.data.serviceWorkOrderId as string;
}
type Step = "accept" | "start" | "complete";
const step = (id: string, by: Org, to: Step) => request(app).post(`${PARTNER}/${id}/${to}`).set(bearer(by.token)).send({});
async function steps(id: string, by: Org, ...to: Step[]) {
  for (const s of to) {
    const r = await step(id, by, s);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
}
/** The vendor has put the creative up before the start date; Admin has approved the proof, or not looked at it yet. */
async function installed(x: Chain, approve = true) {
  const set = await installationProof(app, vendor.token, x.woId, x.inv);
  expect(set.status, JSON.stringify(set.body)).toBe(201);
  if (approve) expect((await approveInstallation(app, admin.token, set.body.data.submissionId)).status).toBe(200);
  const s = await request(app).post(`/api/v1/work-orders/${x.woId}/status`).set(bearer(vendor.token)).send({ status: "installed" });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  return set.body.data.submissionId as string;
}
const cancel = (x: Chain) => request(app).post(`/api/v1/bookings/${x.bookingId}/cancel`).set(bearer(x.client.token)).send({ reason: "Budget cut by head office" });

/** Runs `work` and returns a reader: the texts mailed meanwhile to one user or organisation. */
async function mailsOf(work: () => Promise<unknown>) {
  const sent: { to: string; body: string }[] = [];
  setNotificationProvider({ send: async (_channel, to, m) => { sent.push({ to, body: m.body }); return { providerRef: "t" }; } });
  try { await work(); } finally { setNotificationProvider(new ConsoleNotificationProvider()); }
  return async (who: { orgId: string } | { _id: string }) => {
    const { email } = (await User.findOne(who).lean())!;
    return sent.filter((m) => m.to === email).map((m) => m.body);
  };
}

describe("Cancelling a booking whose work has begun", () => {
  it("closes every order, proof date, All Clear and system exception, and tells each party only its own part", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(40), to: dayPlus(69) });
    const campaign = (await Campaign.findOne({ bookingId: x.bookingId }).lean())!;
    const design = await order(x, "design", printer);
    await steps(design, printer, "accept", "start", "complete");
    const printing = await order(x, "printing", printer);
    expect((await request(app).post(`/api/v1/admin/service-work-orders/${printing}/creative-exception`).set(A()).send({ reason: "Client sends the print file directly" })).status).toBe(200);
    await steps(printing, printer, "accept", "start");
    const mounting = await order(x, "installation", installer);
    await installed(x);
    // Nobody answered the All Clear: it was escalated, with a mandatory exception raised by the system.
    await runAllClearSla(Date.now() + 11 * DAY);
    await runAllClearSla(Date.now() + 40 * DAY);
    const alc = (await AllClear.findOne({ bookingId: x.bookingId }).lean())!;
    expect(alc).toMatchObject({ status: "escalated", issueId: expect.stringMatching(/^ISS-/) });
    // The client's own complaint is a person's: it stays open for a person.
    const own = await request(app).post(`/api/v1/campaigns/${campaign._id}/issues`).set(bearer(x.client.token)).send({ category: "other", description: "The site faces the wrong way" });
    expect(own.status, JSON.stringify(own.body)).toBe(201);
    const byClient = x.client.user.userId as string;

    const mailed = await mailsOf(async () => {
      const c = await cancel(x);
      expect(c.status, JSON.stringify(c.body)).toBe(200);
    });

    // The media owner's order, installed or not, and the partners' open orders. Finished work stays finished.
    expect((await WorkOrder.findById(x.woId).lean())!.status).toBe("cancelled");
    const statusOf = async (id: string) => (await ServiceWorkOrder.findById(id).lean())!.status;
    expect(await Promise.all([design, printing, mounting].map(statusOf))).toEqual(["completed", "cancelled", "cancelled"]);
    expect((await ServiceWorkOrder.findById(printing).lean())!.history.at(-1)).toMatchObject({ from: "in_progress", to: "cancelled", reason: "Booking cancelled" });
    // Approved proof stays approved; no other proof is expected any more.
    const slots = await ProofSchedule.find({ bookingId: x.bookingId }).lean();
    expect(slots.filter((s) => s.type === "before").map((s) => s.status)).toEqual(["verified"]);
    expect([...new Set(slots.filter((s) => s.type !== "before").map((s) => s.status))]).toEqual(["cancelled"]);
    expect((await AllClear.findById(alc._id).lean())!.status).toBe("cancelled");
    expect(await Issue.findById(alc.issueId).lean()).toMatchObject({ status: "resolved", resolutionNote: "Booking cancelled", resolvedBy: byClient });
    expect((await Issue.findById(own.body.data.issueId).lean())!.status).toBe("open");
    expect((await Campaign.findById(campaign._id).lean())!.status).toBe("cancelled");

    // Nobody can go on with it, and the hourly check leaves it alone.
    expect((await step(printing, printer, "complete")).status).toBe(409);
    expect((await step(mounting, installer, "accept")).status).toBe(409);
    await runAllClearSla(Date.now() + 90 * DAY);
    expect((await AllClear.findById(alc._id).lean())!.status).toBe("cancelled");
    const board = async (view: string) => (await request(app).get(`/api/v1/admin/campaigns?status=${view}`).set(A())).body.data.map((c: { campaignId: string }) => c.campaignId);
    expect(await board("active")).not.toContain(campaign._id);
    expect(await board("all")).toContain(campaign._id);

    // On record for each: who, from what, why. A vendor's screen never shows the client's reason.
    for (const id of [x.woId, printing, mounting, alc._id, campaign._id]) {
      expect(await AuditLog.findOne({ entityId: id, "after.status": "cancelled" }).lean(), id).toMatchObject({ userId: byClient, reason: "Budget cut by head office" });
    }
    const mine = await request(app).get(`/api/v1/work-orders/${x.woId}/execution`).set(bearer(vendor.token));
    expect(mine.body.data.updates[0]).toMatchObject({ fromStatus: "installed", status: "cancelled", note: "Booking cancelled" });
    expect(JSON.stringify([mine.body, (await request(app).get(PARTNER).set(bearer(printer.token))).body])).not.toMatch(/Budget cut/);

    const toPrinter = await mailed({ orgId: printer.vendorId });
    expect(toPrinter).toHaveLength(1);
    expect(toPrinter[0]).toContain(`Please stop the work on ${printing} (Printing)`);
    expect(toPrinter[0]).not.toContain(design);
    expect((await mailed({ orgId: installer.vendorId })).join()).toContain(`${mounting} (Installation)`);
    const toOwner = await mailed({ orgId: vendor.vendorId });
    expect(toOwner).toHaveLength(1);
    expect(toOwner[0]).toMatch(/dates are free again/);
    for (const body of [...toPrinter, ...toOwner]) expect(body).not.toMatch(/₹|Budget cut/);
    // Staff read what was already under way: somebody may have to be paid for it.
    const toAdmin = (await mailed({ _id: admin.userId })).join();
    expect(toAdmin).toContain(`Work already begun: ${x.woId} (Installed / Live), ${design} (Design, Completed), ${printing} (Printing, In progress).`);
    expect(toAdmin).not.toContain(mounting);
  });

  it("a proof approved after the cancellation opens no All Clear", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(80), to: dayPlus(109) });
    // A second site of the campaign, where nothing was put up.
    const slot = (await ProofSchedule.findOne({ bookingId: x.bookingId, type: "before" }).lean())!;
    await ProofSchedule.create({ ...slot, _id: undefined, inventoryId: "INV-OTHER-000001" });
    const waiting = await installed(x, false);
    expect((await cancel(x)).status).toBe(200);
    expect((await approveInstallation(app, admin.token, waiting)).status).toBe(200);
    expect(await AllClear.countDocuments({ bookingId: x.bookingId })).toBe(0);
    expect(await ProofSchedule.distinct("status", { bookingId: x.bookingId })).toEqual(["cancelled"]);
    await runCampaignStages();
    expect(await CampaignStageRecord.findOne({ leadId: x.leadId }).lean()).toMatchObject({ stage: "work_order", outcome: "cancelled" });
  });

  it("what still waits for a decision says that its booking is cancelled, and a refusal asks nobody for new photos", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(200), to: dayPlus(229) });
    const set = await installed(x, false);
    // The site's photos were sent back twice before; a single photo and a monitoring report wait as well.
    const { _id: _id, ...photo } = (await Proof.findOne({ submissionId: set }).lean())!;
    for (const n of [1, 2]) await Proof.create({ ...photo, _id: await nextId("PRF"), submissionId: `${set}-${n}`, status: "rejected" });
    const single = (await Proof.create({ ...photo, _id: await nextId("PRF"), submissionId: null, type: "periodic" }))._id;
    const checks = { creativeCondition: true, placementAndVisibility: true, structureAndLighting: true };
    const report = (await MonitoringInspection.create({
      _id: await nextId("MON"), serviceWorkOrderId: "SWO-TEST-1", bookingId: x.bookingId, inventoryId: x.inv, vendorId: installer.vendorId, status: "submitted", outcome: "satisfactory",
      submissions: [{ at: new Date(), by: "USR-TEST", inspectorName: "Ravi", checks, severity: "none", reinspectionRequired: false, gpsSource: "none" }],
    }))._id;

    const get = async (list: string) => {
      const r = await request(app).get(`/api/v1/${list}`).set(A());
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body.data;
    };
    type Row = { submissionId?: string; proofId?: string; inspectionId?: string; bookingCancelled: boolean };
    const waiting = async () => ({
      set: (await get("admin/installation-proofs")).find((s: Row) => s.submissionId === set)?.bookingCancelled,
      single: (await get("admin/proofs")).find((p: Row) => p.proofId === single)?.bookingCancelled,
      report: (await get("admin/monitoring-inspections?status=submitted")).find((m: Row) => m.inspectionId === report)?.bookingCancelled,
      approvals: (await get("management/approvals")).items.filter((i: { id: string }) => [set, single, report].includes(i.id)).map((i: { detail: string | null }) => i.detail),
    });
    expect(await waiting()).toEqual({ set: false, single: false, report: false, approvals: [null, null, null] });
    expect((await cancel(x)).status).toBe(200);
    const note = "Booking cancelled";
    expect(await waiting()).toEqual({ set: true, single: true, report: true, approvals: [note, note, note] });

    const mailed = await mailsOf(async () => {
      const decide = (path: string, decision: string) => request(app).post(`/api/v1/admin/${path}/decision`).set(A()).send({ decision, reason: "The photo shows another site" });
      const refused = await decide(`installation-proofs/${set}`, "correction");
      expect(refused.status, JSON.stringify(refused.body)).toBe(200);
      expect(refused.body.data).toMatchObject({ status: "correction_required", escalationIssueId: null });
      expect((await decide(`proofs/${single}`, "reject")).status).toBe(200);
    });
    expect(await mailed({ orgId: vendor.vendorId })).toEqual([]);
    expect(await Issue.countDocuments({ bookingId: x.bookingId })).toBe(0);
    expect(await waiting()).toEqual({ set: undefined, single: undefined, report: true, approvals: [note] });
  });

  it("a booking on which nothing was started: no word about work begun", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(120), to: dayPlus(149) });
    const mailed = await mailsOf(async () => { expect((await cancel(x)).status).toBe(200); });
    const toAdmin = (await mailed({ _id: admin.userId })).join();
    expect(toAdmin).toMatch(/Reason: Budget cut by head office\./);
    expect(toAdmin).not.toMatch(/already begun/);
    expect((await Campaign.findOne({ bookingId: x.bookingId }).lean())!.status).toBe("cancelled");
  });
});

describe("Moving a booking to other dates", () => {
  it("moves the campaign, the installed work, the proof dates and the partners' due dates with it", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(160), to: dayPlus(189) });
    await installed(x);
    const mounting = await order(x, "installation", installer, { dueDate: dayPlus(158) });
    const design = await order(x, "design", printer, { dueDate: dayPlus(5) });
    const slots = async () => (await ProofSchedule.find({ bookingId: x.bookingId, status: "due" }).sort({ dueDate: 1 }).lean()).map((s) => fromDay(s.dueDate.getTime()));
    const before = await slots();
    expect(before.at(-1)).toBe(dayPlus(189));

    const mailed = await mailsOf(async () => {
      const r = await request(app).post(`/api/v1/admin/bookings/${x.bookingId}/reschedule`).set(A()).send({ newFrom: dayPlus(150), reason: "Client asked" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    });
    const c = (await Campaign.findOne({ bookingId: x.bookingId }).lean())!;
    expect([c.start, c.end].map((d) => fromDay(d.getTime()))).toEqual([dayPlus(150), dayPlus(179)]);
    // The board by stage and the client's tracker show the booking's days, not those once asked for.
    for (const who of [A(), bearer(x.client.token)]) {
      expect((await request(app).get(`/api/v1/campaign-stages/${c._id}`).set(who)).body.data).toMatchObject({ from: dayPlus(150), to: dayPlus(179) });
    }
    expect(await slots()).toEqual(before.map((d) => fromDay(toDay(d) - 10 * DAY)));
    const w = (await WorkOrder.findById(x.woId).lean())!;
    expect(w.status).toBe("installed");
    expect(fromDay(w.items[0]!.to.getTime())).toBe(dayPlus(179));
    // The approved installation proof keeps its own day.
    expect(fromDay((await ProofSchedule.findOne({ bookingId: x.bookingId, status: "verified" }).lean())!.dueDate.getTime())).toBe(dayPlus(160));
    const dueOf = async (id: string) => fromDay((await ServiceWorkOrder.findById(id).lean())!.dueDate!.getTime());
    expect(await dueOf(mounting)).toBe(dayPlus(148));
    expect(await dueOf(design)).toBe(todayIST()); // never a day that is already over
    expect(await AuditLog.findOne({ action: "service_work_order.rescheduled", entityId: mounting }).lean()).toMatchObject({ before: { dueDate: dayPlus(158) }, after: { dueDate: dayPlus(148) } });
    for (const org of [vendor, printer, installer]) expect((await mailed({ orgId: org.vendorId })).join()).toContain(`Booking ${x.bookingId} now runs from`);
  });
});
