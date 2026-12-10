import { z } from "zod";
import { isoDate } from "./availability";

/**
 * Blueprint Phase 2 — 10-Type Work Order Engine + Printing, QC (Partial Reject → Auto-Reprint)
 * & Dispatch/Delivery Pipeline + Expanded Campaign Brief.
 * Single source of truth shared across API validation and Web UI.
 */

export const WORK_ORDER_TYPES = [
  "media_booking",
  "design",
  "printing",
  "qc",
  "dispatch",
  "installation",
  "owner_all_clear",
  "independent_monitoring",
  "corrective_action",
  "maintenance",
] as const;
export type WorkOrderType = (typeof WORK_ORDER_TYPES)[number];

export const WORK_ORDER_TYPE_LABELS: Record<WorkOrderType, string> = {
  media_booking: "Media Booking",
  design: "Creative / Design",
  printing: "Printing",
  qc: "Quality Check (QC)",
  dispatch: "Dispatch & Logistics",
  installation: "Installation / Mounting",
  owner_all_clear: "Owner All-Clear",
  independent_monitoring: "Independent Monitoring",
  corrective_action: "Corrective Action",
  maintenance: "Maintenance",
};

export const WORK_ORDER_TYPE_SHORT: Record<WorkOrderType, string> = {
  media_booking: "Media",
  design: "Design",
  printing: "Print",
  qc: "QC",
  dispatch: "Dispatch",
  installation: "Install",
  owner_all_clear: "All-Clear",
  independent_monitoring: "Monitor",
  corrective_action: "Rework",
  maintenance: "Maint.",
};

export const PRINT_MATERIALS = [
  "flex_star",
  "flex_normal",
  "vinyl",
  "backlit_flex",
  "one_way_vision",
  "fabric",
  "acrylic",
  "other",
] as const;
export type PrintMaterial = (typeof PRINT_MATERIALS)[number];

export const PRINT_MATERIAL_LABELS: Record<PrintMaterial, string> = {
  flex_star: "Star Flex (Heavy Duty)",
  flex_normal: "Standard Flex",
  vinyl: "Self-Adhesive Vinyl",
  backlit_flex: "Backlit Flex",
  one_way_vision: "One-Way Vision",
  fabric: "Canvas / Fabric",
  acrylic: "Acrylic / Rigid Board",
  other: "Other Material",
};

export const PRINT_BATCH_STATUSES = [
  "spec_ready",
  "printing",
  "printed",
  "qc_pending",
  "qc_passed",
  "qc_partial",
  "qc_rejected",
  "dispatched",
  "delivered",
  "cancelled",
] as const;
export type PrintBatchStatus = (typeof PRINT_BATCH_STATUSES)[number];

