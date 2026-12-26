import type { ListingStatus } from "@oohrena/shared";
import { fieldLabel } from "@/lib/api";
import { fmtDate, valueText } from "@/lib/format";
import { useListingHistory, type HistoryRow } from "@/lib/inventory-api";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ListingPill } from "@/components/app/status";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const value = (r: HistoryRow, v: unknown) =>
  r.field === "status" && v ? <ListingPill status={v as ListingStatus} /> : valueText(v);

/** Everything that changed on a listing and why. Staff also see who did it. */
export function ListingHistoryDialog({
  id,
  scope,
  onClose,
}: {
  id: string | undefined;
  scope: "vendor" | "admin";
  onClose: () => void;
}) {
  const h = useListingHistory(id, scope);
  const last: ColumnDef<HistoryRow> =
    scope === "admin"
      ? {
          id: "changedBy",
          header: "Changed by",
          accessorFn: (r) =>
            r.changedByName ?? (/^system$/i.test(r.changedBy) ? "System" : r.changedBy),
          sortable: true,
          className: "text-mute text-[12px]",
        }
      : {
          id: "version",
          header: "v",
          accessorKey: "version",
          sortable: true,
          className: "tabular-nums text-[12px]",
        };
  const columns: ColumnDef<HistoryRow>[] = [
    {
      id: "changedAt",
      header: "When",
      accessorKey: "changedAt",
      sortable: true,
      className: "whitespace-nowrap text-[12px] text-mute",
      cell: (r) => fmtDate(r.changedAt),
    },
    {
      id: "field",
      header: "Field",
      accessorFn: (r) => fieldLabel(r.field),
      sortable: true,
      filterable: true,
      className: "text-[12px]",
    },
    {
      id: "old",
      header: "Old",
      accessorFn: (r) => valueText(r.old),
      className: "text-mute break-all text-[12px]",
      cell: (r) => value(r, r.old),
    },
    {
      id: "new",
      header: "New",
      accessorFn: (r) => valueText(r.new),
      className: "break-all text-[12px]",
      cell: (r) => value(r, r.new),
    },
    {
      id: "reason",
      header: "Reason",
      accessorFn: (r) => r.reason ?? "",
      className: "text-[12px]",
    },
    last,
  ];
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Change history <span className="font-mono text-[13px] text-mute">{id}</span>
          </DialogTitle>
        </DialogHeader>
        <DataTable
          data={h.data ?? []}
          keyExtractor={(r, i) => `${r.changedAt}-${r.field}-${i}`}
          loading={h.isPending}
          defaultPageSize={5}
          emptyTitle="No changes"
          searchPlaceholder="Filter history..."
          columns={columns}
        />
      </DialogContent>
    </Dialog>
  );
}
