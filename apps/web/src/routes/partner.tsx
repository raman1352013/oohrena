import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LEAD_STATUSES, partnerLeadInput, type StateCode } from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { inr } from "@/lib/format";
import { Btn, KCard, Notice, Pill, Stats } from "@/components/app/kit";
import { Field, FormError } from "@/components/app/AuthShell";
import { CascadingCityPicker } from "@/components/app/LocationFields";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useCreatePartnerLead, usePartnerEarnings, usePartnerLeads } from "@/lib/partner-api";
import {
  BarChart3,
  CalendarCheck,
  CheckCircle2,
  Clock,
  HandCoins,
  ListChecks,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";
import { WalletPanel } from "@/components/app/WalletPanel";
import { DataTable } from "@/components/app/DataTable";

const PARTNER_TABS = ["refer", "referrals", "commission", "wallet"] as const;
type PartnerTab = (typeof PARTNER_TABS)[number];

const COMMISSION = {
  earned: { label: "Earned", tone: "verified" },
  pending: { label: "Pending", tone: "hold" },
  cancelled: { label: "Cancelled", tone: "neutral" },
} as const;
const commissionState = (b: { status: string; earned: boolean }): keyof typeof COMMISSION =>
  b.status === "cancelled" ? "cancelled" : b.earned ? "earned" : "pending";

export const Route = createFileRoute("/partner")({
  validateSearch: (s: Record<string, unknown>): { tab?: PartnerTab | undefined } =>
    PARTNER_TABS.includes(s["tab"] as PartnerTab) ? { tab: s["tab"] as PartnerTab } : {},
  head: () => ({
    meta: [{ title: "Referrals — OOHRENA" }],
  }),
  component: Partner,
});

function Partner() {
  const { tab = "refer" } = Route.useSearch();
  const item = (t: PartnerTab, label: string, icon: NavItem["icon"], n?: number): NavItem => ({
    id: t,
    label,
    icon,
    n,
    to: "/partner",
    search: t === "refer" ? {} : { tab: t },
    active: tab === t,
  });
  const { data: leads, isLoading: leadsLoading } = usePartnerLeads();
  const { data: earnings } = usePartnerEarnings();
  const createLead = useCreatePartnerLead();

  const [form, setForm] = useState({
    clientName: "",
    clientMobile: "",
    clientEmail: "",
    city: "",
    stateCode: "",
    budget: "",
    requirement: "",
  });
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setErrorMsg(null);
    const body = {
      clientName: form.clientName,
      clientMobile: form.clientMobile,
      city: form.city,
      ...(form.stateCode ? { stateCode: form.stateCode as StateCode } : {}),
      ...(form.clientEmail ? { clientEmail: form.clientEmail } : {}),
      ...(form.budget ? { budget: Number(form.budget) } : {}),
      requirement: form.requirement,
    };
    // All problems at once, on their fields (test report 14 Dec: browser pop-ups one at a time).
    const p = partnerLeadInput.safeParse(body);
    if (!p.success) {
      const fe = p.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      setFieldErr(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v?.[0] ?? ""])));
      return;
    }
    setFieldErr({});
    try {
      const res = await createLead.mutateAsync(body);
      setSuccessMsg(`Referred as ${res.leadId}`);
      setForm({
        clientName: "",
        clientMobile: "",
        clientEmail: "",
        city: "",
        stateCode: "",
        budget: "",
        requirement: "",
      });
    } catch (err: unknown) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length)
        setFieldErr(
          Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? ""])),
        );
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [k]: e.target.value });

  // Live test 17 Dec (PT5): the browser tab names the open section.
  useEffect(() => {
    document.title = `${{ refer: "New referral", referrals: "Referrals", commission: "Commission", wallet: "Wallet" }[tab]} — OOHRENA`;
  }, [tab]);

  return (
    <WorkspaceShell
      label="Partner"
      groups={[
        {
          items: [
            item("refer", "New referral", UserPlus),
            item("referrals", "Referrals", ListChecks, leads?.length),
            item("commission", "Commission", HandCoins),
            item("wallet", "Wallet", Wallet),
          ],
        },
      ]}
    >
      <main className="max-w-[1216px] mx-auto px-4 md:px-8 py-6 space-y-6">
        <h1 className="text-[22px] font-semibold">
          {
            {
              refer: "New referral",
              referrals: "Referrals",
              commission: "Commission",
              wallet: "Wallet",
            }[tab]
          }
        </h1>

        <Stats
          items={[
            {
              label: "Referrals",
              value: earnings?.totalLeads ?? leads?.length ?? 0,
              icon: Users,
              iconTone: "bg-navy text-white",
            },
            {
              label: "Booked",
              value: earnings?.convertedBookings ?? 0,
              icon: CalendarCheck,
              iconTone: "bg-saffron/15 text-saffron-deep",
            },
            {
              label: "Commission earned",
              value: inr(earnings?.earnedCommission ?? 0),
              tone: "verified",
              icon: CheckCircle2,
              iconTone: "bg-verified-soft text-verified",
            },
            {
              label: "Commission pending",
              value: inr(earnings?.pendingCommission ?? 0),
              tone: "hold",
              icon: Clock,
              iconTone: "bg-hold-soft text-hold",
            },
          ]}
        />

        {tab === "refer" && (
          <KCard title="New referral">
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {successMsg && <Notice>{successMsg}</Notice>}
              <FormError message={errorMsg ?? undefined} />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field
                  id="ref-name"
                  error={fieldErr["clientName"]}
                  label="Advertiser"
                  required
                  value={form.clientName}
                  onChange={set("clientName")}
                />
                <Field
                  id="ref-mobile"
                  error={fieldErr["clientMobile"]}
                  label="Mobile"
                  type="tel"
                  required
                  value={form.clientMobile}
                  onChange={set("clientMobile")}
                />
                <Field
                  id="ref-email"
                  error={fieldErr["clientEmail"]}
                  label="Email"
                  type="email"
                  value={form.clientEmail}
                  onChange={set("clientEmail")}
                />
                <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <CascadingCityPicker
                    city={form.city}
                    state={form.stateCode}
                    onChange={(at) => setForm((p) => ({ ...p, ...at }))}
                    required
                    cityError={fieldErr["city"]}
                    idPrefix="ref"
                  />
                </div>
                <Field
                  id="ref-budget"
                  error={fieldErr["budget"]}
                  label="Budget (₹)"
                  type="number"
                  min={0}
                  value={form.budget}
                  onChange={set("budget")}
                />
                <div className="md:col-span-3 space-y-1.5">
                  <Label htmlFor="ref-req" className="text-[13px] text-ink">
                    Requirement{" "}
                    <span aria-hidden className="text-destructive">
                      *
                    </span>
                  </Label>
                  <Textarea
                    id="ref-req"
                    required
                    rows={3}
                    value={form.requirement}
                    onChange={set("requirement")}
                    aria-invalid={!!fieldErr["requirement"]}
                  />
                  {fieldErr["requirement"] && (
                    <p className="text-[12px] text-destructive">{fieldErr["requirement"]}</p>
                  )}
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <Btn type="submit" disabled={createLead.isPending}>
                  {createLead.isPending ? "Submitting…" : "Refer"}
                </Btn>
              </div>
            </form>
          </KCard>
        )}

        {tab === "referrals" && (
          <KCard title="Referrals" bodyClass="p-4">
            <DataTable
              data={leads ?? []}
              loading={leadsLoading}
              keyExtractor={(l) => l.leadId}
              emptyTitle="No referrals"
              searchPlaceholder="Search lead, client, city..."
              exportable
              exportFilename="partner-referrals.csv"
              columns={[
                {
                  id: "leadId",
                  header: "Lead ID",
                  accessorKey: "leadId",
                  sortable: true,
                  className: "font-mono text-[12px] whitespace-nowrap",
                },
                {
                  id: "client",
                  header: "Client",
                  accessorFn: (l) => `${l.clientName ?? ""} ${l.city} ${l.requirement}`,
                  sortValue: (l) => l.clientName || l.city,
                  sortable: true,
                  cell: (l) => (
                    <div>
                      <div className="font-medium">
                        {l.clientName || "Client"} · {l.city}
                      </div>
                      <div className="text-[12px] text-mute line-clamp-1">{l.requirement}</div>
                    </div>
                  ),
                },
                {
                  id: "budget",
                  header: "Budget",
                  accessorKey: "budget",
                  sortable: true,
                  cell: (l) =>
                    l.budget ? <span className="font-semibold">{inr(l.budget)}</span> : "—",
                },
                {
                  id: "status",
                  header: "Status",
                  accessorKey: "status",
                  sortable: true,
                  filterable: true,
                  filterOptions: LEAD_STATUSES.map((s) => ({
                    label: s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " "),
                    value: s,
                  })),
                  cell: (l) => (
                    <Pill
                      tone={
                        l.status === "won" ? "verified" : l.status === "quoted" ? "hold" : "neutral"
                      }
                    >
                      {l.status.replace("_", " ")}
                    </Pill>
                  ),
                },
                {
                  id: "booking",
                  header: "Booking / Quotes",
                  accessorFn: (l) => l.booking?.bookingId ?? `${l.quotesCount} quotes`,
                  sortable: true,
                  cell: (l) =>
                    l.booking ? (
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] font-mono text-mute">
                          {l.booking.bookingId}
                        </span>
                        <Pill tone={l.booking.status === "cancelled" ? "danger" : "verified"}>
                          {l.booking.status}
                        </Pill>
                      </div>
                    ) : (
                      <span className="text-[12px] text-mute">
                        {l.quotesCount} {l.quotesCount === 1 ? "quote" : "quotes"}
                      </span>
                    ),
                },
              ]}
            />
          </KCard>
        )}

        {tab === "commission" && (
          <KCard title="Commission" bodyClass="p-4">
            <DataTable
              data={earnings?.breakdown ?? []}
              loading={!earnings}
              keyExtractor={(b) => b.bookingId}
              emptyTitle="No commission"
              searchPlaceholder="Search client, booking, lead..."
              exportable
              exportFilename="partner-commission.csv"
              columns={[
                {
                  id: "clientName",
                  header: "Client",
                  accessorKey: "clientName",
                  sortable: true,
                  className: "font-medium",
                },
                {
                  id: "bookingId",
                  header: "Booking",
                  accessorKey: "bookingId",
                  sortable: true,
                  className: "font-mono text-[12px]",
                },
                {
                  id: "leadId",
                  header: "Lead",
                  accessorKey: "leadId",
                  sortable: true,
                  className: "font-mono text-[12px] text-mute",
                },
                {
                  id: "commissionAmount",
                  header: "Commission",
                  accessorKey: "commissionAmount",
                  sortable: true,
                  className: "font-semibold",
                  cell: (b) => inr(b.commissionAmount),
                },
                {
                  id: "earned",
                  header: "Status",
                  accessorFn: commissionState,
                  sortable: true,
                  filterable: true,
                  filterOptions: Object.entries(COMMISSION).map(([value, { label }]) => ({
                    label,
                    value,
                  })),
                  cell: (b) => {
                    const { label, tone } = COMMISSION[commissionState(b)];
                    return <Pill tone={tone}>{label}</Pill>;
                  },
                },
              ]}
            />
          </KCard>
        )}
        {tab === "wallet" && <WalletPanel role="growth_partner" />}
      </main>
    </WorkspaceShell>
  );
}
