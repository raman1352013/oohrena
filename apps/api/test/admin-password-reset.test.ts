import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { password as passwordRule } from "@oohrena/shared";
import { newTemporaryPassword } from "../src/lib/temp-password.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Session, User } from "../src/models/foundation.js";
import { Notification } from "../src/models/notification.js";
import { UnconfiguredMessagingProvider } from "../src/services/notifications.js";
import { verifyPassword } from "../src/services/session.js";
import { bearer, createStaff, GOOD_PW, mobileFor, registerClient, startTestDb, stopTestDb, testApp, uniq } from "./helpers.js";

const NEW_PW = "N3w!Passw0rd-x";

beforeAll(startTestDb);
afterAll(stopTestDb);

describe("Admin → Users → Reset password (one-time temporary password)", () => {
  const { app, cfg } = testApp();
  let admin: Awaited<ReturnType<typeof createStaff>>;

  beforeAll(async () => {
    admin = await createStaff(app, cfg, "admin");
  });

  const reset = (token: string, id: string, body: unknown = {}) => request(app).post(`/api/v1/admin/users/${id}/reset-password`).set(bearer(token)).send(body as object);
  const login = (email: string, pw: string) => request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email, password: pw });

  it("temporary passwords meet the password policy and are never the same", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const p = newTemporaryPassword();
      expect(p).toHaveLength(14);
      expect(passwordRule.safeParse(p).success).toBe(true);
      seen.add(p);
    }
    expect(seen.size).toBe(300);
  });

  it("resets a Central Admin's password: hash only, every session ended, audited, a notice without the password", async () => {
    const target = await createStaff(app, cfg, "admin");
    const second = await login(target.email, GOOD_PW); // a second device
    expect(second.status).toBe(200);

    const r = await reset(admin.token, target.userId, { reason: "Invite email did not arrive" });
    expect(r.status).toBe(200);
    const temp = r.body.data.temporaryPassword as string;
    expect(passwordRule.safeParse(temp).success).toBe(true);
    expect(r.body.data).toMatchObject({ userId: target.userId, mustChangePassword: true, sessionsEnded: 2 });

    // Only the hash is stored.
    const u = await User.findById(target.userId).select("+passwordHash").lean();
    expect(u!.passwordHash).not.toBe(temp);
    expect(await verifyPassword(temp, u!.passwordHash)).toBe(true);
    expect(u!.mustChangePassword).toBe(true);

    // Both old sessions are gone.
    expect((await request(app).get("/api/v1/auth/me").set(bearer(target.token))).status).toBe(401);
    expect((await request(app).get("/api/v1/auth/me").set(bearer(second.body.data.token))).status).toBe(401);
    expect(await Session.countDocuments({ userId: target.userId, revokedAt: null })).toBe(0);

    // Who, for whom, when — and never the password.
    const row = await AuditLog.findOne({ action: "admin.user_password_reset", entityId: target.userId }).lean();
    expect(row).toMatchObject({ userId: admin.userId, role: "admin", entity: "user", reason: "Invite email did not arrive" });
    expect(row!.at).toBeInstanceOf(Date);
    expect(JSON.stringify(row)).not.toContain(temp);

    const notice = await Notification.findOne({ event: "user.password_reset_by_admin", userId: target.userId }).lean();
    expect(notice).toBeTruthy();
    expect(JSON.stringify(notice)).not.toContain(temp);
  });

  it("next sign-in must choose a new password; nothing else works until then", async () => {
    const target = await createStaff(app, cfg, "admin");
    const temp = (await reset(admin.token, target.userId)).body.data.temporaryPassword as string;

    expect((await login(target.email, GOOD_PW)).status).toBe(401); // old password no longer works
    const s = await login(target.email, temp);
    expect(s.status).toBe(200);
    expect(s.body.data.user.mustChangePassword).toBe(true);
    const t = s.body.data.token as string;

    const me = await request(app).get("/api/v1/auth/me").set(bearer(t));
    expect(me.status).toBe(200);
    expect(me.body.data.user.mustChangePassword).toBe(true);
    const blocked = await request(app).get("/api/v1/admin/users").set(bearer(t));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    // Public pages still open, answered as for a visitor.
    expect((await request(app).get("/api/v1/inventory/cities").set(bearer(t))).status).toBe(200);
    expect((await request(app).get("/api/v1/cities/mine").set(bearer(t))).status).toBe(401);

    // The temporary password can't simply be kept.
    const same = await request(app).post("/api/v1/auth/change-password").set(bearer(t)).send({ currentPassword: temp, newPassword: temp });
    expect(same.status).toBe(400);
    const wrong = await request(app).post("/api/v1/auth/change-password").set(bearer(t)).send({ currentPassword: "Wr0ng!pass-x", newPassword: NEW_PW });
    expect(wrong.status).toBe(400);

    const ok = await request(app).post("/api/v1/auth/change-password").set(bearer(t)).send({ currentPassword: temp, newPassword: NEW_PW });
    expect(ok.status).toBe(200);
    expect((await User.findById(target.userId).lean())!.mustChangePassword).toBe(false);
    const after = await request(app).get("/api/v1/auth/me").set(bearer(t));
    expect(after.body.data.user.mustChangePassword).toBeUndefined();
    expect((await request(app).get("/api/v1/admin/users").set(bearer(t))).status).toBe(200);

    // The temporary password is spent; the new one signs in normally.
    expect((await login(target.email, temp)).status).toBe(401);
    const fresh = await login(target.email, NEW_PW);
    expect(fresh.status).toBe(200);
    expect(fresh.body.data.user.mustChangePassword).toBeUndefined();
  });

  it("unlocks a locked account and cancels an unused invite link", async () => {
    const email = `staff-${uniq()}@example.test`;
    const created = await request(app).post("/api/v1/admin/users").set(bearer(admin.token)).send({ fullName: "Invite Person", email, mobile: mobileFor(), role: "ops" });
    expect(created.status).toBe(201);
    const id = created.body.data.user.userId as string;
    const inviteToken = new URL(created.body.data.devInviteLink as string).searchParams.get("token")!;
    await User.updateOne({ _id: id }, { $set: { lockedUntil: new Date(Date.now() + 3600_000), failedLogins: 3 } });

    const temp = (await reset(admin.token, id)).body.data.temporaryPassword as string;
    expect((await login(email, temp)).status).toBe(200);
    const link = await request(app).post("/api/v1/auth/reset-password").send({ token: inviteToken, password: NEW_PW });
    expect(link.status).toBe(400);
  });

  it("a completed reset link also ends the must-change state", async () => {
    const target = await createStaff(app, cfg, "verifier");
    await reset(admin.token, target.userId);
    const { hashToken } = await import("../src/middleware/auth.js");
    await User.updateOne({ _id: target.userId }, { $set: { passwordResetTokenHash: hashToken("tok-123"), passwordResetExpiresAt: new Date(Date.now() + 60_000) } });
    expect((await request(app).post("/api/v1/auth/reset-password").send({ token: "tok-123", password: NEW_PW })).status).toBe(200);
    expect((await User.findById(target.userId).lean())!.mustChangePassword).toBe(false);
  });

  it("403: only a Central Admin, never on their own account, never a Founder", async () => {
    const target = await createStaff(app, cfg, "ops");
    for (const role of ["founder", "director", "ops", "finance"] as const) {
      const other = await createStaff(app, cfg, role);
      expect((await reset(other.token, target.userId)).status).toBe(403);
    }
    const client = await registerClient(app);
    expect((await reset(client.token, target.userId)).status).toBe(403);

    const own = await reset(admin.token, admin.userId);
    expect(own.status).toBe(403);
    const founder = await createStaff(app, cfg, "founder");
    expect((await reset(admin.token, founder.userId)).status).toBe(403);
    expect((await User.findById(founder.userId).lean())!.mustChangePassword).toBe(false);
  });

  it("404: unknown ID, or an account that isn't staff (vendor / client reset their own)", async () => {
    expect((await reset(admin.token, "USR-999999")).status).toBe(404);
    const client = await registerClient(app);
    expect((await reset(admin.token, client.user.userId)).status).toBe(404);
  });

  it("409: a suspended account is reactivated first", async () => {
    const target = await createStaff(app, cfg, "finance");
    await User.updateOne({ _id: target.userId }, { $set: { status: "suspended" } });
    const r = await reset(admin.token, target.userId);
    expect(r.status).toBe(409);
    expect((await User.findById(target.userId).lean())!.mustChangePassword).toBe(false);
  });

  it("400: no extra fields; 401: needs a recent sign-in", async () => {
    const target = await createStaff(app, cfg, "auditor");
    expect((await reset(admin.token, target.userId, { password: "Chosen!Pass123" })).status).toBe(400);

    const stale = await createStaff(app, cfg, "admin");
    await Session.updateMany({ userId: stale.userId }, { $set: { reauthAt: new Date(Date.now() - 3600_000) } });
    const r = await reset(stale.token, target.userId);
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("REAUTH_REQUIRED");
  });
});

