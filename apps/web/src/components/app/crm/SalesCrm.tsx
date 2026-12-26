import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  APPOINTMENT_STATUS_LABEL,
  SALES_LEAD_KINDS,
  SALES_LEAD_KIND_LABEL,
  SALES_LEAD_STATUS_LABEL,
  SALES_SOURCE_LABEL,
  VISIT_OUTCOME_LABEL,
  scopeFor,
  todayIST,
  type AppointmentItem,
  type SalesLeadItem,
  type SalesLeadKind,
  type SalesReportRow,
  type SalesSource,
} from "@oohrena/shared";
import { Field } from "@/components/app/AuthShell";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { SelectField } from "@/components/app/fields";
import { Btn, Empty, KCard, Loading, Pill, Stats, Tabs } from "@/components/app/kit";
import { useCan, useSession } from "@/lib/auth";
import { useAppointments, useSalesLeads, useSalesReport } from "@/lib/crm-api";
import { fmtDate, inr } from "@/lib/format";
import { AddLeadDialog } from "./LeadForm";

type Section = "leads" | "appointments" | "report";
type View = "mine" | "all";

/** Sales leads (SLD-): media owners and advertisers to win. Client inquiries stay in the Inbox. */
export function SalesCrm({ show }: { show?: string | undefined } = {}) {
  const role = useSession().data?.role;
  if (!role) return <Loading />;
  return <Crm start={scopeFor(role, "crm.read") === "all" ? "all" : "mine"} show={show} />;
}

function Crm({ start, show }: { start: View; show: string | undefined }) {
  const [section, setSection] = useState<Section>("leads");
  const report = useCan("crm.report");
  return (
    <div className="space-y-5">
      <Tabs
        value={section}
        onChange={setSection}
        tabs={[
          { id: "leads", label: "Leads" },
          { id: "appointments", label: "Appointments" },
          ...(report ? [{ id: "report" as const, label: "Report" }] : []),
        ]}
      />
      {section === "leads" && <Leads start={start} show={show} />}
      {section === "appointments" && <Appointments start={start} />}
      {section === "report" && <Report />}
    </div>
  );
}

function Choice<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { id: T; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <Btn
          key={o.id}
          size="sm"
          variant={value === o.id ? "dark" : "ghost"}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </Btn>
      ))}
    </div>
  );
}
const VIEWS = [
  { id: "mine", label: "Mine" },
  { id: "all", label: "Everyone" },
] as const;

export const SalesStatePill = ({ l }: { l: Pick<SalesLeadItem, "status" | "stage"> }) =>
  l.status === "open" ? (
    <Pill tone="saffron">{l.stage}</Pill>
  ) : (
    <Pill tone={l.status === "converted" ? "verified" : "danger"}>
      {SALES_LEAD_STATUS_LABEL[l.status]}
    </Pill>
  );

const LeadName = ({ l }: { l: SalesLeadItem }) => (
  <div>
    <Link
      to="/admin/sales/$salesLeadId"
      params={{ salesLeadId: l.salesLeadId }}
      className="font-semibold hover:underline"
    >
      {l.businessName}
    </Link>
    <div className="text-[12px] text-mute">
      {l.contactName} · {l.mobile}
    </div>
    <div className="text-[11px] text-mute font-mono">{l.salesLeadId}</div>
  </div>
);
const FollowUp = ({ l }: { l: SalesLeadItem }) =>
  l.nextFollowUpAt ? (
    l.followUpLate ? (
      <Pill tone="danger">Late · {fmtDate(l.nextFollowUpAt)}</Pill>
    ) : (
      <span>{fmtDate(l.nextFollowUpAt)}</span>
    )
  ) : (
    <span className="text-mute">—</span>
  );

const stageText = (l: SalesLeadItem) =>
  l.status === "open" ? l.stage : SALES_LEAD_STATUS_LABEL[l.status];

