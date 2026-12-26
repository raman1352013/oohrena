import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { dayText } from "@oohrena/shared";
import { AuditLog } from "../src/models/audit-log.js";
import { AssetReverify } from "../src/models/asset-reverify.js";
import { Booking } from "../src/models/booking.js";
import { Inventory, InventoryHistory } from "../src/models/inventory.js";
import { Notification } from "../src/models/notification.js";
import { runReverification } from "../src/services/reverification.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approvedVendor, bookedWorkOrder, dayPlus, liveListing, png } from "./fixtures.js";

const { app, cfg } = testApp();
let admin: { token: string; userId: string };
let verifier: { token: string; userId: string };
let vendor: { token: string; vendorId: string };
let other: { token: string; vendorId: string };

const DAY = 86_400_000;
const V = "/api/v1/admin/verifications";
const MINE = "/api/v1/vendors/me/inventory";
const ITEMS = ["photos", "location", "size", "permit", "ownership"];
/** Today in IST as YYYY-MM-DD, plus n days (matches the server's todayIST + cycle). */
const istDay = (n = 0) => new Date(Date.now() + 5.5 * 3600_000 + n * DAY).toISOString().slice(0, 10);
const dueOf = async (id: string) => {
  const s = await AssetReverify.findById(id).lean();
  return s?.dueOn ? s.dueOn.toISOString().slice(0, 10) : null;
};
const setDue = (id: string, n: number) => AssetReverify.updateOne({ _id: id }, { $set: { dueOn: new Date(Date.parse(`${istDay(n)}T00:00:00Z`)), remindersSent: [] } });

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  verifier = await createStaff(app, cfg, "verifier");
  vendor = await approvedVendor(app, admin.token);
  other = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
});

const startRound = (id: string, token = verifier.token) => request(app).post(`${V}/listings/${id}/rounds`).set(bearer(token)).send({ method: "desk" });
const mark = (roundId: string, item: string, result = "pass") => request(app).patch(`${V}/rounds/${roundId}/checklist`).set(bearer(verifier.token)).send({ item, result });
const decide = (roundId: string, body: Record<string, unknown>) => request(app).post(`${V}/rounds/${roundId}/decision`).set(bearer(verifier.token)).send(body);
const askVendor = (id: string, token = vendor.token, body: Record<string, unknown> = {}) => request(app).post(`${MINE}/${id}/reverification-request`).set(bearer(token)).send(body);

