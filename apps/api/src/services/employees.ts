import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  TASK_LIVE, employeeStatusOf, isStaffRole, managerLoop, managersAbove, peopleBelow,
  type DepartmentItem, type EmployeeDetail, type EmployeeExitInput, type EmployeeItem, type EmploymentStatus, type OpenWork, type Role,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict } from "../lib/errors.js";
import { cityNames, userNames } from "../lib/names.js";
import { cityIdsFor } from "../middleware/auth.js";
import { Appointment, SalesLead } from "../models/crm.js";
import { CityRollout } from "../models/city-rollout.js";
import { Department, Employee, type EmployeeDoc } from "../models/employee.js";
import { User } from "../models/foundation.js";
import { LocationMaster } from "../models/location-master.js";
import { Task, TaskActivity } from "../models/task.js";
import { coversCities } from "./city-scope.js";
import { revokeAllSessions } from "./session.js";

/* ---------- Reporting lines ---------- */
/** Everyone's current manager. People who left are out, so nothing is escalated to them. */
export async function managerMap(): Promise<Map<string, string | null>> {
  const rows = await Employee.find({ status: { $ne: "exited" } }).select("userId managerId").lean();
  return new Map(rows.map((e) => [e.userId, e.managerId ?? null]));
}
/** Logins of everybody reporting to this person, directly or further down. */
export const teamBelow = async (userId: string) => peopleBelow(userId, await managerMap());
export { managersAbove };

/** A reporting manager must be an active staff login, not the person, and not somebody below them. */
export async function assertManager(managerId: string | null, person: string | null) {
  if (!managerId) return;
  const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { managerId: [m] } }); };
  if (managerId === person) fail("A person can't report to themselves");
  const m = await User.findOne({ _id: managerId, status: "active" }).select("role").lean();
  if (!m || !isStaffRole(m.role) || (await Employee.exists({ userId: managerId, status: "exited" }))) fail("Choose an active staff member");
  if (person && managerLoop(person, managerId, await managerMap())) fail("This would make a circle: that person already reports to this one");
}

/** Active staff only, for pickers and checks. */
export async function activeStaff(userId: string) {
  const u = await User.findOne({ _id: userId, status: "active" }).select("fullName role cityIds email mobile").lean();
  if (!u || !isStaffRole(u.role) || (await Employee.exists({ userId, status: "exited" }))) return null;
  return { userId: u._id, fullName: u.fullName, role: u.role as Role, email: u.email, mobile: u.mobile, cityIds: cityIdsFor(u) };
}

/* ---------- Views ---------- */
type UserLite = { _id: string; fullName: string; email: string; mobile: string; role: string; status?: string | null; cityIds?: string[] | null; lastLoginAt?: Date | null };
export async function employeeViews(rows: EmployeeDoc[]): Promise<EmployeeItem[]> {
  const users = new Map((await User.find({ _id: { $in: rows.map((e) => e.userId) } }).lean<UserLite[]>()).map((u) => [u._id, u]));
  const [managers, departments, cities, areas] = await Promise.all([
    userNames(rows.map((e) => e.managerId)),
    Department.find({ _id: { $in: rows.map((e) => e.departmentId) } }).select("name").lean(),
    cityNames([...users.values()].flatMap((u) => cityIdsFor(u) ?? [])),
    LocationMaster.find({ _id: { $in: rows.flatMap((e) => e.areaIds) } }).select("area city").lean(),
  ]);
  return rows.flatMap((e) => {
    const u = users.get(e.userId);
    if (!u) return [];
    const own = cityIdsFor(u);
    return [{
      employeeId: e._id, userId: e.userId, fullName: u.fullName, email: u.email, mobile: u.mobile, role: u.role as Role,
      cityIds: own, cities: (own ?? []).map((c) => cities.get(c) ?? c),
      departmentId: e.departmentId, department: departments.find((d) => d._id === e.departmentId)?.name ?? e.departmentId, designation: e.designation,
      managerId: e.managerId ?? null, managerName: e.managerId ? (managers.get(e.managerId) ?? null) : null,
      areas: e.areaIds.map((id) => ({ areaId: id, name: areas.find((a) => a._id === id)?.area ?? id })),
      joinedOn: e.joinedOn, lastDay: e.exit?.lastDay ?? null, status: employeeStatusOf(e.status as EmploymentStatus, u.status ?? "active"), lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    }];
  });
}

