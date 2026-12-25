import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { matchMasterCity, statesForPin } from "@oohrena/shared";
import { Booking } from "../src/models/booking.js";
import { CityRollout } from "../src/models/city-rollout.js";
import { Campaign } from "../src/models/execution.js";
import { Vendor } from "../src/models/foundation.js";
import { Inventory } from "../src/models/inventory.js";
import { Lead } from "../src/models/lead.js";
import { AuditLog } from "../src/models/audit-log.js";
import { runCityLink } from "../src/services/city-link.js";
import { approvedVendor, bookedWorkOrder, declareSite, listingBody, png } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";

/** Priority 1, City Master linking: every record points at one city of the master; nothing is guessed. */
describe("City Master linking", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let director = "";
  let vendor: { token: string; vendorId: string };
  const A = () => bearer(admin);

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    director = (await createStaff(app, cfg, "director")).token;
    vendor = await approvedVendor(app, admin);
  }, 60_000);
  afterAll(stopTestDb);

  it("matches names without guessing: two states with the same city need a PIN or a state", () => {
    expect(matchMasterCity("  orai ")).toMatchObject({ status: "linked", match: { stateCode: "UP", city: "Orai" } });
    expect(matchMasterCity("Nowhere Nagar")).toEqual({ status: "unknown" });
    const two = matchMasterCity("Rampur");
    expect(two.status).toBe("ambiguous");
    expect(matchMasterCity("Rampur", { pin: "244901" })).toMatchObject({ status: "linked", match: { stateCode: "UP" } });
    expect(matchMasterCity("Rampur", { stateCode: "HP" })).toMatchObject({ status: "linked", match: { stateCode: "HP" } });
    expect(statesForPin("474001")).toEqual(["MP"]);
    // A city an admin added counts; one switched off doesn't.
    const row = { locationId: "LOC-000001", stateCode: "UP" as const, district: "Jalaun", city: "Nowhere Nagar", active: true };
    expect(matchMasterCity("nowhere  nagar", {}, [row])).toMatchObject({ status: "linked" });
    expect(matchMasterCity("Orai", {}, [{ ...row, city: "Orai", active: false }])).toEqual({ status: "unknown" });
  });

  it("new vendors, listings, inquiries, quotes, bookings, work orders and campaigns carry the city link", async () => {
    const b = await bookedWorkOrder(app, admin, vendor);
    const city = (await CityRollout.findOne({ cityKey: "gwalior" }).lean())!;
    expect(city).toMatchObject({ stateCode: "MP", status: "inactive", auto: true });
    expect((await Vendor.findById(vendor.vendorId).lean())!.cityId).toBe(city._id);
    expect((await Inventory.findById(b.inv).lean())!.cityId).toBe(city._id);
    expect((await Lead.findById(b.leadId).lean())!.cityIds).toEqual([city._id]);
    expect((await Booking.findById(b.bookingId).lean() as unknown as { cityIds: string[] }).cityIds).toEqual([city._id]);
    expect((await Campaign.findOne({ bookingId: b.bookingId }).lean() as unknown as { cityIds: string[] }).cityIds).toEqual([city._id]);
  });

  it("a listing with a city typed before 24 Dec can't be approved until it is linked", async () => {
    const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody({ city: "Konch", pin: "285205" }));
    expect(c.status).toBe(201);
    const id = c.body.data.inventoryId as string;
    await Inventory.updateOne({ _id: id }, { $set: { city: "Konch Khurd", cityId: null } });
    expect((await Inventory.findById(id).lean())!.cityId).toBeNull();
    await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendor.token)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" });
    await declareSite(app, vendor.token, id);
    expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token))).status).toBe(200);
    const no = await request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(A()).send({ decision: "approve" });
    expect(no.status).toBe(409);
    expect(no.body.error.message).toContain("city master");

    const before = (await request(app).get("/api/v1/admin/cities/links").set(A())).body.data;
    expect(before.unlinked.inventory).toBe(1);
    expect(before.records).toContainEqual(expect.objectContaining({ kind: "inventory", id, cityText: "Konch Khurd", reason: "unknown" }));

    // Linking to a name outside the master is refused; a reason is required; the old text stays in the audit log.
    const url = "/api/v1/admin/cities/links";
    expect((await request(app).post(url).set(A()).send({ kind: "inventory", id, stateCode: "UP", city: "Konch Khurd", reason: "Village near Konch" })).status).toBe(409);
    expect((await request(app).post(url).set(A()).send({ kind: "inventory", id, stateCode: "UP", city: "Konch" })).status).toBe(400);
    expect((await request(app).post(url).set(bearer(director)).send({ kind: "inventory", id, stateCode: "UP", city: "Konch", reason: "Village near Konch" })).status).toBe(403);
    expect((await request(app).post(url).set(A()).send({ kind: "inventory", id: "INV-HRD-999999", stateCode: "UP", city: "Konch", reason: "Village near Konch" })).status).toBe(404);
    const ok = await request(app).post(url).set(A()).send({ kind: "inventory", id, stateCode: "UP", city: "Konch", reason: "Village near Konch" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await Inventory.findById(id).lean()).toMatchObject({ city: "Konch", cityId: ok.body.data.cityId });
    expect(await AuditLog.findOne({ action: "city.link", entityId: id }).lean()).toMatchObject({ before: { city: "Konch Khurd" }, reason: "Village near Konch" });
    expect((await request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(A()).send({ decision: "approve" })).status).toBe(200);
  });

  it("the background job links old records once there is exactly one answer, and only then", async () => {
    const reg = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload({ city: "Rampur" }));
    const vendorId = reg.body.data.vendorId as string;
    expect((await Vendor.findById(vendorId).lean())!.cityId).toBeNull(); // UP or HP?
    // Records from before the link existed.
    await Promise.all([Inventory, Lead, Booking, Campaign].map((m) => (m as typeof Inventory).updateMany({}, { $unset: { cityId: 1, cityIds: 1 } }, { strict: false })));
    expect((await Lead.countDocuments({ "cityIds.0": { $exists: true } }))).toBe(0);
    const first = await runCityLink();
    expect(first.processedCount).toBeGreaterThanOrEqual(4);
    const city = (await CityRollout.findOne({ cityKey: "gwalior" }).lean())!;
    for (const m of [Lead, Booking, Campaign]) expect(await (m as typeof Lead).countDocuments({ cityIds: city._id }), m.modelName).toBe(1);
    expect((await Vendor.findById(vendorId).lean())!.cityId).toBeNull();
    expect((await runCityLink()).processedCount).toBe(0); // nothing left, nothing changed twice
    // The vendor's office address settles which Rampur.
    await Vendor.updateOne({ _id: vendorId }, { $set: { business: { officeAddress: { stateCode: "UP", pin: "244901", city: "Rampur" } } } });
    expect((await runCityLink()).processedCount).toBe(1);
    const linked = (await Vendor.findById(vendorId).lean())!.cityId!;
    expect(await CityRollout.findById(linked).lean()).toMatchObject({ stateCode: "UP", city: "Rampur" });
  });

  it("UAT-CC-01/03: a city is made by configuration, from the master, once", async () => {
    const url = "/api/v1/admin/cities";
    const bad = await request(app).post(url).set(A()).send({ stateCode: "MP", city: "Orai", status: "internal", reason: "Wrong state" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fieldErrors.city).toBeTruthy();
    const ok = await request(app).post(url).set(A()).send({ stateCode: "UP", city: "orai", status: "internal", reason: "First pilot city" });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ city: "Orai", status: "internal", auto: false });
    expect((await request(app).post(url).set(A()).send({ stateCode: "UP", city: "Orai", reason: "Again" })).status).toBe(409);
    // A row the system made is taken over by the person who sets the city up.
    const auto = (await CityRollout.findOne({ cityKey: "gwalior" }).lean())!;
    const taken = await request(app).post(url).set(A()).send({ stateCode: "MP", city: "Gwalior", status: "internal", reason: "Second city" });
    expect(taken.status).toBe(201);
    expect(taken.body.data).toMatchObject({ cityId: auto._id, auto: false, status: "internal" });
  });

  it("UAT-CC-02: a city opens only after a passed readiness review; each check comes from the records", async () => {
    const city = (await CityRollout.findOne({ cityKey: "gwalior" }).lean())!;
    const open = () => request(app).patch(`/api/v1/admin/cities/${city._id}/status`).set(A()).send({ status: "pilot", reason: "Start pilot" });
    expect((await open()).status).toBe(409);
    const ready = async (token = director) => (await request(app).get(`/api/v1/admin/cities/${city._id}/readiness`).set(bearer(token))).body.data;
    expect((await ready()).checks.filter((c: { ok: boolean }) => c.ok).map((c: { key: string }) => c.key)).toEqual(["vendors"]);

    // A review while things are missing is recorded as not passed, and the city stays closed.
    const review = (o: object = {}) => request(app).post(`/api/v1/admin/cities/${city._id}/readiness`).set(bearer(director)).send({ process: true, support: true, note: "Checked with the team", ...o });
    const early = await review();
    expect(early.status).toBe(200);
    expect(early.body.data.review.passed).toBe(false);
    expect((await open()).status).toBe(409);

    const person = async (role: string, cityIds: string[] | null) => {
      const r = await request(app).post("/api/v1/admin/users").set(A()).send({ fullName: `Gwalior ${role}`, email: `${role}${Math.random().toString(36).slice(2)}@example.test`, mobile: `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, role, cityIds });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.data.user.userId as string;
    };
    const verifier = await person("verifier", [city._id]);
    const orai = (await CityRollout.findOne({ cityKey: "orai" }).lean())!;
    const other = await person("city_manager", [orai._id]);
    const manager = await person("city_manager", [city._id]);
    const setManager = (userId: string | null) => request(app).put(`/api/v1/admin/cities/${city._id}/manager`).set(A()).send({ userId, reason: "City manager" });
    expect((await setManager(other)).status).toBe(409); // manages another city
    expect((await setManager(verifier)).status).toBe(409); // not a manager
    expect((await setManager(manager)).body.data).toMatchObject({ managerId: manager, managerName: "Gwalior city_manager" });
    expect((await request(app).post("/api/v1/admin/locations").set(A()).send({ stateCode: "MP", district: "Gwalior", city: "Gwalior", area: "Phoolbagh" })).status).toBe(201);

    const done = await review();
    expect(done.body.data.review).toMatchObject({ passed: true, note: "Checked with the team" });
    const opened = await open();
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    expect(opened.body.data.status).toBe("pilot");
    expect(await AuditLog.countDocuments({ action: "city.readiness", entityId: city._id })).toBe(2);
    expect((await request(app).post(`/api/v1/admin/cities/${city._id}/readiness`).set(bearer(vendor.token)).send({ process: true, support: true, note: "no" })).status).toBe(403);
  });
});
