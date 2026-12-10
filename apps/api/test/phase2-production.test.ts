import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { Config } from "../src/config.js";
import { approvedVendor, bookedWorkOrder, dayPlus, liveListing, PDF } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

describe("Phase 2 — 10-Type Work Orders, Printing/QC/Auto-Reprint/Dispatch, Idempotency & Brief", () => {
  let s: { app: Express; cfg: Config };
  let admin: { token: string; userId: string };
  let printingMgr: { token: string; userId: string };
  let supportStaff: { token: string; userId: string };

  beforeAll(async () => {
    await startTestDb();
    s = testApp();
    admin = await createStaff(s.app, s.cfg, "admin");
    printingMgr = await createStaff(s.app, s.cfg, "printing_manager");
    supportStaff = await createStaff(s.app, s.cfg, "support_staff");
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it("issues multiple typed work orders on one booking, runs Print → QC Partial Reject (auto-reprint) → Guarded Dispatch → Delivery", async () => {
    const printer = await approvedVendor(s.app, admin.token);
    const installer = await approvedVendor(s.app, admin.token);
    const outsider = await approvedVendor(s.app, admin.token);

    const { bookingId, woId: installWoId } = await bookedWorkOrder(s.app, admin.token, installer);

    // 1. RBAC: support_staff cannot create typed WOs; printing_manager can
    const denied = await request(s.app)
      .post("/api/v1/admin/work-orders")
      .set(bearer(supportStaff.token))
      .send({
        bookingId,
        vendorId: printer.vendorId,
        workOrderType: "printing",
        instructions: "Print 10 star flex banners",
      });
    expect(denied.status).toBe(403);

    const printWoRes = await request(s.app)
      .post("/api/v1/admin/work-orders")
      .set(bearer(printingMgr.token))
      .send({
        bookingId,
        vendorId: printer.vendorId,
        workOrderType: "printing",
        parentWorkOrderId: installWoId,
        dueDate: dayPlus(5),
        instructions: "Print 10 star flex panels for Gwalior campaign",
      });
    expect(printWoRes.status, JSON.stringify(printWoRes.body)).toBe(201);
    const printWoId = printWoRes.body.data.workOrderId as string;
    expect(printWoRes.body.data.workOrderType).toBe("printing");
    expect(printWoRes.body.data.parentWorkOrderId).toBe(installWoId);

    // Multiple typed WOs for the SAME booking & vendor work (unique index replaced)
    const qcWoRes = await request(s.app)
      .post("/api/v1/admin/work-orders")
      .set(bearer(printingMgr.token))
      .send({
        bookingId,
        vendorId: printer.vendorId,
        workOrderType: "qc",
        parentWorkOrderId: printWoId,
        instructions: "Inspect printed flex panels before dispatch",
      });
    expect(qcWoRes.status, JSON.stringify(qcWoRes.body)).toBe(201);
    expect(qcWoRes.body.data.workOrderType).toBe("qc");

    // 2. Create Print Batch on the printing WO
    const batchRes = await request(s.app)
      .post("/api/v1/admin/print-batches")
      .set(bearer(printingMgr.token))
      .send({
        workOrderId: printWoId,
        material: "flex_star",
        finish: "matte",
        dimensions: "40ft x 20ft",
        orderedQty: 10,
      });
    expect(batchRes.status, JSON.stringify(batchRes.body)).toBe(201);
    const batchId = batchRes.body.data.printBatchId as string;
    expect(batchId).toMatch(/^PRB-\d{4}-\d{6}$/);

    // Invalid jump spec_ready → printed returns 409
    const badJump = await request(s.app)
      .patch(`/api/v1/vendors/me/production/batches/${batchId}/status`)
      .set(bearer(printer.token))
      .send({ status: "printed", printedQty: 10 });
    expect(badJump.status).toBe(409);

    // Foreign vendor gets 404 (no ID probing)
    const foreignPatch = await request(s.app)
      .patch(`/api/v1/vendors/me/production/batches/${batchId}/status`)
      .set(bearer(outsider.token))
      .send({ status: "printing" });
    expect(foreignPatch.status).toBe(404);

    // Printer progresses spec_ready → printing → printed → qc_pending
    expect(
      (
        await request(s.app)
          .patch(`/api/v1/vendors/me/production/batches/${batchId}/status`)
          .set(bearer(printer.token))
          .send({ status: "printing" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(s.app)
          .patch(`/api/v1/vendors/me/production/batches/${batchId}/status`)
          .set(bearer(printer.token))
          .send({ status: "printed", printedQty: 10 })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(s.app)
          .patch(`/api/v1/vendors/me/production/batches/${batchId}/status`)
          .set(bearer(printer.token))
          .send({ status: "qc_pending" })
      ).status,
    ).toBe(200);

    // 3. Hard Guard: Cannot dispatch BEFORE QC passes!
    const preQcDispatch = await request(s.app)
      .post(`/api/v1/vendors/me/production/batches/${batchId}/dispatches`)
      .set(bearer(printer.token))
      .send({
        toVendorId: installer.vendorId,
        dispatchedQty: 5,
        transporterName: "BlueDart Surface",
      });
    expect(preQcDispatch.status).toBe(409);
    expect(preQcDispatch.body.error.code).toBe("QC_REQUIRED");

    // 4. Record QC Partial Reject (7 passed, 3 rejected) → Auto-Reprint WO + Reprint Batch spawned!
    const qcRes = await request(s.app)
      .post(`/api/v1/admin/print-batches/${batchId}/qc`)
      .set(bearer(printingMgr.token))
      .send({
        passedQty: 7,
        rejectedQty: 3,
        defectNotes: "Ink smudge on 3 panels",
        checklist: { colorAccuracy: false, dimensionsOk: true, materialGradeOk: true, finishingOk: true },
        autoReprint: true,
      });
    expect(qcRes.status, JSON.stringify(qcRes.body)).toBe(201);
    expect(qcRes.body.data.inspection.verdict).toBe("partial_reject");
    expect(qcRes.body.data.batch.status).toBe("qc_partial");
    expect(qcRes.body.data.batch.qcPassedQty).toBe(7);
    expect(qcRes.body.data.batch.qcRejectedQty).toBe(3);
    expect(qcRes.body.data.reprintWorkOrderId).toMatch(/^WO-\d{4}-\d{6}$/);
    expect(qcRes.body.data.reprintBatchId).toMatch(/^PRB-\d{4}-\d{6}$/);

    // Verify full chain API returns original + reprint WOs and batches
    const chainRes = await request(s.app)
      .get(`/api/v1/admin/work-orders/${printWoId}/chain`)
      .set(bearer(admin.token));
    expect(chainRes.status).toBe(200);
    expect(chainRes.body.data.bookingWorkOrders.some((w: { workOrderId: string }) => w.workOrderId === qcRes.body.data.reprintWorkOrderId)).toBe(true);
    const reprintBatch = chainRes.body.data.printBatches.find((b: { printBatchId: string }) => b.printBatchId === qcRes.body.data.reprintBatchId);
    expect(reprintBatch.orderedQty).toBe(3);
    expect(reprintBatch.reprintOfBatchId).toBe(batchId);

    // 5. Hard Guard: Cannot dispatch 8 when only 7 passed QC!
    const overDispatch = await request(s.app)
      .post(`/api/v1/vendors/me/production/batches/${batchId}/dispatches`)
      .set(bearer(printer.token))
      .send({
        toVendorId: installer.vendorId,
        dispatchedQty: 8,
        transporterName: "BlueDart Surface",
      });
    expect(overDispatch.status).toBe(409);
    expect(overDispatch.body.error.code).toBe("DISPATCH_EXCEEDS_QC_PASSED");

    // Dispatching the 7 QC-passed units succeeds
    const dispatchRes = await request(s.app)
      .post(`/api/v1/vendors/me/production/batches/${batchId}/dispatches`)
      .set(bearer(printer.token))
      .send({
        toVendorId: installer.vendorId,
        dispatchedQty: 7,
        transporterName: "BlueDart Surface",
        vehicleNo: "MP07AB1234",
        trackingNo: "BD-998877",
      });
    expect(dispatchRes.status, JSON.stringify(dispatchRes.body)).toBe(201);
    const dispatchId = dispatchRes.body.data.dispatch.dispatchId as string;
    expect(dispatchId).toMatch(/^DSP-\d{4}-\d{6}$/);
    expect(dispatchRes.body.data.batch.availableToDispatch).toBe(0);

    // 6. Delivery confirmation: outsider & sender printer get 404; receiving installer confirms delivery!
    const outsiderDeliver = await request(s.app)
      .post(`/api/v1/vendors/me/production/dispatches/${dispatchId}/deliver`)
      .set(bearer(outsider.token))
      .send({ receivedQty: 7 });
    expect(outsiderDeliver.status).toBe(404);

    const senderDeliver = await request(s.app)
      .post(`/api/v1/vendors/me/production/dispatches/${dispatchId}/deliver`)
      .set(bearer(printer.token))
      .send({ receivedQty: 7 });
    expect(senderDeliver.status).toBe(404);

    const deliverRes = await request(s.app)
      .post(`/api/v1/vendors/me/production/dispatches/${dispatchId}/deliver`)
      .set(bearer(installer.token))
      .send({ receivedQty: 7, deliveryNote: "All 7 banners received intact at site" });
    expect(deliverRes.status, JSON.stringify(deliverRes.body)).toBe(200);
    expect(deliverRes.body.data.dispatch.status).toBe("delivered");
    expect(deliverRes.body.data.batch.status).toBe("delivered");
    expect(deliverRes.body.data.batch.deliveredQty).toBe(7);
  });

  it("enforces Idempotency-Key on bookings and payments + saves expanded Client Campaign Brief", async () => {
    const vendor = await approvedVendor(s.app, admin.token);
    const inv = await liveListing(s.app, vendor.token, admin.token);
    await request(s.app)
      .patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`)
      .set(bearer(vendor.token))
      .send({ mode: "managed" });

    const client = await registerClient(s.app);
    const from = dayPlus(15);
    const to = dayPlus(44);

    // 1. Expanded Campaign Brief persisted on POST /leads
    const leadRes = await request(s.app)
      .post("/api/v1/leads")
      .set(bearer(client.token))
      .send({
        inventoryIds: [inv],
        from,
        to,
        requirement: "Festive launch hoardings across central Gwalior",
        brief: {
          campaignName: "Diwali Mega Launch 2026",
          objective: "Brand awareness across key arterial junctions",
          creativeStatus: "ready",
          printingRequired: true,
          mountingRequired: true,
          monitoringRequired: true,
          zone: "Central",
          area: "Phoolbagh",
        },
      });
    expect(leadRes.status, JSON.stringify(leadRes.body)).toBe(201);
    const leadId = leadRes.body.data.leadId as string;
    expect(leadRes.body.data.brief.campaignName).toBe("Diwali Mega Launch 2026");
    expect(leadRes.body.data.brief.printingRequired).toBe(true);

    // Move lead → approved quote
    await request(s.app).post(`/api/v1/admin/leads/${leadId}/status`).set(bearer(admin.token)).send({ status: "under_review" });
    await request(s.app).post(`/api/v1/admin/leads/${leadId}/assign`).set(bearer(admin.token)).send({ vendorId: vendor.vendorId });
    const qRes = await request(s.app)
      .post("/api/v1/admin/quotes")
      .set(bearer(admin.token))
      .send({ leadId, items: [{ inventoryId: inv, from, to, production: 2000, installation: 1500 }] });
    const quoteId = qRes.body.data.quoteId as string;
    await request(s.app).post(`/api/v1/admin/quotes/${quoteId}/approve`).set(bearer(admin.token));
    await request(s.app).post(`/api/v1/quotes/${quoteId}/decision`).set(bearer(client.token)).send({ decision: "approve" });

    // 2. Booking Idempotency-Key: same key + same payload replays identical bookingId; different payload returns 409
    const idemKey = `bk-idem-${Date.now()}`;
    const firstBk = await request(s.app)
      .post("/api/v1/admin/bookings")
      .set(bearer(admin.token))
      .set("Idempotency-Key", idemKey)
      .send({ quoteId });
    expect(firstBk.status, JSON.stringify(firstBk.body)).toBe(201);
    const bookingId = firstBk.body.data.bookingId as string;

    const replayBk = await request(s.app)
      .post("/api/v1/admin/bookings")
      .set(bearer(admin.token))
      .set("Idempotency-Key", idemKey)
      .send({ quoteId });
    expect(replayBk.status).toBe(201);
    expect(replayBk.headers["idempotency-replayed"]).toBe("true");
    expect(replayBk.body.data.bookingId).toBe(bookingId);

    const conflictBk = await request(s.app)
      .post("/api/v1/admin/bookings")
      .set(bearer(admin.token))
      .set("Idempotency-Key", idemKey)
      .send({ quoteId: "QT-2026-999999-V1" });
    expect(conflictBk.status).toBe(409);
    expect(conflictBk.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    // 3. Payment Idempotency-Key: prevents duplicate receipt recording on retries
    const invRes = await request(s.app)
      .post("/api/v1/finance/invoices")
      .set(bearer(admin.token))
      .send({ bookingId });
    expect(invRes.status, JSON.stringify(invRes.body)).toBe(201);

    const payKey = `pay-idem-${Date.now()}`;
    const firstPay = await request(s.app)
      .post("/api/v1/finance/payments")
      .set(bearer(admin.token))
      .set("Idempotency-Key", payKey)
      .field("bookingId", bookingId)
      .field("amount", "10000")
      .field("mode", "neft")
      .field("reference", "UTR-IDEM-001")
      .field("paidOn", dayPlus(0))
      .attach("file", PDF, { filename: "receipt.pdf", contentType: "application/pdf" });
    expect(firstPay.status, JSON.stringify(firstPay.body)).toBe(201);
    const paymentId = firstPay.body.data.paymentId as string;

    const replayPay = await request(s.app)
      .post("/api/v1/finance/payments")
      .set(bearer(admin.token))
      .set("Idempotency-Key", payKey)
      .field("bookingId", bookingId)
      .field("amount", "10000")
      .field("mode", "neft")
      .field("reference", "UTR-IDEM-001")
      .field("paidOn", dayPlus(0))
      .attach("file", PDF, { filename: "receipt.pdf", contentType: "application/pdf" });
    expect(replayPay.status).toBe(201);
    expect(replayPay.headers["idempotency-replayed"]).toBe("true");
    expect(replayPay.body.data.paymentId).toBe(paymentId);

    const conflictPay = await request(s.app)
      .post("/api/v1/finance/payments")
      .set(bearer(admin.token))
      .set("Idempotency-Key", payKey)
      .field("bookingId", bookingId)
      .field("amount", "15000")
      .field("mode", "neft")
      .field("reference", "UTR-IDEM-002")
      .field("paidOn", dayPlus(0))
      .attach("file", PDF, { filename: "receipt.pdf", contentType: "application/pdf" });
    expect(conflictPay.status).toBe(409);
    expect(conflictPay.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
  });
});
