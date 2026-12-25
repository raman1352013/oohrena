import { z } from "zod";
import { isoDate } from "./availability";

/**
 * P-9 — Layer 2 All Clear (ALC-2026-000001). Master MVP Developer Blueprint §15.2 + Appendix H.
 * Created when Admin approves the site's Layer 1 installation proof. Only the party from `allClearVendorFor()`
 * (owner, or the listing vendor with documented authority) may submit; Admin may record it for an owner who is
 * not on OOHRENA, with a reason. Silence is never an All Clear: the job only moves due → overdue → escalated.
 * Founder D-07 (13 Dec 2026): due 10 calendar days after installation (configurable); Admin/Ops may extend it,
 * and Admin may override beyond the extension limit — always with a recorded reason.
 */
export const ALL_CLEAR_STATUSES = ["due", "overdue", "escalated", "submitted", "verified", "rejected", "cancelled"] as const;
export type AllClearStatus = (typeof ALL_CLEAR_STATUSES)[number];

export const ALL_CLEAR_STATUS_LABEL: Record<AllClearStatus, string> = {
  due: "Due",
  overdue: "Overdue",
  escalated: "Escalated",
  submitted: "Under review",
  verified: "Verified",
  rejected: "Correction required",
  cancelled: "Cancelled",
};

/** Nothing moves to `verified` except an Admin decision on a submitted report; `cancelled` comes only with the booking. */
export const ALL_CLEAR_TRANSITIONS: Record<AllClearStatus, readonly AllClearStatus[]> = {
  due: ["submitted", "overdue", "cancelled"],
  // An extended deadline brings an overdue task back to due (D-07).
  overdue: ["submitted", "escalated", "due", "cancelled"],
  escalated: ["submitted", "cancelled"],
  submitted: ["verified", "rejected", "cancelled"],
  rejected: ["submitted", "overdue", "cancelled"],
  verified: [],
  cancelled: [],
};
export const canMoveAllClear = (from: AllClearStatus, to: AllClearStatus) => ALL_CLEAR_TRANSITIONS[from].includes(to);

/** Founder D-07: 10 calendar days from the installation date (setting `proof.layer2.window_days`). The limits only guard a typo. */
export const ALL_CLEAR_DEFAULT_WINDOW_DAYS = 10;
export const ALL_CLEAR_WINDOW_MIN_DAYS = 1;
export const ALL_CLEAR_WINDOW_MAX_DAYS = 30;
export const clampAllClearWindow = (days: number) =>
  Math.min(ALL_CLEAR_WINDOW_MAX_DAYS, Math.max(ALL_CLEAR_WINDOW_MIN_DAYS, Math.round(Number.isFinite(days) ? days : ALL_CLEAR_DEFAULT_WINDOW_DAYS)));

/** Statuses whose deadline can still move: the report isn't in or was sent back. */
export const ALL_CLEAR_DEADLINE_OPEN: readonly AllClearStatus[] = ["due", "overdue", "rejected"];
/** Within the extension limit (Admin/Ops) it is an extension; beyond it only Admin may move it: an override. */
export const ALL_CLEAR_DEADLINE_KINDS = ["extension", "override"] as const;
export type AllClearDeadlineKind = (typeof ALL_CLEAR_DEADLINE_KINDS)[number];
export const ALL_CLEAR_DEADLINE_KIND_LABEL: Record<AllClearDeadlineKind, string> = { extension: "Extended", override: "Admin override" };

/** Appendix H. Each item is a yes/no; any "no" needs remarks and a reason from Admin to verify. */
export const ALL_CLEAR_CHECKS = ["creativeAsAgreed", "visibleFromRoad", "noDamageOrTampering", "structureAndLighting", "noDisputePending"] as const;
export type AllClearCheck = (typeof ALL_CLEAR_CHECKS)[number];
export const ALL_CLEAR_CHECK_LABEL: Record<AllClearCheck, string> = {
  creativeAsAgreed: "Creative as agreed",
  visibleFromRoad: "Visible from road",
  noDamageOrTampering: "No damage, obstruction or tampering",
  structureAndLighting: "Structure and lighting working",
  noDisputePending: "No dispute pending",
};

const yes = z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());

/** multipart fields sent with photos[] (at least one fresh photo). */
export const allClearSubmitInput = z
  .object({
    creativeAsAgreed: yes,
    visibleFromRoad: yes,
    noDamageOrTampering: yes,
    structureAndLighting: yes,
    noDisputePending: yes,
    remarks: z.string().trim().max(1000).optional(),
    declarantName: z.string().trim().min(2, "Enter your name").max(120),
    declaration: yes.refine((v) => v === true, "Confirm the declaration"),
    capturedAt: z.string().datetime({ offset: true }).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    accuracyM: z.coerce.number().min(0).max(100000).optional(),
    /** Staff only: recording a report for an owner who is not on OOHRENA. */
    onBehalfReason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500).optional(),
  })
  .strict()
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), { path: ["lng"], message: "Send both latitude and longitude, or neither" })
  .refine((v) => ALL_CLEAR_CHECKS.every((k) => v[k]) || (v.remarks && v.remarks.length >= 10), {
    path: ["remarks"],
    message: "Describe the problem (at least 10 characters)",
  });
export type AllClearSubmitInput = z.infer<typeof allClearSubmitInput>;

export const allClearDecisionInput = z
  .object({ decision: z.enum(["verify", "reject"]), reason: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => v.decision === "verify" || (v.reason && v.reason.length >= 5), { path: ["reason"], message: "A reason is required to reject" });
export type AllClearDecisionInput = z.infer<typeof allClearDecisionInput>;

/** Admin/Ops move the deadline later, with a reason the vendor sees. */
export const allClearDeadlineInput = z
  .object({ dueDate: isoDate, reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500) })
  .strict();
export type AllClearDeadlineInput = z.infer<typeof allClearDeadlineInput>;

export const allClearListQuery = z.object({ status: z.enum(ALL_CLEAR_STATUSES).optional(), campaignId: z.string().trim().max(30).optional() });

export type AllClearView = {
  allClearId: string;
  campaignId: string;
  bookingId: string;
  workOrderId: string;
  inventoryId: string;
  inventoryTitle: string | null;
  installationSubmissionId: string;
  responsibleVendorId: string | null;
  windowDays: number;
  /** Day the installation proof was uploaded (day 0 of the window); null for tasks made before D-07. */
  installedOn: string | null;
  dueDate: string;
  /** Every extension and override, oldest first. `by` is shown to staff only. */
  deadlineChanges: { at: string; by: string | null; kind: AllClearDeadlineKind; fromDue: string; toDue: string; reason: string }[];
  status: AllClearStatus;
  wasLate: boolean;
  remindersSent: number;
  escalatedAt: string | null;
  issueId: string | null;
  latest: {
    submittedAt: string;
    submittedBy: string;
    submittedByVendorId: string | null;
    basis: "responsible_vendor" | "admin_on_behalf";
    onBehalfReason: string | null;
    declarantName: string;
    checks: Record<AllClearCheck, boolean>;
    remarks: string | null;
    late: boolean;
    gpsSource: "device" | "none";
    lat: number | null;
    lng: number | null;
    distanceM: number | null;
    flags: { code: string; detail: string | null }[];
    photos: { fileId: string; mime: string; url?: string }[];
  } | null;
  submissions: number;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
};
