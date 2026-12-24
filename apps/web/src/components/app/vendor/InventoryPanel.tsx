import { useState } from "react";
import { toast } from "sonner";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  History,
  Plus,
  Table2,
  Upload,
} from "lucide-react";
import { CATEGORY_DEFS, IMPORT_COLUMNS, PRICING_UNIT_LABEL, todayIST } from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { inr } from "@/lib/format";
import { useMyWorkOrders } from "@/lib/deals-api";
import { useVendorRequests } from "@/lib/marketplace-api";
import {
  useImportCsv,
  useListingHistory,
  useMyInventory,
  useSubmitListing,
  type Listing,
} from "@/lib/inventory-api";
import { Btn, Empty, KCard, Loading, Photo, Pill } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ListingPill } from "@/components/app/status";
import { fmtDate } from "@/lib/format";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ListingEditor } from "./ListingEditor";
import { OwnerAvailabilityDialog } from "@/components/app/OwnerAvailabilityDialog";

export function InventoryPanel({ canList }: { canList: boolean }) {
  const inv = useMyInventory();
  const submit = useSubmitListing();
  const [editing, setEditing] = useState<{ open: boolean; listing?: Listing | undefined }>({
    open: false,
  });
  const [historyFor, setHistoryFor] = useState<string>();
  const [calFor, setCalFor] = useState<Listing>();
  const [view, setView] = useState<"table" | "timeline">("table");
  const items = inv.data?.items ?? [];
  const counts = {
    live: items.filter((i) => i.status === "approved").length,
    review: items.filter((i) => i.status === "pending").length,
    draft: items.filter(
      (i) =>
        i.status === "draft" ||
        i.status === "rejected" ||
        i.status === "correction_requested" ||
        i.status === "expired",
    ).length,
  };

  return (
    <>
      <KCard
        title="Listings"
        bodyClass=""
        right={
          <>
            <span className="text-[12px] text-mute">
              {counts.live} live · {counts.review} in review · {counts.draft} draft
            </span>
            <div className="flex rounded-lg border border-line bg-canvas p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setView("table")}
                className={`h-7 px-2.5 rounded-md flex items-center gap-1 ${
                  view === "table" ? "bg-navy text-navy-foreground font-semibold" : "text-mute"
                }`}
              >
                <Table2 size={13} />
                Table
              </button>
              <button
                type="button"
                onClick={() => setView("timeline")}
                className={`h-7 px-2.5 rounded-md flex items-center gap-1 ${
                  view === "timeline" ? "bg-navy text-navy-foreground font-semibold" : "text-mute"
                }`}
              >
                <CalendarRange size={13} />
                Timeline
              </button>
            </div>
            <Btn className="h-8 px-3 text-[12px]" onClick={() => setEditing({ open: true })}>
              <Plus size={14} />
              Add listing
            </Btn>
          </>
        }
      >
        {!canList && (
          <p className="px-5 pt-4 text-[12px] text-hold">Listings go live after KYC approval.</p>
        )}
        {inv.isPending ? (
          <Loading />
        ) : inv.isError ? (
          <div className="p-8 text-center text-[13px]">
            <div className="text-destructive">{inv.error.message}</div>
            <Btn variant="secondary" className="mt-3 h-8" onClick={() => void inv.refetch()}>
              Try again
            </Btn>
          </div>
        ) : !items.length ? (
          <div className="pb-8">
            <Empty title="No sites yet" />
            <div className="flex justify-center -mt-2">
              <Btn onClick={() => setEditing({ open: true })}>
                <Plus size={16} />
                Add your first site
              </Btn>
            </div>
          </div>
        ) : view === "timeline" ? (
          <InventoryGanttTimeline
            items={items}
            onCalendar={(l) => setCalFor(l)}
            onEdit={(l) => setEditing({ open: true, listing: l })}
          />
        ) : (
          <div className="p-4">
            <DataTable
              data={items}
              keyExtractor={(l) => l.inventoryId}
              searchPlaceholder="Search sites, IDs, cities..."
              exportable
              exportFilename="my-inventory.csv"
              columns={[
                {
                  id: "listing",
                  header: "Listing",
                  minWidth: 300,
                  accessorFn: (l) =>
                    `${l.title} ${l.inventoryId} ${l.categoryName} ${l.locality} ${l.city}`,
                  sortValue: (l) => l.title,
                  sortable: true,
                  cell: (l) => (
                    <div className="flex gap-3">
                      <Photo
                        src={l.photos[0]?.url}
                        alt={l.title}
                        className="size-14 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold leading-snug line-clamp-2">{l.title}</div>
                        <div className="text-mute text-[12px] truncate">{l.locality}</div>
                        <div className="font-mono text-[11px] text-mute mt-0.5 whitespace-nowrap">
                          {l.inventoryId}
                          {l.photos.length === 0 ? (
                            <span className="font-sans text-destructive"> · No photo</span>
                          ) : (
                            ` · ${l.photos.length} photo${l.photos.length === 1 ? "" : "s"}`
                          )}
                        </div>
                        {l.statusReason && (
                          <div
                            className={`text-[12px] mt-1 ${l.status === "rejected" ? "text-destructive" : "text-hold"}`}
                          >
                            {l.statusReason}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                },
                {
                  id: "format",
                  header: "Format",
                  accessorFn: (l) => l.categoryName.split(" /")[0] ?? l.categoryName,
                  sortable: true,
                  filterable: true,
                  className: "text-[12px] text-mute whitespace-nowrap",
                },
                {
                  id: "city",
                  header: "City",
                  accessorKey: "city",
                  sortable: true,
                  className: "whitespace-nowrap",
                  filterable: true,
                  filterOptions: Array.from(new Set(items.map((i) => i.city)))
                    .sort()
                    .map((c) => ({ label: c, value: c })),
                },
                {
                  id: "rate",
                  header: "Your rate",
                  align: "right",
                  accessorKey: "rate",
                  sortable: true,
                  className: "whitespace-nowrap",
                  cell: (l) => (
                    <>
                      {inr(l.rate)}{" "}
                      <span className="text-mute text-[12px]">
                        {PRICING_UNIT_LABEL[l.pricingUnit]}
                      </span>
                      {/* The client price set at approval, so the vendor isn't surprised on the marketplace (test report 14 Dec). */}
                      {l.priceOnRequest && (
                        <div className="text-[11px] text-hold">
                          Marketplace: Price on request until a media rate is approved
                        </div>
                      )}
                      {!l.priceOnRequest &&
                        l.indicativePrice != null &&
                        l.indicativePrice !== l.rate && (
                          <div className="text-[11px] text-mute">
                            Marketplace {inr(l.indicativePrice)}
                            {l.rate > 0 &&
                              ` (${l.indicativePrice > l.rate ? "+" : ""}${Math.round(((l.indicativePrice - l.rate) / l.rate) * 100)}%)`}
                          </div>
                        )}
                    </>
                  ),
                },
                {
                  id: "status",
                  header: "Status",
                  accessorKey: "status",
                  sortable: true,
                  filterable: true,
                  filterOptions: [
                    { label: "Approved", value: "approved" },
                    { label: "Pending", value: "pending" },
                    { label: "Draft", value: "draft" },
                    { label: "Rejected", value: "rejected" },
                    { label: "Suspended", value: "suspended" },
                    { label: "Correction requested", value: "correction_requested" },
                    { label: "Expired", value: "expired" },
                  ],
                  cell: (l) => (
                    <div className="flex flex-col gap-1">
                      <ListingPill status={l.status} />
                      {l.dataType === "DEMO" && <Pill tone="hold">DEMO</Pill>}
                    </div>
                  ),
                },
                {
                  id: "updatedAt",
                  header: "Updated",
                  accessorKey: "updatedAt",
                  sortable: true,
                  className: "text-mute text-[12px] whitespace-nowrap",
                  cell: (l) => fmtDate(l.updatedAt),
                },
                {
                  id: "actions",
                  header: "",
                  className: "text-right whitespace-nowrap space-x-2",
                  cell: (l) => (
                    <>
                      <button
                        className="text-mute hover:text-ink align-middle"
                        aria-label={`History of ${l.inventoryId}`}
                        onClick={() => setHistoryFor(l.inventoryId)}
                      >
                        <History size={15} />
                      </button>
                      {l.status === "approved" && (
                        <Btn
                          variant="secondary"
                          className="h-8 px-3 text-[12px]"
                          onClick={() => setCalFor(l)}
                        >
                          Availability
                        </Btn>
                      )}
                      <Btn
                        variant="secondary"
                        className="h-8 px-3 text-[12px]"
                        onClick={() => setEditing({ open: true, listing: l })}
                      >
                        {l.status === "pending" || l.status === "suspended" ? "View" : "Edit"}
                      </Btn>
                      {(l.status === "draft" ||
                        l.status === "correction_requested" ||
                        l.status === "expired") && (
                        <Btn
                          variant="dark"
                          className="h-8 px-3 text-[12px]"
                          disabled={submit.isPending || !l.photos.length}
                          title={!l.photos.length ? "Add a photo first" : undefined}
                          onClick={() =>
                            submit.mutate(l.inventoryId, {
                              onSuccess: () =>
                                toast.success(`${l.inventoryId} submitted for review`),
                              onError: (e) =>
                                toast.error(
                                  e instanceof ApiError &&
                                    (e.details as { problems?: string[] })?.problems
                                    ? (e.details as { problems: string[] }).problems.join("; ")
                                    : e.message,
                                ),
                            })
                          }
                        >
                          Submit
                        </Btn>
                      )}
                    </>
                  ),
                },
              ]}
              mobileCard={(l) => (
                <div className="space-y-3">
                  <div className="flex gap-3">
                    <Photo
                      src={l.photos[0]?.url}
                      alt={l.title}
                      className="size-14 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-[13px] truncate">{l.title}</div>
                        <ListingPill status={l.status} />
                      </div>
                      <div className="text-[12px] text-mute">
                        {l.city} · {inr(l.rate)} {PRICING_UNIT_LABEL[l.pricingUnit]}
                      </div>
                      <div className="font-mono text-[11px] text-mute">{l.inventoryId}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {l.status === "approved" && (
                      <Btn variant="secondary" size="sm" onClick={() => setCalFor(l)}>
                        Availability
                      </Btn>
                    )}
                    <Btn
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditing({ open: true, listing: l })}
                    >
                      {l.status === "pending" || l.status === "suspended" ? "View" : "Edit"}
                    </Btn>
                  </div>
                </div>
              )}
            />
          </div>
        )}
      </KCard>
      <ListingEditor
        open={editing.open}
        listing={editing.listing}
        onClose={() => setEditing({ open: false })}
      />
      <HistoryDialog id={historyFor} onClose={() => setHistoryFor(undefined)} />
      <OwnerAvailabilityDialog
        scope="vendor"
        listing={calFor}
        onClose={() => setCalFor(undefined)}
      />
    </>
  );
}

function HistoryDialog({ id, onClose }: { id: string | undefined; onClose: () => void }) {
  const h = useListingHistory(id, "vendor");
  const show = (v: unknown) =>
    v === null || v === undefined || v === ""
      ? "—"
      : typeof v === "object"
        ? JSON.stringify(v)
        : String(v);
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
          columns={[
            {
              id: "changedAt",
              header: "When",
              accessorKey: "changedAt",
              sortable: true,
              className: "whitespace-nowrap text-[12px]",
              cell: (r) => fmtDate(r.changedAt),
            },
            {
              id: "field",
              header: "Field",
              accessorKey: "field",
              sortable: true,
              filterable: true,
              className: "font-mono text-[12px]",
            },
            {
              id: "old",
              header: "Old",
              accessorFn: (r) => show(r.old),
              className: "text-mute break-all text-[12px]",
            },
            {
              id: "new",
              header: "New",
              accessorFn: (r) => show(r.new),
              className: "break-all text-[12px]",
            },
            {
              id: "version",
              header: "v",
              accessorKey: "version",
              sortable: true,
              className: "tabular-nums text-[12px]",
            },
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Example rows so vendors see the expected format, including category attribute columns. */
function templateCsv() {
  const attrKeys = [...new Set(CATEGORY_DEFS.flatMap((c) => c.attributes.map((a) => a.key)))];
  const head = [...IMPORT_COLUMNS, ...attrKeys.map((k) => `attr_${k}`)];
  const row = (o: Record<string, string>) =>
    head
      .map((h) => {
        const v = o[h] ?? "";
        return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      })
      .join(",");
  return [
    head.join(","),
    row({
      title: "Phoolbagh Chowk Unipole",
      category: "unipole",
      city: "Gwalior",
      state: "Madhya Pradesh",
      locality: "Phoolbagh",
      landmark: "Opp. Phoolbagh Gate",
      address: "Phoolbagh Rd, Lashkar",
      pin: "474001",
      lat: "26.2124",
      lng: "78.1772",
      rate: "45000",
      pricing_unit: "per_month",
      quantity: "1",
      attr_widthFt: "40",
      attr_heightFt: "20",
      attr_illuminated: "yes",
    }),
    row({
      title: "City E-rickshaw fleet",
      category: "erickshaw_auto",
      city: "Gwalior",
      state: "Madhya Pradesh",
      locality: "City-wide",
      address: "Depot, Thatipur",
      pin: "474011",
      lat: "26.2183",
      lng: "78.1828",
      rate: "900",
      pricing_unit: "per_vehicle_month",
      quantity: "50",
      attr_fleetSize: "50",
      attr_panelSize: "Back panel 3x2 ft",
    }),
  ].join("\n");
}

export function CsvImportCard() {
  const imp = useImportCsv();
  const [text, setText] = useState<string>();
  const [name, setName] = useState<string>();
  const [rows, setRows] = useState<{ row: number; field: string; message: string }[]>();
  const [msg, setMsg] = useState<string>();

  async function pick(file?: File) {
    setRows(undefined);
    setMsg(undefined);
    if (!file) return;
    if (file.size > 2_000_000) {
      setMsg("File is too large (max 2 MB)");
      return;
    }
    setText(await file.text());
    setName(file.name);
  }
  function run(dryRun: boolean) {
    if (!text) return;
    imp.mutate(
      { csv: text, dryRun },
      {
        onSuccess: (r) => {
          setRows(undefined);
          if (r.dryRun) setMsg(`All ${r.validRows} rows look good. Import them as drafts?`);
          else {
            toast.success(`Imported ${r.created.length} listings as drafts`);
            setMsg(undefined);
            setText(undefined);
            setName(undefined);
          }
        },
        onError: (e) => {
          const d =
            e instanceof ApiError
              ? (e.details as
                  { rows?: { row: number; field: string; message: string }[] } | undefined)
              : undefined;
          setRows(d?.rows);
          setMsg(e.message);
        },
      },
    );
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([templateCsv()], { type: "text/csv" }));
    a.download = "oohrena-inventory-template.csv";
    a.click();
  }

  return (
    <KCard
      title="Bulk import (CSV)"
      right={
        <button
          onClick={download}
          className="text-[12px] text-saffron-deep font-semibold hover:underline"
        >
          Download template
        </button>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="h-9 px-3 rounded-lg border border-line bg-card text-[12px] font-semibold flex items-center gap-2 cursor-pointer">
            <Upload size={14} />
            {name ?? "Choose CSV file"}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
          </label>
          <Btn
            variant="secondary"
            className="h-9 px-3 text-[12px]"
            disabled={!text || imp.isPending}
            onClick={() => run(true)}
          >
            Check file
          </Btn>
          <Btn
            variant="dark"
            className="h-9 px-3 text-[12px]"
            disabled={!text || imp.isPending}
            onClick={() => run(false)}
          >
            {imp.isPending ? "Working…" : "Import"}
          </Btn>
        </div>
        {msg && (
          <p className={rows?.length || imp.isError ? "text-destructive" : "text-verified"}>
            {msg}
          </p>
        )}
        {!!rows?.length && (
          <DataTable
            data={rows}
            keyExtractor={(r, i) => `${r.row}-${r.field}-${i}`}
            defaultPageSize={5}
            emptyTitle="No problems found"
            searchPlaceholder="Filter validation issues..."
            columns={[
              {
                id: "row",
                header: "Row",
                accessorKey: "row",
                sortable: true,
                className: "font-mono text-[12px]",
              },
              {
                id: "field",
                header: "Field",
                accessorKey: "field",
                sortable: true,
                filterable: true,
                className: "font-mono text-[12px]",
              },
              {
                id: "message",
                header: "Problem",
                accessorKey: "message",
                sortable: true,
                className: "text-[12px]",
              },
            ]}
          />
        )}
      </div>
    </KCard>
  );
}

const DAY_MS = 86_400_000;
const SHORT_DATE = (d: string) =>
  new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });

function InventoryGanttTimeline({
  items,
  onCalendar,
  onEdit,
}: {
  items: Listing[];
  onCalendar: (l: Listing) => void;
  onEdit: (l: Listing) => void;
}) {
  const [shiftWeeks, setShiftWeeks] = useState(0);
  const wos = useMyWorkOrders();
  const reqs = useVendorRequests();

  const start = new Date(`${todayIST()}T00:00:00Z`);
  const mondayDelta = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - mondayDelta + shiftWeeks * 7);

  const winStartMs = start.getTime();
  const totalMs = 56 * DAY_MS;
  const winEndMs = winStartMs + totalMs;

  const weeks = Array.from({ length: 8 }, (_, idx) => {
    const dt = new Date(winStartMs + idx * 7 * DAY_MS);
    return {
      key: dt.toISOString().slice(0, 10),
      label: dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }),
    };
  });

  const endStr = new Date(winEndMs - DAY_MS).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });

  const allFlights = [
    ...(wos.data ?? [])
      .filter((w) => w.status !== "cancelled")
      .flatMap((w) =>
        w.items.map((it) => ({
          id: `${w.workOrderId}-${it.inventoryId}`,
          inventoryId: it.inventoryId,
          label: `${w.workOrderId} · ${SHORT_DATE(it.from)} – ${SHORT_DATE(it.to)}`,
          title: `Work Order ${w.workOrderId} (${w.status.replace("_", " ")})`,
          kind: "booked" as const,
          startMs: Date.parse(`${it.from.slice(0, 10)}T00:00:00Z`),
          endMs: Date.parse(`${it.to.slice(0, 10)}T00:00:00Z`) + DAY_MS,
        })),
      ),
    ...(reqs.data ?? [])
      .filter((r) => r.status === "pending")
      .map((r) => ({
        id: r.requestId,
        inventoryId: r.inventoryId,
        label: `Hold · ${SHORT_DATE(r.from)} – ${SHORT_DATE(r.to)}`,
        title: `Pending confirmation (${r.requestId})`,
        kind: "hold" as const,
        startMs: Date.parse(`${r.from.slice(0, 10)}T00:00:00Z`),
        endMs: Date.parse(`${r.to.slice(0, 10)}T00:00:00Z`) + DAY_MS,
      })),
  ];

  return (
    <div className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-mute">
            <span className="w-3 h-2 rounded-xs bg-[#0891b2]" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5 text-mute">
            <span className="w-3 h-2 rounded-xs bg-verified" />
            Booked campaign
          </span>
          <span className="inline-flex items-center gap-1.5 text-mute">
            <span className="w-3 h-2 rounded-xs bg-[#7c3aed]" />
            Pending hold
          </span>
          <span className="inline-flex items-center gap-1.5 text-mute">
            <span className="w-3 h-2 rounded-xs bg-hold-soft border border-hold/40" />
            In review
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Btn
            variant="secondary"
            size="sm"
            onClick={() => setShiftWeeks((w) => w - 4)}
            title="Previous 4 weeks"
          >
            <ChevronLeft size={14} />
          </Btn>
          <Btn variant="secondary" size="sm" onClick={() => setShiftWeeks(0)}>
            Today
          </Btn>
          <Btn
            variant="secondary"
            size="sm"
            onClick={() => setShiftWeeks((w) => w + 4)}
            title="Next 4 weeks"
          >
            <ChevronRight size={14} />
          </Btn>
        </div>
      </div>

      <div className="overflow-x-auto border border-line rounded-xl bg-card">
        <div className="min-w-[820px]">
          <div className="grid grid-cols-[240px_1fr_124px] bg-canvas border-b border-line text-[11px] font-semibold text-mute">
            <div className="px-3 py-2.5">Site</div>
            <div className="grid grid-cols-8 divide-x divide-line/70">
              {weeks.map((wk) => (
                <div key={wk.key} className="px-2 py-2.5 text-center tabular-nums">
                  {wk.label}
                </div>
              ))}
            </div>
            <div className="px-3 py-2.5 text-right">Actions</div>
          </div>

          <div className="divide-y divide-line">
            {items.map((l) => {
              const flights = allFlights.filter(
                (f) =>
                  f.inventoryId === l.inventoryId && f.endMs > winStartMs && f.startMs < winEndMs,
              );
              const baseTone =
                l.status === "approved"
                  ? "bg-[#0891b2] text-white"
                  : l.status === "pending"
                    ? "bg-hold-soft text-hold border border-hold/30"
                    : l.status === "rejected"
                      ? "bg-destructive/10 text-destructive border border-destructive/30"
                      : "bg-muted text-mute";

              return (
                <div
                  key={l.inventoryId}
                  className="grid grid-cols-[240px_1fr_124px] items-center hover:bg-muted/30 transition-colors"
                >
                  <div className="px-3 py-2.5 flex items-center gap-2.5 min-w-0">
                    <Photo
                      src={l.photos[0]?.url}
                      alt={l.title}
                      className="w-12 h-9 rounded-md shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-[12px] truncate">{l.title}</div>
                      <div className="text-[11px] text-mute truncate">
                        {l.city} · {inr(l.rate)} {PRICING_UNIT_LABEL[l.pricingUnit]}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-[10px] text-mute">{l.inventoryId}</span>
                        {l.status !== "approved" && <ListingPill status={l.status} />}
                      </div>
                    </div>
                  </div>

                  <div className="relative px-1.5 py-2.5 self-stretch flex flex-col justify-center">
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-8 divide-x divide-line/50">
                      {weeks.map((wk) => (
                        <div key={wk.key} />
                      ))}
                    </div>
                    <div className="relative z-10 space-y-1">
                      <button
                        type="button"
                        onClick={() => (l.status === "approved" ? onCalendar(l) : onEdit(l))}
                        className={`w-full h-6 rounded px-2.5 flex items-center justify-between text-[11px] font-medium ${baseTone}`}
                      >
                        <span>
                          {l.status === "approved"
                            ? `${weeks[0]?.label ?? ""} · Available`
                            : `Status: ${l.status}`}
                        </span>
                        {l.status === "approved" && <span className="opacity-90">{endStr}</span>}
                      </button>

                      {flights.map((f) => {
                        const s = Math.max(winStartMs, f.startMs);
                        const e = Math.min(winEndMs, f.endMs);
                        const leftPct = ((s - winStartMs) / totalMs) * 100;
                        const widthPct = Math.max(4, ((e - s) / totalMs) * 100);
                        return (
                          <div key={f.id} className="relative h-6 w-full">
                            <button
                              type="button"
                              onClick={() => onCalendar(l)}
                              title={f.title}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className={`absolute top-0 h-6 rounded px-2 text-[11px] font-medium truncate text-left shadow-xs ${
                                f.kind === "booked"
                                  ? "bg-verified text-white"
                                  : "bg-[#7c3aed] text-white"
                              }`}
                            >
                              {f.label}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="px-3 py-2.5 flex items-center justify-end gap-1.5">
                    {l.status === "approved" && (
                      <Btn variant="secondary" size="sm" onClick={() => onCalendar(l)}>
                        Calendar
                      </Btn>
                    )}
                    <Btn variant="secondary" size="sm" onClick={() => onEdit(l)}>
                      Edit
                    </Btn>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
