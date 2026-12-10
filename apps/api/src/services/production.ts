import type { Request } from "express";
import {
  PRINT_BATCH_TRANSITIONS,
  computePrintBatchMetrics,
  fromDay,
  toDay,
  type DispatchCreateInput,
  type DispatchDeliverInput,
  type PrintBatchCreateInput,
  type PrintBatchStatus,
  type PrintBatchStatusInput,
  type QcInspectionCreateInput,
  type TypedWorkOrderCreateInput,
  type WorkOrderType,
} from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { nextId } from "../lib/ids.js";
import { withTransaction } from "../lib/tx.js";
import { Booking, WorkOrder } from "../models/booking.js";
import { Campaign } from "../models/execution.js";
import { User, Vendor } from "../models/foundation.js";
import {
  DispatchManifest,
  PrintBatch,
  QcInspection,
  type DispatchManifestDoc,
  type PrintBatchDoc,
  type QcInspectionDoc,
} from "../models/production.js";
import { notify } from "./notifications.js";

export type WorkOrderSummaryDoc = {
  _id: string;
  bookingId: string;
  vendorId: string;
  workOrderType?: WorkOrderType | string;
  parentWorkOrderId?: string | null;
  reprintOfBatchId?: string | null;
  sequenceNo?: number;
  dueDate?: Date | null;
  campaignId?: string | null;
  assignedUserId?: string | null;
  status: string;
  instructions: string;
  creativeNote?: string | null;
  issuedAt: Date;
  issuedBy: string;
  acknowledgedAt?: Date | null;
  items: { inventoryId: string; title: string; city: string; from: Date; to: Date; qty: number }[];
};

export function typedWorkOrderView(w: WorkOrderSummaryDoc, vendorName?: string | null) {
  return {
    workOrderId: w._id,
    bookingId: w.bookingId,
    campaignId: w.campaignId ?? null,
    vendorId: w.vendorId,
    vendorName: vendorName ?? null,
    workOrderType: (w.workOrderType ?? "installation") as WorkOrderType,
    parentWorkOrderId: w.parentWorkOrderId ?? null,
    reprintOfBatchId: w.reprintOfBatchId ?? null,
    sequenceNo: w.sequenceNo ?? 1,
    dueDate: w.dueDate ? fromDay(w.dueDate.getTime()) : null,
    status: w.status,
    instructions: w.instructions,
    creativeNote: w.creativeNote ?? null,
    assignedUserId: w.assignedUserId ?? null,
    issuedAt: w.issuedAt,
    issuedBy: w.issuedBy,
    acknowledgedAt: w.acknowledgedAt ?? null,
    items: (w.items ?? []).map((i) => ({
      inventoryId: i.inventoryId,
      title: i.title,
      city: i.city,
      from: fromDay(i.from.getTime()),
      to: fromDay(i.to.getTime()),
      qty: i.qty,
    })),
  };
}

export function printBatchView(b: PrintBatchDoc, vendorName?: string | null) {
  const metrics = computePrintBatchMetrics(b);
  return {
    printBatchId: b._id,
    workOrderId: b.workOrderId,
    bookingId: b.bookingId,
    campaignId: b.campaignId ?? null,
    vendorId: b.vendorId,
    vendorName: vendorName ?? null,
    inventoryIds: b.inventoryIds,
    material: b.material,
    finish: b.finish,
    dimensions: b.dimensions,
    reprintOfBatchId: b.reprintOfBatchId ?? null,
    status: b.status,
    specNotes: b.specNotes ?? null,
    artworkFileIds: b.artworkFileIds,
    createdBy: b.createdBy,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    ...metrics,
  };
}

export function qcInspectionView(q: QcInspectionDoc) {
  return {
    qcInspectionId: q._id,
    printBatchId: q.printBatchId,
    workOrderId: q.workOrderId,
    bookingId: q.bookingId,
    vendorId: q.vendorId,
    inspectorUserId: q.inspectorUserId,
    inspectedQty: q.inspectedQty,
    passedQty: q.passedQty,
    rejectedQty: q.rejectedQty,
    verdict: q.verdict,
    checklist: q.checklist,
    defectNotes: q.defectNotes ?? null,
    photoFileIds: q.photoFileIds,
    reprintWorkOrderId: q.reprintWorkOrderId ?? null,
    reprintBatchId: q.reprintBatchId ?? null,
    createdAt: q.createdAt,
  };
}