function Leads({ start, show }: { start: View; show: string | undefined }) {
  const nav = useNavigate();
  const [view, setView] = useState<View>(start);
  const [due, setDue] = useState<"any" | "today" | "late">(show === "late" ? "late" : "any");
  const [adding, setAdding] = useState(false);
  const q = useSalesLeads({ view, due: due === "any" ? undefined : due });

  const columns: ColumnDef<SalesLeadItem>[] = [
    {
      id: "business",
      header: "Lead",
      minWidth: 200,
      accessorFn: (l) => `${l.businessName} ${l.contactName} ${l.mobile} ${l.salesLeadId}`,
      sortValue: (l) => l.businessName,
      sortable: true,
      cell: (l) => <LeadName l={l} />,
    },
    {
      id: "kind",
      header: "Kind",
      accessorKey: "kind",
      sortable: true,
      filterable: true,
      filterOptions: SALES_LEAD_KINDS.map((k) => ({ value: k, label: SALES_LEAD_KIND_LABEL[k] })),
      cell: (l) => SALES_LEAD_KIND_LABEL[l.kind],
    },
    {
      id: "stage",
      header: "Stage",
      accessorFn: stageText,
      sortable: true,
      filterable: true,
      filterFn: (l, v) => (v === "open" ? l.status === "open" : stageText(l) === v),
      cell: (l) => <SalesStatePill l={l} />,
    },
    {
      id: "followUp",
      header: "Next follow-up",
      accessorFn: (l) => l.nextFollowUpAt ?? "",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (l) => <FollowUp l={l} />,
    },
    {
      id: "city",
      header: "City",
      accessorFn: (l) => [l.city, l.area].filter(Boolean).join(", "),
      sortable: true,
    },
    { id: "owner", header: "With", accessorFn: (l) => l.ownerName ?? "—", sortable: true },
    {
      id: "source",
      header: "Source",
      accessorFn: (l) => SALES_SOURCE_LABEL[l.source],
      sortable: true,
      filterable: true,
    },
    {
      id: "value",
      header: "Expected",
      align: "right",
      accessorFn: (l) => l.expectedValue ?? "",
      sortValue: (l) => l.expectedValue,
      sortable: true,
      cell: (l) => (l.expectedValue === null ? "—" : inr(l.expectedValue)),
    },
  ];
  return (
    <KCard
      title="Leads"
      bodyClass="p-4 space-y-3"
      right={
        <Btn needs="crm.work" size="sm" onClick={() => setAdding(true)}>
          <Plus size={15} aria-hidden />
          Add lead
        </Btn>
      }
    >
      <div className="flex flex-wrap justify-between gap-2">
        <Choice value={view} onChange={setView} options={VIEWS} />
        <Choice
          value={due}
          onChange={setDue}
          options={[
            { id: "any", label: "All" },
            { id: "today", label: "Due today" },
            { id: "late", label: "Late" },
          ]}
        />
      </div>
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={q.data ?? []}
          columns={columns}
          keyExtractor={(l) => l.salesLeadId}
          loading={q.isPending}
          startFilters={
            show === "open" ? { stage: { label: "All open", values: ["open"] } } : undefined
          }
          emptyTitle="No leads"
          searchPlaceholder="Search business, contact, mobile..."
          exportable
          exportFilename="sales-leads.csv"
          mobileCard={(l) => (
            <div className="space-y-2 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                <LeadName l={l} />
                <SalesStatePill l={l} />
              </div>
              <div className="text-[12px] text-mute">
                {[SALES_LEAD_KIND_LABEL[l.kind], l.city, l.ownerName].filter(Boolean).join(" · ")}
              </div>
              {l.nextFollowUpAt && <FollowUp l={l} />}
            </div>
          )}
        />
      )}
      {adding && (
        <AddLeadDialog
          onClose={() => setAdding(false)}
          onAdded={(id) =>
            void nav({ to: "/admin/sales/$salesLeadId", params: { salesLeadId: id } })
          }
        />
      )}
    </KCard>
  );
}

export const AppointmentPill = ({ a }: { a: AppointmentItem }) =>
  a.visit ? (
    <Pill tone={a.visit.outcome === "not_interested" ? "danger" : "verified"}>
      {VISIT_OUTCOME_LABEL[a.visit.outcome]}
    </Pill>
  ) : (
    <Pill tone={a.status === "scheduled" ? "saffron" : "neutral"}>
      {APPOINTMENT_STATUS_LABEL[a.status]}
    </Pill>
  );

function Appointments({ start }: { start: View }) {
  const [view, setView] = useState<View>(start);
  const [when, setWhen] = useState<"upcoming" | "past" | "all">("upcoming");
  const q = useAppointments(view, when);
  const business = (a: AppointmentItem) => (
    <div>
      <Link
        to="/admin/sales/$salesLeadId"
        params={{ salesLeadId: a.salesLeadId }}
        className="font-semibold hover:underline"
      >
        {a.businessName}
      </Link>
      <div className="text-[12px] text-mute">{a.purpose}</div>
    </div>
  );
  const columns: ColumnDef<AppointmentItem>[] = [
    {
      id: "at",
      header: "When",
      accessorKey: "at",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (a) => fmtDate(a.at),
    },
    {
      id: "business",
      header: "With",
      minWidth: 180,
      accessorFn: (a) => `${a.businessName} ${a.purpose}`,
      sortable: true,
      cell: business,
    },
    {
      id: "contact",
      header: "Contact",
      accessorFn: (a) => `${a.contactName} ${a.mobile}`,
      cell: (a) => (
        <div>
          {a.contactName}
          <div className="text-[12px] text-mute">{a.mobile}</div>
        </div>
      ),
    },
    {
      id: "place",
      header: "Place",
      accessorFn: (a) => [a.place, a.city].filter(Boolean).join(", "),
      sortable: true,
    },
    { id: "person", header: "Goes", accessorFn: (a) => a.assigneeName ?? "—", sortable: true },
    {
      id: "status",
      header: "Status",
      accessorFn: (a) => APPOINTMENT_STATUS_LABEL[a.status],
      sortable: true,
      filterable: true,
      cell: (a) => <AppointmentPill a={a} />,
    },
  ];
  return (
    <KCard title="Appointments and visits" bodyClass="p-4 space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <Choice value={view} onChange={setView} options={VIEWS} />
        <Choice
          value={when}
          onChange={setWhen}
          options={[
            { id: "upcoming", label: "Upcoming" },
            { id: "past", label: "Past" },
            { id: "all", label: "All" },
          ]}
        />
      </div>
      {q.isError ? (
        <Empty title={q.error.message} />
      ) : (
        <DataTable
          data={q.data ?? []}
          columns={columns}
          keyExtractor={(a) => a.appointmentId}
          loading={q.isPending}
          emptyTitle="No appointments"
          searchPlaceholder="Search business, place, person..."
          mobileCard={(a) => (
            <div className="space-y-1.5 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                {business(a)}
                <AppointmentPill a={a} />
              </div>
              <div>{fmtDate(a.at)}</div>
              <div className="text-[12px] text-mute">
                {[a.contactName, a.mobile, a.place].filter(Boolean).join(" · ")}
              </div>
            </div>
          )}
        />
      )}
    </KCard>
  );
}

