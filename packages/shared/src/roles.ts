/**
 * Module 10 — the five MVP roles and the role-permission matrix.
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
  "partner_manager",
  "media_manager",
  "procurement_manager",
  "campaign_manager",
  "printing_manager",
  "execution_manager",
  "monitoring_manager",
  "support_staff",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  client: "Client / Advertiser",
  vendor: "Partner / Media Owner",
  admin: "Super Admin",
  growth_partner: "Growth Partner",
  finance: "Finance Manager",
  verifier: "Asset & KYC Verifier",
  ops: "Operations",
  auditor: "Auditor (Read-only)",
  partner_manager: "Partner Manager",
  media_manager: "Media Manager",
  procurement_manager: "Procurement Manager",
  campaign_manager: "Campaign Manager",
  printing_manager: "Printing / QC Manager",
  execution_manager: "Execution Manager",
  monitoring_manager: "Monitoring Manager",
  support_staff: "Support Staff",
};

/** Staff roles (admin side). All map to User.role with isStaff: true. */
export const STAFF_ROLES = [
  "admin",
  "finance",
  "verifier",
  "ops",
  "auditor",
  "partner_manager",
  "media_manager",
  "procurement_manager",
  "campaign_manager",
  "printing_manager",
  "execution_manager",
  "monitoring_manager",
  "support_staff",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const isStaffRole = (role: string): boolean => (STAFF_ROLES as readonly string[]).includes(role);

/** Roles that require maker-checker second-admin approval on role change / suspend / reactivate. */
export const MAKER_CHECKER_STAFF_ROLES = [
  "verifier",
  "ops",
  "auditor",
  "partner_manager",
  "media_manager",
  "procurement_manager",
  "campaign_manager",
  "printing_manager",
  "execution_manager",
  "monitoring_manager",
  "support_staff",
] as const;
export const requiresStaffMakerChecker = (role: string): boolean =>
  (MAKER_CHECKER_STAFF_ROLES as readonly string[]).includes(role);

/** Roles that Super Admin may create directly via POST /admin/users. */
export const CREATABLE_STAFF_ROLES = [
  "admin",
  "finance",
  "growth_partner",
  "verifier",
  "ops",
  "auditor",
  "partner_manager",
  "media_manager",
  "procurement_manager",
  "campaign_manager",
  "printing_manager",
  "execution_manager",
  "monitoring_manager",
  "support_staff",
] as const;
export type CreatableStaffRole = (typeof CREATABLE_STAFF_ROLES)[number];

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
  "audit.read": { admin: "all", finance: "all", auditor: "all" },
  "system.deployments.read": { admin: "all", auditor: "all" },
  "settings.read": { admin: "all", auditor: "all", media_manager: "all", partner_manager: "all" },
  "settings.manage": { admin: "all", media_manager: "all" },
  "jobs.read": { admin: "all", auditor: "all" },
  "jobs.manage": { admin: "all" },
  // Module 1 — client portal
  "client.profile": { client: "own" },
  "leads.create": { client: "own", growth_partner: "own", admin: "all", campaign_manager: "all", support_staff: "all" },
  "leads.read": { client: "own", growth_partner: "own", admin: "all", ops: "all", campaign_manager: "all", procurement_manager: "all", support_staff: "all" },
  "quotes.decide": { client: "own" },
  "shortlist.manage": { client: "own" },
  // Module 2 — vendor / partner portal
  "vendor.profile": { vendor: "own" },
  "vendor.bank.read": { vendor: "own", finance: "all", auditor: "all" },
  "inventory.manage": { vendor: "own", admin: "all", media_manager: "all" },
  "workorders.read": {
    vendor: "assigned",
    admin: "all",
    client: "own",
    ops: "all",
    campaign_manager: "all",
    printing_manager: "all",
    execution_manager: "all",
    monitoring_manager: "all",
    support_staff: "all",
  },
  "workorders.execute": { vendor: "assigned", admin: "all", printing_manager: "all", execution_manager: "all", monitoring_manager: "all" },
  "proofs.decide": { admin: "all", ops: "all", printing_manager: "all", execution_manager: "all", monitoring_manager: "all" },
  "issues.manage": { admin: "all", ops: "all", campaign_manager: "all", execution_manager: "all", monitoring_manager: "all", support_staff: "all" },
  // Module 3 — admin control tower
  "vendors.kyc.decide": { admin: "all", verifier: "all", partner_manager: "all" },
  "inventory.decide": { admin: "all", verifier: "all", media_manager: "all" },
  "leads.assign": { admin: "all", ops: "all", campaign_manager: "all", procurement_manager: "all" },
  "quotes.manage": { admin: "all", ops: "all", campaign_manager: "all", procurement_manager: "all" },
  "overrides.create": { admin: "all" },
  "campaigns.monitor": {
    admin: "all",
    ops: "all",
    campaign_manager: "all",
    printing_manager: "all",
    execution_manager: "all",
    monitoring_manager: "all",
    support_staff: "all",
  },
  "workorders.manage": { admin: "all", ops: "all", campaign_manager: "all", printing_manager: "all", execution_manager: "all", monitoring_manager: "all" },
  // Module 5 — availability
  "holds.manage": { admin: "all", ops: "all", campaign_manager: "all", media_manager: "all" },
  "availability.block": { admin: "all", vendor: "own", ops: "all", media_manager: "all" },
  "availability.respond": { vendor: "own" },
  // Module 8 — finance
  "finance.manage": { finance: "all" },
  /** Recording a payment (maker) — Admin may enter it; only Finance verifies, and never their own entry. */
  "finance.record": { finance: "all", admin: "all" },
  "finance.verify": { finance: "all" },
  "payables.read": { vendor: "own", finance: "all", auditor: "all" },
  "payments.read.own": { client: "own" },
  "finance.status.read": { admin: "all", finance: "all", auditor: "all", campaign_manager: "all" },
  // Module 9 — reports & notifications
  "reports.admin": { admin: "all", finance: "all", auditor: "all", campaign_manager: "all", monitoring_manager: "all" },
  "reports.client_campaign": { client: "own", admin: "all", finance: "all", auditor: "all", campaign_manager: "all", monitoring_manager: "all" },
  "reports.vendor_performance": { vendor: "own", admin: "all", finance: "all", auditor: "all", partner_manager: "all" },
  "notifications.manage": { admin: "all" },
  "notifications.read": { admin: "all", ops: "all", campaign_manager: "all", support_staff: "all" },
  // Module 10 — growth partner
  "partner.earnings.read": { growth_partner: "own", admin: "all", finance: "all", auditor: "all" },
  // Vendor onboarding + referral coins
  "vendor.onboarding": { vendor: "own" },
  "vendor.review": { admin: "all", verifier: "all", partner_manager: "all" },
  "referral.read": { client: "own", vendor: "own", growth_partner: "own", admin: "all" },
  "wallet.read": { client: "own", vendor: "own", growth_partner: "own", admin: "all", finance: "all", auditor: "all" },
  /** Maker only: a second admin approves through the pending-action flow. */
  "wallet.adjust": { admin: "all" },
  // Blueprint Phase 1 — Governance Foundation
  "partner.categories.decide": { admin: "all", partner_manager: "all", verifier: "all" },
  "owner_auth.manage": { vendor: "own", admin: "all", partner_manager: "all" },
  "owner_auth.decide": { admin: "all", partner_manager: "all", verifier: "all" },
  "rates.read": { vendor: "own", admin: "all", procurement_manager: "all", media_manager: "all", finance: "all", auditor: "all" },
  "rates.manage": { admin: "all", procurement_manager: "all", media_manager: "all" },
  "permits.manage": { vendor: "own", admin: "all", media_manager: "all", verifier: "all" },
  // Blueprint Phase 2 — Campaign Operations & Printing/QC/Dispatch Pipeline
  "workorders.create": {
    admin: "all",
    ops: "all",
    campaign_manager: "all",
    printing_manager: "all",
    execution_manager: "all",
    monitoring_manager: "all",
  },
  "printing.manage": {
    admin: "all",
    ops: "all",
    campaign_manager: "all",
    printing_manager: "all",
  },
  "qc.decide": {
    admin: "all",
    ops: "all",
    campaign_manager: "all",
    printing_manager: "all",
    monitoring_manager: "all",
  },
  "dispatch.manage": {
    admin: "all",
    ops: "all",
    campaign_manager: "all",
    printing_manager: "all",
    execution_manager: "all",
  },
  // Blueprint Phase 3 — Three-Layer Verification, Exceptions & Digital Proof Report
  "verification.read": {
    admin: "all",
    ops: "all",
    campaign_manager: "all",
    execution_manager: "all",
    monitoring_manager: "all",
    verifier: "all",
    auditor: "all",
    vendor: "assigned",
    client: "own",
  },
  "verification.l1.submit": {
    vendor: "assigned",
    admin: "all",
    execution_manager: "all",
  },
  "verification.l2.submit": {
    vendor: "assigned",
    admin: "all",
    monitoring_manager: "all",
  },
  "verification.l3.submit": {
    vendor: "assigned",
    admin: "all",
    monitoring_manager: "all",
  },
  "verification.decide": {
    admin: "all",
    ops: "all",
    execution_manager: "all",
    monitoring_manager: "all",
    verifier: "all",
  },
  "verification.final_approve": {
    admin: "all",
    monitoring_manager: "all",
    campaign_manager: "all",
  },
  "proof_reports.generate": {
    admin: "all",
    campaign_manager: "all",
    monitoring_manager: "all",
    ops: "all",
  },
  "proof_reports.read": {
    admin: "all",
    campaign_manager: "all",
    monitoring_manager: "all",
    finance: "all",
    auditor: "all",
    client: "own",
  },
  "proof_reports.accept": {
    client: "own",
  },
} as const satisfies Record<string, Partial<Record<Role, Scope>>>;

export type Permission = keyof typeof PERMISSIONS;

export function scopeFor(role: Role, permission: Permission): Scope | null {
  const grants: Partial<Record<Role, Scope>> = PERMISSIONS[permission];
  return grants[role] ?? null;
}

export const can = (role: Role, permission: Permission) => scopeFor(role, permission) !== null;

/** Roles that must use 2FA once it is enabled (Module 10: optional 2FA for Admin and Finance, and staff roles). */
export const PRIVILEGED_ROLES: readonly Role[] = [...STAFF_ROLES];
