import type { Request } from "express";
import type { z } from "zod";
import {
  DEFAULT_QUOTE_VALIDITY_DAYS, QUOTE_SERVICE_TYPE_LABEL, computeQuoteTotals, dayIST, defaultBillableUnits, fromDay, quoteCreateInput, quoteItemInput,
  rupees, serviceLineAmount, toDay, todayIST,
  type PricingUnit, type QuoteServiceInput,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { renderPdf, pdfMoney, pdfRate, type PdfBlock } from "../lib/pdf.js";
import { LeadAssignment, Quote } from "../models/booking.js";
import { cityIdsOfListings } from "../models/city-link.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { OfficialPartnerApplication } from "../models/official-partner.js";
import { RateCard, ServiceItem } from "../models/partner-network.js";
import { currentMediaRates } from "./media-rates.js";
import { placeHold, releaseHoldIds } from "./availability.js";
import { notify } from "./notifications.js";
import { getSetting } from "./settings.js";

type ItemIn = z.infer<typeof quoteItemInput>;
export type QuoteDoc = {
  _id: string; quoteNo: string; version: number; leadId: string; clientId?: string | null; status: string; validUntil: Date;
  items: { inventoryId: string; vendorId: string; title: string; category: string; city: string; pricingUnit: string; from: Date; to: Date; qty: number; rate: number; mediaRateVersion?: number | null; billableUnits: number; production: number; installation: number; media: number; lineTotal: number; vendorCost: number; description?: string | null }[];
  services?: QuoteServiceLine[];
  mediaTotal: number; productionTotal: number; installationTotal: number; servicesTotal?: number; subtotal: number; serviceFeePct: number; serviceFee: number; taxable: number; cgst: number; sgst: number; gst: number; total: number;
  currency: string; terms?: string | null; holdIds: string[]; releasedAt?: Date | null; decision?: string | null; decisionComment?: string | null; decidedAt?: Date | null; createdAt: Date; updatedAt: Date;
};

export type QuoteServiceLine = {
  lineId: string; category: string; itemId: string; itemName: string; unit: string; spec: string; rateCardId: string; rateVersion: number;
  applicationId: string; partnerVendorId: string; inventoryId?: string | null; qty: number; unitPrice: number; procurement: number; gstPct: number;
  amount: number; cost: number; description?: string | null;
};

/** Service lines back to their input form (re-priced from the partner's current approved rate). */
export const serviceInputsOf = (q: Pick<QuoteDoc, "services">): QuoteServiceInput[] =>
  (q.services ?? []).map((l) => ({ rateCardId: l.rateCardId, qty: l.qty, ...(l.inventoryId ? { inventoryId: l.inventoryId } : {}), ...(l.description ? { description: l.description } : {}) }));

/** Released quotes past their validity date read as Expired, even before any job updates them. */
export const effectiveStatus = (q: Pick<QuoteDoc, "status" | "validUntil">) =>
  q.status === "released" && toDay(fromDay(q.validUntil.getTime())) < toDay(todayIST()) ? "expired" : q.status;

/** Client sees what the service is and its price; staff also see the partner, rate version and procurement cost. */
export const serviceLineView = (l: QuoteServiceLine, audience: "admin" | "client") => ({
  lineId: l.lineId, type: QUOTE_SERVICE_TYPE_LABEL[l.category as keyof typeof QUOTE_SERVICE_TYPE_LABEL] ?? l.category, itemName: l.itemName,
  unit: l.unit, spec: l.spec, inventoryId: l.inventoryId ?? null, qty: l.qty, unitPrice: l.unitPrice, amount: l.amount, description: l.description ?? null,
  ...(audience === "admin"
    ? { category: l.category, itemId: l.itemId, rateCardId: l.rateCardId, rateVersion: l.rateVersion, applicationId: l.applicationId, partnerVendorId: l.partnerVendorId, procurement: l.procurement, cost: l.cost, gstPct: l.gstPct }
    : {}),
});

export function quoteView(q: QuoteDoc, audience: "admin" | "client") {
  const vendorCost = q.items.reduce((a, i) => a + i.vendorCost, 0);
  const servicesCost = (q.services ?? []).reduce((a, l) => a + l.cost, 0);
  return {
    quoteId: q._id, quoteNo: q.quoteNo, version: q.version, leadId: q.leadId, status: effectiveStatus(q),
    validUntil: fromDay(q.validUntil.getTime()), currency: q.currency, terms: q.terms ?? null,
    items: q.items.map((i) => ({
      inventoryId: i.inventoryId, title: i.title, category: i.category, city: i.city, pricingUnit: i.pricingUnit,
      from: fromDay(i.from.getTime()), to: fromDay(i.to.getTime()), qty: i.qty, rate: i.rate, billableUnits: i.billableUnits,
      media: i.media, production: i.production, installation: i.installation, lineTotal: i.lineTotal, description: i.description ?? null,
      ...(audience === "admin" ? { vendorId: i.vendorId, vendorCost: i.vendorCost, mediaRateVersion: i.mediaRateVersion ?? null } : {}),
    })),
    services: (q.services ?? []).map((l) => serviceLineView(l, audience)),
    mediaTotal: q.mediaTotal, productionTotal: q.productionTotal, installationTotal: q.installationTotal, servicesTotal: q.servicesTotal ?? 0, subtotal: q.subtotal,
    serviceFeePct: q.serviceFeePct, serviceFee: q.serviceFee, cgst: q.cgst, sgst: q.sgst, gst: q.gst, total: q.total,
    releasedAt: q.releasedAt ?? null, decision: q.decision ?? null, decisionComment: q.decisionComment ?? null, decidedAt: q.decidedAt ?? null,
    createdAt: q.createdAt, updatedAt: q.updatedAt,
    ...(audience === "admin" ? { holdIds: q.holdIds, vendorCostTotal: vendorCost, servicesCostTotal: servicesCost, margin: q.subtotal - vendorCost - servicesCost } : {}),
  };
}

/**
 * P-5: prices service lines from each partner's CURRENT approved rate version (never from the request).
 * The partner application must still be approved/active and the service still in the catalogue.
 */
async function priceServices(services: QuoteServiceInput[], siteIds: Set<string>) {
  if (!services.length) return { lines: [] as QuoteServiceLine[], problems: [] as string[] };
  const cards = await RateCard.find({ _id: { $in: services.map((x) => x.rateCardId) } }).lean();
  const apps = await OfficialPartnerApplication.find({ _id: { $in: cards.map((c) => c.applicationId) } }, { status: 1, vendorId: 1 }).lean();
  const items = await ServiceItem.find({ _id: { $in: cards.map((c) => c.itemId) } }).lean();
  const problems: string[] = [];
  const lines: QuoteServiceLine[] = [];
  services.forEach((sv, i) => {
    const n = `Service ${i + 1}`;
    const card = cards.find((c) => c._id === sv.rateCardId);
    if (!card) { problems.push(`${n}: rate card ${sv.rateCardId} not found`); return; }
    const v = card.versions.find((x) => x.version === card.approvedVersion);
    if (!v || v.procurement == null || v.clientSelling == null) { problems.push(`${n}: ${card._id} has no approved rate`); return; }
    const app = apps.find((a) => a._id === card.applicationId);
    if (!app || !["approved", "active"].includes(app.status)) { problems.push(`${n}: partner ${card.vendorId} is not an approved Official Partner`); return; }
    const item = items.find((x) => x._id === card.itemId);
    if (!item || !item.active) { problems.push(`${n}: the service is no longer in the catalogue`); return; }
    if (sv.inventoryId && !siteIds.has(sv.inventoryId)) { problems.push(`${n}: ${sv.inventoryId} is not a site on this quote`); return; }
    lines.push({
      lineId: `S${i + 1}`, category: card.category, itemId: item._id, itemName: item.name, unit: item.unit, spec: item.spec,
      rateCardId: card._id, rateVersion: v.version, applicationId: card.applicationId, partnerVendorId: card.vendorId,
      inventoryId: sv.inventoryId ?? null, qty: sv.qty, unitPrice: v.clientSelling, procurement: v.procurement, gstPct: v.gstPct,
      amount: serviceLineAmount(v.clientSelling, sv.qty), cost: serviceLineAmount(v.procurement, sv.qty), description: sv.description ?? null,
    });
  });
  return { lines, problems };
}

/** Service lines whose stored rate version is no longer the partner's approved version. */
async function staleServiceLines(q: Pick<QuoteDoc, "services">) {
  const lines = q.services ?? [];
  if (!lines.length) return [];
  const cards = await RateCard.find({ _id: { $in: lines.map((l) => l.rateCardId) } }, { approvedVersion: 1 }).lean();
  return lines
    .filter((l) => cards.find((c) => c._id === l.rateCardId)?.approvedVersion !== l.rateVersion)
    .map((l) => `${l.itemName}: rate v${l.rateVersion} is no longer the approved version`);
}

/** Media lines whose stored rate version is no longer the one in use. */
async function staleMediaLines(q: Pick<QuoteDoc, "items">) {
  const inUse = await currentMediaRates(q.items.map((i) => i.inventoryId));
  return q.items
    .filter((i) => inUse.get(i.inventoryId)?.version !== i.mediaRateVersion)
    .map((i) => `${i.title}: ${i.mediaRateVersion ? `media rate v${i.mediaRateVersion} is no longer in use` : "priced before media rates were approved"}`);
}

/**
 * Prices each line server-side (client-sent totals are never used): the item must be approved + VERIFIED, its vendor
 * KYC-approved and assigned to this lead, and the listing needs an approved media rate in use today. A rate or vendor
 * cost typed by hand is refused unless it is the approved one, so nobody goes around the second person's approval.
 */
async function priceItems(leadId: string, items: ItemIn[], serviceFeePct: number, services: QuoteServiceInput[] = []) {
  const inv = await Inventory.find({ _id: { $in: items.map((i) => i.inventoryId) } }).lean<InventoryDoc[]>();
  const assigned = new Set((await LeadAssignment.find({ leadId, status: "active" }).lean()).map((a) => a.vendorId));
  const vendors = await Vendor.find({ _id: { $in: inv.map((i) => i.vendorId) } }).select("_id kycStatus").lean();
  const mediaRates = await currentMediaRates(inv.map((i) => i._id));
  const problems: string[] = [];
  const lines = items.map((it) => {
    const l = inv.find((x) => x._id === it.inventoryId);
    if (!l || l.status !== "approved") { problems.push(`${it.inventoryId} is not an approved listing`); return null; }
    if (l.dataType !== "VERIFIED") { problems.push(`${it.inventoryId} is demo/unverified inventory and can't be quoted`); return null; }
    if (vendors.find((v) => v._id === l.vendorId)?.kycStatus !== "approved") problems.push(`${it.inventoryId}: vendor ${l.vendorId} is not KYC-approved`);
    if (!assigned.has(l.vendorId)) problems.push(`${it.inventoryId}: assign vendor ${l.vendorId} to this lead first`);
    const unit = l.pricingUnit as PricingUnit;
    const billableUnits = it.billableUnits ?? defaultBillableUnits(unit, it.from, it.to, l.attributes as Record<string, unknown>);
    const approved = mediaRates.get(l._id);
    if (!approved) { problems.push(`${it.inventoryId}: no approved media rate is in use today`); return null; }
    const rate = approved.clientRate;
    const vendorCost = Math.round(approved.negotiated * it.qty * billableUnits);
    if (it.rate !== undefined && it.rate !== rate) problems.push(`${it.inventoryId}: the approved client rate is ${rupees(rate)}; a different rate needs a new version in Media Rates`);
    if (it.vendorCost !== undefined && it.vendorCost !== vendorCost) problems.push(`${it.inventoryId}: the vendor cost at the approved rate is ${rupees(vendorCost)}`);
    return {
      inventoryId: l._id, vendorId: l.vendorId, title: l.title, category: l.category, city: l.city, pricingUnit: unit,
      from: new Date(toDay(it.from)), to: new Date(toDay(it.to)), qty: it.qty, rate, mediaRateVersion: approved.version, billableUnits,
      production: it.production, installation: it.installation,
      vendorCost, description: it.description ?? null,
    };
  });
  const svc = await priceServices(services, new Set(items.map((i) => i.inventoryId)));
  problems.push(...svc.problems);
  if (problems.length) throw new AppError(409, "CONFLICT", "This quote can't be priced yet", { problems });
  const ok = lines.filter((x): x is NonNullable<typeof x> => !!x);
  const totals = computeQuoteTotals(ok, serviceFeePct, svc.lines);
  const priced = ok.map((l, i) => ({ ...l, media: totals.items[i]!.media, lineTotal: totals.items[i]!.lineTotal }));
  const { items: _ignore, ...sums } = totals;
  return { items: priced, services: svc.lines, cityIds: await cityIdsOfListings(priced.map((l) => l.inventoryId)), ...sums };
}

/** The last day of a new quotation when nobody chooses one. */
export const defaultValidity = async () => {
  const days = (await getSetting("quote.valid_days")) ?? DEFAULT_QUOTE_VALIDITY_DAYS;
  return fromDay(toDay(todayIST()) + days * 86_400_000);
};
function checkValidity(v: string) {
  if (toDay(v) < toDay(todayIST())) throw badRequest("Validity date can't be in the past", { fieldErrors: { validUntil: ["Validity date can't be in the past"] } });
}

export async function createQuote(req: Request, input: z.infer<typeof quoteCreateInput>) {
  const lead = await Lead.findById(input.leadId).lean();
  if (!lead) throw notFound("Lead not found");
  if (!["under_review", "assigned", "quoted"].includes(lead.status)) throw new AppError(409, "INVALID_TRANSITION", `Can't quote a lead that is ${lead.status}`);
  if (await Quote.exists({ leadId: lead._id, status: { $in: ["draft", "released", "revision_requested", "approved"] } })) {
    throw new AppError(409, "CONFLICT", "This lead already has an open quote — revise it instead");
  }
  const validUntil = input.validUntil ?? (await defaultValidity());
  checkValidity(validUntil);
  const priced = await priceItems(lead._id, input.items, input.serviceFeePct, input.services);
  const quoteNo = await nextId("QT");
  const q = await Quote.create({
    _id: `${quoteNo}-V1`, quoteNo, version: 1, leadId: lead._id, clientId: lead.clientId ?? null, status: "draft",
    validUntil: new Date(toDay(validUntil)), terms: input.terms ?? null, createdBy: req.user!.userId, ...priced,
  });
  await audit(req, { action: "quote.create", entity: "quote", entityId: q._id, after: { leadId: lead._id, total: q.total, version: 1, services: priced.services.map((l) => `${l.rateCardId}@v${l.rateVersion}x${l.qty}`) } });
  return q.toObject() as unknown as QuoteDoc;
}

export async function updateDraft(req: Request, id: string, patch: { validUntil?: string | undefined; serviceFeePct?: number | undefined; items?: ItemIn[] | undefined; services?: QuoteServiceInput[] | undefined; terms?: string | undefined }) {
  const q = await Quote.findById(id).lean<QuoteDoc>();
  if (!q) throw notFound("Quote not found");
  if (q.status !== "draft") throw new AppError(409, "CONFLICT", `Only drafts can be edited — this version is ${effectiveStatus(q)}. Create a revision instead.`);
  if (patch.validUntil) checkValidity(patch.validUntil);
  const items: ItemIn[] = patch.items ?? q.items.map((i) => ({ inventoryId: i.inventoryId, from: fromDay(i.from.getTime()), to: fromDay(i.to.getTime()), qty: i.qty, billableUnits: i.billableUnits, production: i.production, installation: i.installation, ...(i.description ? { description: i.description } : {}) }));
  const priced = await priceItems(q.leadId, items, patch.serviceFeePct ?? q.serviceFeePct, patch.services ?? serviceInputsOf(q));
  const set: Record<string, unknown> = { ...priced };
  if (patch.validUntil) set.validUntil = new Date(toDay(patch.validUntil));
  if (patch.terms !== undefined) set.terms = patch.terms;
  const after = await Quote.findOneAndUpdate({ _id: id, status: "draft" }, { $set: set }, { returnDocument: "after" }).lean<QuoteDoc>();
  await audit(req, { action: "quote.update", entity: "quote", entityId: id, before: { total: q.total, validUntil: q.validUntil, services: (q.services ?? []).map((l) => `${l.rateCardId}@v${l.rateVersion}x${l.qty}`) }, after: { total: after!.total, validUntil: after!.validUntil, services: (after!.services ?? []).map((l) => `${l.rateCardId}@v${l.rateVersion}x${l.qty}`) } });
  return after!;
}

/** Admin approves pricing and releases to the client; each line gets a 48 h hold (all or nothing). */
export async function releaseQuote(req: Request, cfg: Parameters<typeof placeHold>[0], id: string) {
  const q = await Quote.findById(id).lean<QuoteDoc>();
  if (!q) throw notFound("Quote not found");
  if (q.status !== "draft") throw new AppError(409, "INVALID_TRANSITION", `Only a draft can be released (this one is ${effectiveStatus(q)})`);
  if (toDay(fromDay(q.validUntil.getTime())) < toDay(todayIST())) throw new AppError(409, "CONFLICT", "Validity date has passed — update it before releasing");
  // Re-price at release so nothing stale (listing withdrawn, vendor suspended, assignment removed) reaches the client.
  await priceItems(q.leadId, q.items.map((i) => ({ inventoryId: i.inventoryId, from: fromDay(i.from.getTime()), to: fromDay(i.to.getTime()), qty: i.qty, billableUnits: i.billableUnits, production: i.production, installation: i.installation })), q.serviceFeePct, serviceInputsOf(q));
  // The client gets exactly the rate versions stored on the draft; if a rate changed since, the draft is saved again first.
  const staleMedia = await staleMediaLines(q);
  if (staleMedia.length) throw new AppError(409, "CONFLICT", "A media rate changed since this draft was priced. Save the draft again to use the new rate.", { problems: staleMedia });
  const stale = await staleServiceLines(q);
  if (stale.length) throw new AppError(409, "CONFLICT", "A partner rate changed since this draft was priced. Save the draft again to use the new rate.", { problems: stale });
  // Older versions' holds give way to this version's holds.
  const older = await Quote.find({ quoteNo: q.quoteNo, version: { $lt: q.version } }).select("holdIds").lean();
  await releaseHoldIds(req, older.flatMap((o) => o.holdIds), `Superseded by ${q._id}`);
  const holdIds: string[] = [];
  try {
    for (const it of q.items) {
      const h = await placeHold(cfg, req, { inventoryId: it.inventoryId, from: fromDay(it.from.getTime()), to: fromDay(it.to.getTime()), qty: it.qty, leadId: q.leadId, note: `Quote ${q._id}` });
      holdIds.push(h.holdId);
    }
  } catch (e) {
    await releaseHoldIds(req, holdIds, `Release of ${q._id} failed`);
    throw e;
  }
  const after = await Quote.findOneAndUpdate({ _id: id, status: "draft" }, { $set: { status: "released", releasedAt: new Date(), releasedBy: req.user!.userId, holdIds } }, { returnDocument: "after" }).lean<QuoteDoc>();
  await Lead.updateOne({ _id: q.leadId, status: { $in: ["under_review", "assigned", "quoted"] } }, { $set: { status: "quoted" } });
  await audit(req, { action: "quote.release", entity: "quote", entityId: id, before: { status: "draft" }, after: { status: "released", total: q.total, holdIds } });
  if (q.clientId) {
    const clientUser = await User.findOne({ orgId: q.clientId }).select("_id email mobile").lean();
    if (clientUser) {
      await notify("quote.released", [{ userId: clientUser._id, email: clientUser.email, mobile: clientUser.mobile }], {
        quoteId: id,
        leadId: q.leadId,
        total: q.total,
        validUntil: fromDay(q.validUntil.getTime()),
      });
    }
  }
  return after!;
}

/** New version from the latest one. Approved versions are immutable and can't be revised. */
export async function reviseQuote(req: Request, id: string) {
  const q = await Quote.findById(id).lean<QuoteDoc>();
  if (!q) throw notFound("Quote not found");
  const latest = await Quote.findOne({ quoteNo: q.quoteNo }).sort({ version: -1 }).lean<QuoteDoc>();
  if (latest!._id !== q._id) throw new AppError(409, "CONFLICT", `Revise the latest version (${latest!._id})`);
  const st = effectiveStatus(q);
  if (st === "approved") throw new AppError(409, "CONFLICT", "Approved quotes are immutable");
  if (st === "draft") throw new AppError(409, "CONFLICT", "This version is still a draft — edit it instead");
  const version = q.version + 1;
  const { _id, createdAt: _c, updatedAt: _u, holdIds: _h, releasedAt: _r, decision: _d, decisionComment: _dc, decidedAt: _da, ...rest } = q;
  const next = await Quote.create({ ...rest, _id: `${q.quoteNo}-V${version}`, version, status: "draft", holdIds: [], createdBy: req.user!.userId, validUntil: new Date(Math.max(q.validUntil.getTime(), toDay(await defaultValidity()))) });
  if (st === "released" || st === "revision_requested") await Quote.updateOne({ _id: q._id }, { $set: { status: "superseded" } });
  await audit(req, { action: "quote.revise", entity: "quote", entityId: next._id, before: { quoteId: q._id, status: st }, after: { quoteId: next._id, version } });
  return next.toObject() as unknown as QuoteDoc;
}

/** Client decision on a released quote addressed to them. Expired quotes can't be approved. */
export async function clientDecision(req: Request, id: string, decision: "approve" | "reject" | "revise", comment?: string) {
  const q = await Quote.findOne({ _id: id, clientId: req.user!.orgId }).lean<QuoteDoc>();
  if (!q || q.status === "draft") throw notFound("Quote not found");
  const st = effectiveStatus(q);
  if (st === "expired") throw new AppError(409, "INVALID_TRANSITION", "This quote has expired. Ask OOHRENA for a fresh quote.");
  if (st !== "released") throw new AppError(409, "INVALID_TRANSITION", `This quote is ${st.replace("_", " ")} and can't be changed`);
  const status = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "revision_requested";
  const after = await Quote.findOneAndUpdate(
    { _id: id, status: "released" },
    { $set: { status, decision, decisionComment: comment ?? null, decidedAt: new Date(), decidedBy: req.user!.userId } },
    { returnDocument: "after" },
  ).lean<QuoteDoc>();
  if (!after) throw new AppError(409, "CONFLICT", "Quote changed while deciding; refresh and try again");
  if (decision === "reject") await releaseHoldIds(req, q.holdIds, `Client rejected ${q._id}`);
  await audit(req, { action: `quote.client.${decision}`, entity: "quote", entityId: id, before: { status: "released" }, after: { status }, reason: comment ?? null });
  const admins = await User.find({ role: "admin" }).select("_id email mobile").lean();
  await notify("quote.decision", admins.map((a) => ({ userId: a._id, email: a.email, mobile: a.mobile })), {
    quoteId: id,
    decision: status,
    comment: comment ?? "",
  });
  return after;
}

export async function renderQuotePdf(q: QuoteDoc, client?: { companyName?: string | null; gstin?: string | null } | null): Promise<Buffer> {
  const blocks: PdfBlock[] = [
    {
      kind: "kv",
      rows: [
        ["Quotation ID", q._id],
        ["Lead Reference", q.leadId],
        ["Status", effectiveStatus(q).toUpperCase()],
        ["Valid Until", fromDay(q.validUntil.getTime())],
        ["Billed To", client?.companyName || "Valued Client"],
        ...(client?.gstin ? [["Client GSTIN", client.gstin] as [string, string]] : []),
      ],
    },
    { kind: "heading", text: "Campaign Media Inventory" },
    {
      kind: "table",
      head: ["Item", "Location", "Dates", "Qty", "Media", "Prod & Install", "Total"],
      widths: [130, 70, 95, 30, 56, 56, 62],
      rows: q.items.map((i) => [
        i.title,
        i.city,
        `${fromDay(i.from.getTime())} to ${fromDay(i.to.getTime())}`,
        i.qty,
        pdfMoney(i.media),
        pdfMoney(i.production + i.installation),
        pdfMoney(i.lineTotal),
      ]),
    },
    ...((q.services ?? []).length
      ? ([
          { kind: "heading", text: "Production & Services" },
          {
            kind: "table",
            head: ["Service", "Type", "Site", "Qty", "Unit", "Rate", "Amount"],
            widths: [130, 80, 75, 40, 55, 55, 64],
            rows: (q.services ?? []).map((l) => [
              l.itemName,
              QUOTE_SERVICE_TYPE_LABEL[l.category as keyof typeof QUOTE_SERVICE_TYPE_LABEL] ?? l.category,
              l.inventoryId ?? "All sites",
              l.qty,
              l.unit.replace(/_/g, " "),
              pdfRate(l.unitPrice),
              pdfMoney(l.amount),
            ]),
          },
        ] as PdfBlock[])
      : []),
    { kind: "heading", text: "Commercial Summary" },
    {
      kind: "kv",
      rows: [
        ["Media Subtotal", pdfMoney(q.mediaTotal)],
        ["Production & Installation", pdfMoney(q.productionTotal + q.installationTotal)],
        ...((q.servicesTotal ?? 0) > 0 ? [["Production & Services", pdfMoney(q.servicesTotal ?? 0)] as [string, string]] : []),
        ["Subtotal", pdfMoney(q.subtotal)],
        ...(q.serviceFee > 0 ? [["Platform Service Fee", pdfMoney(q.serviceFee)] as [string, string]] : []),
        ["CGST (9%)", pdfMoney(q.cgst)],
        ["SGST (9%)", pdfMoney(q.sgst)],
        ["Total Campaign Cost (incl. GST)", pdfMoney(q.total)],
      ],
    },
    {
      kind: "text",
      text: "Notes & Terms: Inventory is held until the validity date specified above. After you approve this quotation, OOHRENA confirms the booking and issues the work orders; a quotation past its validity date can't be booked. All payments are subject to 18% GST as per Indian tax laws. OOHRENA Platform terms and conditions apply.",
    },
  ];

  return renderPdf(`Quotation ${q._id}`, `Version ${q.version} · Created on ${dayIST(q.createdAt)}`, blocks);
}

