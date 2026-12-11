import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AuditLog } from "../src/models/audit-log.js";
import { AssetPermit } from "../src/models/asset-permit.js";
import { Issue } from "../src/models/execution.js";
import { Notification } from "../src/models/notification.js";
import { runPermitExpiry } from "../src/services/permit.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { PDF, approvedVendor, bookedWorkOrder, dayPlus, liveListing } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-permit-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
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
  rmSync(uploadDir, { recursive: true, force: true });
});

const DAY = 86_400_000;
function putPermit(token: string, inv: string, fields: Record<string, string | boolean>, withFile = true) {
  let r = request(app).put(`/api/v1/vendors/me/inventory/${inv}/permit`).set(bearer(token));
  for (const [k, v] of Object.entries(fields)) r = r.field(k, String(v));
  return withFile ? r.attach("file", PDF, { filename: "permit.pdf", contentType: "application/pdf" }) : r;
}
const hold = (inv: string, from: string, to: string) =>
  request(app).post("/api/v1/holds").set(bearer(admin.token)).send({ inventoryId: inv, from, to, qty: 1 });

describe("Permit declaration (Blueprint §5.4)", () => {
  it("vendor declares a permit with a document; other vendors get 404; required fields and file enforced", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    expect((await request(app).get(`/api/v1/vendors/me/inventory/${inv}/permit`).set(bearer(vendor.token))).body.data.state).toBe("not_declared");

    expect((await putPermit(vendor.token, inv, { required: true, authority: "Nagar Nigam Orai", validTo: dayPlus(200) })).status).toBe(400); // number missing
    expect((await putPermit(vendor.token, inv, { required: true, permitNumber: "NN/ORAI/2026/14", authority: "Nagar Nigam Orai", validTo: dayPlus(200) }, false)).status).toBe(400); // file missing
    expect((await putPermit(vendor.token, inv, { required: true, permitNumber: "NN/1", authority: "Nagar Nigam", validTo: dayPlus(-1) })).status).toBe(400); // already expired
    expect((await putPermit(vendor.token, inv, { required: true, permitNumber: "NN/1", authority: "Nagar Nigam", validTo: dayPlus(200), extra: "x" })).status).toBe(400); // strict
    expect((await putPermit(other.token, inv, { required: false })).status).toBe(404);

    const ok = await putPermit(vendor.token, inv, { required: true, permitNumber: "NN/ORAI/2026/14", authority: "Nagar Nigam Orai", validFrom: dayPlus(-30), validTo: dayPlus(200) });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data).toMatchObject({ required: true, state: "valid", hasFile: true, validTo: dayPlus(200) });

    // Same permit, no new file: allowed. Renewal (new expiry) without a document: refused.
    expect((await putPermit(vendor.token, inv, { required: true, permitNumber: "NN/ORAI/2026/14", authority: "Nagar Nigam Orai, Jalaun", validTo: dayPlus(200) }, false)).status).toBe(200);
    expect((await putPermit(vendor.token, inv, { required: true, permitNumber: "NN/ORAI/2026/14", authority: "Nagar Nigam Orai", validTo: dayPlus(400) }, false)).status).toBe(400);

    // The document is encrypted; the vendor and Admin can open it, every view is logged.
    const fileId = ok.body.data.fileId as string;
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(other.token))).status).toBe(404);
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(admin.token))).status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "permit.document.view", entityId: fileId })).toBe(1);
    expect(await AuditLog.countDocuments({ action: { $in: ["permit.declare", "permit.update"] }, entityId: inv })).toBe(2);

    expect((await request(app).get(`/api/v1/admin/inventory/${inv}/permit`).set(bearer(admin.token))).body.data.permitNumber).toBe("NN/ORAI/2026/14");
  });
});

