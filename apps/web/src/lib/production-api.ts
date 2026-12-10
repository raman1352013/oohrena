import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  DispatchCreateInput,
  DispatchDeliverInput,
  DispatchStatus,
  PrintBatchCreateInput,
  PrintBatchStatus,
  PrintBatchStatusInput,
  PrintMaterial,
  QcInspectionCreateInput,
  QcVerdict,
  TypedWorkOrderCreateInput,
  WorkOrderType,
} from "@oohrena/shared";
import { api } from "./api";

export interface TypedWorkOrderRow {
  workOrderId: string;
  bookingId: string;
  campaignId: string | null;
  vendorId: string;
  vendorName: string | null;
  workOrderType: WorkOrderType;
  parentWorkOrderId: string | null;
  reprintOfBatchId: string | null;
  sequenceNo: number;
  dueDate: string | null;
  status: string;
  instructions: string;
  creativeNote: string | null;
  assignedUserId: string | null;
  issuedAt: string;
  issuedBy: string;
  acknowledgedAt: string | null;
  items: {
    inventoryId: string;
    title: string;
    city: string;
    from: string;
    to: string;
    qty: number;
  }[];
}

export interface PrintBatchRow {
  printBatchId: string;
  workOrderId: string;
  bookingId: string;
  campaignId: string | null;
  vendorId: string;
  vendorName: string | null;
  inventoryIds: string[];
  material: PrintMaterial;
  finish: string;
  dimensions: string;
  reprintOfBatchId: string | null;
  status: PrintBatchStatus;
  specNotes: string | null;
  artworkFileIds: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  orderedQty: number;
  printedQty: number;
  qcPassedQty: number;
  qcRejectedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  availableToDispatch: number;
  qcPassRatePct: number | null;
  stageIndex: 0 | 1 | 2 | 3 | 4;
}

export interface QcInspectionRow {
  qcInspectionId: string;
  printBatchId: string;
  workOrderId: string;
  bookingId: string;
  vendorId: string;
  inspectorUserId: string;
  inspectedQty: number;
  passedQty: number;
  rejectedQty: number;
  verdict: QcVerdict;
  checklist: {
    colorAccuracy: boolean;
    dimensionsOk: boolean;
    materialGradeOk: boolean;
    finishingOk: boolean;
  };
  defectNotes: string | null;
  photoFileIds: string[];
  reprintWorkOrderId: string | null;
  reprintBatchId: string | null;
  createdAt: string;
}

export interface DispatchManifestRow {
  dispatchId: string;
  printBatchId: string;
  workOrderId: string;
  bookingId: string;
  fromVendorId: string;
  fromVendorName: string | null;
  toVendorId: string;
  toVendorName: string | null;
  inventoryIds: string[];
  dispatchedQty: number;
  receivedQty: number;
  transporterName: string;
  vehicleNo: string | null;
  driverName: string | null;
  driverMobile: string | null;
  trackingNo: string | null;
  note: string | null;
  status: DispatchStatus;
  dispatchedAt: string;
  dispatchedBy: string;
  deliveredAt: string | null;
  deliveredBy: string | null;
  deliveryNote: string | null;
}

export interface WorkOrderChainView {
  workOrder: TypedWorkOrderRow;
  bookingWorkOrders: TypedWorkOrderRow[];
  printBatches: PrintBatchRow[];
  qcInspections: QcInspectionRow[];
  dispatches: DispatchManifestRow[];
}

export const productionKeys = {
  all: ["production"] as const,
  adminWorkOrders: (filters?: { workOrderType?: string | undefined; bookingId?: string | undefined }) =>
    ["production", "admin", "work-orders", filters ?? {}] as const,
  chain: (workOrderId: string | null) => ["production", "chain", workOrderId] as const,
  batches: (mode: "admin" | "vendor", status?: string | undefined) =>
    ["production", mode, "batches", status ?? "all"] as const,
  qc: (batchId: string | null) => ["production", "qc", batchId] as const,
  dispatches: (mode: "admin" | "vendor", status?: string | undefined) =>
    ["production", mode, "dispatches", status ?? "all"] as const,
};

