import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { NotificationChannel } from "@oohrena/shared";
import { User } from "../src/models/foundation.js";
import { Notification, NotificationTemplate } from "../src/models/notification.js";
import { ConsoleNotificationProvider, ensureDefaultTemplates, notify, renderTemplate, retryFailedNotifications, setNotificationProvider, syncDefaultTemplates, type NotificationProvider } from "../src/services/notifications.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** A provider that fails the next `failures` sends, then delivers. */
class FlakyProvider implements NotificationProvider {
  calls = 0;
  constructor(private failures: number) {}
  async send(_c: NotificationChannel, _to: string, _r: { subject: string; body: string }) {
    this.calls++;
    if (this.failures-- > 0) throw new Error("SMTP 421 try again later");
    return { providerRef: `ok-${this.calls}` };
  }
}

const { app, cfg } = testApp();
const MIN = 60_000;
let admin = "";
beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
});
afterEach(() => setNotificationProvider(new ConsoleNotificationProvider()));
afterAll(async () => {
  await stopTestDb();
});

const send = (event: "booking.created" | "user.password_reset" = "booking.created") =>
  notify(event, [{ userId: "USR-RETRY", email: "someone@example.com" }], { bookingId: "BK-2026-009999", start: "2027-01-01", end: "2027-01-31", link: "https://x/reset?t=secret" });

describe("What a message says and who gets it", () => {
  it("days, amounts and codes are written out; an empty note disappears with its label", () => {
    expect(renderTemplate("Total: ₹{{total}}. Valid until {{validUntil}}.", { total: 164428, validUntil: "2026-12-30" })).toBe("Total: ₹1,64,428. Valid until 30 Dec 2026.");
    expect(renderTemplate("Decision: {{decision}}. Note: {{comment}}.", { decision: "revision_requested", comment: "" })).toBe("Decision: revision requested.");
    expect(renderTemplate("Decision: {{decision}}. Note: {{comment}}.", { decision: "rejected", comment: "Too costly." })).toBe("Decision: rejected. Note: Too costly.");
    expect(renderTemplate("Link: {{link}}\n{{gone}}", { link: "https://x.test/reset-password?token=ab_cd" })).toBe("Link: https://x.test/reset-password?token=ab_cd");
  });

  it("nobody with a suspended account gets one", async () => {
    const [on, off] = [await createStaff(app, cfg, "ops"), await createStaff(app, cfg, "ops")];
    await User.updateOne({ _id: off.userId }, { $set: { status: "suspended" } });
    const rows = await notify("booking.created", [on, off].map((u) => ({ userId: u.userId, email: `${u.userId}@example.test` })), { bookingId: "BK-2026-009998", start: "2027-01-01", end: "2027-01-31" });
    expect(rows.map((r) => r.userId)).toEqual([on.userId]);
  });

  it("a new wording reaches the templates nobody edited, never an Admin's own text", async () => {
    await ensureDefaultTemplates();
    const [mine, theirs] = ["TPL-QUOTE-RELEASED-EMAIL", "TPL-BOOKING-CREATED-EMAIL"];
    const current = (await NotificationTemplate.findById(mine).lean())!.body;
    await NotificationTemplate.updateOne({ _id: mine }, { $set: { body: "Wording of last month" } });
    await NotificationTemplate.updateOne({ _id: theirs }, { $set: { body: "Our own wording", approvedBy: "USR-ADMIN" } });
    await syncDefaultTemplates(); // the next server start
    expect((await NotificationTemplate.findById(mine).lean())!.body).toBe(current);
    expect((await NotificationTemplate.findById(theirs).lean())!.body).toBe("Our own wording");
    await NotificationTemplate.updateOne({ _id: theirs }, { $set: { approvedBy: "SYSTEM" } });
    await syncDefaultTemplates();
  });
});

describe("G-15 Failed notifications are retried and every attempt is logged", () => {
  it("a failed email is sent again on schedule (5 / 30 / 120 min) and the message is cleared once sent", async () => {
    const p = new FlakyProvider(2);
    setNotificationProvider(p);
    const [n] = await send();
    const t0 = Date.now();
    let row = (await Notification.findById(n!._id).lean())!;
    expect(row).toMatchObject({ status: "failed", attempts: 1, error: "SMTP 421 try again later" });
    expect(row.nextAttemptAt!.getTime() - t0).toBeGreaterThan(4 * MIN);
    expect(row.pendingBody).toContain("BK-2026-009999");

    // Not due yet: nothing happens.
    expect((await retryFailedNotifications(new Date(t0 + 1 * MIN))).processedCount).toBe(0);

    // First retry (after 5 min) fails again → next in 30 min.
    expect(await retryFailedNotifications(new Date(t0 + 6 * MIN))).toMatchObject({ sent: 0, failed: 1 });
    row = (await Notification.findById(n!._id).lean())!;
    expect(row.attempts).toBe(2);
    expect(row.nextAttemptAt!.getTime() - row.lastAttemptAt!.getTime()).toBe(30 * MIN);

    // Second retry delivers; the stored message is removed.
    expect(await retryFailedNotifications(new Date(row.nextAttemptAt!.getTime() + 1000))).toMatchObject({ sent: 1, failed: 0 });
    row = (await Notification.findById(n!._id).lean())!;
    expect(row).toMatchObject({ status: "sent", attempts: 3, error: null, pendingBody: null, pendingSubject: null, nextAttemptAt: null });
    expect(row.attemptLog.map((a) => a.ok)).toEqual([false, false, true]);
    expect(p.calls).toBe(3);

    // Admin delivery log shows the attempts; others can't read it.
    const log = await request(app).get("/api/v1/notifications/delivery?status=sent").set(bearer(admin));
    expect(log.status).toBe(200);
    expect(log.body.data.items.find((i: { notificationId: string }) => i.notificationId === n!._id)).toMatchObject({ attempts: 3 });
  });

  it("gives up after the last retry and keeps the row as failed", async () => {
    setNotificationProvider(new FlakyProvider(99));
    const [n] = await send();
    let at = Date.now();
    for (let i = 0; i < 3; i++) {
      const row = (await Notification.findById(n!._id).lean())!;
      at = row.nextAttemptAt!.getTime() + 1000;
      await retryFailedNotifications(new Date(at));
    }
    const row = (await Notification.findById(n!._id).lean())!;
    expect(row).toMatchObject({ status: "failed", attempts: 4, nextAttemptAt: null, pendingBody: null });
    expect((await retryFailedNotifications(new Date(at + 1000 * MIN))).processedCount).toBe(0);
  });

  it("never stores or retries a message with a sign-in link or code", async () => {
    setNotificationProvider(new FlakyProvider(99));
    const sent = await send("user.password_reset");
    expect(sent.length).toBeGreaterThan(0);
    for (const n of sent) {
      const row = (await Notification.findById(n._id).lean())!;
      expect(row).toMatchObject({ status: "failed", nextAttemptAt: null, pendingBody: null, pendingSubject: null });
    }
  });
});
