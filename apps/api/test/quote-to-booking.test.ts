import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Quote } from "../src/models/booking.js";
import { approvedVendor, dayPlus, liveListing } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

const { app, cfg } = testApp();
let admin = "";
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  vendor = await approvedVendor(app, admin);
});
afterAll(stopTestDb);

/** A quote the client has approved, not yet booked. */
async function approvedQuote() {
  const A = bearer(admin);
  const inv = await liveListing(app, vendor.token, admin);
  await request(app).patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`).set(bearer(vendor.token)).send({ mode: "managed" });
  const client = await registerClient(app);
  const [from, to] = [dayPlus(10), dayPlus(39)];
  const leadId = (await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [inv], from, to, requirement: "F4 quote to booking" })).body.data.leadId;
  await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A).send({ status: "under_review" });
  await request(app).post(`/api/v1/admin/leads/${leadId}/assign`).set(A).send({ vendorId: vendor.vendorId });
  const quoteId = (await request(app).post("/api/v1/admin/quotes").set(A).send({ leadId, items: [{ inventoryId: inv, from, to }] })).body.data.quoteId;
  await request(app).post(`/api/v1/admin/quotes/${quoteId}/approve`).set(A);
  expect((await request(app).post(`/api/v1/quotes/${quoteId}/decision`).set(bearer(client.token)).send({ decision: "approve" })).status).toBe(200);
  return { client, leadId, quoteId: quoteId as string };
}

describe("F4 approved quote to booking", () => {
  it("shows in the Admin queue and as approved on the client's inquiry, then books and the lead turns Won", async () => {
    const x = await approvedQuote();
    const queue = (await request(app).get("/api/v1/admin/bookings/awaiting").set(bearer(admin))).body.data;
    expect(queue.find((q: { quoteId: string }) => q.quoteId === x.quoteId)).toMatchObject({ leadId: x.leadId, pastValidity: false });
    const mine = (await request(app).get("/api/v1/leads").set(bearer(x.client.token))).body.data;
    expect(mine.find((l: { leadId: string }) => l.leadId === x.leadId)).toMatchObject({ status: "quoted", quoteApproved: true });
    expect(mine[0].city).toBeTruthy(); // #27: site inquiry shows the site's city

    const b = await request(app).post("/api/v1/admin/bookings").set(bearer(admin)).send({ quoteId: x.quoteId });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect((await request(app).get("/api/v1/admin/bookings/awaiting").set(bearer(admin))).body.data.some((q: { quoteId: string }) => q.quoteId === x.quoteId)).toBe(false);
    const after = (await request(app).get("/api/v1/leads").set(bearer(x.client.token))).body.data.find((l: { leadId: string }) => l.leadId === x.leadId);
    expect(after).toMatchObject({ status: "won", quoteApproved: false });

    // F5: the booking's media work order shows in the Admin work order list.
    const wo = await request(app).post(`/api/v1/admin/bookings/${b.body.data.bookingId}/work-order`).set(bearer(admin)).send({ instructions: "Mount and upload proof" });
    const list = (await request(app).get("/api/v1/admin/bookings/work-orders").set(bearer(admin))).body.data;
    expect(list.find((w: { workOrderId: string }) => w.workOrderId === wo.body.data[0].workOrderId)).toMatchObject({ bookingId: b.body.data.bookingId, vendorId: vendor.vendorId });
    expect((await request(app).get("/api/v1/admin/bookings/work-orders").set(bearer(x.client.token))).status).toBe(403);
  });

  it("a quote past its validity can't be booked (409) and is marked in the queue", async () => {
    const x = await approvedQuote();
    await Quote.updateOne({ _id: x.quoteId }, { $set: { validUntil: new Date(Date.now() - 3 * 86400_000) } });
    const queue = (await request(app).get("/api/v1/admin/bookings/awaiting").set(bearer(admin))).body.data;
    expect(queue.find((q: { quoteId: string }) => q.quoteId === x.quoteId)?.pastValidity).toBe(true);
    const b = await request(app).post("/api/v1/admin/bookings").set(bearer(admin)).send({ quoteId: x.quoteId });
    expect(b.status).toBe(409);
    expect(b.body.error.message).toMatch(/valid until/);
  });

  it("only Admin sees the queue", async () => {
    const c = await registerClient(app);
    expect((await request(app).get("/api/v1/admin/bookings/awaiting").set(bearer(c.token))).status).toBe(403);
  });
});
