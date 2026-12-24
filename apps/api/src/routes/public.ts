import { Router } from "express";
import type { Config } from "../config.js";
import { readUpload } from "../lib/storage.js";
import { StoredFile } from "../models/files.js";
import { VendorProfile } from "../models/vendor-profile.js";
import { profileView } from "./vendors.js";
import { notFound } from "../lib/errors.js";
import { Vendor } from "../models/foundation.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { publicListings } from "../services/public-listing.js";
import { cityVisibilityFilter, withCityFilter } from "../services/cities.js";

/** Public routes: /api/v1/public */
export function publicRoutes(cfg: Config) {
  const r = Router();

  /** Logo of an approved vendor; public like listing photos. */
  r.get("/vendors/:vendorId/logo", async (req, res) => {
    const vendorId = String(req.params.vendorId);
    if (!(await Vendor.exists({ _id: vendorId, kycStatus: "approved" }))) throw notFound("Logo not found");
    const p = await VendorProfile.findById(vendorId).select("logoFileId").lean();
    const f = p?.logoFileId ? await StoredFile.findById(p.logoFileId).lean() : null;
    if (!f || f.kind !== "vendor_logo") throw notFound("Logo not found");
    res.setHeader("Content-Type", f.mime);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(await readUpload(cfg, f));
  });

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
        profile: profileView(v._id, await VendorProfile.findById(v._id).lean()),
        listings: await publicListings(listings),
      },
    });
  });

  return r;
}
