import type { Request } from "express";
import {
  MANAGEMENT_METRICS, METRIC_GROUP_LABEL, can, toDay, todayIST,
  type CityComparisonRow, type CityOption, type CityStatus, type ManagementAlert, type ManagementOverview, type MetricDef, type MetricKey, type MetricValue, type Role,
} from "@oohrena/shared";
import { AllClear } from "../models/all-clear.js";
import { AssetPermit } from "../models/asset-permit.js";
import { AuditLog } from "../models/audit-log.js";
import { AvailabilityBlock } from "../models/availability.js";
import { Booking, Quote } from "../models/booking.js";
import { CityRollout } from "../models/city-rollout.js";
import { Campaign, Issue, Proof } from "../models/execution.js";
import { Invoice, Payment, VendorPayable } from "../models/finance.js";
import { Session, User, Vendor } from "../models/foundation.js";
import { Inventory } from "../models/inventory.js";
import { JobRun } from "../models/job-runner.js";
import { Lead } from "../models/lead.js";
import { Appointment, SalesLead } from "../models/crm.js";
import { DailyReport } from "../models/task.js";
import { activeFilter } from "./availability.js";
import { approvalQueue } from "./approvals.js";
import { allOf, byBooking, byListing, cityScopeOf, listingScope, recordScope, vendorScope, type CityScope } from "./city-scope.js";
import { overdueSlots } from "./execution.js";
import { taskCount } from "./tasks.js";

type Filter = Record<string, unknown>;
const COMPANY_ONLY: MetricKey[] = ["sitesUnlinked", "accessDenied", "loginsLocked", "jobsFailed"];
const total = async (m: { aggregate: (p: never[]) => Promise<{ n: number }[]> }, match: Filter, expr: unknown) =>
  Math.round(((await m.aggregate([{ $match: match }, { $group: { _id: null, n: { $sum: expr } } }] as never[]))[0]?.n ?? 0));

