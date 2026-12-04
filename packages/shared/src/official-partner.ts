import { z } from "zod";

/**
 * Official Partner programme (Director's directive, Dec 2026; Completion Blueprint §4, build step P-1).
 *
 * Official Partner = Verified Service Provider. Registering as a vendor or listing media in the
 * Vendor Business Control Center (VBCC) never grants a partner category. Each category has its own
 * application, capability verification, KYC check, rate card, Admin approval and activation.
 * A vendor may apply for several categories; each is reviewed separately.
 *
 * Built on top of VBCC: an application points at the existing Vendor ID; vendor and inventory
 * records are not changed.
 */

export const PARTNER_CATEGORIES = ["printing", "execution", "monitoring"] as const;
export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number];
export const PARTNER_CATEGORY_LABEL: Record<PartnerCategory, string> = {
  printing: "Official Printing Partner",
  execution: "Official Execution Partner",
  monitoring: "Official Monitoring / Verification Partner",
};

/* ---------- statuses ---------- */
export const PARTNER_APP_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "documents_required",
  "approved",
  "rejected",
  "active",
  "suspended",
  "deactivated",
] as const;
export type PartnerAppStatus = (typeof PARTNER_APP_STATUSES)[number];
export const PARTNER_APP_STATUS_LABEL: Record<PartnerAppStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  under_review: "Under review",
  documents_required: "Documents required",
  approved: "Approved",
  rejected: "Rejected",
  active: "Active",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

/** Allowed status changes. Rejected and Deactivated are final: the vendor starts a new application. */
export const PARTNER_APP_TRANSITIONS: Record<PartnerAppStatus, readonly PartnerAppStatus[]> = {
  draft: ["submitted"],
  submitted: ["under_review", "rejected"],
  under_review: ["documents_required", "approved", "rejected"],
  documents_required: ["submitted"],
  approved: ["active", "rejected"],
  active: ["suspended", "deactivated"],
  suspended: ["active", "deactivated"],
  rejected: [],
  deactivated: [],
};
export const canPartnerAppTransition = (from: PartnerAppStatus, to: PartnerAppStatus) =>
  PARTNER_APP_TRANSITIONS[from].includes(to);

/** Statuses in which the vendor may still edit the application. */
export const PARTNER_APP_EDITABLE: readonly PartnerAppStatus[] = ["draft", "documents_required"];
/** Statuses that block a second application for the same category. */
export const PARTNER_APP_OPEN: readonly PartnerAppStatus[] = [
  "draft",
  "submitted",
  "under_review",
  "documents_required",
  "approved",
  "active",
  "suspended",
];

/* ---------- verification checks (each recorded separately by a reviewer) ---------- */
export const PARTNER_CHECKS = ["kyc", "capability", "rateCard"] as const;
export type PartnerCheck = (typeof PARTNER_CHECKS)[number];
export const PARTNER_CHECK_LABEL: Record<PartnerCheck, string> = {
  kyc: "KYC",
  capability: "Capability",
  rateCard: "Rate card",
};
export const PARTNER_CHECK_RESULTS = ["pending", "verified", "rejected"] as const;
export type PartnerCheckResult = (typeof PARTNER_CHECK_RESULTS)[number];

/* ---------- capability, per category ---------- */
const text = (max: number) =>
  z.string({ error: "This field is required" }).trim().min(1, "This field is required").max(max, `Use ${max} characters or fewer`);
