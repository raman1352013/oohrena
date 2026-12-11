import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { nextId } from "../src/lib/ids.js";
import { AuditLog } from "../src/models/audit-log.js";
import { MonitoringInspection } from "../src/models/monitoring.js";
import { OfficialPartnerApplication } from "../src/models/official-partner.js";
import { approvedVendor, bookedWorkOrder, png } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

async function activate(vendorId: string, category: "printing" | "execution" | "monitoring") {
  await OfficialPartnerApplication.create({ _id: await nextId("OPA"), vendorId, category, status: "active", open: true, createdBy: "test", activatedAt: new Date() });
}

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-l3-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin = "";
let ops = "";
let mediaVendor: { token: string; vendorId: string };
let monitor: { token: string; vendorId: string };
let installer: { token: string; vendorId: string };

const A = "/api/v1/admin/service-work-orders";
const V = "/api/v1/vendors/me/service-work-orders";
const M = "/api/v1/admin/monitoring-inspections";
const issue = (body: Record<string, unknown>) => request(app).post(A).set(bearer(admin)).send(body);
const ok = { creativeCondition: "true", placementAndVisibility: "true", structureAndLighting: "true", severity: "none", reinspectionRequired: "false", inspectorName: "Anil Verma" };

function inspect(swoId: string, token: string, inventoryId: string, fields: Record<string, string> = {}, photos: Buffer[] = [png(Math.random()), png(Math.random())]) {
  let r = request(app).post(`${V}/${swoId}/inspections`).set(bearer(token)).field("inventoryId", inventoryId);
  for (const [k, v] of Object.entries({ ...ok, ...fields })) r = r.field(k, v);
  photos.forEach((p, i) => { r = r.attach("photos", p, { filename: `m-${i}.png`, contentType: "image/png" }); });
  return r;
}

/** A booking plus a monitoring work order to `monitor`, accepted and started. */
async function startedMonitoring() {
  const chain = await bookedWorkOrder(app, admin, mediaVendor);
  const res = await issue({ type: "monitoring", bookingId: chain.bookingId, inventoryIds: [chain.inv], vendorId: monitor.vendorId });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = res.body.data.serviceWorkOrderId as string;
  expect((await request(app).post(`${V}/${id}/accept`).set(bearer(monitor.token))).status).toBe(200);
  expect((await request(app).post(`${V}/${id}/start`).set(bearer(monitor.token))).status).toBe(200);
  return { ...chain, swo: id };
}

beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  ops = (await createStaff(app, cfg, "ops")).token;
  mediaVendor = await approvedVendor(app, admin);
  monitor = await approvedVendor(app, admin);
  installer = await approvedVendor(app, admin);
  await activate(monitor.vendorId, "monitoring");
  await activate(installer.vendorId, "execution");
  await activate(installer.vendorId, "monitoring");
  await activate(mediaVendor.vendorId, "monitoring");
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("P-10 Layer 3 independent monitoring", () => {
  it("the installer can never be the monitor: media vendor or installation partner → 409 CONFLICT_OF_INTEREST (audited), and the reverse", async () => {
    const chain = await bookedWorkOrder(app, admin, mediaVendor);
    const base = { bookingId: chain.bookingId, inventoryIds: [chain.inv] };
    const own = await issue({ ...base, type: "monitoring", vendorId: mediaVendor.vendorId });
    expect(own.status).toBe(409);
    expect(own.body.error.code).toBe("CONFLICT_OF_INTEREST");

    expect((await issue({ ...base, type: "installation", vendorId: installer.vendorId })).status).toBe(201);
    expect((await issue({ ...base, type: "monitoring", vendorId: installer.vendorId })).body.error.code).toBe("CONFLICT_OF_INTEREST");

    // A monitor of the site can't then be given its installation.
    expect((await issue({ ...base, type: "monitoring", vendorId: monitor.vendorId })).status).toBe(201);
    await activate(monitor.vendorId, "execution");
    expect((await issue({ ...base, type: "installation", vendorId: monitor.vendorId })).body.error.code).toBe("CONFLICT_OF_INTEREST");
    expect(await AuditLog.countDocuments({ action: "monitoring.conflict_blocked", entityId: chain.bookingId })).toBe(3);
  });

  it("inspection needs a started work order, ≥2 fresh photos, findings when something is wrong, and a reason for reinspection", async () => {
    const x = await startedMonitoring();
    expect((await inspect(x.swo, monitor.token, x.inv, {}, [png(Math.random())])).status).toBe(400);
    expect((await inspect(x.swo, monitor.token, x.inv, { severity: "major" })).status).toBe(400);
    expect((await inspect(x.swo, monitor.token, x.inv, { reinspectionRequired: "true" })).status).toBe(400);
    expect((await inspect(x.swo, monitor.token, "INV-HRD-999999")).status).toBe(400);

    const r = await inspect(x.swo, monitor.token, x.inv, { severity: "minor", findings: "Bottom edge slightly loose on the left", creativeCondition: "false" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data).toMatchObject({ status: "submitted", outcome: "issues_found", vendorId: monitor.vendorId });
    expect(r.body.data.inspectionId).toMatch(/^MON-\d{4}-\d{6}$/);
    expect(r.body.data.latest.photos).toHaveLength(2);
    expect((await inspect(x.swo, monitor.token, x.inv)).status).toBe(409); // waiting for review
  });

  it("photos used in Layer 1 / All Clear / another inspection are refused (409, logged)", async () => {
    const a = await startedMonitoring();
    const used = png(Math.random());
    expect((await inspect(a.swo, monitor.token, a.inv, {}, [used, png(Math.random())])).status).toBe(201);
    const b = await startedMonitoring();
    expect((await inspect(b.swo, monitor.token, b.inv, {}, [used, png(Math.random())])).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "monitoring.duplicate_rejected" })).toBeGreaterThanOrEqual(1);
  });

  it("work order can't be completed until every site has an inspection; Admin/Ops verify or send back (reason)", async () => {
    const x = await startedMonitoring();
    const early = await request(app).post(`${V}/${x.swo}/complete`).set(bearer(monitor.token)).send({});
    expect(early.status).toBe(409);
    const r = await inspect(x.swo, monitor.token, x.inv, { lat: "26.2183", lng: "78.1828" });
    const id = r.body.data.inspectionId as string;
    expect((await request(app).post(`${V}/${x.swo}/complete`).set(bearer(monitor.token)).send({})).status).toBe(200);

    expect((await request(app).post(`${M}/${id}/decision`).set(bearer(ops)).send({ decision: "reject" })).status).toBe(400);
    const back = await request(app).post(`${M}/${id}/decision`).set(bearer(ops)).send({ decision: "reject", reason: "Night photo missing for a lit site" });
    expect(back.body.data.status).toBe("rejected");
    // Sent back after completion: the partner can still correct; it's a new submission and the first is kept.
    const again = await inspect(x.swo, monitor.token, x.inv);
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    expect(again.body.data).toMatchObject({ status: "submitted", submissions: 2 });
    expect((await MonitoringInspection.findById(id).lean())!.submissions).toHaveLength(2);
    expect((await request(app).get(`${M}?status=submitted`).set(bearer(admin))).body.data.map((d: { inspectionId: string }) => d.inspectionId)).toContain(id);
    // A report under review stays as it is, even after the work order is completed.
    const y = await startedMonitoring();
    await inspect(y.swo, monitor.token, y.inv);
    await request(app).post(`${V}/${y.swo}/complete`).set(bearer(monitor.token)).send({});
    expect((await inspect(y.swo, monitor.token, y.inv)).status).toBe(409);
  });

  it("verify; a GPS flag needs a reason; decided twice → 409; audited", async () => {
    const x = await startedMonitoring();
    const id = (await inspect(x.swo, monitor.token, x.inv)).body.data.inspectionId as string; // no GPS → flagged
    expect((await request(app).post(`${M}/${id}/decision`).set(bearer(admin)).send({ decision: "verify" })).status).toBe(400);
    const v = await request(app).post(`${M}/${id}/decision`).set(bearer(admin)).send({ decision: "verify", reason: "Photos clearly show the site" });
    expect(v.status).toBe(200);
    expect(v.body.data).toMatchObject({ status: "verified", outcome: "satisfactory" });
    expect((await request(app).post(`${M}/${id}/decision`).set(bearer(admin)).send({ decision: "verify", reason: "again!" })).status).toBe(409);
    const actions = (await AuditLog.find({ entityId: id }).lean()).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["monitoring.submit", "monitoring.verify"]));
  });

  it("permissions: another vendor's work order → 404; vendor/client can't review (403); unknown id 404", async () => {
    const x = await startedMonitoring();
    expect((await inspect(x.swo, installer.token, x.inv)).status).toBe(404);
    expect((await request(app).get(`${V}/${x.swo}/inspections`).set(bearer(installer.token))).status).toBe(404);
    const id = (await inspect(x.swo, monitor.token, x.inv)).body.data.inspectionId as string;
    expect((await request(app).get(`${V}/${x.swo}/inspections`).set(bearer(monitor.token))).body.data).toHaveLength(1);
    expect((await request(app).post(`${M}/${id}/decision`).set(bearer(monitor.token)).send({ decision: "verify", reason: "self check" })).status).toBe(403);
    const client = await registerClient(app);
    expect((await request(app).get(M).set(bearer(client.token))).status).toBe(403);
    expect((await request(app).post(`${M}/MON-2026-999999/decision`).set(bearer(admin)).send({ decision: "verify" })).status).toBe(404);
  });
});
