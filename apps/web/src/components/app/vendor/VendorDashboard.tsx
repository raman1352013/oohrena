import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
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
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock,
  Inbox,
  MapPin,
  Monitor,
  Plus,
  Upload,
  Wrench,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useMyInventory, useSiteStatusToday } from "@/lib/inventory-api";
import { useMyWorkOrders } from "@/lib/deals-api";
import { useVendorRequests } from "@/lib/marketplace-api";
import { useVendorOverdue } from "@/lib/execution-api";
import { Empty, KCard, Loading, Photo, Pill, PilotBanner } from "@/components/app/kit";
import { cn } from "@/lib/utils";
import { todayIST } from "@oohrena/shared";

const OPEN_WO = ["scheduled", "installed", "inspection_due", "issue_raised"];
const today = () => todayIST();
const day = (s: string) => s.slice(0, 10);
const fmt = (s: string) =>
  new Date(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

/** Vendor overview: every number is counted from the vendor's own sites, work orders and holds. */
export function VendorDashboard({ showRequests }: { showRequests: boolean }) {
  const inv = useMyInventory();
  const wos = useMyWorkOrders();
  const reqs = useVendorRequests();
  const overdue = useVendorOverdue();
  const status = useSiteStatusToday();

  if (inv.isPending || wos.isPending) return <Loading rows={4} />;
  if (inv.isError) return <div className="text-destructive text-[13px]">{inv.error.message}</div>;

  const sites = inv.data.items;
  const live = sites.filter((s) => s.status === "approved");
  const inReview = sites.filter((s) => s.status === "pending").length;
  const rejected = sites.filter(
    (s) => s.status === "rejected" || s.status === "correction_requested",
  ).length;
  const other = sites.length - live.length - inReview - rejected;

  const t = today();
  const openWos = (wos.data ?? []).filter((w) => OPEN_WO.includes(w.status));
  const bookedNow = new Set(
    openWos.flatMap((w) =>
      w.items.filter((i) => day(i.from) <= t && day(i.to) >= t).map((i) => i.inventoryId),
    ),
  );
  // Today's blocks: external bookings count as booked; maintenance and not-available sites are not free either.
  const todayState = new Map((status.data?.items ?? []).map((i) => [i.inventoryId, i.state]));
  for (const [id, st] of todayState) if (st === "booked") bookedNow.add(id);
  const booked = live.filter((s) => bookedNow.has(s.inventoryId)).length;
  const offline = live.filter(
    (s) =>
      !bookedNow.has(s.inventoryId) &&
      (todayState.get(s.inventoryId) === "maintenance" ||
        todayState.get(s.inventoryId) === "not_available"),
  ).length;
  const available = live.length - booked - offline;

  const holds = (reqs.data ?? []).filter((r) => r.status === "pending").length;
  const late = overdue.data?.length ?? 0;

  // Sites by format (for bar chart)
  const byFormatMap = new Map<string, number>();
  for (const s of sites) {
    const fmtName = s.categoryName.split(" /")[0] ?? s.categoryName;
    byFormatMap.set(fmtName, (byFormatMap.get(fmtName) ?? 0) + 1);
  }
  const byFormat = [...byFormatMap.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const FORMAT_COLORS = [
    "var(--verified)",
    "var(--navy)",
    "var(--saffron)",
    "var(--hold)",
    "var(--saffron-deep)",
    "var(--mute)",
  ];

  // Sites by city
  const byCity = new Map<string, { live: number; booked: number }>();
  for (const s of live) {
    const c = byCity.get(s.city) ?? { live: 0, booked: 0 };
    c.live++;
    if (bookedNow.has(s.inventoryId)) c.booked++;
    byCity.set(s.city, c);
  }
  const cities = [...byCity.entries()].sort((a, b) => b[1].live - a[1].live).slice(0, 6);

  // Campaigns running now or starting later
  const photoBySite = new Map(sites.map((s) => [s.inventoryId, s.photos[0]?.url]));
  const upcoming = (wos.data ?? [])
    .filter((w) => OPEN_WO.includes(w.status))
    .map((w) => {
      const from = w.items.reduce((m, i) => (day(i.from) < m ? day(i.from) : m), "9999-12-31");
      const to = w.items.reduce((m, i) => (day(i.to) > m ? day(i.to) : m), "0000-01-01");
      return { w, from, to };
    })
    .filter((x) => x.to >= t)
    .sort((a, b) => a.from.localeCompare(b.from))
    .slice(0, 4);

  const next14 = Array.from({ length: 14 }, (_, idx) => {
    const dt = new Date(`${t}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + idx);
    const ds = dt.toISOString().slice(0, 10);
    const ids = new Set(
      openWos.flatMap((w) =>
        w.items.filter((i) => day(i.from) <= ds && day(i.to) >= ds).map((i) => i.inventoryId),
      ),
    );
    return {
      date: ds,
      weekday: dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }),
      dayNum: dt.getUTCDate(),
      bookedCount: live.filter((s) => ids.has(s.inventoryId)).length,
    };
  });

  const donut = [
    { name: "Available", value: available, color: "var(--verified)" },
    { name: "Booked", value: booked, color: "var(--navy)" },
    { name: "Maintenance / unavailable", value: offline, color: "var(--hold)" },
    { name: "In review", value: inReview, color: "var(--saffron)" },
    { name: "Correction required", value: rejected, color: "var(--destructive)" },
    { name: "Draft", value: other, color: "var(--line)" },
  ];

  return (
    <div className="space-y-5">
      <PilotBanner />
      {/* KPI tiles (6 cards matching executive overview layout) */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        <Tile
          icon={Monitor}
          label="Total assets"
          value={sites.length}
          className="bg-gradient-to-br from-navy to-ink border border-transparent text-white"
          iconTone="bg-white/15 text-white"
          labelClassName="text-white/80"
        />
        <Tile
          icon={CheckCircle2}
          label="Approved"
          value={live.length}
          className="bg-gradient-to-br from-verified to-verified/80 border border-transparent text-white"
          iconTone="bg-white/20 text-white"
          labelClassName="text-white/85"
        />
        <Tile
          icon={CalendarClock}
          label="Booked"
          value={booked}
          className="bg-gradient-to-br from-saffron to-saffron-deep border border-transparent text-white"
          iconTone="bg-white/20 text-white"
          labelClassName="text-white/90"
        />
        <Tile
          icon={MapPin}
          label="Available now"
          value={available}
          className="bg-verified-soft border border-verified/20 text-navy"
          iconTone="bg-navy text-white"
          labelClassName="text-navy/75"
        />
        <Tile
          icon={Clock}
          label="Pending review"
          value={inReview}
          className="bg-card border border-line text-ink"
          iconTone="bg-hold-soft text-hold"
        />
        <Tile
          icon={Wrench}
          label="Maintenance / unavailable"
          value={offline}
          className="bg-card border border-line text-ink"
          iconTone="bg-hold-soft text-hold"
        />
        <Tile
          icon={AlertTriangle}
          label="Correction required"
          value={rejected}
          className="bg-card border border-line text-ink"
          iconTone="bg-destructive/10 text-destructive"
        />
      </div>

      {(holds > 0 || late > 0) && (
        <div className="flex flex-wrap gap-2">
          {holds > 0 && showRequests && (
            <Link to="/vendor" search={{ tab: "requests" }}>
              <Pill tone="hold">{holds} holds to confirm</Pill>
            </Link>
          )}
          {late > 0 && (
            <Link to="/vendor" search={{ tab: "work-orders" }}>
              <Pill tone="danger">
                <CircleAlert size={12} className="inline mr-1" />
                {late} proofs overdue
              </Pill>
            </Link>
          )}
        </div>
      )}

      {/* Analytics row: Donut + Format Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel title="Inventory overview">
          {sites.length === 0 ? (
            <Empty title="No sites" />
          ) : (
            // The legend moves under the donut when the card is narrow (local test 18 Dec).
            <div className="flex flex-wrap items-center gap-6">
              <div className="relative size-32 sm:size-40 shrink-0">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={donut.filter((d) => d.value > 0)}
                      dataKey="value"
                      innerRadius="62%"
                      outerRadius="100%"
                      stroke="none"
                    >
                      {donut
                        .filter((d) => d.value > 0)
                        .map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 grid place-items-center text-center">
                  <div>
                    <div className="text-2xl font-semibold tabular-nums">{sites.length}</div>
                    <div className="text-[11px] text-mute">Total</div>
                  </div>
                </div>
              </div>
              <ul className="space-y-2.5 text-[13px] flex-1 min-w-[200px]">
                {donut.map((d) => {
                  const pct = sites.length ? Math.round((d.value / sites.length) * 100) : 0;
                  return (
                    <li key={d.name} className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full shrink-0"
                        style={{ background: d.color }}
                      />
                      <span className="flex-1">{d.name}</span>
                      <span className="tabular-nums font-semibold">{d.value}</span>
                      <span className="tabular-nums text-[12px] text-mute min-w-10 shrink-0 text-right">
                        {pct}%
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Panel>

        <Panel title="Inventory by format">
          {byFormat.length === 0 ? (
            <Empty title="No sites" />
          ) : (
            // Horizontal bars: long format names ("Mobile LED van") stay readable at any width.
            <div style={{ height: Math.max(176, byFormat.length * 30 + 24) }}>
              <ResponsiveContainer>
                <BarChart
                  data={byFormat}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
                >
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    interval={0}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip cursor={{ fill: "var(--muted)" }} />
                  <Bar dataKey="count" name="Sites" radius={[0, 4, 4, 0]} maxBarSize={22}>
                    {byFormat.map((f, i) => (
                      <Cell key={f.name} fill={FORMAT_COLORS[i % FORMAT_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </div>

      {/* City & Campaigns row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Sites by city */}
        <Panel
          title="Sites by city"
          link={
            <Link to="/vendor" search={{ tab: "inventory" }}>
              View all
            </Link>
          }
        >
          {cities.length === 0 ? (
            <Empty title="No verified sites" />
          ) : (
            <ul className="space-y-2.5 text-[13px]">
              {cities.map(([city, c]) => (
                <li key={city} className="flex items-center gap-2">
                  <MapPin size={14} className="text-saffron-deep shrink-0" />
                  <span className="flex-1 truncate">{city}</span>
                  <span className="rounded-md bg-verified-soft text-verified px-2 py-0.5 text-[12px] tabular-nums">
                    Available {c.live - c.booked}
                  </span>
                  <span className="rounded-md bg-hold-soft text-hold px-2 py-0.5 text-[12px] tabular-nums">
                    Booked {c.booked}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Upcoming campaigns */}
        <Panel
          title="Campaigns"
          link={
            <Link to="/vendor" search={{ tab: "work-orders" }}>
              View all
            </Link>
          }
        >
          {upcoming.length === 0 ? (
            <Empty title="No upcoming campaigns" />
          ) : (
            <ul className="space-y-3 text-[13px]">
              {upcoming.map(({ w, from, to }) => (
                <li key={w.workOrderId} className="flex items-start gap-3">
                  <Photo
                    src={photoBySite.get(w.items[0]?.inventoryId ?? "")}
                    alt={w.items[0]?.title ?? w.workOrderId}
                    className="size-11 rounded-lg shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{w.items[0]?.title ?? w.workOrderId}</div>
                    <div className="text-[12px] text-mute">
                      {fmt(from)} – {fmt(to)} · {w.items.length} site
                      {w.items.length === 1 ? "" : "s"}
                    </div>
                    <div className="text-[11px] text-mute font-mono">{w.workOrderId}</div>
                  </div>
                  <Pill tone={from <= t ? "verified" : "navy"}>
                    {from <= t ? "Live" : "Scheduled"}
                  </Pill>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Availability snapshot & Quick actions */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5">
        <Panel title="Booked — next 14 days">
          <div className="grid grid-cols-7 gap-1.5">
            {next14.map((d) => {
              const share = live.length ? d.bookedCount / live.length : 0;
              return (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.bookedCount} of ${live.length} live sites booked`}
                  className={cn(
                    "rounded-md py-2 text-center leading-tight",
                    share === 0
                      ? "bg-verified-soft text-verified"
                      : share < 0.5
                        ? "bg-saffron/15 text-saffron-deep"
                        : "bg-saffron text-white",
                  )}
                >
                  <div className="text-[10px] opacity-80">{d.weekday}</div>
                  <div className="text-[13px] font-semibold">{d.dayNum}</div>
                  <div className="text-[10px] tabular-nums">{d.bookedCount}</div>
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Quick actions">
          <div className="grid grid-cols-2 gap-3">
            <Action icon={Plus} label="Add site" tab="inventory" />
            <Action icon={Upload} label="Bulk upload" tab="inventory" />
            {showRequests && <Action icon={Inbox} label="Requests" tab="requests" />}
            <Action icon={Wallet} label="Finances" tab="finance" />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  className,
  iconTone,
  labelClassName,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  className: string;
  iconTone?: string | undefined;
  labelClassName?: string | undefined;
}) {
  return (
    <div className={cn("rounded-xl p-4 flex items-center gap-3 shadow-xs", className)}>
      <div
        className={cn(
          "size-10 rounded-lg grid place-items-center shrink-0",
          iconTone ?? "bg-white/15",
        )}
      >
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <div className={cn("text-[12px] font-medium truncate", labelClassName ?? "text-mute")}>
          {label}
        </div>
        <div className="text-2xl font-bold tabular-nums leading-tight mt-0.5">{value}</div>
      </div>
    </div>
  );
}

function Panel({
  title,
  link,
  children,
}: {
  title: string;
  link?: ReactNode | undefined;
  children: ReactNode;
}) {
  return (
    <KCard className="p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-[15px]">{title}</h2>
        {link && <span className="text-[12px] text-navy font-medium">{link}</span>}
      </div>
      {children}
    </KCard>
  );
}

function Action({
  icon: Icon,
  label,
  tab,
}: {
  icon: LucideIcon;
  label: string;
  tab: "inventory" | "requests" | "finance";
}) {
  return (
    <Link
      to="/vendor"
      search={{ tab }}
      className="rounded-xl border border-line bg-card p-4 flex flex-col items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-saffron/50 hover:shadow-sm text-[13px] font-medium text-ink"
    >
      <Icon size={22} className="text-navy" />
      {label}
    </Link>
  );
}
