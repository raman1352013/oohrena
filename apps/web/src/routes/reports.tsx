import { Navigate, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  LEAD_SOURCE_LABEL,
  ROLE_LABELS,
  type LeadSource,
  type Role,
  type VendorRole,
} from "@oohrena/shared";
import { VendorShell } from "@/components/app/vendor/VendorShell";
import { useState } from "react";
import { Download } from "lucide-react";
import { dayRange, fmtDate, fmtDay, inr, valueText } from "@/lib/format";
import { REPORT_TABS, reportTabsFor, type ReportTab } from "@/lib/admin-access";
import { ROLE_HOME, isAdminSide, useCurrentUser } from "@/lib/auth";
import { CityFilter } from "@/components/app/admin/CityFilter";
import { AdminShell } from "@/components/app/admin/AdminShell";
import { useMyBookings } from "@/lib/deals-api";
import {
  reportDownloadUrl,
  useAuditLogs,
  useExceptionsReport,
  useFunnelReport,
  useRevenueReport,
  useVendorPerformance,
  type AuditLogItem,
  type RevenueReportView,
} from "@/lib/reports-api";
import { assetUrl, fieldLabel } from "@/lib/api";
import { Btn, Empty, KCard, Loading, Pill, Row, Stats, Tabs } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ProofReportList } from "@/components/app/Verification";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** A percentage, or "No data yet" when there was nothing to count. */
const pct = (n: number | null) => (n === null ? "No data yet" : `${n}%`);

export const Route = createFileRoute("/reports")({
  // Live test 17 Dec (A23): the open report tab lives in the URL, so reload keeps it.
  validateSearch: (s: Record<string, unknown>): { tab?: ReportTab | undefined } =>
    REPORT_TABS.some((t) => t.id === s["tab"]) ? { tab: s["tab"] as ReportTab } : {},
  head: () => ({
    meta: [{ title: "Reports — OOHRENA" }],
  }),
  component: ReportsScreen,
});

const pageCls = "max-w-[1216px] mx-auto px-4 md:px-8 py-6 space-y-5";

/** PDF + CSV links for one report. */
function Downloads({ pdf, csv }: { pdf: string; csv: string }) {
  return (
    <div className="flex gap-2">
      {(
        [
          ["PDF", pdf],
          ["CSV", csv],
        ] as const
      ).map(([label, href]) => (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="h-9 px-3 rounded-lg border border-line bg-card text-ink hover:bg-canvas text-[13px] font-semibold inline-flex items-center gap-1.5"
        >
          <Download size={13} /> {label}
        </a>
      ))}
    </div>
  );
}

const reportLinks = (report: string) => ({
  pdf: reportDownloadUrl(report, "pdf"),
  csv: reportDownloadUrl(report, "csv"),
});

function ReportsScreen() {
  const session = useCurrentUser();
  const role = session.data?.role;

  // AuthGate only renders this page for signed-in users; wait for the role before choosing a view.
  if (!role) return <Loading />;
  if (role === "client") {
    return <ClientReportsView />;
  }
  if (role === "vendor") {
    // Live test 17 Dec (V9): reports open inside the vendor layout.
    return (
      <VendorShell tab="reports" vendorRole={(session.data?.vendorRole ?? "owner") as VendorRole}>
        <VendorReportsView />
      </VendorShell>
    );
  }
  if (role === "growth_partner") {
    // PT4: partners have no reports; the menu no longer links here.
    return <Navigate to="/partner" replace />;
  }
  const tabs = reportTabsFor(session.data!);
  if (!tabs.length) return <Navigate to={ROLE_HOME[role]} replace />;
  return isAdminSide(role) ? (
    <AdminShell tab="inbox">
      <AdminReportsView tabs={tabs} />
    </AdminShell>
  ) : (
    <AdminReportsView tabs={tabs} />
  );
}

/* ========================================================================== */
/* Client View: Own Campaigns & Dossiers                                      */
/* ========================================================================== */

