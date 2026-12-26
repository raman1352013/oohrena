import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gstWithin, rupees } from "@oohrena/shared";
import { encryptString } from "../src/lib/crypto.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking } from "../src/models/booking.js";
import { Invoice, Payment } from "../src/models/finance.js";
import { Session, Vendor } from "../src/models/foundation.js";
import { ServiceWorkOrder } from "../src/models/service-work-order.js";
import { VendorBank } from "../src/models/vendor-kyc.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { PDF, approvedVendor, bookedWorkOrder, dayPlus, png } from "./fixtures.js";
import { approveInstallation, installationProof } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-fin-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string; userId: string };
let fin1: { token: string; userId: string };
let fin2: { token: string; userId: string };
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  fin1 = await createStaff(app, cfg, "finance");
  fin2 = await createStaff(app, cfg, "finance");
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const today = () => new Date().toISOString().slice(0, 10);
function pay(kind: "payments" | "vendor-payments" | "refunds", token: string, fields: Record<string, string | number>, withProof = true) {
  let r = request(app).post(`/api/v1/finance/${kind}`).set(bearer(token));
  for (const [k, v] of Object.entries({ mode: "neft", reference: `UTR${Math.floor(Math.random() * 1e9)}`, paidOn: today(), ...fields })) r = r.field(k, String(v));
  return withProof ? r.attach("file", PDF, { filename: "utr.pdf", contentType: "application/pdf" }) : r;
}
const verify = (id: string, token: string, decision = "verify", reason?: string) => request(app).post(`/api/v1/finance/payments/${id}/verify`).set(bearer(token)).send(reason ? { decision, reason } : { decision });
async function invoiced(dates: { from?: string; to?: string } = {}) {
  const x = await bookedWorkOrder(app, admin.token, vendor, dates);
  const inv = await request(app).post("/api/v1/finance/invoices").set(bearer(fin1.token)).send({ bookingId: x.bookingId });
  expect(inv.status, JSON.stringify(inv.body)).toBe(201);
  const b = await Booking.findById(x.bookingId).lean();
  return { ...x, invoice: inv.body.data, total: b!.total as number, vendorCost: b!.items[0]!.vendorCost };
}

describe("T-11 Payment recorded with evidence and verified by a second user", () => {
  it("blocks payment without proof; second Finance user verifies; maker can't verify own entry", async () => {
    const x = await invoiced();
    expect(x.invoice.invoiceId).toMatch(/^TXI-\d{4}-\d{6}$/);
    expect(x.invoice).toMatchObject({ total: x.total, advancePct: 50, advanceAmount: Math.round(x.total / 2), status: "issued" });

    expect((await pay("payments", fin1.token, { bookingId: x.bookingId, amount: 1000 }, false)).status).toBe(400);
    const p = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.invoice.advanceAmount });
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    expect(p.body.data).toMatchObject({ status: "unverified", direction: "client_receipt" });
    expect(p.body.data.paymentId).toMatch(/^PAY-\d{4}-\d{6}$/);

    const self = await verify(p.body.data.paymentId, fin1.token);
    expect(self.status).toBe(403);
    expect(self.body.error.message).toMatch(/Maker-checker/);
    expect((await verify(p.body.data.paymentId, admin.token)).status).toBe(403); // Admin can't be checker
    expect((await verify(p.body.data.paymentId, fin2.token)).body.data.status).toBe("verified");

    const rec = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin2.token))).body.data;
    expect(rec.client).toMatchObject({ received: x.invoice.advanceAmount, balanceDue: x.total - x.invoice.advanceAmount, advanceReceived: true });
    expect(await AuditLog.countDocuments({ action: "payment.verify", entityId: p.body.data.paymentId, userId: fin2.userId })).toBe(1);
  });

  it("admin can record (maker) but sees status only; clients can't touch finance", async () => {
    const x = await invoiced();
    const p = await pay("payments", admin.token, { bookingId: x.bookingId, amount: 5000 });
    expect(p.status).toBe(201);
    expect((await verify(p.body.data.paymentId, fin1.token)).body.data.status).toBe("verified");
    const st = (await request(app).get(`/api/v1/finance/bookings/${x.bookingId}/status`).set(bearer(admin.token))).body.data;
    expect(st.invoice.status).toBe("partially_paid");
    expect(JSON.stringify(st)).not.toMatch(/amount|total|received/);
    expect((await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(admin.token))).status).toBe(403);
    expect((await request(app).get("/api/v1/finance/overview").set(bearer(x.client.token))).status).toBe(403);
    expect((await pay("payments", x.client.token, { bookingId: x.bookingId, amount: 1 })).status).toBe(403);
    const mine = (await request(app).get("/api/v1/clients/me/payments").set(bearer(x.client.token))).body.data;
    expect(mine.invoices[0].invoiceId).toBe(x.invoice.invoiceId);
    expect(mine.payments[0]).toMatchObject({ status: "verified", amount: 5000 });
    expect(JSON.stringify(mine)).not.toMatch(/recordedBy|proofFileId/);
  });

  it("refuses over-collection beyond the invoice", async () => {
    const x = await invoiced();
    expect((await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.total + 100 })).status).toBe(409);
  });
});

