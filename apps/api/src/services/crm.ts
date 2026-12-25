import type { Request } from "express";
import {
  MAX_VISIT_PHOTOS, PHOTO_MIME, VENDOR_CONSENT, VISIT_OUTCOME_LABEL, can, cityKeyOf, conversionPct, salesLeadKey, scopeFor, toDay, todayIST,
  type AppointmentInput, type AppointmentItem, type InquiryFromLeadInput, type RegisterVendorFromLeadInput, type SalesConsentInput, type SalesLeadCreateInput, type SalesLeadDetail, type SalesLeadItem, type SalesLeadKind,
  type SalesLeadUpdateInput, type SalesReport, type SalesReportRow, type SalesStages, type SessionUser, type VisitInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { cityNames, istDay, userNames } from "../lib/names.js";
import { newReferralCode } from "../lib/referral-code.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { hashToken, newToken } from "../middleware/auth.js";
import { registerCityFinder } from "../middleware/city-guard.js";
import { CityRollout } from "../models/city-rollout.js";
import { Appointment, SalesLead, type AppointmentDoc, type SalesLeadDoc } from "../models/crm.js";
import { User, Vendor, VendorUser } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { LocationMaster } from "../models/location-master.js";
import { allOf, coversCities, type CityScope } from "./city-scope.js";
import { activeStaff, teamBelow } from "./employees.js";
import { notify } from "./notifications.js";
import { hashPassword } from "./session.js";
import { getSetting } from "./settings.js";
import { sendInvite } from "./staff.js";

export const MAX_VISIT_PHOTO_BYTES = 15 * 1024 * 1024;

registerCityFinder("SLD", async (id) => {
  const l = await SalesLead.findById(id).select("cityId").lean();
  return l ? { cityIds: [l.cityId] } : null;
});
registerCityFinder("APT", async (id) => {
  const a = await Appointment.findById(id).select("cityId").lean();
  return a ? { cityIds: [a.cityId] } : null;
});

/* ---------- Who sees and works on what ---------- */
/** "own" = leads this person owns, plus those of the people reporting to them. */
export function canSeeSalesLead(l: { ownerId: string; cityId: string }, u: SessionUser, below: readonly string[]) {
  if (u.cityIds && !u.cityIds.includes(l.cityId)) return false;
  const scope = scopeFor(u.role, "crm.read");
  return scope === "all" || (!!scope && (l.ownerId === u.userId || below.includes(l.ownerId)));
}
export const canWorkSalesLead = (l: { ownerId: string }, u: SessionUser) => {
  const scope = scopeFor(u.role, "crm.work");
  return scope === "all" || (!!scope && l.ownerId === u.userId);
};
export function salesScope(u: SessionUser, s: CityScope, below: readonly string[], field = "ownerId") {
  const all = scopeFor(u.role, "crm.read") === "all";
  return allOf(s.own ? { cityId: { $in: s.own } } : {}, s.asked ? { cityId: s.asked } : {}, all ? {} : { [field]: { $in: [u.userId, ...below] } });
}

export async function loadSalesLead(req: Request, id: string, toWork = false): Promise<SalesLeadDoc> {
  const l = await SalesLead.findById(id).lean<SalesLeadDoc>();
  if (!l || !canSeeSalesLead(l, req.user!, await teamBelow(req.user!.userId))) throw notFound("Lead not found");
  if (toWork && !canWorkSalesLead(l, req.user!)) throw forbidden("Only the person this lead belongs to, or their manager, can change it");
  return l;
}
const mustBeOpen = (l: SalesLeadDoc) => {
  if (l.status !== "open") throw new AppError(409, "INVALID_TRANSITION", l.status === "converted" ? "This lead is already converted" : "This lead is closed. Open it again first.");
};

export async function salesStages(): Promise<SalesStages> {
  const [vendor, advertiser] = await Promise.all([getSetting("crm.vendor_stages"), getSetting("crm.advertiser_stages")]);
  const clean = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim()).filter(Boolean))] : []);
  return { vendor: clean(vendor).length ? clean(vendor) : ["New"], advertiser: clean(advertiser).length ? clean(advertiser) : ["New"] };
}

