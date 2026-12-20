import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AssetOwnership } from "../src/models/partner-network.js";
import { SystemSetting } from "../src/models/settings.js";
import { AuditLog } from "../src/models/audit-log.js";
import { initSettings } from "../src/services/settings.js";
import { approvedVendor, liveListing } from "./fixtures.js";
import { bearer, createStaff, overrideSettings, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

const { app, cfg } = testApp();
let admin = "";

beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
});
afterAll(stopTestDb);

describe("F7 pilot cities come from the rollout data", () => {
  it("public list shows only Pilot and Public cities; adding Orai as Pilot shows it", async () => {
    const before = (await request(app).get("/api/v1/cities/rollout")).body.data as { city: string }[];
    expect(before.some((c) => c.city === "Orai")).toBe(false);
    await overrideSettings({ "city.readiness_required": false }); // the review itself is covered in city-link.test.ts
    await request(app).post("/api/v1/admin/cities").set(bearer(admin)).send({ stateCode: "UP", city: "Orai", status: "pilot", reason: "Orai pilot launch" });
    await request(app).post("/api/v1/admin/cities").set(bearer(admin)).send({ stateCode: "UP", city: "Kanpur", status: "internal", reason: "Testing internally" });
    const after = (await request(app).get("/api/v1/cities/rollout")).body.data as { city: string; status: string }[];
    expect(after).toContainEqual(expect.objectContaining({ city: "Orai", status: "pilot" }));
    expect(after.some((c) => c.city === "Kanpur")).toBe(false);
  });
});

describe("F7 live listings without an ownership declaration", () => {
  it("lists approved sites with no declaration for staff, not for vendors or clients", async () => {
    const vendor = await approvedVendor(app, admin);
    const inv = await liveListing(app, vendor.token, admin);
    const ids = async () => ((await request(app).get("/api/v1/asset-ownership/undeclared").set(bearer(admin))).body.data as { inventoryId: string }[]).map((x) => x.inventoryId);
    expect(await ids()).not.toContain(inv); // declared before approval (T-015)
    await AssetOwnership.deleteOne({ _id: inv }); // as if approved before the gate existed
    expect(await ids()).toContain(inv);
    expect((await request(app).get("/api/v1/asset-ownership/undeclared").set(bearer(vendor.token))).status).toBe(404);
    const c = await registerClient(app);
    expect((await request(app).get("/api/v1/asset-ownership/undeclared").set(bearer(c.token))).status).toBe(403);
  });
});

describe("F8 settings drift", () => {
  it("lists unknown keys and values that differ from the code; unknown keys can be removed with a reason, known ones can't", async () => {
    await initSettings();
    await SystemSetting.create({ _id: "verification.l1_min_before", key: "verification.l1_min_before", value: 2, version: 1, effectiveFrom: new Date(), changedBy: "SYSTEM" });
    await SystemSetting.updateOne({ _id: "proof.layer1.min_before_photos" }, { $set: { value: 1 } });

    const d = (await request(app).get("/api/v1/admin/settings/drift").set(bearer(admin))).body.data;
    expect(d.unknown).toContainEqual(expect.objectContaining({ key: "verification.l1_min_before" }));
    expect(d.differs).toContainEqual(expect.objectContaining({ key: "proof.layer1.min_before_photos", value: 1, codeDefault: 2 }));

    expect((await request(app).delete("/api/v1/admin/settings/verification.l1_min_before").set(bearer(admin)).send({})).status).toBe(400);
    expect((await request(app).delete("/api/v1/admin/settings/proof.layer1.min_before_photos").set(bearer(admin)).send({ reason: "Try known" })).status).toBe(400);
    const del = await request(app).delete("/api/v1/admin/settings/verification.l1_min_before").set(bearer(admin)).send({ reason: "Leftover of reverted 10 Dec commit" });
    expect(del.status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "setting.remove_unknown", entityId: "verification.l1_min_before" })).toBe(1);
    const d2 = (await request(app).get("/api/v1/admin/settings/drift").set(bearer(admin))).body.data;
    expect(d2.unknown.some((u: { key: string }) => u.key === "verification.l1_min_before")).toBe(false);

    const c = await registerClient(app);
    expect((await request(app).get("/api/v1/admin/settings/drift").set(bearer(c.token))).status).toBe(403);
  });
});
