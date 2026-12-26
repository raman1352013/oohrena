import { Router } from "express";
import { z } from "zod";
import {
  MAX_DOC_BYTES, PAYMENT_DIRECTIONS, PAYMENT_STATUSES, bankVerifyInput, fromDay, invoiceCreateInput, paymentDecisionInput, paymentEditInput, paymentMetaInput, platformRows, refundDue, refundMetaInput, timeIST, toDay, todayIST, vendorPayoutMetaInput,
  type BankVerifyInput, type CompanyDetails, type PaymentDirection,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { withIdempotency } from "../lib/idempotency.js";
import { audit } from "../lib/audit.js";
import { decryptString } from "../lib/crypto.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { renderPdf, pdfMoney } from "../lib/pdf.js";
import { readUpload } from "../lib/storage.js";
import { requireAuth, requirePermission, requireRecentAuth } from "../middleware/auth.js";
import { currentVendor, fileUpload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { Booking } from "../models/booking.js";
import { StoredFile } from "../models/files.js";
import { CreditNote, Invoice, Payment, PaymentHistory, VendorPayable } from "../models/finance.js";
import { User, Vendor } from "../models/foundation.js";
import { VendorBank } from "../models/vendor-kyc.js";
import { createInvoice, decidePayment, editPayment, paymentView, reconcile, reconciliationCsv, recordPayment, renderCreditNotePdf, renderInvoicePdf, syncPayables } from "../services/finance.js";
import { openReconciliationIssues } from "../services/daily-reconciliation.js";
import { logReportExport } from "../services/reports.js";
import { allOf, byBooking, byVendor, cityScopeOf, recordScope } from "../services/city-scope.js";
import { assertBodyInCities } from "../middleware/city-guard.js";

/** A payment due today is not late yet. */
const startOfToday = () => new Date(toDay(todayIST()));

const upload = fileUpload({ fileSize: MAX_DOC_BYTES, files: 1, fields: 20 });
type InvDoc = Awaited<ReturnType<typeof createInvoice>>;
const invoiceView = (i: InvDoc) => ({
  invoiceId: i._id, bookingId: i.bookingId, clientId: i.clientId ?? null, billTo: i.billTo, lines: i.lines, subtotal: i.subtotal, serviceFee: i.serviceFee,
  cgst: i.cgst, sgst: i.sgst, igst: i.igst ?? 0, gst: i.gst, total: i.total,
  supplier: (i.supplier as CompanyDetails | null) ?? null, sacCode: i.sacCode ?? "998361", placeOfSupply: i.placeOfSupply ?? null, isInterState: i.isInterState ?? false,
  advancePct: i.advancePct, advanceAmount: i.advanceAmount,
  issuedAt: i.issuedAt, dueDate: fromDay(i.dueDate.getTime()), status: i.status,
});
const payableView = (p: { bookingId: string; vendorId: string; base: number; gst: number; amount: number; paid: number; status: string; dueDate: Date }) => ({
  bookingId: p.bookingId, vendorId: p.vendorId, base: p.base, gst: p.gst, amount: p.amount, paid: p.paid, balance: p.amount - p.paid, status: p.status, dueDate: fromDay(p.dueDate.getTime()),
});

/** Refund owed = verified payments less the cancellation fee (`refundDue`) − verified refunds; listed when > 0. Unverified refunds are shown, not subtracted. */
async function pendingRefunds(scope: Record<string, unknown> = {}) {
  const bookings = await Booking.find(allOf({ status: "cancelled", "cancellation.refundable": { $gt: 0 } }, scope)).sort({ updatedAt: -1 }).limit(500).lean();
  const out = [];
  for (const b of bookings) {
    const rec = await reconcile(b._id);
    const owed = refundDue({ fee: b.cancellation?.fee ?? 0, refundable: b.cancellation?.refundable ?? 0 }, rec.client.received) - rec.client.refunded;
    if (owed <= 0.5) continue;
    const unverified = await Payment.find({ bookingId: b._id, direction: "refund", status: "unverified" }).select("amount").lean();
    out.push({
      bookingId: b._id, clientId: b.clientId ?? null, received: rec.client.received, refunded: rec.client.refunded,
      fee: b.cancellation?.fee ?? 0, owed: Math.round(owed), awaitingVerification: unverified.reduce((n, p) => n + p.amount, 0),
      rule: b.cancellation?.rule ?? null,
    });
  }
  return out;
}

/** Module 8: Finance / Audit workspace. Admin may record (maker) but only Finance verifies (checker) and sees amounts/evidence. */
/** userId → full name, so screens show who did something by name. */
async function userNames(ids: string[]) {
  const uniq = [...new Set(ids.filter(Boolean))];
  const rows = uniq.length ? await User.find({ _id: { $in: uniq } }).select("fullName").lean() : [];
  return new Map(rows.map((u) => [String(u._id), String((u as { fullName?: string }).fullName ?? "")]));
}

export function financeRoutes(cfg: Config) {
  const r = Router();

  r.get("/overview", requirePermission("finance.manage"), async (req, res) => {
    const scope = cityScopeOf(req);
    const deals = recordScope(scope);
    const on = await byBooking(scope);
    const bookings = await Booking.find(allOf({ status: { $in: ["confirmed", "live", "completed", "cancelled"] } }, deals)).select("_id").lean();
    for (const b of bookings) await syncPayables(b._id);
    const [toVerify, invoicesOpen, payablesDue, refundsPending, uninvoiced, banksToVerify] = await Promise.all([
      Payment.countDocuments(allOf({ status: "unverified" }, on)),
      Invoice.countDocuments(allOf({ status: { $in: ["issued", "partially_paid"] } }, on)),
      VendorPayable.countDocuments(allOf({ status: { $in: ["due", "partially_paid"] } }, on)),
      pendingRefunds(deals).then((rows) => rows.length),
      Booking.countDocuments(allOf({ status: { $nin: ["draft", "cancelled"] }, _id: { $nin: (await Invoice.find({}).select("bookingId").lean()).map((i) => i.bookingId) } }, deals)),
      VendorBank.countDocuments(allOf({ verifiedAt: null }, await byVendor(scope))),
    ]);
    const overdueInvoices = await Invoice.countDocuments(allOf({ status: { $in: ["issued", "partially_paid"] }, dueDate: { $lt: startOfToday() } }, on));
    res.json({ data: { toVerify, invoicesOpen, overdueInvoices, payablesDue, refundsPending, uninvoicedBookings: uninvoiced, banksToVerify } });
  });

  /** Bookings with their money position — the Finance working list. */
  r.get("/bookings", requirePermission("finance.manage"), async (req, res) => {
    const bookings = await Booking.find(allOf({ status: { $ne: "draft" } }, recordScope(cityScopeOf(req)))).sort({ createdAt: -1 }).limit(200).lean();
    const notes = new Map((await CreditNote.find({ bookingId: { $in: bookings.map((b) => b._id) } }).select("bookingId").lean()).map((c) => [c.bookingId, c._id]));
    const out = [];
    for (const b of bookings) {
      const rec = await reconcile(b._id);
      const inv = await Invoice.findOne({ bookingId: b._id }).select("_id status dueDate").lean();
      // Live test 17 Dec: sites named (F5, F2 looked like duplicates without them) and the overdue invoice marked (F4).
      const overdue = !!inv && ["issued", "partially_paid"].includes(String(inv.status)) && !!inv.dueDate && inv.dueDate < startOfToday();
      out.push({
        bookingId: b._id, status: b.status, total: b.total, start: fromDay(b.start.getTime()), end: fromDay(b.end.getTime()),
        sites: (b.items ?? []).map((i) => ({ inventoryId: i.inventoryId, title: i.title, city: i.city })),
        invoiceId: inv?._id ?? null, invoiceStatus: inv?.status ?? null, invoiceDueDate: inv?.dueDate ? fromDay(inv.dueDate.getTime()) : null, overdue, creditNoteId: notes.get(b._id) ?? null,
        client: rec.client, vendors: rec.vendors, checksOk: rec.checks.every((c) => c.ok),
      });
    }
    res.json({ data: out });
  });

  /* ---------- Invoices ---------- */
  r.post("/invoices", requirePermission("finance.record"), validateBody(invoiceCreateInput), async (req, res) => {
    const { bookingId, advancePct, dueDate } = req.body as z.infer<typeof invoiceCreateInput>;
    res.status(201).json({ data: invoiceView(await createInvoice(cfg, req, bookingId, advancePct, dueDate)) });
  });
  r.get("/invoices", requirePermission("finance.manage"), async (req, res) => {
    res.json({ data: (await Invoice.find(await byBooking(cityScopeOf(req))).sort({ issuedAt: -1 }).limit(200).lean()).map((i) => invoiceView(i as never)) });
  });

  r.get("/invoices/:id", requireAuth, async (req, res) => {
    const role = req.user!.role;
    const inv = await Invoice.findById(String(req.params.id)).lean<InvDoc>();
    if (!inv) throw notFound("Invoice not found");
    if (role === "client" && inv.clientId !== req.user!.orgId) throw notFound("Invoice not found");
    if (role !== "admin" && role !== "finance" && role !== "client") throw notFound("Invoice not found");

    if (req.query.format === "pdf") {
      await audit(req, { action: "invoice.export.pdf", entity: "invoice", entityId: inv._id });
      const pdf = await renderInvoicePdf(inv);
      res.setHeader("Content-Disposition", `inline; filename="invoice-${inv._id}.pdf"`);
      return res.type("application/pdf").send(pdf);
    }
    res.json({ data: invoiceView(inv) });
  });

  /* ---------- Credit Notes ---------- */
  r.get("/credit-notes", requirePermission("finance.manage"), async (req, res) => {
    const items = await CreditNote.find(await byBooking(cityScopeOf(req))).sort({ issuedAt: -1 }).limit(200).lean();
    res.json({ data: items });
  });

  r.get("/credit-notes/:id", requireAuth, async (req, res) => {
    const role = req.user!.role;
    const cn = await CreditNote.findById(String(req.params.id)).lean();
    if (!cn) throw notFound("Credit note not found");
    if (role === "client" && cn.clientId !== req.user!.orgId) throw notFound("Credit note not found");
    if (role !== "admin" && role !== "finance" && role !== "client") throw notFound("Credit note not found");

    if (req.query.format === "pdf") {
      await audit(req, { action: "credit_note.export.pdf", entity: "credit_note", entityId: cn._id });
      const pdf = await renderCreditNotePdf(cn);
      res.setHeader("Content-Disposition", `inline; filename="credit-note-${cn._id}.pdf"`);
      return res.type("application/pdf").send(pdf);
    }
    res.json({ data: cn });
  });

  /* ---------- Payments: record (maker) → verify (checker) ---------- */
  const recorder = (direction: PaymentDirection, schema: z.ZodTypeAny) => async (req: import("express").Request, res: import("express").Response) => {
    const meta = schema.safeParse(req.body ?? {});
    if (!meta.success) throw badRequest("Please check the payment details", meta.error.flatten());
    await assertBodyInCities(req);
    // A retried submit (double click, flaky network) with the same Idempotency-Key records the payment once.
    await withIdempotency(req, res, 201, async () => paymentView((await recordPayment(cfg, req, direction, meta.data as never, req.file)) as never, "finance"));
  };
  r.post("/payments", requirePermission("finance.record"), upload.single("file"), recorder("client_receipt", paymentMetaInput));
  r.post("/vendor-payments", requirePermission("finance.record"), upload.single("file"), recorder("vendor_payout", vendorPayoutMetaInput));
  r.post("/refunds", requirePermission("finance.record"), upload.single("file"), recorder("refund", refundMetaInput));

  r.get("/payments", requirePermission("finance.record"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(PAYMENT_STATUSES).optional(), direction: z.enum(PAYMENT_DIRECTIONS).optional(), bookingId: z.string().trim().optional() }), req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.direction) filter.direction = q.direction;
    if (q.bookingId) filter.bookingId = q.bookingId;
    const items = await Payment.find(allOf(filter, await byBooking(cityScopeOf(req)))).sort({ createdAt: -1 }).limit(300).lean();
    const audience = req.user!.role === "finance" ? "finance" : "admin";
    const names = audience === "finance" ? await userNames(items.flatMap((p) => [p.recordedBy, p.verifiedBy ?? ""])) : new Map<string, string>();
    res.json({
      data: items.map((p) => {
        const v = paymentView(p as never, audience);
        return audience === "finance" ? { ...v, recordedByName: names.get(p.recordedBy) ?? null, verifiedByName: p.verifiedBy ? (names.get(p.verifiedBy) ?? null) : null } : v;
      }),
    });
  });

  r.patch("/payments/:id", requirePermission("finance.record"), validateBody(paymentEditInput), async (req, res) => {
    res.json({ data: paymentView((await editPayment(req, String(req.params.id), req.body as z.infer<typeof paymentEditInput>)) as never, "finance") });
  });

  r.post("/payments/:id/verify", requirePermission("finance.verify"), requireRecentAuth(), validateBody(paymentDecisionInput), async (req, res) => {
    const { decision, reason } = req.body as z.infer<typeof paymentDecisionInput>;
    res.json({ data: await decidePayment(req, String(req.params.id), decision, reason) });
  });

  r.get("/payments/:id/history", requirePermission("finance.manage"), async (req, res) => {
    const p = await Payment.findById(String(req.params.id)).lean();
    if (!p) throw notFound("Payment not found");
    const rows = await PaymentHistory.find({ paymentId: p._id }).sort({ at: 1 }).lean();
    const names = await userNames([p.recordedBy, ...rows.map((h) => h.changedBy)]);
    // The record itself is the first entry, so History reads from creation onwards.
    const created = { paymentId: p._id, field: "created", old: null, new: p.amount, changedBy: p.recordedBy, reason: null, at: (p as { createdAt?: Date }).createdAt ?? null };
    res.json({ data: [created, ...rows.map(({ _id, ...h }) => h)].map((h) => ({ ...h, changedByName: names.get(h.changedBy) ?? null })) });
  });

  /** Payment evidence (encrypted at rest). Viewing it is logged. */
  r.get("/payments/:id/proof", requirePermission("finance.manage"), async (req, res) => {
    const p = await Payment.findById(String(req.params.id)).lean();
    if (!p) throw notFound("Payment not found");
    const f = await StoredFile.findById(p.proofFileId).lean();
    if (!f) throw notFound("Proof file not found");
    await audit(req, { action: "payment.proof.view", entity: "payment", entityId: p._id });
    res.setHeader("Content-Type", f.mime);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(await readUpload(cfg, f));
  });

  /* ---------- Vendor payables & bank details ---------- */
  r.get("/payables", requirePermission("finance.manage"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.string().trim().optional() }), req);
    const scope = cityScopeOf(req);
    const bookings = await Booking.find(allOf({ status: { $in: ["confirmed", "live", "completed", "cancelled"] } }, recordScope(scope))).select("_id").lean();
    for (const b of bookings) await syncPayables(b._id);
    const filter: Record<string, unknown> = q.status ? { status: q.status } : {};
    const items = await VendorPayable.find(allOf(filter, await byBooking(scope))).sort({ dueDate: 1 }).lean();
    const vendors = await Vendor.find({ _id: { $in: items.map((i) => i.vendorId) } }).select("_id legalName").lean();
    const bks = await Booking.find({ _id: { $in: items.map((i) => i.bookingId) } }).select("_id items.inventoryId items.title items.vendorId").lean();
    const sitesOf = (bookingId: string, vendorId: string) =>
      (bks.find((b) => b._id === bookingId)?.items ?? []).filter((i) => i.vendorId === vendorId).map((i) => ({ inventoryId: i.inventoryId, title: i.title }));
    res.json({ data: items.map((p) => ({ ...payableView(p), vendorName: vendors.find((v) => v._id === p.vendorId)?.legalName ?? null, sites: sitesOf(p.bookingId, p.vendorId) })) });
  });

  /** The number in the clear; null when it can't be read, for example because it was saved with another encryption key. */
  const accountNoOf = (b: { vendorId: string; accountNoEnc?: string | null }) => {
    if (!b.accountNoEnc) return null;
    try {
      return decryptString(cfg.encryptionKey, b.accountNoEnc);
    } catch {
      logger.warn({ vendorId: b.vendorId }, "A vendor's bank account number can't be decrypted");
      return null;
    }
  };

  const unreadable = () => new AppError(409, "CONFLICT", "This account number can't be read any more. The vendor has to enter it again");

  /** Full account number for making a payout — Finance only, logged every time. Requires recent re-auth. */
  r.get("/vendors/:id/bank", requirePermission("vendor.bank.read"), requireRecentAuth(), async (req, res) => {
    if (req.user!.role !== "finance") throw notFound();
    const b = await VendorBank.findOne({ vendorId: String(req.params.id) }).select("+accountNoEnc").lean();
    if (!b) throw notFound("No bank details on file for this vendor");
    const accountNo = accountNoOf(b);
    if (accountNo === null) throw unreadable();
    await audit(req, { action: "vendor.bank.view", entity: "vendor", entityId: String(req.params.id) });
    res.json({ data: { vendorId: b.vendorId, accountName: b.accountName, accountNo, ifsc: b.ifsc, bankName: b.bankName, verified: !!b.verifiedAt } });
  });

  /**
   * Test report 14 Dec: three vendors shared one holder name and IFSC with no warning. Flags, per vendor,
   * any other vendor with the same account number, or the same holder name at the same IFSC.
   */
  async function bankDuplicates() {
    const all = await VendorBank.find({}).select("+accountNoEnc vendorId accountName ifsc").lean();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const rows = all.map((b) => ({ vendorId: b.vendorId, acct: accountNoOf(b), nameIfsc: `${norm(b.accountName)}|${b.ifsc.toUpperCase()}` }));
    const out = new Map<string, string[]>();
    for (const r of rows) {
      const flags: string[] = [];
      if (r.acct === null) flags.push("Account number can't be read: the vendor has to enter it again");
      for (const o of rows) {
        if (o.vendorId === r.vendorId) continue;
        if (r.acct && o.acct === r.acct) flags.push(`Same account number as ${o.vendorId}`);
        else if (o.nameIfsc === r.nameIfsc) flags.push(`Same holder name and IFSC as ${o.vendorId}`);
      }
      if (flags.length) out.set(r.vendorId, flags);
    }
    return out;
  }

  /** F9: every vendor's bank details, masked (last 4 only). Default: the ones still waiting for Finance. */
  r.get("/vendor-banks", requirePermission("finance.manage"), async (req, res) => {
    const q = parseQuery(z.object({ status: z.enum(["unverified", "verified", "all"]).default("unverified") }), req);
    const filter = q.status === "all" ? {} : { verifiedAt: q.status === "verified" ? { $ne: null } : null };
    const banks = await VendorBank.find(allOf(filter, await byVendor(cityScopeOf(req)))).sort({ updatedAt: -1 }).limit(500).lean();
    const vendors = await Vendor.find({ _id: { $in: banks.map((b) => b.vendorId) } }).select("_id legalName userId business").lean();
    const owners = await User.find({ _id: { $in: vendors.map((v) => v.userId) } }).select("_id fullName").lean();
    const dups = await bankDuplicates();
    // Test report 14 Dec: nothing compared the holder name with the vendor. A word in common with the
    // legal name, trade name or owner's name counts as a match; anything else is shown to Finance.
    const STOP = new Set(["pvt", "private", "ltd", "limited", "llp", "and", "the", "media", "outdoor", "advertising", "ads", "co", "company", "india", "enterprises", "mr", "mrs", "ms"]);
    const words = (s: string | null | undefined) => new Set((s ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)));
    const nameMatch = (vendorId: string, holder: string) => {
      const v = vendors.find((x) => x._id === vendorId);
      if (!v) return false;
      const h = words(holder);
      const ref = new Set([...words(v.legalName), ...words((v.business as { tradeName?: string } | null)?.tradeName), ...words(owners.find((u) => u._id === v.userId)?.fullName)]);
      return [...h].some((w) => ref.has(w));
    };
    res.json({
      data: banks.map((b) => ({
        vendorId: b.vendorId, vendorName: vendors.find((v) => v._id === b.vendorId)?.legalName ?? null,
        accountName: b.accountName, accountMasked: `XXXX${b.accountLast4}`, ifsc: b.ifsc, bankName: b.bankName ?? null,
        verified: !!b.verifiedAt, verifiedAt: b.verifiedAt ?? null, updatedAt: (b as { updatedAt?: Date }).updatedAt ?? null,
        duplicateFlags: dups.get(b.vendorId) ?? [],
        nameMatchesVendor: nameMatch(b.vendorId, b.accountName),
      })),
    });
  });

  /** F10: cancelled bookings where verified receipts exceed verified refunds, up to the cancellation rule. */
  r.get("/refunds/pending", requirePermission("finance.manage"), async (req, res) => {
    res.json({ data: await pendingRefunds(recordScope(cityScopeOf(req))) });
  });

  r.post("/vendors/:id/bank/verify", requirePermission("finance.verify"), requireRecentAuth(), validateBody(bankVerifyInput), async (req, res) => {
    const vendorId = String(req.params.id);
    const bank = await VendorBank.findOne({ vendorId }).select("+accountNoEnc vendorId").lean();
    if (!bank) throw notFound("No bank details on file for this vendor");
    if (accountNoOf(bank) === null) throw unreadable();
    const { duplicateReviewNote } = req.body as BankVerifyInput;
    const flags = (await bankDuplicates()).get(vendorId) ?? [];
    if (flags.length && !duplicateReviewNote) throw new AppError(409, "CONFLICT", `This account matches another vendor's (${flags.join("; ")}). Check it, then verify with a note.`, { duplicateFlags: flags });
    const b = await VendorBank.findOneAndUpdate({ vendorId }, { $set: { verifiedBy: req.user!.userId, verifiedAt: new Date() } }, { returnDocument: "after" }).lean();
    if (!b) throw notFound("No bank details on file for this vendor");
    await audit(req, { action: "vendor.bank.verify", entity: "vendor", entityId: b.vendorId, after: { duplicateFlags: flags }, reason: duplicateReviewNote ?? null });
    res.json({ data: { vendorId: b.vendorId, verified: true } });
  });

  /** Bookings the daily check found wrong, and when it last ran. */
  r.get("/reconciliation", requirePermission("finance.manage"), async (req, res) => {
    res.json({ data: await openReconciliationIssues(await byBooking(cityScopeOf(req))) });
  });

  /* ---------- Reconciliation (JSON / CSV / PDF); exports are logged ---------- */
  r.get("/reconciliation/:bookingId", requirePermission("finance.manage"), async (req, res) => {
    const { format } = parseQuery(z.object({ format: z.enum(["json", "csv", "pdf"]).default("json") }), req);
    const rec = await reconcile(String(req.params.bookingId));
    if (format === "json") return res.json({ data: rec });
    await logReportExport(req, "reconciliation", { bookingId: rec.bookingId }, format);
    const name = `reconciliation-${rec.bookingId}.${format}`;
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    if (format === "csv") return res.type("text/csv").send(reconciliationCsv(rec));
    const pdf = await renderPdf(`Booking reconciliation — ${rec.bookingId}`, `Status ${rec.status} · Generated ${timeIST(rec.generatedAt)}`, [
      { kind: "heading", text: "Client" },
      { kind: "kv", rows: [["Billed", pdfMoney(rec.client.billed)], ["GST", pdfMoney(rec.client.billedGst)], ["Received (verified)", pdfMoney(rec.client.received)], ["Refunded (verified)", pdfMoney(rec.client.refunded)], ["Balance due", pdfMoney(rec.client.balanceDue)]] },
      { kind: "heading", text: "Vendor payables" },
      { kind: "table", head: ["Vendor", "Payable", "GST", "Paid", "Balance", "Status"], rows: rec.vendors.map((v) => [v.vendorId, pdfMoney(v.payable), pdfMoney(v.payableGst), pdfMoney(v.paid), pdfMoney(v.balance), v.status]) },
      { kind: "heading", text: "Platform" },
      { kind: "kv", rows: platformRows(rec).map(([k, v]) => [k, pdfMoney(v)]) },
      ...(rec.cancellation ? [{ kind: "text" as const, text: `Cancellation: ${rec.cancellation.rule}; fee ${pdfMoney(rec.cancellation.fee)}, refund due ${pdfMoney(refundDue(rec.cancellation, rec.client.received))}.` }] : []),
      { kind: "heading", text: "Consistency checks" },
      { kind: "table", head: ["Check", "OK", "Detail"], rows: rec.checks.map((c) => [c.name, c.ok ? "Yes" : "NO", c.detail]), widths: [200, 40, 259] },
    ]);
    return res.type("application/pdf").send(pdf);
  });

  /** Admin: payment status only (no amounts, evidence or bank data). */
  r.get("/bookings/:id/status", requirePermission("finance.status.read"), async (req, res) => {
    const id = String(req.params.id);
    const [inv, payables] = await Promise.all([Invoice.findOne({ bookingId: id }).select("_id status").lean(), (await syncPayables(id), VendorPayable.find({ bookingId: id }).select("vendorId status").lean())]);
    res.json({ data: { bookingId: id, invoice: inv ? { invoiceId: inv._id, status: inv.status } : null, payables: payables.map((p) => ({ vendorId: p.vendorId, status: p.status })) } });
  });

  return r;
}

