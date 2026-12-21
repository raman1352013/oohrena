import { z } from "zod";
import { inventoryCreateInput, type InventoryCreateInput, type PhotoKind, PHOTO_KINDS } from "./inventory";

/**
 * P3B-4 Site survey by field staff (Mandate Part 7 step 9, data model "Inventory Survey", EMP-006, gate G5).
 * A field executive records a vendor's site at the site: details, a device location and photos. Somebody else accepts
 * it; only then does a new site get its Site ID (INV-) as a draft listing that belongs to the vendor, who completes it
 * and sends it for verification as usual. Photographs and GPS support a survey; they never prove ownership or permission.
 */
export const SURVEY_STATUSES = ["draft", "submitted", "accepted", "returned", "cancelled"] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];
export const SURVEY_STATUS_LABEL: Record<SurveyStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  accepted: "Accepted",
  returned: "Returned for correction",
  cancelled: "Cancelled",
};
/** The surveyor can still change it. */
export const SURVEY_EDITABLE: readonly SurveyStatus[] = ["draft", "returned"];
export const MAX_SURVEY_PHOTOS = 12;

const vendorId = z.string().trim().toUpperCase().regex(/^VND-\d{6}$/, "Choose a vendor");
const inventoryId = z.string().trim().toUpperCase().regex(/^INV-[A-Z]{3}-\d{6}$/, "Enter a Site ID, e.g. INV-HRD-000001");
const reason = z.string().trim().min(3, "Give a reason").max(1000);
const text = (max: number) => z.string().trim().max(max).regex(/^[^<>]*$/, "Remove < and >").default("");

/** A new site (`site`) or another look at one the vendor already has (`inventoryId`). */
export const surveyCreateInput = z
  .object({
    vendorId,
    inventoryId: inventoryId.nullable().default(null),
    site: inventoryCreateInput.nullable().default(null),
    /** The vendor's person who showed the site. */
    metWith: text(120),
    notes: text(2000),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.site && !v.inventoryId) ctx.addIssue({ code: "custom", path: ["site"], message: "Fill in the site, or enter the Site ID of an existing one" });
    if (v.site && v.inventoryId) ctx.addIssue({ code: "custom", path: ["inventoryId"], message: "A survey is either of a new site or of an existing one" });
  });
export type SurveyCreateInput = z.infer<typeof surveyCreateInput>;

export const surveyUpdateInput = z.object({ site: inventoryCreateInput.optional(), metWith: text(120).optional(), notes: text(2000).optional() }).strict();
export type SurveyUpdateInput = z.infer<typeof surveyUpdateInput>;

/** Only a fix taken on a device at the site; its accuracy is checked against `gps.max_accuracy_m`. */
export const surveyGpsInput = z
  .object({
    lat: z.coerce.number({ message: "Latitude is missing" }).min(6, "The location must be inside India").max(37.5, "The location must be inside India"),
    lng: z.coerce.number({ message: "Longitude is missing" }).min(68, "The location must be inside India").max(97.5, "The location must be inside India"),
    accuracyM: z.coerce.number({ message: "Accuracy is missing" }).min(0).max(100_000),
  })
  .strict();
export type SurveyGpsInput = z.infer<typeof surveyGpsInput>;

export const surveyDecisionInput = z
  .object({ decision: z.enum(["accept", "return"]), reason: z.string().trim().max(1000).optional() })
  .strict()
  .superRefine((v, ctx) => {
    if (v.decision === "return" && (v.reason ?? "").length < 3) ctx.addIssue({ code: "custom", path: ["reason"], message: "Say what to correct" });
  });
export type SurveyDecisionInput = z.infer<typeof surveyDecisionInput>;
export const surveyCancelInput = z.object({ reason }).strict();
export const surveyPhotoKindInput = z.object({ kind: z.enum(PHOTO_KINDS).nullable().default(null) });

/** What still stops a survey being submitted. */
export function surveyProblems(s: { inventoryId: string | null; site: InventoryCreateInput | null; gps: { accuracyM: number } | null; photos: unknown[] }, maxAccuracyM: number): string[] {
  const out: string[] = [];
  if (!s.site && !s.inventoryId) out.push("Fill in the site details");
  if (!s.gps) out.push("Capture the location at the site");
  else if (s.gps.accuracyM > maxAccuracyM) out.push(`Capture the location again: it must be ±${maxAccuracyM} m or better`);
  if (!s.photos.length) out.push("Add at least one photo");
  return out;
}

export const SURVEY_ACTIONS = ["edit", "submit", "accept", "return", "cancel"] as const;
export type SurveyAction = (typeof SURVEY_ACTIONS)[number];

export type SurveyPhoto = { fileId: string; kind: PhotoKind | null; at: string };
export type SurveyItem = {
  surveyId: string;
  status: SurveyStatus;
  vendorId: string;
  vendorName: string;
  /** The site: set from the start for another look at an existing site, or when a new site is accepted. */
  inventoryId: string | null;
  title: string | null;
  category: string | null;
  cityId: string | null;
  city: string | null;
  surveyDay: string;
  surveyedBy: string;
  surveyedByName: string | null;
  photoCount: number;
  gps: { lat: number; lng: number; accuracyM: number } | null;
  submittedAt: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  reason: string | null;
};
export type SurveyDetail = SurveyItem & {
  site: InventoryCreateInput | null;
  metWith: string;
  notes: string;
  photos: SurveyPhoto[];
  history: { at: string; byName: string | null; what: string; note: string | null }[];
  /** What still stops it being submitted. */
  problems: string[];
  actions: SurveyAction[];
};
export type SurveyVendor = { vendorId: string; legalName: string; city: string | null };
