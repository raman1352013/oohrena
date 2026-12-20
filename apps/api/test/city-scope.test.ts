import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CITY_AWARE_ROUTES } from "../src/middleware/city-guard.js";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking } from "../src/models/booking.js";
import { User } from "../src/models/foundation.js";
import { staffRecipients } from "../src/services/city-scope.js";
import { PDF, dayPlus } from "./fixtures.js";
import { GOOD_PW, bearer, startTestDb, stopTestDb, testApp } from "./helpers.js";
import { limitedStaff, marksOf, twoCities } from "./two-cities.js";

/**
 * Priority 1, City-wise data restriction (acceptance 2 and 16, UAT-EA-02, UAT-TM-03, UAT-RR-01).
 * The routes are read from the source, so a new endpoint is tested here without anyone adding it.
 */
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
type RouteDef = { method: string; path: string };
function allRoutes(): RouteDef[] {
  const app = readFileSync(path.join(SRC, "app.ts"), "utf8");
  const perFn = new Map<string, RouteDef[]>();
  for (const f of readdirSync(path.join(SRC, "routes"))) {
    const text = readFileSync(path.join(SRC, "routes", f), "utf8");
    const parts = text.split(/export (?:async )?function (\w+)\(/);
    for (let i = 1; i < parts.length; i += 2) {
      const routes = [...parts[i + 1]!.matchAll(/\br\.(get|post|put|patch|delete)\(\s*"([^"]+)"/g)].map((m) => ({ method: m[1]!.toUpperCase(), path: m[2]! }));
      if (routes.length) perFn.set(parts[i]!, routes);
    }
  }
  const out: RouteDef[] = [];
  for (const m of app.matchAll(/v1\.use\("([^"]*)",\s*(\w+)\(/g)) {
    for (const r of perFn.get(m[2]!) ?? []) out.push({ method: r.method, path: `${m[1] === "/" ? "" : m[1]}${r.path === "/" ? "" : r.path}` || "/" });
  }
  return out;
}

describe("City-wise data restriction", () => {
  const { app, cfg } = testApp();
  const routes = allRoutes();
  let D: Awaited<ReturnType<typeof twoCities>>;
  let secret: string[];
  const t: Record<string, { token: string; userId: string; email: string }> = {};
  const call = (method: string, url: string, token: string) =>
    (request(app) as unknown as Record<string, (u: string) => request.Test>)[method.toLowerCase()]!(`/api/v1${url}`).set(bearer(token));

  beforeAll(async () => {
    await startTestDb();
    D = await twoCities(app, cfg);
    secret = marksOf(D.b);
    for (const role of ["ops", "verifier", "finance", "auditor", "city_manager", "field_executive"] as const) t[role] = await limitedStaff(app, cfg, role, [D.a.cityId]);
  }, 180_000);
  afterAll(stopTestDb);

  it("finds the API's routes in the source", () => {
    expect(routes.length).toBeGreaterThan(200);
    expect(routes).toContainEqual({ method: "GET", path: "/admin/leads" });
    // Every filtered route on the list really exists.
    const known = new Set(routes.map((r) => `${r.method} ${r.path.replace(/:\w+/g, ":x")}`));
    for (const r of CITY_AWARE_ROUTES) expect(known, r).toContain(r.replace(/:\w+/g, ":x"));
  });

  it("no list shows another city's record, whatever the role", async () => {
    const lists = routes.filter((r) => r.method === "GET" && !r.path.includes(":") && !r.path.startsWith("/auth") && !r.path.startsWith("/public") && !r.path.startsWith("/inventory"));
    let opened = 0;
    for (const role of Object.keys(t)) {
      for (const r of lists) {
        const q = r.path.endsWith("/partners") ? "?type=printing" : r.path === "/creatives" ? `?bookingId=${D.a.bookingId}` : r.path.endsWith("/compare") ? "?itemId=SVC-000001" : r.path === "/management/approvals" ? "?mine=false" : r.path === "/tasks" ? "?view=all&state=any" : r.path.startsWith("/crm/report") ? `?from=${dayPlus(-1)}&to=${dayPlus(1)}` : r.path.startsWith("/crm/") ? "?view=all" : "";
        const res = await call("GET", r.path + q, t[role]!.token);
        expect(res.status, `${role} GET ${r.path}`).toBeLessThan(500);
        if (res.status !== 200) continue;
        opened++;
        const text = JSON.stringify(res.body);
        for (const s of secret) expect(text.includes(s), `${role} GET ${r.path} shows ${s}`).toBe(false);
      }
    }
    expect(opened).toBeGreaterThan(60);
  }, 120_000);

  it("lists still show the person's own city", async () => {
    const leads = await call("GET", "/admin/leads", t.ops!.token);
    expect(leads.body.data.items.map((l: { leadId: string }) => l.leadId)).toEqual([D.a.leadId]);
    expect((await call("GET", "/admin/bookings", t.ops!.token)).body.data.map((b: { bookingId: string }) => b.bookingId)).toEqual([D.a.bookingId]);
    expect((await call("GET", "/admin/vendors", t.verifier!.token)).body.data.items.map((v: { vendorId: string }) => v.vendorId)).toEqual([D.a.vendor.vendorId]);
    expect((await call("GET", "/admin/inventory", t.city_manager!.token)).body.data.items.map((i: { inventoryId: string }) => i.inventoryId).sort()).toEqual([D.a.site, D.a.site2].sort());
    expect((await call("GET", "/finance/payments", t.finance!.token)).body.data.map((p: { paymentId: string }) => p.paymentId)).toEqual([D.a.paymentId]);
    expect((await call("GET", "/admin/campaigns", t.city_manager!.token)).body.data.map((c: { campaignId: string }) => c.campaignId)).toEqual([D.a.campaignId]);
    expect((await call("GET", "/all-clears", t.auditor!.token)).body.data.map((c: { allClearId: string }) => c.allClearId)).toEqual([D.a.allClearId]);
    // The central admin sees both cities.
    expect((await call("GET", "/admin/leads", D.staff.admin)).body.data.total).toBe(2);
  });

  /** Runs the calls eight at a time. */
  async function inParallel<T>(list: T[], run: (x: T) => Promise<void>) {
    const queue = [...list];
    await Promise.all(Array.from({ length: 8 }, async () => { for (let x = queue.shift(); x; x = queue.shift()) await run(x); }));
  }
  const staffRoutes = () => routes.filter((r) => r.path.includes(":") && !/^\/(auth|public|vendors|inventory|shortlists|clients|referrals|wallet|files\/signed)(\/|$)/.test(r.path));
  const idsOf = (d: typeof D.a) => [d.cityId, d.vendor.vendorId, d.site, d.leadId, d.quoteId, d.bookingId, d.woId, d.campaignId, d.submissionId, d.allClearId, d.issueId, d.invoiceId, d.paymentId, d.employeeId, d.taskId, d.salesLeadId, d.appointmentId];

  it("another city's ID on any route is 404 or 403, never data or a change", async () => {
    expect(staffRoutes().length).toBeGreaterThan(80);
    const before = await Booking.findById(D.b.bookingId).lean();
    // Every ID on reads; on writes the booking, site and the IDs most routes take.
    const calls = staffRoutes().flatMap((r) => (r.method === "GET" ? idsOf(D.b) : [D.b.bookingId, D.b.site, D.b.leadId, D.b.paymentId, D.b.cityId, D.b.taskId, D.b.salesLeadId, D.b.appointmentId]).map((id) => ({ r, url: r.path.replace(/:\w+/g, id) })));
    await inParallel(calls, async ({ r, url }) => {
      const res = await call(r.method, url, r.path.startsWith("/finance") ? t.finance!.token : t.ops!.token).send(r.method === "GET" ? undefined : {});
      expect([403, 404], `${r.method} ${url} → ${res.status}`).toContain(res.status);
    });
    expect(await Booking.findById(D.b.bookingId).lean()).toEqual(before);
  }, 120_000);

  it("opening an own record never shows the other city's records inside it", async () => {
    let opened = 0;
    const calls = staffRoutes().filter((r) => r.method === "GET").flatMap((r) => idsOf(D.a).map((id) => r.path.replace(/:\w+/g, id)));
    for (const who of ["ops", "verifier", "city_manager", "finance"]) {
      await inParallel(calls, async (url) => {
        const res = await call("GET", url, t[who]!.token);
        expect(res.status, `${who} GET ${url}`).toBeLessThan(500);
        if (res.status !== 200) return;
        opened++;
        const text = JSON.stringify(res.body);
        for (const s of secret) expect(text.includes(s), `${who} GET ${url} shows ${s}`).toBe(false);
      });
    }
    expect(opened).toBeGreaterThan(40);
  }, 120_000);

  it("another city's ID inside a filter, a JSON body or an upload form is refused too", async () => {
    const own = t.ops!.token;
    expect((await call("GET", `/admin/quotes?leadId=${D.b.leadId}`, own)).status).toBe(404);
    expect((await call("GET", `/admin/leads?cityId=${D.b.cityId}`, own)).status).toBe(404);
    expect((await call("POST", "/holds", own).send({ inventoryId: D.b.site2, from: dayPlus(90), to: dayPlus(110), qty: 1 })).status).toBe(404);
    expect((await call("POST", `/admin/leads/${D.a.leadId}/assign`, own).send({ vendorId: D.b.vendor.vendorId })).status).toBe(404);
    expect((await call("DELETE", `/holds/${D.b.holdId}`, own)).status).toBe(404);
    const pay = await call("POST", "/finance/payments", t.finance!.token).field("bookingId", D.b.bookingId).field("amount", "10").field("mode", "neft").field("reference", "X-CITY-1").field("paidOn", dayPlus(0)).attach("file", PDF, { filename: "u.pdf", contentType: "application/pdf" });
    expect(pay.status).toBe(404);
    const art = await call("POST", "/creatives", own).field("bookingId", D.b.bookingId).attach("file", PDF, { filename: "a.pdf", contentType: "application/pdf" });
    expect(art.status).toBe(404);
  });

  it("a KYC document opens for the verifier of that city only", async () => {
    const doc = async (vendorId: string) => (await call("GET", `/admin/vendors/${vendorId}`, D.staff.admin)).body.data.documents[0].fileId as string;
    expect((await call("GET", `/files/${await doc(D.a.vendor.vendorId)}`, t.verifier!.token)).status).toBe(200);
    expect((await call("GET", `/files/${await doc(D.b.vendor.vendorId)}`, t.verifier!.token)).status).toBe(404);
  });

  it("company-wide pages are closed for limited staff and every refusal is logged", async () => {
    const n = await AuditLog.countDocuments({ action: "access.city_denied" });
    expect((await call("GET", "/audit-logs", t.auditor!.token)).status).toBe(403);
    expect((await call("GET", "/admin/settings", t.auditor!.token)).status).toBe(403);
    expect((await call("GET", `/admin/leads/${D.b.leadId}`, t.ops!.token)).status).toBe(404);
    expect(await AuditLog.countDocuments({ action: "access.city_denied" })).toBe(n + 3);
    const last = await AuditLog.findOne({ action: "access.city_denied" }).sort({ _id: -1 }).lean();
    expect(last).toMatchObject({ userId: t.ops!.userId, entityId: D.b.leadId });
  });

  it("a person limited to one city can only take inquiries there", async () => {
    const body = { source: "phone", from: dayPlus(5), to: dayPlus(15), requirement: "Walk-in inquiry", contact: { name: "Suresh", mobile: "+919811100001" } };
    const bad = await call("POST", "/admin/leads", t.city_manager!.token).send({ ...body, city: "Jhansi" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fieldErrors.city).toBeTruthy();
    expect((await call("POST", "/admin/leads", t.city_manager!.token).send(body)).status).toBe(400); // no city at all
    const ok = await call("POST", "/admin/leads", t.city_manager!.token).send({ ...body, city: "gwalior" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect((await call("GET", `/admin/leads/${ok.body.data.leadId}`, t.ops!.token)).status).toBe(200);
  });

  it("changing a person's cities works on their very next request, needs a reason, and is logged", async () => {
    const id = t.ops!.userId;
    const url = `/admin/users/${id}/cities`;
    expect((await call("PUT", url, D.staff.admin).send({ cityIds: [D.b.cityId] })).status).toBe(400);
    expect((await call("PUT", url, t.city_manager!.token).send({ cityIds: null, reason: "try" })).status).toBe(403);
    const ok = await call("PUT", url, D.staff.admin).send({ cityIds: [D.b.cityId], reason: "Moved to Jhansi" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((await call("GET", `/admin/leads/${D.a.leadId}`, t.ops!.token)).status).toBe(404);
    expect((await call("GET", `/admin/leads/${D.b.leadId}`, t.ops!.token)).status).toBe(200);
    expect(await AuditLog.findOne({ action: "user.cities.assign", entityId: id }).lean()).toMatchObject({ reason: "Moved to Jhansi" });
    // All cities again, then back to Gwalior.
    expect((await call("PUT", url, D.staff.admin).send({ cityIds: null, reason: "Covering both" })).status).toBe(200);
    expect((await call("GET", "/admin/leads", t.ops!.token)).body.data.total).toBe(3);
    expect((await call("PUT", url, D.staff.admin).send({ cityIds: [D.a.cityId], reason: "Back to Gwalior" })).status).toBe(200);
    // A City Manager can't be left without a city; an unknown city is refused.
    expect((await call("PUT", `/admin/users/${t.city_manager!.userId}/cities`, D.staff.admin).send({ cityIds: null, reason: "none" })).status).toBe(400);
    expect((await call("PUT", url, D.staff.admin).send({ cityIds: ["CTY-999999"], reason: "unknown" })).status).toBe(400);
  });

  it("notifications about a city go only to staff of that city", async () => {
    const to = (await staffRecipients(["ops", "verifier", "admin"], [D.b.cityId])).map((r) => r.userId);
    expect(to).not.toContain(t.verifier!.userId);
    expect(to).toContain(D.adminId);
    expect((await staffRecipients(["verifier"], [D.a.cityId])).map((r) => r.userId)).toContain(t.verifier!.userId);
    expect((await staffRecipients(["verifier"], [])).map((r) => r.userId)).not.toContain(t.verifier!.userId);
  });

  it("a city-bound account without a city sees nothing", async () => {
    const x = await limitedStaff(app, cfg, "city_manager", []);
    await User.updateOne({ _id: x.userId }, { $set: { cityIds: null } });
    const me = await request(app).get("/api/v1/auth/me").set(bearer(x.token));
    expect(me.body.data.user.cityIds).toEqual([]);
    expect((await call("GET", "/admin/leads", x.token)).body.data.total).toBe(0);
    expect((await call("GET", `/admin/leads/${D.a.leadId}`, x.token)).status).toBe(404);
    expect(GOOD_PW).toBeTruthy();
  });

  it("a booking with sites in two cities is open only to people who cover both", async () => {
    await Booking.updateOne({ _id: D.a.bookingId }, { $set: { cityIds: [D.a.cityId, D.b.cityId].sort() } });
    expect((await call("GET", "/admin/bookings", t.ops!.token)).body.data).toEqual([]);
    expect((await call("GET", `/bookings/${D.a.bookingId}`, t.ops!.token)).status).toBe(404);
    const both = await limitedStaff(app, cfg, "ops", [D.a.cityId, D.b.cityId]);
    expect((await call("GET", "/admin/bookings", both.token)).body.data).toHaveLength(2);
    await Booking.updateOne({ _id: D.a.bookingId }, { $set: { cityIds: [D.a.cityId] } });
  });
});