export function dispatchManifestView(
  d: DispatchManifestDoc,
  names?: { fromVendorName?: string | null; toVendorName?: string | null },
) {
  return {
    dispatchId: d._id,
    printBatchId: d.printBatchId,
    workOrderId: d.workOrderId,
    bookingId: d.bookingId,
    fromVendorId: d.fromVendorId,
    fromVendorName: names?.fromVendorName ?? null,
    toVendorId: d.toVendorId,
    toVendorName: names?.toVendorName ?? null,
    inventoryIds: d.inventoryIds,
    dispatchedQty: d.dispatchedQty,
    receivedQty: d.receivedQty,
    transporterName: d.transporterName,
    vehicleNo: d.vehicleNo ?? null,
    driverName: d.driverName ?? null,
    driverMobile: d.driverMobile ?? null,
    trackingNo: d.trackingNo ?? null,
    note: d.note ?? null,
    status: d.status,
    dispatchedAt: d.dispatchedAt,
    dispatchedBy: d.dispatchedBy,
    deliveredAt: d.deliveredAt ?? null,
    deliveredBy: d.deliveredBy ?? null,
    deliveryNote: d.deliveryNote ?? null,
  };
}

async function vendorNameMap(vendorIds: string[]) {
  const unique = [...new Set(vendorIds.filter(Boolean))];
  if (!unique.length) return new Map<string, string>();
  const rows = await Vendor.find({ _id: { $in: unique } }).select("_id legalName").lean();
  return new Map(rows.map((v) => [v._id, v.legalName]));
}

async function notifyVendor(vendorId: string, event: string, payload: Record<string, unknown>) {
  const users = await User.find({ orgId: vendorId, status: "active" }).select("_id email mobile").lean();
  if (!users.length) return;
  await notify(
    event as never,
    users.map((u) => ({ userId: u._id, email: u.email, mobile: u.mobile })),
    payload,
  );
}

/** Issue any of the 10 Blueprint work order types linked to a booking and optional parent work order. */
export async function createTypedWorkOrder(req: Request, input: TypedWorkOrderCreateInput) {
  const booking = await Booking.findById(input.bookingId).lean();
  if (!booking) throw notFound("Booking not found");
  if (booking.status === "cancelled") {
    throw new AppError(409, "CONFLICT", "Cannot issue a work order on a cancelled booking");
  }

  const vendor = await Vendor.findById(input.vendorId).lean();
  if (!vendor) throw notFound("Partner not found");
  if (vendor.kycStatus !== "approved") {
    throw new AppError(409, "CONFLICT", "Partner KYC must be approved before issuing a work order");
  }

  if (input.parentWorkOrderId) {
    const parent = await WorkOrder.findById(input.parentWorkOrderId).lean();
    if (!parent || parent.bookingId !== booking._id) {
      throw badRequest("Parent work order must belong to the same booking", {
        fieldErrors: { parentWorkOrderId: ["Parent work order not found on this booking"] },
      });
    }
  }

  let items: unknown[] = [...booking.items];
  if (input.inventoryIds?.length) {
    const allowed = new Set(input.inventoryIds);
    items = booking.items.filter((i) => allowed.has(i.inventoryId));
    if (!items.length) {
      throw badRequest("Selected media items are not part of this booking");
    }
  } else {
    const vendorItems = booking.items.filter((i) => i.vendorId === vendor._id);
    if (vendorItems.length) items = vendorItems;
  }

  const created = await withTransaction(async (session) => {
    const existingCampaign = await Campaign.findOne({ bookingId: booking._id })
      .session(session)
      .select("_id")
      .lean();
    let campaignId = existingCampaign?._id ?? null;
    if (!campaignId) {
      campaignId = await nextId("CMP", session);
      await Campaign.create(
        [{ _id: campaignId, bookingId: booking._id, clientId: booking.clientId ?? null, start: booking.start, end: booking.end }],
        { session },
      );
    }

    const existingCount = await WorkOrder.countDocuments({ bookingId: booking._id }).session(session);
    const woId = await nextId("WO", session);
    const [wo] = await WorkOrder.create(
      [
        {
          _id: woId,
          bookingId: booking._id,
          campaignId,
          vendorId: vendor._id,
          workOrderType: input.workOrderType,
          parentWorkOrderId: input.parentWorkOrderId ?? null,
          sequenceNo: input.sequenceNo ?? existingCount + 1,
          dueDate: input.dueDate ? new Date(toDay(input.dueDate)) : null,
          items,
          instructions: input.instructions,
          creativeNote: input.creativeNote ?? null,
          issuedBy: req.user!.userId,
        },
      ],
      { session },
    );

    await audit(
      req,
      {
        action: "workorder.typed.issue",
        entity: "work_order",
        entityId: woId,
        after: {
          bookingId: booking._id,
          vendorId: vendor._id,
          workOrderType: input.workOrderType,
          parentWorkOrderId: input.parentWorkOrderId ?? null,
        },
      },
      session,
    );

    return wo!.toObject() as unknown as WorkOrderSummaryDoc;
  });

  await notifyVendor(vendor._id, "workorder.issued", {
    workOrderId: created._id,
    bookingId: created.bookingId,
    instructions: created.instructions,
    workOrderType: created.workOrderType,
  });

  return typedWorkOrderView(created, vendor.legalName);
}

