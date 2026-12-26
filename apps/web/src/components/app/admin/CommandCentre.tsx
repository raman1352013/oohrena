import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { BookOpen, ChevronRight } from "lucide-react";
import {
  CITY_STATUS_LABEL,
  METRIC_GROUPS,
  METRIC_GROUP_LABEL,
  type CityComparisonRow,
  type MetricValue,
} from "@oohrena/shared";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { Btn, Empty, KCard, Loading, Pill, Stats, type StatItem } from "@/components/app/kit";
import { canOpen, type AdminTab } from "@/lib/admin-access";
import { useSession } from "@/lib/auth";
import { fmtDate, inr } from "@/lib/format";
import { useCityComparison, useManagementOverview, useMetricSources } from "@/lib/management-api";
import { cn } from "@/lib/utils";

/** The figures at the top, in this order; a role that may not see one gets the next. */
const HEADLINE: readonly [key: string, label: string][] = [
  ["sitesLive", "Live sites"],
  ["bookingsActive", "Active bookings"],
  ["leadsNew", "New inquiries"],
  ["moneyReceived", "Received"],
  ["moneyOutstanding", "Outstanding"],
  ["vendorsApproved", "Approved vendors"],
  ["issuesOpen", "Open issues"],
  ["proofsOverdue", "Proofs overdue"],
];
const show = (m: MetricValue) =>
  m.unit === "inr" ? inr(m.value) : m.value.toLocaleString("en-IN");

/** The filter a list opens with, so that it shows the records the figure counted and no others. */
const SHOW: Readonly<Record<string, string>> = {
  staffActive: "staff",
  tasksOverdue: "overdue",
  tasksBlocked: "blocked",
  vendorsPending: "pending",
  vendorsApproved: "approved",
  vendorsRejected: "refused",
  sitesLive: "approved",
  sitesPending: "pending",
  leadsNew: "new",
  leadsOpen: "progress",
  leadsStale: "stale",
  quotesOut: "quoted",
  salesOpen: "open",
  followUpsLate: "late",
  bookingsActive: "active",
  campaignsScheduled: "scheduled",
  campaignsLive: "live",
  campaignsDone: "done",
  allClearLate: "late",
};

/** Where a figure's records are: an admin section, or the reports page. Plain text if this person can't open it. */
function TabLink({
  tab,
  metric,
  children,
  className,
}: {
  tab: string | null;
  metric: string;
  children: ReactNode;
  className?: string | undefined;
}) {
  const user = useSession().data;
  if (tab === "reports")
    return (
      <Link to="/reports" className={cn(className, "hover:bg-canvas")}>
        {children}
      </Link>
    );
  if (!tab || !user || !canOpen(user, tab)) return <div className={className}>{children}</div>;
  return (
    <Link
      to="/admin"
      search={{ tab: tab as AdminTab, show: SHOW[metric] }}
      className={cn(className, "hover:bg-canvas")}
    >
      {children}
    </Link>
  );
}

