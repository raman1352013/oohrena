import { z } from "zod";
import type { CityOption, CityStatus } from "./cities.js";
import type { Permission } from "./roles.js";

/**
 * Priority 1 / Module 1: the Founder, Director and City Manager command centre.
 * Every figure on the screen is in this list with the records it counts, so a figure can always be traced (UAT-FD-03).
 * `source` is the plain-words document of the metric; `tab` is the admin screen that shows the records behind it.
 */
export const METRIC_GROUPS = ["cities", "people", "vendors", "inventory", "sales", "campaigns", "proof", "finance", "risk"] as const;
export type MetricGroup = (typeof METRIC_GROUPS)[number];
export const METRIC_GROUP_LABEL: Record<MetricGroup, string> = {
  cities: "Cities",
  people: "Team",
  vendors: "Vendors",
  inventory: "Media sites",
  sales: "Inquiries and quotes",
  campaigns: "Campaigns",
  proof: "Proof and issues",
  finance: "Money",
  risk: "Risk and security",
};

export type MetricDef = {
  group: MetricGroup;
  label: string;
  unit: "count" | "inr";
  /** What is counted, in plain words: collection and condition. */
  source: string;
  /** Admin screen with the records; null = no list for it. */
  tab: string | null;
  /** More than zero needs attention. */
  alert?: boolean;
  /** Only for people with this permission. */
  needs?: Permission;
};

const m = (group: MetricGroup, label: string, source: string, tab: string | null, o: Partial<Pick<MetricDef, "unit" | "alert" | "needs">> = {}): MetricDef => ({ group, label, unit: o.unit ?? "count", source, tab, ...(o.alert ? { alert: true } : {}), ...(o.needs ? { needs: o.needs } : {}) });

export const MANAGEMENT_METRICS = {
  citiesOpen: m("cities", "Open cities", "Cities with status Pilot or Public", "cities"),
  citiesSetup: m("cities", "Cities in setup", "Cities with status Inactive or Internal", "cities"),
  citiesNotReady: m("cities", "Without a passed readiness review", "Cities a person has set up whose latest readiness review is missing or not passed", "cities"),

  staffActive: m("people", "Active staff", "Staff accounts with status Active", "users", { needs: "users.read" }),
  staffSeenToday: m("people", "Signed in today", "Active staff with a session used today", "users", { needs: "users.read" }),
  tasksOpen: m("people", "Open tasks", "Tasks that aren't finished: created to approved", "tasks", { needs: "tasks.read" }),
  tasksOverdue: m("people", "Overdue tasks", "Open tasks past their due date, worked out by the system", "tasks", { alert: true, needs: "tasks.read" }),
  tasksBlocked: m("people", "Blocked tasks", "Tasks with status Blocked", "tasks", { alert: true, needs: "tasks.read" }),
  reportsToday: m("people", "Daily reports today", "Daily reports sent today", "reports-daily", { needs: "dailyreports.read" }),
  staffChanges: m("people", "Staff changes to approve", "Staff accounts with a pending role change, suspension or reinstatement", "approvals", { alert: true, needs: "users.read" }),

  vendorsRegistered: m("vendors", "Registered", "All vendor records", "vendors"),
  vendorsPending: m("vendors", "KYC pending", "Vendors with KYC status Pending", "vendors", { alert: true }),
  vendorsApproved: m("vendors", "Approved", "Vendors with KYC status Approved", "vendors"),
  vendorsRejected: m("vendors", "Rejected or suspended", "Vendors with KYC status Rejected or Suspended", "vendors"),

  sitesLive: m("inventory", "Verified and live", "Listings with status Approved, DEMO listings left out", "listings"),
  sitesPending: m("inventory", "Waiting for review", "Listings with status Pending", "listings", { alert: true }),
  sitesAvailable: m("inventory", "Free today", "Live listings without a booking, hold or block that covers today", "inventory"),
  sitesUnlinked: m("inventory", "Not linked to a city", "Listings whose city isn't linked to the city master", "cities", { alert: true }),

  leadsNew: m("sales", "New inquiries", "Leads with status New", "inbox"),
  leadsOpen: m("sales", "In progress", "Leads with status Under review, Assigned or Quoted", "inbox"),
  leadsStale: m("sales", "New for more than a day", "Leads with status New created more than 24 hours ago", "inbox", { alert: true }),
  quotesOut: m("sales", "Quotes with clients", "Released quotes still inside their validity", "inbox"),

  salesOpen: m("sales", "Open sales leads", "Sales leads (SLD-) with status Open", "crm", { needs: "crm.read" }),
  visitsWeek: m("sales", "Visits in 7 days", "Appointments and field visits completed in the last 7 days", "crm", { needs: "crm.read" }),
  followUpsLate: m("sales", "Follow-ups late", "Open sales leads whose next follow-up date has passed", "crm", { alert: true, needs: "crm.read" }),

  bookingsActive: m("campaigns", "Confirmed and live bookings", "Bookings with status Confirmed or Live", "bookings"),
  campaignsScheduled: m("campaigns", "Scheduled", "Campaigns with status Scheduled", "campaigns"),
  campaignsLive: m("campaigns", "Live", "Campaigns with status Live", "campaigns"),
  campaignsDone: m("campaigns", "Completed and closed", "Campaigns with status Completed or Closed", "campaigns"),

  proofsToReview: m("proof", "Proofs to review", "Uploaded proofs, an installation set counted once", "proofs", { alert: true }),
  proofsOverdue: m("proof", "Proofs overdue", "Proof schedule rows past their due date on running work orders", "proofs", { alert: true }),
  allClearLate: m("proof", "All Clear late", "All Clear tasks with status Overdue or Escalated", "allclear", { alert: true }),
  issuesOpen: m("proof", "Open issues", "Issues that aren't Resolved", "issues", { alert: true }),

  moneyInvoiced: m("finance", "Invoiced", "Total of all tax invoices that aren't cancelled", "reports", { unit: "inr", needs: "reports.finance" }),
  moneyReceived: m("finance", "Received", "Verified client receipts less verified refunds", "reports", { unit: "inr", needs: "reports.finance" }),
  moneyOutstanding: m("finance", "Outstanding", "Invoiced less verified client receipts, on invoices still open", "reports", { unit: "inr", needs: "reports.finance" }),
  moneyVendorsDue: m("finance", "Due to vendors", "Vendor payables with status Due or Partially paid, less what was paid", "reports", { unit: "inr", needs: "reports.finance" }),
  invoicesOverdue: m("finance", "Invoices overdue", "Open invoices past their due date", "reports", { alert: true, needs: "reports.finance" }),

  accessDenied: m("risk", "Blocked access attempts (7 days)", "Audit entries access.denied, access.city_denied and auth.ip_blocked in the last 7 days", null, { alert: true, needs: "audit.read" }),
  loginsLocked: m("risk", "Accounts locked (7 days)", "Audit entries for locked sign-ins in the last 7 days", null, { alert: true, needs: "audit.read" }),
  permitsExpired: m("risk", "Permits expired", "Required site permits past their end date", "permits", { alert: true }),
  jobsFailed: m("risk", "Background jobs failed (7 days)", "Job runs with status Failed in the last 7 days", "system", { alert: true, needs: "jobs.read" }),
} as const satisfies Record<string, MetricDef>;
export type MetricKey = keyof typeof MANAGEMENT_METRICS;

