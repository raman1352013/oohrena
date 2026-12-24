import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findLocationByCity, statesForPin } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { CityRollout } from "../src/models/city-rollout.js";
import { Client, GrowthPartner, User, Vendor } from "../src/models/foundation.js";
import { Inventory, InventoryHistory } from "../src/models/inventory.js";
import { Lead } from "../src/models/lead.js";
import { bearer, clientPayload, createStaff, panFor, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";
import { approvedVendor, dayPlus, listingBody } from "./fixtures.js";
import { GWALIOR, limitedStaff } from "./two-cities.js";

/** Owner, 24 Dec 2026: every city comes from the location master. A form offers only those; this is the lock behind it. */
describe("cities come from the location master", () => {
  const { app, cfg } = testApp();
  let admin: { token: string };
  let field: { token: string };
  let vendor: { token: string; vendorId: string };
  const post = (path: string, token: string, body: object) => request(app).post(`/api/v1${path}`).set(bearer(token)).send(body);
  const put = (path: string, token: string, body: object) => request(app).put(`/api/v1${path}`).set(bearer(token)).send(body);
  /** The city row a record is linked to, as "Rampur/UP". */
  const linkOf = async (id: string | null | undefined) => {
    const c = id ? await CityRollout.findById(id).lean() : null;
    return c ? `${c.city}/${c.stateCode}` : null;
  };
  const refused = (r: request.Response, field: string, message: RegExp) => {
    expect(r.status, JSON.stringify(r.body)).toBe(400);
    expect(r.body.error.details.fieldErrors[field]?.[0]).toMatch(message);
  };

  beforeAll(async () => {
    await startTestDb();
    admin = await createStaff(app, cfg, "admin");
    vendor = await approvedVendor(app, admin.token);
    field = await limitedStaff(app, cfg, "field_executive", [await cityRowFor(GWALIOR)]);
  }, 60_000);
  afterAll(stopTestDb);

  it("tells apart the cities that share a name", () => {
    expect(findLocationByCity("Hamirpur", undefined, ["UP"])).toMatchObject({ stateCode: "UP", district: "Hamirpur" });
    expect(findLocationByCity("Hamirpur", undefined, ["HP"])).toMatchObject({ stateCode: "HP" });
    expect([statesForPin("210301"), statesForPin("263153"), statesForPin("247667")]).toEqual([["UP"], ["UK"], ["UP", "UK"]]);
  });

  it("vendor sign-up: another name is refused, the master's spelling is saved, the state decides between two cities", async () => {
    const register = (o: Record<string, unknown>) => request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload(o));
    refused(await register({ city: "Nowhere Nagar" }), "city", /"Nowhere Nagar" is not in the city list/);
    refused(await register({ city: "Orai", stateCode: "MP" }), "city", /not in the city list/);
    expect((await register({ city: "Orai", stateCode: "XX" })).status).toBe(400);

    const saved = async (o: Record<string, unknown>) => {
      const r = await register(o);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const v = (await Vendor.findById(r.body.data.vendorId).lean())!;
      // What onboarding starts from: the state and district of the linked city, nothing when it isn't linked.
      const me = await request(app).get("/api/v1/vendors/me").set(bearer(r.body.data.token));
      const at = me.body.data.place as { stateCode: string; district: string; city: string } | null;
      return [v.city, await linkOf(v.cityId), at && `${at.city}, ${at.district}, ${at.stateCode}`];
    };
    expect(await saved({ city: " orai " })).toEqual(["Orai", "Orai/UP", "Orai, Jalaun, UP"]);
    expect(await saved({ city: "Hamirpur", stateCode: "UP" })).toEqual(["Hamirpur", "Hamirpur/UP", "Hamirpur, Hamirpur, UP"]);
    expect(await saved({ city: "Hamirpur", stateCode: "HP" })).toEqual(["Hamirpur", "Hamirpur/HP", "Hamirpur, Hamirpur, HP"]);
    expect(await saved({ city: "Hamirpur" })).toEqual(["Hamirpur", null, null]); // an older form without the state: an Admin decides
  });

  it("listing: create and edit take a city of the master; an older typed one stays until it is changed", async () => {
    const mine = "/vendors/me/inventory";
    refused(await post(mine, vendor.token, listingBody({ city: "Konch Khurd" })), "city", /not in the city list/);
    const c = await post(mine, vendor.token, listingBody({ city: "rampur", stateCode: "HP", pin: "172001" }));
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const id = c.body.data.inventoryId as string;
    const now = async () => (await Inventory.findById(id).lean())!;
    expect([(await now()).city, await linkOf((await now()).cityId)]).toEqual(["Rampur", "Rampur/HP"]);

    const edit = (body: object) => request(app).patch(`/api/v1${mine}/${id}`).set(bearer(vendor.token)).send(body);
    refused(await edit({ city: "Rampur Khas" }), "city", /not in the city list/);
    // The same name in the other state is another place: the link moves and the history says so.
    expect((await edit({ city: "Rampur", stateCode: "UP", pin: "244901" })).status).toBe(200);
    expect(await linkOf((await now()).cityId)).toBe("Rampur/UP");
    expect(await InventoryHistory.findOne({ inventoryId: id, field: "city" }).lean()).toMatchObject({ old: "Rampur", new: "Rampur, Uttar Pradesh" });
    expect((await edit({ title: "Rampur Gate Hoarding" })).status).toBe(200);
    expect(await linkOf((await now()).cityId)).toBe("Rampur/UP");
    expect((await edit({ city: "Orai", pin: "285001" })).status).toBe(200);
    expect(await linkOf((await now()).cityId)).toBe("Orai/UP");

    await Inventory.updateOne({ _id: id }, { $set: { city: "Konch Khurd", cityId: null } }); // typed before the rule
    expect((await edit({ title: "Village Hoarding" })).status).toBe(200);
    expect((await now()).city).toBe("Konch Khurd");
    refused(await edit({ city: "Konch Kalan" }), "city", /not in the city list/);
  });

  it("CSV import: a row with another city is reported and nothing is created", async () => {
    const head = "title,category,city,state,locality,landmark,address,pin,lat,lng,rate,pricing_unit,quantity,attr_widthFt,attr_heightFt";
    const row = (title: string, city: string, state: string, pin: string) => `${title},hoarding,${city},${state},Station Road,,1 Station Road,${pin},25.99,79.45,30000,per_month,1,20,10`;
    const load = (rows: string[]) => post("/vendors/me/inventory/import", vendor.token, { csv: [head, ...rows].join("\n") });
    const before = await Inventory.countDocuments({});
    const bad = await load([row("One", "orai", "Uttar Pradesh", "285001"), row("Two", "Oraii", "", "285001"), row("Three", "Orai", "Utar Pradesh", "285001")]);
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.rows).toEqual([
      { row: 3, field: "city", message: '"Oraii" is not in the city list' },
      { row: 4, field: "state", message: "Choose a state" },
    ]);
    expect(await Inventory.countDocuments({})).toBe(before);

    const ok = await load([row("One", "orai", "uttar pradesh", "285001"), row("Two", "Rudrapur", "UK", "263153"), row("Three", "Rudrapur", "", "274204")]);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const made = await Inventory.find({ _id: { $in: ok.body.data.created } }).sort({ _id: 1 }).lean();
    expect(await Promise.all(made.map((i) => linkOf(i.cityId)))).toEqual(["Orai/UP", "Rudrapur/UK", "Rudrapur/UP"]);
    // The state column is optional, so older files still load.
    const old = (s: string) => s.split(",").filter((_, i) => i !== 3).join(",");
    expect((await post("/vendors/me/inventory/import", vendor.token, { csv: [old(head), old(row("Four", "Orai", "", "285001"))].join("\n"), dryRun: true })).status).toBe(200);
  });

  it("onboarding: state, district and city belong together; city lists hold master cities only", async () => {
    const reg = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload());
    const token = reg.body.data.token as string;
    const step = (name: string, body: object) => request(app).patch(`/api/v1/vendors/me/onboarding/${name}`).set(bearer(token)).send(body);
    const office = (o: object = {}) => ({
      legalName: "Apex Media", designation: "Owner", businessType: "individual", yearEstablished: 2015, pan: panFor(), language: "hindi",
      officeAddress: { line1: "Plot 10", city: "Orai", district: "Jalaun", stateCode: "UP", pin: "285001", ...o },
    });
    refused(await step("business", office({ city: "Oraii" })), "officeAddress.city", /not in the city list/);
    refused(await step("business", office({ district: "Jhansi" })), "officeAddress.district", /Orai is in Jalaun district/);
    refused(await step("business", office({ stateCode: "MP" })), "officeAddress.city", /not in the city list/);
    const saved = await step("business", office({ city: "orai", district: "jalaun" }));
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.data.officeAddress).toMatchObject({ city: "Orai", district: "Jalaun", stateCode: "UP" });

    const territory = (o: object = {}) => ({ primaryCity: "Orai", primaryDistrict: "Jalaun", stateCode: "UP", otherCities: ["jhansi", "Jhansi", "Konch"], statesServed: ["UP"], networkSize: 5, approxSites: 10, outsideCity: false, responseTimeH: 24, ...o });
    refused(await step("territory", territory({ otherCities: ["Jhansi", "Everywhere"] })), "otherCities", /"Everywhere" is not in the city list/);
    refused(await step("territory", territory({ primaryDistrict: "Agra" })), "primaryDistrict", /Jalaun district/);
    const t = await step("territory", territory({ otherCities: ["jhansi", "Konch"] }));
    expect(t.status, JSON.stringify(t.body)).toBe(200);
    expect((await Vendor.findById(reg.body.data.vendorId).lean())!.territory).toMatchObject({ otherCities: ["Jhansi", "Konch"] });
  });

  it("the public profile lists master cities", async () => {
    refused(await put("/vendors/me/profile", vendor.token, { cities: ["Gwalior", "All India"] }), "cities", /"All India" is not in the city list/);
    const ok = await put("/vendors/me/profile", vendor.token, { cities: ["gwalior", "Morena", "Gwalior"] });
    expect(ok.body.data.cities).toEqual(["Gwalior", "Morena"]);
  });

  it("inquiries from a client, an Admin and a partner", async () => {
    const reg = await request(app).post("/api/v1/auth/register").set("x-auth-mode", "token").send(clientPayload());
    const client = reg.body.data.token as string;
    const partner = await createStaff(app, cfg, "growth_partner");
    await GrowthPartner.create({ _id: "GP-000001", userId: partner.userId, name: "Partner" });
    await User.updateOne({ _id: partner.userId }, { $set: { orgId: "GP-000001" } });
    const when = { from: dayPlus(20), to: dayPlus(50), requirement: "Need two hoardings near the station" };
    const asks = {
      "/leads": [client, when],
      "/admin/leads": [admin.token, { ...when, source: "phone", contact: { name: "Ravi Kumar", mobile: "+919812345670" } }],
      "/partner/leads": [partner.token, { clientName: "Ravi Kumar", clientMobile: "+919812345671", requirement: when.requirement }],
    } as const;
    for (const [path, [token, body]] of Object.entries(asks)) {
      refused(await post(path, token, { ...body, city: "Somewhere" }), "city", /not in the city list/);
      const r = await post(path, token, { ...body, city: "pratapgarh", stateCode: "UP" });
      expect(r.status, `${path} ${JSON.stringify(r.body)}`).toBe(201);
      const l = (await Lead.findById(r.body.data.leadId).lean())!;
      expect([l.city, l.stateCode, await linkOf(l.cityIds[0])], path).toEqual(["Pratapgarh", "UP", "Pratapgarh/UP"]);
    }
  });

  it("a client's billing address: city and state from the master, an unchanged older one stays", async () => {
    const reg = await request(app).post("/api/v1/auth/register").set("x-auth-mode", "token").send(clientPayload());
    const token = reg.body.data.token as string;
    const save = (o: object) => put("/clients/me", token, { billingAddress: { line1: "1 MG Road", city: "Nagpur", state: "Maharashtra", pin: "440001", ...o } });
    refused(await save({ city: "Nagpurr" }), "billingAddress.city", /not in the city list/);
    refused(await save({ state: "Maharastra" }), "billingAddress.state", /Choose a state/);
    refused(await save({ state: "Gujarat" }), "billingAddress.city", /not in the city list/);
    const ok = await save({ city: "nagpur", state: "MH" });
    expect(ok.body.data.billingAddress).toMatchObject({ city: "Nagpur", state: "Maharashtra" });

    const old = { line1: "Main Road", city: "Some Village", state: "Maharashtra", pin: "440001" };
    await Client.updateOne({ _id: ok.body.data.clientId }, { $set: { billingAddress: old } });
    expect((await save({ ...old, line1: "2 Main Road" })).status).toBe(200);
    refused(await save({ ...old, city: "Another Village" }), "billingAddress.city", /not in the city list/);
  });

  it("a site survey", async () => {
    const site = (o: object = {}) => ({ ...listingBody(), ...o });
    const survey = (o: object) => post("/surveys", field.token, { vendorId: vendor.vendorId, site: site(o) });
    refused(await survey({ city: "Gwaliorr" }), "site.city", /not in the city list/);
    const ok = await survey({ city: "gwalior", stateCode: "MP" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const id = ok.body.data.surveyId as string;
    expect((await request(app).get(`/api/v1/surveys/${id}`).set(bearer(field.token))).body.data.site).toMatchObject({ city: "Gwalior", stateCode: "MP" });
    const edit = (o: object) => request(app).patch(`/api/v1/surveys/${id}`).set(bearer(field.token)).send({ site: site(o) });
    refused(await edit({ city: "Nowhere" }), "site.city", /not in the city list/);
    expect((await edit({ city: "Morena" })).status).toBe(200);
  });

  it("a missing city is added by an Admin in Location Masters, and can be switched off again", async () => {
    const register = () => request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload({ city: "Konch  Khurd", stateCode: "UP" }));
    expect((await register()).status).toBe(400);
    const add = await post("/admin/locations", admin.token, { stateCode: "UP", district: "Jalaun", city: "Konch  Khurd" });
    expect(add.status, JSON.stringify(add.body)).toBe(201);
    const ok = await register();
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(await linkOf((await Vendor.findById(ok.body.data.vendorId).lean())!.cityId)).toBe("Konch Khurd/UP");
    expect((await request(app).patch(`/api/v1/admin/locations/${add.body.data.locationId}`).set(bearer(admin.token)).send({ active: false })).status).toBe(200);
    expect((await register()).status).toBe(400);
  });
});
