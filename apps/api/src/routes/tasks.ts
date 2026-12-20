import { Router } from "express";
import { z } from "zod";
import {
  MAX_TASK_FILES, TASK_LIVE, TASK_OPEN, can, dailyReportInput, gpsField, scopeFor, taskActionInput, taskAssignInput, taskCommentInput, taskCreateInput, taskDueInput, taskEscalateInput, taskListQuery, todayIST,
  type DailyReportInput, type DailyReportItem, type MyDailyReport, type TaskActionInput, type TaskAssignInput, type TaskCreateInput, type TaskList, type TaskView,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { cityNames } from "../lib/names.js";
import { readUpload } from "../lib/storage.js";
import { cityIdsFor, requirePermission } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { upload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Employee } from "../models/employee.js";
import { StoredFile } from "../models/files.js";
import { User } from "../models/foundation.js";
import { DailyReport, Task, type TaskDoc } from "../models/task.js";
import { allOf, cityScopeOf } from "../services/city-scope.js";
import { teamBelow } from "../services/employees.js";
import { actOnTask, addActivity, addEvidence, assignTask, canSeeTask, changeDue, createTask, dailyFigures, escalate, loadTask, partsIn, taskDetail, taskScope, taskViews } from "../services/tasks.js";

allowCityRoutes(["GET /tasks", "POST /tasks", "GET /daily-reports", "GET /daily-reports/mine", "PUT /daily-reports/mine"]);

/** Priority 2, central tasks — /api/v1/tasks. Every staff role works here; what a person sees is decided in services/tasks.ts. */
export function taskRoutes(cfg: Config) {
  const r = Router();
  r.use(requirePermission("tasks.work"));
  const detail = async (req: Parameters<typeof loadTask>[0], id: string) => {
    const { t, below } = await loadTask(req, id);
    return taskDetail(t, req.user!, below);
  };

  r.get("/", async (req, res) => {
    const q = parseQuery(taskListQuery, req);
    const me = req.user!.userId;
    const below = await teamBelow(me);
    const scope = taskScope(req.user!, cityScopeOf(req), below);
    const now = new Date();
    const mine: Record<TaskView, Record<string, unknown>> = {
      mine: { assigneeId: me },
      review: { reviewerId: me, status: { $in: ["submitted", "under_review"] } },
      escalated: { escalatedTo: me },
      created: { createdBy: me },
      all: {},
    };
    const state: Record<string, Record<string, unknown>> = {
      open: { status: { $in: [...TASK_LIVE] } },
      overdue: { status: { $in: [...TASK_OPEN] }, dueAt: { $lt: now } },
      blocked: { status: "pending_information" },
      done: { status: { $in: ["completed", "cancelled"] } },
      any: {},
    };
    const open = state.open!;
    const count = (...f: Record<string, unknown>[]) => Task.countDocuments(allOf(scope, ...f));
    const [rows, nMine, nReview, nEscalated, nCreated, nAll, nOverdue] = await Promise.all([
      Task.find(allOf(scope, mine[q.view], q.view === "review" ? {} : state[q.state]!, q.assigneeId ? { assigneeId: q.assigneeId } : {}, q.relatedId ? { relatedId: q.relatedId } : {}))
        .sort(q.state === "done" ? { updatedAt: -1 } : { dueAt: 1 }).limit(1000).lean<TaskDoc[]>(),
      count(mine.mine, open), count(mine.review), count(mine.escalated, open), count(mine.created, open), count(open), count(mine[q.view], state.overdue!),
    ]);
    const data: TaskList = { items: await taskViews(rows), counts: { mine: nMine, review: nReview, escalated: nEscalated, created: nCreated, all: nAll, overdue: nOverdue } };
    res.json({ data });
  });

  r.post("/", requirePermission("tasks.assign"), validateBody(taskCreateInput), async (req, res) => {
    const t = await createTask(req, req.body as TaskCreateInput);
    res.status(201).json({ data: await detail(req, t._id) });
  });

  r.get("/:id", async (req, res) => {
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.post("/:id/action", validateBody(taskActionInput), async (req, res) => {
    const { t, below } = await loadTask(req, String(req.params.id));
    const after = await actOnTask(req, t, below, req.body as TaskActionInput);
    // After "decline" the person may no longer see the task; they still get the answer to their own click.
    const visible = canSeeTask(after, req.user!, below);
    res.json({ data: visible ? await taskDetail(after, req.user!, below) : null });
  });

  r.post("/:id/assign", validateBody(taskAssignInput), async (req, res) => {
    const { t, below } = await loadTask(req, String(req.params.id));
    await assignTask(req, t, below, req.body as TaskAssignInput);
    res.json({ data: await detail(req, t._id) });
  });

  r.post("/:id/due", validateBody(taskDueInput), async (req, res) => {
    const { t, below } = await loadTask(req, String(req.params.id));
    await changeDue(req, t, below, req.body as { dueAt: string; reason: string });
    res.json({ data: await detail(req, t._id) });
  });

  r.post("/:id/comments", validateBody(taskCommentInput), async (req, res) => {
    const { t } = await loadTask(req, String(req.params.id));
    await addActivity(t._id, req.user!.userId, "comment", { text: (req.body as { text: string }).text });
    res.status(201).json({ data: await detail(req, t._id) });
  });

  r.post("/:id/escalate", validateBody(taskEscalateInput), async (req, res) => {
    const { t, below } = await loadTask(req, String(req.params.id));
    const parts = partsIn(t, req.user!, below);
    if (!parts.assignee && !parts.owner) throw forbidden("Only the people on this task can escalate it");
    if (!t.assigneeId || !(TASK_LIVE as readonly string[]).includes(t.status)) throw new AppError(409, "INVALID_TRANSITION", "Only a running task can be escalated");
    if (!(await escalate(req, t, (req.body as { reason: string }).reason))) throw conflict("There is nobody above to escalate to. Set a reporting manager in Employees.");
    res.json({ data: await detail(req, t._id) });
  });

  r.post("/:id/evidence", upload.array("files", MAX_TASK_FILES), async (req, res) => {
    const gps = gpsField.safeParse({ lat: req.body?.lat || undefined, lng: req.body?.lng || undefined, accuracyM: req.body?.accuracyM || undefined });
    if (!gps.success) throw badRequest("Location is incomplete", gps.error.flatten());
    const note = z.string().trim().max(500).safeParse(req.body?.note ?? "");
    if (!note.success) throw badRequest("The note is too long", { fieldErrors: { note: ["Use 500 characters or fewer"] } });
    const { t } = await loadTask(req, String(req.params.id));
    await addEvidence(req, cfg, t, (req.files as Express.Multer.File[] | undefined) ?? [], { note: note.data, ...gps.data });
    res.status(201).json({ data: await detail(req, t._id) });
  });

  /** Evidence files open only through the task, so whoever may see the task may see them. */
  r.get("/:id/files/:fileId", async (req, res) => {
    const { t } = await loadTask(req, String(req.params.id));
    const e = t.evidence.find((x) => x.fileId === String(req.params.fileId));
    const f = e ? await StoredFile.findById(e.fileId).lean() : null;
    if (!f) throw notFound("File not found");
    res.setHeader("Content-Type", f.mime);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename="${f._id}.${f.mime.split("/")[1]}"`);
    res.send(await readUpload(cfg, f));
  });
  return r;
}

type ReportDoc = { _id: string; userId: string; day: string; cityIds?: string[] | null; summary: string; problems: string; plan: string; figures: DailyReportItem["figures"]; submittedAt: Date; versions: unknown[] };

/** Daily report — /api/v1/daily-reports. The numbers come from records; the person writes the words. */
export function dailyReportRoutes() {
  const r = Router();
  const item = (u: { _id: string; fullName: string; role: string; cityIds?: string[] | null }, day: string, d: ReportDoc | null, o: { designation: string | null; cities: Map<string, string>; figures: DailyReportItem["figures"] }): DailyReportItem => ({
    reportId: d?._id ?? null, day, userId: u._id, fullName: u.fullName, designation: o.designation, cities: (cityIdsFor(u) ?? []).map((c) => o.cities.get(c) ?? c),
    submittedAt: d?.submittedAt.toISOString() ?? null, summary: d?.summary ?? null, problems: d?.problems ?? null, plan: d?.plan ?? null, figures: d?.figures ?? o.figures,
  });

  r.get("/mine", requirePermission("tasks.work"), async (req, res) => {
    const { day } = parseQuery(z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(todayIST()) }), req);
    const u = (await User.findById(req.user!.userId).select("fullName role cityIds").lean())!;
    const [d, e, figures] = await Promise.all([DailyReport.findOne({ userId: u._id, day }).lean<ReportDoc>(), Employee.findOne({ userId: u._id }).select("designation").lean(), dailyFigures(u._id, day)]);
    const data: MyDailyReport = { day, figures, report: d ? item(u, day, d, { designation: e?.designation ?? null, cities: await cityNames(cityIdsFor(u) ?? []), figures }) : null };
    res.json({ data });
  });

  /** Today's report only. Sending it again keeps the earlier text as a version. */
  r.put("/mine", requirePermission("tasks.work"), validateBody(dailyReportInput), async (req, res) => {
    const input = req.body as DailyReportInput;
    const u = req.user!;
    const day = todayIST();
    const now = new Date();
    const figures = await dailyFigures(u.userId, day);
    const before = await DailyReport.findOne({ userId: u.userId, day }).lean<ReportDoc>();
    if (before) {
      const old = { summary: before.summary, problems: before.problems, plan: before.plan, figures: before.figures, at: before.submittedAt };
      const ok = await DailyReport.updateOne({ _id: before._id, submittedAt: before.submittedAt }, { $set: { ...input, figures, submittedAt: now }, $push: { versions: old } });
      if (!ok.modifiedCount) throw conflict("The report was sent from another screen just now. Open it again.");
    } else {
      await DailyReport.create({ _id: await nextId("DRP"), userId: u.userId, day, cityIds: u.cityIds ?? null, ...input, figures, submittedAt: now }).catch((err: { code?: number }) => {
        if (err.code === 11000) throw conflict("The report was sent from another screen just now. Open it again.");
        throw err;
      });
    }
    const saved = (await DailyReport.findOne({ userId: u.userId, day }).lean<ReportDoc>())!;
    await audit(req, { action: "daily_report.submit", entity: "daily_report", entityId: saved._id, after: { day, version: saved.versions.length + 1 } });
    res.json({ data: { reportId: saved._id, day, submittedAt: saved.submittedAt } });
  });

  /** A manager's view of one day: who sent a report and who didn't. */
  r.get("/", requirePermission("tasks.work"), async (req, res) => {
    const { day } = parseQuery(z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(todayIST()), cityId: z.string().optional() }), req);
    const s = cityScopeOf(req);
    const u = req.user!;
    const below = await teamBelow(u.userId);
    const all = can(u.role, "dailyreports.read") && !!scopeFor(u.role, "dailyreports.read");
    if (!all && !below.length) throw forbidden("Only a manager sees the team's reports");
    // Who should have written one: people with an employee record who aren't HQ management.
    const posts = await Employee.find({ status: { $ne: "exited" }, ...(all ? {} : { userId: { $in: below } }) }).select("userId designation").lean();
    const people = await User.find(allOf(
      { _id: { $in: posts.map((p) => p.userId), $ne: u.userId }, status: "active", role: { $nin: ["founder", "director"] } },
      s.own ? { cityIds: { $in: s.own } } : {}, s.asked ? { cityIds: s.asked } : {},
    )).select("fullName role cityIds").sort({ fullName: 1 }).lean();
    const [reports, cities] = await Promise.all([
      DailyReport.find({ day, userId: { $in: people.map((p) => p._id) } }).lean<ReportDoc[]>(),
      cityNames(people.flatMap((p) => cityIdsFor(p) ?? [])),
    ]);
    const post = new Map(posts.map((p) => [p.userId, p.designation]));
    const data = await Promise.all(people.map(async (p) => {
      const d = reports.find((x) => x.userId === p._id) ?? null;
      return item(p, day, d, { designation: post.get(p._id) ?? null, cities, figures: d?.figures ?? (await dailyFigures(p._id, day)) });
    }));
    res.json({ data: { day, items: data } });
  });
  return r;
}
