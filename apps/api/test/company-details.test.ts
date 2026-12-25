import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { dayIST, gstinChecks, gstWithin } from "@oohrena/shared";
import { CreditNote, Invoice } from "../src/models/finance.js";
import { Client } from "../src/models/foundation.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, bookedWorkOrder, dayPlus } from "./fixtures.js";

/** Until 24 Dec 2026 every invoice carried a made-up GSTIN and asked clients to pay into a made-up bank account. */
const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-company-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
/** The same database seen by an API in production mode. */
const live = testApp({
  UPLOAD_DIR: uploadDir, NODE_ENV: "production", MONGODB_URI: "mongodb://h/oohrena", SMTP_URL: "smtps://u:p@smtp.example.com:465", CORS_ORIGINS: "https://oohrena.example",
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"), BCRYPT_COST: 12,
}).app;
let admin: { token: string };
let admin2: { token: string };
let fin: { token: string };
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  [admin, admin2, fin] = [await createStaff(app, cfg, "admin"), await createStaff(app, cfg, "admin"), await createStaff(app, cfg, "finance")];
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const gstinFor = (state: string) => [..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c) => `${state}ABCDE1234F1Z${c}`).find(gstinChecks)!;
const details = {
  legalName: "Example Outdoor Media Pvt Ltd", gstin: gstinFor("09"),
  address: { line1: "1 Station Road", city: "Orai", stateCode: "UP", pin: "285001" },
  bank: { accountName: "Example Outdoor Media Pvt Ltd", accountNo: "123456789012", ifsc: "ABCD0123456", bankName: "Example Bank" },
};
const KEY = "/api/v1/admin/settings/company.details";
const invoice = (on: typeof app, bookingId: string) => request(on).post("/api/v1/finance/invoices").set(bearer(fin.token)).send({ bookingId });
let day = 10;
/** A booked campaign for a client registered in this state. */
async function booking(clientState?: string) {
  const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus((day += 40)), to: dayPlus(day + 29) });
  if (clientState) await Client.updateOne({ userId: x.client.user.userId }, { $set: { gstin: gstinFor(clientState) } });
  return x;
}
/** The words on a PDF: each line is a list of hex pieces inside a compressed stream. */
async function words(url: string, token = fin.token) {
  const r = await request(app).get(url).set(bearer(token)).buffer(true).parse((res, done) => {
    const parts: Buffer[] = [];
    res.on("data", (d: Buffer) => parts.push(d)).on("end", () => done(null, Buffer.concat(parts)));
  });
  expect(r.status).toBe(200);
  const raw = (r.body as Buffer).toString("latin1");
  const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => {
    try {
      return inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1");
    } catch {
      return "";
    }
  });
  const lines = [...streams.join("\n").matchAll(/\[([^\]]*)\]\s*TJ/g)].map((m) => [...m[1]!.matchAll(/<([0-9a-f]*)>/g)].map((x) => Buffer.from(x[1]!, "hex").toString("latin1")).join(""));
  return lines.join(" ").replace(/\s+/g, " ");
}
const MADE_UP = /27AAFCO0000A1Z5|50200012345678|HDFC0000123|Advertising Platform Private/;

