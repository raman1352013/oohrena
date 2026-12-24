import { useState } from "react";
import { Plus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  TRAINING_AUDIENCES,
  TRAINING_AUDIENCE_LABEL,
  TRAINING_MODES,
  TRAINING_MODE_LABEL,
  TRAINING_STATUS_LABEL,
  can,
  todayIST,
  type TrainingRecord,
  type TrainingTopic,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, FormDialog, SelectField, problemsOf } from "@/components/app/fields";
import { Btn, Empty, KCard, Pill } from "@/components/app/kit";
import { api } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { fmtDay } from "@/lib/format";

/** P3B-6 training records: Admin → Training and Vendor → Training. */
const useRecords = () =>
  useQuery({
    queryKey: ["training", "records"],
    queryFn: () => api<TrainingRecord[]>("/training/records"),
  });
const useTopics = () =>
  useQuery({
    queryKey: ["training", "topics"],
    queryFn: () => api<TrainingTopic[]>("/training/topics"),
  });

export function TrainingRecords() {
  const role = useSession().data?.role;
  const q = useRecords();
  const [adding, setAdding] = useState(false);
  const columns: ColumnDef<TrainingRecord>[] = [
    { id: "day", header: "Day", accessorKey: "day", sortable: true, cell: (r) => fmtDay(r.day) },
    {
      id: "topic",
      header: "Topic",
      minWidth: 220,
      accessorFn: (r) => `${r.topic} ${r.recordId}`,
      cell: (r) => (
        <div>
          <div className="font-semibold">{r.topic}</div>
          <div className="font-mono text-[12px] text-mute">{r.recordId}</div>
        </div>
      ),
    },
    {
      id: "who",
      header: "Trained",
      accessorFn: (r) => r.vendorName ?? r.participantName ?? "",
      cell: (r) => (
        <div>
          <div>{r.vendorName ?? r.participantName}</div>
          {r.attendees.length > 0 && (
            <div className="text-[12px] text-mute">{r.attendees.join(", ")}</div>
          )}
        </div>
      ),
    },
    { id: "mode", header: "How", accessorFn: (r) => TRAINING_MODE_LABEL[r.mode] },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      cell: (r) => (
        <Pill
          tone={
            r.status === "completed" ? "verified" : r.status === "scheduled" ? "saffron" : "neutral"
          }
        >
          {TRAINING_STATUS_LABEL[r.status]}
        </Pill>
      ),
    },
    { id: "trainer", header: "Trainer", accessorFn: (r) => r.trainerName ?? "—" },
  ];
  return (
    <>
      <KCard
        title="Training"
        bodyClass="p-4"
        right={
          role && can(role, "training.record") ? (
            <Btn size="sm" onClick={() => setAdding(true)}>
              <Plus size={15} aria-hidden />
              Record training
            </Btn>
          ) : undefined
        }
      >
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data ?? []}
            columns={columns}
            keyExtractor={(r) => r.recordId}
            loading={q.isPending}
            emptyTitle="No training records"
          />
        )}
      </KCard>
      {adding && <RecordDialog onClose={() => setAdding(false)} />}
      {role && can(role, "training.manage") && <TrainingTopics />}
    </>
  );
}

