import type { NextFunction, Request, Response } from "express";
import { isStaffRole, type SessionUser } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, notFound } from "../lib/errors.js";
import { AllClear } from "../models/all-clear.js";
import { AssetVerification } from "../models/asset-verification.js";
import { Booking, Quote, WorkOrder } from "../models/booking.js";
import { Campaign, Issue, Proof } from "../models/execution.js";
import { ExternalBooking } from "../models/external-booking.js";
import { CreditNote, Invoice, Payment } from "../models/finance.js";
import { Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { Lead } from "../models/lead.js";
import { MonitoringInspection } from "../models/monitoring.js";
import { OfficialPartnerApplication } from "../models/official-partner.js";
import { RateCard } from "../models/partner-network.js";
import { ProofReport } from "../models/proof-report.js";
import { Creative, ServiceWorkOrder } from "../models/service-work-order.js";
import { coversCities } from "../services/city-scope.js";

/**
 * Priority 1: staff limited to some cities. Deny by default:
 *  1. every typed ID in the path, query or JSON body must belong to the person's cities, otherwise 404 (and an audit entry);
 *  2. a route without such an ID must be on the list below, whose handlers filter by city, otherwise 403.
 * A new staff route is therefore closed for limited people until someone adds the filter and lists it here.
 * Founder, Director, Admin and staff without a city limit pass straight through.
 */
type Found = { cityIds: string[]; any?: boolean } | null;
type Finder = (id: string, user: SessionUser) => Promise<Found>;

const list = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
const deal = (m: typeof Booking | typeof Quote | typeof WorkOrder | typeof Lead | typeof Campaign | typeof ServiceWorkOrder): Finder => async (id) => {
  const d = await (m as typeof Booking).findById(id).select("cityIds").lean<{ cityIds?: string[] }>();
  return d ? { cityIds: list(d.cityIds) } : null;
};
const booking = deal(Booking);
const campaign = deal(Campaign);
const listing: Finder = async (id) => {
  const i = await Inventory.findById(id).select("cityId").lean<{ cityId?: string | null }>();
  return i ? { cityIds: i.cityId ? [i.cityId] : [] } : null;
};
const vendor: Finder = async (id) => {
  const v = await Vendor.findById(id).select("cityId").lean<{ cityId?: string | null }>();
  if (!v) return null;
  const sites = (await Inventory.distinct("cityId", { vendorId: id })) as (string | null)[];
  return { cityIds: [...new Set([v.cityId, ...sites].filter((x): x is string => !!x))], any: true };
};
/** A child record takes the cities of its parent. */
const child = (m: { findById: (id: string) => { select: (f: string) => { lean: () => Promise<unknown> } } }, field: string, parent: Finder): Finder => async (id, user) => {
  const d = (await m.findById(id).select(field).lean()) as Record<string, string | null> | null;
  if (!d) return null;
  return d[field] ? parent(d[field]!, user) : { cityIds: [] };
};

const FINDERS: Record<string, Finder> = {
  CTY: async (id) => ({ cityIds: [id] }),
  INV: listing,
  VND: vendor,
  LD: deal(Lead),
  QT: async (id, user) => {
    if (/-V\d+$/.test(id)) return deal(Quote)(id, user);
    const q = await Quote.findOne({ quoteNo: id }).select("cityIds").lean<{ cityIds?: string[] }>();
    return q ? { cityIds: list(q.cityIds) } : null;
  },
  BK: booking,
  WO: deal(WorkOrder),
  CMP: campaign,
  SWO: deal(ServiceWorkOrder),
  TXI: child(Invoice as never, "bookingId", booking),
  PAY: child(Payment as never, "bookingId", booking),
  CRN: child(CreditNote as never, "bookingId", booking),
  ISS: child(Issue as never, "bookingId", booking),
  PRF: child(Proof as never, "bookingId", booking),
  ALC: child(AllClear as never, "bookingId", booking),
  MON: child(MonitoringInspection as never, "bookingId", booking),
  CRV: child(Creative as never, "bookingId", booking),
  PRR: child(ProofReport as never, "campaignId", campaign),
  AVR: child(AssetVerification as never, "inventoryId", listing),
  XBK: child(ExternalBooking as never, "inventoryId", listing),
  RTC: child(RateCard as never, "vendorId", vendor),
  OPA: child(OfficialPartnerApplication as never, "vendorId", vendor),
  INS: async (id, user) => {
    const p = await Proof.findOne({ submissionId: id }).select("bookingId").lean<{ bookingId: string }>();
    return p ? booking(p.bookingId, user) : null;
  },
};
/** Later modules (employees, tasks, CRM) register how their IDs map to cities. */
export function registerCityFinder(prefix: string, finder: Finder) {
  FINDERS[prefix] = finder;
}

/** The master cities of any record with a typed ID; null = no such record (or an ID kind without a city). */
export async function recordCities(id: string, user: SessionUser): Promise<Found> {
  const prefix = prefixOf(id);
  return prefix ? FINDERS[prefix]!(id, user) : null;
}

const TYPED_ID = /^([A-Z]{2,3})-(?:[A-Z0-9]{2,5}-|\d{4}-)?\d{4,6}(?:-V\d+)?$/;
const prefixOf = (v: string) => {
  const m = TYPED_ID.exec(v);
  return m && FINDERS[m[1]!] ? m[1]! : null;
};

/** Every typed ID used as a whole value (text that merely mentions an ID isn't a reference). */
function idsIn(v: unknown, out = new Set<string>(), depth = 0): Set<string> {
  if (typeof v === "string") { if (prefixOf(v)) out.add(v); }
  else if (Array.isArray(v)) v.slice(0, 1000).forEach((x) => idsIn(x, out, depth + 1));
  else if (v && typeof v === "object" && depth < 8) Object.values(v).forEach((x) => idsIn(x, out, depth + 1));
  return out;
}

/** Same answer for "another city's" and "doesn't exist"; the attempt is written to the audit log. */
export async function denyCity(req: Request, what: string): Promise<never> {
  await audit(req, { action: "access.city_denied", entity: "route", entityId: what, after: { method: req.method, path: (req.baseUrl + req.path).slice(0, 300) } });
  throw notFound();
}

export async function assertIdInCities(req: Request, id: string) {
  const own = req.user?.cityIds ?? null;
  const prefix = prefixOf(id);
  if (!own || !prefix) return;
  const f = await FINDERS[prefix]!(id, req.user!);
  if (!f) return; // unknown record: the handler answers 404
  const ok = f.any ? f.cityIds.some((c) => own.includes(c)) : coversCities(own, f.cityIds);
  if (!ok) await denyCity(req, id);
}

/** For multipart forms, which are parsed inside the route: call after the upload middleware. */
export async function assertBodyInCities(req: Request) {
  if (!req.user?.cityIds) return;
  for (const id of idsIn(req.body)) await assertIdInCities(req, id);
}

/** Own account, public reference data and the open marketplace: nothing here depends on a staff member's cities. */
const OPEN = [
  /^\/auth(\/|$)/, /^\/system\/health$/, /^\/consents$/, /^\/geo\/locations(\/added)?$/, /^\/cities(\/|$)/, /^\/public\//, /^\/inventory(\/|$)/, /^\/service-catalogue$/,
];

/** Staff lists and actions whose handlers apply the city filter themselves. "METHOD /path", ":x" = one part. */
export const CITY_AWARE_ROUTES: string[] = [
  "GET /management/overview", "GET /management/cities", "GET /management/approvals", "GET /management/metrics",
  "GET /admin/dashboard", "GET /admin/leads", "POST /admin/leads", "GET /admin/quotes", "GET /admin/bookings", "GET /admin/bookings/work-orders", "GET /admin/bookings/awaiting",
  "GET /admin/vendors", "GET /admin/inventory", "GET /admin/inventory/summary", "GET /admin/permits", "GET /admin/duplicates", "POST /admin/duplicates/:id/resolve",
  "GET /admin/verifications/queue", "GET /admin/verifications/reverification",
  "GET /admin/proofs", "GET /admin/installation-proofs", "GET /admin/proofs/overdue", "GET /admin/issues", "GET /admin/campaigns",
  "GET /admin/monitoring-inspections", "GET /admin/official-partners", "GET /admin/service-work-orders", "GET /admin/service-work-orders/partners", "GET /admin/cities",
  "GET /all-clears", "GET /proof-reports", "GET /rate-cards", "GET /rate-cards/compare", "GET /asset-ownership", "GET /asset-ownership/undeclared", "GET /creatives",
  "GET /holds", "POST /holds", "DELETE /holds/:id", "GET /files/:id",
  "GET /finance/overview", "GET /finance/bookings", "GET /finance/invoices", "GET /finance/credit-notes", "GET /finance/payments", "GET /finance/payables",
  "GET /finance/vendor-banks", "GET /finance/refunds/pending", "GET /finance/reconciliation", "POST /finance/payments", "POST /finance/vendor-payments", "POST /finance/refunds", "POST /creatives",
  "GET /reports/vendor-performance", "GET /reports/funnel", "GET /reports/revenue", "GET /reports/exceptions",
  "GET /partner/leads",
];
const compile = (r: string) => {
  const [method, path] = r.split(" ") as [string, string];
  return { method, re: new RegExp(`^${path.replace(/[.+*?^${}()|[\]\\]/g, "\\$&").replace(/:[a-zA-Z]+/g, "[^/]+")}$`) };
};
let compiled: ReturnType<typeof compile>[] | null = null;
/** Later modules add their own filtered routes. */
export function allowCityRoutes(routes: string[]) {
  for (const r of routes) if (!CITY_AWARE_ROUTES.includes(r)) CITY_AWARE_ROUTES.push(r);
  compiled = null;
}

export function cityGuard() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u || !u.cityIds || !isStaffRole(u.role)) return next();
    const path = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
    if (OPEN.some((re) => re.test(path))) return next();

    const inPath = path.split("/").map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).filter((s) => prefixOf(s));
    const ids = new Set([...inPath, ...idsIn(req.query), ...(req.body ? idsIn(req.body) : [])]);
    for (const id of ids) await assertIdInCities(req, id);

    if (inPath.length) return next();
    compiled ??= CITY_AWARE_ROUTES.map(compile);
    const method = req.method === "HEAD" ? "GET" : req.method;
    if (compiled.some((c) => c.method === method && c.re.test(path))) return next();
    await audit(req, { action: "access.city_denied", entity: "route", entityId: `${req.method} ${path}`.slice(0, 200) });
    throw new AppError(403, "FORBIDDEN", "This page is only for people who work across all cities");
  };
}