describe("Vendor payable, commission and reconciliation", () => {
  it("payable becomes due after verified proof, is paid out with maker-checker, and the statement balances", async () => {
    const x = await invoiced();
    let pv = (await request(app).get("/api/v1/vendors/me/payables").set(bearer(vendor.token))).body.data.payables.find((p: { bookingId: string }) => p.bookingId === x.bookingId);
    expect(pv).toMatchObject({ amount: x.vendorCost, gst: 0, status: "pending" }); // vendor has no GSTIN → no GST on payable
    expect((await pay("vendor-payments", fin1.token, { bookingId: x.bookingId, vendorId: vendor.vendorId, amount: 100 })).status).toBe(409); // not due yet

    // Execution evidence: proof uploaded and verified → payable due.
    const proof = await installationProof(app, vendor.token, x.woId, x.inv);
    expect((await approveInstallation(app, admin.token, proof.body.data.submissionId)).status).toBe(200);
    pv = (await request(app).get("/api/v1/vendors/me/payables").set(bearer(vendor.token))).body.data.payables.find((p: { bookingId: string }) => p.bookingId === x.bookingId);
    expect(pv.status).toBe("due");

    // Test report 14 Dec: no payout to an unverified bank, and none beyond what the client has paid.
    const payout = () => pay("vendor-payments", fin1.token, { bookingId: x.bookingId, vendorId: vendor.vendorId, amount: x.vendorCost });
    await request(app).put("/api/v1/vendors/me/bank").set(bearer(vendor.token)).send({ accountName: "Vendor A", accountNo: "123456789012", accountNoConfirm: "123456789012", ifsc: "HDFC0001234" });
    let rec0 = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec0.vendors[0].payoutBlockers).toEqual(["Vendor's bank account is not verified", "Client payments received don't cover a payout yet"]);
    let blocked = await payout();
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/bank account/);
    expect((await request(app).post(`/api/v1/finance/vendors/${vendor.vendorId}/bank/verify`).set(bearer(fin2.token)).send({})).status).toBe(200);
    blocked = await payout();
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/client has paid/);
    const advance = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.vendorCost - 1 });
    await verify(advance.body.data.paymentId, fin2.token);
    expect((await payout()).status).toBe(409); // one rupee short
    rec0 = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec0.vendors[0]).toMatchObject({ payoutBlockers: [], balance: x.vendorCost, payoutNow: x.vendorCost - 1 }); // the form suggests what the client's money covers
    const full = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.total - (x.vendorCost - 1) });
    await verify(full.body.data.paymentId, fin2.token);
    rec0 = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec0.vendors[0]).toMatchObject({ payoutBlockers: [], payoutNow: x.vendorCost });

    const out = await payout();
    expect(out.status, JSON.stringify(out.body)).toBe(201);
    // Recorded, not verified yet: Finance sees why there is nothing more to pay.
    rec0 = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec0.vendors[0]).toMatchObject({ payoutBlockers: [`A payout of ${rupees(x.vendorCost)} waits for verification`], payoutNow: 0 });
    await verify(out.body.data.paymentId, fin2.token);

    const rec = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec.vendors[0]).toMatchObject({ payable: x.vendorCost, paid: x.vendorCost, balance: 0, status: "paid" });
    expect(rec.client).toMatchObject({ billed: x.total, received: x.total, balanceDue: 0 });
    const b = await Booking.findById(x.bookingId).lean();
    expect(rec.platform.commission).toBe((b!.subtotal as number) - x.vendorCost);
    expect(rec.platform.commission + x.vendorCost + rec.platform.serviceFee + rec.platform.outputGst).toBe(x.total); // ties out
    expect(rec.checks.every((c: { ok: boolean }) => c.ok)).toBe(true);

    // Other vendor sees nothing of it.
    const other = await approvedVendor(app, admin.token);
    expect((await request(app).get("/api/v1/vendors/me/payables").set(bearer(other.token))).body.data.payables).toEqual([]);

    const csv = await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}?format=csv`).set(bearer(fin1.token));
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(csv.text).toContain(`Client received (verified),${x.total}`);
    const pdf = await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}?format=pdf`).set(bearer(fin1.token)).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
    expect(await AuditLog.countDocuments({ action: "finance.export", entityId: x.bookingId })).toBe(2);
  });
});

