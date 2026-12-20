import { z } from "zod";

/**
 * Priority 2 / Module 4 — central tasks (Mandate 5.3, UAT-TA-01…04).
 * Completing a task never changes the record it is about: a site stays unverified until a verifier decides it.
 */
export const TASK_STATUSES = [
  "created", "assigned", "accepted", "in_progress", "pending_information", "submitted", "under_review", "rework_required", "approved", "completed", "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  created: "Created",
  assigned: "Assigned",
  accepted: "Accepted",
  in_progress: "In progress",
  pending_information: "Blocked",
  submitted: "Submitted for review",
  under_review: "Under review",
  rework_required: "Rework required",
  approved: "Approved",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  created: ["assigned", "cancelled"],
  assigned: ["accepted", "created", "cancelled"],
  accepted: ["in_progress", "pending_information", "cancelled"],
  in_progress: ["pending_information", "submitted", "cancelled"],
  pending_information: ["in_progress", "cancelled"],
  submitted: ["under_review", "in_progress", "cancelled"],
  under_review: ["approved", "rework_required", "cancelled"],
  rework_required: ["in_progress", "cancelled"],
  approved: ["completed"],
  completed: [],
  cancelled: [],
};
export const canTaskMove = (from: TaskStatus, to: TaskStatus) => TASK_TRANSITIONS[from].includes(to);

/** The person still has to do something. */
export const TASK_OPEN: readonly TaskStatus[] = ["created", "assigned", "accepted", "in_progress", "pending_information", "rework_required"];
/** Not finished yet, waiting for review included. */
export const TASK_LIVE: readonly TaskStatus[] = [...TASK_OPEN, "submitted", "under_review", "approved"];
/** Overdue is worked out from the due date, never typed in (UAT-TA-03). */
export const isTaskOverdue = (t: { status: string; dueAt: Date | string }, now = Date.now()) =>
  (TASK_OPEN as readonly string[]).includes(t.status) && new Date(t.dueAt).getTime() < now;

export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" };

export const TASK_TYPES = ["general", "vendor_visit", "kyc_collection", "site_survey", "site_check", "client_followup", "installation_check", "document"] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  general: "General",
  vendor_visit: "Vendor visit",
  kyc_collection: "KYC documents",
  site_survey: "Site survey",
  site_check: "Site check",
  client_followup: "Client follow-up",
  installation_check: "Installation check",
  document: "Document",
};

/** Records a task can be about. */
export const TASK_RELATED_PREFIXES = ["VND", "INV", "LD", "SLD", "QT", "BK", "WO", "SWO", "CMP", "ISS", "ALC", "CTY"] as const;
const relatedId = z.string().trim().toUpperCase().regex(new RegExp(`^(?:${TASK_RELATED_PREFIXES.join("|")})-[A-Z0-9-]{4,24}$`), "Enter a record ID, e.g. INV-HRD-000001");
const userId = z.string().trim().regex(/^USR-\d{6}$/, "Choose a person from the list");
const cityId = z.string().trim().regex(/^CTY-\d{6}$/, "Choose a city from the list");
const dueAt = z.string().datetime({ offset: true, message: "Choose a due date" });
const reason = z.string().trim().min(3, "Give a reason").max(500);
const text = (min: number, max: number, message: string) => z.string({ error: message }).trim().min(min, message).max(max).regex(/^[^<>]*$/, "Remove < and >");

export const taskCreateInput = z
  .object({
    title: text(3, 160, "Say what needs to be done"),
    description: z.string().trim().max(2000).default(""),
    type: z.enum(TASK_TYPES).default("general"),
    priority: z.enum(TASK_PRIORITIES).default("normal"),
    /** Empty = created but not given to anyone yet. */
    assigneeId: userId.nullable().default(null),
    /** Who checks the work; never the person doing it. Empty = whoever created the task. */
    reviewerId: userId.nullable().default(null),
    cityId: cityId.nullable().default(null),
    relatedId: relatedId.nullable().default(null),
    dueAt,
    /** The work can't be submitted without a photo or document. */
    evidenceNeeded: z.boolean().default(false),
  })
  .strict();
export type TaskCreateInput = z.infer<typeof taskCreateInput>;

export const taskAssignInput = z.object({ assigneeId: userId, reviewerId: userId.nullable().optional(), reason: z.string().trim().max(500).optional() }).strict();
export type TaskAssignInput = z.infer<typeof taskAssignInput>;
export const taskDueInput = z.object({ dueAt, reason }).strict();
export const taskCommentInput = z.object({ text: text(1, 2000, "Write something first") }).strict();
export const taskEscalateInput = z.object({ reason }).strict();

