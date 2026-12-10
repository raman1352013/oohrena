import { z } from "zod";
import { isoDate } from "./availability";

/**
 * Blueprint Phase 3 — Three-Layer Verification Engine (L1 / L2 / L3),
 * Exceptions & Corrective Work Orders, and Versioned Digital Proof Report + Client Acceptance.
 */

export const VERIFICATION_LAYERS = ["l1_installation", "l2_all_clear", "l3_monitoring"] as const;
export type VerificationLayer = (typeof VERIFICATION_LAYERS)[number];

export const VERIFICATION_LAYER_LABELS: Record<VerificationLayer, string> = {
  l1_installation: "Layer 1 — Installation Proof",
  l2_all_clear: "Layer 2 — Media Owner All Clear",
  l3_monitoring: "Layer 3 — Independent Monitoring",
};

export const L1_DEFAULT_MIN_BEFORE = 2;
export const L1_DEFAULT_MIN_AFTER = 3;
export const DEFAULT_GPS_TOLERANCE_M = 100;
export const DEFAULT_ALL_CLEAR_WINDOW_DAYS = 10;
export const MIN_ALL_CLEAR_WINDOW_DAYS = 7;
export const MAX_ALL_CLEAR_WINDOW_DAYS = 15;

export const ALL_CLEAR_STATUSES = [
  "pending",
  "submitted",
  "verified",
  "rejected",
  "overdue",
] as const;
export type AllClearStatus = (typeof ALL_CLEAR_STATUSES)[number];

export const ALL_CLEAR_TRANSITIONS: Record<AllClearStatus, readonly AllClearStatus[]> = {
  pending: ["submitted", "overdue"],
  overdue: ["submitted"], // Never auto-cleared; overdue can only move forward when real proof is submitted!
  submitted: ["verified", "rejected"],
  rejected: ["submitted", "overdue"],
  verified: [],
};

export const MONITORING_STATUSES = [
  "pending",
  "submitted",
  "verified",
  "rejected",
] as const;
export type MonitoringStatus = (typeof MONITORING_STATUSES)[number];

export const MONITORING_TRANSITIONS: Record<MonitoringStatus, readonly MonitoringStatus[]> = {
  pending: ["submitted"],
  submitted: ["verified", "rejected"],
  rejected: ["submitted"],
  verified: [],
};

export const EXCEPTION_SEVERITIES = ["mandatory", "advisory"] as const;
export type ExceptionSeverity = (typeof EXCEPTION_SEVERITIES)[number];

export const PROOF_REPORT_COMPLETENESS = ["COMPLETE", "INCOMPLETE"] as const;
export type ProofReportCompleteness = (typeof PROOF_REPORT_COMPLETENESS)[number];

export const CLIENT_ACCEPTANCE_STATUSES = [
  "pending",
  "accepted",
  "revision_requested",
] as const;
export type ClientAcceptanceStatus = (typeof CLIENT_ACCEPTANCE_STATUSES)[number];

/* ---------- L1 Installation Checklist & Verification ---------- */
export const l1ChecklistInput = z
  .object({
    flexTensionOk: z.boolean().default(true),
    illuminationChecked: z.boolean().default(true),
    creativeMatchVerified: z.boolean().default(true),
    siteCleanlinessOk: z.boolean().default(true),
    obstructionFree: z.boolean().default(true),
    remarks: z.string().trim().max(1000).optional(),
  })
  .strict();
export type L1ChecklistInput = z.infer<typeof l1ChecklistInput>;

export const l1ProofUploadMetaInput = z
  .object({
    inventoryId: z.string().trim().min(1),
    photoStage: z.enum(["before", "after", "periodic"]).default("after"),
    scheduleId: z.string().trim().optional(),
    capturedAt: z.string().datetime({ offset: true }).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    accuracyM: z.coerce.number().min(0).max(100000).optional(),
    note: z.string().trim().max(500).optional(),
    replacesProofId: z.string().trim().optional(),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    path: ["lng"],
    message: "Send both latitude and longitude, or neither",
  });
export type L1ProofUploadMetaInput = z.infer<typeof l1ProofUploadMetaInput>;

export const l1ChecklistSaveInput = z
  .object({
    workOrderId: z.string().trim().min(1),
    inventoryId: z.string().trim().min(1),
    checklist: l1ChecklistInput,
  })
  .strict();
export type L1ChecklistSaveInput = z.infer<typeof l1ChecklistSaveInput>;

/* ---------- L2 Owner / Authorized Vendor All Clear ---------- */
export const allClearInitInput = z
  .object({
    campaignId: z.string().trim().min(1),
    inventoryId: z.string().trim().min(1),
    windowDays: z.coerce.number().int().min(MIN_ALL_CLEAR_WINDOW_DAYS).max(MAX_ALL_CLEAR_WINDOW_DAYS).optional(),
    dueDate: isoDate.optional(),
    assignedVendorId: z.string().trim().min(1).optional(),
  })
  .strict();