/* ---------- Views ---------- */
const earliest = (f: { status?: string | null; dueAt: Date }[]) => f.filter((x) => x.status === "open").map((x) => x.dueAt).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
export async function salesViews(rows: SalesLeadDoc[]): Promise<SalesLeadItem[]> {
  const [names, cities] = await Promise.all([userNames(rows.map((l) => l.ownerId)), cityNames(rows.map((l) => l.cityId))]);
  const now = Date.now();
  return rows.map((l) => ({
    salesLeadId: l._id, kind: l.kind, status: l.status, stage: l.stage, businessName: l.businessName, contactName: l.contactName, mobile: l.mobile, email: l.email ?? null,
    cityId: l.cityId, city: cities.get(l.cityId) ?? l.cityId, area: l.area, source: l.source, campaign: l.campaign, ownerId: l.ownerId, ownerName: names.get(l.ownerId) ?? null,
    nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null, followUpLate: l.status === "open" && !!l.nextFollowUpAt && l.nextFollowUpAt.getTime() < now, expectedValue: l.expectedValue ?? null,
    converted: l.converted ? { type: l.converted.type, id: l.converted.id, at: l.converted.at.toISOString() } : null, createdAt: l.createdAt.toISOString(),
  }));
}

export async function appointmentViews(rows: AppointmentDoc[], u: SessionUser): Promise<AppointmentItem[]> {
  const leads = new Map((await SalesLead.find({ _id: { $in: rows.map((a) => a.salesLeadId) } }).select("businessName contactName mobile ownerId").lean()).map((l) => [l._id, l]));
  const [names, cities] = await Promise.all([userNames(rows.flatMap((a) => [a.assigneeId, a.visit?.by])), cityNames(rows.map((a) => a.cityId))]);
  return rows.map((a) => {
    const l = leads.get(a.salesLeadId);
    return {
      appointmentId: a._id, salesLeadId: a.salesLeadId, businessName: l?.businessName ?? "", contactName: l?.contactName ?? "", mobile: l?.mobile ?? "", city: cities.get(a.cityId) ?? a.cityId,
      at: a.at.toISOString(), place: a.place, purpose: a.purpose, status: a.status, assigneeId: a.assigneeId, assigneeName: names.get(a.assigneeId) ?? null, walkIn: a.walkIn,
      rescheduledTo: a.rescheduledTo ?? null, reason: a.reason ?? null,
      visit: a.visit ? { outcome: a.visit.outcome, metWith: a.visit.metWith, notes: a.visit.notes, lat: a.visit.lat ?? null, lng: a.visit.lng ?? null, accuracyM: a.visit.accuracyM ?? null, photos: a.visit.photos, at: a.visit.at.toISOString(), by: names.get(a.visit.by) ?? a.visit.by } : null,
      canWork: a.status === "scheduled" && (a.assigneeId === u.userId || (!!l && canWorkSalesLead(l, u))),
    };
  });
}

const consentNow = (l: { consents: { status: string }[] }) => l.consents.at(-1)?.status === "given";

export async function salesDetail(l: SalesLeadDoc, u: SessionUser): Promise<SalesLeadDetail> {
  const below = await teamBelow(u.userId);
  const [[item], visits, same] = await Promise.all([
    salesViews([l]), Appointment.find({ salesLeadId: l._id }).sort({ at: -1 }).lean<AppointmentDoc[]>(),
    SalesLead.find({ mobile: l.mobile, _id: { $ne: l._id } }).select("ownerId cityId").limit(20).lean(),
  ]);
  const names = await userNames([...l.history.map((h) => h.by), ...l.consents.map((c) => c.by)]);
  const now = Date.now();
  let vendor: SalesLeadDetail["vendor"] = null;
  if (l.converted?.type === "vendor") {
    const v = await Vendor.findById(l.converted.id).select("kycStatus userId").lean();
    const login = v ? await User.findById(v.userId).select("lastLoginAt").lean() : null;
    if (v) vendor = { vendorId: v._id, kycStatus: v.kycStatus, signedIn: !!login?.lastLoginAt, liveSites: await Inventory.countDocuments({ vendorId: v._id, status: "approved" }) };
  }
  return {
    ...item!, categories: l.categories, industry: l.industry, lostReason: l.lostReason ?? null,
    followUps: l.followUps.map((f) => ({ followUpId: f.followUpId, dueAt: f.dueAt.toISOString(), note: f.note, status: f.status, outcome: f.outcome ?? null, doneAt: f.doneAt?.toISOString() ?? null, late: f.status === "open" && f.dueAt.getTime() < now })).reverse(),
    consents: l.consents.map((c) => ({ status: c.status, version: c.version, name: c.name, method: c.method, note: c.note, by: c.by, byName: names.get(c.by) ?? null, at: c.at.toISOString() })).reverse(),
    consentGiven: consentNow(l), appointments: await appointmentViews(visits, u),
    possibleDuplicates: same.filter((x) => canSeeSalesLead(x, u, below)).map((x) => x._id),
    history: l.history.map((h) => ({ at: h.at.toISOString(), by: h.by ?? null, byName: h.by ? (names.get(h.by) ?? h.by) : null, what: h.what, note: h.note ?? null })).reverse(),
    vendor, canWork: canWorkSalesLead(l, u), canAssign: !!scopeFor(u.role, "crm.assign"),
  };
}

