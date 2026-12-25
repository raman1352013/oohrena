import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  InvoiceStatus,
  PayableStatus,
  PaymentDirection,
  PaymentStatus,
  Reconciliation,
  ReconciliationIssueRow,
} from "@oohrena/shared";
import { api } from "./api";

export type PaymentRow = {
  paymentId: string;
  direction: PaymentDirection;
  label: string;
  bookingId: string;
  amount: number;
  paidOn: string;
  status: PaymentStatus;
  decidedAt: string | null;
  mode?: string;
  reference?: string;
  invoiceId?: string | null;
  vendorId?: string | null;
  note?: string | null;
  ruleApplied?: string | null;
  reason?: string | null;
  recordedBy?: string;
  recordedByRole?: string;
  verifiedBy?: string | null;
  recordedByName?: string | null;
  verifiedByName?: string | null;
  rejectReason?: string | null;
  createdAt?: string | null;
};
export type InvoiceRow = {
  invoiceId: string;
  bookingId: string;
  total: number;
  subtotal: number;
  serviceFee: number;
  cgst: number;
  sgst: number;
  gst: number;
  advancePct: number;
  advanceAmount: number;
  issuedAt: string;
  dueDate: string;
  status: InvoiceStatus;
  lines: { description: string; amount: number }[];
};
export type PayableRow = {
  bookingId: string;
  vendorId: string;
  vendorName?: string | null;
  base: number;
  gst: number;
  amount: number;
  paid: number;
  balance: number;
  status: PayableStatus;
  dueDate: string;
  sites?: { inventoryId: string; title: string }[] | undefined;
};
export type FinanceBooking = {
  bookingId: string;
  status: string;
  total: number;
  start: string;
  end: string;
  sites: { inventoryId: string; title: string; city: string }[];
  invoiceId: string | null;
  invoiceStatus: InvoiceStatus | null;
  invoiceDueDate: string | null;
  overdue: boolean;
  creditNoteId: string | null;
  client: Reconciliation["client"];
  vendors: Reconciliation["vendors"];
  checksOk: boolean;
};
export type Overview = {
  toVerify: number;
  invoicesOpen: number;
  overdueInvoices: number;
  payablesDue: number;
  refundsPending: number;
  uninvoicedBookings: number;
  banksToVerify: number;
};

const K = ["finance"] as const;
export const useFinanceOverview = () =>
  useQuery({ queryKey: [...K, "overview"], queryFn: () => api<Overview>("/finance/overview") });
export const useFinanceBookings = () =>
  useQuery({
    queryKey: [...K, "bookings"],
    queryFn: () => api<FinanceBooking[]>("/finance/bookings"),
  });
export const usePayments = (status?: PaymentStatus, direction?: PaymentDirection) =>
  useQuery({
    queryKey: [...K, "payments", status ?? "all", direction ?? "any"],
    queryFn: () => {
      const q = new URLSearchParams();
      if (status) q.set("status", status);
      if (direction) q.set("direction", direction);
      const qs = q.toString();
      return api<PaymentRow[]>(`/finance/payments${qs ? `?${qs}` : ""}`);
    },
  });
export const usePayables = () =>
  useQuery({ queryKey: [...K, "payables"], queryFn: () => api<PayableRow[]>("/finance/payables") });
export type VendorBankRow = {
  vendorId: string;
  vendorName: string | null;
  accountName: string;
  accountMasked: string;
  /** Another vendor has the same account number, or the same holder name at the same IFSC. */
  duplicateFlags: string[];
  /** The holder name shares a word with the vendor's legal / trade name or owner's name. */
  nameMatchesVendor: boolean;
  ifsc: string;
  bankName: string | null;
  verified: boolean;
  verifiedAt: string | null;
  updatedAt: string | null;
};
export const useVendorBanks = (status: "unverified" | "verified" | "all") =>
  useQuery({
    queryKey: [...K, "vendor-banks", status],
    queryFn: () => api<VendorBankRow[]>(`/finance/vendor-banks?status=${status}`),
  });
export type PendingRefund = {
  bookingId: string;
  clientId: string | null;
  received: number;
  refunded: number;
  fee: number;
  owed: number;
  awaitingVerification: number;
  rule: string | null;
};
export const usePendingRefunds = () =>
  useQuery({
    queryKey: [...K, "refunds-pending"],
    queryFn: () => api<PendingRefund[]>("/finance/refunds/pending"),
  });