/** How each figure is counted. One function per key in MANAGEMENT_METRICS; the text there must match the query here. */
function counters(s: CityScope) {
  const now = new Date();
  const today = new Date(toDay(todayIST()));
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const deals = recordScope(s);
  const sites = listingScope(s);
  const cities: Filter = allOf(s.own ? { _id: { $in: s.own } } : {}, s.asked ? { _id: s.asked } : {});
  const staff: Filter = allOf({ isStaff: true }, s.own ? { cityIds: { $in: s.own } } : {}, s.asked ? { $or: [{ cityIds: s.asked }, { cityIds: null }] } : {});
  const live = allOf({ status: "approved", dataType: { $ne: "DEMO" } }, sites);
  const on = () => byBooking(s);
  const openInvoice = { status: { $in: ["issued", "partially_paid"] } };
  const vendorCount = async (f: Filter) => Vendor.countDocuments(allOf(f, await vendorScope(s)));

  const c: Record<MetricKey, () => Promise<number>> = {
    citiesOpen: () => CityRollout.countDocuments(allOf({ status: { $in: ["pilot", "public"] } }, cities)),
    citiesSetup: () => CityRollout.countDocuments(allOf({ status: { $in: ["inactive", "internal"] } }, cities)),
    citiesNotReady: () => CityRollout.countDocuments(allOf({ auto: { $ne: true }, "readiness.passed": { $ne: true } }, cities)),

    staffActive: () => User.countDocuments(allOf({ status: "active" }, staff)),
    staffSeenToday: async () => {
      const ids = (await User.find(allOf({ status: "active" }, staff)).select("_id").lean()).map((u) => u._id);
      return (await Session.distinct("userId", { userId: { $in: ids }, lastSeenAt: { $gte: today } })).length;
    },
    tasksOpen: () => taskCount(s, "open"),
    tasksOverdue: () => taskCount(s, "overdue"),
    tasksBlocked: () => taskCount(s, "blocked"),
    reportsToday: async () => {
      const who = s.own || s.asked ? { userId: { $in: await User.distinct("_id", staff) } } : {};
      return DailyReport.countDocuments({ day: todayIST(), ...who });
    },
    staffChanges: () => User.countDocuments(allOf({ pendingAction: { $ne: null } }, staff)),

    vendorsRegistered: () => vendorCount({}),
    vendorsPending: () => vendorCount({ kycStatus: "pending" }),
    vendorsApproved: () => vendorCount({ kycStatus: "approved" }),
    vendorsRejected: () => vendorCount({ kycStatus: { $in: ["rejected", "suspended"] } }),

    sitesLive: () => Inventory.countDocuments(live),
    sitesPending: () => Inventory.countDocuments(allOf({ status: "pending" }, sites)),
    sitesAvailable: async () => {
      const busy = await AvailabilityBlock.distinct("inventoryId", { from: { $lte: today }, to: { $gte: today }, ...activeFilter() });
      return Inventory.countDocuments(allOf(live, { _id: { $nin: busy } }));
    },
    sitesUnlinked: () => Inventory.countDocuments({ cityId: null }),

    leadsNew: () => Lead.countDocuments(allOf({ status: "new" }, deals)),
    leadsOpen: () => Lead.countDocuments(allOf({ status: { $in: ["under_review", "assigned", "quoted"] } }, deals)),
    leadsStale: () => Lead.countDocuments(allOf({ status: "new", createdAt: { $lt: new Date(now.getTime() - 86_400_000) } }, deals)),
    quotesOut: () => Quote.countDocuments(allOf({ status: "released", validUntil: { $gte: today } }, deals)),

    salesOpen: () => SalesLead.countDocuments(allOf({ status: "open" }, sites)),
    visitsWeek: () => Appointment.countDocuments(allOf({ "visit.at": { $gte: week } }, sites)),
    followUpsLate: () => SalesLead.countDocuments(allOf({ status: "open", nextFollowUpAt: { $ne: null, $lt: now } }, sites)),

    bookingsActive: () => Booking.countDocuments(allOf({ status: { $in: ["confirmed", "live"] } }, deals)),
    campaignsScheduled: () => Campaign.countDocuments(allOf({ status: "scheduled" }, deals)),
    campaignsLive: () => Campaign.countDocuments(allOf({ status: "live" }, deals)),
    campaignsDone: () => Campaign.countDocuments(allOf({ status: { $in: ["completed", "closed"] } }, deals)),

    proofsToReview: async () => {
      const b = await on();
      const [single, sets] = await Promise.all([Proof.countDocuments(allOf({ status: "uploaded", submissionId: null }, b)), Proof.distinct("submissionId", allOf({ status: "uploaded", submissionId: { $ne: null } }, b))]);
      return single + sets.length;
    },
    proofsOverdue: async () => (await overdueSlots(await on())).length,
    allClearLate: async () => AllClear.countDocuments(allOf({ status: { $in: ["overdue", "escalated"] } }, await on()) as never),
    issuesOpen: async () => Issue.countDocuments(allOf({ status: { $ne: "resolved" } }, await on())),

    moneyInvoiced: async () => total(Invoice as never, allOf({ status: { $ne: "cancelled" } }, await on()), "$total"),
    moneyReceived: async () => total(Payment as never, allOf({ status: "verified", direction: { $in: ["client_receipt", "refund"] } }, await on()), { $cond: [{ $eq: ["$direction", "refund"] }, { $multiply: ["$amount", -1] }, "$amount"] }),
    moneyOutstanding: async () => {
      const open = await Invoice.find(allOf(openInvoice, await on())).select("bookingId total").lean();
      const got = await total(Payment as never, { status: "verified", direction: "client_receipt", bookingId: { $in: open.map((i) => i.bookingId) } }, "$amount");
      return Math.max(0, Math.round(open.reduce((n, i) => n + (i.total ?? 0), 0) - got));
    },
    moneyVendorsDue: async () => total(VendorPayable as never, allOf({ status: { $in: ["due", "partially_paid"] } }, await on()), { $subtract: ["$amount", "$paid"] }),
    invoicesOverdue: async () => Invoice.countDocuments(allOf({ ...openInvoice, dueDate: { $lt: today } }, await on())),

    accessDenied: () => AuditLog.countDocuments({ action: { $in: ["access.denied", "access.city_denied", "auth.ip_blocked"] }, at: { $gte: week } }),
    loginsLocked: () => AuditLog.countDocuments({ action: "auth.locked", at: { $gte: week } }),
    permitsExpired: async () => AssetPermit.countDocuments(allOf({ required: true, validTo: { $ne: null, $lt: todayIST() } }, await byListing(s, "_id")) as never),
    jobsFailed: () => JobRun.countDocuments({ status: "failed", startedAt: { $gte: week } }),
  };
  return c;
}

export async function cityOptions(s: CityScope): Promise<CityOption[]> {
  const rows = await CityRollout.find(s.own ? { _id: { $in: s.own } } : {}).sort({ city: 1 }).select("city stateCode status").lean();
  return rows.map((c) => ({ cityId: c._id, city: c.city, stateCode: c.stateCode as string, status: c.status as CityStatus }));
}

