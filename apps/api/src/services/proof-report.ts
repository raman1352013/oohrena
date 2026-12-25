import { createHash } from "node:crypto";
import type { Request } from "express";
import {
  dayIST, fromDay, gpsLabel, isStaffRole, timeIST,
  type ProofReportAcceptanceInput, type ProofReportSite, type ProofReportSnapshot, type ProofReportView,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { renderPdf, pdfMoney, type PdfBlock } from "../lib/pdf.js";
import { AllClear } from "../models/all-clear.js";
import { Booking } from "../models/booking.js";
import { Campaign, Issue, Proof, ProofSchedule } from "../models/execution.js";
import { Invoice, Payment } from "../models/finance.js";
import { Client } from "../models/foundation.js";
import { MonitoringInspection } from "../models/monitoring.js";
import { ProofReport } from "../models/proof-report.js";
import { Creative, ServiceWorkOrder } from "../models/service-work-order.js";
import { campaignVerification, loadCampaignFor } from "./verification.js";
import { allOf, cityScopeOf, isLimited, recordScope } from "./city-scope.js";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const L3_RANK: Record<string, number> = { verified: 3, submitted: 2, rejected: 1 };

/** Appendix K, built only from records. Exceptions are the client-visible ones with their client-safe text. */
async function buildSnapshot(campaignId: string, reportId: string, version: number, generatedBy: string): Promise<ProofReportSnapshot> {
  const c = (await Campaign.findById(campaignId).lean())!;
  const [b, client, summary, creative, swos, slots, alcs, mons, issues, invoice, receipts] = await Promise.all([
    Booking.findById(c.bookingId).lean(),
    c.clientId ? Client.findById(c.clientId).select("companyName contacts").lean() : null,
    campaignVerification(campaignId, "staff"),
    Creative.findOne({ bookingId: c.bookingId, status: "approved" as never }).sort({ version: -1 }).lean(),
    ServiceWorkOrder.find({ bookingId: c.bookingId, type: "printing", status: { $nin: ["cancelled", "rejected"] } }).lean(),
    ProofSchedule.find({ campaignId, type: "before" }).lean(),
    AllClear.find({ campaignId }).lean(),
    MonitoringInspection.find({ bookingId: c.bookingId }).lean(),
    Issue.find({ campaignId, clientVisible: true }).sort({ createdAt: 1 }).lean(),
    Invoice.findOne({ bookingId: c.bookingId }).lean(),
    Payment.find({ bookingId: c.bookingId, status: "verified", direction: "client_receipt" }).lean(),
  ]);
  const approvedSets = slots.map((s) => s.approvedSubmissionId).filter((x): x is string => !!x);
  const l1Proofs = await Proof.find({ submissionId: { $in: approvedSets } }).sort({ uploadedAt: 1 }).lean();

  const sites: ProofReportSite[] = (b?.items ?? []).map((it) => {
    const inv = it.inventoryId;
    const v = summary.sites.find((s) => s.inventoryId === inv);
    const slot = slots.find((s) => s.inventoryId === inv);
    const set = l1Proofs.filter((p) => p.inventoryId === inv && p.submissionId === slot?.approvedSubmissionId);
    const first = set[0];
    const alc = alcs.find((a) => a.inventoryId === inv);
    const alcLast = alc?.submissions[alc.submissions.length - 1];
    const mon = mons.filter((m) => m.inventoryId === inv).sort((x, y) => (L3_RANK[y.status] ?? 0) - (L3_RANK[x.status] ?? 0))[0];
    return {
      inventoryId: inv, title: it.title, city: it.city, category: it.category, from: fromDay(it.from.getTime()), to: fromDay(it.to.getTime()),
      creative: creative ? { version: creative.version, approvedAt: iso(creative.decidedAt) } : null,
      printing: swos.filter((w) => w.inventoryIds.includes(inv)).map((w) => ({
        serviceWorkOrderId: w._id as string, qc: w.qc?.result ?? "pending", qcAt: iso(w.qc?.at), acceptedQty: w.qc?.acceptedQty ?? null, rejectedQty: w.qc?.rejectedQty ?? null,
        dispatchedAt: iso(w.dispatch?.at as Date | undefined), carrier: (w.dispatch?.carrier as string | undefined) ?? null, dispatchedQty: (w.dispatch?.quantity as number | undefined) ?? null,
        deliveredAt: iso(w.delivery?.at as Date | undefined), receivedBy: (w.delivery?.receivedBy as string | undefined) ?? null, damage: (w.delivery?.damage as string | undefined) ?? null,
      })),
      layer1: {
        status: v?.layer1 ?? "missing", submissionId: slot?.approvedSubmissionId ?? null, installer: first?.installerName ?? null, uploadedAt: iso(first?.uploadedAt),
        gps: first ? gpsLabel({ gpsSource: first.gpsSource as "device" | "none", distanceM: first.distanceM, accuracyM: first.accuracyM }) : null,
        beforePhotos: set.filter((p) => p.phase === "before_installation").length, afterPhotos: set.filter((p) => p.phase === "after_installation").length, proofIds: set.map((p) => p._id),
      },
      layer2: { status: v?.layer2 ?? "not_started", allClearId: alc?._id ?? null, declarant: alcLast?.declarantName ?? null, submittedAt: iso(alcLast?.at), verifiedAt: alc?.status === "verified" ? iso(alc.decidedAt) : null, late: !!alc?.wasLate },
      layer3: { status: v?.layer3 ?? "not_required", inspectionId: mon?._id ?? null, outcome: mon?.outcome ?? null, inspectedAt: iso(mon?.submissions[mon.submissions.length - 1]?.at) },
    };
  });

  const fv = c.finalVerification;
  const verified = !!fv?.status && fv.status !== "pending";
  return {
    reportId, version, completeness: verified ? "COMPLETE" : "INCOMPLETE",
    campaignId, bookingId: c.bookingId, client: client?.companyName ?? client?.contacts?.[0]?.name ?? null,
    start: fromDay(c.start.getTime()), end: fromDay(c.end.getTime()), budget: b?.total ?? 0,
    generatedBy, generatedAt: new Date().toISOString(), sites,
    exceptions: issues.map((i) => ({ issueId: i._id, category: i.category, status: i.status, text: i.clientNote ?? "", resolvedAt: iso(i.resolvedAt), correctiveWorkOrderIds: i.correctiveWorkOrderIds ?? [] })),
    adminVerification: { status: fv?.status ?? "pending", at: iso(fv?.at), override: fv?.status === "verified_with_override" },
    finance: { invoiceId: invoice?._id ?? null, invoiced: invoice?.total ?? b?.total ?? 0, received: receipts.reduce((n, p) => n + p.amount, 0) },
    blockers: verified ? [] : [...summary.blockers, "Admin final verification pending"],
  };
}

/** Each call adds a version; earlier versions are kept unchanged. */
export async function generateProofReport(req: Request, campaignId: string) {
  const c = await Campaign.findById(campaignId).select("_id clientId").lean();
  if (!c) throw notFound("Campaign not found");
  const last = await ProofReport.findOne({ campaignId }).sort({ version: -1 }).select("version").lean();
  const version = (last?.version ?? 0) + 1;
  const id = await nextId("PRR");
  const snapshot = await buildSnapshot(campaignId, id, version, req.user!.userId);
  const sha256 = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  try {
    await ProofReport.create({ _id: id, campaignId, clientId: c.clientId ?? null, version, completeness: snapshot.completeness, snapshot, sha256, generatedBy: req.user!.userId });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new AppError(409, "CONFLICT", "Another version was just generated; refresh and try again");
    throw e;
  }
  await audit(req, { action: "proof_report.generate", entity: "proof_report", entityId: id, after: { campaignId, version, completeness: snapshot.completeness, sha256 } });
  return view((await ProofReport.findById(id).lean())!, true);
}

function view(r: { _id: string; version: number; campaignId: string; completeness: string; createdAt?: Date; sha256: string; acceptance?: { decision: string; by: string; at: Date; remarks?: string | null } | null }, latest: boolean): ProofReportView {
  return {
    reportId: r._id, version: r.version, campaignId: r.campaignId, completeness: r.completeness as ProofReportView["completeness"],
    generatedAt: (r.createdAt ?? new Date()).toISOString(), sha256: r.sha256, latest,
    acceptance: r.acceptance ? { decision: r.acceptance.decision as "accepted" | "revision_requested", by: r.acceptance.by, at: r.acceptance.at.toISOString(), remarks: r.acceptance.remarks ?? null } : null,
  };
}

export async function listProofReports(req: Request, campaignId: string) {
  const c = await loadCampaignFor(req, campaignId);
  const rows = await ProofReport.find({ campaignId: c._id }).sort({ version: -1 }).select("-snapshot").lean();
  return rows.map((r, i) => view(r, i === 0));
}

/** Latest version per campaign: staff see every campaign, a client only their own. */
export async function listAllProofReports(req: Request) {
  const u = req.user!;
  const filter = isStaffRole(u.role) ? {} : { clientId: u.orgId ?? "__none__" };
  const scope = cityScopeOf(req);
  const cities = isLimited(scope) ? { campaignId: { $in: await Campaign.distinct("_id", recordScope(scope)) } } : {};
  const rows = await ProofReport.find(allOf(filter, cities)).sort({ campaignId: 1, version: -1 }).select("-snapshot").limit(2000).lean();
  const seen = new Set<string>();
  return rows
    .filter((r) => (seen.has(r.campaignId) ? false : (seen.add(r.campaignId), true)))
    .map((r) => view(r, true))
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

/** Only the campaign's client and staff; another client gets 404. Every download is audited. */
async function loadReportFor(req: Request, id: string) {
  const r = await ProofReport.findById(id).lean();
  const u = req.user!;
  if (!r || (!isStaffRole(u.role) && !(u.role === "client" && r.clientId === u.orgId))) throw notFound("Report not found");
  return r;
}

export async function proofReportPdf(req: Request, id: string) {
  const r = await loadReportFor(req, id);
  await audit(req, { action: "proof_report.download", entity: "proof_report", entityId: r._id, after: { campaignId: r.campaignId, version: r.version } });
  return { filename: `${r.campaignId}-proof-report-v${r.version}.pdf`, pdf: await renderReport(r.snapshot as ProofReportSnapshot, r.acceptance ?? null, r.sha256) };
}

export async function acceptProofReport(req: Request, id: string, input: ProofReportAcceptanceInput) {
  const r = await loadReportFor(req, id);
  if (req.user!.role !== "client") throw notFound("Report not found");
  const latest = await ProofReport.findOne({ campaignId: r.campaignId }).sort({ version: -1 }).select("_id").lean();
  if (latest?._id !== r._id) throw new AppError(409, "INVALID_TRANSITION", "A newer version of this report exists");
  if (r.completeness !== "COMPLETE") throw new AppError(409, "VERIFICATION_INCOMPLETE", "This report is not complete yet");
  const acceptance = { decision: input.decision, by: req.user!.userId, at: new Date(), remarks: input.remarks ?? null };
  const upd = await ProofReport.updateOne({ _id: r._id, acceptance: null }, { $set: { acceptance } });
  if (!upd.modifiedCount) throw new AppError(409, "INVALID_TRANSITION", "You have already responded to this report");
  await audit(req, { action: `proof_report.${input.decision}`, entity: "proof_report", entityId: r._id, after: { campaignId: r.campaignId, version: r.version, decision: input.decision }, reason: input.remarks ?? null });
  return view({ ...r, acceptance }, true);
}

const dots = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

function renderReport(s: ProofReportSnapshot, acceptance: { decision: string; by: string; at: Date; remarks?: string | null } | null, sha256: string) {
  const incomplete = s.completeness === "INCOMPLETE";
  const blocks: PdfBlock[] = [
    ...(incomplete ? [{ kind: "heading" as const, text: "INCOMPLETE — not the final report" }, { kind: "text" as const, text: s.blockers.join("\n") || "Admin final verification is pending." }] : []),
    { kind: "heading", text: "Cover" },
    { kind: "kv", rows: [["Report", `${s.reportId} · version ${s.version}`], ["Campaign", s.campaignId], ["Booking", s.bookingId], ["Client", s.client ?? "—"], ["Period", `${s.start} to ${s.end}`], ["Generated", timeIST(s.generatedAt)]] },
    { kind: "heading", text: "Campaign summary" },
    { kind: "kv", rows: [["Sites", s.sites.length], ["Budget", pdfMoney(s.budget)]] },
    { kind: "heading", text: "Site-wise proof index" },
    { kind: "table", head: ["Asset", "Location", "Dates", "L1", "L2", "L3"], rows: s.sites.map((x) => [x.inventoryId, `${x.title}, ${x.city}`, `${x.from} to ${x.to}`, x.layer1.status, x.layer2.status, x.layer3.status]) },
    ...s.sites.flatMap((x): PdfBlock[] => [
      { kind: "heading", text: `${x.inventoryId} — ${x.title}` },
      {
        kind: "kv",
        rows: [
          ["Creative", x.creative ? `v${x.creative.version} approved ${x.creative.approvedAt ? dayIST(x.creative.approvedAt) : ""}` : "—"],
          ["Printing QC / dispatch", x.printing.length ? x.printing.map((p) => `${p.qc}${p.acceptedQty != null ? ` (${p.acceptedQty} accepted, ${p.rejectedQty ?? 0} rejected)` : ""}${p.dispatchedAt ? `, dispatched ${dayIST(p.dispatchedAt)}${p.dispatchedQty != null ? ` (${p.dispatchedQty})` : ""}` : ""}${p.deliveredAt ? `, delivered ${dayIST(p.deliveredAt)} to ${p.receivedBy}${p.damage ? ` — damage: ${p.damage}` : ""}` : ""}`).join("; ") : "—"],
          ["Layer 1 installation", x.layer1.submissionId ? dots(x.layer1.submissionId, x.layer1.installer, x.layer1.uploadedAt && timeIST(x.layer1.uploadedAt)) : x.layer1.status],
          ["Photos (before / after)", `${x.layer1.beforePhotos} / ${x.layer1.afterPhotos}`],
          ["Location", x.layer1.gps ?? "—"],
          ["Layer 2 All Clear", x.layer2.allClearId ? dots(x.layer2.allClearId, `${x.layer2.status}${x.layer2.late ? " (late)" : ""}`, x.layer2.declarant) : x.layer2.status],
          ["Layer 3 monitoring", x.layer3.inspectionId ? dots(x.layer3.inspectionId, x.layer3.status, x.layer3.outcome) : x.layer3.status],
        ],
      },
    ]),
    { kind: "heading", text: "Exceptions and corrective actions" },
    s.exceptions.length
      ? { kind: "table", head: ["Exception", "Type", "Status", "Note", "Corrective"], rows: s.exceptions.map((e) => [e.issueId, e.category, e.status, e.text.slice(0, 40), e.correctiveWorkOrderIds.join(", ") || "—"]) }
      : { kind: "text", text: "None reported." },
    { kind: "heading", text: "Admin verification" },
    { kind: "kv", rows: [["Status", s.adminVerification.status.replace(/_/g, " ")], ["Date", s.adminVerification.at ? dayIST(s.adminVerification.at) : "—"]] },
    { kind: "heading", text: "Finance summary" },
    { kind: "kv", rows: [["Invoice", s.finance.invoiceId ?? "—"], ["Invoiced", pdfMoney(s.finance.invoiced)], ["Received (verified)", pdfMoney(s.finance.received)]] },
    { kind: "heading", text: "Client acceptance" },
    acceptance
      ? { kind: "kv", rows: [["Decision", acceptance.decision.replace(/_/g, " ")], ["By", acceptance.by], ["Date", dayIST(acceptance.at)], ["Remarks", acceptance.remarks ?? "—"]] }
      : { kind: "text", text: "Pending." },
    { kind: "text", text: `Record checksum (SHA-256): ${sha256}` },
  ];
  return renderPdf(`${incomplete ? "INCOMPLETE — " : ""}Digital Proof Report ${s.campaignId}`, `${s.reportId} · version ${s.version}`, blocks);
}