/** List typed work orders for Admin Operations Control Tower. */
export async function listAdminWorkOrders(filter: {
  bookingId?: string | undefined;
  vendorId?: string | undefined;
  workOrderType?: string | undefined;
  status?: string | undefined;
}) {
  const q: Record<string, unknown> = {};
  if (filter.bookingId) q.bookingId = filter.bookingId;
  if (filter.vendorId) q.vendorId = filter.vendorId;
  if (filter.workOrderType) q.workOrderType = filter.workOrderType;
  if (filter.status) q.status = filter.status;
  const rows = await WorkOrder.find(q).sort({ issuedAt: -1 }).limit(200).lean<WorkOrderSummaryDoc[]>();
  const names = await vendorNameMap(rows.map((r) => r.vendorId));
  return rows.map((w) => typedWorkOrderView(w, names.get(w.vendorId) ?? null));
}

/** Full linked lineage + print/QC/dispatch pipeline for a Work Order. */
export async function getWorkOrderChain(woId: string) {
  const current = await WorkOrder.findById(woId).lean<WorkOrderSummaryDoc>();
  if (!current) throw notFound("Work order not found");

  const [bookingWos, batches, inspections, dispatches] = await Promise.all([
    WorkOrder.find({ bookingId: current.bookingId }).sort({ sequenceNo: 1, issuedAt: 1 }).lean<WorkOrderSummaryDoc[]>(),
    PrintBatch.find({ bookingId: current.bookingId }).sort({ createdAt: -1 }).lean<PrintBatchDoc[]>(),
    QcInspection.find({ bookingId: current.bookingId }).sort({ createdAt: -1 }).lean<QcInspectionDoc[]>(),
    DispatchManifest.find({ bookingId: current.bookingId }).sort({ dispatchedAt: -1 }).lean<DispatchManifestDoc[]>(),
  ]);

  const names = await vendorNameMap([
    ...bookingWos.map((w) => w.vendorId),
    ...batches.map((b) => b.vendorId),
    ...dispatches.flatMap((d) => [d.fromVendorId, d.toVendorId]),
  ]);

  return {
    workOrder: typedWorkOrderView(current, names.get(current.vendorId) ?? null),
    bookingWorkOrders: bookingWos.map((w) => typedWorkOrderView(w, names.get(w.vendorId) ?? null)),
    printBatches: batches.map((b) => printBatchView(b, names.get(b.vendorId) ?? null)),
    qcInspections: inspections.map(qcInspectionView),
    dispatches: dispatches.map((d) =>
      dispatchManifestView(d, {
        fromVendorName: names.get(d.fromVendorId) ?? null,
        toVendorName: names.get(d.toVendorId) ?? null,
      }),
    ),
  };
}

