import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowUpFromLine, FileText, MapPin } from "lucide-react";
import {
  MAX_TASK_FILES,
  TASK_ACTION_LABEL,
  TASK_ACTION_RULES,
  TASK_FILE_MIME,
  TASK_PRIORITY_LABEL,
  TASK_TYPE_LABEL,
  todayIST,
  type TaskAction,
  type TaskDetail,
} from "@oohrena/shared";
import { ask } from "@/components/app/ask";
import {
  AreaField,
  EvidenceInput,
  FormDialog,
  SelectField,
  problemsOf,
} from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Notice, Row } from "@/components/app/kit";
import { Field } from "@/components/app/AuthShell";
import { canOpen, type AdminTab } from "@/lib/admin-access";
import { assetUrl, photoSrc } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { istIso, istLocal, mapLink, type Fix } from "@/lib/location";
import { useAssignable } from "@/lib/staff-api";
import { useTask, useTaskActions } from "@/lib/tasks-api";
import { DuePill, PriorityPill, TaskStatusPill } from "./TaskBits";

const MAIN: readonly TaskAction[] = ["accept", "start", "resume", "submit", "approve", "complete"];

/** One task: what to do, the evidence, and everything that happened. */
export function TaskPage({ taskId }: { taskId: string }) {
  const q = useTask(taskId);
  if (q.isPending) return <Loading rows={5} />;
  if (q.isError)
    return (
      <KCard>
        <Empty title={q.error.message} />
      </KCard>
    );
  return <TaskView t={q.data} />;
}

function TaskView({ t }: { t: TaskDetail }) {
  const { act, escalate, due } = useTaskActions();
  const user = useSession().data;
  const [adding, setAdding] = useState(false);
  const [giving, setGiving] = useState(false);
  const fail = (e: Error) => toast.error(e.message);

  async function run(action: TaskAction) {
    const rule = TASK_ACTION_RULES[action];
    let note: string | undefined;
    if (rule.needsNote || action === "submit") {
      const r = await ask({
        title: `${TASK_ACTION_LABEL[action]}: ${t.title}`,
        action: TASK_ACTION_LABEL[action],
        danger: action === "cancel",
        label: action === "block" ? "What is needed" : rule.needsNote ? "Reason" : "Note",
        required: rule.needsNote,
      });
      if (!r) return;
      note = r.reason || undefined;
    }
    act.mutate({ id: t.taskId, action, note }, { onError: fail });
  }
  async function newDate() {
    const r = await ask({
      title: "Change the due date",
      action: "Save",
      date: { label: "Due date", min: todayIST(), value: istLocal(t.dueAt).slice(0, 10) },
    });
    if (r)
      due.mutate(
        { id: t.taskId, dueAt: istIso(`${r.date}T18:00`), reason: r.reason },
        { onError: fail },
      );
  }
  async function goUp() {
    const r = await ask({ title: "Escalate this task", action: "Escalate" });
    if (r)
      escalate.mutate(
        { id: t.taskId, reason: r.reason },
        { onSuccess: () => toast.success("Escalated"), onError: fail },
      );
  }

  const mine = t.assigneeId === user?.userId;
  const running = !["completed", "cancelled", "created"].includes(t.status);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold break-words">{t.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-mute">
            <span className="font-mono">{t.taskId}</span>
            <TaskStatusPill status={t.status} />
            <PriorityPill priority={t.priority} />
            <DuePill t={t} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {t.actions.map((a) => (
            <Btn
              key={a}
              size="sm"
              variant={a === "cancel" ? "danger" : MAIN.includes(a) ? "primary" : "secondary"}
              disabled={act.isPending}
              onClick={() => void run(a)}
            >
              {TASK_ACTION_LABEL[a]}
            </Btn>
          ))}
        </div>
      </div>

      {t.blockedReason && <Notice tone="hold">Blocked: {t.blockedReason}</Notice>}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          {t.description && (
            <KCard title="Details">
              <p className="whitespace-pre-wrap break-words">{t.description}</p>
            </KCard>
          )}
          <KCard
            title="Evidence"
            right={
              t.canAddEvidence ? (
                <Btn size="sm" variant="secondary" onClick={() => setAdding(true)}>
                  Add
                </Btn>
              ) : undefined
            }
          >
            {t.evidence.length ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {t.evidence.map((e) => (
                  <Evidence key={e.fileId} taskId={t.taskId} e={e} />
                ))}
              </ul>
            ) : (
              <Empty title={t.evidenceNeeded ? "A photo or document is needed" : "No files"} />
            )}
          </KCard>
          <History t={t} />
        </div>

        <div className="space-y-5">
          <KCard
            title="Task"
            bodyClass="px-5 py-2 divide-y divide-line"
            right={
              t.canEdit ? (
                <Btn size="sm" variant="ghost" onClick={() => setGiving(true)}>
                  {t.assigneeId ? "Reassign" : "Assign"}
                </Btn>
              ) : undefined
            }
          >
            <Row k="Given to" v={t.assigneeName ?? "Nobody yet"} />
            <Row k="Checked by" v={t.reviewerName ?? "—"} />
            <Row k="Given by" v={t.createdByName ?? t.createdBy} />
            <Row
              k="Due"
              v={
                <span className="inline-flex flex-wrap justify-end gap-2">
                  {fmtDate(t.dueAt)}
                  {t.canEdit && (
                    <button
                      type="button"
                      onClick={() => void newDate()}
                      className="text-saffron-deep hover:underline"
                    >
                      Change
                    </button>
                  )}
                </span>
              }
            />
            <Row k="Type" v={TASK_TYPE_LABEL[t.type]} />
            <Row k="Priority" v={TASK_PRIORITY_LABEL[t.priority]} />
            {t.city && <Row k="City" v={t.city} />}
            {t.escalatedToName && <Row k="Escalated to" v={t.escalatedToName} />}
          </KCard>
          {t.related && (
            <KCard title="About" bodyClass="px-5 py-2 divide-y divide-line">
              <Row k="Record" v={<RelatedLink t={t} />} />
              {t.related.status && <Row k="Its status" v={t.related.status} />}
            </KCard>
          )}
          {running && (mine || t.canEdit) && (
            <Btn variant="secondary" className="w-full" onClick={() => void goUp()}>
              <ArrowUpFromLine size={15} aria-hidden />
              Escalate
            </Btn>
          )}
        </div>
      </div>
      {adding && <EvidenceDialog t={t} onClose={() => setAdding(false)} />}
      {giving && <AssignDialog t={t} onClose={() => setGiving(false)} />}
    </div>
  );
}

