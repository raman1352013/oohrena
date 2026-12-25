import { useState } from "react";
import { toast } from "sonner";
import { dayRange, fmtDate, fmtDay, inr } from "@/lib/format";
import { Download } from "lucide-react";
import { ApiError, assetUrl } from "@/lib/api";
import { ask } from "@/components/app/ask";
import {
  useUpdateClientProfile,
  useCancellation,
  useClientActions,
  useMyBookings,
  useMyQuotes,
  useQuoteDetail,
  type BookingView,
} from "@/lib/deals-api";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Btn, Empty, KCard, Loading, Notice, Pill } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { QuoteBreakdown, QuotePill } from "@/components/app/QuoteBreakdown";
import { cn } from "@/lib/utils";
import { ProofGallery } from "./ProofGallery";
import { ArtworkVersions } from "@/components/app/ArtworkVersions";
import { CancellationFee } from "@/components/app/CancellationFee";
import { todayIST } from "@oohrena/shared";

/** Real quotations addressed to this client: open one to see every line, earlier versions, and decide. */
export function MyQuotations() {
  const quotes = useMyQuotes();
  const bookings = useMyBookings();
  const [open, setOpen] = useState<string>();
  // 24 Dec test: a quote stays "approved" after OOHRENA books it, so the list never said "Booked".
  const bookingOf = new Map((bookings.data ?? []).map((b) => [b.quoteId, b.bookingId]));
  // Show the latest version per quote number.
  const latest = Object.values(
    (quotes.data ?? []).reduce<Record<string, NonNullable<typeof quotes.data>[number]>>(
      (acc, q) => {
        if (!acc[q.quoteNo] || acc[q.quoteNo]!.version < q.version) acc[q.quoteNo] = q;
        return acc;
      },
      {},
    ),
  );
  const columns: ColumnDef<(typeof latest)[number]>[] = [
    {
      id: "quoteId",
      header: "Quote ID",
      accessorKey: "quoteId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "sites",
      header: "Sites",
      minWidth: 220,
      accessorFn: (q) => `${q.items.map((i) => i.title).join(", ")} ${q.leadId}`,
      sortable: true,
      cell: (q) => (
        <div>
          <div className="line-clamp-1">{q.items.map((i) => i.title).join(", ")}</div>
          <div className="text-mute text-[12px]">Lead {q.leadId}</div>
        </div>
      ),
    },
    {
      id: "total",
      header: "Total",
      align: "right",
      accessorKey: "total",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (q) => inr(q.total),
    },
    {
      id: "validUntil",
      header: "Valid until",
      accessorKey: "validUntil",
      sortable: true,
      className: "text-mute text-[12px] whitespace-nowrap",
      cell: (q) => fmtDay(q.validUntil),
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (q) => (bookingOf.has(q.quoteId) ? "booked" : q.status),
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Released", value: "released" },
        { label: "Approved", value: "approved" },
        { label: "Rejected", value: "rejected" },
        { label: "Revision requested", value: "revision_requested" },
        { label: "Expired", value: "expired" },
        { label: "Booked", value: "booked" },
      ],
      cell: (q) =>
        bookingOf.has(q.quoteId) ? (
          <Pill tone="verified">Booked</Pill>
        ) : (
          <QuotePill status={q.status} />
        ),
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (q) => (
        <Btn
          variant={q.status === "released" ? "primary" : "secondary"}
          className="h-8 px-3 text-[12px]"
          onClick={() => setOpen(q.quoteId)}
        >
          {q.status === "released" ? "Review & decide" : "View"}
        </Btn>
      ),
    },
  ];
  return (
    <KCard title="Quotes" bodyClass="p-4">
      <DataTable
        data={latest}
        columns={columns}
        keyExtractor={(q) => q.quoteId}
        loading={quotes.isPending}
        emptyTitle="No quotes"
        searchPlaceholder="Search quotes..."
        mobileCard={(q) => (
          <div className="space-y-2 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[12px]">{q.quoteId}</span>
              <QuotePill status={q.status} />
            </div>
            <div className="line-clamp-1">{q.items.map((i) => i.title).join(", ")}</div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">{inr(q.total)}</span>
              <Btn
                variant={q.status === "released" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setOpen(q.quoteId)}
              >
                {q.status === "released" ? "Review & decide" : "View"}
              </Btn>
            </div>
          </div>
        )}
      />
      <QuoteDialog
        id={open}
        bookingId={open ? bookingOf.get(open) : undefined}
        onClose={() => setOpen(undefined)}
        onPick={setOpen}
      />
    </KCard>
  );
}

