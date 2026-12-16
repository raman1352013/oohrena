import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { AuditLog } from "../src/models/audit-log.js";
import { VendorUser } from "../src/models/foundation.js";
import { AssetVerification } from "../src/models/asset-verification.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, declareSite, listingBody, png } from "./fixtures.js";

const { app, cfg } = testApp();
let admin: { token: string; userId: string };
let verifier: { token: string; userId: string };
let verifier2: { token: string; userId: string };
let vendor: { token: string; vendorId: string };

const V = "/api/v1/admin/verifications";
const ITEMS = ["photos", "location", "size", "permit", "ownership"];

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  verifier = await createStaff(app, cfg, "verifier");
  verifier2 = await createStaff(app, cfg, "verifier");
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
});

async function pendingListing() {
  const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody());
  expect(c.status).toBe(201);
  const id = c.body.data.inventoryId as string;
  await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
  await declareSite(app, vendor.token, id);
  expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token))).status).toBe(200);
  return id;
}
const start = (id: string, token = verifier.token, method = "desk") => request(app).post(`${V}/listings/${id}/rounds`).set(bearer(token)).send({ method });
const mark = (roundId: string, item: string, result: string, note?: string, token = verifier.token) =>
  request(app).patch(`${V}/rounds/${roundId}/checklist`).set(bearer(token)).send(note ? { item, result, note } : { item, result });
const decide = (roundId: string, body: Record<string, unknown>, token = verifier.token) => request(app).post(`${V}/rounds/${roundId}/decision`).set(bearer(token)).send(body);
const setSetting = (key: string, value: unknown) => request(app).put(`/api/v1/admin/settings/${key}`).set(bearer(admin.token)).send({ value, reason: "V1.13 test" });

