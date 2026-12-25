import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_TASK_FILES, todayIST } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Employee } from "../src/models/employee.js";
import { Inventory } from "../src/models/inventory.js";
import { Notification } from "../src/models/notification.js";
import { Task, TaskActivity } from "../src/models/task.js";
import { runTaskEscalation } from "../src/services/tasks.js";
import { approvedVendor, declareSite, listingBody, png } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { GWALIOR, JHANSI, limitedStaff } from "./two-cities.js";

/** Priority 2, tasks and daily reports (acceptance 3; UAT-TA-01…04, UAT-EA-01, UAT-RR-02, UAT-RP-01/03). */
describe("Tasks", () => {
  const { app, cfg } = testApp();
  type Login = { token: string; userId: string; email: string };
  let admin: Login, manager: Login, exec: Login, other: Login, jhansiExec: Login;
  let gwalior: string, jhansi: string;
  const H = 3600_000;
  const inDays = (n: number) => new Date(Date.now() + n * 24 * H).toISOString();
  const post = (url: string, who: Login, body: object = {}) => request(app).post(`/api/v1${url}`).set(bearer(who.token)).send(body);
  const get = (url: string, who: Login) => request(app).get(`/api/v1${url}`).set(bearer(who.token));
  const act = (id: string, who: Login, action: string, o: object = {}) => post(`/tasks/${id}/action`, who, { action, ...o });
  const make = async (o: Record<string, unknown> = {}, by = manager) => {
    const r = await post("/tasks", by, { title: "Visit Sharma Media", assigneeId: exec.userId, cityId: gwalior, dueAt: inDays(2), ...o });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.data as { taskId: string; status: string; reviewerId: string };
  };

  beforeAll(async () => {
    await startTestDb();
    gwalior = await cityRowFor(GWALIOR);
    jhansi = await cityRowFor(JHANSI);
    admin = await createStaff(app, cfg, "admin");
    manager = await limitedStaff(app, cfg, "city_manager", [gwalior]);
    exec = await limitedStaff(app, cfg, "field_executive", [gwalior]);
    other = await limitedStaff(app, cfg, "field_executive", [gwalior]);
    jhansiExec = await limitedStaff(app, cfg, "field_executive", [jhansi]);
    const base = { departmentId: "DPT-000001", designation: "Executive", joinedOn: "2026-12-01", status: "active", createdBy: "test" } as const;
    await Employee.create([
      { _id: "EMP-000001", userId: manager.userId, managerId: admin.userId, ...base },
      { _id: "EMP-000002", userId: exec.userId, managerId: manager.userId, ...base },
      { _id: "EMP-000003", userId: other.userId, managerId: manager.userId, ...base },
      { _id: "EMP-000004", userId: jhansiExec.userId, managerId: admin.userId, ...base },
    ]);
  });
  afterAll(stopTestDb);

  it("runs the whole life of a task, with every step in the history and the audit log (UAT-TA-01)", async () => {
    const t = await make({ evidenceNeeded: true });
    expect(t.taskId).toMatch(/^TSK-\d{4}-\d{6}$/);
    expect(t).toMatchObject({ status: "assigned", reviewerId: manager.userId });
    expect(await Notification.countDocuments({ event: "task.assigned", userId: exec.userId })).toBeGreaterThan(0);
    expect((await act(t.taskId, exec, "submit")).status).toBe(409); // not started yet
    expect((await act(t.taskId, exec, "accept")).body.data.status).toBe("accepted");
    expect((await act(t.taskId, exec, "start")).body.data.status).toBe("in_progress");
    const early = await act(t.taskId, exec, "submit");
    expect(early.status).toBe(409); // a photo or document is needed
    const ev = await request(app).post(`/api/v1/tasks/${t.taskId}/evidence`).set(bearer(exec.token)).field("note", "Shop front").field("lat", "26.2").field("lng", "78.1").field("accuracyM", "12").attach("files", png(1), { filename: "shop.png", contentType: "image/png" });
    expect(ev.status, JSON.stringify(ev.body)).toBe(201);
    expect(ev.body.data.evidence[0]).toMatchObject({ lat: 26.2, lng: 78.1, accuracyM: 12, note: "Shop front" });
    expect((await act(t.taskId, exec, "submit", { note: "Met the owner" })).body.data.status).toBe("submitted");
    expect((await act(t.taskId, manager, "review")).body.data.status).toBe("under_review");
    expect((await act(t.taskId, manager, "approve")).body.data.status).toBe("approved");
    const done = (await act(t.taskId, manager, "complete")).body.data;
    expect(done.status).toBe("completed");
    const steps = done.activity.filter((a: { type: string }) => a.type === "status").map((a: { to: string }) => a.to);
    expect(steps).toEqual(["Assigned", "Accepted", "In progress", "Submitted for review", "Under review", "Approved", "Completed"]);
    for (const a of ["task.create", "task.accept", "task.start", "task.submit", "task.review", "task.approve", "task.complete"]) expect(await AuditLog.countDocuments({ action: a, entityId: t.taskId }), a).toBe(1);
    expect((await act(t.taskId, manager, "cancel", { note: "Too late" })).status).toBe(409);
  });

  it("send back, do again, and cancel with a reason (UAT-TA-02)", async () => {
    const { taskId } = await make();
    for (const a of ["accept", "start", "submit"]) expect((await act(taskId, exec, a)).status, a).toBe(200);
    expect((await act(taskId, manager, "rework")).status).toBe(400); // reason missing
    const back = (await act(taskId, manager, "rework", { note: "Photo is dark" })).body.data;
    expect(back.status).toBe("rework_required");
    expect(back.activity.filter((a: { type: string }) => a.type === "status").map((a: { to: string }) => a.to).slice(-2)).toEqual(["Under review", "Rework required"]);
    expect((await act(taskId, exec, "start")).body.data.status).toBe("in_progress");
    expect((await act(taskId, exec, "submit")).status).toBe(200);
    expect((await act(taskId, manager, "approve", { complete: true })).body.data.status).toBe("completed");

    const c = await make();
    expect((await act(c.taskId, manager, "cancel")).status).toBe(400);
    const gone = (await act(c.taskId, manager, "cancel", { note: "Vendor closed the shop" })).body.data;
    expect(gone.status).toBe("cancelled");
    expect(gone.activity.at(-1).text).toBe("Vendor closed the shop");
    expect((await act(c.taskId, exec, "accept")).status).toBe(409);
  });

  it("nobody checks their own work, not even a manager who did it (UAT-RR-02)", async () => {
    const t = await make({ assigneeId: manager.userId, reviewerId: admin.userId }, admin);
    for (const a of ["accept", "start", "submit"]) expect((await act(t.taskId, manager, a)).status, a).toBe(200);
    const own = await act(t.taskId, manager, "approve");
    expect(own.status).toBe(403);
    expect((await act(t.taskId, admin, "approve", { complete: true })).status).toBe(200);
    // Choosing the same person to do and to check is refused; a task for yourself goes to your manager.
    expect((await post("/tasks", manager, { title: "Self check", assigneeId: exec.userId, reviewerId: exec.userId, cityId: gwalior, dueAt: inDays(1) })).status).toBe(400);
    expect((await make({ assigneeId: manager.userId })).reviewerId).toBe(admin.userId);
    // Work taken over: the first person can't become the reviewer.
    const moved = await make();
    for (const a of ["accept", "start"]) expect((await act(moved.taskId, exec, a)).status).toBe(200);
    expect((await post(`/tasks/${moved.taskId}/assign`, manager, { assigneeId: other.userId })).status).toBe(400); // reason
    expect((await post(`/tasks/${moved.taskId}/assign`, manager, { assigneeId: other.userId, reviewerId: exec.userId, reason: "On leave" })).status).toBe(400);
    const r = await post(`/tasks/${moved.taskId}/assign`, manager, { assigneeId: other.userId, reason: "On leave" });
    expect(r.body.data).toMatchObject({ assigneeId: other.userId, status: "assigned" });
    expect((await get(`/tasks/${moved.taskId}`, exec)).status).toBe(404); // no longer theirs
  });

  it("people see their own tasks; managers see their team; another city stays closed (UAT-EA-01/02)", async () => {
    const { taskId } = await make({ title: "Only for exec" });
    expect((await get(`/tasks/${taskId}`, exec)).status).toBe(200);
    expect((await get(`/tasks/${taskId}`, manager)).status).toBe(200);
    expect((await get(`/tasks/${taskId}`, admin)).status).toBe(200);
    expect((await get(`/tasks/${taskId}`, other)).status).toBe(404);
    expect((await get(`/tasks/${taskId}`, jhansiExec)).status).toBe(404);
    expect(await AuditLog.countDocuments({ action: "access.city_denied", entityId: taskId })).toBe(1);
    for (const who of [other, jhansiExec]) {
      const list = await get("/tasks?view=all&state=any", who);
      expect(list.body.data.items.map((t: { taskId: string }) => t.taskId)).not.toContain(taskId);
    }
    expect((await act(taskId, other, "accept")).status).toBe(404);
    expect((await act(taskId, manager, "accept")).status).toBe(403);
    expect((await get("/tasks", { token: (await registerClient(app)).token } as Login)).status).toBe(403);
    // A field executive can't give work; a City Manager can't give it outside the city.
    expect((await post("/tasks", exec, { title: "Do my work", assigneeId: other.userId, dueAt: inDays(1) })).status).toBe(403);
    expect((await post("/tasks", manager, { title: "Other city", assigneeId: jhansiExec.userId, dueAt: inDays(1) })).status).toBe(400);
    expect((await post("/tasks", manager, { title: "Other city", assigneeId: exec.userId, cityId: jhansi, dueAt: inDays(1) })).status).toBe(404);
    expect((await post("/tasks", admin, { title: "Wrong city", assigneeId: exec.userId, cityId: jhansi, dueAt: inDays(1) })).status).toBe(400);
    expect((await post("/tasks", admin, { title: "Too late", assigneeId: exec.userId, dueAt: inDays(-1) })).status).toBe(400);
  });

  it("overdue is worked out by the system; escalation climbs the reporting line (UAT-TA-03)", async () => {
    const { taskId } = await make({ title: "Will be late" });
    await Task.updateOne({ _id: taskId }, { $set: { dueAt: new Date(Date.now() - 2 * H) } });
    const late = (await get("/tasks?state=overdue", exec)).body.data;
    expect(late.items.find((t: { taskId: string }) => t.taskId === taskId)).toMatchObject({ overdue: true, escalatedTo: null });
    expect((await runTaskEscalation()).processedCount).toBe(0); // only 2 hours late
    await Task.updateOne({ _id: taskId }, { $set: { dueAt: new Date(Date.now() - 30 * H) } });
    expect((await runTaskEscalation()).processedCount).toBe(1);
    expect((await get(`/tasks/${taskId}`, manager)).body.data.escalatedTo).toBe(manager.userId);
    expect(await Notification.countDocuments({ event: "task.escalated", userId: manager.userId })).toBe(1);
    expect((await runTaskEscalation()).processedCount).toBe(0); // told once, not every hour
    await runTaskEscalation(Date.now() + 49 * H);
    expect((await Task.findById(taskId).lean())!.escalatedTo).toEqual([manager.userId, admin.userId]);
    expect((await get("/tasks?view=escalated", admin)).body.data.items.map((t: { taskId: string }) => t.taskId)).toContain(taskId);
    // A new date ends the escalation.
    expect((await post(`/tasks/${taskId}/due`, exec, { dueAt: inDays(3), reason: "More time" })).status).toBe(403);
    const moved = await post(`/tasks/${taskId}/due`, manager, { dueAt: inDays(3), reason: "Owner is travelling" });
    expect(moved.body.data).toMatchObject({ overdue: false, escalatedTo: null });
  });

  it("a blocked task says why, and goes up when nobody helps", async () => {
    const { taskId } = await make({ title: "Needs an answer" });
    for (const a of ["accept", "start"]) await act(taskId, exec, a);
    expect((await act(taskId, exec, "block")).status).toBe(400);
    expect((await act(taskId, exec, "block", { note: "Which form is needed?" })).body.data).toMatchObject({ status: "pending_information", blockedReason: "Which form is needed?" });
    expect((await get("/tasks?view=all&state=blocked", manager)).body.data.items.map((t: { taskId: string }) => t.taskId)).toContain(taskId);
    await runTaskEscalation(Date.now() + 25 * H);
    expect((await Task.findById(taskId).lean())!.escalatedTo).toEqual([manager.userId]);
    expect((await act(taskId, exec, "resume")).body.data).toMatchObject({ status: "in_progress", blockedReason: null, escalatedTo: null });
    // By hand: at once, one level up each time, until there is nobody left.
    expect((await post(`/tasks/${taskId}/escalate`, exec, { reason: "Need help today" })).body.data.escalatedTo).toBe(manager.userId);
    expect((await post(`/tasks/${taskId}/escalate`, exec, { reason: "Still no answer" })).body.data.escalatedTo).toBe(admin.userId);
    expect((await post(`/tasks/${taskId}/escalate`, exec, { reason: "Still no answer" })).status).toBe(409);
    expect((await act(taskId, exec, "withdraw")).status).toBe(409);
  });

  it("finishing a task never verifies the site it is about (UAT-TA-04)", async () => {
    const vendor = await approvedVendor(app, admin.token);
    const l = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody());
    const site = l.body.data.inventoryId as string;
    await request(app).post(`/api/v1/vendors/me/inventory/${site}/photos`).set(bearer(vendor.token)).attach("photos", png(77), { filename: "s.png", contentType: "image/png" });
    await declareSite(app, vendor.token, site);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${site}/submit`).set(bearer(vendor.token))).status).toBe(200);
    const t = await make({ title: "Check the site", type: "site_check", relatedId: site, cityId: null });
    const before = (await get(`/tasks/${t.taskId}`, exec)).body.data;
    expect(before).toMatchObject({ cityId: gwalior, related: { id: site, status: "Not verified (pending)" } });
    for (const a of ["accept", "start", "submit"]) await act(t.taskId, exec, a);
    expect((await act(t.taskId, manager, "approve", { complete: true })).body.data).toMatchObject({ status: "completed", related: { status: "Not verified (pending)" } });
    expect((await Inventory.findById(site).lean())!.status).toBe("pending");
    expect((await post("/tasks", admin, { title: "Ghost record", relatedId: "INV-HRD-999999", dueAt: inDays(1) })).status).toBe(400);
  });

  it("history can't be changed or deleted", async () => {
    const { taskId } = await make();
    expect((await post(`/tasks/${taskId}/comments`, exec, { text: "Called the owner" })).status).toBe(201);
    await expect(TaskActivity.updateOne({ taskId }, { $set: { text: "x" } })).rejects.toThrow(/append-only/);
    await expect(TaskActivity.deleteMany({ taskId })).rejects.toThrow(/append-only/);
    const row = (await TaskActivity.findOne({ taskId }))!;
    row.set("text", "changed");
    await expect(row.save()).rejects.toThrow(/append-only/);
    for (const m of ["put", "patch", "delete"] as const) expect((await request(app)[m](`/api/v1/tasks/${taskId}/comments`).set(bearer(admin.token)).send({ text: "x" })).status).toBe(404);
  });

  it("evidence opens only for people who may see the task; a declined task goes back", async () => {
    const { taskId } = await make();
    const tooEarly = await request(app).post(`/api/v1/tasks/${taskId}/evidence`).set(bearer(exec.token)).attach("files", png(5), { filename: "a.png", contentType: "image/png" });
    expect(tooEarly.status).toBe(409);
    await act(taskId, exec, "accept");
    const ev = await request(app).post(`/api/v1/tasks/${taskId}/evidence`).set(bearer(exec.token)).attach("files", png(6), { filename: "a.png", contentType: "image/png" });
    const fileId = ev.body.data.evidence[0].fileId as string;
    expect((await get(`/tasks/${taskId}/files/${fileId}`, manager)).status).toBe(200);
    expect((await get(`/tasks/${taskId}/files/${fileId}`, other)).status).toBe(404);
    expect((await get(`/files/${fileId}`, exec)).status).toBe(404);
    const bad = await request(app).post(`/api/v1/tasks/${taskId}/evidence`).set(bearer(exec.token)).attach("files", Buffer.from("MZ not a photo"), { filename: "a.png", contentType: "image/png" });
    expect(bad.status).toBe(400);
    expect((await request(app).post(`/api/v1/tasks/${taskId}/evidence`).set(bearer(manager.token)).attach("files", png(7), { filename: "a.png", contentType: "image/png" })).status).toBe(403);

    // One upload takes as many files as a task may have.
    const full = (await make()).taskId;
    await act(full, exec, "accept");
    const all = request(app).post(`/api/v1/tasks/${full}/evidence`).set(bearer(exec.token));
    for (let n = 0; n < MAX_TASK_FILES; n++) all.attach("files", png(100 + n), { filename: `${n}.png`, contentType: "image/png" });
    const r = await all;
    expect(r.status, JSON.stringify(r.body)).toBe(ev.status);
    expect(r.body.data.evidence).toHaveLength(MAX_TASK_FILES);

    const d = await make();
    expect((await act(d.taskId, exec, "decline", { note: "On leave this week" })).status).toBe(200);
    expect((await get(`/tasks/${d.taskId}`, manager)).body.data).toMatchObject({ status: "created", assigneeId: null });
  });

  it("the reviewer finds it in the approval queue; others see who it waits for", async () => {
    const { taskId } = await make({ title: "Queue check" });
    for (const a of ["accept", "start", "submit"]) await act(taskId, exec, a);
    const mine = (await get("/management/approvals", manager)).body.data.items.find((i: { id: string }) => i.id === taskId);
    expect(mine).toMatchObject({ type: "task", canDecide: true, tab: "tasks" });
    expect((await get("/management/approvals", admin)).body.data.items.some((i: { id: string }) => i.id === taskId)).toBe(false);
    const all = (await get("/management/approvals?mine=false", admin)).body.data.items.find((i: { id: string }) => i.id === taskId);
    expect(all).toMatchObject({ canDecide: false, blockedBy: "Waiting for Limited city_manager" });
    const counts = (await get("/management/overview", manager)).body.data.metrics.reduce((o: Record<string, number>, m: { key: string; value: number }) => ({ ...o, [m.key]: m.value }), {});
    expect(counts.tasksOpen).toBe(await Task.countDocuments({ cityId: gwalior, status: { $nin: ["completed", "cancelled"] } }));
    expect(counts.tasksBlocked).toBe(0);
  });

  it("daily report: numbers from records, one per day, earlier text kept, only for the right managers (UAT-RP-01/03)", async () => {
    const put = (who: Login, body: object) => request(app).put("/api/v1/daily-reports/mine").set(bearer(who.token)).send(body);
    expect((await put(exec, { summary: "" })).status).toBe(400);
    expect((await put(exec, { summary: "Met two owners", plan: "Visit Lashkar" })).status).toBe(200);
    expect((await put(exec, { summary: "Met three owners", problems: "No signal", plan: "Visit Lashkar" })).status).toBe(200);
    const mine = (await get("/daily-reports/mine", exec)).body.data;
    expect(mine.report).toMatchObject({ summary: "Met three owners", problems: "No signal" });
    expect(mine.figures.tasksSubmitted).toBe(await TaskActivity.countDocuments({ by: exec.userId, type: "status", to: "submitted" }));
    expect(mine.figures.tasksSubmitted).toBeGreaterThan(0);
    const seen = (await get(`/daily-reports?day=${todayIST()}`, manager)).body.data.items;
    expect(seen.find((r: { userId: string }) => r.userId === exec.userId)).toMatchObject({ summary: "Met three owners" });
    expect(seen.find((r: { userId: string }) => r.userId === other.userId)).toMatchObject({ reportId: null, submittedAt: null });
    expect(seen.some((r: { userId: string }) => r.userId === jhansiExec.userId)).toBe(false);
    expect((await get("/daily-reports", exec)).status).toBe(403);
  });
});