describe("V1.17 re-verification", () => {
  it("approval sets the due date (today + reverify.cycle_days); the vendor sees it; Admin's queue holds only due, asked or expired listings", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    expect(await dueOf(id)).toBe(istDay(90));

    const mine = await request(app).get(`${MINE}/reverification`).set(bearer(vendor.token));
    expect(mine.status).toBe(200);
    const row = mine.body.data.items.find((x: { inventoryId: string }) => x.inventoryId === id);
    expect(row).toMatchObject({ dueOn: istDay(90), daysLeft: 90, state: "scheduled", requestedAt: null });
    expect(mine.body.data.cycleDays).toBe(90);
    // Another vendor never sees it.
    const theirs = await request(app).get(`${MINE}/reverification`).set(bearer(other.token));
    expect(theirs.body.data.items.map((x: { inventoryId: string }) => x.inventoryId)).not.toContain(id);

    const q1 = await request(app).get(`${V}/reverification`).set(bearer(verifier.token));
    expect(q1.status).toBe(200);
    expect(q1.body.data.items.map((x: { inventoryId: string }) => x.inventoryId)).not.toContain(id);
    await setDue(id, 10);
    const q2 = await request(app).get(`${V}/reverification`).set(bearer(verifier.token));
    expect(q2.body.data.items.find((x: { inventoryId: string }) => x.inventoryId === id)).toMatchObject({ state: "due_soon", daysLeft: 10 });
  });

  it("client and vendor get 403 on Admin's queue; vendor routes refuse staff and other vendors", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    const client = await registerClient(app);
    expect((await request(app).get(`${V}/reverification`).set(bearer(client.token))).status).toBe(403);
    expect((await request(app).get(`${V}/reverification`).set(bearer(vendor.token))).status).toBe(403);
    expect((await askVendor(id, other.token)).status).toBe(404); // another vendor's listing
    expect((await askVendor("INV-HRD-999999")).status).toBe(404);
    expect((await askVendor(id, vendor.token, { note: "x", extra: 1 })).status).toBe(400);
    expect((await request(app).post(`${V}/reverification/start-cycle`).set(bearer(verifier.token)).send({ reason: "Start all cycles" })).status).toBe(403);
  });

  it("reminders at 30 / 14 / 7 / 1 days: each window once per due date, audited (AT-INV-11)", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    const before = await Notification.countDocuments({ event: "reverify.due" });
    await runReverification(new Date(Date.now() + 65 * DAY)); // 25 days left → the 30-day window
    await runReverification(new Date(Date.now() + 65 * DAY)); // not twice
    expect((await AssetReverify.findById(id).lean())!.remindersSent).toEqual([30]);
    expect(await Notification.countDocuments({ event: "reverify.due" })).toBeGreaterThan(before);

    await runReverification(new Date(Date.now() + 84 * DAY)); // 6 days left → 14 and 7 together, one reminder
    expect([...(await AssetReverify.findById(id).lean())!.remindersSent].sort((a, b) => a - b)).toEqual([7, 14, 30]);
    expect(await AuditLog.countDocuments({ action: "reverify.reminder", entityId: id })).toBe(2);
    expect((await Inventory.findById(id).lean())!.status).toBe("approved"); // still live before the date
  });

  it("past the due date the listing expires: out of search, history + audit, running bookings untouched; resubmit and approve starts a new cycle (AT-INV-12)", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor, { from: dayPlus(10), to: dayPlus(120) });
    const bookingBefore = (await Booking.findById(x.bookingId).lean())!.status;
    expect((await request(app).get(`/api/v1/inventory/${x.inv}`)).status).toBe(200);

    await runReverification(new Date(Date.now() + 91 * DAY));
    await runReverification(new Date(Date.now() + 92 * DAY)); // once only
    const inv = (await Inventory.findById(x.inv).lean())!;
    expect(inv.status).toBe("expired");
    expect(inv.statusReason).toBe(`Re-verification was due on ${dayText(istDay(90))}`);
    expect(await InventoryHistory.countDocuments({ inventoryId: x.inv, field: "status", new: "expired", reason: inv.statusReason })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "reverify.expired", entityId: x.inv })).toBe(1);
    expect((await Booking.findById(x.bookingId).lean())!.status).toBe(bookingBefore);
    expect((await request(app).get(`/api/v1/inventory/${x.inv}`)).status).toBe(404);

    // Vendor sees why; Admin's queue lists it as expired.
    const mine = await request(app).get(`${MINE}/reverification`).set(bearer(vendor.token));
    expect(mine.body.data.items.find((i: { inventoryId: string }) => i.inventoryId === x.inv)).toMatchObject({ state: "expired", listingStatus: "expired" });
    const q = await request(app).get(`${V}/reverification`).set(bearer(admin.token));
    expect(q.body.data.items.find((i: { inventoryId: string }) => i.inventoryId === x.inv)?.state).toBe("expired");
    // An expired listing can't be asked for (it is resubmitted instead).
    expect((await askVendor(x.inv)).status).toBe(409);

    // Fresh photo, resubmit, approve → live again with a new due date and the expiry cleared.
    expect((await request(app).post(`${MINE}/${x.inv}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "n.png", contentType: "image/png" })).status).toBe(201);
    expect((await request(app).post(`${MINE}/${x.inv}/submit`).set(bearer(vendor.token))).status).toBe(200);
    expect((await request(app).post(`/api/v1/admin/inventory/${x.inv}/decision`).set(bearer(admin.token)).send({ decision: "approve" })).status).toBe(200);
    const s = (await AssetReverify.findById(x.inv).lean())!;
    expect(s.expiredFor).toBeNull();
    expect(s.remindersSent).toEqual([]);
    expect(await dueOf(x.inv)).toBe(istDay(90));
  });

  it("vendor asks for re-verification once; the listing stays live; verifier re-verifies it and a pass starts a new cycle", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    await setDue(id, 12);
    const a = await askVendor(id, vendor.token, { note: "New photos uploaded" });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.data).toMatchObject({ requestSource: "vendor", requestReason: "New photos uploaded" });
    expect((await askVendor(id)).status).toBe(409); // already asked
    expect(await AuditLog.countDocuments({ action: "reverify.request", entityId: id })).toBe(1);

    const r = await startRound(id);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data.kind).toBe("reverify");
    expect((await Inventory.findById(id).lean())!.status).toBe("approved"); // stays live while it runs
    expect((await request(app).get(`/api/v1/inventory/${id}`)).status).toBe(200);
    const roundId = r.body.data.roundId as string;
    for (const item of ITEMS) expect((await mark(roundId, item)).status).toBe(200);
    expect((await decide(roundId, { result: "rejected", reasonCode: "photos_unclear", remarks: "Blurry photos" })).status).toBe(409);
    const d = await decide(roundId, { result: "approved" });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(d.body.data.round.nextDue).toBe(istDay(90));
    expect((await Inventory.findById(id).lean())!.status).toBe("approved");
    const s = (await AssetReverify.findById(id).lean())!;
    expect(s.requestedAt).toBeNull();
    expect(s.lastRoundId).toBe(roundId);
    expect(await dueOf(id)).toBe(istDay(90));
  });

  it("a correction keeps the due date and tells the vendor what to fix", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    await setDue(id, 5);
    const r = await startRound(id);
    const roundId = r.body.data.roundId as string;
    await mark(roundId, "photos", "fail").then(() => request(app).patch(`${V}/rounds/${roundId}/checklist`).set(bearer(verifier.token)).send({ item: "photos", result: "fail", note: "Night photo missing" }));
    expect((await decide(roundId, { result: "correction_requested", remarks: "Add a night photo" })).status).toBe(400); // reason code needed
    const before = await Notification.countDocuments({ event: "reverify.correction" });
    const d = await decide(roundId, { result: "correction_requested", reasonCode: "photos_unclear", remarks: "Add a night photo" });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(await dueOf(id)).toBe(istDay(5));
    expect((await Inventory.findById(id).lean())!.status).toBe("approved");
    expect(await Notification.countDocuments({ event: "reverify.correction" })).toBeGreaterThan(before);
    const mine = await request(app).get(`${MINE}/reverification`).set(bearer(vendor.token));
    expect(mine.body.data.items.find((i: { inventoryId: string }) => i.inventoryId === id).lastRound).toMatchObject({ result: "correction_requested", remarks: "Add a night photo" });
    // The vendor can ask again after fixing it.
    expect((await askVendor(id)).status).toBe(200);
  });

  it("past the due date an open re-verification round is cancelled with the expiry", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    await setDue(id, 3);
    const r = await startRound(id);
    const roundId = r.body.data.roundId as string;
    await runReverification(new Date(Date.now() + 5 * DAY));
    expect((await Inventory.findById(id).lean())!.status).toBe("expired");
    expect((await mark(roundId, "photos")).status).toBe(409);
  });

  it("Admin asks for re-verification with a reason (e.g. a buyer complaint) and starts the cycle for listings approved before V1.17", async () => {
    const id = await liveListing(app, vendor.token, admin.token);
    expect((await request(app).post(`${V}/listings/${id}/reverification-request`).set(bearer(admin.token)).send({})).status).toBe(400);
    expect((await request(app).post(`${V}/listings/INV-HRD-999999/reverification-request`).set(bearer(admin.token)).send({ reason: "Buyer complaint" })).status).toBe(404);
    const a = await request(app).post(`${V}/listings/${id}/reverification-request`).set(bearer(admin.token)).send({ reason: "Buyer says the board is torn" });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.data).toMatchObject({ requestSource: "admin", requestReason: "Buyer says the board is torn" });
    const q = await request(app).get(`${V}/reverification`).set(bearer(verifier.token));
    expect(q.body.data.items.map((i: { inventoryId: string }) => i.inventoryId)).toContain(id);

    // A listing approved before V1.17 has no schedule.
    const legacy = await liveListing(app, vendor.token, admin.token);
    await AssetReverify.deleteOne({ _id: legacy });
    const before = await request(app).get(`${V}/reverification`).set(bearer(admin.token));
    expect(before.body.data.withoutDate).toBeGreaterThanOrEqual(1);
    expect((await request(app).post(`${V}/reverification/start-cycle`).set(bearer(admin.token)).send({ reason: "x" })).status).toBe(400);
    const s = await request(app).post(`${V}/reverification/start-cycle`).set(bearer(admin.token)).send({ reason: "Start re-verification for older listings" });
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(s.body.data.started).toBeGreaterThanOrEqual(1);
    expect(await dueOf(legacy)).toBe(istDay(90));
    expect(await dueOf(id)).toBe(istDay(90)); // an existing date is not moved
    expect((await request(app).get(`${V}/reverification`).set(bearer(admin.token))).body.data.withoutDate).toBe(0);
    expect(await AuditLog.countDocuments({ action: "reverify.cycle_start" })).toBe(1);
  });
});
