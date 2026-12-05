import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, bookedWorkOrder, dayPlus, liveListing } from "./fixtures.js";
import { AuditLog } from "../src/models/audit-log.js";

/**
 * VBCC Subscription Architecture §4.1 (Basic) + Stage 8: the vendor's own external booking records.
 * T27 "External booking entry": an external booking blocks the same dates on the marketplace.
 */
const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-xbk-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string };
let vendor: { token: string; vendorId: string };
let other: { token: string; vendorId: string };
let accountsToken: string;
let fieldToken: string;
const BASE = "/api/v1/vendors/me/external-bookings";

async function invite(role: "accounts" | "field", n: string) {
  const r = await request(app).post("/api/v1/vendors/me/team/invite").set(bearer(vendor.token))
    .send({ fullName: `XBK ${role}`, email: `xbk-${role}@vendor.test`, mobile: `+91987650${n}`, role });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const l = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email: `xbk-${role}@vendor.test`, password: r.body.data.tempPassword });
  expect(l.status, JSON.stringify(l.body)).toBe(200);
  return l.body.data.token as string;
}

const publicDays = async (inv: string, from: string, to: string) =>
  (await request(app).get(`/api/v1/inventory/${inv}/availability`).query({ from, to })).body.data.days as { date: string; free: number; state: string }[];

const body = (inv: string, o: Record<string, unknown> = {}) => ({ inventoryId: inv, clientName: "Sharma Sweets", campaignName: "Diwali", from: dayPlus(30), to: dayPlus(44), amount: 45000, ...o });

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  vendor = await approvedVendor(app, admin.token);
  other = await approvedVendor(app, admin.token);
  accountsToken = await invite("accounts", "0001");
  fieldToken = await invite("field", "0002");
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("T27 External booking entry", () => {
  it("records the booking with an XBK ID, blocks the same dates on the marketplace and is audited", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const res = await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const x = res.body.data;
    expect(x.externalBookingId).toMatch(/^XBK-\d{4}-\d{6}$/);
    expect(x).toMatchObject({ inventoryId: inv, clientName: "Sharma Sweets", qty: 1, amount: 45000, status: "active", stage: "upcoming" });
    expect(x.history).toEqual([expect.objectContaining({ action: "created" })]);

    const days = await publicDays(inv, dayPlus(29), dayPlus(45));
    expect(days[0]!.state).toBe("available");
    expect(days.slice(1, 16).every((d) => d.state === "blocked" && d.free === 0)).toBe(true);
    expect(days[16]!.state).toBe("available");

    const own = await request(app).get(`/api/v1/vendors/me/inventory/${inv}/availability`).query({ from: dayPlus(29), to: dayPlus(45) }).set(bearer(vendor.token));
    expect(own.body.data.entries).toEqual([expect.objectContaining({ blockType: "external_booking", externalBookingId: x.externalBookingId })]);

    expect(await AuditLog.countDocuments({ action: "external_booking.create", entityId: x.externalBookingId })).toBe(1);
  });

  it("refuses dates already taken by an OOHRENA booking (409) and changes nothing", async () => {
    const wo = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(60), to: dayPlus(89) });
    const inv = wo.inv;
    const res = await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv, { from: dayPlus(70), to: dayPlus(75) }));
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/Not available/);
    const list = await request(app).get(BASE).query({ inventoryId: inv }).set(bearer(vendor.token));
    expect(list.body.data).toEqual([]);
  });

  it("refuses a second external booking on the same dates (409)", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    expect((await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv))).status).toBe(201);
    expect((await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv, { from: dayPlus(40), to: dayPlus(50) }))).status).toBe(409);
  });

  it("validates input: unknown field, missing client, end before start, more than a year back, too many units", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const V = bearer(vendor.token);
    expect((await request(app).post(BASE).set(V).send({ ...body(inv), price: 1 })).status).toBe(400);
    expect((await request(app).post(BASE).set(V).send({ ...body(inv), clientName: "" })).status).toBe(400);
    expect((await request(app).post(BASE).set(V).send(body(inv, { from: dayPlus(10), to: dayPlus(5) }))).status).toBe(400);
    expect((await request(app).post(BASE).set(V).send(body(inv, { from: dayPlus(-400), to: dayPlus(-390) }))).status).toBe(400);
    expect((await request(app).post(BASE).set(V).send(body(inv, { qty: 5 }))).status).toBe(400);
  });

  it("accepts a past booking brought across from a spreadsheet", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const res = await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv, { from: dayPlus(-60), to: dayPlus(-31) }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.stage).toBe("completed");
  });
});

