import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import type { ClientSession } from "mongoose";
import { type SessionUser, isStaffRole } from "@oohrena/shared";
import type { Config } from "../config.js";
import { Session } from "../models/foundation.js";
import { SESSION_COOKIE, cityIdsFor, hashToken, newToken } from "../middleware/auth.js";

export const hashPassword = (cfg: Config, plain: string) => bcrypt.hash(plain, cfg.BCRYPT_COST);
/** Until 26 Dec 2026 every invited vendor team member got this same password. An account that still has it stays closed until the person sets their own. */
const RETIRED_PASSWORD = "Temp!Password123";
export const verifyPassword = async (plain: string, hash: string) => (await bcrypt.compare(plain, hash)) && plain !== RETIRED_PASSWORD;
/** Compared against when the email is unknown, so response time doesn't reveal which emails exist. */
let dummyHash: string | undefined;
export const dummyHashFor = (cfg: Config) => (dummyHash ??= bcrypt.hashSync("not-a-real-password", cfg.BCRYPT_COST));

/** Issues a fresh session (new token on every login = session rotation) and sets the HttpOnly cookie. */
export async function startSession(cfg: Config, req: Request, res: Response, userId: string, session?: ClientSession) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + cfg.SESSION_TTL_HOURS * 3600_000);
  const now = new Date();
  await Session.create([{ tokenHash: hashToken(token), userId, expiresAt, ip: req.ip, device: req.get("user-agent")?.slice(0, 200), reauthAt: now }], { session });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: cfg.secureCookies,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  // Non-browser API clients (mobile/field app, tests) may ask for a bearer token explicitly.
  return { token: req.get("x-auth-mode") === "token" ? token : undefined, expiresAt };
}

export async function endSession(req: Request, res: Response) {
  if (req.sessionId) await Session.updateOne({ _id: req.sessionId }, { $set: { revokedAt: new Date() } });
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export const revokeAllSessions = (userId: string, session?: ClientSession) =>
  Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });

export const toSessionUser = (u: {
  _id: string;
  email: string;
  fullName: string;
  role: string;
  vendorRole?: string | null;
  isStaff?: boolean | null;
  status?: string | null;
  orgId?: string | null;
  twoFactorEnabled?: boolean | null;
  emailVerifiedAt?: Date | null;
  mobileVerifiedAt?: Date | null;
  cityIds?: string[] | null;
  mustChangePassword?: boolean | null;
}): SessionUser => ({
  userId: u._id,
  email: u.email,
  fullName: u.fullName,
  role: u.role as SessionUser["role"],
  vendorRole: (u.vendorRole ?? (u.role === "vendor" ? "owner" : undefined)) as SessionUser["vendorRole"],
  status: (u.status ?? "active") as SessionUser["status"],
  orgId: u.orgId ?? null,
  twoFactorEnabled: !!u.twoFactorEnabled,
  emailVerified: !!u.emailVerifiedAt,
  mobileVerified: !!u.mobileVerifiedAt,
  isStaff: !!u.isStaff || isStaffRole(u.role),
  cityIds: cityIdsFor(u),
  ...(u.mustChangePassword ? { mustChangePassword: true } : {}),
});
