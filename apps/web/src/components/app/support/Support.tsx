import { useState } from "react";
import { Paperclip, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  MAX_TICKET_FILES,
  TICKET_ACTION_LABEL,
  TICKET_ACTION_RULES,
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABEL,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABEL,
  TICKET_SOURCE_LABEL,
  TICKET_STATUSES,
  TICKET_STATUS_LABEL,
  TICKET_VIEW_LABEL,
  can,
  dayMs,
  fromDay,
  toDay,
  todayIST,
  type TicketAction,
  type TicketCategory,
  type TicketDetail,
  type TicketHistoryItem,
  type TicketItem,
  type TicketPriority,
  type TicketSlaRow,
  type TicketStatus,
  type TicketView,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { ask } from "@/components/app/ask";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, FormDialog, SelectField, problemsOf } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Pill, Stats, Tabs } from "@/components/app/kit";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSession } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import {
  ticketFileUrl,
  useTicket,
  useTicketActions,
  useTicketAssignees,
  useTicketSla,
  useTickets,
  type TicketState,
} from "@/lib/support-api";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "saffron" | "hold" | "verified" | "danger";
const STATUS_TONE: Record<TicketStatus, Tone> = {
  open: "saffron",
  assigned: "hold",
  escalated: "danger",
  resolved: "verified",
  closed: "neutral",
  reopened: "saffron",
};
const StatusPill = ({ status }: { status: TicketStatus }) => (
  <Pill tone={STATUS_TONE[status]}>{TICKET_STATUS_LABEL[status]}</Pill>
);
const PriorityPill = ({ priority }: { priority: TicketPriority }) =>
  priority === "normal" ? null : (
    <Pill tone={priority === "urgent" ? "danger" : "hold"}>{TICKET_PRIORITY_LABEL[priority]}</Pill>
  );
const STATES: readonly { id: TicketState; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "past_sla", label: "Past SLA" },
  { id: "resolved", label: "Resolved" },
  { id: "closed", label: "Closed" },
  { id: "any", label: "All" },
];

/* ---------- OOHRENA staff: Admin → Support ---------- */
export function SupportDesk() {
  const role = useSession().data?.role;
  const [section, setSection] = useState<"tickets" | "sla">("tickets");
  if (!role) return <Loading />;
  const manager = can(role, "support.read");
  return (
    <div className="space-y-5">
      {manager && (
        <Tabs
          value={section}
          onChange={setSection}
          tabs={[
            { id: "tickets", label: "Tickets" },
            { id: "sla", label: "SLA" },
          ]}
        />
      )}
      {section === "sla" && manager ? <SlaReport /> : <Desk start={manager ? "all" : "mine"} />}
    </div>
  );
}

