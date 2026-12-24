import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  DAILY_FIGURE_LABEL,
  todayIST,
  type DailyFigures,
  type DailyReportItem,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { AreaField, problemsOf } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Notice, Pill, Stats } from "@/components/app/kit";
import { ApiError } from "@/lib/api";
import { useCan, useSession } from "@/lib/auth";
import { fmtDate, fmtDay } from "@/lib/format";
import { useDailyReports, useMyDailyReport, useSendDailyReport } from "@/lib/tasks-api";

const FIGURES = Object.keys(DAILY_FIGURE_LABEL) as (keyof DailyFigures)[];

/** My report of today, and for a manager the team's reports of any day. */
export function DailyReports() {
  const role = useSession().data?.role;
  if (!role) return <Loading />;
  const writes = role !== "founder" && role !== "director";
  return (
    <div className="space-y-5">
      {writes && <MyReport />}
      <TeamReports />
    </div>
  );
}

function MyReport() {
  const q = useMyDailyReport();
  const send = useSendDailyReport();
  const [f, setF] = useState({ summary: "", problems: "", plan: "" });
  const sent = q.data?.report;
  useEffect(() => {
    if (sent)
      setF({ summary: sent.summary ?? "", problems: sent.problems ?? "", plan: sent.plan ?? "" });
  }, [sent]);
  if (q.isPending) return <Loading />;
  if (q.isError)
    return (
      <KCard>
        <Empty title={q.error.message} />
      </KCard>
    );
  const p = send.error ? problemsOf(send.error) : undefined;
  return (
    <KCard
      title={`My report · ${fmtDay(q.data.day)}`}
      right={sent ? <Pill tone="verified">Sent {fmtDate(sent.submittedAt)}</Pill> : undefined}
      bodyClass="p-5 space-y-4"
    >
      <Stats
        items={FIGURES.map((k) => ({ label: DAILY_FIGURE_LABEL[k], value: q.data.figures[k] }))}
      />
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate(f, { onSuccess: () => toast.success("Report sent") });
        }}
      >
        <AreaField
          id="report-summary"
          label="What I did today"
          required
          value={f.summary}
          onChange={(summary) => setF({ ...f, summary })}
          error={p?.fields["summary"]}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AreaField
            id="report-problems"
            label="Problems"
            value={f.problems}
            onChange={(problems) => setF({ ...f, problems })}
            error={p?.fields["problems"]}
          />
          <AreaField
            id="report-plan"
            label="Plan for tomorrow"
            value={f.plan}
            onChange={(plan) => setF({ ...f, plan })}
            error={p?.fields["plan"]}
          />
        </div>
        {p && !Object.keys(p.fields).length && <Notice tone="hold">{p.message}</Notice>}
        <div className="flex justify-end">
          <Btn type="submit" loading={send.isPending}>
            {sent ? "Send again" : "Send"}
          </Btn>
        </div>
      </form>
    </KCard>
  );
}

function TeamReports() {
  const [day, setDay] = useState(todayIST());
  const q = useDailyReports(day);
  const all = useCan("dailyreports.read");
  // Only a manager has a team; for everybody else there is nothing to show.
  if (!all && (q.isPending || (q.error instanceof ApiError && q.error.status === 403))) return null;
  const items = q.data?.items ?? [];
  const sent = items.filter((r) => r.reportId).length;
  const columns: ColumnDef<DailyReportItem>[] = [
    {
      id: "person",
      header: "Person",
      minWidth: 170,
      accessorKey: "fullName",
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-semibold">{r.fullName}</div>
          <div className="text-[12px] text-mute">
            {[r.designation, r.cities.join(", ")].filter(Boolean).join(" · ")}
          </div>
        </div>
      ),
    },
    {
      id: "sent",
      header: "Report",
      accessorFn: (r) => (r.reportId ? "Sent" : "Not sent"),
      sortable: true,
      filterable: true,
      filterOptions: ["Sent", "Not sent"].map((v) => ({ value: v, label: v })),
      cell: (r) => <SentPill r={r} />,
    },
    {
      id: "summary",
      header: "Summary",
      minWidth: 260,
      accessorFn: (r) => [r.summary, r.problems, r.plan].filter(Boolean).join(" "),
      cell: (r) => <ReportText r={r} />,
    },
    {
      id: "figures",
      header: "From records",
      minWidth: 170,
      accessorFn: (r) => figureText(r.figures),
      className: "text-[12px]",
    },
  ];
  return (
    <KCard
      title={q.data ? `Team · ${sent} of ${items.length} sent` : "Team"}
      bodyClass="p-4"
      right={
        <Field
          id="report-day"
          label="Day"
          type="date"
          max={todayIST()}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className="flex items-center gap-2 space-y-0"
        />
      }
    >
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={items}
          columns={columns}
          keyExtractor={(r) => r.userId}
          loading={q.isPending}
          emptyTitle="No people in this team"
          searchPlaceholder="Search person, report..."
          exportable
          exportFilename={`daily-reports-${day}.csv`}
          mobileCard={(r) => (
            <div className="space-y-1.5 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{r.fullName}</span>
                <SentPill r={r} />
              </div>
              <ReportText r={r} />
              <div className="text-[12px] text-mute">{figureText(r.figures)}</div>
            </div>
          )}
        />
      )}
    </KCard>
  );
}

const figureText = (x: DailyFigures) =>
  FIGURES.filter((k) => x[k])
    .map((k) => `${DAILY_FIGURE_LABEL[k]}: ${x[k]}`)
    .join(", ") || "—";
const SentPill = ({ r }: { r: DailyReportItem }) =>
  r.reportId ? (
    <Pill tone="verified">{fmtDate(r.submittedAt)}</Pill>
  ) : (
    <Pill tone="hold">Not sent</Pill>
  );
const ReportText = ({ r }: { r: DailyReportItem }) =>
  r.reportId ? (
    <div className="space-y-1 break-words">
      <div className="whitespace-pre-wrap">{r.summary}</div>
      {r.problems && <div className="text-[12px] text-destructive">Problems: {r.problems}</div>}
      {r.plan && <div className="text-[12px] text-mute">Tomorrow: {r.plan}</div>}
    </div>
  ) : (
    <span className="text-mute">—</span>
  );
