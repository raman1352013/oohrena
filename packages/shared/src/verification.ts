import { z } from "zod";
import { isoDate } from "./availability";
import type { AllClearStatus } from "./all-clear";
import type { MonitoringStatus } from "./monitoring";
import { isBookingDone } from "./quote";
import { SWO_TYPES } from "./service-work-order";

/**
 * F-1 — exceptions + corrective action (Blueprint §16) and Admin final verification (§15.4).
 * Exceptions are the existing Issue records (ISS-), triaged by Admin/Ops; corrective work is a P-6 service
 * work order linked to the exception. Original evidence is never edited: corrective work only adds records.
 */
export const COST_PARTIES = ["undecided", "partner", "owner", "oohrena"] as const;
export type CostParty = (typeof COST_PARTIES)[number];

/** Admin/Ops triage: the site, whether it blocks final verification, and what the client may see. */
export const issueTriageInput = z
  .object({
    inventoryId: z.string().trim().min(1).max(30).nullable().optional(),
    mandatory: z.boolean(),
    clientVisible: z.boolean().default(false),
    clientNote: z.string().trim().max(500).optional(),
    costResponsibility: z.enum(COST_PARTIES).default("undecided"),
    reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500),
  })
  .strict()
  .refine((v) => !v.clientVisible || (v.clientNote && v.clientNote.length >= 10), { path: ["clientNote"], message: "Write what the client sees (at least 10 characters)" });
export type IssueTriageInput = z.infer<typeof issueTriageInput>;

/** Corrective work types: anything that redoes or repairs work on site. */
export const CORRECTIVE_TYPES = SWO_TYPES.filter((t) => t !== "monitoring");
export const correctiveInput = z
  .object({
    type: z.enum(SWO_TYPES).refine((t) => t !== "monitoring", "Monitoring isn't corrective work"),
    vendorId: z.string().trim().min(1).max(30),
    inventoryIds: z.array(z.string().trim().min(1).max(30)).min(1).max(200).optional(),
    instructions: z.string().trim().min(5, "Say what must be corrected").max(3000),
    dueDate: isoDate.optional(),
  })
  .strict();
export type CorrectiveInput = z.infer<typeof correctiveInput>;

/** D-08: Layer 3 is required when contracted or by policy; set per campaign with a reason. */
export const verificationConfigInput = z
  .object({ layer3Required: z.boolean(), reason: z.string().trim().min(5, "Give a reason").max(500) })
  .strict();

export const finalVerificationInput = z
  .object({ note: z.string().trim().max(1000).optional(), override: z.boolean().default(false), overrideReason: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => !v.override || (v.overrideReason && v.overrideReason.length >= 5), { path: ["overrideReason"], message: "An override needs a reason (at least 5 characters)" });
export type FinalVerificationInput = z.infer<typeof finalVerificationInput>;

export const FINAL_VERIFICATION_STATUSES = ["pending", "verified", "verified_with_override"] as const;
export type FinalVerificationStatus = (typeof FINAL_VERIFICATION_STATUSES)[number];
export const FINAL_VERIFICATION_LABEL: Record<FinalVerificationStatus, string> = {
  pending: "Not verified",
  verified: "Verified",
  verified_with_override: "Verified with override",
};

/**
 * Client campaign tracker (Inquiry · Quotation · Booking · Execution · Report): index of the current stage.
 * A booking exists, so the first three are done. 5 = everything done (final verification + a COMPLETE proof report).
 */
export function campaignProgressStep(p: { bookingStatus: string; finalVerified: boolean; reportComplete: boolean }): number {
  if (p.finalVerified && p.reportComplete) return 5;
  if (p.finalVerified || isBookingDone(p.bookingStatus)) return 4;
  return 3;
}

export type Layer1State ="missing" | "scheduled" | "under_review" | "correction_required" | "approved" | "cancelled";

export type SiteVerification = {
  inventoryId: string;
  title: string | null;
  layer1: Layer1State;
  layer2: AllClearStatus | "not_started";
  layer3: MonitoringStatus | "not_started" | "not_required";
  openMandatoryIssues: string[];
  blockers: string[];
};

export type CampaignVerification = {
  campaignId: string;
  bookingId: string;
  layer3Required: boolean;
  final: { status: FinalVerificationStatus; by: string | null; at: string | null; note: string | null; overrideReason: string | null };
  sites: SiteVerification[];
  /** Customer-safe exceptions only for the client audience. */
  exceptions: { issueId: string; inventoryId: string | null; category: string; status: string; mandatory: boolean; text: string }[];
  ready: boolean;
  blockers: string[];
};
