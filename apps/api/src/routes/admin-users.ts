import { Router } from "express";
import { z } from "zod";
import {
  adminPasswordResetInput,
  CHECKED_STAFF_ROLES,
  createStaffUserInput,
  isCentralRole,
  isStaffRole,
  mayResetPasswordOf,
  ROLE_LABELS,
  ROLES,
  roleAssignInput,
  staffActionApproveInput,
  staffActionRejectInput,
  staffCitiesInput,
  staffCityProblem,
  TASK_OPEN,
  userSuspendInput,
  type CreateStaffUserInput,
  type Role,
  type StaffCitiesInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { newTemporaryPassword } from "../lib/temp-password.js";
import { withTransaction } from "../lib/tx.js";
import { requirePermission, requireRecentAuth } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Employee, type EmployeeDoc } from "../models/employee.js";
import { Session, User } from "../models/foundation.js";
import { SalesLead } from "../models/crm.js";
import { Task } from "../models/task.js";
import { checkExit, exitEmployee } from "../services/employees.js";
import { notify } from "../services/notifications.js";
import { CHECKED_SUSPEND, assertMayGrant, checkCities, checkNewStaff, createStaffAccount, sendInvite } from "../services/staff.js";
import { hashPassword, revokeAllSessions, toSessionUser } from "../services/session.js";

