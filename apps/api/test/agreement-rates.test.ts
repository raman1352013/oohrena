import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIST, type AgreementItem, type AgreementTemplate, type MediaRateItem } from "@oohrena/shared";
import { MediaRate } from "../src/models/media-rate.js";
import { approvedVendor, dayPlus, liveListing } from "./fixtures.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** P3B-1b, acceptance item 7 ("the agreement record is linked"): a media rate approved while an agreement is in force is linked to it. */
describe("media rates under an agreement", () => {
  const { app, cfg } = testApp();
  let admin = "", admin2 = "", ops = "";
  let v: { token: string; vendorId: string };
  let inv = "", agreementId = "";
  const post = (path: string, token: string, body: object = {}) => request(app).post(`/api/v1${path}`).set(bearer(token)).send(body);
  const get = (path: string, token: string) => request(app).get(`/api/v1${path}`).set(bearer(token));
  const today = todayIST();
  /** One version through the real steps: the vendor proposes, Operations prices, a second Admin approves. */
  const rateVersion = async (vendorRate: number) => {
    expect((await post(`/media-rates/${inv}`, v.token, { vendorRate, validFrom: today, validUntil: dayPlus(200) })).status).toBe(201);
    expect((await post(`/media-rates/${inv}/price`, ops, { negotiated: vendorRate })).status).toBe(200);
    const d = await post(`/media-rates/${inv}/decision`, admin2, { decision: "approve" });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    return (d.body.data as MediaRateItem).versions.at(-1)!;
  };

  beforeAll(async () => {
    await startTestDb();
    [admin, admin2, ops] = (await Promise.all((["admin", "admin", "ops"] as const).map((r) => createStaff(app, cfg, r)))).map((s) => s.token) as [string, string, string];
    v = await approvedVendor(app, admin);
    inv = await liveListing(app, v.token, admin);
    await MediaRate.deleteMany({});
  });
  afterAll(stopTestDb);

  it("a rate approved before any agreement is linked to none", async () => {
    expect((await rateVersion(40000)).agreementId).toBeNull();
  });

  it("a rate approved while the agreement is in force carries its ID, and the agreement lists it", async () => {
    const t = (await post("/agreements/templates", admin, { name: "Media owner agreement", body: "Media owner agreement, the terms. ".repeat(10) })).body.data as AgreementTemplate[];
    expect((await post(`/agreements/templates/${t[0]!.templateId}/decision`, admin2, { decision: "approve" })).status).toBe(200);
    agreementId = (await post("/agreements", admin, { vendorId: v.vendorId, templateId: t[0]!.templateId, effectiveFrom: today, expiresOn: dayPlus(300) })).body.data.agreementId;
    // Issued but not accepted: not in force yet.
    expect((await rateVersion(45000)).agreementId).toBeNull();
    expect((await post(`/agreements/${agreementId}/accept`, v.token, { acceptedName: "Ram Test", agree: true })).status).toBe(200);
    const linked = await rateVersion(47000);
    expect(linked.agreementId).toBe(agreementId);

    const mine = (await get(`/agreements/${agreementId}`, v.token)).body.data as AgreementItem;
    expect(mine.rates).toEqual([{ inventoryId: inv, title: expect.any(String), version: 3, unit: "per_month", vendorRate: 47000, negotiated: 47000, validFrom: today, validUntil: dayPlus(200), inUse: true }]);
    // Staff also see the client rate (= negotiated since D41); the vendor's view has no client rate field.
    const staff = (await get(`/agreements/${agreementId}`, admin)).body.data as AgreementItem;
    expect(staff.rates![0]).toMatchObject({ clientRate: 47000, inUse: true });
    expect(JSON.stringify(mine)).not.toContain("clientRate");
    const pdf = await get(`/agreements/${agreementId}?format=pdf`, v.token);
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toMatch(/pdf/);
    // The vendor's own rate screen shows the agreement on the version.
    const rates = (await get(`/media-rates/${inv}`, v.token)).body.data as MediaRateItem;
    expect(rates.versions.map((x) => x.agreementId)).toEqual([null, null, agreementId]);
  });
});
