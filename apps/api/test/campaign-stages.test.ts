import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CAMPAIGN_STAGES, stagesToAdd, type CampaignStageList, type CampaignStagesView } from "@oohrena/shared";
import { Booking } from "../src/models/booking.js";
import { CampaignStageRecord } from "../src/models/campaign-stage.js";
import { Campaign } from "../src/models/execution.js";
import { Lead } from "../src/models/lead.js";
import { ServiceWorkOrder } from "../src/models/service-work-order.js";
import { campaignClosure } from "../src/services/closure.js";
import { runCampaignStages } from "../src/services/campaign-stages.js";
import { approvedVendor, approveInstallation, bookedWorkOrder, dayPlus, installationProof, liveListing } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Module 10 (Scope Clarification v1.0): one Campaign ID from the inquiry, nine stages in order, with person and time. */
describe("campaign stages (acceptance 9)", () => {
  const { app, cfg } = testApp();
  const S = "/api/v1/campaign-stages";
  let admin: { token: string; userId: string };
  let ops = "", auditor = "", finance = "";
  let vendor: { token: string; vendorId: string };
  const A = () => bearer(admin.token);
  const view = async (id: string, token = admin.token) => (await request(app).get(`${S}/${id}`).set(bearer(token))).body.data as CampaignStagesView;
  const reached = (v: CampaignStagesView) => v.steps.filter((s) => s.at).map((s) => s.stage);

  beforeAll(async () => {
    await startTestDb();
    admin = await createStaff(app, cfg, "admin");
    ops = (await createStaff(app, cfg, "ops")).token;
    auditor = (await createStaff(app, cfg, "auditor")).token;
    finance = (await createStaff(app, cfg, "finance")).token;
    vendor = await approvedVendor(app, admin.token);
  });
  afterAll(stopTestDb);

  it("adds stages strictly in order and stops at the first missing one", () => {
    expect(stagesToAdd(["inquiry"], { planning: 1, quotation: 2, work_order: 4 }).map((x) => x.stage)).toEqual(["planning", "quotation"]);
    expect(stagesToAdd(["inquiry"], { quotation: 2, approval: 3 })).toEqual([]);
    expect(stagesToAdd([...CAMPAIGN_STAGES], { inquiry: 1 })).toEqual([]);
  });

  it("one Campaign ID from the inquiry to the running campaign; every step has the person and the record", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    await request(app).patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`).set(bearer(vendor.token)).send({ mode: "managed" });
    const client = await registerClient(app);
    const [from, to] = [dayPlus(10), dayPlus(39)];
    const leadId = (await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [inv], from, to, requirement: "Stage check campaign" })).body.data.leadId as string;

    const first = await view(leadId);
    expect(first.campaignId).toMatch(/^CMP-\d{4}-\d{6}$/);
    expect(first).toMatchObject({ leadId, stage: "inquiry", nextStage: "planning", outcome: "open" });
    expect(reached(first)).toEqual(["inquiry"]);

    // Plan, then a vendor: planning is done.
    expect((await request(app).put(`${S}/${first.campaignId}/plan`).set(bearer(auditor)).send({ text: "Two weeks at the chowk" })).status).toBe(403);
    expect((await request(app).put(`${S}/${first.campaignId}/plan`).set(bearer(ops)).send({ text: "" })).status).toBe(400);
    expect((await request(app).put(`${S}/${first.campaignId}/plan`).set(bearer(ops)).send({ text: "Two weeks at the chowk" })).body.data.plan).toMatchObject({ text: "Two weeks at the chowk" });
    await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A()).send({ status: "under_review" });
    expect((await view(leadId)).stage).toBe("inquiry");
    // No quote without planning (no vendor chosen yet).
    expect((await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId, items: [{ inventoryId: inv, from, to }] })).status).toBe(409);
    await request(app).post(`/api/v1/admin/leads/${leadId}/assign`).set(A()).send({ vendorId: vendor.vendorId });
    expect((await view(leadId)).steps[1]).toMatchObject({ stage: "planning", by: admin.userId, ref: vendor.vendorId });

    const quoteId = (await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId, items: [{ inventoryId: inv, from, to }] })).body.data.quoteId as string;
    // No booking (so no work order) without the client's approval.
    expect((await request(app).post("/api/v1/admin/bookings").set(A()).send({ quoteId })).status).toBe(409);
    await request(app).post(`/api/v1/admin/quotes/${quoteId}/approve`).set(A());
    expect((await view(leadId)).stage).toBe("quotation");
    await request(app).post(`/api/v1/quotes/${quoteId}/decision`).set(bearer(client.token)).send({ decision: "approve" });
    expect(await view(leadId)).toMatchObject({ stage: "approval", nextStage: "work_order", quoteId });
    expect((await request(app).put(`${S}/${leadId}/plan`).set(A()).send({ text: "Too late" })).status).toBe(409);

    const bookingId = (await request(app).post("/api/v1/admin/bookings").set(A()).send({ quoteId })).body.data.bookingId as string;
    await request(app).post(`/api/v1/admin/bookings/${bookingId}/work-order`).set(A()).send({ instructions: "Mount" });
    const v = await view(leadId);
    expect(v).toMatchObject({ campaignId: first.campaignId, stage: "work_order", nextStage: "printing", bookingId, media: [{ inventoryId: inv, mediaRateVersion: 1 }] });
    expect(await Campaign.findOne({ bookingId }).lean()).toMatchObject({ _id: first.campaignId });

    // The client sees the stages of their own campaign only, without names and notes.
    const own = await view(first.campaignId, client.token);
    expect(reached(own)).toEqual(["inquiry", "planning", "quotation", "approval", "work_order"]);
    expect(JSON.stringify(own)).not.toMatch(/byName|USR-|VND-|Two weeks/);
    const other = await registerClient(app);
    expect((await request(app).get(`${S}/${first.campaignId}`).set(bearer(other.token))).status).toBe(404);
    expect((await request(app).get(`${S}/${first.campaignId}`).set(bearer(vendor.token))).status).toBe(403);
    expect((await request(app).get(`${S}/CMP-2026-999999`).set(A())).status).toBe(404);
    const mine = (await request(app).get("/api/v1/leads").set(bearer(client.token))).body.data;
    expect(mine[0]).toMatchObject({ leadId, campaignId: first.campaignId, stage: "work_order" });
  });

  it("an approved installation without printing on the quotation records both, at the approval's time", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(0), to: dayPlus(29) });
    const p = await installationProof(app, vendor.token, x.woId, x.inv);
    expect((await view(x.leadId)).stage).toBe("work_order"); // uploaded is not installed yet
    expect((await approveInstallation(app, admin.token, p.body.data.submissionId)).status).toBe(200);
    const v = await view(x.leadId);
    expect(v).toMatchObject({ stage: "installation", nextStage: "verification" });
    expect(v.steps[5]).toMatchObject({ stage: "printing", note: "No printing on the quotation", by: admin.userId });
    expect(v.steps[6]!.at).toBe(v.steps[5]!.at);
  });

  it("quoted printing can't be skipped: installation waits until printing is recorded", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(0), to: dayPlus(29) });
    await Booking.updateOne({ _id: x.bookingId }, { $set: { services: [{ lineId: "S1", category: "printing", itemId: "SVC-000001", itemName: "Flex", unit: "per_sqft", spec: "Star", rateCardId: "RTC-2026-000001", rateVersion: 1, applicationId: "OPA-2026-000001", partnerVendorId: vendor.vendorId, qty: 1, unitPrice: 1, procurement: 1, gstPct: 18, amount: 1, cost: 1 }] } });
    const p = await installationProof(app, vendor.token, x.woId, x.inv);
    await approveInstallation(app, admin.token, p.body.data.submissionId);
    const waiting = await view(x.leadId);
    expect(waiting).toMatchObject({ stage: "work_order", nextStage: "printing", printingToRecord: true });
    const check = async () => (await campaignClosure(waiting.campaignId)).checks.find((c) => c.key === "stages_in_order")!;
    expect(await check()).toMatchObject({ ok: false, detail: "Not recorded: Printing, Installation" });

    expect((await request(app).post(`${S}/${x.leadId}/printing`).set(bearer(finance)).send({ note: "Client printed" })).status).toBe(403);
    expect((await request(app).post(`${S}/${x.leadId}/printing`).set(A()).send({})).status).toBe(400);
    const done = await request(app).post(`${S}/${x.leadId}/printing`).set(bearer(ops)).send({ note: "Client sent its own flex" });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(reached(done.body.data)).toEqual(CAMPAIGN_STAGES.slice(0, 7));
    expect(done.body.data.steps[5]).toMatchObject({ note: "Client sent its own flex" });
    expect((await request(app).post(`${S}/${x.leadId}/printing`).set(A()).send({ note: "Again" })).status).toBe(409);
    expect(await check()).toMatchObject({ ok: true });
  });

  it("a printing work order counts once it is delivered; final verification and closure finish the campaign", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(0), to: dayPlus(29) });
    const campaignId = (await view(x.leadId)).campaignId;
    const at = new Date();
    await ServiceWorkOrder.create({ _id: "SWO-2026-900001", type: "printing", bookingId: x.bookingId, inventoryIds: [x.inv], vendorId: vendor.vendorId, partnerApplicationId: "OPA-2026-000001", createdBy: admin.userId, history: [{ from: null, to: "issued", by: admin.userId, at }] });
    expect((await view(x.leadId)).stage).toBe("work_order");
    await ServiceWorkOrder.updateOne({ _id: "SWO-2026-900001" }, { $set: { delivery: { receivedBy: "Ramesh", by: admin.userId, at } } });
    expect(await view(x.leadId)).toMatchObject({ stage: "printing", partners: [{ type: "printing", workOrderId: "SWO-2026-900001" }] });

    await Campaign.updateOne({ _id: campaignId }, { $set: { finalVerification: { status: "verified", by: admin.userId, at } } });
    expect((await view(x.leadId)).stage).toBe("printing"); // installation isn't proven, so verification waits
    const p = await installationProof(app, vendor.token, x.woId, x.inv);
    await approveInstallation(app, admin.token, p.body.data.submissionId);
    expect((await view(x.leadId)).stage).toBe("verification");
    await Campaign.updateOne({ _id: campaignId }, { $set: { status: "closed", closure: { by: admin.userId, at } } });
    expect(await view(x.leadId)).toMatchObject({ stage: "completion", nextStage: null, outcome: "completed" });
  });

  it("an accepted override is written on the stages it covered", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(0), to: dayPlus(29) });
    const id = (await view(x.leadId)).campaignId;
    const r = await request(app).post(`/api/v1/admin/campaigns/${id}/final-verification`).set(A()).send({ override: true, overrideReason: "Seen on site by the Director" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const v = await view(x.leadId);
    expect(v.stage).toBe("verification");
    expect(v.steps.slice(5, 8).map((s) => s.note)).toEqual(Array(3).fill("Override: Seen on site by the Director"));
  });

  it("lost and cancelled campaigns end; the list filters, counts and respects roles; old inquiries get an ID", async () => {
    const client = await registerClient(app);
    const inv = await liveListing(app, vendor.token, admin.token);
    const leadId = (await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [inv], from: dayPlus(10), to: dayPlus(39), requirement: "Will be lost" })).body.data.leadId as string;
    await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A()).send({ status: "under_review" });
    await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A()).send({ status: "lost", reason: "Budget" });
    expect(await view(leadId)).toMatchObject({ stage: "inquiry", outcome: "lost", nextStage: null });
    expect((await request(app).put(`${S}/${leadId}/plan`).set(A()).send({ text: "Again" })).status).toBe(409);

    // An inquiry and a running campaign from before this module.
    const old = await bookedWorkOrder(app, admin.token, vendor);
    const running = (await view(old.leadId)).campaignId;
    await CampaignStageRecord.deleteMany({ leadId: { $in: [old.leadId, leadId] } });
    await runCampaignStages();
    expect(await view(old.leadId)).toMatchObject({ campaignId: running, stage: "work_order" });
    expect(await CampaignStageRecord.countDocuments()).toBe(await Lead.countDocuments());

    const l = (await request(app).get(`${S}?outcome=open&stage=work_order`).set(bearer(ops))).body.data as CampaignStageList;
    expect(l.items.map((i) => i.leadId)).toContain(old.leadId);
    expect(l.items.every((i) => i.stage === "work_order" && i.outcome === "open")).toBe(true);
    expect(l.counts.work_order).toBe(l.total);
    expect((await request(app).get(S).set(bearer(finance))).status).toBe(403);
    expect((await request(app).get(S).set(bearer(client.token))).status).toBe(403);
    expect((await request(app).get(`${S}?stage=wrong`).set(A())).status).toBe(400);
  });
});