function ClientReportsView() {
  const bookings = useMyBookings();
  const rows = bookings.data ?? [];

  const cols: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "bookingId",
      header: "Booking ID",
      accessorKey: "bookingId",
      sortable: true,
      className: "font-mono text-[12px] font-semibold whitespace-nowrap",
    },
    {
      id: "sites",
      header: "Campaign & Sites",
      accessorFn: (b) => b.items.map((i) => i.title).join(", "),
      sortable: true,
      cell: (b) => (
        <div>
          <div className="line-clamp-1 font-medium">{b.items.map((i) => i.title).join(", ")}</div>
          <div className="text-[12px] text-mute">{dayRange(b.start, b.end)}</div>
        </div>
      ),
    },
    {
      id: "total",
      header: "Total",
      align: "right",
      accessorKey: "total",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (b) => inr(b.total),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (b) => (
        <Pill
          tone={
            b.status === "completed" ? "verified" : b.status === "cancelled" ? "danger" : "neutral"
          }
        >
          {b.status}
        </Pill>
      ),
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (b) =>
        b.campaignId ? (
          <div className="inline-flex items-center gap-2 justify-end">
            <a
              href={`/print/dossier/${b.campaignId}`}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3 text-[13px] font-semibold text-mute hover:text-ink inline-flex items-center"
            >
              Open
            </a>
            <Downloads
              pdf={assetUrl(`/api/v1/reports/client-campaign/${b.campaignId}?format=pdf`)}
              csv={assetUrl(`/api/v1/reports/client-campaign/${b.campaignId}?format=csv`)}
            />
          </div>
        ) : (
          <Pill>Not started</Pill>
        ),
    },
  ];

  return (
    <main className={pageCls}>
      <h1 className="text-[22px] font-semibold">Reports</h1>
      <KCard title="Campaigns" bodyClass="p-4">
        {bookings.isError ? (
          <div role="alert" className="p-8 text-center text-destructive text-[13px]">
            {bookings.error.message}
          </div>
        ) : (
          <DataTable
            data={rows}
            columns={cols}
            keyExtractor={(b) => b.bookingId}
            loading={bookings.isPending}
            emptyTitle="No campaigns"
            searchPlaceholder="Search booking or site..."
            exportable
            exportFilename="my-campaign-reports.csv"
          />
        )}
      </KCard>
      <KCard title="Proof reports" bodyClass="px-5">
        <ProofReportList audience="client" />
      </KCard>
    </main>
  );
}

/* ========================================================================== */
/* Vendor View: Own Performance & Proof Timeliness                            */
/* ========================================================================== */

function VendorReportsView() {
  const perf = useVendorPerformance();
  const row = perf.data?.[0];

  return (
    <main className={pageCls}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold">Performance</h1>
        <Downloads {...reportLinks("vendor-performance")} />
      </div>

      {perf.isPending ? (
        <Loading />
      ) : !row ? (
        <KCard>
          <Empty title="No performance data" />
        </KCard>
      ) : (
        <Stats
          items={[
            { label: "Proofs on time", value: pct(row.proofTimelinessPct) },
            {
              label: "Proofs rejected",
              value: pct(row.proofRejectionRatePct),
              tone: (row.proofRejectionRatePct ?? 0) > 10 ? "danger" : undefined,
            },
            {
              label: "Hold response",
              value: row.holdResponseTimeMin !== null ? `${row.holdResponseTimeMin} min` : "—",
            },
            {
              label: "Work orders done",
              value: `${row.workOrdersCompleted} / ${row.workOrdersTotal}`,
            },
          ]}
        />
      )}
    </main>
  );
}

/* ========================================================================== */
/* Admin & Finance View: Control Tower Reports & Audit Trail                  */
/* ========================================================================== */

function AdminReportsView({ tabs }: { tabs: ReturnType<typeof reportTabsFor> }) {
  const asked = Route.useSearch().tab;
  const tab = tabs.find((t) => t.id === asked)?.id ?? tabs[0]!.id;
  const nav = useNavigate({ from: "/reports" });
  const setTab = (t: ReportTab) => void nav({ search: { tab: t }, replace: true });

  return (
    <main className={pageCls}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold">Reports</h1>
        {tab !== "audit" && <CityFilter />}
      </div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === "funnel" && <FunnelReportTab />}
      {tab === "revenue" && <RevenueReportTab />}
      {tab === "exceptions" && <ExceptionsReportTab />}
      {tab === "vendors" && <VendorPerformanceTab />}
      {tab === "proofs" && (
        <KCard title="Proof reports" bodyClass="px-5">
          <ProofReportList audience="staff" />
        </KCard>
      )}
      {tab === "audit" && <AuditSearchTab />}
    </main>
  );
}

