import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MyDay } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { nextId } from "../src/lib/ids.js";
import { Appointment, SalesLead } from "../src/models/crm.js";
import { SupportTicket } from "../src/models/support.js";
import { DailyReport, Task } from "../src/models/task.js";
import { approvedVendor } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { GWALIOR, limitedStaff } from "./two-cities.js";

/** P3B-5, Mandate EMP-001: a field executive's own day, counted from their records. */
describe("My day", () => {
  const { app, cfg } = testApp();
  let admin: { token: string; userId: string };
  let field: { token: string; userId: string };
  let colleague: { token: string; userId: string };
  let city = "";
  const get = (token: string) => request(app).get("/api/v1/my-day").set(bearer(token));
  const task = async (assigneeId: string, dueInH: number, title: string) => {
    const r = await request(app).post("/api/v1/tasks").set(bearer(admin.token)).send({ title, assigneeId, cityId: city, dueAt: new Date(Date.now() + 48 * 3600_000).toISOString() });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await Task.updateOne({ _id: r.body.data.taskId }, { $set: { dueAt: new Date(Date.now() + dueInH * 3600_000) } });
    return r.body.data.taskId as string;
  };
  const lead = async (ownerId: string, name: string, followUpInH: number | null) =>
    SalesLead.create({
      _id: await nextId("SLD"), kind: "vendor", stage: "Contacted", stageAt: new Date(), businessName: name, contactName: "Owner", mobile: "+919812345678", cityId: city,
      source: "field_visit", ownerId, createdBy: ownerId, dupKey: `${name}-${ownerId}`,
      followUps: followUpInH === null ? [] : [{ followUpId: `FU-${name}`, dueAt: new Date(Date.now() + followUpInH * 3600_000), note: `Call ${name}`, by: ownerId }],
    });

  beforeAll(async () => {
    await startTestDb();
    city = await cityRowFor(GWALIOR);
    admin = await createStaff(app, cfg, "admin");
    field = await limitedStaff(app, cfg, "field_executive", [city]);
    colleague = await limitedStaff(app, cfg, "field_executive", [city]);
  });
  afterAll(stopTestDb);

  it("shows only the person's own tasks, visits, follow-ups, report and tickets", async () => {
    const late = await task(field.userId, -2, "Collect KYC from Sharma Media");
    // Due later today (or within the hour after midnight is avoided: a minute ahead is always today unless run at 23:59).
    const soon = await task(field.userId, 0.02, "Photograph the Station Road site");
    await task(colleague.userId, -3, "Colleague's own task");
    const l = await lead(field.userId, "Sharma Media", -5);
    await lead(field.userId, "Gupta Outdoor", null);
    await lead(colleague.userId, "Colleague Lead", -5);
    await Appointment.create({ _id: await nextId("APT"), salesLeadId: l._id, cityId: city, assigneeId: field.userId, at: new Date(Date.now() + 60_000), purpose: "KYC pickup", createdBy: field.userId });
    await Appointment.create({ _id: await nextId("APT"), salesLeadId: l._id, cityId: city, assigneeId: colleague.userId, at: new Date(Date.now() + 60_000), purpose: "Other person's visit", createdBy: colleague.userId });

    const r = await get(field.token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const d = r.body.data as MyDay;
    expect(d.tasks.overdue.map((t) => t.taskId)).toEqual([late]);
    expect(d.tasks.dueToday.map((t) => t.taskId)).toEqual([soon]);
    expect(d.tasks.open).toBe(2);
    expect(d.visits.map((v) => [v.businessName, v.purpose, v.visited])).toEqual([["Sharma Media", "KYC pickup", false]]);
    expect(d.followUps.late.map((f) => f.businessName)).toEqual(["Sharma Media"]);
    expect(d.leads).toEqual({ open: 2, byStage: [{ stage: "Contacted", n: 2 }] });
    expect(d.dailyReport.sent).toBe(false);
    expect(d.tickets).toEqual({ mine: 0, pastSla: 0 });
    expect(JSON.stringify(d)).not.toContain("Colleague");

    await DailyReport.create({ _id: await nextId("DRP"), userId: field.userId, day: d.day, cityIds: [city], summary: "Visited two sites", figures: d.figures, submittedAt: new Date() });
    const tkt = await nextId("TKT");
    await SupportTicket.create({ _id: tkt, subject: "x", description: "x", category: "other", status: "assigned", source: "staff", raisedBy: admin.userId, assigneeId: field.userId });
    await SupportTicket.collection.updateOne({ _id: tkt as never }, { $set: { createdAt: new Date(Date.now() - 100 * 3600_000) } });
    const again = (await get(field.token)).body.data as MyDay;
    expect(again.dailyReport.sent).toBe(true);
    expect(again.tickets).toEqual({ mine: 1, pastSla: 1 });
  });

  it("clients and vendors have no staff day", async () => {
    expect((await get((await registerClient(app)).token)).status).toBe(403);
    expect((await get((await approvedVendor(app, admin.token)).token)).status).toBe(403);
    expect((await request(app).get("/api/v1/my-day")).status).toBe(401);
  });
});
