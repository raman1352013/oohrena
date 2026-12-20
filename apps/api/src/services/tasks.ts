import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  MAX_TASK_FILES, TASK_ACTIONS, TASK_ACTION_FROM, TASK_ACTION_RULES, TASK_FILE_MIME, TASK_LIVE, TASK_OPEN, TASK_STATUS_LABEL, can, isTaskOverdue, managersAbove,
  type DailyFigures, type SessionUser, type TaskAction, type TaskActionInput, type TaskActivityType, type TaskCreateInput, type TaskDetail, type TaskItem, type TaskStatus,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { cityNames, istDay, userNames } from "../lib/names.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { recordCities, registerCityFinder } from "../middleware/city-guard.js";
import { AllClear } from "../models/all-clear.js";
import { Booking, Quote, WorkOrder } from "../models/booking.js";
import { CityRollout } from "../models/city-rollout.js";
import { Appointment, SalesLead } from "../models/crm.js";
import { Campaign, Issue } from "../models/execution.js";
import { Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { Task, TaskActivity, type TaskDoc } from "../models/task.js";
import { registerApprovalSource } from "./approvals.js";
import { allOf, coversCities, isLimited, type CityScope } from "./city-scope.js";
import { activeStaff, managerMap, teamBelow } from "./employees.js";
import { notify } from "./notifications.js";
import { getSetting } from "./settings.js";

const MAX_TASK_FILE_BYTES = 15 * 1024 * 1024;

/** A task without a city belongs to the people on it; anybody else limited to cities gets 404. */
registerCityFinder("TSK", async (id, user) => {
  const t = await Task.findById(id).select("cityId assigneeId reviewerId createdBy escalatedTo").lean();
  if (!t) return null;
  if (t.cityId) return { cityIds: [t.cityId] };
  return { cityIds: onIt(t, user.userId) || (await teamBelow(user.userId)).includes(t.assigneeId ?? "") ? (user.cityIds ?? []) : [], any: true };
});

type Parties = { assigneeId?: string | null; reviewerId?: string | null; createdBy: string; escalatedTo?: string[] };
const onIt = (t: Parties, userId: string) => [t.assigneeId, t.reviewerId, t.createdBy, ...(t.escalatedTo ?? [])].includes(userId);

/** Who may see a task: the people on it, the assignee's reporting chain, and management (inside their cities). */
export function canSeeTask(t: Parties & { cityId?: string | null }, u: SessionUser, below: readonly string[]) {
  const own = u.cityIds ?? null;
  if (own && t.cityId && !own.includes(t.cityId)) return false;
  const involved = onIt(t, u.userId) || (!!t.assigneeId && below.includes(t.assigneeId));
  return involved || (can(u.role, "tasks.read") && !(own && !t.cityId));
}
/** The same rule as a database filter. */
export function taskScope(u: SessionUser, s: CityScope, below: readonly string[]) {
  const involved = { $or: [{ assigneeId: u.userId }, { reviewerId: u.userId }, { createdBy: u.userId }, { escalatedTo: u.userId }, { assigneeId: { $in: [...below] } }] };
  const all = can(u.role, "tasks.read");
  const seen = !all ? involved : s.own ? { $or: [{ cityId: { $in: s.own } }, { cityId: null, ...involved }] } : {};
  return allOf(seen, s.own ? { $or: [{ cityId: { $in: s.own } }, { cityId: null }] } : {}, s.asked ? { cityId: s.asked } : {});
}

export async function loadTask(req: Request, id: string): Promise<{ t: TaskDoc; below: string[] }> {
  const t = await Task.findById(id).lean<TaskDoc>();
  const below = await teamBelow(req.user!.userId);
  if (!t || !canSeeTask(t, req.user!, below)) throw notFound("Task not found");
  return { t, below };
}

/** Which part this person plays. Nobody reviews work they did, whatever their role. */
export function partsIn(t: TaskDoc, u: SessionUser, below: readonly string[]) {
  const assignee = t.assigneeId === u.userId;
  const manages = (!!t.assigneeId && below.includes(t.assigneeId)) || (can(u.role, "tasks.assign") && can(u.role, "tasks.read"));
  const worked = assignee || t.workedBy.includes(u.userId);
  return { assignee, reviewer: !worked && (t.reviewerId === u.userId || manages), owner: t.createdBy === u.userId || (manages && !assignee) };
}
export function actionsFor(t: TaskDoc, u: SessionUser, below: readonly string[]): TaskAction[] {
  const parts = partsIn(t, u, below);
  return TASK_ACTIONS.filter((a) => TASK_ACTION_FROM[a].includes(t.status as TaskStatus) && parts[TASK_ACTION_RULES[a].by]);
}

export const addActivity = (taskId: string, by: string | null, type: TaskActivityType, o: { from?: string | null; to?: string | null; text?: string | null } = {}, session?: ClientSession) =>
  TaskActivity.create([{ taskId, by, type, from: o.from ?? null, to: o.to ?? null, text: o.text || null }], { session });

/* ---------- Views ---------- */
export async function taskViews(rows: TaskDoc[]): Promise<TaskItem[]> {
  const [names, cities] = await Promise.all([
    userNames(rows.flatMap((t) => [t.assigneeId, t.createdBy, t.reviewerId, t.escalatedTo.at(-1)])),
    cityNames(rows.map((t) => t.cityId)),
  ]);
  const name = (id?: string | null) => (id ? (names.get(id) ?? null) : null);
  return rows.map((t) => ({
    taskId: t._id, title: t.title, type: t.type, priority: t.priority, status: t.status as TaskStatus, overdue: isTaskOverdue(t), dueAt: t.dueAt.toISOString(),
    assigneeId: t.assigneeId ?? null, assigneeName: name(t.assigneeId), createdBy: t.createdBy, createdByName: name(t.createdBy), reviewerId: t.reviewerId ?? null, reviewerName: name(t.reviewerId),
    cityId: t.cityId ?? null, city: t.cityId ? (cities.get(t.cityId) ?? null) : null, relatedId: t.relatedId ?? null, evidenceCount: t.evidence.length, blockedReason: t.blockedReason ?? null,
    escalatedTo: t.escalatedTo.at(-1) ?? null, escalatedToName: name(t.escalatedTo.at(-1)), createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
  }));
}

type Related = { label: string; status: string | null; tab: string | null };
/** The record a task is about, with its own status. Finishing the task never changes it (UAT-TA-04). */
const RELATED: Record<string, (id: string) => Promise<Related | null>> = {
  VND: async (id) => { const v = await Vendor.findById(id).select("legalName kycStatus").lean(); return v && { label: v.legalName, status: `KYC ${v.kycStatus}`, tab: "vendors" }; },
  INV: async (id) => { const i = await Inventory.findById(id).select("title status").lean(); return i && { label: i.title, status: i.status === "approved" ? "Verified" : `Not verified (${i.status})`, tab: "listings" }; },
  LD: async (id) => { const l = await Lead.findById(id).select("status city").lean(); return l && { label: `Inquiry${l.city ? ` · ${l.city}` : ""}`, status: l.status, tab: "inbox" }; },
  SLD: async (id) => { const l = await SalesLead.findById(id).select("businessName status stage").lean(); return l && { label: l.businessName, status: l.status === "open" ? l.stage : l.status, tab: "crm" }; },
  QT: async (id) => { const q = await Quote.findById(id).select("status").lean(); return q && { label: "Quote", status: q.status, tab: "inbox" }; },
  BK: async (id) => { const b = await Booking.findById(id).select("status").lean(); return b && { label: "Booking", status: b.status, tab: "bookings" }; },
  WO: async (id) => { const w = await WorkOrder.findById(id).select("status").lean(); return w && { label: "Work order", status: w.status, tab: "bookings" }; },
  SWO: async (id) => { const w = await ServiceWorkOrder.findById(id).select("status").lean(); return w && { label: "Service work order", status: w.status as string, tab: "work" }; },
  CMP: async (id) => { const c = await Campaign.findById(id).select("status").lean(); return c && { label: "Campaign", status: c.status, tab: "campaigns" }; },
  ISS: async (id) => { const i = await Issue.findById(id).select("status category").lean(); return i && { label: `Issue · ${i.category}`, status: i.status, tab: "issues" }; },
  ALC: async (id) => { const a = await AllClear.findById(id).select("status").lean(); return a && { label: "All Clear", status: a.status as string, tab: "allclear" }; },
  CTY: async (id) => { const c = await CityRollout.findById(id).select("city status").lean(); return c && { label: c.city, status: c.status, tab: "cities" }; },
};
export const relatedRecord = (id: string) => RELATED[id.split("-")[0]!]?.(id) ?? Promise.resolve(null);

export async function taskDetail(t: TaskDoc, u: SessionUser, below: readonly string[]): Promise<TaskDetail> {
  const [[item], rows, related] = await Promise.all([taskViews([t]), TaskActivity.find({ taskId: t._id }).sort({ at: 1, _id: 1 }).limit(1000).lean(), t.relatedId ? relatedRecord(t.relatedId) : null]);
  const names = await userNames([...rows.flatMap((a) => [a.by, /^USR-/.test(a.to ?? "") ? a.to : null, /^USR-/.test(a.from ?? "") ? a.from : null]), ...t.evidence.map((e) => e.by)]);
  const show = (type: string, v?: string | null) => (!v ? null : type === "status" ? (TASK_STATUS_LABEL[v as TaskStatus] ?? v) : (names.get(v) ?? v));
  const parts = partsIn(t, u, below);
  const live = (TASK_LIVE as readonly string[]).includes(t.status);
  return {
    ...item!,
    description: t.description, evidenceNeeded: t.evidenceNeeded,
    evidence: t.evidence.map((e) => ({ fileId: e.fileId, name: e.name, mime: e.mime, note: e.note ?? null, lat: e.lat ?? null, lng: e.lng ?? null, accuracyM: e.accuracyM ?? null, by: names.get(e.by) ?? e.by, at: e.at.toISOString() })),
    activity: rows.map((a) => ({ at: a.at.toISOString(), by: a.by ?? null, byName: a.by ? (names.get(a.by) ?? a.by) : null, type: a.type as TaskActivityType, from: show(a.type, a.from), to: show(a.type, a.to), text: a.text ?? null })),
    related: related && t.relatedId ? { id: t.relatedId, ...related } : null,
    actions: actionsFor(t, u, below), canEdit: parts.owner && live && t.status !== "approved",
    canAddEvidence: parts.assignee && (TASK_OPEN as readonly string[]).includes(t.status) && t.status !== "assigned" && t.evidence.length < MAX_TASK_FILES,
  };
}

/* ---------- Creating and giving work ---------- */
async function tell(event: "task.assigned" | "task.review" | "task.returned" | "task.escalated", userId: string | null, t: { _id: string; title: string; dueAt: Date }, note = "") {
  const u = userId ? await activeStaff(userId) : null;
  if (!u) return;
  await notify(event, [{ userId: u.userId, email: u.email, mobile: u.mobile }], { taskId: t._id, title: t.title, dueAt: t.dueAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }), note: note || "—" });
}

