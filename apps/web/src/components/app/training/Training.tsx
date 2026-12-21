import { useState } from "react";
import { Plus } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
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
import { FormDialog, SelectField, problemsOf } from "@/components/app/fields";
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
    </>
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
      <div className="grid gap-3 sm:grid-cols-2">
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
