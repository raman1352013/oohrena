import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHECKED_STAFF_ROLES, PERMISSIONS, PRIVILEGED_ROLES, ROLES, ROLE_LABELS, isCentralRole, isCityBoundRole, isStaffRole, type Permission, type Role, type Scope } from "./roles.js";

/**
 * docs/ROLE_PERMISSIONS.md is written from roles.ts, so it can't go out of date:
 *   UPDATE_DOCS=1 npm test -w @oohrena/shared -- role-matrix
 */
const FILE = fileURLToPath(new URL("../../../docs/ROLE_PERMISSIONS.md", import.meta.url));

const WHAT: Record<Role, string> = {
  founder: "Owner's view: command centre, every city, audit log. Approves staff changes, sensitive settings and city opening. No daily operations",
  director: "Management view of every city. Approves staff changes and city opening. No audit log, settings or system pages",
  admin: "Runs the marketplace: KYC, listings, quotes, bookings, work orders, settings, staff",
  city_manager: "Runs one or more cities: that city's command centre, inquiries, campaigns, issues",
  field_executive: "Own field work in their city",
  finance: "Records and verifies money (never their own entry), invoices, payouts, reconciliation",
  verifier: "Vendor KYC, listing and ownership verification",
  ops: "Campaign operations: work orders, proof, All Clear, monitoring, issues",
  auditor: "Reads records, reports and the audit log. Changes nothing",
  growth_partner: "Own inquiries and commission",
  client: "Own inquiries, quotes, bookings, payments and proof",
  vendor: "Own media, bookings, work orders, proof and payables",
};
const ORDER: Role[] = ["founder", "director", "admin", "city_manager", "field_executive", "finance", "verifier", "ops", "auditor", "growth_partner", "client", "vendor"];
const SHORT: Record<Role, string> = {
  founder: "Founder", director: "Director", admin: "Admin", city_manager: "City Mgr", field_executive: "Field Exec", finance: "Finance", verifier: "Verifier", ops: "Ops", auditor: "Auditor", growth_partner: "Partner", client: "Client", vendor: "Vendor",
};
const cities = (r: Role) => (isCentralRole(r) ? "All" : isCityBoundRole(r) ? "Own cities (at least one)" : isStaffRole(r) ? "All, or limited to some" : "Own records only");

export function renderRoleMatrix() {
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const perms = Object.keys(PERMISSIONS).sort() as Permission[];
  return [
    "# Roles and permissions",
    "",
    "Written from `packages/shared/src/roles.ts` (the one source of truth) by `role-matrix.test.ts`. Don't edit by hand.",
    "",
    "The API checks every request on the server. Another person's record answers **404**, a role without the permission **403**. Hiding a button is never the protection.",
    "",
    "## Roles",
    "",
    row(["Role", "Key", "Cities", "Work"]),
    row(["---", "---", "---", "---"]),
    ...ORDER.map((r) => row([ROLE_LABELS[r], `\`${r}\``, cities(r), WHAT[r]])),
    "",
    "## Rules on top of the table",
    "",
    "- **City limit.** A person limited to cities gets only those cities' records in every list, count, report, file and search. Any other ID answers 404 and is written to the audit log (`access.city_denied`). A new API route is closed for them until its city filter is written (`middleware/city-guard.ts`).",
    "- **A deal or campaign with sites in two cities** is open to a limited person only if both cities are theirs.",
    `- **Second person.** A role change to or from ${CHECKED_STAFF_ROLES.map((r) => ROLE_LABELS[r]).join(", ")} waits for another approver; nobody approves their own request or a change to their own account.`,
    "- **First Founder.** An Admin can create the very first Founder account. After that a person becomes Founder only through a role change that a Founder approves.",
    "- **Maker and checker.** Whoever records a payment, proposes a rate or changes a sensitive setting can't approve it.",
    "- **Password again.** Payment verification, bank details, role and city changes, overrides and backups ask for the password once more (10 minutes).",
    `- **Two-factor sign-in** can be made compulsory (\`REQUIRE_2FA_PRIVILEGED=true\`) for ${PRIVILEGED_ROLES.map((r) => ROLE_LABELS[r]).join(", ")}.`,
    "",
    "## Permissions",
    "",
    "`all` = every record (inside the person's cities), `assigned` = records given to them, `own` = their own records, `–` = no access.",
    "",
    row(["Permission", ...ORDER.map((r) => SHORT[r])]),
    row(["---", ...ORDER.map(() => ":-:")]),
    ...perms.map((p) => row([`\`${p}\``, ...ORDER.map((r) => (PERMISSIONS[p] as Partial<Record<Role, Scope>>)[r] ?? "–")])),
    "",
  ].join("\n");
}

describe("docs/ROLE_PERMISSIONS.md", () => {
  it("covers every role and matches roles.ts", () => {
    expect([...ORDER].sort()).toEqual([...ROLES].sort());
    const text = renderRoleMatrix();
    if (process.env.UPDATE_DOCS === "1") writeFileSync(FILE, text);
    expect(readFileSync(FILE, "utf8").replace(/\r\n/g, "\n"), "run with UPDATE_DOCS=1").toBe(text);
  });
});
