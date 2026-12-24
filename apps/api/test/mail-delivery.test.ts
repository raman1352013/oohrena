import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { NotificationChannel, NotificationEvent } from "@oohrena/shared";
import { withTransaction } from "../src/lib/tx.js";
import { Vendor } from "../src/models/foundation.js";
import { Notification } from "../src/models/notification.js";
import { ConsoleNotificationProvider, notify, retryFailedNotifications, setNotificationProvider, type NotificationProvider } from "../src/services/notifications.js";
import { bearer, createStaff, panFor, registerClient, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";
import { PDF, dayPlus } from "./fixtures.js";

/** Launch rehearsal, 24 Dec 2026: with a mail server that didn't answer, an inquiry took 90 s and an approval 30 s. */
const { app, cfg } = testApp();
let admin = "";

/** A mail server that answers only when the test says so. */
class HeldProvider implements NotificationProvider {
  sentTo: string[] = [];
  private open: (() => void)[] = [];
  constructor(private error?: string) {}
  async send(_c: NotificationChannel, to: string) {
    await new Promise<void>((r) => this.open.push(r));
    if (this.error) throw new Error(this.error);
    this.sentTo.push(to);
    return { providerRef: `held-${to}` };
  }
  answer() {
    this.open.splice(0).forEach((r) => r());
  }
}
/** Notes what the rest of the system can see at the moment the mail leaves. */
class LookingProvider implements NotificationProvider {
  seen: unknown[] = [];
  constructor(private look: () => Promise<unknown>) {}
  async send() {
    this.seen.push(await this.look());
    return { providerRef: "ok" };
  }
}
const rowsOf = (event: NotificationEvent) => Notification.find({ event }).sort({ _id: 1 }).lean();
const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 100 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 50));
  expect(await ok()).toBe(true);
};
const to = [{ userId: "USR-MAIL", email: "someone@example.com" }];
const booking = { bookingId: "BK-2026-009998", start: "2027-01-01", end: "2027-01-31" };

beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  await createStaff(app, cfg, "admin");
  await createStaff(app, cfg, "admin");
});
afterEach(() => setNotificationProvider(new ConsoleNotificationProvider()));
afterAll(async () => {
  await stopTestDb();
});

describe("email never holds up the work it is about", () => {
  it("a client's inquiry doesn't wait for a mail server that isn't answering; the emails go out when it does", async () => {
    const client = await registerClient(app);
    const mail = new HeldProvider();
    setNotificationProvider(mail);
    const t = Date.now();
    const r = await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ city: "Gwalior", from: dayPlus(20), to: dayPlus(50), requirement: "Store opening" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    // Four people get this email; together, not one after another, and never longer than the 3 s limit plus the work itself.
    expect(Date.now() - t).toBeLessThan(6_000);
    let rows = await rowsOf("lead.created");
    expect(rows.map((n) => n.status)).toEqual(["queued", "queued", "queued", "queued"]);
    expect(rows.every((n) => n.nextAttemptAt && n.pendingBody)).toBe(true); // a restart now would not lose them

    mail.answer();
    await until(async () => (await rowsOf("lead.created")).every((n) => n.status === "sent"));
    rows = await rowsOf("lead.created");
    expect(rows.every((n) => n.attempts === 1 && n.attemptLog.length === 1 && n.pendingBody === null && n.nextAttemptAt === null)).toBe(true);
    expect(mail.sentTo).toContain(client.body.email);
    expect((await retryFailedNotifications(new Date(Date.now() + 60 * 60_000))).processedCount).toBe(0); // sent once
  });

  it("a slow send that fails in the end is retried like any other", async () => {
    const mail = new HeldProvider("SMTP 421 try again later");
    setNotificationProvider(mail);
    const [n] = await notify("booking.created", to, booking, { waitMs: 20 });
    expect(n).toMatchObject({ status: "queued" });
    mail.answer();
    await until(async () => (await Notification.findById(n!._id).lean())!.status === "failed");
    expect(await Notification.findById(n!._id).lean()).toMatchObject({ error: "SMTP 421 try again later", attempts: 1, attemptLog: [{ ok: false }] });
    setNotificationProvider(new ConsoleNotificationProvider());
    expect(await retryFailedNotifications(new Date(Date.now() + 6 * 60_000))).toMatchObject({ sent: 1 });
  });

  it("a send cut off by a restart is picked up by the retry job; a sign-in link never is", async () => {
    setNotificationProvider(new HeldProvider()); // never answers: as if the server stopped here
    const [n] = await notify("booking.created", to, booking, { waitMs: 20 });
    const [link] = await notify("user.password_reset", to, { resetLink: "https://x/reset-password?token=secret" }, { waitMs: 20 });
    setNotificationProvider(new ConsoleNotificationProvider());
    expect((await retryFailedNotifications(new Date(Date.now() + 60_000))).processedCount).toBe(0); // not due yet
    expect(await retryFailedNotifications(new Date(Date.now() + 6 * 60_000))).toMatchObject({ processedCount: 1, sent: 1 });
    expect(await Notification.findById(n!._id).lean()).toMatchObject({ status: "sent", attempts: 2 });
    expect(await Notification.findById(link!._id).lean()).toMatchObject({ status: "queued", nextAttemptAt: null, pendingBody: null });
  });

  it("the vendor hears about a KYC approval only after it is saved", async () => {
    const reg = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload());
    const { token, vendorId } = reg.body.data as { token: string; vendorId: string };
    await Vendor.updateOne({ _id: vendorId }, { $set: { pan: panFor() } });
    await request(app).post("/api/v1/vendors/me/documents").set(bearer(token)).field("type", "pan").attach("file", PDF, { filename: "pan.pdf", contentType: "application/pdf" });
    const mail = new LookingProvider(async () => (await Vendor.findById(vendorId).lean())!.kycStatus);
    setNotificationProvider(mail);
    expect((await request(app).post(`/api/v1/admin/vendors/${vendorId}/kyc-decision`).set(bearer(admin)).send({ decision: "approve" })).status).toBe(200);
    expect(mail.seen).toEqual(["approved"]);
  });

  it("a change that is rolled back sends nothing; a transaction that runs twice sends once", async () => {
    const mail = new LookingProvider(async () => "sent");
    setNotificationProvider(mail);
    const before = await Notification.countDocuments();
    await expect(
      withTransaction(async () => {
        await notify("booking.created", to, booking);
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect(mail.seen).toEqual([]);
    expect(await Notification.countDocuments()).toBe(before);

    let runs = 0;
    const out = await withTransaction(async () => {
      runs++;
      expect(await notify("booking.created", to, booking)).toEqual([]);
      if (runs === 1) {
        const again = new mongoose.mongo.MongoServerError({ message: "write conflict" });
        again.addErrorLabel("TransientTransactionError");
        throw again;
      }
      return "saved";
    });
    expect([out, runs, mail.seen.length]).toEqual(["saved", 2, 1]);
  });
});
