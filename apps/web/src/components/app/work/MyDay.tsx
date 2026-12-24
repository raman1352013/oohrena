import { Link } from "@tanstack/react-router";
import { CalendarClock, ClipboardList, LifeBuoy, NotebookPen, PhoneCall } from "lucide-react";
import { DAILY_FIGURE_LABEL, type DailyFigures, type TaskItem } from "@oohrena/shared";
import { Empty, KCard, Loading, Pill, Stats } from "@/components/app/kit";
import { useMyDay } from "@/lib/my-day-api";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DuePill, PriorityPill, TaskLink, TaskStatusPill } from "./TaskBits";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });

/** P3B-5, Mandate EMP-001: today's own work. Every figure opens the records it counts. */
export function MyDay() {
  const q = useMyDay();
  if (q.isError) return <Empty title={q.error.message} />;
  const d = q.data;
  if (!d) return <Loading />;
  const late = d.followUps.late.length;
  return (
    <div className="space-y-5">
      <Stats
        items={[
          {
            label: "Tasks today",
            value: d.tasks.dueToday.length + d.tasks.overdue.length,
            icon: ClipboardList,
            iconTone: "bg-navy text-white",
            alert: d.tasks.overdue.length ? `${d.tasks.overdue.length} overdue` : undefined,
          },
          {
            label: "Visits today",
            value: d.visits.length,
            icon: CalendarClock,
            iconTone: "bg-hold-soft text-hold",
          },
          {
            label: "Follow-ups",
            value: late + d.followUps.today.length,
            icon: PhoneCall,
            iconTone: "bg-saffron/15 text-saffron-deep",
            alert: late ? `${late} late` : undefined,
          },
          {
            label: "Report sent",
            value: d.dailyReport.sent ? "Yes" : "No",
            icon: NotebookPen,
            iconTone: d.dailyReport.sent ? "bg-verified-soft text-verified" : "bg-muted text-navy",
          },
          {
            label: "My tickets",
            value: d.tickets.mine,
            icon: LifeBuoy,
            iconTone: "bg-muted text-navy",
            alert: d.tickets.pastSla ? `${d.tickets.pastSla} past SLA` : undefined,
          },
        ]}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <KCard
          title="Tasks"
          bodyClass="p-4 space-y-2"
          right={
            <Link
              to="/admin"
              search={{ tab: "tasks" }}
              className="text-[13px] font-semibold text-saffron-deep hover:underline"
            >
              All tasks
            </Link>
          }
        >
          {d.tasks.overdue.length + d.tasks.dueToday.length === 0 ? (
            <Empty title="No tasks due today" />
          ) : (
            <ul className="divide-y divide-line">
              {[...d.tasks.overdue, ...d.tasks.dueToday].map((t) => (
                <TaskRow key={t.taskId} t={t} />
              ))}
            </ul>
          )}
          {(d.tasks.blocked > 0 || d.tasks.toReview > 0) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {d.tasks.blocked > 0 && <Pill tone="hold">{d.tasks.blocked} blocked</Pill>}
              {d.tasks.toReview > 0 && <Pill tone="saffron">{d.tasks.toReview} to review</Pill>}
            </div>
          )}
        </KCard>
        <KCard title="Visits today" bodyClass="p-4">
          {d.visits.length === 0 ? (
            <Empty title="No visits today" />
          ) : (
            <ul className="divide-y divide-line">
              {d.visits.map((v) => (
                <li
                  key={v.appointmentId}
                  className="py-2.5 flex items-start justify-between gap-3 text-[13px]"
                >
                  <div>
                    <Link
                      to="/admin/sales/$salesLeadId"
                      params={{ salesLeadId: v.salesLeadId }}
                      className="font-semibold hover:underline"
                    >
                      {v.businessName}
                    </Link>
                    <div className="text-[12px] text-mute">
                      {[v.purpose, v.place].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className="font-semibold">{time(v.at)}</div>
                    {v.visited ? (
                      <Pill tone="verified">Visited</Pill>
                    ) : (
                      <Pill tone="neutral">{v.status}</Pill>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </KCard>
        <KCard title="Follow-ups" bodyClass="p-4">
          {late + d.followUps.today.length === 0 ? (
            <Empty title="No follow-ups due" />
          ) : (
            <ul className="divide-y divide-line">
              {[...d.followUps.late, ...d.followUps.today].map((f) => {
                const isLate = d.followUps.late.includes(f);
                return (
                  <li
                    key={f.followUpId}
                    className="py-2.5 flex items-start justify-between gap-3 text-[13px]"
                  >
                    <div>
                      <Link
                        to="/admin/sales/$salesLeadId"
                        params={{ salesLeadId: f.salesLeadId }}
                        className="font-semibold hover:underline"
                      >
                        {f.businessName}
                      </Link>
                      {f.note && <div className="text-[12px] text-mute">{f.note}</div>}
                    </div>
                    <span
                      className={cn(
                        "whitespace-nowrap",
                        isLate && "text-destructive font-semibold",
                      )}
                    >
                      {fmtDate(f.dueAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </KCard>
        <KCard
          title="Today so far"
          bodyClass="p-4 space-y-2 text-[13px]"
          right={
            <Link
              to="/admin"
              search={{ tab: "reports-daily" }}
              className="text-[13px] font-semibold text-saffron-deep hover:underline"
            >
              Daily report
            </Link>
          }
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
            {(Object.keys(DAILY_FIGURE_LABEL) as (keyof DailyFigures)[]).map((k) => (
              <div key={k} className="flex justify-between gap-3 py-1 border-b border-line/60">
                <dt className="text-mute">{DAILY_FIGURE_LABEL[k]}</dt>
                <dd className="font-semibold">{d.figures[k]}</dd>
              </div>
            ))}
          </dl>
          <div className="text-[12px] text-mute">
            Open leads: {d.leads.open}
            {d.leads.byStage.length > 0 &&
              ` (${d.leads.byStage.map((s) => `${s.stage} ${s.n}`).join(", ")})`}
          </div>
          {d.surveys.draft + d.surveys.returned + d.surveys.submitted > 0 && (
            <Link
              to="/admin"
              search={{ tab: "surveys" }}
              className={cn(
                "block text-[12px] hover:underline",
                d.surveys.returned ? "text-destructive font-semibold" : "text-mute",
              )}
            >
              Site surveys: {d.surveys.draft} draft · {d.surveys.returned} returned ·{" "}
              {d.surveys.submitted} waiting
            </Link>
          )}
        </KCard>
      </div>
    </div>
  );
}

function TaskRow({ t }: { t: TaskItem }) {
  return (
    <li className="py-2.5 flex items-start justify-between gap-3 text-[13px]">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <TaskLink taskId={t.taskId} className="font-semibold hover:underline">
            {t.title}
          </TaskLink>
          <PriorityPill priority={t.priority} />
        </div>
        <div className="text-[12px] text-mute font-mono">{t.relatedId ?? t.taskId}</div>
      </div>
      <div className="text-right space-y-1">
        <DuePill t={t} />
        <TaskStatusPill status={t.status} />
      </div>
    </li>
  );
}
