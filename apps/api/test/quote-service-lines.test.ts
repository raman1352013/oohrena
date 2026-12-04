import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import { AuditLog } from "../src/models/audit-log.js";
import { Booking, Quote } from "../src/models/booking.js";
import { approvedVendor, dayPlus, liveListing, PDF } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** P-5: quote lines priced from approved partner rate versions; each line keeps the version it used. */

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

async function activePrintingPartner(app: Express, vendorToken: string, admin: string) {
  const base = "/api/v1/official-partners/me/applications";
  const id = (await request(app).post(base).set(bearer(vendorToken)).send({ category: "printing" })).body.data.applicationId as string;
  await request(app).patch(`${base}/${id}`).set(bearer(vendorToken)).send({ capability: printingCapability, rateCard: [{ item: "Flex", unit: "per_sqft", rate: 9, gstPct: 18 }] });
  for (const t of ["facility_photo", "equipment_list", "work_sample"]) {
    await request(app).post(`${base}/${id}/documents`).set(bearer(vendorToken)).field("type", t).attach("file", PDF, { filename: "d.pdf", contentType: "application/pdf" });
  }
  expect((await request(app).post(`${base}/${id}/submit`).set(bearer(vendorToken))).status).toBe(200);
  const adm = `/api/v1/admin/official-partners/${id}`;
  await request(app).post(`${adm}/decision`).set(bearer(admin)).send({ to: "under_review" });
  for (const check of ["kyc", "capability", "rateCard"]) await request(app).post(`${adm}/checks`).set(bearer(admin)).send({ check, result: "verified" });
  expect((await request(app).post(`${adm}/decision`).set(bearer(admin)).send({ to: "approved" })).status).toBe(200);
  expect((await request(app).post(`${adm}/decision`).set(bearer(admin)).send({ to: "active" })).status).toBe(200);
  return id;
}

