import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { AuditLog } from "../src/models/audit-log.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, captureGps, listingBody, ownershipVerified, png } from "./fixtures.js";

const { app, cfg } = testApp();
let admin: { token: string; userId: string };
let vendor: { token: string; vendorId: string };
let other: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  vendor = await approvedVendor(app, admin.token);
  other = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
});

/** A draft with photo, permit (not required) and owner declared — everything but GPS. */
async function draft(token = vendor.token) {
  const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(token)).send(listingBody());
  expect(c.status).toBe(201);
  const id = c.body.data.inventoryId as string;
  await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
  await request(app).put(`/api/v1/vendors/me/inventory/${id}/permit`).set(bearer(token)).field("required", "false");
  await request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(token)).send({ ownerType: "self" });
  await ownershipVerified(app, token, id);
  return { id, lat: c.body.data.lat as number, lng: c.body.data.lng as number };
}
const putGps = (id: string, body: Record<string, unknown>, token = vendor.token) => request(app).put(`/api/v1/vendors/me/inventory/${id}/gps`).set(bearer(token)).send(body);
const submit = (id: string) => request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token));
const approve = (id: string) => request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin.token)).send({ decision: "approve", indicativePrice: 50000 });
const approveWith = (id: string, gpsNote: string) => request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin.token)).send({ decision: "approve", indicativePrice: 50000, gpsNote });
const fieldCheck = (id: string, body: Record<string, unknown> = { note: "Visited the site, pin matches" }, token = admin.token) =>
  request(app).post(`/api/v1/admin/inventory/${id}/gps/field-check`).set(bearer(token)).send(body);

describe("V1.9 Site GPS capture (AT-INV-04)", () => {
  it("D43: submit works without site GPS; approving then needs a GPS note, which is kept, audited and cleared by a later capture", async () => {
    const { id, lat, lng } = await draft();
    expect((await submit(id)).status).toBe(200);

    const blocked = await approve(id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("GPS_NOTE_REQUIRED");
    expect(blocked.body.error.details.fieldErrors.gpsNote).toBeTruthy();
    expect((await approveWith(id, "abc")).status).toBe(400); // note too short

    const ok = await approveWith(id, "Pin checked on the map from the office");
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data.status).toBe("approved");
    const view = await request(app).get(`/api/v1/admin/inventory/${id}/gps`).set(bearer(admin.token));
    expect(view.body.data).toMatchObject({ state: "approved_without_gps", waiver: { note: "Pin checked on the map from the office" } });
    expect(await AuditLog.exists({ action: "inventory.gps.waived", entityId: id, reason: "Pin checked on the map from the office" })).toBeTruthy();

    // A real capture later replaces the waiver.
    const g = await putGps(id, { source: "device", lat, lng, accuracyM: 10 });
    expect(g.body.data).toMatchObject({ state: "captured", waiver: null });
  });

  it("a device fix at the pin within the accuracy limit needs no field check and the listing can be approved", async () => {
    const { id, lat, lng } = await draft();
    const g = await putGps(id, { source: "device", lat, lng, accuracyM: 12, roadName: "Jhansi Road", roadType: "arterial", sideOfRoad: "left", visibilityDistanceM: 150 });
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(g.body.data).toMatchObject({ state: "captured", source: "device", accuracyM: 12, distanceM: 0, roadType: "arterial", sideOfRoad: "left", visibilityDistanceM: 150 });
    expect((await submit(id)).status).toBe(200);
    expect((await approve(id)).status).toBe(200);
    expect(await AuditLog.exists({ action: "inventory.gps.capture", entityId: id })).toBeTruthy();
  });

  it("refuses a device fix worse than gps.max_accuracy_m (400) and a device fix without coordinates", async () => {
    const { id, lat, lng } = await draft();
    const bad = await putGps(id, { source: "device", lat, lng, accuracyM: 35 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fieldErrors.accuracyM).toBeTruthy();
    const missing = await putGps(id, { source: "device", accuracyM: 5 });
    expect(missing.status).toBe(400);
    expect((await putGps(id, { source: "manual", extra: 1 })).status).toBe(400);
  });

  it("a typed pin needs a field check before approval; the check is audited and needs a note", async () => {
    const { id } = await draft();
    const g = await putGps(id, { source: "manual" });
    expect(g.body.data.state).toBe("field_check_pending");
    expect((await submit(id)).status).toBe(200);
    const blocked = await approve(id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/needs a field check/);

    // The admin list carries the state so the queue can show it.
    const list = await request(app).get(`/api/v1/admin/inventory?vendorId=${vendor.vendorId}&status=pending`).set(bearer(admin.token));
    expect(list.body.data.items.find((x: { inventoryId: string }) => x.inventoryId === id).gps.state).toBe("field_check_pending");

    expect((await fieldCheck(id, {})).status).toBe(400);
    const ok = await fieldCheck(id);
    expect(ok.status).toBe(200);
    expect(ok.body.data.state).toBe("field_checked");
    expect(ok.body.data.fieldCheck.note).toBe("Visited the site, pin matches");
    expect(await AuditLog.exists({ action: "inventory.gps.field_check", entityId: id })).toBeTruthy();
    expect((await fieldCheck(id)).status).toBe(409); // nothing left to check
    expect((await approve(id)).status).toBe(200);
  });

  it("a device fix far from the listing pin needs a field check; moving the pin to it clears that", async () => {
    const { id, lat, lng } = await draft();
    const far = await captureGps(app, vendor.token, id, { lat: lat + 0.01 }); // ~1.1 km north
    expect(far.state).toBe("field_check_pending");
    expect(far.distanceM).toBeGreaterThan(1000);
    const moved = await request(app).patch(`/api/v1/vendors/me/inventory/${id}`).set(bearer(vendor.token)).send({ lat: lat + 0.01, lng });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    const g = await request(app).get(`/api/v1/vendors/me/inventory/${id}/gps`).set(bearer(vendor.token));
    expect(g.body.data.state).toBe("captured");
  });

  it("another vendor's listing is 404; client role is 403; vendor can't field-check", async () => {
    const { id, lat, lng } = await draft();
    expect((await putGps(id, { source: "device", lat, lng, accuracyM: 5 }, other.token)).status).toBe(404);
    expect((await request(app).get(`/api/v1/vendors/me/inventory/${id}/gps`).set(bearer(other.token))).status).toBe(404);
    const client = await registerClient(app);
    expect((await putGps(id, { source: "manual" }, client.token)).status).toBe(403);
    await putGps(id, { source: "manual" });
    expect((await fieldCheck(id, undefined, vendor.token)).status).toBe(403);
    expect((await fieldCheck("INV-HRD-999999")).status).toBe(404);
  });
});
