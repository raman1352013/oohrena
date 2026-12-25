import type { Request } from "express";
import {
  ALL_CLEAR_CHECKS, ALL_CLEAR_DEADLINE_OPEN, MAX_PROOF_BYTES, PROOF_MIME,
  canMoveAllClear, clampAllClearWindow, dayMs, dayText, fromDay, isStaffRole, toDay, todayIST,
  type AllClearCheck, type AllClearDeadlineInput, type AllClearDeadlineKind, type AllClearDecisionInput, type AllClearStatus,
  type AllClearSubmitInput, type AllClearView,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { signFileUrl } from "../lib/signed-url.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { AllClear } from "../models/all-clear.js";
import { Issue } from "../models/execution.js";
import { User } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { allClearVendorFor } from "../routes/partner-network.js";
import { assertNeverUsed } from "./evidence.js";
import { gpsFor } from "./installation-proof.js";
import { notify, type Recipient } from "./notifications.js";
import { getSetting } from "./settings.js";
import { allOf, byBooking, cityScopeOf, staffForListing } from "./city-scope.js";
import { assertNotOwn } from "./own-work.js";

type Upload = Express.Multer.File;
const findLean = (id: string) => AllClear.findById(id).lean();
type Lean = NonNullable<Awaited<ReturnType<typeof findLean>>>;

const OPEN: AllClearStatus[] = ["due", "overdue", "escalated", "rejected"];

async function vendorRecipients(vendorId: string | null): Promise<Recipient[]> {
  if (!vendorId) return [];
  const users = await User.find({ orgId: vendorId, status: "active" }).select("_id email mobile").lean();
  return users.map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile }));
}
const opsRecipients = (inventoryId: string): Promise<Recipient[]> => staffForListing(["admin", "ops"], inventoryId);
const ctx = (a: { _id: string; campaignId: string; inventoryId: string; dueDate: Date }) => ({
  allClearId: a._id, campaignId: a.campaignId, inventoryId: a.inventoryId, dueDate: fromDay(a.dueDate.getTime()),
});

/**
 * Called after Admin approves a site's Layer 1 set. One task per campaign × site; a repeat call returns the existing one.
 * Founder D-07: due `proof.layer2.window_days` (10) calendar days after installation — day 0 is the day the approved
 * installation proof was uploaded (server time). A set approved after that date still starts due today, never overdue.
 */
export async function createAllClearTask(
  req: Request | null,
  p: { campaignId: string; bookingId: string; workOrderId: string; inventoryId: string; submissionId: string; installedAt: Date | null },
) {
  const existing = await AllClear.findOne({ campaignId: p.campaignId, inventoryId: p.inventoryId }).lean();
  if (existing) return existing;
  const windowDays = clampAllClearWindow(await getSetting("proof.layer2.window_days"));
  const today = toDay(todayIST());
  const installedOn = p.installedAt ? toDay(todayIST(p.installedAt.getTime())) : today;
  const dueDate = new Date(Math.max(installedOn + windowDays * dayMs, today));
  const responsibleVendorId = await allClearVendorFor(p.inventoryId);
  const id = await nextId("ALC");
  try {
    await AllClear.create({
      _id: id, campaignId: p.campaignId, bookingId: p.bookingId, workOrderId: p.workOrderId, inventoryId: p.inventoryId,
      installationSubmissionId: p.submissionId, responsibleVendorId, windowDays, installedOn: new Date(installedOn), dueDate, status: "due",
      createdBy: req?.user?.userId ?? "SYSTEM",
    });
  } catch (e) {
    // Two approvals racing: the unique index keeps one task.
    if ((e as { code?: number }).code === 11000) return (await AllClear.findOne({ campaignId: p.campaignId, inventoryId: p.inventoryId }).lean())!;
    throw e;
  }
  const doc = (await AllClear.findById(id).lean())!;
  await audit(req, {
    action: "allclear.create", entity: "all_clear", entityId: id,
    after: { campaignId: p.campaignId, inventoryId: p.inventoryId, workOrderId: p.workOrderId, installationSubmissionId: p.submissionId, responsibleVendorId, windowDays, installedOn: fromDay(installedOn), dueDate: fromDay(dueDate.getTime()) },
    ...(req ? {} : { userId: null, role: "system" }),
  });
  const to = responsibleVendorId ? await vendorRecipients(responsibleVendorId) : await opsRecipients(p.inventoryId);
  if (to.length) await notify("allclear.requested", to, ctx(doc));
  return doc;
}