describe("Edit and cancel keep history; the marketplace follows", () => {
  it("moving the dates frees the old days and blocks the new ones; a reason is required", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const V = bearer(vendor.token);
    const id = (await request(app).post(BASE).set(V).send(body(inv))).body.data.externalBookingId as string;
    const edit = { clientName: "Sharma Sweets", from: dayPlus(100), to: dayPlus(114), amount: 50000 };
    expect((await request(app).patch(`${BASE}/${id}`).set(V).send(edit)).status).toBe(400);
    const res = await request(app).patch(`${BASE}/${id}`).set(V).send({ ...edit, reason: "Client moved the campaign" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ from: dayPlus(100), to: dayPlus(114), amount: 50000 });
    expect(res.body.data.history.map((h: { action: string }) => h.action)).toEqual(["created", "updated"]);
    expect((await publicDays(inv, dayPlus(30), dayPlus(30)))[0]!.state).toBe("available");
    expect((await publicDays(inv, dayPlus(100), dayPlus(100)))[0]!.state).toBe("blocked");
  });

  it("an edit that collides with another booking returns 409 and leaves the record as it was", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const V = bearer(vendor.token);
    const a = (await request(app).post(BASE).set(V).send(body(inv))).body.data.externalBookingId as string;
    expect((await request(app).post(BASE).set(V).send(body(inv, { from: dayPlus(50), to: dayPlus(60) }))).status).toBe(201);
    const res = await request(app).patch(`${BASE}/${a}`).set(V).send({ clientName: "XY Ltd", from: dayPlus(55), to: dayPlus(58), reason: "try overlap" });
    expect(res.status).toBe(409);
    const still = await request(app).get(`${BASE}/${a}`).set(V);
    expect(still.body.data).toMatchObject({ from: dayPlus(30), to: dayPlus(44) });
    expect((await publicDays(inv, dayPlus(30), dayPlus(30)))[0]!.state).toBe("blocked");
  });

  it("cancel needs a reason, frees the dates, and a cancelled record can't be cancelled or edited again (409)", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const V = bearer(vendor.token);
    const id = (await request(app).post(BASE).set(V).send(body(inv))).body.data.externalBookingId as string;
    expect((await request(app).post(`${BASE}/${id}/cancel`).set(V).send({})).status).toBe(400);
    const res = await request(app).post(`${BASE}/${id}/cancel`).set(V).send({ reason: "Client dropped out" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "cancelled", stage: "cancelled", cancelReason: "Client dropped out" });
    expect((await publicDays(inv, dayPlus(30), dayPlus(30)))[0]!.state).toBe("available");
    expect((await request(app).post(`${BASE}/${id}/cancel`).set(V).send({ reason: "again" })).status).toBe(409);
    expect((await request(app).patch(`${BASE}/${id}`).set(V).send({ clientName: "XY Ltd", from: dayPlus(30), to: dayPlus(31), reason: "edit" })).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "external_booking.cancel", entityId: id, reason: "Client dropped out" })).toBe(1);
  });

  it("the plain unblock endpoint can't remove an external booking's block", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const V = bearer(vendor.token);
    const x = (await request(app).post(BASE).set(V).send(body(inv))).body.data;
    const own = await request(app).get(`/api/v1/vendors/me/inventory/${inv}/availability`).query({ from: dayPlus(30), to: dayPlus(31) }).set(V);
    const blockId = own.body.data.entries[0].holdId as string;
    expect((await request(app).delete(`/api/v1/vendors/me/inventory/${inv}/availability/${blockId}`).set(V)).status).toBe(404);
    expect((await request(app).get(`${BASE}/${x.externalBookingId}`).set(V)).body.data.status).toBe("active");
  });
});

