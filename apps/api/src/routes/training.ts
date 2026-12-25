import { Router, type Request } from "express";
import { z } from "zod";
import {
  MAX_TRAINING_FILES, STAFF_ROLES, TRAINING_FILE_MIME, TRAINING_STATUSES, scopeFor, todayIST, trainingOutcomeInput, trainingRecordInput, trainingTopicInput, trainingTopicUpdateInput,
  type SessionUser, type TrainingAudience, type TrainingMode, type TrainingOutcomeInput, type TrainingRecord as TrainingRecordView, type TrainingRecordInput,
  type TrainingStatus, type TrainingTopic as TrainingTopicView, type TrainingTopicInput, type TrainingTopicUpdateInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { cityNames, userNames } from "../lib/names.js";
import { sendFile } from "../lib/send-file.js";
import { saveUpload } from "../lib/storage.js";
import { cityIdsFor, requirePermission } from "../middleware/auth.js";
import { allowCityRoutes, registerCityFinder } from "../middleware/city-guard.js";
import { fileUpload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { StoredFile } from "../models/files.js";
import { User, Vendor } from "../models/foundation.js";
import { TrainingRecord, TrainingTopic, type TrainingRecordDoc } from "../models/training.js";
import { allOf, cityScopeOf, coversCities, type CityScope } from "../services/city-scope.js";
import { activeStaff } from "../services/employees.js";
import { surveyVendors } from "../services/survey.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const evidence = fileUpload({ fileSize: MAX_FILE_BYTES, files: MAX_TRAINING_FILES, fields: 20 });

allowCityRoutes(["GET /training/topics", "GET /training/records", "POST /training/records", "GET /training/vendors", "GET /training/people"]);

const involved = (t: Pick<TrainingRecordDoc, "trainerId" | "participantId">, userId: string) => t.trainerId === userId || t.participantId === userId;
/** A record without a city belongs to its trainer and the person trained; anybody else limited to cities gets 404. */
registerCityFinder("TRR", async (id, user) => {
  const t = await TrainingRecord.findById(id).select("cityId trainerId participantId").lean();
  if (!t) return null;
  if (t.cityId) return { cityIds: [t.cityId] };
  return { cityIds: involved(t, user.userId) ? (user.cityIds ?? []) : [], any: true };
});

const seesAll = (u: SessionUser) => scopeFor(u.role, "training.read") === "all";
function canSee(t: TrainingRecordDoc, u: SessionUser) {
  if (u.role === "vendor") return !!t.vendorId && t.vendorId === u.orgId;
  if (involved(t, u.userId)) return true;
  if (!seesAll(u)) return false;
  return !u.cityIds || (!!t.cityId && u.cityIds.includes(t.cityId));
}
function recordScope(u: SessionUser, s: CityScope): Record<string, unknown> {
  if (u.role === "vendor") return { vendorId: u.orgId ?? "—" };
  const mine = { $or: [{ trainerId: u.userId }, { participantId: u.userId }] };
  if (!seesAll(u)) return allOf(mine, s.asked ? { cityId: s.asked } : {});
  return allOf(s.own ? { $or: [{ cityId: { $in: s.own } }, mine] } : {}, s.asked ? { cityId: s.asked } : {});
}
/** The trainer, or a manager who records training for everyone in their cities. */
const mayUpdate = (t: TrainingRecordDoc, u: SessionUser) => u.role !== "vendor" && (t.trainerId === u.userId || scopeFor(u.role, "training.record") === "all");

async function load(req: Request, id: string) {
  const t = await TrainingRecord.findById(id).lean<TrainingRecordDoc>();
  if (!t || !canSee(t, req.user!)) throw notFound("Training record not found");
  return t;
}

async function views(rows: TrainingRecordDoc[], u: SessionUser): Promise<TrainingRecordView[]> {
  const [topics, vendors, names, cities] = await Promise.all([
    TrainingTopic.find({ _id: { $in: rows.map((r) => r.topicId) } }).select("name").lean(),
    Vendor.find({ _id: { $in: rows.map((r) => r.vendorId).filter((x): x is string => !!x) } }).select("legalName").lean(),
    userNames(rows.flatMap((r) => [r.trainerId, r.participantId, ...r.history.map((h) => h.by)])),
    cityNames(rows.map((r) => r.cityId)),
  ]);
  const topic = new Map(topics.map((t) => [t._id, t.name]));
  const vendor = new Map(vendors.map((v) => [v._id, v.legalName]));
  const staff = u.role !== "vendor";
  const name = (id?: string | null) => (id ? (names.get(id) ?? null) : null);
  return rows.map((r) => ({
    recordId: r._id, topicId: r.topicId, topic: topic.get(r.topicId) ?? r.topicId, audience: r.audience as TrainingAudience,
    vendorId: r.vendorId ?? null, vendorName: r.vendorId ? (vendor.get(r.vendorId) ?? r.vendorId) : null, attendees: r.attendees,
    participantId: r.participantId ?? null, participantName: name(r.participantId), day: r.day, mode: r.mode as TrainingMode, status: r.status as TrainingStatus,
    notes: r.notes ?? "", trainerName: staff ? name(r.trainerId) : "OOHRENA", cityId: r.cityId ?? null, city: r.cityId ? (cities.get(r.cityId) ?? null) : null,
    files: r.files.map((f) => ({ fileId: f.fileId!, name: f.name!, mime: f.mime! })),
    history: r.history.map((h) => ({ at: h.at.toISOString(), byName: staff ? name(h.by) : "OOHRENA", what: h.what, note: h.note ?? null })),
    canUpdate: mayUpdate(r, u) && (r.status === "scheduled" || r.status === "completed"),
  }));
}
const one = async (req: Request, id: string) => (await views([await load(req, id)], req.user!))[0]!;
const stepOf = (by: string, what: string, note: string | null = null) => ({ at: new Date(), by, what, note });

/** /api/v1/training — P3B-6 training topics and records. */
export function trainingRoutes(cfg: Config) {
  const r = Router();
  r.use(requirePermission("training.read"));

  /* ---------- Topics ---------- */
  r.get("/topics", async (_req, res) => {
    const [topics, counts] = await Promise.all([
      TrainingTopic.find().sort({ active: -1, name: 1 }).lean(),
      TrainingRecord.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$topicId", n: { $sum: 1 } } }]),
    ]);
    const n = new Map(counts.map((c) => [c._id, c.n]));
    const data: TrainingTopicView[] = topics.map((t) => ({ topicId: t._id, name: t.name, audience: t.audience as TrainingAudience, description: t.description ?? "", active: t.active, sessions: n.get(t._id) ?? 0 }));
    res.json({ data });
  });
  r.post("/topics", requirePermission("training.manage"), validateBody(trainingTopicInput), async (req, res) => {
    const input = req.body as TrainingTopicInput;
    const nameKey = input.name.toLowerCase().replace(/\s+/g, " ");
    if (await TrainingTopic.exists({ nameKey })) throw conflict("A topic with this name exists");
    const _id = await nextId("TRT");
    await TrainingTopic.create({ _id, ...input, nameKey, createdBy: req.user!.userId });
    await audit(req, { action: "training.topic.create", entity: "training_topic", entityId: _id, after: input });
    res.status(201).json({ data: { topicId: _id } });
  });
  r.patch("/topics/:id", requirePermission("training.manage"), validateBody(trainingTopicUpdateInput), async (req, res) => {
    const { reason, ...set } = req.body as TrainingTopicUpdateInput;
    const before = await TrainingTopic.findById(String(req.params.id)).lean();
    if (!before) throw notFound("Topic not found");
    const extra = set.name ? { nameKey: set.name.toLowerCase().replace(/\s+/g, " ") } : {};
    if (extra.nameKey && (await TrainingTopic.exists({ nameKey: extra.nameKey, _id: { $ne: before._id } }))) throw conflict("A topic with this name exists");
    await TrainingTopic.updateOne({ _id: before._id }, { $set: { ...set, ...extra } });
    await audit(req, { action: "training.topic.update", entity: "training_topic", entityId: before._id, before: { name: before.name, active: before.active }, after: set, reason });
    res.json({ data: { topicId: before._id } });
  });

  /* ---------- Records ---------- */
  r.get("/vendors", requirePermission("training.record"), async (req, res) => {
    const q = parseQuery(z.object({ q: z.string().trim().max(80).default("") }), req);
    res.json({ data: await surveyVendors(cityScopeOf(req), q.q) });
  });

  r.get("/records", async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(TRAINING_STATUSES).optional(), vendorId: z.string().trim().regex(/^VND-\d{6}$/).optional() }), req);
    const rows = await TrainingRecord.find(allOf(recordScope(req.user!, cityScopeOf(req)), q.status ? { status: q.status } : {}, q.vendorId ? { vendorId: q.vendorId } : {}))
      .sort({ day: -1, _id: -1 })
      .limit(1000)
      .lean<TrainingRecordDoc[]>();
    res.json({ data: await views(rows, req.user!) });
  });

  r.post("/records", requirePermission("training.record"), validateBody(trainingRecordInput), async (req, res) => {
    const input = req.body as TrainingRecordInput;
    const u = req.user!;
    const fail = (field: string, m: string): never => {
      throw badRequest(m, { fieldErrors: { [field]: [m] } });
    };
    const topic = await TrainingTopic.findOne({ _id: input.topicId, active: true }).lean();
    if (!topic) fail("topicId", "Choose an active topic");
    const audience = input.vendorId ? "vendor" : "staff";
    if (topic!.audience !== audience) fail("topicId", audience === "vendor" ? "This topic is for employees" : "This topic is for vendors");
    const today = todayIST();
    if (input.status === "completed" && input.day > today) fail("day", "A training that was given can't be in the future");
    if (input.status === "scheduled" && input.day < today) fail("day", "A planned training needs today or a later day");
    let cityId: string | null = null;
    if (input.vendorId) {
      const v = await Vendor.findById(input.vendorId).select("cityId").lean();
      if (!v) fail("vendorId", "No vendor with this ID");
      cityId = v!.cityId ?? null;
    } else {
      const p = await activeStaff(input.participantId!);
      if (!p) fail("participantId", "Choose an active employee");
      cityId = p!.cityIds?.length === 1 ? p!.cityIds[0]! : null;
      if (u.cityIds && !(p!.cityIds ?? []).some((c) => u.cityIds!.includes(c))) fail("participantId", "This person works outside your area");
    }
    if (u.cityIds && cityId && !coversCities(u.cityIds, [cityId])) fail("vendorId", "This vendor is outside your area");
    const _id = await nextId("TRR");
    await TrainingRecord.create({
      _id, topicId: input.topicId, audience, vendorId: input.vendorId, attendees: input.attendees, participantId: input.participantId, day: input.day, mode: input.mode,
      status: input.status, notes: input.notes, trainerId: u.userId, cityId, history: [stepOf(u.userId, input.status === "completed" ? "Recorded as given" : "Planned")],
    });
    await audit(req, { action: "training.record.create", entity: "training_record", entityId: _id, after: { topicId: input.topicId, vendorId: input.vendorId, participantId: input.participantId, day: input.day, status: input.status, attendees: input.attendees.length } });
    res.status(201).json({ data: await one(req, _id) });
  });

  r.get("/records/:id", async (req, res) => {
    res.json({ data: await one(req, String(req.params.id)) });
  });

  r.post("/records/:id/outcome", requirePermission("training.record"), validateBody(trainingOutcomeInput), async (req, res) => {
    const t = await load(req, String(req.params.id));
    const input = req.body as TrainingOutcomeInput;
    if (!mayUpdate(t, req.user!)) throw forbidden("Only the trainer or a manager can record how it went");
    if (t.status !== "scheduled") throw new AppError(409, "INVALID_TRANSITION", "Only a planned training can be marked");
    if (input.status === "completed" && t.day > todayIST()) throw new AppError(409, "CONFLICT", "The training day hasn't come yet");
    const done = await TrainingRecord.updateOne({ _id: t._id, status: "scheduled" }, { $set: { status: input.status }, $push: { history: stepOf(req.user!.userId, input.status === "completed" ? "Given" : input.status === "missed" ? "Missed" : "Cancelled", input.note ?? null) } });
    if (!done.modifiedCount) throw conflict("This record was changed by someone else. Open it again.");
    await audit(req, { action: `training.record.${input.status}`, entity: "training_record", entityId: t._id, before: { status: "scheduled" }, after: { status: input.status }, reason: input.note ?? null });
    res.json({ data: await one(req, t._id) });
  });

  /** Attendance sheet or photo of the session. */
  r.post("/records/:id/files", requirePermission("training.record"), evidence.array("files", MAX_TRAINING_FILES), async (req, res) => {
    const t = await load(req, String(req.params.id));
    if (!mayUpdate(t, req.user!)) throw forbidden("Only the trainer or a manager can add files");
    if (t.status !== "scheduled" && t.status !== "completed") throw new AppError(409, "INVALID_TRANSITION", "A missed or cancelled training takes no files");
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) throw badRequest("Attach a file", { fieldErrors: { files: ["Attach a file"] } });
    if (t.files.length + files.length > MAX_TRAINING_FILES) throw badRequest(`Up to ${MAX_TRAINING_FILES} files`, { fieldErrors: { files: [`Up to ${MAX_TRAINING_FILES} files`] } });
    const rows = [];
    for (const f of files) {
      const s = await saveUpload(cfg, f.buffer, { kind: "training_evidence", allowed: TRAINING_FILE_MIME, maxBytes: MAX_FILE_BYTES, encryptAtRest: true, ownerUserId: req.user!.userId, ...(t.vendorId ? { vendorId: t.vendorId } : {}), originalName: f.originalname });
      rows.push({ fileId: s._id, name: f.originalname.slice(0, 200), mime: s.mime, by: req.user!.userId, at: new Date() });
    }
    await TrainingRecord.updateOne({ _id: t._id }, { $push: { files: { $each: rows }, history: stepOf(req.user!.userId, `${rows.length} ${rows.length === 1 ? "file" : "files"} added`) } });
    await audit(req, { action: "training.record.files", entity: "training_record", entityId: t._id, after: { files: rows.map((x) => x.fileId) } });
    res.status(201).json({ data: await one(req, t._id) });
  });

  r.get("/records/:id/files/:fileId", async (req, res) => {
    const t = await load(req, String(req.params.id));
    const ref = t.files.find((f) => f.fileId === String(req.params.fileId));
    const f = ref ? await StoredFile.findById(ref.fileId).lean() : null;
    if (!f) throw notFound("File not found");
    await sendFile(cfg, req, res, f, { cache: "private, no-store" });
  });

  /** Staff to record employee training for, inside the person's cities. */
  r.get("/people", requirePermission("training.record"), async (req, res) => {
    const own = req.user!.cityIds ?? null;
    const users = await User.find({ role: { $in: [...STAFF_ROLES] }, status: "active" }).select("fullName role cityIds").sort({ fullName: 1 }).limit(500).lean();
    res.json({
      data: users
        .filter((x) => !own || (cityIdsFor(x) ?? []).some((c) => own.includes(c)))
        .map((x) => ({ userId: x._id, fullName: x.fullName, role: x.role })),
    });
  });

  return r;
}
