import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  GitBranch,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  Workflow,
} from "lucide-react";
import {
  PRINT_MATERIAL_LABELS,
  WORK_ORDER_TYPES,
  WORK_ORDER_TYPE_LABELS,
  type WorkOrderType,
} from "@oohrena/shared";
import { fmtDate, selectCls } from "@/lib/format";
import {
  useAdminWorkOrders,
  useDispatches,
  usePrintBatches,
  useUpdatePrintBatchStatus,
  type DispatchManifestRow,
  type PrintBatchRow,
  type TypedWorkOrderRow,
} from "@/lib/production-api";
import { Btn, Empty, KCard, Loading, Stats, Tabs, type StatItem } from "@/components/app/kit";
import { Input } from "@/components/ui/input";
import { PipelineStepper } from "./PipelineStepper";
import { StatusBadge, WorkOrderTypeTag } from "./StatusBadge";
import {
  ConfirmDeliveryDialog,
  CreateDispatchDialog,
  CreatePrintBatchDialog,
  IssueWorkOrderDialog,
  QcInspectionDialog,
} from "./WorkOrderDialogs";
import { WorkOrderDetailDrawer } from "./WorkOrderDetailDrawer";

type SectionTab = "work-orders" | "batches" | "dispatches";

/**
 * Unified, DRY Operations & Production Pipeline command center.
 * Parameterized by `mode: "admin" | "vendor"` so both Admin Control Tower and Partner Portal
 * share identical components, status semantics, tabular metrics, and guarded transitions.
 */
