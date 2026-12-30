import { Router } from "express";
import { z } from "zod";
import { CATEGORY_IDS, LISTING_STATUSES, availabilityQuery, blockInput, categoryDef, dataTypeInput, dayMs, gpsFieldCheckInput, fromDay, listingDecisionInput, permitListQuery, toDay, todayIST, type ListingStatus } from "@oohrena/shared";
import { AvailabilityBlock } from "../models/availability.js";
import { addBlock, blocksFor, computeDays, removeBlock, toHoldView } from "../services/availability.js";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { userNames } from "../lib/names.js";
import { withTransaction } from "../lib/tx.js";
import { requireReadOrWrite } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Vendor } from "../models/foundation.js";
import { AssetOwnership } from "../models/partner-network.js";
import { DuplicateFlag, Inventory, InventoryHistory, type InventoryDoc } from "../models/inventory.js";
import { toOwnerView, writeHistory } from "../services/inventory.js";
import { currentMediaRates } from "../services/media-rates.js";
import { getPermitView, listPermits } from "../services/permit.js";
import { fieldCheckSiteGps, getSiteGpsView, siteGpsViews } from "../services/site-gps.js";
import { decideListing } from "../services/listing-decision.js";
import { getSetting } from "../services/settings.js";
import { allOf, byListing, cityScopeOf, duplicateScope, listingScope } from "../services/city-scope.js";

