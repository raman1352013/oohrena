import type { Request } from "express";
import {
  agreementOn,
  agreementState,
  dayIST,
  mediaRateOn,
  dayText,
  todayIST,
  type AgreementAcceptInput,
  type AgreementIssueInput,
  type AgreementItem,
  type AgreementRate,
  type AgreementStatus,
  type AgreementTemplate,
  type AgreementTemplateDecisionInput,
  type AgreementTemplateInput,
  type AgreementTemplateStatus,
  type PricingUnit,
  type RateVersionStatus,
  type VendorActivationInput,
  type VendorActivationView,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, conflict, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { renderPdf } from "../lib/pdf.js";
import { recordCities, registerCityFinder } from "../middleware/city-guard.js";
import { AgreementTemplateDoc, VendorActivation, VendorAgreement } from "../models/agreement.js";
import { User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { MediaRate } from "../models/media-rate.js";
import { registerApprovalSource } from "./approvals.js";
import { notify } from "./notifications.js";
import { assertNotOwn } from "./own-work.js";

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const names = async (ids: (string | null | undefined)[]) =>
  new Map((await User.find({ _id: { $in: [...new Set(ids.filter((x): x is string => !!x))] } }).select("fullName").lean()).map((u) => [u._id, u.fullName]));

/** An agreement belongs to the vendor's cities. */
registerCityFinder("AGR", async (id, user) => {
  const a = await VendorAgreement.findById(id).select("vendorId").lean();
  return a ? recordCities(a.vendorId, user) : null;
});

/* ---------- Templates ---------- */
export async function listTemplates(): Promise<AgreementTemplate[]> {
  const rows = await AgreementTemplateDoc.find().sort({ nameKey: 1, version: -1 }).lean();
  const who = await names(rows.flatMap((t) => [t.createdBy, t.decidedBy]));
  return rows.map((t) => ({
    templateId: t._id, name: t.name, version: t.version, status: t.status as AgreementTemplateStatus, body: t.body, createdBy: t.createdBy,
    createdByName: who.get(t.createdBy) ?? null, createdAt: iso((t as { createdAt?: Date }).createdAt)!, decidedByName: t.decidedBy ? (who.get(t.decidedBy) ?? null) : null,
    decidedAt: iso(t.decidedAt), reason: t.reason ?? null,
  }));
}

/** The same name makes the next version; the approved one stays in use until the new one is approved. */
export async function addTemplate(req: Request, input: AgreementTemplateInput) {
  const nameKey = input.name.toLowerCase().replace(/\s+/g, " ");
  const last = await AgreementTemplateDoc.findOne({ nameKey }).sort({ version: -1 }).lean();
  if (last?.status === "draft") throw conflict(`Version ${last.version} is still waiting for approval`);
  const id = await nextId("AGT");
  try {
    await AgreementTemplateDoc.create({ _id: id, name: last?.name ?? input.name, nameKey, version: (last?.version ?? 0) + 1, body: input.body, createdBy: req.user!.userId });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw conflict("Somebody else added a version just now. Refresh and try again.");
    throw e;
  }
  await audit(req, { action: "agreement_template.create", entity: "agreement_template", entityId: id, after: { name: input.name, version: (last?.version ?? 0) + 1, length: input.body.length } });
}

export async function decideTemplate(req: Request, id: string, input: AgreementTemplateDecisionInput) {
  const t = await AgreementTemplateDoc.findById(id).lean();
  if (!t) throw notFound("Template not found");
  if (t.status !== "draft") throw new AppError(409, "INVALID_TRANSITION", "Only a version waiting for approval can be decided");
  assertNotOwn(req, t.createdBy);
  const status = input.decision === "approve" ? "approved" : "rejected";
  const done = await AgreementTemplateDoc.updateOne({ _id: id, status: "draft" }, { $set: { status, decidedBy: req.user!.userId, decidedAt: new Date(), reason: input.reason ?? null } });
  if (!done.modifiedCount) throw conflict("The template changed. Refresh and try again.");
  if (status === "approved") await AgreementTemplateDoc.updateMany({ nameKey: t.nameKey, version: { $lt: t.version }, status: "approved" }, { $set: { status: "replaced" } });
  await audit(req, { action: `agreement_template.${status}`, entity: "agreement_template", entityId: id, before: { status: "draft" }, after: { status, version: t.version }, reason: input.reason ?? null });
}

/* ---------- Agreements ---------- */
type Row = NonNullable<Awaited<ReturnType<typeof findOne>>>;
const findOne = (id: string) => VendorAgreement.findById(id).lean();
const dated = (a: Row) => ({ agreementId: a._id, status: a.status as AgreementStatus, effectiveFrom: a.effectiveFrom, expiresOn: a.expiresOn, acceptedAt: iso(a.accepted?.at) });

async function shape(rows: Row[], staff: boolean, withBody = false): Promise<AgreementItem[]> {
  const today = todayIST();
  const vendorIds = [...new Set(rows.map((a) => a.vendorId))];
  const [all, vendors, who] = await Promise.all([
    VendorAgreement.find({ vendorId: { $in: vendorIds } }).select("-body").lean<Row[]>(),
    Vendor.find({ _id: { $in: vendorIds } }).select("legalName").lean(),
    staff ? names(rows.map((a) => a.issuedBy)) : new Map<string, string>(),
  ]);
  const company = new Map(vendors.map((v) => [v._id, v.legalName]));
  return rows.map((a) => ({
    ...dated(a), vendorId: a.vendorId, vendorName: company.get(a.vendorId) ?? a.vendorId, templateName: a.templateName, templateVersion: a.templateVersion,
    state: agreementState(all.filter((x) => x.vendorId === a.vendorId).map(dated), dated(a), today), issuedAt: iso(a.issuedAt)!, acceptedName: a.accepted?.name ?? null,
    endedAt: iso(a.ended?.at), endReason: a.ended?.reason ?? null, ...(staff ? { issuedByName: who.get(a.issuedBy) ?? null } : {}), ...(withBody ? { body: a.body } : {}),
  }));
}

export async function listAgreements(filter: Record<string, unknown>, staff: boolean) {
  return shape(await VendorAgreement.find(filter).sort({ issuedAt: -1 }).limit(500).select("-body").lean<Row[]>(), staff);
}

/** `vendorId` set = the caller's own vendor; another vendor's agreement answers 404. */
async function load(id: string, vendorId?: string) {
  const a = await findOne(id);
  if (!a || (vendorId && a.vendorId !== vendorId)) throw notFound("Agreement not found");
  return a;
}
export async function agreementView(id: string, vendorId?: string): Promise<AgreementItem> {
  const a = await load(id, vendorId);
  const [item] = await shape([a], !vendorId, true);
  return { ...item!, rates: await ratesUnder(a._id, a.vendorId, !vendorId) };
}

/** The vendor's agreement in force on a day (AGR-), or null. Media rates approved that day are linked to it. */
export async function agreementInForce(vendorId: string, day: string): Promise<string | null> {
  const rows = await VendorAgreement.find({ vendorId }).select("-body").lean<Row[]>();
  return agreementOn(rows.map(dated), day)?.agreementId ?? null;
}

/** Acceptance item 7: the media rates approved while this agreement was in force, newest version first per site. */
async function ratesUnder(agreementId: string, vendorId: string, staff: boolean): Promise<AgreementRate[]> {
  const rates = await MediaRate.find({ vendorId, "versions.agreementId": agreementId }).lean();
  if (!rates.length) return [];
  const sites = new Map((await Inventory.find({ _id: { $in: rates.map((r) => r._id) } }).select("title pricingUnit").lean()).map((i) => [i._id, i]));
  const today = todayIST();
  return rates.flatMap((r) => {
    const site = sites.get(r._id);
    const all = r.versions.map((v) => ({ version: v.version, status: v.status as RateVersionStatus, unit: v.unit as PricingUnit, validFrom: v.validFrom, validUntil: v.validUntil }));
    const inUse = site ? mediaRateOn(all, today, site.pricingUnit as PricingUnit)?.version ?? null : null;
    return r.versions
      .filter((v) => v.agreementId === agreementId)
      .sort((a, b) => b.version - a.version)
      .map((v) => ({
        inventoryId: r._id, title: site?.title ?? r._id, version: v.version, unit: v.unit, vendorRate: v.vendorRate, negotiated: v.negotiated ?? null,
        validFrom: v.validFrom, validUntil: v.validUntil, inUse: inUse === v.version, ...(staff ? { clientRate: v.clientRate ?? null } : {}),
      }));
  });
}

export async function issueAgreement(req: Request, input: AgreementIssueInput) {
  const [v, t] = await Promise.all([Vendor.findById(input.vendorId).lean(), AgreementTemplateDoc.findById(input.templateId).lean()]);
  if (!v) throw notFound("Vendor not found");
  if (!t) throw notFound("Template not found");
  if (t.status !== "approved") throw conflict("Use the approved version of this template");
  if (v.kycStatus !== "approved") throw conflict("Approve the vendor's KYC before issuing an agreement");
  if (await VendorAgreement.exists({ vendorId: v._id, status: "issued" })) throw conflict("An agreement is already waiting for this vendor. Withdraw it first.");
  const id = await nextId("AGR");
  await VendorAgreement.create({
    _id: id, vendorId: v._id, templateId: t._id, templateName: t.name, templateVersion: t.version, body: t.body,
    effectiveFrom: input.effectiveFrom, expiresOn: input.expiresOn, issuedBy: req.user!.userId, issuedAt: new Date(),
  });
  await audit(req, { action: "agreement.issue", entity: "agreement", entityId: id, after: { vendorId: v._id, templateId: t._id, templateVersion: t.version, effectiveFrom: input.effectiveFrom, expiresOn: input.expiresOn } });
  const u = await User.findById(v.userId).select("_id email mobile").lean();
  if (u) await notify("agreement.issued", [{ userId: u._id, email: u.email, mobile: u.mobile }], { agreementId: id, effectiveFrom: input.effectiveFrom, expiresOn: input.expiresOn });
  return id;
}

/** Accepting records who, when and from where; the text is the copy kept in the agreement. */
export async function acceptAgreement(req: Request, id: string, vendorId: string, input: AgreementAcceptInput) {
  const a = await load(id, vendorId);
  if (a.status !== "issued") throw new AppError(409, "INVALID_TRANSITION", `This agreement is already ${a.status}`);
  if (a.expiresOn < todayIST()) throw conflict("This agreement's end date has passed. Ask OOHRENA for a new one.");
  const at = new Date();
  const done = await VendorAgreement.updateOne({ _id: id, status: "issued" }, { $set: { status: "accepted", accepted: { by: req.user!.userId, name: input.acceptedName, at, ip: req.ip } } });
  if (!done.modifiedCount) throw conflict("The agreement changed. Refresh and try again.");
  await audit(req, { action: "agreement.accept", entity: "agreement", entityId: id, before: { status: "issued" }, after: { status: "accepted", acceptedName: input.acceptedName, templateVersion: a.templateVersion } });
}

/** Withdraws one the vendor hasn't accepted, or ends an accepted one. It stays readable. */
export async function endAgreement(req: Request, id: string, reason: string) {
  const a = await load(id);
  if (a.status === "terminated") throw new AppError(409, "INVALID_TRANSITION", "This agreement has already ended");
  const done = await VendorAgreement.updateOne({ _id: id, status: a.status }, { $set: { status: "terminated", ended: { by: req.user!.userId, at: new Date(), reason } } });
  if (!done.modifiedCount) throw conflict("The agreement changed. Refresh and try again.");
  await audit(req, { action: "agreement.terminate", entity: "agreement", entityId: id, before: { status: a.status }, after: { status: "terminated" }, reason });
}

export async function agreementPdf(a: AgreementItem) {
  const plain = (s: string) => s.replace(/\u20B9/g, "Rs. ");
  return renderPdf(`Agreement ${a.agreementId}`, `${a.templateName}, version ${a.templateVersion}`, [
    { kind: "kv", rows: [["Vendor", `${a.vendorName} (${a.vendorId})`], ["From", a.effectiveFrom], ["Until", a.expiresOn], ["Accepted by", a.acceptedName ? `${a.acceptedName}, ${dayIST(a.acceptedAt!)}` : "Not accepted yet"], ...(a.endedAt ? [["Ended", `${dayIST(a.endedAt)}: ${a.endReason ?? ""}`] as [string, string]] : [])] },
    ...plain(a.body ?? "").split(/\n{2,}/).map((text) => ({ kind: "text" as const, text })),
    ...(a.rates?.length
      ? [
          { kind: "heading" as const, text: "Media rates approved under this agreement" },
          {
            kind: "table" as const,
            head: ["Site", "Version", "Vendor rate (Rs.)", "Agreed (Rs.)", "Valid"],
            rows: a.rates.map((r) => [`${r.title} (${r.inventoryId})`, r.version, r.vendorRate, r.negotiated ?? "-", `${r.validFrom} to ${r.validUntil}`]),
            widths: [190, 50, 80, 80, 115],
          },
        ]
      : []),
  ]);
}

/* ---------- Activation ---------- */
export async function activationView(vendorId: string, staff: boolean): Promise<VendorActivationView> {
  const [v, rec, agreements, sites] = await Promise.all([
    Vendor.findById(vendorId).select("kycStatus").lean(),
    VendorActivation.findById(vendorId).lean(),
    VendorAgreement.find({ vendorId }).select("-body").lean<Row[]>(),
    Inventory.countDocuments({ vendorId, status: "approved", dataType: "VERIFIED" }),
  ]);
  if (!v) throw notFound("Vendor not found");
  const current = agreementOn(agreements.map(dated), todayIST());
  const kyc = v.kycStatus === "approved";
  const checks: VendorActivationView["checks"] = [
    { key: "kyc", ok: kyc, detail: kyc ? "Approved" : `KYC is ${v.kycStatus}` },
    { key: "agreement", ok: !!current, detail: current ? `${current.agreementId} until ${dayText(current.expiresOn)}` : "No agreement in force" },
    { key: "site", ok: sites > 0, detail: sites ? `${sites} verified` : "No verified site" },
  ];
  const ready = checks.every((c) => c.ok);
  const active = !!rec?.active;
  const who = staff ? await names((rec?.history ?? []).map((h) => h.by)) : new Map<string, string>();
  return {
    vendorId, stage: active && ready ? "active" : kyc ? "verified" : "registered", lapsed: active && !ready, checks, ready,
    history: (rec?.history ?? []).map((h) => ({ action: h.action as "activate" | "deactivate", at: iso(h.at)!, reason: h.reason ?? null, ...(staff ? { byName: who.get(h.by) ?? null } : {}) })),
  };
}

export async function setActivation(req: Request, vendorId: string, input: VendorActivationInput) {
  const view = await activationView(vendorId, true);
  const on = input.action === "activate";
  const was = (await VendorActivation.findById(vendorId).lean())?.active ?? false;
  if (on === was) throw new AppError(409, "INVALID_TRANSITION", on ? "This vendor is already activated" : "This vendor isn't active");
  const missing = view.checks.filter((c) => !c.ok);
  if (on && missing.length) throw new AppError(409, "CONFLICT", `Can't activate yet: ${missing.map((c) => c.detail).join("; ")}`, { blockers: missing.map((c) => c.detail) });
  await VendorActivation.updateOne(
    { _id: vendorId },
    { $set: { active: on }, $push: { history: { action: input.action, by: req.user!.userId, at: new Date(), reason: input.reason ?? null } } },
    { upsert: true },
  );
  await audit(req, { action: `vendor.${input.action}`, entity: "vendor", entityId: vendorId, before: { active: was }, after: { active: on, checks: view.checks.map((c) => c.detail) }, reason: input.reason ?? null });
}

registerApprovalSource({
  permission: "agreements.manage",
  load: async (s) =>
    s.own || s.asked ? [] : (await AgreementTemplateDoc.find({ status: "draft" }).sort({ createdAt: 1 }).limit(100).lean()).map((t) => ({
      type: "agreement_template", typeLabel: "Agreement text", id: t._id, title: t.name, detail: `Version ${t.version}`, requestedBy: t.createdBy, notBy: [t.createdBy],
      requestedAt: (t as { createdAt: Date }).createdAt, permission: "agreements.manage" as const, tab: "agreements",
    })),
});
