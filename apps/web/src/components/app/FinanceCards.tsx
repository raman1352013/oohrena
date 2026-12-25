import { FileText } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { fmtDay, inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBookingPaymentStatus, useMyPayables, useMyPayments } from "@/lib/finance-api";
import { KCard, Pill } from "@/components/app/kit";
import { DataTable, type ColumnDef } from "@/components/app/DataTable";

/** The tax invoice (TXI-) or credit note (CRN-) as a PDF. */
export function MoneyPdf({ id, className }: { id: string; className?: string | undefined }) {
  const kind = id.startsWith("CRN-") ? "credit-notes" : "invoices";
  return (
    <a
      href={assetUrl(`/api/v1/finance/${kind}/${id}?format=pdf`)}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "inline-flex items-center gap-1 font-mono text-[12px] text-saffron-deep hover:underline",
        className,
      )}
    >
      <FileText size={13} aria-hidden />
      {id}
    </a>
  );
}

/** Client: own invoices and payments (verified = received). */
export function ClientPayments() {
  const d = useMyPayments();
  const invoices = d.data?.invoices ?? [];
  const payments = d.data?.payments ?? [];

  const invCols: ColumnDef<(typeof invoices)[number]>[] = [
    {
      id: "invoiceId",
      header: "Invoice ID",
      accessorFn: (i) => [i.invoiceId, i.creditNoteId].filter(Boolean).join(" "),
      sortable: true,
      className: "whitespace-nowrap",
      cell: (i) => (
        <div className="grid justify-items-start gap-1">
          <MoneyPdf id={i.invoiceId} />
          {i.creditNoteId && <MoneyPdf id={i.creditNoteId} />}
        </div>
      ),
    },
    {
      id: "booking",
      header: "Booking & Breakdown",
      accessorFn: (i) => `${i.bookingId} ${i.dueDate}`,
      sortable: true,
      cell: (i) => (
        <div>
          <div className="font-medium">Booking {i.bookingId}</div>
          <div className="text-[12px] text-mute">
            Subtotal {inr(i.subtotal)} · fee {inr(i.serviceFee)} · CGST {inr(i.cgst)} · SGST{" "}
            {inr(i.sgst)} · advance {i.advancePct}% = {inr(i.advanceAmount)} · due{" "}
            {fmtDay(i.dueDate)}
          </div>
        </div>
      ),
    },
    {
      id: "dueDate",
      header: "Due",
      accessorKey: "dueDate",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (i) => fmtDay(i.dueDate),
    },
    {
      id: "total",
      header: "Total",
      align: "right",
      accessorKey: "total",
      sortable: true,
      className: "font-semibold whitespace-nowrap",
      cell: (i) => inr(i.total),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (i) => (
        <Pill tone={i.status === "paid" ? "verified" : "hold"}>{i.status.replace("_", " ")}</Pill>
      ),
    },
  ];

  const payCols: ColumnDef<(typeof payments)[number]>[] = [
    {
      id: "paymentId",
      header: "Payment ID",
      accessorKey: "paymentId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "details",
      header: "Details",
      accessorFn: (p) => `${p.label} ${p.mode ?? ""} ${p.reference ?? ""}`,
      sortable: true,
      cell: (p) => (
        <span>
          {p.label} · {p.mode?.toUpperCase()} {p.reference}
        </span>
      ),
    },
    {
      id: "paidOn",
      header: "Paid on",
      accessorKey: "paidOn",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (p) => fmtDay(p.paidOn),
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
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (p) => (
        <Pill tone={p.status === "verified" ? "verified" : "hold"}>
          {p.status === "verified"
            ? p.direction === "refund"
              ? "refunded"
              : "received"
            : "being verified"}
        </Pill>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <KCard title="Invoices" bodyClass="p-4">
        <DataTable
          data={invoices}
          columns={invCols}
          keyExtractor={(i) => i.invoiceId}
          loading={d.isPending}
          defaultPageSize={5}
          emptyTitle="No invoices"
          searchPlaceholder="Search invoice or booking..."
          exportable
          exportFilename="client-invoices.csv"
        />
      </KCard>
      <KCard title="Payments" bodyClass="p-4">
        <DataTable
          data={payments}
          columns={payCols}
          keyExtractor={(p) => p.paymentId}
          loading={d.isPending}
          defaultPageSize={5}
          emptyTitle="No payments"
          searchPlaceholder="Search payment or reference..."
          exportable
          exportFilename="client-payments.csv"
        />
      </KCard>
    </div>
  );
}

/** Vendor: own payables and payouts. */
export function VendorPayables() {
  const d = useMyPayables();
  const payables = d.data?.payables ?? [];
  const payouts = d.data?.payouts ?? [];

  const payableCols: ColumnDef<(typeof payables)[number]>[] = [
    {
      id: "bookingId",
      header: "Booking ID",
      accessorKey: "bookingId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "amount",
      header: "Payable",
      accessorKey: "amount",
      sortable: true,
      cell: (p) => (
        <div>
          <div className="font-semibold">
            {inr(p.amount)}
            {p.gst ? <span className="font-normal text-mute"> (incl. GST {inr(p.gst)})</span> : ""}
          </div>
          <div className="text-[12px] text-mute">
            {p.status === "pending"
              ? "Becomes due when proof is verified"
              : `Due by ${fmtDay(p.dueDate)}`}
          </div>
        </div>
      ),
    },
    {
      id: "paid",
      header: "Paid",
      align: "right",
      accessorKey: "paid",
      sortable: true,
      className: "tabular-nums whitespace-nowrap",
      cell: (p) => inr(p.paid),
    },
    {
      id: "balance",
      header: "Balance",
      align: "right",
      accessorKey: "balance",
      sortable: true,
      className: "font-semibold tabular-nums whitespace-nowrap",
      cell: (p) => inr(p.balance),
    },
    {
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (p) => (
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
      ),
    },
  ];

  const payoutCols: ColumnDef<(typeof payouts)[number]>[] = [
    {
      id: "paymentId",
      header: "Payout ID",
      accessorKey: "paymentId",
      sortable: true,
      className: "font-mono text-[12px] whitespace-nowrap",
    },
    {
      id: "bookingId",
      header: "Booking & Ref",
      accessorFn: (p) => `${p.bookingId} ${p.mode ?? ""} ${p.reference ?? ""}`,
      sortable: true,
      cell: (p) => (
        <span>
          {p.bookingId} · {p.mode?.toUpperCase()} {p.reference}
        </span>
      ),
    },
    {
      id: "paidOn",
      header: "Paid on",
      accessorKey: "paidOn",
      sortable: true,
      className: "text-[12px] text-mute whitespace-nowrap",
      cell: (p) => fmtDay(p.paidOn),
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
      id: "status",
      header: "Status",
      accessorKey: "status",
      sortable: true,
      filterable: true,
      cell: (p) => (
        <Pill tone={p.status === "verified" ? "verified" : "hold"}>
          {p.status === "verified" ? "paid" : "processing"}
        </Pill>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <KCard title="Payables" bodyClass="p-4">
        <DataTable
          data={payables}
          columns={payableCols}
          keyExtractor={(p) => p.bookingId}
          loading={d.isPending}
          defaultPageSize={5}
          emptyTitle="No payables"
          searchPlaceholder="Search booking..."
          exportable
          exportFilename="vendor-payables.csv"
        />
      </KCard>
      <KCard title="Payouts" bodyClass="p-4">
        <DataTable
          data={payouts}
          columns={payoutCols}
          keyExtractor={(p) => p.paymentId}
          loading={d.isPending}
          defaultPageSize={5}
          emptyTitle="No payouts yet"
          searchPlaceholder="Search payout or reference..."
          exportable
          exportFilename="vendor-payouts.csv"
        />
      </KCard>
    </div>
  );
}

/** Admin: payment status only — no amounts, evidence or bank data. */
export function AdminPaymentStatus({ bookingId }: { bookingId: string }) {
  const s = useBookingPaymentStatus(useCan("finance.status.read") ? bookingId : undefined);
  if (!s.data) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <span className="text-mute">Payment status:</span>
      <Pill tone={s.data.invoice?.status === "paid" ? "verified" : "hold"}>
        {s.data.invoice
          ? `${s.data.invoice.invoiceId} ${s.data.invoice.status.replace("_", " ")}`
          : "Not invoiced yet"}
      </Pill>
      {s.data.payables.map((p) => (
        <Pill key={p.vendorId}>
          {p.vendorId} payable {p.status.replace("_", " ")}
        </Pill>
      ))}
    </div>
  );
}
