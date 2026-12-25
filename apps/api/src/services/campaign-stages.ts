import type { Request } from "express";
import type { ClientSession } from "mongoose";
import {
  CAMPAIGN_STAGES,
  fromDay,
  nextCampaignStage,
  stagesToAdd,
  type CampaignOutcome,
  type CampaignStage,
  type CampaignStageList,
  type CampaignStageRow,
  type CampaignStagesView,
  type StageFact,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { registerCityFinder } from "../middleware/city-guard.js";
import { Booking, LeadAssignment, Quote, WorkOrder } from "../models/booking.js";
import { CampaignStageRecord, openCampaignStages } from "../models/campaign-stage.js";
import { Campaign, Proof, ProofSchedule } from "../models/execution.js";
import { Client, User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { ServiceWorkOrder } from "../models/service-work-order.js";
import { isLimited, recordScope, type CityScope } from "./city-scope.js";

/**
 * Module 10, campaign stages. Every stage is read from the record that proves it (who assigned the vendor, who made the
 * quote, who approved the proof…), so the history can't say something the records don't. It is brought up to date when
 * somebody looks and once an hour; the times are the times of the records, not of the update.
 */
type Facts = Partial<Record<CampaignStage, StageFact>>;
type Rec = NonNullable<Awaited<ReturnType<typeof findRecord>>>;
const findRecord = (filter: Record<string, unknown>) => CampaignStageRecord.findOne(filter).lean();
const last = (dates: Date[]) => new Date(Math.max(...dates.map((d) => d.getTime())));
const groupBy = <T>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return m;
};

// Inquiries have a Campaign ID before the campaign runs, so its city comes from the inquiry until then.
registerCityFinder("CMP", async (id) => {
  const c = await Campaign.findById(id).select("cityIds").lean<{ cityIds?: string[] }>();
  if (c) return { cityIds: c.cityIds ?? [] };
  const r = await CampaignStageRecord.findById(id).select("leadId").lean();
  const l = r && (await Lead.findById(r.leadId).select("cityIds").lean());
  return l ? { cityIds: l.cityIds ?? [] } : null;
});

/** The Campaign ID reserved at the inquiry. An inquiry from before this module gets one now. */
export async function campaignIdFor(leadId: string, session?: ClientSession): Promise<string> {
  const r = await CampaignStageRecord.findOne({ leadId }).select("_id").session(session ?? null).lean();
  // An ID that already runs under another booking is never used twice.
  if (r) return (await Campaign.exists({ _id: r._id }).session(session ?? null)) ? nextId("CMP", session) : r._id;
  const l = await Lead.findById(leadId).select("createdAt createdBy").session(session ?? null).lean();
  return l ? openCampaignStages(l as never, session) : nextId("CMP", session);
}

/** Stage records for inquiries made before this module. A campaign that already runs keeps its ID. */
async function openMissing(limit = 500) {
  const have = await CampaignStageRecord.distinct("leadId");
  const leads = await Lead.find({ _id: { $nin: have } }).select("createdAt createdBy").limit(limit).lean();
  if (!leads.length) return 0;
  const bookings = await Booking.find({ leadId: { $in: leads.map((l) => l._id) } }).select("leadId").lean();
  const running = new Map((await Campaign.find({ bookingId: { $in: bookings.map((b) => b._id) } }).select("bookingId").lean()).map((c) => [c.bookingId, c._id]));
  for (const l of leads) {
    const b = bookings.find((x) => x.leadId === l._id && running.has(x._id));
    await openCampaignStages(l as never, null, b && running.get(b._id)).catch((e: { code?: number }) => { if (e.code !== 11000) throw e; });
  }
  return leads.length;
}

/** The booking of each inquiry: the one that stands, else the cancelled one. */
async function bookingsOf(leadIds: string[]) {
  const bookings = await Booking.find({ leadId: { $in: leadIds } }).sort({ createdAt: 1 }).select("leadId quoteId status services start end").lean();
  const m = new Map<string, (typeof bookings)[number]>();
  for (const b of bookings) if (b.status !== "cancelled" || !m.has(b.leadId)) m.set(b.leadId, b);
  return m;
}

/** What the records say about these campaigns, read in one go for all of them. */
async function factsOf(recs: Pick<Rec, "_id" | "leadId" | "printing">[]) {
  const leadIds = recs.map((r) => r.leadId);
  const [leads, assigned, quotes, bookingOf] = await Promise.all([
    Lead.find({ _id: { $in: leadIds } }).select("status createdAt createdBy").lean(),
    LeadAssignment.find({ leadId: { $in: leadIds } }).sort({ assignedAt: 1 }).lean(),
    Quote.find({ leadId: { $in: leadIds } }).sort({ createdAt: 1 }).select("leadId status createdAt createdBy decidedAt decidedBy").lean(),
    bookingsOf(leadIds),
  ]);
  const bookingIds = [...bookingOf.values()].map((b) => b._id);
  const [wos, swos, campaigns, slots, proofs] = await Promise.all([
    WorkOrder.find({ bookingId: { $in: bookingIds } }).sort({ issuedAt: 1 }).select("bookingId status issuedAt issuedBy").lean(),
    ServiceWorkOrder.find({ bookingId: { $in: bookingIds }, type: "printing", issueId: null, status: { $nin: ["cancelled", "rejected"] } }).select("bookingId status delivery history updatedAt").lean(),
    Campaign.find({ bookingId: { $in: bookingIds } }).select("bookingId status finalVerification closure").lean(),
    ProofSchedule.find({ bookingId: { $in: bookingIds }, type: "before" }).select("bookingId status").lean(),
    Proof.find({ bookingId: { $in: bookingIds }, type: "before", status: "verified", decidedAt: { $ne: null } }).select("bookingId decidedAt verifiedBy submissionId").lean(),
  ]);
  const by = { wos: groupBy(wos, (w) => w.bookingId), swos: groupBy(swos, (w) => w.bookingId), slots: groupBy(slots, (s) => s.bookingId), proofs: groupBy(proofs, (p) => p.bookingId) };
  const assignedOf = groupBy(assigned, (a) => a.leadId);
  const quotesOf = groupBy(quotes, (q) => q.leadId);

  return new Map(recs.map((r) => {
    const f: Facts = {};
    const l = leads.find((x) => x._id === r.leadId);
    if (l) f.inquiry = { at: (l as { createdAt: Date }).createdAt, by: l.createdBy, ref: l._id };
    // Planning ends when a vendor is chosen for the inquiry; a quote needs that.
    const a = assignedOf.get(r.leadId)?.[0];
    if (a) f.planning = { at: a.assignedAt as Date, by: a.assignedBy, ref: a.vendorId };
    const qs = quotesOf.get(r.leadId) ?? [];
    if (qs[0]) f.quotation = { at: (qs[0] as { createdAt: Date }).createdAt, by: qs[0].createdBy, ref: qs[0]._id };
    const ok = qs.find((q) => q.status === "approved");
    if (ok) f.approval = { at: ok.decidedAt ?? (ok as { createdAt: Date }).createdAt, by: ok.decidedBy ?? null, ref: ok._id };

    const b = bookingOf.get(r.leadId);
    const orders = (b && by.wos.get(b._id)) ?? [];
    if (orders[0]) f.work_order = { at: orders[0].issuedAt, by: orders[0].issuedBy, ref: orders[0]._id };

    const sites = (b && by.slots.get(b._id)) ?? [];
    const seen = (b && by.proofs.get(b._id)) ?? [];
    if (sites.length && seen.length && sites.every((s) => s.status === "verified")) {
      const at = last(seen.map((p) => p.decidedAt as Date));
      const p = seen.find((x) => (x.decidedAt as Date).getTime() === at.getTime())!;
      f.installation = { at, by: p.verifiedBy ?? null, ref: p.submissionId ?? null };
    }

    const prints = (b && by.swos.get(b._id)) ?? [];
    const quoted = (b?.services ?? []).some((s) => s.category === "printing");
    if (prints.length) {
      const done = prints.map((s) => {
        if (s.delivery) return { at: s.delivery.at as Date, by: s.delivery.by ?? null, ref: s._id };
        const end = s.status === "completed" ? s.history.find((h) => h.to === "completed") : undefined;
        return s.status === "completed" ? { at: end?.at ?? (s as { updatedAt: Date }).updatedAt, by: end?.by ?? null, ref: s._id } : null;
      });
      if (done.every((d) => d)) f.printing = done.reduce((x, y) => (y!.at > x!.at ? y : x))!;
    } else if (r.printing) f.printing = { at: r.printing.at as Date, by: r.printing.by ?? null, ref: null, note: r.printing.note ?? null };
    else if (!quoted && f.installation) f.printing = { at: f.installation.at, by: f.installation.by, ref: null, note: "No printing on the quotation" };

    const c = b && campaigns.find((x) => x.bookingId === b._id);
    const fv = c?.finalVerification;
    if (fv?.status && fv.status !== "pending") f.verification = { at: fv.at ?? new Date(), by: fv.by ?? null, ref: null, note: fv.overrideReason ? `Override: ${fv.overrideReason}` : null };
    const cl = c?.closure as { by?: string; at?: Date; overrideReason?: string | null } | null | undefined;
    if (cl?.at) f.completion = { at: cl.at, by: cl.by ?? null, ref: null, note: cl.overrideReason ? `Override: ${cl.overrideReason}` : null };
    // Admin may accept a campaign with an override and a reason; the stages it covers say so.
    const over = fv?.overrideReason ? f.verification : cl?.overrideReason ? f.completion : undefined;
    if (over) for (const s of cl?.overrideReason ? (["printing", "installation", "verification"] as const) : (["printing", "installation"] as const)) f[s] ??= { ...over };

    const outcome: CampaignOutcome = f.completion ? "completed" : b?.status === "cancelled" ? "cancelled" : !b && (l?.status === "lost" || l?.status === "closed") ? "lost" : "open";
    return [r._id, { facts: f, outcome, bookingId: b?._id ?? null, quoteId: b?.quoteId ?? ok?._id ?? qs[qs.length - 1]?._id ?? null, printingToRecord: quoted && !prints.length && !r.printing && !!f.work_order }] as const;
  }));
}

/** Adds the stages the records show, in order; a stage whose predecessor is missing waits for it. */
async function bringUpToDate(recs: Rec[]) {
  if (!recs.length) return { recs, facts: await factsOf([]), moved: 0 };
  const facts = await factsOf(recs);
  let moved = 0;
  const out: Rec[] = [];
  for (const r of recs) {
    const { facts: f, outcome } = facts.get(r._id)!;
    const add = stagesToAdd(r.history.map((h) => h.stage as CampaignStage), f);
    if (!add.length && outcome === r.outcome) { out.push(r); continue; }
    const now = new Date();
    const done = await CampaignStageRecord.findOneAndUpdate(
      { _id: r._id, [`history.${r.history.length}`]: { $exists: false } } as never,
      {
        $set: { outcome, ...(add.length ? { stage: add[add.length - 1]!.stage } : {}) },
        ...(add.length ? { $push: { history: { $each: add.map(({ stage, fact }) => ({ stage, at: fact.at, by: fact.by, ref: fact.ref, note: fact.note ?? null, recordedAt: now })) } } } : {}),
      },
      { returnDocument: "after" },
    ).lean();
    // Somebody else added them at the same moment: take theirs.
    out.push(done ?? (await findRecord({ _id: r._id }))!);
    if (done && add.length) moved += add.length;
  }
  return { recs: out, facts, moved };
}

/** Hourly: new records for old inquiries, and every open campaign up to date. */
export async function runCampaignStages() {
  const opened = await openMissing(2000);
  let moved = 0;
  for (let after = ""; ;) {
    const recs = await CampaignStageRecord.find({ outcome: "open", _id: { $gt: after } }).sort({ _id: 1 }).limit(200).lean();
    if (!recs.length) return { processedCount: opened + moved };
    moved += (await bringUpToDate(recs)).moved;
    after = recs[recs.length - 1]!._id;
  }
}

async function rows(recs: Rec[]): Promise<CampaignStageRow[]> {
  const leads = new Map((await Lead.find({ _id: { $in: recs.map((r) => r.leadId) } }).lean()).map((l) => [l._id, l]));
  const all = [...leads.values()];
  const [clients, sites, bookingOf] = await Promise.all([
    Client.find({ _id: { $in: all.map((l) => l.clientId).filter((x): x is string => !!x) } }).select("companyName").lean(),
    Inventory.find({ _id: { $in: all.flatMap((l) => l.inventoryIds) } }).select("city").lean(),
    bookingsOf([...leads.keys()]),
  ]);
  const company = new Map(clients.map((c) => [c._id, c.companyName]));
  const city = new Map(sites.map((i) => [i._id, i.city]));
  return recs.filter((r) => leads.has(r.leadId)).map((r) => {
    const l = leads.get(r.leadId)!;
    const stage = r.stage as CampaignStage;
    // Once booked, the booking's days count: they may differ from those asked for, and move later.
    const b = bookingOf.get(r.leadId);
    return {
      campaignId: r._id, leadId: r.leadId, client: (l.clientId && company.get(l.clientId)) || l.contact?.company || l.contact?.name || null,
      city: l.city ?? ([...new Set(l.inventoryIds.map((i) => city.get(i)).filter(Boolean))].join(", ") || null),
      from: fromDay((b?.start ?? l.from).getTime()), to: fromDay((b?.end ?? l.to).getTime()), stage, nextStage: r.outcome === "open" ? nextCampaignStage(stage) : null,
      since: r.history[r.history.length - 1]!.at.toISOString(), outcome: r.outcome as CampaignOutcome,
    };
  });
}

export async function listCampaignStages(q: { scope: CityScope; stage?: CampaignStage | undefined; outcome?: CampaignOutcome | undefined; page: number; pageSize: number }): Promise<CampaignStageList> {
  await openMissing();
  const inCity = isLimited(q.scope) ? { leadId: { $in: await Lead.distinct("_id", recordScope(q.scope)) } } : {};
  await bringUpToDate(await CampaignStageRecord.find({ ...inCity, outcome: "open" }).sort({ updatedAt: -1 }).limit(500).lean());
  const base = { ...inCity, ...(q.outcome ? { outcome: q.outcome } : {}) };
  const where = { ...base, ...(q.stage ? { stage: q.stage } : {}) };
  const [recs, total, groups] = await Promise.all([
    CampaignStageRecord.find(where).sort({ updatedAt: -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).lean(),
    CampaignStageRecord.countDocuments(where),
    CampaignStageRecord.aggregate<{ _id: CampaignStage; n: number }>([{ $match: base }, { $group: { _id: "$stage", n: { $sum: 1 } } }]),
  ]);
  const counts = Object.fromEntries(CAMPAIGN_STAGES.map((s) => [s, groups.find((g) => g._id === s)?.n ?? 0])) as Record<CampaignStage, number>;
  return { items: await rows(recs), total, page: q.page, pageSize: q.pageSize, counts };
}

/** By Campaign ID or Lead ID. `clientId` set = only that client's own (others: 404). */
async function load(id: string, clientId?: string | null): Promise<Rec> {
  if (id.startsWith("LD-") && !(await CampaignStageRecord.exists({ leadId: id })) && (await Lead.exists({ _id: id }))) await openMissing();
  const r = await findRecord(id.startsWith("LD-") ? { leadId: id } : { _id: id });
  if (!r || (clientId !== undefined && !(await Lead.exists({ _id: r.leadId, clientId })))) throw notFound("Campaign not found");
  return r;
}

export async function campaignStagesView(id: string, clientId?: string | null): Promise<CampaignStagesView> {
  const staff = clientId === undefined;
  const { recs, facts } = await bringUpToDate([await load(id, clientId)]);
  const r = recs[0]!;
  const f = facts.get(r._id)!;
  const [row] = await rows([r]);
  const [people, quote, lead, swos] = await Promise.all([
    staff ? User.find({ _id: { $in: [...r.history.map((h) => h.by), r.plan?.by].filter((x): x is string => !!x) } }).select("fullName").lean() : [],
    f.quoteId ? Quote.findById(f.quoteId).select("items").lean() : null,
    Lead.findById(r.leadId).select("inventoryIds").lean(),
    staff && f.bookingId ? ServiceWorkOrder.find({ bookingId: f.bookingId, status: { $nin: ["cancelled", "rejected"] } }).select("type vendorId status").lean() : [],
  ]);
  const name = new Map(people.map((u) => [u._id, u.fullName]));
  const media = quote?.items?.length
    ? quote.items.map((i) => ({ inventoryId: i.inventoryId, title: i.title, city: i.city, mediaRateVersion: staff ? (i.mediaRateVersion ?? null) : null }))
    : (await Inventory.find({ _id: { $in: lead?.inventoryIds ?? [] } }).select("title city").lean()).map((i) => ({ inventoryId: i._id, title: i.title, city: i.city, mediaRateVersion: null }));
  const vendors = new Map((await Vendor.find({ _id: { $in: swos.map((s) => s.vendorId) } }).select("legalName").lean()).map((v) => [v._id, v.legalName]));
  return {
    ...row!,
    steps: CAMPAIGN_STAGES.map((stage, i) => {
      const h = r.history[i];
      return {
        stage, at: h ? h.at.toISOString() : null, note: staff ? (h?.note ?? null) : null, ref: staff ? (h?.ref ?? null) : null,
        ...(staff ? { by: h?.by ?? null, byName: h?.by ? (name.get(h.by) ?? null) : null } : {}),
      };
    }),
    plan: staff && r.plan ? { text: r.plan.text ?? "", at: (r.plan.at as Date).toISOString(), byName: name.get(r.plan.by ?? "") ?? null } : null,
    quoteId: staff ? f.quoteId : null, bookingId: f.bookingId, media,
    partners: swos.map((s) => ({ type: s.type, name: vendors.get(s.vendorId) ?? s.vendorId, workOrderId: s._id, status: s.status })),
    printingToRecord: staff && f.printingToRecord,
  };
}

/** Campaign ID and stage for a client's own inquiry list. */
export async function stageOfLeads(leadIds: string[]) {
  const { recs } = await bringUpToDate(await CampaignStageRecord.find({ leadId: { $in: leadIds } }).lean());
  return new Map(recs.map((r) => [r.leadId, { campaignId: r._id, stage: r.stage as CampaignStage, outcome: r.outcome as CampaignOutcome }]));
}

export async function savePlan(req: Request, id: string, text: string) {
  const r = (await bringUpToDate([await load(id)])).recs[0]!;
  if (r.outcome !== "open") throw new AppError(409, "INVALID_TRANSITION", "This campaign has ended");
  if (r.history.some((h) => h.stage === "approval")) throw new AppError(409, "INVALID_TRANSITION", "The client has approved the quotation; the plan can't change now");
  await CampaignStageRecord.updateOne({ _id: r._id }, { $set: { plan: { text, by: req.user!.userId, at: new Date() } } });
  await audit(req, { action: "campaign.plan", entity: "campaign", entityId: r._id, before: { plan: r.plan?.text ?? null }, after: { plan: text } });
}

export async function recordPrinting(req: Request, id: string, note: string) {
  const { recs, facts } = await bringUpToDate([await load(id)]);
  const r = recs[0]!;
  if (!facts.get(r._id)!.printingToRecord) throw new AppError(409, "INVALID_TRANSITION", "Printing can be recorded here only when it is on the quotation, the work order is issued and there is no printing work order");
  await CampaignStageRecord.updateOne({ _id: r._id, printing: null }, { $set: { printing: { note, by: req.user!.userId, at: new Date() } } });
  await audit(req, { action: "campaign.printing_recorded", entity: "campaign", entityId: r._id, after: { note } });
}

/** For closing a campaign: the stages before Completion that aren't recorded yet. */
export async function missingStages(campaignId: string): Promise<CampaignStage[]> {
  const r = await findRecord({ _id: campaignId });
  if (!r) return [];
  const { recs } = await bringUpToDate([r]);
  return CAMPAIGN_STAGES.slice(recs[0]!.history.length).filter((s) => s !== "completion");
}
