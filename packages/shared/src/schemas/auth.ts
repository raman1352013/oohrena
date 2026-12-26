import { z } from "zod";
import { stateCode } from "../geo.js";
import { ROLES, isCentralRole, isCityBoundRole } from "../roles.js";
import { REFERRAL_CODE_RE } from "../referral.js";
import { SELECTABLE_VENDOR_CATEGORIES } from "../vendor.js";

/** Indian formats; validated server-side, mirrored in forms. */
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
/** Indian mobile: optional +91 / 91 / 0, then exactly 10 digits starting 6–9 (blueprint 4.6). */
export const MOBILE_RE = /^(?:\+?91|0)?[6-9][0-9]{9}$/;

/** "+91 98765-43210", "09876543210", "9876543210" → "+919876543210"; anything else → null. */
export function normalizeMobile(v: string): string | null {
  const m = v.replace(/[\s-]/g, "").match(/^(?:\+?91|0)?([6-9][0-9]{9})$/);
  return m ? `+91${m[1]}` : null;
}

const trimmed = (max: number) =>
  z.string({ error: "This field is required" }).trim().min(1, "This field is required").max(max, `Use ${max} characters or fewer`);

/** Names (people, companies): no "<" or ">", so markup can never be stored as a name. */
export const NO_MARKUP_RE = /^[^<>]*$/;
/** "ramesh kumar" → "Ramesh Kumar". Only all-lowercase text changes, so "ABC Media" or "McDonald" stay as typed. */
export function tidyName(v: string): string {
  return /[a-z]/.test(v) && v === v.toLowerCase() ? v.replace(/(^|[\s.\-'(])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase()) : v;
}
const nameText = (max: number) => trimmed(max).regex(NO_MARKUP_RE, "Remove < and > from the name").transform(tidyName);
/** A person's name: at least 2 letters (live test 17 Dec, P10: "A" was accepted). */
const personName = (max: number) => trimmed(max).min(2, "Enter your full name").regex(NO_MARKUP_RE, "Remove < and > from the name").transform(tidyName);

export const email = z.string({ error: "Enter your email address" }).trim().toLowerCase().email("Enter a valid email address").max(254);
/** One rule for every form (lead, client, vendor, installer); stored as +91XXXXXXXXXX. */
export const mobile = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeMobile(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit mobile number" });
      return z.NEVER;
    }
    return n;
  });
export const gstin = z.string().trim().toUpperCase().regex(GSTIN_RE, "Enter a valid 15-character GSTIN");
export const pan = z.string().trim().toUpperCase().regex(PAN_RE, "Enter a valid PAN");

/** Password policy: 10+ chars with upper, lower, digit and symbol. */
export const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p), {
    message: "Use upper and lower case letters, a number and a symbol",
  });

/** Consents every user accepts at onboarding (Module 10). */
export const CONSENT_DOCUMENTS = ["privacy_policy", "terms_of_use", "confidentiality_anti_circumvention"] as const;
export const CURRENT_CONSENT_VERSION = "1.0";
const acceptTerms = z.literal(true, { error: "You must accept the policies to continue" });

const address = z.object({
  line1: trimmed(200),
  line2: z.string().trim().max(200).optional(),
  city: trimmed(80),
  state: trimmed(80),
  pin: z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit PIN code"),
});

export const contactPerson = z.object({ name: trimmed(120), email: email.optional(), mobile: mobile.optional(), designation: z.string().trim().max(80).optional() });

/**
 * Referral code typed at sign-up or carried in from a share link (?ref=).
 * A malformed code never blocks sign-up: it is dropped here, and an unknown one is ignored by the server.
 */
export const signupRef = z
  .string()
  .max(40)
  .optional()
  .transform((v) => {
    const code = v?.trim().toUpperCase();
    return code && REFERRAL_CODE_RE.test(code) ? code : undefined;
  });

