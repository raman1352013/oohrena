import { Router } from "express";
import { z } from "zod";
import { KYC_STATUSES, KYC_TRANSITIONS, REQUIRED_KYC_DOCS, kycDecisionInput, vendorReviewInput, type KycStatus, type VendorReview, type VendorReviewInput } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { withTransaction } from "../lib/tx.js";
import { requirePermission, requireReadOrWrite } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { VendorDocument } from "../models/vendor-kyc.js";
import { kycDocsFor, maskPan, maskedBank } from "./vendors.js";
import { notify } from "../services/notifications.js";
import { onVendorRejected, tryQualify } from "../services/referrals.js";
import { allOf, cityScopeOf, vendorScope } from "../services/city-scope.js";

const listQuery = z.object({
  kycStatus: z.enum(KYC_STATUSES).optional(),
  /** "submitted": pending vendors who finished onboarding, oldest first (the review queue). */
  queue: z.enum(["submitted"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NEXT: Record<"approve" | "reject" | "suspend" | "reinstate", KycStatus> = { approve: "approved", reject: "rejected", suspend: "suspended", reinstate: "approved" };

/** Module 3: vendor KYC review. */
export function adminVendorRoutes() {
  const r = Router();
  r.use(requireReadOrWrite("vendors.read", "vendors.kyc.decide"));

  r.get("/", async (req, res) => {
    const q = parseQuery(listQuery, req);
    const filter: Record<string, unknown> = {};
    if (q.kycStatus) filter.kycStatus = q.kycStatus;
    if (q.queue === "submitted") Object.assign(filter, { kycStatus: "pending", "onboarding.submittedAt": { $ne: null } });
    if (q.q) filter.$or = [{ legalName: new RegExp(escapeRe(q.q), "i") }, { _id: q.q.toUpperCase() }, { city: new RegExp(escapeRe(q.q), "i") }];
    const where = allOf(filter, await vendorScope(cityScopeOf(req)));
    const [items, total] = await Promise.all([
      Vendor.find(where).sort(q.queue === "submitted" ? { "onboarding.submittedAt": 1 } : { kycStatus: 1, createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
      Vendor.countDocuments(where),
    ]);
    const ids = items.map((v) => v._id);
    const [docCounts, invCounts, users] = await Promise.all([
      VendorDocument.aggregate<{ _id: string; n: number; types: string[] }>([{ $match: { vendorId: { $in: ids } } }, { $group: { _id: "$vendorId", n: { $sum: 1 }, types: { $addToSet: "$type" } } }]),
      Inventory.aggregate<{ _id: string; n: number }>([{ $match: { vendorId: { $in: ids } } }, { $group: { _id: "$vendorId", n: { $sum: 1 } } }]),
      User.find({ _id: { $in: items.map((v) => v.userId) } }).select("_id fullName email mobile").lean(),
    ]);
    const dups = await duplicateVendorFlags(items.map((v) => ({ _id: v._id, pan: v.pan ?? null, userId: v.userId })), users, req.user!.cityIds ?? null);
    res.json({
      data: {
        items: items.map((v) => {
          const d = docCounts.find((x) => x._id === v._id);
          const u = users.find((x) => x._id === v.userId);
          return {
            vendorId: v._id, legalName: v.legalName, city: v.city, cityId: v.cityId ?? null, pan: maskPan(v.pan), gstin: v.gstin, categories: v.categories, kycStatus: v.kycStatus, kycReason: v.kycReason,
            contactName: u?.fullName ?? null, documentCount: d?.n ?? 0,
            missingDocuments: REQUIRED_KYC_DOCS.filter((t) => !d?.types.includes(t)),
            listingCount: invCounts.find((x) => x._id === v._id)?.n ?? 0, createdAt: v.createdAt, approvedAt: v.approvedAt,
            submittedAt: v.onboarding?.submittedAt ?? null, reviewedAt: (v.review as VendorReview | null)?.reviewedAt ?? null,
            hasPan: !!v.pan, duplicateFlags: dups.get(v._id) ?? [],
          };
        }),
        total, page: q.page, pageSize: q.pageSize,
      },
    });
  });

  /**
   * Test report 14 Dec: two vendor accounts shared one owner with no warning. Flags, per vendor on the page,
   * any other vendor with the same PAN, or whose owner has the same mobile or the same full name.
   * Someone limited to a city still gets the warning, but not the ID of a vendor in another city.
   */
  async function duplicateVendorFlags(page: { _id: string; pan: string | null; userId: string }[], owners: { _id: string; fullName?: string | null; mobile?: string | null }[], ownCities: string[] | null) {
    const pans = page.map((v) => v.pan).filter((p): p is string => !!p);
    const mobiles = owners.map((u) => u.mobile).filter((m): m is string => !!m);
    const names = owners.map((u) => u.fullName?.trim()).filter((n): n is string => !!n);
    const sameUsers = await User.find({ $or: [{ mobile: { $in: mobiles } }, { fullName: { $in: names.map((n) => new RegExp(`^\\s*${escapeRe(n)}\\s*$`, "i")) } }] }).select("_id fullName mobile").limit(2000).lean();
    const others = await Vendor.find({ $or: [{ pan: { $in: pans } }, { userId: { $in: sameUsers.map((u) => u._id) } }] }).select("_id pan userId").limit(2000).lean();
    const userOf = new Map(sameUsers.map((u) => [u._id, u]));
    const visible = ownCities && new Set<string>(await Vendor.distinct("_id", allOf({ _id: { $in: others.map((o) => o._id) } }, await vendorScope({ own: ownCities, asked: null }))));
    const nameOf = (id: string) => (!visible || visible.has(id) ? id : "a vendor in another city");
    const out = new Map<string, string[]>();
    for (const v of page) {
      const me = owners.find((u) => u._id === v.userId);
      const flags: string[] = [];
      for (const o of others) {
        if (o._id === v._id) continue;
        const ou = userOf.get(o.userId);
        if (v.pan && o.pan === v.pan) flags.push(`Same PAN as ${nameOf(o._id)}`);
        else if (me?.mobile && ou?.mobile === me.mobile) flags.push(`Same owner mobile as ${nameOf(o._id)}`);
        else if (me?.fullName && ou?.fullName && ou.fullName.trim().toLowerCase() === me.fullName.trim().toLowerCase()) flags.push(`Same owner name as ${nameOf(o._id)}`);
      }
      if (flags.length) out.set(v._id, flags);
    }
    return out;
  }

  r.get("/:id", async (req, res) => {
    const v = await Vendor.findById(String(req.params.id)).lean();
    if (!v) throw notFound("Vendor not found");
    const u = await User.findById(v.userId).select("_id fullName email mobile").lean();
    const dups = await duplicateVendorFlags([{ _id: v._id, pan: v.pan ?? null, userId: v.userId }], u ? [u] : [], req.user!.cityIds ?? null);
    await audit(req, { action: "vendor.kyc.view", entity: "vendor", entityId: v._id });
    res.json({
      data: {
        vendorId: v._id, legalName: v.legalName, city: v.city, pan: v.pan, gstin: v.gstin, categories: v.categories, kycStatus: v.kycStatus, kycReason: v.kycReason,
        approvedBy: v.approvedBy, approvedAt: v.approvedAt, createdAt: v.createdAt,
        contact: u ? { name: u.fullName, email: u.email, mobile: u.mobile } : null,
        documents: await kycDocsFor(v._id),
        // Admin sees masked bank details only; Finance/Audit handles payouts.
        bank: await maskedBank(v._id),
        onboarding: v.onboarding ?? null,
        business: v.business ? { ...v.business, pan: maskPan(v.business.pan) } : null,
        category: v.category ?? null,
        territory: v.territory ?? null,
        execution: v.execution ?? null,
        sla: v.sla ?? null,
        declaration: v.declaration ?? null,
        review: (v.review as VendorReview | null) ?? null,
        duplicateFlags: dups.get(v._id) ?? [],
      },
    });
  });

  /**
   * Vendor form §L "Office use" checklist (T8). Saving it never changes kycStatus: approval stays the
   * kyc-decision endpoint. Any rejected item needs a reason (validated by the shared schema).
   */
  r.patch("/:id/review", requirePermission("vendor.review"), validateBody(vendorReviewInput), async (req, res) => {
    const { reason, ...checks } = req.body as VendorReviewInput;
    const review: VendorReview = { ...checks, reason: reason ?? null, reviewedBy: req.user!.userId, reviewedAt: new Date().toISOString() };
    await withTransaction(async (session) => {
      const v = await Vendor.findById(String(req.params.id)).session(session).select("_id review").lean();
      if (!v) throw notFound("Vendor not found");
      await Vendor.updateOne({ _id: v._id }, { $set: { review } }, { session });
      await audit(req, { action: "vendor.review", entity: "vendor", entityId: v._id, before: { review: v.review ?? null }, after: { review }, reason: reason ?? null }, session);
    });
    res.json({ data: review });
  });

  /** Approve / reject / suspend / reinstate with reason. Approval requires the mandatory documents. */
  r.post("/:id/kyc-decision", validateBody(kycDecisionInput), async (req, res) => {
    const { decision, reason } = req.body as z.infer<typeof kycDecisionInput>;
    const out = await withTransaction(async (session) => {
      const v = await Vendor.findById(String(req.params.id)).session(session).lean();
      if (!v) throw notFound("Vendor not found");
      const to = NEXT[decision];
      const from = v.kycStatus as KycStatus;
      if (!KYC_TRANSITIONS[from].includes(to)) throw new AppError(409, "INVALID_TRANSITION", `Can't ${decision} a vendor whose KYC is ${from}`);
      if (to === "approved" && from === "pending") {
        const docs = await VendorDocument.find({ vendorId: v._id }).session(session).lean();
        if (docs.some((d) => d.uploadedBy === req.user!.userId)) throw new AppError(409, "CONFLICT_OF_INTEREST", "You added this vendor's documents, so someone else must decide");
        const types = docs.map((d) => d.type);
        const missing = REQUIRED_KYC_DOCS.filter((t) => !types.includes(t));
        if (missing.length) throw new AppError(409, "CONFLICT", `Can't approve: missing required documents (${missing.join(", ")})`);
      }
      if (to === "approved" && !v.pan) throw badRequest("Can't approve: the vendor hasn't added a PAN yet", { field: "pan" });
      const now = new Date();
      const set: Record<string, unknown> = { kycStatus: to, kycReason: reason ?? null };
      if (to === "approved") { set.approvedBy = req.user!.userId; set.approvedAt = now; }
      await Vendor.updateOne({ _id: v._id, kycStatus: from }, { $set: set }, { session });
      if (to === "approved") {
        await VendorDocument.updateMany({ vendorId: v._id, status: "uploaded" }, { $set: { status: "verified", verifiedBy: req.user!.userId, verifiedAt: now } }, { session });
        await tryQualify(v.userId, session);
      }
      // A suspended vendor's live listings stop being visible immediately.
      if (to === "suspended") await Inventory.updateMany({ vendorId: v._id, status: "approved" }, { $set: { status: "suspended", statusReason: "Vendor suspended" } }, { session });
      if (to === "rejected" || to === "suspended") {
        await onVendorRejected(v.userId, session);
      }
      await audit(req, { action: `vendor.kyc.${decision}`, entity: "vendor", entityId: v._id, before: { kycStatus: from }, after: { kycStatus: to }, reason: reason ?? null }, session);
      const vUser = await User.findById(v.userId).select("_id email mobile").lean();
      if (vUser) {
        await notify("vendor.kyc.decision", [{ userId: vUser._id, email: vUser.email, mobile: vUser.mobile }], {
          vendorId: v._id,
          status: to,
          reason: reason ?? "",
        });
      }
      return { vendorId: v._id, kycStatus: to, kycReason: reason ?? null };
    });
    res.json({ data: out });
  });

  return r;
}