/** Priority 1: Founder, Director, Admin and City Manager overview. Every figure opens its records. */
export function CommandCentre() {
  const q = useManagementOverview();
  const [sources, setSources] = useState(false);
  if (q.isPending) return <Loading rows={6} />;
  if (q.isError)
    return (
      <KCard>
        <Empty title={q.error.message} />
      </KCard>
    );
  const d = q.data;
  const byKey = new Map(d.metrics.map((m) => [m.key, m]));
  const head = HEADLINE.flatMap(([k, label]): StatItem[] => {
    const m = byKey.get(k);
    return m ? [{ label, value: show(m), tone: m.alert ? "danger" : undefined }] : [];
  }).slice(0, 6);

  return (
    <div className="space-y-5">
      <Stats items={head} />

      <KCard
        title="Needs attention"
        bodyClass="divide-y divide-line"
        right={d.alerts.length ? <Pill tone="danger">{d.alerts.length}</Pill> : undefined}
      >
        {d.alerts.length === 0 ? (
          <Empty title="Nothing needs attention" />
        ) : (
          d.alerts.map((a) => (
            <TabLink
              key={a.key}
              tab={a.tab}
              metric={a.key}
              className="flex items-center gap-3 px-5 py-3 text-[13px]"
            >
              <span className="min-w-9 text-right font-bold tabular-nums text-destructive">
                {a.count.toLocaleString("en-IN")}
              </span>
              <span className="flex-1 text-ink">{a.text}</span>
              {a.tab && <ChevronRight size={15} className="text-mute" aria-hidden />}
            </TabLink>
          ))
        )}
      </KCard>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
        {METRIC_GROUPS.map((g) => {
          const rows = d.metrics.filter((m) => m.group === g);
          if (!rows.length) return null;
          return (
            <KCard key={g} title={METRIC_GROUP_LABEL[g]} bodyClass="divide-y divide-line">
              {rows.map((m) => (
                <TabLink
                  key={m.key}
                  tab={m.tab}
                  metric={m.key}
                  className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]"
                >
                  <span className="text-mute" title={m.source}>
                    {m.label}
                  </span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      m.alert ? "text-destructive" : "text-ink",
                    )}
                  >
                    {show(m)}
                  </span>
                </TabLink>
              ))}
            </KCard>
          );
        })}
      </div>

      {!d.cityId && d.cities.length > 1 && <CityComparison />}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-mute">
        <span>{fmtDate(d.generatedAt)}</span>
        <Btn variant="ghost" size="sm" onClick={() => setSources(true)}>
          <BookOpen size={14} />
          What each figure counts
        </Btn>
      </div>
      <SourcesDialog open={sources} onClose={() => setSources(false)} />
    </div>
  );
}

function SourcesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const q = useMetricSources(open);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>What each figure counts</DialogTitle>
        </DialogHeader>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <Empty title={q.error.message} />
        ) : (
          <dl className="divide-y divide-line text-[13px]">
            {q.data.map((m) => (
              <div key={m.key} className="py-2 grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-x-4">
                <dt className="font-medium text-ink">{m.label}</dt>
                <dd className="text-mute">{m.source}</dd>
              </div>
            ))}
          </dl>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Row = CityComparisonRow;
type CountKey =
  | "staff"
  | "vendorsApproved"
  | "vendorsPending"
  | "sitesLive"
  | "sitesPending"
  | "leads"
  | "leadsWon"
  | "campaignsRunning"
  | "proofsOverdue"
  | "openIssues";

const count = (id: CountKey, header: string, alert = false): ColumnDef<Row> => ({
  id,
  header,
  accessorKey: id,
  sortable: true,
  align: "right",
  className: "tabular-nums",
  cell: (r) => (
    <span className={cn(alert && r[id] > 0 && "text-destructive font-semibold")}>
      {r[id].toLocaleString("en-IN")}
    </span>
  ),
});

function CityComparison() {
  const q = useCityComparison();
  const rows = q.data ?? [];
  const columns: ColumnDef<Row>[] = [
    {
      id: "city",
      header: "City",
      accessorKey: "city",
      sortable: true,
      minWidth: 150,
      cell: (r) => (
        <div>
          <div className="font-semibold">
            {r.city} <span className="font-normal text-mute">{r.stateCode}</span>
          </div>
          <div className="text-[12px] text-mute">{r.managerName ?? "No city manager"}</div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      cell: (r) => (
        <Pill tone={r.status === "public" || r.status === "pilot" ? "verified" : "neutral"}>
          {CITY_STATUS_LABEL[r.status]}
        </Pill>
      ),
    },
    count("staff", "Staff"),
    count("vendorsApproved", "Vendors"),
    count("vendorsPending", "KYC pending"),
    count("sitesLive", "Live sites"),
    count("sitesPending", "Sites pending"),
    count("leads", "Inquiries"),
    count("leadsWon", "Won"),
    count("campaignsRunning", "Campaigns"),
    count("proofsOverdue", "Proofs overdue", true),
    count("openIssues", "Issues", true),
  ];
  if (rows.some((r) => r.bookingValue !== null))
    columns.push({
      id: "bookingValue",
      header: "Booking value",
      accessorKey: "bookingValue",
      sortable: true,
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      cell: (r) => (r.bookingValue === null ? "—" : inr(r.bookingValue)),
    });
  return (
    <KCard title="Cities side by side" bodyClass="p-4">
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(r) => r.cityId}
          loading={q.isPending}
          emptyTitle="No cities"
          searchPlaceholder="Search city..."
          exportable
          exportFilename="city-comparison.csv"
        />
      )}
    </KCard>
  );
}
