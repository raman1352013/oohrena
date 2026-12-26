import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  CalendarCheck,
  FileText,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  ReceiptIndianRupee,
  Search,
  UserRound,
  Wallet,
} from "lucide-react";
import { ClientHeading, MyInquiries } from "@/components/app/client/MyInquiries";
import { CampaignStepper, MyBookings, MyQuotations } from "@/components/app/client/QuotesBookings";
import { ClientPayments } from "@/components/app/FinanceCards";
import { ClientProfileCard } from "@/components/app/client/ClientProfileCard";
import { WalletPanel } from "@/components/app/WalletPanel";
import { MySupport } from "@/components/app/support/Support";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";
import { Btn, Empty, KCard, Loading, Notice, Pill, PilotBanner, Stats } from "@/components/app/kit";
import { QuotePill } from "@/components/app/QuoteBreakdown";
import { dayRange, fmtDay, inr } from "@/lib/format";
import { useMyLeads } from "@/lib/marketplace-api";
import { useClientProfile, useMyBookings, useMyQuotes } from "@/lib/deals-api";
import { useMyPayments } from "@/lib/finance-api";

const CLIENT_TABS = [
  "overview",
  "inquiries",
  "quotations",
  "bookings",
  "payments",
  "support",
  "wallet",
  "profile",
] as const;
type ClientTab = (typeof CLIENT_TABS)[number];

