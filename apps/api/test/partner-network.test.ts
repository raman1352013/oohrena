import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import { AuditLog } from "../src/models/audit-log.js";
import { Inventory } from "../src/models/inventory.js";
import { allClearVendorFor, approvedRate } from "../src/routes/partner-network.js";
import { approvedVendor, liveListing, PDF } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

const printingCapability = {
  category: "printing",
  facilityAddress: "Plot 12, Industrial Area",
  facilityCity: "Orai",
  machines: "2 x 10ft solvent",
  maxPrintWidthFt: 10,
  materials: ["flex"],
  dailyCapacitySqft: 5000,
  turnaroundH: 24,
  inHouseQc: true,
  citiesDelivered: ["Orai"],
};

/** Takes a vendor's Printing application all the way to the given status through the real API. */
async function printingPartner(app: Express, vendorToken: string, admin: string, to: "submitted" | "approved" | "active") {
  const base = "/api/v1/official-partners/me/applications";
  const id = (await request(app).post(base).set(bearer(vendorToken)).send({ category: "printing" })).body.data.applicationId as string;
  await request(app).patch(`${base}/${id}`).set(bearer(vendorToken)).send({ capability: printingCapability, rateCard: [{ item: "Flex", unit: "per_sqft", rate: 9, gstPct: 18 }] });
  for (const t of ["facility_photo", "equipment_list", "work_sample"]) {
    await request(app).post(`${base}/${id}/documents`).set(bearer(vendorToken)).field("type", t).attach("file", PDF, { filename: "d.pdf", contentType: "application/pdf" });
  }
  expect((await request(app).post(`${base}/${id}/submit`).set(bearer(vendorToken))).status).toBe(200);
  if (to === "submitted") return id;
  const adm = `/api/v1/admin/official-partners/${id}`;
  await request(app).post(`${adm}/decision`).set(bearer(admin)).send({ to: "under_review" });
  for (const check of ["kyc", "capability", "rateCard"]) await request(app).post(`${adm}/checks`).set(bearer(admin)).send({ check, result: "verified" });
  expect((await request(app).post(`${adm}/decision`).set(bearer(admin)).send({ to: "approved" })).status).toBe(200);
  if (to === "active") expect((await request(app).post(`${adm}/decision`).set(bearer(admin)).send({ to: "active" })).status).toBe(200);
  return id;
}

