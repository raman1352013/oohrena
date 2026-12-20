import { z } from "zod";
import { email, mobile, tidyName } from "./schemas/auth.js";
import { SELECTABLE_VENDOR_CATEGORIES } from "./vendor.js";

/**
 * Priority 2 / Module 5 — sales and marketing CRM (Mandate 5.4).
 * A sales lead (SLD-) is a person OOHRENA wants to win: a media owner or an advertiser. It is kept apart from a client
 * inquiry (LD-), which asks for media. Winning a sales lead makes a vendor registration or a client inquiry, linked to it.
 */
export const SALES_LEAD_KINDS = ["vendor", "advertiser"] as const;
export type SalesLeadKind = (typeof SALES_LEAD_KINDS)[number];
export const SALES_LEAD_KIND_LABEL: Record<SalesLeadKind, string> = { vendor: "Media owner", advertiser: "Advertiser" };

/** The steps in between (New, Contacted, Visited…) come from settings `crm.vendor_stages` / `crm.advertiser_stages`. */
export const SALES_LEAD_STATUSES = ["open", "converted", "lost"] as const;
export type SalesLeadStatus = (typeof SALES_LEAD_STATUSES)[number];
export const SALES_LEAD_STATUS_LABEL: Record<SalesLeadStatus, string> = { open: "Open", converted: "Converted", lost: "Lost" };

export const SALES_SOURCES = ["field_visit", "phone", "walk_in", "referral", "website", "social_media", "event", "other"] as const;
export type SalesSource = (typeof SALES_SOURCES)[number];
export const SALES_SOURCE_LABEL: Record<SalesSource, string> = {
  field_visit: "Field visit",
  phone: "Phone",
  walk_in: "Walk-in",
  referral: "Referral",
  website: "Website",
  social_media: "Social media",
  event: "Event",
  other: "Other",
};

export const APPOINTMENT_STATUSES = ["scheduled", "completed", "rescheduled", "cancelled"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = { scheduled: "Scheduled", completed: "Completed", rescheduled: "Rescheduled", cancelled: "Cancelled" };

export const VISIT_OUTCOMES = ["interested", "needs_time", "not_interested", "not_available", "registered"] as const;
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];
export const VISIT_OUTCOME_LABEL: Record<VisitOutcome, string> = {
  interested: "Interested",
  needs_time: "Needs time",
  not_interested: "Not interested",
  not_available: "Person not available",
  registered: "Ready to register",
};

const userId = z.string().trim().regex(/^USR-\d{6}$/, "Choose a person from the list");
const cityId = z.string({ error: "Choose a city" }).trim().regex(/^CTY-\d{6}$/, "Choose a city from the list");
const when = z.string().datetime({ offset: true, message: "Choose a date and time" });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const reason = z.string().trim().min(3, "Give a reason").max(500);
const note = z.string().trim().max(2000);
const name = (max: number, message: string) => z.string({ error: message }).trim().min(2, message).max(max).regex(/^[^<>]*$/, "Remove < and >").transform(tidyName);
const categories = z.array(z.enum(SELECTABLE_VENDOR_CATEGORIES, { error: "Choose from the listed options" })).max(SELECTABLE_VENDOR_CATEGORIES.length).refine((a) => new Set(a).size === a.length, "Remove duplicates");

const leadFields = {
  businessName: name(160, "Enter the business name"),
  contactName: name(120, "Enter the contact person"),
  mobile,
  email: email.nullable().optional(),
  cityId,
  area: z.string().trim().max(80).default(""),
  /** Media owners: what they do. Advertisers: free text in `industry`. */
  categories: categories.default([]),
  industry: z.string().trim().max(80).default(""),
  source: z.enum(SALES_SOURCES, { error: "Choose how this lead came" }),
  /** Which activity or campaign brought it (lead attribution). */
  campaign: z.string().trim().max(120).default(""),
  expectedValue: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
  note: note.default(""),
};
export const salesLeadCreateInput = z
  .object({
    kind: z.enum(SALES_LEAD_KINDS, { error: "Choose media owner or advertiser" }),
    ...leadFields,
    /** Empty = the person adding it. */
    ownerId: userId.nullable().default(null),
    nextFollowUp: z.object({ dueAt: when, note: note.default("") }).strict().nullable().default(null),
    /** Set after the duplicate warning: add it anyway, with the reason. */
    duplicateReason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.kind === "vendor" && !v.categories.length) ctx.addIssue({ code: "custom", path: ["categories"], message: "Choose what they do" });
  });
