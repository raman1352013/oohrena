import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  TASK_TYPES,
  TASK_TYPE_LABEL,
  TASK_VIEWS,
  TASK_VIEW_LABEL,
  can,
  type TaskCreateInput,
  type TaskItem,
  type TaskPriority,
  type TaskType,
  type TaskView,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, FormDialog, SelectField, WhenField, problemsOf } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Tabs } from "@/components/app/kit";
import { useCan, useSession } from "@/lib/auth";
import { istIso, istLocal } from "@/lib/location";
import { useMyCities } from "@/lib/management-api";
import { useAssignable } from "@/lib/staff-api";
import { useTaskActions, useTasks, type TaskState } from "@/lib/tasks-api";
import { DuePill, PriorityPill, TaskLink, TaskStatusPill } from "./TaskBits";

const STATES: readonly { id: TaskState; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "overdue", label: "Overdue" },
  { id: "blocked", label: "Blocked" },
  { id: "done", label: "Done" },
  { id: "any", label: "All" },
];

/** The list of tasks. Managers start with everyone's, so a dashboard figure opens the tasks it counts. */
export function TaskBoard({ show }: { show?: string | undefined } = {}) {
  const role = useSession().data?.role;
  if (!role) return <Loading />;
  return (
    <Board
      start={can(role, "tasks.read") ? "all" : "mine"}
      show={STATES.find((s) => s.id === show)?.id ?? "open"}
    />
  );
}

function Board({ start, show }: { start: TaskView; show: TaskState }) {
  const [view, setView] = useState<TaskView>(start);
  const [state, setState] = useState<TaskState>(show);
  const [adding, setAdding] = useState(false);
  const assign = useCan("tasks.assign");
  const q = useTasks(view, state);
  const counts = q.data?.counts;
  const views = TASK_VIEWS.filter(
    (v) =>
      (v !== "created" || assign) &&
      // Someone with a team (but no management role) also gets the team's tasks.
      (v !== "all" || start === "all" || (counts?.all ?? 0) > (counts?.mine ?? 0)),
  );

  const columns: ColumnDef<TaskItem>[] = [
    {
      id: "title",
      header: "Task",
      minWidth: 240,
      accessorFn: (t) => `${t.title} ${t.taskId} ${t.relatedId ?? ""}`,
      sortValue: (t) => t.title,
      sortable: true,
      cell: (t) => <TaskName t={t} />,
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] })),
      cell: (t) => (
        <div className="space-y-1">
          <TaskStatusPill status={t.status} />
          {t.blockedReason && <div className="text-[12px] text-mute">{t.blockedReason}</div>}
        </div>
      ),
    },
    {
      id: "due",
      header: "Due",
      accessorKey: "dueAt",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (t) => <DuePill t={t} />,
    },
    {
      id: "assignee",
      header: "Given to",
      accessorFn: (t) => t.assigneeName ?? "Nobody yet",
      sortable: true,
    },
    {
      id: "reviewer",
      header: "Checked by",
      accessorFn: (t) => t.reviewerName ?? "—",
      sortable: true,
    },
    { id: "city", header: "City", accessorFn: (t) => t.city ?? "—", sortable: true },
  ];

  return (
    <>
      <KCard
        bodyClass="p-4 space-y-3"
        title="Tasks"
        right={
          <Btn needs="tasks.assign" size="sm" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden />
            New task
          </Btn>
        }
      >
        <Tabs
          value={view}
          onChange={setView}
          tabs={views.map((v) => ({ id: v, label: TASK_VIEW_LABEL[v], n: counts?.[v] }))}
        />
        {view !== "review" && (
          <div className="flex flex-wrap gap-1">
            {STATES.map((s) => (
              <Btn
                key={s.id}
                size="sm"
                variant={state === s.id ? "dark" : "ghost"}
                aria-pressed={state === s.id}
                onClick={() => setState(s.id)}
              >
                {s.label}
                {s.id === "overdue" && !!counts?.overdue && ` (${counts.overdue})`}
              </Btn>
            ))}
          </div>
        )}
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data?.items ?? []}
            columns={columns}
            keyExtractor={(t) => t.taskId}
            loading={q.isPending}
            emptyTitle={view === "review" ? "Nothing to review" : "No tasks"}
            searchPlaceholder="Search task, ID, person..."
            exportable
            exportFilename="tasks.csv"
            mobileCard={(t) => (
              <div className="space-y-2 text-[13px]">
                <TaskName t={t} />
                <div className="flex flex-wrap items-center gap-2">
                  <TaskStatusPill status={t.status} />
                  <DuePill t={t} />
                </div>
                <div className="text-[12px] text-mute">
                  {[t.assigneeName ?? "Nobody yet", t.city].filter(Boolean).join(" · ")}
                </div>
              </div>
            )}
          />
        )}
      </KCard>
      {adding && <NewTaskDialog onClose={() => setAdding(false)} />}
    </>
  );
}

