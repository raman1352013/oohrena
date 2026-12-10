import type { Request } from "express";
import {
  OWNER_AUTH_TRANSITIONS,
  PARTNER_CATEGORIES,
  PARTNER_CATEGORY_TRANSITIONS,
  computeRateMargin,
  fromDay,
  toDay,
  todayIST,
  type OwnerAuthStatus,
  type OwnerAuthorizationCreateInput,
  type OwnerAuthorizationDecisionInput,
  type PartnerCategory,
  type PartnerCategoryApplyInput,
  type PartnerCategoryDecisionInput,
  type PartnerCategoryStatus,
  type RateCardCreateInput,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { withTransaction } from "../lib/tx.js";
import { StoredFile } from "../models/files.js";
import { Vendor } from "../models/foundation.js";
import { OwnerAuthorization, RateCardVersion, type OwnerAuthorizationDoc, type RateCardVersionDoc } from "../models/governance.js";
import { Inventory } from "../models/inventory.js";

/* ========================================================================== */
/* Multi-Category Partner Approvals (Blueprint Ch. 3 & Ch. 6)                 */
/* ========================================================================== */

const CAT_NEXT: Record<"approve" | "reject" | "suspend" | "reinstate", PartnerCategoryStatus> = {
  approve: "approved",
  reject: "rejected",
  suspend: "suspended",
  reinstate: "approved",
};

export function initialCategoryApprovals(categories: readonly string[]) {
  const official = categories.filter((c): c is PartnerCategory =>
    (PARTNER_CATEGORIES as readonly string[]).includes(c),
  );
  const now = new Date();
  return [...new Set(official)].map((category) => ({
    category,
    status: "pending" as const,
    serviceAreas: [] as string[],
    capabilityNote: null,
    reason: null,
    decidedBy: null,
    decidedAt: null,
    appliedAt: now,
  }));
}

export async function applyPartnerCategory(req: Request, vendorId: string, input: PartnerCategoryApplyInput) {
  const v = await Vendor.findById(vendorId);
  if (!v) throw notFound("Vendor not found");

  const existing = (v.categoryApprovals ?? []).find((c) => c.category === input.category);
  if (existing && (existing.status === "pending" || existing.status === "approved")) {
    throw new AppError(409, "CONFLICT", `Category ${input.category} is already ${existing.status}`);
  }

  const now = new Date();
  if (existing) {
    // Re-applying after rejection
    existing.status = "pending";
    existing.serviceAreas = input.serviceAreas;
    existing.capabilityNote = input.capabilityNote ?? null;
    existing.reason = null;
    existing.appliedAt = now;
  } else {
    v.categoryApprovals.push({
      category: input.category,
      status: "pending",
      serviceAreas: input.serviceAreas,
      capabilityNote: input.capabilityNote ?? null,
      reason: null,
      decidedBy: null,
      decidedAt: null,
      appliedAt: now,
    });
  }
  if (!v.categories.includes(input.category)) {
    v.categories.push(input.category);
  }
  await v.save();

  await audit(req, {
    action: "vendor.category.apply",
    entity: "vendor",
    entityId: vendorId,
    after: { category: input.category, serviceAreas: input.serviceAreas, status: "pending" },
  });

  return v.categoryApprovals.map((c) => ({
    category: c.category,
    status: c.status,
    serviceAreas: c.serviceAreas,
    capabilityNote: c.capabilityNote ?? null,
    reason: c.reason ?? null,
    decidedBy: c.decidedBy ?? null,
    decidedAt: c.decidedAt ?? null,
    appliedAt: c.appliedAt,
  }));
}

export async function decidePartnerCategory(
  req: Request,
  vendorId: string,
  category: PartnerCategory,
  input: PartnerCategoryDecisionInput,
) {
  const v = await Vendor.findById(vendorId);
  if (!v) throw notFound("Vendor not found");

  let entry = (v.categoryApprovals ?? []).find((c) => c.category === category);
  if (!entry) {
    // Support older vendors that selected the category before categoryApprovals existed
    if (!v.categories.includes(category)) {
      throw notFound(`Vendor has not applied for category ${category}`);
    }
    v.categoryApprovals.push({
      category,
      status: "pending",
      serviceAreas: [],
      capabilityNote: null,
      reason: null,
      decidedBy: null,
      decidedAt: null,
      appliedAt: v.createdAt ?? new Date(),
    });
    entry = v.categoryApprovals[v.categoryApprovals.length - 1]!;
  }

  const from = entry.status as PartnerCategoryStatus;
  const to = CAT_NEXT[input.decision];
  if (!PARTNER_CATEGORY_TRANSITIONS[from].includes(to)) {
    throw new AppError(409, "INVALID_TRANSITION", `Cannot ${input.decision} category ${category} from status ${from}`);
  }
  if (to === "approved" && v.kycStatus !== "approved") {
    throw new AppError(409, "CONFLICT", "Approve the partner's base KYC before approving partner categories");
  }

  entry.status = to;
  entry.reason = input.reason ?? null;
  entry.decidedBy = req.user!.userId;
  entry.decidedAt = new Date();
  await v.save();

  await audit(req, {
    action: `vendor.category.${input.decision}`,
    entity: "vendor",
    entityId: vendorId,
    before: { category, status: from },
    after: { category, status: to },
    reason: input.reason ?? null,
  });

  return {
    vendorId,
    category,
    status: to,
    reason: entry.reason,
    decidedBy: entry.decidedBy,
    decidedAt: entry.decidedAt,
  };
}

/* ========================================================================== */
/* Owner-to-Vendor Authorization Letters (Blueprint Rule #10)                 */
/* ========================================================================== */

const AUTH_NEXT: Record<"approve" | "reject" | "revoke", OwnerAuthStatus> = {
  approve: "approved",
  reject: "rejected",
  revoke: "revoked",
};

export function effectiveAuthStatus(doc: Pick<OwnerAuthorizationDoc, "status" | "validTo">): OwnerAuthStatus {
  if (doc.status === "approved" && toDay(fromDay(doc.validTo.getTime())) < toDay(todayIST())) {
    return "expired";
  }
  return doc.status as OwnerAuthStatus;
}

export function ownerAuthView(doc: OwnerAuthorizationDoc) {
  return {
    authorizationId: doc._id,
    ownerVendorId: doc.ownerVendorId ?? null,
    ownerName: doc.ownerName,
    ownerMobile: doc.ownerMobile ?? null,
    authorizedVendorId: doc.authorizedVendorId,
    scope: doc.scope,
    inventoryIds: doc.inventoryIds ?? [],
    canListInventory: doc.canListInventory,
    canSubmitAllClear: doc.canSubmitAllClear,
    validFrom: fromDay(doc.validFrom.getTime()),
    validTo: fromDay(doc.validTo.getTime()),
    documentFileId: doc.documentFileId,
    note: doc.note ?? null,
    status: effectiveAuthStatus(doc),
    decidedBy: doc.decidedBy ?? null,
    decidedAt: doc.decidedAt ?? null,
    decisionReason: doc.decisionReason ?? null,
    createdBy: doc.createdBy,
    createdAt: doc.createdAt,
  };
}

export async function createOwnerAuthorization(
  req: Request,
  authorizedVendorId: string,
  input: OwnerAuthorizationCreateInput,
) {
  const vendor = await Vendor.findById(authorizedVendorId).select("_id").lean();
  if (!vendor) throw notFound("Authorized vendor not found");

  if (input.ownerVendorId) {
    const owner = await Vendor.findById(input.ownerVendorId).select("_id").lean();
    if (!owner) throw badRequest("Owner vendor ID not found");
  }

  const file = await StoredFile.findById(input.documentFileId).select("_id vendorId").lean();
  if (!file) throw badRequest("Authorization document file not found; upload it first");
  // Vendors may only reference files belonging to their own org (Admin may reference any uploaded KYC file).
  if (req.user!.role === "vendor" && file.vendorId && file.vendorId !== authorizedVendorId) {
    throw notFound("Document file not found");
  }

  const id = await nextId("OAZ");
  const doc = await OwnerAuthorization.create({
    _id: id,
    ownerVendorId: input.ownerVendorId ?? null,
    ownerName: input.ownerName,
    ownerMobile: input.ownerMobile ?? null,
    authorizedVendorId,
    scope: input.scope,
    inventoryIds: input.inventoryIds,
    canListInventory: input.canListInventory,
    canSubmitAllClear: input.canSubmitAllClear,
    validFrom: new Date(toDay(input.validFrom)),
    validTo: new Date(toDay(input.validTo)),
    documentFileId: input.documentFileId,
    note: input.note ?? null,
    status: "pending",
    createdBy: req.user!.userId,
  });

  await audit(req, {
    action: "owner_auth.create",
    entity: "owner_authorization",
    entityId: id,
    after: {
      authorizedVendorId,
      ownerName: input.ownerName,
      scope: input.scope,
      canSubmitAllClear: input.canSubmitAllClear,
      validFrom: input.validFrom,
      validTo: input.validTo,
    },
  });

  return ownerAuthView(doc.toObject() as OwnerAuthorizationDoc);
}

export async function decideOwnerAuthorization(
  req: Request,
  id: string,
  input: OwnerAuthorizationDecisionInput,
) {
  const existing = await OwnerAuthorization.findById(id).lean<OwnerAuthorizationDoc>();
  if (!existing) throw notFound("Authorization record not found");

  const from = effectiveAuthStatus(existing);
  const to = AUTH_NEXT[input.decision];
  if (!OWNER_AUTH_TRANSITIONS[from].includes(to)) {
    throw new AppError(409, "INVALID_TRANSITION", `Cannot ${input.decision} an authorization that is ${from}`);
  }

  const updated = await OwnerAuthorization.findOneAndUpdate(
    { _id: id, status: existing.status as never },
    {
      $set: {
        status: to,
        decidedBy: req.user!.userId,
        decidedAt: new Date(),
        decisionReason: input.reason ?? null,
      },
    },
    { returnDocument: "after" },
  ).lean<OwnerAuthorizationDoc>();

  if (!updated) throw new AppError(409, "CONFLICT", "Authorization changed concurrently; refresh and try again");

  await audit(req, {
    action: `owner_auth.${input.decision}`,
    entity: "owner_authorization",
    entityId: id,
    before: { status: from },
    after: { status: to, canSubmitAllClear: updated.canSubmitAllClear },
    reason: input.reason ?? null,
  });

  return ownerAuthView(updated);
}

/**
 * Blueprint Rule #10 guard (used by Phase 3 Layer 2 All Clear):
 * Returns true if `vendorId` holds an active, Admin-approved OwnerAuthorization
 * granting `canSubmitAllClear` for `inventoryId` on `asOfDay` (YYYY-MM-DD, defaults to today IST).
 */
export async function hasActiveAllClearAuthority(
  vendorId: string,
  inventoryId: string,
  asOfDay = todayIST(),
): Promise<boolean> {
  const day = new Date(toDay(asOfDay));
  const hit = await OwnerAuthorization.exists({
    authorizedVendorId: vendorId,
    status: "approved",
    canSubmitAllClear: true,
    validFrom: { $lte: day },
    validTo: { $gte: day },
    $or: [{ scope: "all_owner_assets" }, { inventoryIds: inventoryId }],
  });
  return !!hit;
}

/* ========================================================================== */
/* Immutable 4-Level Rate Card Versioning (Blueprint Rules #5 & #14)          */
/* ========================================================================== */

function buildTargetKey(input: RateCardCreateInput): string {
  if (input.targetType === "inventory") {
    return `inv:${input.inventoryId!}`;
  }
  const svcKey = input.serviceName!.trim().toLowerCase().replace(/\s+/g, "_");
  return `svc:${input.vendorId}:${input.partnerCategory!}:${svcKey}`;
}

/**
 * Strictly shapes rate cards per audience (Blueprint Rule #14):
 * - Partners ("vendor") NEVER see clientSellingRate, approvedProcurementRate, or margin.
 * - Admin / Procurement / Finance / Auditor see all 4 levels + computed margin.
 */
export function rateCardView(doc: RateCardVersionDoc, audience: "admin" | "vendor") {
  const base = {
    rateVersionId: doc._id,
    targetType: doc.targetType,
    inventoryId: doc.inventoryId ?? null,
    vendorId: doc.vendorId,
    partnerCategory: doc.partnerCategory ?? null,
    serviceName: doc.serviceName ?? null,
    version: doc.version,
    pricingUnit: doc.pricingUnit,
    partnerBaseRate: doc.partnerBaseRate,
    negotiatedRate: doc.negotiatedRate ?? null,
    effectiveFrom: fromDay(doc.effectiveFrom.getTime()),
    effectiveTo: doc.effectiveTo ? fromDay(doc.effectiveTo.getTime()) : null,
    status: doc.status,
    reason: doc.reason,
    createdAt: doc.createdAt,
  };

  if (audience === "vendor") {
    return base;
  }

  const margin = computeRateMargin({
    partnerBaseRate: doc.partnerBaseRate,
    negotiatedRate: doc.negotiatedRate ?? null,
    approvedProcurementRate: doc.approvedProcurementRate ?? null,
    clientSellingRate: doc.clientSellingRate ?? null,
  });

  return {
    ...base,
    approvedProcurementRate: doc.approvedProcurementRate ?? null,
    clientSellingRate: doc.clientSellingRate ?? null,
    procurementCost: margin.procurement,
    marginAmount: margin.marginAmount,
    marginPct: margin.marginPct,
    createdBy: doc.createdBy,
    approvedBy: doc.approvedBy ?? null,
  };
}

export async function createRateCardVersion(req: Request, input: RateCardCreateInput) {
  const vendor = await Vendor.findById(input.vendorId).select("_id").lean();
  if (!vendor) throw notFound("Vendor not found");

  if (input.targetType === "inventory") {
    const inv = await Inventory.findOne({ _id: input.inventoryId, vendorId: input.vendorId }).select("_id").lean();
    if (!inv) throw notFound("Inventory listing not found for this vendor");
  }

  const targetKey = buildTargetKey(input);

  return withTransaction(async (session) => {
    const latest = await RateCardVersion.findOne({ targetKey })
      .sort({ version: -1 })
      .session(session)
      .lean<RateCardVersionDoc>();

    const nextVersion = (latest?.version ?? 0) + 1;
    if (latest && latest.status === "active") {
      await RateCardVersion.updateOne(
        { _id: latest._id, status: "active" },
        { $set: { status: "superseded" } },
        { session },
      );
    }

    const id = await nextId("RTV", session);
    const [created] = await RateCardVersion.create(
      [
        {
          _id: id,
          targetType: input.targetType,
          targetKey,
          inventoryId: input.inventoryId ?? null,
          vendorId: input.vendorId,
          partnerCategory: input.partnerCategory ?? null,
          serviceName: input.serviceName ?? null,
          version: nextVersion,
          pricingUnit: input.pricingUnit,
          partnerBaseRate: input.partnerBaseRate,
          negotiatedRate: input.negotiatedRate ?? null,
          approvedProcurementRate: input.approvedProcurementRate ?? null,
          clientSellingRate: input.clientSellingRate ?? null,
          effectiveFrom: new Date(toDay(input.effectiveFrom)),
          effectiveTo: input.effectiveTo ? new Date(toDay(input.effectiveTo)) : null,
          status: "active",
          reason: input.reason,
          createdBy: req.user!.userId,
          approvedBy: input.approvedProcurementRate !== undefined ? req.user!.userId : null,
        },
      ],
      { session },
    );

    if (input.targetType === "inventory" && input.syncToInventory && input.inventoryId) {
      const invPatch: Record<string, unknown> = {
        rate: input.approvedProcurementRate ?? input.negotiatedRate ?? input.partnerBaseRate,
      };
      if (input.clientSellingRate !== undefined) {
        invPatch.indicativePrice = input.clientSellingRate;
      }
      await Inventory.updateOne({ _id: input.inventoryId }, { $set: invPatch }, { session });
    }

    await audit(
      req,
      {
        action: "rate_card.create",
        entity: "rate_card_version",
        entityId: id,
        before: latest
          ? {
              rateVersionId: latest._id,
              version: latest.version,
              partnerBaseRate: latest.partnerBaseRate,
              approvedProcurementRate: latest.approvedProcurementRate ?? null,
              clientSellingRate: latest.clientSellingRate ?? null,
            }
          : null,
        after: {
          targetKey,
          version: nextVersion,
          partnerBaseRate: input.partnerBaseRate,
          negotiatedRate: input.negotiatedRate ?? null,
          approvedProcurementRate: input.approvedProcurementRate ?? null,
          clientSellingRate: input.clientSellingRate ?? null,
        },
        reason: input.reason,
      },
      session,
    );

    return rateCardView(created!.toObject() as RateCardVersionDoc, "admin");
  });
}