describe("P-5 quote service lines from approved partner rates", () => {
  const { app, cfg } = testApp();
  let admin = "";
  let ops = "";
  let vendor: { token: string; vendorId: string };
  let partner: { token: string; vendorId: string };
  let partner2: { token: string; vendorId: string };
  let appP = "";
  let appP2 = "";
  let flexId = "";
  let mountId = "";
  let card = ""; // approved at v1: procurement 9, selling 13.5
  let draftCard = ""; // never approved
  let mountCard = ""; // partner2, later suspended

  const A = () => bearer(admin);

  /** Prices one version with Ops and approves it with Admin (maker-checker). */
  async function approve(rateCardId: string, procurement: number, clientSelling: number) {
    expect((await request(app).post(`/api/v1/rate-cards/${rateCardId}/levels`).set(bearer(ops)).send({ negotiated: procurement, procurement, clientSelling })).status).toBe(200);
    expect((await request(app).post(`/api/v1/rate-cards/${rateCardId}/decision`).set(A()).send({ decision: "approve" })).status).toBe(200);
  }

  async function assignedLead() {
    const inv = await liveListing(app, vendor.token, admin, {}, 50000);
    await request(app).patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`).set(bearer(vendor.token)).send({ mode: "managed" });
    const client = await registerClient(app);
    const from = dayPlus(40);
    const to = dayPlus(69);
    const l = await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [inv], from, to, requirement: "Festive campaign for new branch" });
    const leadId = l.body.data.leadId as string;
    await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A()).send({ status: "under_review" });
    expect((await request(app).post(`/api/v1/admin/leads/${leadId}/assign`).set(A()).send({ vendorId: vendor.vendorId })).status).toBe(201);
    return { inv, client, leadId, item: { inventoryId: inv, from, to, qty: 1, production: 0, installation: 0 } };
  }

  beforeAll(async () => {
    await startTestDb();
    admin = (await createStaff(app, cfg, "admin")).token;
    ops = (await createStaff(app, cfg, "ops")).token;
    vendor = await approvedVendor(app, admin);
    partner = await approvedVendor(app, admin);
    partner2 = await approvedVendor(app, admin);
    appP = await activePrintingPartner(app, partner.token, admin);
    appP2 = await activePrintingPartner(app, partner2.token, admin);

    const starter = (await request(app).post("/api/v1/service-catalogue/starter").set(A())).body.data as { name: string; itemId: string }[];
    flexId = starter.find((s) => s.name === "Flex printing")!.itemId;
    mountId = starter.find((s) => s.name === "Vinyl printing")!.itemId;

    card = (await request(app).post("/api/v1/rate-cards").set(bearer(partner.token)).send({ applicationId: appP, itemId: flexId, partnerBase: 10, gstPct: 18 })).body.data.rateCardId;
    await approve(card, 9, 13.5);
    draftCard = (await request(app).post("/api/v1/rate-cards").set(bearer(partner.token)).send({ applicationId: appP, itemId: mountId, partnerBase: 20, gstPct: 18 })).body.data.rateCardId;
    mountCard = (await request(app).post("/api/v1/rate-cards").set(bearer(partner2.token)).send({ applicationId: appP2, itemId: mountId, partnerBase: 18, gstPct: 18 })).body.data.rateCardId;
    await approve(mountCard, 16, 22);
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it("prices a service line from the approved version and stores that version", async () => {
    const x = await assignedLead();
    const q = await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId: x.leadId, items: [x.item], services: [{ rateCardId: card, qty: 200, inventoryId: x.inv }] });
    expect(q.status, JSON.stringify(q.body)).toBe(201);
    const s = q.body.data.services[0];
    expect(s).toMatchObject({ rateCardId: card, rateVersion: 1, partnerVendorId: partner.vendorId, applicationId: appP, unitPrice: 13.5, procurement: 9, qty: 200, amount: 2700, cost: 1800, inventoryId: x.inv });
    expect(q.body.data.servicesTotal).toBe(2700);
    expect(q.body.data.subtotal).toBe(q.body.data.mediaTotal + 2700);
    expect(q.body.data.servicesCostTotal).toBe(1800);

    const audit = await AuditLog.findOne({ action: "quote.create", entityId: q.body.data.quoteId }).lean();
    expect((audit!.after as { services: string[] }).services).toEqual([`${card}@v1x200`]);
  });

  it("refuses rates that aren't approved, suspended partners and sites not on the quote", async () => {
    const x = await assignedLead();
    const post = (services: unknown[]) => request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId: x.leadId, items: [x.item], services });
    expect((await post([{ rateCardId: draftCard, qty: 1 }])).status).toBe(409);
    expect((await post([{ rateCardId: "RTC-2026-999999", qty: 1 }])).status).toBe(409);
    expect((await post([{ rateCardId: card, qty: 1, inventoryId: "INV-HRD-999999" }])).status).toBe(409);
    expect((await post([{ rateCardId: card, qty: 0 }])).status).toBe(400);
    expect((await post([{ rateCardId: card, qty: 1, unitPrice: 1 }])).status).toBe(400); // price never comes from the screen
  });

  it("clients see the selling price only — never partner, procurement, cost or rate card", async () => {
    const x = await assignedLead();
    const q = await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId: x.leadId, items: [x.item], services: [{ rateCardId: card, qty: 100 }] });
    expect((await request(app).post(`/api/v1/admin/quotes/${q.body.data.quoteId}/approve`).set(A())).status).toBe(200);
    const view = await request(app).get(`/api/v1/quotes/${q.body.data.quoteId}`).set(bearer(x.client.token));
    expect(view.status).toBe(200);
    const s = view.body.data.services[0];
    expect(s).toMatchObject({ itemName: "Flex printing", type: "Printing", qty: 100, unitPrice: 13.5, amount: 1350 });
    for (const k of ["procurement", "cost", "rateCardId", "rateVersion", "partnerVendorId", "applicationId"]) expect(s).not.toHaveProperty(k);
    expect(JSON.stringify(view.body)).not.toContain(partner.vendorId);
    expect(view.body.data).not.toHaveProperty("servicesCostTotal");

    const pdf = await request(app).get(`/api/v1/quotes/${q.body.data.quoteId}?format=pdf`).set(bearer(x.client.token));
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
  });

  it("editing a draft keeps service lines and the fee; a new approved version blocks release until re-saved", async () => {
    const x = await assignedLead();
    const q = await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId: x.leadId, items: [x.item], serviceFeePct: 8, services: [{ rateCardId: mountCard, qty: 10 }] });
    const id = q.body.data.quoteId as string;
    const edited = await request(app).patch(`/api/v1/admin/quotes/${id}`).set(A()).send({ terms: "50% advance" });
    expect(edited.status).toBe(200);
    expect(edited.body.data.serviceFeePct).toBe(8);
    expect(edited.body.data.services.map((s: { rateCardId: string; rateVersion: number }) => `${s.rateCardId}@${s.rateVersion}`)).toEqual([`${mountCard}@1`]);

    // Partner2 gets a new approved rate: the draft still holds v1, so release is refused.
    await request(app).post("/api/v1/rate-cards").set(bearer(partner2.token)).send({ applicationId: appP2, itemId: mountId, partnerBase: 17, gstPct: 18 });
    await approve(mountCard, 15, 21);
    const blocked = await request(app).post(`/api/v1/admin/quotes/${id}/approve`).set(A());
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain("partner rate changed");

    const resaved = await request(app).patch(`/api/v1/admin/quotes/${id}`).set(A()).send({});
    expect(resaved.body.data.services[0]).toMatchObject({ rateVersion: 2, unitPrice: 21, amount: 210 });
    expect((await request(app).post(`/api/v1/admin/quotes/${id}/approve`).set(A())).status).toBe(200);
  });

  it("a suspended partner's rate can't be quoted", async () => {
    expect((await request(app).post(`/api/v1/admin/official-partners/${appP2}/decision`).set(A()).send({ to: "suspended", reason: "Quality complaints" })).status).toBe(200);
    const x = await assignedLead();
    const r = await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId: x.leadId, items: [x.item], services: [{ rateCardId: mountCard, qty: 1 }] });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body.error.details)).toContain("not an approved Official Partner");
    await request(app).post(`/api/v1/admin/official-partners/${appP2}/decision`).set(A()).send({ to: "active" });
  });

  it("the booking carries the service lines with their rate versions; only staff can build quotes", async () => {
    const x = await assignedLead();
    const q = await request(app).post("/api/v1/admin/quotes").set(A()).send({ leadId: x.leadId, items: [x.item], services: [{ rateCardId: card, qty: 50, inventoryId: x.inv }] });
    const id = q.body.data.quoteId as string;
    await request(app).post(`/api/v1/admin/quotes/${id}/approve`).set(A());
    await request(app).post(`/api/v1/quotes/${id}/decision`).set(bearer(x.client.token)).send({ decision: "approve" });
    const b = await request(app).post("/api/v1/admin/bookings").set(A()).send({ quoteId: id });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    const booking = await Booking.findById(b.body.data.bookingId).lean();
    expect(booking!.services!.map((s) => [s.rateCardId, s.rateVersion, s.partnerVendorId, s.amount])).toEqual([[card, 1, partner.vendorId, 675]]);
    expect((await Quote.findById(id).lean())!.services![0]!.rateVersion).toBe(1);

    expect((await request(app).post("/api/v1/admin/quotes").set(bearer(partner.token)).send({ leadId: x.leadId, items: [x.item] })).status).toBe(403);
  });
});
