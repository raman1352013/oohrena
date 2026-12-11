import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { nextId } from "../src/lib/ids.js";
import { AuditLog } from "../src/models/audit-log.js";
import { AllClear } from "../src/models/all-clear.js";
import { Override } from "../src/models/booking.js";
import { Campaign, Issue } from "../src/models/execution.js";
import { OfficialPartnerApplication } from "../src/models/official-partner.js";
import { runAllClearSla } from "../src/services/all-clear.js";
import { approveInstallation, approvedVendor, bookedWorkOrder, installationProof, png } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-f1-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin = "";
let ops = "";
let vendor: { token: string; vendorId: string };
let fixer: { token: string; vendorId: string };

const DAY = 86_400_000;
const V = (id: string, token = admin) => request(app).get(`/api/v1/campaigns/${id}/verification`).set(bearer(token));
const finalize = (id: string, body: Record<string, unknown> = {}, token = admin) => request(app).post(`/api/v1/admin/campaigns/${id}/final-verification`).set(bearer(token)).send(body);
const triage = (id: string, body: Record<string, unknown>, token = admin) => request(app).post(`/api/v1/admin/issues/${id}/triage`).set(bearer(token)).send(body);

/** One site with Layer 1 approved; returns the campaign and its All Clear task. */
async function installed() {
  const x = await bookedWorkOrder(app, admin, vendor);
  const ins = await installationProof(app, vendor.token, x.woId, x.inv);
  expect((await approveInstallation(app, admin, ins.body.data.submissionId)).status).toBe(200);
  const alc = (await AllClear.findOne({ workOrderId: x.woId }).lean())!;
  return { ...x, campaignId: alc.campaignId, alc: alc._id };
}

/** Layer 2 submitted and verified. */
async function allClearVerified(alc: string) {
  let r = request(app).post(`/api/v1/all-clears/${alc}/submit`).set(bearer(vendor.token));
  for (const [k, v] of Object.entries({ creativeAsAgreed: "true", visibleFromRoad: "true", noDamageOrTampering: "true", structureAndLighting: "true", noDisputePending: "true", declarantName: "Suresh Gupta", declaration: "true" })) r = r.field(k, v);
  expect((await r.attach("photos", png(Math.random()), { filename: "a.png", contentType: "image/png" })).status).toBe(201);
  expect((await request(app).post(`/api/v1/all-clears/${alc}/decision`).set(bearer(admin)).send({ decision: "verify", reason: "GPS missing, photos fine" })).status).toBe(200);
}