/** The assignee must be active and work in the task's city; the giver must be allowed to give that person work. */
async function checkAssignee(req: Request, assigneeId: string, cityId: string | null) {
  const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { assigneeId: [m] } }); };
  const a = await activeStaff(assigneeId);
  if (!a) return fail("Choose an active staff member");
  const u = req.user!;
  if (u.cityIds && a.userId !== u.userId && !a.cityIds?.some((c) => u.cityIds!.includes(c))) fail("Choose an active staff member");
  if (cityId && !coversCities(a.cityIds, [cityId])) fail(`${a.fullName} doesn't work in this city`);
  return a;
}
/** The reviewer is never the person doing the work: given → the creator → the assignee's manager. */
async function reviewerFor(assigneeId: string | null, asked: string | null, creator: string, workedBy: readonly string[], cityId: string | null) {
  const bad = (id: string) => id === assigneeId || workedBy.includes(id);
  const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { reviewerId: [m] } }); };
  if (asked) {
    if (bad(asked)) fail("Someone who does the work can't check it");
    const r = await activeStaff(asked);
    if (!r || (cityId && !coversCities(r.cityIds, [cityId]))) return fail("Choose an active staff member of this city");
    return asked;
  }
  if (!bad(creator)) return creator;
  for (const m of assigneeId ? managersAbove(assigneeId, await managerMap()) : []) if (!bad(m) && (await activeStaff(m))) return m;
  return fail("Choose who checks this task");
}