export type AllClearInitInput = z.infer<typeof allClearInitInput>;

export const allClearSubmitMetaInput = z
  .object({
    campaignId: z.string().trim().min(1),
    inventoryId: z.string().trim().min(1),
    workOrderId: z.string().trim().optional(),
    capturedAt: z.string().datetime({ offset: true }).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    accuracyM: z.coerce.number().min(0).max(100000).optional(),
    confirmationNote: z.string().trim().min(5, "Add a brief All Clear confirmation note").max(1000),
    conditionOk: z.coerce.boolean().default(true),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    path: ["lng"],
    message: "Send both latitude and longitude, or neither",
  });
export type AllClearSubmitMetaInput = z.infer<typeof allClearSubmitMetaInput>;

export const allClearDecisionInput = z
  .object({
    decision: z.enum(["verify", "reject"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.decision === "verify" || (v.reason && v.reason.length >= 5), {
    path: ["reason"],
    message: "A reason (at least 5 characters) is required to reject All Clear",
  });
export type AllClearDecisionInput = z.infer<typeof allClearDecisionInput>;

/* ---------- L3 Independent Monitoring ---------- */
export const monitoringSubmitMetaInput = z
  .object({
    campaignId: z.string().trim().min(1),
    inventoryId: z.string().trim().min(1),
    workOrderId: z.string().trim().optional(),
    capturedAt: z.string().datetime({ offset: true }).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    accuracyM: z.coerce.number().min(0).max(100000).optional(),
    visibilityRating: z.coerce.number().int().min(1).max(5).default(5),
    illuminationWorking: z.coerce.boolean().default(true),
    damageObserved: z.coerce.boolean().default(false),
    obstructionObserved: z.coerce.boolean().default(false),
    findings: z.string().trim().min(5, "Provide monitoring inspection findings").max(1500),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    path: ["lng"],
    message: "Send both latitude and longitude, or neither",
  });
export type MonitoringSubmitMetaInput = z.infer<typeof monitoringSubmitMetaInput>;

export const monitoringDecisionInput = z
  .object({
    decision: z.enum(["verify", "reject"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.decision === "verify" || (v.reason && v.reason.length >= 5), {
    path: ["reason"],
    message: "A reason (at least 5 characters) is required to reject monitoring inspection",
  });
export type MonitoringDecisionInput = z.infer<typeof monitoringDecisionInput>;

/* ---------- Campaign Verification Config & Final Verification ---------- */
export const campaignVerificationConfigInput = z
  .object({
    layer3Required: z.boolean(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
export type CampaignVerificationConfigInput = z.infer<typeof campaignVerificationConfigInput>;

export const finalVerificationInput = z
  .object({
    overrideIncomplete: z.boolean().default(false),
    overrideReason: z.string().trim().max(1000).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => !v.overrideIncomplete || (v.overrideReason && v.overrideReason.length >= 5), {
    path: ["overrideReason"],
    message: "Super Admin override requires a mandatory reason (at least 5 characters)",
  });
export type FinalVerificationInput = z.infer<typeof finalVerificationInput>;

/* ---------- Exception & Corrective Work Order ---------- */
export const exceptionCreateInput = z
  .object({
    workOrderId: z.string().trim().optional(),
    inventoryId: z.string().trim().optional(),
    layer: z.enum(["l1_installation", "l2_all_clear", "l3_monitoring", "general"]).default("general"),
    severity: z.enum(EXCEPTION_SEVERITIES).default("mandatory"),
    category: z.enum([
      "installation",
      "damage",
      "visibility",
      "creative",
      "access_permission",
      "payment",
      "all_clear_overdue",
      "gps_mismatch",
      "monitoring_discrepancy",
      "other",
    ]),
    description: z.string().trim().min(10, "Describe the exception (at least 10 characters)").max(3000),
    dueDate: isoDate.optional(),
    linkedProofIds: z.array(z.string().trim().min(1)).max(20).default([]),
  })
  .strict();
export type ExceptionCreateInput = z.infer<typeof exceptionCreateInput>;

export const correctiveWorkOrderInput = z
  .object({
    vendorId: z.string().trim().min(1),
    instructions: z.string().trim().min(5, "Provide corrective instructions").max(2000),
    dueDate: isoDate.optional(),
    inventoryIds: z.array(z.string().trim().min(1)).optional(),
  })
  .strict();
export type CorrectiveWorkOrderInput = z.infer<typeof correctiveWorkOrderInput>;

/* ---------- Versioned Digital Proof Report & Client Acceptance ---------- */
export const proofReportGenerateInput = z
  .object({
    allowIncomplete: z.boolean().default(false),
    summaryNote: z.string().trim().max(1500).optional(),
  })
  .strict();
export type ProofReportGenerateInput = z.infer<typeof proofReportGenerateInput>;

export const clientProofAcceptanceInput = z
  .object({
    decision: z.enum(["accept", "request_revision"]),
    note: z.string().trim().max(1500).optional(),
    acceptedByName: z.string().trim().min(2).max(120).optional(),
  })
  .strict()
  .refine((v) => v.decision === "accept" || (v.note && v.note.length >= 5), {
    path: ["note"],
    message: "Please provide details (at least 5 characters) when requesting a revision",
  });
export type ClientProofAcceptanceInput = z.infer<typeof clientProofAcceptanceInput>;

/* ---------- Pure Verification Helpers (Testable & Shared) ---------- */

export interface SiteLayerStatusInput {
  inventoryId: string;
  l1BeforeCount: number;
  l1AfterCount: number;
  l1BeforeVerifiedCount: number;
  l1AfterVerifiedCount: number;
  l1ChecklistSaved: boolean;
  l2Status: AllClearStatus;
  l3Required: boolean;
  l3Status: MonitoringStatus | "not_required";
  openMandatoryExceptions: number;
  minBefore?: number;
  minAfter?: number;
}

export interface SiteVerificationSummary {
  inventoryId: string;
  l1UploadComplete: boolean;
  l1Verified: boolean;
  l2Verified: boolean;
  l3Verified: boolean;
  readyForFinalVerification: boolean;
  blockers: string[];
}

/**
 * Pure deterministic evaluator for one site's Three-Layer Verification completeness.
 * Enforces Blueprint Rules:
 * - L1 requires >= minBefore (2) before + >= minAfter (3) after verified photos + checklist
 * - L2 All Clear must be explicitly verified (never auto-cleared)
 * - L3 Monitoring must be verified when l3Required is true
 * - Zero open mandatory exceptions allowed
 */
export function evaluateSiteVerification(input: SiteLayerStatusInput): SiteVerificationSummary {
  const minBefore = input.minBefore ?? L1_DEFAULT_MIN_BEFORE;
  const minAfter = input.minAfter ?? L1_DEFAULT_MIN_AFTER;
  const blockers: string[] = [];

  const l1UploadComplete =
    input.l1BeforeCount >= minBefore &&
    input.l1AfterCount >= minAfter &&
    input.l1ChecklistSaved;

  const l1Verified =
    input.l1BeforeVerifiedCount >= minBefore &&
    input.l1AfterVerifiedCount >= minAfter &&
    input.l1ChecklistSaved;

  if (input.l1BeforeVerifiedCount < minBefore) {
    blockers.push(
      `L1 needs ${minBefore} verified before photos on ${input.inventoryId} (has ${input.l1BeforeVerifiedCount})`,
    );
  }
  if (input.l1AfterVerifiedCount < minAfter) {
    blockers.push(
      `L1 needs ${minAfter} verified after photos on ${input.inventoryId} (has ${input.l1AfterVerifiedCount})`,
    );
  }
  if (!input.l1ChecklistSaved) {
    blockers.push(`L1 installation checklist missing on ${input.inventoryId}`);
  }

  const l2Verified = input.l2Status === "verified";
  if (!l2Verified) {
    blockers.push(`L2 Owner All Clear is ${input.l2Status} on ${input.inventoryId}`);
  }

  const l3Verified = !input.l3Required || input.l3Status === "verified";
  if (!l3Verified) {
    blockers.push(`L3 Independent Monitoring is ${input.l3Status} on ${input.inventoryId}`);
  }

  if (input.openMandatoryExceptions > 0) {
    blockers.push(
      `${input.openMandatoryExceptions} open mandatory exception(s) on ${input.inventoryId}`,
    );
  }

  return {
    inventoryId: input.inventoryId,
    l1UploadComplete,
    l1Verified,
    l2Verified,
    l3Verified,
    readyForFinalVerification: blockers.length === 0,
    blockers,
  };
}

/** Checks GPS distance against tolerance (returns null if no GPS captured). */
export function evaluateGpsTolerance(
  distanceM: number | null | undefined,
  toleranceM = DEFAULT_GPS_TOLERANCE_M,
): boolean | null {
  if (distanceM === null || distanceM === undefined) return null;
  return distanceM <= toleranceM;
}

/** Checks photo capture age against maxAgeDays relative to authoritative server upload time. */
export function evaluatePhotoFreshness(
  capturedAt: Date | null | undefined,
  uploadedAt: Date,
  maxAgeDays = 30,
): { freshnessOk: boolean; ageDays: number | null; clockSkewWarning: boolean } {
  if (!capturedAt) {
    return { freshnessOk: true, ageDays: null, clockSkewWarning: false };
  }
  const diffMs = uploadedAt.getTime() - capturedAt.getTime();
  // More than 15 minutes in the future flags device clock tampering/skew
  if (diffMs < -15 * 60_000) {
    return { freshnessOk: false, ageDays: Math.round(diffMs / 86_400_000), clockSkewWarning: true };
  }
  const ageDays = Math.max(0, Math.floor(diffMs / 86_400_000));
  return {
    freshnessOk: ageDays <= maxAgeDays,
    ageDays,
    clockSkewWarning: false,
  };
}