/** A vendor sees only tasks where it is the responsible party today; anyone else gets 404. */
async function loadForCaller(req: Request, id: string) {
  const doc = await AllClear.findById(id);
  if (!doc) throw notFound("All Clear not found");
  const u = req.user!;
  if (isStaffRole(u.role)) return doc;
  if (u.role !== "vendor" || !u.orgId) throw notFound("All Clear not found");
  const current = await allClearVendorFor(doc.inventoryId);
  if (current !== u.orgId) throw notFound("All Clear not found");
  return doc;
}

export async function submitAllClear(cfg: Config, req: Request, id: string, photos: Upload[], input: AllClearSubmitInput) {
  const u = req.user!;
  const staff = isStaffRole(u.role);
  if (staff && !input.onBehalfReason) throw badRequest("Give the reason you are recording this for the owner", { fieldErrors: { onBehalfReason: ["Required"] } });
  if (!staff && input.onBehalfReason) throw badRequest("Unexpected field", { fieldErrors: { onBehalfReason: ["Not allowed"] } });
  if (u.role === "vendor" && !["owner", "manager"].includes(u.vendorRole ?? "owner")) throw forbidden("Only the owner or a manager can give the All Clear");

  const doc = await loadForCaller(req, id);
  const from = doc.status as AllClearStatus;
  if (from === "submitted") throw new AppError(409, "INVALID_TRANSITION", "This All Clear is waiting for review");
  if (!canMoveAllClear(from, "submitted")) throw new AppError(409, "INVALID_TRANSITION", `All Clear is already ${from}`);
  if (!photos.length) throw badRequest("Add at least one fresh site photo", { fieldErrors: { photos: ["Add a photo taken today at the site"] } });

  const hashes = await assertNeverUsed(req, { action: "allclear.duplicate_rejected", entity: "all_clear", entityId: doc._id }, photos.map((p) => p.buffer));
  const gps = await gpsFor(doc.inventoryId, input);
  const vendorId = u.role === "vendor" ? u.orgId! : null;
  const stored: { fileId: string; mime: string; sha256: string }[] = [];
  for (const [i, p] of photos.entries()) {
    const s = await saveUpload(cfg, p.buffer, { kind: "proof", allowed: PROOF_MIME, maxBytes: MAX_PROOF_BYTES, encryptAtRest: false, ownerUserId: u.userId, vendorId: vendorId ?? doc.responsibleVendorId ?? undefined, originalName: p.originalname });
    stored.push({ fileId: String(s._id), mime: s.mime, sha256: hashes[i]! });
  }

  const late = from === "overdue" || from === "escalated" || (from === "rejected" && doc.dueDate.getTime() < toDay(todayIST()));
  const checks = Object.fromEntries(ALL_CLEAR_CHECKS.map((k) => [k, input[k]])) as Record<(typeof ALL_CLEAR_CHECKS)[number], boolean>;
  const submission = {
    at: new Date(), by: u.userId, byVendorId: vendorId, basis: staff ? "admin_on_behalf" : "responsible_vendor",
    onBehalfReason: input.onBehalfReason ?? null, declarantName: input.declarantName, checks, remarks: input.remarks ?? null, late,
    capturedAt: input.capturedAt ? new Date(input.capturedAt) : null, lat: gps.lat, lng: gps.lng, accuracyM: gps.accuracyM,
    gpsSource: gps.gpsSource, distanceM: gps.distanceM, flags: gps.flags.map((f) => ({ code: f.code, detail: f.detail })), photos: stored,
  };
  const set: Record<string, unknown> = { status: "submitted", decidedBy: null, decidedAt: null, decisionReason: null };
  if (late) set.wasLate = true;
  if (vendorId && doc.responsibleVendorId !== vendorId) set.responsibleVendorId = vendorId;
  await withTransaction(async (session) => {
    const r = await AllClear.updateOne({ _id: doc._id, status: from }, { $set: set, $push: { submissions: submission } }, { session });
    if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This All Clear changed meanwhile; refresh and try again");
    await audit(req, {
      action: from === "rejected" ? "allclear.resubmit" : "allclear.submit", entity: "all_clear", entityId: doc._id,
      before: { status: from }, after: { status: "submitted", basis: submission.basis, late, photos: stored.length, failedChecks: ALL_CLEAR_CHECKS.filter((k) => !checks[k]), gpsSource: gps.gpsSource, distanceM: gps.distanceM, flags: submission.flags.map((f) => f.code) },
      reason: input.onBehalfReason ?? null,
    }, session);
  });
  return allClearView(cfg, (await AllClear.findById(doc._id).lean())!, staff ? "staff" : "vendor");
}

