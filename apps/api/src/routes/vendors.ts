import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { LOGO_MIME, MAX_LOGO_BYTES, VENDOR_ROLE_LABELS, vendorProfileInput, type VendorProfileInput, type VendorProfileView, type VendorRole } from "@oohrena/shared";
import { VendorProfile } from "../models/vendor-profile.js";
import { DOC_MIME, KYC_DOC_TYPES, MAX_DOC_BYTES, REQUIRED_KYC_DOCS, inviteVendorStaffInput, registerVendorInput, updateVendorStaffInput, vendorBankInput, type RegisterVendorInput } from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { chosenCities, chosenCity, placeOf } from "../lib/city-resolver.js";
import { encryptString } from "../lib/crypto.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { saveUpload } from "../lib/storage.js";
import { withTransaction } from "../lib/tx.js";
import { newReferralCode, resolveReferredBy } from "../lib/referral-code.js";
import { assertRecentAuth, hashToken, newToken, requirePermission, requireVendorRole } from "../middleware/auth.js";
import { currentVendor, upload } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { Consent, User, Vendor, VendorUser } from "../models/foundation.js";
import { AuditLog } from "../models/audit-log.js";
import { VendorBank, VendorDocument } from "../models/vendor-kyc.js";
import { hashPassword, revokeAllSessions, startSession, toSessionUser } from "../services/session.js";
import { consentDocs } from "./auth.js";
import { vendorInventoryRoutes } from "./vendor-inventory.js";
import { vendorWorkOrderRoutes } from "./deals.js";
import { vendorServiceWorkOrderRoutes } from "./service-work-orders.js";
import { slotView } from "./execution.js";
import { vendorExternalBookingRoutes } from "./external-bookings.js";
import { ownPayables } from "./finance.js";
import { overdueSlots } from "../services/execution.js";
import { getOnboardingState, saveOnboardingStep, submitOnboarding } from "../services/onboarding.js";
import { onUserRegistered } from "../services/referrals.js";
import { sendInvite } from "../services/staff.js";

export const maskPan = (pan: string | null | undefined) => (pan ? `${pan.slice(0, 2)}XXXXX${pan.slice(-3)}` : null);
export const maskAccount = (last4: string) => `XXXXXX${last4}`;

export async function kycDocsFor(vendorId: string) {
  const docs = await VendorDocument.find({ vendorId }).sort({ uploadedAt: -1 }).lean();
  return docs.map((d) => ({ docId: String(d._id), type: d.type, fileId: d.fileId, status: d.status, uploadedAt: d.uploadedAt, verifiedAt: d.verifiedAt }));
}

export async function maskedBank(vendorId: string) {
  const b = await VendorBank.findOne({ vendorId }).lean();
  return b ? { accountName: b.accountName, accountNo: maskAccount(b.accountLast4), ifsc: b.ifsc, bankName: b.bankName, verified: !!b.verifiedAt, updatedAt: b.updatedAt } : null;
}

type ProfileDoc = { displayName?: string | null; about?: string | null; contactPhone?: string | null; contactEmail?: string | null; website?: string | null; cities?: string[]; logoFileId?: string | null; updatedAt?: Date } | null;
/** Shared by the vendor's own screen and the public page. The logo is public, served by /public/vendors/:id/logo. */
export function profileView(vendorId: string, p: ProfileDoc): VendorProfileView {
  return {
    vendorId, displayName: p?.displayName ?? null, about: p?.about ?? null, contactPhone: p?.contactPhone ?? null,
    contactEmail: p?.contactEmail ?? null, website: p?.website ?? null, cities: p?.cities ?? [],
    logoUrl: p?.logoFileId ? `/api/v1/public/vendors/${vendorId}/logo?v=${p.logoFileId}` : null,
    updatedAt: p?.updatedAt ? p.updatedAt.toISOString() : null,
  };
}

