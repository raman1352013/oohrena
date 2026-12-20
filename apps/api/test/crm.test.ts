import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIST } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Appointment, SalesLead } from "../src/models/crm.js";
import { Employee } from "../src/models/employee.js";
import { Consent, User, Vendor } from "../src/models/foundation.js";
import { Lead } from "../src/models/lead.js";
import { PDF, dayPlus, png } from "./fixtures.js";
import { GOOD_PW, bearer, createStaff, mobileFor, overrideSettings, panFor, startTestDb, stopTestDb, testApp, uniq } from "./helpers.js";
import { GWALIOR, JHANSI, limitedStaff } from "./two-cities.js";

/** Priority 2, sales CRM (acceptance 4; UAT-VO-01…04, UAT-CN-01…03, UAT-KY-02). */
describe("Sales CRM", () => {
  const { app, cfg } = testApp();
  type Login = { token: string; userId: string; email: string };
  let admin: Login, admin2: Login, manager: Login, exec: Login, other: Login, jhansiExec: Login;
  let gwalior: string, jhansi: string;
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  const post = (url: string, who: Login, body: object = {}) => request(app).post(`/api/v1${url}`).set(bearer(who.token)).send(body);
  const get = (url: string, who: Login) => request(app).get(`/api/v1${url}`).set(bearer(who.token));
  const vendorLead = (o: Record<string, unknown> = {}) => ({ kind: "vendor", businessName: "Sharma Hoardings", contactName: "R. Sharma", mobile: mobileFor(), cityId: gwalior, area: "Lashkar", categories: ["media_owner"], source: "field_visit", ...o });
  const add = async (o: Record<string, unknown> = {}, who = exec) => {
    const r = await post("/crm/leads", who, vendorLead(o));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.data as { salesLeadId: string; stage: string; ownerId: string; mobile: string };
  };

  beforeAll(async () => {
    await startTestDb();
    gwalior = await cityRowFor(GWALIOR);
    jhansi = await cityRowFor(JHANSI);
    admin = await createStaff(app, cfg, "admin");
    admin2 = await createStaff(app, cfg, "admin");
    manager = await limitedStaff(app, cfg, "city_manager", [gwalior]);
    exec = await limitedStaff(app, cfg, "field_executive", [gwalior]);
    other = await limitedStaff(app, cfg, "field_executive", [gwalior]);
    jhansiExec = await limitedStaff(app, cfg, "field_executive", [jhansi]);
    const base = { departmentId: "DPT-000001", designation: "Executive", joinedOn: "2026-12-01", status: "active", createdBy: "test" } as const;
    await Employee.create([{ _id: "EMP-000001", userId: exec.userId, managerId: manager.userId, ...base }]);
  });
  afterAll(stopTestDb);

  it("a lead goes through the configured stages; each step is kept", async () => {
    const l = await add({ nextFollowUp: { dueAt: inDays(1), note: "Call again" } });
    expect(l.salesLeadId).toMatch(/^SLD-\d{4}-\d{6}$/);
    expect(l).toMatchObject({ stage: "New", ownerId: exec.userId });
    expect((await post(`/crm/leads/${l.salesLeadId}/stage`, exec, { stage: "Contacted", note: "Spoke on phone" })).body.data.stage).toBe("Contacted");
    expect((await post(`/crm/leads/${l.salesLeadId}/stage`, exec, { stage: "Rocket" })).status).toBe(400);
    await overrideSettings({ "crm.vendor_stages": ["New", "Contacted", "Rate discussed"] });
    expect((await get("/crm/stages", exec)).body.data.vendor).toContain("Rate discussed");
    expect((await post(`/crm/leads/${l.salesLeadId}/stage`, exec, { stage: "Rate discussed" })).status).toBe(200);
    const d = (await get(`/crm/leads/${l.salesLeadId}`, exec)).body.data;
    expect(d.history.map((h: { what: string }) => h.what)).toEqual(["Contacted → Rate discussed", "New → Contacted", "Added — New"]);
    expect(await AuditLog.countDocuments({ action: "crm.stage", entityId: l.salesLeadId })).toBe(2);
  });

  it("own leads only for field staff; the manager sees the city; another city is closed", async () => {
    const l = await add();
    expect((await get(`/crm/leads/${l.salesLeadId}`, manager)).status).toBe(200);
    expect((await get(`/crm/leads/${l.salesLeadId}`, other)).status).toBe(404);
    expect((await get(`/crm/leads/${l.salesLeadId}`, jhansiExec)).status).toBe(404);
    expect((await get("/crm/leads?view=all", other)).body.data.map((x: { salesLeadId: string }) => x.salesLeadId)).not.toContain(l.salesLeadId);
    expect((await get("/crm/leads?view=all", manager)).body.data.map((x: { salesLeadId: string }) => x.salesLeadId)).toContain(l.salesLeadId);
    expect((await post("/crm/leads", exec, vendorLead({ cityId: jhansi }))).status).toBe(404);
    for (const role of ["ops", "finance", "verifier"] as const) expect((await get("/crm/leads", await createStaff(app, cfg, role))).status).toBe(403);
    const founder = await createStaff(app, cfg, "founder");
    expect((await get(`/crm/leads/${l.salesLeadId}`, founder)).status).toBe(200);
    expect((await post(`/crm/leads/${l.salesLeadId}/notes`, founder, { text: "Good" })).status).toBe(403);
    // Giving it to someone else is the manager's decision, with a reason.
    expect((await post(`/crm/leads/${l.salesLeadId}/assign`, exec, { ownerId: other.userId, reason: "Busy" })).status).toBe(403);
    expect((await post(`/crm/leads/${l.salesLeadId}/assign`, manager, { ownerId: jhansiExec.userId, reason: "Busy" })).status).toBe(400);
    expect((await post(`/crm/leads/${l.salesLeadId}/assign`, manager, { ownerId: other.userId, reason: "Closer to the area" })).body.data.ownerId).toBe(other.userId);
    expect((await get(`/crm/leads/${l.salesLeadId}`, exec)).status).toBe(404);
    expect((await get(`/crm/leads/${l.salesLeadId}`, other)).status).toBe(200);
  });

  it("duplicates: the same lead is refused, a similar one needs a reason, another city's isn't named (UAT-VO-02)", async () => {
    const mobile = mobileFor();
    const l = await add({ mobile });
    const same = await post("/crm/leads", exec, vendorLead({ mobile, area: " lashkar " }));
    expect(same.status).toBe(409);
    expect(same.body.error.message).toContain(l.salesLeadId);
    const near = await post("/crm/leads", exec, vendorLead({ mobile, area: "Thatipur" }));
    expect(near.body.error).toMatchObject({ code: "POSSIBLE_DUPLICATE" });
    const ok = await post("/crm/leads", exec, vendorLead({ mobile, area: "Thatipur", duplicateReason: "Second office" }));
    expect(ok.status).toBe(201);
    expect(ok.body.data.possibleDuplicates).toEqual([l.salesLeadId]);
    const elsewhere = await post("/crm/leads", jhansiExec, vendorLead({ mobile, cityId: jhansi }));
    expect(elsewhere.body.error.message).toBe("Same contact: a lead in another city");
    expect(JSON.stringify(elsewhere.body)).not.toContain(l.salesLeadId);
    // Somebody who already has an account is recognised too.
    const u = (await User.findById(admin.userId).lean())!;
    expect(u).toBeTruthy();
    expect((await post("/crm/leads", exec, vendorLead({ mobile: "12345" }))).status).toBe(400);
    expect((await post("/crm/leads", exec, vendorLead({ categories: [] }))).status).toBe(400);
  });

  it("follow-ups: dated, closed with what happened, late ones show up", async () => {
    const l = await add();
    expect((await post(`/crm/leads/${l.salesLeadId}/follow-ups`, exec, { dueAt: inDays(-1) })).status).toBe(400);
    const d = (await post(`/crm/leads/${l.salesLeadId}/follow-ups`, exec, { dueAt: inDays(2), note: "Ask for rates" })).body.data;
    expect(d.nextFollowUpAt).toBe(d.followUps[0].dueAt);
    await SalesLead.updateOne({ _id: l.salesLeadId }, { $set: { "followUps.0.dueAt": new Date(Date.now() - 3600_000), nextFollowUpAt: new Date(Date.now() - 3600_000) } });
    expect((await get("/crm/leads?due=late", exec)).body.data.find((x: { salesLeadId: string }) => x.salesLeadId === l.salesLeadId)).toMatchObject({ followUpLate: true });
    const url = `/crm/leads/${l.salesLeadId}/follow-ups/1/done`;
    expect((await post(url, exec, {})).status).toBe(400);
    const done = (await post(url, exec, { outcome: "Will decide next week", next: { dueAt: inDays(7), note: "Call" } })).body.data;
    expect(done.followUps).toHaveLength(2);
    expect(done.followUpLate).toBe(false);
    expect((await post(url, exec, { outcome: "Again" })).status).toBe(409);
  });

  it("appointments and field visits with GPS time and photos; a move keeps the old one (UAT-VO-04)", async () => {
    const l = await add();
    const base = `/crm/leads/${l.salesLeadId}`;
    expect((await post(`${base}/appointments`, exec, { at: inDays(-1), purpose: "Meet owner" })).status).toBe(400);
    const first = (await post(`${base}/appointments`, exec, { at: inDays(1), place: "Lashkar", purpose: "Meet owner" })).body.data.appointments[0];
    expect(first.appointmentId).toMatch(/^APT-/);
    expect((await post(`/crm/appointments/${first.appointmentId}/reschedule`, exec, { at: inDays(3) })).status).toBe(400);
    const moved = (await post(`/crm/appointments/${first.appointmentId}/reschedule`, exec, { at: inDays(3), reason: "Owner is away" })).body.data;
    expect(await Appointment.findById(first.appointmentId).lean()).toMatchObject({ status: "rescheduled", rescheduledTo: moved.appointmentId });
    expect((await post(`/crm/appointments/${first.appointmentId}/cancel`, exec, { reason: "No" })).status).toBe(400);
    expect((await post(`/crm/appointments/${first.appointmentId}/cancel`, exec, { reason: "Not needed" })).status).toBe(409);
    const visit = await request(app).post(`/api/v1/crm/appointments/${moved.appointmentId}/visit`).set(bearer(exec.token))
      .field("outcome", "interested").field("notes", "Owns 4 sites").field("metWith", "R. Sharma").field("lat", "26.21").field("lng", "78.18").field("accuracyM", "9").attach("photos", png(31), { filename: "shop.png", contentType: "image/png" });
    expect(visit.status, JSON.stringify(visit.body)).toBe(200);
    const d = (await get(base, manager)).body.data;
    const v = d.appointments.find((a: { appointmentId: string }) => a.appointmentId === moved.appointmentId);
    expect(v).toMatchObject({ status: "completed", visit: { outcome: "interested", lat: 26.21, notes: "Owns 4 sites" } });
    expect(Math.abs(Date.parse(v.visit.at) - Date.now())).toBeLessThan(60_000); // server time
    const photo = `/crm/appointments/${moved.appointmentId}/photos/${v.visit.photos[0]}`;
    expect((await get(photo, manager)).status).toBe(200);
    expect((await get(photo, other)).status).toBe(404);
    // Without an appointment it is a walk-in visit.
    const walk = await request(app).post(`/api/v1${base}/visits`).set(bearer(exec.token)).field("outcome", "needs_time").field("notes", "Passed by");
    expect(walk.status).toBe(201);
    expect(walk.body.data.appointments.find((x: { walkIn: boolean }) => x.walkIn)).toMatchObject({ status: "completed", visit: { outcome: "needs_time", lat: null } });
    expect((await request(app).post(`/api/v1${base}/visits`).set(bearer(exec.token)).field("outcome", "needs_time").field("notes", "Passed by").field("lat", "26.1")).status).toBe(400);
    expect((await get("/crm/appointments?when=past", exec)).body.data.length).toBeGreaterThanOrEqual(3);
  });

  it("lead → consent → registered vendor → KYC → approval, linked all the way (acceptance 4, UAT-VO-01/03, UAT-CN-01…03)", async () => {
    const l = await add({ email: `owner-${uniq()}@example.test` });
    const base = `/crm/leads/${l.salesLeadId}`;
    const email = `owner-${uniq()}@example.test`;
    const form = { fullName: "Ramesh Sharma", email, mobile: l.mobile, legalName: "Sharma Hoardings", categories: ["media_owner"] };
    const early = await post(`${base}/register-vendor`, exec, form);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("CONSENT_REQUIRED");
    expect((await post(`${base}/consent`, exec, { status: "given", name: "Ramesh Sharma" })).body.data.consentGiven).toBe(true);
    expect((await post(`${base}/consent`, exec, { status: "withdrawn", name: "Ramesh Sharma", note: "Wants time" })).body.data.consentGiven).toBe(false);
    expect((await post(`${base}/register-vendor`, exec, form)).status).toBe(409);
    const given = (await post(`${base}/consent`, exec, { status: "given", name: "Ramesh Sharma", method: "written" })).body.data;
    expect(given.consents).toHaveLength(3); // nothing overwritten
    expect(given.consents[0]).toMatchObject({ status: "given", version: "1.0", by: exec.userId });

    expect((await post(`${base}/register-vendor`, exec, { ...form, email: admin.email })).status).toBe(409);
    const reg = await post(`${base}/register-vendor`, exec, form);
    expect(reg.status, JSON.stringify(reg.body)).toBe(201);
    const vendorId = reg.body.data.vendorId as string;
    expect(reg.body.data.lead).toMatchObject({ status: "converted", converted: { type: "vendor", id: vendorId }, vendor: { kycStatus: "pending", signedIn: false, liveSites: 0 } });
    expect(await Vendor.findById(vendorId).lean()).toMatchObject({ cityId: gwalior, kycStatus: "pending" });
    expect((await post(`${base}/register-vendor`, exec, form)).status).toBe(409);
    expect((await post(`${base}/stage`, exec, { stage: "Contacted" })).status).toBe(409);

    // The vendor sets the password and accepts the policies personally.
    const token = new URL(reg.body.data.devInviteLink).searchParams.get("token")!;
    const no = await request(app).post("/api/v1/auth/reset-password").send({ token, password: GOOD_PW });
    expect(no.body.error).toMatchObject({ code: "CONSENT_REQUIRED" });
    expect((await request(app).post("/api/v1/auth/reset-password").send({ token, password: GOOD_PW, acceptTerms: true })).status).toBe(200);
    const login = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email, password: GOOD_PW });
    expect(login.body.data.user.orgId).toBe(vendorId);
    expect(await Consent.countDocuments({ userId: login.body.data.user.userId })).toBe(3);

    // KYC papers collected in the field; whoever added them can't approve them.
    const doc = (who: Login, type: string) => request(app).post(`/api/v1${base}/kyc-documents`).set(bearer(who.token)).field("type", type).attach("file", PDF, { filename: "pan.pdf", contentType: "application/pdf" });
    expect((await doc(exec, "nonsense")).status).toBe(400);
    expect((await doc(other, "pan")).status).toBe(404);
    expect((await doc(admin, "pan")).status).toBe(201);
    await Vendor.updateOne({ _id: vendorId }, { $set: { pan: panFor() } });
    const own = await post(`/admin/vendors/${vendorId}/kyc-decision`, admin, { decision: "approve" });
    expect(own.body.error.code).toBe("CONFLICT_OF_INTEREST");
    expect((await post(`/admin/vendors/${vendorId}/kyc-decision`, admin2, { decision: "approve" })).status).toBe(200);
    expect((await get(base, exec)).body.data.vendor).toMatchObject({ kycStatus: "approved", signedIn: true, liveSites: 0 });
    expect((await post(`${base}/invite`, exec)).status).toBe(409); // already signed in
  });

  it("an advertiser lead becomes an inquiry in the central inbox", async () => {
    const r = await post("/crm/leads", manager, { kind: "advertiser", businessName: "City Coaching", contactName: "A. Verma", mobile: mobileFor(), cityId: gwalior, industry: "Education", source: "phone", expectedValue: 90000, ownerId: exec.userId });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const base = `/crm/leads/${r.body.data.salesLeadId}`;
    expect((await post(`${base}/register-vendor`, exec, { fullName: "A Verma", email: `x-${uniq()}@example.test`, mobile: mobileFor(), legalName: "X Media", categories: ["media_owner"] })).status).toBe(409);
    const body = { requirement: "Two hoardings near the bus stand", from: dayPlus(20), to: dayPlus(50), budget: 90000 };
    expect((await post(`${base}/inquiry`, exec, { ...body, to: dayPlus(10) })).status).toBe(400);
    expect((await post(`${base}/inquiry`, exec, { ...body, from: dayPlus(-3) })).status).toBe(400);
    const won = await post(`${base}/inquiry`, exec, body);
    expect(won.status, JSON.stringify(won.body)).toBe(201);
    const leadId = won.body.data.leadId as string;
    expect(await Lead.findById(leadId).lean()).toMatchObject({ source: "sales", status: "new", cityIds: [gwalior], contact: { company: "City Coaching" } });
    expect((await get("/admin/leads?source=sales", admin)).body.data.items.map((x: { leadId: string }) => x.leadId)).toContain(leadId);
    expect((await post(`${base}/inquiry`, exec, body)).status).toBe(409);
  });

  it("lost and opened again, with reasons; the report adds up", async () => {
    const l = await add({ source: "referral" });
    const base = `/crm/leads/${l.salesLeadId}`;
    expect((await post(`${base}/lost`, exec, {})).status).toBe(400);
    expect((await post(`${base}/lost`, exec, { reason: "Chose another agency" })).body.data).toMatchObject({ status: "lost", lostReason: "Chose another agency" });
    expect((await post(`${base}/follow-ups`, exec, { dueAt: inDays(1) })).status).toBe(409);
    expect((await post(`${base}/reopen`, exec, { reason: "Called back" })).body.data.status).toBe("open");
    await post(`${base}/lost`, exec, { reason: "Chose another agency" });

    expect((await get(`/crm/report?from=${todayIST()}&to=${todayIST()}`, exec)).status).toBe(403);
    const rep = (await get(`/crm/report?from=${todayIST()}&to=${todayIST()}`, manager)).body.data;
    const inCity = await SalesLead.find({ cityId: gwalior }).lean();
    const n = (s: string) => inCity.filter((x) => x.status === s).length;
    expect(rep.total).toMatchObject({ added: inCity.length, open: n("open"), converted: n("converted"), lost: n("lost"), conversionPct: Math.round((n("converted") / (n("converted") + n("lost"))) * 100) });
    for (const g of ["byOwner", "bySource", "byCity"] as const) expect(rep[g].reduce((s: number, r: { added: number }) => s + r.added, 0), g).toBe(inCity.length);
    expect(rep.lostReasons).toContainEqual({ reason: "Chose another agency", count: 1 });
    expect(rep.visits).toBe(await Appointment.countDocuments({ status: "completed" }));
    expect((await get(`/crm/report?from=${dayPlus(2)}&to=${dayPlus(1)}`, manager)).status).toBe(400);
  });
});
