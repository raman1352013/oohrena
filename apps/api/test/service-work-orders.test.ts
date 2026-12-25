import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextId } from "../src/lib/ids.js";
import { AuditLog } from "../src/models/audit-log.js";
import { User } from "../src/models/foundation.js";
import { OfficialPartnerApplication } from "../src/models/official-partner.js";
import { ConsoleNotificationProvider, setNotificationProvider } from "../src/services/notifications.js";
import { approvedVendor, bookedWorkOrder, PDF, png } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Test shortcut: an Active Official Partner application (the full review flow is covered in official-partners.test.ts). */
async function activate(vendorId: string, category: "printing" | "execution" | "monitoring") {
  const id = await nextId("OPA");
  await OfficialPartnerApplication.create({ _id: id, vendorId, category, status: "active", open: true, createdBy: "test", activatedAt: new Date() });
  return id;
}

describe("P-6 typed service work orders + P-7 creative → printing → QC → dispatch", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let ops = "";
  let auditor = "";
  let otherClient = "";
  let mediaVendor: { token: string; vendorId: string };
  let printer: { token: string; vendorId: string };
  let installer: { token: string; vendorId: string };
  let stranger: { token: string; vendorId: string };
  let chain: Awaited<ReturnType<typeof bookedWorkOrder>>;
  let printingId = "";
  let installId = "";

  const A = "/api/v1/admin/service-work-orders";
  const V = "/api/v1/vendors/me/service-work-orders";
  const issue = (body: Record<string, unknown>, token = admin) => request(app).post(A).set(bearer(token)).send(body);
  const audits = (entityId: string) => AuditLog.find({ entityId }).lean();

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    auditor = (await createStaff(app, cfg, "auditor")).token;
    otherClient = (await registerClient(app)).token;
    mediaVendor = await approvedVendor(app, admin);
    printer = await approvedVendor(app, admin);
    installer = await approvedVendor(app, admin);
    stranger = await approvedVendor(app, admin);
    chain = await bookedWorkOrder(app, admin, mediaVendor);
    await activate(printer.vendorId, "printing");
    await activate(installer.vendorId, "execution");
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it("issues only to an Active partner in the matching category; client → 403; SWO- ID; audited", async () => {
    const base = { bookingId: chain.bookingId, inventoryIds: [chain.inv] };
    // Not a partner at all, and a printing partner asked to install → 409.
    expect((await issue({ ...base, type: "printing", vendorId: stranger.vendorId })).status).toBe(409);
    const wrongCat = await issue({ ...base, type: "installation", vendorId: printer.vendorId });
    expect(wrongCat.status).toBe(409);
    expect(wrongCat.body.error.code).toBe("NOT_ACTIVE_PARTNER");
    // Client and vendor roles can't issue.
    expect((await issue({ ...base, type: "printing", vendorId: printer.vendorId }, chain.client.token)).status).toBe(403);
    expect((await issue({ ...base, type: "printing", vendorId: printer.vendorId }, printer.token)).status).toBe(403);
    // Site outside the booking → 400; unknown type → 400.
    expect((await issue({ ...base, inventoryIds: ["INV-HRD-999999"], type: "printing", vendorId: printer.vendorId })).status).toBe(400);
    expect((await issue({ ...base, type: "painting", vendorId: printer.vendorId })).status).toBe(400);

    const res = await issue({ ...base, type: "printing", vendorId: printer.vendorId, instructions: "Star flex 40x20" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.serviceWorkOrderId).toMatch(/^SWO-\d{4}-\d{6}$/);
    expect(res.body.data.status).toBe("issued");
    expect(res.body.data.partnerApplicationId).toMatch(/^OPA-/);
    printingId = res.body.data.serviceWorkOrderId;

    const inst = await issue({ ...base, type: "installation", vendorId: installer.vendorId }, ops);
    expect(inst.status).toBe(201);
    installId = inst.body.data.serviceWorkOrderId;
    expect((await audits(printingId)).map((a) => a.action)).toContain("service_work_order.issued");

    expect((await request(app).get(A).set(bearer(auditor))).status).toBe(200);
    expect((await request(app).get(A).set(bearer(chain.client.token))).status).toBe(403);
  });

  it("partner sees only their own work orders; another partner's ID → 404", async () => {
    const mine = await request(app).get(V).set(bearer(printer.token));
    expect(mine.status).toBe(200);
    expect(mine.body.data.map((w: { serviceWorkOrderId: string }) => w.serviceWorkOrderId)).toEqual([printingId]);
    expect((await request(app).get(`${V}/${printingId}`).set(bearer(installer.token))).status).toBe(404);
    expect((await request(app).post(`${V}/${printingId}/accept`).set(bearer(installer.token))).status).toBe(404);
    expect((await request(app).get(`${V}/${printingId}`).set(bearer(chain.client.token))).status).toBe(403);
  });

  it("reject needs a reason; invalid jumps → 409", async () => {
    expect((await request(app).post(`${V}/${printingId}/start`).set(bearer(printer.token))).status).toBe(409);
    expect((await request(app).post(`${V}/${printingId}/complete`).set(bearer(printer.token)).send({})).status).toBe(409);
    expect((await request(app).post(`${V}/${printingId}/reject`).set(bearer(printer.token)).send({})).status).toBe(400);
    const acc = await request(app).post(`${V}/${printingId}/accept`).set(bearer(printer.token));
    expect(acc.status).toBe(200);
    expect(acc.body.data.status).toBe("accepted");
    expect((await request(app).post(`${V}/${printingId}/reject`).set(bearer(printer.token)).send({ reason: "Too late now" })).status).toBe(409);
  });

  it("printing can't start without approved artwork (409)", async () => {
    const res = await request(app).post(`${V}/${printingId}/start`).set(bearer(printer.token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CREATIVE_NOT_APPROVED");
  });

  it("artwork versions: Admin uploads, the booking's client approves/rejects; other client → 404", async () => {
    const up = (buf: Buffer) => request(app).post("/api/v1/creatives").set(bearer(admin)).field("bookingId", chain.bookingId).attach("file", buf, { filename: "art.pdf", contentType: "application/pdf" });
    const v1 = await up(PDF);
    expect(v1.status, JSON.stringify(v1.body)).toBe(201);
    expect(v1.body.data.version).toBe(1);
    expect(v1.body.data.creativeId).toMatch(/^CRV-/);
    // Client can't upload; other client can't see or decide.
    expect((await request(app).post("/api/v1/creatives").set(bearer(chain.client.token)).field("bookingId", chain.bookingId).attach("file", PDF, { filename: "a.pdf", contentType: "application/pdf" })).status).toBe(403);
    expect((await request(app).get(`/api/v1/creatives?bookingId=${chain.bookingId}`).set(bearer(otherClient))).status).toBe(404);
    expect((await request(app).post(`/api/v1/creatives/${v1.body.data.creativeId}/decision`).set(bearer(otherClient)).send({ decision: "approve" })).status).toBe(404);
    // Reject needs a reason.
    expect((await request(app).post(`/api/v1/creatives/${v1.body.data.creativeId}/decision`).set(bearer(chain.client.token)).send({ decision: "reject" })).status).toBe(400);
    const rej = await request(app).post(`/api/v1/creatives/${v1.body.data.creativeId}/decision`).set(bearer(chain.client.token)).send({ decision: "reject", reason: "Logo too small" });
    expect(rej.status).toBe(200);
    expect(rej.body.data.status).toBe("rejected");

    const v2 = await up(PDF);
    expect(v2.body.data.version).toBe(2);
    const list = await request(app).get(`/api/v1/creatives?bookingId=${chain.bookingId}`).set(bearer(chain.client.token));
    expect(list.body.data.map((c: { version: number }) => c.version)).toEqual([2, 1]);
    const signed = await request(app).get(list.body.data[0].url);
    expect(signed.status).toBe(200);
    // Admin stays able to decide; client approves v2 here.
    const ok = await request(app).post(`/api/v1/creatives/${v2.body.data.creativeId}/decision`).set(bearer(chain.client.token)).send({ decision: "approve" });
    expect(ok.status).toBe(200);
    expect((await request(app).post(`/api/v1/creatives/${v2.body.data.creativeId}/decision`).set(bearer(admin)).send({ decision: "reject", reason: "Again" })).status).toBe(409);
    expect((await audits(v2.body.data.creativeId)).map((a) => a.action)).toContain("creative.approved");

    // Printing partner now sees the approved artwork.
    const detail = await request(app).get(`${V}/${printingId}`).set(bearer(printer.token));
    expect(detail.body.data.creatives).toHaveLength(1);
  });

  it("printing with an Admin exception + reason starts, and is audited", async () => {
    const second = await issue({ bookingId: chain.bookingId, inventoryIds: [chain.inv], type: "printing", vendorId: printer.vendorId });
    const id = second.body.data.serviceWorkOrderId;
    // Make the latest artwork un-approved again: upload v3 (pending).
    await request(app).post("/api/v1/creatives").set(bearer(admin)).field("bookingId", chain.bookingId).attach("file", PDF, { filename: "v3.pdf", contentType: "application/pdf" });
    await request(app).post(`${V}/${id}/accept`).set(bearer(printer.token));
    expect((await request(app).post(`${V}/${id}/start`).set(bearer(printer.token))).status).toBe(409);
    expect((await request(app).post(`${A}/${id}/creative-exception`).set(bearer(admin)).send({})).status).toBe(400);
    expect((await request(app).post(`${A}/${id}/creative-exception`).set(bearer(printer.token)).send({ reason: "Client approved on call" })).status).toBe(403);
    const ex = await request(app).post(`${A}/${id}/creative-exception`).set(bearer(admin)).send({ reason: "Client approved on call, written approval to follow" });
    expect(ex.status).toBe(200);
    const st = await request(app).post(`${V}/${id}/start`).set(bearer(printer.token));
    expect(st.status, JSON.stringify(st.body)).toBe(200);
    expect(st.body.data.status).toBe("in_progress");
    const actions = (await audits(id)).map((a) => a.action);
    expect(actions).toContain("service_work_order.creative_exception");
    expect(actions).toContain("service_work_order.in_progress");
    // Cancel needs a reason; then terminal.
    expect((await request(app).post(`${A}/${id}/cancel`).set(bearer(admin)).send({})).status).toBe(400);
    expect((await request(app).post(`${A}/${id}/cancel`).set(bearer(admin)).send({ reason: "Duplicate order" })).status).toBe(200);
    expect((await request(app).post(`${V}/${id}/complete`).set(bearer(printer.token)).send({})).status).toBe(409);
  });

  it("installation can't start before printing QC passes; QC fail → re-check → pass → dispatch", async () => {
    // Approve v3 so the first printing work order can run normally.
    const latest = (await request(app).get(`/api/v1/creatives?bookingId=${chain.bookingId}`).set(bearer(admin))).body.data[0];
    await request(app).post(`/api/v1/creatives/${latest.creativeId}/decision`).set(bearer(admin)).send({ decision: "approve" });
    expect((await request(app).post(`${V}/${printingId}/start`).set(bearer(printer.token))).status).toBe(200);

    await request(app).post(`${V}/${installId}/accept`).set(bearer(installer.token));
    const early = await request(app).post(`${V}/${installId}/start`).set(bearer(installer.token));
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("QC_NOT_PASSED");

    const qc = (fields: Record<string, string>, photos = 1) => {
      let q = request(app).post(`${A}/${printingId}/qc`).set(bearer(ops));
      for (const [k, v] of Object.entries(fields)) q = q.field(k, v);
      for (let i = 0; i < photos; i++) q = q.attach("photos", png(i + 100), { filename: `qc${i}.png`, contentType: "image/png" });
      return q;
    };
    // QC only after printing is completed.
    expect((await qc({ result: "pass" })).status).toBe(409);
    expect((await request(app).post(`${V}/${printingId}/complete`).set(bearer(printer.token)).send({ note: "Printed 1 flex" })).status).toBe(200);
    expect((await qc({ result: "pass" }, 0)).status).toBe(400);
    expect((await qc({ result: "fail" })).status).toBe(400); // reason needed
    expect((await request(app).post(`${A}/${printingId}/dispatch`).set(bearer(ops)).send({ carrier: "Own van" })).status).toBe(409);
    const failed = await qc({ result: "fail", note: "Colour banding on left panel" });
    expect(failed.status).toBe(200);
    expect(failed.body.data.qc.result).toBe("failed");
    expect((await request(app).post(`${V}/${installId}/start`).set(bearer(installer.token))).status).toBe(409);

    const passed = await qc({ result: "pass", note: "Reprinted" }, 2);
    expect(passed.status).toBe(200);
    expect(passed.body.data.qc.result).toBe("passed");
    expect(passed.body.data.qc.photos).toHaveLength(2);
    expect((await request(app).get(passed.body.data.qc.photos[0])).status).toBe(200);
    expect((await qc({ result: "fail", note: "late" })).status).toBe(409);

    const d = await request(app).post(`${A}/${printingId}/dispatch`).set(bearer(ops)).send({ carrier: "Own van", reference: "UP92 T 1234" });
    expect(d.status).toBe(200);
    expect(d.body.data.dispatch.carrier).toBe("Own van");
    expect((await request(app).post(`${A}/${printingId}/dispatch`).set(bearer(ops)).send({ carrier: "Again" })).status).toBe(409);

    const st = await request(app).post(`${V}/${installId}/start`).set(bearer(installer.token));
    expect(st.status, JSON.stringify(st.body)).toBe(200);
    expect((await request(app).post(`${V}/${installId}/complete`).set(bearer(installer.token)).send({})).status).toBe(200);

    const actions = (await audits(printingId)).map((a) => a.action);
    for (const a of ["service_work_order.accepted", "service_work_order.in_progress", "service_work_order.completed", "service_work_order.qc_failed", "service_work_order.qc_passed", "service_work_order.dispatched"]) {
      expect(actions).toContain(a);
    }
  });

  it("a new order and its cancellation are mailed to the partner, a rejection to whoever issued the order", async () => {
    const sent: { to: string; subject: string; body: string }[] = [];
    setNotificationProvider({ send: async (_channel, to, m) => { sent.push({ to, ...m }); return { providerRef: "t" }; } });
    try {
      const mailOf = async (orgId: string) => (await User.findOne({ orgId }).lean())!.email;
      const [toPrinter, toInstaller] = [await mailOf(printer.vendorId), await mailOf(installer.vendorId)];
      const issuer = await createStaff(app, cfg, "ops");
      const base = { bookingId: chain.bookingId, inventoryIds: [chain.inv] };

      // A refused order is not announced.
      expect((await issue({ ...base, type: "printing", vendorId: installer.vendorId }, issuer.token)).status).toBe(409);
      expect(sent).toEqual([]);

      const print = (await issue({ ...base, type: "printing", vendorId: printer.vendorId, instructions: "Star flex 40x20.", dueDate: "2099-01-05" }, issuer.token)).body.data.serviceWorkOrderId as string;
      expect(sent.map((m) => m.to)).toEqual([toPrinter]);
      expect(sent[0]!.subject).toBe(`New partner work order ${print}: Printing`);
      expect(sent[0]!.body).toContain(`(${chain.inv})`);
      expect(sent[0]!.body).toContain("Due: 5 Jan 2099. Details: Star flex 40x20. Accept or reject it");
      sent.length = 0;

      expect((await request(app).post(`${A}/${print}/cancel`).set(bearer(issuer.token)).send({ reason: "Client changed the size" })).status).toBe(200);
      expect(sent.map((m) => [m.to, m.body])).toEqual([[toPrinter, `Please stop the work on ${print} (Printing): it is cancelled. Reason: Client changed the size.`]]);
      sent.length = 0;

      // Without a due date or instructions those words are left out.
      const mount = (await issue({ ...base, type: "site_condition", vendorId: installer.vendorId }, issuer.token)).body.data.serviceWorkOrderId as string;
      expect(sent.map((m) => m.to)).toEqual([toInstaller]);
      expect(sent[0]!.body).toMatch(/\)\. Accept or reject it/);
      sent.length = 0;

      expect((await request(app).post(`${V}/${mount}/reject`).set(bearer(installer.token)).send({ reason: "No crew that week" })).status).toBe(200);
      expect(sent.map((m) => m.to)).toEqual([issuer.email]);
      expect(sent[0]!.body).toContain(`rejected ${mount} (Site condition) for booking ${chain.bookingId}. Reason: No crew that week.`);
    } finally {
      setNotificationProvider(new ConsoleNotificationProvider());
    }
  });
});