/* ---------- 1. Funnel Tab ---------- */
function FunnelReportTab() {
  const funnel = useFunnelReport();
  const d = funnel.data;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Downloads {...reportLinks("funnel")} />
      </div>

      {funnel.isPending ? (
        <Loading />
      ) : !d ? (
        <Empty title="No funnel data" />
      ) : (
        <>
          <Stats
            items={[
              { label: "Inquiries", value: d.totalLeads },
              { label: "Quoted", value: d.quotedLeads },
              { label: "Won", value: d.wonLeads, tone: "verified" },
              { label: "Completed", value: d.completedLeads },
              { label: "Win rate", value: `${d.conversion.overallWonPct}%` },
            ]}
          />

          <KCard title="By source" bodyClass="p-4">
            <DataTable
              data={d.bySource}
              keyExtractor={(s) => s.source}
              defaultPageSize={10}
              emptyTitle="No inquiries"
              searchPlaceholder="Search source..."
              exportable
              exportFilename="funnel-by-source.csv"
              columns={[
                {
                  id: "source",
                  header: "Source",
                  accessorFn: (s) => LEAD_SOURCE_LABEL[s.source as LeadSource] ?? s.source,
                  sortable: true,
                  filterable: true,
                  className: "font-semibold",
                  cell: (s) => LEAD_SOURCE_LABEL[s.source as LeadSource] ?? s.source,
                },
                {
                  id: "leads",
                  header: "Inquiries",
                  accessorKey: "leads",
                  sortable: true,
                  className: "tabular-nums",
                },
                {
                  id: "quoted",
                  header: "Quoted",
                  accessorKey: "quoted",
                  sortable: true,
                  className: "tabular-nums",
                },
                {
                  id: "won",
                  header: "Won",
                  accessorKey: "won",
                  sortable: true,
                  className: "text-verified font-medium tabular-nums",
                },
                {
                  id: "completed",
                  header: "Completed",
                  accessorKey: "completed",
                  sortable: true,
                  className: "tabular-nums",
                },
                {
                  id: "conversionPct",
                  header: "Win rate",
                  accessorKey: "conversionPct",
                  sortable: true,
                  className: "font-bold tabular-nums",
                  cell: (s) => `${s.conversionPct}%`,
                },
              ]}
            />
          </KCard>
        </>
      )}
    </div>
  );
}

/* ---------- 2. Revenue Tab ---------- */
/** The month's gross margin, counted like the reconciliation of each booking. */
const margin = (m: RevenueReportView["byMonth"][number]) =>
  m.commission + m.serviceFee + m.cancellationFee - m.cancelledCost;