export async function createTask(req: Request, input: TaskCreateInput) {
  const by = req.user!.userId;
  let cityId = input.cityId;
  if (cityId && !(await CityRollout.exists({ _id: cityId }))) throw badRequest("Choose a city from the list", { fieldErrors: { cityId: ["Choose a city from the list"] } });
  if (input.relatedId) {
    const found = await relatedRecord(input.relatedId);
    const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { relatedId: [m] } }); };
    if (!found) fail("No record with this ID");
    const cities = (await recordCities(input.relatedId, req.user!))?.cityIds ?? [];
    if (cityId && cities.length && !cities.includes(cityId)) fail("This record belongs to another city");
    if (!cityId && cities.length === 1) cityId = cities[0]!;
  }
  // A limited person's task always belongs to one of their cities, otherwise their own manager couldn't see it.
  if (req.user!.cityIds && !cityId) {
    if (req.user!.cityIds.length !== 1) throw badRequest("Choose a city", { fieldErrors: { cityId: ["Choose a city"] } });
    cityId = req.user!.cityIds[0]!;
  }
  if (new Date(input.dueAt).getTime() <= Date.now()) throw badRequest("The due date must be in the future", { fieldErrors: { dueAt: ["The due date must be in the future"] } });
  if (input.assigneeId) await checkAssignee(req, input.assigneeId, cityId);
  const reviewerId = await reviewerFor(input.assigneeId, input.reviewerId, by, [], cityId);
  const t = await withTransaction(async (session) => {
    const _id = await nextId("TSK", session);
    const [doc] = await Task.create([{ ...input, _id, cityId, reviewerId, dueAt: new Date(input.dueAt), status: input.assigneeId ? "assigned" : "created", createdBy: by }], { session });
    await addActivity(_id, by, "created", { text: input.description || null }, session);
    if (input.assigneeId) {
      await addActivity(_id, by, "assigned", { to: input.assigneeId }, session);
      await addActivity(_id, by, "status", { from: "created", to: "assigned" }, session);
    }
    await audit(req, { action: "task.create", entity: "task", entityId: _id, after: { title: input.title, type: input.type, assigneeId: input.assigneeId, reviewerId, cityId, relatedId: input.relatedId, dueAt: input.dueAt } }, session);
    return doc!.toObject() as TaskDoc;
  });
  if (t.assigneeId && t.assigneeId !== by) await tell("task.assigned", t.assigneeId, t, t.description);
  return t;
}