export type SalesLeadCreateInput = z.infer<typeof salesLeadCreateInput>;

export const salesLeadUpdateInput = z
  .object({
    businessName: leadFields.businessName, contactName: leadFields.contactName, mobile, email: email.nullable(), area: z.string().trim().max(80), categories,
    industry: z.string().trim().max(80), source: z.enum(SALES_SOURCES), campaign: z.string().trim().max(120), expectedValue: z.number().int().min(0).max(1_000_000_000).nullable(),
  })
  .partial()
  .strict();
export type SalesLeadUpdateInput = z.infer<typeof salesLeadUpdateInput>;

export const salesStageInput = z.object({ stage: z.string().trim().min(1, "Choose a stage").max(60), note: note.optional() }).strict();
export const salesAssignInput = z.object({ ownerId: userId, reason }).strict();
export const salesLostInput = z.object({ reason }).strict();
export const salesReopenInput = z.object({ reason }).strict();
export const salesNoteInput = z.object({ text: z.string().trim().min(1, "Write something first").max(2000) }).strict();
export const followUpInput = z.object({ dueAt: when, note: note.default("") }).strict();
export const followUpDoneInput = z.object({ outcome: z.string().trim().min(2, "Write what happened").max(1000), next: z.object({ dueAt: when, note: note.default("") }).strict().nullable().default(null) }).strict();

/** The words read out to the person before their consent is recorded. Change the version with the text. */
export const VENDOR_CONSENT = {
  version: "1.0",
  text: "I agree that OOHRENA may store my name, contact details, business and media details to register me as a vendor, and may contact me about it. I can withdraw this at any time.",
} as const;
export const CONSENT_METHODS = ["in_person", "phone", "written"] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];
export const CONSENT_METHOD_LABEL: Record<ConsentMethod, string> = { in_person: "In person", phone: "On the phone", written: "Signed paper" };
export const salesConsentInput = z
  .object({ status: z.enum(["given", "withdrawn"]), name: name(120, "Enter who gave it"), method: z.enum(CONSENT_METHODS).default("in_person"), note: z.string().trim().max(500).default("") })
  .strict();
export type SalesConsentInput = z.infer<typeof salesConsentInput>;

export const appointmentInput = z.object({ at: when, place: z.string().trim().max(200).default(""), purpose: z.string().trim().min(3, "Say what it is for").max(200), assigneeId: userId.nullable().default(null) }).strict();
export type AppointmentInput = z.infer<typeof appointmentInput>;
export const appointmentMoveInput = z.object({ at: when, reason }).strict();
export const appointmentCancelInput = z.object({ reason }).strict();
/** Comes as a multipart form (photos), so numbers arrive as text. */
export const visitInput = z.object({
  outcome: z.enum(VISIT_OUTCOMES, { error: "Choose the outcome" }),
  metWith: z.string().trim().max(120).default(""),
  notes: z.string().trim().min(3, "Write what was discussed").max(2000),
  purpose: z.string().trim().max(200).default(""),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  accuracyM: z.coerce.number().min(0).max(100_000).optional(),
});
export type VisitInput = z.infer<typeof visitInput>;
export const MAX_VISIT_PHOTOS = 5;

/** Registers the media owner; they choose their own password and accept the policies from the link they get. */
export const registerVendorFromLeadInput = z
  .object({ fullName: name(120, "Enter the owner's name"), email, mobile, legalName: name(160, "Enter the business name"), categories: categories.min(1, "Choose what they do") })
  .strict();
export type RegisterVendorFromLeadInput = z.infer<typeof registerVendorFromLeadInput>;

export const inquiryFromLeadInput = z
  .object({ requirement: z.string().trim().min(5, "Say what they need").max(2000), from: day, to: day, budget: z.number().positive().max(1_000_000_000).nullable().default(null), inventoryIds: z.array(z.string().trim().max(30)).max(20).default([]) })
  .strict()
  .refine((v) => v.to >= v.from, { path: ["to"], message: "End date must be on or after the start date" });