describe("V1.13 verifier console", () => {
  it("queue lists pending listings with SLA due and risk flags; case shows declared data beside the evidence", async () => {
    const id = await pendingListing();
    const q = await request(app).get(`${V}/queue`).set(bearer(verifier.token));
    expect(q.status).toBe(200);
    const row = q.body.data.find((x: { inventoryId: string }) => x.inventoryId === id);
    expect(row.slaDue).toBeTruthy();
    expect(row.overdue).toBe(false);
    expect(row.risk).toContain("new_vendor");
    expect(row.openRound).toBeNull();

    const c = await request(app).get(`${V}/listings/${id}`).set(bearer(verifier.token));
    expect(c.status).toBe(200);
    expect(c.body.data.listing.photos).toHaveLength(1);
    expect(c.body.data.gps.state).toBe("captured");
    expect(c.body.data.permit.required).toBe(false);
    expect(c.body.data.owner.ownerType).toBe("self");
    expect(c.body.data.rejectReasons).toContain("photos_unclear");
    expect((await request(app).get(`${V}/listings/INV-HRD-999999`).set(bearer(verifier.token))).status).toBe(404);
  });

  it("client and vendor get 403; bad input 400", async () => {
    const id = await pendingListing();
    const client = await registerClient(app);
    expect((await request(app).get(`${V}/queue`).set(bearer(client.token))).status).toBe(403);
    expect((await request(app).get(`${V}/queue`).set(bearer(vendor.token))).status).toBe(403);
    expect((await start(id, verifier.token, "drone")).status).toBe(400);
    const r = await start(id);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((await mark(r.body.data.roundId, "photos", "fail")).status).toBe(400); // a fail needs a note
    expect((await mark(r.body.data.roundId, "weather", "pass")).status).toBe(400);
    expect((await decide(r.body.data.roundId, { result: "rejected", remarks: "Photos are blurry" })).status).toBe(400); // no reason code
    expect((await decide(r.body.data.roundId, { result: "rejected", reasonCode: "made_up", remarks: "Photos are blurry" })).status).toBe(400);
  });

  it("approve only after every item passes; sets the re-verification due date; audited", async () => {
    const id = await pendingListing();
    const r = await start(id);
    expect(r.body.data.checklist.map((c: { item: string }) => c.item)).toEqual(ITEMS);
    const roundId = r.body.data.roundId as string;
    expect((await start(id, verifier2.token)).status).toBe(409); // one open round at a time

    for (const item of ITEMS.slice(0, 4)) expect((await mark(roundId, item, "pass")).status).toBe(200);
    expect((await decide(roundId, { result: "approved" })).status).toBe(409);
    expect((await mark(roundId, "ownership", "pass", undefined, verifier2.token)).status).toBe(403); // not their round
    await mark(roundId, "ownership", "pass");

    const d = await decide(roundId, { result: "approved", indicativePrice: 60000 });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(d.body.data.listing.status).toBe("approved");
    expect(d.body.data.round.status).toBe("approved");
    const due = new Date(d.body.data.round.nextDue).getTime();
    expect(Math.round((due - Date.now()) / 86_400_000)).toBeGreaterThanOrEqual(89);
    expect(await AuditLog.exists({ action: "asset_verification.approved", entityId: roundId })).toBeTruthy();
    expect(await AuditLog.exists({ action: "inventory.approve", entityId: id })).toBeTruthy();

    expect((await mark(roundId, "photos", "pass")).status).toBe(409); // round closed
    // V1.17: a live listing now gets a re-verification round instead of a second first round.
    const again = await start(id);
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    expect(again.body.data.kind).toBe("reverify");
  });

  it("reject and correction need a listed reason code + comment; the vendor sees the reason", async () => {
    const id = await pendingListing();
    const r = await start(id);
    await mark(r.body.data.roundId, "photos", "fail", "Night photo missing");
    const d = await decide(r.body.data.roundId, { result: "correction_requested", reasonCode: "photos_unclear", remarks: "Add a clear day photo" });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(d.body.data.listing.status).toBe("correction_requested");
    const mine = await request(app).get(`/api/v1/vendors/me/inventory/${id}`).set(bearer(vendor.token));
    expect(mine.body.data.statusReason).toContain("Add a clear day photo");
    expect((await start(id)).status).toBe(409); // neither waiting for review nor live

    // Vendor resubmits → round 2 starts fresh.
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token))).status).toBe(200);
    const r2 = await start(id);
    expect(r2.status).toBe(201);
    expect(r2.body.data.roundNo).toBe(2);
    const rej = await decide(r2.body.data.roundId, { result: "rejected", reasonCode: "duplicate_site", remarks: "Same board as another listing" });
    expect(rej.body.data.listing.status).toBe("rejected");
  });

  it("a verifier on the vendor's team can't open a round (conflict of interest, 409)", async () => {
    const id = await pendingListing();
    await VendorUser.create({ _id: `VNU-T${Date.now()}`, vendorId: vendor.vendorId, userId: verifier2.userId, role: "manager" });
    const r = await start(id, verifier2.token);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/team/);
    await VendorUser.deleteMany({ userId: verifier2.userId });
  });

  it("old one-click approve cancels an open round; with verifier.checklist_required on it is refused (D11)", async () => {
    const id = await pendingListing();
    const r = await start(id);
    expect((await request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(admin.token)).send({ decision: "approve" })).status).toBe(200);
    expect((await AssetVerification.findById(r.body.data.roundId).lean())!.status).toBe("cancelled");

    const id2 = await pendingListing();
    expect((await setSetting("verifier.checklist_required", true)).status).toBe(200);
    const old = await request(app).post(`/api/v1/admin/inventory/${id2}/decision`).set(bearer(admin.token)).send({ decision: "approve" });
    expect(old.status).toBe(409);
    // Reject still works the old way.
    expect((await request(app).post(`/api/v1/admin/inventory/${id2}/decision`).set(bearer(admin.token)).send({ decision: "reject", reason: "Wrong site" })).status).toBe(200);
    expect((await setSetting("verifier.checklist_required", false)).status).toBe(200);
  });
});
