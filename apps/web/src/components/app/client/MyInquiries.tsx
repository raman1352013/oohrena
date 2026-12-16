import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { LeadStatus } from "@oohrena/shared";
import { api } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { dayRange, fmtDate, inr } from "@/lib/format";
import { useMyLeads, type MyLead } from "@/lib/marketplace-api";
import { Btn, KCard, Loading, Pill, btnClass } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";

const LABEL: Record<LeadStatus, string> = {
  new: "Received",
  under_review: "Under review",
  assigned: "Checking with media owner",
  quoted: "Quote ready",
  won: "Booked",
  lost: "Closed — not booked",
  closed: "Closed",
};
const TONE: Record<LeadStatus, "neutral" | "hold" | "saffron" | "verified"> = {
  new: "neutral",
  under_review: "hold",
  assigned: "hold",
  quoted: "saffron",
  won: "verified",
  lost: "neutral",
  closed: "neutral",
};

function StatusPill({ l }: { l: { status: LeadStatus; quoteApproved?: boolean | undefined } }) {
  return l.quoteApproved ? (
    <Pill tone="verified">Quote approved</Pill>
  ) : (
    <Pill tone={TONE[l.status]}>{LABEL[l.status]}</Pill>
  );
}

/** "Phoolbagh Chowk · INV-HRD-000001" (+ "and 2 more"), or null for a city-wide inquiry. */
const siteLine = (l: MyLead) => {
  const first = l.sites?.[0];
  if (!first) return null;
  const more = (l.sites?.length ?? 0) - 1;
  return `${first.title ?? "Site"} · ${first.inventoryId}${more > 0 ? ` and ${more} more` : ""}`;
};

export function ClientHeading() {
  const { data: user } = useSession();
  const me = useQuery({
    queryKey: ["client", "me"],
    queryFn: () => api<{ clientId: string; companyName: string | null }>("/clients/me"),
  });
  return (
    <div className="flex flex-wrap items-end gap-3">
      <h1 className="text-[22px] md:text-[26px] font-semibold tracking-tight text-navy">
        {me.data ? (me.data.companyName ?? user?.fullName ?? "") : "…"}
      </h1>
      <Link to="/marketplace" className={btnClass({ variant: "secondary", className: "ml-auto" })}>
        Browse media
      </Link>
    </div>
  );
}

/** Real inquiries (Lead IDs) for the signed-in client. */
export function MyInquiries() {
  const leads = useMyLeads();
  const rows = leads.data ?? [];
  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "leadId",
      header: "ID",
      accessorKey: "leadId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "requirement",
      header: "Requirement",
      accessorKey: "requirement",
      sortable: true,
      cell: (l) => (
        <div>
          <div className="font-medium line-clamp-1">{siteLine(l) ?? l.requirement}</div>
          {siteLine(l) && <div className="text-mute text-[12px] line-clamp-1">{l.requirement}</div>}
          <div className="text-mute text-[12px]">
            {l.inventoryIds.length
              ? `${l.inventoryIds.length} ${l.inventoryIds.length === 1 ? "site" : "sites"}`
              : l.city}
            {l.budget ? ` · Budget ${inr(l.budget)}` : ""}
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
      filterOptions: Array.from(
        new Set(rows.map((r) => r.city).filter((x): x is string => Boolean(x))),
      )
        .sort()
        .map((c) => ({ label: c, value: c })),
    },
    {
      id: "dates",
      header: "Date range",
      accessorFn: (l) => dayRange(l.from, l.to),
      sortValue: (l) => l.from,
      sortable: true,
      className: "whitespace-nowrap text-[12px] text-mute",
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (l) => (l.quoteApproved ? "quote_approved" : l.status),
      sortable: true,
      filterable: true,
      filterOptions: [
        ...(Object.keys(LABEL) as LeadStatus[]).map((s) => ({ label: LABEL[s], value: s })),
        { label: "Quote approved", value: "quote_approved" },
      ],
      cell: (l) => <StatusPill l={l} />,
    },
    {
      id: "createdAt",
      header: "Created",
      accessorKey: "createdAt",
      sortable: true,
      className: "text-mute text-[12px] whitespace-nowrap",
      cell: (l) => fmtDate(l.createdAt),
    },
  ];
  return (
    <KCard
      title="Inquiries"
      bodyClass="p-4"
      right={
        <Link to="/marketplace" className={btnClass({ className: "h-8 px-3 text-[12px]" })}>
          New inquiry
        </Link>
      }
    >
      {leads.isError ? (
        <div className="p-6 text-center text-destructive text-[13px]">{leads.error.message}</div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(l) => l.leadId}
          loading={leads.isPending}
          emptyTitle="No inquiries"
          searchPlaceholder="Search inquiries..."
          mobileCard={(l) => (
            <div className="space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[12px]">{l.leadId}</span>
                <StatusPill l={l} />
              </div>
              <div className="font-medium line-clamp-1">{siteLine(l) ?? l.requirement}</div>
              {siteLine(l) && (
                <div className="text-mute text-[12px] line-clamp-1">{l.requirement}</div>
              )}
              <div className="text-mute text-[12px]">
                {l.inventoryIds.length
                  ? `${l.inventoryIds.length} ${l.inventoryIds.length === 1 ? "site" : "sites"}`
                  : l.city}{" "}
                · {dayRange(l.from, l.to)}
                {l.budget ? ` · ${inr(l.budget)}` : ""}
              </div>
            </div>
          )}
        />
      )}
    </KCard>
  );
}
