import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SYSTEM_SETTINGS, SETTING_MINIMUMS, atLeastMinimum, type ApprovalItem, type SystemSettingItem } from "@oohrena/shared";
import { AllClear } from "../src/models/all-clear.js";
import { Proof } from "../src/models/execution.js";
import { Inventory } from "../src/models/inventory.js";
import { AssetOwnership } from "../src/models/partner-network.js";
import { SystemSetting } from "../src/models/settings.js";
import { getSetting } from "../src/services/settings.js";
import { approvedVendor, approveInstallation, bookedWorkOrder, installationProof } from "./fixtures.js";
import { bearer, createStaff, overrideSettings, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** Module 11 and Mandate 3.5: approved proof minimums hold, and nobody decides on their own evidence (UAT-RR-02). */
describe("proof rules", () => {
  const { app, cfg } = testApp();
  let admin: { token: string; userId: string };
  let admin2: { token: string; userId: string };
  let vendor: { token: string; vendorId: string };
  const put = (key: string, value: unknown) => request(app).put(`/api/v1/admin/settings/${key}`).set(bearer(admin.token)).send({ value, reason: "Test change" });
  const queue = async (token: string) => (await request(app).get("/api/v1/management/approvals?mine=false").set(bearer(token))).body.data.items as ApprovalItem[];

  beforeAll(async () => {
    await startTestDb();
    admin = await createStaff(app, cfg, "admin");
    admin2 = await createStaff(app, cfg, "admin");
    vendor = await approvedVendor(app, admin.token);
  });
  afterAll(stopTestDb);

  it("the approved minimums can be raised, never lowered", async () => {
    for (const [key, min] of Object.entries(SETTING_MINIMUMS)) {
      expect((DEFAULT_SYSTEM_SETTINGS as Record<string, unknown>)[key], key).toBe(min);
      for (const bad of [min! - 1, 0, -1, "9", 2.5, null]) expect((await put(key, bad)).status, `${key} ${String(bad)}`).toBe(400);
      expect((await put(key, min! + 1)).status).toBe(200);
      expect((await put(key, min)).status).toBe(200);
    }
    expect((await put("quote.valid_days", 3)).status).toBe(200); // other settings are free
    expect(atLeastMinimum("quote.valid_days", 1)).toBe(1);
  });

  it("a lower value stored earlier counts as the minimum, on the screen and in the check", async () => {
    await overrideSettings({ "proof.layer1.min_before_photos": 1, "proof.layer1.min_after_photos": 1, "proof.layer2.window_days": 7 });
    expect((await SystemSetting.findById("proof.layer2.window_days").lean())!.value).toBe(7);
    expect([await getSetting("proof.layer1.min_before_photos"), await getSetting("proof.layer1.min_after_photos"), await getSetting("proof.layer2.window_days")]).toEqual([2, 3, 10]);
    const shown = (await request(app).get("/api/v1/admin/settings").set(bearer(admin.token))).body.data as SystemSettingItem[];
    expect(shown.find((s) => s.key === "proof.layer2.window_days")!.value).toBe(10);
    const x = await bookedWorkOrder(app, admin.token, vendor);
    expect((await installationProof(app, vendor.token, x.woId, x.inv, {}, { before: 1, after: 1 })).status).toBe(400);
  });

  it("an Admin who uploaded the installation proof can't decide it; another Admin can", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const p = await installationProof(app, admin.token, x.woId, x.inv);
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    const id = p.body.data.submissionId as string;
    expect((await approveInstallation(app, admin.token, id)).status).toBe(403);
    expect((await request(app).post(`/api/v1/admin/installation-proofs/${id}/decision`).set(bearer(admin.token)).send({ decision: "correction", reason: "Blurred" })).status).toBe(403);
    expect((await queue(admin.token)).find((i) => i.id === id)).toMatchObject({ canDecide: false, blockedBy: "Your own request; someone else decides" });
    expect((await approveInstallation(app, admin2.token, id)).status).toBe(200);
    expect(await Proof.countDocuments({ submissionId: id, status: "verified", verifiedBy: admin2.userId })).toBe(5);

    // All Clear sent by staff on the vendor's behalf: same rule.
    const alc = (await AllClear.findOne({ workOrderId: x.woId }).lean())!;
    let r = request(app).post(`/api/v1/all-clears/${alc._id}/submit`).set(bearer(admin.token));
    for (const [k, v] of Object.entries({ creativeAsAgreed: "true", visibleFromRoad: "true", noDamageOrTampering: "true", structureAndLighting: "true", noDisputePending: "true", declarantName: "Suresh Gupta", declaration: "true", onBehalfReason: "Vendor has no phone today" })) r = r.field(k, v);
    const { png } = await import("./fixtures.js");
    const sent = await r.attach("photos", png(Math.random()), { filename: "a.png", contentType: "image/png" });
    expect(sent.status, JSON.stringify(sent.body)).toBeLessThan(300);
    const decide = (t: string) => request(app).post(`/api/v1/all-clears/${alc._id}/decision`).set(bearer(t)).send({ decision: "verify", reason: "Photos are fine" });
    expect((await decide(admin.token)).status).toBe(403);
    expect((await queue(admin.token)).find((i) => i.id === alc._id)).toMatchObject({ canDecide: false });
    expect((await decide(admin2.token)).status).toBe(200);
  });

  it("the same for a listing and a site ownership declaration", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    await Inventory.updateOne({ _id: x.inv }, { $set: { status: "pending", createdBy: admin.userId } });
    const approve = (t: string) => request(app).post(`/api/v1/admin/inventory/${x.inv}/decision`).set(bearer(t)).send({ decision: "approve" });
    expect((await approve(admin.token)).status).toBe(403);
    expect((await approve(admin2.token)).status).toBe(200);
    await AssetOwnership.updateOne({ _id: x.inv }, { $set: { status: "declared", declaredBy: admin.userId } });
    const verify = (t: string) => request(app).post(`/api/v1/asset-ownership/${x.inv}/verify`).set(bearer(t)).send({ result: "verified" });
    expect((await verify(admin.token)).status).toBe(403);
    expect((await verify(admin2.token)).status).toBe(200);
  });
});