describe("Partner network Phase A", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let admin2 = "";
  let ops = "";
  let auditor = "";
  let finance = "";
  let client = "";
  let vA: { token: string; vendorId: string };
  let vB: { token: string; vendorId: string };
  let vC: { token: string; vendorId: string };
  let appA = "";
  let appB = "";
  let flexId = "";
  let mountId = "";
  let cardA = "";

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    admin2 = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    auditor = (await createStaff(app, cfg, "auditor")).token;
    finance = (await createStaff(app, cfg, "finance")).token;
    client = (await registerClient(app)).token;
    vA = await approvedVendor(app, admin);
    vB = await approvedVendor(app, admin);
    vC = await approvedVendor(app, admin);
    appA = await printingPartner(app, vA.token, admin, "active");
    appB = await printingPartner(app, vB.token, admin, "approved");
  });

  afterAll(async () => {
    await stopTestDb();
  });

  /* ---------- P-3 service catalogue ---------- */
  describe("service catalogue (P-3)", () => {
    it("Admin/Ops manage it; vendors read active items; clients have no access", async () => {
      const body = { category: "printing", name: "Flex printing", unit: "per_sqft", spec: "Star flex, solvent" };
      expect((await request(app).post("/api/v1/service-catalogue").set(bearer(vA.token)).send(body)).status).toBe(403);
      expect((await request(app).post("/api/v1/service-catalogue").set(bearer(auditor)).send(body)).status).toBe(403);
      expect((await request(app).get("/api/v1/service-catalogue").set(bearer(client))).status).toBe(403);
      expect((await request(app).post("/api/v1/service-catalogue").set(bearer(ops)).send({ ...body, unit: "per_hour" })).status).toBe(400);

      const created = await request(app).post("/api/v1/service-catalogue").set(bearer(ops)).send(body);
      expect(created.status).toBe(201);
      expect(created.body.data.itemId).toMatch(/^SVC-\d{6}$/);
      flexId = created.body.data.itemId;
      expect((await request(app).post("/api/v1/service-catalogue").set(bearer(admin)).send({ ...body, name: "FLEX printing" })).status).toBe(409);

      const starter = await request(app).post("/api/v1/service-catalogue/starter").set(bearer(admin));
      expect(starter.status).toBe(201);
      mountId = starter.body.data.find((s: { name: string }) => s.name === "Flex mounting").itemId;
      expect((await request(app).post("/api/v1/service-catalogue/starter").set(bearer(admin))).body.data).toEqual([]);
    });

    it("deactivation needs a reason, hides the item from vendors and keeps it for staff", async () => {
      const night = (await request(app).get("/api/v1/service-catalogue?category=monitoring").set(bearer(ops))).body.data.find((s: { name: string }) => s.name === "Night check visit");
      expect((await request(app).patch(`/api/v1/service-catalogue/${night.itemId}`).set(bearer(ops)).send({ active: false })).status).toBe(400);
      expect((await request(app).patch(`/api/v1/service-catalogue/${night.itemId}`).set(bearer(ops)).send({ active: false, reason: "Not offered in Orai pilot" })).status).toBe(200);
      const vendorView = (await request(app).get("/api/v1/service-catalogue").set(bearer(vA.token))).body.data.map((s: { itemId: string }) => s.itemId);
      expect(vendorView).not.toContain(night.itemId);
      const staffView = (await request(app).get("/api/v1/service-catalogue?all=1").set(bearer(auditor))).body.data.map((s: { itemId: string }) => s.itemId);
      expect(staffView).toContain(night.itemId);
      expect((await request(app).patch("/api/v1/service-catalogue/SVC-999999").set(bearer(ops)).send({ spec: "x", reason: "fix spec" })).status).toBe(404);
    });
  });

  /* ---------- P-4 rate cards ---------- */
  describe("four-level rate cards (P-4)", () => {
    it("only approved/active partners propose, only in their own category, only for their own application", async () => {
      const pending = await printingPartner(app, vC.token, admin, "submitted");
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(vC.token)).send({ applicationId: pending, itemId: flexId, partnerBase: 10, gstPct: 18 })).status).toBe(409);
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(vB.token)).send({ applicationId: appA, itemId: flexId, partnerBase: 10, gstPct: 18 })).status).toBe(404);
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(vA.token)).send({ applicationId: appA, itemId: mountId, partnerBase: 3, gstPct: 18 })).status).toBe(400);
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(ops)).send({ applicationId: appA, itemId: flexId, partnerBase: 10, gstPct: 18 })).status).toBe(403);
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(vA.token)).send({ applicationId: appA, itemId: flexId, partnerBase: -1, gstPct: 18 })).status).toBe(400);

      const res = await request(app).post("/api/v1/rate-cards").set(bearer(vA.token)).send({ applicationId: appA, itemId: flexId, partnerBase: 10, gstPct: 18, note: "Star flex" });
      expect(res.status).toBe(201);
      expect(res.body.data.rateCardId).toMatch(/^RTC-\d{4}-\d{6}$/);
      expect(res.body.data.versions[0].status).toBe("negotiating");
      cardA = res.body.data.rateCardId;
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(vA.token)).send({ applicationId: appA, itemId: flexId, partnerBase: 11, gstPct: 18 })).status).toBe(409);
    });

    it("negotiation history is kept from both sides; other partners get 404", async () => {
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/offers`).set(bearer(ops)).send({ amount: 8, note: "Market is 8" })).status).toBe(200);
      const back = await request(app).post(`/api/v1/rate-cards/${cardA}/offers`).set(bearer(vA.token)).send({ amount: 9 });
      expect(back.body.data.versions[0].offers.map((o: { side: string; amount: number }) => `${o.side}:${o.amount}`)).toEqual(["partner:10", "oohrena:8", "partner:9"]);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/offers`).set(bearer(vB.token)).send({ amount: 1 })).status).toBe(404);
      expect((await request(app).get(`/api/v1/rate-cards/${cardA}`).set(bearer(vB.token))).status).toBe(404);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/offers`).set(bearer(client)).send({ amount: 1 })).status).toBe(403);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/offers`).set(bearer(finance)).send({ amount: 1 })).status).toBe(403);
    });

    it("levels follow the rules; never auto-approved; pricer can't approve; only Admin approves", async () => {
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/levels`).set(bearer(ops)).send({ negotiated: 9, procurement: 9.5, clientSelling: 14 })).status).toBe(400);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/levels`).set(bearer(ops)).send({ negotiated: 9, procurement: 9, clientSelling: 8 })).status).toBe(400);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/levels`).set(bearer(vA.token)).send({ negotiated: 9, procurement: 9, clientSelling: 14 })).status).toBe(403);

      const priced = await request(app).post(`/api/v1/rate-cards/${cardA}/levels`).set(bearer(admin)).send({ negotiated: 9, procurement: 9, clientSelling: 13.5 });
      expect(priced.status).toBe(200);
      expect(priced.body.data.versions[0].status).toBe("pending_approval");
      expect(priced.body.data.approvedVersion).toBeNull();
      expect(await approvedRate(appA, flexId)).toBeNull();

      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/offers`).set(bearer(vA.token)).send({ amount: 9 })).status).toBe(409);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/decision`).set(bearer(ops)).send({ decision: "approve" })).status).toBe(403);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/decision`).set(bearer(admin)).send({ decision: "approve" })).status).toBe(403);
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/decision`).set(bearer(admin2)).send({ decision: "reject" })).status).toBe(400);

      const ok = await request(app).post(`/api/v1/rate-cards/${cardA}/decision`).set(bearer(admin2)).send({ decision: "approve" });
      expect(ok.status).toBe(200);
      expect(ok.body.data.approvedVersion).toBe(1);
      expect(await approvedRate(appA, flexId)).toMatchObject({ version: 1, procurement: 9, clientSelling: 13.5, gstPct: 18 });
      expect((await request(app).post(`/api/v1/rate-cards/${cardA}/decision`).set(bearer(admin2)).send({ decision: "approve" })).status).toBe(409);
    });

    it("partners never see the client selling price; clients see nothing", async () => {
      const own = await request(app).get(`/api/v1/rate-cards/${cardA}`).set(bearer(vA.token));
      expect(own.status).toBe(200);
      expect(own.body.data.versions[0].procurement).toBe(9);
      expect(own.body.data.versions[0]).not.toHaveProperty("clientSelling");
      const noTimes = (key: string, v: unknown) => (/(^at|At)$/.test(key) ? undefined : v); // 13:42:13.516 is no price
      expect(JSON.stringify(own.body, noTimes)).not.toContain("13.5");
      const list = await request(app).get("/api/v1/rate-cards").set(bearer(vA.token));
      expect(JSON.stringify(list.body)).not.toContain("clientSelling");
      expect((await request(app).get("/api/v1/rate-cards").set(bearer(client))).status).toBe(403);
      expect((await request(app).get(`/api/v1/rate-cards/compare?itemId=${flexId}`).set(bearer(vA.token))).status).toBe(403);
      const staff = await request(app).get(`/api/v1/rate-cards/${cardA}`).set(bearer(auditor));
      expect(staff.body.data.versions[0].clientSelling).toBe(13.5);
    });

    it("a new version supersedes the old one only when approved; comparison is like-for-like", async () => {
      const v2 = await request(app).post("/api/v1/rate-cards").set(bearer(vA.token)).send({ applicationId: appA, itemId: flexId, partnerBase: 9.5, gstPct: 18 });
      expect(v2.status).toBe(200);
      expect(v2.body.data.versions.map((v: { status: string }) => v.status)).toEqual(["approved", "negotiating"]);
      await request(app).post(`/api/v1/rate-cards/${cardA}/levels`).set(bearer(ops)).send({ negotiated: 8.5, procurement: 8.5, clientSelling: 13 });
      const appr = await request(app).post(`/api/v1/rate-cards/${cardA}/decision`).set(bearer(admin)).send({ decision: "approve" });
      expect(appr.status).toBe(200);
      expect(appr.body.data.versions.map((v: { status: string }) => v.status)).toEqual(["superseded", "approved"]);
      expect((await approvedRate(appA, flexId))?.procurement).toBe(8.5);

      // Partner B (approved, not yet active) prices the same item; it ranks by procurement.
      const b = (await request(app).post("/api/v1/rate-cards").set(bearer(vB.token)).send({ applicationId: appB, itemId: flexId, partnerBase: 8, gstPct: 18 })).body.data.rateCardId as string;
      await request(app).post(`/api/v1/rate-cards/${b}/levels`).set(bearer(ops)).send({ negotiated: 8, procurement: 7.5, clientSelling: 12 });
      await request(app).post(`/api/v1/rate-cards/${b}/decision`).set(bearer(admin)).send({ decision: "approve" });

      const cmp = await request(app).get(`/api/v1/rate-cards/compare?itemId=${flexId}`).set(bearer(ops));
      expect(cmp.status).toBe(200);
      expect(cmp.body.data.item.itemId).toBe(flexId);
      expect(cmp.body.data.rates.map((r: { vendorId: string; current: { procurement: number } }) => [r.vendorId, r.current.procurement])).toEqual([
        [vB.vendorId, 7.5],
        [vA.vendorId, 8.5],
      ]);
      expect((await request(app).get(`/api/v1/rate-cards/compare?itemId=${mountId}`).set(bearer(ops))).body.data.rates).toEqual([]);

      const logged = await AuditLog.find({ entityId: cardA, action: { $in: ["rate_card.price", "rate_card.approved"] } }).lean();
      expect(logged.length).toBe(4);
    });

    it("rejection needs a reason and lets the partner propose again", async () => {
      const b = (await request(app).get("/api/v1/rate-cards").set(bearer(vB.token))).body.data[0].rateCardId as string;
      await request(app).post("/api/v1/rate-cards").set(bearer(vB.token)).send({ applicationId: appB, itemId: flexId, partnerBase: 12, gstPct: 18 });
      await request(app).post(`/api/v1/rate-cards/${b}/levels`).set(bearer(ops)).send({ negotiated: 12, procurement: 12, clientSelling: 15 });
      const rej = await request(app).post(`/api/v1/rate-cards/${b}/decision`).set(bearer(admin)).send({ decision: "reject", reason: "Above market" });
      expect(rej.status).toBe(200);
      expect(rej.body.data.approvedVersion).toBe(1);
      expect(rej.body.data.versions.map((v: { status: string }) => v.status)).toEqual(["approved", "rejected"]);
      expect((await request(app).post("/api/v1/rate-cards").set(bearer(vB.token)).send({ applicationId: appB, itemId: flexId, partnerBase: 8.2, gstPct: 18 })).status).toBe(200);
    });
  });

  /* ---------- P-2 asset owner vs vendor ---------- */
  describe("asset owner vs listing vendor (P-2)", () => {
    let site = "";

    it("vendor declares ownership only for own listings; the listing record is untouched", async () => {
      site = await liveListing(app, vA.token, admin);
      const before = await Inventory.findById(site).lean();
      const list = await request(app).get("/api/v1/asset-ownership/me").set(bearer(vA.token));
      // T-015 + G-08: a live listing always has a verified declaration with a document (the fixture does both).
      expect(list.body.data.find((x: { inventoryId: string }) => x.inventoryId === site).ownership).toMatchObject({ ownerType: "self", status: "verified" });

      expect((await request(app).put(`/api/v1/asset-ownership/me/${site}`).set(bearer(vB.token)).send({ ownerType: "self" })).status).toBe(404);
      expect((await request(app).put(`/api/v1/asset-ownership/me/${site}`).set(bearer(vA.token)).send({ ownerType: "third_party", ownerName: "Gupta Estates" })).status).toBe(400);
      expect(
        (await request(app).put(`/api/v1/asset-ownership/me/${site}`).set(bearer(vA.token)).send({ ownerType: "third_party", ownerName: "X", ownerVendorId: vA.vendorId, authorisationRef: "A-1", authorisedUntil: "2027-12-31", allClearBy: "owner" })).status,
      ).toBe(400);
      expect(
        (await request(app).put(`/api/v1/asset-ownership/me/${site}`).set(bearer(vA.token)).send({ ownerType: "third_party", ownerName: "X", ownerVendorId: "VND-999999", authorisationRef: "A-1", authorisedUntil: "2027-12-31", allClearBy: "owner" })).status,
      ).toBe(400);

      const ok = await request(app).put(`/api/v1/asset-ownership/me/${site}`).set(bearer(vA.token)).send({
        ownerType: "third_party",
        ownerName: "Gupta Estates",
        ownerVendorId: vC.vendorId,
        authorisationRef: "Agreement 12/2026",
        authorisedUntil: "2027-12-31",
        allClearBy: "owner",
      });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({ status: "declared", listingVendorId: vA.vendorId, ownerVendorId: vC.vendorId, allClearVendorId: vC.vendorId });

      const after = await Inventory.findById(site).lean();
      expect(after?.vendorId).toBe(before?.vendorId);
      expect(after?.ownership).toBe(before?.ownership);
      expect(after?.status).toBe(before?.status);
    });

    it("All Clear stays with the listing vendor until verified; verification needs the right role and a reason to reject", async () => {
      expect(await allClearVendorFor(site)).toBe(vA.vendorId);
      expect((await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(ops)).send({ result: "verified" })).status).toBe(403);
      expect((await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(vA.token)).send({ result: "verified" })).status).toBe(403);
      expect((await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(admin)).send({ result: "rejected" })).status).toBe(400);
      expect((await request(app).get("/api/v1/asset-ownership?status=declared").set(bearer(auditor))).body.data.map((x: { inventoryId: string }) => x.inventoryId)).toContain(site);
      // G-08: the new owner's authorisation needs its own document before it can be verified.
      expect((await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(admin)).send({ result: "verified" })).status).toBe(409);
      expect((await request(app).post(`/api/v1/asset-ownership/me/${site}/documents`).set(bearer(vA.token)).attach("file", PDF, { filename: "agreement.pdf", contentType: "application/pdf" })).status).toBe(201);

      const ok = await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(admin)).send({ result: "verified" });
      expect(ok.status).toBe(200);
      expect(await allClearVendorFor(site)).toBe(vC.vendorId);
      expect((await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(admin)).send({ result: "verified" })).status).toBe(409);
    });

    it("any change goes back to Declared; an owner off-platform leaves All Clear unassigned", async () => {
      await request(app).put(`/api/v1/asset-ownership/me/${site}`).set(bearer(vA.token)).send({
        ownerType: "third_party",
        ownerName: "Sharma Family Trust",
        authorisationRef: "Letter 3/2026",
        authorisedUntil: "2027-06-30",
        allClearBy: "owner",
      });
      expect(await allClearVendorFor(site)).toBe(vA.vendorId); // declared again → listing vendor until re-verified
      await request(app).post(`/api/v1/asset-ownership/me/${site}/documents`).set(bearer(vA.token)).attach("file", PDF, { filename: "letter.pdf", contentType: "application/pdf" });
      await request(app).post(`/api/v1/asset-ownership/${site}/verify`).set(bearer(admin)).send({ result: "verified" });
      expect(await allClearVendorFor(site)).toBeNull();
      const log = await AuditLog.find({ entityId: site, action: /^asset_ownership\./ }).lean();
      expect(log.map((l) => l.action).sort()).toEqual([
        "asset_ownership.declare", "asset_ownership.declare", "asset_ownership.declare",
        "asset_ownership.document.add", "asset_ownership.document.add", "asset_ownership.document.add",
        "asset_ownership.verified", "asset_ownership.verified",
      ]);
    });
  });
});
