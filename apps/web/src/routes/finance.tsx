import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  ClipboardList,
  Download,
  Eye,
  FileText,
  HandCoins,
  Landmark,
  LifeBuoy,
  ListChecks,
  NotebookPen,
  ReceiptIndianRupee,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  MAX_DOC_BYTES,
  PAYMENT_MODES,
  refundDue,
  todayIST,
  type PaymentDirection,
  type PaymentStatus,
} from "@oohrena/shared";
import { assetUrl } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { count, dayRange, fmtDate, fmtDay, inr, selectCls } from "@/lib/format";
import {
  fetchVendorBank,
  useFinanceActions,
  useFinanceBookings,
  useFinanceOverview,
  usePayables,
  usePendingRefunds,
  useVendorBanks,
  usePaymentHistory,
  usePayments,
  useReconciliation,
  useReconciliationIssues,
  type FinanceBooking,
  type PayableRow,
} from "@/lib/finance-api";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Btn, Empty, KCard, Loading, Pill, Row, Stats, btnClass } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";
import { MoneyPdf } from "@/components/app/FinanceCards";
import { WorkspaceShell, type NavItem } from "@/components/app/WorkspaceShell";
import { ask } from "@/components/app/ask";
import { Field, FormError } from "@/components/app/AuthShell";
import { DailyReports } from "@/components/app/work/DailyReports";
import { TaskBoard } from "@/components/app/work/TaskBoard";
import { SupportDesk } from "@/components/app/support/Support";
import { TaskPage } from "@/components/app/work/TaskPage";
import { useTasks } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";

const FINANCE_TABS = [
  "queue",
  "bookings",
  "payables",
  "banks",
  "refunds",
  "all",
  "work",
  "daily",
  "support",
] as const;
type Tab = (typeof FINANCE_TABS)[number];

export const Route = createFileRoute("/finance")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { tab?: Tab | undefined; task?: string | undefined } => ({
    ...(FINANCE_TABS.includes(s["tab"] as Tab) ? { tab: s["tab"] as Tab } : {}),
    ...(typeof s["task"] === "string" && /^TSK-/.test(s["task"]) ? { task: s["task"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Finance & Reconciliation — OOHRENA" },
      {
        name: "description",
        content:
          "Invoices, maker-checker payment verification, vendor payables, refunds and booking-wise reconciliation.",
      },
    ],
  }),
  component: FinancePage,
});

const PAY_TONE: Record<PaymentStatus, "hold" | "verified" | "danger"> = {
  unverified: "hold",
  verified: "verified",
  rejected: "danger",
};

