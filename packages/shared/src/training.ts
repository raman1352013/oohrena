import { z } from "zod";

/**
 * P3B-6 training records (Mandate 5.2 and 5.5, gate G7 "agreement, activation, support and training records work").
 * Admin / Operations keep the list of topics; staff record who was trained on what, when and how, for a vendor's team
 * or for an employee. A record is never deleted: a session that didn't happen is marked missed or cancelled with a reason.
 */
export const TRAINING_AUDIENCES = ["vendor", "staff"] as const;
export type TrainingAudience = (typeof TRAINING_AUDIENCES)[number];
export const TRAINING_AUDIENCE_LABEL: Record<TrainingAudience, string> = { vendor: "Vendors", staff: "Employees" };

export const TRAINING_MODES = ["in_person", "phone", "video", "app"] as const;
export type TrainingMode = (typeof TRAINING_MODES)[number];
export const TRAINING_MODE_LABEL: Record<TrainingMode, string> = { in_person: "In person", phone: "On the phone", video: "Video call", app: "In the app" };

export const TRAINING_STATUSES = ["scheduled", "completed", "missed", "cancelled"] as const;
export type TrainingStatus = (typeof TRAINING_STATUSES)[number];
export const TRAINING_STATUS_LABEL: Record<TrainingStatus, string> = { scheduled: "Scheduled", completed: "Completed", missed: "Missed", cancelled: "Cancelled" };

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const name = (max: number, message: string) => z.string({ error: message }).trim().min(2, message).max(max).regex(/^[^<>]*$/, "Remove < and >");
const reason = z.string().trim().min(3, "Give a reason").max(500);

export const trainingTopicInput = z
  .object({ name: name(120, "Name the topic"), audience: z.enum(TRAINING_AUDIENCES, { error: "Choose who it is for" }), description: z.string().trim().max(2000).default("") })
  .strict();
export type TrainingTopicInput = z.infer<typeof trainingTopicInput>;
export const trainingTopicUpdateInput = z
  .object({ name: name(120, "Name the topic").optional(), description: z.string().trim().max(2000).optional(), active: z.boolean().optional(), reason })
  .strict();
export type TrainingTopicUpdateInput = z.infer<typeof trainingTopicUpdateInput>;

export const trainingRecordInput = z
  .object({
    topicId: z.string().trim().regex(/^TRT-\d{6}$/, "Choose a topic"),
    /** Vendor training: the vendor (VND-) and the names of the people trained. */
    vendorId: z.string().trim().toUpperCase().regex(/^VND-\d{6}$/, "Choose a vendor").nullable().default(null),
    attendees: z.array(name(120, "Enter the person's name")).max(30).default([]),
    /** Employee training: the person's login (USR-). */
    participantId: z.string().trim().regex(/^USR-\d{6}$/, "Choose a person").nullable().default(null),
    day,
    mode: z.enum(TRAINING_MODES, { error: "Choose how it was given" }),
    /** Record a session already given, or one planned for a later day. */
    status: z.enum(["scheduled", "completed"]).default("completed"),
    notes: z.string().trim().max(2000).default(""),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!!v.vendorId === !!v.participantId) ctx.addIssue({ code: "custom", path: ["vendorId"], message: "Choose a vendor or an employee" });
    if (v.vendorId && !v.attendees.length) ctx.addIssue({ code: "custom", path: ["attendees"], message: "Enter who was trained" });
  });
export type TrainingRecordInput = z.infer<typeof trainingRecordInput>;

export const trainingOutcomeInput = z
  .object({ status: z.enum(["completed", "missed", "cancelled"]), note: z.string().trim().max(500).optional() })
  .strict()
  .superRefine((v, ctx) => {
    if (v.status !== "completed" && (v.note ?? "").length < 3) ctx.addIssue({ code: "custom", path: ["note"], message: "Give a reason" });
  });
export type TrainingOutcomeInput = z.infer<typeof trainingOutcomeInput>;

export const TRAINING_FILE_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const MAX_TRAINING_FILES = 5;

export type TrainingTopic = { topicId: string; name: string; audience: TrainingAudience; description: string; active: boolean; sessions: number };
export type TrainingRecord = {
  recordId: string;
  topicId: string;
  topic: string;
  audience: TrainingAudience;
  vendorId: string | null;
  vendorName: string | null;
  attendees: string[];
  participantId: string | null;
  participantName: string | null;
  day: string;
  mode: TrainingMode;
  status: TrainingStatus;
  notes: string;
  trainerName: string | null;
  cityId: string | null;
  city: string | null;
  files: { fileId: string; name: string; mime: string }[];
  history: { at: string; byName: string | null; what: string; note: string | null }[];
  /** The signed-in person may record the outcome / add files. */
  canUpdate: boolean;
};
