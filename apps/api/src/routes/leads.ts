import { Router } from "express";
import { z } from "zod";
import { can, LEAD_SOURCES, LEAD_STATUSES, capacityFor, daysInclusive, fromDay, leadCreateInput, minDaysFor, toDay, type LeadCreateInput } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { chosenCity } from "../lib/city-resolver.js";
import { AppError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { requirePermission } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Shortlist } from "../models/availability.js";
import { Client, User } from "../models/foundation.js";
import { DuplicateFlag, Inventory, type InventoryDoc } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { Quote } from "../models/booking.js";
import { publicListings } from "../services/public-listing.js";
import { cityVisibilityFilter, withCityFilter } from "../services/cities.js";
import { stageOfLeads } from "../services/campaign-stages.js";
import { notify } from "../services/notifications.js";
import { summariesFor } from "../services/availability.js";
import { allOf, cityScopeOf, duplicateScope, recordScope } from "../services/city-scope.js";

type LeadDoc = { _id: string; source: string; clientId?: string | null; inventoryIds: string[]; city?: string | null; category?: string | null; from: Date; to: Date; qty: number; budget?: number | null; requirement: string; status: string; contact?: { name?: string; email?: string; mobile?: string; company?: string } | null; createdAt: Date; updatedAt: Date };
const view = (l: LeadDoc, admin = false) => ({
  leadId: l._id, source: l.source, status: l.status, inventoryIds: l.inventoryIds, city: l.city ?? null, category: l.category ?? null,
  from: fromDay(l.from.getTime()), to: fromDay(l.to.getTime()), qty: l.qty, budget: l.budget ?? null, requirement: l.requirement,
  createdAt: l.createdAt, updatedAt: l.updatedAt,
  ...(admin ? { clientId: l.clientId ?? null, contact: l.contact ?? null } : {}),
});

