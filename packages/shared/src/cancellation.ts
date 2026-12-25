import { z } from "zod";
import { cancellationFor } from "./quote";

/**
 * D16 (owner, 24 Dec 2026): a booking's cancellation fee follows six lifecycle stages. Each stage's % sits in the setting
 * `cancellation.stage_fee_pct` and stays "pending CA" (null) until the CA signs; while any stage has no %, the
 * days-before-start schedule (`CANCELLATION_RULES`) stays in use.
 */
export const CANCELLATION_STAGES = ["quote_approved", "advance_paid", "creative_approved", "printing_started", "installed", "campaign_live"] as const;
export type CancellationStage = (typeof CANCELLATION_STAGES)[number];

export const CANCELLATION_STAGE_LABEL: Record<CancellationStage, string> = {
  quote_approved: "Quote approved",
  advance_paid: "Advance paid",
  creative_approved: "Creative approved",
  printing_started: "Printing started",
  installed: "Installed",
  campaign_live: "Campaign live",
};

/** % of the booking total per stage; null = pending CA. */
export type CancellationStageFees = Record<CancellationStage, number | null>;

const stagePct = z.union([z.null(), z.number().int("Whole numbers only").min(0, "0 to 100").max(100, "0 to 100")]);
/** The value of `cancellation.stage_fee_pct`: every stage, each a whole % from 0 to 100 or null (pending CA). */
export const cancellationStageFeesInput = z
  .object(Object.fromEntries(CANCELLATION_STAGES.map((s) => [s, stagePct])) as Record<CancellationStage, typeof stagePct>)
  .strict();

/** Stage fees are used only once the CA has signed and every stage has a %. */
export function stageFeesReady(fees: Partial<Record<string, number | null>> | null | undefined): fees is Record<CancellationStage, number> {
  return !!fees && CANCELLATION_STAGES.every((s) => typeof fees[s] === "number");
}

/** The furthest stage the booking has reached; a booking always starts from an approved quote. */
export function cancellationStageOf(reached: Partial<Record<CancellationStage, boolean>>): CancellationStage {
  let stage: CancellationStage = "quote_approved";
  for (const s of CANCELLATION_STAGES) if (reached[s]) stage = s;
  return stage;
}

export type CancellationBasis = "days" | "stage";

/** The fee for cancelling today: by stage once every stage % is set, by days before start until then. */
export function cancellationQuote(total: number, startDate: string, cancelDate: string, stage: CancellationStage, fees: Partial<Record<string, number | null>> | null | undefined) {
  const byDays = cancellationFor(total, startDate, cancelDate);
  const stageLabel = CANCELLATION_STAGE_LABEL[stage];
  if (!stageFeesReady(fees)) return { ...byDays, stage, stageLabel, basis: "days" as CancellationBasis };
  const feePct = fees[stage];
  const fee = Math.round((total * feePct) / 100);
  return { daysBefore: byDays.daysBefore, feePct, rule: `Stage "${stageLabel}": ${feePct}% fee`, fee, refundable: total - fee, stage, stageLabel, basis: "stage" as CancellationBasis };
}
export type CancellationQuote = ReturnType<typeof cancellationQuote>;

/** What goes back to the client: their verified payments less the fee. Someone who paid only the advance still pays the fee. */
export const refundDue = (c: { fee: number; refundable: number }, received: number) => Math.max(0, Math.min(c.refundable, received - c.fee));

/** What `GET /bookings/:id/cancellation` returns: today's fee and refund, and every stage with its % and whether it was reached. */
export type CancellationPreview = CancellationQuote & {
  bookingId: string;
  total: number;
  /** Verified client payments so far. */
  received: number;
  /** `refundDue` for them. */
  refund: number;
  stages: { stage: CancellationStage; label: string; pct: number | null; reached: boolean }[];
};
