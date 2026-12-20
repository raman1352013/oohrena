import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIST, type AgreementItem, type AgreementTemplate, type ApprovalItem, type VendorActivationView } from "@oohrena/shared";
import { VendorAgreement } from "../src/models/agreement.js";
import { AuditLog } from "../src/models/audit-log.js";
import { approvedVendor, dayPlus, liveListing } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp, vendorPayload } from "./helpers.js";

/** Module 06 (Scope Clarification), Mandate UAT-AG-01…03, UAT-AV-01/02, UAT-VO-03. */
describe("vendor agreements and activation", () => {
  const { app, cfg } = testApp();
  const G = "/api/v1/agreements";
  let admin = "", admin2 = "", ops = "";
  let v: { token: string; vendorId: string };
  let other: { token: string; vendorId: string };
  let templateId = "", agreementId = "";
  const text = (n: number) => `Media owner agreement, text ${n}. `.repeat(8);
  const post = (path: string, token: string, body: object = {}) => request(app).post(`/api/v1${path}`).set(bearer(token)).send(body);
  const get = (path: string, token: string) => request(app).get(`/api/v1${path}`).set(bearer(token));
  const dates = { effectiveFrom: todayIST(), expiresOn: dayPlus(300) };
  const stage = async () => (await get(`/vendor-activation/${v.vendorId}`, admin)).body.data as VendorActivationView;

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    admin2 = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    v = await approvedVendor(app, admin);
    other = await approvedVendor(app, admin);
  });
  afterAll(stopTestDb);

  it("UAT-AG-01: the text is written by one Admin and approved by another; only an approved version can be used", async () => {
    expect((await post("/agreements/templates", ops, { name: "Media owner agreement", body: text(1) })).status).toBe(403);
    expect((await post("/agreements/templates", admin, { name: "Media owner agreement", body: "short" })).status).toBe(400);
    expect((await post("/agreements/templates", admin, { name: "Media owner agreement", body: `${text(1)} समझौता` })).status).toBe(400);
    const c = await post("/agreements/templates", admin, { name: "Media owner agreement", body: text(1) });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const t = (c.body.data as AgreementTemplate[])[0]!;
    expect(t).toMatchObject({ version: 1, status: "draft" });
    templateId = t.templateId;
    expect((await post("/agreements", admin, { vendorId: v.vendorId, templateId, ...dates })).status).toBe(409); // not approved yet
    expect((await post("/agreements/templates", admin, { name: "media owner  agreement", body: text(2) })).status).toBe(409);
    const item = ((await get("/management/approvals", admin2)).body.data.items as ApprovalItem[]).find((i) => i.type === "agreement_template");
    expect(item).toMatchObject({ id: templateId, canDecide: true });
    expect((await post(`/agreements/templates/${templateId}/decision`, admin, { decision: "approve" })).status).toBe(403);
    expect((await post(`/agreements/templates/${templateId}/decision`, admin2, { decision: "reject" })).status).toBe(400);
    expect((await post(`/agreements/templates/${templateId}/decision`, admin2, { decision: "approve" })).status).toBe(200);
    expect((await post(`/agreements/templates/${templateId}/decision`, admin2, { decision: "approve" })).status).toBe(409);
  });

  it("is issued to a KYC-approved vendor with dates, one at a time", async () => {
    const pending = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload({}));
    expect((await post("/agreements", admin, { vendorId: pending.body.data.vendorId, templateId, ...dates })).status).toBe(409);
    expect((await post("/agreements", admin, { vendorId: "VND-999999", templateId, ...dates })).status).toBe(404);
    expect((await post("/agreements", admin, { vendorId: v.vendorId, templateId, effectiveFrom: dayPlus(-3), expiresOn: dayPlus(3) })).status).toBe(400);
    expect((await post("/agreements", admin, { vendorId: v.vendorId, templateId, effectiveFrom: dayPlus(3), expiresOn: dayPlus(3) })).status).toBe(400);
    expect((await post("/agreements", ops, { vendorId: v.vendorId, templateId, ...dates })).status).toBe(403);
    const a = await post("/agreements", admin, { vendorId: v.vendorId, templateId, ...dates });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.data).toMatchObject({ state: "issued", templateVersion: 1, body: text(1).trim() });
    agreementId = a.body.data.agreementId;
    expect(agreementId).toMatch(/^AGR-\d{4}-\d{6}$/);
    expect((await post("/agreements", admin, { vendorId: v.vendorId, templateId, ...dates })).status).toBe(409);
  });

  it("UAT-AV-02: a vendor without agreement or verified site can't be activated", async () => {
    expect(await stage()).toMatchObject({ stage: "verified", ready: false });
    const r = await post(`/vendor-activation/${v.vendorId}`, admin, { action: "activate" });
    expect(r.status).toBe(409);
    expect(r.body.error.details.blockers).toEqual(["No agreement in force", "No verified site"]);
    expect((await post(`/vendor-activation/${v.vendorId}`, ops, { action: "activate" })).status).toBe(403);
  });

  it("UAT-AG-02: only the vendor accepts its own agreement; acceptance keeps name, time and text", async () => {
    const body = { acceptedName: "Suresh Gupta", agree: true };
    expect((await get(`/agreements/${agreementId}`, other.token)).status).toBe(404);
    expect((await post(`/agreements/${agreementId}/accept`, other.token, body)).status).toBe(404);
    expect((await post(`/agreements/${agreementId}/accept`, admin, body)).status).toBe(403);
    expect((await post(`/agreements/${agreementId}/accept`, v.token, { acceptedName: "Suresh Gupta", agree: false })).status).toBe(400);
    expect((await get("/agreements", (await registerClient(app)).token)).status).toBe(403);
    expect((await get("/agreements/templates", v.token)).status).toBe(403);
    const ok = await post(`/agreements/${agreementId}/accept`, v.token, body);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data).toMatchObject({ state: "active", acceptedName: "Suresh Gupta" });
    expect(JSON.stringify(ok.body.data)).not.toContain("issuedByName");
    expect((await post(`/agreements/${agreementId}/accept`, v.token, body)).status).toBe(409);
    const pdf = await get(`/agreements/${agreementId}?format=pdf`, v.token);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect(await AuditLog.countDocuments({ action: "agreement.accept", entityId: agreementId })).toBe(1);
  });

  it("UAT-AG-03: a new version of the text doesn't change the accepted one; earlier versions stay", async () => {
    await post("/agreements/templates", admin2, { name: "Media owner agreement", body: text(2) });
    const list = (await get("/agreements/templates", ops)).body.data as AgreementTemplate[];
    expect(list.map((t) => [t.version, t.status])).toEqual([[2, "draft"], [1, "approved"]]);
    const v2 = list[0]!.templateId;
    expect((await post(`/agreements/templates/${v2}/decision`, admin, { decision: "approve" })).body.data.map((t: AgreementTemplate) => [t.version, t.status])).toEqual([[2, "approved"], [1, "replaced"]]);
    expect((await get(`/agreements/${agreementId}`, v.token)).body.data.body).toBe(text(1).trim());
    expect((await post("/agreements", admin, { vendorId: v.vendorId, templateId, ...dates })).status).toBe(409); // the old text can't be issued any more
    templateId = v2;
  });

  it("UAT-AV-01 / VO-03: Registered, Verified and Active are separate; active only while every check holds", async () => {
    expect((await post(`/vendor-activation/${v.vendorId}`, admin, { action: "activate" })).status).toBe(409); // no site yet
    await liveListing(app, v.token, admin);
    const on = await post(`/vendor-activation/${v.vendorId}`, admin, { action: "activate" });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(on.body.data).toMatchObject({ stage: "active", lapsed: false, ready: true });
    expect((await post(`/vendor-activation/${v.vendorId}`, admin, { action: "activate" })).status).toBe(409);
    expect((await get("/vendor-activation/me", v.token)).body.data).toMatchObject({ stage: "active" });
    expect((await get(`/vendor-activation/${v.vendorId}`, other.token)).status).toBe(403);

    // The agreement ends: no longer active until there is a new one. Nothing else has to be done again.
    await VendorAgreement.updateOne({ _id: agreementId }, { $set: { expiresOn: dayPlus(-2) } });
    expect(await stage()).toMatchObject({ stage: "verified", lapsed: true });
    const renew = (await post("/agreements", admin, { vendorId: v.vendorId, templateId, ...dates })).body.data as AgreementItem;
    await post(`/agreements/${renew.agreementId}/accept`, v.token, { acceptedName: "Suresh Gupta", agree: true });
    expect(await stage()).toMatchObject({ stage: "active", lapsed: false });
    const mine = (await get("/agreements", v.token)).body.data as AgreementItem[];
    expect(mine.map((a) => [a.agreementId, a.state])).toEqual([[renew.agreementId, "active"], [agreementId, "replaced"]]);

    expect((await post(`/agreements/${renew.agreementId}/terminate`, admin, {})).status).toBe(400);
    expect((await post(`/agreements/${renew.agreementId}/terminate`, admin, { reason: "Owner sold the sites" })).body.data).toMatchObject({ state: "terminated", endReason: "Owner sold the sites" });
    expect((await post(`/agreements/${renew.agreementId}/terminate`, admin, { reason: "Again" })).status).toBe(409);
    expect(await stage()).toMatchObject({ stage: "verified", lapsed: true });
    expect((await post(`/vendor-activation/${v.vendorId}`, admin, { action: "deactivate" })).status).toBe(400);
    const off = await post(`/vendor-activation/${v.vendorId}`, admin, { action: "deactivate", reason: "Agreement ended" });
    expect(off.body.data).toMatchObject({ lapsed: false, history: [{ action: "activate" }, { action: "deactivate", reason: "Agreement ended" }] });
    expect(((await get(`/agreements?vendorId=${other.vendorId}`, ops)).body.data as AgreementItem[]).length).toBe(0);
  });
});
