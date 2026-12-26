import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { approvedVendor, declareSite, listingBody, png } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";

/** P1 items from the live app test report of 14 Dec 2026. */
const { app, cfg } = testApp();
let admin = "";
beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
});
afterAll(async () => {
  await stopTestDb();
});

async function vendor(o: Record<string, unknown>) {
  const r = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload(o));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.data as { vendorId: string; token: string };
}

describe("Admin vendor list flags likely duplicate vendors", () => {
  it("flags the same owner name, and reports a missing PAN", async () => {
    const a = await vendor({ fullName: "Harish Duplicate", legalName: "hhh media" });
    const b = await vendor({ fullName: "harish duplicate ", legalName: "hhh outdoor" });
    const c = await vendor({ fullName: "Someone Else Unique" });
    const list = async () =>
      (await request(app).get("/api/v1/admin/vendors?pageSize=100").set(bearer(admin))).body.data.items as { vendorId: string; duplicateFlags: string[]; hasPan: boolean }[];
    const rows = await list();
    expect(rows.find((r) => r.vendorId === a.vendorId)?.duplicateFlags).toEqual([`Same owner name as ${b.vendorId}`]);
    expect(rows.find((r) => r.vendorId === c.vendorId)?.duplicateFlags).toEqual([]);
    expect(rows.find((r) => r.vendorId === c.vendorId)?.hasPan).toBe(false);
    // The page where the KYC is decided shows the same warning.
    const page = async (id: string) => (await request(app).get(`/api/v1/admin/vendors/${id}`).set(bearer(admin))).body.data.duplicateFlags as string[];
    expect(await page(a.vendorId)).toEqual([`Same owner name as ${b.vendorId}`]);
    expect(await page(c.vendorId)).toEqual([]);

    // Vendors can't read the list.
    expect((await request(app).get("/api/v1/admin/vendors").set(bearer(a.token))).status).toBe(403);
  });
});

describe("Vendor withdraws a listing from review", () => {
  it("pending → draft for the owner only; drafts and others' listings refused", async () => {
    const v = await approvedVendor(app, admin);
    const other = await approvedVendor(app, admin);
    const id = (await request(app).post("/api/v1/vendors/me/inventory").set(bearer(v.token)).send(listingBody())).body.data.inventoryId as string;
    const withdraw = (token: string) => request(app).post(`/api/v1/vendors/me/inventory/${id}/withdraw`).set(bearer(token));
    expect((await withdraw(v.token)).status).toBe(409); // still a draft

    await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(v.token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
    await declareSite(app, v.token, id);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(v.token))).status).toBe(200);

    expect((await withdraw(other.token)).status).toBe(404);
    const ok = await withdraw(v.token);
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe("draft");
    expect(await AuditLog.countDocuments({ action: "inventory.withdraw", entityId: id })).toBe(1);
    // It can be fixed and sent again.
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(v.token))).status).toBe(200);
  });
});

describe("Vendor public profile", () => {
  it("vendor edits name, about, contact, cities and logo; the public page shows them; every change audited", async () => {
    const v = await approvedVendor(app, admin);
    const put = (body: Record<string, unknown>) => request(app).put("/api/v1/vendors/me/profile").set(bearer(v.token)).send(body);
    const bad = await put({ contactPhone: "12345", website: "abc" });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.details.fieldErrors).sort()).toEqual(["contactPhone", "website"]);
    expect((await put({ legalName: "Changed" })).status).toBe(400); // strict: legal name is KYC, not profile

    const ok = await put({ displayName: "Gwalior Hoardings", about: "Hoardings across Gwalior since 2010", contactPhone: "9876543210", contactEmail: "Sales@Example.test", cities: ["Gwalior", "Bhopal", "Gwalior"] });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data).toMatchObject({ displayName: "Gwalior Hoardings", contactEmail: "sales@example.test", cities: ["Gwalior", "Bhopal"], logoUrl: null });
    expect(await AuditLog.countDocuments({ action: "vendor.profile.update", entityId: v.vendorId })).toBe(1);

    const logo = await request(app).put("/api/v1/vendors/me/profile/logo").set(bearer(v.token)).attach("file", png(7), { filename: "logo.png", contentType: "image/png" });
    expect(logo.status, JSON.stringify(logo.body)).toBe(200);
    expect(logo.body.data.logoUrl).toMatch(new RegExp(`^/api/v1/public/vendors/${v.vendorId}/logo`));
    expect((await request(app).put("/api/v1/vendors/me/profile/logo").set(bearer(v.token)).attach("file", Buffer.from("not an image"), { filename: "x.png", contentType: "image/png" })).status).toBe(400);

    const pub = await request(app).get(`/api/v1/public/vendors/${v.vendorId}`);
    expect(pub.body.data.profile).toMatchObject({ about: "Hoardings across Gwalior since 2010", cities: ["Gwalior", "Bhopal"] });
    expect((await request(app).get(logo.body.data.logoUrl.split("?")[0])).status).toBe(200);

    // Clients can't edit a vendor profile.
    const { registerClient } = await import("./helpers.js");
    const c = await registerClient(app);
    expect((await request(app).put("/api/v1/vendors/me/profile").set(bearer(c.token)).send({ about: "x" })).status).toBe(403);
  });
});
