import { z } from "zod";

/**
 * P3B-3 Support and complaints (Mandate 5.11, data model "Support Ticket", UAT-SP-01…03).
 * Vendor tickets, advertiser tickets and employee support in one queue: a ticket goes to a department,
 * can be escalated, is resolved by OOHRENA, confirmed by the person who raised it, and can be reopened with a reason.
 * The history is append-only.
 */
export const TICKET_STATUSES = ["open", "assigned", "escalated", "resolved", "closed", "reopened"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: "Open",
  assigned: "Assigned",
  escalated: "Escalated",
  resolved: "Resolved",
  closed: "Closed",
  reopened: "Reopened",
};
/** Somebody at OOHRENA still has to act. */
export const TICKET_OPEN: readonly TicketStatus[] = ["open", "assigned", "escalated", "reopened"];

/** Who the ticket is from: a vendor, an advertiser (client) or an employee. */
export const TICKET_SOURCES = ["vendor", "client", "staff"] as const;
export type TicketSource = (typeof TICKET_SOURCES)[number];
export const TICKET_SOURCE_LABEL: Record<TicketSource, string> = { vendor: "Vendor", client: "Advertiser", staff: "Employee" };

export const TICKET_CATEGORIES = ["account", "kyc", "listing", "booking", "work_order", "proof", "payment", "technical", "other"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export const TICKET_CATEGORY_LABEL: Record<TicketCategory, string> = {
  account: "Account and sign-in",
  kyc: "KYC and documents",
  listing: "Listing",
  booking: "Booking",
  work_order: "Work order",
  proof: "Proof and All Clear",
  payment: "Payment",
  technical: "Technical problem",
  other: "Other",
};

export const TICKET_PRIORITIES = ["normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export const TICKET_PRIORITY_LABEL: Record<TicketPriority, string> = { normal: "Normal", high: "High", urgent: "Urgent" };

/**
 * What can be done, by whom and from which status.
 *  - staff:  OOHRENA people handling the ticket (support managers, the department, the assignee, whoever it was escalated to)
 *  - raiser: the person or organisation that raised it
 *  - either: both
 */
export const TICKET_ACTIONS = ["escalate", "resolve", "confirm", "reopen", "close"] as const;
export type TicketAction = (typeof TICKET_ACTIONS)[number];
export const TICKET_ACTION_LABEL: Record<TicketAction, string> = {
  escalate: "Escalate",
  resolve: "Resolve",
  confirm: "Confirm it is fixed",
  reopen: "Reopen",
  close: "Close without confirmation",
};
export const TICKET_ACTION_RULES: Record<TicketAction, { by: "staff" | "raiser" | "either"; from: readonly TicketStatus[]; to: TicketStatus; needsNote: boolean }> = {
  escalate: { by: "staff", from: ["assigned", "escalated", "reopened"], to: "escalated", needsNote: true },
  resolve: { by: "staff", from: ["open", "assigned", "escalated", "reopened"], to: "resolved", needsNote: true },
  confirm: { by: "raiser", from: ["resolved"], to: "closed", needsNote: false },
  reopen: { by: "either", from: ["resolved", "closed"], to: "reopened", needsNote: true },
  close: { by: "staff", from: ["resolved"], to: "closed", needsNote: true },
};
/** Assigning (or moving to another department or person) works from these. */
export const TICKET_ASSIGNABLE: readonly TicketStatus[] = ["open", "assigned", "escalated", "reopened"];

/** Records a ticket can be about. */
export const TICKET_RELATED_PREFIXES = ["INV", "LD", "QT", "BK", "WO", "SWO", "CMP", "ISS", "ALC", "PAY", "TXI", "CRN", "AGR", "XBK", "TSK"] as const;
const relatedId = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^(?:${TICKET_RELATED_PREFIXES.join("|")})-[A-Z0-9-]{4,24}$`), "Enter a record ID, e.g. BK-2026-000001");
const userId = z.string().trim().regex(/^USR-\d{6}$/, "Choose a person from the list");
const departmentId = z.string().trim().regex(/^DPT-\d{6}$/, "Choose a department");
const text = (min: number, max: number, message: string) =>
  z.string({ error: message }).trim().min(min, message).max(max).regex(/^[^<>]*$/, "Remove < and >");

export const ticketCreateInput = z
  .object({
    subject: text(5, 160, "Say what the problem is"),
    description: text(10, 4000, "Describe the problem"),
    category: z.enum(TICKET_CATEGORIES, { error: "Choose a category" }),
    priority: z.enum(TICKET_PRIORITIES).default("normal"),
    relatedId: relatedId.nullable().default(null),
    /** Staff only: record a ticket for a vendor (VND-) or advertiser (CLT-) who called or wrote in. */
    forOrgId: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^(?:VND|CLT)-\d{6}$/, "Enter a vendor or client ID")
      .nullable()
      .default(null),
  })
  .strict();
export type TicketCreateInput = z.infer<typeof ticketCreateInput>;

export const ticketAssignInput = z
  .object({ departmentId, assigneeId: userId.nullable().default(null), note: z.string().trim().max(500).optional() })
  .strict();
export type TicketAssignInput = z.infer<typeof ticketAssignInput>;

export const ticketActionInput = z
  .object({ action: z.enum(TICKET_ACTIONS), note: z.string().trim().max(2000).optional() })
  .strict()
  .superRefine((v, ctx) => {
    if (TICKET_ACTION_RULES[v.action].needsNote && (v.note ?? "").length < 3)
      ctx.addIssue({ code: "custom", path: ["note"], message: v.action === "resolve" ? "Write what was done" : "Give a reason" });
  });
export type TicketActionInput = z.infer<typeof ticketActionInput>;

/** Multipart form fields of a message (files travel beside them). `internal` is a staff-only note. */
export const ticketMessageInput = z
  .object({ text: text(1, 4000, "Write something first"), internal: z.enum(["true", "false"]).default("false").transform((v) => v === "true") })
  .strict();

export const TICKET_VIEWS = ["mine", "department", "raised", "all"] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];
export const TICKET_VIEW_LABEL: Record<TicketView, string> = { mine: "Assigned to me", department: "My department", raised: "Raised by me", all: "All tickets" };
export const ticketListQuery = z.object({
  view: z.enum(TICKET_VIEWS).default("all"),
  state: z.enum(["open", "past_sla", "resolved", "closed", "any"]).default("open"),
  departmentId: departmentId.optional(),
  cityId: z.string().trim().regex(/^CTY-\d{6}$/).optional(),
});
export const ticketSlaQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  cityId: z.string().trim().regex(/^CTY-\d{6}$/).optional(),
});

export const TICKET_FILE_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const MAX_TICKET_FILES = 5;

/**
 * SLA, worked out from the settings `support.first_response_h` and `support.resolve_h` (owner decision D39).
 * Response: somebody at OOHRENA takes it up (assigns, answers or resolves). Resolution: counted again from a reopening.
 */
export function ticketDue(t: { createdAt: Date | string; reopenedAt?: Date | string | null }, responseH: number, resolveH: number) {
  const start = new Date(t.reopenedAt ?? t.createdAt).getTime();
  return { responseDueAt: new Date(new Date(t.createdAt).getTime() + responseH * 3600_000), resolveDueAt: new Date(start + resolveH * 3600_000) };
}
/** Past its SLA: still with OOHRENA and either nobody responded in time or it isn't resolved in time. */
export function isTicketPastSla(
  t: { status: string; createdAt: Date | string; firstResponseAt?: Date | string | null; reopenedAt?: Date | string | null },
  responseH: number,
  resolveH: number,
  now = Date.now(),
) {
  if (!(TICKET_OPEN as readonly string[]).includes(t.status)) return false;
  const due = ticketDue(t, responseH, resolveH);
  return (!t.firstResponseAt && due.responseDueAt.getTime() < now) || due.resolveDueAt.getTime() < now;
}

export type TicketFile = { fileId: string; name: string; mime: string };
export type TicketItem = {
  ticketId: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  source: TicketSource;
  /** VND- / CLT- the ticket belongs to; null for an employee's own ticket. */
  orgId: string | null;
  orgName: string | null;
  raisedBy: string;
  raisedByName: string | null;
  departmentId: string | null;
  department: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  /** Staff only. */
  escalatedToName: string | null;
  cityId: string | null;
  city: string | null;
  relatedId: string | null;
  createdAt: string;
  updatedAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  reopenCount: number;
  responseDueAt: string;
  resolveDueAt: string;
  pastSla: boolean;
};
export type TicketHistoryType = "created" | "assigned" | "status" | "escalated" | "message";
export type TicketHistoryItem = {
  at: string;
  by: string | null;
  byName: string | null;
  /** Written by OOHRENA staff (or the system), not by the person who raised the ticket. */
  byStaff: boolean;
  type: TicketHistoryType;
  from: string | null;
  to: string | null;
  text: string | null;
  /** Staff-only note; never sent to the vendor or advertiser. */
  internal: boolean;
  files: TicketFile[];
};
export type TicketDetail = TicketItem & {
  description: string;
  resolution: string | null;
  history: TicketHistoryItem[];
  /** What the signed-in person may do now. */
  actions: TicketAction[];
  canAssign: boolean;
  canMessage: boolean;
  canWriteInternal: boolean;
};
export type TicketList = { items: TicketItem[]; counts: { open: number; pastSla: number; mine: number; department: number } };
export type TicketAssignees = { departments: { departmentId: string; name: string; headName: string | null; people: { userId: string; fullName: string; designation: string }[] }[] };

export type TicketSlaRow = {
  key: string;
  label: string;
  total: number;
  open: number;
  pastSla: number;
  resolved: number;
  /** Resolved (or closed) before the resolution time ran out. */
  resolvedInTime: number;
  reopened: number;
  /** Average hours, null when nothing was answered / resolved yet. */
  avgResponseH: number | null;
  avgResolveH: number | null;
};
export type TicketSlaReport = {
  from: string;
  to: string;
  responseH: number;
  resolveH: number;
  total: TicketSlaRow;
  byDepartment: TicketSlaRow[];
  bySource: TicketSlaRow[];
  byCategory: TicketSlaRow[];
};