export type MetricValue = { key: string; group: MetricGroup; label: string; unit: "count" | "inr"; value: number; source: string; tab: string | null; alert: boolean };
export type ManagementAlert = { key: string; text: string; count: number; tab: string | null };
export type ManagementOverview = {
  generatedAt: string;
  /** The cities these figures cover. */
  cities: CityOption[];
  cityId: string | null;
  allCities: boolean;
  metrics: MetricValue[];
  alerts: ManagementAlert[];
  approvalsWaiting: number;
};

export type CityComparisonRow = {
  cityId: string;
  city: string;
  stateCode: string;
  status: CityStatus;
  managerName: string | null;
  staff: number;
  vendorsApproved: number;
  vendorsPending: number;
  sitesLive: number;
  sitesPending: number;
  leads: number;
  leadsWon: number;
  campaignsRunning: number;
  openIssues: number;
  proofsOverdue: number;
  /** null when the viewer may not see money. */
  bookingValue: number | null;
};

/* ---------- One approval queue (Module 2) ---------- */
export const APPROVAL_TYPES = [
  "vendor_kyc", "listing", "ownership", "partner_application", "rate_card", "installation_proof", "proof", "all_clear", "monitoring", "payment", "bank_account", "staff_change", "setting",
] as const;
export type BaseApprovalType = (typeof APPROVAL_TYPES)[number];
/** Later modules add their own types (task review, advance terms, media rates). */
export type ApprovalType = BaseApprovalType | (string & {});

export type ApprovalCall = { method: "POST" | "PATCH" | "PUT"; path: string; body: Record<string, unknown> };
export type ApprovalItem = {
  type: ApprovalType;
  typeLabel: string;
  id: string;
  title: string;
  city: string | null;
  requestedBy: string | null;
  requestedByName: string | null;
  requestedAt: string;
  waitingHours: number;
  late: boolean;
  /** The signed-in person may decide it (right role, and not their own request). */
  canDecide: boolean;
  /** Why not, when canDecide is false. */
  blockedBy: string | null;
  /** The viewer's own request: names of the people who can decide it (empty = nobody else can yet). null otherwise. */
  deciders: string[] | null;
  /** Simple decisions are made in the queue; null = open the screen to see the evidence first. */
  approve: ApprovalCall | null;
  reject: ApprovalCall | null;
  /** Admin screen with the full record. */
  tab: string;
  detail: string | null;
};
export type ApprovalQueue = { items: ApprovalItem[]; counts: { type: string; label: string; count: number }[]; lateAfterHours: number; /** The viewer's own requests that wait for someone else (not in the "for me" list). */ ownWaiting: number };

/** In an error's `details`: the admin screen where the problem is solved, so the page can link to it. */
export type ErrorFix = { tab: string; show?: string; label: string };

export const approvalQuery = z.object({ mine: z.enum(["true", "false"]).default("true") });

export const settingRejectInput = z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }).strict();