const lost = () => new AppError(409, "CONFLICT", "This task was changed by someone else. Open it again.");

/** Give a task to somebody, or take it from one person and give it to another. Work in hand starts again with "Assigned". */
export async function assignTask(req: Request, t: TaskDoc, below: readonly string[], input: { assigneeId: string; reviewerId?: string | null | undefined; reason?: string | undefined }) {
  const u = req.user!;
  if (!partsIn(t, u, below).owner) throw forbidden("Only the person who gave this task, or a manager, can reassign it");
  if (!["created", "assigned", "accepted", "in_progress", "pending_information", "rework_required"].includes(t.status)) throw new AppError(409, "INVALID_TRANSITION", `A task that is ${TASK_STATUS_LABEL[t.status as TaskStatus].toLowerCase()} can't be given to someone else`);
  if (input.assigneeId === t.assigneeId) throw badRequest("This person already has the task", { fieldErrors: { assigneeId: ["This person already has the task"] } });
  if (t.assigneeId && (input.reason ?? "").length < 3) throw badRequest("Give a reason", { fieldErrors: { reason: ["Give a reason"] } });
  await checkAssignee(req, input.assigneeId, t.cityId ?? null);
  const workedBy = [...new Set([...t.workedBy, ...(t.assigneeId && t.status !== "assigned" ? [t.assigneeId] : [])])];
  const keep = t.reviewerId && t.reviewerId !== input.assigneeId && !workedBy.includes(t.reviewerId) ? t.reviewerId : null;
  const reviewerId = await reviewerFor(input.assigneeId, input.reviewerId ?? keep, t.createdBy, workedBy, t.cityId ?? null);
  const after = await withTransaction(async (session) => {
    const doc = await Task.findOneAndUpdate(
      { _id: t._id, status: t.status, assigneeId: t.assigneeId ?? null },
      { $set: { assigneeId: input.assigneeId, reviewerId, workedBy, status: "assigned", blockedReason: null, blockedAt: null, escalationLevel: 0, escalatedTo: [], escalatedAt: null } },
      { returnDocument: "after", session },
    ).lean<TaskDoc>();
    if (!doc) throw lost();
    await addActivity(t._id, u.userId, "assigned", { from: t.assigneeId ?? null, to: input.assigneeId, text: input.reason ?? null }, session);
    if (t.status !== "assigned") await addActivity(t._id, u.userId, "status", { from: t.status, to: "assigned" }, session);
    await audit(req, { action: "task.assign", entity: "task", entityId: t._id, before: { assigneeId: t.assigneeId ?? null, status: t.status }, after: { assigneeId: input.assigneeId, reviewerId, status: "assigned" }, reason: input.reason ?? null }, session);
    return doc;
  });
  if (input.assigneeId !== u.userId) await tell("task.assigned", input.assigneeId, after, after.description);
  return after;
}

