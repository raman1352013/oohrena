import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PackageCheck,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Truck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { WORK_ORDER_TYPE_SHORT, type WorkOrderType } from "@oohrena/shared";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "info" | "success" | "warn" | "danger";

const TONE_CLS: Record<Tone, string> = {
  neutral: "text-ink/75",
  info: "text-navy",
  success: "text-verified",
  warn: "text-hold",
  danger: "text-destructive",
};

const STATUS_META: Record<string, { label: string; tone: Tone; icon: LucideIcon }> = {
  // Print batch statuses
  spec_ready: { label: "Spec Ready", tone: "neutral", icon: Clock },
  printing: { label: "Printing", tone: "info", icon: Printer },
  printed: { label: "Printed", tone: "info", icon: Printer },
  qc_pending: { label: "QC Pending", tone: "warn", icon: ShieldAlert },
  qc_passed: { label: "QC Passed", tone: "success", icon: ShieldCheck },
  qc_partial: { label: "QC Partial", tone: "warn", icon: AlertTriangle },
  qc_rejected: { label: "QC Rejected", tone: "danger", icon: XCircle },
  dispatched: { label: "Dispatched", tone: "info", icon: Truck },
  delivered: { label: "Delivered", tone: "success", icon: PackageCheck },
  cancelled: { label: "Cancelled", tone: "danger", icon: XCircle },
  // QC verdicts
  passed: { label: "Passed", tone: "success", icon: CheckCircle2 },
  partial_reject: { label: "Partial Reject", tone: "warn", icon: AlertTriangle },
  rejected: { label: "Rejected", tone: "danger", icon: XCircle },
  // Dispatch statuses
  packed: { label: "Packed", tone: "neutral", icon: Clock },
  in_transit: { label: "In Transit", tone: "info", icon: Truck },
  // Work order statuses
  scheduled: { label: "Scheduled", tone: "neutral", icon: Clock },
  installed: { label: "Installed", tone: "success", icon: CheckCircle2 },
  inspection_due: { label: "Inspection Due", tone: "warn", icon: AlertTriangle },
  issue_raised: { label: "Issue Raised", tone: "danger", icon: AlertTriangle },
  completed: { label: "Completed", tone: "success", icon: CheckCircle2 },
};

/**
 * DRY semantic status indicator — clean icon + label without noisy pill clutter.
 */
export function StatusBadge({ status, className }: { status: string; className?: string | undefined }) {
  const meta = STATUS_META[status] ?? {
    label: status.replace(/_/g, " "),
    tone: "neutral" as Tone,
    icon: Clock,
  };
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap",
        TONE_CLS[meta.tone],
        className,
      )}
    >
      <Icon size={13} className="shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

/** Crisp monospace tag for the 10 Blueprint Work Order types. */
export function WorkOrderTypeTag({
  type,
  isReprint,
  className,
}: {
  type: WorkOrderType;
  isReprint?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] px-2 py-0.5 rounded border whitespace-nowrap",
        isReprint
          ? "border-destructive/30 bg-destructive/5 text-destructive"
          : "border-line bg-canvas text-navy",
        className,
      )}
    >
      <span>{WORK_ORDER_TYPE_SHORT[type] ?? type}</span>
      {isReprint && <span>· Reprint</span>}
    </span>
  );
}
