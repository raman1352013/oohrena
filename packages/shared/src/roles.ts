/**
 * Module 10 — the roles and the role-permission matrix.
 * This file is the single documented source of truth; the API enforces it server-side
 * and the web app uses it only to decide what to show (never as a security boundary).
 */
export const ROLES = [
  "client",
  "vendor",
  "admin",
  "growth_partner",
  "finance",
  "verifier",
  "ops",
  "auditor",
  "founder",
  "director",
  "city_manager",
  "field_executive",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  client: "Client / Agency",
  vendor: "Vendor / Media Owner",
  admin: "Central Admin",
  growth_partner: "Growth Partner",
  finance: "Finance / Audit",
  verifier: "Asset & KYC Verifier",
  ops: "Operations",
  auditor: "Auditor (Read-only)",
  founder: "Founder",
  director: "Director",
  city_manager: "City Manager",
  field_executive: "Field Executive",
};

/** Staff roles (admin side). All map to User.role with isStaff: true. */
export const STAFF_ROLES = ["founder", "director", "admin", "city_manager", "field_executive", "finance", "verifier", "ops", "auditor"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const isStaffRole = (role: string): boolean => (STAFF_ROLES as readonly string[]).includes(role);

/** Priority 1 (20 Dec 2026): these roles always work across every city. */
export const CENTRAL_ROLES = ["founder", "director", "admin"] as const;
export const isCentralRole = (role: string): boolean => (CENTRAL_ROLES as readonly string[]).includes(role);
/** These roles always belong to at least one city. The other staff roles may be limited to cities or work across all. */
export const CITY_BOUND_ROLES = ["city_manager", "field_executive"] as const;
export const isCityBoundRole = (role: string): boolean => (CITY_BOUND_ROLES as readonly string[]).includes(role);
/** Role changes to or from these need a second person (maker-checker). */
export const CHECKED_STAFF_ROLES: readonly Role[] = ["verifier", "ops", "auditor", "founder", "director", "city_manager"];

/** Blueprint §2: Vendor internal team roles. */
export const VENDOR_ROLES = ["owner", "manager", "field", "accounts"] as const;
export type VendorRole = (typeof VENDOR_ROLES)[number];

export const VENDOR_ROLE_LABELS: Record<VendorRole, string> = {
  owner: "Owner / Director",
  manager: "Operations / Sales Manager",
  field: "Field Executive / Installer",
  accounts: "Accounts / Finance",
};

/** Scope of a grant: own records, records assigned to the user, or everything. */
export type Scope = "own" | "assigned" | "all";

export const PERMISSIONS = {
  // Module 10 — users & system
  "users.manage": { admin: "all" },
  "users.role.assign": { admin: "all" },
  /** Priority 1: see staff accounts and their pending changes; the second person who approves a staff change. */
  "users.read": { admin: "all", founder: "all", director: "all" },
  "users.approve": { admin: "all", founder: "all", director: "all" },
  "users.cities.assign": { admin: "all", founder: "all" },
  /** Set a one-time temporary password for a staff member (Central Admin only; never their own). */
  "users.password.reset": { admin: "all" },
  "audit.read": { admin: "all", finance: "all", auditor: "all", founder: "all" },
  "system.deployments.read": { admin: "all", auditor: "all", founder: "all" },
  "system.backup": { admin: "all", founder: "all" },
  "settings.read": { admin: "all", auditor: "all", founder: "all" },
  "settings.manage": { admin: "all" },
  "settings.approve": { admin: "all", founder: "all" },
  "jobs.read": { admin: "all", auditor: "all", founder: "all" },
  "jobs.manage": { admin: "all" },
  // Master MVP Blueprint A09 — city rollout (Founder / Operations Admin)
  "cities.read": { admin: "all", ops: "all", verifier: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "cities.manage": { admin: "all", ops: "all" },
  "cities.mine": { founder: "all", director: "all", admin: "all", city_manager: "all", field_executive: "all", finance: "all", verifier: "all", ops: "all", auditor: "all" },
  /** The readiness review a city needs before Pilot / Public. */
  "cities.approve": { admin: "all", founder: "all", director: "all" },
  // Priority 1: management command centre and the one approval queue (each person sees what they may decide)
  "management.view": { founder: "all", director: "all", admin: "all", city_manager: "all" },
  "approvals.read": { founder: "all", director: "all", admin: "all", city_manager: "all", ops: "all", verifier: "all", finance: "all" },
  // Priority 2: employee master, tasks and daily reports, sales CRM. "own" = own work plus the people reporting to them.
  "employees.read": { admin: "all", founder: "all", director: "all", city_manager: "all", auditor: "all" },
  "employees.manage": { admin: "all" },
  "tasks.work": { founder: "own", director: "own", admin: "own", city_manager: "own", field_executive: "own", finance: "own", verifier: "own", ops: "own", auditor: "own" },
  "tasks.read": { founder: "all", director: "all", admin: "all", auditor: "all", city_manager: "all" },
  "tasks.assign": { founder: "all", director: "all", admin: "all", city_manager: "all", ops: "all" },
  "dailyreports.read": { founder: "all", director: "all", admin: "all", auditor: "all", city_manager: "all" },
  "crm.read": { founder: "all", director: "all", admin: "all", auditor: "all", city_manager: "all", field_executive: "own" },
  "crm.work": { admin: "all", city_manager: "all", field_executive: "own" },
  "crm.assign": { admin: "all", city_manager: "all" },
  "crm.report": { founder: "all", director: "all", admin: "all", auditor: "all", city_manager: "all" },
  // Official Partner programme (Printing / Execution / Monitoring). Approval and activation: Central Admin only (Q-05 pending).
  "partners.apply": { vendor: "own" },
  // Module 06: vendor agreements and activation. The text needs a second Admin.
  "agreements.read": { vendor: "own", admin: "all", ops: "all", verifier: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "agreements.manage": { admin: "all" },
  "agreements.accept": { vendor: "own" },
  "vendors.activate": { admin: "all" },
  // P3B-3 support (Mandate 5.11): everyone may raise a ticket and see their own; the department it is given to works it;
  // support managers assign, escalate and resolve any ticket in their cities.
  "support.raise": {
    vendor: "own", client: "own", founder: "own", director: "own", admin: "own", city_manager: "own", field_executive: "own", finance: "own", verifier: "own", ops: "own", auditor: "own",
  },
  "support.read": { admin: "all", ops: "all", founder: "all", director: "all", city_manager: "all", auditor: "all" },
  "support.manage": { admin: "all", ops: "all", city_manager: "all" },
  // P3B-4 site survey (Mandate EMP-006): field staff record a vendor's site; somebody else accepts it, which gives a new site
  // its Site ID as the vendor's draft listing. Nobody accepts their own survey.
  "surveys.work": { field_executive: "own", city_manager: "all", ops: "all", admin: "all" },
  "surveys.read": { field_executive: "own", city_manager: "all", ops: "all", admin: "all", verifier: "all", auditor: "all", founder: "all", director: "all" },
  "surveys.review": { admin: "all", verifier: "all", city_manager: "all" },
  // P3B-6 training records (Mandate 5.2 / 5.5, gate G7). Field executives record the vendor training they give.
  "training.read": { vendor: "own", field_executive: "own", admin: "all", ops: "all", city_manager: "all", founder: "all", director: "all", auditor: "all" },
  "training.record": { field_executive: "own", admin: "all", ops: "all", city_manager: "all" },
  "training.manage": { admin: "all", ops: "all" },
  "partners.read": { vendor: "own", admin: "all", ops: "all", verifier: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "partners.review": { admin: "all", ops: "all", verifier: "all" },
  "partners.approve": { admin: "all" },
  // Partner network Phase A: service catalogue (P-3), four-level rate cards (P-4), asset owner vs vendor (P-2)
  "catalogue.read": { vendor: "all", admin: "all", ops: "all", verifier: "all", finance: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "catalogue.manage": { admin: "all", ops: "all" },
  "rates.read": { vendor: "own", admin: "all", ops: "all", finance: "all", auditor: "all", founder: "all", director: "all" },
  "rates.propose": { vendor: "own" },
  "rates.negotiate": { admin: "all", ops: "all" },
  "rates.approve": { admin: "all" },
  "ownership.declare": { vendor: "own" },
  "ownership.read": { vendor: "own", admin: "all", ops: "all", verifier: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "ownership.verify": { admin: "all", verifier: "all" },
  // P-6/P-7 typed service work orders (SWO-) and creative approval
  "serviceorders.read": { vendor: "assigned", admin: "all", ops: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "serviceorders.manage": { admin: "all", ops: "all" },
  "serviceorders.execute": { vendor: "assigned" },
  // P-9 Layer 2 All Clear: the responsible owner/vendor submits; Admin/Ops (Monitoring Manager) decide
  "allclear.submit": { vendor: "assigned", admin: "all", ops: "all" },
  "allclear.read": { vendor: "assigned", admin: "all", ops: "all", verifier: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "allclear.decide": { admin: "all", ops: "all" },
  // P-10 Layer 3: the monitoring partner submits through its service work order; Admin/Ops (Monitoring Manager) decide
  "monitoring.read": { admin: "all", ops: "all", verifier: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "monitoring.decide": { admin: "all", ops: "all" },
  // F-1 Admin final verification (Blueprint §15.4); an override of incomplete verification is Super Admin only (D-11)
  "campaigns.verify": { admin: "all" },
  // F-2 Digital Proof Report: Admin/Ops generate versions; the campaign's client downloads and accepts
  "proofreports.generate": { admin: "all", ops: "all" },
  "proofreports.read": { admin: "all", ops: "all", auditor: "all", client: "own", founder: "all", director: "all", city_manager: "all" },
  "proofreports.accept": { client: "own" },
  "campaigns.verification.read": { admin: "all", ops: "all", verifier: "all", auditor: "all", client: "own", founder: "all", director: "all", city_manager: "all" },
  "creatives.read": { client: "own", admin: "all", ops: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "creatives.decide": { client: "own", admin: "all" },
  // Module 1 — client portal
  "client.profile": { client: "own" },
  "leads.create": { client: "own", growth_partner: "own", admin: "all" },
  "leads.read": { client: "own", growth_partner: "own", admin: "all", ops: "all", founder: "all", director: "all", city_manager: "all" },
  "quotes.decide": { client: "own" },
  "shortlist.manage": { client: "own" },
  // Module 2 — vendor portal
  "vendor.profile": { vendor: "own" },
  "vendor.bank.read": { vendor: "own", finance: "all", auditor: "all" },
  "inventory.manage": { vendor: "own", admin: "all" },
  "workorders.read": { vendor: "assigned", admin: "all", client: "own", ops: "all", founder: "all", director: "all", city_manager: "all" },
  "workorders.execute": { vendor: "assigned", admin: "all" },
  "proofs.decide": { admin: "all", ops: "all" },
  "issues.manage": { admin: "all", ops: "all", city_manager: "all" },
  // Priority 1: read-only views of the records that Admin, Operations and Verifiers work on
  "vendors.read": { admin: "all", verifier: "all", founder: "all", director: "all", city_manager: "all" },
  "inventory.read": { admin: "all", verifier: "all", founder: "all", director: "all", city_manager: "all" },
  "deals.read": { admin: "all", ops: "all", founder: "all", director: "all", city_manager: "all" },
  "proofs.read": { admin: "all", ops: "all", founder: "all", director: "all", city_manager: "all" },
  "issues.read": { admin: "all", ops: "all", founder: "all", director: "all", city_manager: "all" },
  // Module 3 — admin control tower
  "vendors.kyc.decide": { admin: "all", verifier: "all" },
  "inventory.decide": { admin: "all", verifier: "all" },
  "leads.assign": { admin: "all", ops: "all", city_manager: "all" },
  "quotes.manage": { admin: "all", ops: "all" },
  "overrides.create": { admin: "all" },
  "campaigns.monitor": { admin: "all", ops: "all", founder: "all", director: "all", city_manager: "all" },
  "workorders.manage": { admin: "all", ops: "all" },
  // Module 5 — availability
  "holds.manage": { admin: "all", ops: "all" },
  "availability.block": { admin: "all", vendor: "own", ops: "all" },
  "availability.respond": { vendor: "own" },
  // Module 8 — finance
  "finance.manage": { finance: "all" },
  /** Recording a payment (maker) — Admin may enter it; only Finance verifies, and never their own entry. */
  "finance.record": { finance: "all", admin: "all" },
  "finance.verify": { finance: "all" },
  "payables.read": { vendor: "own", finance: "all", auditor: "all" },
  "payments.read.own": { client: "own" },
  "finance.status.read": { admin: "all", finance: "all", auditor: "all", founder: "all", director: "all" },
  // Module 9 — reports & notifications
  /** Revenue and margins. */
  "reports.finance": { admin: "all", finance: "all", auditor: "all", founder: "all", director: "all" },
  "reports.admin": { admin: "all", finance: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "reports.client_campaign": { client: "own", admin: "all", finance: "all", auditor: "all", founder: "all", director: "all" },
  "reports.vendor_performance": { vendor: "own", admin: "all", finance: "all", auditor: "all", founder: "all", director: "all", city_manager: "all" },
  "notifications.manage": { admin: "all" },
  "notifications.read": { admin: "all", ops: "all", founder: "all" },
  // Module 10 — growth partner
  "partner.earnings.read": { growth_partner: "own", admin: "all", finance: "all", auditor: "all", founder: "all" },
  // Vendor onboarding + referral coins (docs/VENDOR_ONBOARDING_ARCHITECTURE.md §5)
  "vendor.onboarding": { vendor: "own" },
  "vendor.review": { admin: "all", verifier: "all" },
  "referral.read": { client: "own", vendor: "own", growth_partner: "own", admin: "all" },
  "wallet.read": { client: "own", vendor: "own", growth_partner: "own", admin: "all", finance: "all", auditor: "all", founder: "all" },
  /** Maker only: a second admin approves through the pending-action flow. */
  "wallet.adjust": { admin: "all" },
} as const satisfies Record<string, Partial<Record<Role, Scope>>>;

export type Permission = keyof typeof PERMISSIONS;

export function scopeFor(role: Role, permission: Permission): Scope | null {
  const grants: Partial<Record<Role, Scope>> = PERMISSIONS[permission];
  return grants[role] ?? null;
}

export const can = (role: Role, permission: Permission) => scopeFor(role, permission) !== null;

/** Roles that must use 2FA once it is enabled (Module 10: optional 2FA for Admin and Finance, and staff roles). */
export const PRIVILEGED_ROLES: readonly Role[] = ["admin", "finance", "verifier", "ops", "auditor", "founder", "director", "city_manager"];
