import { createHash, randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { PRIVILEGED_ROLES, isCentralRole, isCityBoundRole, isStaffRole, scopeFor, type Permission, type Role, type Scope, type SessionUser, type VendorRole } from "@oohrena/shared";
import type { Config } from "../config.js";
import { Session, User } from "../models/foundation.js";
import { AppError, forbidden, unauthenticated } from "../lib/errors.js";
import { audit } from "../lib/audit.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
      sessionId?: string;
      authVia?: "cookie" | "bearer";
      /** Scope granted by the last requirePermission check. */
      scope?: Scope;
    }
  }
}

export const SESSION_COOKIE = "oohrena_sid";
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

/**
 * Priority 1: the cities a staff member may work in. Read from the user record on every request, so a change applies
 * at once. Founder, Director and Admin cover every city; a City Manager or Field Executive without a city sees nothing.
 */
export function cityIdsFor(u: { role: string; cityIds?: string[] | null }): string[] | null {
  if (!isStaffRole(u.role) || isCentralRole(u.role)) return null;
  if (Array.isArray(u.cityIds)) return u.cityIds;
  return isCityBoundRole(u.role) ? [] : null;
}

/** Resolves the session from the HttpOnly cookie or an Authorization: Bearer token. Never rejects. */
export function loadSession() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.get("authorization");
    const bearer = header?.startsWith("Bearer ") ? header.slice(7).trim() : undefined;
    const cookie = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const token = bearer || cookie;
    if (!token) return next();
    const s = await Session.findOne({ tokenHash: hashToken(token), revokedAt: null, expiresAt: { $gt: new Date() } }).lean();
    if (!s) return next();
    const u = await User.findById(s.userId).lean();
    if (!u || u.status === "suspended") return next();
    req.user = {
      userId: u._id,
      email: u.email,
      fullName: u.fullName,
      role: u.role as Role,
      status: u.status as SessionUser["status"],
      orgId: u.orgId ?? null,
      twoFactorEnabled: !!u.twoFactorEnabled,
      emailVerified: !!u.emailVerifiedAt,
      mobileVerified: !!u.mobileVerifiedAt,
      vendorRole: (u.vendorRole ?? (u.role === "vendor" ? "owner" : undefined)) as SessionUser["vendorRole"],
      cityIds: cityIdsFor(u),
      ...(u.mustChangePassword ? { mustChangePassword: true } : {}),
    };
    req.sessionId = String(s._id);
    req.authVia = bearer ? "bearer" : "cookie";
    // Sliding activity marker, at most once a minute.
    if (Date.now() - new Date(s.lastSeenAt ?? 0).getTime() > 60_000) {
      await Session.updateOne({ _id: s._id }, { $set: { lastSeenAt: new Date() } });
    }
    next();
  };
}

/** Module 3 IP controls: is this address allowed for Admin/Finance? Always true when ADMIN_ALLOWED_IPS is empty. */
export function privilegedIpAllowed(cfg: Config, role: string, ip: string | undefined) {
  if (!PRIVILEGED_ROLES.includes(role as Role)) return true;
  const allowed = cfg.ADMIN_ALLOWED_IPS.split(",").map((s) => s.trim()).filter(Boolean);
  if (!allowed.length) return true;
  const addr = (ip ?? "").replace(/^::ffff:/, "");
  return allowed.includes(addr);
}

/** Refuses every Admin/Finance request from an address outside ADMIN_ALLOWED_IPS (and logs it). */
export function restrictPrivilegedIps(cfg: Config) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || privilegedIpAllowed(cfg, req.user.role, req.ip)) return next();
    await audit(req, { action: "auth.ip_blocked", entity: "user", entityId: req.user.userId, after: { ip: req.ip ?? null } });
    next(new AppError(403, "FORBIDDEN", "Access from this network is not allowed for your role"));
  };
}

/** What a person signed in with a temporary password may still call (paths under /api/v1). */
const OPEN_WHILE_PASSWORD_CHANGE = new Set(["/auth/me", "/auth/change-password", "/auth/reauth", "/auth/logout", "/auth/logout-all", "/system/health"]);

