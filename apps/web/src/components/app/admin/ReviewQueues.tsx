import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ExternalLink, Eye, FileText, History } from "lucide-react";
import {
  KYC_DOC_LABEL,
  PRICING_UNIT_LABEL,
  type KycStatus,
  type ListingStatus,
  tidyName,
  SITE_GPS_STATE_LABEL,
} from "@oohrena/shared";
import { assetUrl } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { count, fmtDate, inr } from "@/lib/format";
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
import { Btn, KCard, Loading, Photo, Pill, btnClass } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { ask } from "@/components/app/ask";
import { SiteGpsPill } from "@/components/app/SiteGps";
import { gpsDetail } from "@/lib/site-gps-api";
import { useGpsFieldCheck } from "@/lib/site-gps-api";
import { useAdminAskReverify } from "@/lib/verifier-api";
import { KycPill, ListingPill } from "@/components/app/status";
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
import { UserName } from "@/components/app/admin/UserName";

type Decision = "approve" | "reject" | "suspend" | "reinstate" | "correction";
const VERB: Record<Decision, string> = {
  approve: "Approve",
  reject: "Reject",
  suspend: "Suspend",
  reinstate: "Reinstate",
  correction: "Ask for correction",
};

/** Every decision except approve/reinstate needs a written reason; the API enforces the same rule. */
function DecisionDialog({
  open,
  title,
  decision,
  price,
  gpsNeeded,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  decision: Decision;
  price?: number | undefined;
  /** D43: the site GPS isn't verified — approving needs a GPS note. */
  gpsNeeded?: boolean | undefined;
  busy: boolean;
  onClose: () => void;
  onConfirm: (v: { reason?: string; indicativePrice?: number; gpsNote?: string }) => void;
}) {
  const [reason, setReason] = useState("");
  const [gps, setGps] = useState("");
  const [p, setP] = useState(price ? String(price) : "");
  const [err, setErr] = useState<string>();
  const needsReason = decision === "reject" || decision === "suspend";
  const askGps = decision === "approve" && !!gpsNeeded;
  function go() {
    if (needsReason && reason.trim().length < 3)
      return setErr("Give a reason (at least 3 characters). The vendor will see it.");
    const n = Number(p);
    if (price !== undefined && !(n > 0)) return setErr("Enter the client-facing indicative price");
    if (askGps && gps.trim().length < 5)
      return setErr("Say how you checked the pin (at least 5 characters)");
    onConfirm({
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(price !== undefined ? { indicativePrice: n } : {}),
      ...(askGps ? { gpsNote: gps.trim() } : {}),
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
          {askGps && (
            <Field
              id="gps-note"
              label="GPS note — site GPS not verified (how you checked the pin)"
              placeholder="Pin checked on the map"
              value={gps}
              onChange={(e) => setGps(e.target.value)}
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
          {v.duplicateFlags.length > 0 && (
            <div className="text-destructive text-[11px] mt-0.5">
              {v.duplicateFlags.join(" · ")}
            </div>
          )}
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
            <div
              className={cn(
                "text-[11px]",
                v.kycStatus === "rejected" ? "text-destructive" : "text-mute",
              )}
            >
              Reason: {v.kycReason}
            </div>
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
      cell: (v) => (
        <Link
          to="/admin"
          search={{ tab: "listings", vendor: v.vendorId }}
          className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[12px] font-medium text-navy hover:bg-navy hover:text-white transition-colors"
          title={`View ${v.legalName}'s listings`}
        >
          {v.listingCount} site{v.listingCount === 1 ? "" : "s"} →
        </Link>
      ),
    },
    {
      id: "kycStatus",
      header: "KYC Status",
      accessorKey: "kycStatus",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Approved", value: "approved" },
        { label: "Pending", value: "pending" },
        { label: "Rejected", value: "rejected" },
        { label: "Suspended", value: "suspended" },
      ],
      cell: (v) => <KycPill status={v.kycStatus} missing={v.missingDocuments.length} />,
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
            className={btnClass({ variant: "secondary", className: "h-8 px-2.5 text-[12px]" })}
          >
            Review
          </Link>
          {v.kycStatus === "approved" && (
            <Link
              to="/v/$vendorId"
              params={{ vendorId: v.vendorId }}
              className={btnClass({ variant: "ghost", className: "h-8 px-2 text-[12px]" })}
              title="Public profile"
            >
              <ExternalLink size={13} />
            </Link>
          )}
          {v.kycStatus === "pending" && (
            <>
              <Btn
                needs="vendors.kyc.decide"
                variant="secondary"
                className="h-8 px-2.5 text-[12px]"
                onClick={() => setDlg({ id: v.vendorId, name: v.legalName, decision: "reject" })}
              >
                Reject
              </Btn>
              <Btn
                needs="vendors.kyc.decide"
                variant="dark"
                className="h-8 px-2.5 text-[12px]"
                disabled={v.missingDocuments.length > 0 || !v.hasPan}
                title={
                  !v.hasPan
                    ? "No PAN yet"
                    : v.missingDocuments.length
                      ? "Required documents missing"
                      : undefined
                }
                onClick={() => setDlg({ id: v.vendorId, name: v.legalName, decision: "approve" })}
              >
                Approve KYC
              </Btn>
              {(!v.hasPan || v.missingDocuments.length > 0) && (
                <span className="text-[12px] text-mute">
                  {!v.hasPan ? "No PAN yet" : `Missing: ${v.missingDocuments.join(", ")}`}
                </span>
              )}
            </>
          )}
          {v.kycStatus === "approved" && (
            <Btn
              needs="vendors.kyc.decide"
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => setDlg({ id: v.vendorId, name: v.legalName, decision: "suspend" })}
            >
              Suspend
            </Btn>
          )}
          {v.kycStatus === "suspended" && (
            <Btn
              needs="vendors.kyc.decide"
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              onClick={() => setDlg({ id: v.vendorId, name: v.legalName, decision: "reinstate" })}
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
                    {v.vendorId} · {tidyName(v.city ?? "")}
                  </div>
                </div>
                <KycPill status={v.kycStatus} missing={v.missingDocuments.length} />
              </div>
              <div className="text-[12px] text-mute">
                {v.contactName ?? "—"} · {count(v.documentCount, "document")} ·{" "}
                {count(v.listingCount, "site")}
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="secondary" size="sm" onClick={() => setDetailId(v.vendorId)}>
                  Quick view
                </Btn>
                <Link
                  to="/admin"
                  search={{ tab: "listings", vendor: v.vendorId }}
                  className={btnClass({ variant: "secondary", size: "sm" })}
                >
                  Listings ({v.listingCount})
                </Link>
                <Link
                  to="/admin/vendors/$vendorId"
                  params={{ vendorId: v.vendorId }}
                  search={{ tab: "vendors" }}
                  className={btnClass({ variant: "dark", size: "sm" })}
                >
                  Review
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
          <div className="text-destructive text-[13px]">
            {d.error?.message ?? "Vendor not found"}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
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
            <div className="md:col-span-2 pt-3 border-t border-line flex flex-wrap items-center justify-end gap-2">
              <Link
                to="/admin"
                search={{ tab: "listings", vendor: v.vendorId }}
                onClick={onClose}
                className={btnClass({ variant: "secondary", size: "sm" })}
              >
                View vendor listings →
              </Link>
              <Link
                to="/admin/vendors/$vendorId"
                params={{ vendorId: v.vendorId }}
                search={{ tab: "vendors" }}
                onClick={onClose}
                className={btnClass({ variant: "dark", size: "sm" })}
              >
                Open full KYC review
              </Link>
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
  { id: "correction_requested", label: "Correction" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Suspended" },
  { id: "expired", label: "Expired" },
];

export function ListingReviewQueue({
  vendorId,
  onClearVendor,
}: {
  vendorId?: string | undefined;
  onClearVendor?: (() => void) | undefined;
} = {}) {
  const [filter, setFilter] = useState<ListingStatus | undefined>(undefined);
  const canDecide = useCan("inventory.decide");
  const [selectedVendor, setSelectedVendor] = useState<string>(vendorId ?? "");
  useEffect(() => {
    setSelectedVendor(vendorId ?? "");
  }, [vendorId]);
  const effectiveVendor = vendorId && !onClearVendor ? vendorId : selectedVendor;
  const list = useAdminInventory(filter);
  const decide = useListingDecision();
  const setType = useSetDataType();
  const gpsCheck = useGpsFieldCheck();
  const askReverify = useAdminAskReverify();
  async function fieldCheck(l: AdminListing) {
    const r = await ask({
      title: `GPS field check · ${l.inventoryId}`,
      action: "Pin checked",
      label: "What was checked",
      body: l.gps ? `${gpsDetail(l.gps)} · Pin ${l.lat}, ${l.lng}` : undefined,
    });
    if (!r) return;
    gpsCheck.mutate(
      { inventoryId: l.inventoryId, note: r.reason },
      {
        onSuccess: () => toast.success("Field check recorded"),
        onError: (e) => toast.error(e.message),
      },
    );
  }
  const resolve = useResolveDuplicate();
  const [dlg, setDlg] = useState<{ l: AdminListing; decision: Decision }>();
  const [histId, setHistId] = useState<string>();
  const [calItem, setCalItem] = useState<{ inventoryId: string; title: string }>();

  const allRows = list.data?.items ?? [];
  const vendorChoices = Array.from(
    new Map(
      allRows
        .filter((l) => l.vendor?.vendorId)
        .map((l) => [l.vendor!.vendorId, l.vendor!.legalName]),
    ).entries(),
  ).sort((a, b) => a[1].localeCompare(b[1]));

  const rows = effectiveVendor
    ? allRows.filter((l) => l.vendor?.vendorId === effectiveVendor)
    : allRows;

  /** V1.17: send a live listing to the re-verification queue (for example after a buyer complaint). */
  const handleReverify = async (l: AdminListing) => {
    const r = await ask({
      title: `Ask for re-verification of ${l.inventoryId}`,
      action: "Ask",
      body: "The vendor is told. The listing stays live while it is checked.",
    });
    if (!r) return;
    askReverify.mutate(
      { inventoryId: l.inventoryId, reason: r.reason },
      {
        onSuccess: () => toast.success("Added to the re-verification queue"),
        onError: (x) => toast.error(x.message),
      },
    );
  };

  const handleDemo = async (l: AdminListing, dataType: "DEMO" | "VERIFIED") => {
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
  };

  const columns: ColumnDef<AdminListing>[] = [
    {
      id: "site",
      header: "Site",
      accessorFn: (l) =>
        `${l.title} ${l.inventoryId} ${l.categoryName} ${l.locality} ${l.city} ${l.vendor?.legalName ?? ""}`,
      sortValue: (l) => l.title,
      sortable: true,
      cell: (l) => (
        <div className="flex gap-3 min-w-60">
          <Photo
            src={l.photos[0]?.url}
            alt={l.title}
            width={320}
            className="size-14 rounded-lg shrink-0"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-ink">
              {l.title}{" "}
              <span className="font-mono text-[11px] font-normal text-mute">{l.inventoryId}</span>
            </div>
            <div className="text-mute text-[12px]">
              {l.categoryName} · {tidyName(l.locality)}, {tidyName(l.city)} {l.pin}
            </div>
            {l.statusReason && <div className="text-[11px] text-hold">{l.statusReason}</div>}
            {l.openDuplicates.map((d) => (
              <div
                key={d.flagId}
                className="mt-1 rounded border border-hold/40 bg-hold-soft px-2 py-1 text-[11px] flex flex-wrap items-center gap-2"
              >
                <AlertTriangle size={12} className="text-hold shrink-0" />
                <span>
                  Dup: <b className="font-mono">{d.other}</b> (score {d.score})
                </span>
                <button
                  type="button"
                  hidden={!canDecide}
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
                  Dismiss
                </button>
                <button
                  type="button"
                  hidden={!canDecide}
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
                        { onSuccess: () => toast.success("Marked as duplicate") },
                      );
                  }}
                >
                  Confirm dup
                </button>
              </div>
            ))}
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
      id: "vendor",
      header: "Vendor",
      accessorFn: (l) => l.vendor?.legalName ?? "—",
      sortable: true,
      filterable: true,
      cell: (l) => (
        <div className="text-[12px]">
          {l.vendor ? (
            <Link
              to="/admin/vendors/$vendorId"
              params={{ vendorId: l.vendor.vendorId }}
              className="font-medium hover:text-saffron-deep hover:underline"
            >
              {l.vendor.legalName}
            </Link>
          ) : (
            <div className="font-medium">—</div>
          )}
          <div className="font-mono text-[11px] text-mute">{l.vendor?.vendorId}</div>
          {l.vendor?.kycStatus !== "approved" && (
            <Pill tone="hold" className="mt-0.5">
              KYC {l.vendor?.kycStatus}
            </Pill>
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
    },
    {
      id: "rate",
      header: "Rate",
      align: "right",
      accessorKey: "rate",
      sortable: true,
      className: "whitespace-nowrap text-[12px]",
      cell: (l) => (
        <div>
          <div className="font-semibold">
            {inr(l.rate)}{" "}
            <span className="font-normal text-mute">{PRICING_UNIT_LABEL[l.pricingUnit]}</span>
          </div>
          <div className="text-mute">
            {l.indicativePrice
              ? `Client: ${inr(l.indicativePrice)}`
              : `Suggested: ${inr(l.suggestedPrice)}`}
          </div>
        </div>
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
        { label: "Rejected", value: "rejected" },
        { label: "Suspended", value: "suspended" },
        { label: "Correction", value: "correction_requested" },
        { label: "Expired", value: "expired" },
      ],
      cell: (l) => (
        <div className="flex flex-col gap-1 items-start">
          <ListingPill status={l.status} />
          {l.gps && l.gps.state !== "captured" && (
            <span title={gpsDetail(l.gps)}>
              <SiteGpsPill g={l.gps} />
            </span>
          )}
          {l.dataType && (
            <Pill tone={l.dataType === "DEMO" ? "hold" : "verified"}>{l.dataType}</Pill>
          )}
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      // #13: buttons wrap inside the cell instead of being clipped at 1366 px.
      className: "text-right min-w-[180px] max-w-[260px]",
      cell: (l) => {
        const vendorBlocked = l.vendor?.kycStatus !== "approved";
        const gpsBlocked =
          l.gps?.state === "field_check_pending" || l.gps?.state === "not_declared";
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Btn
              variant="ghost"
              className="h-8 px-2 text-[12px]"
              onClick={() => setHistId(l.inventoryId)}
              title="Change history"
            >
              <History size={13} />
            </Btn>
            {l.status === "pending" && (
              <>
                <Btn
                  needs="inventory.decide"
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => setDlg({ l, decision: "correction" })}
                >
                  Correction
                </Btn>
                <Btn
                  needs="inventory.decide"
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => setDlg({ l, decision: "reject" })}
                >
                  Reject
                </Btn>
                {l.gps?.state === "field_check_pending" && (
                  <Btn
                    needs="inventory.decide"
                    variant="secondary"
                    className="h-8 px-2.5 text-[12px]"
                    disabled={gpsCheck.isPending}
                    onClick={() => void fieldCheck(l)}
                  >
                    GPS field check
                  </Btn>
                )}
                <Btn
                  needs="inventory.decide"
                  variant="dark"
                  className="h-8 px-2.5 text-[12px]"
                  disabled={vendorBlocked}
                  title={
                    vendorBlocked
                      ? "Approve the vendor's KYC first"
                      : gpsBlocked
                        ? `${l.gps ? SITE_GPS_STATE_LABEL[l.gps.state] : "GPS not captured"} — approving asks for a GPS note (D43)`
                        : undefined
                  }
                  onClick={() => setDlg({ l, decision: "approve" })}
                >
                  Approve & list
                </Btn>
              </>
            )}
            {l.status === "approved" && (
              <>
                <Btn
                  needs="holds.manage"
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => setCalItem({ inventoryId: l.inventoryId, title: l.title })}
                >
                  Dates & holds
                </Btn>
                <Btn
                  needs="inventory.decide"
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => setDlg({ l, decision: "suspend" })}
                >
                  Suspend
                </Btn>
                <Btn
                  needs="inventory.decide"
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => void handleReverify(l)}
                >
                  Re-verify
                </Btn>
                <Btn
                  needs="inventory.decide"
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => void handleDemo(l, l.dataType === "DEMO" ? "VERIFIED" : "DEMO")}
                >
                  {l.dataType === "DEMO" ? "Mark VERIFIED" : "Mark DEMO"}
                </Btn>
              </>
            )}
            {l.status === "suspended" && (
              <Btn
                needs="inventory.decide"
                variant="secondary"
                className="h-8 px-2.5 text-[12px]"
                disabled={vendorBlocked}
                onClick={() => setDlg({ l, decision: "reinstate" })}
              >
                Reinstate
              </Btn>
            )}
          </div>
        );
      },
    },
  ];

  const activeVendorLabel =
    vendorChoices.find(([id]) => id === effectiveVendor)?.[1] ?? effectiveVendor;
  const lockedToVendor = Boolean(vendorId && !onClearVendor);

  return (
    <KCard
      title={
        effectiveVendor
          ? `Listings · ${activeVendorLabel} (${rows.length})`
          : `Listings (${rows.length})`
      }
      bodyClass="p-4"
      right={
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          {!lockedToVendor && vendorChoices.length > 0 && (
            <select
              aria-label="Filter by vendor"
              value={effectiveVendor}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedVendor(v);
                if (!v && onClearVendor) onClearVendor();
              }}
              className="h-7 rounded-md border border-line bg-card px-2 text-[12px] text-ink focus:border-navy focus:outline-none"
            >
              <option value="">All vendors</option>
              {vendorChoices.map(([id, name]) => (
                <option key={id} value={id}>
                  {name} ({id})
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-wrap gap-1">
            {LISTING_FILTERS.map((f) => (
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
        </div>
      }
    >
      {list.isError ? (
        <div className="p-8 text-center text-destructive text-[13px]">{list.error.message}</div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          keyExtractor={(l) => l.inventoryId}
          loading={list.isPending}
          emptyTitle={
            filter === "pending" ? "No listings waiting for review" : "No listings in this view"
          }
          searchPlaceholder="Search site title, ID, vendor, city..."
          exportable
          exportFilename="admin-listings-queue.csv"
        />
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
          gpsNeeded={
            !dlg.l.gps || ["not_declared", "field_check_pending"].includes(dlg.l.gps.state)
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

      <OwnerAvailabilityDialog
        scope="admin"
        listing={calItem}
        onClose={() => setCalItem(undefined)}
      />

      <ListingHistoryModal id={histId} onClose={() => setHistId(undefined)} />
    </KCard>
  );
}

function ListingHistoryModal({ id, onClose }: { id: string | undefined; onClose: () => void }) {
  const hist = useListingHistory(id, "admin");
  const rows = hist.data ?? [];
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Change history <span className="font-mono text-[13px] text-mute">{id}</span>
          </DialogTitle>
        </DialogHeader>
        <DataTable
          data={rows}
          keyExtractor={(h, i) => `${h.changedAt}-${h.field}-${i}`}
          loading={hist.isPending}
          defaultPageSize={5}
          emptyTitle="No changes recorded"
          searchPlaceholder="Filter field or actor..."
          columns={[
            {
              id: "changedAt",
              header: "When",
              accessorKey: "changedAt",
              sortable: true,
              className: "whitespace-nowrap text-[12px] text-mute",
              cell: (h) => fmtDate(h.changedAt),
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
              accessorFn: (h) => String(h.old ?? "—"),
              className: "text-mute text-[12px]",
            },
            {
              id: "new",
              header: "New",
              accessorFn: (h) => String(h.new ?? "—"),
              className: "text-[12px]",
            },
            {
              id: "changedBy",
              header: "Changed by",
              accessorKey: "changedBy",
              sortable: true,
              className: "text-mute text-[12px]",
              cell: (h) => <UserName id={h.changedBy} />,
            },
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}