function Desk({ start }: { start: TicketView }) {
  const role = useSession().data?.role;
  const [view, setView] = useState<TicketView>(start);
  const [state, setState] = useState<TicketState>("open");
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const q = useTickets(view, state);
  const counts = q.data?.counts;
  const views: TicketView[] =
    role && can(role, "support.read")
      ? ["all", "mine", "department", "raised"]
      : ["mine", "department", "raised"];
  return (
    <>
      <KCard
        bodyClass="p-4 space-y-3"
        title="Tickets"
        right={
          <Btn size="sm" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden />
            New ticket
          </Btn>
        }
      >
        <Tabs
          value={view}
          onChange={setView}
          tabs={views.map((v) => ({
            id: v,
            label: TICKET_VIEW_LABEL[v],
            n: v === "mine" ? counts?.mine : v === "department" ? counts?.department : undefined,
          }))}
        />
        <StateChips state={state} onChange={setState} pastSla={counts?.pastSla} />
        <TicketTable
          staff
          items={q.data?.items}
          loading={q.isPending}
          error={q.isError ? q.error.message : undefined}
          onOpen={setOpen}
        />
      </KCard>
      {adding && (
        <NewTicketDialog
          onClose={() => setAdding(false)}
          onCreated={setOpen}
          forCallers={!!role && can(role, "support.manage")}
        />
      )}
      {open && <TicketDialog id={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

function StateChips({
  state,
  onChange,
  pastSla,
}: {
  state: TicketState;
  onChange: (s: TicketState) => void;
  pastSla?: number | undefined;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {STATES.map((s) => (
        <Btn
          key={s.id}
          size="sm"
          variant={state === s.id ? "dark" : "ghost"}
          aria-pressed={state === s.id}
          onClick={() => onChange(s.id)}
        >
          {s.label}
          {s.id === "past_sla" && !!pastSla && ` (${pastSla})`}
        </Btn>
      ))}
    </div>
  );
}

/* ---------- Vendor / advertiser: their own tickets ---------- */
export function MySupport() {
  const [state, setState] = useState<TicketState>("any");
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const q = useTickets("all", state);
  return (
    <>
      <KCard
        bodyClass="p-4 space-y-3"
        title="Support"
        right={
          <Btn size="sm" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden />
            New ticket
          </Btn>
        }
      >
        <div className="flex flex-wrap gap-1">
          {STATES.filter((s) => s.id !== "past_sla").map((s) => (
            <Btn
              key={s.id}
              size="sm"
              variant={state === s.id ? "dark" : "ghost"}
              aria-pressed={state === s.id}
              onClick={() => setState(s.id)}
            >
              {s.label}
            </Btn>
          ))}
        </div>
        <TicketTable
          items={q.data?.items}
          loading={q.isPending}
          error={q.isError ? q.error.message : undefined}
          onOpen={setOpen}
        />
      </KCard>
      {adding && <NewTicketDialog onClose={() => setAdding(false)} onCreated={setOpen} />}
      {open && <TicketDialog id={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

function TicketTable({
  items,
  loading,
  error,
  staff,
  onOpen,
}: {
  items: TicketItem[] | undefined;
  loading: boolean;
  error?: string | undefined;
  staff?: boolean | undefined;
  onOpen: (id: string) => void;
}) {
  if (error) return <Empty title={error} />;
  const name = (t: TicketItem) => (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="text-left font-semibold hover:underline"
          onClick={() => onOpen(t.ticketId)}
        >
          {t.subject}
        </button>
        <PriorityPill priority={t.priority} />
      </div>
      <div className="text-[12px] text-mute">
        <span className="font-mono">{t.ticketId}</span>
        {t.relatedId && <span className="font-mono"> · {t.relatedId}</span>}
        {` · ${TICKET_CATEGORY_LABEL[t.category]}`}
      </div>
    </div>
  );
  const columns: ColumnDef<TicketItem>[] = [
    {
      id: "ticket",
      header: "Ticket",
      minWidth: 260,
      accessorFn: (t) => `${t.subject} ${t.ticketId} ${t.relatedId ?? ""}`,
      sortValue: (t) => t.ticketId,
      sortable: true,
      cell: name,
    },
    ...(staff
      ? ([
          {
            id: "from",
            header: "From",
            accessorFn: (t) =>
              `${TICKET_SOURCE_LABEL[t.source]} ${t.orgName ?? t.raisedByName ?? ""}`,
            sortable: true,
            cell: (t) => (
              <div>
                <div>{t.orgName ?? t.raisedByName ?? "—"}</div>
                <div className="text-[12px] text-mute">{TICKET_SOURCE_LABEL[t.source]}</div>
              </div>
            ),
          },
        ] satisfies ColumnDef<TicketItem>[])
      : []),
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: TICKET_STATUSES.map((s) => ({ value: s, label: TICKET_STATUS_LABEL[s] })),
      cell: (t) => (
        <div className="flex flex-wrap gap-1">
          <StatusPill status={t.status} />
          {t.pastSla && <Pill tone="danger">Past SLA</Pill>}
        </div>
      ),
    },
    {
      id: "with",
      header: "With",
      accessorFn: (t) =>
        [t.department, t.assigneeName].filter(Boolean).join(" · ") || "Not assigned",
      sortable: true,
      cell: (t) => (
        <div>
          <div>{t.department ?? "Not assigned"}</div>
          {(t.assigneeName || t.escalatedToName) && (
            <div className="text-[12px] text-mute">
              {[
                t.assigneeName,
                t.escalatedToName && t.status === "escalated"
                  ? `Escalated to ${t.escalatedToName}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "due",
      header: staff ? "Resolve by" : "Raised",
      accessorFn: (t) => (staff ? t.resolveDueAt : t.createdAt),
      sortable: true,
      className: "whitespace-nowrap",
      cell: (t) => (
        <span className={cn(staff && t.pastSla && "text-destructive font-semibold")}>
          {fmtDate(staff ? t.resolveDueAt : t.createdAt)}
        </span>
      ),
    },
    ...(staff
      ? ([
          { id: "city", header: "City", accessorFn: (t) => t.city ?? "—", sortable: true },
        ] satisfies ColumnDef<TicketItem>[])
      : []),
  ];
  return (
    <DataTable
      data={items ?? []}
      columns={columns}
      keyExtractor={(t) => t.ticketId}
      loading={loading}
      emptyTitle="No tickets"
      searchPlaceholder="Search ticket, ID, record..."
      exportable={!!staff}
      exportFilename="tickets.csv"
      mobileCard={(t) => (
        <div className="space-y-2 text-[13px]">
          {name(t)}
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={t.status} />
            {t.pastSla && <Pill tone="danger">Past SLA</Pill>}
          </div>
          <div className="text-[12px] text-mute">{t.department ?? "Not assigned"}</div>
        </div>
      )}
    />
  );
}

/* ---------- One ticket ---------- */
function TicketDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useTicket(id);
  const t = q.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t?.subject ?? id}</DialogTitle>
        </DialogHeader>
        {q.isError ? <Empty title={q.error.message} /> : !t ? <Loading /> : <TicketBody t={t} />}
      </DialogContent>
    </Dialog>
  );
}

function TicketBody({ t }: { t: TicketDetail }) {
  const { act } = useTicketActions();
  const [assigning, setAssigning] = useState(false);
  async function run(action: TicketAction) {
    const rule = TICKET_ACTION_RULES[action];
    let note: string | undefined;
    if (rule.needsNote) {
      const r = await ask({
        title: TICKET_ACTION_LABEL[action],
        action: TICKET_ACTION_LABEL[action],
        label: action === "resolve" ? "What was done" : "Reason",
        danger: action === "close",
      });
      if (!r) return;
      note = r.reason;
    }
    act.mutate(
      { id: t.ticketId, action, note },
      {
        onSuccess: (d) => toast.success(`Ticket ${TICKET_STATUS_LABEL[d.status].toLowerCase()}`),
        onError: (e) => toast.error(e.message),
      },
    );
  }
  const meta: [string, string | null][] = [
    ["Ticket", t.ticketId],
    ["From", [t.orgName, TICKET_SOURCE_LABEL[t.source]].filter(Boolean).join(" · ")],
    ["Raised by", t.raisedByName],
    ["Category", TICKET_CATEGORY_LABEL[t.category]],
    ["Record", t.relatedId],
    ["Department", t.department ?? "Not assigned"],
    ["Person", t.assigneeName],
    ["Escalated to", t.status === "escalated" ? t.escalatedToName : null],
    ["City", t.city],
    ["Raised", fmtDate(t.createdAt)],
    [
      "Resolve by",
      t.status === "resolved" || t.status === "closed" ? null : fmtDate(t.resolveDueAt),
    ],
  ];
  return (
    <div className="space-y-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={t.status} />
        <PriorityPill priority={t.priority} />
        {t.pastSla && <Pill tone="danger">Past SLA</Pill>}
        {t.reopenCount > 0 && <Pill tone="neutral">Reopened {t.reopenCount}×</Pill>}
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
        {meta
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-1 border-b border-line/60">
              <dt className="text-mute">{k}</dt>
              <dd className={cn("text-right", (k === "Ticket" || k === "Record") && "font-mono")}>
                {v}
              </dd>
            </div>
          ))}
      </dl>
      <p className="whitespace-pre-wrap">{t.description}</p>
      {t.resolution && (
        <div className="rounded-lg bg-verified-soft text-verified px-3 py-2">
          <div className="font-semibold">Resolution</div>
          <div className="whitespace-pre-wrap">{t.resolution}</div>
        </div>
      )}
      {(t.actions.length > 0 || t.canAssign) && (
        <div className="flex flex-wrap gap-2">
          {t.canAssign && (
            <Btn size="sm" variant="secondary" onClick={() => setAssigning(true)}>
              {t.department ? "Reassign" : "Assign"}
            </Btn>
          )}
          {t.actions.map((a) => (
            <Btn
              key={a}
              size="sm"
              variant={
                a === "resolve" || a === "confirm"
                  ? "primary"
                  : a === "close"
                    ? "danger"
                    : "secondary"
              }
              loading={act.isPending && act.variables?.action === a}
              onClick={() => void run(a)}
            >
              {TICKET_ACTION_LABEL[a]}
            </Btn>
          ))}
        </div>
      )}
      <History t={t} />
      {t.canMessage && <Composer t={t} />}
      {assigning && <AssignDialog t={t} onClose={() => setAssigning(false)} />}
    </div>
  );
}

const EVENT: Record<
  Exclude<TicketHistoryItem["type"], "message">,
  (h: TicketHistoryItem) => string
> = {
  created: () => "Raised the ticket",
  assigned: (h) => `Assigned to ${h.to ?? "a department"}`,
  status: (h) => `${h.from ?? ""} → ${h.to ?? ""}`,
  escalated: (h) => (h.to ? `Escalated to ${h.to}` : "Escalated"),
};
function History({ t }: { t: TicketDetail }) {
  return (
    <ol className="space-y-2">
      {t.history.map((h, i) => (
        <li
          key={`${h.at}-${i}`}
          className={cn(
            "rounded-lg px-3 py-2",
            h.type === "message"
              ? h.internal
                ? "bg-hold-soft"
                : h.byStaff
                  ? "bg-muted"
                  : "bg-saffron/10"
              : "text-mute",
          )}
        >
          <div className="flex flex-wrap justify-between gap-2 text-[12px]">
            <span className={cn(h.type === "message" && "font-semibold text-ink")}>
              {h.byName ?? "—"}
              {h.internal && " · Internal note"}
            </span>
            <span className="text-mute">{fmtDate(h.at)}</span>
          </div>
          {h.type !== "message" && <div>{EVENT[h.type](h)}</div>}
          {h.text && <div className="whitespace-pre-wrap text-ink">{h.text}</div>}
          {h.files.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-2">
              {h.files.map((f) => (
                <li key={f.fileId}>
                  <a
                    href={ticketFileUrl(t.ticketId, f.fileId)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] underline"
                  >
                    <Paperclip size={12} aria-hidden />
                    {f.name}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

function FilesInput({
  id,
  files,
  onFiles,
}: {
  id: string;
  files: File[];
  onFiles: (f: File[]) => void;
}) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className="h-9 px-3 rounded-lg border border-line bg-card inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer hover:bg-canvas"
      >
        <Paperclip size={14} aria-hidden />
        {files.length ? "Add more files" : "Attach files"}
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        onChange={(e) => {
          onFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, MAX_TICKET_FILES));
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <ul className="space-y-1 text-[12px]">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2">
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                className="p-1 text-mute hover:text-ink"
                onClick={() => onFiles(files.filter((_, x) => x !== i))}
              >
                <X size={13} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Composer({ t }: { t: TicketDetail }) {
  const { message } = useTicketActions();
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const p = message.error ? problemsOf(message.error) : undefined;
  return (
    <form
      noValidate
      className="space-y-2 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        message.mutate(
          { id: t.ticketId, text, internal, files },
          {
            onSuccess: () => {
              setText("");
              setFiles([]);
              setInternal(false);
            },
          },
        );
      }}
    >
      <AreaField
        id={`msg-${t.ticketId}`}
        label="Reply"
        value={text}
        onChange={setText}
        error={p?.fields["text"] ?? p?.message}
      />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <FilesInput id={`msg-files-${t.ticketId}`} files={files} onFiles={setFiles} />
        <div className="flex items-center gap-3">
          {t.canWriteInternal && (
            <label className="inline-flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={internal}
                onChange={(e) => setInternal(e.target.checked)}
              />
              Internal note
            </label>
          )}
          <Btn type="submit" size="sm" loading={message.isPending}>
            Send
          </Btn>
        </div>
      </div>
    </form>
  );
}

function AssignDialog({ t, onClose }: { t: TicketDetail; onClose: () => void }) {
  const { assign } = useTicketActions();
  const q = useTicketAssignees();
  const [departmentId, setDepartmentId] = useState(t.departmentId ?? "");
  const [assigneeId, setAssigneeId] = useState(t.assigneeId ?? "");
  const [note, setNote] = useState("");
  const dept = q.data?.departments.find((d) => d.departmentId === departmentId);
  const p = assign.error ? problemsOf(assign.error) : undefined;
  return (
    <FormDialog
      title={t.department ? "Reassign ticket" : "Assign ticket"}
      action="Assign"
      busy={assign.isPending}
      disabled={!q.data?.departments.length}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        assign.mutate(
          {
            id: t.ticketId,
            departmentId,
            assigneeId: assigneeId || null,
            ...(note.trim() ? { note: note.trim() } : {}),
          },
          {
            onSuccess: () => {
              toast.success("Ticket assigned");
              onClose();
            },
          },
        )
      }
    >
      {q.isPending ? (
        <Loading rows={2} />
      ) : !q.data?.departments.length ? (
        <Empty title="No departments yet" />
      ) : (
        <>
          <SelectField
            id="tkt-dept"
            label="Department"
            required
            empty="Select"
            value={departmentId}
            onChange={(v) => {
              setDepartmentId(v);
              setAssigneeId("");
            }}
            options={q.data.departments.map((d) => ({
              value: d.departmentId,
              label: d.headName ? `${d.name} · head ${d.headName}` : d.name,
            }))}
            error={p?.fields["departmentId"]}
          />
          <SelectField
            id="tkt-person"
            label="Person"
            empty="Whole department"
            value={assigneeId}
            onChange={setAssigneeId}
            options={(dept?.people ?? []).map((x) => ({
              value: x.userId,
              label: `${x.fullName} · ${x.designation}`,
            }))}
            error={p?.fields["assigneeId"]}
          />
          <Field
            id="tkt-note"
            label="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </>
      )}
    </FormDialog>
  );
}

function NewTicketDialog({
  onClose,
  onCreated,
  forCallers,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
  forCallers?: boolean | undefined;
}) {
  const { create } = useTicketActions();
  const [f, setF] = useState({
    subject: "",
    description: "",
    category: "" as TicketCategory | "",
    priority: "normal" as TicketPriority,
    relatedId: "",
    forOrgId: "",
  });
  const [files, setFiles] = useState<File[]>([]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const p = create.error ? problemsOf(create.error) : undefined;
  return (
    <FormDialog
      title="New ticket"
      action="Send"
      wide
      busy={create.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() =>
        create.mutate(
          {
            subject: f.subject,
            description: f.description,
            category: f.category as TicketCategory,
            priority: f.priority,
            relatedId: f.relatedId.trim() || null,
            forOrgId: f.forOrgId.trim() || null,
            files,
          },
          {
            onSuccess: (t) => {
              toast.success(`Ticket ${t.ticketId} sent`);
              onClose();
              onCreated(t.ticketId);
            },
          },
        )
      }
    >
      <Field
        id="tkt-subject"
        label="Subject"
        required
        value={f.subject}
        onChange={(e) => set("subject", e.target.value)}
        error={p?.fields["subject"]}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SelectField
          id="tkt-category"
          label="Category"
          required
          empty="Select"
          value={f.category}
          onChange={(v) => set("category", v as TicketCategory)}
          options={TICKET_CATEGORIES.map((c) => ({ value: c, label: TICKET_CATEGORY_LABEL[c] }))}
          error={p?.fields["category"]}
        />
        <SelectField
          id="tkt-priority"
          label="Priority"
          value={f.priority}
          onChange={(v) => set("priority", v as TicketPriority)}
          options={TICKET_PRIORITIES.map((x) => ({ value: x, label: TICKET_PRIORITY_LABEL[x] }))}
        />
      </div>
      <AreaField
        id="tkt-description"
        label="What happened"
        required
        rows={5}
        value={f.description}
        onChange={(v) => set("description", v)}
        error={p?.fields["description"]}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          id="tkt-related"
          label="Record ID"
          value={f.relatedId}
          onChange={(e) => set("relatedId", e.target.value)}
          error={p?.fields["relatedId"]}
        />
        {forCallers && (
          <Field
            id="tkt-for"
            label="For vendor or client ID"
            value={f.forOrgId}
            onChange={(e) => set("forOrgId", e.target.value)}
            error={p?.fields["forOrgId"]}
          />
        )}
      </div>
      <FilesInput id="tkt-files" files={files} onFiles={setFiles} />
    </FormDialog>
  );
}

/* ---------- SLA report ---------- */
function SlaReport() {
  const today = todayIST();
  const [from, setFrom] = useState(fromDay(toDay(today) - 29 * dayMs));
  const [to, setTo] = useState(today);
  const q = useTicketSla(from, to);
  const r = q.data;
  const hours = (h: number | null) => (h === null ? "—" : `${h} h`);
  const table = (title: string, rows: TicketSlaRow[]) => (
    <KCard title={title} bodyClass="p-4">
      <DataTable
        data={rows}
        columns={[
          { id: "label", header: title, accessorKey: "label", sortable: true },
          { id: "total", header: "Tickets", accessorKey: "total", sortable: true, align: "right" },
          { id: "open", header: "Open", accessorKey: "open", sortable: true, align: "right" },
          {
            id: "past",
            header: "Past SLA",
            accessorKey: "pastSla",
            sortable: true,
            align: "right",
            cell: (x) => (
              <span className={cn(x.pastSla > 0 && "text-destructive font-semibold")}>
                {x.pastSla}
              </span>
            ),
          },
          {
            id: "resolved",
            header: "Resolved",
            accessorKey: "resolved",
            sortable: true,
            align: "right",
          },
          {
            id: "intime",
            header: "In time",
            accessorKey: "resolvedInTime",
            sortable: true,
            align: "right",
          },
          {
            id: "reopened",
            header: "Reopened",
            accessorKey: "reopened",
            sortable: true,
            align: "right",
          },
          {
            id: "resp",
            header: "Avg. response",
            accessorFn: (x) => hours(x.avgResponseH),
            sortValue: (x) => x.avgResponseH,
            sortable: true,
            align: "right",
          },
          {
            id: "res",
            header: "Avg. resolution",
            accessorFn: (x) => hours(x.avgResolveH),
            sortValue: (x) => x.avgResolveH,
            sortable: true,
            align: "right",
          },
        ]}
        keyExtractor={(x) => x.key}
        emptyTitle="No tickets"
        hideToolbar
        defaultColumnFilters={false}
        exportable
        exportFilename={`support-sla-${title.toLowerCase()}.csv`}
      />
    </KCard>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <Field
          id="sla-from"
          label="From"
          type="date"
          value={from}
          max={to}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Field
          id="sla-to"
          label="To"
          type="date"
          value={to}
          min={from}
          max={today}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : !r ? (
        <Loading />
      ) : (
        <>
          <Stats
            items={[
              { label: "Tickets", value: r.total.total },
              { label: "Open", value: r.total.open },
              {
                label: "Past SLA",
                value: r.total.pastSla,
                alert: r.total.pastSla ? `${r.total.pastSla} late` : undefined,
              },
              {
                label: "Resolved in time",
                value: `${r.total.resolvedInTime} of ${r.total.resolved}`,
              },
              { label: "Avg. response", value: hours(r.total.avgResponseH) },
              { label: "Avg. resolution", value: hours(r.total.avgResolveH) },
            ]}
          />
          <div className="text-[12px] text-mute">
            SLA: taken up within {r.responseH} h, resolved within {r.resolveH} h
          </div>
          {table("Department", r.byDepartment)}
          {table("From", r.bySource)}
          {table("Category", r.byCategory)}
        </>
      )}
    </div>
  );
}