const optionalText = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`).optional();
const count = (max: number) => z.number({ error: "Enter a number" }).int("Use a whole number").min(0).max(max);
const hours = z.number({ error: "Enter hours" }).int("Use whole hours").min(1, "At least 1 hour").max(720, "At most 720 hours");
const uniqueList = <T extends z.ZodType>(item: T, max: number) =>
  z.array(item).max(max).refine((a) => new Set(a).size === a.length, "Remove duplicates");
const cities = uniqueList(text(80), 100).refine((a) => a.length > 0, "Add at least one city");

export const PRINT_MATERIALS = ["flex", "vinyl", "backlit", "sunboard", "one_way_vision", "canvas", "fabric", "other"] as const;
export const PRINT_MATERIAL_LABEL: Record<(typeof PRINT_MATERIALS)[number], string> = {
  flex: "Flex",
  vinyl: "Vinyl",
  backlit: "Backlit flex",
  sunboard: "Sunboard",
  one_way_vision: "One-way vision",
  canvas: "Canvas",
  fabric: "Fabric",
  other: "Other",
};

export const EXECUTION_WORK = ["mounting", "dismantling", "fabrication", "electrical", "maintenance", "transport"] as const;
export const EXECUTION_WORK_LABEL: Record<(typeof EXECUTION_WORK)[number], string> = {
  mounting: "Mounting / installation",
  dismantling: "Dismantling",
  fabrication: "Fabrication / structure",
  electrical: "Electrical / lighting",
  maintenance: "Maintenance / repair",
  transport: "Transport",
};

export const printingCapabilityInput = z
  .object({
    category: z.literal("printing"),
    facilityAddress: text(300),
    facilityCity: text(80),
    machines: text(500),
    maxPrintWidthFt: z.number({ error: "Enter a width" }).positive("Must be more than 0").max(200),
    materials: uniqueList(z.enum(PRINT_MATERIALS), PRINT_MATERIALS.length).refine((a) => a.length > 0, "Choose at least one"),
    dailyCapacitySqft: count(10_000_000),
    turnaroundH: hours,
    inHouseQc: z.boolean(),
    citiesDelivered: cities,
  })
  .strict();

export const executionCapabilityInput = z
  .object({
    category: z.literal("execution"),
    work: uniqueList(z.enum(EXECUTION_WORK), EXECUTION_WORK.length).refine((a) => a.length > 0, "Choose at least one"),
    teamSize: count(100_000).refine((n) => n > 0, "At least 1 person"),
    citiesCovered: cities,
    sitesPerDay: count(100_000),
    maxHeightFt: count(1_000),
    equipment: text(500),
    safetyGear: z.boolean(),
    turnaroundH: hours,
  })
  .strict();

export const monitoringCapabilityInput = z
  .object({
    category: z.literal("monitoring"),
    citiesCovered: cities,
    monitorsCount: count(100_000).refine((n) => n > 0, "At least 1 person"),
    visitsPerDay: count(100_000),
    gpsCamera: z.boolean(),
    nightChecks: z.boolean(),
    turnaroundH: hours,
    /** Layer 3 rule: the installer can't be the sole verifier of its own work. */
    independenceDeclared: z.literal(true, { error: "Confirm you will not verify sites you installed" }),
  })
  .strict();

export const partnerCapabilityInput = z.discriminatedUnion("category", [
  printingCapabilityInput,
  executionCapabilityInput,
  monitoringCapabilityInput,
]);
export type PartnerCapabilityInput = z.infer<typeof partnerCapabilityInput>;

/* ---------- rate card ---------- */
export const RATE_UNITS = ["per_sqft", "per_piece", "per_site", "per_visit", "per_day", "per_km", "lump_sum"] as const;
export type RateUnit = (typeof RATE_UNITS)[number];
export const RATE_UNIT_LABEL: Record<RateUnit, string> = {
  per_sqft: "per sq ft",
  per_piece: "per piece",
  per_site: "per site",
  per_visit: "per visit",
  per_day: "per day",
  per_km: "per km",
  lump_sum: "lump sum",
};

export const rateCardLineInput = z
  .object({
    item: text(120),
    unit: z.enum(RATE_UNITS, { error: "Choose a unit" }),
    /** Partner base rate in rupees, before GST. Never shown to clients. */
    rate: z.number({ error: "Enter a rate" }).positive("Must be more than 0").max(10_000_000),
    gstPct: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)], { error: "Choose a GST rate" }),
    notes: optionalText(200),
  })
  .strict();
export type RateCardLineInput = z.infer<typeof rateCardLineInput>;

/* ---------- inputs ---------- */
export const partnerApplicationCreateInput = z.object({ category: z.enum(PARTNER_CATEGORIES, { error: "Choose a category" }) }).strict();

export const partnerApplicationUpdateInput = z
  .object({
    capability: partnerCapabilityInput.optional(),
    rateCard: z
      .array(rateCardLineInput)
      .min(1, "Add at least one rate")
      .max(100)
      .refine((a) => new Set(a.map((l) => `${l.item.toLowerCase()}|${l.unit}`)).size === a.length, "Each item and unit once")
      .optional(),
  })
  .strict();
export type PartnerApplicationUpdateInput = z.infer<typeof partnerApplicationUpdateInput>;

export const PARTNER_DOC_TYPES = ["facility_photo", "equipment_list", "work_sample", "team_list", "insurance", "other"] as const;
export type PartnerDocType = (typeof PARTNER_DOC_TYPES)[number];
export const PARTNER_DOC_LABEL: Record<PartnerDocType, string> = {
  facility_photo: "Facility / workshop photo",
  equipment_list: "Machine / equipment list",
  work_sample: "Past work sample",
  team_list: "Team list with IDs",
  insurance: "Insurance / safety certificate",
  other: "Other",
};
/** Capability evidence each category must upload before submitting. */
export const PARTNER_REQUIRED_DOCS: Record<PartnerCategory, readonly PartnerDocType[]> = {
  printing: ["facility_photo", "equipment_list", "work_sample"],
  execution: ["team_list", "work_sample"],
  monitoring: ["team_list"],
};

const reason = z.string({ error: "Give a reason" }).trim().min(3, "Give a reason").max(500);

export const partnerCheckInput = z
  .object({
    check: z.enum(PARTNER_CHECKS),
    result: z.enum(["verified", "rejected"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => v.result !== "rejected" || (v.note?.length ?? 0) >= 3, { path: ["note"], message: "Give a reason" });
export type PartnerCheckInput = z.infer<typeof partnerCheckInput>;

/** Reviewer status change. Reason is mandatory for every change except starting review / approving / activating. */
export const partnerDecisionInput = z
  .object({
    to: z.enum(["under_review", "documents_required", "approved", "rejected", "active", "suspended", "deactivated"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => ["under_review", "approved", "active"].includes(v.to) || reason.safeParse(v.reason).success, {
    path: ["reason"],
    message: "Give a reason",
  });
export type PartnerDecisionInput = z.infer<typeof partnerDecisionInput>;

/* ---------- shapes returned by the API ---------- */
export type PartnerApplicationItem = {
  applicationId: string;
  vendorId: string;
  vendorName?: string;
  category: PartnerCategory;
  status: PartnerAppStatus;
  capability: PartnerCapabilityInput | null;
  rateCard: RateCardLineInput[];
  rateCardVersion: number;
  documents: { docId: string; type: PartnerDocType; fileId: string; uploadedAt: string }[];
  checks: Record<PartnerCheck, { result: PartnerCheckResult; by: string | null; at: string | null; note: string | null }>;
  vendorKycStatus?: string;
  history: { from: PartnerAppStatus | null; to: PartnerAppStatus; by: string; at: string; reason: string | null }[];
  submittedAt: string | null;
  activatedAt: string | null;
  createdAt: string;
};

/** What a submitted application is still missing (shown to the vendor, enforced by the API). */
export function partnerApplicationGaps(a: {
  category: PartnerCategory;
  capability: unknown;
  rateCard: unknown[];
  documents: { type: string }[];
}): string[] {
  const gaps: string[] = [];
  if (!a.capability) gaps.push("Capability details");
  if (!a.rateCard.length) gaps.push("Rate card");
  for (const d of PARTNER_REQUIRED_DOCS[a.category]) {
    if (!a.documents.some((x) => x.type === d)) gaps.push(PARTNER_DOC_LABEL[d]);
  }
  return gaps;
}