describe("Access: own records only, by vendor role", () => {
  it("another vendor gets 404 for the record and for creating on the listing", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const id = (await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv))).body.data.externalBookingId as string;
    const O = bearer(other.token);
    expect((await request(app).get(`${BASE}/${id}`).set(O)).status).toBe(404);
    expect((await request(app).patch(`${BASE}/${id}`).set(O).send({ clientName: "XY Ltd", from: dayPlus(30), to: dayPlus(31), reason: "steal" })).status).toBe(404);
    expect((await request(app).post(`${BASE}/${id}/cancel`).set(O).send({ reason: "steal" })).status).toBe(404);
    expect((await request(app).post(BASE).set(O).send(body(inv, { from: dayPlus(200), to: dayPlus(210) }))).status).toBe(404);
    expect((await request(app).get(BASE).set(O)).body.data.find((x: { externalBookingId: string }) => x.externalBookingId === id)).toBeUndefined();
  });

  it("accounts can read and export but not write; field staff and clients get 403", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    expect((await request(app).get(BASE).set(bearer(accountsToken))).status).toBe(200);
    expect((await request(app).post(BASE).set(bearer(accountsToken)).send(body(inv))).status).toBe(403);
    expect((await request(app).get(BASE).set(bearer(fieldToken))).status).toBe(403);
    expect((await request(app).post(BASE).set(bearer(fieldToken)).send(body(inv))).status).toBe(403);
    const client = await registerClient(app);
    expect((await request(app).get(BASE).set(bearer(client.token))).status).toBe(403);
    expect((await request(app).get(BASE)).status).toBe(401);
  });
});

describe("Export and maintenance", () => {
  it("CSV export lists the vendor's bookings and is logged", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const id = (await request(app).post(BASE).set(bearer(vendor.token)).send(body(inv, { from: dayPlus(300), to: dayPlus(310), clientName: "Gupta Motors" }))).body.data.externalBookingId as string;
    const res = await request(app).get(BASE).query({ format: "csv" }).set(bearer(vendor.token));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.text.split("\n")[0]).toMatch(/^"Booking ID","Site ID"/);
    expect(res.text).toContain(id);
    expect(res.text).toContain("Gupta Motors");
    expect(await AuditLog.countDocuments({ action: "report.export", "after.report": "vendor_external_bookings" })).toBeGreaterThan(0);
  });

  it("a maintenance block is stored and shown as Maintenance; old-style blocks read as Not available", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    const V = bearer(vendor.token);
    const m = await request(app).post(`/api/v1/vendors/me/inventory/${inv}/availability`).set(V).send({ from: dayPlus(20), to: dayPlus(25), reason: "Structure repair", type: "maintenance" });
    expect(m.status, JSON.stringify(m.body)).toBe(201);
    expect(m.body.data.blockType).toBe("maintenance");
    const n = await request(app).post(`/api/v1/vendors/me/inventory/${inv}/availability`).set(V).send({ from: dayPlus(30), to: dayPlus(31), reason: "Owner use" });
    expect(n.body.data.blockType).toBe("not_available");
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${inv}/availability`).set(V).send({ from: dayPlus(40), to: dayPlus(41), reason: "x y z", type: "party" })).status).toBe(400);
    expect((await publicDays(inv, dayPlus(20), dayPlus(20)))[0]!.state).toBe("blocked");
  });
});

describe("Dashboard: what each site is today", () => {
  it("reports external booking as booked, maintenance and not available, and nothing for free sites", async () => {
    const V = bearer(vendor.token);
    const a = await liveListing(app, vendor.token, admin.token);
    const b = await liveListing(app, vendor.token, admin.token);
    const c = await liveListing(app, vendor.token, admin.token);
    const d = await liveListing(app, vendor.token, admin.token);
    expect((await request(app).post(BASE).set(V).send(body(a, { from: dayPlus(-2), to: dayPlus(5) }))).status).toBe(201);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${b}/availability`).set(V).send({ from: dayPlus(0), to: dayPlus(3), reason: "Repair", type: "maintenance" })).status).toBe(201);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${c}/availability`).set(V).send({ from: dayPlus(0), to: dayPlus(3), reason: "Owner use" })).status).toBe(201);
    const res = await request(app).get("/api/v1/vendors/me/inventory/status-today").set(V);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const st = new Map((res.body.data.items as { inventoryId: string; state: string }[]).map((i) => [i.inventoryId, i.state]));
    expect(st.get(a)).toBe("booked");
    expect(st.get(b)).toBe("maintenance");
    expect(st.get(c)).toBe("not_available");
    expect(st.has(d)).toBe(false);
    expect((await request(app).get("/api/v1/vendors/me/inventory/status-today").set(bearer(other.token))).body.data.items.some((i: { inventoryId: string }) => i.inventoryId === a)).toBe(false);
    expect((await request(app).get("/api/v1/vendors/me/inventory/status-today").set(bearer(fieldToken))).status).toBe(403);
  });
});