/** Topics list for Admin / Operations: add, rename, switch off or on (with a reason). */
function TrainingTopics() {
  const q = useTopics();
  const [editing, setEditing] = useState<TrainingTopic | "new" | null>(null);
  const [toggling, setToggling] = useState<TrainingTopic | null>(null);
  const columns: ColumnDef<TrainingTopic>[] = [
    {
      id: "name",
      header: "Topic",
      minWidth: 220,
      accessorFn: (t) => `${t.name} ${t.topicId}`,
      sortable: true,
      cell: (t) => (
        <div>
          <div className="font-semibold">{t.name}</div>
          <div className="font-mono text-[12px] text-mute">{t.topicId}</div>
        </div>
      ),
    },
    { id: "audience", header: "For", accessorFn: (t) => TRAINING_AUDIENCE_LABEL[t.audience] },
    { id: "sessions", header: "Sessions", accessorKey: "sessions", align: "right", sortable: true },
    {
      id: "active",
      header: "Status",
      accessorFn: (t) => (t.active ? "Active" : "Off"),
      cell: (t) => (
        <Pill tone={t.active ? "verified" : "neutral"}>{t.active ? "Active" : "Off"}</Pill>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: (t) => (
        <div className="flex justify-end gap-2">
          <Btn size="sm" variant="ghost" onClick={() => setEditing(t)}>
            Edit
          </Btn>
          <Btn size="sm" variant="ghost" onClick={() => setToggling(t)}>
            {t.active ? "Switch off" : "Switch on"}
          </Btn>
        </div>
      ),
    },
  ];
  return (
    <>
      <KCard
        title="Training topics"
        className="mt-4"
        bodyClass="p-4"
        right={
          <Btn size="sm" onClick={() => setEditing("new")}>
            <Plus size={15} aria-hidden />
            Add topic
          </Btn>
        }
      >
        {q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <DataTable
            data={q.data ?? []}
            columns={columns}
            keyExtractor={(t) => t.topicId}
            loading={q.isPending}
            emptyTitle="No topics yet"
          />
        )}
      </KCard>
      {editing && (
        <TopicDialog topic={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
      {toggling && <ToggleTopicDialog topic={toggling} onClose={() => setToggling(null)} />}
    </>
  );
}

function TopicDialog({ topic, onClose }: { topic: TrainingTopic | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: topic?.name ?? "",
    audience: topic?.audience ?? "",
    description: topic?.description ?? "",
    reason: "",
  });
  const save = useMutation({
    mutationFn: () =>
      topic
        ? api(`/training/topics/${topic.topicId}`, {
            method: "PATCH",
            body: { name: f.name, description: f.description, reason: f.reason },
          })
        : api<{ topicId: string }>("/training/topics", {
            body: { name: f.name, audience: f.audience, description: f.description },
          }),
    onSuccess: () => {
      toast.success(topic ? "Topic saved" : "Topic added");
      void qc.invalidateQueries({ queryKey: ["training"] });
      onClose();
    },
  });
  const p = save.error ? problemsOf(save.error) : undefined;
  return (
    <FormDialog
      title={topic ? `Edit ${topic.topicId}` : "Add topic"}
      action="Save"
      busy={save.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => save.mutate()}
    >
      <Field
        id="trt-name"
        label="Name"
        required
        value={f.name}
        onChange={(e) => setF({ ...f, name: e.target.value })}
        error={p?.fields["name"]}
      />
      {!topic && (
        <SelectField
          id="trt-audience"
          label="For"
          required
          empty="Select"
          value={f.audience}
          onChange={(v) => setF({ ...f, audience: v })}
          options={TRAINING_AUDIENCES.map((a) => ({ value: a, label: TRAINING_AUDIENCE_LABEL[a] }))}
          error={p?.fields["audience"]}
        />
      )}
      <AreaField
        id="trt-desc"
        label="Description"
        value={f.description}
        onChange={(v) => setF({ ...f, description: v })}
        error={p?.fields["description"]}
      />
      {topic && (
        <Field
          id="trt-reason"
          label="Reason for the change"
          required
          value={f.reason}
          onChange={(e) => setF({ ...f, reason: e.target.value })}
          error={p?.fields["reason"]}
        />
      )}
    </FormDialog>
  );
}

function ToggleTopicDialog({ topic, onClose }: { topic: TrainingTopic; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api(`/training/topics/${topic.topicId}`, {
        method: "PATCH",
        body: { active: !topic.active, reason },
      }),
    onSuccess: () => {
      toast.success(topic.active ? "Topic switched off" : "Topic switched on");
      void qc.invalidateQueries({ queryKey: ["training"] });
      onClose();
    },
  });
  const p = save.error ? problemsOf(save.error) : undefined;
  return (
    <FormDialog
      title={`${topic.active ? "Switch off" : "Switch on"} ${topic.name}`}
      action={topic.active ? "Switch off" : "Switch on"}
      danger={topic.active}
      busy={save.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => save.mutate()}
    >
      <Field
        id="trt-toggle-reason"
        label="Reason"
        required
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={p?.fields["reason"]}
      />
    </FormDialog>
  );
}

function RecordDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const topics = (useTopics().data ?? []).filter((t) => t.active);
  const [f, setF] = useState({
    topicId: "",
    target: "",
    attendees: "",
    day: todayIST(),
    mode: "in_person",
  });
  const topic = topics.find((t) => t.topicId === f.topicId);
  const save = useMutation({
    mutationFn: () =>
      api<TrainingRecord>("/training/records", {
        body: {
          topicId: f.topicId,
          vendorId: topic?.audience === "vendor" ? f.target.trim().toUpperCase() : null,
          participantId: topic?.audience === "staff" ? f.target.trim().toUpperCase() : null,
          attendees: f.attendees
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          day: f.day,
          mode: f.mode,
        },
      }),
    onSuccess: (r) => {
      toast.success(`Recorded ${r.recordId}`);
      void qc.invalidateQueries({ queryKey: ["training"] });
      onClose();
    },
  });
  const p = save.error ? problemsOf(save.error) : undefined;
  return (
    <FormDialog
      title="Record training"
      action="Save"
      busy={save.isPending}
      error={p?.message}
      onClose={onClose}
      onSubmit={() => save.mutate()}
    >
      <SelectField
        id="trn-topic"
        label="Topic"
        required
        empty="Select"
        value={f.topicId}
        onChange={(v) => setF({ ...f, topicId: v })}
        options={topics.map((t) => ({
          value: t.topicId,
          label: `${t.name} (${t.audience === "vendor" ? "vendors" : "employees"})`,
        }))}
        error={p?.fields["topicId"]}
      />
      <Field
        id="trn-target"
        label={topic?.audience === "staff" ? "Employee ID (USR-)" : "Vendor ID (VND-)"}
        required
        value={f.target}
        onChange={(e) => setF({ ...f, target: e.target.value })}
        error={p?.fields["vendorId"] ?? p?.fields["participantId"]}
      />
      {topic?.audience !== "staff" && (
        <Field
          id="trn-people"
          label="People trained (comma separated)"
          value={f.attendees}
          onChange={(e) => setF({ ...f, attendees: e.target.value })}
          error={p?.fields["attendees"]}
        />
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          id="trn-day"
          label="Day"
          type="date"
          required
          value={f.day}
          max={todayIST()}
          onChange={(e) => setF({ ...f, day: e.target.value })}
          error={p?.fields["day"]}
        />
        <SelectField
          id="trn-mode"
          label="How"
          value={f.mode}
          onChange={(v) => setF({ ...f, mode: v })}
          options={TRAINING_MODES.map((m) => ({ value: m, label: TRAINING_MODE_LABEL[m] }))}
        />
      </div>
    </FormDialog>
  );
}