export const useReconciliationIssues = () =>
  useQuery({
    queryKey: [...K, "reconciliation-issues"],
    queryFn: () =>
      api<{
        checkedAt: string | null;
        /** false = some bookings could not be checked in the last run; null = it has not run yet. */
        complete: boolean | null;
        issues: ReconciliationIssueRow[];
      }>("/finance/reconciliation"),
  });
export const useReconciliation = (bookingId: string | undefined) =>
  useQuery({
    queryKey: [...K, "rec", bookingId],
    enabled: !!bookingId,
    queryFn: () => api<Reconciliation>(`/finance/reconciliation/${bookingId}`),
  });
export const usePaymentHistory = (id: string | undefined) =>
  useQuery({
    queryKey: [...K, "history", id],
    enabled: !!id,
    queryFn: () =>
      api<
        {
          field: string;
          old: unknown;
          new: unknown;
          changedBy: string;
          changedByName?: string | null;
          reason: string | null;
          at: string;
        }[]
      >(`/finance/payments/${id}/history`),
  });

export function useFinanceActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: K });
  return {
    invoice: useMutation({
      mutationFn: (v: { bookingId: string; advancePct: number; dueDate?: string }) =>
        api<InvoiceRow>("/finance/invoices", { body: v }),
      onSuccess: done,
    }),
    record: useMutation({
      mutationFn: ({
        kind,
        file,
        fields,
        idempotencyKey,
      }: {
        kind: "payments" | "vendor-payments" | "refunds";
        file: File;
        fields: Record<string, string>;
        /** One per form: a double click or retry records the payment once. */
        idempotencyKey: string;
      }) => {
        const f = new FormData();
        for (const [k, v] of Object.entries(fields)) if (v !== "") f.append(k, v);
        f.append("file", file);
        return api<PaymentRow>(`/finance/${kind}`, { form: f, idempotencyKey });
      },
      onSuccess: done,
    }),
    decide: useMutation({
      mutationFn: ({
        id,
        decision,
        reason,
      }: {
        id: string;
        decision: "verify" | "reject";
        reason?: string;
      }) =>
        api(`/finance/payments/${id}/verify`, {
          body: reason ? { decision, reason } : { decision },
        }),
      onSuccess: done,
    }),
    edit: useMutation({
      mutationFn: ({
        id,
        ...b
      }: {
        id: string;
        reference?: string;
        amount?: number;
        reason: string;
      }) => api<PaymentRow>(`/finance/payments/${id}`, { method: "PATCH", body: b }),
      onSuccess: done,
    }),
    verifyBank: useMutation({
      mutationFn: ({
        vendorId,
        duplicateReviewNote,
      }: {
        vendorId: string;
        duplicateReviewNote?: string | undefined;
      }) =>
        api(`/finance/vendors/${vendorId}/bank/verify`, {
          body: duplicateReviewNote ? { duplicateReviewNote } : {},
        }),
      onSuccess: done,
    }),
  };
}
export const fetchVendorBank = (vendorId: string) =>
  api<{
    accountName: string;
    accountNo: string;
    ifsc: string;
    bankName: string | null;
    verified: boolean;
  }>(`/finance/vendors/${vendorId}/bank`);

/* ---------- Client / vendor / admin views ---------- */
export const useMyPayments = () =>
  useQuery({
    queryKey: ["client", "payments"],
    queryFn: () =>
      api<{ invoices: (InvoiceRow & { creditNoteId: string | null })[]; payments: PaymentRow[] }>(
        "/clients/me/payments",
      ),
  });
export const useMyPayables = () =>
  useQuery({
    queryKey: ["vendor", "payables"],
    queryFn: () => api<{ payables: PayableRow[]; payouts: PaymentRow[] }>("/vendors/me/payables"),
  });
export const useBookingPaymentStatus = (bookingId: string | undefined) =>
  useQuery({
    queryKey: ["admin", "pay-status", bookingId],
    enabled: !!bookingId,
    queryFn: () =>
      api<{
        invoice: { invoiceId: string; status: InvoiceStatus } | null;
        payables: { vendorId: string; status: PayableStatus }[];
      }>(`/finance/bookings/${bookingId}/status`),
  });