export async function employeeDetail(e: EmployeeDoc): Promise<EmployeeDetail> {
  const [item] = await employeeViews([e]);
  const team = await Employee.find({ managerId: e.userId, status: { $ne: "exited" } }).select("userId designation").lean();
  const mentioned = (prefix: string) => e.history.flatMap((h) => h.what.match(new RegExp(`\\b${prefix}-\\d{6}\\b`, "g")) ?? []);
  const [names, departments, areas] = await Promise.all([
    userNames([...e.history.map((h) => h.by), ...mentioned("USR"), ...team.map((t) => t.userId), e.exit?.handoverTo]),
    Department.find({ _id: { $in: mentioned("DPT") } }).select("name").lean(),
    LocationMaster.find({ _id: { $in: mentioned("LOC") } }).select("area").lean(),
  ]);
  // The stored text keeps the exact IDs; people read names.
  const nameOf = new Map([...names, ...departments.map((d) => [d._id, d.name] as const), ...areas.map((a) => [a._id, a.area] as const)]);
  const readable = (what: string) => what.replace(/\b(?:USR|DPT|LOC)-\d{6}\b/g, (id) => nameOf.get(id) ?? id);
  return {
    ...item!,
    history: e.history.map((h) => ({ at: h.at.toISOString(), by: h.by, byName: names.get(h.by) ?? null, what: readable(h.what), reason: h.reason ?? null })).reverse(),
    team: team.map((t) => ({ userId: t.userId, fullName: names.get(t.userId) ?? t.userId, designation: t.designation })),
    openWork: await openWorkOf(e.userId),
    exit: e.exit ? { lastDay: e.exit.lastDay!, reason: e.exit.reason!, handoverTo: e.exit.handoverTo ?? null, handoverName: e.exit.handoverTo ? (names.get(e.exit.handoverTo) ?? null) : null, at: e.exit.at!.toISOString() } : null,
  };
}

export async function departmentViews(): Promise<DepartmentItem[]> {
  const [rows, counts] = await Promise.all([
    Department.find().sort({ name: 1 }).lean(),
    Employee.aggregate<{ _id: string; n: number }>([{ $match: { status: { $ne: "exited" } } }, { $group: { _id: "$departmentId", n: { $sum: 1 } } }]),
  ]);
  const heads = await userNames(rows.map((d) => d.headId));
  return rows.map((d) => ({ departmentId: d._id, name: d.name, designations: d.designations, headId: d.headId ?? null, headName: d.headId ? (heads.get(d.headId) ?? null) : null, active: d.active, people: counts.find((c) => c._id === d._id)?.n ?? 0 }));
}

/** The department must be in use and know the designation; returns the designation as written in the master. */
export async function checkPost(departmentId: string, designation: string): Promise<string> {
  const d = await Department.findById(departmentId).lean();
  if (!d || !d.active) throw badRequest("Choose a department", { fieldErrors: { departmentId: ["Choose a department"] } });
  const found = d.designations.find((x) => x.toLowerCase() === designation.toLowerCase());
  if (!found) throw badRequest("Choose a designation of this department", { fieldErrors: { designation: ["Choose a designation of this department"] } });
  return found;
}
/** Areas must be in the location master and lie in the person's cities. */
export async function checkAreas(areaIds: string[], cityIds: string[] | null) {
  if (!areaIds.length) return;
  const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { areaIds: [m] } }); };
  const rows = await LocationMaster.find({ _id: { $in: areaIds }, active: true, areaKey: { $ne: "" } }).select("stateCode cityKey").lean();
  if (rows.length !== areaIds.length) fail("Choose areas from the list");
  if (!cityIds) return;
  const cities = await CityRollout.find({ _id: { $in: cityIds } }).select("stateCode cityKey").lean();
  if (rows.some((a) => !cities.some((c) => c.stateCode === a.stateCode && c.cityKey === a.cityKey))) fail("An area is outside this person's cities");
}

/* ---------- Leaving ---------- */
const liveTask = { status: { $in: [...TASK_LIVE] } };
export async function openWorkOf(userId: string): Promise<OpenWork> {
  const [tasks, leads, appointments, reports, citiesManaged] = await Promise.all([
    Task.countDocuments({ ...liveTask, $or: [{ assigneeId: userId }, { reviewerId: userId }] }),
    SalesLead.countDocuments({ ownerId: userId, status: "open" }),
    Appointment.countDocuments({ assigneeId: userId, status: "scheduled" }),
    Employee.countDocuments({ managerId: userId, status: { $ne: "exited" } }),
    CityRollout.countDocuments({ managerId: userId }),
  ]);
  return { tasks, leads, appointments, reports, citiesManaged };
}