function RelatedLink({ t }: { t: TaskDetail }) {
  const user = useSession().data;
  const r = t.related!;
  const text = (
    <>
      {r.label} <span className="font-mono text-[12px] text-mute">{r.id}</span>
    </>
  );
  if (r.id.startsWith("SLD-") && user && canOpen(user, "crm"))
    return (
      <Link
        to="/admin/sales/$salesLeadId"
        params={{ salesLeadId: r.id }}
        className="hover:underline"
      >
        {text}
      </Link>
    );
  if (!r.tab || !user || !canOpen(user, r.tab)) return text;
  return (
    <Link to="/admin" search={{ tab: r.tab as AdminTab }} className="hover:underline">
      {text}
    </Link>
  );
}

function Evidence({ taskId, e }: { taskId: string; e: TaskDetail["evidence"][number] }) {
  const url = `/api/v1/tasks/${taskId}/files/${e.fileId}`;
  return (
    <li className="rounded-lg border border-line overflow-hidden">
      <a href={assetUrl(url)} target="_blank" rel="noreferrer" className="block">
        {e.mime.startsWith("image/") ? (
          <img
            src={photoSrc(url, 640)}
            alt={e.name}
            loading="lazy"
            className="h-40 w-full object-cover bg-muted"
          />
        ) : (
          <span className="h-40 grid place-items-center bg-muted text-mute">
            <FileText size={28} aria-label={e.name} />
          </span>
        )}
      </a>
      <div className="p-3 space-y-1 text-[12px]">
        <div className="font-medium break-words">{e.note ?? e.name}</div>
        <div className="text-mute">
          {e.by} · {fmtDate(e.at)}
        </div>
        {e.lat !== null && e.lng !== null && (
          <a
            href={mapLink({ lat: e.lat, lng: e.lng })}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-saffron-deep hover:underline"
          >
            <MapPin size={12} aria-hidden />
            Captured by device
            {e.accuracyM !== null && ` (±${Math.round(e.accuracyM)} m)`}
          </a>
        )}
      </div>
    </li>
  );
}