/** Monitoring Manager (Admin/Ops) verifies or sends back. A failed checklist item or a GPS flag needs a reason to verify. */
export async function decideAllClear(cfg: Config, req: Request, id: string, input: AllClearDecisionInput) {
  const doc = await AllClear.findById(id).lean();
  if (!doc) throw notFound("All Clear not found");
  const to: AllClearStatus = input.decision === "verify" ? "verified" : "rejected";
  if (!canMoveAllClear(doc.status as AllClearStatus, to)) throw new AppError(409, "INVALID_TRANSITION", `Can't ${input.decision} an All Clear that is ${doc.status}`);
  const latest = doc.submissions[doc.submissions.length - 1]!;
  assertNotOwn(req, latest.by);
  const concerns = ALL_CLEAR_CHECKS.some((k) => !latest.checks?.[k]) || (latest.flags ?? []).length > 0;
  if (to === "verified" && concerns && !(input.reason && input.reason.length >= 5)) {
    throw badRequest("This report has a failed check or a GPS flag; give a reason to verify it", { fieldErrors: { reason: ["Required"] } });
  }
  // Live test 17 Dec (A14): an open exception on this site (damage, dispute, …) contradicts "no damage / no dispute".
  if (to === "verified") {
    const open = await Issue.find({
      campaignId: doc.campaignId, status: { $ne: "resolved" }, _id: { $ne: doc.issueId ?? "" },
      $or: [{ inventoryId: doc.inventoryId }, { inventoryId: null }],
    }).select("_id category").lean();
    if (open.length) {
      throw new AppError(409, "CONFLICT", `Resolve ${open.map((i) => `${i._id} (${String(i.category).replace(/_/g, " ")})`).join(", ")} on this site before verifying its All Clear, or send the All Clear back`);
    }
  }
  await withTransaction(async (session) => {
    const r = await AllClear.updateOne(
      { _id: doc._id, status: "submitted" },
      { $set: { status: to, decidedBy: req.user!.userId, decidedAt: new Date(), decisionReason: input.reason ?? null } },
      { session },
    );
    if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This All Clear changed meanwhile; refresh and try again");
    // The "missing proof" exception opened on escalation closes with the verification; the record stays.
    if (to === "verified" && doc.issueId) {
      await Issue.updateOne(
        { _id: doc.issueId, status: { $ne: "resolved" } },
        { $set: { status: "resolved", resolutionNote: `All Clear ${doc._id} verified`, resolvedAt: new Date(), resolvedBy: req.user!.userId } },
        { session },
      );
    }
    await audit(req, {
      action: to === "verified" ? "allclear.verify" : "allclear.reject", entity: "all_clear", entityId: doc._id,
      before: { status: doc.status }, after: { status: to, concerns, resolvedIssueId: to === "verified" ? (doc.issueId ?? null) : null },
      reason: input.reason ?? null,
    }, session);
  });
  if (to === "rejected") {
    const r = await vendorRecipients(doc.responsibleVendorId ?? null);
    if (r.length) await notify("allclear.rejected", r, { ...ctx(doc), reason: input.reason ?? "" });
  }
  return allClearView(cfg, (await AllClear.findById(doc._id).lean())!, "staff");
}