function FinancePage() {
  const ov = useFinanceOverview();
  const search = Route.useSearch();
  // An unknown ?tab= (old link, typo) opens the default list, never an empty page (local test 18 Dec).
  const tab: Tab = search.tab && FINANCE_TABS.includes(search.tab) ? search.tab : "queue";
  const tasks = useTasks("mine").data?.counts;
  const navigate = useNavigate();
  // Each number opens the list behind it (test report 14 Dec).
  const open = (t: Tab) => () =>
    void navigate({ to: "/finance", search: t === "queue" ? {} : { tab: t } });
  const o = ov.data;
  const item = (t: Tab, label: string, icon: NavItem["icon"], n?: number): NavItem => ({
    id: t,
    label,
    icon,
    n,
    to: "/finance",
    search: t === "queue" ? {} : { tab: t },
    active: tab === t,
  });
  const kpis = [
    {
      label: "Payments to verify",
      onClick: open("queue"),
      value: o?.toVerify ?? "—",
      icon: ShieldCheck,
      iconTone: "bg-hold-soft text-hold",
    },
    {
      label: "Bookings without invoice",
      onClick: open("bookings"),
      value: o?.uninvoicedBookings ?? "—",
      icon: ReceiptIndianRupee,
      iconTone: "bg-navy text-white",
    },
    {
      label: "Open invoices",
      onClick: open("bookings"),
      value: o?.invoicesOpen ?? "—",
      icon: FileText,
      iconTone: "bg-saffron/15 text-saffron-deep",
    },
    {
      label: "Overdue invoices",
      onClick: open("bookings"),
      value: o?.overdueInvoices ?? "—",
      tone: o?.overdueInvoices ? ("danger" as const) : undefined,
      icon: AlertCircle,
      iconTone: "bg-destructive/10 text-destructive",
    },
    {
      label: "Vendor payables due",
      onClick: open("payables"),
      value: o?.payablesDue ?? "—",
      icon: HandCoins,
      iconTone: "bg-verified-soft text-verified",
    },
    {
      label: "Refunds pending",
      onClick: open("refunds"),
      value: o?.refundsPending ?? "—",
      icon: RotateCcw,
      iconTone: "bg-muted text-navy",
    },
  ];
  return (
    <WorkspaceShell
      label="Finance"
      groups={[
        {
          items: [
            item("queue", "To verify", ShieldCheck, o?.toVerify),
            item("bookings", "Bookings", CalendarCheck, o?.uninvoicedBookings),
            item("payables", "Vendor payables", HandCoins, o?.payablesDue),
            item("banks", "Bank accounts", Landmark, o?.banksToVerify),
            item("refunds", "Refunds", RotateCcw, o?.refundsPending),
          ],
        },
        { label: "Records", items: [item("all", "All payments", ListChecks)] },
        {
          label: "My work",
          items: [
            item("work", "Tasks", ClipboardList, tasks && tasks.mine + tasks.review),
            item("daily", "Daily report", NotebookPen),
            item("support", "Support", LifeBuoy),
          ],
        },
      ]}
    >
      <main className="max-w-[1280px] mx-auto p-4 md:p-6 space-y-5">
        {tab === "work" && search.task ? (
          <Link
            to="/finance"
            search={{ tab: "work" }}
            className="text-[13px] text-mute flex items-center gap-1 hover:text-ink"
          >
            <ArrowLeft size={14} aria-hidden />
            Tasks
          </Link>
        ) : (
          <h1 className="text-[22px] font-semibold">{TAB_TITLE[tab]}</h1>
        )}
        {tab !== "work" && tab !== "daily" && tab !== "support" && <Stats items={kpis} />}
        {tab === "work" &&
          (search.task ? <TaskPage key={search.task} taskId={search.task} /> : <TaskBoard />)}
        {tab === "daily" && <DailyReports />}
        {tab === "support" && <SupportDesk />}
        {tab === "queue" && <PaymentList status="unverified" />}
        {tab === "bookings" && <Bookings />}
        {tab === "payables" && <Payables />}
        {tab === "banks" && <Banks />}
        {tab === "refunds" && (
          <>
            <Refunds />
            <PaymentList direction="refund" title="Refund history" />
          </>
        )}
        {tab === "all" && <PaymentList />}
      </main>
    </WorkspaceShell>
  );
}

const TAB_TITLE: Record<Tab, string> = {
  queue: "To verify",
  bookings: "Bookings",
  payables: "Vendor payables",
  banks: "Bank accounts",
  refunds: "Refunds",
  all: "All payments",
  work: "Tasks",
  daily: "Daily report",
  support: "Support",
};