const listQuery = z.object({
  status: z.enum(LISTING_STATUSES).optional(),
  category: z.enum(CATEGORY_IDS).optional(),
  vendorId: z.string().trim().max(20).optional(),
  area: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

/** Module 3/4: listing verification, data-type control and duplicate review. */
export function adminInventoryRoutes(cfg: Config) {
  const r = Router();
  r.use(["/inventory", "/duplicates", "/permits"], requireReadOrWrite("inventory.read", "inventory.decide"));

  /** Permits expiring within the reminder window, or expired (Blueprint §5.4). */
  r.get("/permits", async (req, res) => {
    const { state } = parseQuery(permitListQuery, req);
    res.json({ data: await listPermits(state, await byListing(cityScopeOf(req), "_id")) });
  });
  r.get("/inventory/:id/permit", async (req, res) => {
    const i = await Inventory.findById(String(req.params.id)).select("_id").lean();
    if (!i) throw notFound("Listing not found");
    res.json({ data: await getPermitView(i._id) });
  });

  /** Site GPS capture + field check (V1.9). The note says what was checked; audited. */
  r.get("/inventory/:id/gps", async (req, res) => {
    const i = await Inventory.findById(String(req.params.id)).select("_id vendorId location").lean<InventoryDoc>();
    if (!i) throw notFound("Listing not found");
    res.json({ data: await getSiteGpsView(i) });
  });
  r.post("/inventory/:id/gps/field-check", validateBody(gpsFieldCheckInput), async (req, res) => {
    const i = await Inventory.findById(String(req.params.id)).select("_id vendorId location").lean<InventoryDoc>();
    if (!i) throw notFound("Listing not found");
    res.json({ data: await fieldCheckSiteGps(req, i, (req.body as { note: string }).note) });
  });

  r.get("/inventory", async (req, res) => {
    const q = parseQuery(listQuery, req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.category) filter.category = q.category;
    if (q.vendorId) filter.vendorId = q.vendorId;
    if (q.area) filter.locality = new RegExp(`^${q.area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    const where = allOf(filter, listingScope(cityScopeOf(req)));
    const [items, total] = await Promise.all([
      Inventory.find(where).sort({ submittedAt: 1, updatedAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean<InventoryDoc[]>(),
      Inventory.countDocuments(where),
    ]);
    const vendors = await Vendor.find({ _id: { $in: [...new Set(items.map((i) => i.vendorId))] } }).select("_id legalName kycStatus").lean();
    const ids = items.map((i) => i._id);
    const [gps, priced, owners] = await Promise.all([
      siteGpsViews(items), currentMediaRates(ids), AssetOwnership.find({ _id: { $in: ids } }).select("status documents ownerType authorisedUntil").lean(),
    ]);
    const owner = new Map(owners.map((o) => [o._id, {
      status: o.status, documents: (o.documents ?? []).length,
      authorisationEnded: o.ownerType === "third_party" && !!o.authorisedUntil && fromDay(o.authorisedUntil.getTime()) < todayIST(),
    }]));
    const dups = await DuplicateFlag.find(allOf({ entityType: "inventory", resolution: "open", $or: [{ entityA: { $in: ids } }, { entityB: { $in: ids } }] }, await duplicateScope({ own: req.user!.cityIds ?? null, asked: null }))).lean();
    res.json({
      data: {
        items: items.map((i) => {
          const v = vendors.find((x) => x._id === i.vendorId);
          return {
            ...toOwnerView(i),
            cityId: i.cityId ?? null,
            vendor: v ? { vendorId: v._id, legalName: v.legalName, kycStatus: v.kycStatus } : null,
            gps: gps.get(i._id) ?? null,
            siteOwner: owner.get(i._id) ?? null, // must be verified before approval (G-08); null = not declared
            priceOnRequest: !priced.has(i._id), // D45: no price for clients before a media rate is approved
            openDuplicates: dups.filter((d) => d.entityA === i._id || d.entityB === i._id).map((d) => ({ flagId: String(d._id), other: d.entityA === i._id ? d.entityB : d.entityA, score: d.score, reasons: d.reasons })),
          };
        }),
        total, page: q.page, pageSize: q.pageSize,
      },
    });
  });

  /**
   * Inventory dashboard numbers, aggregated in the database (not limited to one page of listings).
   * "Booked" and "held" are counted from availability blocks that cover the day; DEMO listings are
   * reported separately and never counted as live.
   */
  r.get("/inventory/summary", async (req, res) => {
    const sites = listingScope(cityScopeOf(req));
    const today = todayIST();
    const start = new Date(toDay(today));
    const DAYS = 14;
    const end = new Date(toDay(today) + (DAYS - 1) * dayMs);
    const live = allOf({ status: "approved", dataType: { $ne: "DEMO" } }, sites) as never;

    const [byStatus, byCategory, byCity, demo, liveIds, blocks] = await Promise.all([
      Inventory.aggregate<{ _id: string; n: number }>([{ $match: sites }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      Inventory.aggregate<{ _id: string; n: number; value: number }>([
        { $match: live },
        { $group: { _id: "$category", n: { $sum: 1 }, value: { $sum: { $ifNull: ["$indicativePrice", 0] } } } },
        { $sort: { n: -1 } },
      ]),
      Inventory.aggregate<{ _id: string; n: number }>([{ $match: live }, { $group: { _id: "$city", n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }]),
      Inventory.countDocuments(allOf({ dataType: "DEMO" }, sites)),
      Inventory.find(live).select("_id").lean<{ _id: string }[]>(),
      AvailabilityBlock.find({ status: { $in: ["booked", "held", "pending_vendor"] }, from: { $lte: end }, to: { $gte: start } })
        .select("inventoryId status from to").lean<{ inventoryId: string; status: string; from: Date; to: Date }[]>(),
    ]);

    const liveSet = new Set(liveIds.map((x) => x._id));
    const covering = (t: number, status: string[]) =>
      new Set(blocks.filter((b) => status.includes(b.status) && liveSet.has(b.inventoryId) && b.from.getTime() <= t && b.to.getTime() >= t).map((b) => b.inventoryId));
    const t0 = toDay(today);
    const bookedToday = covering(t0, ["booked"]);
    const heldToday = [...covering(t0, ["held", "pending_vendor"])].filter((id) => !bookedToday.has(id)).length;
    const days = Array.from({ length: DAYS }, (_, i) => {
      const t = t0 + i * dayMs;
      return { date: fromDay(t), booked: covering(t, ["booked"]).size };
    });

    const status = Object.fromEntries(LISTING_STATUSES.map((s) => [s, byStatus.find((x) => x._id === s)?.n ?? 0])) as Record<ListingStatus, number>;
    res.json({
      data: {
        today,
        total: byStatus.reduce((a, x) => a + x.n, 0),
        status,
        demo,
        live: liveSet.size,
        bookedToday: bookedToday.size,
        heldToday,
        availableToday: liveSet.size - bookedToday.size - heldToday,
        byCategory: byCategory.map((c) => ({ category: c._id, name: categoryDef(c._id)?.name ?? c._id, count: c.n, value: c.value })),
        byCity: byCity.map((c) => ({ city: c._id, count: c.n })),
        days,
      },
    });
  });

  r.get("/inventory/:id/history", async (req, res) => {
    const i = await Inventory.exists({ _id: String(req.params.id) });
    if (!i) throw notFound("Listing not found");
    const rows = await InventoryHistory.find({ inventoryId: String(req.params.id) }).sort({ changedAt: -1 }).limit(500).lean();
    const names = await userNames(rows.map((h) => h.changedBy));
    res.json({ data: rows.map(({ _id, ...h }) => ({ ...h, changedByName: names.get(h.changedBy) ?? null })) });
  });

  /** Approve (vendor KYC must be approved; sets indicative price + VERIFIED), reject, suspend or reinstate — reason required except approve. */
  r.post("/inventory/:id/decision", validateBody(listingDecisionInput), async (req, res) => {
    const { decision, reason, indicativePrice, gpsNote } = req.body as z.infer<typeof listingDecisionInput>;
    // D11: when the checklist is required, a pending listing is approved only through a verifier round.
    if (decision === "approve" && (await getSetting("verifier.checklist_required"))) {
      throw new AppError(409, "CONFLICT", "Approve this listing from the verifier console after every checklist item passes");
    }
    const out = await withTransaction((session) => decideListing(req, cfg, String(req.params.id), { decision, reason, indicativePrice, gpsNote }, session));
    res.json({ data: out.view });
  });

  /** Mark DEMO (badged, never bookable) or VERIFIED, with reason. Admin only — vendors can't set this. */
  r.patch("/inventory/:id/data-type", validateBody(dataTypeInput), async (req, res) => {
    const { dataType, reason } = req.body as z.infer<typeof dataTypeInput>;
    const i = await Inventory.findById(String(req.params.id)).lean<InventoryDoc>();
    if (!i) throw notFound("Listing not found");
    if (dataType === "VERIFIED" && i.status !== "approved") throw new AppError(409, "CONFLICT", "Only approved listings can be marked VERIFIED");
    const updated = await Inventory.findOneAndUpdate({ _id: i._id }, { $set: { dataType } }, { returnDocument: "after" }).lean<InventoryDoc>();
    await writeHistory(i._id, [{ field: "dataType", old: i.dataType ?? null, new: dataType }], req.user!.userId, i.version);
    await audit(req, { action: "inventory.data_type", entity: "inventory", entityId: i._id, before: { dataType: i.dataType ?? null }, after: { dataType }, reason });
    res.json({ data: toOwnerView(updated!) });
  });

  /** Admin calendar view with every hold/block, plus block/unblock with reason. */
  r.get("/inventory/:id/availability", async (req, res) => {
    const i = await Inventory.findById(String(req.params.id)).lean<InventoryDoc>();
    if (!i) throw notFound("Listing not found");
    const q = parseQuery(availabilityQuery, req);
    const blocks = await blocksFor([i._id], q.from, q.to);
    res.json({ data: { inventoryId: i._id, mode: i.availabilityMode ?? "on_request", days: computeDays(i, blocks, q.from, q.to), entries: blocks.map((b) => toHoldView(b as never)) } });
  });

  r.post("/inventory/:id/block", validateBody(blockInput), async (req, res) => {
    const i = await Inventory.exists({ _id: String(req.params.id) });
    if (!i) throw notFound("Listing not found");
    res.status(201).json({ data: await addBlock(req, String(req.params.id), req.body as z.infer<typeof blockInput>, "admin") });
  });

  r.delete("/inventory/:id/block/:blockId", async (req, res) => {
    res.json({ data: await removeBlock(req, String(req.params.id), String(req.params.blockId)) });
  });

  r.get("/duplicates", async (req, res) => {
    const q = parseQuery(z.object({ resolution: z.enum(["open", "confirmed", "dismissed"]).default("open") }), req);
    const items = await DuplicateFlag.find(allOf({ resolution: q.resolution }, await duplicateScope(cityScopeOf(req)))).sort({ score: -1, createdAt: -1 }).limit(200).lean();
    res.json({ data: items.map(({ _id, ...d }) => ({ flagId: String(_id), ...d })) });
  });

  r.post("/duplicates/:id/resolve", validateBody(z.object({ resolution: z.enum(["confirmed", "dismissed"]), note: z.string().trim().min(3, "Add a note").max(1000) })), async (req, res) => {
    const { resolution, note } = req.body as { resolution: "confirmed" | "dismissed"; note: string };
    const d = await DuplicateFlag.findOneAndUpdate(
      allOf({ _id: String(req.params.id), resolution: "open" }, await duplicateScope(cityScopeOf(req))),
      { $set: { resolution, note, resolvedBy: req.user!.userId, resolvedAt: new Date() } },
      { returnDocument: "after" },
    ).lean().catch(() => null);
    if (!d) throw notFound("Open duplicate flag not found");
    await audit(req, { action: `duplicate.${resolution}`, entity: "duplicate_flag", entityId: String(d._id), after: { entityA: d.entityA, entityB: d.entityB, resolution }, reason: note });
    res.json({ data: { flagId: String(d._id), resolution } });
  });

  return r;
}