const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

function Report() {
  const today = todayIST();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState<SalesLeadKind | "">("");
  const q = useSalesReport({ from, to, kind: kind || undefined });
  const r = q.data;
  return (
    <div className="space-y-5">
      <KCard bodyClass="p-4 grid sm:grid-cols-3 gap-4">
        <Field
          id="crm-from"
          label="From"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Field
          id="crm-to"
          label="To"
          type="date"
          value={to}
          error={from > to ? "End date must be on or after the start date" : undefined}
          onChange={(e) => setTo(e.target.value)}
        />
        <SelectField
          id="crm-kind"
          label="Kind"
          value={kind}
          onChange={(v) => setKind(v as SalesLeadKind | "")}
          empty="All"
          options={SALES_LEAD_KINDS.map((k) => ({ value: k, label: SALES_LEAD_KIND_LABEL[k] }))}
        />
      </KCard>
      {from > to ? null : q.isPending ? (
        <Loading />
      ) : q.isError || !r ? (
        <KCard>
          <Empty title={q.error?.message ?? "No report"} />
        </KCard>
      ) : (
        <>
          <Stats
            items={[
              { label: "Leads added", value: r.total.added },
              { label: "Converted", value: r.total.converted },
              { label: "Lost", value: r.total.lost },
              { label: "Conversion", value: pct(r.total.conversionPct) },
              { label: "Visits", value: r.visits },
              { label: "Days to convert", value: r.averageDaysToConvert ?? "—" },
            ]}
          />
          <ReportTable title="By person" rows={r.byOwner} file="sales-by-person" />
          <ReportTable
            title="By source"
            rows={r.bySource.map((x) => ({
              ...x,
              label: SALES_SOURCE_LABEL[x.key as SalesSource] ?? x.label,
            }))}
            file="sales-by-source"
          />
          <ReportTable title="By city" rows={r.byCity} file="sales-by-city" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            <Tally
              title="Open leads by stage"
              rows={r.byStage.map((x) => ({ label: x.stage, count: x.count }))}
            />
            <Tally
              title="Why leads were lost"
              rows={r.lostReasons.map((x) => ({ label: x.reason || "—", count: x.count }))}
            />
          </div>
        </>
      )}
    </div>
  );
}

function ReportTable({
  title,
  rows,
  file,
}: {
  title: string;
  rows: SalesReportRow[];
  file: string;
}) {
  const n = (id: "added" | "open" | "converted" | "lost", header: string) =>
    ({ id, header, accessorKey: id, sortable: true, align: "right" }) as ColumnDef<SalesReportRow>;
  return (
    <KCard title={title} bodyClass="p-4">
      <DataTable
        data={rows}
        columns={[
          { id: "label", header: title.replace("By ", ""), accessorKey: "label", sortable: true },
          n("added", "Added"),
          n("open", "Open"),
          n("converted", "Converted"),
          n("lost", "Lost"),
          {
            id: "pct",
            header: "Conversion",
            align: "right",
            accessorFn: (r) => pct(r.conversionPct),
            sortValue: (r) => r.conversionPct,
            sortable: true,
          },
        ]}
        keyExtractor={(r) => r.key}
        emptyTitle="No leads in this period"
        hideToolbar
        exportable
        exportFilename={`${file}.csv`}
        defaultColumnFilters={false}
      />
    </KCard>
  );
}

const Tally = ({ title, rows }: { title: string; rows: { label: string; count: number }[] }) => (
  <KCard title={title} bodyClass="px-5 py-2 divide-y divide-line">
    {rows.length ? (
      rows.map((r) => (
        <div key={r.label} className="flex justify-between gap-4 py-2 text-[13px]">
          <span className="break-words min-w-0">{r.label}</span>
          <span className="font-semibold tabular-nums">{r.count}</span>
        </div>
      ))
    ) : (
      <Empty title="None" />
    )}
  </KCard>
);
