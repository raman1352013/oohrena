import { z } from "zod";
import type { PhotoKind } from "./inventory";
import type { PermitView } from "./permit";
import { gpsNote, type SiteGpsView } from "./site-gps";
import type { ReverifyItem, RoundKind } from "./reverification";

/**
 * V1.13 — listing verification rounds and the verifier console (Vendor Blueprint).
 * A round is opened by a verifier on a pending listing, every checklist item is marked Pass or Fail against
 * the evidence, then the round is decided. Rounds live in their own collection keyed by inventoryId
 * (the VBCC Inventory record is not re-shaped). D10 / D11 / D12 in docs/VENDOR_BLUEPRINT_BUILD_PLAN.md.
 */

/** One checklist item per piece of evidence the listing already carries (D10). */
export const VERIFY_ITEMS = ["photos", "location", "size", "permit", "ownership"] as const;
export type VerifyItem = (typeof VERIFY_ITEMS)[number];
export const VERIFY_ITEM_LABEL: Record<VerifyItem, string> = {
  photos: "Site photos",
  location: "Location & GPS",
  size: "Size & specs",
  permit: "Permit",
  ownership: "Site owner",
};

export const VERIFY_METHODS = ["desk", "field"] as const;
export type VerifyMethod = (typeof VERIFY_METHODS)[number];
export const VERIFY_METHOD_LABEL: Record<VerifyMethod, string> = { desk: "Desk check", field: "Field visit" };

export const VERIFY_ITEM_RESULTS = ["pass", "fail"] as const;
export type VerifyItemResult = (typeof VERIFY_ITEM_RESULTS)[number];

export const ROUND_STATUSES = ["open", "approved", "rejected", "correction_requested", "cancelled"] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number];
export const ROUND_STATUS_LABEL: Record<RoundStatus, string> = {
  open: "In progress",
  approved: "Approved",
  rejected: "Rejected",
  correction_requested: "Correction requested",
  cancelled: "Cancelled",
};

/** Risk signals shown in the queue; a field visit is suggested when any is present. ("High value" waits for a number.) */
export const RISK_FLAGS = ["new_vendor", "manual_gps", "duplicate"] as const;
export type RiskFlag = (typeof RISK_FLAGS)[number];
export const RISK_FLAG_LABEL: Record<RiskFlag, string> = {
  new_vendor: "New vendor",
  manual_gps: "Typed GPS pin",
  duplicate: "Possible duplicate",
};

export const startRoundInput = z.object({ method: z.enum(VERIFY_METHODS) }).strict();
export type StartRoundInput = z.infer<typeof startRoundInput>;

export const checklistMarkInput = z
  .object({
    item: z.enum(VERIFY_ITEMS),
    result: z.enum(VERIFY_ITEM_RESULTS),
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((v) => v.result === "pass" || (v.note && v.note.length >= 3), { path: ["note"], message: "Say what failed (at least 3 characters)" });
export type ChecklistMarkInput = z.infer<typeof checklistMarkInput>;

/** Reject / correction need a reason code (from setting verifier.reject_reasons) and a comment the vendor sees. */
export const roundDecisionInput = z
  .object({
    result: z.enum(["approved", "rejected", "correction_requested"]),
    reasonCode: z.string().trim().max(60).optional(),
    remarks: z.string().trim().max(1000).optional(),
    indicativePrice: z.coerce.number().positive().max(1e10).optional(),
    /** D43: needed to approve when the site GPS isn't verified. */
    gpsNote: gpsNote.optional(),
  })
  .strict()
  .refine((v) => v.result === "approved" || !!v.reasonCode, { path: ["reasonCode"], message: "Pick a reason" })
  .refine((v) => v.result === "approved" || (v.remarks && v.remarks.length >= 5), { path: ["remarks"], message: "Write a comment for the vendor (at least 5 characters)" });
export type RoundDecisionInput = z.infer<typeof roundDecisionInput>;

export type ChecklistRow = { item: VerifyItem; result: VerifyItemResult | null; note: string | null; markedAt: string | null };

export type VerificationRoundView = {
  roundId: string;
  inventoryId: string;
  roundNo: number;
  /** V1.17: "reverify" when the round re-checks a live listing (the listing stays live while it runs). */
  kind: RoundKind;
  method: VerifyMethod;
  verifierId: string;
  status: RoundStatus;
  checklist: ChecklistRow[];
  reasonCode: string | null;
  remarks: string | null;
  startedAt: string;
  decidedAt: string | null;
  /** Re-verification due date set on approval (today + reverify.cycle_days). */
  nextDue: string | null;
};

export type VerifyQueueItem = {
  inventoryId: string;
  title: string;
  city: string;
  category: string;
  vendorId: string;
  vendorName: string | null;
  rate: number;
  submittedAt: string | null;
  /** submittedAt + verifier.sla_days */
  slaDue: string | null;
  overdue: boolean;
  risk: RiskFlag[];
  openRound: { roundId: string; verifierId: string; method: VerifyMethod; passed: number; failed: number } | null;
};

/** Declared data beside the evidence, for the console's side-by-side view. */
export type VerifyCaseView = {
  listing: {
    inventoryId: string;
    title: string;
    category: string;
    categoryName: string;
    status: string;
    city: string;
    locality: string | null;
    address: string | null;
    landmark: string | null;
    lat: number;
    lng: number;
    attributes: Record<string, unknown>;
    faces: number | null;
    illumination: string | null;
    rate: number;
    pricingUnit: string;
    submittedAt: string | null;
    photos: { fileId: string; url: string; kind: PhotoKind | null; capturedAt: string | null; uploadedAt: string }[];
  };
  vendor: { vendorId: string; legalName: string | null; kycStatus: string | null };
  gps: SiteGpsView;
  permit: PermitView;
  owner: { ownerType: string; ownerName: string | null; status: string; authorisedUntil: string | null } | null;
  risk: RiskFlag[];
  rounds: VerificationRoundView[];
  rejectReasons: string[];
  /** D11: approval only through a passed round. */
  checklistRequired: boolean;
  /** V1.17 re-verification schedule of this listing. */
  reverify: ReverifyItem | null;
};

/** True when every checklist item is marked pass. */
export const allItemsPass = (rows: { result: VerifyItemResult | null }[]) => rows.length > 0 && rows.every((r) => r.result === "pass");

/** "photos_unclear" → "Photos unclear". */
export const reasonLabel = (code: string) => (code ? code.charAt(0).toUpperCase() + code.slice(1).replace(/_/g, " ") : code);
