import { AdminMonitoring } from "@/components/app/Monitoring";
import { AdminAllClear } from "@/components/app/AllClear";
import { AdminPermits } from "@/components/app/Permits";
import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  CalendarCheck,
  CalendarClock,
  Clock,
  FileText,
  Images,
  Inbox as InboxIcon,
} from "lucide-react";
import { LEAD_SOURCE_LABEL, type LeadStatus } from "@oohrena/shared";
import { dayRange, fmtDate, fmtDay, inr } from "@/lib/format";
import {
  useAdminBookings,
  allConfirmed,
  holdState,
  useAwaitingBookings,
  useCreateBooking,
  useDashboard,
  useInbox,
  type QuoteHold,
} from "@/lib/deals-api";
import { cn } from "@/lib/utils";
import {
  Btn,
  btnClass,
  Empty,
  KCard,
  Loading,
  Pill,
  PilotBanner,
  type StatItem,
  Stats,
} from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { IssueTracker, ProofQueue } from "@/components/app/admin/ExecutionQueues";
import { ListingReviewQueue, VendorKycQueue } from "@/components/app/admin/ReviewQueues";
import { UserManagement } from "@/components/app/admin/UserManagement";
import { SystemOverview } from "@/components/app/admin/SystemOverview";
import { LocationMasters } from "@/components/app/admin/LocationMasters";
import { CityRollout } from "@/components/app/admin/CityRollout";
import { PartnerReview } from "@/components/app/admin/PartnerReview";
import { ServiceWorkOrders } from "@/components/app/admin/ServiceWorkOrders";
import {
  OwnershipAdmin,
  RateCardsAdmin,
  ServiceCatalogueAdmin,
} from "@/components/app/admin/PartnerNetworkAdmin";
import { MediaRates } from "@/components/app/media/MediaRates";
import { AgreementsAdmin } from "@/components/app/agreements/Agreements";
import { Campaigns } from "@/components/app/admin/CampaignBoard";
import { InventoryDashboard } from "@/components/app/admin/InventoryDashboard";
import { VerifierConsole } from "@/components/app/admin/VerifierConsole";
import { ApprovalQueue } from "@/components/app/admin/ApprovalQueue";
import { CityFilter } from "@/components/app/admin/CityFilter";
import { Employees } from "@/components/app/admin/Employees";
import { SalesCrm } from "@/components/app/crm/SalesCrm";
import { SupportDesk } from "@/components/app/support/Support";
import { SiteSurveys } from "@/components/app/surveys/Surveys";
import { TrainingRecords } from "@/components/app/training/Training";
import { DailyReports } from "@/components/app/work/DailyReports";
import { TaskBoard } from "@/components/app/work/TaskBoard";
import { MyDay } from "@/components/app/work/MyDay";
import { CommandCentre } from "@/components/app/admin/CommandCentre";
import { NO_CITY_TABS, canOpen, firstTab, type AdminTab } from "@/lib/admin-access";
import { useCan, useSession } from "@/lib/auth";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [{ title: "Admin — OOHRENA" }],
  }),
  component: AdminTower,
});