describe("Email delivery without SMTP (staging)", () => {
  const { app, cfg } = testApp();

  it("an email is a failure, not 'sent', when no provider is set outside development", async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = "staging";
    try {
      await expect(new UnconfiguredMessagingProvider().send("email", "a@example.test", { subject: "s", body: "b" })).rejects.toThrow(/SMTP_URL is not set/);
    } finally {
      process.env.NODE_ENV = before;
    }
  });

  it("Admin → System shows whether email can be sent, and a test email answers with the provider's result", async () => {
    const admin = await createStaff(app, cfg, "admin");
    const o = await request(app).get("/api/v1/admin/system/overview").set(bearer(admin.token));
    expect(o.status).toBe(200);
    expect(o.body.data.email).toMatchObject({ configured: false, smtpHost: null, linksOpen: cfg.webUrl });

    const t = await request(app).post("/api/v1/admin/system/test-email").set(bearer(admin.token)).send({});
    expect(t.status).toBe(200);
    expect(t.body.data).toMatchObject({ to: admin.email, sent: true });
    expect(await AuditLog.exists({ action: "system.test_email", userId: admin.userId })).toBeTruthy();

    const ops = await createStaff(app, cfg, "ops");
    expect((await request(app).post("/api/v1/admin/system/test-email").set(bearer(ops.token)).send({})).status).toBe(403);
  });
});
