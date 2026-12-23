/**
 * Regression for the 23 Dec 2026 report (USR-000038, Central Admin, commit 2e4ef8a): a temporary password from
 * Admin → Users → Manage → Reset password was refused at /login with "Email or password is incorrect".
 *
 * Checks, end to end through the real routes and the browser's cookie sign-in:
 *  1. the reset stores its hash in the very field /auth/login compares (`passwordHash`);
 *  2. the must-change flag never turns a correct temporary password into "incorrect" (with or without 2FA);
 *  3. reset → sign in with that same temporary password → the session says "choose a new password" → it works;
 *  plus the ways a correct temporary password still went wrong in practice: whitespace picked up while it was
 *  shared, and a second reset replacing the first.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { generateSync } from "otplib";
import { decryptString } from "../src/lib/crypto.js";
import { AuditLog } from "../src/models/audit-log.js";
import { User } from "../src/models/foundation.js";
import { nextId } from "../src/lib/ids.js";
import { newTemporaryPassword } from "../src/lib/temp-password.js";
import { hashPassword, verifyPassword } from "../src/services/session.js";
import { bearer, createStaff, GOOD_PW, mobileFor, ORIGIN, startTestDb, stopTestDb, testApp, uniq } from "./helpers.js";

const NEW_PW = "N3w!Passw0rd-x";

beforeAll(startTestDb);
afterAll(stopTestDb);

describe("Reset password → sign in with the temporary password → choose a new password", () => {
  const { app, cfg } = testApp();
  let admin: Awaited<ReturnType<typeof createStaff>>;
  beforeAll(async () => {
    admin = await createStaff(app, cfg, "admin");
  });

  const reset = async (id: string) => {
    const r = await request(app).post(`/api/v1/admin/users/${id}/reset-password`).set(bearer(admin.token)).send({});
    expect(r.status).toBe(200);
    return r.body.data.temporaryPassword as string;
  };
  const tokenLogin = (email: string, pw: string) => request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email, password: pw });

  it("Central Admin, browser sign-in (cookie): the temporary password signs in and only 'choose a new password' opens", async () => {
    const target = await createStaff(app, cfg, "admin");
    const temp = await reset(target.userId);

    // (1) The reset wrote the field login reads.
    const stored = await User.findById(target.userId).select("+passwordHash").lean();
    expect(await verifyPassword(temp, stored!.passwordHash)).toBe(true);
    expect(await verifyPassword(GOOD_PW, stored!.passwordHash)).toBe(false);

    // (2)+(3) Same request the login page sends, from the web origin, with cookies.
    const browser = request.agent(app);
    const login = await browser.post("/api/v1/auth/login").set("Origin", ORIGIN).send({ email: target.email.toUpperCase(), password: temp });
    expect(login.status).toBe(200);
    expect(login.body.data.user).toMatchObject({ userId: target.userId, role: "admin", mustChangePassword: true });
    expect(String(login.headers["set-cookie"])).toMatch(/oohrena/i);

    // The web's AuthGate shows SetNewPassword when /auth/me says mustChangePassword.
    const me = await browser.get("/api/v1/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.mustChangePassword).toBe(true);
    const blocked = await browser.get("/api/v1/admin/users");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");

    // The "Choose a new password" screen.
    const changed = await browser.post("/api/v1/auth/change-password").set("Origin", ORIGIN).send({ currentPassword: temp, newPassword: NEW_PW });
    expect(changed.status).toBe(200);
    expect((await browser.get("/api/v1/auth/me")).body.data.user.mustChangePassword).toBeUndefined();
    expect((await browser.get("/api/v1/admin/users")).status).toBe(200);
  });

  it("a wrong password while a temporary one is active is 401, and the audit row says so", async () => {
    const target = await createStaff(app, cfg, "admin");
    const temp = await reset(target.userId);
    const wrong = await tokenLogin(target.email, `${temp}x`);
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.message).toBe("Email or password is incorrect");
    const row = await AuditLog.findOne({ action: "auth.login_failed", entityId: target.userId }).sort({ at: -1 }).lean();
    expect(row!.after).toMatchObject({ reason: "wrong_password", temporaryPassword: true, failures: 1 });
    expect(JSON.stringify(row)).not.toContain(temp);
    // The correct one still works after a miss.
    expect((await tokenLogin(target.email, temp)).status).toBe(200);
  });

  it("a temporary password pasted with spaces or a line break (copied via chat / notes) still signs in", async () => {
    const target = await createStaff(app, cfg, "admin");
    const temp = await reset(target.userId);
    const s = await tokenLogin(target.email, ` ${temp}\n`);
    expect(s.status).toBe(200);
    expect(s.body.data.user.mustChangePassword).toBe(true);
    const t = s.body.data.token as string;
    // Same on the "Temporary password" field of the choose-a-new-password screen.
    expect((await request(app).post("/api/v1/auth/change-password").set(bearer(t)).send({ currentPassword: `${temp} `, newPassword: ` ${temp}` })).status).toBe(400);
    expect((await request(app).post("/api/v1/auth/change-password").set(bearer(t)).send({ currentPassword: `${temp} `, newPassword: NEW_PW })).status).toBe(200);
    // Once they chose their own, it is compared exactly again (and the temporary one is spent).
    expect((await tokenLogin(target.email, ` ${NEW_PW}`)).status).toBe(401);
    expect((await tokenLogin(target.email, temp)).status).toBe(401);
    expect((await tokenLogin(target.email, NEW_PW)).status).toBe(200);
  });

  it("a password the person chose is never trimmed", async () => {
    const target = await createStaff(app, cfg, "ops");
    expect((await tokenLogin(target.email, ` ${GOOD_PW}`)).status).toBe(401);
    expect((await tokenLogin(target.email, GOOD_PW)).status).toBe(200);
  });

  it("a second reset replaces the first: only the latest temporary password works", async () => {
    const target = await createStaff(app, cfg, "admin");
    const first = await reset(target.userId);
    const second = await reset(target.userId);
    expect(second).not.toBe(first);
    expect((await tokenLogin(target.email, first)).status).toBe(401);
    expect((await tokenLogin(target.email, second)).status).toBe(200);
  });

  it("2FA already on: the temporary password reaches the code step (not 'incorrect'), then 'choose a new password'", async () => {
    const target = await createStaff(app, cfg, "admin");
    const tok = (await tokenLogin(target.email, GOOD_PW)).body.data.token as string;
    await request(app).post("/api/v1/auth/2fa/setup").set(bearer(tok));
    const u = await User.findById(target.userId).select("+twoFactorSecretEncrypted").lean();
    const secret = decryptString(cfg.encryptionKey, u!.twoFactorSecretEncrypted!);
    expect((await request(app).post("/api/v1/auth/2fa/verify").set(bearer(tok)).send({ token: generateSync({ secret }) })).status).toBe(200);

    const temp = await reset(target.userId);
    const step1 = await tokenLogin(target.email, temp);
    expect(step1.status).toBe(200);
    expect(step1.body.data.status).toBe("2FA_REQUIRED");
    const step2 = await request(app).post("/api/v1/auth/2fa/login").set("x-auth-mode", "token").send({ challengeToken: step1.body.data.challengeToken, code: generateSync({ secret }) });
    expect(step2.status).toBe(200);
    expect(step2.body.data.user.mustChangePassword).toBe(true);
  });
});

describe("Reset → sign-in where privileged roles must enrol 2FA (REQUIRE_2FA_PRIVILEGED)", () => {
  const { app, cfg } = testApp({ REQUIRE_2FA_PRIVILEGED: "true" });

  it("the temporary password leads to 2FA setup, then 'choose a new password' — never 'incorrect'", async () => {
    // createStaff signs in, which this config stops at 2FA setup, so make the account directly and leave it in the
    // state the reset route leaves it (same hashing, same fields — checked against the route in the tests above).
    const userId = await nextId("USR");
    const target = { userId, email: `admin-${uniq()}@example.test` };
    await User.create({ _id: userId, email: target.email, mobile: mobileFor(), fullName: "Test admin", passwordHash: await hashPassword(cfg, GOOD_PW), role: "admin" });
    const temp = newTemporaryPassword();
    await User.updateOne({ _id: userId }, { $set: { passwordHash: await hashPassword(cfg, temp), mustChangePassword: true } });

    const step1 = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email: target.email, password: temp });
    expect(step1.status).toBe(200);
    expect(step1.body.data.status).toBe("2FA_SETUP_REQUIRED");
    const challengeToken = step1.body.data.challengeToken as string;
    expect((await request(app).post("/api/v1/auth/2fa/enroll/start").send({ challengeToken })).status).toBe(200);
    const u = await User.findById(target.userId).select("+twoFactorSecretEncrypted").lean();
    const secret = decryptString(cfg.encryptionKey, u!.twoFactorSecretEncrypted!);
    const done = await request(app).post("/api/v1/auth/2fa/enroll/verify").set("x-auth-mode", "token").send({ challengeToken, code: generateSync({ secret }) });
    expect(done.status).toBe(200);
    expect(done.body.data.user.mustChangePassword).toBe(true);
    const blocked = await request(app).get("/api/v1/admin/users").set(bearer(done.body.data.token as string));
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
  });
});