function qs(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/* ---------- Queries ---------- */

export function useAdminWorkOrders(
  filters?: { workOrderType?: string | undefined; bookingId?: string | undefined },
  enabled = true,
) {
  return useQuery({
    queryKey: productionKeys.adminWorkOrders(filters),
    queryFn: () =>
      api<TypedWorkOrderRow[]>(
        `/admin/work-orders${qs({ workOrderType: filters?.workOrderType, bookingId: filters?.bookingId })}`,
      ),
    enabled,
  });
}

export function useWorkOrderChain(workOrderId: string | null) {
  return useQuery({
    queryKey: productionKeys.chain(workOrderId),
    queryFn: () => api<WorkOrderChainView>(`/admin/work-orders/${workOrderId}/chain`),
    enabled: !!workOrderId,
  });
}

export function usePrintBatches(mode: "admin" | "vendor", status?: string | undefined) {
  const endpoint = mode === "admin" ? "/admin/print-batches" : "/vendors/me/production/batches";
  return useQuery({
    queryKey: productionKeys.batches(mode, status),
    queryFn: () => api<PrintBatchRow[]>(`${endpoint}${qs({ status })}`),
  });
}

export function useBatchQcInspections(batchId: string | null) {
  return useQuery({
    queryKey: productionKeys.qc(batchId),
    queryFn: () => api<QcInspectionRow[]>(`/admin/print-batches/${batchId}/qc`),
    enabled: !!batchId,
  });
}

export function useDispatches(mode: "admin" | "vendor", status?: string | undefined) {
  const endpoint = mode === "admin" ? "/admin/dispatches" : "/vendors/me/production/dispatches";
  return useQuery({
    queryKey: productionKeys.dispatches(mode, status),
    queryFn: () => api<DispatchManifestRow[]>(`${endpoint}${qs({ status })}`),
  });
}

/* ---------- Mutations ---------- */

export function useIssueTypedWorkOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TypedWorkOrderCreateInput) =>
      api<TypedWorkOrderRow>("/admin/work-orders", { method: "POST", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: productionKeys.all });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function useCreatePrintBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PrintBatchCreateInput) =>
      api<PrintBatchRow>("/admin/print-batches", { method: "POST", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: productionKeys.all }),
  });
}

export function useUpdatePrintBatchStatus(mode: "admin" | "vendor") {
  const qc = useQueryClient();
  const base = mode === "admin" ? "/admin/print-batches" : "/vendors/me/production/batches";
  return useMutation({
    mutationFn: ({ batchId, body }: { batchId: string; body: PrintBatchStatusInput }) =>
      api<PrintBatchRow>(`${base}/${batchId}/status`, { method: "PATCH", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: productionKeys.all }),
  });
}

export function useRecordQcInspection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ batchId, body }: { batchId: string; body: QcInspectionCreateInput }) =>
      api<{
        inspection: QcInspectionRow;
        batch: PrintBatchRow;
        reprintWorkOrderId: string | null;
        reprintBatchId: string | null;
      }>(`/admin/print-batches/${batchId}/qc`, { method: "POST", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: productionKeys.all }),
  });
}

export function useCreateDispatch(mode: "admin" | "vendor") {
  const qc = useQueryClient();
  const base = mode === "admin" ? "/admin/print-batches" : "/vendors/me/production/batches";
  return useMutation({
    mutationFn: ({ batchId, body }: { batchId: string; body: DispatchCreateInput }) =>
      api<{ dispatch: DispatchManifestRow; batch: PrintBatchRow }>(`${base}/${batchId}/dispatches`, {
        method: "POST",
        body,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: productionKeys.all }),
  });
}

export function useConfirmDelivery(mode: "admin" | "vendor") {
  const qc = useQueryClient();
  const base = mode === "admin" ? "/admin/dispatches" : "/vendors/me/production/dispatches";
  return useMutation({
    mutationFn: ({ dispatchId, body }: { dispatchId: string; body: DispatchDeliverInput }) =>
      api<{ dispatch: DispatchManifestRow; batch: PrintBatchRow | null }>(`${base}/${dispatchId}/deliver`, {
        method: "POST",
        body,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: productionKeys.all }),
  });
}