/** Create a Print Batch against a printing Work Order. */
export async function createPrintBatch(req: Request, input: PrintBatchCreateInput) {
  const wo = await WorkOrder.findById(input.workOrderId).lean<WorkOrderSummaryDoc>();
  if (!wo) throw notFound("Work order not found");
  const woType = wo.workOrderType ?? "installation";
  if (woType !== "printing") {
    throw new AppError(409, "CONFLICT", "Print batches can only be created for printing work orders");
  }
  if (wo.status === "cancelled") {
    throw new AppError(409, "CONFLICT", "Cannot create a print batch for a cancelled work order");
  }

  const inventoryIds = input.inventoryIds.length ? input.inventoryIds : wo.items.map((i) => i.inventoryId);
  const id = await nextId("PRB");
  const batch = await PrintBatch.create({
    _id: id,
    workOrderId: wo._id,
    bookingId: wo.bookingId,
    campaignId: wo.campaignId ?? null,
    vendorId: wo.vendorId,
    inventoryIds,
    material: input.material,
    finish: input.finish,
    dimensions: input.dimensions,
    orderedQty: input.orderedQty,
    specNotes: input.specNotes ?? null,
    artworkFileIds: input.artworkFileIds,
    createdBy: req.user!.userId,
  });

  await audit(req, {
    action: "print_batch.create",
    entity: "print_batch",
    entityId: id,
    after: {
      workOrderId: wo._id,
      bookingId: wo.bookingId,
      vendorId: wo.vendorId,
      material: input.material,
      orderedQty: input.orderedQty,
    },
  });

  const names = await vendorNameMap([wo.vendorId]);
  return printBatchView(batch.toObject() as PrintBatchDoc, names.get(wo.vendorId) ?? null);
}

/** List Print Batches (optionally scoped to a vendor for Partner Portal). */
export async function listPrintBatches(filter: {
  bookingId?: string | undefined;
  workOrderId?: string | undefined;
  vendorId?: string | undefined;
  status?: string | undefined;
}) {
  const q: Record<string, unknown> = {};
  if (filter.bookingId) q.bookingId = filter.bookingId;
  if (filter.workOrderId) q.workOrderId = filter.workOrderId;
  if (filter.vendorId) q.vendorId = filter.vendorId;
  if (filter.status) q.status = filter.status;
  const rows = await PrintBatch.find(q).sort({ createdAt: -1 }).limit(200).lean<PrintBatchDoc[]>();
  const names = await vendorNameMap(rows.map((r) => r.vendorId));
  return rows.map((b) => printBatchView(b, names.get(b.vendorId) ?? null));
}

/** Advance Print Batch production status (`spec_ready → printing → printed → qc_pending` or `cancelled`). */
export async function updatePrintBatchStatus(
  req: Request,
  batchId: string,
  input: PrintBatchStatusInput,
  scopeVendorId?: string,
) {
  const batch = await PrintBatch.findById(batchId).lean<PrintBatchDoc>();
  if (!batch || (scopeVendorId && batch.vendorId !== scopeVendorId)) {
    throw notFound("Print batch not found");
  }

  const from = batch.status as PrintBatchStatus;
  if (!PRINT_BATCH_TRANSITIONS[from].includes(input.status)) {
    throw new AppError(409, "INVALID_TRANSITION", `Print batch cannot move from ${from} to ${input.status}`);
  }

  let nextPrintedQty = batch.printedQty;
  if (input.printedQty !== undefined) {
    if (input.printedQty > batch.orderedQty) {
      throw badRequest(`Printed quantity cannot exceed ordered quantity (${batch.orderedQty})`);
    }
    nextPrintedQty = input.printedQty;
  } else if ((input.status === "printed" || input.status === "qc_pending") && nextPrintedQty === 0) {
    nextPrintedQty = batch.orderedQty;
  }

  if ((input.status === "printed" || input.status === "qc_pending") && nextPrintedQty <= 0) {
    throw badRequest("Enter the printed quantity (at least 1)");
  }

  const updated = await PrintBatch.findOneAndUpdate(
    { _id: batchId, status: from as never },
    { $set: { status: input.status as never, printedQty: nextPrintedQty } },
    { returnDocument: "after" },
  ).lean<PrintBatchDoc>();

  if (!updated) throw new AppError(409, "CONFLICT", "Print batch status changed meanwhile; refresh and retry");

  await audit(req, {
    action: "print_batch.status",
    entity: "print_batch",
    entityId: batchId,
    before: { status: from, printedQty: batch.printedQty },
    after: { status: updated.status, printedQty: updated.printedQty },
    reason: input.note ?? null,
  });

  const names = await vendorNameMap([updated.vendorId]);
  return printBatchView(updated, names.get(updated.vendorId) ?? null);
}

