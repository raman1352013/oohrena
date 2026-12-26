import { Router } from "express";
import { z } from "zod";
import { can, CREATIVE_MIME, ISSUE_STATUSES, installationDecisionInput, installationProofInput, layer1StatusOf, MAX_CREATIVE_BYTES, MAX_PROOF_BYTES, PROOF_STATUSES, fromDay, issueCreateInput, issueUpdateInput, proofDecisionInput, proofMetaInput, workOrderStatusInput } from "@oohrena/shared";
import type { Config } from "../config.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { audit } from "../lib/audit.js";
import { userNames } from "../lib/names.js";
import { saveUpload } from "../lib/storage.js";
import { requireAuth, requirePermission, requireVendorRole } from "../middleware/auth.js";
import { fileUpload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Booking, WorkOrder } from "../models/booking.js";
import { Campaign, ExecutionUpdate, Issue, Proof, ProofSchedule } from "../models/execution.js";
import { Client, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { decideInstallationProof, submitInstallationProof } from "../services/installation-proof.js";
import { withIdempotency } from "../lib/idempotency.js";
import { changeWorkOrderStatus, decideProof, loadWorkOrderFor, overdueSlots, proofView, raiseIssue, updateIssue, uploadProof } from "../services/execution.js";
import { allOf, byBooking, cityScopeOf, recordScope } from "../services/city-scope.js";
import { cancelledAmong } from "../services/cancellation.js";

const creativeUpload = fileUpload({ fileSize: MAX_CREATIVE_BYTES, files: 1, fields: 5 });
const proofUpload = fileUpload({ fileSize: MAX_PROOF_BYTES, files: 1, fields: 20 });
/** Layer 1 set: up to 10 before + 10 after photos in one request. */
const installationUpload = fileUpload({ fileSize: MAX_PROOF_BYTES, files: 20, fields: 20 });

export const slotView = (s: { _id: unknown; type: string; dueDate: Date; inventoryId: string; status: string; latestProofId?: string | null; receivedProofId?: string | null; latestSubmissionId?: string | null; approvedSubmissionId?: string | null; workOrderId: string }) => ({
  scheduleId: String(s._id), workOrderId: s.workOrderId, inventoryId: s.inventoryId, type: s.type, dueDate: fromDay(s.dueDate.getTime()), status: s.status,
  latestProofId: s.latestProofId ?? null, receivedProofId: s.receivedProofId ?? null,
  ...(s.type === "before" ? { layer1Status: layer1StatusOf(s.status as never), latestSubmissionId: s.latestSubmissionId ?? null, approvedSubmissionId: s.approvedSubmissionId ?? null } : {}),
});
const issueView = (i: Record<string, unknown> & { _id: string; dueDate?: Date | null }) => ({ ...i, issueId: i._id, _id: undefined, dueDate: i.dueDate ? fromDay(i.dueDate.getTime()) : null });

/** Module 7: execution, proof of display, and the issue tracker. */
export function executionRoutes(cfg: Config) {
  const r = Router();

  /* ---------- Work order execution (assigned vendor or Admin) ---------- */
  r.post("/work-orders/:id/status", requirePermission("workorders.execute"), requireVendorRole("owner", "manager", "field"), validateBody(workOrderStatusInput), async (req, res) => {
    const { status, note } = req.body as z.infer<typeof workOrderStatusInput>;
    res.json({ data: await changeWorkOrderStatus(req, String(req.params.id), status, note) });
  });

  r.get("/work-orders/:id/execution", requirePermission("workorders.execute"), async (req, res) => {
    const w = await loadWorkOrderFor(req, String(req.params.id));
    if (req.user!.role === "vendor" && req.user!.vendorRole === "field" && w.assignedUserId !== req.user!.userId) {
      throw notFound("Work order not found");
    }
    const audience = req.user!.role === "admin" ? "admin" : "vendor";
    const [schedule, proofs, updates, issues] = await Promise.all([
      ProofSchedule.find({ workOrderId: w._id }).sort({ dueDate: 1 }).lean(),
      Proof.find({ workOrderId: w._id }).sort({ uploadedAt: -1 }).lean(),
      ExecutionUpdate.find({ workOrderId: w._id }).sort({ at: -1 }).lean(),
      Issue.find({ workOrderId: w._id }).sort({ createdAt: -1 }).lean(),
    ]);
    res.json({
      data: {
        workOrderId: w._id, campaignId: w.campaignId ?? null, status: w.status, previousStatus: w.previousStatus ?? null,
        schedule: schedule.map(slotView), proofs: proofs.map((p) => proofView(cfg, p as never, audience)),
        updates: updates.map(({ _id, ...u }) => u), issues: issues.map((i) => issueView(i as never)),
      },
    });
  });

  /** multipart: file=<jpg/png/webp/mp4 ≤25 MB>, inventoryId, scheduleId?, capturedAt?, lat?, lng?, accuracyM?, note? */
  r.post("/work-orders/:id/proofs", requirePermission("workorders.execute"), requireVendorRole("owner", "manager", "field"), proofUpload.single("file"), async (req, res) => {
    const meta = proofMetaInput.safeParse(req.body ?? {});
    if (!meta.success) throw badRequest("Please check the proof details", meta.error.flatten());
    const p = await uploadProof(cfg, req, String(req.params.id), req.file, meta.data);
    res.status(201).json({ data: proofView(cfg, p, req.user!.role === "admin" ? "admin" : "vendor") });
  });

  /**
   * P-8 Layer 1: multipart before[] and after[] photos (each up to 25 MB) + inventoryId, installerName, installerMobile?,
   * quantityInstalled?, capturedAt?, lat?, lng?, accuracyM?, note?. Missing after photos: 400; a reused file: 409.
   */
  r.post(
    "/work-orders/:id/installation-proof",
    requirePermission("workorders.execute"),
    requireVendorRole("owner", "manager", "field"),
    installationUpload.fields([{ name: "before", maxCount: 10 }, { name: "after", maxCount: 10 }]),
    async (req, res) => {
      const meta = installationProofInput.safeParse(req.body ?? {});
      if (!meta.success) throw badRequest("Please check the installation details", meta.error.flatten());
      const f = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
      await withIdempotency(req, res, 201, () => submitInstallationProof(cfg, req, String(req.params.id), { before: f.before ?? [], after: f.after ?? [] }, meta.data));
    },
  );

  /** Module 7: Admin attaches artwork to a work order; the assigned vendor downloads it via /files/:id. */
  r.post("/admin/work-orders/:id/creatives", requirePermission("workorders.manage"), creativeUpload.single("file"), async (req, res) => {
    const w = await WorkOrder.findById(String(req.params.id)).lean();
    if (!w) throw notFound("Work order not found");
    if (w.status === "cancelled" || w.status === "completed") throw badRequest(`This work order is ${w.status}`);
    if (!req.file) throw badRequest("Choose a file");
    const name = (req.file.originalname || "creative").slice(0, 200);
    const stored = await saveUpload(cfg, req.file.buffer, { kind: "creative", allowed: CREATIVE_MIME, maxBytes: MAX_CREATIVE_BYTES, encryptAtRest: false, ownerUserId: req.user!.userId, vendorId: w.vendorId, originalName: name });
    const creative = { fileId: String(stored._id), name, mime: stored.mime, size: stored.size, uploadedBy: req.user!.userId, uploadedAt: new Date() };
    await WorkOrder.updateOne({ _id: w._id }, { $push: { creatives: creative } });
    await audit(req, { action: "workorder.creative.add", entity: "work_order", entityId: w._id, after: { fileId: creative.fileId, name, mime: creative.mime } });
    res.status(201).json({ data: { fileId: creative.fileId, name, mime: creative.mime, size: creative.size, uploadedAt: creative.uploadedAt } });
  });

  /* ---------- Admin verification ---------- */
  /** Site names beside the IDs of the working lists: an ID alone doesn't say which hoarding it is. */
  const siteTitles = async (rows: { inventoryId: string }[]) =>
    new Map((await Inventory.find({ _id: { $in: [...new Set(rows.map((x) => x.inventoryId))] } }).select("title").lean()).map((i) => [i._id, i.title]));

  r.get("/admin/proofs", requirePermission("proofs.read"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(PROOF_STATUSES).default("uploaded"), bookingId: z.string().trim().optional() }), req);
    // Layer 1 photos are decided as a set in /admin/installation-proofs, never one by one.
    const filter: Record<string, unknown> = { status: q.status, submissionId: null };
    if (q.bookingId) filter.bookingId = q.bookingId;
    const items = await Proof.find(allOf(filter, await byBooking(cityScopeOf(req)))).sort({ uploadedAt: 1 }).limit(200).lean();
    const [titles, cancelled] = await Promise.all([siteTitles(items), cancelledAmong(items)]);
    res.json({ data: items.map((p) => ({ ...proofView(cfg, p as never, "admin"), title: titles.get(p.inventoryId) ?? null, bookingCancelled: cancelled.has(p.bookingId) })) });
  });

  r.post("/admin/proofs/:id/decision", requirePermission("proofs.decide"), validateBody(proofDecisionInput), async (req, res) => {
    const { decision, reason } = req.body as z.infer<typeof proofDecisionInput>;
    res.json({ data: await decideProof(req, String(req.params.id), decision, reason) });
  });

  /** Layer 1 queue: one row per before/after set with the given status (default: waiting for review). */
  r.get("/admin/installation-proofs", requirePermission("proofs.read"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(PROOF_STATUSES).default("uploaded") }), req);
    const items = await Proof.find(allOf({ submissionId: { $ne: null }, status: q.status }, await byBooking(cityScopeOf(req)))).sort({ uploadedAt: 1 }).limit(500).lean();
    const [titles, cancelled] = await Promise.all([siteTitles(items), cancelledAmong(items)]);
    const sets = new Map<string, typeof items>();
    for (const p of items) sets.set(p.submissionId!, [...(sets.get(p.submissionId!) ?? []), p]);
    res.json({
      data: [...sets.entries()].map(([submissionId, ps]) => {
        const f = ps[0]!;
        return {
          submissionId, workOrderId: f.workOrderId, bookingId: f.bookingId, bookingCancelled: cancelled.has(f.bookingId), campaignId: f.campaignId, inventoryId: f.inventoryId, title: titles.get(f.inventoryId) ?? null, vendorId: f.vendorId,
          installerName: f.installerName ?? null, installerMobile: f.installerMobile ?? null, quantityInstalled: f.quantityInstalled ?? null,
          uploadedAt: f.uploadedAt, status: f.status, flagged: ps.some((p) => (p.flags ?? []).length > 0),
          proofs: ps.map((p) => proofView(cfg, p as never, "admin")),
        };
      }),
    });
  });

  r.post("/admin/installation-proofs/:id/decision", requirePermission("proofs.decide"), validateBody(installationDecisionInput), async (req, res) => {
    const { decision, reason } = req.body as z.infer<typeof installationDecisionInput>;
    res.json({ data: await decideInstallationProof(req, String(req.params.id), decision, reason) });
  });

  r.get("/admin/proofs/overdue", requirePermission("proofs.read"), async (req, res) => {
    const slots = await overdueSlots(await byBooking(cityScopeOf(req)));
    const titles = await siteTitles(slots);
    res.json({ data: slots.map((s) => ({ ...slotView(s), title: titles.get(s.inventoryId) ?? null })) });
  });

  /* ---------- Client gallery: verified proof only, own bookings only ---------- */
  r.get("/bookings/:id/proofs", requireAuth, async (req, res) => {
    const b = await Booking.findById(String(req.params.id)).select("_id clientId").lean();
    const u = req.user!;
    const staff = can(u.role, "proofs.read");
    if (!b || !(staff || (u.role === "client" && b.clientId === u.orgId))) throw notFound("Booking not found");
    const filter: Record<string, unknown> = staff ? { bookingId: b._id } : { bookingId: b._id, status: "verified" };
    const items = await Proof.find(filter).sort({ uploadedAt: 1 }).lean();
    const campaign = await Campaign.findOne({ bookingId: b._id }).select("_id status").lean();
    res.json({ data: { bookingId: b._id, campaignId: campaign?._id ?? null, campaignStatus: campaign?.status ?? null, proofs: items.map((p) => proofView(cfg, p as never, staff ? "admin" : "client")) } });
  });

  /* ---------- Issues ---------- */
  r.post("/campaigns/:id/issues", requireAuth, validateBody(issueCreateInput), async (req, res) => {
    const i = await raiseIssue(req, String(req.params.id), req.body as z.infer<typeof issueCreateInput>);
    res.status(201).json({ data: issueView(i as never) });
  });

  r.get("/admin/issues", requirePermission("issues.read"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(ISSUE_STATUSES).optional() }), req);
    const items = await Issue.find(allOf(q.status ? { status: q.status } : { status: { $ne: "resolved" } }, await byBooking(cityScopeOf(req)))).sort({ createdAt: -1 }).limit(200).lean();
    const names = await userNames(items.map((i) => i.raisedBy));
    res.json({ data: items.map((i) => ({ ...issueView(i as never), raisedByName: names.get(i.raisedBy) ?? null })) });
  });

  r.patch("/admin/issues/:id", requirePermission("issues.manage"), validateBody(issueUpdateInput), async (req, res) => {
    res.json({ data: issueView((await updateIssue(req, String(req.params.id), req.body as z.infer<typeof issueUpdateInput>)) as never) });
  });

  /**
   * Module 3 campaign monitoring board: every active campaign with its work orders, proof counts
   * (verified / waiting for review / overdue) and open issues. `status=all` includes finished ones.
   */
  r.get("/admin/campaigns", requirePermission("campaigns.monitor"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(["active", "all"]).default("active") }), req);
    const campaigns = await Campaign.find(allOf(q.status === "active" ? { status: { $in: ["scheduled", "live"] } } : {}, recordScope(cityScopeOf(req))))
      .sort({ start: 1 })
      .limit(300)
      .lean();
    const ids = campaigns.map((c) => c._id);
    const bookingIds = campaigns.map((c) => c.bookingId);
    const [bookings, wos, proofs, overdue, issues, clients] = await Promise.all([
      Booking.find({ _id: { $in: bookingIds } }).select("_id leadId").lean(),
      WorkOrder.find({ bookingId: { $in: bookingIds } }).select("_id bookingId vendorId status").lean(),
      Proof.aggregate<{ _id: { c: string; s: string }; n: number }>([
        { $match: { campaignId: { $in: ids } } },
        // A Layer 1 before/after set is one item to review, however many photos it has.
        { $group: { _id: { c: "$campaignId", s: "$status", k: { $ifNull: ["$submissionId", "$_id"] } } } },
        { $group: { _id: { c: "$_id.c", s: "$_id.s" }, n: { $sum: 1 } } },
      ]),
      overdueSlots({ campaignId: { $in: ids } }),
      Issue.aggregate<{ _id: string; n: number }>([
        { $match: { campaignId: { $in: ids }, status: { $ne: "resolved" } } },
        { $group: { _id: "$campaignId", n: { $sum: 1 } } },
      ]),
      Client.find({ _id: { $in: campaigns.map((c) => c.clientId).filter(Boolean) } } as never)
        .select("_id companyName")
        .lean<{ _id: string; companyName: string }[]>(),
    ]);
    const vendors = await Vendor.find({ _id: { $in: [...new Set(wos.map((w) => w.vendorId))] } }).select("_id legalName").lean();
    const vendorName = new Map(vendors.map((v) => [v._id, v.legalName as string]));
    const clientName = new Map(clients.map((c) => [c._id, c.companyName]));
    const proofCount = (c: string, s: string) => proofs.find((p) => p._id.c === c && p._id.s === s)?.n ?? 0;
    res.json({
      data: campaigns.map((c) => ({
        campaignId: c._id,
        bookingId: c.bookingId,
        leadId: bookings.find((b) => b._id === c.bookingId)?.leadId ?? null,
        client: c.clientId ? (clientName.get(c.clientId) ?? c.clientId) : null,
        start: fromDay(c.start.getTime()),
        end: fromDay(c.end.getTime()),
        status: c.status,
        workOrders: wos
          .filter((w) => w.bookingId === c.bookingId)
          .map((w) => ({ workOrderId: w._id, vendor: vendorName.get(w.vendorId) ?? w.vendorId, status: w.status })),
        proofs: {
          verified: proofCount(c._id, "verified"),
          toReview: proofCount(c._id, "uploaded"),
          overdue: overdue.filter((s) => s.campaignId === c._id).length,
        },
        openIssues: issues.find((i) => i._id === c._id)?.n ?? 0,
        finalVerification: c.finalVerification?.status ?? "pending",
      })),
    });
  });

  /** Client/vendor view of the campaigns they're part of (for raising issues). */
  r.get("/campaigns/by-booking/:bookingId", requireAuth, async (req, res) => {
    const c = await Campaign.findOne({ bookingId: String(req.params.bookingId) }).lean();
    const u = req.user!;
    const ok = c && (can(u.role, "campaigns.monitor") || (u.role === "client" && c.clientId === u.orgId) || (u.role === "vendor" && (await WorkOrder.exists({ bookingId: c.bookingId, vendorId: u.orgId }))));
    if (!ok) throw notFound("Campaign not found");
    res.json({ data: { campaignId: c._id, bookingId: c.bookingId, status: c.status, start: fromDay(c.start.getTime()), end: fromDay(c.end.getTime()) } });
  });

  return r;
}
