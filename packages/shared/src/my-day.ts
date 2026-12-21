import type { DailyFigures, TaskItem } from "./tasks";

/**
 * P3B-5 "My Dashboard" for field and operational staff (Mandate EMP-001): one person's own work for today,
 * read from their records. Nothing here is typed in, and nothing of anybody else's is shown.
 */
export type MyDayVisit = {
  appointmentId: string;
  salesLeadId: string;
  businessName: string;
  at: string;
  place: string;
  purpose: string;
  status: string;
  /** The visit report is in (outcome, notes, location). */
  visited: boolean;
};
export type MyDayFollowUp = { salesLeadId: string; businessName: string; followUpId: string; dueAt: string; note: string };
export type MyDay = {
  /** Today in India, YYYY-MM-DD. */
  day: string;
  tasks: {
    /** Still to do, due later today. */
    dueToday: TaskItem[];
    /** Due before now and not done. */
    overdue: TaskItem[];
    blocked: number;
    toReview: number;
    open: number;
  };
  /** Appointments and field visits planned for today, in time order. */
  visits: MyDayVisit[];
  followUps: { late: MyDayFollowUp[]; today: MyDayFollowUp[] };
  leads: { open: number; byStage: { stage: string; n: number }[] };
  /** This person's site surveys still being worked on, returned for correction, or waiting for a decision. */
  surveys: { draft: number; returned: number; submitted: number };
  dailyReport: { sent: boolean; at: string | null };
  tickets: { mine: number; pastSla: number };
  /** Counted from records, the same figures the daily report carries. */
  figures: DailyFigures;
};
