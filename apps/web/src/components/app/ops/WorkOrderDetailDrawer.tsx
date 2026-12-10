import { ArrowRight, GitBranch, Package, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import { PRINT_MATERIAL_LABELS, WORK_ORDER_TYPE_LABELS } from "@oohrena/shared";
import { fmtDate } from "@/lib/format";
import { useWorkOrderChain } from "@/lib/production-api";
import { Empty, Loading } from "@/components/app/kit";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PipelineStepper } from "./PipelineStepper";
import { StatusBadge, WorkOrderTypeTag } from "./StatusBadge";

/**
 * Reusable lineage & production pipeline inspector for a linked Work Order chain.
 * Displays all sibling/child WOs on the booking, print batches with 5-stage progress,
 * QC inspection verdicts (including auto-spawned reprint links), and dispatch manifests.
 */
export function WorkOrderDetailDrawer({
  workOrderId,
  onClose,
}: {
  workOrderId: string | null;
  onClose: () => void;
}) {
  const chain = useWorkOrderChain(workOrderId);

  return (
    <Dialog open={!!workOrderId} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-mono text-[15px]">
            <GitBranch size={15} className="text-navy" />
            <span>Work Order Chain · {workOrderId}</span>
          </DialogTitle>
        </DialogHeader>

        {chain.isPending ? (
          <Loading />
        ) : chain.isError ? (
          <div className="p-6 text-center text-[13px] text-destructive">{chain.error.message}</div>
        ) : !chain.data ? null : (
          <div className="space-y-6 pt-1">
            {/* Booking summary strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line text-[12px]">
              <div className="flex items-center gap-2 font-mono">
                <span className="text-mute">Booking</span>
                <span className="font-semibold text-navy">{chain.data.workOrder.bookingId}</span>
                {chain.data.workOrder.campaignId && (
                  <>
                    <span className="text-mute">·</span>
                    <span className="text-mute">{chain.data.workOrder.campaignId}</span>
                  </>
                )}
              </div>
              <div className="font-mono text-mute tabular-nums">
                {chain.data.bookingWorkOrders.length} WO(s) · {chain.data.printBatches.length} batch(es) ·{" "}
                {chain.data.dispatches.length} dispatch(es)
              </div>
            </div>

            {/* 1. Linked Work Orders */}
            <section className="space-y-2.5">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-mute flex items-center gap-1.5">
                <GitBranch size={13} /> Linked Work Orders
              </h3>
              <div className="divide-y divide-line border border-line rounded-xl bg-card">
                {chain.data.bookingWorkOrders.map((wo) => (
                  <div
                    key={wo.workOrderId}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-navy">{wo.workOrderId}</span>
                        <WorkOrderTypeTag type={wo.workOrderType} isReprint={!!wo.reprintOfBatchId} />
                        {wo.parentWorkOrderId && (
                          <span className="text-[11px] font-mono text-mute inline-flex items-center gap-1">
                            <ArrowRight size={11} /> from {wo.parentWorkOrderId}
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-mute">
                        {wo.vendorName ?? wo.vendorId} · {WORK_ORDER_TYPE_LABELS[wo.workOrderType]}
                        {wo.dueDate ? ` · Due ${wo.dueDate}` : ""}
                      </div>
                    </div>
                    <StatusBadge status={wo.status} />
                  </div>
                ))}
              </div>
            </section>

            {/* 2. Print Batches */}
            <section className="space-y-2.5">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-mute flex items-center gap-1.5">
                <Package size={13} /> Print Batches
              </h3>
              {!chain.data.printBatches.length ? (
                <Empty title="No print batches" />
              ) : (
                <div className="divide-y divide-line border border-line rounded-xl bg-card">
                  {chain.data.printBatches.map((b) => (
                    <div key={b.printBatchId} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[13px]">
                          <span className="font-mono font-semibold text-navy">{b.printBatchId}</span>
                          <span className="text-mute">·</span>
                          <span>{PRINT_MATERIAL_LABELS[b.material]}</span>
                          <span className="text-mute font-mono text-[12px]">{b.dimensions}</span>
                          {b.reprintOfBatchId && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-destructive">
                              <RefreshCw size={11} /> Reprint of {b.reprintOfBatchId}
                            </span>
                          )}
                        </div>
                        <StatusBadge status={b.status} />
                      </div>
                      <PipelineStepper batch={b} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 3. QC Inspections */}
            <section className="space-y-2.5">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-mute flex items-center gap-1.5">
                <ShieldCheck size={13} /> QC Inspections
              </h3>
              {!chain.data.qcInspections.length ? (
                <Empty title="No QC inspections" />
              ) : (
                <div className="divide-y divide-line border border-line rounded-xl bg-card">
                  {chain.data.qcInspections.map((q) => (
                    <div key={q.qcInspectionId} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-navy">{q.qcInspectionId}</span>
                          <span className="font-mono text-[12px] text-mute">Batch {q.printBatchId}</span>
                          <span className="font-mono text-[12px] tabular-nums">
                            <span className="text-verified">{q.passedQty} passed</span>
                            {q.rejectedQty > 0 && (
                              <span className="text-destructive ml-2">{q.rejectedQty} rejected</span>
                            )}
                          </span>
                        </div>
                        {q.defectNotes && <div className="text-[12px] text-mute">{q.defectNotes}</div>}
                        {q.reprintWorkOrderId && (
                          <div className="text-[11px] font-mono text-hold">
                            Auto-reprint spawned: {q.reprintWorkOrderId} ({q.reprintBatchId})
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-mute">{fmtDate(q.createdAt)}</span>
                        <StatusBadge status={q.verdict} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Dispatch Manifests */}
            <section className="space-y-2.5">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-mute flex items-center gap-1.5">
                <Truck size={13} /> Dispatch Manifests
              </h3>
              {!chain.data.dispatches.length ? (
                <Empty title="No dispatches" />
              ) : (
                <div className="divide-y divide-line border border-line rounded-xl bg-card">
                  {chain.data.dispatches.map((d) => (
                    <div key={d.dispatchId} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-navy">{d.dispatchId}</span>
                          <span className="text-[12px] text-mute">
                            {d.fromVendorName ?? d.fromVendorId} → {d.toVendorName ?? d.toVendorId}
                          </span>
                          <span className="font-mono text-[12px] tabular-nums">
                            {d.dispatchedQty} sent{d.receivedQty > 0 ? ` · ${d.receivedQty} received` : ""}
                          </span>
                        </div>
                        <div className="text-[12px] text-mute">
                          {d.transporterName}
                          {d.vehicleNo ? ` · ${d.vehicleNo}` : ""}
                          {d.trackingNo ? ` · #${d.trackingNo}` : ""}
                        </div>
                      </div>
                      <StatusBadge status={d.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