describe("An invoice is late from the day after its due date", () => {
  it("due today: not overdue in the overview, the booking list or the exceptions; a day later it is", async () => {
    const x = await invoiced();
    const late = async () => {
      const [ov, list, ex] = await Promise.all(["/finance/overview", "/finance/bookings", "/reports/exceptions"].map((u) => request(app).get(`/api/v1${u}`).set(bearer(fin1.token))));
      return {
        overview: ov!.body.data.overdueInvoices as number,
        booking: list!.body.data.find((b: { bookingId: string }) => b.bookingId === x.bookingId).overdue as boolean,
        exception: JSON.stringify(ex!.body.data).includes(x.invoice.invoiceId),
      };
    };
    const due = (n: number) => Invoice.updateOne({ _id: x.invoice.invoiceId }, { $set: { dueDate: new Date(`${dayPlus(n)}T00:00:00Z`) } });
    await due(0);
    const today = await late();
    expect(today).toMatchObject({ booking: false, exception: false });
    await due(-1);
    expect(await late()).toEqual({ overview: today.overview + 1, booking: true, exception: true });
  });
});

describe("Refunds follow the cancellation rule", () => {
  it("refund is capped by the rule and linked to it", async () => {
    const x = await invoiced();
    const p = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.total });
    await verify(p.body.data.paymentId, fin2.token);
    expect((await pay("refunds", fin1.token, { bookingId: x.bookingId, amount: 100, reason: "test" })).status).toBe(409); // not cancelled
    const c = await request(app).post(`/api/v1/bookings/${x.bookingId}/cancel`).set(bearer(x.client.token)).send({ reason: "Campaign dropped" });
    const { refundable, rule } = c.body.data.cancellation;
    expect((await pay("refunds", fin1.token, { bookingId: x.bookingId, amount: refundable + 500, reason: "Cancellation refund" })).status).toBe(409);
    const ok = await pay("refunds", fin1.token, { bookingId: x.bookingId, amount: refundable, reason: "Cancellation refund" });
    expect(ok.status).toBe(201);
    expect(ok.body.data.ruleApplied).toContain(rule);
    await verify(ok.body.data.paymentId, fin2.token);
    const rec = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec.client).toMatchObject({ refunded: refundable, balanceDue: rec.client.billed - (x.total - refundable) });
    expect(rec.checks.every((c2: { ok: boolean }) => c2.ok)).toBe(true);
  });

  it("someone who paid only the advance still pays the fee: the refund is what they paid less the fee", async () => {
    const x = await invoiced({ from: dayPlus(40), to: dayPlus(69) }); // 30+ days before start: 10%
    const p = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.invoice.advanceAmount });
    await verify(p.body.data.paymentId, fin2.token);
    const paid = x.invoice.advanceAmount as number;
    const before = (await request(app).get(`/api/v1/bookings/${x.bookingId}/cancellation`).set(bearer(x.client.token))).body.data;
    expect(before).toMatchObject({ received: paid, refund: Math.max(0, paid - before.fee) });
    const c = await request(app).post(`/api/v1/bookings/${x.bookingId}/cancel`).set(bearer(x.client.token)).send({ reason: "Campaign dropped" });
    const { fee } = c.body.data.cancellation as { fee: number };
    const owed = paid - fee;
    expect(owed).toBeGreaterThan(0);
    const row = (await request(app).get("/api/v1/finance/refunds/pending").set(bearer(fin1.token))).body.data.find((r: { bookingId: string }) => r.bookingId === x.bookingId);
    expect(row).toMatchObject({ received: paid, fee, owed });

    const over = await pay("refunds", fin1.token, { bookingId: x.bookingId, amount: paid, reason: "Cancellation refund" });
    expect(over.status).toBe(409);
    expect(over.body.error.message).toContain(`At most ${rupees(owed)} can be refunded`);
    const ok = await pay("refunds", fin1.token, { bookingId: x.bookingId, amount: owed, reason: "Cancellation refund" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    await verify(ok.body.data.paymentId, fin2.token);
    const rec = (await request(app).get(`/api/v1/finance/reconciliation/${x.bookingId}`).set(bearer(fin1.token))).body.data;
    expect(rec.client).toMatchObject({ billed: fee, received: paid, refunded: owed, balanceDue: 0 }); // OOHRENA keeps exactly the fee
    expect(rec.checks.every((c2: { ok: boolean }) => c2.ok)).toBe(true);
  });

  it("a cancelled booking earns its fee less the work already done, not the campaign's commission", async () => {
    const owner = await approvedVendor(app, admin.token);
    await Vendor.updateOne({ _id: owner.vendorId }, { $set: { gstin: "23ABCDE1234F1Z5" } });
    const x = await bookedWorkOrder(app, admin.token, owner, { from: dayPlus(40), to: dayPlus(69) });
    const line = (category: string, cost: number) => ({
      lineId: category, category, itemId: "SVC-1", itemName: category, unit: "per_site", spec: "-", rateCardId: "RC-1", rateVersion: 1, applicationId: "OPA-1", partnerVendorId: "VEN-PRINTER",
      inventoryId: x.inv, qty: 1, unitPrice: cost, procurement: cost, gstPct: 18, amount: cost, cost,
    });
    await Booking.updateOne({ _id: x.bookingId }, { $set: { services: [line("printing", 4000), line("execution", 1500)] } });
    const order = (type: "design" | "printing" | "installation", status: "completed" | "in_progress") =>
      ServiceWorkOrder.create({ _id: `SWO-TEST-${type}`, type, status, bookingId: x.bookingId, inventoryIds: [x.inv], vendorId: "VEN-PRINTER", partnerApplicationId: "OPA-1", createdBy: admin.userId });
    await Promise.all([order("design", "completed"), order("printing", "in_progress"), order("installation", "in_progress")]);

    const c = await request(app).post(`/api/v1/bookings/${x.bookingId}/cancel`).set(bearer(x.client.token)).send({ reason: "Campaign dropped" });
    const { fee } = c.body.data.cancellation as { fee: number };
    const gst = gstWithin(fee);
    const url = `/api/v1/finance/reconciliation/${x.bookingId}`;
    const rec = async () => (await request(app).get(url).set(bearer(fin1.token))).body.data;
    // The artwork was ready but no priced work was finished, and the unpaid media owner's payable is cancelled.
    expect(await rec()).toMatchObject({
      client: { billed: fee, billedGst: gst },
      platform: { commission: 0, serviceFee: 0, cancellationFee: fee - gst, workCost: 0, outputGst: gst, inputGst: 0, netGst: gst, grossMargin: fee - gst },
    });

    // The printer had finished, and the media owner was already paid something: both are costs of this booking.
    await ServiceWorkOrder.updateOne({ _id: "SWO-TEST-printing" }, { $set: { status: "completed" } });
    await Payment.create({ _id: "PAY-TEST-1", direction: "vendor_payout", bookingId: x.bookingId, vendorId: owner.vendorId, amount: 1000, mode: "neft", reference: "UTR-T1", paidOn: new Date(), proofFileId: "F1", status: "verified", recordedBy: "a", recordedByRole: "finance" });
    const r = await rec();
    const owed = (await Booking.findById(x.bookingId).lean())!.items[0]!.vendorCost;
    const inputGst = r.vendors[0].payableGst as number;
    expect(inputGst).toBeGreaterThan(0);
    expect(r.platform).toMatchObject({ workCost: owed + 4000, inputGst, netGst: gst - inputGst, grossMargin: fee - gst - owed - 4000 });
    const csv = (await request(app).get(`${url}?format=csv`).set(bearer(fin1.token))).text;
    expect(csv).toContain(`Cancellation fee (before GST),${fee - gst}`);
    expect(csv).not.toContain("Commission");
    expect((await request(app).get(`${url}?format=pdf`).set(bearer(fin1.token))).status).toBe(200);

    // The revenue report counts the same fee and the same cost: here for the only booking of April 2031.
    await Booking.collection.updateOne({ _id: x.bookingId as never }, { $set: { createdAt: new Date("2031-04-10T06:00:00Z") } });
    const month = { bookingValue: fee, commission: 0, serviceFee: 0, cancellationFee: fee - gst, cancelledCost: owed + 4000 };
    const report = (await request(app).get("/api/v1/reports/revenue?from=2031-04-01&to=2031-04-30").set(bearer(fin1.token))).body.data;
    expect(report).toMatchObject({ ...month, byMonth: [{ month: "2031-04", ...month, gst }] });
  });

  it("F10: the pending list and the overview count match; a verified refund clears it", async () => {
    const pendingIds = async () => (await request(app).get("/api/v1/finance/refunds/pending").set(bearer(fin1.token))).body.data.map((r: { bookingId: string }) => r.bookingId);
    const x = await invoiced();
    const p = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: x.total });
    await verify(p.body.data.paymentId, fin2.token);
    const c = await request(app).post(`/api/v1/bookings/${x.bookingId}/cancel`).set(bearer(x.client.token)).send({ reason: "Campaign dropped" });
    const { refundable } = c.body.data.cancellation;
    const rows = (await request(app).get("/api/v1/finance/refunds/pending").set(bearer(fin1.token))).body.data;
    expect(rows.find((r: { bookingId: string }) => r.bookingId === x.bookingId)).toMatchObject({ owed: refundable, refunded: 0 });
    const ov = (await request(app).get("/api/v1/finance/overview").set(bearer(fin1.token))).body.data;
    expect(ov.refundsPending).toBe(rows.length);
    expect(ov.banksToVerify).toBe((await request(app).get("/api/v1/finance/vendor-banks").set(bearer(fin1.token))).body.data.length);

    const ref = await pay("refunds", fin1.token, { bookingId: x.bookingId, amount: refundable, reason: "Cancellation refund" });
    expect((await request(app).get("/api/v1/finance/refunds/pending").set(bearer(fin1.token))).body.data.find((r: { bookingId: string }) => r.bookingId === x.bookingId)).toMatchObject({ awaitingVerification: refundable });
    expect((await verify(ref.body.data.paymentId, fin1.token)).status).toBe(403); // maker can't check
    await verify(ref.body.data.paymentId, fin2.token);
    expect(await pendingIds()).not.toContain(x.bookingId);
    const cl = await registerClient(app);
    expect((await request(app).get("/api/v1/finance/refunds/pending").set(bearer(cl.token))).status).toBe(403);
  });
});