function PaymentList({
  status,
  direction,
  title,
}: {
  status?: PaymentStatus;
  direction?: PaymentDirection;
  title?: string;
}) {
  const list = usePayments(status, direction);
  const act = useFinanceActions();
  const { data: me } = useSession();
  const [hist, setHist] = useState<string>();
  const decide = async (id: string, decision: "verify" | "reject") => {
    let reason: string | undefined;
    if (decision === "reject") {
      const r = await ask({
        title: "Reject payment",
        action: "Reject",
        danger: true,
        body: "Whoever recorded it sees this reason.",
      });
      if (!r) return;
      reason = r.reason;
    }
    act.decide.mutate(
      { id, decision, ...(reason ? { reason } : {}) },
      {
        onSuccess: () =>
          toast.success(decision === "verify" ? "Verified — counted as received/paid" : "Rejected"),
        onError: (e) => toast.error(e.message),
      },
    );
    return undefined;
  };
  const rows = list.data ?? [];
  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "paymentId",
      header: "Payment ID",
      accessorKey: "paymentId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "details",
      header: "Booking & Record",
      accessorFn: (p) =>
        `${p.label} ${p.bookingId} ${p.vendorId ?? ""} ${p.invoiceId ?? ""} ${p.reference ?? ""} ${p.recordedBy}`,
      sortable: true,
      cell: (p) => (
        <div>
          <div className="font-semibold">
            {p.label}{" "}
            <span className="font-normal text-mute">
              {p.mode?.toUpperCase()} {p.reference}
            </span>
          </div>
          <div className="text-[12px] text-mute">
            {p.bookingId}
            {p.vendorId ? ` · ${p.vendorId}` : ""}
            {p.invoiceId ? ` · ${p.invoiceId}` : ""} · recorded by{" "}
            {p.recordedByName ?? p.recordedBy}
            {p.verifiedBy ? ` · checked by ${p.verifiedByName ?? p.verifiedBy}` : ""}
          </div>
          {p.ruleApplied && <div className="text-[12px] text-mute">Rule: {p.ruleApplied}</div>}
          {p.rejectReason && (
            <div className="text-[12px] text-destructive">Rejected: {p.rejectReason}</div>
          )}
        </div>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      accessorKey: "amount",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (p) => inr(p.amount),
    },
    {
      id: "mode",
      header: "Mode",
      accessorKey: "mode",
      filterable: true,
      filterOptions: PAYMENT_MODES.map((m) => ({ label: m.toUpperCase(), value: m })),
      cell: (p) => <span className="uppercase text-[12px]">{p.mode ?? "—"}</span>,
    },
    {
      id: "paidOn",
      header: "Date",
      accessorKey: "paidOn",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (p) => fmtDay(p.paidOn),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      filterOptions: [
        { label: "Unverified", value: "unverified" },
        { label: "Verified", value: "verified" },
        { label: "Rejected", value: "rejected" },
      ],
      cell: (p) => <Pill tone={PAY_TONE[p.status]}>{p.status}</Pill>,
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (p) => {
        const own = p.recordedBy === me?.userId;
        return (
          <div className="inline-flex items-center gap-2">
            <a
              href={assetUrl(`/api/v1/finance/payments/${p.paymentId}/proof`)}
              target="_blank"
              rel="noreferrer"
              className="text-[12px] text-saffron-deep font-semibold inline-flex items-center gap-1"
            >
              <Eye size={13} />
              Evidence
            </a>
            <button
              className="text-[12px] text-mute hover:text-ink"
              onClick={() => setHist(p.paymentId)}
            >
              History
            </button>
            {p.status === "unverified" &&
              (own ? (
                <span className="text-[11px] text-mute">Needs another checker</span>
              ) : (
                <>
                  <Btn
                    variant="secondary"
                    className="h-8 px-3 text-[12px]"
                    onClick={() => decide(p.paymentId, "reject")}
                  >
                    Reject
                  </Btn>
                  <Btn
                    variant="dark"
                    className="h-8 px-3 text-[12px]"
                    onClick={() => decide(p.paymentId, "verify")}
                  >
                    <ShieldCheck size={13} />
                    Verify
                  </Btn>
                </>
              ))}
          </div>
        );
      },
    },
  ];
  return (
    <KCard
      title={title ?? (status === "unverified" ? "Waiting for a checker" : "All payments")}
      bodyClass="p-4"
    >
      <DataTable
        data={rows}
        columns={columns}
        keyExtractor={(p) => p.paymentId}
        loading={list.isPending}
        emptyTitle={
          direction === "refund"
            ? "No refunds yet"
            : status
              ? "Nothing to verify"
              : "No payments yet"
        }
        searchPlaceholder="Search payment, booking, reference..."
        exportable
        exportFilename="payments.csv"
      />
      <HistoryDialog id={hist} onClose={() => setHist(undefined)} />
    </KCard>
  );
}

const HISTORY_FIELD: Record<string, string> = {
  created: "Recorded",
  status: "Status",
  amount: "Amount",
  mode: "Mode",
  reference: "Reference",
  paidOn: "Paid on",
  note: "Note",
  invoiceId: "Invoice",
};
function historyValue(field: string, v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  if (field === "amount" || field === "created") return typeof v === "number" ? inr(v) : String(v);
  if (field === "mode") return String(v).toUpperCase();
  if (field === "paidOn") return fmtDay(String(v));
  if (field === "status") return String(v).charAt(0).toUpperCase() + String(v).slice(1);
  return String(v);
}

