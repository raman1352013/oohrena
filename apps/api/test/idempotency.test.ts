import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Booking } from "../src/models/booking.js";
import { Payment } from "../src/models/finance.js";
import { IdempotencyRecord } from "../src/models/idempotency.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { PDF, approvedVendor, bookedWorkOrder, dayPlus, liveListing } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-idem-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string };
let fin: { token: string };
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  fin = await createStaff(app, cfg, "finance");
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const A = () => bearer(admin.token);

/** Listing → inquiry → quote → client approval, stopping before the booking. */
async function approvedQuote() {
  const inv = await liveListing(app, vendor.token, admin.token);
  await request(app).patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`).set(bearer(vendor.token)).send({ mode: "managed" });
  const client = await registerClient(app);
  const from = dayPlus(10);
  const to = dayPlus(39);
  const leadId = (await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [inv], from, to, requirement: "Idempotency test campaign" })).body.data.leadId;
  await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A()).send({ status: "under_review" });
  await request(app).post(`/api/v1/admin/leads/${leadId}/assign`).set(A()).send({ vendorId: vendor.vendorId });
  const quoteId = (await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId, items: [{ inventoryId: inv, from, to, production: 1000, installation: 1000 }] })).body.data.quoteId as string;
  await request(app).post(`/api/v1/admin/quotes/${quoteId}/approve`).set(A());
  await request(app).post(`/api/v1/quotes/${quoteId}/decision`).set(bearer(client.token)).send({ decision: "approve" });
  return quoteId;
}

const book = (quoteId: string, key?: string) => {
  const r = request(app).post("/api/v1/admin/bookings").set(A());
  return (key ? r.set("Idempotency-Key", key) : r).send({ quoteId });
};

function pay(bookingId: string, fields: Record<string, string>, key?: string, file = PDF) {
  let r = request(app).post("/api/v1/finance/payments").set(bearer(fin.token));
  if (key) r = r.set("Idempotency-Key", key);
  for (const [k, v] of Object.entries({ bookingId, mode: "neft", paidOn: new Date().toISOString().slice(0, 10), ...fields })) r = r.field(k, v);
  return r.attach("file", file, { filename: "utr.pdf", contentType: "application/pdf" });
}

describe("Idempotency-Key on money and booking writes", () => {
  it("booking: the same key replays the first response (one booking); without a key a repeat is a 409", async () => {
    const quoteId = await approvedQuote();
    const first = await book(quoteId, `book-${quoteId}`);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const again = await book(quoteId, `book-${quoteId}`);
    expect(again.status).toBe(201);
    expect(again.headers["idempotency-replayed"]).toBe("true");
    expect(again.body.data.bookingId).toBe(first.body.data.bookingId);
    expect(await Booking.countDocuments({ quoteId })).toBe(1);
    expect((await book(quoteId)).status).toBe(409);
  });

  it("payment: replay records once; the same key with a different request is 409 IDEMPOTENCY_CONFLICT", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    await request(app).post("/api/v1/finance/invoices").set(bearer(fin.token)).send({ bookingId: x.bookingId });
    const key = "pay-test-0001-abcdef";
    const a = await pay(x.bookingId, { amount: "1000", reference: "UTR111222333" }, key);
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    const b = await pay(x.bookingId, { amount: "1000", reference: "UTR111222333" }, key);
    expect(b.status).toBe(201);
    expect(b.body.data.paymentId).toBe(a.body.data.paymentId);
    expect(await Payment.countDocuments({ bookingId: x.bookingId })).toBe(1);
    const c = await pay(x.bookingId, { amount: "2000", reference: "UTR111222333" }, key);
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await IdempotencyRecord.countDocuments({ key, state: "done" })).toBe(1);
  });

  it("a failed request frees the key, so a corrected retry with the same key goes through", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    await request(app).post("/api/v1/finance/invoices").set(bearer(fin.token)).send({ bookingId: x.bookingId });
    const key = "pay-test-0002-abcdef";
    const tooMuch = await pay(x.bookingId, { amount: "99999999", reference: "UTR444555666" }, key);
    expect(tooMuch.status).toBe(409); // over-collection is refused by the finance rules
    expect(await IdempotencyRecord.countDocuments({ key })).toBe(0);
    const ok = await pay(x.bookingId, { amount: "1000", reference: "UTR444555666" }, key);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
  });

  it("a malformed key is 400; no key keeps the old behaviour", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    await request(app).post("/api/v1/finance/invoices").set(bearer(fin.token)).send({ bookingId: x.bookingId });
    expect((await pay(x.bookingId, { amount: "1000", reference: "UTR777888999" }, "bad key!")).status).toBe(400);
    expect((await pay(x.bookingId, { amount: "1000", reference: "UTR777888000" })).status).toBe(201);
  });
});
