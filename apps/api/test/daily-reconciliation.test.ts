import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking } from "../src/models/booking.js";
import { Invoice, Payment, ReconciliationIssue } from "../src/models/finance.js";
import { User } from "../src/models/foundation.js";
import { VendorBank } from "../src/models/vendor-kyc.js";
import { reconcile } from "../src/services/finance.js";
import { executeJob, registerDefaultJobs, stopJobRunner } from "../src/services/job-runner.js";
import { setNotificationProvider } from "../src/services/notifications.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, bookedWorkOrder, dayPlus } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-daily-rec-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string; userId: string };
let fin: { token: string; userId: string };
let vendor: { token: string; vendorId: string };
const mail: { to: string; subject: string; body: string }[] = [];

const run = () => executeJob("reconciliation");
const list = async (token = fin.token) => (await request(app).get("/api/v1/finance/reconciliation").set(bearer(token))).body.data;
async function booked(from: number) {
  const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(from), to: dayPlus(from + 29) });
  expect((await request(app).post("/api/v1/finance/invoices").set(bearer(fin.token)).send({ bookingId: x.bookingId })).status).toBe(201);
  return x.bookingId;
}
/** Breaks the record the way a bad import or a hand edit in the database would. */
const addToInvoice = (bookingId: string, n: number) => Invoice.updateOne({ bookingId }, { $inc: { total: n } });

let good: string;
let bad: string;

beforeAll(async () => {
  await startTestDb();
  registerDefaultJobs();
  admin = await createStaff(app, cfg, "admin");
  fin = await createStaff(app, cfg, "finance");
  vendor = await approvedVendor(app, admin.token);
  good = await booked(10);
  bad = await booked(40);
  setNotificationProvider({
    async send(channel, to, rendered) {
      if (channel === "email") mail.push({ to, ...rendered });
      return { providerRef: `test_${mail.length}` };
    },
  });
});
afterAll(async () => {
  stopJobRunner();
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("Daily reconciliation", () => {
  it("says it has not run yet, then checks every booking and stays quiet when all add up", async () => {
    expect(await list()).toEqual({ checkedAt: null, complete: null, issues: [] });
    expect(await run()).toMatchObject({ status: "completed", processedCount: 2 });
    const after = await list();
    expect(after).toMatchObject({ complete: true, issues: [] });
    expect(after.checkedAt).toBeTruthy();
    expect(mail.filter((m) => /add up/.test(m.subject))).toHaveLength(0);
  });

  it("lists a booking that doesn't add up, tells Finance once per run, and changes no money", async () => {
    await addToInvoice(bad, 500);
    const before = await Booking.findById(bad).lean();
    await run();
    const { issues } = await list();
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ bookingId: bad, checks: [{ name: "Invoice total equals booking total" }] });
    const sent = mail.filter((m) => /add up: 1/.test(m.subject));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toContain(bad);
    expect(sent[0]!.body).not.toContain(good);
    expect((await Booking.findById(bad).lean())!.total).toBe(before!.total);

    // Still wrong the next day: the same issue, not a second one.
    await run();
    expect(await ReconciliationIssue.countDocuments({ bookingId: bad })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "reconciliation.mismatch", entityId: bad })).toBe(1);
  });

  it("only Finance / Audit reads the list, and only for its own cities", async () => {
    expect((await request(app).get("/api/v1/finance/reconciliation")).status).toBe(401);
    expect((await request(app).get("/api/v1/finance/reconciliation").set(bearer(admin.token))).status).toBe(403);
    expect((await request(app).get("/api/v1/finance/reconciliation").set(bearer(vendor.token))).status).toBe(403);
    const other = await createStaff(app, cfg, "finance");
    await User.updateOne({ _id: other.userId }, { $set: { cityIds: ["CTY-9999"] } });
    expect((await list(other.token)).issues).toEqual([]);
    mail.length = 0;
    await run();
    expect(mail.filter((m) => /add up/.test(m.subject))).toHaveLength(1); // not the one limited to another city
    await User.updateOne({ _id: other.userId }, { $set: { status: "suspended" } });
  });

  it("closes the issue when the booking is right again and keeps it as history", async () => {
    await addToInvoice(bad, -500);
    mail.length = 0;
    await run();
    expect((await list()).issues).toEqual([]);
    expect(mail.filter((m) => /add up/.test(m.subject))).toHaveLength(0);
    expect((await ReconciliationIssue.findOne({ bookingId: bad }).lean())!.resolvedAt).toBeTruthy();
    expect(await AuditLog.countDocuments({ action: "reconciliation.resolved", entityId: bad })).toBe(1);
  });

  it("a bank changed after a payout is not a wrong payout; one paid without a verified bank is", async () => {
    const b = await Booking.findById(good).lean();
    const cost = b!.items[0]!.vendorCost;
    const paidAt = new Date(Date.now() - 86_400_000);
    const row = { bookingId: good, amount: cost, mode: "neft", paidOn: paidAt, proofFileId: "x", status: "verified", recordedBy: "a", recordedByRole: "finance", verifiedBy: "b", decidedAt: paidAt };
    await Payment.insertMany([
      { ...row, _id: "PAY-TEST-1", direction: "client_receipt", reference: "R1" },
      { ...row, _id: "PAY-TEST-2", direction: "vendor_payout", vendorId: vendor.vendorId, reference: "R2" },
    ] as never[]);
    const bankCheck = async () => (await reconcile(good)).checks.find((c) => c.name === "Vendor bank verified before payout")!;
    expect((await bankCheck()).ok).toBe(false); // no bank on file at all

    await request(app).put("/api/v1/vendors/me/bank").set(bearer(vendor.token)).send({ accountName: "Vendor A", accountNo: "123456789012", accountNoConfirm: "123456789012", ifsc: "HDFC0001234" });
    expect(await bankCheck()).toMatchObject({ ok: true, detail: expect.stringMatching(/changed after the last payout/) });
    await VendorBank.updateOne({ vendorId: vendor.vendorId }, { $set: { updatedAt: new Date(paidAt.getTime() - 1000) } }, { timestamps: false });
    expect(await bankCheck()).toMatchObject({ ok: false, detail: expect.stringMatching(/NOT verified/) });
    await Payment.deleteMany({ _id: /^PAY-TEST/ });
  });

  it("one booking that can't be checked fails the run but doesn't hide the others", async () => {
    await addToInvoice(bad, 700);
    await Booking.collection.updateOne({ _id: good as never }, { $unset: { items: "" } });
    const r = await run();
    expect(r.status).toBe("failed");
    expect(r.error).toContain(good);
    const after = await list();
    expect(after.complete).toBe(false);
    expect(after.issues.map((i: { bookingId: string }) => i.bookingId)).toEqual([bad]);
  });
});
