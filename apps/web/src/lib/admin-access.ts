import { can, type Permission, type Role, type SessionUser } from "@oohrena/shared";

/** The sections of the admin workspace, in menu order. The open one lives in `/admin?tab=`. */
export const ADMIN_TABS = [
  "overview",
  "my-day",
  "approvals",
  "tasks",
  "reports-daily",
  "crm",
  "surveys",
  "training",
  "support",
  "inbox",
  "bookings",
  "campaigns",
  "inventory",
  "listings",
  "verify",
  "permits",
  "proofs",
  "allclear",
  "monitoring",
  "issues",
  "vendors",
  "agreements",
  "partners",
  "work",
  "catalogue",
  "media-rates",
  "rates",
  "ownership",
  "employees",
  "users",
  "locations",
  "cities",
  "system",
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

/** What a person needs to open a section (any one of these). The API checks every call again. */
const TAB_NEEDS: Record<AdminTab, readonly Permission[]> = {
  overview: ["management.view", "deals.read"],
  "my-day": ["tasks.work"],
  approvals: ["approvals.read"],
  tasks: ["tasks.work"],
  "reports-daily": ["tasks.work"],
  crm: ["crm.read"],
  support: ["support.raise"],
  surveys: ["surveys.read"],
  training: ["training.read"],
  inbox: ["deals.read"],
  bookings: ["deals.read"],
  campaigns: ["campaigns.monitor"],
  inventory: ["inventory.read"],
  listings: ["inventory.read"],
  verify: ["inventory.decide"],
  permits: ["inventory.read"],
  proofs: ["proofs.read"],
  allclear: ["allclear.read"],
  monitoring: ["monitoring.read"],
  issues: ["issues.read"],
  vendors: ["vendors.read"],
  agreements: ["agreements.read"],
  partners: ["partners.read"],
  work: ["serviceorders.read"],
  catalogue: ["catalogue.read"],
  "media-rates": ["rates.read"],
  rates: ["rates.read"],
  ownership: ["ownership.read"],
  employees: ["employees.read"],
  users: ["users.read"],
  locations: ["settings.read"],
  cities: ["cities.read"],
  system: ["system.deployments.read"],
};

/** Company-wide sections: closed for someone limited to some cities (the API answers 403). */
const COMPANY_TABS: readonly AdminTab[] = ["users", "locations", "system"];
/** Screens where a city choice would change nothing. */
export const NO_CITY_TABS: readonly AdminTab[] = [...COMPANY_TABS, "cities", "catalogue", "my-day"];

export type Viewer = Pick<SessionUser, "role" | "cityIds">;
export function canOpen(user: Viewer, tab: string) {
  const needs = TAB_NEEDS[tab as AdminTab] as readonly Permission[] | undefined;
  if (!needs?.some((p) => can(user.role, p))) return false;
  // P3B-5: "My day" is the field and operations staff's own page; management has the command centre.
  if (tab === "my-day" && can(user.role, "management.view")) return false;
  return !(user.cityIds && COMPANY_TABS.includes(tab as AdminTab));
}

/** The section a person lands on: the first one their role may open. */
export const firstTab = (user: Viewer): AdminTab | undefined =>
  ADMIN_TABS.find((t) => canOpen(user, t));

/** The report tabs, each with what it needs. */
export const REPORT_TABS = [
  { id: "funnel", label: "Funnel", needs: "reports.admin" },
  { id: "revenue", label: "Revenue", needs: "reports.finance" },
  { id: "exceptions", label: "Exceptions", needs: "reports.admin" },
  { id: "vendors", label: "Vendors", needs: "reports.vendor_performance" },
  { id: "proofs", label: "Proof reports", needs: "proofreports.read" },
  { id: "audit", label: "Audit log", needs: "audit.read" },
] as const satisfies readonly { id: string; label: string; needs: Permission }[];
export type ReportTab = (typeof REPORT_TABS)[number]["id"];

/** The audit log covers the whole company, so someone limited to some cities doesn't get it. */
export const reportTabsFor = (user: { role: Role; cityIds?: string[] | null | undefined }) =>
  REPORT_TABS.filter((t) => can(user.role, t.needs) && !(t.id === "audit" && user.cityIds));