export const TASK_ACTIONS = ["accept", "decline", "start", "block", "resume", "submit", "withdraw", "review", "approve", "rework", "complete", "cancel"] as const;
export type TaskAction = (typeof TASK_ACTIONS)[number];
export const TASK_ACTION_LABEL: Record<TaskAction, string> = {
  accept: "Accept",
  decline: "Decline",
  start: "Start",
  block: "Blocked",
  resume: "Continue",
  submit: "Submit",
  withdraw: "Take back",
  review: "Start review",
  approve: "Approve",
  rework: "Send back",
  complete: "Complete",
  cancel: "Cancel task",
};
/** Who does it, where it leads, and whether it needs words. */
export const TASK_ACTION_RULES: Record<TaskAction, { by: "assignee" | "reviewer" | "owner"; to: TaskStatus; needsNote: boolean }> = {
  accept: { by: "assignee", to: "accepted", needsNote: false },
  decline: { by: "assignee", to: "created", needsNote: true },
  start: { by: "assignee", to: "in_progress", needsNote: false },
  block: { by: "assignee", to: "pending_information", needsNote: true },
  resume: { by: "assignee", to: "in_progress", needsNote: false },
  submit: { by: "assignee", to: "submitted", needsNote: false },
  withdraw: { by: "assignee", to: "in_progress", needsNote: false },
  review: { by: "reviewer", to: "under_review", needsNote: false },
  approve: { by: "reviewer", to: "approved", needsNote: false },
  rework: { by: "reviewer", to: "rework_required", needsNote: true },
  complete: { by: "owner", to: "completed", needsNote: false },
  cancel: { by: "owner", to: "cancelled", needsNote: true },
};
/** The statuses an action starts from. Approve and send back also work straight from "submitted" (the review step is recorded too). */
export const TASK_ACTION_FROM: Record<TaskAction, readonly TaskStatus[]> = {
  accept: ["assigned"],
  decline: ["assigned"],
  start: ["accepted", "rework_required"],
  block: ["accepted", "in_progress"],
  resume: ["pending_information"],
  submit: ["in_progress"],
  withdraw: ["submitted"],
  review: ["submitted"],
  approve: ["submitted", "under_review"],
  rework: ["submitted", "under_review"],
  complete: ["approved"],
  cancel: ["created", "assigned", "accepted", "in_progress", "pending_information", "submitted", "under_review", "rework_required"],
};
export const taskActionInput = z
  .object({ action: z.enum(TASK_ACTIONS), note: z.string().trim().max(2000).optional(), /** With "approve": close the task too. */ complete: z.boolean().optional() })
  .strict()
  .superRefine((v, ctx) => {
    if (TASK_ACTION_RULES[v.action].needsNote && (v.note ?? "").length < 3) ctx.addIssue({ code: "custom", path: ["note"], message: "Give a reason" });
  });
export type TaskActionInput = z.infer<typeof taskActionInput>;

export const TASK_VIEWS = ["mine", "review", "escalated", "created", "all"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];
export const TASK_VIEW_LABEL: Record<TaskView, string> = { mine: "My tasks", review: "To review", escalated: "Escalated to me", created: "Created by me", all: "Everyone" };
export const taskListQuery = z.object({
  view: z.enum(TASK_VIEWS).default("mine"),
  state: z.enum(["open", "overdue", "blocked", "done", "any"]).default("open"),
  assigneeId: userId.optional(),
  relatedId: relatedId.optional(),
});

/** Location a phone or tablet reports with a photo or visit. The server's clock is the time that counts. */
export const gpsField = z
  .object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), accuracyM: z.coerce.number().min(0).max(100_000) })
  .partial()
  .refine((g) => (g.lat === undefined) === (g.lng === undefined), "Location is incomplete");

export const TASK_FILE_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const MAX_TASK_FILES = 20;

export type TaskEvidence = { fileId: string; name: string; mime: string; note: string | null; lat: number | null; lng: number | null; accuracyM: number | null; by: string; at: string };
export type TaskActivityType = "created" | "assigned" | "status" | "comment" | "evidence" | "due" | "escalated" | "handover";
export type TaskActivityItem = { at: string; by: string | null; byName: string | null; type: TaskActivityType; from: string | null; to: string | null; text: string | null };
export type TaskItem = {
  taskId: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  status: TaskStatus;
  /** Worked out by the server from the due date. */
  overdue: boolean;
  dueAt: string;
  assigneeId: string | null;
  assigneeName: string | null;
  createdBy: string;
  createdByName: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  cityId: string | null;
  city: string | null;
  relatedId: string | null;
  evidenceCount: number;
  blockedReason: string | null;
  escalatedTo: string | null;
  escalatedToName: string | null;
  createdAt: string;
  updatedAt: string;
};
export type TaskDetail = TaskItem & {
  description: string;
  evidenceNeeded: boolean;
  evidence: TaskEvidence[];
  activity: TaskActivityItem[];
  /** The record the task is about, with that record's own status. */
  related: { id: string; label: string; status: string | null; tab: string | null } | null;
  /** What the signed-in person may do now. */
  actions: TaskAction[];
  canEdit: boolean;
  canAddEvidence: boolean;
};
export type TaskList = { items: TaskItem[]; counts: Record<TaskView, number> & { overdue: number } };
export type AssignablePerson = { userId: string; fullName: string; role: string; designation: string | null; cityIds: string[] | null };

/* ---------- Daily report (Mandate EMP-007, CTY-007, UAT-RP-01) ---------- */
export const dailyReportInput = z
  .object({
    summary: text(3, 2000, "Write what you did today"),
    problems: z.string().trim().max(2000).default(""),
    plan: z.string().trim().max(2000).default(""),
  })
  .strict();
export type DailyReportInput = z.infer<typeof dailyReportInput>;
/** Counted from records when the report is sent, so nobody types their own numbers. */
export type DailyFigures = { tasksSubmitted: number; tasksCompleted: number; visits: number; leadsAdded: number; followUpsDone: number; vendorsRegistered: number };
export const DAILY_FIGURE_LABEL: Record<keyof DailyFigures, string> = {
  tasksSubmitted: "Tasks submitted",
  tasksCompleted: "Tasks completed",
  visits: "Visits",
  leadsAdded: "Leads added",
  followUpsDone: "Follow-ups done",
  vendorsRegistered: "Vendors registered",
};
export type DailyReportItem = { reportId: string | null; day: string; userId: string; fullName: string; designation: string | null; cities: string[]; submittedAt: string | null; summary: string | null; problems: string | null; plan: string | null; figures: DailyFigures };
export type MyDailyReport = { day: string; report: DailyReportItem | null; figures: DailyFigures };
