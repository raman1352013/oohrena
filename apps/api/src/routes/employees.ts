import { Router } from "express";
import { z } from "zod";
import {
  EMPLOYEE_STATUSES, ROLE_LABELS, STAFF_ROLES, departmentCreateInput, departmentUpdateInput, employeeCreateInput, employeeExitInput, employeeUpdateInput, employeeStatusOf, scopeFor,
  type AssignablePerson, type DepartmentCreateInput, type DepartmentUpdateInput, type EmployeeCreateInput, type EmployeeExitInput, type EmployeeUpdateInput, type EmploymentStatus, type MyEmployee, type Role,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { withTransaction } from "../lib/tx.js";
import { cityIdsFor, requirePermission, requireRecentAuth } from "../middleware/auth.js";
import { allowCityRoutes, registerCityFinder } from "../middleware/city-guard.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Department, Employee, type EmployeeDoc } from "../models/employee.js";
import { User } from "../models/foundation.js";
import { LocationMaster } from "../models/location-master.js";
import { CityRollout } from "../models/city-rollout.js";
import { assertManager, checkAreas, checkExit, checkPost, activeStaff, departmentViews, employeeDetail, employeeViews, exitEmployee, teamBelow } from "../services/employees.js";
import { allOf, cityScopeOf, coversCities } from "../services/city-scope.js";
import { CHECKED_SUSPEND, checkNewStaff, createStaffAccount, sendInvite } from "../services/staff.js";

registerCityFinder("EMP", async (id) => {
  const e = await Employee.findById(id).select("userId").lean();
  const u = e ? await User.findById(e.userId).select("role cityIds").lean() : null;
  // A limited person sees colleagues who work in one of their cities; people who cover every city are HQ's.
  return u ? { cityIds: cityIdsFor(u) ?? [], any: true } : null;
});
allowCityRoutes(["GET /admin/employees", "GET /admin/departments", "GET /me/employee", "GET /staff/assignable", "GET /staff/areas"]);

const nameKey = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();

/** Priority 2, Employee Master — /api/v1/admin/employees and /api/v1/admin/departments. */
export function employeeRoutes(cfg: Config) {
  const r = Router();
  const load = async (id: string) => {
    const e = await Employee.findById(id).lean<EmployeeDoc>();
    if (!e) throw notFound("Employee not found");
    return e;
  };

  /* ---------- Departments and designations ---------- */
  r.get("/departments", requirePermission("employees.read"), async (_req, res) => {
    res.json({ data: await departmentViews() });
  });
  r.post("/departments", requirePermission("employees.manage"), validateBody(departmentCreateInput), async (req, res) => {
    const input = req.body as DepartmentCreateInput;
    await assertManager(input.headId, null);
    if (await Department.exists({ nameKey: nameKey(input.name) })) throw conflict("This department already exists");
    const id = await nextId("DPT");
    await Department.create({ _id: id, name: input.name, nameKey: nameKey(input.name), designations: input.designations, headId: input.headId, createdBy: req.user!.userId });
    await audit(req, { action: "department.create", entity: "department", entityId: id, after: input });
    res.status(201).json({ data: (await departmentViews()).find((d) => d.departmentId === id) });
  });
  r.patch("/departments/:id", requirePermission("employees.manage"), validateBody(departmentUpdateInput), async (req, res) => {
    const { reason, ...input } = req.body as DepartmentUpdateInput;
    const id = String(req.params.id);
    const d = await Department.findById(id).lean();
    if (!d) throw notFound("Department not found");
    if (input.headId !== undefined) await assertManager(input.headId, null);
    if (input.name && (await Department.exists({ nameKey: nameKey(input.name), _id: { $ne: id } }))) throw conflict("This department already exists");
    if (input.designations || input.active === false) {
      const used = (await Employee.distinct("designation", { departmentId: id, status: { $ne: "exited" } })) as string[];
      if (input.active === false && used.length) throw conflict("Move its people to another department first");
      const gone = input.designations ? used.filter((x) => !input.designations!.includes(x)) : [];
      if (gone.length) throw conflict(`In use: ${gone.join(", ")}`);
    }
    await Department.updateOne({ _id: id }, { $set: { ...input, ...(input.name ? { nameKey: nameKey(input.name) } : {}) } });
    await audit(req, { action: "department.update", entity: "department", entityId: id, before: { name: d.name, designations: d.designations, headId: d.headId, active: d.active }, after: input, reason });
    res.json({ data: (await departmentViews()).find((x) => x.departmentId === id) });
  });

  /* ---------- Employees ---------- */
  r.get("/employees", requirePermission("employees.read"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(EMPLOYEE_STATUSES).optional(), departmentId: z.string().max(20).optional(), cityId: z.string().max(20).optional() }), req);
    const s = cityScopeOf(req);
    // A limited person gets people of their cities. HQ choosing a city also gets the people who cover every city.
    const users = allOf(
      { role: { $in: [...STAFF_ROLES] } },
      s.own ? { cityIds: { $in: s.own } } : {},
      s.asked ? (s.own ? { cityIds: s.asked } : { $or: [{ cityIds: s.asked }, { cityIds: null }] }) : {},
    );
    const ids = s.own || s.asked ? await User.distinct("_id", users) : null;
    const rows = await Employee.find({ ...(ids ? { userId: { $in: ids } } : {}), ...(q.departmentId ? { departmentId: q.departmentId } : {}) }).sort({ _id: -1 }).limit(2000).lean<EmployeeDoc[]>();
    const items = (await employeeViews(rows)).filter((e) => !q.status || e.status === q.status);
    // Staff logins that have no employee record yet: Admin completes them.
    const without = scopeFor(req.user!.role, "employees.manage")
      ? (await User.find({ role: { $in: [...STAFF_ROLES] }, status: "active", _id: { $nin: await Employee.distinct("userId") } }).select("fullName email role").sort({ fullName: 1 }).lean()).map((u) => ({ userId: u._id, fullName: u.fullName, email: u.email, role: u.role as Role }))
      : [];
    res.json({ data: { items, withoutRecord: without } });
  });

  r.post("/employees", requirePermission("employees.manage"), validateBody(employeeCreateInput), async (req, res) => {
    const input = req.body as EmployeeCreateInput;
    const designation = await checkPost(input.departmentId, input.designation);
    let cityIds: string[] | null;
    if (input.account) cityIds = await checkNewStaff(req, input.account);
    else {
      const u = await activeStaff(input.userId!);
      if (!u) throw notFound("Staff account not found");
      if (await Employee.exists({ userId: u.userId })) throw conflict("This person already has an employee record");
      cityIds = u.cityIds;
    }
    await assertManager(input.managerId, input.userId ?? null);
    await checkAreas(input.areaIds, cityIds);
    const by = req.user!.userId;
    const out = await withTransaction(async (session) => {
      const account = input.account ? await createStaffAccount(req, cfg, input.account, cityIds, session) : null;
      const userId = account?.user.userId ?? input.userId!;
      const _id = await nextId("EMP", session);
      const [e] = await Employee.create(
        [{
          _id, userId, departmentId: input.departmentId, designation, managerId: input.managerId, areaIds: input.areaIds, joinedOn: input.joinedOn,
          status: "onboarding", history: [{ at: new Date(), by, what: "Employee record created", reason: null }], createdBy: by,
        }],
        { session },
      );
      await audit(req, { action: "employee.create", entity: "employee", entityId: _id, after: { userId, departmentId: input.departmentId, designation, managerId: input.managerId, joinedOn: input.joinedOn } }, session);
      return { e: e!.toObject() as EmployeeDoc, account };
    });
    const invite = out.account ? await sendInvite(cfg, "user.invited", out.account.user, out.account.inviteToken, { role: ROLE_LABELS[out.account.user.role], fullName: out.account.user.fullName }) : null;
    res.status(201).json({ data: { employee: (await employeeViews([out.e]))[0], ...(invite ?? {}) } });
  });

  r.get("/employees/:id", requirePermission("employees.read"), async (req, res) => {
    res.json({ data: await employeeDetail(await load(String(req.params.id))) });
  });

  r.patch("/employees/:id", requirePermission("employees.manage"), validateBody(employeeUpdateInput), async (req, res) => {
    const { reason, ...input } = req.body as EmployeeUpdateInput;
    const e = await load(String(req.params.id));
    if (e.status === "exited") throw conflict("This person has left the company");
    const set: Record<string, unknown> = {};
    if (input.departmentId || input.designation) {
      set.departmentId = input.departmentId ?? e.departmentId;
      set.designation = await checkPost(String(set.departmentId), input.designation ?? e.designation);
    }
    if (input.managerId !== undefined) { await assertManager(input.managerId, e.userId); set.managerId = input.managerId; }
    if (input.joinedOn) set.joinedOn = input.joinedOn;
    if (input.areaIds) {
      const u = await User.findById(e.userId).select("role cityIds").lean();
      await checkAreas(input.areaIds, u ? cityIdsFor(u) : []);
      set.areaIds = input.areaIds;
    }
    const before = Object.fromEntries(Object.keys(set).map((k) => [k, (e as unknown as Record<string, unknown>)[k] ?? null]));
    const changed = Object.keys(set).filter((k) => JSON.stringify(set[k]) !== JSON.stringify(before[k]));
    if (changed.length) {
      const label: Record<string, string> = { departmentId: "Department", designation: "Designation", managerId: "Reporting manager", joinedOn: "Joining date", areaIds: "Areas" };
      const text = (v: unknown) => (Array.isArray(v) ? (v.length ? v.join(", ") : "none") : v ? String(v) : "none");
      const what = changed.map((k) => `${label[k]}: ${text(before[k])} → ${text(set[k])}`).join("; ");
      await Employee.updateOne({ _id: e._id }, { $set: set, $push: { history: { at: new Date(), by: req.user!.userId, what, reason } } });
      await audit(req, { action: "employee.update", entity: "employee", entityId: e._id, before, after: set, reason });
    }
    res.json({ data: await employeeDetail(await load(e._id)) });
  });

  r.post("/employees/:id/activate", requirePermission("employees.manage"), async (req, res) => {
    const e = await load(String(req.params.id));
    const done = await Employee.updateOne({ _id: e._id, status: "onboarding" }, { $set: { status: "active" }, $push: { history: { at: new Date(), by: req.user!.userId, what: "Onboarding finished", reason: null } } });
    if (!done.modifiedCount) throw conflict("Only a person who is being onboarded can be made active");
    await audit(req, { action: "employee.activate", entity: "employee", entityId: e._id, before: { status: e.status }, after: { status: "active" } });
    res.json({ data: await employeeDetail(await load(e._id)) });
  });

  /** Exit ends access at once. For roles whose suspension needs a second person, the exit waits for that person too. */
  r.post("/employees/:id/exit", requirePermission("employees.manage"), requireRecentAuth(), validateBody(employeeExitInput), async (req, res) => {
    const input = req.body as EmployeeExitInput;
    const e = await load(String(req.params.id));
    if (e.userId === req.user!.userId) throw forbidden("Someone else must record your exit");
    await checkExit(e, input);
    const u = await User.findById(e.userId).select("role").lean();
    if (u && CHECKED_SUSPEND.includes(u.role)) {
      const pendingAction = { type: "exit" as const, exit: input, reason: input.reason, proposedBy: req.user!.userId, proposedAt: new Date() };
      await User.updateOne({ _id: e.userId }, { $set: { pendingAction } });
      await audit(req, { action: "admin.staff_exit_proposed", entity: "user", entityId: e.userId, reason: input.reason, after: { exit: input } });
      res.status(202).json({ data: { pending: true, message: "Sent for approval. Access ends when a second person approves." } });
      return;
    }
    await withTransaction((session) => exitEmployee(req, e, input, session));
    res.json({ data: { pending: false, employee: await employeeDetail(await load(e._id)) } });
  });

  /** Somebody comes back: the record opens again; the login is reinstated separately in Users. */
  r.post("/employees/:id/rejoin", requirePermission("employees.manage"), requireRecentAuth(), validateBody(z.object({ joinedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"), reason: z.string().trim().min(3, "Give a reason").max(500) }).strict()), async (req, res) => {
    const { joinedOn, reason } = req.body as { joinedOn: string; reason: string };
    const e = await load(String(req.params.id));
    const done = await Employee.updateOne(
      { _id: e._id, status: "exited" },
      { $set: { status: "onboarding", joinedOn, exit: null }, $push: { history: { at: new Date(), by: req.user!.userId, what: `Came back (left on ${e.exit?.lastDay ?? "?"})`, reason } } },
    );
    if (!done.modifiedCount) throw conflict("This person hasn't left");
    await audit(req, { action: "employee.rejoin", entity: "employee", entityId: e._id, before: { status: "exited" }, after: { status: "onboarding", joinedOn }, reason });
    res.json({ data: await employeeDetail(await load(e._id)) });
  });
  return r;
}

/** What every staff member may read: their own record, and the people work can be given to. */
export function staffRoutes() {
  const r = Router();

  r.get("/me/employee", requirePermission("tasks.work"), async (req, res) => {
    const e = await Employee.findOne({ userId: req.user!.userId }).lean<EmployeeDoc>();
    const v = e ? (await employeeViews([e]))[0] : null;
    const data: MyEmployee = v ? { employeeId: v.employeeId, department: v.department, designation: v.designation, managerName: v.managerName, areas: v.areas, joinedOn: v.joinedOn, status: v.status } : null;
    res.json({ data });
  });

  /** People a task or lead can be given to. `cityId` keeps only those who work there. */
  r.get("/staff/assignable", requirePermission("tasks.work"), async (req, res) => {
    const q = parseQuery(z.object({ cityId: z.string().regex(/^CTY-\d{6}$/).optional(), for: z.enum(["task", "crm"]).default("task") }), req);
    const u = req.user!;
    const everyone = !!scopeFor(u.role, "tasks.assign") || !!scopeFor(u.role, "crm.assign");
    const team = everyone ? null : new Set([u.userId, ...(await teamBelow(u.userId))]);
    const [people, posts] = await Promise.all([
      User.find({ role: { $in: [...STAFF_ROLES] }, status: "active" }).select("fullName role cityIds").sort({ fullName: 1 }).lean(),
      Employee.find().select("userId designation status").lean(),
    ]);
    const post = new Map(posts.map((p) => [p.userId, p]));
    const data = people
      .map((p): AssignablePerson => ({ userId: p._id, fullName: p.fullName, role: p.role, designation: post.get(p._id)?.designation ?? null, cityIds: cityIdsFor(p) }))
      .filter((p) => employeeStatusOf((post.get(p.userId)?.status ?? "active") as EmploymentStatus, "active") !== "exited")
      .filter((p) => !team || team.has(p.userId))
      // A limited person gives work to people of their own cities, not to HQ.
      .filter((p) => !u.cityIds || p.userId === u.userId || !!p.cityIds?.some((c) => u.cityIds!.includes(c)))
      .filter((p) => !q.cityId || coversCities(p.cityIds, [q.cityId]))
      .filter((p) => q.for !== "crm" || !!scopeFor(p.role as Role, "crm.work"));
    res.json({ data });
  });

  /** Areas of the cities this person works in, or of one city. */
  r.get("/staff/areas", requirePermission("cities.mine"), async (req, res) => {
    const q = parseQuery(z.object({ cityId: z.string().regex(/^CTY-\d{6}$/).optional() }), req);
    const own = req.user!.cityIds ?? null;
    const cities = await CityRollout.find(allOf(own ? { _id: { $in: own } } : {}, q.cityId ? { _id: q.cityId } : {})).select("city stateCode cityKey").lean();
    if (!cities.length) return res.json({ data: [] });
    const rows = await LocationMaster.find({ active: true, areaKey: { $ne: "" }, $or: cities.map((c) => ({ stateCode: c.stateCode, cityKey: c.cityKey })) }).sort({ city: 1, area: 1 }).lean();
    res.json({ data: rows.map((a) => ({ areaId: a._id, area: a.area, city: a.city, cityId: cities.find((c) => c.stateCode === a.stateCode && c.cityKey === a.cityKey)!._id })) });
  });
  return r;
}