/* ---------- Adding and changing ---------- */
async function areaIdFor(cityId: string, area: string): Promise<string | null> {
  if (!area) return null;
  const c = await CityRollout.findById(cityId).select("stateCode cityKey").lean();
  if (!c) return null;
  const rows = await LocationMaster.find({ stateCode: c.stateCode, cityKey: c.cityKey, areaKey: cityKeyOf(area), active: true }).select("_id").lean();
  return rows.length === 1 ? rows[0]!._id : null;
}

/**
 * Duplicate check (UAT-VO-02). The same contact, kind, city and area is the same lead and is refused. The same contact
 * elsewhere, or somebody who already has an account, is a warning: it goes through with a written reason.
 * A record the person may not open is mentioned without its ID.
 */
async function checkDuplicate(req: Request, v: { mobile: string; email?: string | null | undefined; kind: SalesLeadKind; cityId: string; area: string }, reason: string | undefined) {
  const u = req.user!;
  const below = await teamBelow(u.userId);
  const key = salesLeadKey(v);
  const same = await SalesLead.find({ $or: [{ mobile: v.mobile }, ...(v.email ? [{ email: v.email }] : [])] }).select("dupKey ownerId cityId status businessName").lean();
  const owners = await userNames(same.map((x) => x.ownerId));
  const say = (x: (typeof same)[number]) => (canSeeSalesLead(x, u, below) ? `${x._id} ${x.businessName} (${owners.get(x.ownerId) ?? "no owner"})` : u.cityIds && !u.cityIds.includes(x.cityId) ? "a lead in another city" : `a lead of ${owners.get(x.ownerId) ?? "a colleague"}`);
  const exact = same.find((x) => x.dupKey === key && x.status !== "lost");
  if (exact) throw new AppError(409, "CONFLICT", `This contact is already ${say(exact)}`, { fieldErrors: { mobile: ["Already added"] } });
  const account = await User.findOne({ $or: [{ mobile: v.mobile }, ...(v.email ? [{ email: v.email }] : [])], role: { $in: ["vendor", "client"] } }).select("role").lean();
  const found = [...same.map((x) => `Same contact: ${say(x)}`), ...(account ? [`This contact already has a ${account.role === "vendor" ? "vendor" : "client"} account`] : [])];
  if (found.length && (reason ?? "").length < 3) throw new AppError(409, "POSSIBLE_DUPLICATE", found[0]!, { matches: found });
  return found;
}

const followUpRow = (n: number, by: string, f: { dueAt: string; note: string }) => {
  const dueAt = new Date(f.dueAt);
  if (dueAt.getTime() < Date.now() - 60_000) throw badRequest("Choose a date in the future", { fieldErrors: { dueAt: ["Choose a date in the future"] } });
  return { followUpId: String(n), dueAt, note: f.note, status: "open" as const, outcome: null, doneAt: null, by, doneBy: null };
};

async function checkOwner(req: Request, ownerId: string, cityId: string) {
  const fail = (m: string): never => { throw badRequest(m, { fieldErrors: { ownerId: [m] } }); };
  const o = await activeStaff(ownerId);
  if (!o || !can(o.role, "crm.work")) return fail("Choose someone who works on leads");
  if (!coversCities(o.cityIds, [cityId])) fail(`${o.fullName} doesn't work in this city`);
  if (req.user!.cityIds && ownerId !== req.user!.userId && !o.cityIds) fail("Choose someone of your city");
  return o;
}
async function tellOwner(l: SalesLeadDoc, by: string) {
  if (l.ownerId === by) return;
  const o = await activeStaff(l.ownerId);
  if (o) await notify("crm.assigned", [{ userId: o.userId, email: o.email, mobile: o.mobile }], { salesLeadId: l._id, businessName: l.businessName, stage: l.stage });
}

export async function createSalesLead(req: Request, input: SalesLeadCreateInput): Promise<SalesLeadDoc> {
  const u = req.user!;
  const city = await CityRollout.findById(input.cityId).select("_id").lean();
  if (!city) throw badRequest("Choose a city from the list", { fieldErrors: { cityId: ["Choose a city from the list"] } });
  const ownerId = input.ownerId ?? u.userId;
  if (ownerId !== u.userId && !can(u.role, "crm.assign")) throw forbidden("Only a manager can give a lead to someone else");
  await checkOwner(req, ownerId, input.cityId);
  const { duplicateReason, nextFollowUp, note, ownerId: _o, ...fields } = input;
  const near = await checkDuplicate(req, input, duplicateReason);
  const stage = (await salesStages())[input.kind][0]!;
  const at = new Date();
  const followUps = nextFollowUp ? [followUpRow(1, u.userId, nextFollowUp)] : [];
  const doc = await SalesLead.create({
    ...fields, _id: await nextId("SLD"), email: input.email ?? null, ownerId, createdBy: u.userId, stage, stageAt: at, areaId: await areaIdFor(input.cityId, input.area), dupKey: salesLeadKey(input), followUps, nextFollowUpAt: earliest(followUps),
    history: [{ at, by: u.userId, what: `Added — ${stage}`, note: [note, near.length ? `Added although: ${near.join("; ")}. Reason: ${duplicateReason}` : ""].filter(Boolean).join("\n") || null }],
  });
  const l = doc.toObject() as SalesLeadDoc;
  await audit(req, { action: "crm.lead_create", entity: "sales_lead", entityId: l._id, after: { kind: l.kind, cityId: l.cityId, ownerId, source: l.source, possibleDuplicate: near.length > 0 }, reason: duplicateReason ?? null });
  await tellOwner(l, u.userId);
  return l;
}

