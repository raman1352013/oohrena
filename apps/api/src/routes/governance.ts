import { Router } from "express";
import { z } from "zod";
import {
  OWNER_AUTH_STATUSES,
  RATE_CARD_STATUSES,
  RATE_CARD_TARGET_TYPES,
  dayMs,
  fromDay,
  ownerAuthorizationCreateInput,
  ownerAuthorizationDecisionInput,
  rateCardCreateInput,
  toDay,
  todayIST,
} from "@oohrena/shared";
import { badRequest } from "../lib/errors.js";
import { requirePermission } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Vendor } from "../models/foundation.js";
import { OwnerAuthorization, RateCardVersion, type OwnerAuthorizationDoc, type RateCardVersionDoc } from "../models/governance.js";
import { Inventory } from "../models/inventory.js";
import {
  createOwnerAuthorization,
  createRateCardVersion,
  decideOwnerAuthorization,
  ownerAuthView,
  rateCardView,
} from "../services/governance.js";

const authListQuery = z.object({
  status: z.enum(OWNER_AUTH_STATUSES).optional(),
  vendorId: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

const rateListQuery = z.object({
  targetType: z.enum(RATE_CARD_TARGET_TYPES).optional(),
  vendorId: z.string().trim().max(40).optional(),
  inventoryId: z.string().trim().max(40).optional(),
  status: z.enum(RATE_CARD_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

const permitQuery = z.object({
  withinDays: z.coerce.number().int().min(1).max(365).default(30),
});

/** Phase 1 Admin Governance routes mounted under /api/v1/admin. */
export function adminGovernanceRoutes() {
  const r = Router();

  /* ---------- Owner-to-Vendor Authorizations ---------- */
  r.get("/authorizations", requirePermission("owner_auth.decide"), async (req, res) => {
    const q = parseQuery(authListQuery, req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.vendorId) filter.$or = [{ authorizedVendorId: q.vendorId }, { ownerVendorId: q.vendorId }];
    const [items, total] = await Promise.all([
      OwnerAuthorization.find(filter)
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean<OwnerAuthorizationDoc[]>(),
      OwnerAuthorization.countDocuments(filter),
    ]);
    res.json({ data: { items: items.map(ownerAuthView), total, page: q.page, pageSize: q.pageSize } });
  });

  r.post(
    "/authorizations",
    requirePermission("owner_auth.decide"),
    validateBody(ownerAuthorizationCreateInput),
    async (req, res) => {
      const input = req.body as z.infer<typeof ownerAuthorizationCreateInput>;
      if (!input.authorizedVendorId) {
        throw badRequest("authorizedVendorId is required", { fieldErrors: { authorizedVendorId: ["Enter the authorized vendor ID"] } });
      }
      const created = await createOwnerAuthorization(req, input.authorizedVendorId, input);
      res.status(201).json({ data: created });
    },
  );

  r.post(
    "/authorizations/:id/decision",
    requirePermission("owner_auth.decide"),
    validateBody(ownerAuthorizationDecisionInput),
    async (req, res) => {
      const out = await decideOwnerAuthorization(req, String(req.params.id), req.body);
      res.json({ data: out });
    },
  );

  /* ---------- Immutable 4-Level Rate Card Versioning ---------- */
  r.get("/rate-cards", requirePermission("rates.read"), async (req, res) => {
    const q = parseQuery(rateListQuery, req);
    const filter: Record<string, unknown> = {};
    if (q.targetType) filter.targetType = q.targetType;
    if (q.vendorId) filter.vendorId = q.vendorId;
    if (q.inventoryId) filter.inventoryId = q.inventoryId;
    if (q.status) filter.status = q.status;

    const [items, total] = await Promise.all([
      RateCardVersion.find(filter)
        .sort({ createdAt: -1, version: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean<RateCardVersionDoc[]>(),
      RateCardVersion.countDocuments(filter),
    ]);
    res.json({
      data: {
        items: items.map((doc) => rateCardView(doc, "admin")),
        total,
        page: q.page,
        pageSize: q.pageSize,
      },
    });
  });

  r.post(
    "/rate-cards",
    requirePermission("rates.manage"),
    validateBody(rateCardCreateInput),
    async (req, res) => {
      const created = await createRateCardVersion(req, req.body);
      res.status(201).json({ data: created });
    },
  );

  /* ---------- Expiring & Expired Asset Permits ---------- */
  r.get("/inventory/expiring-permits", requirePermission("permits.manage"), async (req, res) => {
    const q = parseQuery(permitQuery, req);
    const todayMs = toDay(todayIST());
    const cutoff = new Date(todayMs + q.withinDays * dayMs);
    const items = await Inventory.find({
      "permit.validTo": { $ne: null, $lte: cutoff },
    })
      .select("_id vendorId title city zone area status availabilityStatus permit")
      .sort({ "permit.validTo": 1 })
      .limit(200)
      .lean();

    const vendors = await Vendor.find({ _id: { $in: [...new Set(items.map((i) => i.vendorId))] } })
      .select("_id legalName")
      .lean();
    const vendorMap = new Map(vendors.map((v) => [v._id, v.legalName]));

    res.json({
      data: items.map((i) => {
        const validToMs = i.permit?.validTo ? toDay(fromDay(i.permit.validTo.getTime())) : null;
        const daysRemaining = validToMs !== null ? Math.round((validToMs - todayMs) / dayMs) : null;
        return {
          inventoryId: i._id,
          vendorId: i.vendorId,
          vendorName: vendorMap.get(i.vendorId) ?? i.vendorId,
          title: i.title,
          city: i.city,
          zone: i.zone ?? null,
          area: i.area ?? null,
          status: i.status,
          availabilityStatus: i.availabilityStatus ?? "available",
          permit: i.permit
            ? {
                authorityName: i.permit.authorityName ?? null,
                permitNumber: i.permit.permitNumber ?? null,
                validFrom: i.permit.validFrom ? fromDay(i.permit.validFrom.getTime()) : null,
                validTo: i.permit.validTo ? fromDay(i.permit.validTo.getTime()) : null,
                status: daysRemaining !== null && daysRemaining < 0 ? "expired" : daysRemaining !== null && daysRemaining <= 30 ? "expiring_soon" : i.permit.status,
                daysRemaining,
              }
            : null,
        };
      }),
    });
  });

  return r;
}