const listQuery = z.object({
  role: z.enum(ROLES).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Module 10: admin user management. */
export function adminUserRoutes(cfg: Config) {
  const r = Router();

  /** Names for user IDs shown on admin screens (who raised, changed or requested something). */
  r.get("/users/names", requirePermission("users.read"), async (req, res) => {
    const q = parseQuery(z.object({ ids: z.string().trim().max(2000) }), req);
    const ids = [...new Set(q.ids.split(",").map((x) => x.trim()).filter((x) => /^USR-\d+$/.test(x)))].slice(0, 100);
    const rows = ids.length ? await User.find({ _id: { $in: ids } }).select("fullName role").lean() : [];
    res.json({ data: Object.fromEntries(rows.map((u) => [String(u._id), { name: u.fullName, role: u.role }])) });
  });

  r.get("/users", requirePermission("users.read"), async (req, res) => {
    const q = parseQuery(listQuery, req);
    const filter: Record<string, unknown> = {};
    if (q.role) filter.role = q.role;
    if (q.q) filter.$or = [{ email: new RegExp(escapeRe(q.q), "i") }, { fullName: new RegExp(escapeRe(q.q), "i") }, { _id: q.q }];
    const [items, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
      User.countDocuments(filter),
    ]);
    res.json({
      data: {
        items: items.map((u) => ({
          ...toSessionUser(u),
          isStaff: !!u.isStaff || isStaffRole(u.role),
          pendingAction: u.pendingAction ?? null,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
        })),
        total,
        page: q.page,
        pageSize: q.pageSize,
      },
    });
  });

  /** Create named Admin/Finance/Growth Partner user; dispatches invite notification with set-password link. */
  r.post("/users", requirePermission("users.manage"), validateBody(createStaffUserInput), async (req, res) => {
    const input = req.body as CreateStaffUserInput;
    const cityIds = await checkNewStaff(req, input);
    const out = await withTransaction((session) => createStaffAccount(req, cfg, input, cityIds, session));
    const invite = await sendInvite(cfg, "user.invited", out.user, out.inviteToken, { role: ROLE_LABELS[input.role], fullName: input.fullName });
    res.status(201).json({ data: { user: out.user, ...invite } });
  });

  /** Suspend a user account with a mandatory reason. Requires recent re-authentication. Maker-checker for staff. */
  r.post("/users/:id/suspend", requirePermission("users.manage"), requireRecentAuth(), validateBody(userSuspendInput), async (req, res) => {
    const id = String(req.params.id);
    const { reason } = req.body as { reason: string };
    if (id === req.user!.userId) throw forbidden("You cannot suspend your own account");

    const user = await User.findById(id);
    if (!user) throw notFound("User not found");

    if (CHECKED_SUSPEND.includes(user.role)) {
      const pendingAction = {
        type: "suspend" as const,
        reason,
        proposedBy: req.user!.userId,
        proposedAt: new Date(),
      };
      await User.updateOne({ _id: id }, { $set: { pendingAction } });
      await audit(req, {
        action: "admin.staff_suspend_proposed",
        entity: "user",
        entityId: id,
        reason,
        after: { pendingAction },
      });
      res.status(202).json({
        data: {
          pending: true,
          message: "Staff suspension submitted for checker approval",
          pendingAction,
        },
      });
      return;
    }

    await User.updateOne({ _id: id }, { $set: { status: "suspended" } });
    await revokeAllSessions(id);
    await audit(req, { action: "admin.user_suspended", entity: "user", entityId: id, before: { status: user.status }, after: { status: "suspended" }, reason });
    res.json({ data: { ok: true, status: "suspended" } });
  });

  /** Reactivate a suspended user account. Requires recent re-authentication. Maker-checker for staff. */
  r.post("/users/:id/reactivate", requirePermission("users.manage"), requireRecentAuth(), async (req, res) => {
    const id = String(req.params.id);
    const user = await User.findById(id);
    if (!user) throw notFound("User not found");
    if (await Employee.exists({ userId: id, status: "exited" })) throw conflict("This person has left the company. Take them back in Employees first.");

    if (CHECKED_SUSPEND.includes(user.role)) {
      const reason = (req.body as any)?.reason || "Staff reinstatement requested";
      const pendingAction = {
        type: "reactivate" as const,
        reason,
        proposedBy: req.user!.userId,
        proposedAt: new Date(),
      };
      await User.updateOne({ _id: id }, { $set: { pendingAction } });
      await audit(req, {
        action: "admin.staff_reactivate_proposed",
        entity: "user",
        entityId: id,
        reason,
        after: { pendingAction },
      });
      res.status(202).json({
        data: {
          pending: true,
          message: "Staff reinstatement submitted for checker approval",
          pendingAction,
        },
      });
      return;
    }

    await User.updateOne({ _id: id }, { $set: { status: "active" } });
    await audit(req, { action: "admin.user_reactivated", entity: "user", entityId: id, before: { status: user.status }, after: { status: "active" } });
    res.json({ data: { ok: true, status: "active" } });
  });

  /** Checker approves a pending staff action (role change, suspension, reinstatement). Maker cannot approve own proposal. */
  r.post("/users/:id/approve-action", requirePermission("users.approve"), requireRecentAuth(), validateBody(staffActionApproveInput), async (req, res) => {
    const id = String(req.params.id);
    const { reason: approvalComment } = req.body as { reason?: string };
    const user = await User.findById(id);
    if (!user) throw notFound("User not found");
    if (!user.pendingAction) throw badRequest("No pending action for this user");

    if (user.pendingAction.proposedBy === req.user!.userId) {
      throw badRequest("Maker cannot approve their own staff action; another admin must review and approve (maker-checker).");
    }
    if (id === req.user!.userId) throw forbidden("You cannot approve a change to your own account");

    const action = user.pendingAction;
    if (action.type === "role_change") {
      const newRole = action.targetRole!;
      await assertMayGrant(req, newRole as Role);
      const cityIds = action.targetCityIds?.length ? [...action.targetCityIds] : null;
      await User.updateOne({ _id: id }, { $set: { role: newRole, isStaff: isStaffRole(newRole), cityIds, pendingAction: null } });
      await revokeAllSessions(id);
      await audit(req, {
        action: "user.role.assign",
        entity: "user",
        entityId: id,
        before: { role: user.role, cityIds: user.cityIds ?? null },
        after: { role: newRole, cityIds },
        reason: approvalComment ? `${action.reason} (Approved: ${approvalComment})` : action.reason,
      });
      res.json({ data: { ok: true, role: newRole } });
    } else if (action.type === "suspend") {
      await User.updateOne({ _id: id }, { $set: { status: "suspended", pendingAction: null } });
      await revokeAllSessions(id);
      await audit(req, {
        action: "admin.user_suspended",
        entity: "user",
        entityId: id,
        before: { status: user.status },
        after: { status: "suspended" },
        reason: approvalComment ? `${action.reason} (Approved: ${approvalComment})` : action.reason,
      });
      res.json({ data: { ok: true, status: "suspended" } });
    } else if (action.type === "exit") {
      const e = await Employee.findOne({ userId: id }).lean<EmployeeDoc>();
      const exit = action.exit;
      if (!e || !exit?.lastDay) throw notFound("Employee not found");
      const input = { lastDay: exit.lastDay, reason: approvalComment ? `${action.reason} (Approved: ${approvalComment})` : action.reason, handoverTo: exit.handoverTo ?? null };
      await checkExit(e, input);
      await withTransaction((session) => exitEmployee(req, e, input, session));
      res.json({ data: { ok: true, status: "suspended" } });
    } else if (action.type === "reactivate") {
      await User.updateOne({ _id: id }, { $set: { status: "active", pendingAction: null } });
      await audit(req, {
        action: "admin.user_reactivated",
        entity: "user",
        entityId: id,
        before: { status: user.status },
        after: { status: "active" },
        reason: approvalComment ? `${action.reason} (Approved: ${approvalComment})` : action.reason,
      });
      res.json({ data: { ok: true, status: "active" } });
    }
  });

  /** Checker rejects a pending staff action. */
  r.post("/users/:id/reject-action", requirePermission("users.approve"), requireRecentAuth(), validateBody(staffActionRejectInput), async (req, res) => {
    const id = String(req.params.id);
    const { reason } = req.body as { reason: string };
    const user = await User.findById(id);
    if (!user) throw notFound("User not found");
    if (!user.pendingAction) throw badRequest("No pending action for this user");

    const action = user.pendingAction;
    const actionObj = typeof (action as any).toObject === "function" ? (action as any).toObject() : JSON.parse(JSON.stringify(action));
    await User.updateOne({ _id: id }, { $set: { pendingAction: null } });
    await audit(req, {
      action: "admin.staff_action_rejected",
      entity: "user",
      entityId: id,
      reason,
      before: { pendingAction: actionObj },
    });
    res.json({ data: { ok: true, rejected: true } });
  });

  /**
   * Central Admin gives a staff member a one-time temporary password (e.g. when the invite or reset email can't
   * reach them). It is returned once and never stored: only its hash is kept. Every session of that person ends,
   * old reset / invite links stop working, and their next sign-in can do nothing until they choose their own password.
   */
  r.post("/users/:id/reset-password", requirePermission("users.password.reset"), requireRecentAuth(), validateBody(adminPasswordResetInput), async (req, res) => {
    const id = String(req.params.id);
    const { reason } = req.body as { reason?: string };
    if (id === req.user!.userId) throw forbidden("Change your own password under Account");
    const user = await User.findById(id).lean();
    if (!user || !(isStaffRole(user.role) || user.isStaff || user.role === "growth_partner")) throw notFound("Staff account not found");
    if (!mayResetPasswordOf(user.role)) throw forbidden("A Founder's password can't be reset here. The Founder uses Forgot password.");
    if (user.status === "suspended") throw conflict("This account is suspended. Reactivate it first.");

    const temporaryPassword = newTemporaryPassword();
    const passwordHash = await hashPassword(cfg, temporaryPassword);
    const at = new Date();
    const sessionsEnded = await withTransaction(async (session) => {
      await User.updateOne(
        { _id: id },
        { $set: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null, passwordResetTokenHash: null, passwordResetExpiresAt: null } },
        { session },
      );
      const ended = (await revokeAllSessions(id, session)).modifiedCount;
      await audit(req, { action: "admin.user_password_reset", entity: "user", entityId: id, after: { email: user.email, mustChangePassword: true, sessionsEnded: ended }, reason: reason || null }, session);
      return ended;
    });
    // A notice without the password: if they didn't expect it, they tell someone.
    await notify("user.password_reset_by_admin", [{ userId: id, email: user.email }], { fullName: user.fullName, adminName: req.user!.fullName, at: `${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(at)} IST` });
    res.json({ data: { userId: id, temporaryPassword, mustChangePassword: true, sessionsEnded } });
  });

  /** List active sessions for a user. */
  r.get("/users/:id/sessions", requirePermission("users.manage"), async (req, res) => {
    const id = String(req.params.id);
    const sessions = await Session.find({ userId: id, revokedAt: null, expiresAt: { $gt: new Date() } })
      .sort({ lastSeenAt: -1 })
      .lean();

    res.json({
      data: sessions.map((s) => ({
        sessionId: String(s._id),
        issuedAt: s.issuedAt,
        lastSeenAt: s.lastSeenAt,
        expiresAt: s.expiresAt,
        ip: s.ip,
        device: s.device,
        current: String(s._id) === req.sessionId,
      })),
    });
  });

  /** Revoke a specific session for a user. */
  r.delete("/users/:id/sessions/:sessionId", requirePermission("users.manage"), async (req, res) => {
    const id = String(req.params.id);
    const sessionId = String(req.params.sessionId);
    await Session.updateOne({ _id: sessionId, userId: id }, { $set: { revokedAt: new Date() } });
    await audit(req, { action: "admin.session_revoked", entity: "session", entityId: sessionId });
    res.json({ data: { ok: true } });
  });

  /** Revoke all active sessions for a user. */
  r.delete("/users/:id/sessions", requirePermission("users.manage"), async (req, res) => {
    const id = String(req.params.id);
    await revokeAllSessions(id);
    await audit(req, { action: "admin.sessions_revoked_all", entity: "user", entityId: id });
    res.json({ data: { ok: true } });
  });

  /**
   * Priority 1: the cities a staff member may work in (null = all). Read on every request, so it applies to the
   * person's next click without signing out. Nobody changes their own.
   */
  r.put("/users/:id/cities", requirePermission("users.cities.assign"), requireRecentAuth(), validateBody(staffCitiesInput), async (req, res) => {
    const id = String(req.params.id);
    const { cityIds: asked, reason } = req.body as StaffCitiesInput;
    if (id === req.user!.userId) throw forbidden("You cannot change your own cities");
    const before = await User.findById(id).lean();
    if (!before || !isStaffRole(before.role)) throw notFound("Staff account not found");
    const problem = staffCityProblem(before.role, asked);
    if (problem) throw badRequest(problem, { fieldErrors: { cityIds: [problem] } });
    const cityIds = await checkCities(asked);
    const after = await User.findOneAndUpdate({ _id: id }, { $set: { cityIds } }, { returnDocument: "after" }).lean();
    await audit(req, { action: "user.cities.assign", entity: "user", entityId: id, before: { cityIds: before.cityIds ?? null }, after: { cityIds }, reason });
    // Work in a city the person no longer covers stays theirs on paper but they can't open it: someone has to take it over.
    const left = cityIds ? { cityId: { $nin: cityIds, $ne: null } } : null;
    const [tasks, leads] = left ? await Promise.all([Task.countDocuments({ ...left, assigneeId: id, status: { $in: [...TASK_OPEN] } }), SalesLead.countDocuments({ ...left, ownerId: id, status: "open" })]) : [0, 0];
    res.json({ data: { ...toSessionUser(after!), leftBehind: { tasks, leads } } });
  });

  /** Role change is logged with before/after and a mandatory reason; the user's sessions are revoked. Requires recent re-auth. Maker-checker for staff. */
  r.post("/users/:id/role", requirePermission("users.role.assign"), requireRecentAuth(), validateBody(roleAssignInput), async (req, res) => {
    const id = String(req.params.id);
    const { role, reason, cityIds: asked } = req.body as z.infer<typeof roleAssignInput>;
    if (id === req.user!.userId) throw new AppError(403, "FORBIDDEN", "You cannot change your own role");

    const before = await User.findById(id).lean();
    if (!before) throw notFound("User not found");
    if (before.role === role) return res.json({ data: toSessionUser(before) });
    // Cities go with the role: kept when the new role can have them, unless new ones are given.
    const kept = isStaffRole(role) && !isCentralRole(role) && Array.isArray(before.cityIds) && before.cityIds.length ? before.cityIds : null;
    const cityIds = await checkCities(asked === undefined ? kept : asked);
    const problem = staffCityProblem(role, cityIds);
    if (problem) throw badRequest(problem, { fieldErrors: { cityIds: [problem] } });

    if (CHECKED_STAFF_ROLES.includes(role) || CHECKED_STAFF_ROLES.includes(before.role as Role)) {
      const pendingAction = {
        type: "role_change" as const,
        targetRole: role,
        targetCityIds: cityIds,
        reason,
        proposedBy: req.user!.userId,
        proposedAt: new Date(),
      };
      await User.updateOne({ _id: id }, { $set: { pendingAction } });
      await audit(req, {
        action: "admin.staff_role_change_proposed",
        entity: "user",
        entityId: id,
        before: { role: before.role },
        after: { pendingRole: role },
        reason,
      });
      res.status(202).json({
        data: {
          pending: true,
          message: "Staff role change submitted for checker approval",
          pendingAction,
        },
      });
      return;
    }

    const out = await withTransaction(async (session) => {
      const after = await User.findOneAndUpdate(
        { _id: id },
        { $set: { role, isStaff: isStaffRole(role), cityIds } },
        { returnDocument: "after", session },
      ).lean();
      await revokeAllSessions(id, session);
      await audit(req, { action: "user.role.assign", entity: "user", entityId: id, before: { role: before.role, cityIds: before.cityIds ?? null }, after: { role, cityIds }, reason }, session);
      return toSessionUser(after!);
    });
    res.json({ data: out });
  });

  return r;
}