/** One conditional write with its history line; a lead changed meanwhile answers 409 instead of losing somebody's work. */
export async function changeLead(req: Request, l: SalesLeadDoc, set: Record<string, unknown>, what: string, note: string | null, push: Record<string, unknown> = {}) {
  const after = await SalesLead.findOneAndUpdate(
    { _id: l._id, status: l.status, updatedAt: l.updatedAt },
    { $set: set, $push: { history: { at: new Date(), by: req.user!.userId, what, note: note || null }, ...push } },
    { returnDocument: "after" },
  ).lean<SalesLeadDoc>();
  if (!after) throw conflict("This lead was changed by someone else. Open it again.");
  return after;
}

export async function updateSalesLead(req: Request, l: SalesLeadDoc, input: SalesLeadUpdateInput) {
  const set: Record<string, unknown> = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  const changed = Object.keys(set).filter((k) => JSON.stringify(set[k]) !== JSON.stringify((l as unknown as Record<string, unknown>)[k] ?? null));
  if (!changed.length) return l;
  const next = { mobile: (input.mobile ?? l.mobile) as string, kind: l.kind, cityId: l.cityId, area: input.area ?? l.area };
  const dupKey = salesLeadKey(next);
  set.dupKey = dupKey;
  if (dupKey !== l.dupKey) {
    const other = await SalesLead.findOne({ dupKey, status: { $ne: "lost" }, _id: { $ne: l._id } }).select("_id").lean();
    if (other) throw new AppError(409, "CONFLICT", "Another lead already has this contact and area", { fieldErrors: { mobile: ["Already added"] } });
    set.areaId = await areaIdFor(l.cityId, next.area);
  }
  const before = Object.fromEntries(changed.map((k) => [k, (l as unknown as Record<string, unknown>)[k] ?? null]));
  const after = await changeLead(req, l, set, `Changed: ${changed.join(", ")}`, null);
  await audit(req, { action: "crm.lead_update", entity: "sales_lead", entityId: l._id, before, after: Object.fromEntries(changed.map((k) => [k, set[k]])) });
  return after;
}

export async function moveStage(req: Request, l: SalesLeadDoc, stage: string, note: string | undefined) {
  mustBeOpen(l);
  const list = (await salesStages())[l.kind];
  if (!list.includes(stage)) throw badRequest("Choose a stage from the list", { fieldErrors: { stage: ["Choose a stage from the list"] } });
  if (stage === l.stage) return l;
  const after = await changeLead(req, l, { stage, stageAt: new Date() }, `${l.stage} → ${stage}`, note ?? null);
  await audit(req, { action: "crm.stage", entity: "sales_lead", entityId: l._id, before: { stage: l.stage }, after: { stage }, reason: note ?? null });
  return after;
}

export async function giveLead(req: Request, l: SalesLeadDoc, ownerId: string, reason: string) {
  if (ownerId === l.ownerId) throw badRequest("This person already has the lead", { fieldErrors: { ownerId: ["This person already has the lead"] } });
  const o = await checkOwner(req, ownerId, l.cityId);
  const names = await userNames([l.ownerId]);
  const after = await changeLead(req, l, { ownerId }, `Given to ${o.fullName} (was with ${names.get(l.ownerId) ?? l.ownerId})`, reason);
  // Open appointments go along, so the new person sees them in their own list.
  await Appointment.updateMany({ salesLeadId: l._id, status: "scheduled", assigneeId: l.ownerId }, { $set: { assigneeId: ownerId } });
  await audit(req, { action: "crm.assign", entity: "sales_lead", entityId: l._id, before: { ownerId: l.ownerId }, after: { ownerId }, reason });
  await tellOwner(after, req.user!.userId);
  return after;
}

