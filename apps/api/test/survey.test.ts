import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_SURVEY_PHOTOS, type ApprovalQueue, type MyDay, type SurveyDetail, type SurveyItem } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Inventory } from "../src/models/inventory.js";
import { Notification } from "../src/models/notification.js";
import { SiteGps } from "../src/models/site-gps.js";
import { SiteSurvey } from "../src/models/survey.js";
import { approvedVendor, png } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { GWALIOR, JHANSI, limitedStaff } from "./two-cities.js";

/** P3B-4 site survey by field staff: Mandate Part 7 step 9, EMP-006, gate G5 (vendor → several sites → survey → verification). */
describe("site surveys", () => {
  const { app, cfg } = testApp();
  type Person = { token: string; userId: string };
  let admin: Person, verifier: Person, field: Person, farField: Person;
  let vendor: { token: string; vendorId: string };
  let survey = "", siteId = "";
  const post = (url: string, token: string, body: object = {}) => request(app).post(`/api/v1${url}`).set(bearer(token)).send(body);
  const get = (url: string, token: string) => request(app).get(`/api/v1${url}`).set(bearer(token));
  const site = (o: Record<string, unknown> = {}) => ({
    category: "hoarding", title: "Station Road Hoarding", city: "Gwalior", locality: "Station Road", address: "Near Gwalior Railway Station", pin: "474002",
    lat: 26.21, lng: 78.18, rate: 45000, pricingUnit: "per_month", attributes: { widthFt: 40, heightFt: 20 }, ...o,
  });
  const photo = (id: string, token: string, n: number, kind = "day") =>
    request(app).post(`/api/v1/surveys/${id}/photos`).set(bearer(token)).field("kind", kind).attach("photos", png(1000 + n), { filename: `site-${n}.png`, contentType: "image/png" });
  const gps = (id: string, token: string, accuracyM = 8) => request(app).put(`/api/v1/surveys/${id}/gps`).set(bearer(token)).send({ lat: 26.2105, lng: 78.1802, accuracyM });

  beforeAll(async () => {
    await startTestDb();
    const gwalior = await cityRowFor(GWALIOR);
    const jhansi = await cityRowFor(JHANSI);
    admin = await createStaff(app, cfg, "admin");
    verifier = await createStaff(app, cfg, "verifier");
    field = await limitedStaff(app, cfg, "field_executive", [gwalior]);
    farField = await limitedStaff(app, cfg, "field_executive", [jhansi]);
    vendor = await approvedVendor(app, admin.token);
  });
  afterAll(stopTestDb);

  it("a field executive starts a survey of a new site for a vendor in their city", async () => {
    expect((await post("/surveys", field.token, { vendorId: vendor.vendorId })).status).toBe(400);
    expect((await post("/surveys", field.token, { vendorId: "VND-999999", site: site() })).status).toBe(400);
    const wrong = await post("/surveys", field.token, { vendorId: vendor.vendorId, site: site({ rate: 0, title: "" }) });
    expect(wrong.status).toBe(400);
    expect(Object.keys(wrong.body.error.details.fieldErrors).sort()).toEqual(["site", "site.rate", "site.title"]);
    // Another city's field executive can't survey this vendor (the vendor doesn't exist for them).
    expect((await post("/surveys", farField.token, { vendorId: vendor.vendorId, site: site() })).status).toBe(404);
    expect((await post("/surveys", vendor.token, { vendorId: vendor.vendorId, site: site() })).status).toBe(403);
    expect((await post("/surveys", verifier.token, { vendorId: vendor.vendorId, site: site() })).status).toBe(403);

    const picks = await get("/surveys/vendors?q=Test Media", field.token);
    expect(picks.status).toBe(200);
    expect(picks.body.data.map((v: { vendorId: string }) => v.vendorId)).toContain(vendor.vendorId);

    const r = await post("/surveys", field.token, { vendorId: vendor.vendorId, site: site(), metWith: "Ram (owner)" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const s = r.body.data as SurveyDetail;
    survey = s.surveyId;
    expect(survey).toMatch(/^SRV-\d{4}-\d{6}$/);
    expect(s).toMatchObject({ status: "draft", vendorId: vendor.vendorId, inventoryId: null, title: "Station Road Hoarding", actions: ["edit", "submit", "cancel"] });
    expect(s.problems).toEqual(["Capture the location at the site", "Add at least one photo"]);
  });

  it("submit needs a device location good enough and a photo", async () => {
    const early = await post(`/surveys/${survey}/submit`, field.token);
    expect(early.status).toBe(409);
    expect(early.body.error.message).toMatch(/location/);
    expect((await gps(survey, field.token, 60)).status).toBe(400);
    const g = await gps(survey, field.token);
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    // The pin of the new site is the one taken at the site.
    expect((g.body.data as SurveyDetail).site).toMatchObject({ lat: 26.2105, lng: 78.1802 });
    expect((await photo(survey, field.token, 1)).status).toBe(201);
    expect((await photo(survey, field.token, 2, "sideways")).status).toBe(400);
    expect((await photo(survey, field.token, 3, "night")).status).toBe(201);
    // Only the surveyor works on it; another field executive or a vendor can't even see it.
    expect((await gps(survey, admin.token)).status).toBe(403);
    expect((await get(`/surveys/${survey}`, farField.token)).status).toBe(404);
    expect((await get(`/surveys/${survey}`, vendor.token)).status).toBe(403);
    expect((await get(`/surveys/${survey}`, verifier.token)).status).toBe(200);
    const sub = await post(`/surveys/${survey}/submit`, field.token);
    expect(sub.status, JSON.stringify(sub.body)).toBe(200);
    expect(sub.body.data).toMatchObject({ status: "submitted", photoCount: 2, actions: [] });
    expect((await request(app).patch(`/api/v1/surveys/${survey}`).set(bearer(field.token)).send({ notes: "late change" })).status).toBe(409);
    expect((await photo(survey, field.token, 4)).status).toBe(409);
  });

  it("somebody else accepts it: the new site gets its Site ID as the vendor's draft, with the survey's photos and location", async () => {
    const queue = (await get("/management/approvals", verifier.token)).body.data as ApprovalQueue;
    expect(queue.items.some((i) => i.type === "survey" && i.id === survey)).toBe(true);
    expect((await post(`/surveys/${survey}/decision`, field.token, { decision: "accept" })).status).toBe(403);
    const before = await Inventory.countDocuments();
    const r = await post(`/surveys/${survey}/decision`, verifier.token, { decision: "accept" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const s = r.body.data as SurveyDetail;
    expect(s.status).toBe("accepted");
    siteId = s.inventoryId!;
    expect(siteId).toMatch(/^INV-HRD-\d{6}$/);
    expect(await Inventory.countDocuments()).toBe(before + 1);
    const listing = (await Inventory.findById(siteId).lean())!;
    expect(listing).toMatchObject({ vendorId: vendor.vendorId, status: "draft", title: "Station Road Hoarding", createdBy: field.userId });
    expect(listing.photos.map((p) => p.kind)).toEqual(["day", "night"]);
    expect(listing.location!.coordinates).toEqual([78.1802, 26.2105]);
    expect(await SiteGps.findById(siteId).lean()).toMatchObject({ source: "device", accuracyM: 8, capturedBy: field.userId });
    expect(await AuditLog.countDocuments({ action: "survey.accept", entityId: survey })).toBe(1);
    expect(await Notification.countDocuments({ event: "survey.accepted" })).toBeGreaterThanOrEqual(1);
    // The vendor owns it: it is in their inventory as a draft to complete and send for verification.
    const mine = await get("/vendors/me/inventory", vendor.token);
    expect(JSON.stringify(mine.body.data)).toContain(siteId);
    // Deciding twice is refused.
    expect((await post(`/surveys/${survey}/decision`, verifier.token, { decision: "accept" })).status).toBe(409);
  });

  it("a returned survey is corrected and sent again; another look at an existing site creates nothing new", async () => {
    const second = (await post("/surveys", field.token, { vendorId: vendor.vendorId, site: site({ title: "Bus Stand Unipole", category: "unipole", lat: 26.22, lng: 78.19 }) })).body.data.surveyId as string;
    await gps(second, field.token);
    await photo(second, field.token, 5);
    expect((await post(`/surveys/${second}/submit`, field.token)).status).toBe(200);
    expect((await post(`/surveys/${second}/decision`, verifier.token, { decision: "return" })).status).toBe(400);
    const back = await post(`/surveys/${second}/decision`, verifier.token, { decision: "return", reason: "Photo doesn't show the structure" });
    expect(back.body.data).toMatchObject({ status: "returned", reason: "Photo doesn't show the structure" });
    expect((await photo(second, field.token, 6, "far")).status).toBe(201);
    expect((await post(`/surveys/${second}/submit`, field.token)).body.data.status).toBe("submitted");

    // Another look at the site created above. One survey per site and day: the one that created it counts for today.
    expect((await post("/surveys", field.token, { vendorId: vendor.vendorId, inventoryId: "INV-HRD-999999" })).status).toBe(400);
    expect((await post("/surveys", field.token, { vendorId: vendor.vendorId, inventoryId: siteId })).status).toBe(400);
    await SiteSurvey.updateOne({ _id: survey }, { $set: { surveyDay: "2026-01-01" } });
    const again = await post("/surveys", field.token, { vendorId: vendor.vendorId, inventoryId: siteId, notes: "Checked the flex after the storm" });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    const look = again.body.data.surveyId as string;
    expect((await post("/surveys", field.token, { vendorId: vendor.vendorId, inventoryId: siteId })).status).toBe(400);
    expect((await request(app).patch(`/api/v1/surveys/${look}`).set(bearer(field.token)).send({ site: site() })).status).toBe(400);
    await gps(look, field.token);
    await photo(look, field.token, 7);
    expect((await post(`/surveys/${look}/submit`, field.token)).status).toBe(200);
    const count = await Inventory.countDocuments();
    expect((await post(`/surveys/${look}/decision`, admin.token, { decision: "accept" })).body.data).toMatchObject({ status: "accepted", inventoryId: siteId });
    expect(await Inventory.countDocuments()).toBe(count);

    const cancel = (await post("/surveys", field.token, { vendorId: vendor.vendorId, site: site({ title: "Wrong site" }) })).body.data.surveyId as string;
    expect((await post(`/surveys/${cancel}/cancel`, field.token)).status).toBe(400);
    expect((await post(`/surveys/${cancel}/cancel`, field.token, { reason: "Vendor doesn't own it" })).body.data.status).toBe("cancelled");
  });

  it("lists: the surveyor sees their own, the verifier all of them; My day counts the open ones", async () => {
    const own = (await get("/surveys", field.token)).body.data as SurveyItem[];
    expect(own.length).toBe(4);
    expect(((await get("/surveys", farField.token)).body.data as SurveyItem[]).length).toBe(0);
    expect(((await get("/surveys?status=accepted", verifier.token)).body.data as SurveyItem[]).length).toBe(2);
    const day = (await get("/my-day", field.token)).body.data as MyDay;
    expect(day.surveys).toEqual({ draft: 0, returned: 0, submitted: 1 });
  });

  it("all the photos a survey may have fit in one upload; one more doesn't", async () => {
    const id = (await post("/surveys", field.token, { vendorId: vendor.vendorId, site: site({ title: "Ring Road Hoarding", lat: 26.26, lng: 78.23 }) })).body.data.surveyId as string;
    const all = request(app).post(`/api/v1/surveys/${id}/photos`).set(bearer(field.token)).field("kind", "day");
    for (let n = 0; n < MAX_SURVEY_PHOTOS; n++) all.attach("photos", png(2000 + n), { filename: `${n}.png`, contentType: "image/png" });
    const r = await all;
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((r.body.data as SurveyDetail).photos).toHaveLength(MAX_SURVEY_PHOTOS);
    expect((await photo(id, field.token, 2100)).status).toBeGreaterThanOrEqual(400);
    expect((await post(`/surveys/${id}/cancel`, field.token, { reason: "Only a test of the photos" })).status).toBe(200);
  });
});
