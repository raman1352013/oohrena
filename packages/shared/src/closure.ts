import { z } from "zod";

/**
 * Campaign closure (Master Blueprint D-10): all required layers verified (Admin final verification), no open
 * mandatory exception, finance reconciled, a COMPLETE report issued, and client acceptance or the window elapsed.
 */
export const CLOSURE_CHECKS = ["final_verification", "no_open_mandatory", "booking_completed", "finance_reconciled", "report_issued", "client_acceptance"] as const;
export type ClosureCheck = (typeof CLOSURE_CHECKS)[number];

export const CLOSURE_CHECK_LABEL: Record<ClosureCheck, string> = {
  final_verification: "Admin final verification",
  no_open_mandatory: "No open mandatory exception",
  booking_completed: "Booking period completed",
  finance_reconciled: "Finance reconciled",
  report_issued: "Complete proof report issued",
  client_acceptance: "Client accepted (or window elapsed)",
};

export const campaignCloseInput = z
  .object({ note: z.string().trim().max(1000).optional(), override: z.boolean().default(false), overrideReason: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => !v.override || (v.overrideReason && v.overrideReason.length >= 5), { path: ["overrideReason"], message: "An override needs a reason (at least 5 characters)" });
export type CampaignCloseInput = z.infer<typeof campaignCloseInput>;

export type CampaignClosureView = {
  campaignId: string;
  status: string;
  checks: { key: ClosureCheck; label: string; ok: boolean; detail: string }[];
  ready: boolean;
  closed: { by: string; at: string; note: string | null; overrideReason: string | null } | null;
};