/* ---------- Working on it ---------- */
export async function actOnTask(req: Request, t: TaskDoc, below: readonly string[], input: TaskActionInput) {
  const u = req.user!;
  const rule = TASK_ACTION_RULES[input.action];
  const from = t.status as TaskStatus;
  if (!partsIn(t, u, below)[rule.by]) {
    if (rule.by === "reviewer" && (t.assigneeId === u.userId || t.workedBy.includes(u.userId))) throw forbidden("You can't check your own work; someone else reviews it");
    throw forbidden(rule.by === "assignee" ? "Only the person doing the task can do this" : rule.by === "reviewer" ? "Only the reviewer can do this" : "Only the person who gave this task, or a manager, can do this");
  }
  if (!TASK_ACTION_FROM[input.action].includes(from)) throw new AppError(409, "INVALID_TRANSITION", `This task is ${TASK_STATUS_LABEL[from].toLowerCase()}`);
  if (input.action === "submit" && t.evidenceNeeded && !t.evidence.length) throw new AppError(409, "CONFLICT", "Add a photo or document first");

  // "Approve" and "Send back" straight from "Submitted" also record the review step, so the history is always complete.
  const steps: TaskStatus[] = [...(rule.by === "reviewer" && input.action !== "review" && from === "submitted" ? (["under_review"] as const) : []), rule.to, ...(input.action === "approve" && input.complete ? (["completed"] as const) : [])];
  const to = steps.at(-1)!;
  const now = new Date();
  const set: Record<string, unknown> = { status: to, escalationLevel: 0, escalatedTo: [], escalatedAt: null };
  if (input.action === "block") { set.blockedReason = input.note; set.blockedAt = now; } else { set.blockedReason = null; set.blockedAt = null; }
  if (input.action === "decline") set.assigneeId = null;
  if (input.action === "submit") { set.submittedAt = now; set.workedBy = [...new Set([...t.workedBy, u.userId])]; }
  if (input.action === "approve") set.approvedBy = u.userId;
  if (to === "completed") set.completedAt = now;

  const after = await withTransaction(async (session) => {
    const doc = await Task.findOneAndUpdate({ _id: t._id, status: from, assigneeId: t.assigneeId ?? null }, { $set: set }, { returnDocument: "after", session }).lean<TaskDoc>();
    if (!doc) throw lost();
    let prev: TaskStatus = from;
    for (const [i, s] of steps.entries()) {
      await addActivity(t._id, u.userId, "status", { from: prev, to: s, text: i === steps.length - 1 || s === rule.to ? (s === rule.to ? (input.note ?? null) : null) : null }, session);
      prev = s;
    }
    await audit(req, { action: `task.${input.action}`, entity: "task", entityId: t._id, before: { status: from }, after: { status: to }, reason: input.note ?? null }, session);
    return doc;
  });
  if (input.action === "submit") await tell("task.review", after.reviewerId ?? null, after, input.note);
  if (input.action === "rework" || input.action === "cancel") await tell("task.returned", after.assigneeId ?? null, after, input.note);
  if (input.action === "decline" || input.action === "block") await tell("task.returned", after.createdBy !== u.userId ? after.createdBy : null, after, input.note);
  return after;
}