/**
 * Record QC inspection for a Print Batch.
 * On partial or full rejection (`rejectedQty > 0` with `autoReprint: true`), automatically spawns
 * a linked Reprint `printing` Work Order + Reprint `PrintBatch` for the rejected quantity inside the same transaction.
 */
export async function recordQcInspection(req: Request, batchId: string, input: QcInspectionCreateInput) {
  const result = await withTransaction(async (session) => {
    const batch = await PrintBatch.findById(batchId).session(session).lean<PrintBatchDoc>();
    if (!batch) throw notFound("Print batch not found");

    if (!["printed", "qc_pending", "qc_partial"].includes(batch.status)) {
      throw new AppError(
        409,
        "INVALID_TRANSITION",
        `QC inspection requires batch to be printed or pending QC (currently ${batch.status})`,
      );
    }

    const inspectedNow = input.passedQty + input.rejectedQty;
    const alreadyInspected = batch.qcPassedQty + batch.qcRejectedQty;
    if (alreadyInspected + inspectedNow > batch.printedQty) {
      const remaining = Math.max(0, batch.printedQty - alreadyInspected);
      throw new AppError(
        409,
        "CONFLICT",
        `Cannot inspect ${inspectedNow} unit(s); only ${remaining} uninspected printed unit(s) remain`,
      );
    }

    const verdict =
      input.rejectedQty === 0 ? "passed" : input.passedQty === 0 ? "rejected" : "partial_reject";
    const totalPassed = batch.qcPassedQty + input.passedQty;
    const totalRejected = batch.qcRejectedQty + input.rejectedQty;
    const nextStatus: PrintBatchStatus =
      totalRejected === 0 ? "qc_passed" : totalPassed > 0 ? "qc_partial" : "qc_rejected";

    let reprintWorkOrderId: string | null = null;
    let reprintBatchId: string | null = null;

    if (input.rejectedQty > 0 && input.autoReprint) {
      const origWo = await WorkOrder.findById(batch.workOrderId).session(session).lean<WorkOrderSummaryDoc>();
      const existingWoCount = await WorkOrder.countDocuments({ bookingId: batch.bookingId }).session(session);
      reprintWorkOrderId = await nextId("WO", session);
      await WorkOrder.create(
        [
          {
            _id: reprintWorkOrderId,
            bookingId: batch.bookingId,
            campaignId: batch.campaignId ?? null,
            vendorId: batch.vendorId,
            workOrderType: "printing",
            parentWorkOrderId: batch.workOrderId,
            reprintOfBatchId: batch._id,
            sequenceNo: existingWoCount + 1,
            items: origWo?.items ?? [],
            instructions: `Auto-reprint for ${input.rejectedQty} QC-rejected unit(s) from ${batch._id}. Defect: ${input.defectNotes ?? "See QC report"}`,
            creativeNote: origWo?.creativeNote ?? null,
            issuedBy: req.user!.userId,
          },
        ],
        { session },
      );

      reprintBatchId = await nextId("PRB", session);
      await PrintBatch.create(
        [
          {
            _id: reprintBatchId,
            workOrderId: reprintWorkOrderId,
            bookingId: batch.bookingId,
            campaignId: batch.campaignId ?? null,
            vendorId: batch.vendorId,
            inventoryIds: batch.inventoryIds,
            material: batch.material,
            finish: batch.finish,
            dimensions: batch.dimensions,
            orderedQty: input.rejectedQty,
            reprintOfBatchId: batch._id,
            status: "spec_ready",
            specNotes: `Reprint of ${batch._id} (${input.rejectedQty} unit(s)): ${input.defectNotes ?? ""}`.trim(),
            artworkFileIds: batch.artworkFileIds,
            createdBy: req.user!.userId,
          },
        ],
        { session },
      );

      await audit(
        req,
        {
          action: "workorder.reprint.auto",
          entity: "work_order",
          entityId: reprintWorkOrderId,
          after: {
            parentWorkOrderId: batch.workOrderId,
            reprintOfBatchId: batch._id,
            reprintBatchId,
            rejectedQty: input.rejectedQty,
          },
          reason: input.defectNotes ?? null,
        },
        session,
      );
    }

    const qcId = await nextId("QCI", session);
    const [qc] = await QcInspection.create(
      [
        {
          _id: qcId,
          printBatchId: batch._id,
          workOrderId: batch.workOrderId,
          bookingId: batch.bookingId,
          vendorId: batch.vendorId,
          inspectorUserId: req.user!.userId,
          inspectedQty: inspectedNow,
          passedQty: input.passedQty,
          rejectedQty: input.rejectedQty,
          verdict,
          checklist: input.checklist,
          defectNotes: input.defectNotes ?? null,
          photoFileIds: input.photoFileIds,
          reprintWorkOrderId,
          reprintBatchId,
        },
      ],
      { session },
    );

    const updatedBatch = await PrintBatch.findByIdAndUpdate(
      batch._id,
      { $set: { qcPassedQty: totalPassed, qcRejectedQty: totalRejected, status: nextStatus as never } },
      { returnDocument: "after", session },
    ).lean<PrintBatchDoc>();

    await audit(
      req,
      {
        action: "qc.inspect",
        entity: "qc_inspection",
        entityId: qcId,
        before: { status: batch.status, qcPassedQty: batch.qcPassedQty, qcRejectedQty: batch.qcRejectedQty },
        after: {
          printBatchId: batch._id,
          verdict,
          passedQty: input.passedQty,
          rejectedQty: input.rejectedQty,
          reprintWorkOrderId,
          reprintBatchId,
        },
        reason: input.defectNotes ?? null,
      },
      session,
    );

    return {
      inspection: qc!.toObject() as QcInspectionDoc,
      batch: updatedBatch!,
      reprintWorkOrderId,
      reprintBatchId,
    };
  });

  if (result.reprintWorkOrderId) {
    await notifyVendor(result.batch.vendorId, "workorder.issued", {
      workOrderId: result.reprintWorkOrderId,
      bookingId: result.batch.bookingId,
      instructions: `Auto-reprint for ${input.rejectedQty} QC-rejected unit(s) from ${result.batch._id}`,
      reprintOfBatchId: result.batch._id,
      rejectedQty: input.rejectedQty,
    });
  }

  const names = await vendorNameMap([result.batch.vendorId]);
  return {
    inspection: qcInspectionView(result.inspection),
    batch: printBatchView(result.batch, names.get(result.batch.vendorId) ?? null),
    reprintWorkOrderId: result.reprintWorkOrderId,
    reprintBatchId: result.reprintBatchId,
  };
}