const TITLES = {
  overview: "Overview",
  "my-day": "My day",
  approvals: "Approvals",
  tasks: "Tasks",
  "reports-daily": "Daily reports",
  crm: "Sales leads",
  surveys: "Site surveys",
  training: "Training",
  support: "Support",
  inbox: "Inbox",
  bookings: "Bookings",
  campaigns: "Campaigns",
  inventory: "Inventory",
  listings: "Listings",
  verify: "Verify listings",
  permits: "Permits",
  proofs: "Proofs",
  allclear: "All Clear",
  monitoring: "Monitoring",
  issues: "Issues",
  vendors: "Vendors",
  agreements: "Agreements",
  partners: "Official Partners",
  work: "Service Work Orders",
  catalogue: "Service Catalogue",
  "media-rates": "Media Rates",
  rates: "Partner Rates",
  ownership: "Site Ownership",
  employees: "Employees",
  users: "Users",
  locations: "Location Masters",
  cities: "Cities",
  system: "System",
} as const;
const STATUS_TABS: { id: LeadStatus | undefined; label: string }[] = [
  { id: "new", label: "New" },
  { id: "under_review", label: "Under review" },
  { id: "assigned", label: "Assigned" },
  { id: "quoted", label: "Quoted" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
  { id: undefined, label: "All" },
];
const LEAD_TONE: Record<string, "neutral" | "hold" | "saffron" | "verified" | "danger"> = {
  new: "saffron",
  under_review: "hold",
  assigned: "hold",
  quoted: "saffron",
  won: "verified",
  lost: "danger",
  closed: "neutral",
};
const age = (d: string) => {
  const h = Math.floor((Date.now() - new Date(d).getTime()) / 3600_000);
  return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
};

function AdminTower() {
  const { tab: asked, vendor, show } = useSearch({ from: "/admin" });
  const user = useSession().data;
  if (!user) return <Loading />;
  const tab = asked ?? firstTab(user);
  return (
    <main className="max-w-[1280px] mx-auto p-4 md:p-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold">{tab ? TITLES[tab] : "Welcome"}</h1>
        {tab && !NO_CITY_TABS.includes(tab) && <CityFilter />}
      </div>
      {!tab ? (
        <Empty title="No section is open for your role yet" />
      ) : canOpen(user, tab) ? (
        // Another filter in the address starts the list again with it.
        <Section key={`${tab}:${show ?? ""}`} tab={tab} vendor={vendor} show={show} />
      ) : (
        <Empty title="This section isn't part of your role" />
      )}
    </main>
  );
}

/** Operations' own figures; management roles get the command centre instead. */
function WorkStats() {
  const dash = useDashboard();
  const d = dash.data;
  const kpis: StatItem[] = [
    // Pending KYC/listing approvals are counted on their own tab.
    {
      label: "New inquiries",
      value: d?.leads.new ?? (d ? 0 : "—"),
      icon: InboxIcon,
      iconTone: "bg-navy text-white",
      alert: d?.exceptions.staleLeads ? `${d.exceptions.staleLeads} older than 24h` : undefined,
    },
    {
      label: "In progress",
      value: d ? (d.leads.under_review ?? 0) + (d.leads.assigned ?? 0) : "—",
      icon: Clock,
      iconTone: "bg-hold-soft text-hold",
    },
    {
      label: "Quotes with clients",
      value: d?.quotesAwaitingClient ?? "—",
      icon: FileText,
      iconTone: "bg-saffron/15 text-saffron-deep",
      alert: d?.exceptions.expiredQuotes ? `${d.exceptions.expiredQuotes} expired` : undefined,
    },
    {
      label: "Active bookings",
      value: d ? (d.bookings.confirmed ?? 0) + (d.bookings.live ?? 0) : "—",
      icon: CalendarCheck,
      iconTone: "bg-verified-soft text-verified",
      alert: d?.approvedQuotesWithoutBooking
        ? `${d.approvedQuotesWithoutBooking} approved, not booked`
        : undefined,
    },
    {
      label: "Active holds",
      value: d?.activeHolds ?? "—",
      icon: CalendarClock,
      iconTone: "bg-muted text-navy",
      alert: d?.pendingVendorConfirmations
        ? `${d.pendingVendorConfirmations} awaiting vendor`
        : d?.exceptions.holdsExpiringSoon
          ? `${d.exceptions.holdsExpiringSoon} expire within 12h`
          : undefined,
    },
    {
      label: "Proofs to verify",
      value: d?.proofsToVerify ?? "—",
      icon: Images,
      iconTone: "bg-verified-soft text-verified",
      alert: d?.exceptions.overdueProofs
        ? `${d.exceptions.overdueProofs} overdue`
        : d?.openIssues
          ? `${d.openIssues} open issues`
          : undefined,
    },
  ];
  return <Stats items={kpis} />;
}

function Section({
  tab,
  vendor,
  show,
}: {
  tab: AdminTab;
  vendor: string | undefined;
  show: string | undefined;
}) {
  const nav = useNavigate();
  const management = useCan("management.view");
  return (
    <>
      {tab === "overview" && (
        <>
          <PilotBanner />
          {management ? <CommandCentre /> : <WorkStats />}
        </>
      )}
      {tab === "my-day" && <MyDay />}
      {tab === "approvals" && <ApprovalQueue />}
      {tab === "tasks" && <TaskBoard show={show} />}
      {tab === "reports-daily" && <DailyReports />}
      {tab === "crm" && <SalesCrm show={show} />}
      {tab === "support" && <SupportDesk />}
      {tab === "surveys" && <SiteSurveys />}
      {tab === "training" && <TrainingRecords />}
      {tab === "inbox" && <WorkStats />}
      {tab === "inbox" && <Inbox show={show} />}
      {tab === "bookings" && <Bookings show={show} />}
      {tab === "campaigns" && <Campaigns show={show} />}
      {tab === "inventory" && <InventoryDashboard />}
      {tab === "listings" && (
        <ListingReviewQueue
          show={show}
          vendorId={vendor}
          onClearVendor={() => void nav({ to: "/admin", search: { tab: "listings" } })}
        />
      )}
      {tab === "vendors" && <VendorKycQueue show={show} />}
      {tab === "proofs" && <ProofQueue />}
      {tab === "allclear" && <AdminAllClear show={show} />}
      {tab === "verify" && <VerifierConsole />}
      {tab === "permits" && <AdminPermits />}
      {tab === "monitoring" && <AdminMonitoring />}
      {tab === "issues" && <IssueTracker />}
      {tab === "employees" && <Employees />}
      {tab === "users" && <UserManagement show={show} />}
      {tab === "locations" && <LocationMasters />}
      {tab === "cities" && <CityRollout />}
      {tab === "agreements" && <AgreementsAdmin />}
      {tab === "partners" && <PartnerReview />}
      {tab === "work" && <ServiceWorkOrders />}
      {tab === "catalogue" && <ServiceCatalogueAdmin />}
      {tab === "media-rates" && <MediaRates show={show} />}
      {tab === "rates" && <RateCardsAdmin />}
      {tab === "ownership" && <OwnershipAdmin show={show} />}
      {tab === "system" && <SystemOverview />}
    </>
  );
}

const DAY_MS = 86_400_000;
const IN_PROGRESS = { label: "In progress", values: ["under_review", "assigned", "quoted"] };
const STALE = { label: "More than a day ago", values: ["stale"] };

function Inbox({ show }: { show: string | undefined }) {
  const [status, setStatus] = useState<LeadStatus | undefined>(
    show === "progress" ? undefined : show === "quoted" ? "quoted" : "new",
  );
  const inbox = useInbox(status);
  const rows = inbox.data?.items ?? [];
  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "leadId",
      header: "Lead ID",
      accessorKey: "leadId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
      cell: (l) => (
        <Link
          to="/admin/leads/$leadId"
          params={{ leadId: l.leadId }}
          className="text-saffron-deep hover:underline"
        >
          {l.leadId}
        </Link>
      ),
    },
    {
      id: "client",
      header: "Client",
      accessorFn: (l) => `${l.contact?.company ?? ""} ${l.contact?.name ?? ""}`,
      sortable: true,
      cell: (l) => (
        <>
          <div className="font-semibold">{l.contact?.company ?? "—"}</div>
          <div className="text-[12px] text-mute">{l.contact?.name}</div>
        </>
      ),
    },
    {
      id: "requirement",
      header: "Requirement",
      accessorFn: (l) => `${l.requirement} ${l.inventoryIds.join(", ")} ${l.city}`,
      sortable: true,
      className: "max-w-72",
      cell: (l) => (
        <>
          <div className="line-clamp-2">{l.requirement}</div>
          <div className="text-[11px] text-mute font-mono">
            {l.inventoryIds.join(", ") || l.city}
          </div>
          {l.possibleDuplicates.length > 0 && (
            <Pill tone="hold" className="mt-1">
              Possible duplicate
            </Pill>
          )}
        </>
      ),
    },
    {
      id: "dates",
      header: "Dates",
      accessorKey: "from",
      sortable: true,
      className: "whitespace-nowrap text-[12px]",
      cell: (l) => (l.from && l.to ? dayRange(l.from, l.to) : "—"),
    },
    {
      id: "budget",
      header: "Budget",
      accessorKey: "budget",
      sortable: true,
      cell: (l) => (l.budget ? inr(l.budget) : "—"),
    },
    {
      id: "source",
      header: "Source",
      accessorKey: "source",
      sortable: true,
      filterable: true,
      filterOptions: Array.from(new Set(rows.map((r) => r.source)))
        .sort()
        .map((s) => ({ label: LEAD_SOURCE_LABEL[s] ?? s, value: s })),
      cell: (l) => <Pill>{LEAD_SOURCE_LABEL[l.source] ?? l.source}</Pill>,
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (l) => (
        <Pill tone={LEAD_TONE[l.status] ?? "neutral"}>{l.status.replace("_", " ")}</Pill>
      ),
    },
    {
      id: "createdAt",
      header: "Received",
      accessorKey: "createdAt",
      sortable: true,
      filterable: true,
      filterPlaceholder: "Any age",
      filterOptions: [{ label: STALE.label, value: "stale" }],
      filterFn: (l) => Date.now() - new Date(l.createdAt).getTime() > DAY_MS,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (l) => age(l.createdAt),
    },
  ];
  return (
    <KCard
      title="Inquiries"
      bodyClass="p-4"
      right={
        <div className="flex flex-wrap gap-1 text-[12px]">
          {STATUS_TABS.map((s) => (
            <button
              key={s.label}
              onClick={() => setStatus(s.id)}
              className={cn(
                "px-2.5 h-7 rounded-md",
                status === s.id
                  ? "bg-navy text-navy-foreground font-semibold"
                  : "text-mute hover:text-ink",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      }
    >
      {inbox.isError ? (
        <div className="p-8 text-center text-destructive text-[13px]">{inbox.error.message}</div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(l) => l.leadId}
          loading={inbox.isPending}
          startFilters={
            show === "progress"
              ? { status: IN_PROGRESS }
              : show === "stale"
                ? { createdAt: STALE }
                : undefined
          }
          emptyTitle={status === "new" ? "No new inquiries" : "Nothing in this view"}
          searchPlaceholder="Search lead, client, city..."
          exportable
          exportFilename="admin-inquiries.csv"
        />
      )}
    </KCard>
  );
}

function Bookings({ show }: { show: string | undefined }) {
  const b = useAdminBookings();
  const rows = b.data ?? [];
  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "bookingId",
      header: "Booking ID",
      accessorKey: "bookingId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
      // Work orders, payment status, reschedule and cancel live on the inquiry page's booking card.
      cell: (x) => (
        <Link
          to="/admin/leads/$leadId"
          params={{ leadId: x.leadId }}
          hash="booking"
          className="font-semibold text-ink hover:text-saffron-deep hover:underline"
        >
          {x.bookingId}
        </Link>
      ),
    },
    {
      id: "leadId",
      header: "Lead",
      accessorKey: "leadId",
      sortable: true,
      cell: (x) => (
        <Link
          to="/admin/leads/$leadId"
          params={{ leadId: x.leadId }}
          className="font-mono text-[12px] text-saffron-deep hover:underline"
        >
          {x.leadId}
        </Link>
      ),
    },
    {
      id: "sites",
      header: "Sites",
      minWidth: 220,
      accessorFn: (x) => x.items.map((i) => i.title).join(", "),
      sortable: true,
    },
    {
      id: "dates",
      header: "Dates",
      accessorKey: "start",
      sortable: true,
      className: "text-mute whitespace-nowrap",
      cell: (x) => dayRange(x.start, x.end),
    },
    {
      id: "total",
      header: "Amount",
      align: "right",
      accessorKey: "total",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (x) => inr(x.total),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Confirmed", value: "confirmed" },
        { label: "Live", value: "live" },
        { label: "Completed", value: "completed" },
        { label: "Closed", value: "closed" },
        { label: "Cancelled", value: "cancelled" },
      ],
      cell: (x) => (
        <Pill
          tone={
            x.status === "cancelled" ? "danger" : x.status === "confirmed" ? "verified" : "neutral"
          }
        >
          {x.status}
        </Pill>
      ),
    },
    {
      id: "createdAt",
      header: "Created",
      accessorKey: "createdAt",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (x) => fmtDate(x.createdAt),
    },
    {
      id: "actions",
      header: "",
      cell: (x) => (
        <Link
          to="/admin/leads/$leadId"
          params={{ leadId: x.leadId }}
          hash="booking"
          className={btnClass({ variant: "secondary", size: "sm", className: "h-8 text-[12px]" })}
          title="Work orders, payment status, reschedule or cancel"
        >
          Open
        </Link>
      ),
    },
  ];
  return (
    <>
      <AwaitingBookings />
      <KCard title="Bookings" bodyClass="p-4">
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(x) => x.bookingId}
          loading={b.isPending}
          startFilters={
            show === "active"
              ? { status: { label: "Confirmed or live", values: ["confirmed", "live"] } }
              : undefined
          }
          emptyTitle="No bookings"
          searchPlaceholder="Search booking, lead, site..."
          exportable
          exportFilename="admin-bookings.csv"
        />
      </KCard>
    </>
  );
}