export type InquiryFromLeadInput = z.infer<typeof inquiryFromLeadInput>;

export const salesLeadQuery = z.object({
  view: z.enum(["mine", "all"]).default("mine"),
  status: z.enum(SALES_LEAD_STATUSES).optional(),
  kind: z.enum(SALES_LEAD_KINDS).optional(),
  due: z.enum(["late", "today"]).optional(),
});
export const appointmentQuery = z.object({ view: z.enum(["mine", "all"]).default("mine"), when: z.enum(["upcoming", "past", "all"]).default("upcoming") });
export const salesReportQuery = z.object({ from: day, to: day, kind: z.enum(SALES_LEAD_KINDS).optional() }).refine((v) => v.to >= v.from, { path: ["to"], message: "End date must be on or after the start date" });

export type FollowUp = { followUpId: string; dueAt: string; note: string; status: "open" | "done" | "cancelled"; outcome: string | null; doneAt: string | null; late: boolean };
export type SalesConsent = { status: "given" | "withdrawn"; version: string; name: string; method: ConsentMethod; note: string; by: string; byName: string | null; at: string };
export type SalesLeadItem = {
  salesLeadId: string;
  kind: SalesLeadKind;
  status: SalesLeadStatus;
  stage: string;
  businessName: string;
  contactName: string;
  mobile: string;
  email: string | null;
  cityId: string;
  city: string;
  area: string;
  source: SalesSource;
  campaign: string;
  ownerId: string;
  ownerName: string | null;
  nextFollowUpAt: string | null;
  followUpLate: boolean;
  expectedValue: number | null;
  converted: { type: "vendor" | "inquiry"; id: string; at: string } | null;
  createdAt: string;
};
export type AppointmentItem = {
  appointmentId: string;
  salesLeadId: string;
  businessName: string;
  contactName: string;
  mobile: string;
  city: string;
  at: string;
  place: string;
  purpose: string;
  status: AppointmentStatus;
  assigneeId: string;
  assigneeName: string | null;
  /** Visit made without an appointment. */
  walkIn: boolean;
  rescheduledTo: string | null;
  reason: string | null;
  visit: { outcome: VisitOutcome; metWith: string; notes: string; lat: number | null; lng: number | null; accuracyM: number | null; photos: string[]; at: string; by: string } | null;
  canWork: boolean;
};
export type SalesLeadDetail = SalesLeadItem & {
  categories: string[];
  industry: string;
  lostReason: string | null;
  followUps: FollowUp[];
  consents: SalesConsent[];
  consentGiven: boolean;
  appointments: AppointmentItem[];
  /** Other leads with the same contact, only those this person may open. */
  possibleDuplicates: string[];
  history: { at: string; by: string | null; byName: string | null; what: string; note: string | null }[];
  /** Vendor made from this lead: how far it is (Registered, Verified and Active are different things, UAT-VO-03). */
  vendor: { vendorId: string; kycStatus: string; signedIn: boolean; liveSites: number } | null;
  canWork: boolean;
  canAssign: boolean;
};
export type SalesStages = Record<SalesLeadKind, string[]>;

export type SalesReportRow = { key: string; label: string; added: number; open: number; converted: number; lost: number; conversionPct: number | null };
export type SalesReport = {
  from: string;
  to: string;
  total: SalesReportRow;
  byOwner: SalesReportRow[];
  bySource: SalesReportRow[];
  byCity: SalesReportRow[];
  byStage: { stage: string; count: number }[];
  lostReasons: { reason: string; count: number }[];
  visits: number;
  averageDaysToConvert: number | null;
};

/** Same contact, same kind of lead, same area = the same lead (Mandate Part 8, duplicate-check key). */
export const salesLeadKey = (v: { mobile: string; kind: string; area: string; cityId: string }) =>
  [v.kind, v.mobile.replace(/\D/g, "").slice(-10), v.cityId, v.area.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()].join("|");
/** Converted out of everything decided; null while nothing is decided. */
export const conversionPct = (converted: number, lost: number) => (converted + lost ? Math.round((converted / (converted + lost)) * 100) : null);