export async function changeDue(req: Request, t: TaskDoc, below: readonly string[], input: { dueAt: string; reason: string }) {
  if (!partsIn(t, req.user!, below).owner) throw forbidden("Only the person who gave this task, or a manager, can change the date");
  if (!(TASK_LIVE as readonly string[]).includes(t.status)) throw new AppError(409, "INVALID_TRANSITION", `This task is ${TASK_STATUS_LABEL[t.status as TaskStatus].toLowerCase()}`);
  if (new Date(input.dueAt).getTime() <= Date.now()) throw badRequest("The due date must be in the future", { fieldErrors: { dueAt: ["The due date must be in the future"] } });
  const after = await Task.findOneAndUpdate({ _id: t._id, status: t.status }, { $set: { dueAt: new Date(input.dueAt), escalationLevel: 0, escalatedTo: [], escalatedAt: null } }, { returnDocument: "after" }).lean<TaskDoc>();
  if (!after) throw lost();
  await addActivity(t._id, req.user!.userId, "due", { from: t.dueAt.toISOString(), to: input.dueAt, text: input.reason });
  await audit(req, { action: "task.due_changed", entity: "task", entityId: t._id, before: { dueAt: t.dueAt }, after: { dueAt: input.dueAt }, reason: input.reason });
  return after;
}

export async function addEvidence(req: Request, cfg: Config, t: TaskDoc, files: Express.Multer.File[], o: { note?: string | undefined; lat?: number | undefined; lng?: number | undefined; accuracyM?: number | undefined }) {
  const u = req.user!;
  if (t.assigneeId !== u.userId) throw forbidden("Only the person doing the task can add evidence");
  if (!(TASK_OPEN as readonly string[]).includes(t.status) || t.status === "assigned") throw new AppError(409, "CONFLICT", t.status === "assigned" ? "Accept the task first" : "This task no longer takes evidence");
  if (!files.length) throw badRequest("Attach a file", { fieldErrors: { files: ["Attach a file"] } });
  if (t.evidence.length + files.length > MAX_TASK_FILES) throw badRequest(`A task can hold ${MAX_TASK_FILES} files`, { fieldErrors: { files: [`A task can hold ${MAX_TASK_FILES} files`] } });
  const at = new Date();
  const rows = [];
  for (const f of files) {
    const saved = await saveUpload(cfg, f.buffer, { kind: "task_evidence", allowed: TASK_FILE_MIME, maxBytes: MAX_TASK_FILE_BYTES, encryptAtRest: true, ownerUserId: u.userId, originalName: f.originalname });
    rows.push({ fileId: saved._id, name: f.originalname.slice(0, 200), mime: saved.mime, note: o.note || null, lat: o.lat ?? null, lng: o.lng ?? null, accuracyM: o.accuracyM ?? null, by: u.userId, at });
  }
  const after = await Task.findOneAndUpdate({ _id: t._id, status: t.status, assigneeId: u.userId }, { $push: { evidence: { $each: rows } } }, { returnDocument: "after" }).lean<TaskDoc>();
  if (!after) throw lost();
  await addActivity(t._id, u.userId, "evidence", { text: `${rows.length} ${rows.length === 1 ? "file" : "files"}${o.note ? ` — ${o.note}` : ""}` });
  await audit(req, { action: "task.evidence", entity: "task", entityId: t._id, after: { files: rows.map((r) => r.fileId), located: o.lat !== undefined } });
  return after;
}

/* ---------- Escalation to the reporting manager ---------- */
/** The next active person above the assignee who hasn't been told yet; without a manager, whoever gave the task. */
async function nextUp(t: TaskDoc, managerOf: ReadonlyMap<string, string | null>) {
  const told = new Set(t.escalatedTo);
  for (const m of managersAbove(t.assigneeId!, managerOf)) if (!told.has(m) && (await activeStaff(m))) return m;
  if (!told.size && t.createdBy !== t.assigneeId && (await activeStaff(t.createdBy))) return t.createdBy;
  return null;
}
export async function escalate(req: Request | null, t: TaskDoc, reason: string, managerOf?: ReadonlyMap<string, string | null>) {
  if (!t.assigneeId) return null;
  const to = await nextUp(t, managerOf ?? (await managerMap()));
  if (!to) return null;
  const done = await Task.findOneAndUpdate(
    { _id: t._id, status: t.status, escalationLevel: t.escalationLevel },
    { $set: { escalatedAt: new Date() }, $inc: { escalationLevel: 1 }, $push: { escalatedTo: to } },
    { returnDocument: "after" },
  ).lean<TaskDoc>();
  if (!done) return null;
  await addActivity(t._id, req?.user?.userId ?? null, "escalated", { to, text: reason });
  await audit(req, { action: "task.escalate", entity: "task", entityId: t._id, after: { to, level: done.escalationLevel }, reason });
  await tell("task.escalated", to, done, reason);
  return done;
}