export async function closeLead(req: Request, l: SalesLeadDoc, reason: string) {
  mustBeOpen(l);
  const followUps = l.followUps.map((f) => (f.status === "open" ? { ...f, status: "cancelled" as const } : f));
  const after = await changeLead(req, l, { status: "lost", lostReason: reason, closedAt: new Date(), followUps, nextFollowUpAt: null }, "Lost", reason);
  await Appointment.updateMany({ salesLeadId: l._id, status: "scheduled" }, { $set: { status: "cancelled", reason: "The lead was closed" } });
  await audit(req, { action: "crm.lost", entity: "sales_lead", entityId: l._id, before: { status: "open" }, after: { status: "lost" }, reason });
  return after;
}
export async function reopenLead(req: Request, l: SalesLeadDoc, reason: string) {
  if (l.status !== "lost") throw new AppError(409, "INVALID_TRANSITION", "Only a lost lead can be opened again");
  if (await SalesLead.exists({ dupKey: l.dupKey, status: { $ne: "lost" }, _id: { $ne: l._id } })) throw conflict("This contact is already being worked on in another lead");
  const after = await changeLead(req, l, { status: "open", lostReason: null, closedAt: null }, "Opened again", reason);
  await audit(req, { action: "crm.reopen", entity: "sales_lead", entityId: l._id, before: { status: "lost" }, after: { status: "open" }, reason });
  return after;
}

export async function addFollowUp(req: Request, l: SalesLeadDoc, f: { dueAt: string; note: string }) {
  mustBeOpen(l);
  const row = followUpRow(l.followUps.length + 1, req.user!.userId, f);
  return changeLead(req, l, { nextFollowUpAt: earliest([...l.followUps, row]) }, "Follow-up planned", f.note, { followUps: row });
}
export async function finishFollowUp(req: Request, l: SalesLeadDoc, followUpId: string, outcome: string, next: { dueAt: string; note: string } | null) {
  mustBeOpen(l);
  const by = req.user!.userId;
  const found = l.followUps.find((f) => f.followUpId === followUpId);
  if (!found) throw notFound("Follow-up not found");
  if (found.status !== "open") throw conflict("This follow-up is already closed");
  const rows: SalesLeadDoc["followUps"] = l.followUps.map((f) => (f.followUpId === followUpId ? { ...f, status: "done" as const, outcome, doneAt: new Date(), doneBy: by } : f)) as never;
  if (next) (rows as unknown[]).push(followUpRow(rows.length + 1, by, next));
  return changeLead(req, l, { followUps: rows, nextFollowUpAt: earliest(rows) }, "Follow-up done", outcome);
}

export async function recordConsent(req: Request, l: SalesLeadDoc, input: SalesConsentInput) {
  if (l.kind !== "vendor") throw conflict("Consent is recorded for media owners");
  if (input.status === "withdrawn" && !consentNow(l)) throw conflict("There is no consent to withdraw");
  if (input.status === "given" && consentNow(l)) throw conflict("Consent is already recorded");
  const row = { ...input, version: VENDOR_CONSENT.version, text: VENDOR_CONSENT.text, by: req.user!.userId, at: new Date() };
  const after = await changeLead(req, l, {}, input.status === "given" ? `Consent given by ${input.name}` : `Consent withdrawn by ${input.name}`, input.note, { consents: row });
  await audit(req, { action: `crm.consent_${input.status}`, entity: "sales_lead", entityId: l._id, after: { name: input.name, method: input.method, version: row.version } });
  return after;
}

/* ---------- Appointments and visits ---------- */
export async function bookAppointment(req: Request, l: SalesLeadDoc, input: AppointmentInput) {
  mustBeOpen(l);
  const at = new Date(input.at);
  if (at.getTime() < Date.now()) throw badRequest("Choose a time in the future", { fieldErrors: { at: ["Choose a time in the future"] } });
  const assigneeId = input.assigneeId ?? l.ownerId;
  if (assigneeId !== l.ownerId && !can(req.user!.role, "crm.assign")) throw forbidden("Only a manager can give an appointment to someone else");
  if (assigneeId !== l.ownerId) await checkOwner(req, assigneeId, l.cityId);
  const _id = await nextId("APT");
  const a = await Appointment.create({ _id, salesLeadId: l._id, cityId: l.cityId, assigneeId, at, place: input.place, purpose: input.purpose, createdBy: req.user!.userId });
  await changeLead(req, l, {}, `Appointment ${_id} on ${at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}`, input.purpose);
  await audit(req, { action: "crm.appointment_create", entity: "appointment", entityId: _id, after: { salesLeadId: l._id, at: input.at, assigneeId } });
  return a.toObject() as AppointmentDoc;
}