function QuoteDialog({
  id,
  bookingId,
  onClose,
  onPick,
}: {
  id: string | undefined;
  bookingId?: string | undefined;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const q = useQuoteDetail(id);
  const { decide } = useClientActions();
  const profile = useUpdateClientProfile();
  const [mode, setMode] = useState<"reject" | "revise">();
  const [comment, setComment] = useState("");
  const send = (decision: "approve" | "reject" | "revise") => {
    if (!id) return;
    if (decision !== "approve" && comment.trim().length < 3)
      return toast.error("Tell us why (at least 3 characters)");
    decide.mutate(
      { id, decision, ...(comment.trim() ? { comment: comment.trim() } : {}) },
      {
        onSuccess: () => {
          toast.success(
            decision === "approve"
              ? "Quote approved"
              : decision === "reject"
                ? "Quote rejected"
                : "Revision requested",
          );
          setMode(undefined);
          setComment("");
        },
        onError: (e) => {
          // The invoice needs a company name; ask for it once, here, then approve.
          const field =
            e instanceof ApiError
              ? (e.details as { field?: string } | undefined)?.field
              : undefined;
          if (decision === "approve" && field === "companyName") void addCompanyThenApprove();
          else toast.error(e.message);
        },
      },
    );
    return undefined;
  };
  async function addCompanyThenApprove() {
    const r = await ask({
      title: "Company name",
      label: "Company name (on the invoice)",
      action: "Save and approve",
    });
    if (!r) return;
    try {
      await profile.mutateAsync({ companyName: r.reason.trim() });
      send("approve");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }
  return (
    <Dialog
      open={!!id}
      onOpenChange={(o) => {
        if (!o) {
          setMode(undefined);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Quotation <span className="font-mono">{id}</span>
            {q.data && <QuotePill status={q.data.status} />}
          </DialogTitle>
        </DialogHeader>
        {q.isPending ? (
          <div className="h-48 bg-muted rounded-lg animate-pulse" />
        ) : q.isError ? (
          <p className="text-destructive">{q.error.message}</p>
        ) : (
          <div className="space-y-4">
            {(q.data.versions?.length ?? 0) > 1 && (
              <div className="flex flex-wrap gap-2 text-[12px]">
                {q.data.versions!.map((v) => (
                  <button
                    key={v.quoteId}
                    onClick={() => onPick(v.quoteId)}
                    className={cn(
                      "h-8 px-3 rounded-md border",
                      v.quoteId === id ? "bg-navy text-navy-foreground border-navy" : "border-line",
                    )}
                  >
                    V{v.version} · {inr(v.total)} · {v.status.replace("_", " ")}
                  </button>
                ))}
              </div>
            )}
            <QuoteBreakdown q={q.data} />
            <a
              href={assetUrl(`/api/v1/quotes/${encodeURIComponent(q.data.quoteId)}?format=pdf`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-saffron-deep hover:underline"
            >
              <Download size={13} aria-hidden />
              Download PDF
            </a>
            {q.data.terms && (
              <p className="text-[12px] text-mute whitespace-pre-line">{q.data.terms}</p>
            )}
            {q.data.decisionComment && (
              <p className="text-[13px] rounded-lg bg-muted px-3 py-2">
                Your note: “{q.data.decisionComment}”
              </p>
            )}
            {q.data.status === "released" &&
              (mode ? (
                <div className="space-y-2">
                  <label htmlFor="qc" className="font-medium text-[13px]">
                    {mode === "reject"
                      ? "Why are you rejecting this quote?"
                      : "What should we change?"}
                  </label>
                  <Textarea
                    id="qc"
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                  />
                  <DialogFooter>
                    <Btn variant="secondary" onClick={() => setMode(undefined)}>
                      Back
                    </Btn>
                    <Btn variant="dark" disabled={decide.isPending} onClick={() => send(mode)}>
                      {mode === "reject" ? "Reject quote" : "Request revision"}
                    </Btn>
                  </DialogFooter>
                </div>
              ) : (
                <DialogFooter className="gap-2">
                  <Btn variant="ghost" onClick={() => setMode("reject")}>
                    Reject
                  </Btn>
                  <Btn variant="secondary" onClick={() => setMode("revise")}>
                    Request revision
                  </Btn>
                  <Btn disabled={decide.isPending} onClick={() => send("approve")}>
                    Approve {inr(q.data.total)}
                  </Btn>
                </DialogFooter>
              ))}
            {q.data.status === "expired" && (
              <p className="text-[13px] text-destructive">Expired on {fmtDay(q.data.validUntil)}</p>
            )}
            {/* Live test 17 Dec (C1): after approval the client saw nothing next. */}
            {q.data.status === "approved" && bookingId && (
              <Notice>
                Booked as {bookingId}. The invoice and the campaign's progress are under Bookings.
              </Notice>
            )}
            {q.data.status === "approved" && !bookingId && (
              <Notice>
                {q.data.validUntil < todayIST()
                  ? `Approved. The quote's validity ended on ${fmtDay(q.data.validUntil)}; OOHRENA will confirm new dates or send a revised quote.`
                  : "Approved. OOHRENA is confirming the booking; it appears under Bookings with its invoice."}
              </Notice>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const CAMPAIGN_STEPS = ["Inquiry", "Quotation", "Booking", "Execution", "Report"] as const;

export function CampaignStepper({ step }: { step: number }) {
  return (
    // The names of the steps need about 450 px; in less room only the current one is named.
    <div className="@container">
      <ol className="flex items-center gap-1" aria-label="Campaign progress">
        {CAMPAIGN_STEPS.map((label, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li key={label} title={label} className="flex items-center flex-1 last:flex-none">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "size-5 rounded-full grid place-items-center text-[10px] font-bold border shrink-0",
                    done
                      ? "bg-verified border-verified text-white"
                      : active
                        ? "bg-saffron border-saffron text-white"
                        : "bg-card border-line text-mute",
                  )}
                >
                  {done ? "✓" : i + 1}
                </span>
                <span
                  className={cn(
                    "text-[11px] whitespace-nowrap",
                    i <= step ? "text-ink font-medium" : "text-mute",
                    !active && "hidden @md:inline",
                  )}
                >
                  {label}
                </span>
              </div>
              {i < CAMPAIGN_STEPS.length - 1 && (
                <div
                  className={cn("flex-1 min-w-2 h-0.5 mx-1", done ? "bg-verified" : "bg-line")}
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function MyBookings() {
  const b = useMyBookings();
  const { cancel } = useClientActions();
  const [target, setTarget] = useState<BookingView>();
  const [gallery, setGallery] = useState<string>();
  const [artwork, setArtwork] = useState<string>();
  const [reason, setReason] = useState("");
  const fee = useCancellation(target?.bookingId);
  const rows = b.data ?? [];

  const cols: ColumnDef<BookingView>[] = [
    {
      id: "bookingId",
      header: "Booking ID",
      accessorKey: "bookingId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "campaign",
      header: "Campaign & Progress",
      accessorFn: (x) => x.items.map((i) => i.title).join(", "),
      sortable: true,
      cell: (x) => (
        <div className="min-w-48 space-y-1.5">
          <div className="font-medium">{x.items.map((i) => i.title).join(", ")}</div>
          <div className="text-[12px] text-mute">
            {dayRange(x.start, x.end)} · Booked {fmtDate(x.createdAt)}
          </div>
          {x.status !== "cancelled" && (
            <div className="max-w-md pt-0.5">
              <CampaignStepper step={x.progressStep ?? (x.status === "completed" ? 4 : 3)} />
            </div>
          )}
          {x.cancellation && (
            <div className="text-[12px] text-destructive">
              Cancellation fee {inr(x.cancellation.fee)}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "total",
      header: "Total",
      align: "right",
      accessorKey: "total",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (x) => inr(x.total),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (x) => <Pill tone={x.status === "cancelled" ? "danger" : "verified"}>{x.status}</Pill>,
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (x) => (
        <div className="inline-flex max-w-44 flex-wrap justify-end gap-1.5">
          {x.status !== "cancelled" && (
            <Btn
              variant="secondary"
              className="h-8 px-3 text-[12px]"
              onClick={() => setGallery(x.bookingId)}
            >
              Proof & updates
            </Btn>
          )}
          {x.status !== "cancelled" && (
            <Btn
              variant="secondary"
              className="h-8 px-3 text-[12px]"
              onClick={() => setArtwork(x.bookingId)}
            >
              Artwork
            </Btn>
          )}
          {x.status === "confirmed" && (
            <Btn variant="ghost" className="h-8 px-3 text-[12px]" onClick={() => setTarget(x)}>
              Cancel
            </Btn>
          )}
        </div>
      ),
    },
  ];

  return (
    <KCard title="Bookings" bodyClass="p-4">
      <DataTable
        data={rows}
        columns={cols}
        keyExtractor={(x) => x.bookingId}
        loading={b.isPending}
        emptyTitle="No bookings"
        searchPlaceholder="Search booking or site..."
        exportable
        exportFilename="my-bookings.csv"
        mobileCard={(x) => (
          <div className="space-y-2 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[12px] font-semibold">{x.bookingId}</span>
              <Pill tone={x.status === "cancelled" ? "danger" : "verified"}>{x.status}</Pill>
            </div>
            <div className="font-medium">{x.items.map((i) => i.title).join(", ")}</div>
            <div className="text-[12px] text-mute">
              {dayRange(x.start, x.end)} · {inr(x.total)}
            </div>
            {x.status !== "cancelled" && (
              <CampaignStepper step={x.progressStep ?? (x.status === "completed" ? 4 : 3)} />
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {x.status !== "cancelled" && (
                <Btn variant="secondary" size="sm" onClick={() => setGallery(x.bookingId)}>
                  Proof & updates
                </Btn>
              )}
              {x.status !== "cancelled" && (
                <Btn variant="secondary" size="sm" onClick={() => setArtwork(x.bookingId)}>
                  Artwork
                </Btn>
              )}
              {x.status === "confirmed" && (
                <Btn variant="ghost" size="sm" onClick={() => setTarget(x)}>
                  Cancel
                </Btn>
              )}
            </div>
          </div>
        )}
      />
      <ProofGallery bookingId={gallery} onClose={() => setGallery(undefined)} />
      <Dialog open={!!artwork} onOpenChange={(o) => !o && setArtwork(undefined)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{artwork}</DialogTitle>
          </DialogHeader>
          {artwork && <ArtworkVersions bookingId={artwork} canUpload={false} canDecide />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(undefined)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel {target?.bookingId}?</DialogTitle>
          </DialogHeader>
          {target && fee.isPending && <Loading rows={2} />}
          {target && fee.isError && <Empty title={fee.error.message} />}
          {target && fee.data && (
            <div className="space-y-3 text-[13px]">
              <div className="rounded-lg border border-hold/30 bg-hold-soft p-3">
                <CancellationFee p={fee.data} />
              </div>
              <label htmlFor="cr" className="font-medium">
                Reason
              </label>
              <Textarea
                id="cr"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <DialogFooter>
                <Btn variant="secondary" onClick={() => setTarget(undefined)}>
                  Keep booking
                </Btn>
                <Btn
                  variant="dark"
                  disabled={reason.trim().length < 3 || cancel.isPending}
                  onClick={() =>
                    cancel.mutate(
                      { id: target.bookingId, reason: reason.trim() },
                      {
                        onSuccess: () => {
                          toast.success("Booking cancelled");
                          setTarget(undefined);
                          setReason("");
                        },
                        onError: (e) => toast.error(e.message),
                      },
                    )
                  }
                >
                  Cancel booking
                </Btn>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </KCard>
  );
}
