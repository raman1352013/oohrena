import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daysInclusive, isTicketPastSla, todayIST, type TicketDetail, type TicketList, type TicketSlaReport } from "@oohrena/shared";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { nextId } from "../src/lib/ids.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Employee } from "../src/models/employee.js";
import { SupportTicket, TicketActivity } from "../src/models/support.js";
import { runSupportSla } from "../src/services/support.js";
import { approvedVendor, dayPlus, listingBody, png } from "./fixtures.js";
import { bearer, createStaff, overrideSettings, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { GWALIOR, JHANSI, limitedStaff } from "./two-cities.js";

/** P3B-3 support tickets: Mandate 5.11, UAT-SP-01 (raise and assign), UAT-SP-02 (escalate and resolve), UAT-SP-03 (reopen). */
describe("support tickets", () => {
  const { app, cfg } = testApp();
  type Person = { token: string; userId: string };
  let admin: Person, ops: Person, head: Person, agent: Person, finance: Person, outsider: Person;
  let vendor: { token: string; vendorId: string };
  let other: { token: string; vendorId: string };
  let client: { token: string };
  let dpt = "", dpt2 = "", ticket = "", listing = "";
  const post = (url: string, token: string, body: object = {}) => request(app).post(`/api/v1${url}`).set(bearer(token)).send(body);
  const get = (url: string, token: string) => request(app).get(`/api/v1${url}`).set(bearer(token));
  const raise = (token: string, o: Record<string, unknown> = {}) =>
    post("/support/tickets", token, { subject: "Payout not received", description: "The payout for last month has not reached our bank account.", category: "payment", ...o });
  const act = (id: string, token: string, action: string, note?: string) => post(`/support/tickets/${id}/action`, token, note === undefined ? { action } : { action, note });
  const one = async (id: string, token: string) => {
    const r = await get(`/support/tickets/${id}`, token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body.data as TicketDetail;
  };
  const employee = async (userId: string, departmentId: string, managerId: string | null = null) =>
    Employee.create({ _id: await nextId("EMP"), userId, departmentId, designation: "Support Executive", managerId, joinedOn: dayPlus(-30), status: "active", createdBy: "test" });

  beforeAll(async () => {
    await startTestDb();
    await cityRowFor(GWALIOR);
    await cityRowFor(JHANSI);
    admin = await createStaff(app, cfg, "admin");
    ops = await createStaff(app, cfg, "ops");
    head = await createStaff(app, cfg, "ops");
    agent = await createStaff(app, cfg, "verifier");
    finance = await createStaff(app, cfg, "finance");
    outsider = await createStaff(app, cfg, "verifier");
    const d = await post("/admin/departments", admin.token, { name: "Vendor Support", designations: ["Support Executive"], headId: head.userId });
    expect(d.status, JSON.stringify(d.body)).toBe(201);
    dpt = d.body.data.departmentId;
    dpt2 = (await post("/admin/departments", admin.token, { name: "Accounts", designations: ["Support Executive"] })).body.data.departmentId;
    await employee(agent.userId, dpt, head.userId);
    await employee(head.userId, dpt, admin.userId);
    await employee(outsider.userId, dpt2);
    vendor = await approvedVendor(app, admin.token);
    other = await approvedVendor(app, admin.token, { legalName: "Other Media" });
    client = await registerClient(app);
    const l = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody());
    expect(l.status, JSON.stringify(l.body)).toBe(201);
    listing = l.body.data.inventoryId;
  });
  afterAll(stopTestDb);

  it("UAT-SP-01: a vendor raises a ticket; it gets a ticket number and only the vendor and support see it", async () => {
    expect((await raise(vendor.token, { description: "short" })).status).toBe(400);
    expect((await raise(vendor.token, { category: "nonsense" })).status).toBe(400);
    // Another vendor's listing is refused like a missing one.
    const foreign = (await request(app).post("/api/v1/vendors/me/inventory").set(bearer(other.token)).send(listingBody())).body.data.inventoryId as string;
    expect((await raise(vendor.token, { relatedId: foreign })).status).toBe(400);
    // Only staff record a ticket for someone else.
    expect((await raise(vendor.token, { forOrgId: other.vendorId })).status).toBe(403);

    const r = await raise(vendor.token, { relatedId: listing });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const t = r.body.data as TicketDetail;
    ticket = t.ticketId;
    expect(ticket).toMatch(/^TKT-\d{4}-\d{6}$/);
    expect(t).toMatchObject({ status: "open", source: "vendor", orgId: vendor.vendorId, relatedId: listing, category: "payment" });
    expect(t.history.map((h) => h.type)).toEqual(["created"]);
    expect(await AuditLog.countDocuments({ action: "support.ticket.create", entityId: ticket })).toBe(1);

    expect((await get(`/support/tickets/${ticket}`, other.token)).status).toBe(404);
    expect((await get(`/support/tickets/${ticket}`, client.token)).status).toBe(404);
    expect((await get(`/support/tickets/${ticket}`, outsider.token)).status).toBe(404);
    expect((await get(`/support/tickets/${ticket}`, ops.token)).status).toBe(200);
    const mine = (await get("/support/tickets", vendor.token)).body.data as TicketList;
    expect(mine.items.map((x) => x.ticketId)).toEqual([ticket]);
    expect(((await get("/support/tickets", other.token)).body.data as TicketList).items).toHaveLength(0);
  });

  it("UAT-SP-01: support assigns it to a department and a person in it; the vendor sees the department, not the person", async () => {
    expect((await post(`/support/tickets/${ticket}/assign`, vendor.token, { departmentId: dpt })).status).toBe(403);
    // Not given to the agent yet: the ticket doesn't exist for them.
    expect((await post(`/support/tickets/${ticket}/assign`, agent.token, { departmentId: dpt })).status).toBe(404);
    expect((await post(`/support/tickets/${ticket}/assign`, ops.token, { departmentId: "DPT-999999" })).status).toBe(400);
    // The person must be in that department.
    expect((await post(`/support/tickets/${ticket}/assign`, ops.token, { departmentId: dpt, assigneeId: outsider.userId })).status).toBe(400);
    const a = await post(`/support/tickets/${ticket}/assign`, ops.token, { departmentId: dpt, assigneeId: agent.userId, note: "Bank payouts" });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.body.data).toMatchObject({ status: "assigned", departmentId: dpt, department: "Vendor Support", assigneeId: agent.userId });
    expect(a.body.data.firstResponseAt).not.toBeNull();

    const forAgent = (await get("/support/tickets?view=mine", agent.token)).body.data as TicketList;
    expect(forAgent.items.map((x) => x.ticketId)).toContain(ticket);
    expect(forAgent.counts.mine).toBe(1);
    expect(((await get("/support/tickets?view=department", head.token)).body.data as TicketList).items.map((x) => x.ticketId)).toContain(ticket);

    const v = await one(ticket, vendor.token);
    expect(v).toMatchObject({ status: "assigned", department: "Vendor Support", assigneeId: null, assigneeName: null });
    const assigned = v.history.find((h) => h.type === "assigned")!;
    expect(assigned.to).toBe("Vendor Support");
    expect(JSON.stringify(v.history)).not.toContain("Test verifier");
    expect(v.actions).toEqual([]);
    expect(v.canAssign).toBe(false);
  });

  it("UAT-SP-02: escalate to the department head, resolve, the vendor confirms and it closes", async () => {
    expect((await act(ticket, agent.token, "escalate")).status).toBe(400);
    expect((await act(ticket, vendor.token, "escalate", "Too slow")).status).toBe(403);
    const e = await act(ticket, agent.token, "escalate", "Bank says the account number is wrong");
    expect(e.status, JSON.stringify(e.body)).toBe(200);
    expect(e.body.data).toMatchObject({ status: "escalated", escalatedToName: "Test ops" });
    expect(((await get("/support/tickets", head.token)).body.data as TicketList).items.map((x) => x.ticketId)).toContain(ticket);
    // The vendor sees that it was escalated, never to whom.
    const v = await one(ticket, vendor.token);
    expect(v.status).toBe("escalated");
    expect(v.escalatedToName).toBeNull();
    expect(v.history.find((h) => h.type === "escalated")!.to).toBeNull();

    expect((await act(ticket, vendor.token, "resolve", "Fixed it myself")).status).toBe(403);
    expect((await act(ticket, head.token, "confirm")).status).toBe(403);
    expect((await act(ticket, vendor.token, "confirm")).status).toBe(409);
    expect((await act(ticket, head.token, "resolve")).status).toBe(400);
    const res = await act(ticket, head.token, "resolve", "Bank account corrected and the payout sent again");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ status: "resolved", resolution: "Bank account corrected and the payout sent again" });

    const c = await act(ticket, vendor.token, "confirm");
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.data.status).toBe("closed");
    expect(c.body.data.closedAt).not.toBeNull();
    expect((c.body.data as TicketDetail).history.map((h) => [h.type, h.to])).toEqual([
      ["created", null], ["assigned", "Vendor Support"], ["status", "Assigned"], ["escalated", null], ["status", "Escalated"], ["status", "Resolved"], ["status", "Closed"],
    ]);
    for (const a of ["assign", "escalate", "resolve", "confirm"]) expect(await AuditLog.countDocuments({ action: `support.ticket.${a}`, entityId: ticket })).toBe(1);
  });

  it("UAT-SP-03: a closed ticket is reopened with a reason and its history is kept", async () => {
    const before = await TicketActivity.countDocuments({ ticketId: ticket });
    expect((await act(ticket, vendor.token, "reopen")).status).toBe(400);
    const r = await act(ticket, vendor.token, "reopen", "The payout still shows as failed");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data).toMatchObject({ status: "reopened", reopenCount: 1, resolvedAt: null, closedAt: null, department: "Vendor Support" });
    expect(await TicketActivity.countDocuments({ ticketId: ticket })).toBe(before + 1);
    // Staff can close a resolved ticket without the raiser, with a reason.
    expect((await act(ticket, agent.token, "close", "No answer")).status).toBe(409);
    expect((await act(ticket, agent.token, "resolve", "Payout sent by NEFT, reference given on call")).status).toBe(200);
    expect((await act(ticket, agent.token, "close")).status).toBe(400);
    const closed = await act(ticket, agent.token, "close", "Vendor did not answer for a week");
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe("closed");
    // History can't be changed.
    await expect(TicketActivity.updateOne({ ticketId: ticket }, { $set: { text: "x" } })).rejects.toThrow(/append-only/);
    await expect(TicketActivity.deleteMany({ ticketId: ticket })).rejects.toThrow(/append-only/);
  });

  it("messages: files, staff-only notes, and nothing on a closed ticket", async () => {
    const t = (await raise(vendor.token, { subject: "Photos not uploading", category: "technical" })).body.data.ticketId as string;
    const m = await request(app).post(`/api/v1/support/tickets/${t}/messages`).set(bearer(vendor.token)).field("text", "Screenshot attached").attach("files", png(1), { filename: "screen.png", contentType: "image/png" });
    expect(m.status, JSON.stringify(m.body)).toBe(201);
    const fileId = (m.body.data as TicketDetail).history.at(-1)!.files[0]!.fileId;
    expect((await request(app).post(`/api/v1/support/tickets/${t}/messages`).set(bearer(vendor.token)).field("text", "secret").field("internal", "true")).status).toBe(403);
    expect((await request(app).post(`/api/v1/support/tickets/${t}/messages`).set(bearer(vendor.token)).field("text", "")).status).toBe(400);
    const note = await request(app).post(`/api/v1/support/tickets/${t}/messages`).set(bearer(ops.token)).field("text", "Vendor uses an old phone").field("internal", "true").attach("files", png(2), { filename: "log.png", contentType: "image/png" });
    expect(note.status, JSON.stringify(note.body)).toBe(201);
    const noteFile = (note.body.data as TicketDetail).history.at(-1)!.files[0]!.fileId;
    // An internal note is not an answer to the vendor; a reply is.
    expect((await SupportTicket.findById(t).lean())!.firstResponseAt).toBeNull();
    expect((await request(app).post(`/api/v1/support/tickets/${t}/messages`).set(bearer(ops.token)).field("text", "Please try the app again")).status).toBe(201);
    expect((await SupportTicket.findById(t).lean())!.firstResponseAt).not.toBeNull();

    const v = await one(t, vendor.token);
    expect(v.history.some((h) => h.text === "Vendor uses an old phone")).toBe(false);
    expect(v.history.find((h) => h.text === "Please try the app again")!.byName).toBe("OOHRENA");
    expect((await get(`/support/tickets/${t}/files/${fileId}`, vendor.token)).status).toBe(200);
    expect((await get(`/support/tickets/${t}/files/${noteFile}`, vendor.token)).status).toBe(404);
    expect((await get(`/support/tickets/${t}/files/${noteFile}`, ops.token)).status).toBe(200);
    expect((await get(`/support/tickets/${t}/files/${fileId}`, other.token)).status).toBe(404);
    expect((await one(t, ops.token)).history.some((h) => h.text === "Vendor uses an old phone" && h.internal)).toBe(true);

    expect((await act(t, ops.token, "resolve", "App updated")).status).toBe(200);
    expect((await act(t, vendor.token, "confirm")).status).toBe(200);
    expect((await request(app).post(`/api/v1/support/tickets/${t}/messages`).set(bearer(vendor.token)).field("text", "Thanks")).status).toBe(409);
  });

  it("advertiser tickets, tickets typed for a caller, and employee support", async () => {
    const c = await raise(client.token, { subject: "Invoice has the wrong GSTIN", category: "payment" });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expect(c.body.data.source).toBe("client");
    expect((await get(`/support/tickets/${c.body.data.ticketId}`, vendor.token)).status).toBe(404);

    expect((await raise(finance.token, { forOrgId: vendor.vendorId })).status).toBe(403);
    expect((await raise(ops.token, { forOrgId: "VND-999999" })).status).toBe(400);
    const typed = await raise(ops.token, { forOrgId: vendor.vendorId, subject: "Called about a work order" });
    expect(typed.status, JSON.stringify(typed.body)).toBe(201);
    const v = await one(typed.body.data.ticketId, vendor.token);
    expect(v).toMatchObject({ source: "vendor", orgId: vendor.vendorId, raisedByName: "OOHRENA" });

    const own = await raise(finance.token, { subject: "Laptop VPN not working", category: "technical" });
    expect(own.status).toBe(201);
    expect(own.body.data).toMatchObject({ source: "staff", orgId: null });
    // Nobody handles a ticket they raised, even a support manager.
    const mine = (await raise(ops.token, { subject: "My own login keeps expiring", category: "account" })).body.data.ticketId as string;
    expect((await act(mine, ops.token, "resolve", "Fixed")).status).toBe(403);
    expect((await post(`/support/tickets/${mine}/assign`, ops.token, { departmentId: dpt })).status).toBe(403);
    expect((await act(mine, admin.token, "resolve", "Session length raised")).status).toBe(200);
    expect((await act(mine, ops.token, "confirm")).status).toBe(200);
    // Clients and vendors don't get the assign list or the SLA report.
    expect((await get("/support/assignees", vendor.token)).status).toBe(403);
    expect((await get("/support/sla", vendor.token)).status).toBe(403);
    expect((await get("/support/sla", agent.token)).status).toBe(403);
    const people = await get("/support/assignees", ops.token);
    expect(people.status).toBe(200);
    expect(people.body.data.departments.find((d: { departmentId: string }) => d.departmentId === dpt).people.map((p: { userId: string }) => p.userId)).toContain(agent.userId);
  });

  it("SLA: an untouched ticket is flagged to support; a late one goes to the department head; the report counts both", async () => {
    await overrideSettings({ "support.first_response_h": 2, "support.resolve_h": 4, "support.escalate_next_level_h": 1 });
    const fresh = (await raise(vendor.token, { subject: "Nobody answered" })).body.data.ticketId as string;
    const late = (await raise(vendor.token, { subject: "Taking too long" })).body.data.ticketId as string;
    expect((await post(`/support/tickets/${late}/assign`, ops.token, { departmentId: dpt, assigneeId: agent.userId })).status).toBe(200);
    const ago = new Date(Date.now() - 5 * 3600_000);
    await SupportTicket.collection.updateMany({ _id: { $in: [fresh, late] } as never }, { $set: { createdAt: ago } });
    expect(isTicketPastSla((await SupportTicket.findById(fresh).lean())!, 2, 4)).toBe(true);

    const pastSla = (await get("/support/tickets?state=past_sla", ops.token)).body.data as TicketList;
    expect(pastSla.items.map((x) => x.ticketId)).toEqual(expect.arrayContaining([fresh, late]));
    expect(pastSla.counts.pastSla).toBeGreaterThanOrEqual(2);

    const run = await runSupportSla();
    expect(run.processedCount).toBeGreaterThanOrEqual(2);
    const f = (await SupportTicket.findById(fresh).lean())!;
    expect(f.responseAlertAt).not.toBeNull();
    expect(f.status).toBe("open");
    const l = (await SupportTicket.findById(late).lean())!;
    expect(l).toMatchObject({ status: "escalated", escalationLevel: 1, escalatedTo: [head.userId] });
    // Run again at once: nothing more until the next level is due.
    await runSupportSla();
    expect((await SupportTicket.findById(late).lean())!.escalationLevel).toBe(1);
    expect((await SupportTicket.findById(fresh).lean())!.responseAlertAt!.getTime()).toBe(f.responseAlertAt!.getTime());

    const rep = await get("/support/sla", ops.token);
    expect(rep.status, JSON.stringify(rep.body)).toBe(200);
    const sla = rep.body.data as TicketSlaReport;
    expect(sla).toMatchObject({ responseH: 2, resolveH: 4 });
    // Without dates it covers the last 30 days, today included.
    expect(sla.to).toBe(todayIST());
    expect(daysInclusive(sla.from, sla.to)).toBe(30);
    expect(sla.total.total).toBeGreaterThanOrEqual(5);
    expect(sla.total.reopened).toBeGreaterThanOrEqual(1);
    expect(sla.byDepartment.find((d) => d.key === dpt)!.pastSla).toBeGreaterThanOrEqual(1);
    expect(sla.bySource.map((s) => s.key)).toEqual(expect.arrayContaining(["vendor", "client", "staff"]));
    expect((await get("/support/sla?from=2026-12-31&to=2026-01-01", ops.token)).status).toBe(400);
    await overrideSettings({ "support.first_response_h": 24, "support.resolve_h": 72, "support.escalate_next_level_h": 24 });
  });

  it("a city manager sees only their city's tickets", async () => {
    const jhansi = await cityRowFor(JHANSI);
    const manager = await limitedStaff(app, cfg, "city_manager", [jhansi]);
    const t = await SupportTicket.findById(ticket).lean();
    expect(t!.cityId).toBe(await cityRowFor(GWALIOR));
    expect((await get(`/support/tickets/${ticket}`, manager.token)).status).toBe(404);
    const list = (await get("/support/tickets?state=any", manager.token)).body.data as TicketList;
    expect(list.items.some((x) => x.cityId && x.cityId !== jhansi)).toBe(false);
    expect((await post(`/support/tickets/${ticket}/assign`, manager.token, { departmentId: dpt })).status).toBe(404);
  });
});
