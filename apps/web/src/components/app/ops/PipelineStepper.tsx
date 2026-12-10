import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PrintBatchRow } from "@/lib/production-api";

const STAGES = [
  { key: "print", label: "Print" },
  { key: "printed", label: "Printed" },
  { key: "qc", label: "QC Pass" },
  { key: "dispatch", label: "Dispatch" },
  { key: "delivered", label: "Delivered" },
] as const;

/**
 * Reusable 5-stage horizontal pipeline stepper (`Print → Printed → QC Pass → Dispatch → Delivered`).
 * Renders tabular quantity figures cleanly with hairline connectors and zero nested boxes.
 */
export function PipelineStepper({
  batch,
  compact = false,
}: {
  batch: Pick<
    PrintBatchRow,
    | "status"
    | "stageIndex"
    | "orderedQty"
    | "printedQty"
    | "qcPassedQty"
    | "qcRejectedQty"
    | "dispatchedQty"
    | "deliveredQty"
  >;
  compact?: boolean | undefined;
}) {
  const isRejected = batch.status === "qc_rejected" || batch.status === "cancelled";
  const counts = [
    `${batch.orderedQty}`,
    `${batch.printedQty}/${batch.orderedQty}`,
    batch.qcRejectedQty > 0 ? `${batch.qcPassedQty}✓ ${batch.qcRejectedQty}✗` : `${batch.qcPassedQty}/${batch.printedQty || batch.orderedQty}`,
    `${batch.dispatchedQty}/${batch.qcPassedQty || batch.orderedQty}`,
    `${batch.deliveredQty}/${batch.qcPassedQty || batch.orderedQty}`,
  ];

  return (
    <div className={cn("flex items-center w-full", compact ? "gap-1" : "gap-1.5")}>
      {STAGES.map((stage, idx) => {
        const done = !isRejected && batch.stageIndex > idx;
        const active = !isRejected && batch.stageIndex === idx;
        const failedHere = isRejected && idx === 2;
        return (
          <div key={stage.key} className="flex items-center flex-1 min-w-0 last:flex-none">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={cn(
                  "h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-mono font-semibold shrink-0 border transition-colors",
                  failedHere
                    ? "bg-destructive/10 border-destructive text-destructive"
                    : done
                      ? "bg-verified text-white border-verified"
                      : active
                        ? "bg-navy text-white border-navy"
                        : "bg-canvas text-mute border-line",
                )}
              >
                {failedHere ? <X size={11} /> : done ? <Check size={11} /> : idx + 1}
              </span>
              {!compact && (
                <div className="min-w-0 leading-tight">
                  <div
                    className={cn(
                      "text-[11px] font-medium truncate",
                      failedHere ? "text-destructive" : active || done ? "text-ink" : "text-mute",
                    )}
                  >
                    {stage.label}
                  </div>
                  <div className="font-mono text-[10px] tabular-nums text-mute">{counts[idx]}</div>
                </div>
              )}
            </div>
            {idx < STAGES.length - 1 && (
              <div
                className={cn(
                  "h-px flex-1 mx-2",
                  done ? "bg-verified/60" : "bg-line",
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
