import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { AuditLog } from "../src/models/audit-log.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, declareSite, listingBody, png } from "./fixtures.js";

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

async function draft(o: Record<string, unknown> = {}) {
  const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody(o));
  expect(c.status).toBe(201);
  const id = c.body.data.inventoryId as string;
  await declareSite(app, vendor.token, id);
  return id;
}
const upload = (id: string, kind?: string) => {
  let r = request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token));
  if (kind) r = r.field("kind", kind);
  return r.attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
};
const tag = (id: string, fileId: string, kind: string | null, token = vendor.token) =>
  request(app).patch(`/api/v1/vendors/me/inventory/${id}/photos/${fileId}`).set(bearer(token)).send({ kind });
const setSetting = (key: string, value: unknown) =>
  request(app).put(`/api/v1/admin/settings/${key}`).set(bearer(admin.token)).send({ value, reason: "D9 test" });

describe("V1.11 / D8 photo kinds (day, night, near, far)", () => {
  it("a photo can be uploaded with a kind and re-tagged; history + audit; bad kind 400", async () => {
    const id = await draft();
    const u = await upload(id, "day");
    expect(u.status, JSON.stringify(u.body)).toBe(201);
    const fileId = u.body.data.photos[0].fileId as string;
    expect(u.body.data.photos[0].kind).toBe("day");
    expect((await upload(id, "sunset")).status).toBe(400);

    const t = await tag(id, fileId, "near");
    expect(t.status).toBe(200);
    expect(t.body.data.photos[0].kind).toBe("near");
    expect(await AuditLog.exists({ action: "inventory.photos.kind", entityId: id })).toBeTruthy();
    expect((await tag(id, fileId, "dusk")).status).toBe(400);
    expect((await tag(id, fileId, null)).body.data.photos[0].kind).toBeNull();
  });

  it("another vendor's listing is 404, unknown photo 404, client 403, locked while in review (409)", async () => {
    const id = await draft();
    const fileId = (await upload(id)).body.data.photos[0].fileId as string;
    expect((await tag(id, fileId, "day", other.token)).status).toBe(404);
    expect((await tag(id, "FILE-nope", "day")).status).toBe(404);
    const client = await registerClient(app);
    expect((await tag(id, fileId, "day", client.token)).status).toBe(403);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token))).status).toBe(200);
    expect((await tag(id, fileId, "day")).status).toBe(409);
  });

  it("submit asks for the kinds the settings require (none by default), plus night when lit", async () => {
    const id = await draft({ illumination: "yes" });
    const fileId = (await upload(id)).body.data.photos[0].fileId as string;
    const submit = () => request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token));

    expect((await setSetting("photo.required_kinds", ["day", "far"])).status).toBe(200);
    expect((await setSetting("photo.night_required_if_lit", true)).status).toBe(200);
    const r = await submit();
    expect(r.status).toBe(400);
    expect(r.body.error.details.problems).toEqual(expect.arrayContaining(["Add a day photo", "Add a night photo", "Add a far photo"]));

    await tag(id, fileId, "day");
    await upload(id, "night");
    await upload(id, "far");
    expect((await submit()).status).toBe(200);

    // Back to the default: nothing required.
    await setSetting("photo.required_kinds", []);
    await setSetting("photo.night_required_if_lit", false);
  });
});
