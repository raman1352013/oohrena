import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIST } from "@oohrena/shared";
import { MediaRate } from "../src/models/media-rate.js";
import { approvedMediaRate, approvedVendor, dayPlus, liveListing } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Module 08 / 12: "Only approved rates within their validity can be used in quotations." */
describe("quotes use the approved media rate", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let vendor: { token: string; vendorId: string };
  let client = "";
  const A = () => bearer(admin);
  const from = dayPlus(10);
  const to = dayPlus(39); // 30 days = 1 billable month

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    vendor = await approvedVendor(app, admin);
    client = (await registerClient(app)).token;
  });
  afterAll(stopTestDb);

  async function lead() {
    const inv = await liveListing(app, vendor.token, admin);
    const leadId = (await request(app).post("/api/v1/leads").set(bearer(client)).send({ inventoryIds: [inv], from, to, requirement: "Rate check campaign" })).body.data.leadId as string;
    await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A()).send({ status: "under_review" });
    await request(app).post(`/api/v1/admin/leads/${leadId}/assign`).set(A()).send({ vendorId: vendor.vendorId });
    const quote = (item: object = {}) => request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId, items: [{ inventoryId: inv, from, to, ...item }] });
    return { inv, leadId, quote };
  }

  it("refuses a listing without an approved rate, with an ended one, or with one that hasn't started", async () => {
    const x = await lead();
    for (const change of [
      { "versions.0.status": "pending_approval" },
      { "versions.0.status": "approved", "versions.0.validUntil": dayPlus(-2) },
      { "versions.0.validFrom": dayPlus(5), "versions.0.validUntil": dayPlus(400) },
      { "versions.0.validFrom": todayIST(), "versions.0.unit": "per_day" },
    ]) {
      await MediaRate.updateOne({ _id: x.inv }, { $set: change });
      const r = await x.quote();
      expect(r.status, JSON.stringify(change)).toBe(409);
      expect(r.body.error.details.problems[0]).toContain("no approved media rate");
    }
    await MediaRate.deleteOne({ _id: x.inv });
    expect((await x.quote()).status).toBe(409);
    expect((await request(app).get(`/api/v1/admin/leads/${x.leadId}`).set(A())).body.data.items[0].mediaRate).toBeNull();
    await approvedMediaRate(x.inv);
    expect((await x.quote()).status).toBe(201);
  });

  it("prices the line and the vendor cost from the approved version; a typed rate or cost is refused", async () => {
    const x = await lead();
    expect((await x.quote({ rate: 45000 })).status).toBe(409);
    expect((await x.quote({ vendorCost: 1 })).status).toBe(409);
    const q = await x.quote({ rate: 50000, vendorCost: 40000 });
    expect(q.status, JSON.stringify(q.body)).toBe(201);
    expect(q.body.data.items[0]).toMatchObject({ rate: 50000, vendorCost: 40000, mediaRateVersion: 1 });
    const l = (await request(app).get(`/api/v1/admin/leads/${x.leadId}`).set(A())).body.data;
    expect(l.items[0].mediaRate).toMatchObject({ version: 1, negotiated: 40000, clientRate: 50000 });
  });

  it("a rate that changed after the draft stops the release until the draft is saved again; a sent quote keeps its price", async () => {
    const x = await lead();
    const id = (await x.quote()).body.data.quoteId as string;
    const v1 = (await MediaRate.findById(x.inv).lean())!.versions[0]!;
    await MediaRate.updateOne({ _id: x.inv }, { $push: { versions: { ...v1, version: 2, clientRate: 60000, negotiated: 45000 } } });
    const blocked = await request(app).post(`/api/v1/admin/quotes/${id}/approve`).set(A());
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain("media rate changed");
    const again = await request(app).patch(`/api/v1/admin/quotes/${id}`).set(A()).send({ terms: "Net 15" });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body.data.items[0]).toMatchObject({ rate: 60000, vendorCost: 45000, mediaRateVersion: 2 });
    expect((await request(app).post(`/api/v1/admin/quotes/${id}/approve`).set(A())).status).toBe(200);

    await MediaRate.updateOne({ _id: x.inv }, { $set: { "versions.1.validUntil": dayPlus(-2) } });
    const sent = await request(app).get(`/api/v1/quotes/${id}`).set(bearer(client));
    expect(sent.body.data.items[0].rate).toBe(60000);
    expect(JSON.stringify(sent.body.data)).not.toMatch(/mediaRateVersion|vendorCost/);
    expect((await request(app).post(`/api/v1/quotes/${id}/decision`).set(bearer(client)).send({ decision: "approve" })).status).toBe(200);
  });
});