const TaskName = ({ t }: { t: TaskItem }) => (
  <div>
    <div className="flex flex-wrap items-center gap-2">
      <TaskLink taskId={t.taskId} className="font-semibold hover:underline">
        {t.title}
      </TaskLink>
      <PriorityPill priority={t.priority} />
    </div>
    <div className="text-[12px] text-mute">
      <span className="font-mono">{t.taskId}</span>
      {t.relatedId && <span className="font-mono"> · {t.relatedId}</span>}
      {t.escalatedToName && ` · Escalated to ${t.escalatedToName}`}
    </div>
  </div>
);

/** A new task; also opened from a record, which it is then about. */
export function NewTaskDialog({
  onClose,
  about,
}: {
  onClose: () => void;
  about?: { relatedId: string; cityId: string | null } | undefined;
}) {
  const nav = useNavigate();
  const finance = useSession().data?.role === "finance";
  const { create } = useTaskActions();
  const cities = useMyCities().data ?? [];
  const [f, setF] = useState({
    title: "",
    description: "",
    type: "general" as TaskType,
    priority: "normal" as TaskPriority,
    cityId: about?.cityId ?? "",
    relatedId: about?.relatedId ?? "",
    assigneeId: "",
    reviewerId: "",
    dueAt: `${istLocal(Date.now() + 86_400_000).slice(0, 10)}T18:00`,
    evidenceNeeded: false,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const people = useAssignable({ cityId: f.cityId || null }).data ?? [];
  const person = (id: string) =>
    people
      .filter((p) => p.userId !== id)
      .map((p) => ({
        value: p.userId,
        label: p.designation ? `${p.fullName} · ${p.designation}` : p.fullName,
      }));
  const p = create.error ? problemsOf(create.error) : undefined;

  function submit() {
    const body: TaskCreateInput = {
      title: f.title,
      description: f.description,
      type: f.type,
      priority: f.priority,
      assigneeId: f.assigneeId || null,
      reviewerId: f.reviewerId || null,
      cityId: f.cityId || null,
      relatedId: f.relatedId.trim() || null,
      dueAt: istIso(f.dueAt),
      evidenceNeeded: f.evidenceNeeded,
    };
    create.mutate(body, {
      onSuccess: (t) => {
        onClose();
        void (finance
          ? nav({ to: "/finance", search: { tab: "work", task: t.taskId } })
          : nav({ to: "/admin/tasks/$taskId", params: { taskId: t.taskId } }));
      },
    });
  }

  return (
    <FormDialog
      title="New task"
      action="Create"
      wide
      busy={create.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field
        id="task-title"
        label="What needs to be done"
        required
        value={f.title}
        error={p?.fields["title"]}
        onChange={(e) => set("title", e.target.value)}
      />
      <AreaField
        id="task-description"
        label="Details"
        value={f.description}
        onChange={(v) => set("description", v)}
        error={p?.fields["description"]}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SelectField
          id="task-city"
          label="City"
          value={f.cityId}
          // People of another city can't take the task.
          onChange={(v) => setF((x) => ({ ...x, cityId: v, assigneeId: "", reviewerId: "" }))}
          empty="No city"
          options={cities.map((c) => ({ value: c.cityId, label: `${c.city}, ${c.stateCode}` }))}
          error={p?.fields["cityId"]}
        />
        <WhenField
          id="task-due"
          label="Due"
          required
          value={f.dueAt}
          min={istLocal(Date.now())}
          onChange={(v) => set("dueAt", v)}
          error={p?.fields["dueAt"]}
        />
        <SelectField
          id="task-assignee"
          label="Give to"
          value={f.assigneeId}
          onChange={(v) => set("assigneeId", v)}
          empty="Nobody yet"
          options={person(f.reviewerId)}
          error={p?.fields["assigneeId"]}
        />
        <SelectField
          id="task-reviewer"
          label="Checked by"
          value={f.reviewerId}
          onChange={(v) => set("reviewerId", v)}
          empty="Me"
          options={person(f.assigneeId)}
          error={p?.fields["reviewerId"]}
        />
        <SelectField
          id="task-type"
          label="Type"
          value={f.type}
          onChange={(v) => set("type", v as TaskType)}
          options={TASK_TYPES.map((t) => ({ value: t, label: TASK_TYPE_LABEL[t] }))}
        />
        <SelectField
          id="task-priority"
          label="Priority"
          value={f.priority}
          onChange={(v) => set("priority", v as TaskPriority)}
          options={TASK_PRIORITIES.map((t) => ({ value: t, label: TASK_PRIORITY_LABEL[t] }))}
        />
        <Field
          id="task-related"
          label="Record ID it is about"
          value={f.relatedId}
          error={p?.fields["relatedId"]}
          onChange={(e) => set("relatedId", e.target.value)}
        />
      </div>
      <label className="flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          className="size-4"
          checked={f.evidenceNeeded}
          onChange={(e) => set("evidenceNeeded", e.target.checked)}
        />
        A photo or document is needed
      </label>
    </FormDialog>
  );
}
