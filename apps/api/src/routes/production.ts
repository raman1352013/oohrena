import { Router } from "express";
import { z } from "zod";
import {
  DISPATCH_STATUSES,
  PRINT_BATCH_STATUSES,
  WORK_ORDER_STATUSES,
  WORK_ORDER_TYPES,
  dispatchCreateInput,
  dispatchDeliverInput,
  printBatchCreateInput,
  printBatchStatusInput,
  qcInspectionCreateInput,
  typedWorkOrderCreateInput,
} from "@oohrena/shared";
import { requirePermission, requireVendorRole } from "../middleware/auth.js";
import { currentVendor } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import {
  confirmDispatchDelivery,
  createDispatchManifest,
  createPrintBatch,
  createTypedWorkOrder,
  getWorkOrderChain,
  listAdminWorkOrders,
  listDispatchManifests,
  listPrintBatches,
  listQcInspections,
  recordQcInspection,
  updatePrintBatchStatus,
} from "../services/production.js";

/** Admin Operations Control Tower routes for 10-type work orders, printing, QC, and dispatch. */
export function adminProductionRoutes() {
  const r = Router();

  r.get("/work-orders", requirePermission("workorders.read"), async (req, res) => {
    const q = parseQuery(
      z.object({
        bookingId: z.string().trim().optional(),
        vendorId: z.string().trim().optional(),
        workOrderType: z.enum(WORK_ORDER_TYPES).optional(),
        status: z.enum(WORK_ORDER_STATUSES).optional(),
      }),
      req,
    );
    res.json({ data: await listAdminWorkOrders(q) });
  });

  r.post(
    "/work-orders",
    requirePermission("workorders.create"),
    validateBody(typedWorkOrderCreateInput),
    async (req, res) => {
      const out = await createTypedWorkOrder(req, req.body);
      res.status(201).json({ data: out });
    },
  );

  r.get("/work-orders/:id/chain", requirePermission("workorders.read"), async (req, res) => {
    res.json({ data: await getWorkOrderChain(String(req.params.id)) });
  });

  r.get("/print-batches", requirePermission("workorders.read"), async (req, res) => {
    const q = parseQuery(
      z.object({
        bookingId: z.string().trim().optional(),
        workOrderId: z.string().trim().optional(),
        vendorId: z.string().trim().optional(),
        status: z.enum(PRINT_BATCH_STATUSES).optional(),
      }),
      req,
    );
    res.json({ data: await listPrintBatches(q) });
  });

  r.post(
    "/print-batches",
    requirePermission("printing.manage"),
    validateBody(printBatchCreateInput),
    async (req, res) => {
      const out = await createPrintBatch(req, req.body);
      res.status(201).json({ data: out });
    },
  );

  r.patch(
    "/print-batches/:id/status",
    requirePermission("printing.manage"),
    validateBody(printBatchStatusInput),
    async (req, res) => {
      const out = await updatePrintBatchStatus(req, String(req.params.id), req.body);
      res.json({ data: out });
    },
  );

  r.get("/print-batches/:id/qc", requirePermission("workorders.read"), async (req, res) => {
    res.json({ data: await listQcInspections(String(req.params.id)) });
  });

  r.post(
    "/print-batches/:id/qc",
    requirePermission("qc.decide"),
    validateBody(qcInspectionCreateInput),
    async (req, res) => {
      const out = await recordQcInspection(req, String(req.params.id), req.body);
      res.status(201).json({ data: out });
    },
  );

  r.get("/dispatches", requirePermission("workorders.read"), async (req, res) => {
    const q = parseQuery(
      z.object({
        bookingId: z.string().trim().optional(),
        printBatchId: z.string().trim().optional(),
        status: z.enum(DISPATCH_STATUSES).optional(),
      }),
      req,
    );
    res.json({ data: await listDispatchManifests(q) });
  });

  r.post(
    "/print-batches/:id/dispatches",
    requirePermission("dispatch.manage"),
    validateBody(dispatchCreateInput),
    async (req, res) => {
      const out = await createDispatchManifest(req, String(req.params.id), req.body);
      res.status(201).json({ data: out });
    },
  );

  r.post(
    "/dispatches/:id/deliver",
    requirePermission("dispatch.manage"),
    validateBody(dispatchDeliverInput),
    async (req, res) => {
      const out = await confirmDispatchDelivery(req, String(req.params.id), req.body);
      res.json({ data: out });
    },
  );

  return r;
}

/** Partner-scoped routes mounted inside routes/vendors.ts at /me/production (BEFORE /me 404 catch-all). */
export function vendorProductionRoutes() {
  const r = Router();

  r.get("/batches", requireVendorRole("owner", "manager", "field"), async (req, res) => {
    const v = await currentVendor(req);
    const q = parseQuery(z.object({ status: z.enum(PRINT_BATCH_STATUSES).optional() }), req);
    res.json({ data: await listPrintBatches({ vendorId: v._id, status: q.status }) });
  });

  r.patch(
    "/batches/:id/status",
    requireVendorRole("owner", "manager"),
    validateBody(printBatchStatusInput),
    async (req, res) => {
      const v = await currentVendor(req);
      const out = await updatePrintBatchStatus(req, String(req.params.id), req.body, v._id);
      res.json({ data: out });
    },
  );

  r.get("/dispatches", requireVendorRole("owner", "manager", "field"), async (req, res) => {
    const v = await currentVendor(req);
    const q = parseQuery(z.object({ status: z.enum(DISPATCH_STATUSES).optional() }), req);
    res.json({ data: await listDispatchManifests({ vendorId: v._id, status: q.status }) });
  });

  r.post(
    "/batches/:id/dispatches",
    requireVendorRole("owner", "manager"),
    validateBody(dispatchCreateInput),
    async (req, res) => {
      const v = await currentVendor(req);
      const out = await createDispatchManifest(req, String(req.params.id), req.body, v._id);
      res.status(201).json({ data: out });
    },
  );

  r.post(
    "/dispatches/:id/deliver",
    requireVendorRole("owner", "manager", "field"),
    validateBody(dispatchDeliverInput),
    async (req, res) => {
      const v = await currentVendor(req);
      const out = await confirmDispatchDelivery(req, String(req.params.id), req.body, v._id);
      res.json({ data: out });
    },
  );

  return r;
}
