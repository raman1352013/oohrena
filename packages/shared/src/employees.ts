import { z } from "zod";
import { createStaffUserInput } from "./schemas/auth.js";
import type { Role } from "./roles.js";

/**
 * Priority 2 / Module 3 — Employee Master (Mandate 5.2).
 * One EMP- record beside each staff login (USR-). Role and cities stay on the login, so access has one source of truth;
 * the employee record adds department, designation, reporting manager, areas and the employment status.
 */
/** Stored on the record. "Suspended" is not stored here: it is the state of the login. */
export const EMPLOYMENT_STATUSES = ["onboarding", "active", "exited"] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];
/** What screens show. */
export const EMPLOYEE_STATUSES = ["onboarding", "active", "suspended", "exited"] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
export const EMPLOYEE_STATUS_LABEL: Record<EmployeeStatus, string> = { onboarding: "Onboarding", active: "Active", suspended: "Suspended", exited: "Exited" };

export const employeeStatusOf = (employment: EmploymentStatus, login: string): EmployeeStatus =>
  employment === "exited" ? "exited" : login === "suspended" ? "suspended" : employment;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const userId = z.string().trim().regex(/^USR-\d{6}$/, "Choose a person from the list");
const departmentId = z.string().trim().regex(/^DPT-\d{6}$/, "Choose a department");
const areaIds = z.array(z.string().trim().regex(/^LOC-\d{6}$/, "Choose an area from the list")).max(200).refine((a) => new Set(a).size === a.length, "Remove duplicates");
const reason = z.string().trim().min(3, "Give a reason").max(500);
const name = (max: number) => z.string({ error: "This field is required" }).trim().min(2, "Enter at least 2 characters").max(max).regex(/^[^<>]*$/, "Remove < and >");

const designations = z.array(name(80)).max(60).refine((a) => new Set(a.map((x) => x.toLowerCase())).size === a.length, "Remove duplicates");
export const departmentCreateInput = z.object({ name: name(80), designations: designations.default([]), headId: userId.nullable().default(null) }).strict();
export type DepartmentCreateInput = z.infer<typeof departmentCreateInput>;
export const departmentUpdateInput = z.object({ name: name(80).optional(), designations: designations.optional(), headId: userId.nullable().optional(), active: z.boolean().optional(), reason }).strict();
export type DepartmentUpdateInput = z.infer<typeof departmentUpdateInput>;

/** Either a staff login that already exists (`userId`) or a new one (`account`). */
export const employeeCreateInput = z
  .object({
    userId: userId.optional(),
    account: createStaffUserInput.optional(),
    departmentId,
    designation: name(80),
    managerId: userId.nullable().default(null),
    joinedOn: day,
    areaIds: areaIds.default([]),
  })
  .strict()
  .refine((v) => !!v.userId !== !!v.account, { path: ["userId"], message: "Choose a staff account or add a new one" });
export type EmployeeCreateInput = z.infer<typeof employeeCreateInput>;

export const employeeUpdateInput = z
  .object({ departmentId: departmentId.optional(), designation: name(80).optional(), managerId: userId.nullable().optional(), joinedOn: day.optional(), areaIds: areaIds.optional(), reason })
  .strict();
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateInput>;

/** Exit: access ends at once; open work goes to `handoverTo`. */
export const employeeExitInput = z.object({ lastDay: day, reason, handoverTo: userId.nullable().default(null) }).strict();
export type EmployeeExitInput = z.infer<typeof employeeExitInput>;

export type DepartmentItem = { departmentId: string; name: string; designations: string[]; headId: string | null; headName: string | null; active: boolean; people: number };

export type EmployeeItem = {
  employeeId: string;
  userId: string;
  fullName: string;
  email: string;
  mobile: string;
  role: Role;
  /** null = every city. */
  cityIds: string[] | null;
  cities: string[];
  departmentId: string;
  department: string;
  designation: string;
  managerId: string | null;
  managerName: string | null;
  areas: { areaId: string; name: string }[];
  joinedOn: string;
  lastDay: string | null;
  status: EmployeeStatus;
  lastLoginAt: string | null;
};
/** Work that must be handed over before a person can leave. */
export type OpenWork = { tasks: number; leads: number; appointments: number; reports: number; citiesManaged: number };
export type EmployeeDetail = EmployeeItem & {
  history: { at: string; by: string; byName: string | null; what: string; reason: string | null }[];
  team: { userId: string; fullName: string; designation: string }[];
  openWork: OpenWork;
  exit: { lastDay: string; reason: string; handoverTo: string | null; handoverName: string | null; at: string } | null;
};
/** What a person sees about themselves. */
export type MyEmployee = Pick<EmployeeItem, "employeeId" | "department" | "designation" | "managerName" | "areas" | "joinedOn" | "status"> | null;

/** Would this manager create a circle (A reports to B reports to A)? `managerOf` holds everyone's current manager. */
export function managerLoop(person: string, manager: string | null, managerOf: ReadonlyMap<string, string | null>): boolean {
  const seen = new Set<string>([person]);
  for (let m = manager; m; m = managerOf.get(m) ?? null) {
    if (seen.has(m)) return true;
    seen.add(m);
  }
  return false;
}
/** Everyone above a person, nearest first. */
export function managersAbove(person: string, managerOf: ReadonlyMap<string, string | null>): string[] {
  const out: string[] = [];
  for (let m = managerOf.get(person) ?? null; m && !out.includes(m) && m !== person; m = managerOf.get(m) ?? null) out.push(m);
  return out;
}
/** Everyone below a person, at any depth. */
export function peopleBelow(person: string, managerOf: ReadonlyMap<string, string | null>): string[] {
  const out = new Set<string>();
  let layer = [person];
  while (layer.length) {
    const next: string[] = [];
    for (const [p, m] of managerOf) if (m && layer.includes(m) && !out.has(p) && p !== person) { out.add(p); next.push(p); }
    layer = next;
  }
  return [...out];
}