export async function loadAppointment(req: Request, id: string, toWork = false) {
  const a = await Appointment.findById(id).lean<AppointmentDoc>();
  const l = a ? await SalesLead.findById(a.salesLeadId).lean<SalesLeadDoc>() : null;
  const u = req.user!;
  if (!a || !l || !(canSeeSalesLead(l, u, await teamBelow(u.userId)) || (a.assigneeId === u.userId && (!u.cityIds || u.cityIds.includes(a.cityId))))) throw notFound("Appointment not found");
  if (toWork && a.assigneeId !== u.userId && !canWorkSalesLead(l, u)) throw forbidden("Only the person it belongs to, or their manager, can change it");
  return { a, l };
}
const line = (l: SalesLeadDoc, by: string, what: string, note: string | null) => SalesLead.updateOne({ _id: l._id }, { $push: { history: { at: new Date(), by, what, note } } });

export async function moveAppointment(req: Request, a: AppointmentDoc, l: SalesLeadDoc, at: string, reason: string) {
  if (a.status !== "scheduled") throw new AppError(409, "INVALID_TRANSITION", `This appointment is ${a.status}`);
  if (new Date(at).getTime() < Date.now()) throw badRequest("Choose a time in the future", { fieldErrors: { at: ["Choose a time in the future"] } });
  const by = req.user!.userId;
  const fresh = await withTransaction(async (session) => {
    const _id = await nextId("APT", session);
    const done = await Appointment.updateOne({ _id: a._id, status: "scheduled" }, { $set: { status: "rescheduled", rescheduledTo: _id, reason } }, { session });
    if (!done.modifiedCount) throw conflict("This appointment was changed by someone else. Open it again.");
    const [n] = await Appointment.create([{ _id, salesLeadId: a.salesLeadId, cityId: a.cityId, assigneeId: a.assigneeId, at: new Date(at), place: a.place, purpose: a.purpose, createdBy: by }], { session });
    await audit(req, { action: "crm.appointment_move", entity: "appointment", entityId: a._id, before: { at: a.at }, after: { at, rescheduledTo: _id }, reason }, session);
    return n!.toObject() as AppointmentDoc;
  });
  await line(l, by, `Appointment ${a._id} moved to ${fresh._id}`, reason);
  return fresh;
}
export async function cancelAppointment(req: Request, a: AppointmentDoc, l: SalesLeadDoc, reason: string) {
  const done = await Appointment.updateOne({ _id: a._id, status: "scheduled" }, { $set: { status: "cancelled", reason } });
  if (!done.modifiedCount) throw new AppError(409, "INVALID_TRANSITION", `This appointment is ${a.status}`);
  await audit(req, { action: "crm.appointment_cancel", entity: "appointment", entityId: a._id, before: { status: "scheduled" }, after: { status: "cancelled" }, reason });
  await line(l, req.user!.userId, `Appointment ${a._id} cancelled`, reason);
}

/** The result of a meeting (UAT-VO-04). Without an appointment it is recorded as a walk-in visit. The server's clock counts. */
export async function recordVisit(req: Request, cfg: Config, l: SalesLeadDoc, a: AppointmentDoc | null, input: VisitInput, files: Express.Multer.File[]) {
  if (a && a.status !== "scheduled") throw new AppError(409, "INVALID_TRANSITION", `This appointment is ${a.status}`);
  if (!a) mustBeOpen(l);
  if ((input.lat === undefined) !== (input.lng === undefined)) throw badRequest("Location is incomplete", { fieldErrors: { lat: ["Location is incomplete"] } });
  if (files.length > MAX_VISIT_PHOTOS) throw badRequest(`Add up to ${MAX_VISIT_PHOTOS} photos`, { fieldErrors: { photos: [`Add up to ${MAX_VISIT_PHOTOS} photos`] } });
  const by = req.user!.userId;
  const at = new Date();
  const photos: string[] = [];
  for (const f of files) photos.push((await saveUpload(cfg, f.buffer, { kind: "visit_photo", allowed: PHOTO_MIME, maxBytes: MAX_VISIT_PHOTO_BYTES, encryptAtRest: true, ownerUserId: by, originalName: f.originalname }))._id);
  const visit = { outcome: input.outcome, metWith: input.metWith, notes: input.notes, lat: input.lat ?? null, lng: input.lng ?? null, accuracyM: input.accuracyM ?? null, photos, at, by };
  let id = a?._id;
  if (a) {
    const done = await Appointment.updateOne({ _id: a._id, status: "scheduled" }, { $set: { status: "completed", visit } });
    if (!done.modifiedCount) throw conflict("This appointment was changed by someone else. Open it again.");
  } else {
    id = await nextId("APT");
    await Appointment.create({ _id: id, salesLeadId: l._id, cityId: l.cityId, assigneeId: by, at, purpose: input.purpose || "Visit", status: "completed", walkIn: true, visit, createdBy: by });
  }
  await audit(req, { action: "crm.visit", entity: "appointment", entityId: id!, after: { salesLeadId: l._id, outcome: input.outcome, located: input.lat !== undefined, photos: photos.length } });
  await line(l, by, `Visit ${id}: ${VISIT_OUTCOME_LABEL[input.outcome]}`, input.notes);
}

