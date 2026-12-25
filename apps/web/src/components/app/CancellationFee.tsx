import type { CancellationPreview } from "@oohrena/shared";
import { inr } from "@/lib/format";

/** D16: what cancelling today costs, as the API worked it out (stage reached, rule in use, fee, refund). */
export function CancellationFee({ p }: { p: CancellationPreview }) {
  return (
    <div className="space-y-1 text-[13px]">
      <div>
        Stage: <b>{p.stageLabel}</b>
      </div>
      {p.basis === "days" && <div>{p.rule}</div>}
      <div>
        Cancellation fee <b>{inr(p.fee)}</b> ({p.feePct}% of {inr(p.total)})
      </div>
      <div>
        Paid <b>{inr(p.received)}</b> · Refund <b>{inr(p.refund)}</b>
      </div>
    </div>
  );
}