describe("Payment edits are fully logged; no edits after verification", () => {
  it("records old/new value, user and time", async () => {
    const x = await invoiced();
    const p = (await pay("payments", fin1.token, { bookingId: x.bookingId, amount: 2000, reference: "UTR-OLD-1" })).body.data;
    expect((await request(app).patch(`/api/v1/finance/payments/${p.paymentId}`).set(bearer(fin1.token)).send({ reference: "UTR-NEW-1" })).status).toBe(400); // reason required
    await request(app).patch(`/api/v1/finance/payments/${p.paymentId}`).set(bearer(fin1.token)).send({ reference: "UTR-NEW-1", reason: "Typo in UTR" });
    const h = (await request(app).get(`/api/v1/finance/payments/${p.paymentId}/history`).set(bearer(fin2.token))).body.data;
    // History starts with the record itself, and names who did each step.
    expect(h[0]).toMatchObject({ field: "created", new: 2000, changedBy: fin1.userId });
    expect(h[0].changedByName).toBeTruthy();
    expect(h[1]).toMatchObject({ field: "reference", old: "UTR-OLD-1", new: "UTR-NEW-1", changedBy: fin1.userId, reason: "Typo in UTR" });
    expect(h[1].at).toBeTruthy();
    const list = (await request(app).get(`/api/v1/finance/payments?bookingId=${x.bookingId}`).set(bearer(fin2.token))).body.data;
    expect(list.find((r: { paymentId: string }) => r.paymentId === p.paymentId).recordedByName).toBeTruthy();
    await verify(p.paymentId, fin2.token);
    expect((await request(app).patch(`/api/v1/finance/payments/${p.paymentId}`).set(bearer(fin1.token)).send({ amount: 1, reason: "change after verify" })).status).toBe(409);
  });
});