/** Hourly job: overdue or blocked too long → the reporting manager, then one level up each time. */
export async function runTaskEscalation(now = Date.now()) {
  const [overdueH, blockedH, nextH] = await Promise.all([getSetting("task.escalate_overdue_h"), getSetting("task.escalate_blocked_h"), getSetting("task.escalate_next_level_h")]);
  const ago = (h: number) => new Date(now - Number(h) * 3600_000);
  const rows = await Task.find({
    status: { $in: [...TASK_OPEN] }, assigneeId: { $ne: null },
    $or: [{ dueAt: { $lte: ago(overdueH) } }, { status: "pending_information", blockedAt: { $ne: null, $lte: ago(blockedH) } }],
  }).sort({ dueAt: 1 }).limit(1000).lean<TaskDoc[]>();
  const managerOf = rows.length ? await managerMap() : new Map<string, string | null>();
  let processedCount = 0;
  for (const t of rows) {
    if (t.escalatedAt && t.escalatedAt > ago(nextH)) continue;
    const blocked = t.status === "pending_information" && !!t.blockedAt && t.blockedAt <= ago(blockedH);
    if (await escalate(null, t, blocked ? `Blocked: ${t.blockedReason ?? ""}`.trim() : "Overdue", managerOf)) processedCount++;
  }
  return { processedCount };
}

/* ---------- Approval queue, dashboard and daily figures ---------- */
registerApprovalSource({
  permission: "tasks.work",
  load: async (s, req) => {
    const below = await teamBelow(req.user!.userId);
    const rows = await Task.find(allOf({ status: { $in: ["submitted", "under_review"] } }, taskScope(req.user!, s, below))).sort({ submittedAt: 1 }).limit(300).lean<TaskDoc[]>();
    return rows.map((t) => ({
      type: "task", typeLabel: "Task review", id: t._id, title: t.title, cityIds: [t.cityId], requestedBy: t.assigneeId ?? null, requestedAt: t.submittedAt ?? t.updatedAt,
      permission: "tasks.work" as const, onlyBy: t.reviewerId ? [t.reviewerId] : undefined, notBy: [t.assigneeId, ...t.workedBy], tab: "tasks",
    }));
  },
});

/** The counts behind the dashboard, for the cities in scope. */
export const taskCount = (s: CityScope, what: "open" | "overdue" | "blocked") =>
  Task.countDocuments(allOf(
    what === "open" ? { status: { $in: [...TASK_LIVE] } } : what === "blocked" ? { status: "pending_information" } : { status: { $in: [...TASK_OPEN] }, dueAt: { $lt: new Date() } },
    isLimited(s) ? allOf(s.own ? { cityId: { $in: s.own } } : {}, s.asked ? { cityId: s.asked } : {}) : {},
  ));

/** One person's numbers for one day, counted from records (nobody types them). */
export async function dailyFigures(userId: string, day: string): Promise<DailyFigures> {
  const on = istDay(day);
  const [tasksSubmitted, tasksCompleted, visits, leadsAdded, followUps, vendorsRegistered] = await Promise.all([
    TaskActivity.countDocuments({ by: userId, type: "status", to: "submitted", at: on }),
    Task.countDocuments({ assigneeId: userId, completedAt: on }),
    Appointment.countDocuments({ "visit.by": userId, "visit.at": on }),
    SalesLead.countDocuments({ createdBy: userId, createdAt: on }),
    SalesLead.aggregate<{ n: number }>([{ $match: { "followUps.doneBy": userId } }, { $unwind: "$followUps" }, { $match: { "followUps.doneBy": userId, "followUps.doneAt": on } }, { $count: "n" }]),
    SalesLead.countDocuments({ "converted.type": "vendor", "converted.by": userId, "converted.at": on }),
  ]);
  return { tasksSubmitted, tasksCompleted, visits, leadsAdded, followUpsDone: followUps[0]?.n ?? 0, vendorsRegistered };
}
