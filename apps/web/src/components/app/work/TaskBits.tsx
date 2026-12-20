import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  TASK_PRIORITY_LABEL,
  TASK_STATUS_LABEL,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
} from "@oohrena/shared";
import { Pill } from "@/components/app/kit";
import { useSession } from "@/lib/auth";
import { fmtDate } from "@/lib/format";

const TONE: Partial<Record<TaskStatus, "saffron" | "verified" | "hold" | "danger" | "navy">> = {
  assigned: "saffron",
  accepted: "navy",
  in_progress: "navy",
  pending_information: "hold",
  submitted: "saffron",
  under_review: "saffron",
  rework_required: "danger",
  approved: "verified",
  completed: "verified",
};
export const TaskStatusPill = ({ status }: { status: TaskStatus }) => (
  <Pill tone={TONE[status] ?? "neutral"}>{TASK_STATUS_LABEL[status]}</Pill>
);

/** Only what stands out: a normal or low priority needs no mark. */
export const PriorityPill = ({ priority }: { priority: TaskPriority }) =>
  priority === "high" || priority === "urgent" ? (
    <Pill tone={priority === "urgent" ? "danger" : "hold"}>{TASK_PRIORITY_LABEL[priority]}</Pill>
  ) : null;

export const DuePill = ({ t }: { t: Pick<TaskItem, "overdue" | "dueAt" | "status"> }) =>
  t.overdue ? (
    <Pill tone="danger">Overdue since {fmtDate(t.dueAt)}</Pill>
  ) : t.status === "completed" || t.status === "cancelled" ? null : (
    <span className="text-[12px] text-mute">Due {fmtDate(t.dueAt)}</span>
  );

/** Opens a task where this person works: the admin pages, or the Finance workspace. */
export function TaskLink({
  taskId,
  children,
  className,
}: {
  taskId: string;
  children: ReactNode;
  className?: string | undefined;
}) {
  const finance = useSession().data?.role === "finance";
  return finance ? (
    <Link to="/finance" search={{ tab: "work", task: taskId }} className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/admin/tasks/$taskId" params={{ taskId }} className={className}>
      {children}
    </Link>
  );
}
