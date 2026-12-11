import { z } from "zod";

/**
 * F-2 — Campaign Completion & Digital Proof Report (Blueprint §18, Appendix K). Each generation is a new immutable
 * version (PRR-2026-000001) holding a snapshot of real records; a report made before Admin final verification is
 * stamped INCOMPLETE. The client accepts or asks for a revision on the latest complete version, once.
 */
export const PROOF_REPORT_COMPLETENESS = ["COMPLETE", "INCOMPLETE"] as const;
export type ProofReportCompleteness = (typeof PROOF_REPORT_COMPLETENESS)[number];

export const CLIENT_ACCEPTANCE_DECISIONS = ["accepted", "revision_requested"] as const;
export type ClientAcceptanceDecision = (typeof CLIENT_ACCEPTANCE_DECISIONS)[number];

export const proofReportAcceptanceInput = z
  .object({ decision: z.enum(CLIENT_ACCEPTANCE_DECISIONS), remarks: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => v.decision === "accepted" || (v.remarks && v.remarks.length >= 10), { path: ["remarks"], message: "Say what should change (at least 10 characters)" });
export type ProofReportAcceptanceInput = z.infer<typeof proofReportAcceptanceInput>;

export type ProofReportSite = {
  inventoryId: string;
  title: string;
  city: string;
  category: string;
  from: string;
  to: string;
  creative: { version: number; approvedAt: string | null } | null;
  printing: { serviceWorkOrderId?: string; qc: string; qcAt: string | null; acceptedQty?: number | null; rejectedQty?: number | null; dispatchedAt: string | null; carrier: string | null; dispatchedQty?: number | null; deliveredAt?: string | null; receivedBy?: string | null; damage?: string | null }[];
  layer1: { status: string; submissionId: string | null; installer: string | null; uploadedAt: string | null; gps: string | null; beforePhotos: number; afterPhotos: number; proofIds: string[] };
  layer2: { status: string; allClearId: string | null; declarant: string | null; submittedAt: string | null; verifiedAt: string | null; late: boolean };
  layer3: { status: string; inspectionId: string | null; outcome: string | null; inspectedAt: string | null };
};

export type ProofReportSnapshot = {
  reportId: string;
  version: number;
  completeness: ProofReportCompleteness;
  campaignId: string;
  bookingId: string;
  client: string | null;
  start: string;
  end: string;
  budget: number;
  generatedBy: string;
  generatedAt: string;
  sites: ProofReportSite[];
  exceptions: { issueId: string; category: string; status: string; text: string; resolvedAt: string | null; correctiveWorkOrderIds: string[] }[];
  adminVerification: { status: string; at: string | null; override: boolean };
  finance: { invoiceId: string | null; invoiced: number; received: number };
  blockers: string[];
};

export type ProofReportView = {
  reportId: string;
  version: number;
  campaignId: string;
  completeness: ProofReportCompleteness;
  generatedAt: string;
  sha256: string;
  latest: boolean;
  acceptance: { decision: ClientAcceptanceDecision; by: string; at: string; remarks: string | null } | null;
};