/** Routes a signed-out visitor may use (marketplace, cities, map, signed file links): answered as for a visitor. */
const VISITOR_PREFIXES = ["/public", "/inventory", "/cities", "/geo", "/files"];

/** After an admin reset, the temporary password opens nothing but "choose your own password". */
export function passwordChangeGate() {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user?.mustChangePassword) return next();
    const path = req.path.replace(/\/+$/, "");
    if (OPEN_WHILE_PASSWORD_CHANGE.has(path)) return next();
    if (VISITOR_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
      req.user = undefined;
      req.sessionId = undefined;
      req.authVia = undefined;
      return next();
    }
    next(new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Set a new password to continue"));
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthenticated());
  next();
}

/** Outside this person's role: refused, and the attempt is written to the audit log (UAT-AC-02). */
async function refuse(req: Request, next: NextFunction) {
  await audit(req, { action: "access.denied", entity: "route", entityId: `${req.method} ${req.baseUrl}${req.path}`.slice(0, 200) });
  next(forbidden());
}

/** Role check from the shared matrix. Object-level (own/assigned) checks happen in each handler using req.scope. */
export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthenticated());
    const scope = scopeFor(req.user.role, permission);
    if (!scope) return void refuse(req, next).catch(next);
    req.scope = scope;
    next();
  };
}

/** Reading and changing the same records need different permissions: GET uses the first, everything else the second. */
export function requireReadOrWrite(read: Permission, write: Permission) {
  const r = requirePermission(read);
  const w = requirePermission(write);
  return (req: Request, res: Response, next: NextFunction) => (req.method === "GET" || req.method === "HEAD" ? r : w)(req, res, next);
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthenticated());
    if (!roles.includes(req.user.role)) return void refuse(req, next).catch(next);
    next();
  };
}

/** Blueprint §2.1: Enforces internal vendor sub-roles (owner, manager, field, accounts). */
export function requireVendorRole(...allowed: VendorRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthenticated());
    if (req.user.role === "admin") return next();
    if (req.user.role !== "vendor" || !allowed.includes(req.user.vendorRole ?? "owner")) return void refuse(req, next).catch(next);
    next();
  };
}

/**
 * Re-authentication check: sensitive actions require recent re-auth (default 10 minutes).
 * Caller must re-authenticate via POST /auth/reauth to refresh s.reauthAt.
 */
export function requireRecentAuth(maxMinutes = 10) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      await assertRecentAuth(req, maxMinutes);
      next();
    } catch (e) {
      next(e);
    }
  };
}

/** Same check as requireRecentAuth, for routes where only some cases need it (e.g. changing, not adding, a bank account). */
export async function assertRecentAuth(req: Request, maxMinutes = 10) {
  if (!req.user || !req.sessionId) throw unauthenticated();
  const s = await Session.findById(req.sessionId).lean();
  if (!s || !s.reauthAt) throw new AppError(401, "REAUTH_REQUIRED", "Recent authentication is required for this action");
  const ageMinutes = (Date.now() - new Date(s.reauthAt).getTime()) / 60_000;
  if (ageMinutes > maxMinutes) throw new AppError(401, "REAUTH_REQUIRED", `Please re-authenticate to perform this action (requires re-auth within ${maxMinutes} minutes)`);
}

/**
 * CSRF protection for cookie-authenticated, state-changing requests:
 * the Origin (or Referer) must be one of the configured frontend origins.
 * Bearer-token requests are not exposed to CSRF and skip this check.
 */
export function csrfGuard(cfg: Config) {
  const allowed = new Set(cfg.corsOrigins);
  return (req: Request, _res: Response, next: NextFunction) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const hasCookie = !!(req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (!hasCookie || req.get("authorization")?.startsWith("Bearer ")) return next();
    const origin = req.get("origin") ?? (req.get("referer") ? new URL(req.get("referer")!).origin : undefined);
    if (!origin || !allowed.has(origin)) return next(forbidden("Cross-site request blocked"));
    next();
  };
}