beforeAll(async () => {
  await startTestDb();
  admin = (await createStaff(app, cfg, "admin")).token;
  ops = (await createStaff(app, cfg, "ops")).token;
  vendor = await approvedVendor(app, admin);
  fixer = await approvedVendor(app, admin);
  await OfficialPartnerApplication.create({ _id: await nextId("OPA"), vendorId: fixer.vendorId, category: "execution", status: "active", open: true, createdBy: "test", activatedAt: new Date() });
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("F-1 exceptions + Admin final verification", () => {
  it("blocked until Layers 1 and 2 are done (409 with blockers), then verified with its basis; can't verify twice", async () => {
    const x = await installed();
    let v = (await V(x.campaignId)).body.data;
    expect(v.sites[0]).toMatchObject({ inventoryId: x.inv, layer1: "approved", layer2: "due", layer3: "not_required" });
    expect(v.ready).toBe(false);
    const blocked = await finalize(x.campaignId);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("VERIFICATION_INCOMPLETE");
    expect(blocked.body.error.details.blockers.join(" ")).toMatch(/All Clear/);

    await allClearVerified(x.alc);
    v = (await V(x.campaignId)).body.data;
    expect(v).toMatchObject({ ready: true, blockers: [] });
    const ok = await finalize(x.campaignId, { note: "All layers checked" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data.final).toMatchObject({ status: "verified", note: "All layers checked" });
    expect((await Campaign.findById(x.campaignId).lean())!.finalVerification!.basis).toEqual([expect.objectContaining({ inventoryId: x.inv, layer1: "approved", layer2: "verified" })]);
    expect((await finalize(x.campaignId)).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "campaign.final_verify", entityId: x.campaignId })).toBe(1);
  });

  it("Layer 3 required (set with a reason) blocks until monitoring is verified", async () => {
    const x = await installed();
    await allClearVerified(x.alc);
    expect((await request(app).post(`/api/v1/admin/campaigns/${x.campaignId}/verification-config`).set(bearer(admin)).send({ layer3Required: true })).status).toBe(400);
    const cfgd = await request(app).post(`/api/v1/admin/campaigns/${x.campaignId}/verification-config`).set(bearer(admin)).send({ layer3Required: true, reason: "Client contracted monitoring" });
    expect(cfgd.body.data.sites[0].layer3).toBe("not_started");
    expect(cfgd.body.data.blockers.join(" ")).toMatch(/Layer 3/);
    expect((await finalize(x.campaignId)).status).toBe(409);
  });

  it("only Super Admin may override, with a reason; it writes an Override row and is labelled as an override", async () => {
    const x = await installed();
    expect((await finalize(x.campaignId, { override: true, overrideReason: "Owner unreachable" }, ops)).status).toBe(403);
    expect((await finalize(x.campaignId, { override: true })).status).toBe(400);
    const r = await finalize(x.campaignId, { override: true, overrideReason: "Owner unreachable for 3 weeks; Layer 1 photos are clear" });
    expect(r.status).toBe(200);
    expect(r.body.data.final).toMatchObject({ status: "verified_with_override", overrideReason: expect.stringMatching(/Owner unreachable/) });
    expect(await Override.countDocuments({ entity: "campaign", entityId: x.campaignId })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "campaign.final_verify_override", entityId: x.campaignId })).toBe(1);
  });

  it("an escalated All Clear opens a mandatory exception for the site that blocks; triage sets client-safe text", async () => {
    const x = await installed();
    const due = (await AllClear.findById(x.alc).lean())!.dueDate.getTime();
    await runAllClearSla(due + DAY);
    await runAllClearSla(due + 5 * DAY);
    const issueId = (await AllClear.findById(x.alc).lean())!.issueId!;
    expect(await Issue.findById(issueId).lean()).toMatchObject({ mandatory: true, inventoryId: x.inv });
    const v = (await V(x.campaignId)).body.data;
    expect(v.sites[0].openMandatoryIssues).toContain(issueId);

    expect((await triage(issueId, { mandatory: true, clientVisible: true, reason: "Client should know" })).status).toBe(400); // client text missing
    expect((await triage(issueId, { mandatory: true, inventoryId: "INV-HRD-999999", reason: "wrong site" })).status).toBe(400);
    const t = await triage(issueId, { mandatory: true, clientVisible: true, clientNote: "Site owner confirmation is pending; we are following up.", costResponsibility: "owner", reason: "Owner silent past window" }, ops);
    expect(t.status).toBe(200);
    expect(t.body.data).toMatchObject({ clientVisible: true, costResponsibility: "owner" });

    // The client sees their campaign with only the client-safe text; another client gets 404.
    const mine = (await V(x.campaignId, x.client.token)).body.data;
    expect(mine.exceptions).toEqual([expect.objectContaining({ issueId, text: "Site owner confirmation is pending; we are following up." })]);
    expect(mine.final.by).toBeNull();
    const other = await registerClient(app);
    expect((await V(x.campaignId, other.token)).status).toBe(404);
    expect((await finalize(x.campaignId, {}, x.client.token)).status).toBe(403);
  });

  it("corrective work is a linked service work order to an Active partner; the exception can't close while it is open", async () => {
    const x = await installed();
    const raised = await request(app).post(`/api/v1/campaigns/${x.campaignId}/issues`).set(bearer(x.client.token)).send({ category: "damage", description: "Flex is torn at the bottom right corner" });
    expect(raised.status).toBe(201);
    const id = raised.body.data.issueId as string;
    await triage(id, { mandatory: true, inventoryId: x.inv, reason: "Damage visible from road" });

    const corr = (body: Record<string, unknown>) => request(app).post(`/api/v1/admin/issues/${id}/corrective`).set(bearer(admin)).send(body);
    expect((await corr({ type: "monitoring", vendorId: fixer.vendorId, instructions: "Check it" })).status).toBe(400);
    expect((await corr({ type: "maintenance", vendorId: vendor.vendorId, instructions: "Replace flex" })).body.error.code).toBe("NOT_ACTIVE_PARTNER");
    const c = await corr({ type: "maintenance", vendorId: fixer.vendorId, instructions: "Replace the torn flex panel" });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const swoId = c.body.data.serviceWorkOrderId as string;
    expect(await Issue.findById(id).lean()).toMatchObject({ status: "in_progress", correctiveWorkOrderIds: [swoId] });

    const resolve = () => request(app).patch(`/api/v1/admin/issues/${id}`).set(bearer(admin)).send({ status: "resolved", resolutionNote: "Flex replaced and checked" });
    expect((await resolve()).status).toBe(409);
    const W = `/api/v1/vendors/me/service-work-orders/${swoId}`;
    await request(app).post(`${W}/accept`).set(bearer(fixer.token));
    await request(app).post(`${W}/start`).set(bearer(fixer.token));
    expect((await request(app).post(`${W}/complete`).set(bearer(fixer.token)).send({ note: "Replaced" })).status).toBe(200);
    expect((await resolve()).status).toBe(200);
    expect((await V(x.campaignId)).body.data.sites[0].openMandatoryIssues).not.toContain(id);
    const actions = (await AuditLog.find({ entityId: id }).lean()).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["issue.raise", "issue.triage", "issue.corrective", "issue.update"]));
  });

  it("permissions: vendor can't read verification (403) or triage; unknown campaign 404", async () => {
    const x = await installed();
    expect((await V(x.campaignId, vendor.token)).status).toBe(403);
    expect((await triage("ISS-2026-999999", { mandatory: true, reason: "nothing here" })).status).toBe(404);
    expect((await triage("ISS-2026-999999", { mandatory: true, reason: "nothing here" }, vendor.token)).status).toBe(403);
    expect((await V("CMP-2026-999999")).status).toBe(404);
  });
});