/**
 * D-07: Admin/Ops move the deadline later with a reason. Up to `proof.layer2.max_extensions` moves of at most
 * `proof.layer2.extension_max_days` days each are extensions; anything beyond is an Admin-only override (Ops: 403).
 * An overdue task comes back to due and its reminders start again. Every move is kept on the task and audited.
 */
export async function changeAllClearDeadline(cfg: Config, req: Request, id: string, input: AllClearDeadlineInput) {
  const doc = await AllClear.findById(id).lean();
  if (!doc) throw notFound("All Clear not found");
  const from = doc.status as AllClearStatus;
  if (!ALL_CLEAR_DEADLINE_OPEN.includes(from)) {
    throw new AppError(409, "INVALID_TRANSITION", `The deadline can't change once the All Clear is ${from === "submitted" ? "under review" : from}`);
  }
  const oldDue = doc.dueDate.getTime();
  const newDue = toDay(input.dueDate);
  if (newDue <= oldDue) throw badRequest("Pick a date after the current deadline", { fieldErrors: { dueDate: [`Must be after ${dayText(oldDue)}`] } });
  if (newDue < toDay(todayIST())) throw badRequest("Pick today or a later date", { fieldErrors: { dueDate: ["Can't be in the past"] } });
  const [maxExtensions, maxDays] = await Promise.all([getSetting("proof.layer2.max_extensions"), getSetting("proof.layer2.extension_max_days")]);
  const used = (doc.deadlineChanges ?? []).filter((c) => c.kind === "extension").length;
  const days = Math.round((newDue - oldDue) / dayMs);
  const kind: AllClearDeadlineKind = used < maxExtensions && days <= maxDays ? "extension" : "override";
  if (kind === "override" && req.user!.role !== "admin") {
    throw forbidden(`Only Admin can go beyond the extension limit (${maxExtensions} extension${maxExtensions === 1 ? "" : "s"} of up to ${maxDays} days)`);
  }
  const to: AllClearStatus = from === "overdue" ? "due" : from;
  if (to !== from && !canMoveAllClear(from, to)) throw new AppError(409, "INVALID_TRANSITION", `Cannot move from ${from} to ${to}`);
  const r = await AllClear.updateOne(
    { _id: id, status: from, dueDate: doc.dueDate },
    {
      $set: { dueDate: new Date(newDue), status: to, remindersSent: [], ...(from === "overdue" ? { overdueAt: null } : {}) },
      $push: { deadlineChanges: { at: new Date(), by: req.user!.userId, role: req.user!.role, kind, fromDue: doc.dueDate, toDue: new Date(newDue), reason: input.reason } },
    },
  );
  if (!r.modifiedCount) throw new AppError(409, "CONFLICT", "This All Clear changed meanwhile; refresh and try again");
  await audit(req, {
    action: kind === "extension" ? "allclear.extend" : "allclear.deadline_override", entity: "all_clear", entityId: id,
    before: { status: from, dueDate: fromDay(oldDue) },
    after: { status: to, dueDate: input.dueDate, days, kind, extensionsUsed: used + (kind === "extension" ? 1 : 0) },
    reason: input.reason,
  });
  const fresh = (await findLean(id))!;
  const vendorTo = await vendorRecipients(fresh.responsibleVendorId ?? null);
  if (vendorTo.length) await notify("allclear.extended", vendorTo, { ...ctx(fresh), reason: input.reason });
  const inv = await Inventory.findById(fresh.inventoryId).select("title").lean();
  return allClearView(cfg, fresh, "staff", (inv?.title as string) ?? null);
}

