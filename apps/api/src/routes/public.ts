import { Router } from "express";
import { notFound } from "../lib/errors.js";
import { Vendor } from "../models/foundation.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { toPublic } from "../services/inventory.js";
import { cityVisibilityFilter, withCityFilter } from "../services/cities.js";

/** Public routes: /api/v1/public */
export function publicRoutes() {
  const r = Router();

  /** GET /public/vendors/:vendorId — approved vendor profile + verified, non-DEMO listings only. */
  r.get("/vendors/:vendorId", async (req, res) => {
    const vendorId = String(req.params.vendorId);
    const v = await Vendor.findOne({ _id: vendorId, kycStatus: "approved" })
      .select("_id legalName city categories business createdAt")
      .lean();
    if (!v) throw notFound("Vendor not found");

    const listings = await Inventory.find(
      withCityFilter({ vendorId, status: "approved", dataType: "VERIFIED" }, await cityVisibilityFilter(req.user?.role)),
    )
      .sort({ updatedAt: -1 })
      .lean<InventoryDoc[]>();

    const biz = (v.business ?? null) as { tradeName?: string; state?: string } | null;
    res.json({
      data: {
        vendorId: v._id,
        name: biz?.tradeName?.trim() || v.legalName,
        city: v.city,
        state: biz?.state ?? null,
        categories: v.categories ?? [],
        memberSince: (v as { createdAt?: Date }).createdAt?.toISOString() ?? null,
        verified: true as const,
        listings: listings.map(toPublic),
      },
    });
  });

  return r;
}
