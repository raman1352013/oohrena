import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  FileSearch,
  Layers,
  MapPin,
  Store,
  BarChart3,
  type LucideIcon,
} from "lucide-react";
import type { ListingStatus } from "@oohrena/shared";
import { useAdminInventory, useInventorySummary } from "@/lib/inventory-api";
import { Empty, KCard, Loading, Photo } from "@/components/app/kit";
import { ListingPill } from "@/components/app/status";
import { cn } from "@/lib/utils";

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
export function InventoryDashboard() {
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
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Tile icon={Layers} label="Total sites" value={d.total} tone="bg-navy" />
        <Tile icon={CheckCircle2} label="Live" value={d.live} tone="bg-verified" />
        <Tile icon={MapPin} label="Available today" value={d.availableToday} tone="bg-[#0891b2]" />
        <Tile icon={CalendarClock} label="Booked today" value={d.bookedToday} tone="bg-saffron" />
        <Tile icon={Clock} label="On hold today" value={d.heldToday} tone="bg-hold" />
        <Tile icon={FileSearch} label="In review" value={d.status.pending} tone="bg-[#7c3aed]" />
      </div>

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
            <div className="h-48">
              <ResponsiveContainer>
                <BarChart data={d.byCategory} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: string) => v.split(" /")[0] ?? v}
                    interval={0}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip cursor={{ fill: "var(--muted)" }} />
                  <Bar dataKey="count" name="Sites" radius={[4, 4, 0, 0]} maxBarSize={44}>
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
              <Action icon={FileSearch} label="Review queue" to="/admin" tab="vendors" />
              <Action icon={Store} label="Vendors" to="/admin" tab="vendors" />
              <Action icon={CalendarClock} label="Bookings" to="/admin" tab="bookings" />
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
];

function SitesTable() {
  const [status, setStatus] = useState<ListingStatus | undefined>(undefined);
  const [q, setQ] = useState("");
  const list = useAdminInventory(status);
  const needle = q.trim().toLowerCase();
  const rows = (list.data?.items ?? []).filter(
    (l) =>
      !needle ||
      [l.inventoryId, l.title, l.city, l.locality, l.vendor?.legalName ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
  return (
    <KCard className="p-5 min-w-0">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h2 className="font-semibold text-[15px] mr-auto">Sites</h2>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search sites"
          placeholder="Search ID, location or vendor"
          className="h-9 w-full sm:w-64 rounded-lg border border-line bg-background px-3 text-[13px]"
        />
      </div>
      <div className="flex gap-1.5 overflow-x-auto mb-3">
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
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <div className="text-destructive text-[13px]">{list.error.message}</div>
      ) : rows.length === 0 ? (
        <Empty title="No sites" />
      ) : (
        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-[13px] min-w-[720px]">
            <thead>
              <tr className="text-left text-[12px] text-mute border-b border-line">
                <th className="px-5 py-2 font-medium">Site</th>
                <th className="px-3 py-2 font-medium">City</th>
                <th className="px-3 py-2 font-medium">Format</th>
                <th className="px-3 py-2 font-medium">Size</th>
                <th className="px-3 py-2 font-medium">Vendor</th>
                <th className="px-5 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 25).map((l) => (
                <tr key={l.inventoryId} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-3">
                      <Photo
                        src={l.photos[0]?.url}
                        alt={l.title}
                        className="w-12 h-9 rounded-md shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-mute">{l.inventoryId}</div>
                        <div className="truncate max-w-[220px]">{l.title}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    {l.city}
                    <div className="text-[11px] text-mute">{l.locality}</div>
                  </td>
                  <td className="px-3 py-2.5">{l.categoryName.split(" /")[0]}</td>
                  <td className="px-3 py-2.5 tabular-nums">
                    {l.attributes["widthFt"] && l.attributes["heightFt"]
                      ? `${String(l.attributes["widthFt"])} × ${String(l.attributes["heightFt"])} ft`
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    {l.vendor ? (
                      <Link
                        to="/admin/vendors/$vendorId"
                        params={{ vendorId: l.vendor.vendorId }}
                        className="hover:underline"
                      >
                        {l.vendor.legalName}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-5 py-2.5">
                    <ListingPill status={l.status} />
                    {l.dataType === "DEMO" && (
                      <span className="ml-1 text-[11px] text-mute">DEMO</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(list.data?.total ?? 0) > rows.slice(0, 25).length && !needle && (
            <div className="px-5 pt-3 text-[12px] text-mute">
              Showing {Math.min(25, rows.length)} of {list.data?.total}
            </div>
          )}
        </div>
      )}
    </KCard>
  );
}

function AvailabilityStrip({ days, live }: { days: { date: string; booked: number }[]; live: number }) {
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
    <div className="flex items-center gap-4">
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
      <ul className="space-y-1.5 text-[12px] flex-1 min-w-0">
        {slices.map((x) => (
          <li key={x.name} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full shrink-0" style={{ background: x.color }} />
            <span className="flex-1">{x.name}</span>
            <span className="tabular-nums font-medium">{x.value}</span>
          </li>
        ))}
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
  tab?: "vendors" | "bookings" | undefined;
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
