import { z } from "zod";
import { daysInclusive, isoDate, toDay } from "./availability";

/**
 * VBCC Basic plan (Subscription Architecture §4.1, Stage 8): the vendor's own external booking records.
 * A vendor who sells a site outside OOHRENA records it here; the dates are blocked on the marketplace
 * for the same days (acceptance test T27) inside the same transaction that prevents double booking.
 */
export const EXTERNAL_BOOKING_STATUSES = ["active", "cancelled"] as const;
export type ExternalBookingStatus = (typeof EXTERNAL_BOOKING_STATUSES)[number];

/** Shown stage, derived from the dates of an active record (never stored, so it can't go stale). */
export const EXTERNAL_BOOKING_STAGES = ["upcoming", "running", "completed", "cancelled"] as const;
export type ExternalBookingStage = (typeof EXTERNAL_BOOKING_STAGES)[number];
export const EXTERNAL_BOOKING_STAGE_LABEL: Record<ExternalBookingStage, string> = {
  upcoming: "Booked",
  running: "Campaign running",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function externalBookingStage(status: ExternalBookingStatus, from: string, to: string, today: string): ExternalBookingStage {
  if (status === "cancelled") return "cancelled";
  if (toDay(today) < toDay(from)) return "upcoming";
  if (toDay(today) > toDay(to)) return "completed";
  return "running";
}

/** A vendor's own date block: maintenance or simply not available (Stage 8 availability statuses). */
export const BLOCK_TYPES = ["maintenance", "not_available"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export const BLOCK_TYPE_LABEL: Record<BlockType | "external_booking", string> = {
  maintenance: "Maintenance",
  not_available: "Not available",
  external_booking: "External booking",
};

/** Records may start up to a year back so a vendor can bring past sales across from a spreadsheet. */
export const EXTERNAL_BOOKING_MAX_PAST_DAYS = 366;

const dates = (v: { from: string; to: string }, ctx: z.RefinementCtx) => {
  if (toDay(v.to) < toDay(v.from)) ctx.addIssue({ code: "custom", path: ["to"], message: "End date must be on or after the start date" });
  else if (daysInclusive(v.from, v.to) > 366) ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a range of one year or less" });
};

const details = {
  clientName: z.string().trim().min(2, "Enter the client name").max(120).regex(/^[^<>]*$/, "Remove < and > from the name"),
  campaignName: z.string().trim().max(120).optional(),
  /** Total booking value agreed with the client (₹). Private to the vendor. */
  amount: z.coerce.number().min(0).max(1_000_000_000).optional(),
  notes: z.string().trim().max(1000).optional(),
};

export const externalBookingCreateInput = z
  .object({
    inventoryId: z.string().trim().min(1).max(30),
    from: isoDate,
    to: isoDate,
    /** Units taken (faces / slots / vehicles). Defaults to the whole listing. */
    qty: z.coerce.number().int().min(1).max(10000).optional(),
    ...details,
  })
  .strict()
  .superRefine(dates);
export type ExternalBookingCreateInput = z.infer<typeof externalBookingCreateInput>;

/** Edit: dates and units are re-checked against the calendar; a reason is kept in the history. */
export const externalBookingUpdateInput = z
  .object({
    from: isoDate,
    to: isoDate,
    qty: z.coerce.number().int().min(1).max(10000).optional(),
    ...details,
    reason: z.string().trim().min(3, "Give a reason").max(500),
  })
  .strict()
  .superRefine(dates);
export type ExternalBookingUpdateInput = z.infer<typeof externalBookingUpdateInput>;

export const externalBookingCancelInput = z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }).strict();

export const externalBookingListQuery = z.object({
  inventoryId: z.string().trim().max(30).optional(),
  status: z.enum(EXTERNAL_BOOKING_STATUSES).optional(),
  format: z.enum(["json", "csv"]).default("json"),
});

export type ExternalBookingItem = {
  externalBookingId: string;
  inventoryId: string;
  listingTitle: string;
  city: string;
  clientName: string;
  campaignName: string | null;
  from: string;
  to: string;
  qty: number;
  amount: number | null;
  notes: string | null;
  status: ExternalBookingStatus;
  stage: ExternalBookingStage;
  cancelReason: string | null;
  history: { at: string; by: string; action: string; from?: string | null; to?: string | null; reason?: string | null }[];
  createdAt: string;
};