/** Everything that would block an exit, checked before it is done or sent for approval. */
export async function checkExit(e: EmployeeDoc, input: EmployeeExitInput) {
  if (e.status === "exited") throw conflict("This person has already left");
  const open = await openWorkOf(e.userId);
  const waiting = [[open.tasks, "task"], [open.leads, "sales lead"], [open.appointments, "appointment"]] as const;
  if (!input.handoverTo) {
    const list = waiting.filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`);
    if (list.length) throw new AppError(409, "CONFLICT", `Choose who takes over ${list.join(", ")}`, { fieldErrors: { handoverTo: ["Choose who takes over the open work"] } });
    return;
  }
  const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { handoverTo: [m] } }); };
  if (input.handoverTo === e.userId) fail("Choose someone else");
  const to = await activeStaff(input.handoverTo);
  if (!to) return fail("Choose an active staff member");
  const cities = [
    ...((await Task.distinct("cityId", { ...liveTask, assigneeId: e.userId })) as (string | null)[]),
    ...((await SalesLead.distinct("cityId", { ownerId: e.userId, status: "open" })) as string[]),
    ...((await Appointment.distinct("cityId", { assigneeId: e.userId, status: "scheduled" })) as string[]),
  ].filter((c): c is string => !!c);
  const outside = [...new Set(cities)].filter((c) => !coversCities(to.cityIds, [c]));
  if (outside.length) fail(`${to.fullName} doesn't work in ${[...(await cityNames(outside)).values()].join(", ")}`);
}

/**
 * Employee exit (UAT-EX-01…03): the login stops at once, open work moves to the person taking over, and every record
 * the leaver made stays as it is. Runs in the caller's transaction.
 */
export async function exitEmployee(req: Request, e: EmployeeDoc, input: EmployeeExitInput, session: ClientSession) {
  const by = req.user!.userId;
  const at = new Date();
  const to = input.handoverTo;
  const moved = await Employee.findOneAndUpdate(
    { _id: e._id, status: { $ne: "exited" } },
    { $set: { status: "exited", exit: { ...input, by, at } }, $push: { history: { at, by, what: "Left the company", reason: input.reason } } },
    { session },
  ).lean();
  if (!moved) throw conflict("This person has already left");

  await User.updateOne({ _id: e.userId }, { $set: { status: "suspended", pendingAction: null, passwordResetTokenHash: null, passwordResetExpiresAt: null } }, { session });
  await revokeAllSessions(e.userId, session);

  // Their team reports one level up until Admin decides otherwise.
  const up = e.managerId ?? to;
  await Employee.updateMany({ managerId: e.userId, status: { $ne: "exited" }, userId: { $ne: up } }, { $set: { managerId: up }, $push: { history: { at, by, what: `Reporting manager changed: ${e.userId} left`, reason: null } } }, { session });
  if (up) await Employee.updateMany({ managerId: e.userId, status: { $ne: "exited" }, userId: up }, { $set: { managerId: null } }, { session });
  await CityRollout.updateMany({ managerId: e.userId }, { $set: { managerId: null } }, { session });
  await Department.updateMany({ headId: e.userId }, { $set: { headId: null } }, { session });

  const handed = { tasks: 0, leads: 0, appointments: 0 };
  if (to) {
    const tasks = await Task.find({ ...liveTask, $or: [{ assigneeId: e.userId }, { reviewerId: e.userId }] }).session(session).lean();
    for (const t of tasks) {
      const set: Record<string, unknown> = {};
      const worked = new Set(t.workedBy);
      if (t.assigneeId === e.userId) {
        worked.add(e.userId);
        set.assigneeId = to;
        set.workedBy = [...worked];
        set.escalationLevel = 0;
        set.escalatedTo = [];
        // Work in hand starts again with the new person; work already sent for review stays there.
        if (!["created", "submitted", "under_review", "approved"].includes(t.status)) { set.status = "assigned"; set.blockedReason = null; set.blockedAt = null; }
      }
      const assignee = (set.assigneeId ?? t.assigneeId) as string | null;
      // The reviewer can't be someone who did the work.
      if (t.reviewerId === e.userId || t.reviewerId === assignee) set.reviewerId = [to, e.managerId, by].find((p) => p && p !== assignee && !worked.has(p)) ?? null;
      await Task.updateOne({ _id: t._id }, { $set: set }, { session });
      await TaskActivity.create([{ taskId: t._id, by, type: "handover", from: e.userId, to, text: input.reason }], { session });
      handed.tasks++;
    }
    const line = { at, by, what: `Handed over from ${e.userId} to ${to}`, note: input.reason };
    handed.leads = (await SalesLead.updateMany({ ownerId: e.userId, status: "open" }, { $set: { ownerId: to }, $push: { history: line } }, { session })).modifiedCount;
    handed.appointments = (await Appointment.updateMany({ assigneeId: e.userId, status: "scheduled" }, { $set: { assigneeId: to } }, { session })).modifiedCount;
  }
  await audit(req, { action: "employee.exit", entity: "employee", entityId: e._id, before: { status: e.status }, after: { status: "exited", lastDay: input.lastDay, handoverTo: to, handed }, reason: input.reason }, session);
  return handed;
}
