import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ExternalLink, Eye, FileText } from "lucide-react";
import {
  KYC_DOC_LABEL,
  PRICING_UNIT_LABEL,
  type KycStatus,
  type ListingStatus,
} from "@oohrena/shared";
import { assetUrl } from "@/lib/api";
import { inr } from "@/lib/format";
import {
  useAdminInventory,
  useAdminVendor,
  useAdminVendors,
  useKycDecision,
  useListingDecision,
  useListingHistory,
  useResolveDuplicate,
  useSetDataType,
  type AdminListing,
  type AdminVendorRow,
} from "@/lib/inventory-api";
import { Btn, Empty, KCard, Loading, Pill } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ask } from "@/components/app/ask";
import { KycPill, ListingPill } from "@/components/app/status";
import { fmtDate } from "@/lib/format";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/app/AuthShell";
import { OwnerAvailabilityDialog } from "@/components/app/OwnerAvailabilityDialog";
import { cn } from "@/lib/utils";

type Decision = "approve" | "reject" | "suspend" | "reinstate";
const VERB: Record<Decision, string> = {
  approve: "Approve",
  reject: "Reject",
  suspend: "Suspend",
  reinstate: "Reinstate",
};

/** Every decision except approve/reinstate needs a written reason; the API enforces the same rule. */
function DecisionDialog({
  open,
  title,
  decision,
  price,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  decision: Decision;
  price?: number | undefined;
  busy: boolean;
  onClose: () => void;
  onConfirm: (v: { reason?: string; indicativePrice?: number }) => void;
}) {
  const [reason, setReason] = useState("");
  const [p, setP] = useState(price ? String(price) : "");
  const [err, setErr] = useState<string>();
  const needsReason = decision === "reject" || decision === "suspend";
  function go() {
    if (needsReason && reason.trim().length < 3)
      return setErr("Give a reason (at least 3 characters). The vendor will see it.");
    const n = Number(p);
    if (price !== undefined && !(n > 0)) return setErr("Enter the client-facing indicative price");
    onConfirm({
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(price !== undefined ? { indicativePrice: n } : {}),
    });
    return undefined;
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setReason("");
          setErr(undefined);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {VERB[decision]} {title}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          {price !== undefined && (
            <Field
              id="price"
              label="Client price (₹)"
              inputMode="decimal"
              value={p}
              onChange={(e) => setP(e.target.value)}
            />
          )}
          <div className="space-y-1.5">
            <label htmlFor="reason" className="font-medium">
              {needsReason ? "Reason" : "Note"}
            </label>
            <Textarea
              id="reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {err && <p className="text-destructive text-[12px]">{err}</p>}
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn
            variant={decision === "approve" || decision === "reinstate" ? "primary" : "dark"}
            disabled={busy}
            onClick={go}
          >
            {busy ? "Saving…" : VERB[decision]}
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const KYC_FILTERS: { id: KycStatus | "submitted" | undefined; label: string }[] = [
  { id: undefined, label: "All" },
  { id: "submitted", label: "Submitted" },
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Suspended" },
];

/** "today", "1 day ago", "3 days ago" — how long a vendor has waited for review. */
function ageText(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

export function VendorKycQueue() {
  const [filter, setFilter] = useState<KycStatus | "submitted" | undefined>(undefined);
  const list = useAdminVendors(filter);
  const decide = useKycDecision();
  const [detailId, setDetailId] = useState<string>();
  const [dlg, setDlg] = useState<{ id: string; name: string; decision: Decision }>();

  const rows = list.data?.items ?? [];
  const cityOptions = Array.from(new Set(rows.map((v) => v.city).filter(Boolean)))
    .sort()
    .map((c) => ({ label: c, value: c }));

  const columns: ColumnDef<AdminVendorRow>[] = [
    {
      id: "vendor",
      header: "Vendor",
      accessorFn: (v) => `${v.legalName} ${v.vendorId} ${v.contactName ?? ""} ${v.pan}`,
      sortable: true,
      cell: (v) => (
        <div className="min-w-48">
          <div className="font-semibold text-ink">
            {v.legalName}{" "}
            <span className="font-mono text-[11px] font-normal text-mute">{v.vendorId}</span>
          </div>
          <div className="text-[12px] text-mute">
            {v.contactName ?? "—"} · PAN <span className="font-mono">{v.pan}</span>
          </div>
          {v.missingDocuments.length > 0 && (
            <div className="text-hold text-[11px] mt-0.5">
              Missing: {v.missingDocuments.map((t) => KYC_DOC_LABEL[t]).join(", ")}
            </div>
          )}
          {v.submittedAt && v.kycStatus === "pending" && (
            <div className="text-[11px] text-mute">
              Submitted {ageText(v.submittedAt)}
              {v.reviewedAt ? ` · reviewed ${fmtDate(v.reviewedAt)}` : ""}
            </div>
          )}
          {v.kycReason && (
            <div className="text-[11px] text-destructive">Reason: {v.kycReason}</div>
          )}
        </div>
      ),
    },
    {
      id: "city",
      header: "City",
      accessorKey: "city",
      sortable: true,
      filterable: true,
      filterOptions: cityOptions,
    },
    {
      id: "docs",
      header: "Docs",
      accessorKey: "documentCount",
      sortable: true,
      className: "tabular-nums whitespace-nowrap",
      cell: (v) => `${v.documentCount} doc${v.documentCount === 1 ? "" : "s"}`,
    },
    {
      id: "listings",
      header: "Sites",
      accessorKey: "listingCount",
      sortable: true,
      className: "tabular-nums whitespace-nowrap",
      cell: (v) => `${v.listingCount} site${v.listingCount === 1 ? "" : "s"}`,
    },
    {
      id: "kycStatus",
      header: "KYC Status",
      accessorKey: "kycStatus",
      filterable: true,
      filterOptions: [
        { label: "Approved", value: "approved" },
        { label: "Pending", value: "pending" },
        { label: "Rejected", value: "rejected" },
        { label: "Suspended", value: "suspended" },
      ],
      cell: (v) => <KycPill status={v.kycStatus} />,
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (v) => (
        <div className="inline-flex flex-wrap justify-end gap-1.5">
          <Btn
            variant="ghost"
            className="h-8 px-2.5 text-[12px]"
            onClick={() => setDetailId(v.vendorId)}
          >
            <Eye size={13} />
            Quick view
          </Btn>
          <Link
            to="/admin/vendors/$vendorId"
            params={{ vendorId: v.vendorId }}
            search={{ tab: "vendors" }}
          >
            <Btn variant="secondary" className="h-8 px-2.5 text-[12px]" tabIndex={-1}>
              Review
            </Btn>
          </Link>
          {v.kycStatus === "approved" && (
            <Link to="/v/$vendorId" params={{ vendorId: v.vendorId }}>
              <Btn variant="ghost" className="h-8 px-2 text-[12px]" tabIndex={-1} title="Public profile">
                <ExternalLink size={13} />
              </Btn>
            </Link>
          )}
          {v.kycStatus === "pending" && (
            <>
              <Btn
                variant="secondary"
                className="h-8 px-2.5 text-[12px]"
                onClick={() =>
                  setDlg({ id: v.vendorId, name: v.legalName, decision: "reject" })
                }
              >
                Reject
              </Btn>
              <Btn
                variant="dark"
                className="h-8 px-2.5 text-[12px]"
                disabled={v.missingDocuments.length > 0}
                title={v.missingDocuments.length ? "Required documents missing" : undefined}
                onClick={() =>
                  setDlg({ id: v.vendorId, name: v.legalName, decision: "approve" })
                }
              >
                Approve KYC
              </Btn>
            </>
          )}
          {v.kycStatus === "approved" && (
            <Btn
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              onClick={() =>
                setDlg({ id: v.vendorId, name: v.legalName, decision: "suspend" })
              }
            >
              Suspend
            </Btn>
          )}
          {v.kycStatus === "suspended" && (
            <Btn
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              onClick={() =>
                setDlg({ id: v.vendorId, name: v.legalName, decision: "reinstate" })
              }
            >
              Reinstate
            </Btn>
          )}
        </div>
      ),
    },
  ];

  return (
    <KCard
      title={`Vendors (${list.data?.total ?? rows.length})`}
      bodyClass="p-4"
      right={
        <div className="flex flex-wrap gap-1 text-[12px]">
          {KYC_FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                "px-2.5 h-7 rounded-md transition-colors",
                filter === f.id
                  ? "bg-navy text-navy-foreground font-semibold"
                  : "text-mute hover:text-ink hover:bg-canvas",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
    >
      {list.isError ? (
        <div className="p-8 text-center text-destructive text-[13px]">{list.error.message}</div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(v) => v.vendorId}
          loading={list.isPending}
          emptyTitle={
            filter === "pending" || filter === "submitted"
              ? "No vendors waiting for KYC review"
              : "No vendors found"
          }
          searchPlaceholder="Search vendor name, ID, PAN, city..."
          exportable
          exportFilename="vendors-directory.csv"
          mobileCard={(v) => (
            <div className="space-y-2 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{v.legalName}</div>
                  <div className="font-mono text-[11px] text-mute">
                    {v.vendorId} · {v.city}
                  </div>
                </div>
                <KycPill status={v.kycStatus} />
              </div>
              <div className="text-[12px] text-mute">
                {v.contactName ?? "—"} · {v.documentCount} docs · {v.listingCount} sites
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="secondary" size="sm" onClick={() => setDetailId(v.vendorId)}>
                  Quick view
                </Btn>
                <Link
                  to="/admin/vendors/$vendorId"
                  params={{ vendorId: v.vendorId }}
                  search={{ tab: "vendors" }}
                >
                  <Btn variant="dark" size="sm" tabIndex={-1}>
                    Review
                  </Btn>
                </Link>
              </div>
            </div>
          )}
        />
      )}
      <VendorDetailDialog id={detailId} onClose={() => setDetailId(undefined)} />
      {dlg && (
        <DecisionDialog
          open
          title={dlg.name}
          decision={dlg.decision}
          busy={decide.isPending}
          onClose={() => setDlg(undefined)}
          onConfirm={(x) =>
            decide.mutate(
              { id: dlg.id, decision: dlg.decision, ...(x.reason ? { reason: x.reason } : {}) },
              {
                onSuccess: (r) => {
                  toast.success(`${dlg.name}: KYC ${r.kycStatus}`);
                  setDlg(undefined);
                },
                onError: (e) => toast.error(e.message),
              },
            )
          }
        />
      )}
    </KCard>
  );
}

function VendorDetailDialog({ id, onClose }: { id: string | undefined; onClose: () => void }) {
  const d = useAdminVendor(id);
  const v = d.data;
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>{v?.legalName ?? "Vendor details"}</span>
            {id && <span className="font-mono text-[12px] text-mute">{id}</span>}
          </DialogTitle>
        </DialogHeader>
        {d.isPending ? (
          <Loading rows={3} />
        ) : d.isError || !v ? (
          <div className="text-destructive text-[13px]">{d.error?.message ?? "Vendor not found"}</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4 text-[13px]">
            <div className="space-y-1.5">
              <div className="text-mute uppercase tracking-wider font-semibold text-[11px]">
                Contact &amp; Tax
              </div>
              <div>
                {v.contact?.name ?? "—"} · {v.contact?.email ?? "—"} · {v.contact?.mobile ?? "—"}
              </div>
              <div>
                PAN <span className="font-mono">{v.pan}</span>
                {v.gstin && (
                  <>
                    {" "}
                    · GSTIN <span className="font-mono">{v.gstin}</span>
                  </>
                )}
              </div>
              <div className="text-mute text-[12px]">Registered {fmtDate(v.createdAt)}</div>
              <div className="text-mute uppercase tracking-wider font-semibold text-[11px] pt-2">
                Bank (masked)
              </div>
              <div>
                {v.bank ? (
                  <>
                    {v.bank.accountName} · <span className="font-mono">{v.bank.accountNo}</span> ·{" "}
                    {v.bank.ifsc}
                  </>
                ) : (
                  <span className="text-mute">Not added yet</span>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-mute uppercase tracking-wider font-semibold text-[11px]">
                Documents (opening one is logged)
              </div>
              {v.documents.length ? (
                v.documents.map((doc) => (
                  <a
                    key={doc.docId}
                    href={assetUrl(`/api/v1/files/${doc.fileId}`)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-saffron-deep hover:underline"
                  >
                    <FileText size={13} />
                    {KYC_DOC_LABEL[doc.type]}
                    <span className="text-mute">
                      · {fmtDate(doc.uploadedAt)} · {doc.status}
                    </span>
                  </a>
                ))
              ) : (
                <div className="text-mute">No documents uploaded</div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const LISTING_FILTERS: { id: ListingStatus | undefined; label: string }[] = [
  { id: undefined, label: "All" },
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Suspended" },
];

export function ListingReviewQueue() {
  const [filter, setFilter] = useState<ListingStatus | undefined>(undefined);
  const list = useAdminInventory(filter);
  const decide = useListingDecision();
  const setType = useSetDataType();
  const [dlg, setDlg] = useState<{ l: AdminListing; decision: Decision }>();

  return (
    <KCard
      title="Listings"
      bodyClass=""
      right={
        <div className="flex gap-1 text-[12px]">
          {LISTING_FILTERS.map((f) => (
            <button
              key={f.label}
              onClick={() => setFilter(f.id)}
              className={cn(
                "px-2.5 h-7 rounded-md",
                filter === f.id
                  ? "bg-navy text-navy-foreground font-semibold"
                  : "text-mute hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
    >
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <div className="p-8 text-center text-destructive text-[13px]">{list.error.message}</div>
      ) : !list.data.items.length ? (
        <Empty
          title={
            filter === "pending" ? "No listings waiting for review" : "No listings in this view"
          }
        />
      ) : (
        <div className="divide-y divide-line">
          {list.data.items.map((l) => (
            <ListingRow
              key={l.inventoryId}
              l={l}
              onDecide={(decision) => setDlg({ l, decision })}
              onDemo={async (dataType) => {
                const r = await ask({
                  title: dataType === "DEMO" ? "Mark as DEMO" : "Mark as VERIFIED",
                  action: "Mark",
                  ...(dataType === "DEMO" && {
                    body: "DEMO listings can never be quoted or booked.",
                  }),
                });
                if (!r) return;
                setType.mutate(
                  { id: l.inventoryId, dataType, reason: r.reason },
                  {
                    onSuccess: () => toast.success(`${l.inventoryId} marked ${dataType}`),
                    onError: (e) => toast.error(e.message),
                  },
                );
              }}
            />
          ))}
        </div>
      )}
      {dlg && (
        <DecisionDialog
          open
          title={`${dlg.l.inventoryId}`}
          decision={dlg.decision}
          busy={decide.isPending}
          price={
            dlg.decision === "approve" ? (dlg.l.indicativePrice ?? dlg.l.suggestedPrice) : undefined
          }
          onClose={() => setDlg(undefined)}
          onConfirm={(x) =>
            decide.mutate(
              { id: dlg.l.inventoryId, decision: dlg.decision, ...x },
              {
                onSuccess: (r) => {
                  toast.success(`${r.inventoryId} is now ${r.status}`);
                  setDlg(undefined);
                },
                onError: (e) => toast.error(e.message),
              },
            )
          }
        />
      )}
    </KCard>
  );
}

function ListingRow({
  l,
  onDecide,
  onDemo,
}: {
  l: AdminListing;
  onDecide: (d: Decision) => void;
  onDemo: (t: "DEMO" | "VERIFIED") => void;
}) {
  const [showHist, setShowHist] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const resolve = useResolveDuplicate();
  const hist = useListingHistory(showHist ? l.inventoryId : undefined, "admin");
  const vendorBlocked = l.vendor?.kycStatus !== "approved";
  return (
    <div className="px-5 py-4 text-[13px] space-y-3">
      <div className="flex flex-wrap gap-4">
        <div className="flex gap-2 shrink-0">
          {l.photos.slice(0, 2).map((p) => (
            <a key={p.fileId} href={assetUrl(p.url)} target="_blank" rel="noreferrer">
              <img
                src={assetUrl(p.url)}
                alt="Site"
                className="h-20 w-28 object-cover rounded-md border border-line"
              />
            </a>
          ))}
          {!l.photos.length && (
            <div className="h-20 w-28 rounded-md border border-dashed border-line grid place-items-center text-[11px] text-mute">
              No photo
            </div>
          )}
        </div>
        <div className="flex-1 min-w-60 space-y-0.5">
          <div className="font-semibold">
            {l.title} <span className="font-mono text-[12px] text-mute">{l.inventoryId}</span>
          </div>
          <div className="text-mute text-[12px]">
            {l.categoryName} · {l.address}, {l.locality}, {l.city} {l.pin} · {l.lat.toFixed(5)},{" "}
            {l.lng.toFixed(5)}
          </div>
          <div className="text-[12px]">
            Vendor: <b>{l.vendor?.legalName}</b>{" "}
            <span className="font-mono text-mute">{l.vendor?.vendorId}</span>{" "}
            {vendorBlocked && (
              <Pill tone="hold" className="ml-1">
                KYC {l.vendor?.kycStatus}
              </Pill>
            )}
          </div>
          <div className="text-[12px]">
            Vendor rate {inr(l.rate)} {PRICING_UNIT_LABEL[l.pricingUnit]} · qty {l.quantity}
            {l.indicativePrice ? (
              <> · client price {inr(l.indicativePrice)}</>
            ) : (
              <> · suggested {inr(l.suggestedPrice)}</>
            )}
          </div>
          <div className="text-[12px] text-mute">
            {Object.entries(l.attributes)
              .map(([k, v]) => `${k}: ${String(v)}`)
              .join(" · ")}
          </div>
          {l.statusReason && <div className="text-[12px] text-hold">{l.statusReason}</div>}
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-1.5">
            <ListingPill status={l.status} />
            {l.dataType && (
              <Pill tone={l.dataType === "DEMO" ? "hold" : "verified"}>{l.dataType}</Pill>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {l.status === "pending" && (
              <>
                <Btn
                  variant="secondary"
                  className="h-8 px-3 text-[12px]"
                  onClick={() => onDecide("reject")}
                >
                  Reject
                </Btn>
                <Btn
                  variant="dark"
                  className="h-8 px-3 text-[12px]"
                  disabled={vendorBlocked}
                  title={vendorBlocked ? "Approve the vendor's KYC first" : undefined}
                  onClick={() => onDecide("approve")}
                >
                  Approve & list
                </Btn>
              </>
            )}
            {l.status === "approved" && (
              <>
                <Btn
                  variant="secondary"
                  className="h-8 px-3 text-[12px]"
                  onClick={() => setCalOpen(true)}
                >
                  Dates & holds
                </Btn>
                <Btn
                  variant="secondary"
                  className="h-8 px-3 text-[12px]"
                  onClick={() => onDecide("suspend")}
                >
                  Suspend
                </Btn>
                <Btn
                  variant="secondary"
                  className="h-8 px-3 text-[12px]"
                  onClick={() => onDemo(l.dataType === "DEMO" ? "VERIFIED" : "DEMO")}
                >
                  {l.dataType === "DEMO" ? "Mark VERIFIED" : "Mark DEMO"}
                </Btn>
              </>
            )}
            {l.status === "suspended" && (
              <Btn
                variant="secondary"
                className="h-8 px-3 text-[12px]"
                disabled={vendorBlocked}
                onClick={() => onDecide("reinstate")}
              >
                Reinstate
              </Btn>
            )}
          </div>
          <button
            className="text-[12px] text-saffron-deep hover:underline"
            onClick={() => setShowHist(!showHist)}
          >
            {showHist ? "Hide history" : "Change history"}
          </button>
        </div>
      </div>
      <OwnerAvailabilityDialog
        scope="admin"
        listing={calOpen ? { inventoryId: l.inventoryId, title: l.title } : undefined}
        onClose={() => setCalOpen(false)}
      />
      {l.openDuplicates.map((d) => (
        <div
          key={d.flagId}
          className="rounded-lg border border-hold/40 bg-hold-soft px-3 py-2 text-[12px] flex flex-wrap items-center gap-3"
        >
          <AlertTriangle size={14} className="text-hold" />
          <span className="flex-1">
            Possible duplicate of <b className="font-mono">{d.other}</b> — {d.reasons.join(", ")}{" "}
            (score {d.score})
          </span>
          <button
            className="font-semibold text-ink hover:underline"
            onClick={async () => {
              const r = await ask({
                title: "Not a duplicate",
                action: "Dismiss flag",
                label: "Note",
              });
              if (r)
                resolve.mutate(
                  { flagId: d.flagId, resolution: "dismissed", note: r.reason },
                  { onSuccess: () => toast.success("Flag dismissed") },
                );
            }}
          >
            Not a duplicate
          </button>
          <button
            className="font-semibold text-destructive hover:underline"
            onClick={async () => {
              const r = await ask({
                title: "Confirm duplicate",
                action: "Confirm",
                danger: true,
                label: "Note",
              });
              if (r)
                resolve.mutate(
                  { flagId: d.flagId, resolution: "confirmed", note: r.reason },
                  {
                    onSuccess: () =>
                      toast.success(
                        "Marked as duplicate — reject the listing to keep it off the marketplace",
                      ),
                  },
                );
            }}
          >
            Confirm duplicate
          </button>
        </div>
      ))}
      {showHist && (
        <div className="border border-line rounded-lg max-h-48 overflow-y-auto">
          {hist.isPending ? (
            <div className="p-3 text-mute text-[12px]">Loading…</div>
          ) : (
            <table className="w-full text-[12px]">
              <tbody>
                {(hist.data ?? []).map((h, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className="px-3 py-1.5 whitespace-nowrap text-mute">
                      {fmtDate(h.changedAt)}
                    </td>
                    <td className="px-3 py-1.5 font-mono">{h.field}</td>
                    <td className="px-3 py-1.5 text-mute">{String(h.old ?? "—")}</td>
                    <td className="px-3 py-1.5">{String(h.new ?? "—")}</td>
                    <td className="px-3 py-1.5 font-mono text-mute">{h.changedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