export async function listAllClears(cfg: Config, req: Request, q: { status?: AllClearStatus | undefined; campaignId?: string | undefined }) {
  const u = req.user!;
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.campaignId) filter.campaignId = q.campaignId;
  if (!isStaffRole(u.role)) {
    if (u.role !== "vendor" || !u.orgId) return [];
    filter.responsibleVendorId = u.orgId;
  }
  const rows = await AllClear.find(allOf(filter, await byBooking(cityScopeOf(req)))).sort({ dueDate: 1 }).limit(500).lean();
  const titles = new Map((await Inventory.find({ _id: { $in: rows.map((r) => r.inventoryId) } }).select("title").lean()).map((i) => [i._id, i.title as string]));
  return rows.map((r) => allClearView(cfg, r, isStaffRole(u.role) ? "staff" : "vendor", titles.get(r.inventoryId) ?? null));
}

export async function getAllClear(cfg: Config, req: Request, id: string) {
  const doc = await loadForCaller(req, id);
  const inv = await Inventory.findById(doc.inventoryId).select("title").lean();
  if (isStaffRole(req.user!.role)) {
    await audit(req, { action: "allclear.view", entity: "all_clear", entityId: doc._id });
  }
  return allClearView(cfg, (await findLean(doc._id))!, isStaffRole(req.user!.role) ? "staff" : "vendor", (inv?.title as string) ?? null);
}

export function allClearView(cfg: Config, d: Lean, audience: "staff" | "vendor", inventoryTitle: string | null = null): AllClearView {
  const s = d.submissions[d.submissions.length - 1];
  return {
    allClearId: d._id, campaignId: d.campaignId, bookingId: d.bookingId, workOrderId: d.workOrderId, inventoryId: d.inventoryId, inventoryTitle,
    installationSubmissionId: d.installationSubmissionId, responsibleVendorId: d.responsibleVendorId ?? null,
    windowDays: d.windowDays, installedOn: d.installedOn ? fromDay(d.installedOn.getTime()) : null, dueDate: fromDay(d.dueDate.getTime()),
    deadlineChanges: (d.deadlineChanges ?? []).map((c) => ({
      at: c.at.toISOString(), by: audience === "staff" ? c.by : null, kind: c.kind as AllClearDeadlineKind,
      fromDue: fromDay(c.fromDue.getTime()), toDue: fromDay(c.toDue.getTime()), reason: c.reason,
    })),
    status: d.status as AllClearStatus, wasLate: !!d.wasLate,
    remindersSent: (d.remindersSent ?? []).length, escalatedAt: d.escalatedAt ? d.escalatedAt.toISOString() : null,
    issueId: audience === "staff" ? (d.issueId ?? null) : null,
    latest: s ? {
      submittedAt: s.at.toISOString(), submittedBy: s.by, submittedByVendorId: s.byVendorId ?? null,
      basis: s.basis as "responsible_vendor" | "admin_on_behalf", onBehalfReason: s.onBehalfReason ?? null, declarantName: s.declarantName,
      checks: Object.fromEntries(ALL_CLEAR_CHECKS.map((k) => [k, !!s.checks?.[k]])) as Record<AllClearCheck, boolean>,
      remarks: s.remarks ?? null, late: s.late, gpsSource: s.gpsSource as "device" | "none", lat: s.lat ?? null, lng: s.lng ?? null, distanceM: s.distanceM ?? null,
      flags: (s.flags ?? []).map((f) => ({ code: f.code, detail: f.detail ?? null })),
      photos: (s.photos ?? []).map((p) => ({ fileId: p.fileId, mime: p.mime, url: signFileUrl(cfg, p.fileId) })),
    } : null,
    submissions: d.submissions.length,
    decidedBy: audience === "staff" ? (d.decidedBy ?? null) : null,
    decidedAt: d.decidedAt ? d.decidedAt.toISOString() : null,
    decisionReason: d.decisionReason ?? null,
  };
}

/**
 * Scheduled (hourly). Silence is never an All Clear: this only reminds, marks overdue and escalates.
 * 1) keeps the responsible party in step with asset ownership, 2) reminders N days before the due date,
 * 3) due/rejected past the due date → overdue, 4) overdue for `escalate_after_days` → escalated + "missing proof" exception.
 */