/** Module 2: vendor onboarding, KYC and bank details. Every route is scoped to the signed-in vendor. */
export function vendorRoutes(cfg: Config, authLimiter: RequestHandler) {
  const r = Router();

  r.post("/register", authLimiter, validateBody(registerVendorInput), async (req, res) => {
    const input = req.body as RegisterVendorInput;
    const at = await chosenCity(input.city, { stateCode: input.stateCode });
    const passwordHash = await hashPassword(cfg, input.password);
    const out = await withTransaction(async (session) => {
      const userId = await nextId("USR", session);
      const vendorId = await nextId("VND", session);
      const referralCode = await newReferralCode(session);
      const referredByCode = await resolveReferredBy(input.ref, session);
      const [user] = await User.create(
        [{ _id: userId, email: input.email, mobile: input.mobile, fullName: input.fullName, passwordHash, role: "vendor", vendorRole: "owner", status: "active", orgId: vendorId, referralCode, referredByCode }],
        { session },
      );
      // PAN and GSTIN come later, in onboarding step "business".
      await Vendor.create([{ _id: vendorId, userId, legalName: input.legalName, city: at.city, cityId: at.cityId, categories: input.categories, kycStatus: "pending" }], { session });
      const vnuId = await nextId("VNU", session);
      await VendorUser.create([{ _id: vnuId, vendorId, userId, role: "owner", status: "active" }], { session });
      await Consent.create(consentDocs(userId, req.ip), { session, ordered: true });
      await onUserRegistered(user!, session);
      await audit(req, { action: "vendor.register", entity: "vendor", entityId: vendorId, after: { kycStatus: "pending", legalName: input.legalName, categories: input.categories, referredByCode }, userId, role: "vendor" }, session);
      const s = await startSession(cfg, req, res, userId, session);
      return { user: toSessionUser(user!.toObject()), vendorId, kycStatus: "pending" as const, ...s };
    });
    res.status(201).json({ data: out });
  });

  r.use("/me", requirePermission("vendor.profile"));

  r.get("/me", async (req, res) => {
    const v = await currentVendor(req);
    const docs = await kycDocsFor(v._id);
    res.json({
      data: {
        vendorId: v._id, legalName: v.legalName, pan: maskPan(v.pan), gstin: v.gstin, city: v.city, place: await placeOf(v.cityId), categories: v.categories,
        kycStatus: v.kycStatus, kycReason: v.kycReason, approvedAt: v.approvedAt,
        documents: docs,
        missingDocuments: REQUIRED_KYC_DOCS.filter((t) => !docs.some((d) => d.type === t)),
        bank: await maskedBank(v._id),
        onboarding: v.onboarding ? {
          savedSteps: v.onboarding.savedSteps ? JSON.parse(JSON.stringify(v.onboarding.savedSteps)) : {},
          submittedAt: v.onboarding.submittedAt,
        } : null,
      },
    });
  });

  r.get("/me/documents", async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: await kycDocsFor(v._id) });
  });

  /** multipart/form-data: type=<pan|gst|...>, file=<pdf/jpg/png ≤5 MB>. Stored encrypted. */
  r.post("/me/documents", upload.single("file"), async (req, res) => {
    const v = await currentVendor(req);
    if (v.kycStatus === "approved") throw new AppError(409, "CONFLICT", "KYC is already approved. Contact OOHRENA to update documents.");
    const type = z.enum(KYC_DOC_TYPES, { error: "Choose a document type" }).safeParse(req.body?.type);
    if (!type.success) throw badRequest("Choose a document type", { fieldErrors: { type: [type.error.issues[0]!.message] } });
    if (!req.file) throw badRequest("Attach a file", { fieldErrors: { file: ["Attach a file"] } });
    const f = await saveUpload(cfg, req.file.buffer, {
      kind: "kyc_document", allowed: DOC_MIME, maxBytes: MAX_DOC_BYTES, encryptAtRest: true,
      ownerUserId: req.user!.userId, vendorId: v._id, originalName: req.file.originalname,
    });
    const doc = await VendorDocument.create({ vendorId: v._id, type: type.data, fileId: f._id, uploadedBy: req.user!.userId });
    await audit(req, { action: "vendor.document.upload", entity: "vendor", entityId: v._id, after: { type: type.data, fileId: f._id, size: f.size, mime: f.mime } });
    res.status(201).json({ data: { docId: String(doc._id), type: doc.type, fileId: f._id, status: doc.status, uploadedAt: doc.uploadedAt } });
  });

  /* ---------- Onboarding Wizard (Task T3) ---------- */
  r.get("/me/onboarding", async (req, res) => {
    const v = await currentVendor(req);
    const state = await getOnboardingState(v._id);
    res.json({ data: state });
  });

  r.patch("/me/onboarding/:step", requireVendorRole("owner", "manager"), async (req, res) => {
    const v = await currentVendor(req);
    const out = await saveOnboardingStep(v._id, String(req.params.step), req.body, req);
    res.json({ data: out });
  });

  r.post("/me/onboarding/submit", requireVendorRole("owner"), async (req, res) => {
    const v = await currentVendor(req);
    const ip = req.ip || req.socket.remoteAddress || "127.0.0.1";
    const out = await submitOnboarding(v._id, req.body, ip, req);
    res.json({ data: out });
  });

  /* ---------- Team management (Blueprint §2.1) ---------- */
  /** Emails the member their own set-password link; nobody makes up a password for them. */
  const teamInvite = (req: Request, legalName: string, to: { userId: string; email: string; fullName: string; role: string }, token: string) =>
    sendInvite(cfg, "vendor.staff_invited", to, token, { legalName, fullName: to.fullName, role: VENDOR_ROLE_LABELS[to.role as VendorRole], invitedBy: req.user!.fullName });

  r.get("/me/team", requireVendorRole("owner", "manager"), async (req, res) => {
    const v = await currentVendor(req);
    const members = await VendorUser.find({ vendorId: v._id }).lean();
    const userIds = members.map((m) => m.userId);
    const users = await User.find({ _id: { $in: userIds } }).lean();
    const userMap = new Map(users.map((u) => [u._id, u]));
    const data = members.map((m) => {
      const u = userMap.get(m.userId);
      return {
        vendorUserId: m._id,
        userId: m.userId,
        role: m.role,
        // Added but never signed in: the invitation can still be sent again.
        status: m.status === "active" && m.role !== "owner" && u && !u.lastLoginAt ? "invited" : m.status,
        name: u?.fullName ?? "Unknown",
        fullName: u?.fullName ?? "Unknown",
        email: u?.email ?? "",
        mobile: u?.mobile ?? "",
        createdAt: m.createdAt,
      };
    });
    // #31: the account owner who registered the vendor may have no team row; show them as Owner.
    // The vendor record's own user is the owner even when older accounts lack vendorRole (test report 14 Dec).
    const owners = await User.find({ _id: { $nin: userIds }, $or: [{ orgId: v._id, role: "vendor", vendorRole: "owner" }, ...(v.userId ? [{ _id: v.userId }] : [])] }).lean();
    const ownerRows = owners.map((u) => ({
      vendorUserId: `owner-${u._id}`, userId: u._id, role: "owner", status: "active",
      name: u.fullName, fullName: u.fullName, email: u.email, mobile: u.mobile ?? "", createdAt: (u as { createdAt?: Date }).createdAt ?? null,
    }));
    res.json({ data: [...ownerRows, ...data] });
  });

  r.post("/me/team/invite", requireVendorRole("owner"), validateBody(inviteVendorStaffInput), async (req, res) => {
    const v = await currentVendor(req);
    const input = req.body as z.infer<typeof inviteVendorStaffInput>;
    const taken = await User.findOne({ $or: [{ email: input.email }, { mobile: input.mobile }] }).select("email").lean();
    if (taken) {
      const field = taken.email === input.email ? "email" : "mobile";
      const message = field === "email" ? "This email already has an account" : "This mobile number already has an account";
      throw new AppError(409, "CONFLICT", message, { fieldErrors: { [field]: [message] } });
    }

    const inviteToken = newToken();
    const passwordHash = await hashPassword(cfg, newToken());
    const out = await withTransaction(async (session) => {
      const userId = await nextId("USR", session);
      const [user] = await User.create(
        [
          {
            _id: userId,
            email: input.email,
            mobile: input.mobile,
            fullName: input.fullName,
            passwordHash,
            role: "vendor",
            vendorRole: input.role,
            status: "active",
            orgId: v._id,
            createdBy: req.user!.userId,
            passwordResetTokenHash: hashToken(inviteToken),
            passwordResetExpiresAt: new Date(Date.now() + 7 * 86_400_000), // 7 days, as for staff
          },
        ],
        { session },
      );
      const vnuId = await nextId("VNU", session);
      const [vu] = await VendorUser.create(
        [
          {
            _id: vnuId,
            vendorId: v._id,
            userId,
            role: input.role,
            status: "active",
            invitedBy: req.user!.userId,
          },
        ],
        { session },
      );
      await audit(req, {
        action: "vendor.staff.invite",
        entity: "vendor_user",
        entityId: vnuId,
        after: { vendorId: v._id, userId, role: input.role, email: input.email },
      }, session);
      return {
        vendorUserId: vu!._id,
        userId,
        name: user!.fullName,
        fullName: user!.fullName,
        email: user!.email,
        mobile: user!.mobile,
        role: vu!.role,
        status: "invited" as const,
        createdAt: vu!.createdAt,
      };
    });
    res.status(201).json({ data: { ...out, ...(await teamInvite(req, v.legalName, out, inviteToken)) } });
  });

  /** A fresh set-password link while the member has never signed in. */
  r.post("/me/team/:userId/invite", requireVendorRole("owner"), async (req, res) => {
    const v = await currentVendor(req);
    const vu = await VendorUser.findOne({ vendorId: v._id, userId: String(req.params.userId) }).lean();
    const u = vu ? await User.findById(vu.userId).select("email fullName status lastLoginAt").lean() : null;
    if (!vu || !u || vu.role === "owner") throw notFound("Team member not found");
    if (u.lastLoginAt) throw new AppError(409, "CONFLICT", "This person has already signed in");
    if (u.status !== "active") throw new AppError(409, "CONFLICT", "This account is suspended");
    const token = newToken();
    await User.updateOne({ _id: u._id }, { $set: { passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: new Date(Date.now() + 7 * 86_400_000) } });
    await audit(req, { action: "vendor.staff.invite_again", entity: "vendor_user", entityId: vu._id, after: { userId: u._id } });
    res.json({ data: await teamInvite(req, v.legalName, { userId: u._id, email: u.email, fullName: u.fullName, role: vu.role }, token) });
  });

  r.patch("/me/team/:userId", requireVendorRole("owner"), validateBody(updateVendorStaffInput), async (req, res) => {
    const v = await currentVendor(req);
    const targetUserId = String(req.params.userId);
    const vu = await VendorUser.findOne({ vendorId: v._id, userId: targetUserId });
    if (!vu) throw notFound("Team member not found");
    if (vu.role === "owner" && req.user!.userId !== targetUserId) {
      throw new AppError(403, "FORBIDDEN", "Cannot modify the primary vendor owner");
    }
    const input = req.body as z.infer<typeof updateVendorStaffInput>;
    const before = { role: vu.role, status: vu.status };
    if (input.role) vu.role = input.role;
    if (input.status) vu.status = input.status;
    await vu.save();
    await User.updateOne({ _id: targetUserId }, { $set: { ...(input.role ? { vendorRole: input.role } : {}), ...(input.status ? { status: input.status } : {}) } });
    await audit(req, { action: "vendor.staff.update", entity: "vendor_user", entityId: vu._id, before, after: { role: vu.role, status: vu.status } });
    res.json({ data: { vendorUserId: vu._id, userId: vu.userId, role: vu.role, status: vu.status } });
  });

  r.delete("/me/team/:userId", requireVendorRole("owner"), async (req, res) => {
    const v = await currentVendor(req);
    const targetUserId = String(req.params.userId);
    const vu = await VendorUser.findOne({ vendorId: v._id, userId: targetUserId });
    if (!vu) throw notFound("Team member not found");
    if (vu.role === "owner") throw new AppError(403, "FORBIDDEN", "Cannot remove the vendor owner");
    await VendorUser.deleteOne({ _id: vu._id });
    await User.updateOne({ _id: targetUserId }, { $set: { status: "suspended" } });
    await revokeAllSessions(targetUserId);
    await audit(req, { action: "vendor.staff.remove", entity: "vendor_user", entityId: vu._id, before: { userId: targetUserId, role: vu.role } });
    res.json({ data: { removed: true } });
  });

  /* ---------- Bank details (Owner only) ---------- */
  r.get("/me/bank", requireVendorRole("owner"), async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: await maskedBank(v._id) });
  });

  r.put("/me/bank", requireVendorRole("owner"), validateBody(vendorBankInput), async (req, res) => {
    const v = await currentVendor(req);
    const b = req.body as z.infer<typeof vendorBankInput>;
    const before = await maskedBank(v._id);
    // Changing where payouts go needs the password again (test report 14 Dec); the first account doesn't.
    if (before) await assertRecentAuth(req);
    await VendorBank.updateOne(
      { vendorId: v._id },
      {
        $set: { accountName: b.accountName, accountNoEnc: encryptString(cfg.encryptionKey, b.accountNo), accountLast4: b.accountNo.slice(-4), ifsc: b.ifsc, bankName: b.bankName ?? null, verifiedBy: null, verifiedAt: null },
        $setOnInsert: { vendorId: v._id },
      },
      { upsert: true },
    );
    const after = await maskedBank(v._id);
    await audit(req, { action: "vendor.bank.update", entity: "vendor", entityId: v._id, before, after });
    res.json({ data: after });
  });

  /** Rejected → Pending after the vendor fixes documents. */
  r.post("/me/kyc/resubmit", requireVendorRole("owner", "manager"), async (req, res) => {
    const v = await currentVendor(req);
    if (v.kycStatus !== "rejected") throw new AppError(409, "INVALID_TRANSITION", `KYC is ${v.kycStatus}; only rejected KYC can be resubmitted`);
    if (!v.pan) throw badRequest("Add your PAN first", { field: "pan" });
    const docs = await kycDocsFor(v._id);
    const missing = REQUIRED_KYC_DOCS.filter((t) => !docs.some((d) => d.type === t));
    if (missing.length) throw badRequest(`Upload the required documents first: ${missing.join(", ")}`);
    await Vendor.updateOne({ _id: v._id, kycStatus: "rejected" }, { $set: { kycStatus: "pending", kycReason: null } });
    await audit(req, { action: "vendor.kyc.resubmit", entity: "vendor", entityId: v._id, before: { kycStatus: "rejected" }, after: { kycStatus: "pending" } });
    res.json({ data: { kycStatus: "pending" } });
  });

  r.use("/me/inventory", vendorInventoryRoutes(cfg));
  r.use("/me/work-orders", vendorWorkOrderRoutes());
  r.use("/me/service-work-orders", vendorServiceWorkOrderRoutes(cfg));
  r.use("/me/external-bookings", vendorExternalBookingRoutes());
  r.get("/me/payables", requireVendorRole("owner", "accounts"), async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: await ownPayables(v._id) });
  });

  r.get("/me/audit", requireVendorRole("owner"), async (req, res) => {
    const v = await currentVendor(req);
    const filter = {
      $or: [{ entityId: v._id }, { "after.vendorId": v._id }, { userId: req.user!.userId }],
    };
    const items = await AuditLog.find(filter).sort({ at: -1, _id: -1 }).limit(100).lean();
    res.json({
      data: items.map(({ _id, ...rest }) => ({ logId: String(_id), ...rest })),
    });
  });

  /** Own overdue proof slots (alerts: owner, manager, field). */
  r.get("/me/proofs/overdue", requireVendorRole("owner", "manager", "field"), async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: (await overdueSlots({ vendorId: v._id })).map(slotView) });
  });

  /* ---------- Public profile (test report 14 Dec): what /v/<VendorID> shows ---------- */
  r.get("/me/profile", async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: profileView(v._id, await VendorProfile.findById(v._id).lean()) });
  });

  r.put("/me/profile", requireVendorRole("owner", "manager"), validateBody(vendorProfileInput), async (req, res) => {
    const v = await currentVendor(req);
    const b = req.body as VendorProfileInput;
    const before = await VendorProfile.findById(v._id).lean();
    const set = {
      displayName: b.displayName ?? null, about: b.about ?? null, contactPhone: b.contactPhone ?? null,
      contactEmail: b.contactEmail ?? null, website: b.website ?? null, cities: await chosenCities(b.cities, "cities"), updatedBy: req.user!.userId,
    };
    const after = await VendorProfile.findByIdAndUpdate(v._id, { $set: set }, { upsert: true, returnDocument: "after" }).lean();
    const pick = (p: typeof before) => (p ? { displayName: p.displayName, about: p.about, contactPhone: p.contactPhone, contactEmail: p.contactEmail, website: p.website, cities: p.cities } : null);
    await audit(req, { action: "vendor.profile.update", entity: "vendor", entityId: v._id, before: pick(before), after: pick(after) });
    res.json({ data: profileView(v._id, after) });
  });

  r.put("/me/profile/logo", requireVendorRole("owner", "manager"), upload.single("file"), async (req, res) => {
    const v = await currentVendor(req);
    if (!req.file) throw badRequest("Choose an image", { fieldErrors: { file: ["Choose an image"] } });
    const f = await saveUpload(cfg, req.file.buffer, {
      kind: "vendor_logo", allowed: LOGO_MIME, maxBytes: MAX_LOGO_BYTES, encryptAtRest: false,
      ownerUserId: req.user!.userId, vendorId: v._id, originalName: req.file.originalname,
    });
    const before = await VendorProfile.findById(v._id).select("logoFileId").lean();
    const after = await VendorProfile.findByIdAndUpdate(v._id, { $set: { logoFileId: String(f._id), updatedBy: req.user!.userId } }, { upsert: true, returnDocument: "after" }).lean();
    await audit(req, { action: "vendor.profile.logo", entity: "vendor", entityId: v._id, before: { logoFileId: before?.logoFileId ?? null }, after: { logoFileId: String(f._id) } });
    res.json({ data: profileView(v._id, after) });
  });

  r.use("/me", (_req, _res, next) => next(notFound()));
  return r;
}