function RevenueReportTab() {
  const rev = useRevenueReport();
  const d = rev.data;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Downloads {...reportLinks("revenue")} />
      </div>

      {rev.isPending ? (
        <Loading />
      ) : !d ? (
        <Empty title="No revenue recorded" />
      ) : (
        <>
          <Stats
            items={[
              { label: "Booking value", value: inr(d.bookingValue) },
              { label: "Service fee", value: inr(d.serviceFee) },
              { label: "Commission", value: inr(d.commission) },
              { label: "Cancellation fees", value: inr(d.cancellationFee) },
              { label: "Cost of cancelled campaigns", value: inr(d.cancelledCost) },
              { label: "Received (verified)", value: inr(d.received) },
              { label: "Refunded", value: inr(d.refunds) },
              { label: "Net GST", value: inr(d.netGst) },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <KCard title="By month" bodyClass="p-4">
              <DataTable
                data={d.byMonth}
                keyExtractor={(m) => m.month}
                defaultPageSize={5}
                emptyTitle="No bookings"
                searchPlaceholder="Search month..."
                columns={[
                  {
                    id: "month",
                    header: "Month",
                    accessorKey: "month",
                    sortable: true,
                    filterable: true,
                    className: "font-mono",
                  },
                  {
                    id: "bookingValue",
                    header: "Value",
                    align: "right",
                    accessorKey: "bookingValue",
                    sortable: true,
                    className: "tabular-nums",
                    cell: (m) => inr(m.bookingValue),
                  },
                  {
                    id: "margin",
                    header: "Margin",
                    accessorFn: margin,
                    sortable: true,
                    className: "font-medium tabular-nums",
                    cell: (m) => (
                      <span className={margin(m) < 0 ? "text-destructive" : "text-verified"}>
                        {inr(margin(m))}
                      </span>
                    ),
                  },
                  {
                    id: "gst",
                    header: "GST",
                    accessorKey: "gst",
                    sortable: true,
                    className: "tabular-nums",
                    cell: (m) => inr(m.gst),
                  },
                ]}
              />
            </KCard>

            <KCard title="By city" bodyClass="p-4">
              <DataTable
                data={d.byCity}
                keyExtractor={(c) => c.city}
                defaultPageSize={5}
                emptyTitle="No bookings"
                searchPlaceholder="Search city..."
                columns={[
                  {
                    id: "city",
                    header: "City",
                    accessorKey: "city",
                    sortable: true,
                    filterable: true,
                    className: "font-semibold",
                  },
                  {
                    id: "count",
                    header: "Sites",
                    accessorKey: "count",
                    sortable: true,
                    className: "tabular-nums",
                  },
                  {
                    id: "bookingValue",
                    header: "Value",
                    accessorKey: "bookingValue",
                    sortable: true,
                    className: "tabular-nums font-medium",
                    cell: (c) => inr(c.bookingValue),
                  },
                ]}
              />
            </KCard>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- 3. Exceptions Tab ---------- */
function ExceptionsReportTab() {
  const ex = useExceptionsReport();
  const d = ex.data;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Downloads {...reportLinks("exceptions")} />
      </div>

      {ex.isPending ? (
        <Loading />
      ) : !d ? (
        <Empty title="No exceptions data" />
      ) : (
        <div className="space-y-4">
          <Stats
            items={[
              {
                label: "Inquiries older than 24h",
                value: d.counts.staleLeads,
                tone: d.counts.staleLeads ? "danger" : undefined,
              },
              {
                label: "Overdue proofs",
                value: d.counts.overdueProofs,
                tone: d.counts.overdueProofs ? "danger" : undefined,
              },
              {
                label: "Overdue invoices",
                value: d.counts.unpaidInvoices,
                tone: d.counts.unpaidInvoices ? "danger" : undefined,
              },
              { label: "Holds expiring", value: d.counts.holdsExpiring },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <KCard title="Overdue proofs" bodyClass="p-4">
              <DataTable
                data={d.overdueProofs}
                keyExtractor={(p) => p.scheduleId}
                defaultPageSize={5}
                emptyTitle="No overdue proofs"
                searchPlaceholder="Search work order or site..."
                columns={[
                  {
                    id: "workOrderId",
                    header: "Work Order",
                    accessorKey: "workOrderId",
                    sortable: true,
                    className: "font-mono text-[12px]",
                  },
                  {
                    id: "inventoryId",
                    header: "Site",
                    accessorKey: "inventoryId",
                    sortable: true,
                    filterable: true,
                    className: "font-mono text-[12px]",
                  },
                  {
                    id: "dueDate",
                    header: "Due",
                    accessorKey: "dueDate",
                    sortable: true,
                    className: "text-destructive font-medium whitespace-nowrap",
                    cell: (p) => fmtDay(p.dueDate),
                  },
                ]}
              />
            </KCard>

            <KCard title="Overdue invoices" bodyClass="p-4">
              <DataTable
                data={d.unpaidInvoices}
                keyExtractor={(i) => i.invoiceId}
                defaultPageSize={5}
                emptyTitle="No overdue invoices"
                searchPlaceholder="Search invoice or booking..."
                columns={[
                  {
                    id: "invoiceId",
                    header: "Invoice",
                    accessorKey: "invoiceId",
                    sortable: true,
                    className: "font-mono text-[12px]",
                  },
                  {
                    id: "bookingId",
                    header: "Booking",
                    accessorKey: "bookingId",
                    sortable: true,
                    className: "font-mono text-[12px]",
                  },
                  {
                    id: "total",
                    header: "Total",
                    accessorKey: "total",
                    sortable: true,
                    className: "font-semibold tabular-nums whitespace-nowrap",
                    cell: (i) => inr(i.total),
                  },
                  {
                    id: "dueDate",
                    header: "Due",
                    accessorKey: "dueDate",
                    sortable: true,
                    className: "text-mute text-[12px] whitespace-nowrap",
                    cell: (i) => fmtDay(i.dueDate),
                  },
                ]}
              />
            </KCard>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 4. Vendor Performance Tab ---------- */
function VendorPerformanceTab() {
  const perf = useVendorPerformance();
  const rows = perf.data ?? [];
  const cols: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "vendor",
      header: "Vendor",
      accessorFn: (r) => `${r.legalName} ${r.vendorId}`,
      sortable: true,
      cell: (r) => (
        <div>
          <div className="font-semibold">{r.legalName}</div>
          <div className="font-mono text-[11px] text-mute">{r.vendorId}</div>
        </div>
      ),
    },
    {
      id: "city",
      header: "City",
      accessorKey: "city",
      sortable: true,
      filterable: true,
    },
    {
      id: "holdResponseTimeMin",
      header: "Hold response",
      accessorKey: "holdResponseTimeMin",
      sortable: true,
      className: "tabular-nums whitespace-nowrap",
      cell: (r) => (r.holdResponseTimeMin !== null ? `${r.holdResponseTimeMin} min` : "—"),
    },
    {
      id: "proofTimelinessPct",
      header: "Proofs on time",
      accessorKey: "proofTimelinessPct",
      sortable: true,
      className: "font-medium tabular-nums",
      cell: (r) => pct(r.proofTimelinessPct),
    },
    {
      id: "proofRejectionRatePct",
      header: "Proofs rejected",
      accessorKey: "proofRejectionRatePct",
      sortable: true,
      className: "tabular-nums",
      cell: (r) => (
        <span className={(r.proofRejectionRatePct ?? 0) > 10 ? "text-destructive font-medium" : ""}>
          {pct(r.proofRejectionRatePct)}
        </span>
      ),
    },
    {
      id: "issuesCount",
      header: "Issues",
      accessorKey: "issuesCount",
      sortable: true,
      className: "tabular-nums",
    },
    {
      id: "workOrders",
      header: "Work orders",
      accessorKey: "workOrdersCompleted",
      sortable: true,
      className: "tabular-nums whitespace-nowrap",
      cell: (r) => `${r.workOrdersCompleted} / ${r.workOrdersTotal}`,
    },
    {
      id: "listings",
      header: "Listings",
      accessorKey: "listingsApproved",
      sortable: true,
      className: "tabular-nums whitespace-nowrap",
      cell: (r) => `${r.listingsApproved} / ${r.listingsRejected}`,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Downloads {...reportLinks("vendor-performance")} />
      </div>

      <KCard title="Vendor performance" bodyClass="p-4">
        <DataTable
          data={rows}
          columns={cols}
          keyExtractor={(r) => r.vendorId}
          loading={perf.isPending}
          emptyTitle="No vendors"
          searchPlaceholder="Search vendor or city..."
          exportable
          exportFilename="vendor-performance.csv"
        />
      </KCard>
    </div>
  );
}

/* ---------- 5. Audit Search & Export Tab ---------- */
function AuditSearchTab() {
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [entityId, setEntityId] = useState("");
  const [userId, setUserId] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditLogItem | null>(null);
  const pageSize = 50;

  const logs = useAuditLogs({
    action: action.trim() || undefined,
    entity: entity.trim() || undefined,
    entityId: entityId.trim() || undefined,
    userId: userId.trim() || undefined,
    page,
    pageSize,
  });

  const exportUrl = (fmt: "csv" | "pdf") => {
    const q = new URLSearchParams();
    q.set("format", fmt);
    if (action.trim()) q.set("action", action.trim());
    if (entity.trim()) q.set("entity", entity.trim());
    if (entityId.trim()) q.set("entityId", entityId.trim());
    if (userId.trim()) q.set("userId", userId.trim());
    return assetUrl(`/api/v1/audit-logs?${q.toString()}`);
  };

  const rows = logs.data?.items ?? [];
  const total = logs.data?.total ?? 0;
  const totalServerPages = Math.max(1, Math.ceil(total / pageSize));

  const cols: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "at",
      header: "Timestamp",
      accessorKey: "at",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (i) => fmtDate(i.at),
    },
    {
      id: "action",
      header: "Action",
      accessorKey: "action",
      sortable: true,
      filterable: true,
      className: "font-semibold",
    },
    {
      id: "entity",
      header: "Entity",
      accessorKey: "entity",
      sortable: true,
      filterable: true,
      cell: (i) => (
        <span className="font-mono text-[11px] bg-muted px-1.5 py-0.5 rounded text-mute">
          {i.entity}:{i.entityId ?? "—"}
        </span>
      ),
    },
    {
      id: "role",
      header: "Role",
      accessorFn: (i) => (i.role ? (ROLE_LABELS[i.role as Role] ?? i.role) : "System"),
      sortable: true,
      filterable: true,
      cell: (i) =>
        i.role ? (
          <Pill>{ROLE_LABELS[i.role as Role] ?? i.role}</Pill>
        ) : (
          <span className="text-mute">—</span>
        ),
    },
    {
      id: "actor",
      header: "Actor & Reason",
      accessorFn: (i) =>
        `${i.userName ?? ""} ${i.userId ?? "system"} ${i.ip ?? ""} ${i.reason ?? ""}`,
      sortable: true,
      cell: (i) => (
        <div className="text-[12px] text-mute">
          {i.userName && <span className="text-ink">{i.userName} </span>}
          <span className="font-mono text-ink">{i.userId ?? "system"}</span>
          {i.ip && ` · ${i.ip}`}
          {i.reason && ` · “${i.reason}”`}
        </div>
      ),
    },
    {
      id: "open",
      header: "",
      cell: (i) => (
        <Btn variant="secondary" size="sm" onClick={() => setOpen(i)}>
          Details
        </Btn>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["Action", action, setAction],
            ["Entity", entity, setEntity],
            ["Record ID", entityId, setEntityId],
            ["User ID", userId, setUserId],
          ] as const
        ).map(([label, value, set]) => (
          <Input
            key={label}
            aria-label={label}
            placeholder={label}
            value={value}
            onChange={(e) => {
              set(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full sm:w-44 bg-card"
          />
        ))}
        <div className="sm:ml-auto">
          <Downloads pdf={exportUrl("pdf")} csv={exportUrl("csv")} />
        </div>
      </div>

      <KCard
        title={`Audit log${total > 0 ? ` (${total} total)` : ""}`}
        bodyClass="p-4 space-y-3"
        right={
          totalServerPages > 1 ? (
            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-mute">
                Server batch {page} / {totalServerPages}
              </span>
              <Btn
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev batch
              </Btn>
              <Btn
                variant="secondary"
                size="sm"
                disabled={page >= totalServerPages}
                onClick={() => setPage((p) => Math.min(totalServerPages, p + 1))}
              >
                Next batch
              </Btn>
            </div>
          ) : undefined
        }
      >
        <DataTable
          data={rows}
          columns={cols}
          keyExtractor={(i) => i.logId}
          loading={logs.isPending}
          defaultPageSize={10}
          emptyTitle="No audit records"
          searchPlaceholder="Filter loaded logs..."
          exportable
          exportFilename="audit-logs.csv"
        />
      </KCard>
      {open && <AuditDetails i={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

const valuesOf = (v: unknown): Record<string, unknown> => {
  if (v === null || v === undefined) return {};
  return typeof v === "object" && !Array.isArray(v) ? { ...v } : { value: v };
};

/** One entry in full: who, when, which record, the reason, and every value before and after. */
function AuditDetails({ i, onClose }: { i: AuditLogItem; onClose: () => void }) {
  const before = valuesOf(i.before);
  const after = valuesOf(i.after);
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{i.action}</DialogTitle>
        </DialogHeader>
        <div className="divide-y divide-line">
          <Row k="Time" v={fmtDate(i.at)} />
          <Row k="User" v={[i.userName, i.userId ?? "System"].filter(Boolean).join(" · ")} />
          {i.role && <Row k="Role" v={ROLE_LABELS[i.role as Role] ?? i.role} />}
          <Row k="Record" v={[i.entityId, fieldLabel(i.entity)].filter(Boolean).join(" · ")} />
          {i.reason && <Row k="Reason" v={i.reason} />}
          {i.ip && <Row k="IP address" v={i.ip} />}
        </div>
        {fields.length > 0 && (
          <DataTable
            data={fields}
            keyExtractor={(f) => f}
            defaultPageSize={25}
            columns={[
              {
                id: "field",
                header: "Field",
                accessorFn: (f) => fieldLabel(f),
                className: "text-[12px]",
              },
              {
                id: "before",
                header: "Before",
                accessorFn: (f) => valueText(before[f]),
                className: "text-mute break-words [overflow-wrap:anywhere] text-[12px]",
              },
              {
                id: "after",
                header: "After",
                accessorFn: (f) => valueText(after[f]),
                className: "break-words [overflow-wrap:anywhere] text-[12px]",
              },
            ]}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