function History({ t }: { t: TaskDetail }) {
  const { comment } = useTaskActions();
  const [text, setText] = useState("");
  const what = (a: TaskDetail["activity"][number]) =>
    a.type === "created"
      ? "Created"
      : a.type === "assigned"
        ? `Given to ${a.to ?? ""}`
        : a.type === "status"
          ? (a.to ?? "")
          : a.type === "evidence"
            ? "Evidence added"
            : a.type === "due"
              ? `Due date ${fmtDate(a.from)} → ${fmtDate(a.to)}`
              : a.type === "escalated"
                ? `Escalated to ${a.to ?? ""}`
                : a.type === "handover"
                  ? `Handed over from ${a.from ?? ""} to ${a.to ?? ""}`
                  : "Comment";
  return (
    <KCard title="History" bodyClass="divide-y divide-line">
      <form
        className="flex gap-2 px-5 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          comment.mutate(
            { id: t.taskId, text: text.trim() },
            { onSuccess: () => setText(""), onError: (x) => toast.error(x.message) },
          );
        }}
      >
        <input
          aria-label="Comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-9 flex-1 min-w-0 rounded-lg border border-line bg-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-saffron/50"
        />
        <Btn size="sm" variant="secondary" loading={comment.isPending} disabled={!text.trim()}>
          Comment
        </Btn>
      </form>
      {[...t.activity].reverse().map((a, i) => (
        <div key={i} className="px-5 py-2.5 text-[13px]">
          <div className="flex flex-wrap justify-between gap-x-3">
            <span className="font-medium">{what(a)}</span>
            <span className="text-[12px] text-mute">{fmtDate(a.at)}</span>
          </div>
          <div className="text-[12px] text-mute">{a.byName ?? "System"}</div>
          {a.text && a.type !== "created" && (
            <div className="mt-0.5 whitespace-pre-wrap break-words">{a.text}</div>
          )}
        </div>
      ))}
    </KCard>
  );
}

function EvidenceDialog({ t, onClose }: { t: TaskDetail; onClose: () => void }) {
  const { evidence } = useTaskActions();
  const [files, setFiles] = useState<File[]>([]);
  const [fix, setFix] = useState<Fix | null>(null);
  const [note, setNote] = useState("");
  const p = evidence.error ? problemsOf(evidence.error) : undefined;
  return (
    <FormDialog
      title="Add evidence"
      action="Upload"
      busy={evidence.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => evidence.mutate({ id: t.taskId, files, note, fix }, { onSuccess: onClose })}
    >
      <EvidenceInput
        id="task-files"
        label="Photos or documents"
        accept={TASK_FILE_MIME.join(",")}
        files={files}
        onFiles={setFiles}
        fix={fix}
        onFix={setFix}
        max={MAX_TASK_FILES - t.evidence.length}
        error={p?.fields["files"]}
      />
      <Field id="task-note" label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
    </FormDialog>
  );
}

function AssignDialog({ t, onClose }: { t: TaskDetail; onClose: () => void }) {
  const { assign } = useTaskActions();
  const people = useAssignable({ cityId: t.cityId }).data ?? [];
  const [assigneeId, setAssignee] = useState("");
  const [reason, setReason] = useState("");
  const p = assign.error ? problemsOf(assign.error) : undefined;
  return (
    <FormDialog
      title={t.assigneeId ? "Give to someone else" : "Give this task"}
      action="Save"
      busy={assign.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        assign.mutate(
          { id: t.taskId, assigneeId, ...(reason ? { reason } : {}) },
          { onSuccess: onClose },
        )
      }
    >
      <SelectField
        id="task-to"
        label="Person"
        required
        value={assigneeId}
        onChange={setAssignee}
        empty="Select person"
        options={people
          .filter((x) => x.userId !== t.assigneeId)
          .map((x) => ({
            value: x.userId,
            label: x.designation ? `${x.fullName} · ${x.designation}` : x.fullName,
          }))}
        error={p?.fields["assigneeId"]}
      />
      {t.assigneeId && (
        <AreaField
          id="task-why"
          label="Reason"
          required
          value={reason}
          onChange={setReason}
          error={p?.fields["reason"]}
        />
      )}
    </FormDialog>
  );
}