export async function managementOverview(req: Request): Promise<ManagementOverview> {
  const s = cityScopeOf(req);
  const role = req.user!.role as Role;
  const run = counters(s);
  const defs = Object.entries(MANAGEMENT_METRICS) as [MetricKey, MetricDef][];
  // Company-wide figures make no sense for one city, and some figures need their own permission.
  const shown = defs.filter(([key, d]) => (!d.needs || can(role, d.needs)) && !((s.own || s.asked) && COMPANY_ONLY.includes(key)));
  const metrics: MetricValue[] = await Promise.all(
    shown.map(async ([key, d]) => {
      const value = await run[key]();
      return { key, group: d.group, label: d.label, unit: d.unit, value, source: d.source, tab: d.tab, alert: !!d.alert && value > 0 };
    }),
  );
  const queue = await approvalQueue(req, true);
  const late = queue.items.filter((i) => i.late).length;
  const alerts: ManagementAlert[] = [
    ...(late ? [{ key: "approvals_late", text: `Approvals waiting more than ${queue.lateAfterHours} hours`, count: late, tab: "approvals" }] : []),
    ...metrics.filter((x) => x.alert).map((x) => ({ key: x.key, text: `${METRIC_GROUP_LABEL[x.group]}: ${x.label}`, count: x.value, tab: x.tab })),
  ];
  return {
    generatedAt: new Date().toISOString(), cities: await cityOptions(s), cityId: s.asked, allCities: !s.own, metrics, alerts, approvalsWaiting: queue.items.length,
  };
}
/** One row per city. A deal in two cities counts in both rows, so rows can add up to more than the company total. */
export async function cityComparison(req: Request): Promise<CityComparisonRow[]> {
  const s = cityScopeOf(req);
  const rows = await CityRollout.find(allOf(s.own ? { _id: { $in: s.own } } : {}, s.asked ? { _id: s.asked } : {})).sort({ city: 1 }).lean();
  const ids = rows.map((r) => r._id);
  const inCities = { cityIds: { $in: ids } };
  const money = can(req.user!.role as Role, "reports.finance");
  type N = { _id: string; n: number };
  const byCity = (m: { aggregate: (p: never[]) => Promise<N[]> }, match: Filter) =>
    m.aggregate([{ $match: allOf(match, inCities, recordScope({ own: s.own, asked: null })) }, { $unwind: "$cityIds" }, { $group: { _id: "$cityIds", n: { $sum: 1 } } }] as never[]);
  const bySite = (match: Filter) => Inventory.aggregate<N>([{ $match: { ...match, cityId: { $in: ids } } }, { $group: { _id: "$cityId", n: { $sum: 1 } } }]);
  const byHome = (match: Filter) => Vendor.aggregate<N>([{ $match: { ...match, cityId: { $in: ids } } }, { $group: { _id: "$cityId", n: { $sum: 1 } } }]);
  const [managers, staff, vOk, vPending, live, pending, leads, won, running, issues, overdue, bookings, siteCity] = await Promise.all([
    User.find({ _id: { $in: rows.map((r) => r.managerId).filter((x): x is string => !!x) } }).select("fullName").lean(),
    User.aggregate<N>([{ $match: { isStaff: true, status: "active", cityIds: { $in: ids } } }, { $unwind: "$cityIds" }, { $group: { _id: "$cityIds", n: { $sum: 1 } } }]),
    byHome({ kycStatus: "approved" }), byHome({ kycStatus: "pending" }),
    bySite({ status: "approved", dataType: { $ne: "DEMO" } }), bySite({ status: "pending" }),
    byCity(Lead as never, {}), byCity(Lead as never, { status: "won" }), byCity(Campaign as never, { status: { $in: ["scheduled", "live"] } }),
    Issue.find({ status: { $ne: "resolved" } }).select("bookingId").lean(), overdueSlots(),
    Booking.find(allOf({ status: { $in: ["confirmed", "live", "completed", "closed"] } }, inCities, recordScope({ own: s.own, asked: null }))).select("cityIds items.inventoryId items.lineTotal total").lean<{ _id: string; cityIds: string[]; total: number; items: { inventoryId: string; lineTotal: number }[] }[]>(),
    Inventory.find({ cityId: { $in: ids } }).select("cityId").lean<{ _id: string; cityId: string }[]>(),
  ]);
  const issueCities = new Map((await Booking.find({ _id: { $in: issues.map((i) => i.bookingId) } }).select("cityIds").lean<{ _id: string; cityIds?: string[] }[]>()).map((b) => [b._id, b.cityIds ?? []]));
  const cityOfSite = new Map(siteCity.map((i) => [i._id, i.cityId]));
  const n = (list: N[], id: string) => list.find((x) => x._id === id)?.n ?? 0;
  /** A booking's value is shared between its cities by each site's line total, so the rows add up to the bookings. */
  const value = (id: string) =>
    Math.round(bookings.reduce((sum, b) => {
      const lines = b.items.reduce((a, i) => a + (i.lineTotal ?? 0), 0);
      const here = b.items.filter((i) => cityOfSite.get(i.inventoryId) === id).reduce((a, i) => a + (i.lineTotal ?? 0), 0);
      return sum + (lines > 0 ? (here / lines) * (b.total ?? 0) : 0);
    }, 0));
  return rows.map((r) => ({
    cityId: r._id, city: r.city, stateCode: r.stateCode as string, status: r.status as CityStatus,
    managerName: managers.find((x) => x._id === r.managerId)?.fullName ?? null,
    staff: n(staff, r._id), vendorsApproved: n(vOk, r._id), vendorsPending: n(vPending, r._id), sitesLive: n(live, r._id), sitesPending: n(pending, r._id),
    leads: n(leads, r._id), leadsWon: n(won, r._id), campaignsRunning: n(running, r._id),
    openIssues: issues.filter((i) => issueCities.get(i.bookingId)?.includes(r._id)).length,
    proofsOverdue: overdue.filter((o) => cityOfSite.get(o.inventoryId) === r._id).length,
    bookingValue: money ? value(r._id) : null,
  }));
}