export const Route = createFileRoute("/client")({
  validateSearch: (s: Record<string, unknown>): { tab?: ClientTab | undefined } =>
    CLIENT_TABS.includes(s["tab"] as ClientTab) ? { tab: s["tab"] as ClientTab } : {},
  head: () => ({
    meta: [
      { title: "Client Portal — OOHRENA" },
      {
        name: "description",
        content: "Your inquiries, quotations, bookings and verified proof of display.",
      },
      { property: "og:title", content: "Client Portal — OOHRENA" },
      {
        property: "og:description",
        content: "Track every campaign with verified proof of display.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ClientPortal,
});

const NAV: { tab: ClientTab; label: string; icon: NavItem["icon"] }[] = [
  { tab: "overview", label: "Overview", icon: LayoutDashboard },
  { tab: "inquiries", label: "Inquiries", icon: Inbox },
  { tab: "quotations", label: "Quotations", icon: FileText },
  { tab: "bookings", label: "Bookings", icon: CalendarCheck },
  { tab: "payments", label: "Payments", icon: ReceiptIndianRupee },
];

/** Everything here is the signed-in client's own data from the API. */
function ClientPortal() {
  const { tab = "overview" } = Route.useSearch();
  const item = (t: ClientTab, label: string, icon: NavItem["icon"]): NavItem => ({
    id: t,
    label,
    icon,
    to: "/client",
    search: t === "overview" ? {} : { tab: t },
    active: tab === t,
  });

  return (
    <WorkspaceShell
      label="Client"
      groups={[
        { items: NAV.map((n) => item(n.tab, n.label, n.icon)) },
        {
          label: "Account",
          items: [
            item("support", "Support", LifeBuoy),
            item("wallet", "Wallet", Wallet),
            item("profile", "Profile", UserRound),
            { id: "reports", label: "Reports", icon: BarChart3, to: "/reports", active: false },
          ],
        },
      ]}
    >
      <main className="max-w-[1216px] mx-auto px-4 md:px-8 py-6 space-y-5">
        <ClientHeading />
        {tab !== "profile" && tab !== "wallet" && tab !== "support" && <BillingDetailsNotice />}
        {tab !== "profile" && tab !== "wallet" && tab !== "support" && <ClientSummary />}
        {tab === "overview" && <ClientOverview />}
        {tab === "inquiries" && <MyInquiries />}
        {tab === "quotations" && <MyQuotations />}
        {tab === "bookings" && <MyBookings />}
        {tab === "payments" && <ClientPayments />}
        {tab === "wallet" && <WalletPanel role="client" />}
        {tab === "profile" && <ClientProfileCard />}
        {tab === "support" && <MySupport />}
      </main>
    </WorkspaceShell>
  );
}

function ClientOverview() {
  const quotes = useMyQuotes();
  const bookings = useMyBookings();
  const pendingQuotes = (quotes.data ?? []).filter((q) => q.status === "released").slice(0, 4);
  const activeBookings = (bookings.data ?? []).filter((b) => b.status !== "cancelled").slice(0, 4);

  return (
    <div className="space-y-5">
      <PilotBanner />
      {/* grid-cols-1 = minmax(0, 1fr): long truncated titles widened the page on phones (24 Dec test). */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <KCard
          title="Quotes waiting for decision"
          right={
            <Link
              to="/client"
              search={{ tab: "quotations" }}
              className="text-[12px] text-saffron-deep font-medium hover:underline"
            >
              View all
            </Link>
          }
          bodyClass="divide-y divide-line"
        >
          {quotes.isPending ? (
            <Loading rows={2} />
          ) : !pendingQuotes.length ? (
            <Empty title="No pending quotes" />
          ) : (
            pendingQuotes.map((q) => (
              <div key={q.quoteId} className="px-5 py-3 flex items-center gap-3 text-[13px]">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[12px] text-navy font-semibold">{q.quoteId}</div>
                  <div className="truncate text-ink">{q.items.map((i) => i.title).join(", ")}</div>
                  <div className="text-[12px] text-mute">Valid until {fmtDay(q.validUntil)}</div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <div className="font-semibold">{inr(q.total)}</div>
                  <QuotePill status={q.status} />
                </div>
              </div>
            ))
          )}
        </KCard>

        <KCard
          title="Campaign tracker"
          right={
            <Link
              to="/client"
              search={{ tab: "bookings" }}
              className="text-[12px] text-saffron-deep font-medium hover:underline"
            >
              View all
            </Link>
          }
          bodyClass="divide-y divide-line"
        >
          {bookings.isPending ? (
            <Loading rows={2} />
          ) : !activeBookings.length ? (
            <Empty title="No active campaigns" />
          ) : (
            activeBookings.map((b) => (
              <div key={b.bookingId} className="px-5 py-3 space-y-2 text-[13px]">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[12px] text-navy font-semibold">
                      {b.bookingId}
                    </div>
                    <div className="truncate text-ink">
                      {b.items.map((i) => i.title).join(", ")}
                    </div>
                    <div className="text-[12px] text-mute">{dayRange(b.start, b.end)}</div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-semibold">{inr(b.total)}</div>
                    <Pill
                      tone={
                        b.status === "live" || b.status === "confirmed" ? "verified" : "neutral"
                      }
                    >
                      {b.status}
                    </Pill>
                  </div>
                </div>
                <CampaignStepper step={b.progressStep ?? (b.status === "completed" ? 4 : 3)} />
              </div>
            ))
          )}
        </KCard>
      </div>

      <KCard title="Quick actions">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            to="/marketplace"
            className="rounded-xl border border-line bg-card p-4 flex flex-col items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-saffron/50 hover:shadow-sm text-[13px] font-medium text-ink"
          >
            <Search size={20} className="text-saffron-deep" />
            Explore media
          </Link>
          <Link
            to="/client"
            search={{ tab: "quotations" }}
            className="rounded-xl border border-line bg-card p-4 flex flex-col items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-saffron/50 hover:shadow-sm text-[13px] font-medium text-ink"
          >
            <FileText size={20} className="text-navy" />
            Review quotes
          </Link>
          <Link
            to="/client"
            search={{ tab: "bookings" }}
            className="rounded-xl border border-line bg-card p-4 flex flex-col items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-saffron/50 hover:shadow-sm text-[13px] font-medium text-ink"
          >
            <MapPin size={20} className="text-verified" />
            Campaign proofs
          </Link>
          <Link
            to="/client"
            search={{ tab: "wallet" }}
            className="rounded-xl border border-line bg-card p-4 flex flex-col items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-saffron/50 hover:shadow-sm text-[13px] font-medium text-ink"
          >
            <Wallet size={20} className="text-hold" />
            Referral wallet
          </Link>
        </div>
      </KCard>
    </div>
  );
}

/** Counts only; every amount stays on the server-computed invoice rows. */
function ClientSummary() {
  const leads = useMyLeads();
  const quotes = useMyQuotes();
  const bookings = useMyBookings();
  const pay = useMyPayments();
  const n = (ready: boolean, v: number) => (ready ? v : "–");
  const toReview = (quotes.data ?? []).filter((q) => q.status === "released").length;
  return (
    <Stats
      items={[
        {
          label: "Open inquiries",
          value: n(
            !!leads.data,
            (leads.data ?? []).filter(
              (l) => !l.quoteApproved && !["won", "lost", "closed"].includes(l.status),
            ).length,
          ),
          icon: Inbox,
          iconTone: "bg-navy text-white",
        },
        {
          label: "Quotes to review",
          value: n(!!quotes.data, toReview),
          tone: toReview ? "hold" : undefined,
          icon: FileText,
          iconTone: "bg-hold-soft text-hold",
        },
        {
          label: "Active bookings",
          value: n(
            !!bookings.data,
            (bookings.data ?? []).filter((b) => b.status === "confirmed" || b.status === "live")
              .length,
          ),
          icon: CalendarCheck,
          iconTone: "bg-verified-soft text-verified",
        },
        {
          label: "Invoices to pay",
          value: n(
            !!pay.data,
            (pay.data?.invoices ?? []).filter(
              (i) => i.status === "issued" || i.status === "partially_paid",
            ).length,
          ),
          icon: ReceiptIndianRupee,
          iconTone: "bg-saffron/15 text-saffron-deep",
        },
      ]}
    />
  );
}

/** #28: a GST invoice needs the client's GSTIN and billing address; ask before one is raised. */
function BillingDetailsNotice() {
  const p = useClientProfile();
  const quotes = useMyQuotes();
  if (!p.data || !quotes.data?.length) return null;
  const missing = [!p.data.gstin && "GSTIN", !p.data.billingAddress && "billing address"].filter(
    Boolean,
  );
  if (!missing.length) return null;
  return (
    <Notice tone="hold">
      Add your {missing.join(" and ")} for GST invoices.{" "}
      <Link to="/client" search={{ tab: "profile" }} className="underline font-semibold">
        Profile
      </Link>
    </Notice>
  );
}