/** POST /api/v1/auth/register — role is fixed server-side to client. */
export const registerClientInput = z.object({
  fullName: personName(120),
  email,
  mobile,
  password,
  /** Optional at sign-up: asked when it is needed (quote approval / invoice), not before the first quote. */
  companyName: nameText(160).optional(),
  gstin: gstin.optional(),
  ref: signupRef,
  acceptTerms,
});

/**
 * POST /api/v1/vendors/register — quick sign-up; vendor starts as KYC pending.
 * PAN and GSTIN are asked after sign-in (onboarding step "business"); KYC can't be approved without PAN.
 */
export const registerVendorInput = z.object({
  fullName: personName(120),
  email,
  mobile,
  password,
  legalName: trimmed(160),
  city: trimmed(80),
  /** The state chosen with the city. Only needed where two states have a city of this name. */
  stateCode: stateCode.optional(),
  categories: z
    .array(z.enum(SELECTABLE_VENDOR_CATEGORIES, { error: "Choose from the listed options" }))
    .min(1, "Choose what you do")
    .max(SELECTABLE_VENDOR_CATEGORIES.length)
    .refine((a) => new Set(a).size === a.length, "Remove duplicates"),
  ref: signupRef,
  acceptTerms,
});

export const loginInput = z.object({ email, password: z.string().min(1).max(128) });

export const clientProfileUpdate = z
  .object({
    companyName: nameText(160),
    gstin: gstin.nullable(),
    billingAddress: address,
    contacts: z.array(contactPerson).max(10),
  })
  .partial()
  .strict();

export const roleAssignInput = z.object({
  role: z.enum(ROLES),
  reason: trimmed(500),
  /** Needed when the new role belongs to a city (City Manager, Field Executive). */
  cityIds: z.array(z.string().trim().regex(/^CTY-\d{6}$/, "Choose a city from the list")).max(200).nullable().optional(),
});

/** POST /admin/users/:id/suspend — a reason is mandatory (MVP rule: suspend needs a reason). */
export const userSuspendInput = z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }).strict();

export const staffActionApproveInput = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const staffActionRejectInput = z.object({
  reason: trimmed(500),
});

export const consentInput = z.object({ document: z.enum(CONSENT_DOCUMENTS), version: trimmed(20) });

export const twoFactorVerifyInput = z.object({
  token: z.string().trim().min(6).max(20),
});

export const twoFactorLoginInput = z.object({
  challengeToken: z.string().trim().min(1),
  code: z.string().trim().min(6).max(20),
});

/** Mandatory-2FA enrolment during login: the challenge token from a 2FA_SETUP_REQUIRED login response. */
export const twoFactorEnrollStartInput = z.object({
  challengeToken: z.string().trim().min(1),
});

export const twoFactorEnrollVerifyInput = z.object({
  challengeToken: z.string().trim().min(1),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app"),
});

export const twoFactorDisableInput = z.object({
  password: z.string().min(1),
  code: z.string().trim().min(6).max(20),
});

export const reauthInput = z.object({
  password: z.string().min(1),
  code: z.string().trim().optional(),
});

const cityIdText = z.string().trim().regex(/^CTY-\d{6}$/, "Choose a city from the list");
/** The cities a staff account may work in; null = every city. */
export const staffCityIds = z.array(cityIdText).max(200).refine((a) => new Set(a).size === a.length, "Remove duplicates").nullable();

/** Roles an admin can create. Founder / Director accounts need the extra checks in the API. */
export const CREATABLE_STAFF_ROLES = ["founder", "director", "admin", "city_manager", "field_executive", "ops", "verifier", "finance", "auditor", "growth_partner"] as const;
export type CreatableStaffRole = (typeof CREATABLE_STAFF_ROLES)[number];

