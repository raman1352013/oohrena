import { useState } from "react";
import { toast } from "sonner";
import { CalendarRange, History, Plus, Table2, Upload } from "lucide-react";
import { CATEGORY_DEFS, IMPORT_COLUMNS, PRICING_UNIT_LABEL } from "@oohrena/shared";
import { ApiError } from "@/lib/api";
import { inr } from "@/lib/format";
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
    draft: items.filter((i) => i.status === "draft" || i.status === "rejected").length,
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
          <div className="p-4 space-y-2.5">
            {items.map((l) => (
              <div
                key={l.inventoryId}
                className="rounded-xl border border-line bg-card p-3 flex flex-wrap items-center gap-4"
              >
                <div className="flex items-center gap-3 min-w-56 flex-1">
                  <Photo
                    src={l.photos[0]?.url}
                    alt={l.title}
                    className="w-16 h-12 rounded-lg shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-[13px] truncate">{l.title}</div>
                    <div className="text-[12px] text-mute truncate">
                      {l.locality}, {l.city} · {inr(l.rate)} {PRICING_UNIT_LABEL[l.pricingUnit]}
                    </div>
                    <div className="font-mono text-[11px] text-mute">{l.inventoryId}</div>
                  </div>
                </div>
                <div className="flex-1 min-w-60 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-mute">
                    <span>Next 30 days</span>
                    <ListingPill status={l.status} />
                  </div>
                  <div className="h-6 rounded-md overflow-hidden border border-line bg-canvas flex items-center">
                    <div
                      className={`h-full px-2.5 text-[11px] font-medium flex items-center w-full ${
                        l.status === "approved"
                          ? "bg-verified-soft text-verified"
                          : l.status === "pending"
                            ? "bg-hold-soft text-hold"
                            : "bg-muted text-mute"
                      }`}
                    >
                      {l.status === "approved"
                        ? "Open for booking — click Calendar to view/block dates"
                        : `Status: ${l.status}`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {l.status === "approved" && (
                    <Btn
                      variant="secondary"
                      size="sm"
                      onClick={() => setCalFor(l)}
                    >
                      Calendar
                    </Btn>
                  )}
                  <Btn
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing({ open: true, listing: l })}
                  >
                    Edit
                  </Btn>
                </div>
              </div>
            ))}
          </div>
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
                  accessorFn: (l) => `${l.title} ${l.inventoryId} ${l.categoryName} ${l.locality} ${l.city}`,
                  cell: (l) => (
                    <div className="flex gap-3">
                      <Photo
                        src={l.photos[0]?.url}
                        alt={l.title}
                        className="size-14 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold">{l.title}</div>
                        <div className="text-mute text-[12px]">
                          {l.categoryName} · {l.locality}, {l.city}
                        </div>
                        <div className="font-mono text-[11px] text-mute mt-0.5">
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
                  id: "city",
                  header: "City",
                  accessorKey: "city",
                  sortable: true,
                  filterable: true,
                  filterOptions: Array.from(new Set(items.map((i) => i.city)))
                    .sort()
                    .map((c) => ({ label: c, value: c })),
                },
                {
                  id: "rate",
                  header: "Your rate",
                  accessorKey: "rate",
                  sortable: true,
                  className: "whitespace-nowrap",
                  cell: (l) => (
                    <>
                      {inr(l.rate)}{" "}
                      <span className="text-mute text-[12px]">
                        {PRICING_UNIT_LABEL[l.pricingUnit]}
                      </span>
                    </>
                  ),
                },
                {
                  id: "status",
                  header: "Status",
                  accessorKey: "status",
                  filterable: true,
                  filterOptions: [
                    { label: "Approved", value: "approved" },
                    { label: "Pending", value: "pending" },
                    { label: "Draft", value: "draft" },
                    { label: "Rejected", value: "rejected" },
                    { label: "Suspended", value: "suspended" },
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
                      {l.status === "draft" && (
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
                    <Photo src={l.photos[0]?.url} alt={l.title} className="size-14 rounded-lg shrink-0" />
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
                    <Btn variant="secondary" size="sm" onClick={() => setEditing({ open: true, listing: l })}>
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
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Change history <span className="font-mono text-[13px] text-mute">{id}</span>
          </DialogTitle>
        </DialogHeader>
        {h.isPending ? (
          <p className="text-mute text-[13px]">Loading…</p>
        ) : !h.data?.length ? (
          <Empty title="No changes" />
        ) : (
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-mute border-b border-line">
                {["When", "Field", "Old", "New", "v"].map((x) => (
                  <th key={x} className="font-normal py-2 pr-3">
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {h.data.map((r, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(r.changedAt)}</td>
                  <td className="py-2 pr-3 font-mono">{r.field}</td>
                  <td className="py-2 pr-3 text-mute break-all">{show(r.old)}</td>
                  <td className="py-2 pr-3 break-all">{show(r.new)}</td>
                  <td className="py-2">{r.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
          <div className="max-h-56 overflow-y-auto border border-line rounded-lg">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-card">
                <tr className="text-left text-mute border-b border-line">
                  <th className="font-normal px-3 py-2">Row</th>
                  <th className="font-normal px-3 py-2">Field</th>
                  <th className="font-normal px-3 py-2">Problem</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className="px-3 py-1.5 font-mono">{r.row}</td>
                    <td className="px-3 py-1.5 font-mono">{r.field}</td>
                    <td className="px-3 py-1.5">{r.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </KCard>
  );
}