describe("Bank details", () => {
  it("full account number only for Finance, every view logged", async () => {
    await request(app).put("/api/v1/vendors/me/bank").set(bearer(vendor.token)).send({ accountName: "Vendor A", accountNo: "123456789012", accountNoConfirm: "123456789012", ifsc: "HDFC0001234" });
    const f = await request(app).get(`/api/v1/finance/vendors/${vendor.vendorId}/bank`).set(bearer(fin1.token));
    expect(f.body.data.accountNo).toBe("123456789012");
    expect(await AuditLog.countDocuments({ action: "vendor.bank.view", entityId: vendor.vendorId })).toBe(1);
    expect((await request(app).get(`/api/v1/finance/vendors/${vendor.vendorId}/bank`).set(bearer(admin.token))).status).toBe(403);
    const c = await registerClient(app);
    expect((await request(app).get(`/api/v1/finance/vendors/${vendor.vendorId}/bank`).set(bearer(c.token))).status).toBe(403);
  });

  it("F9: Finance lists unverified bank accounts (masked), verifies one, and it moves to verified", async () => {
    await request(app).put("/api/v1/vendors/me/bank").set(bearer(vendor.token)).send({ accountName: "Vendor A", accountNo: "123456789012", accountNoConfirm: "123456789012", ifsc: "HDFC0001234" });
    const list = async (status: string) => (await request(app).get(`/api/v1/finance/vendor-banks?status=${status}`).set(bearer(fin1.token))).body.data as { vendorId: string; accountMasked: string; verified: boolean }[];
    const row = (await list("unverified")).find((b) => b.vendorId === vendor.vendorId);
    expect(row).toMatchObject({ accountMasked: "XXXX9012", verified: false });
    expect(JSON.stringify(row)).not.toContain("123456789012");
    expect((await request(app).post(`/api/v1/finance/vendors/${vendor.vendorId}/bank/verify`).set(bearer(fin1.token))).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "vendor.bank.verify", entityId: vendor.vendorId })).toBeGreaterThan(0);
    expect((await list("unverified")).some((b) => b.vendorId === vendor.vendorId)).toBe(false);
    expect((await list("verified")).find((b) => b.vendorId === vendor.vendorId)?.verified).toBe(true);
    expect((await request(app).get("/api/v1/finance/vendor-banks").set(bearer(vendor.token))).status).toBe(403);
  });
});