/** Founder, Director and Admin always cover every city; City Manager and Field Executive need at least one. */
export function staffCityProblem(role: string, cityIds: string[] | null | undefined): string | null {
  if (isCityBoundRole(role) && !cityIds?.length) return "Choose at least one city for this role";
  if ((isCentralRole(role) || role === "growth_partner") && cityIds) return "This role works across all cities";
  if (cityIds && !cityIds.length) return "Choose at least one city, or all cities";
  return null;
}

export const createStaffUserInput = z
  .object({
    fullName: nameText(120),
    email,
    mobile,
    role: z.enum(CREATABLE_STAFF_ROLES),
    cityIds: staffCityIds.optional(),
  })
  .superRefine((v, ctx) => {
    const problem = staffCityProblem(v.role, v.cityIds);
    if (problem) ctx.addIssue({ code: "custom", path: ["cityIds"], message: problem });
  });


/** PUT /admin/users/:id/cities — applies to the person's very next request. */
export const staffCitiesInput = z.object({ cityIds: staffCityIds, reason: z.string().trim().min(3, "Give a reason").max(500) }).strict();
export type StaffCitiesInput = z.infer<typeof staffCitiesInput>;

export const forgotPasswordInput = z.object({
  email,
});

export const resetPasswordInput = z.object({
  token: z.string().min(1),
  password,
  /** Asked when the account was made for the person and they haven't accepted the policies yet. */
  acceptTerms: z.boolean().optional(),
});

/**
 * POST /admin/users/:id/reset-password — a Central Admin gives a staff member a one-time temporary password.
 * Not for a Founder: taking over that account would skip the rule that only a Founder approves a Founder.
 */
export const PASSWORD_RESET_ROLES = CREATABLE_STAFF_ROLES.filter((r) => r !== "founder");
export const mayResetPasswordOf = (role: string) => (PASSWORD_RESET_ROLES as readonly string[]).includes(role);
export const adminPasswordResetInput = z.object({ reason: z.string().trim().max(500).optional() }).strict();

export const changePasswordInput = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

export const verifyEmailInput = z.object({
  token: z.string().min(1),
});

export const verifyMobileInput = z.object({
  otp: z.string().regex(/^\d{6}$/, "Enter a 6-digit OTP"),
});

export const partnerLeadInput = z.object({
  clientName: nameText(120),
  clientEmail: email.optional(),
  clientMobile: mobile,
  requirement: trimmed(500),
  city: trimmed(80),
  /** The state chosen with the city. Only needed where two states have a city of this name. */
  stateCode: stateCode.optional(),
  budget: z.number().positive().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export type RegisterClientInput = z.infer<typeof registerClientInput>;
export type RegisterVendorInput = z.infer<typeof registerVendorInput>;
export type LoginInput = z.infer<typeof loginInput>;
export type ClientProfileUpdate = z.infer<typeof clientProfileUpdate>;
export type CreateStaffUserInput = z.infer<typeof createStaffUserInput>;
export type PartnerLeadInput = z.infer<typeof partnerLeadInput>;

/** Nobody chooses a password for a team member: the member sets it from the emailed link. */
export const inviteVendorStaffInput = z
  .object({
    fullName: nameText(120).optional(),
    name: trimmed(120).optional(),
    email,
    mobile,
    role: z.enum(["manager", "field", "accounts"]),
  })
  .transform((d) => ({
    ...d,
    fullName: d.fullName ?? d.name ?? "Vendor Staff",
  }));
export type InviteVendorStaffInput = z.infer<typeof inviteVendorStaffInput>;

export const updateVendorStaffInput = z.object({
  role: z.enum(["manager", "field", "accounts"]).optional(),
  status: z.enum(["active", "suspended"]).optional(),
});
export type UpdateVendorStaffInput = z.infer<typeof updateVendorStaffInput>;

export const assignWorkOrderFieldInput = z.object({
  assignedUserId: z.string().trim().min(1, "Choose a field staff user"),
});
export type AssignWorkOrderFieldInput = z.infer<typeof assignWorkOrderFieldInput>;