export async function runAllClearSla(now = Date.now()) {
  const today = toDay(todayIST(now));
  const [reminderDays, escalateAfter] = await Promise.all([getSetting("proof.layer2.reminder_days_before"), getSetting("proof.layer2.escalate_after_days")]);
  let processed = 0;

  for (const d of await AllClear.find({ status: { $in: OPEN } }).select("_id inventoryId responsibleVendorId").lean()) {
    const current = await allClearVendorFor(d.inventoryId);
    if (current !== (d.responsibleVendorId ?? null)) {
      await AllClear.updateOne({ _id: d._id, responsibleVendorId: d.responsibleVendorId ?? null }, { $set: { responsibleVendorId: current } });
      await audit(null, { action: "allclear.responsible_change", entity: "all_clear", entityId: d._id, before: { responsibleVendorId: d.responsibleVendorId ?? null }, after: { responsibleVendorId: current }, userId: null, role: "system" });
    }
  }

  for (const days of [...new Set(reminderDays)].filter((n) => Number.isInteger(n) && n > 0)) {
    const rows = await AllClear.find({ status: "due", dueDate: { $gte: new Date(today), $lte: new Date(today + days * dayMs) }, remindersSent: { $ne: days } }).lean();
    for (const d of rows) {
      const r = await AllClear.updateOne({ _id: d._id, status: "due", remindersSent: { $ne: days } }, { $push: { remindersSent: days } });
      if (!r.modifiedCount) continue;
      const to = d.responsibleVendorId ? await vendorRecipients(d.responsibleVendorId) : await opsRecipients(d.inventoryId);
      if (to.length) await notify("allclear.reminder", to, ctx(d));
      processed++;
    }
  }

  const late = await AllClear.find({ status: { $in: ["due", "rejected"] }, dueDate: { $lt: new Date(today) } }).lean();
  for (const d of late) {
    const r = await AllClear.updateOne({ _id: d._id, status: d.status }, { $set: { status: "overdue", overdueAt: new Date(now), wasLate: true } });
    if (!r.modifiedCount) continue;
    await audit(null, { action: "allclear.overdue", entity: "all_clear", entityId: d._id, before: { status: d.status }, after: { status: "overdue" }, userId: null, role: "system" });
    await notify("allclear.overdue", [...(await vendorRecipients(d.responsibleVendorId ?? null)), ...(await opsRecipients(d.inventoryId))], ctx(d));
    processed++;
  }

  const stale = await AllClear.find({ status: "overdue", overdueAt: { $lte: new Date(now - escalateAfter * dayMs) } }).lean();
  for (const d of stale) {
    const issueId = await withTransaction(async (session) => {
      const iid = await nextId("ISS", session);
      const r = await AllClear.updateOne({ _id: d._id, status: "overdue" }, { $set: { status: "escalated", escalatedAt: new Date(now), issueId: iid } }, { session });
      if (!r.modifiedCount) return null;
      await Issue.create([{
        _id: iid, campaignId: d.campaignId, bookingId: d.bookingId, workOrderId: d.workOrderId, raisedBy: "SYSTEM", raisedByRole: "system",
        category: "missing_proof", description: `All Clear ${d._id} for ${d.inventoryId} was due on ${fromDay(d.dueDate.getTime())} and is still missing.`,
        owner: null, dueDate: null, status: "open", inventoryId: d.inventoryId, mandatory: true,
      }], { session });
      await audit(null, { action: "allclear.escalate", entity: "all_clear", entityId: d._id, before: { status: "overdue" }, after: { status: "escalated", issueId: iid }, userId: null, role: "system" }, session);
      return iid;
    });
    if (!issueId) continue;
    await notify("allclear.escalated", [...(await opsRecipients(d.inventoryId)), ...(await vendorRecipients(d.responsibleVendorId ?? null))], { ...ctx(d), issueId });
    processed++;
  }
  return { processedCount: processed };
}