describe("Bank change and duplicate accounts (test report 14 Dec)", () => {
  const bank = (token: string, o: Record<string, string> = {}) =>
    request(app).put("/api/v1/vendors/me/bank").set(bearer(token)).send({ accountName: "Raman Kumar", accountNo: "555566667777", accountNoConfirm: "555566667777", ifsc: "SBIN0004321", ...o });

  it("needs the account number twice, and the password again to change an existing account", async () => {
    const v = await approvedVendor(app, admin.token);
    const typo = await bank(v.token, { accountNoConfirm: "555566667778" });
    expect(typo.status).toBe(400);
    expect(typo.body.error.details.fieldErrors.accountNoConfirm).toEqual(["Account numbers don't match"]);
    expect((await bank(v.token)).status).toBe(200); // first account: no re-check

    await Session.updateMany({}, { $set: { reauthAt: new Date(Date.now() - 60 * 60_000) } });
    try {
      const stale = await bank(v.token, { accountNo: "999988887777", accountNoConfirm: "999988887777" });
      expect(stale.status).toBe(401);
      expect(stale.body.error.code).toBe("REAUTH_REQUIRED");
      expect((await request(app).get("/api/v1/vendors/me/bank").set(bearer(v.token))).body.data.accountNo).toMatch(/7777$/);
    } finally {
      await Session.updateMany({}, { $set: { reauthAt: new Date() } });
    }
    const changed = await bank(v.token, { accountNo: "999988887766", accountNoConfirm: "999988887766" });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ verified: false });
  });

  it("flags the same holder name + IFSC across vendors and needs a review note to verify", async () => {
    const a = await approvedVendor(app, admin.token);
    const b = await approvedVendor(app, admin.token);
    await bank(a.token, { accountName: "Shared Holder", accountNo: "111122223333", accountNoConfirm: "111122223333", ifsc: "HDFC0009999" });
    await bank(b.token, { accountName: "shared  holder", accountNo: "444455556666", accountNoConfirm: "444455556666", ifsc: "HDFC0009999" });
    const list = (await request(app).get("/api/v1/finance/vendor-banks?status=all").set(bearer(fin1.token))).body.data as { vendorId: string; duplicateFlags: string[] }[];
    expect(list.find((r) => r.vendorId === a.vendorId)?.duplicateFlags).toEqual([`Same holder name and IFSC as ${b.vendorId}`]);

    const noNote = await request(app).post(`/api/v1/finance/vendors/${a.vendorId}/bank/verify`).set(bearer(fin1.token)).send({});
    expect(noNote.status).toBe(409);
    expect(noNote.body.error.details.duplicateFlags).toHaveLength(1);
    const ok = await request(app).post(`/api/v1/finance/vendors/${a.vendorId}/bank/verify`).set(bearer(fin1.token)).send({ duplicateReviewNote: "Called both; family business, two firms" });
    expect(ok.status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "vendor.bank.verify", entityId: a.vendorId, reason: "Called both; family business, two firms" })).toBe(1);

    // The same account number under another vendor is flagged too.
    await bank(b.token, { accountName: "Other Name", accountNo: "111122223333", accountNoConfirm: "111122223333", ifsc: "ICIC0001111" });
    const again = (await request(app).get("/api/v1/finance/vendor-banks?status=all").set(bearer(fin1.token))).body.data as { vendorId: string; duplicateFlags: string[] }[];
    expect(again.find((r) => r.vendorId === b.vendorId)?.duplicateFlags).toEqual([`Same account number as ${a.vendorId}`]);
  });

  it("one account number that can't be read any more doesn't hide the others; it is marked and can't be verified (UAT U2)", async () => {
    const a = await approvedVendor(app, admin.token);
    const b = await approvedVendor(app, admin.token);
    await bank(a.token, { accountName: "Readable Holder", accountNo: "777788889999", accountNoConfirm: "777788889999", ifsc: "HDFC0007777" });
    await bank(b.token, { accountName: "Old Key Holder", accountNo: "222233334444", accountNoConfirm: "222233334444", ifsc: "ICIC0002222" });
    await VendorBank.updateOne({ vendorId: b.vendorId }, { $set: { accountNoEnc: encryptString(Buffer.alloc(32, 9), "222233334444") } });

    const res = await request(app).get("/api/v1/finance/vendor-banks?status=all").set(bearer(fin1.token));
    expect(res.status).toBe(200);
    const list = res.body.data as { vendorId: string; duplicateFlags: string[] }[];
    expect(list.find((r) => r.vendorId === a.vendorId)?.duplicateFlags).toEqual([]);
    expect(list.find((r) => r.vendorId === b.vendorId)?.duplicateFlags).toEqual(["Account number can't be read: the vendor has to enter it again"]);

    const view = await request(app).get(`/api/v1/finance/vendors/${b.vendorId}/bank`).set(bearer(fin1.token));
    expect(view.status).toBe(409);
    expect(view.body.error.message).toMatch(/can't be read/);
    const verify = await request(app).post(`/api/v1/finance/vendors/${b.vendorId}/bank/verify`).set(bearer(fin1.token)).send({ duplicateReviewNote: "Checked by phone" });
    expect(verify.status).toBe(409);
    expect((await request(app).get(`/api/v1/finance/vendors/${a.vendorId}/bank`).set(bearer(fin1.token))).body.data.accountNo).toBe("777788889999");

    // The vendor enters it again: everything works.
    expect((await bank(b.token, { accountName: "Old Key Holder", accountNo: "222233334444", accountNoConfirm: "222233334444", ifsc: "ICIC0002222" })).status).toBe(200);
    expect((await request(app).post(`/api/v1/finance/vendors/${b.vendorId}/bank/verify`).set(bearer(fin1.token)).send({})).status).toBe(200);
  });
});

