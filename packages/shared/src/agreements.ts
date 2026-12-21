import { z } from "zod";
import { isoDate, todayIST } from "./availability";

/**
 * Vendor agreements (Scope Clarification Module 06, Mandate UAT-AG-01…03) and vendor activation (UAT-AV-01/02, VO-03).
 * The text is the company's own: a template version is written by one Admin and approved by another. An agreement keeps a
 * copy of the approved text it was made from, so a later template never changes what a vendor accepted.
 */
const reason = z.string({ error: "Give a reason" }).trim().min(3, "Give a reason").max(500, "Use 500 characters or fewer");

export const AGREEMENT_TEMPLATE_STATUSES = ["draft", "approved", "rejected", "replaced"] as const;
export type AgreementTemplateStatus = (typeof AGREEMENT_TEMPLATE_STATUSES)[number];
export const AGREEMENT_TEMPLATE_STATUS_LABEL: Record<AgreementTemplateStatus, string> = { draft: "Waiting for approval", approved: "Approved", rejected: "Rejected", replaced: "Earlier version" };

export const agreementTemplateInput = z
  .object({
    name: z.string({ error: "Enter a name" }).trim().min(3, "Enter a name").max(120, "Use 120 characters or fewer"),
    body: z
      .string({ error: "Enter the agreement text" })
      .trim()
      .min(100, "Enter the full agreement text")
      .max(60_000, "Use 60,000 characters or fewer")
      // The printed copy uses a Latin font.
      .refine((s) => !/[^\u0000-\u00FF\u2010-\u2026\u20B9]/.test(s), "Use English letters; other scripts can't be printed in the PDF yet"),
  })
  .strict();
export type AgreementTemplateInput = z.infer<typeof agreementTemplateInput>;
export const agreementTemplateDecisionInput = z
  .object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => v.decision === "approve" || reason.safeParse(v.reason).success, { path: ["reason"], message: "Give a reason" });
export type AgreementTemplateDecisionInput = z.infer<typeof agreementTemplateDecisionInput>;

export const agreementIssueInput = z
  .object({ vendorId: z.string().trim().min(1, "Choose a vendor").max(40), templateId: z.string().trim().min(1, "Choose a template").max(40), effectiveFrom: isoDate, expiresOn: isoDate })
  .strict()
  .superRefine((v, ctx) => {
    if (v.effectiveFrom < todayIST()) ctx.addIssue({ code: "custom", path: ["effectiveFrom"], message: "Start from today or later" });
    if (v.expiresOn <= v.effectiveFrom) ctx.addIssue({ code: "custom", path: ["expiresOn"], message: "The end date must be after the start date" });
  });
export type AgreementIssueInput = z.infer<typeof agreementIssueInput>;
export const agreementAcceptInput = z
  .object({ acceptedName: z.string({ error: "Enter your full name" }).trim().min(3, "Enter your full name").max(120), agree: z.literal(true, { error: "Tick to accept the agreement" }) })
  .strict();
export type AgreementAcceptInput = z.infer<typeof agreementAcceptInput>;
export const agreementEndInput = z.object({ reason }).strict();

/** In the record. Dates turn an accepted agreement into starts later, active, expired or replaced. */
export const AGREEMENT_STATUSES = ["issued", "accepted", "terminated"] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];
export const AGREEMENT_STATES = ["issued", "accepted", "active", "expired", "replaced", "terminated"] as const;
export type AgreementState = (typeof AGREEMENT_STATES)[number];
export const AGREEMENT_STATE_LABEL: Record<AgreementState, string> = {
  issued: "Waiting for the vendor", accepted: "Accepted, starts later", active: "Active", expired: "Expired", replaced: "Replaced", terminated: "Terminated",
};

type Dated = { agreementId: string; status: AgreementStatus; effectiveFrom: string; expiresOn: string; acceptedAt: string | null };
/** The agreement in force on a day: of the accepted ones that have started, the one accepted last. */
export function agreementOn<T extends Dated>(all: readonly T[], day: string): T | null {
  const started = all.filter((a) => a.status === "accepted" && a.effectiveFrom <= day).sort((a, b) => (b.acceptedAt ?? "").localeCompare(a.acceptedAt ?? ""))[0];
  return started && started.expiresOn >= day ? started : null;
}
export function agreementState(all: readonly Dated[], a: Dated, day: string): AgreementState {
  if (a.status !== "accepted") return a.status;
  if (a.effectiveFrom > day) return "accepted";
  if (all.some((x) => x.agreementId !== a.agreementId && x.status === "accepted" && x.effectiveFrom <= day && (x.acceptedAt ?? "") > (a.acceptedAt ?? ""))) return "replaced";
  return a.expiresOn < day ? "expired" : "active";
}

export type AgreementTemplate = {
  templateId: string;
  name: string;
  version: number;
  status: AgreementTemplateStatus;
  body: string;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  reason: string | null;
};
export type AgreementItem = Dated & {
  vendorId: string;
  vendorName: string;
  templateName: string;
  templateVersion: number;
  state: AgreementState;
  issuedAt: string;
  acceptedName: string | null;
  endedAt: string | null;
  endReason: string | null;
  /** Staff only. */
  issuedByName?: string | null | undefined;
  /** In the detail only. */
  body?: string | undefined;
  /** In the detail only: media rates approved while this agreement was in force (acceptance item 7). */
  rates?: AgreementRate[] | undefined;
};
export type AgreementRate = {
  inventoryId: string;
  title: string;
  version: number;
  unit: string;
  vendorRate: number;
  negotiated: number | null;
  validFrom: string;
  validUntil: string;
  /** This version is the rate in use today. */
  inUse: boolean;
  /** Staff only. */
  clientRate?: number | null | undefined;
};

/* ---------- Activation: Registered, Verified and Active are separate ---------- */
export const VENDOR_STAGES = ["registered", "verified", "active"] as const;
export type VendorStage = (typeof VENDOR_STAGES)[number];
export const VENDOR_STAGE_LABEL: Record<VendorStage, string> = { registered: "Registered", verified: "Verified", active: "Active Media Partner" };
export const VENDOR_ACTIVATION_CHECKS = ["kyc", "agreement", "site"] as const;
export type VendorActivationCheck = (typeof VENDOR_ACTIVATION_CHECKS)[number];
export const VENDOR_ACTIVATION_CHECK_LABEL: Record<VendorActivationCheck, string> = { kyc: "KYC approved", agreement: "Agreement in force", site: "At least one verified site" };
export const vendorActivationInput = z
  .object({ action: z.enum(["activate", "deactivate"]), reason: z.string().trim().max(500).optional() })
  .strict()
  .refine((v) => v.action === "activate" || reason.safeParse(v.reason).success, { path: ["reason"], message: "Give a reason" });
export type VendorActivationInput = z.infer<typeof vendorActivationInput>;
export type VendorActivationView = {
  vendorId: string;
  stage: VendorStage;
  /** Activated, but a check no longer holds (for example the agreement ended): not active until it does again. */
  lapsed: boolean;
  checks: { key: VendorActivationCheck; ok: boolean; detail: string }[];
  ready: boolean;
  history: { action: "activate" | "deactivate"; at: string; reason: string | null; byName?: string | null | undefined }[];
};