/** List QC inspections for a Print Batch. */
export async function listQcInspections(printBatchId: string) {
  const rows = await QcInspection.find({ printBatchId }).sort({ createdAt: -1 }).lean<QcInspectionDoc[]>();
  return rows.map(qcInspectionView);
}

/**
 * Create a Dispatch Manifest strictly for QC-passed units.
 * HARD SERVER-SIDE GUARD: blocks dispatching uninspected or QC-rejected prints (`409`).
 */
export async function createDispatchManifest(
  req: Request,
  batchId: string,
  input: DispatchCreateInput,
  scopeVendorId?: string,
) {
  const toVendor = await Vendor.findById(input.toVendorId).lean();
  if (!toVendor) throw notFound("Receiving partner not found");
  if (toVendor.kycStatus !== "approved") {
    throw new AppError(409, "CONFLICT", "Receiving installation partner KYC must be approved");
  }

  const result = await withTransaction(async (session) => {
    const batch = await PrintBatch.findById(batchId).session(session).lean<PrintBatchDoc>();
    if (!batch || (scopeVendorId && batch.vendorId !== scopeVendorId)) {
      throw notFound("Print batch not found");
    }

    if (batch.status === "cancelled") {
      throw new AppError(409, "CONFLICT", "Cannot dispatch a cancelled print batch");
    }
    if (batch.qcPassedQty <= 0) {
      throw new AppError(
        409,
        "QC_REQUIRED",
        "Prints cannot be dispatched until QC inspection passes at least 1 unit",
      );
    }

    const available = batch.qcPassedQty - batch.dispatchedQty;
    if (input.dispatchedQty > available) {
      throw new AppError(
        409,
        "DISPATCH_EXCEEDS_QC_PASSED",
        `Only ${available} QC-passed unit(s) are available to dispatch (QC passed: ${batch.qcPassedQty}, already dispatched: ${batch.dispatchedQty})`,
      );
    }

    const dispatchId = await nextId("DSP", session);
    const [dispatch] = await DispatchManifest.create(
      [
        {
          _id: dispatchId,
          printBatchId: batch._id,
          workOrderId: batch.workOrderId,
          bookingId: batch.bookingId,
          fromVendorId: batch.vendorId,
          toVendorId: toVendor._id,
          inventoryIds: input.inventoryIds?.length ? input.inventoryIds : batch.inventoryIds,
          dispatchedQty: input.dispatchedQty,
          transporterName: input.transporterName,
          vehicleNo: input.vehicleNo ?? null,
          driverName: input.driverName ?? null,
          driverMobile: input.driverMobile ?? null,
          trackingNo: input.trackingNo ?? null,
          note: input.note ?? null,
          status: "in_transit",
          dispatchedBy: req.user!.userId,
        },
      ],
      { session },
    );

    const newDispatchedQty = batch.dispatchedQty + input.dispatchedQty;
    const updatedBatch = await PrintBatch.findByIdAndUpdate(
      batch._id,
      { $set: { dispatchedQty: newDispatchedQty, status: "dispatched" as never } },
      { returnDocument: "after", session },
    ).lean<PrintBatchDoc>();

    await audit(
      req,
      {
        action: "dispatch.create",
        entity: "dispatch_manifest",
        entityId: dispatchId,
        after: {
          printBatchId: batch._id,
          bookingId: batch.bookingId,
          fromVendorId: batch.vendorId,
          toVendorId: toVendor._id,
          dispatchedQty: input.dispatchedQty,
          transporterName: input.transporterName,
        },
      },
      session,
    );

    return {
      dispatch: dispatch!.toObject() as DispatchManifestDoc,
      batch: updatedBatch!,
    };
  });

  const names = await vendorNameMap([result.dispatch.fromVendorId, result.dispatch.toVendorId]);
  return {
    dispatch: dispatchManifestView(result.dispatch, {
      fromVendorName: names.get(result.dispatch.fromVendorId) ?? null,
      toVendorName: names.get(result.dispatch.toVendorId) ?? null,
    }),
    batch: printBatchView(result.batch, names.get(result.batch.vendorId) ?? null),
  };
}