/* ---------- Winning the lead ---------- */
/**
 * Lead → vendor registration (acceptance 4, UAT-VO-01, UAT-CN-02). The vendor is only Registered: KYC, approval and live
 * sites are separate steps. Nobody types a password for them; they set it, and accept the policies, from their own link.
 */
export async function registerVendorFromLead(req: Request, cfg: Config, l: SalesLeadDoc, input: RegisterVendorFromLeadInput) {
  if (l.kind !== "vendor") throw conflict("Only a media owner lead can become a vendor");
  mustBeOpen(l);
  if (!consentNow(l)) throw new AppError(409, "CONSENT_REQUIRED", "Record the owner's consent first");
  const taken = await User.findOne({ $or: [{ email: input.email }, { mobile: input.mobile }] }).select("email").lean();
  if (taken) throw new AppError(409, "CONFLICT", taken.email === input.email ? "This email already has an account" : "This mobile number already has an account", { fieldErrors: { [taken.email === input.email ? "email" : "mobile"]: ["Already has an account"] } });
  const city = await CityRollout.findById(l.cityId).select("city").lean();
  const inviteToken = newToken();
  const passwordHash = await hashPassword(cfg, newToken());
  const by = req.user!.userId;
  const at = new Date();
  const out = await withTransaction(async (session) => {
    const userId = await nextId("USR", session);
    const vendorId = await nextId("VND", session);
    await User.create([{
      _id: userId, email: input.email, mobile: input.mobile, fullName: input.fullName, passwordHash, role: "vendor", vendorRole: "owner", status: "active", orgId: vendorId, referralCode: await newReferralCode(session), createdBy: by,
      passwordResetTokenHash: hashToken(inviteToken), passwordResetExpiresAt: new Date(Date.now() + 7 * 86_400_000),
    }], { session });
    await Vendor.create([{ _id: vendorId, userId, legalName: input.legalName, city: city!.city, cityId: l.cityId, categories: input.categories, kycStatus: "pending" }], { session });
    await VendorUser.create([{ _id: await nextId("VNU", session), vendorId, userId, role: "owner", status: "active" }], { session });
    const done = await SalesLead.findOneAndUpdate(
      { _id: l._id, status: "open" },
      { $set: { status: "converted", converted: { type: "vendor", id: vendorId, by, at }, closedAt: at, nextFollowUpAt: null }, $push: { history: { at, by, what: `Registered as vendor ${vendorId}`, note: null } } },
      { session },
    ).lean();
    if (!done) throw conflict("This lead was changed by someone else. Open it again.");
    await audit(req, { action: "vendor.register", entity: "vendor", entityId: vendorId, after: { kycStatus: "pending", legalName: input.legalName, categories: input.categories, salesLeadId: l._id, assistedBy: by } }, session);
    await audit(req, { action: "crm.converted", entity: "sales_lead", entityId: l._id, before: { status: "open" }, after: { status: "converted", vendorId } }, session);
    return { userId, vendorId };
  });
  return { vendorId: out.vendorId, ...(await sendInvite(cfg, "vendor.invited", { userId: out.userId, email: input.email }, inviteToken, { legalName: input.legalName, fullName: input.fullName })) };
}

/** A fresh set-password link while the vendor has never signed in. */
export async function inviteVendorAgain(req: Request, cfg: Config, l: SalesLeadDoc) {
  const v = l.converted?.type === "vendor" ? await Vendor.findById(l.converted.id).select("userId legalName").lean() : null;
  const u = v ? await User.findById(v.userId).select("email fullName lastLoginAt").lean() : null;
  if (!v || !u) throw conflict("This lead has no vendor account");
  if (u.lastLoginAt) throw conflict("The vendor has already signed in");
  const token = newToken();
  await User.updateOne({ _id: u._id }, { $set: { passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: new Date(Date.now() + 7 * 86_400_000) } });
  await audit(req, { action: "crm.vendor_invite", entity: "vendor", entityId: v._id });
  return sendInvite(cfg, "vendor.invited", { userId: u._id, email: u.email }, token, { legalName: v.legalName, fullName: u.fullName });
}