function HistoryDialog({ id, onClose }: { id: string | undefined; onClose: () => void }) {
  const h = usePaymentHistory(id);
  const rows = h.data ?? [];
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Payment history <span className="font-mono text-[13px]">{id}</span>
          </DialogTitle>
        </DialogHeader>
        <DataTable
          data={rows}
          keyExtractor={(r, i) => `${r.at}-${r.field}-${i}`}
          loading={h.isPending}
          defaultPageSize={5}
          emptyTitle="No changes recorded"
          searchPlaceholder="Filter history..."
          columns={[
            {
              id: "at",
              header: "When",
              accessorKey: "at",
              sortable: true,
              className: "whitespace-nowrap text-[12px]",
              cell: (r) => fmtDate(r.at),
            },
            {
              id: "field",
              header: "Field",
              accessorFn: (r) => HISTORY_FIELD[r.field] ?? r.field,
              sortable: true,
              filterable: true,
              className: "text-[12px]",
            },
            {
              id: "old",
              header: "Old",
              accessorFn: (r) => historyValue(r.field, r.old),
              className: "text-mute text-[12px]",
            },
            {
              id: "new",
              header: "New",
              accessorFn: (r) => historyValue(r.field, r.new),
              className: "text-[12px]",
            },
            {
              id: "changedBy",
              header: "Changed by",
              accessorFn: (r) => r.changedByName || r.changedBy,
              sortable: true,
              className: "text-mute text-[12px]",
            },
            {
              id: "reason",
              header: "Reason",
              accessorKey: "reason",
              className: "text-[12px]",
            },
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}

type Rec = {
  kind: "payments" | "vendor-payments" | "refunds";
  booking: FinanceBooking;
  vendorId?: string;
  suggested?: number;
};

function Bookings() {
  const list = useFinanceBookings();
  const daily = useReconciliationIssues();
  const act = useFinanceActions();
  const [rec, setRec] = useState<Rec>();
  const [view, setView] = useState<string>();
  const rows = list.data ?? [];
  const columns: ColumnDef<(typeof rows)[number]>[] = [
    {
      id: "bookingId",
      header: "Booking",
      accessorFn: (b) =>
        `${b.bookingId} ${b.invoiceId ?? ""} ${b.sites.map((s) => `${s.inventoryId} ${s.title}`).join(" ")}`,
      sortable: true,
      cell: (b) => (
        <div>
          <div className="font-mono text-[12px] font-semibold">{b.bookingId}</div>
          <div className="text-[11px] text-mute">{dayRange(b.start, b.end)}</div>
          <div
            className="text-[11px] text-ink max-w-64 truncate"
            title={b.sites.map((s) => `${s.title} (${s.inventoryId})`).join(", ")}
          >
            {b.sites.map((s) => s.title).join(", ")}
          </div>
          {b.overdue && <Pill tone="danger">Invoice overdue since {fmtDay(b.invoiceDueDate)}</Pill>}
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      filterable: true,
      filterOptions: [
        { label: "Confirmed", value: "confirmed" },
        { label: "Live", value: "live" },
        { label: "Completed", value: "completed" },
        { label: "Cancelled", value: "cancelled" },
      ],
      cell: (b) => (
        <div className="flex flex-col gap-1">
          <Pill
            tone={
              b.status === "cancelled" ? "danger" : b.status === "live" ? "verified" : "neutral"
            }
          >
            {b.status}
          </Pill>
          {!b.checksOk && <Pill tone="danger">Check recon</Pill>}
        </div>
      ),
    },
    {
      id: "total",
      header: "Gross Client Revenue",
      accessorKey: "total",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (b) => (
        <div>
          <div>{inr(b.total)}</div>
          <div className="text-[11px] font-normal text-mute">
            Rec: {inr(b.client.received)} · {b.client.balanceDue < 0 ? "Refund" : "Due"}:{" "}
            {inr(Math.abs(b.client.balanceDue))}
          </div>
        </div>
      ),
    },
    {
      id: "invoice",
      header: "Invoice",
      accessorFn: (b) => b.invoiceStatus ?? "none",
      filterable: true,
      filterOptions: [
        { label: "Paid", value: "paid" },
        { label: "Issued", value: "issued" },
        { label: "Partially paid", value: "partially_paid" },
        { label: "None", value: "none" },
      ],
      cell: (b) =>
        b.invoiceId ? (
          <div className="grid justify-items-start gap-1 whitespace-nowrap">
            <MoneyPdf id={b.invoiceId} />
            {b.creditNoteId && <MoneyPdf id={b.creditNoteId} />}
            <Pill tone={b.invoiceStatus === "paid" ? "verified" : "hold"}>
              {b.invoiceStatus?.replace("_", " ")}
            </Pill>
          </div>
        ) : (
          <Pill tone="danger">No invoice</Pill>
        ),
    },
    {
      id: "vendors",
      header: "Vendor Payables",
      accessorFn: (b) => b.vendors.map((v) => `${v.vendorId} ${v.status}`).join(", "),
      cell: (b) => (
        <div className="min-w-64 space-y-1 text-[12px]">
          {b.vendors.map((v) => (
            <div key={v.vendorId} className="flex flex-wrap items-center gap-x-1.5">
              <span className="font-mono">{v.vendorId}:</span>
              <span>{inr(v.payable)}</span>
              <span className="text-mute">({v.status.replace("_", " ")})</span>
              {(v.status === "due" || v.status === "partially_paid") &&
                v.payoutBlockers.length > 0 && (
                  <span
                    className="text-[11px] text-destructive"
                    title={v.payoutBlockers.join(" · ")}
                  >
                    {v.payoutBlockers.join(" · ")}
                  </span>
                )}
              {(v.status === "due" || v.status === "partially_paid") &&
                v.payoutBlockers.length === 0 && (
                  <button
                    className="text-saffron-deep font-semibold hover:underline"
                    onClick={() =>
                      setRec({
                        kind: "vendor-payments",
                        booking: b,
                        vendorId: v.vendorId,
                        suggested: v.payoutNow,
                      })
                    }
                  >
                    Pay
                  </button>
                )}
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      className: "text-right whitespace-nowrap",
      cell: (b) => (
        <div className="inline-flex flex-wrap justify-end gap-1.5">
          {!b.invoiceId && b.status !== "cancelled" && (
            <Btn
              variant="dark"
              className="h-8 px-2.5 text-[12px]"
              disabled={act.invoice.isPending}
              onClick={() =>
                act.invoice.mutate(
                  { bookingId: b.bookingId, advancePct: 50 },
                  {
                    onSuccess: (i) =>
                      toast.success(
                        `Invoice ${i.invoiceId} raised · advance ${inr(i.advanceAmount)}`,
                      ),
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
            >
              Raise invoice
            </Btn>
          )}
          {b.invoiceId && b.client.balanceDue > 0 && b.status !== "cancelled" && (
            <Btn
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              onClick={() =>
                setRec({
                  kind: "payments",
                  booking: b,
                  suggested:
                    b.client.received === 0 && b.client.advanceDue > 0
                      ? b.client.advanceDue
                      : b.client.balanceDue,
                })
              }
            >
              Record payment
            </Btn>
          )}
          {b.status === "cancelled" && b.client.balanceDue < 0 && (
            <Btn
              variant="secondary"
              className="h-8 px-2.5 text-[12px]"
              onClick={() =>
                setRec({ kind: "refunds", booking: b, suggested: -b.client.balanceDue })
              }
            >
              Record refund
            </Btn>
          )}
          <Btn
            variant="ghost"
            className="h-8 px-2.5 text-[12px]"
            onClick={() => setView(b.bookingId)}
          >
            Reconciliation
          </Btn>
        </div>
      ),
    },
  ];
  return (
    <KCard
      title="Financial Reconciliation"
      right={
        daily.data && (
          <span className="text-[12px] text-mute">
            {daily.data.checkedAt
              ? `Daily check: ${fmtDate(daily.data.checkedAt)}${daily.data.complete ? "" : ", not finished"}`
              : "Daily check: not run yet"}
          </span>
        )
      }
      bodyClass="p-4 space-y-4"
    >
      {!!daily.data?.issues.length && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <div className="text-[13px] font-semibold text-destructive">
            {count(daily.data.issues.length, "booking")} with money that doesn't add up
          </div>
          <ul className="divide-y divide-destructive/15">
            {daily.data.issues.map((i) => (
              <li key={i.bookingId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <div className="min-w-0 flex-1 basis-60 text-[12px] [overflow-wrap:anywhere]">
                  <span className="font-mono font-semibold">{i.bookingId}</span>{" "}
                  <span className="text-mute">since {fmtDay(i.since)}</span>
                  {i.checks.map((c) => (
                    <div key={c.name}>
                      {c.name}: <span className="text-mute">{c.detail}</span>
                    </div>
                  ))}
                </div>
                <Btn
                  variant="secondary"
                  className="h-8 px-2.5 text-[12px]"
                  onClick={() => setView(i.bookingId)}
                >
                  Open
                </Btn>
              </li>
            ))}
          </ul>
        </div>
      )}
      <DataTable
        data={rows}
        columns={columns}
        keyExtractor={(b) => b.bookingId}
        loading={list.isPending}
        emptyTitle="No bookings"
        searchPlaceholder="Search booking, invoice, vendor..."
        exportable
        exportFilename="financial-reconciliation.csv"
      />
      {rec && <RecordDialog rec={rec} onClose={() => setRec(undefined)} />}
      <ReconciliationDialog bookingId={view} onClose={() => setView(undefined)} />
    </KCard>
  );
}

/** Mounted anew each time it opens: an amount or evidence of the last booking must never stay in the form. */
function RecordDialog({ rec, onClose }: { rec: Rec; onClose: () => void }) {
  const act = useFinanceActions();
  const [f, setF] = useState({
    amount: rec.suggested ? String(rec.suggested) : "",
    mode: "neft",
    reference: "",
    paidOn: todayIST(),
    note: "",
    reason: "",
  });
  const [file, setFile] = useState<File>();
  const [err, setErr] = useState<string>();
  // One key for this entry, kept across its retries.
  const [idempotencyKey] = useState(() => `pay-${crypto.randomUUID()}`);
  const title =
    rec.kind === "payments"
      ? "Record client payment"
      : rec.kind === "vendor-payments"
        ? `Record payout to ${rec.vendorId}`
        : "Record refund";
  const submit = () => {
    setErr(undefined);
    const problems = [
      !(Number(f.amount) > 0) ? "Enter the amount" : "",
      !file ? "Attach the evidence: UTR screenshot, receipt or bank advice (PDF/JPG/PNG)" : "",
    ].filter(Boolean);
    if (problems.length || !file) return setErr(problems.join(" · "));
    if (file.size > MAX_DOC_BYTES) return setErr("File is larger than 5 MB");
    act.record.mutate(
      {
        kind: rec.kind,
        idempotencyKey,
        file,
        fields: {
          bookingId: rec.booking.bookingId,
          ...(rec.vendorId ? { vendorId: rec.vendorId } : {}),
          amount: f.amount,
          mode: f.mode,
          reference: f.reference,
          paidOn: f.paidOn,
          note: f.note,
          ...(rec.kind === "refunds" ? { reason: f.reason } : {}),
        },
      },
      {
        onSuccess: (p) => {
          toast.success(`${p.paymentId} recorded — waiting for a second Finance user to verify`);
          onClose();
        },
        onError: (e) => setErr(e.message),
      },
    );
    return undefined;
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {title} · <span className="font-mono text-[13px]">{rec.booking.bookingId}</span>
          </DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          {err && (
            <div className="sm:col-span-2">
              <FormError message={err} />
            </div>
          )}
          <Field
            id="pa"
            label="Amount (₹)"
            inputMode="decimal"
            required
            value={f.amount}
            onChange={(e) => setF({ ...f, amount: e.target.value })}
          />
          <div className="space-y-1.5">
            <label htmlFor="pm" className="font-medium">
              Mode
            </label>
            <select
              id="pm"
              className={selectCls}
              value={f.mode}
              onChange={(e) => setF({ ...f, mode: e.target.value })}
            >
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <Field
            id="pr"
            label="UTR / reference"
            value={f.reference}
            onChange={(e) => setF({ ...f, reference: e.target.value })}
          />
          <Field
            id="pd"
            label="Paid on"
            type="date"
            max={todayIST()}
            value={f.paidOn}
            onChange={(e) => setF({ ...f, paidOn: e.target.value })}
          />
          {rec.kind === "refunds" && (
            <Field
              id="prs"
              className="sm:col-span-2"
              label="Reason"
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
          )}
          <Field
            id="pn"
            className="sm:col-span-2"
            label="Note"
            value={f.note}
            onChange={(e) => setF({ ...f, note: e.target.value })}
          />
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="pf" className="font-medium">
              Evidence{" "}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </label>
            <input
              id="pf"
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => setFile(e.target.files?.[0])}
              className="block w-full text-[13px]"
            />
          </div>
        </div>
        <DialogFooter>
          <Btn variant="secondary" onClick={onClose}>
            Cancel
          </Btn>
          <Btn disabled={act.record.isPending} onClick={submit}>
            {rec.kind === "payments"
              ? "Record payment"
              : rec.kind === "vendor-payments"
                ? "Record payout"
                : "Record refund"}
          </Btn>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReconciliationDialog({
  bookingId,
  onClose,
}: {
  bookingId: string | undefined;
  onClose: () => void;
}) {
  const r = useReconciliation(bookingId);
  const link = (fmt: "csv" | "pdf") =>
    assetUrl(`/api/v1/finance/reconciliation/${bookingId}?format=${fmt}`);
  return (
    <Dialog open={!!bookingId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Reconciliation · <span className="font-mono">{bookingId}</span>
          </DialogTitle>
        </DialogHeader>
        {!r.data ? (
          <div className="h-40 bg-muted rounded-lg animate-pulse" />
        ) : (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
              <div>
                <div className="font-semibold mb-1">Client</div>
                <Row k="Billed" v={inr(r.data.client.billed)} />
                <Row k="GST on invoice" v={inr(r.data.client.billedGst)} />
                <Row k="Received (verified)" v={inr(r.data.client.received)} />
                <Row k="Refunded (verified)" v={inr(r.data.client.refunded)} />
                <Row
                  k={r.data.client.balanceDue < 0 ? "Refund due" : "Balance due"}
                  v={inr(Math.abs(r.data.client.balanceDue))}
                />
              </div>
              <div>
                <div className="font-semibold mb-1">Platform</div>
                <Row k="Commission" v={inr(r.data.platform.commission)} />
                <Row k="Service fee" v={inr(r.data.platform.serviceFee)} />
                <Row k="Output GST" v={inr(r.data.platform.outputGst)} />
                <Row k="Input GST" v={inr(r.data.platform.inputGst)} />
                <Row k="Gross margin" v={inr(r.data.platform.grossMargin)} />
              </div>
            </div>
            <div>
              <div className="font-semibold mb-1">Vendors</div>
              {r.data.vendors.map((v) => (
                <Row
                  key={v.vendorId}
                  k={`${v.vendorId} (${v.status.replace("_", " ")})`}
                  v={`${inr(v.paid)} of ${inr(v.payable)}`}
                />
              ))}
            </div>
            {r.data.cancellation && (
              <p className="text-mute">
                Cancellation: {r.data.cancellation.rule} · fee {inr(r.data.cancellation.fee)} ·
                refund {inr(refundDue(r.data.cancellation, r.data.client.received))}
              </p>
            )}
            <div>
              <div className="font-semibold mb-1">Checks</div>
              {r.data.checks.map((c) => (
                <div
                  key={c.name}
                  className={cn("flex gap-2", c.ok ? "text-verified" : "text-destructive")}
                >
                  <span>{c.ok ? "✓" : "✗"}</span>
                  <span>{c.name}</span>
                  <span className="text-mute ml-auto text-[12px]">{c.detail}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <a
                href={link("csv")}
                className={btnClass({ variant: "secondary", className: "h-9" })}
              >
                <Download size={14} />
                CSV
              </a>
              <a href={link("pdf")} className={btnClass({ variant: "dark", className: "h-9" })}>
                <Download size={14} />
                PDF
              </a>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** F9: vendor bank accounts waiting for Finance. Full number only on "View" (logged, recent sign-in). */
function Banks() {
  const [status, setStatus] = useState<"unverified" | "verified" | "all">("unverified");
  const list = useVendorBanks(status);
  const act = useFinanceActions();
  const [full, setFull] = useState<Record<string, string>>({});
  const view = (vendorId: string) =>
    fetchVendorBank(vendorId)
      .then((b) => setFull((m) => ({ ...m, [vendorId]: b.accountNo })))
      .catch((e: Error) => toast.error(e.message));
  return (
    <KCard
      title="Vendor bank accounts"
      bodyClass="divide-y divide-line"
      right={
        <select
          aria-label="Status"
          className={cn(selectCls, "w-auto sm:w-56")}
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
        >
          <option value="unverified">Awaiting verification</option>
          <option value="verified">Verified</option>
          <option value="all">All</option>
        </select>
      }
    >
      {list.isPending ? (
        <Loading rows={2} />
      ) : list.isError ? (
        <Empty title="Couldn't load bank accounts" />
      ) : !list.data.length ? (
        <Empty
          title={
            status === "unverified" ? "No bank accounts awaiting verification" : "No bank accounts"
          }
        />
      ) : (
        list.data.map((b) => (
          <div key={b.vendorId} className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]">
            <span className="flex-1 min-w-48">
              {b.vendorName ?? b.vendorId}{" "}
              <span className="font-mono text-[12px] text-mute">{b.vendorId}</span>
              <span className="block text-[12px] font-mono">
                {b.accountName} · {full[b.vendorId] ?? b.accountMasked} · {b.ifsc}
                {b.bankName ? ` · ${b.bankName}` : ""}
              </span>
            </span>
            {b.duplicateFlags.length > 0 && (
              <Pill tone="danger">{b.duplicateFlags.join(" · ")}</Pill>
            )}
            {!b.nameMatchesVendor && <Pill tone="hold">Holder name differs from vendor</Pill>}
            <Pill tone={b.verified ? "verified" : "hold"}>
              {b.verified ? "Verified" : "Awaiting verification"}
            </Pill>
            {!full[b.vendorId] && (
              <Btn variant="ghost" size="sm" onClick={() => void view(b.vendorId)}>
                View (logged)
              </Btn>
            )}
            {!b.verified && (
              <Btn
                variant="dark"
                size="sm"
                disabled={act.verifyBank.isPending}
                onClick={async () => {
                  let duplicateReviewNote: string | undefined;
                  if (b.duplicateFlags.length) {
                    const r = await ask({
                      title: "Same bank as another vendor",
                      action: "Verify anyway",
                      danger: true,
                      body: b.duplicateFlags.join(" · "),
                      label: "What you checked",
                    });
                    if (!r) return;
                    duplicateReviewNote = r.reason;
                  }
                  act.verifyBank.mutate(
                    { vendorId: b.vendorId, duplicateReviewNote },
                    {
                      onSuccess: () => toast.success(`${b.vendorId} bank verified`),
                      onError: (e) => toast.error(e.message),
                    },
                  );
                }}
              >
                Verify
              </Btn>
            )}
          </div>
        ))
      )}
    </KCard>
  );
}

/** F10: refunds owed on cancelled bookings. Recording uses the same maker-checker as payments. */
function Refunds() {
  const list = usePendingRefunds();
  const bookings = useFinanceBookings();
  const [rec, setRec] = useState<Rec>();
  return (
    <KCard title="Refunds pending" bodyClass="divide-y divide-line">
      {list.isPending ? (
        <Loading rows={2} />
      ) : list.isError ? (
        <Empty title="Couldn't load refunds" />
      ) : !list.data.length ? (
        <Empty title="No refunds pending" />
      ) : (
        list.data.map((r) => {
          const booking = bookings.data?.find((b) => b.bookingId === r.bookingId);
          return (
            <div
              key={r.bookingId}
              className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]"
            >
              <span className="font-mono text-[12px] w-36">{r.bookingId}</span>
              <span className="flex-1 min-w-48">
                Owed {inr(r.owed)}
                <span className="block text-[12px] text-mute">
                  Received {inr(r.received)} · Fee {inr(r.fee)} · Refunded {inr(r.refunded)}
                </span>
              </span>
              {r.awaitingVerification > 0 && (
                <Pill tone="hold">{inr(r.awaitingVerification)} awaiting verification</Pill>
              )}
              <Btn
                variant="secondary"
                size="sm"
                disabled={!booking}
                onClick={() => booking && setRec({ kind: "refunds", booking, suggested: r.owed })}
              >
                Record refund
              </Btn>
            </div>
          );
        })
      )}
      {rec && <RecordDialog rec={rec} onClose={() => setRec(undefined)} />}
    </KCard>
  );
}

function Payables() {
  const list = usePayables();
  const bookings = useFinanceBookings();
  const act = useFinanceActions();
  const [rec, setRec] = useState<Rec>();
  const [bank, setBank] = useState<Record<string, string>>({});
  const show = (p: PayableRow) =>
    fetchVendorBank(p.vendorId)
      .then((b) =>
        setBank({
          ...bank,
          [p.vendorId]: `${b.accountName} · ${b.accountNo} · ${b.ifsc}${b.verified ? " · verified" : " · not yet verified"}`,
        }),
      )
      .catch((e: Error) => toast.error(e.message));
  return (
    <KCard title="Vendor payables" bodyClass="divide-y divide-line">
      {!list.data?.length ? (
        <Empty title="No payables" />
      ) : (
        list.data.map((p) => {
          const booking = bookings.data?.find((b) => b.bookingId === p.bookingId);
          const payable = p.status === "due" || p.status === "partially_paid";
          const position = payable
            ? booking?.vendors.find((v) => v.vendorId === p.vendorId)
            : undefined;
          return (
            <div
              key={`${p.bookingId}-${p.vendorId}`}
              className="px-5 py-3 flex flex-wrap items-center gap-3 text-[13px]"
            >
              <span className="font-mono text-[12px] w-36">{p.bookingId}</span>
              <span className="flex-1 min-w-48">
                {p.vendorName ?? p.vendorId}{" "}
                <span className="font-mono text-[12px] text-mute">{p.vendorId}</span>
                {!!p.sites?.length && (
                  <span className="block text-[12px] text-mute">
                    {p.sites.map((s) => s.title).join(", ")}
                  </span>
                )}
                {bank[p.vendorId] && (
                  <span className="block text-[12px] font-mono">{bank[p.vendorId]}</span>
                )}
                {!!position?.payoutBlockers.length && (
                  <span className="block text-[12px] text-destructive">
                    {position.payoutBlockers.join(" · ")}
                  </span>
                )}
              </span>
              <span>
                {inr(p.paid)} / {inr(p.amount)}
                {p.gst ? (
                  <span className="text-mute text-[12px]"> (incl. GST {inr(p.gst)})</span>
                ) : null}
              </span>
              <span className="text-[12px] text-mute">due {fmtDay(p.dueDate)}</span>
              <Pill
                tone={
                  p.status === "paid"
                    ? "verified"
                    : p.status === "due" || p.status === "partially_paid"
                      ? "saffron"
                      : "neutral"
                }
              >
                {p.status.replace("_", " ")}
              </Pill>
              <button
                className="text-[12px] text-saffron-deep font-semibold"
                onClick={() => void show(p)}
              >
                Bank details (logged)
              </button>
              {bank[p.vendorId]?.includes("not yet verified") && (
                <button
                  className="text-[12px] text-ink font-semibold"
                  onClick={() =>
                    act.verifyBank.mutate(
                      { vendorId: p.vendorId },
                      {
                        onSuccess: () => {
                          toast.success("Bank details verified");
                          void show(p);
                        },
                        // A duplicate account is refused here; Finance → Bank accounts takes the review note.
                        onError: (e) => toast.error(e.message),
                      },
                    )
                  }
                >
                  Mark bank verified
                </button>
              )}
              {booking && position && !position.payoutBlockers.length && (
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setRec({
                      kind: "vendor-payments",
                      booking,
                      vendorId: p.vendorId,
                      suggested: position.payoutNow,
                    })
                  }
                >
                  Record payout
                </Btn>
              )}
            </div>
          );
        })
      )}
      {rec && <RecordDialog rec={rec} onClose={() => setRec(undefined)} />}
    </KCard>
  );
}
