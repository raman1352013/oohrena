import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  FileSearch,
  Inbox,
  Layers,
  MapPin,
  Store,
  BarChart3,
  type LucideIcon,
} from "lucide-react";
import type { ListingStatus } from "@oohrena/shared";
import { useAdminInventory, useInventorySummary } from "@/lib/inventory-api";
import { Empty, KCard, Loading, Photo } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ListingPill } from "@/components/app/status";
import { cn } from "@/lib/utils";
import { usePilotCityNames } from "@/lib/cities-api";

const CAT_COLORS = [
  "var(--navy)",
  "var(--saffron)",
  "var(--verified)",
  "var(--hold)",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#65a30d",
  "#64748b",
];

/** Admin inventory dashboard. Counts come from GET /admin/inventory/summary (aggregated in the DB). */
export function InventoryDashboard({
  hideTiles = false,
}: { hideTiles?: boolean | undefined } = {}) {
  const s = useInventorySummary();
  if (s.isPending) return <Loading rows={4} />;
  if (s.isError) return <div className="text-destructive text-[13px]">{s.error.message}</div>;
  const d = s.data;

  const statusSlices = [
    { name: "Available", value: d.availableToday, color: "var(--verified)" },
    { name: "Booked", value: d.bookedToday, color: "var(--saffron)" },
    { name: "On hold", value: d.heldToday, color: "var(--hold)" },
    { name: "In review", value: d.status.pending, color: "var(--navy)" },
    { name: "Draft", value: d.status.draft, color: "var(--line)" },
    {
      name: "Rejected / suspended",
      value: d.status.rejected + d.status.suspended,
      color: "var(--destructive)",
    },
  ];
  const cityTop = d.byCity.slice(0, 5);
  const cityOther = d.byCity.slice(5).reduce((a, c) => a + c.count, 0);
  const cities = cityOther ? [...cityTop, { city: "Others", count: cityOther }] : cityTop;
  const maxCity = Math.max(1, ...cities.map((c) => c.count));

  return (
    <div className="space-y-5">
      {!hideTiles && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <Tile icon={Layers} label="Total sites" value={d.total} tone="bg-navy" />
          <Tile icon={CheckCircle2} label="Live" value={d.live} tone="bg-verified" />
          <Tile
            icon={MapPin}
            label="Available today"
            value={d.availableToday}
            tone="bg-[#0891b2]"
          />
          <Tile icon={CalendarClock} label="Booked today" value={d.bookedToday} tone="bg-saffron" />
          <Tile icon={Clock} label="On hold today" value={d.heldToday} tone="bg-hold" />
          <Tile icon={FileSearch} label="In review" value={d.status.pending} tone="bg-[#7c3aed]" />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        <Panel title="Inventory status">
          {d.total === 0 ? (
            <Empty title="No sites" />
          ) : (
            <Donut total={d.total} label="Sites" slices={statusSlices} />
          )}
        </Panel>

        <Panel title="Live sites by format">
          {d.byCategory.length === 0 ? (
            <Empty title="No live sites" />
          ) : (
            // #16: horizontal bars so every format name fits without overlapping.
            <div style={{ height: Math.max(120, d.byCategory.length * 30) }}>
              <ResponsiveContainer>
                <BarChart
                  data={d.byCategory}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
                >
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    interval={0}
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: string) => v.split(" /")[0] ?? v}
                  />
                  <Tooltip cursor={{ fill: "var(--muted)" }} />
                  <Bar dataKey="count" name="Sites" radius={[0, 4, 4, 0]} maxBarSize={22}>
                    {d.byCategory.map((c, i) => (
                      <Cell key={c.category} fill={CAT_COLORS[i % CAT_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Live sites by city">
          {cities.length === 0 ? (
            <Empty title="No live sites" />
          ) : (
            <ul className="space-y-3 text-[13px]">
              {cities.map((c) => (
                <li key={c.city}>
                  <div className="flex justify-between mb-1">
                    <span>{c.city}</span>
                    <span className="tabular-nums font-medium">{c.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-navy"
                      style={{ width: `${(c.count / maxCity) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid xl:grid-cols-[1fr_320px] gap-5">
        <SitesTable />
        <div className="space-y-5">
          <Panel title="Booked — next 14 days">
            <AvailabilityStrip days={d.days} live={d.live} />
          </Panel>
          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-3">
              <Action icon={Inbox} label="Inquiries" to="/admin" tab="inbox" />
              <Action icon={FileSearch} label="Listings queue" to="/admin" tab="listings" />
              <Action icon={Store} label="Vendors KYC" to="/admin" tab="vendors" />
              <Action icon={BarChart3} label="Reports" to="/reports" />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

const FILTERS: { id: ListingStatus | undefined; label: string }[] = [
  { id: undefined, label: "All" },
  { id: "approved", label: "Live" },
  { id: "pending", label: "In review" },
  { id: "draft", label: "Draft" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Suspended" },
  { id: "correction_requested", label: "Correction" },
  { id: "expired", label: "Expired" },
];

function SitesTable() {
  const pilotCities = usePilotCityNames();
  const [status, setStatus] = useState<ListingStatus | undefined>(undefined);
  const list = useAdminInventory(status);
  const rows = list.data?.items ?? [];
  const formatOptions = Array.from(
    new Set(rows.map((l) => l.categoryName.split(" /")[0]).filter((x): x is string => Boolean(x))),
  )
    .sort()
    .map((f) => ({ label: f, value: f }));
  const cityOptions = Array.from(new Set([...pilotCities, ...rows.map((l) => l.city)]))
    .filter(Boolean)
    .sort()
    .map((c) => ({ label: c, value: c }));

  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "site",
      header: "Site",
      accessorFn: (l) => `${l.inventoryId} ${l.title} ${l.locality}`,
      sortValue: (l) => l.title,
      sortable: true,
      cell: (l) => (
        <div className="flex items-center gap-3">
          <Photo src={l.photos[0]?.url} alt={l.title} className="w-12 h-9 rounded-md shrink-0" />
          <div className="min-w-0">
            <div className="font-mono text-[11px] text-mute">{l.inventoryId}</div>
            <div className="truncate max-w-[220px]">{l.title}</div>
          </div>
        </div>
      ),
    },
    {
      id: "city",
      header: "City",
      accessorKey: "city",
      sortable: true,
      filterable: true,
      filterOptions: cityOptions,
      cell: (l) => (
        <>
          {l.city}
          <div className="text-[11px] text-mute">{l.locality}</div>
        </>
      ),
    },
    {
      id: "format",
      header: "Format",
      accessorFn: (l) => l.categoryName.split(" /")[0] ?? l.categoryName,
      sortable: true,
      filterable: true,
      filterOptions: formatOptions,
    },
    {
      id: "size",
      header: "Size",
      className: "tabular-nums whitespace-nowrap",
      sortable: true,
      accessorFn: (l) =>
        l.attributes["widthFt"] && l.attributes["heightFt"]
          ? `${String(l.attributes["widthFt"])} × ${String(l.attributes["heightFt"])} ft`
          : "—",
    },
    {
      id: "vendor",
      header: "Vendor",
      accessorFn: (l) => l.vendor?.legalName ?? "—",
      sortable: true,
      filterable: true,
      cell: (l) =>
        l.vendor ? (
          <Link
            to="/admin/vendors/$vendorId"
            params={{ vendorId: l.vendor.vendorId }}
            className="hover:underline"
          >
            {l.vendor.legalName}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Live", value: "approved" },
        { label: "In review", value: "pending" },
        { label: "Draft", value: "draft" },
        { label: "Rejected", value: "rejected" },
        { label: "Suspended", value: "suspended" },
      ],
      cell: (l) => (
        <>
          <ListingPill status={l.status} />
          {l.dataType === "DEMO" && <span className="ml-1 text-[11px] text-mute">DEMO</span>}
        </>
      ),
    },
  ];

  return (
    <KCard className="p-5 min-w-0">
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <h2 className="font-semibold text-[15px] mr-auto">Sites</h2>
        <div className="flex gap-1.5 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => setStatus(f.id)}
              className={cn(
                "px-3 h-8 rounded-full text-[12px] border whitespace-nowrap",
                status === f.id
                  ? "bg-navy text-navy-foreground border-navy"
                  : "border-line text-mute hover:bg-muted",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {list.isError ? (
        <div className="text-destructive text-[13px]">{list.error.message}</div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(l) => l.inventoryId}
          loading={list.isPending}
          emptyTitle="No sites"
          searchPlaceholder="Search ID, location or vendor..."
          exportable
          exportFilename="admin-inventory.csv"
        />
      )}
    </KCard>
  );
}

function AvailabilityStrip({
  days,
  live,
}: {
  days: { date: string; booked: number }[];
  live: number;
}) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {days.map((x) => {
        const share = live ? x.booked / live : 0;
        const dt = new Date(`${x.date}T00:00:00Z`);
        return (
          <div
            key={x.date}
            title={`${x.date}: ${x.booked} of ${live} live sites booked`}
            className={cn(
              "rounded-md py-1.5 text-center leading-tight",
              share === 0
                ? "bg-verified-soft text-verified"
                : share < 0.5
                  ? "bg-saffron/15 text-saffron-deep"
                  : "bg-saffron text-white",
            )}
          >
            <div className="text-[10px] opacity-80">
              {dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}
            </div>
            <div className="text-[13px] font-semibold">{dt.getUTCDate()}</div>
            <div className="text-[10px] tabular-nums">{x.booked}</div>
          </div>
        );
      })}
    </div>
  );
}

function Donut({
  total,
  label,
  slices,
}: {
  total: number;
  label: string;
  slices: { name: string; value: number; color: string }[];
}) {
  const shown = slices.filter((x) => x.value > 0);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative w-36 h-36 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={shown} dataKey="value" innerRadius="62%" outerRadius="100%" stroke="none">
              {shown.map((x) => (
                <Cell key={x.name} fill={x.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-2xl font-semibold tabular-nums">{total}</div>
            <div className="text-[11px] text-mute">{label}</div>
          </div>
        </div>
      </div>
      <ul className="space-y-1.5 text-[12px] flex-1 min-w-[140px]">
        {slices.map((x) => {
          const pct = total > 0 ? Math.round((x.value / total) * 100) : 0;
          return (
            <li key={x.name} className="flex items-center gap-2">
              <span className="size-2.5 rounded-full shrink-0" style={{ background: x.color }} />
              <span className="flex-1 break-words">{x.name}</span>
              <span className="tabular-nums font-medium">
                {x.value} <span className="text-[11px] text-mute">({pct}%)</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="rounded-xl p-4 bg-card border border-line flex items-center gap-3">
      <div className={cn("size-10 rounded-lg grid place-items-center text-white shrink-0", tone)}>
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <div className="text-[12px] text-mute truncate">{label}</div>
        <div className="text-2xl font-semibold tabular-nums leading-tight">{value}</div>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <KCard className="p-5">
      <h2 className="font-semibold text-[15px] mb-4">{title}</h2>
      {children}
    </KCard>
  );
}

function Action({
  icon: Icon,
  label,
  to,
  tab,
}: {
  icon: LucideIcon;
  label: string;
  to: "/admin" | "/reports";
  tab?: "inbox" | "listings" | "vendors" | "bookings" | undefined;
}) {
  return (
    <Link
      to={to}
      search={tab ? { tab } : {}}
      className="rounded-xl border border-line p-3 flex flex-col items-center gap-1.5 hover:bg-muted transition text-[12px] font-medium text-center"
    >
      <Icon size={20} className="text-navy" />
      {label}
    </Link>
  );
}