/** Module 1: a client submits a requirement and gets a unique Lead ID. Leads go to the central admin inbox — never straight to a vendor. */
export function leadRoutes() {
  const r = Router();

  r.post("/", requirePermission("leads.create"), validateBody(leadCreateInput), async (req, res) => {
    if (req.user!.role !== "client") throw forbidden("Only client accounts can submit inquiries here");
    const input = req.body as LeadCreateInput;
    const client = await Client.findById(req.user!.orgId).lean();
    if (!client) throw notFound("Client profile not found");
    const ids = [...new Set(input.inventoryIds)];
    if (ids.length) {
      const items = await Inventory.find(withCityFilter({ _id: { $in: ids }, status: "approved" }, await cityVisibilityFilter(req.user!.role))).lean<InventoryDoc[]>();
      const missing = ids.filter((id) => !items.some((i) => i._id === id));
      if (missing.length) throw new AppError(409, "CONFLICT", `These items are not available on the marketplace: ${missing.join(", ")}`);
      const demo = items.filter((i) => i.dataType !== "VERIFIED");
      if (demo.length) throw new AppError(409, "CONFLICT", `Demo / sample inventory can't be quoted or booked: ${demo.map((d) => d._id).join(", ")}`);
      // Live test 17 Dec: quantity within what the site has (P6), the media's minimum period, and not fully booked (C2).
      const qty = ids.length === 1 ? input.qty : 1;
      const short = items.filter((i) => minDaysFor(i.category) > daysInclusive(input.from, input.to));
      if (short.length) {
        const min = Math.max(...short.map((i) => minDaysFor(i.category)));
        throw badRequest(`This media is booked for at least ${min} days`, { fieldErrors: { to: [`Book at least ${min} days`] } });
      }
      if (ids.length === 1) {
        const { capacity, unitLabel } = capacityFor(items[0]!.category, items[0]!.quantity, items[0]!.attributes as Record<string, unknown>);
        if (qty > capacity) throw badRequest(`Only ${capacity} ${unitLabel} available`, { fieldErrors: { qty: [`Only ${capacity} available`] } });
      }
      const summaries = await summariesFor(items, input.from, input.to, qty);
      const booked = items.filter((i) => summaries.get(i._id)?.state === "unavailable");
      if (booked.length) {
        throw new AppError(409, "CONFLICT", `${booked.map((b) => b.title).join(", ")} ${booked.length > 1 ? "are" : "is"} booked for these dates. Choose other dates.`, { fieldErrors: { from: ["Booked for these dates"] } });
      }
    }
    const at = input.city ? await chosenCity(input.city, { stateCode: input.stateCode }) : null;
    const user = await User.findById(req.user!.userId).lean();
    const leadId = await nextId("LD");
    const lead = await Lead.create({
      _id: leadId, source: "web", clientId: client._id, createdBy: req.user!.userId, inventoryIds: ids, city: at?.city ?? null, stateCode: at?.stateCode ?? null, category: input.category ?? null,
      from: new Date(toDay(input.from)), to: new Date(toDay(input.to)), qty: input.qty, budget: input.budget ?? null, requirement: input.requirement, status: "new",
      contact: { name: user?.fullName, email: user?.email, mobile: user?.mobile, company: client.companyName },
    });
    // Duplicate inquiry check: same client, overlapping dates, any shared item, still open → flag for Admin (not blocked).
    const dup = ids.length ? await Lead.findOne({
      _id: { $ne: leadId }, clientId: client._id, inventoryIds: { $in: ids }, status: { $in: ["new", "under_review", "assigned", "quoted"] },
      from: { $lte: lead.to }, to: { $gte: lead.from },
    }).select("_id").lean() : null;
    if (dup) {
      const [a, b] = [dup._id, leadId].sort() as [string, string];
      await DuplicateFlag.updateOne({ entityType: "lead", entityA: a, entityB: b }, { $setOnInsert: { entityType: "lead", entityA: a, entityB: b, score: 0.7, reasons: ["Same client, overlapping dates and media"], resolution: "open" } }, { upsert: true });
    }
    await audit(req, { action: "lead.create", entity: "lead", entityId: leadId, after: { source: "web", inventoryIds: ids, from: input.from, to: input.to, possibleDuplicateOf: dup?._id ?? null } });
    const admins = await User.find({ role: "admin" }).select("_id email mobile").lean();
    const recipients = [
      { userId: req.user!.userId, email: user?.email, mobile: user?.mobile },
      ...admins.map((a) => ({ userId: a._id, email: a.email, mobile: a.mobile })),
    ];
    await notify("lead.created", recipients, { leadId, requirement: input.requirement });
    res.status(201).json({ data: { ...view(lead.toObject() as LeadDoc), possibleDuplicateOf: dup?._id ?? null } });
  });

  r.get("/", requirePermission("leads.read"), async (req, res) => {
    if (req.user!.role !== "client") throw forbidden();
    const items = await Lead.find({ clientId: req.user!.orgId }).sort({ createdAt: -1 }).limit(200).lean<LeadDoc[]>();
    // F4: a lead whose quote the client approved shows that until Admin books it. #27: a site inquiry takes its city from the sites.
    const approved = new Set((await Quote.find({ leadId: { $in: items.map((l) => l._id) }, status: "approved" }).select("leadId").lean()).map((q) => q.leadId));
    const siteRows = await Inventory.find({ _id: { $in: items.flatMap((l) => l.inventoryIds) } }).select("_id city title").lean();
    const siteCity = new Map(siteRows.map((i) => [i._id, i.city as string]));
    const siteTitle = new Map(siteRows.map((i) => [i._id, i.title as string]));
    const stages = await stageOfLeads(items.map((l) => l._id));
    res.json({
      data: items.map((l) => ({
        ...view(l),
        campaignId: stages.get(l._id)?.campaignId ?? null,
        stage: stages.get(l._id)?.stage ?? null,
        city: l.city ?? ([...new Set(l.inventoryIds.map((id) => siteCity.get(id)).filter(Boolean))].join(", ") || null),
        quoteApproved: l.status === "quoted" && approved.has(l._id),
        // Test report 14 Dec: the client couldn't tell which site an inquiry was for.
        sites: l.inventoryIds.map((id) => ({ inventoryId: id, title: siteTitle.get(id) ?? null })),
      })),
    });
  });

  /** Own lead only for clients (another client's ID → 404); Admin sees all. */
  r.get("/:id", requirePermission("leads.read"), async (req, res) => {
    const l = await Lead.findById(String(req.params.id)).lean<LeadDoc>();
    const isAdmin = can(req.user!.role, "deals.read");
    if (!l || (!isAdmin && (req.user!.role !== "client" || l.clientId !== req.user!.orgId))) throw notFound("Lead not found");
    const items = await Inventory.find({ _id: { $in: l.inventoryIds } }).lean<InventoryDoc[]>();
    // Live test 17 Dec (C3): a site inquiry takes its city from the sites, as in the list.
    const city = l.city ?? ([...new Set(items.map((i) => i.city as string).filter(Boolean))].join(", ") || null);
    res.json({ data: { ...view(l, isAdmin), city, items: await publicListings(items.filter((i) => i.status === "approved")) } });
  });
  return r;
}

