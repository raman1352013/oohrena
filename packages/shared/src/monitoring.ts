import { z } from "zod";

/**
 * P-10 — Layer 3 independent monitoring (MON-2026-000001). Blueprint §15.3 + Appendix I.
 * Done by an Active monitoring partner on a `monitoring` service work order (SWO-); never by an organisation that
 * installed the site. One inspection per work order × site; a correction adds a submission and keeps the old one.
 */
export const MONITORING_STATUSES = ["submitted", "verified", "rejected"] as const;
export type MonitoringStatus = (typeof MONITORING_STATUSES)[number];
export const MONITORING_STATUS_LABEL: Record<MonitoringStatus, string> = {
  submitted: "Under review",
  verified: "Verified",
  rejected: "Correction required",
};
export const MONITORING_TRANSITIONS: Record<MonitoringStatus, readonly MonitoringStatus[]> = {
  submitted: ["verified", "rejected"],
  rejected: ["submitted"],
  verified: [],
};

/** Appendix I condition checks; "true" means fine. */
export const MONITORING_CHECKS = ["creativeCondition", "placementAndVisibility", "structureAndLighting"] as const;
export type MonitoringCheck = (typeof MONITORING_CHECKS)[number];
export const MONITORING_CHECK_LABEL: Record<MonitoringCheck, string> = {
  creativeCondition: "Creative: no fading, tearing or dirt",
  placementAndVisibility: "Placement and visibility, no obstruction",
  structureAndLighting: "Structure safe, lighting working",
};

export const ISSUE_SEVERITIES = ["none", "minor", "major", "critical"] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

/** Default outcome wording until the owner decides Q-03. */
export const MONITORING_OUTCOMES = ["satisfactory", "issues_found"] as const;
export type MonitoringOutcome = (typeof MONITORING_OUTCOMES)[number];
export const MONITORING_OUTCOME_LABEL: Record<MonitoringOutcome, string> = { satisfactory: "Satisfactory", issues_found: "Issues found" };
export const monitoringOutcomeOf = (checks: Record<MonitoringCheck, boolean>, severity: IssueSeverity): MonitoringOutcome =>
  severity === "none" && MONITORING_CHECKS.every((k) => checks[k]) ? "satisfactory" : "issues_found";

export const MIN_MONITORING_PHOTOS = 2;

const yes = z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());

/** multipart fields sent with photos[] (wide, close, and night if lit). */
export const monitoringInspectionInput = z
  .object({
    inventoryId: z.string().trim().min(1).max(30),
    creativeCondition: yes,
    placementAndVisibility: yes,
    structureAndLighting: yes,
    severity: z.enum(ISSUE_SEVERITIES),
    findings: z.string().trim().max(1500).optional(),
    reinspectionRequired: yes,
    reinspectionReason: z.string().trim().max(500).optional(),
    inspectorName: z.string().trim().min(2, "Enter the inspector's name").max(120),
    capturedAt: z.string().datetime({ offset: true }).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    accuracyM: z.coerce.number().min(0).max(100000).optional(),
  })
  .strict()
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { path: ["lng"], message: "Send both latitude and longitude, or neither" })
  .refine((v) => (v.severity === "none" && MONITORING_CHECKS.every((k) => v[k])) || (v.findings && v.findings.length >= 10), {
    path: ["findings"],
    message: "Describe what you found (at least 10 characters)",
  })
  .refine((v) => !v.reinspectionRequired || (v.reinspectionReason && v.reinspectionReason.length >= 5), {
    path: ["reinspectionReason"],
    message: "Say why a reinspection is needed",
  });
export type MonitoringInspectionInput = z.infer<typeof monitoringInspectionInput>;

export const monitoringDecisionInput = z
  .object({ decision: z.enum(["verify", "reject"]), reason: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => v.decision === "verify" || (v.reason && v.reason.length >= 5), { path: ["reason"], message: "A reason is required to send it back" });
export type MonitoringDecisionInput = z.infer<typeof monitoringDecisionInput>;

export const monitoringListQuery = z.object({ status: z.enum(MONITORING_STATUSES).optional(), bookingId: z.string().trim().max(30).optional() });

export type MonitoringView = {
  inspectionId: string;
  serviceWorkOrderId: string;
  bookingId: string;
  /** In lists: the booking was cancelled while the report waited. */
  bookingCancelled?: boolean;
  campaignId: string | null;
  inventoryId: string;
  vendorId: string;
  status: MonitoringStatus;
  outcome: MonitoringOutcome;
  latest: {
    submittedAt: string;
    inspectorName: string;
    checks: Record<MonitoringCheck, boolean>;
    severity: IssueSeverity;
    findings: string | null;
    reinspectionRequired: boolean;
    reinspectionReason: string | null;
    gpsSource: "device" | "none";
    distanceM: number | null;
    flags: { code: string; detail: string | null }[];
    photos: { fileId: string; mime: string; url: string }[];
  };
  submissions: number;
  decidedAt: string | null;
  decisionReason: string | null;
};
