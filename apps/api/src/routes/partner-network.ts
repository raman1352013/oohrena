import { Router, type Request } from "express";
import { z } from "zod";
import {
  DOC_MIME,
  MAX_DOC_BYTES,
  MAX_OWNERSHIP_DOCS,
  PARTNER_CATEGORIES,
  RATE_VERSION_STATUSES,
  STARTER_SERVICE_ITEMS,
  assetOwnershipInput,
  can,
  ownershipVerifyInput,
  rateDecisionInput,
  rateOfferInput,
  rateProposalInput,
  rateSetLevelsInput,
  serviceItemCreateInput,
  serviceItemUpdateInput,
  type AssetOwnershipInput,
  type AssetOwnershipItem,
  type OwnershipVerifyInput,
  type PartnerCategory,
  type RateCardItem,
  type RateDecisionInput,
  type RateOfferInput,
  type RateProposalInput,
  type RateSetLevelsInput,
  type RateUnit,
  type ServiceItem as ServiceItemShape,
  type ServiceItemCreateInput,
  type ServiceItemUpdateInput,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { requireAuth as requireAuthed, requirePermission } from "../middleware/auth.js";
import type { Config } from "../config.js";
import { saveUpload } from "../lib/storage.js";
import { currentVendor, upload } from "../middleware/upload.js";
import { validateBody } from "../middleware/validate.js";
import { Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { OfficialPartnerApplication } from "../models/official-partner.js";
import { AssetOwnership, RateCard, ServiceItem } from "../models/partner-network.js";
import { allOf, byListing, byVendor, cityScopeOf, listingScope } from "../services/city-scope.js";
import { assertNotOwn } from "../services/own-work.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = any;
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const isVendor = (req: Request) => req.user!.role === "vendor";

/* =====================================================================
 * P-3 Service catalogue — /api/v1/service-catalogue
 * ===================================================================== */

const shapeItem = (d: Doc): ServiceItemShape => ({
  itemId: d._id,
  category: d.category,
  name: d.name,
  unit: d.unit,
  spec: d.spec,
  active: d.active,
  updatedAt: iso(d.updatedAt)!,
});

async function createItem(req: Request, input: ServiceItemCreateInput) {
  const nameKey = input.name.trim().toLowerCase();
  if (await ServiceItem.exists({ category: input.category, nameKey, unit: input.unit })) {
    throw conflict("This service already exists in the catalogue");
  }
  const itemId = await nextId("SVC");
  try {
    const doc = await ServiceItem.create({ _id: itemId, ...input, nameKey, createdBy: req.user!.userId });
    await audit(req, { action: "service_item.create", entity: "service_item", entityId: itemId, after: input });
    return doc.toObject();
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw conflict("This service already exists in the catalogue");
    throw e;
  }
}

export function serviceCatalogueRoutes() {
  const r = Router();
  const q = z.object({ category: z.enum(PARTNER_CATEGORIES).optional(), all: z.enum(["1"]).optional() });

  /** Vendors see active items only; staff can add ?all=1 to include deactivated ones. */
  r.get("/", requirePermission("catalogue.read"), async (req, res) => {
    const p = q.safeParse(req.query);
    if (!p.success) throw badRequest("Invalid filter", p.error.flatten());
    const filter: Record<string, unknown> = {};
    if (p.data.category) filter.category = p.data.category;
    if (isVendor(req) || !p.data.all) filter.active = true;
    const rows = await ServiceItem.find(filter as never).sort({ category: 1, name: 1 }).lean();
    res.json({ data: rows.map(shapeItem) });
  });

  r.post("/", requirePermission("catalogue.manage"), validateBody(serviceItemCreateInput), async (req, res) => {
    res.status(201).json({ data: shapeItem(await createItem(req, req.body as ServiceItemCreateInput)) });
  });

  /** Adds the starter items that aren't in the catalogue yet. */
  r.post("/starter", requirePermission("catalogue.manage"), async (req, res) => {
    const added: ServiceItemShape[] = [];
    for (const s of STARTER_SERVICE_ITEMS) {
      if (await ServiceItem.exists({ category: s.category, nameKey: s.name.toLowerCase(), unit: s.unit })) continue;
      added.push(shapeItem(await createItem(req, s)));
    }
    res.status(201).json({ data: added });
  });

  r.patch("/:id", requirePermission("catalogue.manage"), validateBody(serviceItemUpdateInput), async (req, res) => {
    const input = req.body as ServiceItemUpdateInput;
    const before = await ServiceItem.findById(String(req.params.id)).lean();
    if (!before) throw notFound("Service not found");
    const set: Record<string, unknown> = {};
    if (input.name !== undefined) {
      set.name = input.name;
      set.nameKey = input.name.toLowerCase();
    }
    if (input.spec !== undefined) set.spec = input.spec;
    if (input.active !== undefined) set.active = input.active;
    let after;
    try {
      after = await ServiceItem.findByIdAndUpdate(before._id, { $set: set }, { returnDocument: "after" }).lean();
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw conflict("This service already exists in the catalogue");
      throw e;
    }
    await audit(req, {
      action: "service_item.update",
      entity: "service_item",
      entityId: before._id,
      before: { name: before.name, spec: before.spec, active: before.active },
      after: { name: after!.name, spec: after!.spec, active: after!.active },
      reason: input.reason,
    });
    res.json({ data: shapeItem(after) });
  });

  return r;
}

/* =====================================================================
 * P-4 Rate cards — /api/v1/rate-cards
 * Four levels, versioned, never auto-approved; maker-checker between pricing and approval.
 * ===================================================================== */

/** Application states in which a partner may price services. */
const PRICING_APP_STATUSES = ["approved", "active"] as const;

async function shapeCards(rows: Doc[], forPartner: boolean): Promise<RateCardItem[]> {
  const items = await ServiceItem.find({ _id: { $in: [...new Set(rows.map((d) => d.itemId))] } }).lean();
  const byItem = new Map(items.map((i) => [i._id, i]));
  const vendors = forPartner ? [] : await Vendor.find({ _id: { $in: [...new Set(rows.map((d) => d.vendorId))] } }, { legalName: 1 }).lean();
  const byVendor = new Map(vendors.map((v) => [v._id, v.legalName]));
  return rows.map((d) => {
    const it = byItem.get(d.itemId);
    return {
      rateCardId: d._id,
      vendorId: d.vendorId,
      ...(forPartner ? {} : { vendorName: byVendor.get(d.vendorId) ?? d.vendorId }),
      applicationId: d.applicationId,
      category: d.category as PartnerCategory,
      itemId: d.itemId,
      itemName: it?.name ?? d.itemId,
      unit: (it?.unit ?? "per_piece") as RateUnit,
      spec: it?.spec ?? "",
      approvedVersion: d.approvedVersion ?? null,
      versions: (d.versions ?? []).map((v: Doc) => ({
        version: v.version,
        status: v.status,
        partnerBase: v.partnerBase,
        negotiated: v.negotiated ?? null,
        procurement: v.procurement ?? null,
        // Partners never see the client selling price.
        ...(forPartner ? {} : { clientSelling: v.clientSelling ?? null }),
        gstPct: v.gstPct,
        offers: (v.offers ?? []).map((o: Doc) => ({ side: o.side, amount: o.amount, note: o.note ?? null, by: o.by, at: iso(o.at)! })),
        pricedBy: v.pricedBy ?? null,
        decidedBy: v.decidedBy ?? null,
        decidedAt: iso(v.decidedAt),
        reason: v.reason ?? null,
        createdAt: iso(v.createdAt)!,
      })),
    };
  });
}

/** Loads a card the caller may see: partners only their own (others → 404). */
async function loadCard(req: Request) {
  const card = await RateCard.findById(String(req.params.id)).lean();
  if (!card) throw notFound("Rate card not found");
  if (isVendor(req)) {
    const v = await currentVendor(req);
    if (card.vendorId !== v._id) throw notFound("Rate card not found");
  }
  return card;
}

const latest = (card: Doc) => {
  const idx = (card.versions?.length ?? 0) - 1;
  if (idx < 0) throw conflict("This rate card has no version");
  return { idx, v: card.versions[idx] };
};

/** Compare-and-set on the latest version's status; 409 if someone else changed it first. */
async function updateLatest(card: Doc, idx: number, expected: string, update: Record<string, unknown>) {
  const updated = await RateCard.findOneAndUpdate(
    { _id: card._id, [`versions.${idx}.status`]: expected, [`versions.${idx + 1}`]: { $exists: false } } as never,
    update,
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw conflict("The rate card changed. Refresh and try again.");
  return updated;
}

export function rateCardRoutes() {
  const r = Router();
  const listQ = z.object({
    itemId: z.string().max(40).optional(),
    vendorId: z.string().max(40).optional(),
    status: z.enum(RATE_VERSION_STATUSES).optional(),
  });

  r.get("/", requirePermission("rates.read"), async (req, res) => {
    const p = listQ.safeParse(req.query);
    if (!p.success) throw badRequest("Invalid filter", p.error.flatten());
    const filter: Record<string, unknown> = {};
    if (isVendor(req)) filter.vendorId = (await currentVendor(req))._id;
    else if (p.data.vendorId) filter.vendorId = p.data.vendorId;
    if (p.data.itemId) filter.itemId = p.data.itemId;
    let rows = await RateCard.find(allOf(filter, await byVendor(cityScopeOf(req))) as never).sort({ updatedAt: -1 }).limit(500).lean();
    if (p.data.status) rows = rows.filter((d) => d.versions[d.versions.length - 1]?.status === p.data.status);
    res.json({ data: await shapeCards(rows, isVendor(req)) });
  });

  /**
   * Like-for-like comparison: approved current rates of every partner for ONE catalogue item
   * (same service, unit and spec), cheapest procurement first. Staff only.
   */
  r.get("/compare", requirePermission("rates.negotiate"), async (req, res) => {
    const itemId = z.string().min(1).max(40).safeParse(req.query.itemId);
    if (!itemId.success) throw badRequest("Choose a service", { fieldErrors: { itemId: ["Choose a service"] } });
    const item = await ServiceItem.findById(itemId.data).lean();
    if (!item) throw notFound("Service not found");
    const rows = await RateCard.find(allOf({ itemId: item._id, approvedVersion: { $ne: null } }, await byVendor(cityScopeOf(req))) as never).lean();
    const cards = await shapeCards(rows, false);
    const out = cards
      .map((c) => ({ ...c, current: c.versions.find((v) => v.version === c.approvedVersion)! }))
      .sort((a, b) => (a.current.procurement ?? 0) - (b.current.procurement ?? 0))
      .map(({ versions: _v, ...c }) => c);
    res.json({ data: { item: shapeItem(item), rates: out } });
  });

  r.get("/:id", requirePermission("rates.read"), async (req, res) => {
    const card = await loadCard(req);
    res.json({ data: (await shapeCards([card], isVendor(req)))[0] });
  });

  /** Partner proposes a base rate for a catalogue item in its approved/active category (new version). */
  r.post("/", requirePermission("rates.propose"), validateBody(rateProposalInput), async (req, res) => {
    const input = req.body as RateProposalInput;
    const v = await currentVendor(req);
    const app = await OfficialPartnerApplication.findOne({ _id: input.applicationId, vendorId: v._id }).lean();
    if (!app) throw notFound("Application not found");
    if (!(PRICING_APP_STATUSES as readonly string[]).includes(app.status)) {
      throw conflict("Rates can be proposed once the partner application is approved");
    }
    const item = await ServiceItem.findById(input.itemId).lean();
    if (!item || !item.active) throw notFound("Service not found");
    if (item.category !== app.category) throw badRequest("This service belongs to a different partner category", { fieldErrors: { itemId: ["Wrong category"] } });

    const now = new Date();
    const version = (n: number) => ({
      version: n,
      status: "negotiating",
      partnerBase: input.partnerBase,
      gstPct: input.gstPct,
      offers: [{ side: "partner", amount: input.partnerBase, note: input.note ?? null, by: req.user!.userId, at: now }],
      createdBy: req.user!.userId,
      createdAt: now,
    });

    const existing = await RateCard.findOne({ applicationId: app._id, itemId: item._id }).lean();
    let card;
    if (!existing) {
      const rateCardId = await nextId("RTC");
      try {
        card = (await RateCard.create({ _id: rateCardId, vendorId: v._id, applicationId: app._id, category: app.category, itemId: item._id, versions: [version(1)] })).toObject();
      } catch (e) {
        if ((e as { code?: number }).code === 11000) throw conflict("A rate for this service already exists. Refresh and try again.");
        throw e;
      }
    } else {
      const { idx, v: last } = latest(existing);
      if (last.status === "negotiating" || last.status === "pending_approval") {
        throw conflict("This service already has a rate under negotiation");
      }
      card = await updateLatest(existing, idx, last.status, { $push: { versions: version(last.version + 1) } });
    }
    const n = card.versions[card.versions.length - 1]!.version;
    await audit(req, {
      action: "rate_card.propose",
      entity: "rate_card",
      entityId: card._id,
      after: { itemId: item._id, version: n, partnerBase: input.partnerBase, gstPct: input.gstPct },
    });
    res.status(existing ? 200 : 201).json({ data: (await shapeCards([card], true))[0] });
  });

  /** Negotiation message with an offer, from the partner or from OOHRENA. Kept as history. */
  r.post("/:id/offers", requireAuthed, validateBody(rateOfferInput), async (req, res) => {
    const vendorSide = isVendor(req);
    if (!can(req.user!.role, vendorSide ? "rates.propose" : "rates.negotiate")) throw forbidden();
    const card = await loadCard(req);
    const { idx, v } = latest(card);
    if (v.status !== "negotiating") throw new AppError(409, "INVALID_TRANSITION", "Offers can be made only while negotiating");
    const input = req.body as RateOfferInput;
    const offer = { side: vendorSide ? "partner" : "oohrena", amount: input.amount, note: input.note ?? null, by: req.user!.userId, at: new Date() };
    const updated = await updateLatest(card, idx, "negotiating", { $push: { [`versions.${idx}.offers`]: offer } });
    await audit(req, { action: "rate_card.offer", entity: "rate_card", entityId: card._id, after: { version: v.version, side: offer.side, amount: offer.amount } });
    res.json({ data: (await shapeCards([updated], vendorSide))[0] });
  });

  /** OOHRENA records the agreed (negotiated), procurement and client selling levels → Pending approval. */
  r.post("/:id/levels", requirePermission("rates.negotiate"), validateBody(rateSetLevelsInput), async (req, res) => {
    const card = await loadCard(req);
    const { idx, v } = latest(card);
    if (v.status !== "negotiating") throw new AppError(409, "INVALID_TRANSITION", "Levels can be set only while negotiating");
    const input = req.body as RateSetLevelsInput;
    const updated = await updateLatest(card, idx, "negotiating", {
      $set: {
        [`versions.${idx}.negotiated`]: input.negotiated,
        [`versions.${idx}.procurement`]: input.procurement,
        [`versions.${idx}.clientSelling`]: input.clientSelling,
        [`versions.${idx}.pricedBy`]: req.user!.userId,
        [`versions.${idx}.status`]: "pending_approval",
      },
    });
    await audit(req, {
      action: "rate_card.price",
      entity: "rate_card",
      entityId: card._id,
      before: { version: v.version, status: "negotiating", partnerBase: v.partnerBase },
      after: { version: v.version, status: "pending_approval", ...input },
    });
    res.json({ data: (await shapeCards([updated], false))[0] });
  });

  /** Central Admin approves or rejects. The person who priced it can't approve it (maker-checker). */
  r.post("/:id/decision", requirePermission("rates.approve"), validateBody(rateDecisionInput), async (req, res) => {
    const card = await loadCard(req);
    const { idx, v } = latest(card);
    if (v.status !== "pending_approval") throw new AppError(409, "INVALID_TRANSITION", "Only a rate pending approval can be decided");
    const input = req.body as RateDecisionInput;
    if (v.pricedBy === req.user!.userId) throw forbidden("The person who set the prices can't approve them");

    const set: Record<string, unknown> = {
      [`versions.${idx}.decidedBy`]: req.user!.userId,
      [`versions.${idx}.decidedAt`]: new Date(),
      [`versions.${idx}.reason`]: input.reason ?? null,
    };
    if (input.decision === "approve") {
      const app = await OfficialPartnerApplication.findById(card.applicationId, { status: 1 }).lean();
      if (!app || !(PRICING_APP_STATUSES as readonly string[]).includes(app.status)) {
        throw conflict("The partner application is no longer approved or active");
      }
      set[`versions.${idx}.status`] = "approved";
      set.approvedVersion = v.version;
      const prev = card.versions.findIndex((x: Doc) => x.version === card.approvedVersion);
      if (prev >= 0) set[`versions.${prev}.status`] = "superseded";
    } else {
      set[`versions.${idx}.status`] = "rejected";
    }
    const updated = await updateLatest(card, idx, "pending_approval", { $set: set });
    await audit(req, {
      action: `rate_card.${input.decision === "approve" ? "approved" : "rejected"}`,
      entity: "rate_card",
      entityId: card._id,
      before: { version: v.version, status: "pending_approval", approvedVersion: card.approvedVersion ?? null },
      after: { version: v.version, status: set[`versions.${idx}.status`], approvedVersion: updated.approvedVersion ?? null },
      ...(input.reason ? { reason: input.reason } : {}),
    });
    res.json({ data: (await shapeCards([updated], false))[0] });
  });

  return r;
}

/** The approved rate a work order will use (P-5/P-6): procurement + client selling of the current version. */
export async function approvedRate(applicationId: string, itemId: string) {
  const card = await RateCard.findOne({ applicationId, itemId, approvedVersion: { $ne: null } }).lean();
  if (!card) return null;
  const v = card.versions.find((x) => x.version === card.approvedVersion);
  return v ? { rateCardId: card._id, version: v.version, procurement: v.procurement!, clientSelling: v.clientSelling!, gstPct: v.gstPct } : null;
}

/* =====================================================================
 * P-2 Asset owner vs listing vendor — /api/v1/asset-ownership
 * ===================================================================== */

function shapeOwnership(inv: Doc, d: Doc): AssetOwnershipItem {
  const allClearVendorId =
    d.allClearBy === "owner" ? (d.ownerVendorId ?? null) : d.listingVendorId;
  return {
    inventoryId: inv._id,
    title: inv.title,
    city: inv.city,
    listingVendorId: d.listingVendorId,
    ownerType: d.ownerType,
    ownerName: d.ownerName ?? null,
    ownerVendorId: d.ownerVendorId ?? null,
    ownerContact: d.ownerContact ?? null,
    authorisationRef: d.authorisationRef ?? null,
    authorisedUntil: d.authorisedUntil ? new Date(d.authorisedUntil).toISOString().slice(0, 10) : null,
    allClearBy: d.allClearBy,
    allClearVendorId,
    status: d.status,
    note: d.note ?? null,
    documents: ((d.documents ?? []) as { fileId: string; uploadedAt: Date }[]).map((x) => ({ fileId: x.fileId, uploadedAt: iso(x.uploadedAt)! })),
    updatedAt: iso(d.updatedAt)!,
  };
}

/**
 * Who must give the Layer 2 All Clear for a site (P-9). Until ownership is verified, the listing vendor.
 * Returns null when a verified third-party owner must give it but isn't on OOHRENA (Admin follows up).
 */
export async function allClearVendorFor(inventoryId: string): Promise<string | null> {
  const inv = await Inventory.findById(inventoryId, { vendorId: 1 }).lean();
  if (!inv) return null;
  const o = await AssetOwnership.findById(inventoryId).lean();
  if (!o || o.status !== "verified" || o.allClearBy === "listing_vendor") return inv.vendorId;
  return o.ownerVendorId ?? null;
}

/** Fields a document backs: when one changes, the old documents no longer prove the new declaration. */
const OWNERSHIP_KEY_FIELDS = ["ownerType", "ownerName", "ownerVendorId", "authorisationRef", "authorisedUntil"] as const;

export function assetOwnershipRoutes(cfg: Config) {
  const r = Router();

  /** Vendor: own listings with their ownership declaration (null = not declared yet). */
  r.get("/me", requirePermission("ownership.declare"), async (req, res) => {
    const v = await currentVendor(req);
    const inv = await Inventory.find({ vendorId: v._id }, { title: 1, city: 1, status: 1 }).sort({ createdAt: -1 }).limit(1000).lean();
    const rows = await AssetOwnership.find({ _id: { $in: inv.map((i) => i._id) } }).lean();
    const by = new Map(rows.map((o) => [o._id, o]));
    res.json({
      data: inv.map((i) => ({
        inventoryId: i._id,
        title: i.title,
        city: i.city,
        ownership: by.has(i._id) ? shapeOwnership(i, by.get(i._id)) : null,
      })),
    });
  });

  /** F7: approved (live) listings with no ownership declaration — approved before the T-015 gate. Staff only. */
  r.get("/undeclared", requirePermission("ownership.read"), async (req, res) => {
    if (req.user!.role === "vendor") throw notFound();
    const live = await Inventory.find(allOf({ status: "approved" }, listingScope(cityScopeOf(req))) as never, { title: 1, city: 1, vendorId: 1 }).sort({ vendorId: 1 }).limit(5000).lean();
    const declared = new Set((await AssetOwnership.find({ _id: { $in: live.map((i) => i._id) } }).select("_id").lean()).map((o) => o._id));
    res.json({ data: live.filter((i) => !declared.has(i._id)).map((i) => ({ inventoryId: i._id, title: i.title, city: i.city, vendorId: i.vendorId })) });
  });

  /** Vendor declares who owns the site. Any change goes back to "declared" for re-verification. */
  r.put("/me/:inventoryId", requirePermission("ownership.declare"), validateBody(assetOwnershipInput), async (req, res) => {
    const v = await currentVendor(req);
    const inv = await Inventory.findOne({ _id: String(req.params.inventoryId), vendorId: v._id }, { title: 1, city: 1, vendorId: 1 }).lean();
    if (!inv) throw notFound("Listing not found");
    const input = req.body as AssetOwnershipInput;
    const set: Record<string, unknown> = {
      listingVendorId: v._id,
      ownerType: input.ownerType,
      status: "declared",
      note: null,
      verifiedBy: null,
      verifiedAt: null,
      declaredBy: req.user!.userId,
      ownerName: null,
      ownerVendorId: null,
      ownerContact: null,
      authorisationRef: null,
      authorisedUntil: null,
      allClearBy: "listing_vendor",
    };
    if (input.ownerType === "third_party") {
      if (input.ownerVendorId) {
        if (input.ownerVendorId === v._id) throw badRequest("You are the owner; choose \"I own this site\"", { fieldErrors: { ownerVendorId: ["That's your own Vendor ID"] } });
        if (!(await Vendor.exists({ _id: input.ownerVendorId }))) throw badRequest("No vendor with this ID", { fieldErrors: { ownerVendorId: ["No vendor with this ID"] } });
      }
      Object.assign(set, {
        ownerName: input.ownerName,
        ownerVendorId: input.ownerVendorId ?? null,
        ownerContact: input.ownerContact ?? null,
        authorisationRef: input.authorisationRef,
        authorisedUntil: new Date(`${input.authorisedUntil}T00:00:00.000Z`),
        allClearBy: input.allClearBy,
      });
    }
    const before = await AssetOwnership.findById(inv._id).lean();
    // G-08: a different owner or authorisation needs its own document again.
    const same = (a: unknown, b: unknown) => (a instanceof Date ? a.getTime() : a ?? null) === (b instanceof Date ? b.getTime() : b ?? null);
    const keyChanged = !before || OWNERSHIP_KEY_FIELDS.some((k) => !same((before as Record<string, unknown>)[k], set[k]));
    if (keyChanged) set.documents = [];
    const after = await AssetOwnership.findByIdAndUpdate(inv._id, { $set: set }, { upsert: true, returnDocument: "after" }).lean();
    await audit(req, {
      action: "asset_ownership.declare",
      entity: "inventory",
      entityId: inv._id,
      before: before ? { ownerType: before.ownerType, ownerName: before.ownerName, allClearBy: before.allClearBy, status: before.status } : null,
      after: { ownerType: after!.ownerType, ownerName: after!.ownerName, ownerVendorId: after!.ownerVendorId, allClearBy: after!.allClearBy },
    });
    res.json({ data: shapeOwnership(inv, after) });
  });

  /**
   * G-08: vendor attaches an ownership / authorisation document (PDF, JPG or PNG, encrypted at rest) to the
   * declaration. A verified or rejected declaration goes back to "declared" for a fresh check.
   */
  r.post("/me/:inventoryId/documents", requirePermission("ownership.declare"), upload.single("file"), async (req, res) => {
    const v = await currentVendor(req);
    const inv = await Inventory.findOne({ _id: String(req.params.inventoryId), vendorId: v._id }, { title: 1, city: 1, vendorId: 1 }).lean();
    if (!inv) throw notFound("Listing not found");
    if (!req.file) throw badRequest("Attach the ownership document", { fieldErrors: { file: ["Ownership document is required"] } });
    const o = await AssetOwnership.findById(inv._id).lean();
    if (!o) throw new AppError(409, "CONFLICT", "Declare who owns the site before attaching a document");
    if ((o.documents ?? []).length >= MAX_OWNERSHIP_DOCS) throw new AppError(409, "CONFLICT", `Up to ${MAX_OWNERSHIP_DOCS} documents per site`);
    const stored = await saveUpload(cfg, req.file.buffer, {
      kind: "ownership_document", allowed: DOC_MIME, maxBytes: MAX_DOC_BYTES, encryptAtRest: true,
      ownerUserId: req.user!.userId, vendorId: v._id, originalName: req.file.originalname,
    });
    const after = await AssetOwnership.findByIdAndUpdate(
      inv._id,
      {
        $push: { documents: { fileId: stored._id, uploadedAt: new Date(), uploadedBy: req.user!.userId } },
        $set: { status: "declared", note: null, verifiedBy: null, verifiedAt: null },
      },
      { returnDocument: "after" },
    ).lean();
    await audit(req, {
      action: "asset_ownership.document.add",
      entity: "inventory",
      entityId: inv._id,
      before: { status: o.status, documents: (o.documents ?? []).length },
      after: { status: "declared", fileId: stored._id, documents: after!.documents.length },
    });
    res.status(201).json({ data: shapeOwnership(inv, after) });
  });

  /** Staff queue. */
  r.get("/", requirePermission("ownership.read"), async (req, res) => {
    if (isVendor(req)) throw notFound();
    const p = z.object({ status: z.enum(["declared", "verified", "rejected"]).optional(), inventoryId: z.string().trim().max(40).optional() }).safeParse(req.query);
    if (!p.success) throw badRequest("Invalid filter", p.error.flatten());
    const rows = await AssetOwnership.find(allOf(p.data.status ? { status: p.data.status } : {}, p.data.inventoryId ? { _id: p.data.inventoryId } : {}, await byListing(cityScopeOf(req), "_id")) as never).sort({ updatedAt: 1 }).limit(500).lean();
    const inv = await Inventory.find({ _id: { $in: rows.map((o) => o._id) } }, { title: 1, city: 1 }).lean();
    const by = new Map(inv.map((i) => [i._id, i]));
    res.json({ data: rows.filter((o) => by.has(o._id)).map((o) => shapeOwnership(by.get(o._id), o)) });
  });

  r.post("/:inventoryId/verify", requirePermission("ownership.verify"), validateBody(ownershipVerifyInput), async (req, res) => {
    const input = req.body as OwnershipVerifyInput;
    const id = String(req.params.inventoryId);
    const o = await AssetOwnership.findById(id).lean();
    if (!o) throw notFound("No ownership declaration for this listing");
    if (o.status !== "declared") throw new AppError(409, "INVALID_TRANSITION", "Only a new declaration can be verified");
    assertNotOwn(req, o.declaredBy);
    if (input.result === "verified" && !(o.documents ?? []).length) throw new AppError(409, "CONFLICT", "No ownership document attached yet; the vendor must upload one before it can be verified");
    const after = await AssetOwnership.findOneAndUpdate(
      { _id: id, status: "declared" },
      { $set: { status: input.result, note: input.note ?? null, verifiedBy: req.user!.userId, verifiedAt: new Date() } },
      { returnDocument: "after" },
    ).lean();
    if (!after) throw conflict("The declaration changed. Refresh and try again.");
    await audit(req, {
      action: `asset_ownership.${input.result}`,
      entity: "inventory",
      entityId: id,
      before: { status: "declared" },
      after: { status: input.result, ownerType: o.ownerType, allClearBy: o.allClearBy },
      ...(input.note ? { reason: input.note } : {}),
    });
    const inv = await Inventory.findById(id, { title: 1, city: 1 }).lean();
    res.json({ data: shapeOwnership(inv, after) });
  });

  return r;
}