/** Module 3 (inbox read side): every lead from every source in one queue. Assignment and quoting come next. */
export function adminLeadRoutes() {
  const r = Router();
  r.get("/leads", requirePermission("deals.read"), async (req, res) => {
    const q = parseQuery(z.object({
      status: z.enum(LEAD_STATUSES).optional(), source: z.enum(LEAD_SOURCES).optional(),
      page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50),
    }), req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.source) filter.source = q.source;
    const where = allOf(filter, recordScope(cityScopeOf(req)));
    const [items, total] = await Promise.all([
      Lead.find(where).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean<LeadDoc[]>(),
      Lead.countDocuments(where),
    ]);
    const dups = await DuplicateFlag.find(allOf({ entityType: "lead", resolution: "open", $or: [{ entityA: { $in: items.map((i) => i._id) } }, { entityB: { $in: items.map((i) => i._id) } }] }, await duplicateScope({ own: req.user!.cityIds ?? null, asked: null }))).lean();
    res.json({ data: { items: items.map((l) => ({ ...view(l, true), possibleDuplicates: dups.filter((d) => d.entityA === l._id || d.entityB === l._id).map((d) => (d.entityA === l._id ? d.entityB : d.entityA)) })), total, page: q.page, pageSize: q.pageSize } });
  });
  return r;
}

/** Module 1: the client's shortlist (compare via GET /inventory/compare?ids=). */
export function shortlistRoutes() {
  const r = Router();
  r.use(requirePermission("shortlist.manage"));
  const load = async (clientId: string) => {
    const s = await Shortlist.findOne({ clientId }).lean();
    const ids = (s?.items ?? []).map((i) => i.inventoryId);
    const inv = await Inventory.find({ _id: { $in: ids } }).lean<InventoryDoc[]>();
    const shown = await publicListings(inv.filter((x) => x.status === "approved"));
    return (s?.items ?? []).map((it) => {
      // Items that were suspended or withdrawn stay visible as unavailable instead of silently vanishing.
      return { inventoryId: it.inventoryId, addedAt: it.addedAt, listing: shown.find((x) => x.inventoryId === it.inventoryId) ?? null };
    });
  };
  r.get("/", async (req, res) => res.json({ data: await load(req.user!.orgId!) }));
  r.post("/", validateBody(z.object({ inventoryId: z.string().trim().min(1).max(30) })), async (req, res) => {
    const { inventoryId } = req.body as { inventoryId: string };
    if (!(await Inventory.exists(withCityFilter({ _id: inventoryId, status: "approved" }, await cityVisibilityFilter(req.user!.role))))) throw notFound("Listing not found");
    const s = await Shortlist.findOne({ clientId: req.user!.orgId }).lean();
    if ((s?.items.length ?? 0) >= 50) throw new AppError(409, "CONFLICT", "Your shortlist can hold up to 50 items");
    await Shortlist.updateOne(
      { clientId: req.user!.orgId, "items.inventoryId": { $ne: inventoryId } },
      { $push: { items: { inventoryId, addedAt: new Date() } }, $setOnInsert: { clientId: req.user!.orgId } },
      { upsert: true },
    ).catch((e: { code?: number }) => { if (e.code !== 11000) throw e; }); // already shortlisted → no-op
    res.status(201).json({ data: await load(req.user!.orgId!) });
  });
  r.delete("/:inventoryId", async (req, res) => {
    await Shortlist.updateOne({ clientId: req.user!.orgId }, { $pull: { items: { inventoryId: String(req.params.inventoryId) } } });
    res.json({ data: await load(req.user!.orgId!) });
  });
  return r;
}