/** Advertiser lead → client inquiry (LD-) in the central inbox, where quoting starts. */
export async function inquiryFromLead(req: Request, l: SalesLeadDoc, input: InquiryFromLeadInput) {
  if (l.kind !== "advertiser") throw conflict("Only an advertiser lead can become an inquiry");
  mustBeOpen(l);
  if (toDay(input.from) < toDay(todayIST())) throw badRequest("Start date can't be in the past", { fieldErrors: { from: ["Start date can't be in the past"] } });
  if (input.inventoryIds.length && (await Inventory.countDocuments({ _id: { $in: input.inventoryIds }, status: "approved" })) !== new Set(input.inventoryIds).size) throw badRequest("Choose sites from the marketplace", { fieldErrors: { inventoryIds: ["Choose sites from the marketplace"] } });
  const city = await CityRollout.findById(l.cityId).select("city stateCode").lean();
  const by = req.user!.userId;
  const at = new Date();
  const client = await User.findOne({ role: "client", $or: [{ mobile: l.mobile }, ...(l.email ? [{ email: l.email }] : [])] }).select("orgId").lean();
  const leadId = await withTransaction(async (session) => {
    const id = await nextId("LD", session);
    await Lead.create([{
      _id: id, source: "sales", clientId: client?.orgId ?? null, createdBy: by, inventoryIds: [...new Set(input.inventoryIds)], city: city!.city, stateCode: city!.stateCode, from: new Date(toDay(input.from)), to: new Date(toDay(input.to)), budget: input.budget,
      requirement: input.requirement, status: "new", contact: { name: l.contactName, email: l.email ?? undefined, mobile: l.mobile, company: l.businessName },
    }], { session });
    const done = await SalesLead.findOneAndUpdate(
      { _id: l._id, status: "open" },
      { $set: { status: "converted", converted: { type: "inquiry", id, by, at }, closedAt: at, nextFollowUpAt: null }, $push: { history: { at, by, what: `Client inquiry ${id}`, note: input.requirement } } },
      { session },
    ).lean();
    if (!done) throw conflict("This lead was changed by someone else. Open it again.");
    await audit(req, { action: "lead.create", entity: "lead", entityId: id, after: { source: "sales", salesLeadId: l._id, clientId: client?.orgId ?? null } }, session);
    await audit(req, { action: "crm.converted", entity: "sales_lead", entityId: l._id, before: { status: "open" }, after: { status: "converted", leadId: id } }, session);
    return id;
  });
  const admins = await User.find({ role: "admin", status: "active" }).select("_id email mobile").lean();
  await notify("lead.created", admins.map((a) => ({ userId: a._id, email: a.email, mobile: a.mobile })), { leadId, requirement: input.requirement });
  return leadId;
}

/* ---------- Conversion report ---------- */
export async function salesReport(u: SessionUser, s: CityScope, q: { from: string; to: string; kind?: SalesLeadKind | undefined }): Promise<SalesReport> {
  const scope = salesScope(u, s, []);
  const period = { $gte: istDay(q.from).$gte, $lt: istDay(q.to).$lt };
  const rows = await SalesLead.find(allOf(scope, { createdAt: period }, q.kind ? { kind: q.kind } : {})).select("kind status stage ownerId source cityId lostReason converted createdAt").lean<SalesLeadDoc[]>();
  const [names, cities, visits] = await Promise.all([
    userNames(rows.map((l) => l.ownerId)), cityNames(rows.map((l) => l.cityId)),
    Appointment.countDocuments(allOf(s.own ? { cityId: { $in: s.own } } : {}, s.asked ? { cityId: s.asked } : {}, { "visit.at": period })),
  ]);
  const sum = (key: string, label: string, list: SalesLeadDoc[]): SalesReportRow => {
    const n = (x: string) => list.filter((l) => l.status === x).length;
    return { key, label, added: list.length, open: n("open"), converted: n("converted"), lost: n("lost"), conversionPct: conversionPct(n("converted"), n("lost")) };
  };
  const group = (of: (l: SalesLeadDoc) => string, label: (k: string) => string) =>
    [...new Set(rows.map(of))].map((k) => sum(k, label(k), rows.filter((l) => of(l) === k))).sort((a, b) => b.added - a.added || a.label.localeCompare(b.label));
  const tally = (list: string[]) => [...new Set(list)].map((x) => ({ x, count: list.filter((y) => y === x).length })).sort((a, b) => b.count - a.count);
  const days = rows.filter((l) => l.converted).map((l) => (l.converted!.at.getTime() - l.createdAt.getTime()) / 86_400_000);
  return {
    from: q.from, to: q.to, total: sum("total", "Total", rows),
    byOwner: group((l) => l.ownerId, (k) => names.get(k) ?? k), bySource: group((l) => l.source, (k) => k), byCity: group((l) => l.cityId, (k) => cities.get(k) ?? k),
    byStage: tally(rows.filter((l) => l.status === "open").map((l) => l.stage)).map(({ x, count }) => ({ stage: x, count })),
    lostReasons: tally(rows.filter((l) => l.status === "lost").map((l) => l.lostReason ?? "")).map(({ x, count }) => ({ reason: x, count })).slice(0, 20),
    visits, averageDaysToConvert: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
  };
}
