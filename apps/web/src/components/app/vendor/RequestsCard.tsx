import { toast } from "sonner";
import { useRespond, useVendorRequests, type VendorRequest } from "@/lib/marketplace-api";
import { Btn, KCard, Pill } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ask } from "@/components/app/ask";
import { dayRange, left } from "@/lib/format";

/** Holds waiting for this vendor's confirmation (listings in on-request mode). */
export function RequestsCard() {
  const reqs = useVendorRequests();
  const respond = useRespond();
  const rows = reqs.data ?? [];
  const pendingCount = rows.filter((r) => r.status === "pending").length;

  const cols: ColumnDef<VendorRequest>[] = [
    {
      id: "site",
      header: "Site",
      accessorFn: (r) => `${r.title ?? ""} ${r.inventoryId}`.trim(),
      sortable: true,
      cell: (r) => (
        <div className="min-w-40">
          {r.title && <div className="font-medium">{r.title}</div>}
          <div className="font-mono text-[12px] text-mute">{r.inventoryId}</div>
        </div>
      ),
    },
    {
      id: "dates",
      header: "Dates",
      accessorKey: "from",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (r) => dayRange(r.from, r.to),
    },
    {
      id: "qty",
      header: "Qty",
      accessorKey: "qty",
      sortable: true,
      className: "tabular-nums text-[12px]",
    },
    {
      id: "respondBy",
      header: "Response window",
      accessorKey: "respondBy",
      sortable: true,
      className: "whitespace-nowrap",
      cell: (r) =>
        r.status === "pending" ? (
          <Pill tone="saffron">
            Respond within {left(new Date(r.respondBy).getTime() - Date.now())}
          </Pill>
        ) : (
          <span className="text-[12px] text-mute">—</span>
        ),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Pending", value: "pending" },
        { label: "Confirmed", value: "confirmed" },
        { label: "Declined", value: "declined" },
        { label: "Expired", value: "expired" },
        { label: "Cancelled", value: "cancelled" },
      ],
      cell: (r) => (
        <Pill
          tone={
            r.status === "confirmed" ? "verified" : r.status === "pending" ? "saffron" : "neutral"
          }
        >
          {r.status}
        </Pill>
      ),
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (r) =>
        r.status === "pending" ? (
          <div className="inline-flex gap-2 justify-end">
            <Btn
              variant="secondary"
              className="h-8 px-3 text-[12px]"
              disabled={respond.isPending}
              onClick={async () => {
                const a = await ask({
                  title: "Decline dates",
                  action: "Decline",
                  danger: true,
                  required: false,
                });
                if (!a) return;
                respond.mutate(
                  {
                    id: r.requestId,
                    response: "decline",
                    ...(a.reason ? { note: a.reason } : {}),
                  },
                  {
                    onSuccess: () => toast("Declined — dates released"),
                    onError: (e) => toast.error(e.message),
                  },
                );
              }}
            >
              Decline
            </Btn>
            <Btn
              variant="dark"
              className="h-8 px-3 text-[12px]"
              disabled={respond.isPending}
              onClick={() =>
                respond.mutate(
                  { id: r.requestId, response: "confirm" },
                  {
                    onSuccess: () => toast.success("Dates confirmed"),
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
            >
              Confirm dates
            </Btn>
          </div>
        ) : null,
    },
  ];

  return (
    <KCard
      title="Hold requests"
      bodyClass="p-4"
      right={pendingCount > 0 ? <Pill tone="saffron">{pendingCount} waiting</Pill> : undefined}
    >
      <DataTable
        data={rows}
        columns={cols}
        keyExtractor={(r) => r.requestId}
        loading={reqs.isPending}
        emptyTitle="No hold requests"
        searchPlaceholder="Search site ID or status..."
        exportable
        exportFilename="hold-requests.csv"
      />
    </KCard>
  );
}