/** Client: own invoices and payments. (Vendor payables live under /vendors/me/payables.) */
export function ownFinanceRoutes() {
  const r = Router();
  r.get("/clients/me/payments", requirePermission("payments.read.own"), async (req, res) => {
    const [invoices, payments, creditNotes] = await Promise.all([Invoice.find({ clientId: req.user!.orgId }).sort({ issuedAt: -1 }).lean(), Payment.find({ clientId: req.user!.orgId, direction: { $in: ["client_receipt", "refund"] }, status: { $ne: "rejected" } }).sort({ paidOn: -1 }).lean(), CreditNote.find({ clientId: req.user!.orgId }).select("invoiceId").lean()]);
    const notes = new Map(creditNotes.map((c) => [c.invoiceId, c._id]));
    res.json({ data: { invoices: invoices.map((i) => ({ ...invoiceView(i as never), creditNoteId: notes.get(i._id) ?? null })), payments: payments.map((p) => paymentView(p as never, "client")) } });
  });
  r.get("/clients/me/credit-notes", requirePermission("payments.read.own"), async (req, res) => {
    const items = await CreditNote.find({ clientId: req.user!.orgId }).sort({ issuedAt: -1 }).lean();
    res.json({ data: items });
  });
  return r;
}

/** Mounted inside the vendor router: GET /vendors/me/payables — own payables and payouts only. */
export async function ownPayables(vendorId: string) {
  const bookings = await VendorPayable.find({ vendorId }).select("bookingId").lean();
  for (const b of bookings) await syncPayables(b.bookingId);
  const [payables, payouts] = await Promise.all([VendorPayable.find({ vendorId }).sort({ dueDate: 1 }).lean(), Payment.find({ vendorId, direction: "vendor_payout", status: { $ne: "rejected" } }).sort({ paidOn: -1 }).lean()]);
  return { payables: payables.map(payableView), payouts: payouts.map((p) => paymentView(p as never, "vendor")) };
}