/** What an approved quotation still waits for: the vendor's yes, or a new version because a site is lost. */
function HoldsPill({ holds }: { holds: QuoteHold[] }) {
  const n = (s: ReturnType<typeof holdState>) => holds.filter((h) => holdState(h) === s).length;
  const lost = n("declined") + n("lapsed");
  if (lost) return <Pill tone="danger">{n("declined") ? "Vendor declined" : "Hold lapsed"}</Pill>;
  if (n("waiting"))
    return (
      <Pill tone="hold">
        Waiting for vendor{holds.length > 1 && ` (${n("waiting")} of ${holds.length})`}
      </Pill>
    );
  return null;
}

/** F4: quotes the client approved that still need a booking. Past-validity quotes can't be booked. */
function AwaitingBookings() {
  const q = useAwaitingBookings();
  const book = useCreateBooking();
  if (q.isPending) return <Loading rows={1} />;
  if (q.isError) return <Empty title="Couldn't load approved quotes" />;
  if (!q.data.length) return null;
  return (
    <KCard title="Approved, waiting for booking" bodyClass="divide-y divide-line">
      {q.data.map((x) => (
        <div key={x.quoteId} className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]">
          <span className="font-mono text-[12px] font-semibold">{x.quoteId}</span>
          <Link
            to="/admin/leads/$leadId"
            params={{ leadId: x.leadId }}
            className="font-mono text-[12px] text-saffron-deep hover:underline"
          >
            {x.leadId}
          </Link>
          <span className="flex-1 min-w-32">
            {inr(x.total)} · {x.sites} {x.sites === 1 ? "site" : "sites"}
          </span>
          {x.pastValidity ? (
            <Pill tone="danger">Validity ended {fmtDay(x.validUntil)}</Pill>
          ) : (
            <Pill>Valid until {fmtDay(x.validUntil)}</Pill>
          )}
          <HoldsPill holds={x.holds} />
          <Btn
            variant="dark"
            size="sm"
            disabled={x.pastValidity || !allConfirmed(x.holds) || book.isPending}
            onClick={() =>
              book.mutate(x.quoteId, {
                onSuccess: (b) => toast.success(`${b.bookingId} created`),
                onError: (e) => toast.error(e.message),
              })
            }
          >
            Create booking
          </Btn>
        </div>
      ))}
    </KCard>
  );
}
