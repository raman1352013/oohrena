import { z } from "zod";

/**
 * Module 10 (Scope Clarification v1.0): every campaign keeps one Campaign ID from the inquiry on and passes these
 * stages in this order. A stage is recorded from the real record behind it (assignment, quote, work order, proof…),
 * with the person and the time of that record; nobody types a stage, and none can be skipped.
 */
export const CAMPAIGN_STAGES = ["inquiry", "planning", "quotation", "approval", "work_order", "printing", "installation", "verification", "completion"] as const;
export type CampaignStage = (typeof CAMPAIGN_STAGES)[number];
export const CAMPAIGN_STAGE_LABEL: Record<CampaignStage, string> = {
  inquiry: "Inquiry",
  planning: "Planning",
  quotation: "Quotation",
  approval: "Approval",
  work_order: "Work Order",
  printing: "Printing",
  installation: "Installation",
  verification: "Verification",
  completion: "Completion",
};
/** The stage after this one; null at the end. */
export const nextCampaignStage = (s: CampaignStage): CampaignStage | null => CAMPAIGN_STAGES[CAMPAIGN_STAGES.indexOf(s) + 1] ?? null;

export const CAMPAIGN_OUTCOMES = ["open", "completed", "lost", "cancelled"] as const;
export type CampaignOutcome = (typeof CAMPAIGN_OUTCOMES)[number];
export const CAMPAIGN_OUTCOME_LABEL: Record<CampaignOutcome, string> = { open: "Open", completed: "Completed", lost: "Lost", cancelled: "Cancelled" };

/** A stage that was reached: when, by whom, and the record that shows it. */
export type StageFact = { at: Date; by: string | null; ref: string | null; note?: string | null };
/** The stages to add after `reached`, in order, stopping at the first one that hasn't happened yet. */
export function stagesToAdd<T>(reached: readonly CampaignStage[], facts: Partial<Record<CampaignStage, T>>): { stage: CampaignStage; fact: T }[] {
  const out: { stage: CampaignStage; fact: T }[] = [];
  for (const stage of CAMPAIGN_STAGES.slice(reached.length)) {
    const fact = facts[stage];
    if (!fact) break;
    out.push({ stage, fact });
  }
  return out;
}

export const campaignPlanInput = z.object({ text: z.string({ error: "Write the plan" }).trim().min(3, "Write the plan").max(4000, "Use 4000 characters or fewer") }).strict();
export type CampaignPlanInput = z.infer<typeof campaignPlanInput>;
/** Printing on the quotation, done without a printing work order in the system. */
export const campaignPrintingInput = z.object({ note: z.string({ error: "Say who printed it" }).trim().min(3, "Say who printed it").max(500, "Use 500 characters or fewer") }).strict();
export type CampaignPrintingInput = z.infer<typeof campaignPrintingInput>;

export type CampaignStageStep = {
  stage: CampaignStage;
  /** null = not reached yet. */
  at: string | null;
  note: string | null;
  ref: string | null;
  /** Staff only. */
  by?: string | null | undefined;
  byName?: string | null | undefined;
};
export type CampaignStageRow = {
  campaignId: string;
  leadId: string;
  client: string | null;
  city: string | null;
  from: string;
  to: string;
  stage: CampaignStage;
  nextStage: CampaignStage | null;
  /** When the current stage was reached. */
  since: string;
  outcome: CampaignOutcome;
};
export type CampaignStageList = { items: CampaignStageRow[]; total: number; page: number; pageSize: number; counts: Record<CampaignStage, number> };
/** The campaign record: client, media with their rate version, partners, and the stage history. */
export type CampaignStagesView = CampaignStageRow & {
  steps: CampaignStageStep[];
  plan: { text: string; at: string; byName: string | null } | null;
  quoteId: string | null;
  bookingId: string | null;
  media: { inventoryId: string; title: string; city: string; mediaRateVersion: number | null }[];
  partners: { type: string; name: string; workOrderId: string; status: string }[];
  /** Printing is on the quotation but no printing work order exists: someone has to say who printed. */
  printingToRecord: boolean;
};
