import type { Request } from "express";
import {
  MAX_TICKET_FILES, TICKET_ACTIONS, TICKET_ACTION_RULES, TICKET_ASSIGNABLE, TICKET_FILE_MIME, TICKET_OPEN, TICKET_SOURCE_LABEL, TICKET_CATEGORY_LABEL, TICKET_STATUS_LABEL,
  can, isTicketPastSla, managersAbove, ticketDue, todayIST,
  type SessionUser, type TicketAction, type TicketActionInput, type TicketAssignInput, type TicketAssignees, type TicketCategory, type TicketCreateInput, type TicketDetail,
  type TicketHistoryType, type TicketItem, type TicketPriority, type TicketSlaReport, type TicketSlaRow, type TicketSource, type TicketStatus,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { cityNames, userNames } from "../lib/names.js";
import { saveUpload } from "../lib/storage.js";
import { recordCities, registerCityFinder } from "../middleware/city-guard.js";
import { VendorAgreement } from "../models/agreement.js";
import { Booking, Quote, WorkOrder } from "../models/booking.js";
import { Department, Employee } from "../models/employee.js";
import { Campaign } from "../models/execution.js";
import { ExternalBooking } from "../models/external-booking.js";
import { CreditNote, Invoice, Payment } from "../models/finance.js";
import { Client, User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { SupportTicket, TicketActivity, type SupportTicketDoc } from "../models/support.js";
import { allOf, coversCities, type CityScope } from "./city-scope.js";
import { activeStaff, managerMap } from "./employees.js";
import { notify, recipientsForUsers, type Recipient } from "./notifications.js";
import { getSetting } from "./settings.js";

const MAX_TICKET_FILE_BYTES = 10 * 1024 * 1024;
const present = (xs: (string | null | undefined)[]) => xs.filter((x): x is string => !!x);
const isStaffUser = (u: SessionUser) => u.role !== "vendor" && u.role !== "client" && u.role !== "growth_partner";

/* ---------- Who is on a ticket ---------- */
/** The departments a person works in: their own, and any they head. */
export async function departmentsOf(userId: string): Promise<string[]> {
  const [e, heads] = await Promise.all([
    Employee.findOne({ userId, status: { $ne: "exited" } }).select("departmentId").lean(),
    Department.find({ headId: userId, active: true }).select("_id").lean(),
  ]);
  return [...new Set([...(e ? [e.departmentId] : []), ...heads.map((d) => d._id)])];
}

type Parties = Pick<SupportTicketDoc, "raisedBy" | "assigneeId" | "escalatedTo" | "departmentId">;
const involved = (t: Parties, userId: string, depts: readonly string[]) =>
  t.raisedBy === userId || t.assigneeId === userId || t.escalatedTo.includes(userId) || (!!t.departmentId && depts.includes(t.departmentId));

/** A ticket without a city belongs to the people on it; anybody else limited to cities gets 404. */
registerCityFinder("TKT", async (id, user) => {
  const t = await SupportTicket.findById(id).select("cityId raisedBy assigneeId escalatedTo departmentId").lean<SupportTicketDoc>();
  if (!t) return null;
  if (t.cityId) return { cityIds: [t.cityId] };
  return { cityIds: involved(t, user.userId, await departmentsOf(user.userId)) ? (user.cityIds ?? []) : [], any: true };
});

/** Vendor owners and managers see all their company's tickets; other team members the ones they raised. */
const seesWholeOrg = (u: SessionUser) => u.role === "client" || (u.role === "vendor" && ["owner", "manager"].includes(u.vendorRole ?? "owner"));

export function canSeeTicket(t: SupportTicketDoc, u: SessionUser, depts: readonly string[]) {
  if (!isStaffUser(u)) return !!t.orgId && t.orgId === u.orgId && (seesWholeOrg(u) || t.raisedBy === u.userId);
  const own = u.cityIds ?? null;
  if (own && t.cityId && !own.includes(t.cityId)) return false;
  return involved(t, u.userId, depts) || (can(u.role, "support.read") && !(own && !t.cityId));
}
/** The same rule as a database filter. */
export function ticketScope(u: SessionUser, s: CityScope, depts: readonly string[]): Record<string, unknown> {
  if (!isStaffUser(u)) return allOf({ orgId: u.orgId ?? "—" }, seesWholeOrg(u) ? {} : { raisedBy: u.userId });
  const mine = { $or: [{ raisedBy: u.userId }, { assigneeId: u.userId }, { escalatedTo: u.userId }, ...(depts.length ? [{ departmentId: { $in: [...depts] } }] : [])] };
  const all = can(u.role, "support.read");
  const seen = !all ? mine : s.own ? { $or: [{ cityId: { $in: s.own } }, { cityId: null, ...mine }] } : {};
  return allOf(seen, s.own ? { $or: [{ cityId: { $in: s.own } }, { cityId: null }] } : {}, s.asked ? { cityId: s.asked } : {});
}

export async function loadTicket(req: Request, id: string) {
  const t = await SupportTicket.findById(id).lean<SupportTicketDoc>();
  const depts = isStaffUser(req.user!) ? await departmentsOf(req.user!.userId) : [];
  if (!t || !canSeeTicket(t, req.user!, depts)) throw notFound("Ticket not found");
  return { t, depts };
}

/**
 * Which side this person is on. The raiser is the vendor / advertiser company (or the employee for their own ticket);
 * staff are the support managers, the department, the assignee and whoever it was escalated to. Nobody handles a
 * ticket they raised themselves.
 */
export function partsIn(t: SupportTicketDoc, u: SessionUser, depts: readonly string[]) {
  const raiser = t.orgId ? !isStaffUser(u) && t.orgId === u.orgId : t.raisedBy === u.userId;
  const ownTicket = t.source === "staff" && t.raisedBy === u.userId;
  const handler = isStaffUser(u) && !ownTicket && (can(u.role, "support.manage") || t.assigneeId === u.userId || t.escalatedTo.includes(u.userId) || (!!t.departmentId && depts.includes(t.departmentId)));
  const headOfDepartment = !!t.departmentId && depts.includes(t.departmentId);
  return { raiser, staff: handler, canAssign: isStaffUser(u) && !ownTicket && (can(u.role, "support.manage") || headOfDepartment) };
}
export function actionsFor(t: SupportTicketDoc, u: SessionUser, depts: readonly string[]): TicketAction[] {
  const p = partsIn(t, u, depts);
  return TICKET_ACTIONS.filter((a) => {
    const rule = TICKET_ACTION_RULES[a];
    if (!rule.from.includes(t.status as TicketStatus)) return false;
    if (a === "escalate" && !t.departmentId && !t.assigneeId) return false;
    return rule.by === "staff" ? p.staff : rule.by === "raiser" ? p.raiser : p.staff || p.raiser;
  });
}

const addActivity = (
  ticketId: string,
  by: string | null,
  byStaff: boolean,
  type: TicketHistoryType,
  o: { from?: string | null; to?: string | null; toUser?: string | null; text?: string | null; internal?: boolean; files?: { fileId: string; name: string; mime: string }[] } = {},
) =>
  TicketActivity.create([
    { ticketId, by, byStaff, type, from: o.from ?? null, to: o.to ?? null, toUser: o.toUser ?? null, text: o.text || null, internal: !!o.internal, files: o.files ?? [] },
  ]);

/** Staff see everything on a ticket; the vendor, advertiser or employee who raised it sees no internal note and no staff names. */
export const staffViewOf = (t: SupportTicketDoc, u: SessionUser, depts: readonly string[]) => isStaffUser(u) && !partsIn(t, u, depts).raiser;

/* ---------- Views ---------- */
async function slaHours() {
  const [r, s] = await Promise.all([getSetting("support.first_response_h"), getSetting("support.resolve_h")]);
  return { responseH: Number(r), resolveH: Number(s) };
}
async function orgNames(ids: (string | null | undefined)[]) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  const [vendors, clients] = await Promise.all([
    Vendor.find({ _id: { $in: list.filter((x) => x.startsWith("VND-")) } }).select("legalName").lean(),
    Client.find({ _id: { $in: list.filter((x) => x.startsWith("CLT-")) } }).select("companyName userId").lean(),
  ]);
  const people = await userNames(clients.map((c) => c.userId));
  return new Map<string, string>([...vendors.map((v) => [v._id, v.legalName] as const), ...clients.map((c) => [c._id, c.companyName ?? people.get(c.userId) ?? c._id] as const)]);
}

export async function ticketViews(rows: SupportTicketDoc[], staff: boolean): Promise<TicketItem[]> {
  const [names, cities, orgs, depts, sla] = await Promise.all([
    userNames(rows.flatMap((t) => [t.raisedBy, t.assigneeId, t.escalatedTo.at(-1)])),
    cityNames(rows.map((t) => t.cityId)),
    orgNames(rows.map((t) => t.orgId)),
    Department.find({ _id: { $in: present(rows.map((t) => t.departmentId)) } }).select("name").lean(),
    slaHours(),
  ]);
  const deptName = new Map(depts.map((d) => [d._id, d.name]));
  const name = (id?: string | null) => (id ? (names.get(id) ?? null) : null);
  const iso = (d?: Date | null) => (d ? d.toISOString() : null);
  return rows.map((t) => {
    const due = ticketDue(t, sla.responseH, sla.resolveH);
    return {
      ticketId: t._id, subject: t.subject, category: t.category as TicketCategory, priority: t.priority as TicketPriority, status: t.status as TicketStatus, source: t.source as TicketSource,
      orgId: t.orgId ?? null, orgName: t.orgId ? (orgs.get(t.orgId) ?? t.orgId) : null,
      raisedBy: t.raisedBy, raisedByName: staff || !t.recordedForOrg ? name(t.raisedBy) : "OOHRENA",
      departmentId: t.departmentId ?? null, department: t.departmentId ? (deptName.get(t.departmentId) ?? null) : null,
      assigneeId: staff ? (t.assigneeId ?? null) : null, assigneeName: staff ? name(t.assigneeId) : null, escalatedToName: staff ? name(t.escalatedTo.at(-1)) : null,
      cityId: t.cityId ?? null, city: t.cityId ? (cities.get(t.cityId) ?? null) : null, relatedId: t.relatedId ?? null,
      createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(), firstResponseAt: iso(t.firstResponseAt), resolvedAt: iso(t.resolvedAt), closedAt: iso(t.closedAt),
      reopenCount: t.reopenCount, responseDueAt: due.responseDueAt.toISOString(), resolveDueAt: due.resolveDueAt.toISOString(),
      pastSla: isTicketPastSla(t, sla.responseH, sla.resolveH),
    };
  });
}

export async function ticketDetail(t: SupportTicketDoc, u: SessionUser, depts: readonly string[]): Promise<TicketDetail> {
  const staff = staffViewOf(t, u, depts);
  const [[item], rows] = await Promise.all([ticketViews([t], staff), TicketActivity.find({ ticketId: t._id }).sort({ at: 1, _id: 1 }).limit(2000).lean()]);
  const visible = staff ? rows : rows.filter((a) => !a.internal);
  const ids = visible.flatMap((a) => [a.by, a.to, a.from, a.toUser]);
  const [names, deptRows] = await Promise.all([
    userNames(present(ids).filter((x) => x.startsWith("USR-"))),
    Department.find({ _id: { $in: present(ids).filter((x) => x.startsWith("DPT-")) } }).select("name").lean(),
  ]);
  const dept = new Map(deptRows.map((d) => [d._id, d.name]));
  const person = (id: string | null | undefined) => (id ? (names.get(id) ?? id) : null);
  const department = (id: string | null | undefined) => (id ? (dept.get(id) ?? id) : null);
  const status = (v: string | null | undefined) => (v ? (TICKET_STATUS_LABEL[v as TicketStatus] ?? v) : null);
  /** Who wrote a row: staff names stay inside OOHRENA. */
  const author = (a: { by?: string | null; byStaff: boolean }) => (!a.by ? (staff ? "System" : "OOHRENA") : staff || !a.byStaff ? person(a.by) : "OOHRENA");
  const p = partsIn(t, u, depts);
  return {
    ...item!,
    description: t.description,
    resolution: t.resolution ?? null,
    history: visible.map((a) => ({
      at: a.at.toISOString(),
      by: staff ? (a.by ?? null) : null,
      byName: author(a),
      byStaff: a.byStaff,
      type: a.type as TicketHistoryType,
      from: a.type === "assigned" ? department(a.from) : a.type === "status" ? status(a.from) : null,
      to:
        a.type === "assigned"
          ? [department(a.to), staff ? person(a.toUser) : null].filter(Boolean).join(" · ") || null
          : a.type === "escalated"
            ? staff ? person(a.to) : null
            : a.type === "status" ? status(a.to) : null,
      text: a.text ?? null,
      internal: a.internal,
      files: a.files.map((f) => ({ fileId: f.fileId, name: f.name, mime: f.mime })),
    })),
    actions: actionsFor(t, u, depts),
    canAssign: p.canAssign && (TICKET_ASSIGNABLE as readonly string[]).includes(t.status),
    canMessage: (p.staff || p.raiser) && t.status !== "closed",
    canWriteInternal: p.staff && !p.raiser && t.status !== "closed",
  };
}

/* ---------- Raising a ticket ---------- */
type Owned = { vendor?: (id: string, org: string) => Promise<boolean>; client?: (id: string, org: string) => Promise<boolean> };
const byField = (m: { exists: (f: Record<string, unknown>) => Promise<unknown> }, field: "vendorId" | "clientId") => (id: string, org: string) =>
  m.exists({ _id: id, [field]: org }).then(Boolean);
/** Records a vendor or advertiser may point a ticket at: only their own (another company's ID is refused like a missing one). */
const OWNED: Record<string, Owned> = {
  INV: { vendor: byField(Inventory as never, "vendorId") },
  WO: { vendor: byField(WorkOrder as never, "vendorId") },
  SWO: { vendor: byField(ServiceWorkOrder as never, "vendorId") },
  XBK: { vendor: byField(ExternalBooking as never, "vendorId") },
  AGR: { vendor: byField(VendorAgreement as never, "vendorId") },
  BK: { vendor: (id, org) => WorkOrder.exists({ bookingId: id, vendorId: org }).then(Boolean), client: byField(Booking as never, "clientId") },
  PAY: { vendor: byField(Payment as never, "vendorId"), client: byField(Payment as never, "clientId") },
  LD: { client: byField(Lead as never, "clientId") },
  QT: { client: (id, org) => Quote.exists({ $or: [{ _id: id }, { quoteNo: id }], clientId: org }).then(Boolean) },
  CMP: { client: byField(Campaign as never, "clientId") },
  TXI: { client: byField(Invoice as never, "clientId") },
  CRN: { client: byField(CreditNote as never, "clientId") },
};
async function checkRelated(u: SessionUser, orgId: string | null, relatedId: string) {
  const fail = (m: string): never => {
    throw badRequest(m, { fieldErrors: { relatedId: [m] } });
  };
  const kind = relatedId.split("-")[0]!;
  if (!isStaffUser(u)) {
    const check = OWNED[kind]?.[u.role === "vendor" ? "vendor" : "client"];
    if (!check || !orgId || !(await check(relatedId, orgId))) fail("None of your records has this ID");
    return;
  }
  const found = await recordCities(relatedId, u);
  if (!found && !(await recordExists(relatedId))) fail("No record with this ID");
}
/** Staff may point at any record kind; the city guard already checked the ID against their cities. */
async function recordExists(id: string) {
  const kind = id.split("-")[0]!;
  const models: Record<string, { exists: (f: Record<string, unknown>) => Promise<unknown> }> = {
    INV: Inventory as never, WO: WorkOrder as never, SWO: ServiceWorkOrder as never, XBK: ExternalBooking as never, AGR: VendorAgreement as never, BK: Booking as never,
    PAY: Payment as never, LD: Lead as never, CMP: Campaign as never, TXI: Invoice as never, CRN: CreditNote as never,
  };
  if (kind === "QT") return !!(await Quote.exists({ $or: [{ _id: id }, { quoteNo: id }] }));
  return !!(await models[kind]?.exists({ _id: id }));
}

/** The city a ticket belongs to: the record it is about, else the vendor's home city, else the employee's one city. */
async function cityFor(u: SessionUser, orgId: string | null, relatedId: string | null): Promise<string | null> {
  if (relatedId) {
    const c = await recordCities(relatedId, { ...u, cityIds: null });
    if (c && c.cityIds.length === 1) return c.cityIds[0]!;
  }
  if (orgId?.startsWith("VND-")) return (await Vendor.findById(orgId).select("cityId").lean())?.cityId ?? null;
  if (isStaffUser(u) && u.cityIds?.length === 1) return u.cityIds[0]!;
  return null;
}

export async function createTicket(req: Request, input: TicketCreateInput) {
  const u = req.user!;
  const staff = isStaffUser(u);
  if (input.forOrgId && !staff) throw forbidden("Only OOHRENA staff can record a ticket for someone else");
  if (input.forOrgId && !can(u.role, "support.manage")) throw forbidden("Only support managers can record a ticket for a vendor or advertiser");
  let orgId: string | null = staff ? input.forOrgId : (u.orgId ?? null);
  if (!staff && !orgId) throw forbidden();
  if (input.forOrgId) {
    const exists = input.forOrgId.startsWith("VND-") ? await Vendor.exists({ _id: input.forOrgId }) : await Client.exists({ _id: input.forOrgId });
    if (!exists) throw badRequest("No vendor or client with this ID", { fieldErrors: { forOrgId: ["No vendor or client with this ID"] } });
  }
  if (input.relatedId) await checkRelated(u, orgId, input.relatedId);
  const source: TicketSource = orgId?.startsWith("VND-") ? "vendor" : orgId?.startsWith("CLT-") ? "client" : "staff";
  const cityId = await cityFor(u, orgId, input.relatedId);
  const _id = await nextId("TKT");
  await SupportTicket.create({
    _id, subject: input.subject, description: input.description, category: input.category, priority: input.priority, status: "open", source, orgId,
    raisedBy: u.userId, recordedForOrg: !!input.forOrgId, cityId, relatedId: input.relatedId,
  });
  await addActivity(_id, u.userId, staff, "created", { text: input.forOrgId ? `Recorded for ${TICKET_SOURCE_LABEL[source].toLowerCase()} ${input.forOrgId}` : null });
  await audit(req, { action: "support.ticket.create", entity: "support_ticket", entityId: _id, after: { source, orgId, category: input.category, priority: input.priority, relatedId: input.relatedId, cityId } });
  return _id;
}

/* ---------- Notifications ---------- */
const fmtWhen = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
/** The company side: the person who raised it, plus the vendor's owner / the client login. */
async function raiserRecipients(t: SupportTicketDoc): Promise<Recipient[]> {
  const ids = new Set<string>();
  if (!t.recordedForOrg) ids.add(t.raisedBy);
  if (t.orgId?.startsWith("VND-")) { const v = await Vendor.findById(t.orgId).select("userId").lean(); if (v) ids.add(v.userId); }
  if (t.orgId?.startsWith("CLT-")) { const c = await Client.findById(t.orgId).select("userId").lean(); if (c) ids.add(c.userId); }
  return recipientsForUsers([...ids]);
}
/** OOHRENA side: the assignee, else the department head, else the people it was escalated to. */
async function handlerRecipients(t: SupportTicketDoc): Promise<Recipient[]> {
  const head = t.departmentId ? (await Department.findById(t.departmentId).select("headId").lean())?.headId : null;
  const id = t.assigneeId ?? head ?? t.escalatedTo.at(-1) ?? null;
  return id && (await activeStaff(id)) ? recipientsForUsers([id]) : [];
}
async function tell(event: "support.assigned" | "support.escalated" | "support.reply" | "support.resolved" | "support.reopened", to: Recipient[], t: SupportTicketDoc, note = "") {
  if (!to.length) return;
  await notify(event, to, { ticketId: t._id, subject: t.subject, note: note || "—", at: fmtWhen(new Date()) });
}

/* ---------- Working on a ticket ---------- */
const lost = () => new AppError(409, "CONFLICT", "This ticket was changed by someone else. Open it again.");

export async function assignTicket(req: Request, t: SupportTicketDoc, depts: readonly string[], input: TicketAssignInput) {
  const u = req.user!;
  if (!partsIn(t, u, depts).canAssign) throw forbidden("Only support managers or the head of its department can assign this ticket");
  if (!(TICKET_ASSIGNABLE as readonly string[]).includes(t.status)) throw new AppError(409, "INVALID_TRANSITION", `A ticket that is ${TICKET_STATUS_LABEL[t.status as TicketStatus].toLowerCase()} can't be assigned`);
  const fail = (field: string, m: string): never => {
    throw badRequest(m, { fieldErrors: { [field]: [m] } });
  };
  const dept = await Department.findOne({ _id: input.departmentId, active: true }).lean();
  if (!dept) fail("departmentId", "Choose a department");
  if (input.assigneeId) {
    const a = await activeStaff(input.assigneeId);
    if (!a) fail("assigneeId", "Choose an active staff member");
    const member = dept!.headId === input.assigneeId || (await Employee.exists({ userId: input.assigneeId, departmentId: input.departmentId, status: { $ne: "exited" } }));
    if (!member) fail("assigneeId", `${a!.fullName} isn't in ${dept!.name}`);
    if (t.cityId && !coversCities(a!.cityIds, [t.cityId])) fail("assigneeId", `${a!.fullName} doesn't work in this ticket's city`);
    if (t.source === "staff" && t.raisedBy === input.assigneeId) fail("assigneeId", "The person who raised a ticket can't handle it");
  }
  if (input.departmentId === t.departmentId && (input.assigneeId ?? null) === (t.assigneeId ?? null)) fail("departmentId", "The ticket is already with them");
  const now = new Date();
  const after = await SupportTicket.findOneAndUpdate(
    { _id: t._id, status: t.status, departmentId: t.departmentId ?? null, assigneeId: t.assigneeId ?? null },
    { $set: { departmentId: input.departmentId, assigneeId: input.assigneeId, status: "assigned", firstResponseAt: t.firstResponseAt ?? now, escalationLevel: 0, escalatedTo: [], escalatedAt: null } },
    { returnDocument: "after" },
  ).lean<SupportTicketDoc>();
  if (!after) throw lost();
  await addActivity(t._id, u.userId, true, "assigned", { from: t.departmentId ?? null, to: input.departmentId, toUser: input.assigneeId, text: input.note ?? null });
  if (t.status !== "assigned") await addActivity(t._id, u.userId, true, "status", { from: t.status, to: "assigned" });
  await audit(req, {
    action: "support.ticket.assign", entity: "support_ticket", entityId: t._id,
    before: { departmentId: t.departmentId ?? null, assigneeId: t.assigneeId ?? null, status: t.status }, after: { departmentId: input.departmentId, assigneeId: input.assigneeId, status: "assigned" }, reason: input.note ?? null,
  });
  if (input.assigneeId !== u.userId) await tell("support.assigned", await handlerRecipients(after), after, input.note);
  return after;
}

/** The next active person above who hasn't been told yet: the department head, then the reporting line. */
async function nextUp(t: SupportTicketDoc, managerOf: ReadonlyMap<string, string | null>) {
  const told = new Set(t.escalatedTo);
  const head = t.departmentId ? ((await Department.findById(t.departmentId).select("headId").lean())?.headId ?? null) : null;
  const chain = [...(head && head !== t.assigneeId ? [head] : []), ...managersAbove(t.assigneeId ?? head ?? "", managerOf)];
  for (const m of chain) if (m && !told.has(m) && m !== t.assigneeId && !(t.source === "staff" && m === t.raisedBy) && (await activeStaff(m))) return m;
  return null;
}
export async function escalateTicket(req: Request | null, t: SupportTicketDoc, reason: string, managerOf?: ReadonlyMap<string, string | null>) {
  const to = await nextUp(t, managerOf ?? (await managerMap()));
  if (!to) return null;
  const done = await SupportTicket.findOneAndUpdate(
    { _id: t._id, status: t.status, escalationLevel: t.escalationLevel },
    { $set: { status: "escalated", escalatedAt: new Date() }, $inc: { escalationLevel: 1 }, $push: { escalatedTo: to } },
    { returnDocument: "after" },
  ).lean<SupportTicketDoc>();
  if (!done) return null;
  const by = req?.user?.userId ?? null;
  await addActivity(t._id, by, true, "escalated", { to, text: reason });
  if (t.status !== "escalated") await addActivity(t._id, by, true, "status", { from: t.status, to: "escalated" });
  await audit(req, { action: "support.ticket.escalate", entity: "support_ticket", entityId: t._id, before: { status: t.status }, after: { status: "escalated", to, level: done.escalationLevel }, reason });
  await tell("support.escalated", await recipientsForUsers([to]), done, reason);
  return done;
}

export async function actOnTicket(req: Request, t: SupportTicketDoc, depts: readonly string[], input: TicketActionInput) {
  const u = req.user!;
  const rule = TICKET_ACTION_RULES[input.action];
  const p = partsIn(t, u, depts);
  const allowed = rule.by === "staff" ? p.staff : rule.by === "raiser" ? p.raiser : p.staff || p.raiser;
  if (!allowed) {
    if (rule.by === "staff" && t.source === "staff" && t.raisedBy === u.userId) throw forbidden("You raised this ticket; somebody else handles it");
    throw forbidden(rule.by === "raiser" ? "Only the person who raised the ticket can confirm it" : "Only OOHRENA support can do this");
  }
  if (!rule.from.includes(t.status as TicketStatus)) throw new AppError(409, "INVALID_TRANSITION", `This ticket is ${TICKET_STATUS_LABEL[t.status as TicketStatus].toLowerCase()}`);
  if (input.action === "escalate") {
    if (!t.departmentId && !t.assigneeId) throw new AppError(409, "INVALID_TRANSITION", "Assign the ticket to a department first");
    const done = await escalateTicket(req, t, input.note!);
    if (!done) throw conflict("There is nobody above to escalate to. Set a department head or a reporting manager in Employees.");
    return done;
  }
  const now = new Date();
  const set: Record<string, unknown> = { status: rule.to };
  if (input.action === "resolve") Object.assign(set, { resolvedAt: now, resolvedBy: u.userId, resolution: input.note, firstResponseAt: t.firstResponseAt ?? now, escalationLevel: 0, escalatedTo: [], escalatedAt: null });
  if (input.action === "confirm" || input.action === "close") Object.assign(set, { closedAt: now, closedBy: u.userId });
  if (input.action === "reopen") Object.assign(set, { reopenedAt: now, resolvedAt: null, resolvedBy: null, closedAt: null, closedBy: null, escalationLevel: 0, escalatedTo: [], escalatedAt: null, responseAlertAt: null });
  const after = await SupportTicket.findOneAndUpdate(
    { _id: t._id, status: t.status },
    { $set: set, ...(input.action === "reopen" ? { $inc: { reopenCount: 1 } } : {}) },
    { returnDocument: "after" },
  ).lean<SupportTicketDoc>();
  if (!after) throw lost();
  const asStaff = isStaffUser(u) && !p.raiser;
  await addActivity(t._id, u.userId, asStaff, "status", { from: t.status, to: rule.to, text: input.note ?? (input.action === "confirm" ? "Confirmed fixed" : null) });
  await audit(req, { action: `support.ticket.${input.action}`, entity: "support_ticket", entityId: t._id, before: { status: t.status }, after: { status: rule.to }, reason: input.note ?? null });
  if (input.action === "resolve") await tell("support.resolved", await raiserRecipients(after), after, input.note);
  if (input.action === "reopen") await tell("support.reopened", asStaff ? await raiserRecipients(after) : await handlerRecipients(after), after, input.note);
  return after;
}

export async function addMessage(req: Request, cfg: Config, t: SupportTicketDoc, depts: readonly string[], text: string, internal: boolean, files: Express.Multer.File[]) {
  const u = req.user!;
  const p = partsIn(t, u, depts);
  if (!p.staff && !p.raiser) throw forbidden("Only the people on this ticket can write on it");
  if (t.status === "closed") throw new AppError(409, "INVALID_TRANSITION", "Reopen the ticket to write on it");
  if (internal && !p.staff) throw forbidden("Only OOHRENA support can write an internal note");
  if (files.length > MAX_TICKET_FILES) throw badRequest(`Attach up to ${MAX_TICKET_FILES} files`, { fieldErrors: { files: [`Attach up to ${MAX_TICKET_FILES} files`] } });
  const saved = [];
  for (const f of files) {
    const s = await saveUpload(cfg, f.buffer, { kind: "support_file", allowed: TICKET_FILE_MIME, maxBytes: MAX_TICKET_FILE_BYTES, encryptAtRest: true, ownerUserId: u.userId, originalName: f.originalname });
    saved.push({ fileId: s._id, name: f.originalname.slice(0, 200), mime: s.mime });
  }
  const asStaff = p.staff && !p.raiser;
  await addActivity(t._id, u.userId, asStaff, "message", { text, internal, files: saved });
  if (asStaff && !internal && !t.firstResponseAt) await SupportTicket.updateOne({ _id: t._id, firstResponseAt: null }, { $set: { firstResponseAt: new Date() } });
  else await SupportTicket.updateOne({ _id: t._id }, { $set: { updatedAt: new Date() } });
  await audit(req, { action: "support.ticket.message", entity: "support_ticket", entityId: t._id, after: { internal, files: saved.map((f) => f.fileId) } });
  if (!internal) await tell("support.reply", asStaff ? await raiserRecipients(t) : await handlerRecipients(t), t, text.slice(0, 300));
}

/** Files are opened only through their ticket, so whoever can see the ticket can see its (non-internal) files. */
export async function ticketFile(t: SupportTicketDoc, staffView: boolean, fileId: string) {
  const row = await TicketActivity.findOne({ ticketId: t._id, "files.fileId": fileId }).lean();
  if (!row || (row.internal && !staffView)) throw notFound("File not found");
  return row.files.find((f) => f.fileId === fileId)!;
}

/* ---------- People to assign to ---------- */
export async function assignees(s: CityScope): Promise<TicketAssignees> {
  const [depts, emps] = await Promise.all([Department.find({ active: true }).sort({ name: 1 }).lean(), Employee.find({ status: { $ne: "exited" } }).select("userId departmentId designation").lean()]);
  const users = await User.find({ _id: { $in: present([...emps.map((e) => e.userId), ...depts.map((d) => d.headId)]) }, status: "active" }).select("fullName cityIds role").lean();
  const byId = new Map(users.map((x) => [x._id, x]));
  const inCity = (id: string) => {
    const x = byId.get(id);
    return !!x && (!s.own || !x.cityIds?.length || x.cityIds.some((c) => s.own!.includes(c)));
  };
  return {
    departments: depts.map((d) => ({
      departmentId: d._id, name: d.name, headName: d.headId ? (byId.get(d.headId)?.fullName ?? null) : null,
      people: emps.filter((e) => e.departmentId === d._id && inCity(e.userId)).map((e) => ({ userId: e.userId, fullName: byId.get(e.userId)!.fullName, designation: e.designation })),
    })),
  };
}

/* ---------- SLA: the hourly job and the report ---------- */
/** Nobody took a new ticket up in time → the support managers are told once; past the resolution time → up the line. */
export async function runSupportSla(now = Date.now()) {
  const [responseH, resolveH, nextH] = await Promise.all([getSetting("support.first_response_h"), getSetting("support.resolve_h"), getSetting("support.escalate_next_level_h")]);
  const ago = (h: number) => new Date(now - Number(h) * 3600_000);
  let processedCount = 0;

  const unanswered = await SupportTicket.find({ status: { $in: ["open", "reopened"] }, departmentId: null, firstResponseAt: null, responseAlertAt: null, createdAt: { $lte: ago(responseH) } }).limit(500).lean<SupportTicketDoc[]>();
  if (unanswered.length) {
    const managers = await User.find({ role: { $in: ["admin", "ops", "city_manager"] }, status: "active" }).select("_id role cityIds").lean();
    for (const t of unanswered) {
      const done = await SupportTicket.updateOne({ _id: t._id, responseAlertAt: null }, { $set: { responseAlertAt: new Date(now) } });
      if (!done.modifiedCount) continue;
      const to = managers
        .filter((m) => {
          const cities = m.cityIds ?? [];
          if (m.role === "city_manager") return !!t.cityId && cities.includes(t.cityId);
          return !cities.length || (!!t.cityId && cities.includes(t.cityId));
        })
        .map((m) => m._id);
      await addActivity(t._id, null, true, "message", { text: `Nobody took this ticket up within ${responseH} hours`, internal: true });
      await tell("support.escalated", await recipientsForUsers(to), t, `Not taken up within ${responseH} hours`);
      processedCount++;
    }
  }

  const late = await SupportTicket.find({
    status: { $in: ["assigned", "escalated", "reopened"] }, departmentId: { $ne: null },
    $or: [{ reopenedAt: null, createdAt: { $lte: ago(resolveH) } }, { reopenedAt: { $ne: null, $lte: ago(resolveH) } }],
  }).sort({ createdAt: 1 }).limit(1000).lean<SupportTicketDoc[]>();
  const managerOf = late.length ? await managerMap() : new Map<string, string | null>();
  for (const t of late) {
    if (t.escalatedAt && t.escalatedAt > ago(nextH)) continue;
    if (await escalateTicket(null, t, `Not resolved within ${resolveH} hours`, managerOf)) processedCount++;
  }
  return { processedCount };
}

const hours = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 3600_000;
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
export async function slaReport(scope: Record<string, unknown>, from?: string, to?: string): Promise<TicketSlaReport> {
  const today = todayIST();
  const end = to ?? today;
  const start = from ?? new Date(Date.parse(`${end}T00:00:00+05:30`) - 29 * 86_400_000).toISOString().slice(0, 10);
  if (start > end) throw badRequest("The start date is after the end date", { fieldErrors: { from: ["The start date is after the end date"] } });
  const range = { $gte: new Date(`${start}T00:00:00+05:30`), $lt: new Date(Date.parse(`${end}T00:00:00+05:30`) + 86_400_000) };
  const [rows, sla] = await Promise.all([SupportTicket.find(allOf(scope, { createdAt: range })).limit(10_000).lean<SupportTicketDoc[]>(), slaHours()]);
  const depts = new Map((await Department.find({ _id: { $in: present(rows.map((t) => t.departmentId)) } }).select("name").lean()).map((d) => [d._id, d.name]));
  const row = (key: string, label: string, list: SupportTicketDoc[]): TicketSlaRow => {
    const done = list.filter((t) => !!t.resolvedAt);
    return {
      key, label, total: list.length,
      open: list.filter((t) => (TICKET_OPEN as readonly string[]).includes(t.status)).length,
      pastSla: list.filter((t) => isTicketPastSla(t, sla.responseH, sla.resolveH)).length,
      resolved: done.length,
      resolvedInTime: done.filter((t) => t.resolvedAt! <= ticketDue(t, sla.responseH, sla.resolveH).resolveDueAt).length,
      reopened: list.filter((t) => t.reopenCount > 0).length,
      avgResponseH: avg(list.filter((t) => !!t.firstResponseAt).map((t) => hours(t.createdAt, t.firstResponseAt!))),
      avgResolveH: avg(done.map((t) => hours(t.reopenedAt ?? t.createdAt, t.resolvedAt!))),
    };
  };
  const group = <K extends string>(keyOf: (t: SupportTicketDoc) => K, labelOf: (k: K) => string) => {
    const m = new Map<K, SupportTicketDoc[]>();
    for (const t of rows) m.set(keyOf(t), [...(m.get(keyOf(t)) ?? []), t]);
    return [...m.entries()].map(([k, list]) => row(k, labelOf(k), list)).sort((a, b) => b.total - a.total);
  };
  return {
    from: start, to: end, responseH: sla.responseH, resolveH: sla.resolveH,
    total: row("all", "All tickets", rows),
    byDepartment: group((t) => t.departmentId ?? "none", (k) => (k === "none" ? "Not assigned" : (depts.get(k) ?? k))),
    bySource: group((t) => t.source as TicketSource, (k) => TICKET_SOURCE_LABEL[k]),
    byCategory: group((t) => t.category as TicketCategory, (k) => TICKET_CATEGORY_LABEL[k]),
  };
}

/** Open and past-SLA counts for the command centre, inside the cities in scope. */
export async function ticketCounts(scope: Record<string, unknown>) {
  const sla = await slaHours();
  const open = await SupportTicket.find(allOf(scope, { status: { $in: [...TICKET_OPEN] } })).select("status createdAt firstResponseAt reopenedAt").limit(10_000).lean<SupportTicketDoc[]>();
  return { open: open.length, pastSla: open.filter((t) => isTicketPastSla(t, sla.responseH, sla.resolveH)).length };
}
