import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIST, type TrainingRecord, type TrainingTopic } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { AuditLog } from "../src/models/audit-log.js";
import { TrainingRecord as Record } from "../src/models/training.js";
import { PDF, approvedVendor, dayPlus } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { GWALIOR, JHANSI, limitedStaff } from "./two-cities.js";

/** P3B-6 training records: Mandate 5.2 / 5.5, gate G7. */
describe("training records", () => {
  const { app, cfg } = testApp();
  type Person = { token: string; userId: string };
  let admin: Person, ops: Person, field: Person, farField: Person, finance: Person;
  let vendor: { token: string; vendorId: string };
  let other: { token: string; vendorId: string };
  let vendorTopic = "", staffTopic = "", given = "", planned = "";
  const post = (url: string, token: string, body: object = {}) => request(app).post(`/api/v1/training${url}`).set(bearer(token)).send(body);
  const get = (url: string, token: string) => request(app).get(`/api/v1/training${url}`).set(bearer(token));
  const today = todayIST();

  beforeAll(async () => {
    await startTestDb();
    const gwalior = await cityRowFor(GWALIOR);
    const jhansi = await cityRowFor(JHANSI);
    admin = await createStaff(app, cfg, "admin");
    ops = await createStaff(app, cfg, "ops");
    finance = await createStaff(app, cfg, "finance");
    field = await limitedStaff(app, cfg, "field_executive", [gwalior]);
    farField = await limitedStaff(app, cfg, "field_executive", [jhansi]);
    vendor = await approvedVendor(app, admin.token);
    other = await approvedVendor(app, admin.token, { legalName: "Other Media" });
  });
  afterAll(stopTestDb);

  it("Admin / Operations keep the topics; nobody else can", async () => {
    expect((await post("/topics", field.token, { name: "Uploading proof", audience: "vendor" })).status).toBe(403);
    expect((await post("/topics", ops.token, { name: "", audience: "vendor" })).status).toBe(400);
    const a = await post("/topics", ops.token, { name: "Uploading installation proof", audience: "vendor", description: "Before / after photos, GPS, All Clear" });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    vendorTopic = a.body.data.topicId;
    expect(vendorTopic).toMatch(/^TRT-\d{6}$/);
    expect((await post("/topics", admin.token, { name: "uploading  INSTALLATION proof", audience: "vendor" })).status).toBe(409);
    staffTopic = (await post("/topics", admin.token, { name: "Field visit and consent", audience: "staff" })).body.data.topicId;
    const list = (await get("/topics", field.token)).body.data as TrainingTopic[];
    expect(list.map((t) => t.name)).toEqual(["Field visit and consent", "Uploading installation proof"]);
  });

  it("a field executive records the training given to a vendor's team; the vendor sees it", async () => {
    const body = { topicId: vendorTopic, vendorId: vendor.vendorId, attendees: ["Ram (owner)", "Shyam (installer)"], day: today, mode: "in_person" };
    expect((await post("/records", field.token, { ...body, attendees: [] })).status).toBe(400);
    expect((await post("/records", field.token, { ...body, topicId: staffTopic })).status).toBe(400);
    expect((await post("/records", field.token, { ...body, day: dayPlus(3) })).status).toBe(400);
    expect((await post("/records", farField.token, body)).status).toBe(404);
    expect((await post("/records", vendor.token, body)).status).toBe(403);
    const r = await post("/records", field.token, { ...body, notes: "Showed the app on their phone" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const t = r.body.data as TrainingRecord;
    given = t.recordId;
    expect(given).toMatch(/^TRR-\d{4}-\d{6}$/);
    expect(t).toMatchObject({ status: "completed", audience: "vendor", vendorName: "Test Media Pvt Ltd", attendees: ["Ram (owner)", "Shyam (installer)"], canUpdate: true });
    expect(await AuditLog.countDocuments({ action: "training.record.create", entityId: given })).toBe(1);

    const f = await request(app).post(`/api/v1/training/records/${given}/files`).set(bearer(field.token)).attach("files", PDF, { filename: "attendance.pdf", contentType: "application/pdf" });
    expect(f.status, JSON.stringify(f.body)).toBe(201);
    const fileId = (f.body.data as TrainingRecord).files[0]!.fileId;

    const mine = (await get("/records", vendor.token)).body.data as TrainingRecord[];
    expect(mine.map((x) => [x.recordId, x.trainerName, x.canUpdate])).toEqual([[given, "OOHRENA", false]]);
    expect((await get(`/records/${given}/files/${fileId}`, vendor.token)).status).toBe(200);
    expect(((await get("/records", other.token)).body.data as TrainingRecord[]).length).toBe(0);
    expect((await get(`/records/${given}`, other.token)).status).toBe(404);
    expect((await get(`/records/${given}`, farField.token)).status).toBe(404);
    expect((await get("/records", (await registerClient(app)).token)).status).toBe(403);
  });

  it("a planned training is marked given, missed or cancelled once; records are never removed", async () => {
    const p = await post("/records", ops.token, { topicId: staffTopic, participantId: field.userId, day: dayPlus(2), mode: "video", status: "scheduled" });
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    planned = p.body.data.recordId;
    expect((await post("/records", ops.token, { topicId: staffTopic, participantId: field.userId, day: dayPlus(-1), mode: "video", status: "scheduled" })).status).toBe(400);
    // The employee trained sees their own record, without the other trainings.
    expect(((await get("/records", field.token)).body.data as TrainingRecord[]).map((x) => x.recordId).sort()).toEqual([given, planned].sort());
    expect((await post(`/records/${planned}/outcome`, field.token, { status: "cancelled", note: "Not needed" })).status).toBe(403);
    expect((await post(`/records/${planned}/outcome`, ops.token, { status: "completed" })).status).toBe(409); // the day hasn't come
    expect((await post(`/records/${planned}/outcome`, ops.token, { status: "missed" })).status).toBe(400);
    const m = await post(`/records/${planned}/outcome`, ops.token, { status: "missed", note: "Field visit ran late" });
    expect(m.body.data).toMatchObject({ status: "missed", canUpdate: false });
    expect((await post(`/records/${planned}/outcome`, ops.token, { status: "completed" })).status).toBe(409);
    expect((await post(`/records/${given}/outcome`, field.token, { status: "cancelled", note: "Wrong" })).status).toBe(409);
    expect(await Record.countDocuments()).toBe(2);
    // Employee training only for active staff; Finance can't record training.
    expect((await post("/records", ops.token, { topicId: staffTopic, participantId: "USR-999999", day: today, mode: "video" })).status).toBe(400);
    expect((await post("/records", finance.token, { topicId: staffTopic, participantId: field.userId, day: today, mode: "video" })).status).toBe(403);
  });

  it("a retired topic takes no new records but keeps its history", async () => {
    expect((await request(app).patch(`/api/v1/training/topics/${vendorTopic}`).set(bearer(ops.token)).send({ active: false })).status).toBe(400);
    expect((await request(app).patch(`/api/v1/training/topics/${vendorTopic}`).set(bearer(ops.token)).send({ active: false, reason: "Replaced by the app video" })).status).toBe(200);
    expect((await post("/records", field.token, { topicId: vendorTopic, vendorId: vendor.vendorId, attendees: ["Ram"], day: today, mode: "app" })).status).toBe(400);
    const topics = (await get("/topics", ops.token)).body.data as TrainingTopic[];
    expect(topics.find((t) => t.topicId === vendorTopic)).toMatchObject({ active: false, sessions: 1 });
  });
});