describe("the company's real details on tax invoices", () => {
  it("without them production issues no invoice; elsewhere it is marked as a test and asks nobody to pay", async () => {
    const x = await booking();
    const refused = await invoice(live, x.bookingId);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: "COMPANY_DETAILS_MISSING", message: expect.stringMatching(/Admin → System → Company details/) });
    expect(await Invoice.countDocuments({ bookingId: x.bookingId })).toBe(0);

    const r = await invoice(app, x.bookingId);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data.supplier).toBeNull();
    const pdf = await words(`/api/v1/finance/invoices/${r.body.data.invoiceId}?format=pdf`);
    expect(pdf).toMatch(/TEST INVOICE/);
    expect(pdf).toMatch(/Do not pay anything on it/);
    expect(pdf).not.toMatch(MADE_UP);
  });

  it("an invoice made after midnight in India carries that day, not yesterday's UTC day", async () => {
    const { invoiceId } = (await invoice(app, (await booking()).bookingId)).body.data;
    await Invoice.updateOne({ _id: invoiceId }, { $set: { issuedAt: new Date("2026-12-31T19:00:00Z") } }); // 1 Jan 2027, 00:30
    const pdf = await words(`/api/v1/finance/invoices/${invoiceId}?format=pdf`);
    expect(pdf).toContain("Invoice Date 2027-01-01");
    expect(pdf).toMatch(/Generated \d{4}-\d{2}-\d{2} \d{2}:\d{2} IST/);
  });

  it("one Admin enters them, another approves; wrong ones are refused", async () => {
    const put = (value: unknown, token = admin.token) => request(app).put(KEY).set(bearer(token)).send({ value, reason: "GST certificate and cancelled cheque" });
    expect((await put(details, fin.token)).status).toBe(403);
    for (const bad of [{ ...details, gstin: gstinFor("23") }, { ...details, gstin: "27AAFCO0000A1Z5" }, { ...details, bank: { ...details.bank, accountNo: "12" } }, { ...details, address: { ...details.address, city: "Oraii" } }, { legalName: "x" }, null]) expect((await put(bad)).status, JSON.stringify(bad)).toBe(400);

    expect((await put(details)).body.data).toMatchObject({ status: "pending_approval", value: null });
    // The second Admin reads them in words, not as JSON.
    const queue = (await request(app).get("/api/v1/management/approvals?mine=true").set(bearer(admin2.token))).body.data.items as { id: string; title: string; detail: string }[];
    const waiting = queue.find((i) => i.id === "company.details")!;
    expect(waiting.title).toBe("Company details");
    for (const part of [`GSTIN: ${details.gstin}`, "Address: 1 Station Road, Orai, Uttar Pradesh, 285001", "GST certificate and cancelled cheque"]) expect(waiting.detail).toContain(part);
    expect(waiting.detail).not.toMatch(/[{}]|undefined/);
    expect((await invoice(live, (await booking()).bookingId)).status).toBe(409); // not approved yet
    expect((await request(app).post(`${KEY}/approve`).set(bearer(admin.token)).send({})).status).toBe(400);
    expect((await request(app).post(`${KEY}/approve`).set(bearer(admin2.token)).send({})).status).toBe(200);
  });

  it("an invoice carries them, and the tax follows the two states", async () => {
    const same = await invoice(live, (await booking("09")).bookingId);
    expect(same.status, JSON.stringify(same.body)).toBe(201);
    expect(same.body.data).toMatchObject({ supplier: details, isInterState: false, igst: 0, placeOfSupply: "Uttar Pradesh (09)" });
    expect(same.body.data.cgst + same.body.data.sgst).toBe(same.body.data.gst);

    const far = await booking("23");
    const other = await invoice(live, far.bookingId);
    expect(other.body.data).toMatchObject({ isInterState: true, cgst: 0, sgst: 0, igst: other.body.data.gst, placeOfSupply: "Madhya Pradesh (23)" });

    const pdf = await words(`/api/v1/finance/invoices/${other.body.data.invoiceId}?format=pdf`, far.client.token);
    for (const part of ["TAX INVOICE", details.legalName, details.gstin, details.bank.accountNo, details.bank.ifsc, "IGST"]) expect(pdf).toContain(part);
    expect(pdf).not.toMatch(MADE_UP);

    // A new address next year doesn't rewrite what was issued.
    const { overrideSettings } = await import("./helpers.js");
    await overrideSettings({ "company.details": { ...details, legalName: "New Name Pvt Ltd" } });
    expect(await words(`/api/v1/finance/invoices/${other.body.data.invoiceId}?format=pdf`)).toContain(details.legalName);

    // The credit note for a cancelled booking names the same supplier.
    expect((await request(app).post(`/api/v1/bookings/${far.bookingId}/cancel`).set(bearer(admin.token)).send({ reason: "Campaign dropped" })).status).toBe(200);
    const note = (await CreditNote.findOne({ bookingId: far.bookingId }).lean())!;
    expect(note.supplier).toMatchObject({ gstin: details.gstin, legalName: details.legalName });
    const credited = other.body.data.gst - gstWithin(note.cancellationFee);
    expect(note).toMatchObject({ cgst: 0, sgst: 0, igst: credited });
    const rs = (n: number) => `Rs. ${n.toLocaleString("en-IN")}`;
    const url = `/api/v1/finance/credit-notes/${note._id}?format=pdf`;
    const cn = await words(url);
    // Who it is for, the invoice it corrects, and the tax it takes back.
    for (const part of [
      details.gstin, gstinFor("23"), `Against Tax Invoice ${note.invoiceId} (${dayIST(other.body.data.issuedAt)})`, `Cancellation Fee ${rs(note.cancellationFee)}`, `GST in Cancellation Fee ${rs(gstWithin(note.cancellationFee))}`,
      `Taxable Value Credited ${rs(note.refundAmount - credited)}`, `IGST (18%) ${rs(credited)}`, `Amount Credited ${rs(note.refundAmount)}`,
    ]) expect(cn).toContain(part);
    // Notes from before 25 Dec 2026 have no tax lines of their own.
    await CreditNote.collection.updateOne({ _id: note._id as never }, { $unset: { taxableAmount: "", cgst: "", sgst: "", igst: "", totalCredit: "" } });
    expect(await words(url)).not.toMatch(/Taxable Value|IGST/);
    expect(cn).not.toMatch(MADE_UP);
  });
});