describe("T-018 Nothing is booked past the permit's expiry", () => {
  it("blocks a hold that ends after expiry, allows one inside it, and blocks re-approval with an expired permit", async () => {
    const inv = await liveListing(app, vendor.token, admin.token);
    await request(app).patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`).set(bearer(vendor.token)).send({ mode: "managed" });
    expect((await putPermit(vendor.token, inv, { required: true, permitNumber: "P-77", authority: "Nagar Palika", validTo: dayPlus(40) })).status).toBe(200);

    const past = await hold(inv, dayPlus(10), dayPlus(45));
    expect(past.status).toBe(409);
    expect(past.body.error.code).toBe("PERMIT_EXPIRED");
    expect((await hold(inv, dayPlus(5), dayPlus(40))).status).toBe(201); // expiry day itself is covered

    // A permit that lapses later blocks approval (suspend → reinstate re-runs approval checks).
    await AssetPermit.updateOne({ _id: inv }, { $set: { validTo: dayPlus(-1) } });
    expect((await request(app).post(`/api/v1/admin/inventory/${inv}/decision`).set(bearer(admin.token)).send({ decision: "suspend", reason: "Permit check" })).status).toBe(200);
    const re = await request(app).post(`/api/v1/admin/inventory/${inv}/decision`).set(bearer(admin.token)).send({ decision: "reinstate", reason: "Back" });
    expect(re.status).toBe(409);
    expect(re.body.error.code).toBe("PERMIT_EXPIRED");

    // Declaring "not required" lifts the guard; listings with no declaration are never blocked.
    expect((await putPermit(vendor.token, inv, { required: false }, false)).status).toBe(200);
    expect((await request(app).post(`/api/v1/admin/inventory/${inv}/decision`).set(bearer(admin.token)).send({ decision: "reinstate", reason: "Back" })).status).toBe(200);
  });
});

describe("T-019 Expiry reminders and expiry exceptions", () => {
  it("reminds at 60/30/7 days once each, then on expiry alerts and raises an exception for a running booking", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(5), to: dayPlus(60) });
    // The permit is declared after the booking (so the booking predates it) and ends mid-campaign.
    expect((await putPermit(vendor.token, x.inv, { required: true, permitNumber: "P-ORAI-9", authority: "Nagar Palika Orai", validTo: dayPlus(35) })).status).toBe(200);

    const before = await Notification.countDocuments({ event: "permit.expiring" });
    await runPermitExpiry(new Date()); // 35 days left → inside the 60-day window only
    await runPermitExpiry(new Date()); // not sent twice
    const afterFirst = await Notification.countDocuments({ event: "permit.expiring" });
    expect(afterFirst).toBeGreaterThan(before);
    expect((await AssetPermit.findById(x.inv).lean())!.remindersSent).toEqual([60]);

    await runPermitExpiry(new Date(Date.now() + 30 * DAY)); // 5 days left → 30 and 7 together, one message
    expect((await AssetPermit.findById(x.inv).lean())!.remindersSent.sort()).toEqual([30, 60, 7].sort());
    expect(await AuditLog.countDocuments({ action: "permit.reminder", entityId: x.inv })).toBe(2);

    // Listed for Admin as expiring.
    const list = await request(app).get("/api/v1/admin/permits?state=expiring").set(bearer(admin.token));
    expect(list.body.data.map((p: { inventoryId: string }) => p.inventoryId)).toContain(x.inv);
    expect((await request(app).get("/api/v1/admin/permits").set(bearer(vendor.token))).status).toBe(403);

    await runPermitExpiry(new Date(Date.now() + 37 * DAY)); // expired; booking runs to day 60
    await runPermitExpiry(new Date(Date.now() + 38 * DAY)); // once only
    const issues = await Issue.find({ bookingId: x.bookingId, category: "site_unavailable" }).lean();
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ inventoryId: x.inv, raisedBy: "SYSTEM", status: "open" });
    expect(await AuditLog.countDocuments({ action: "permit.expired", entityId: x.inv })).toBe(1);
    expect(await Notification.countDocuments({ event: "permit.expired" })).toBeGreaterThan(0);
  });
});