export const PRINT_BATCH_TRANSITIONS: Record<PrintBatchStatus, readonly PrintBatchStatus[]> = {
  spec_ready: ["printing", "cancelled"],
  printing: ["printed", "cancelled"],
  printed: ["qc_pending", "cancelled"],
  qc_pending: ["qc_passed", "qc_partial", "qc_rejected"],
  qc_passed: ["dispatched"],
  qc_partial: ["dispatched"],
  qc_rejected: [],
  dispatched: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const QC_VERDICTS = ["passed", "partial_reject", "rejected"] as const;
export type QcVerdict = (typeof QC_VERDICTS)[number];

export const DISPATCH_STATUSES = ["packed", "in_transit", "delivered", "cancelled"] as const;
export type DispatchStatus = (typeof DISPATCH_STATUSES)[number];

/** Issue any of the 10 Blueprint work order types linked to a booking + optional parent WO. */
export const typedWorkOrderCreateInput = z
  .object({
    bookingId: z.string().trim().min(1, "Select a booking"),
    vendorId: z.string().trim().min(1, "Select an approved partner"),
    workOrderType: z.enum(WORK_ORDER_TYPES),
    parentWorkOrderId: z.string().trim().min(1).optional(),
    sequenceNo: z.coerce.number().int().min(1).max(100).optional(),
    dueDate: isoDate.optional(),
    instructions: z.string().trim().min(5, "Enter work order instructions (min 5 characters)").max(5000),
    creativeNote: z.string().trim().max(2000).optional(),
    inventoryIds: z.array(z.string().trim().min(1)).max(50).optional(),
  })
  .strict();
export type TypedWorkOrderCreateInput = z.infer<typeof typedWorkOrderCreateInput>;

/** Create a print batch against a printing work order. */
export const printBatchCreateInput = z
  .object({
    workOrderId: z.string().trim().min(1, "Select a printing work order"),
    inventoryIds: z.array(z.string().trim().min(1)).max(50).default([]),
    material: z.enum(PRINT_MATERIALS).default("flex_star"),
    finish: z.string().trim().max(80).default("matte"),
    dimensions: z.string().trim().min(2, "Enter print dimensions (e.g. 20ft x 10ft)").max(120),
    orderedQty: z.coerce.number().int().min(1, "Quantity must be at least 1").max(10000),
    specNotes: z.string().trim().max(2000).optional(),
    artworkFileIds: z.array(z.string().trim().min(1)).max(20).default([]),
  })
  .strict();
export type PrintBatchCreateInput = z.infer<typeof printBatchCreateInput>;

/** Advance print batch production progress (spec_ready → printing → printed → qc_pending). */
export const printBatchStatusInput = z
  .object({
    status: z.enum(["printing", "printed", "qc_pending", "cancelled"]),
    printedQty: z.coerce.number().int().min(0).max(10000).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((v) => v.status !== "cancelled" || (v.note && v.note.length >= 3), {
    path: ["note"],
    message: "Give a reason to cancel the print batch",
  });
export type PrintBatchStatusInput = z.infer<typeof printBatchStatusInput>;

/** Record QC inspection result. Partial or full rejection triggers an automatic Reprint WO + Print Batch. */
export const qcInspectionCreateInput = z
  .object({
    passedQty: z.coerce.number().int().min(0).max(10000),
    rejectedQty: z.coerce.number().int().min(0).max(10000),
    checklist: z
      .object({
        colorAccuracy: z.boolean().default(true),
        dimensionsOk: z.boolean().default(true),
        materialGradeOk: z.boolean().default(true),
        finishingOk: z.boolean().default(true),
      })
      .strict()
      .default({ colorAccuracy: true, dimensionsOk: true, materialGradeOk: true, finishingOk: true }),
    defectNotes: z.string().trim().max(2000).optional(),
    photoFileIds: z.array(z.string().trim().min(1)).max(10).default([]),
    autoReprint: z.boolean().default(true),
  })
  .strict()
  .refine((v) => v.passedQty + v.rejectedQty > 0, {
    path: ["passedQty"],
    message: "Inspected quantity (passed + rejected) must be at least 1",
  })
  .refine((v) => v.rejectedQty === 0 || (v.defectNotes && v.defectNotes.length >= 3), {
    path: ["defectNotes"],
    message: "Describe the defect reason when rejecting prints",
  });
export type QcInspectionCreateInput = z.infer<typeof qcInspectionCreateInput>;

/** Create a dispatch manifest strictly for QC-passed prints. */
export const dispatchCreateInput = z
  .object({
    toVendorId: z.string().trim().min(1, "Select the receiving installation/execution partner"),
    dispatchedQty: z.coerce.number().int().min(1, "Dispatched quantity must be at least 1").max(10000),
    inventoryIds: z.array(z.string().trim().min(1)).max(50).optional(),
    transporterName: z.string().trim().min(2, "Enter transporter or courier name").max(120),
    vehicleNo: z.string().trim().max(40).optional(),
    driverName: z.string().trim().max(100).optional(),
    driverMobile: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{10,13}$/, "Enter a valid mobile number")
      .optional(),
    trackingNo: z.string().trim().max(80).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type DispatchCreateInput = z.infer<typeof dispatchCreateInput>;

/** Confirm delivery at site / receiving execution partner. */
export const dispatchDeliverInput = z
  .object({
    receivedQty: z.coerce.number().int().min(1, "Received quantity must be at least 1").max(10000),
    deliveryNote: z.string().trim().max(1000).optional(),
  })
  .strict();
export type DispatchDeliverInput = z.infer<typeof dispatchDeliverInput>;

/** Pure DRY metrics helper shared by API views and Web UI pipeline cards. */
export interface PrintBatchMetrics {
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

export function computePrintBatchMetrics(b: {
  status: string;
  orderedQty: number;
  printedQty: number;
  qcPassedQty: number;
  qcRejectedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
}): PrintBatchMetrics {
  const inspected = b.qcPassedQty + b.qcRejectedQty;
  const availableToDispatch = Math.max(0, b.qcPassedQty - b.dispatchedQty);
  const qcPassRatePct = inspected > 0 ? Math.round((b.qcPassedQty / inspected) * 100) : null;
  let stageIndex: 0 | 1 | 2 | 3 | 4 = 0;
  if (b.status === "delivered" || (b.qcPassedQty > 0 && b.deliveredQty >= b.qcPassedQty)) stageIndex = 4;
  else if (b.status === "dispatched" || b.dispatchedQty > 0) stageIndex = 3;
  else if (b.status === "qc_passed" || b.status === "qc_partial") stageIndex = 2;
  else if (b.status === "printed" || b.status === "qc_pending" || b.status === "qc_rejected") stageIndex = 1;
  else stageIndex = 0;
  return {
    orderedQty: b.orderedQty,
    printedQty: b.printedQty,
    qcPassedQty: b.qcPassedQty,
    qcRejectedQty: b.qcRejectedQty,
    dispatchedQty: b.dispatchedQty,
    deliveredQty: b.deliveredQty,
    availableToDispatch,
    qcPassRatePct,
    stageIndex,
  };
}
