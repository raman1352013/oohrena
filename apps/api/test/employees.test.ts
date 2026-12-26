import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { managerLoop, managersAbove, peopleBelow } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Employee } from "../src/models/employee.js";
import { Session, User } from "../src/models/foundation.js";
import { LocationMaster } from "../src/models/location-master.js";
import { Task } from "../src/models/task.js";
import { dayPlus } from "./fixtures.js";
import { GOOD_PW, bearer, createStaff, mobileFor, startTestDb, stopTestDb, testApp, uniq } from "./helpers.js";
import { GWALIOR, JHANSI, limitedStaff } from "./two-cities.js";

/** Priority 2, Employee Master (Module 3; UAT-AC-01, UAT-TM-02, UAT-EX-01…03). */
describe("Employee Master", () => {
  const { app, cfg } = testApp();
  let admin: { token: string; userId: string };
  let admin2: { token: string; userId: string };
  let gwalior: string;
  let jhansi: string;
  let dpt: string;
  const post = (url: string, token: string, body: object = {}) => request(app).post(`/api/v1${url}`).set(bearer(token)).send(body);
  const get = (url: string, token: string) => request(app).get(`/api/v1${url}`).set(bearer(token));
  const account = (o: Record<string, unknown> = {}) => ({ fullName: "Ravi Field", email: `emp-${uniq()}@example.test`, mobile: mobileFor(), role: "field_executive", cityIds: [gwalior], ...o });
  const add = async (o: Record<string, unknown> = {}) => {
    const r = await post("/admin/employees", admin.token, { account: account(), departmentId: dpt, designation: "Field Executive", joinedOn: dayPlus(-30), ...o });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.data as { employee: { employeeId: string; userId: string; status: string; email: string }; devInviteLink: string };
  };
  const reauthed = (token: string) => post("/auth/reauth", token, { password: GOOD_PW });

  beforeAll(async () => {
    await startTestDb();
    admin = await createStaff(app, cfg, "admin");
    admin2 = await createStaff(app, cfg, "admin");
    gwalior = await cityRowFor(GWALIOR);
    jhansi = await cityRowFor(JHANSI);
  });
  afterAll(stopTestDb);

  it("reporting lines: circles are found, chains are read in both directions", () => {
    const m = new Map<string, string | null>([["a", null], ["b", "a"], ["c", "b"], ["d", "b"]]);
    expect(managerLoop("a", "c", m)).toBe(true);
    expect(managerLoop("a", "a", m)).toBe(true);
    expect(managerLoop("d", "c", m)).toBe(false);
    expect(managersAbove("c", m)).toEqual(["b", "a"]);
    expect(peopleBelow("a", m).sort()).toEqual(["b", "c", "d"]);
  });

  it("department and designation master, with unique IDs and an audit entry", async () => {
    const r = await post("/admin/departments", admin.token, { name: "Field Sales", designations: ["Field Executive", "Team Lead"] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    dpt = r.body.data.departmentId;
    expect(dpt).toMatch(/^DPT-\d{6}$/);
    expect((await post("/admin/departments", admin.token, { name: " field  SALES " })).status).toBe(409);
    expect((await post("/admin/departments", admin.token, { name: "" })).status).toBe(400);
    expect(await AuditLog.countDocuments({ action: "department.create", entityId: dpt })).toBe(1);
    const founder = await createStaff(app, cfg, "founder");
    expect((await get("/admin/departments", founder.token)).status).toBe(200);
    expect((await post("/admin/departments", founder.token, { name: "Legal" })).status).toBe(403);
    expect((await get("/admin/departments", (await createStaff(app, cfg, "ops")).token)).status).toBe(403);
  });

  it("adds an employee with a new login in one step; the person sets the password from the invite", async () => {
    const { employee, devInviteLink } = await add();
    expect(employee.employeeId).toMatch(/^EMP-\d{6}$/);
    expect(employee.status).toBe("onboarding");
    const token = new URL(devInviteLink).searchParams.get("token")!;
    expect((await request(app).post("/api/v1/auth/reset-password").send({ token, password: GOOD_PW })).status).toBe(200);
    const login = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email: employee.email, password: GOOD_PW });
    expect(login.status).toBe(200);
    const me = await get("/me/employee", login.body.data.token);
    expect(me.body.data).toMatchObject({ employeeId: employee.employeeId, department: "Field Sales", designation: "Field Executive" });
    expect((await post(`/admin/employees/${employee.employeeId}/activate`, admin.token)).body.data.status).toBe("active");
    expect((await post(`/admin/employees/${employee.employeeId}/activate`, admin.token)).status).toBe(409);
  });

  it("refuses wrong data: unknown designation, taken email, second record, city role without a city", async () => {
    const base = { departmentId: dpt, joinedOn: dayPlus(0) };
    expect((await post("/admin/employees", admin.token, { ...base, account: account(), designation: "Astronaut" })).body.error.details.fieldErrors.designation).toBeTruthy();
    const { employee } = await add();
    expect((await post("/admin/employees", admin.token, { ...base, designation: "Team Lead", account: account({ email: employee.email }) })).status).toBe(409);
    expect((await post("/admin/employees", admin.token, { ...base, designation: "Team Lead", userId: employee.userId })).status).toBe(409);
    expect((await post("/admin/employees", admin.token, { ...base, designation: "Team Lead", account: account({ cityIds: null }) })).status).toBe(400);
    expect((await post("/admin/employees", admin.token, { ...base, designation: "Team Lead" })).status).toBe(400);
    expect((await get("/admin/employees/EMP-999999", admin.token)).status).toBe(404);
  });

  it("an existing staff login without a record is listed and completed", async () => {
    const ops = await createStaff(app, cfg, "ops");
    const list = await get("/admin/employees", admin.token);
    expect(list.body.data.withoutRecord.map((u: { userId: string }) => u.userId)).toContain(ops.userId);
    expect((await post("/admin/employees", admin.token, { userId: ops.userId, departmentId: dpt, designation: "Team Lead", joinedOn: dayPlus(-5) })).status).toBe(201);
    const after = await get("/admin/employees", admin.token);
    expect(after.body.data.withoutRecord.map((u: { userId: string }) => u.userId)).not.toContain(ops.userId);
  });

  it("reporting manager: no circles, only active staff; every change keeps its history", async () => {
    const lead = (await add({ designation: "Team Lead" })).employee;
    const exec = (await add({ managerId: lead.userId })).employee;
    const patch = (id: string, body: object) => request(app).patch(`/api/v1/admin/employees/${id}`).set(bearer(admin.token)).send(body);
    expect((await patch(lead.employeeId, { managerId: exec.userId, reason: "Swap" })).status).toBe(400);
    expect((await patch(lead.employeeId, { managerId: lead.userId, reason: "Swap" })).status).toBe(400);
    expect((await patch(exec.employeeId, { designation: "Team Lead" })).status).toBe(400); // reason missing
    const r = await patch(exec.employeeId, { designation: "team lead", managerId: admin.userId, reason: "Promoted" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data).toMatchObject({ designation: "Team Lead", managerId: admin.userId });
    expect(r.body.data.history[0]).toMatchObject({ reason: "Promoted", by: admin.userId });
    // Names, not IDs: whoever opens the history can read it (UAT-TM-02).
    expect(r.body.data.history[0].what).toMatch(/^Designation: .+ → Team Lead; Reporting manager: .+ → .+$/);
    expect(r.body.data.history[0].what).not.toMatch(/USR-/);
    expect(r.body.data.history).toHaveLength(2);
    expect(await AuditLog.countDocuments({ action: "employee.update", entityId: exec.employeeId })).toBe(1);
  });

  it("areas belong to the person's own city", async () => {
    const area = async (stateCode: string, city: string, name: string) => {
      const id = `LOC-9${String(Math.floor(Math.random() * 90000) + 10000)}`;
      await LocationMaster.create({ _id: id, locationId: id, stateCode: stateCode as "MP", district: city, city, area: name, districtKey: city.toLowerCase(), cityKey: city.toLowerCase(), areaKey: name.toLowerCase(), createdBy: "test" });
      return id;
    };
    const lashkar = await area("MP", "Gwalior", "Lashkar");
    const sipri = await area("UP", "Jhansi", "Sipri Bazar");
    const exec = (await add({ areaIds: [lashkar] })).employee;
    expect((await get(`/admin/employees/${exec.employeeId}`, admin.token)).body.data.areas).toEqual([{ areaId: lashkar, name: "Lashkar" }]);
    const r = await request(app).patch(`/api/v1/admin/employees/${exec.employeeId}`).set(bearer(admin.token)).send({ areaIds: [sipri], reason: "Move" });
    expect(r.status).toBe(400);
    const areas = await get("/staff/areas", (await limitedStaff(app, cfg, "city_manager", [jhansi])).token);
    expect(areas.body.data.map((a: { areaId: string }) => a.areaId)).toEqual([sipri]);
  });

  it("a City Manager sees the people of their own city only", async () => {
    const here = (await add()).employee;
    const there = (await add({ account: account({ cityIds: [jhansi] }) })).employee;
    const cm = await limitedStaff(app, cfg, "city_manager", [gwalior]);
    const list = await get("/admin/employees", cm.token);
    const ids = list.body.data.items.map((e: { employeeId: string }) => e.employeeId);
    expect(ids).toContain(here.employeeId);
    expect(ids).not.toContain(there.employeeId);
    expect(list.body.data.withoutRecord).toEqual([]);
    expect((await get(`/admin/employees/${here.employeeId}`, cm.token)).status).toBe(200);
    expect((await get(`/admin/employees/${there.employeeId}`, cm.token)).status).toBe(404);
    expect((await post("/admin/employees", cm.token, {})).status).toBe(403);
    const people = (await get("/staff/assignable", cm.token)).body.data.map((p: { userId: string }) => p.userId);
    expect(people).toContain(here.userId);
    expect(people).not.toContain(there.userId);
    expect(people).not.toContain(admin.userId);
  });

  it("exit: open work must be handed over, access ends at once, records stay (UAT-EX-01…03)", async () => {
    const lead = (await add({ designation: "Team Lead" })).employee;
    const exec = (await add({ managerId: lead.userId })).employee;
    const next = (await add()).employee;
    const away = (await add({ account: account({ cityIds: [jhansi] }) })).employee;
    await User.updateOne({ _id: exec.userId }, { $set: { passwordHash: (await User.findOne({ _id: admin.userId }).select("+passwordHash").lean())!.passwordHash } });
    const login = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email: exec.email, password: GOOD_PW });
    const token = login.body.data.token as string;
    const task = await post("/tasks", admin.token, { title: "Visit Sharma Media", assigneeId: exec.userId, cityId: gwalior, dueAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    const taskId = task.body.data.taskId as string;
    expect((await post(`/tasks/${taskId}/action`, token, { action: "accept" })).status).toBe(200);

    const url = `/admin/employees/${exec.employeeId}/exit`;
    await reauthed(admin.token);
    const none = await post(url, admin.token, { lastDay: dayPlus(0), reason: "Resigned" });
    expect(none.status).toBe(409);
    expect(none.body.error.message).toContain("1 task");
    const wrongCity = await post(url, admin.token, { lastDay: dayPlus(0), reason: "Resigned", handoverTo: away.userId });
    expect(wrongCity.status).toBe(400);
    expect((await post(url, admin.token, { lastDay: dayPlus(0), reason: "Resigned", handoverTo: exec.userId })).status).toBe(400);
    const done = await post(url, admin.token, { lastDay: dayPlus(0), reason: "Resigned", handoverTo: next.userId });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.data.employee).toMatchObject({ status: "exited", exit: { handoverTo: next.userId } });

    // Access is gone: the open session, a new sign-in and an old password link.
    expect((await get("/tasks", token)).status).toBe(401);
    expect((await request(app).post("/api/v1/auth/login").send({ email: exec.email, password: GOOD_PW })).status).toBe(403);
    expect(await Session.countDocuments({ userId: exec.userId, revokedAt: null })).toBe(0);
    // The work moved, the history stayed.
    const t = (await get(`/tasks/${taskId}`, admin.token)).body.data;
    expect(t).toMatchObject({ assigneeId: next.userId, status: "assigned" });
    expect(t.activity.some((a: { type: string }) => a.type === "handover")).toBe(true);
    expect(await User.exists({ _id: exec.userId })).toBeTruthy();
    // Nobody is brought back by accident.
    expect((await post(`/admin/users/${exec.userId}/reactivate`, admin.token)).status).toBe(409);
    expect((await post(url, admin.token, { lastDay: dayPlus(0), reason: "Again" })).status).toBe(409);
    const back = await post(`/admin/employees/${exec.employeeId}/rejoin`, admin.token, { joinedOn: dayPlus(0), reason: "Came back" });
    expect(back.body.data.status).toBe("suspended"); // the login is reinstated on its own
    expect((await post(`/admin/users/${exec.userId}/reactivate`, admin.token)).status).toBe(200);
  });

  it("a manager who leaves: the team reports one level up; nobody reviews their own work after a handover", async () => {
    const boss = (await add({ designation: "Team Lead" })).employee;
    const mid = (await add({ designation: "Team Lead", managerId: boss.userId })).employee;
    const exec = (await add({ managerId: mid.userId })).employee;
    const t = await post("/tasks", admin.token, { title: "Collect KYC papers", assigneeId: exec.userId, reviewerId: mid.userId, cityId: gwalior, dueAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(t.status).toBe(201);
    await reauthed(admin.token);
    // The person taking over is the one doing the task, so somebody else becomes the reviewer.
    expect((await post(`/admin/employees/${mid.employeeId}/exit`, admin.token, { lastDay: dayPlus(0), reason: "Left", handoverTo: exec.userId })).status).toBe(200);
    expect((await Employee.findById(exec.employeeId).lean())!.managerId).toBe(boss.userId);
    const after = (await Task.findById(t.body.data.taskId).lean())!;
    expect(after.reviewerId).toBe(boss.userId);
    expect(after.reviewerId).not.toBe(after.assigneeId);
  });

  it("exit of a role that needs a second person waits for that person", async () => {
    const verifier = await createStaff(app, cfg, "verifier");
    const rec = await post("/admin/employees", admin.token, { userId: verifier.userId, departmentId: dpt, designation: "Team Lead", joinedOn: dayPlus(-5) });
    const id = rec.body.data.employee.employeeId as string;
    await reauthed(admin.token);
    const asked = await post(`/admin/employees/${id}/exit`, admin.token, { lastDay: dayPlus(0), reason: "Contract ended" });
    expect(asked.status).toBe(202);
    expect((await get("/me/employee", verifier.token)).status).toBe(200); // still working
    expect((await post(`/admin/users/${verifier.userId}/approve-action`, admin.token)).status).toBe(400); // own request
    const queue = await get("/management/approvals", admin2.token);
    expect(queue.body.data.items.find((i: { id: string }) => i.id === verifier.userId)?.detail).toContain("Leaves on");
    await reauthed(admin2.token);
    expect((await post(`/admin/users/${verifier.userId}/approve-action`, admin2.token)).status).toBe(200);
    expect((await get("/me/employee", verifier.token)).status).toBe(401);
    expect((await get(`/admin/employees/${id}`, admin.token)).body.data.status).toBe("exited");
    // Nobody records their own exit.
    const self = await post("/admin/employees", admin.token, { userId: admin.userId, departmentId: dpt, designation: "Team Lead", joinedOn: dayPlus(-5) });
    expect((await post(`/admin/employees/${self.body.data.employee.employeeId}/exit`, admin.token, { lastDay: dayPlus(0), reason: "Bye" })).status).toBe(403);
  });
});
