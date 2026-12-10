import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  PRINT_MATERIALS,
  PRINT_MATERIAL_LABELS,
  WORK_ORDER_TYPES,
  WORK_ORDER_TYPE_LABELS,
  type PrintMaterial,
  type WorkOrderType,
} from "@oohrena/shared";
import {
  useConfirmDelivery,
  useCreateDispatch,
  useCreatePrintBatch,
  useIssueTypedWorkOrder,
  useRecordQcInspection,
  type DispatchManifestRow,
  type PrintBatchRow,
  type TypedWorkOrderRow,
} from "@/lib/production-api";
import { useAdminBookings } from "@/lib/deals-api";
import { useAdminVendors } from "@/lib/inventory-api";
import { selectCls } from "@/lib/format";
import { Btn } from "@/components/app/kit";
import { FormError } from "@/components/app/AuthShell";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

function FormGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[13px] text-ink">{label}</Label>
      {children}
    </div>
  );
}

/* ---------- 1. Issue Typed Work Order (all 10 Blueprint types) ---------- */
export function IssueWorkOrderDialog({
  open,
  onClose,
  existingWorkOrders,
}: {
  open: boolean;
  onClose: () => void;
  existingWorkOrders: TypedWorkOrderRow[];
}) {
  const bookings = useAdminBookings();
  const vendors = useAdminVendors("approved");
  const issue = useIssueTypedWorkOrder();

  const [bookingId, setBookingId] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [workOrderType, setWorkOrderType] = useState<WorkOrderType>("printing");
  const [parentWorkOrderId, setParentWorkOrderId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [instructions, setInstructions] = useState("");
  const [creativeNote, setCreativeNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const sameBookingWos = existingWorkOrders.filter((w) => w.bookingId === bookingId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!bookingId || !vendorId) {
      setError("Select both a confirmed booking and an approved partner.");
      return;
    }
    try {
      const created = await issue.mutateAsync({
        bookingId,
        vendorId,
        workOrderType,
        ...(parentWorkOrderId ? { parentWorkOrderId } : {}),
        ...(dueDate ? { dueDate } : {}),
        instructions,
        ...(creativeNote.trim() ? { creativeNote: creativeNote.trim() } : {}),
      });
      toast.success(`Issued ${created.workOrderId} (${WORK_ORDER_TYPE_LABELS[created.workOrderType]})`);
      setInstructions("");
      setCreativeNote("");
      setParentWorkOrderId("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue work order");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Issue Work Order</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error ?? undefined} />
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Booking">
              <select
                className={selectCls}
                value={bookingId}
                onChange={(e) => {
                  setBookingId(e.target.value);
                  setParentWorkOrderId("");
                }}
                required
              >
                <option value="">Select booking</option>
                {(bookings.data ?? [])
                  .filter((b) => b.status !== "cancelled")
                  .map((b) => (
                    <option key={b.bookingId} value={b.bookingId}>
                      {b.bookingId} · {b.start}
                    </option>
                  ))}
              </select>
            </FormGroup>
            <FormGroup label="Work Order Type">
              <select
                className={selectCls}
                value={workOrderType}
                onChange={(e) => setWorkOrderType(e.target.value as WorkOrderType)}
              >
                {WORK_ORDER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {WORK_ORDER_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </FormGroup>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Assigned Partner (KYC Approved)">
              <select
                className={selectCls}
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                required
              >
                <option value="">Select partner</option>
                {(vendors.data?.items ?? []).map((v) => (
                  <option key={v.vendorId} value={v.vendorId}>
                    {v.legalName} ({v.city})
                  </option>
                ))}
              </select>
            </FormGroup>
            <FormGroup label="Parent Work Order (Optional)">
              <select
                className={selectCls}
                value={parentWorkOrderId}
                onChange={(e) => setParentWorkOrderId(e.target.value)}
                disabled={!bookingId}
              >
                <option value="">None (Root WO)</option>
                {sameBookingWos.map((w) => (
                  <option key={w.workOrderId} value={w.workOrderId}>
                    {w.workOrderId} · {WORK_ORDER_TYPE_LABELS[w.workOrderType]}
                  </option>
                ))}
              </select>
            </FormGroup>
          </div>
          <FormGroup label="Due Date (Optional)">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </FormGroup>
          <FormGroup label="Execution Instructions">
            <Textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              required
            />
          </FormGroup>
          <FormGroup label="Creative / Artwork Note (Optional)">
            <Input value={creativeNote} onChange={(e) => setCreativeNote(e.target.value)} />
          </FormGroup>
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={issue.isPending}>
              {issue.isPending ? "Issuing..." : "Issue Work Order"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- 2. Create Print Batch ---------- */
export function CreatePrintBatchDialog({
  open,
  onClose,
  printingWorkOrders,
  defaultWorkOrderId,
}: {
  open: boolean;
  onClose: () => void;
  printingWorkOrders: TypedWorkOrderRow[];
  defaultWorkOrderId?: string | undefined;
}) {
  const create = useCreatePrintBatch();
  const [workOrderId, setWorkOrderId] = useState(defaultWorkOrderId ?? "");
  const [material, setMaterial] = useState<PrintMaterial>("flex_star");
  const [finish, setFinish] = useState("matte");
  const [dimensions, setDimensions] = useState("20ft x 10ft");
  const [orderedQty, setOrderedQty] = useState("10");
  const [specNotes, setSpecNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const selectedWoId = workOrderId || defaultWorkOrderId || "";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedWoId) {
      setError("Select a printing work order.");
      return;
    }
    try {
      const b = await create.mutateAsync({
        workOrderId: selectedWoId,
        inventoryIds: [],
        material,
        finish,
        dimensions,
        orderedQty: Number(orderedQty),
        ...(specNotes.trim() ? { specNotes: specNotes.trim() } : {}),
        artworkFileIds: [],
      });
      toast.success(`Created print batch ${b.printBatchId}`);
      setSpecNotes("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create print batch");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create Print Batch</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error ?? undefined} />
          <FormGroup label="Printing Work Order">
            <select
              className={selectCls}
              value={selectedWoId}
              onChange={(e) => setWorkOrderId(e.target.value)}
              required
            >
              <option value="">Select printing work order</option>
              {printingWorkOrders.map((w) => (
                <option key={w.workOrderId} value={w.workOrderId}>
                  {w.workOrderId} · {w.bookingId} · {w.vendorName ?? w.vendorId}
                </option>
              ))}
            </select>
          </FormGroup>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Material">
              <select
                className={selectCls}
                value={material}
                onChange={(e) => setMaterial(e.target.value as PrintMaterial)}
              >
                {PRINT_MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {PRINT_MATERIAL_LABELS[m]}
                  </option>
                ))}
              </select>
            </FormGroup>
            <FormGroup label="Finish">
              <Input value={finish} onChange={(e) => setFinish(e.target.value)} required />
            </FormGroup>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Dimensions">
              <Input value={dimensions} onChange={(e) => setDimensions(e.target.value)} required />
            </FormGroup>
            <FormGroup label="Ordered Quantity">
              <Input
                type="number"
                min={1}
                max={10000}
                value={orderedQty}
                onChange={(e) => setOrderedQty(e.target.value)}
                required
              />
            </FormGroup>
          </div>
          <FormGroup label="Production Spec Notes (Optional)">
            <Textarea rows={2} value={specNotes} onChange={(e) => setSpecNotes(e.target.value)} />
          </FormGroup>
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={create.isPending}>
              {create.isPending ? "Creating..." : "Create Print Batch"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- 3. Record QC Inspection (with live Auto-Reprint preview) ---------- */
export function QcInspectionDialog({
  batch,
  onClose,
}: {
  batch: PrintBatchRow | null;
  onClose: () => void;
}) {
  const inspect = useRecordQcInspection();
  const remaining = batch ? Math.max(0, batch.printedQty - batch.qcPassedQty - batch.qcRejectedQty) : 0;
  const [passedQty, setPassedQty] = useState(String(remaining));
  const [rejectedQty, setRejectedQty] = useState("0");
  const [colorAccuracy, setColorAccuracy] = useState(true);
  const [dimensionsOk, setDimensionsOk] = useState(true);
  const [materialGradeOk, setMaterialGradeOk] = useState(true);
  const [finishingOk, setFinishingOk] = useState(true);
  const [defectNotes, setDefectNotes] = useState("");
  const [autoReprint, setAutoReprint] = useState(true);
  const [error, setError] = useState<string | null>(null);

  if (!batch) return null;
  const rejectedNum = Math.max(0, Number(rejectedQty) || 0);
  const passedNum = Math.max(0, Number(passedQty) || 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await inspect.mutateAsync({
        batchId: batch.printBatchId,
        body: {
          passedQty: passedNum,
          rejectedQty: rejectedNum,
          checklist: { colorAccuracy, dimensionsOk, materialGradeOk, finishingOk },
          ...(defectNotes.trim() ? { defectNotes: defectNotes.trim() } : {}),
          photoFileIds: [],
          autoReprint,
        },
      });
      if (res.reprintWorkOrderId) {
        toast.success(
          `QC recorded (${res.inspection.verdict}). Auto-reprint ${res.reprintWorkOrderId} spawned for ${rejectedNum} unit(s).`,
        );
      } else {
        toast.success(`QC passed for ${batch.printBatchId}`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record QC inspection");
    }
  };

  return (
    <Dialog open={!!batch} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Record QC Inspection · {batch.printBatchId}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error ?? undefined} />
          <div className="flex items-center justify-between text-[12px] text-mute border-b border-line pb-2.5 font-mono tabular-nums">
            <span>Printed: {batch.printedQty}</span>
            <span>Uninspected: {remaining}</span>
            <span>Material: {PRINT_MATERIAL_LABELS[batch.material]}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormGroup label="Passed Quantity">
              <Input
                type="number"
                min={0}
                max={remaining}
                value={passedQty}
                onChange={(e) => setPassedQty(e.target.value)}
                required
              />
            </FormGroup>
            <FormGroup label="Rejected Quantity">
              <Input
                type="number"
                min={0}
                max={remaining}
                value={rejectedQty}
                onChange={(e) => setRejectedQty(e.target.value)}
                required
              />
            </FormGroup>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[13px]">
            {[
              ["Color accuracy", colorAccuracy, setColorAccuracy],
              ["Dimensions match", dimensionsOk, setDimensionsOk],
              ["Material grade OK", materialGradeOk, setMaterialGradeOk],
              ["Finishing & eyelets", finishingOk, setFinishingOk],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="flex items-center gap-2 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={val as boolean}
                  onChange={(e) => (setter as (b: boolean) => void)(e.target.checked)}
                  className="rounded border-line accent-navy"
                />
                <span>{label as string}</span>
              </label>
            ))}
          </div>
          {rejectedNum > 0 && (
            <div className="rounded-lg border border-hold/40 bg-hold-soft/50 p-3 space-y-2">
              <div className="flex items-center gap-2 text-[12px] font-medium text-hold">
                <RefreshCw size={13} />
                <span>
                  Partial/full rejection spawns a linked Reprint Work Order & Print Batch for{" "}
                  <strong className="font-mono tabular-nums">{rejectedNum}</strong> unit(s).
                </span>
              </div>
              <label className="flex items-center gap-2 text-[12px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoReprint}
                  onChange={(e) => setAutoReprint(e.target.checked)}
                  className="rounded border-line accent-navy"
                />
                <span>Auto-spawn linked Reprint Work Order</span>
              </label>
            </div>
          )}
          <FormGroup label={rejectedNum > 0 ? "Defect Reason (Required)" : "Inspection Notes (Optional)"}>
            <Textarea
              rows={2}
              value={defectNotes}
              onChange={(e) => setDefectNotes(e.target.value)}
              required={rejectedNum > 0}
            />
          </FormGroup>
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={inspect.isPending}>
              {inspect.isPending ? "Saving..." : "Submit QC Decision"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- 4. Create Dispatch Manifest (hard QC-passed guard) ---------- */
export function CreateDispatchDialog({
  batch,
  mode,
  onClose,
}: {
  batch: PrintBatchRow | null;
  mode: "admin" | "vendor";
  onClose: () => void;
}) {
  const create = useCreateDispatch(mode);
  const vendors = useAdminVendors("approved");
  const [toVendorId, setToVendorId] = useState(batch?.vendorId ?? "");
  const [dispatchedQty, setDispatchedQty] = useState(String(batch?.availableToDispatch ?? 1));
  const [transporterName, setTransporterName] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverMobile, setDriverMobile] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!batch) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await create.mutateAsync({
        batchId: batch.printBatchId,
        body: {
          toVendorId: toVendorId || batch.vendorId,
          dispatchedQty: Number(dispatchedQty),
          transporterName,
          ...(vehicleNo.trim() ? { vehicleNo: vehicleNo.trim() } : {}),
          ...(driverName.trim() ? { driverName: driverName.trim() } : {}),
          ...(driverMobile.trim() ? { driverMobile: driverMobile.trim() } : {}),
          ...(trackingNo.trim() ? { trackingNo: trackingNo.trim() } : {}),
        },
      });
      toast.success(`Dispatch ${res.dispatch.dispatchId} created (${res.dispatch.dispatchedQty} units)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create dispatch");
    }
  };

  return (
    <Dialog open={!!batch} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Dispatch QC-Passed Prints · {batch.printBatchId}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error ?? undefined} />
          <div className="flex items-center justify-between text-[12px] border-b border-line pb-2.5 font-mono tabular-nums">
            <span className="text-verified">QC Passed: {batch.qcPassedQty}</span>
            <span className="text-mute">Already Dispatched: {batch.dispatchedQty}</span>
            <span className="font-semibold text-navy">Available: {batch.availableToDispatch}</span>
          </div>
          {batch.availableToDispatch <= 0 && (
            <div className="flex items-center gap-2 text-[12px] text-destructive">
              <AlertTriangle size={14} />
              <span>No QC-passed units remaining for dispatch.</span>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Receiving Partner ID">
              {mode === "admin" && (vendors.data?.items?.length ?? 0) > 0 ? (
                <select
                  className={selectCls}
                  value={toVendorId || batch.vendorId}
                  onChange={(e) => setToVendorId(e.target.value)}
                  required
                >
                  {(vendors.data?.items ?? []).map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.legalName} ({v.vendorId})
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={toVendorId || batch.vendorId}
                  onChange={(e) => setToVendorId(e.target.value)}
                  required
                />
              )}
            </FormGroup>
            <FormGroup label="Dispatch Quantity (QC-Passed Only)">
              <Input
                type="number"
                min={1}
                max={batch.availableToDispatch}
                value={dispatchedQty}
                onChange={(e) => setDispatchedQty(e.target.value)}
                required
              />
            </FormGroup>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Transporter / Courier">
              <Input
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
                required
              />
            </FormGroup>
            <FormGroup label="Vehicle Number (Optional)">
              <Input value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value)} />
            </FormGroup>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormGroup label="Driver Name (Optional)">
              <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} />
            </FormGroup>
            <FormGroup label="Driver Mobile (Optional)">
              <Input value={driverMobile} onChange={(e) => setDriverMobile(e.target.value)} />
            </FormGroup>
          </div>
          <FormGroup label="AWB / Tracking Number (Optional)">
            <Input value={trackingNo} onChange={(e) => setTrackingNo(e.target.value)} />
          </FormGroup>
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={create.isPending || batch.availableToDispatch <= 0}>
              {create.isPending ? "Dispatching..." : "Create Dispatch"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- 5. Confirm Delivery ---------- */
export function ConfirmDeliveryDialog({
  dispatch,
  mode,
  onClose,
}: {
  dispatch: DispatchManifestRow | null;
  mode: "admin" | "vendor";
  onClose: () => void;
}) {
  const deliver = useConfirmDelivery(mode);
  const [receivedQty, setReceivedQty] = useState(String(dispatch?.dispatchedQty ?? 1));
  const [deliveryNote, setDeliveryNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!dispatch) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await deliver.mutateAsync({
        dispatchId: dispatch.dispatchId,
        body: {
          receivedQty: Number(receivedQty),
          ...(deliveryNote.trim() ? { deliveryNote: deliveryNote.trim() } : {}),
        },
      });
      toast.success(`Delivery confirmed for ${dispatch.dispatchId}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm delivery");
    }
  };

  return (
    <Dialog open={!!dispatch} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm Delivery · {dispatch.dispatchId}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error ?? undefined} />
          <div className="text-[12px] text-mute font-mono tabular-nums border-b border-line pb-2">
            Dispatched: {dispatch.dispatchedQty} unit(s) · {dispatch.transporterName}
          </div>
          <FormGroup label="Received Quantity">
            <Input
              type="number"
              min={1}
              max={dispatch.dispatchedQty}
              value={receivedQty}
              onChange={(e) => setReceivedQty(e.target.value)}
              required
            />
          </FormGroup>
          <FormGroup label="Delivery Note (Optional)">
            <Textarea rows={2} value={deliveryNote} onChange={(e) => setDeliveryNote(e.target.value)} />
          </FormGroup>
          <div className="flex justify-end gap-2 pt-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Btn>
            <Btn type="submit" disabled={deliver.isPending}>
              {deliver.isPending ? "Confirming..." : "Confirm Delivery"}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