/** List Dispatch Manifests (admin all or vendor incoming/outgoing). */
export async function listDispatchManifests(filter: {
  bookingId?: string | undefined;
  printBatchId?: string | undefined;
  status?: string | undefined;
  vendorId?: string | undefined;
}) {
  const q: Record<string, unknown> = {};
  if (filter.bookingId) q.bookingId = filter.bookingId;
  if (filter.printBatchId) q.printBatchId = filter.printBatchId;
  if (filter.status) q.status = filter.status;
  if (filter.vendorId) {
    q.$or = [{ fromVendorId: filter.vendorId }, { toVendorId: filter.vendorId }];
  }
  const rows = await DispatchManifest.find(q).sort({ dispatchedAt: -1 }).limit(200).lean<DispatchManifestDoc[]>();
  const names = await vendorNameMap(rows.flatMap((d) => [d.fromVendorId, d.toVendorId]));
  return rows.map((d) =>
    dispatchManifestView(d, {
      fromVendorName: names.get(d.fromVendorId) ?? null,
      toVendorName: names.get(d.toVendorId) ?? null,
    }),
  );
}

/**
 * Confirm delivery of a Dispatch Manifest.
 * Object-level security: on partner routes, ONLY the receiving partner (`toVendorId`) may confirm delivery (others get `404`).
 */
