import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { FINAL_VERIFICATION_LABEL, WO_STATUS_LABEL } from "@oohrena/shared";
import { Btn, KCard, Pill, Tabs } from "@/components/app/kit";
import { CampaignPipeline } from "@/components/app/campaign/CampaignStages";
import { VerificationDialog } from "@/components/app/Verification";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { useCampaignBoard } from "@/lib/execution-api";
import { cn } from "@/lib/utils";
import { dayRange } from "@/lib/format";

const STATUS_TONE = {
  scheduled: "hold",
  live: "verified",
  completed: "neutral",
  closed: "neutral",
  cancelled: "danger",
} as const;

/** Running campaigns (from the work order on), and every campaign from its inquiry by stage. */
export function Campaigns({ show }: { show?: string | undefined } = {}) {
  const [section, setSection] = useState<"running" | "stages">("running");
  return (
    <div className="space-y-5">
      <Tabs
        value={section}
        onChange={setSection}
        tabs={[
          { id: "running", label: "Running" },
          { id: "stages", label: "By stage" },
        ]}
      />
      {section === "running" ? <CampaignBoard show={show} /> : <CampaignPipeline />}
    </div>
  );
}

/** What a figure on the Overview counted. */
const SHOWN: Record<string, { label: string; values: readonly string[] }> = {
  scheduled: { label: "Scheduled", values: ["scheduled"] },
  live: { label: "Live", values: ["live"] },
  done: { label: "Completed or closed", values: ["completed", "closed"] },
};

/** Module 3: every active campaign on one screen — work orders, proof and issues at a glance. */
function CampaignBoard({ show }: { show: string | undefined }) {
  const shown = show ? SHOWN[show] : undefined;
  const [view, setView] = useState<"active" | "all">(shown ? "all" : "active");
  const board = useCampaignBoard(view);
  const [verify, setVerify] = useState<string>();
  const rows = board.data ?? [];
  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "campaignId",
      header: "Campaign",
      accessorFn: (c) => `${c.campaignId} ${c.bookingId}`,
      sortable: true,
      cell: (c) => (
        <div>
          {c.leadId ? (
            <Link
              to="/admin/leads/$leadId"
              params={{ leadId: c.leadId }}
              className="font-mono font-medium hover:text-saffron-deep"
            >
              {c.campaignId}
            </Link>
          ) : (
            <span className="font-mono font-medium">{c.campaignId}</span>
          )}
          <div className="font-mono text-[11px] text-mute">{c.bookingId}</div>
        </div>
      ),
    },
    {
      id: "client",
      header: "Client",
      accessorFn: (c) => c.client ?? "—",
      sortable: true,
    },
    {
      id: "dates",
      header: "Dates",
      accessorKey: "start",
      sortable: true,
      className: "whitespace-nowrap tabular-nums",
      cell: (c) => dayRange(c.start, c.end),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Scheduled", value: "scheduled" },
        { label: "Live", value: "live" },
        { label: "Completed", value: "completed" },
        { label: "Closed", value: "closed" },
        { label: "Cancelled", value: "cancelled" },
      ],
      cell: (c) => <Pill tone={STATUS_TONE[c.status]}>{c.status}</Pill>,
    },
    {
      id: "workOrders",
      header: "Work orders",
      accessorFn: (c) => c.workOrders.map((w) => `${w.vendor} ${w.status}`).join(", "),
      sortValue: (c) => c.workOrders.length,
      sortable: true,
      cell: (c) =>
        c.workOrders.length ? (
          <div className="space-y-1">
            {c.workOrders.map((w) => (
              <div key={w.workOrderId} className="flex items-center gap-2">
                <span className="truncate max-w-40">{w.vendor}</span>
                <Pill tone={w.status === "issue_raised" ? "danger" : "neutral"}>
                  {WO_STATUS_LABEL[w.status]}
                </Pill>
              </div>
            ))}
          </div>
        ) : (
          <span className="text-mute">—</span>
        ),
    },
    {
      id: "proof",
      header: "Proof",
      className: "whitespace-nowrap tabular-nums",
      accessorFn: (c) => c.proofs.verified,
      sortable: true,
      cell: (c) => (
        <>
          <span className="text-verified">{c.proofs.verified} verified</span>
          {c.proofs.toReview > 0 && (
            <span className="text-hold"> · {c.proofs.toReview} to review</span>
          )}
          {c.proofs.overdue > 0 && (
            <span className="text-destructive font-semibold"> · {c.proofs.overdue} overdue</span>
          )}
        </>
      ),
    },
    {
      id: "issues",
      header: "Issues",
      accessorKey: "openIssues",
      sortable: true,
      className: "tabular-nums",
      cell: (c) =>
        c.openIssues ? (
          <span className="text-destructive font-semibold">{c.openIssues}</span>
        ) : (
          <span className="text-mute">0</span>
        ),
    },
    {
      id: "verification",
      header: "Verification",
      cell: (c) => (
        <div className="flex items-center gap-2">
          <Pill tone={c.finalVerification === "pending" ? "neutral" : "verified"}>
            {FINAL_VERIFICATION_LABEL[c.finalVerification]}
          </Pill>
          <Btn variant="ghost" size="sm" onClick={() => setVerify(c.campaignId)}>
            Open
          </Btn>
        </div>
      ),
    },
  ];

  return (
    <KCard
      title="Campaigns"
      bodyClass="p-4"
      right={
        <div className="flex gap-1 text-[12px]">
          {(["active", "all"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                "px-2.5 h-7 rounded-md capitalize",
                view === v
                  ? "bg-navy text-navy-foreground font-semibold"
                  : "text-mute hover:text-ink",
              )}
            >
              {v}
            </button>
          ))}
        </div>
      }
    >
      {board.isError ? (
        <div role="alert" className="p-8 text-center text-destructive text-[13px]">
          {board.error.message}
        </div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(c) => c.campaignId}
          loading={board.isPending}
          startFilters={shown && { status: shown }}
          emptyTitle={view === "active" ? "No active campaigns" : "No campaigns"}
          searchPlaceholder="Search campaign, booking, client..."
          exportable
          exportFilename="admin-campaigns.csv"
        />
      )}
      <VerificationDialog campaignId={verify} onClose={() => setVerify(undefined)} />
    </KCard>
  );
}