export function ProductionPipelinePanel({
  mode,
  currentVendorId,
}: {
  mode: "admin" | "vendor";
  currentVendorId?: string | undefined;
}) {
  const isAdmin = mode === "admin";
  const [section, setSection] = useState<SectionTab>(isAdmin ? "work-orders" : "batches");
  const [search, setSearch] = useState("");
  const [woTypeFilter, setWoTypeFilter] = useState<string>("");

  // Dialog & drawer states
  const [issueOpen, setIssueOpen] = useState(false);
  const [batchModalWoId, setBatchModalWoId] = useState<string | null>(null);
  const [qcBatch, setQcBatch] = useState<PrintBatchRow | null>(null);
  const [dispatchBatch, setDispatchBatch] = useState<PrintBatchRow | null>(null);
  const [deliverDispatch, setDeliverDispatch] = useState<DispatchManifestRow | null>(null);
  const [inspectWoId, setInspectWoId] = useState<string | null>(null);

  // Data queries
  const wosQuery = useAdminWorkOrders(
    woTypeFilter ? { workOrderType: woTypeFilter } : undefined,
    isAdmin,
  );
  const batchesQuery = usePrintBatches(mode);
  const dispatchesQuery = useDispatches(mode);
  const updateBatchStatus = useUpdatePrintBatchStatus(mode);

  const wos = wosQuery.data ?? [];
  const batches = batchesQuery.data ?? [];
  const dispatches = dispatchesQuery.data ?? [];

  const printingWos = useMemo(
    () => wos.filter((w) => w.workOrderType === "printing" && w.status !== "cancelled"),
    [wos],
  );

  // Compact tabular KPIs
  const kpis: StatItem[] = useMemo(() => {
    const qcPending = batches.filter((b) => b.status === "printed" || b.status === "qc_pending").length;
    const readyToDispatch = batches.reduce((acc, b) => acc + b.availableToDispatch, 0);
    const inTransit = dispatches.filter((d) => d.status === "in_transit" || d.status === "packed").length;
    const reprints = batches.filter((b) => !!b.reprintOfBatchId).length;
    const items: StatItem[] = [];
    if (isAdmin) {
      items.push({
        label: "Typed Work Orders",
        value: wosQuery.isPending ? "—" : wos.length,
        icon: Workflow,
        iconTone: "bg-navy text-white",
      });
    }
    items.push(
      {
        label: "Print Batches",
        value: batchesQuery.isPending ? "—" : batches.length,
        icon: Printer,
        iconTone: "bg-saffron/15 text-saffron-deep",
        alert: reprints > 0 ? `${reprints} auto-reprint` : undefined,
      },
      {
        label: "Awaiting QC",
        value: batchesQuery.isPending ? "—" : qcPending,
        icon: ShieldCheck,
        iconTone: "bg-hold-soft text-hold",
      },
      {
        label: "Ready to Dispatch",
        value: batchesQuery.isPending ? "—" : readyToDispatch,
        icon: Package,
        iconTone: "bg-verified-soft text-verified",
      },
      {
        label: "In Transit",
        value: dispatchesQuery.isPending ? "—" : inTransit,
        icon: Truck,
        iconTone: "bg-muted text-navy",
      },
    );
    return items;
  }, [isAdmin, wos.length, wosQuery.isPending, batches, batchesQuery.isPending, dispatches, dispatchesQuery.isPending]);

  // Client-side instant search across active view
  const q = search.trim().toLowerCase();
  const filteredWos = useMemo(() => {
    if (!q) return wos;
    return wos.filter(
      (w) =>
        w.workOrderId.toLowerCase().includes(q) ||
        w.bookingId.toLowerCase().includes(q) ||
        (w.vendorName ?? w.vendorId).toLowerCase().includes(q) ||
        w.workOrderType.toLowerCase().includes(q) ||
        w.instructions.toLowerCase().includes(q),
    );
  }, [wos, q]);

  const filteredBatches = useMemo(() => {
    if (!q) return batches;
    return batches.filter(
      (b) =>
        b.printBatchId.toLowerCase().includes(q) ||
        b.workOrderId.toLowerCase().includes(q) ||
        b.bookingId.toLowerCase().includes(q) ||
        (b.vendorName ?? b.vendorId).toLowerCase().includes(q) ||
        b.dimensions.toLowerCase().includes(q),
    );
  }, [batches, q]);

  const filteredDispatches = useMemo(() => {
    if (!q) return dispatches;
    return dispatches.filter(
      (d) =>
        d.dispatchId.toLowerCase().includes(q) ||
        d.printBatchId.toLowerCase().includes(q) ||
        d.bookingId.toLowerCase().includes(q) ||
        d.transporterName.toLowerCase().includes(q) ||
        (d.toVendorName ?? d.toVendorId).toLowerCase().includes(q),
    );
  }, [dispatches, q]);

  const advanceBatch = async (
    batch: PrintBatchRow,
    nextStatus: "printing" | "printed" | "qc_pending",
  ) => {
    try {
      await updateBatchStatus.mutateAsync({
        batchId: batch.printBatchId,
        body: {
          status: nextStatus,
          ...(nextStatus === "printed" ? { printedQty: batch.orderedQty } : {}),
        },
      });
      toast.success(`${batch.printBatchId} moved to ${nextStatus.replace("_", " ")}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update print batch");
    }
  };

  const tabs = [
    ...(isAdmin ? [{ id: "work-orders" as const, label: "Work Orders", n: wos.length }] : []),
    { id: "batches" as const, label: "Print & QC Batches", n: batches.length },
    { id: "dispatches" as const, label: "Dispatches & Delivery", n: dispatches.length },
  ];

  return (
    <div className="space-y-5">
      <Stats items={kpis} />

      {/* Unified toolbar: tabs + search + primary actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={tabs} value={section} onChange={(v) => setSection(v)} />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, booking, partner..."
              className="pl-8 h-9 text-[13px]"
            />
          </div>
          {isAdmin && section === "work-orders" && (
            <select
              className={`${selectCls} w-44 h-9 text-[12px]`}
              value={woTypeFilter}
              onChange={(e) => setWoTypeFilter(e.target.value)}
            >
              <option value="">All 10 WO Types</option>
              {WORK_ORDER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {WORK_ORDER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
          {isAdmin && (
            <>
              <Btn size="sm" variant="secondary" onClick={() => setBatchModalWoId("")}>
                <Printer size={14} /> New Print Batch
              </Btn>
              <Btn size="sm" onClick={() => setIssueOpen(true)}>
                <Plus size={14} /> Issue Work Order
              </Btn>
            </>
          )}
        </div>
      </div>

      {/* SECTION 1: 10-Type Linked Work Orders (Admin) */}
      {isAdmin && section === "work-orders" && (
        <KCard title="Work Orders" bodyClass="divide-y divide-line">
          {wosQuery.isPending ? (
            <Loading />
          ) : wosQuery.isError ? (
            <div className="p-8 text-center text-[13px] text-destructive">{wosQuery.error.message}</div>
          ) : !filteredWos.length ? (
            <Empty title="No work orders" />
          ) : (
            filteredWos.map((wo) => (
              <WorkOrderRowItem
                key={wo.workOrderId}
                wo={wo}
                onInspect={() => setInspectWoId(wo.workOrderId)}
                onCreateBatch={() => setBatchModalWoId(wo.workOrderId)}
              />
            ))
          )}
        </KCard>
      )}

      {/* SECTION 2: Print & QC Pipeline */}
      {section === "batches" && (
        <KCard title="Print & QC Batches" bodyClass="divide-y divide-line">
          {batchesQuery.isPending ? (
            <Loading />
          ) : batchesQuery.isError ? (
            <div className="p-8 text-center text-[13px] text-destructive">
              {batchesQuery.error.message}
            </div>
          ) : !filteredBatches.length ? (
            <Empty title="No print batches" />
          ) : (
            filteredBatches.map((batch) => (
              <PrintBatchRowItem
                key={batch.printBatchId}
                batch={batch}
                isAdmin={isAdmin}
                busy={updateBatchStatus.isPending}
                onAdvance={(st) => void advanceBatch(batch, st)}
                onQc={() => setQcBatch(batch)}
                onDispatch={() => setDispatchBatch(batch)}
                onInspectChain={isAdmin ? () => setInspectWoId(batch.workOrderId) : undefined}
              />
            ))
          )}
        </KCard>
      )}

      {/* SECTION 3: Dispatches & Delivery Confirmation */}
      {section === "dispatches" && (
        <KCard title="Dispatch Manifests" bodyClass="divide-y divide-line">
          {dispatchesQuery.isPending ? (
            <Loading />
          ) : dispatchesQuery.isError ? (
            <div className="p-8 text-center text-[13px] text-destructive">
              {dispatchesQuery.error.message}
            </div>
          ) : !filteredDispatches.length ? (
            <Empty title="No dispatches" />
          ) : (
            filteredDispatches.map((d) => {
              const canConfirmDelivery =
                (d.status === "in_transit" || d.status === "packed") &&
                (isAdmin || (currentVendorId && d.toVendorId === currentVendorId));
              return (
                <div
                  key={d.dispatchId}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-canvas/60 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="font-mono font-semibold text-navy">{d.dispatchId}</span>
                      <span className="text-mute">·</span>
                      <span className="font-mono text-[12px] text-mute">{d.printBatchId}</span>
                      <span className="text-mute">·</span>
                      <span className="font-mono text-[12px] text-mute">{d.bookingId}</span>
                      <StatusBadge status={d.status} />
                    </div>
                    <div className="text-[12px] text-ink">
                      {d.fromVendorName ?? d.fromVendorId} →{" "}
                      <span className="font-medium">{d.toVendorName ?? d.toVendorId}</span>
                      <span className="text-mute"> · {d.transporterName}</span>
                      {d.vehicleNo && <span className="text-mute font-mono"> · {d.vehicleNo}</span>}
                      {d.trackingNo && <span className="text-mute font-mono"> · #{d.trackingNo}</span>}
                    </div>
                    <div className="text-[11px] text-mute font-mono tabular-nums">
                      Dispatched: {d.dispatchedQty} unit(s) on {fmtDate(d.dispatchedAt)}
                      {d.deliveredAt && ` · Delivered: ${d.receivedQty} unit(s) on ${fmtDate(d.deliveredAt)}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isAdmin && (
                      <Btn
                        size="sm"
                        variant="ghost"
                        onClick={() => setInspectWoId(d.workOrderId)}
                      >
                        <GitBranch size={13} /> Chain
                      </Btn>
                    )}
                    {canConfirmDelivery && (
                      <Btn size="sm" onClick={() => setDeliverDispatch(d)}>
                        <CheckCircle2 size={14} /> Confirm Delivery
                      </Btn>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </KCard>
      )}

      {/* Reusable Modals & Lineage Drawer */}
      {isAdmin && (
        <>
          <IssueWorkOrderDialog
            open={issueOpen}
            onClose={() => setIssueOpen(false)}
            existingWorkOrders={wos}
          />
          <CreatePrintBatchDialog
            key={batchModalWoId ?? "closed"}
            open={batchModalWoId !== null}
            onClose={() => setBatchModalWoId(null)}
            printingWorkOrders={printingWos}
            defaultWorkOrderId={batchModalWoId || undefined}
          />
          <QcInspectionDialog
            key={qcBatch?.printBatchId ?? "qc-closed"}
            batch={qcBatch}
            onClose={() => setQcBatch(null)}
          />
          <WorkOrderDetailDrawer workOrderId={inspectWoId} onClose={() => setInspectWoId(null)} />
        </>
      )}

      <CreateDispatchDialog
        key={dispatchBatch?.printBatchId ?? "dsp-closed"}
        batch={dispatchBatch}
        mode={mode}
        onClose={() => setDispatchBatch(null)}
      />

      <ConfirmDeliveryDialog
        key={deliverDispatch?.dispatchId ?? "del-closed"}
        dispatch={deliverDispatch}
        mode={mode}
        onClose={() => setDeliverDispatch(null)}
      />
    </div>
  );
}

/* ---------- Focused Row Subcomponents (DRY, flat single-elevation) ---------- */

function WorkOrderRowItem({
  wo,
  onInspect,
  onCreateBatch,
}: {
  wo: TypedWorkOrderRow;
  onInspect: () => void;
  onCreateBatch: () => void;
}) {
  return (
    <div className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-canvas/60 transition-colors">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-[13px] text-navy">{wo.workOrderId}</span>
          <WorkOrderTypeTag
            type={wo.workOrderType as WorkOrderType}
            isReprint={!!wo.reprintOfBatchId}
          />
          <StatusBadge status={wo.status} />
          {wo.parentWorkOrderId && (
            <span className="font-mono text-[11px] text-mute">parent {wo.parentWorkOrderId}</span>
          )}
        </div>
        <div className="text-[12px] text-ink">
          <span className="font-medium">{wo.vendorName ?? wo.vendorId}</span>
          <span className="text-mute"> · Booking </span>
          <span className="font-mono">{wo.bookingId}</span>
          {wo.dueDate && <span className="text-mute font-mono"> · Due {wo.dueDate}</span>}
        </div>
        <div className="text-[12px] text-mute line-clamp-1">{wo.instructions}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {wo.workOrderType === "printing" && wo.status !== "cancelled" && (
          <Btn size="sm" variant="secondary" onClick={onCreateBatch}>
            <Printer size={13} /> Print Batch
          </Btn>
        )}
        <Btn size="sm" variant="ghost" onClick={onInspect}>
          <GitBranch size={13} /> Chain
        </Btn>
      </div>
    </div>
  );
}

function PrintBatchRowItem({
  batch,
  isAdmin,
  busy,
  onAdvance,
  onQc,
  onDispatch,
  onInspectChain,
}: {
  batch: PrintBatchRow;
  isAdmin: boolean;
  busy: boolean;
  onAdvance: (status: "printing" | "printed" | "qc_pending") => void;
  onQc: () => void;
  onDispatch: () => void;
  onInspectChain?: (() => void) | undefined;
}) {
  const canQc = isAdmin && ["printed", "qc_pending", "qc_partial"].includes(batch.status) &&
    batch.qcPassedQty + batch.qcRejectedQty < batch.printedQty;
  const canDispatch = batch.availableToDispatch > 0 && batch.status !== "cancelled";

  return (
    <div className="p-4 space-y-3 hover:bg-canvas/50 transition-colors">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-[13px] text-navy">
              {batch.printBatchId}
            </span>
            <StatusBadge status={batch.status} />
            {batch.reprintOfBatchId && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-destructive">
                <RefreshCw size={11} /> Reprint of {batch.reprintOfBatchId}
              </span>
            )}
          </div>
          <div className="text-[12px] text-mute flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-ink font-medium">{batch.vendorName ?? batch.vendorId}</span>
            <span>·</span>
            <span className="font-mono">{batch.workOrderId}</span>
            <span>·</span>
            <span className="font-mono">{batch.bookingId}</span>
            <span>·</span>
            <span>
              {PRINT_MATERIAL_LABELS[batch.material]} ({batch.finish})
            </span>
            <span>·</span>
            <span className="font-mono">{batch.dimensions}</span>
          </div>
        </div>

        {/* Contextual pipeline actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {batch.status === "spec_ready" && (
            <Btn size="sm" variant="secondary" disabled={busy} onClick={() => onAdvance("printing")}>
              Start Printing
            </Btn>
          )}
          {batch.status === "printing" && (
            <Btn size="sm" variant="secondary" disabled={busy} onClick={() => onAdvance("printed")}>
              Mark Printed ({batch.orderedQty})
            </Btn>
          )}
          {batch.status === "printed" && (
            <Btn size="sm" variant="secondary" disabled={busy} onClick={() => onAdvance("qc_pending")}>
              Submit for QC
            </Btn>
          )}
          {canQc && (
            <Btn size="sm" onClick={onQc}>
              <ShieldCheck size={14} /> Record QC
            </Btn>
          )}
          {canDispatch && (
            <Btn size="sm" variant="secondary" onClick={onDispatch}>
              <Truck size={14} /> Dispatch ({batch.availableToDispatch})
            </Btn>
          )}
          {onInspectChain && (
            <Btn size="sm" variant="ghost" onClick={onInspectChain}>
              <GitBranch size={13} /> Chain
            </Btn>
          )}
        </div>
      </div>

      <PipelineStepper batch={batch} />
    </div>
  );
}
