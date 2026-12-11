import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AuditLog } from "../src/models/audit-log.js";
import { AllClear } from "../src/models/all-clear.js";
import { Issue } from "../src/models/execution.js";
import { runAllClearSla } from "../src/services/all-clear.js";
import { setPhotoMinimums, bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { approveInstallation, approvedVendor, bookedWorkOrder, installationProof, png } from "./fixtures.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-l2-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string };
let ops: { token: string };
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  await setPhotoMinimums(1, 1);
  admin = await createStaff(app, cfg, "admin");
  ops = await createStaff(app, cfg, "ops");
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const A = () => bearer(admin.token);
const DAY = 86_400_000;
const allOk = { creativeAsAgreed: "true", visibleFromRoad: "true", noDamageOrTampering: "true", structureAndLighting: "true", noDisputePending: "true" };

function submit(id: string, token: string, fields: Record<string, string> = {}, photos: Buffer[] = [png(Math.random())]) {
  let r = request(app).post(`/api/v1/all-clears/${id}/submit`).set(bearer(token));
  for (const [k, v] of Object.entries({ ...allOk, declarantName: "Suresh Gupta", declaration: "true", ...fields })) r = r.field(k, v);
  photos.forEach((p, i) => { r = r.attach("photos", p, { filename: `ac-${i}.png`, contentType: "image/png" }); });
  return r;
}
const decide = (id: string, body: Record<string, unknown>, token = admin.token) => request(app).post(`/api/v1/all-clears/${id}/decision`).set(bearer(token)).send(body);

/** A site whose Layer 1 set was approved; returns its All Clear task. Keeps the "after" photo for reuse tests. */
async function installedSite() {
  const x = await bookedWorkOrder(app, admin.token, vendor);
  const after = png(Math.random());
  const ins = await request(app).post(`/api/v1/work-orders/${x.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", x.inv).field("installerName", "Ramesh Kumar")
    .attach("before", png(Math.random()), { filename: "b.png", contentType: "image/png" }).attach("after", after, { filename: "a.png", contentType: "image/png" });
  expect(ins.status, JSON.stringify(ins.body)).toBe(201);
  expect((await approveInstallation(app, admin.token, ins.body.data.submissionId)).status).toBe(200);
  const task = await AllClear.findOne({ workOrderId: x.woId, inventoryId: x.inv }).lean();
  expect(task).not.toBeNull();
  return { ...x, after, alc: task!._id as string, submissionId: ins.body.data.submissionId as string };
}

describe("P-9 Layer 2 All Clear", () => {
  it("approving Layer 1 creates one ALC- task for the responsible vendor, due after the configured window (default 7 days)", async () => {
    const s = await installedSite();
    expect(s.alc).toMatch(/^ALC-\d{4}-\d{6}$/);
    const v = await request(app).get(`/api/v1/all-clears/${s.alc}`).set(bearer(vendor.token));
    expect(v.status).toBe(200);
    expect(v.body.data).toMatchObject({ status: "due", responsibleVendorId: vendor.vendorId, windowDays: 7, installationSubmissionId: s.submissionId, latest: null, issueId: null });
    const mine = (await request(app).get("/api/v1/all-clears").set(bearer(vendor.token))).body.data.map((t: { allClearId: string }) => t.allClearId);
    expect(mine).toContain(s.alc);
    expect(await AuditLog.countDocuments({ action: "allclear.create", entityId: s.alc })).toBe(1);
    // Layer 1 alone is never an All Clear.
    expect(await AllClear.countDocuments({ _id: s.alc, status: "verified" })).toBe(0);
  });

  it("needs fresh photos: an installation photo is refused (409, logged), as is the same photo twice; no photo is 400", async () => {
    const s = await installedSite();
    const reuse = await submit(s.alc, vendor.token, {}, [s.after]);
    expect(reuse.status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "allclear.duplicate_rejected", entityId: s.alc })).toBe(1);
    const p = png(Math.random());
    expect((await submit(s.alc, vendor.token, {}, [p, p])).status).toBe(400);
    expect((await submit(s.alc, vendor.token, {}, [])).status).toBe(400);
    expect((await submit(s.alc, vendor.token, { declaration: "false" })).status).toBe(400);
    expect((await submit(s.alc, vendor.token, { visibleFromRoad: "false" })).status).toBe(400); // a failed check needs remarks
    expect((await AllClear.findById(s.alc).lean())!.status).toBe("due");
  });

  it("submit → under review; a second report waits; a photo from another site's All Clear is refused", async () => {
    const s = await installedSite();
    const used = png(Math.random());
    const r = await submit(s.alc, vendor.token, { lat: "26.2183", lng: "78.1828" }, [used, png(Math.random())]);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data).toMatchObject({ status: "submitted", submissions: 1 });
    expect(r.body.data.latest).toMatchObject({ basis: "responsible_vendor", declarantName: "Suresh Gupta", late: false });
    expect(r.body.data.latest.photos).toHaveLength(2);
    expect(r.body.data.latest.photos[0].url).toMatch(/sig=/);
    expect((await submit(s.alc, vendor.token)).status).toBe(409);
    const t = await installedSite();
    expect((await submit(t.alc, vendor.token, {}, [used])).status).toBe(409);
  });

  it("Admin/Ops verify; a GPS flag or failed check needs a reason; reject needs a reason and allows a fresh resubmission", async () => {
    const s = await installedSite();
    await submit(s.alc, vendor.token, { noDamageOrTampering: "false", remarks: "Small tear at bottom left corner" });
    expect((await decide(s.alc, { decision: "verify" })).status).toBe(400);
    expect((await decide(s.alc, { decision: "reject" })).status).toBe(400);
    const back = await decide(s.alc, { decision: "reject", reason: "Fix the tear and send new photos" }, ops.token);
    expect(back.status).toBe(200);
    expect(back.body.data.status).toBe("rejected");
    const again = await submit(s.alc, vendor.token);
    expect(again.status).toBe(201);
    expect(again.body.data.submissions).toBe(2);
    const ok = await decide(s.alc, { decision: "verify", reason: "GPS missing; photos match the listing" });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ status: "verified", decisionReason: "GPS missing; photos match the listing" });
    expect((await decide(s.alc, { decision: "verify", reason: "again!" })).status).toBe(409);
    expect((await submit(s.alc, vendor.token)).status).toBe(409);
    const actions = (await AuditLog.find({ entityId: s.alc }).lean()).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["allclear.submit", "allclear.reject", "allclear.resubmit", "allclear.verify"]));
  });

  it("job: reminders before the due date, overdue after it, escalated with a missing-proof exception later — never verified", async () => {
    const s = await installedSite();
    const due = (await AllClear.findById(s.alc).lean())!.dueDate.getTime();
    await runAllClearSla(due - 2 * DAY); // inside the 3-day reminder
    expect((await AllClear.findById(s.alc).lean())!.remindersSent).toEqual([3]);
    await runAllClearSla(due - 2 * DAY); // same reminder isn't sent twice
    expect((await AllClear.findById(s.alc).lean())!.remindersSent).toEqual([3]);

    await runAllClearSla(due + 1 * DAY);
    let t = (await AllClear.findById(s.alc).lean())!;
    expect(t.status).toBe("overdue");
    expect(t.wasLate).toBe(true);

    await runAllClearSla(t.overdueAt!.getTime() + 3 * DAY);
    t = (await AllClear.findById(s.alc).lean())!;
    expect(t.status).toBe("escalated");
    expect(t.issueId).toMatch(/^ISS-/);
    expect(await Issue.findById(t.issueId).lean()).toMatchObject({ category: "missing_proof", status: "open", campaignId: t.campaignId, workOrderId: s.woId });
    await runAllClearSla(t.overdueAt!.getTime() + 30 * DAY);
    expect(await AllClear.countDocuments({ _id: s.alc, status: "verified" })).toBe(0);

    // A late report is still accepted but stays flagged; verifying it closes the exception (the record stays).
    const late = await submit(s.alc, vendor.token);
    expect(late.status).toBe(201);
    expect(late.body.data).toMatchObject({ wasLate: true });
    expect(late.body.data.latest.late).toBe(true);
    await decide(s.alc, { decision: "verify", reason: "Late but photos are good" });
    expect(await Issue.findById(t.issueId).lean()).toMatchObject({ status: "resolved" });
    expect(await AuditLog.countDocuments({ action: { $in: ["allclear.overdue", "allclear.escalate"] }, entityId: s.alc })).toBe(2);
  });

  it("Admin can record for an owner off OOHRENA only with a reason; vendors can't use that field", async () => {
    const s = await installedSite();
    expect((await submit(s.alc, vendor.token, { onBehalfReason: "Owner sent photos" })).status).toBe(400);
    expect((await submit(s.alc, admin.token)).status).toBe(400);
    const r = await submit(s.alc, admin.token, { onBehalfReason: "Owner not on OOHRENA; photos sent by WhatsApp" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.data.latest).toMatchObject({ basis: "admin_on_behalf", onBehalfReason: expect.stringMatching(/WhatsApp/) });
  });

  it("permissions: another vendor gets 404, client 403, vendor can't decide (403), unknown id 404", async () => {
    const s = await installedSite();
    const other = await approvedVendor(app, admin.token);
    expect((await request(app).get(`/api/v1/all-clears/${s.alc}`).set(bearer(other.token))).status).toBe(404);
    expect((await submit(s.alc, other.token)).status).toBe(404);
    expect((await request(app).get("/api/v1/all-clears").set(bearer(other.token))).body.data.map((t: { allClearId: string }) => t.allClearId)).not.toContain(s.alc);
    const client = await registerClient(app);
    expect((await request(app).get("/api/v1/all-clears").set(bearer(client.token))).status).toBe(403);
    expect((await submit(s.alc, client.token)).status).toBe(403);
    await submit(s.alc, vendor.token);
    expect((await decide(s.alc, { decision: "verify", reason: "self approve" }, vendor.token)).status).toBe(403);
    expect((await decide("ALC-2026-999999", { decision: "verify" })).status).toBe(404);
  });
});