export async function confirmDispatchDelivery(
  req: Request,
  dispatchId: string,
  input: DispatchDeliverInput,
  scopeVendorId?: string,
) {
  const result = await withTransaction(async (session) => {
    const dispatch = await DispatchManifest.findById(dispatchId).session(session).lean<DispatchManifestDoc>();
    if (!dispatch || (scopeVendorId && dispatch.toVendorId !== scopeVendorId)) {
      throw notFound("Dispatch manifest not found");
    }

    if (dispatch.status === "delivered") {
      throw new AppError(409, "CONFLICT", "Delivery is already confirmed for this dispatch");
    }
    if (dispatch.status === "cancelled") {
      throw new AppError(409, "CONFLICT", "Cannot confirm delivery of a cancelled dispatch");
    }
    if (input.receivedQty > dispatch.dispatchedQty) {
      throw badRequest(`Received quantity cannot exceed dispatched quantity (${dispatch.dispatchedQty})`);
    }

    const updatedDispatch = await DispatchManifest.findOneAndUpdate(
      { _id: dispatchId, status: { $in: ["packed", "in_transit"] } as never },
      {
        $set: {
          status: "delivered" as never,
          receivedQty: input.receivedQty,
          deliveredAt: new Date(),
          deliveredBy: req.user!.userId,
          deliveryNote: input.deliveryNote ?? null,
        },
      },
      { returnDocument: "after", session },
    ).lean<DispatchManifestDoc>();

    if (!updatedDispatch) throw new AppError(409, "CONFLICT", "Dispatch changed meanwhile; refresh and retry");

    const batch = await PrintBatch.findById(dispatch.printBatchId).session(session).lean<PrintBatchDoc>();
    let updatedBatch = batch;
    if (batch) {
      const nextDelivered = batch.deliveredQty + input.receivedQty;
      const nextStatus: PrintBatchStatus =
        nextDelivered >= batch.qcPassedQty && batch.dispatchedQty >= batch.qcPassedQty
          ? "delivered"
          : (batch.status as PrintBatchStatus);
      updatedBatch = await PrintBatch.findByIdAndUpdate(
        batch._id,
        { $set: { deliveredQty: nextDelivered, status: nextStatus as never } },
        { returnDocument: "after", session },
      ).lean<PrintBatchDoc>();
    }

    await audit(
      req,
      {
        action: "dispatch.deliver",
        entity: "dispatch_manifest",
        entityId: dispatchId,
        before: { status: dispatch.status },
        after: {
          status: "delivered",
          receivedQty: input.receivedQty,
          printBatchId: dispatch.printBatchId,
        },
        reason: input.deliveryNote ?? null,
      },
      session,
    );

    return { dispatch: updatedDispatch, batch: updatedBatch };
  });

  const names = await vendorNameMap([result.dispatch.fromVendorId, result.dispatch.toVendorId]);
  return {
    dispatch: dispatchManifestView(result.dispatch, {
      fromVendorName: names.get(result.dispatch.fromVendorId) ?? null,
      toVendorName: names.get(result.dispatch.toVendorId) ?? null,
    }),
    batch: result.batch ? printBatchView(result.batch, names.get(result.batch.vendorId) ?? null) : null,
  };
}
