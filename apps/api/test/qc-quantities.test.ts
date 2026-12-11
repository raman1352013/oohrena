import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextId } from "../src/lib/ids.js";
import { AuditLog } from "../src/models/audit-log.js";
import { OfficialPartnerApplication } from "../src/models/official-partner.js";
import { approvedVendor, bookedWorkOrder, PDF, png } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

async function activate(vendorId: string, category: "printing" | "execution") {
  const id = await nextId("OPA");
  await OfficialPartnerApplication.create({ _id: id, vendorId, category, status: "active", open: true, createdBy: "test", activatedAt: new Date() });
}

describe("Blueprint §13: QC quantities, reprint, dispatch only accepted pieces, delivery confirmation", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let ops = "";
  let printer: { token: string; vendorId: string };
  let chain: Awaited<ReturnType<typeof bookedWorkOrder>>;
  const A = "/api/v1/admin/service-work-orders";
  const V = "/api/v1/vendors/me/service-work-orders";

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    const media = await approvedVendor(app, admin);
    printer = await approvedVendor(app, admin);
    chain = await bookedWorkOrder(app, admin, media);
    await activate(printer.vendorId, "printing");
    const art = await request(app).post("/api/v1/creatives").set(bearer(admin)).field("bookingId", chain.bookingId).attach("file", PDF, { filename: "art.pdf", contentType: "application/pdf" });
    await request(app).post(`/api/v1/creatives/${art.body.data.creativeId}/decision`).set(bearer(chain.client.token)).send({ decision: "approve" });
  });
  afterAll(async () => {
    await stopTestDb();
  });

  const issue = (body: Record<string, unknown>) => request(app).post(A).set(bearer(admin)).send({ bookingId: chain.bookingId, inventoryIds: [chain.inv], vendorId: printer.vendorId, ...body });
  async function printed(quantity?: number) {
    const res = await issue({ type: "printing", ...(quantity ? { quantity } : {}) });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const id = res.body.data.serviceWorkOrderId as string;
    for (const step of ["accept", "start", "complete"]) {
      const r = await request(app).post(`${V}/${id}/${step}`).set(bearer(printer.token)).send({});
      expect(r.status, `${step}: ${JSON.stringify(r.body)}`).toBe(200);
    }
    return id;
  }
  const qc = (id: string, fields: Record<string, string | number>) => {
    let q = request(app).post(`${A}/${id}/qc`).set(bearer(ops));
    for (const [k, v] of Object.entries(fields)) q = q.field(k, String(v));
    return q.attach("photos", png(Math.random()), { filename: "qc.png", contentType: "image/png" });
  };

  it("quantity is for printing only", async () => {
    expect((await issue({ type: "installation", quantity: 10 })).status).toBe(400);
  });

  it("T-034: 100 printed, QC accepts 90 and rejects 10 → a reprint work order for 10, linked to the original", async () => {
    const id = await printed(100);
    expect((await qc(id, { result: "partial", acceptedQty: 90, rejectedQty: 5, note: "Wrinkles" })).status).toBe(400); // doesn't add up
    expect((await qc(id, { result: "pass", acceptedQty: 90, rejectedQty: 10, note: "Wrinkles" })).status).toBe(400); // result disagrees
    expect((await qc(id, { result: "partial", acceptedQty: 90, rejectedQty: 10 })).status).toBe(400); // reason needed

    const res = await qc(id, { result: "partial", acceptedQty: 90, rejectedQty: 10, note: "10 pieces with colour banding" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.qc).toMatchObject({ result: "partial", acceptedQty: 90, rejectedQty: 10 });
    const reprintId = res.body.data.qc.reprintSwoId as string;
    expect(reprintId).toMatch(/^SWO-/);

    const reprint = (await request(app).get(`${V}/${reprintId}`).set(bearer(printer.token))).body.data;
    expect(reprint).toMatchObject({ type: "printing", quantity: 10, parentSwoId: id, status: "issued", vendorId: printer.vendorId });
    expect(reprint.instructions).toContain(id);

    // QC is recorded once when pieces are counted.
    expect((await qc(id, { result: "pass", acceptedQty: 100, rejectedQty: 0 })).status).toBe(409);
    const qcAudit = await AuditLog.findOne({ entityId: id, action: "service_work_order.qc_partial" }).lean();
    expect(qcAudit?.after).toMatchObject({ acceptedQty: 90, rejectedQty: 10, reprintSwoId: reprintId });

    // T-035: dispatching more than was accepted is blocked; the default is the accepted count.
    const tooMany = await request(app).post(`${A}/${id}/dispatch`).set(bearer(ops)).send({ carrier: "Own van", quantity: 100 });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe("QC_NOT_PASSED");
    const d = await request(app).post(`${A}/${id}/dispatch`).set(bearer(ops)).send({ carrier: "Own van", reference: "UP92 T 1234" });
    expect(d.status).toBe(200);
    expect(d.body.data.dispatch.quantity).toBe(90);

    // Delivery confirmation: receiver + photo; once only; needs dispatch first.
    expect((await request(app).post(`${A}/${reprintId}/delivery`).set(bearer(ops)).field("receivedBy", "Site supervisor").attach("photos", png(7), { filename: "d.png", contentType: "image/png" })).status).toBe(409);
    expect((await request(app).post(`${A}/${id}/delivery`).set(bearer(ops)).field("receivedBy", "Site supervisor")).status).toBe(400); // photo needed
    expect((await request(app).post(`${A}/${id}/delivery`).set(bearer(printer.token)).field("receivedBy", "Me").attach("photos", png(8), { filename: "d.png", contentType: "image/png" })).status).toBe(403);
    const del = await request(app).post(`${A}/${id}/delivery`).set(bearer(ops)).field("receivedBy", "Ramesh (site supervisor)").field("damage", "One roll scuffed").attach("photos", png(9), { filename: "d.png", contentType: "image/png" });
    expect(del.status, JSON.stringify(del.body)).toBe(200);
    expect(del.body.data.delivery).toMatchObject({ receivedBy: "Ramesh (site supervisor)", damage: "One roll scuffed" });
    expect(del.body.data.delivery.photos).toHaveLength(1);
    expect((await request(app).post(`${A}/${id}/delivery`).set(bearer(ops)).field("receivedBy", "Again").attach("photos", png(10), { filename: "d.png", contentType: "image/png" })).status).toBe(409);
    expect(await AuditLog.countDocuments({ entityId: id, action: "service_work_order.delivered" })).toBe(1);
  });

  it("a full fail with a count reprints everything; a pass needs no counts typed", async () => {
    const id = await printed(20);
    const fail = await qc(id, { result: "fail", note: "Wrong material" });
    expect(fail.status).toBe(200);
    expect(fail.body.data.qc).toMatchObject({ result: "failed", acceptedQty: 0, rejectedQty: 20 });
    expect(fail.body.data.qc.reprintSwoId).toMatch(/^SWO-/);
    expect((await request(app).post(`${A}/${id}/dispatch`).set(bearer(ops)).send({ carrier: "Van" })).status).toBe(409);

    const ok = await printed(5);
    const pass = await qc(ok, { result: "pass" });
    expect(pass.body.data.qc).toMatchObject({ result: "passed", acceptedQty: 5, rejectedQty: 0, reprintSwoId: null });
  });

  it("work orders without a count keep the old pass/fail flow and refuse counts", async () => {
    const id = await printed();
    expect((await qc(id, { result: "partial", acceptedQty: 1, rejectedQty: 1, note: "half" })).status).toBe(400);
    const pass = await qc(id, { result: "pass" });
    expect(pass.body.data.qc).toMatchObject({ result: "passed", acceptedQty: null, reprintSwoId: null });
    const d = await request(app).post(`${A}/${id}/dispatch`).set(bearer(ops)).send({ carrier: "Van" });
    expect(d.body.data.dispatch.quantity).toBeNull();
  });
});