describe("T-048 Duplicate payment references are refused", () => {
  it("blocks a reused reference (case and spaces ignored), frees it after rejection, and checks edits too", async () => {
    const x = await invoiced();
    const first = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: 1000, reference: "UTR-DUP-777" });
    expect(first.status).toBe(201);

    const again = await pay("payments", fin1.token, { bookingId: x.bookingId, amount: 1000, reference: " utr dup 777 " });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("DUPLICATE_REFERENCE");

    // Another booking can't reuse it either.
    const y = await invoiced();
    expect((await pay("payments", fin1.token, { bookingId: y.bookingId, amount: 1000, reference: "UTR-DUP-777" })).body.error.code).toBe("DUPLICATE_REFERENCE");

    // Editing another payment onto the same reference is refused.
    const other = (await pay("payments", fin1.token, { bookingId: y.bookingId, amount: 500, reference: "UTR-OTHER-1" })).body.data;
    const edit = await request(app).patch(`/api/v1/finance/payments/${other.paymentId}`).set(bearer(fin1.token)).send({ reference: "utr-dup-777", reason: "Fix reference" });
    expect(edit.status).toBe(409);

    // Once the first entry is rejected the reference can be recorded again.
    expect((await verify(first.body.data.paymentId, fin2.token, "reject", "Wrong UTR attached")).status).toBe(200);
    expect((await pay("payments", fin1.token, { bookingId: x.bookingId, amount: 1000, reference: "UTR-DUP-777" })).status).toBe(201);
  });
});
