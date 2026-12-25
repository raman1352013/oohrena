import request from "supertest";
import { expect } from "vitest";
import { inflateSync } from "node:zlib";
import type { Express } from "express";
import { todayIST } from "@oohrena/shared";
import { bearer, panFor, vendorPayload } from "./helpers.js";
import { Vendor } from "../src/models/foundation.js";
import { AssetOwnership } from "../src/models/partner-network.js";
import { Inventory } from "../src/models/inventory.js";
import { MediaRate } from "../src/models/media-rate.js";

export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

/** What stands where on a PDF made by lib/pdf.ts: one compressed stream a page; x from the left edge, y from the bottom. */
export function pdfLines(file: Buffer) {
  // By the length each stream states: its last byte may itself be a line break.
  const streams = [...file.toString("latin1").matchAll(/\/Length (\d+)[^>]*>>\s*stream\n/g)].map((m) => {
    const from = m.index + m[0].length;
    return inflateSync(file.subarray(from, from + Number(m[1]))).toString("latin1");
  });
  const text = (tj: string) => [...tj.matchAll(/<([0-9a-f]*)>/g)].map((h) => Buffer.from(h[1]!, "hex").toString("latin1")).join("");
  return streams.flatMap((s, i) => [...s.matchAll(/1 0 0 1 (\S+) (\S+) Tm([\s\S]*?)ET/g)].map((m) => ({ page: i + 1, x: Number(m[1]), y: Number(m[2]), text: text(m[3]!) })));
}
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
export const png = (n: number) => Buffer.concat([PNG, Buffer.from(`#${n}`)]);

/** Registers a vendor, uploads PAN and has Admin approve KYC. */
export async function approvedVendor(app: Express, adminToken: string, o: Record<string, unknown> = {}) {
  const res = await request(app).post("/api/v1/vendors/register").set("x-auth-mode", "token").send(vendorPayload(o));
  expect(res.status).toBe(201);
  const v = { token: res.body.data.token as string, vendorId: res.body.data.vendorId as string };
  // PAN is required for KYC approval
  await Vendor.updateOne({ _id: v.vendorId }, { $set: { pan: panFor() } });
  await request(app).post("/api/v1/vendors/me/documents").set(bearer(v.token)).field("type", "pan").attach("file", PDF, { filename: "pan.pdf", contentType: "application/pdf" });
  expect((await request(app).post(`/api/v1/admin/vendors/${v.vendorId}/kyc-decision`).set(bearer(adminToken)).send({ decision: "approve" })).status).toBe(200);
  return v;
}

let seq = 0;
export const listingBody = (o: Record<string, unknown> = {}) => ({
  category: "hoarding", title: `Fixture Hoarding ${++seq}`, city: "Gwalior", locality: "Phoolbagh", landmark: "Near Phoolbagh Chowk",
  address: "Phoolbagh Road", pin: "474001", lat: 26.2 + seq * 0.001, lng: 78.17 + seq * 0.001, rate: 40000, pricingUnit: "per_month", quantity: 1,
  attributes: { widthFt: 40, heightFt: 20 }, ...o,
});

/** The declarations a listing needs before it can leave Draft: permit (not required) and owner (self). */
export async function declareSite(app: Express, vendorToken: string, id: string) {
  expect((await request(app).put(`/api/v1/vendors/me/inventory/${id}/permit`).set(bearer(vendorToken)).field("required", "false")).status).toBe(200);
  expect((await request(app).put(`/api/v1/asset-ownership/me/${id}`).set(bearer(vendorToken)).send({ ownerType: "self" })).status).toBe(200);
  await ownershipVerified(app, vendorToken, id);
  await captureGps(app, vendorToken, id);
}

/** G-08: the vendor attaches the ownership document and a verifier has verified the declaration. */
export async function ownershipVerified(app: Express, vendorToken: string, id: string) {
  const d = await request(app).post(`/api/v1/asset-ownership/me/${id}/documents`).set(bearer(vendorToken)).attach("file", PDF, { filename: "ownership.pdf", contentType: "application/pdf" });
  expect(d.status, JSON.stringify(d.body)).toBe(201);
  await AssetOwnership.updateOne({ _id: id }, { $set: { status: "verified", verifiedBy: "USR-FIXTURE", verifiedAt: new Date() } });
}

/** Vendor captures the site GPS on a device standing at the pin (V1.9), so no field check is needed. */
export async function captureGps(app: Express, vendorToken: string, id: string, o: Record<string, unknown> = {}) {
  const l = await request(app).get(`/api/v1/vendors/me/inventory/${id}`).set(bearer(vendorToken));
  expect(l.status).toBe(200);
  const g = await request(app).put(`/api/v1/vendors/me/inventory/${id}/gps`).set(bearer(vendorToken)).send({ source: "device", lat: l.body.data.lat, lng: l.body.data.lng, accuracyM: 8, ...o });
  expect(g.status, JSON.stringify(g.body)).toBe(200);
  return g.body.data;
}

/**
 * Module 08: an approved media rate in use today (the approval flow itself is in media-rates.test.ts). Quotes need one.
 * Written straight to the database, so the default client rate above the negotiated rate is a rate priced before D41
 * (still used as stored until re-priced); since D41 the price step sets client rate = negotiated.
 */
export async function approvedMediaRate(id: string, clientRate = 50000, o: Record<string, unknown> = {}) {
  const l = (await Inventory.findById(id).lean())!;
  const at = new Date();
  await MediaRate.create({
    _id: id, vendorId: l.vendorId,
    versions: [{
      version: 1, status: "approved", unit: l.pricingUnit, vendorRate: l.rate, negotiated: l.rate, clientRate, validFrom: dayPlus(-2), validUntil: dayPlus(400),
      pricedBy: "USR-FIXTURE-1", pricedAt: at, decidedBy: "USR-FIXTURE-2", decidedAt: at, createdBy: "USR-FIXTURE-1", createdAt: at, ...o,
    }],
  });
}

/** Creates, photographs, submits and approves a listing with an approved media rate (unless `withRate` is false); returns its Inventory ID. */
export async function liveListing(app: Express, vendorToken: string, adminToken: string, o: Record<string, unknown> = {}, price = 50000, withRate = true) {
  const c = await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendorToken)).send(listingBody(o));
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  const id = c.body.data.inventoryId as string;
  expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(vendorToken)).attach("photos", png(Math.random()), { filename: "s.png", contentType: "image/png" })).status).toBe(201);
  await declareSite(app, vendorToken, id);
  expect((await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendorToken))).status).toBe(200);
  const d = await request(app).post(`/api/v1/admin/inventory/${id}/decision`).set(bearer(adminToken)).send({ decision: "approve", indicativePrice: price });
  expect(d.status, JSON.stringify(d.body)).toBe(200);
  if (withRate) await approvedMediaRate(id, price);
  return id;
}

/** Calendar date N days from today (UTC-based; tests only need "comfortably in the future"). */
/** The calendar day in India, like the API: with UTC every run between 00:00 and 05:30 IST was a day off. */
export const dayPlus = (n: number) => todayIST(Date.now() + n * 86_400_000);

/** Runs the full chain: listing → client inquiry → review/assign → quote → release → client approval → booking → work order. */
export async function bookedWorkOrder(app: Express, adminToken: string, vendor: { token: string; vendorId: string }, o: { from?: string; to?: string; listing?: Record<string, unknown> } = {}) {
  const { registerClient } = await import("./helpers.js");
  const A = bearer(adminToken);
  const inv = await liveListing(app, vendor.token, adminToken, o.listing ?? {});
  await request(app).patch(`/api/v1/vendors/me/inventory/${inv}/availability-mode`).set(bearer(vendor.token)).send({ mode: "managed" });
  const client = await registerClient(app);
  const from = o.from ?? dayPlus(10);
  const to = o.to ?? dayPlus(39);
  const leadId = (await request(app).post("/api/v1/leads").set(bearer(client.token)).send({ inventoryIds: [inv], from, to, requirement: "Campaign for execution tests" })).body.data.leadId;
  await request(app).post(`/api/v1/admin/leads/${leadId}/status`).set(A).send({ status: "under_review" });
  await request(app).post(`/api/v1/admin/leads/${leadId}/assign`).set(A).send({ vendorId: vendor.vendorId });
  const quoteId = (await request(app).post("/api/v1/admin/quotes").set(A).send({ leadId, items: [{ inventoryId: inv, from, to, production: 1000, installation: 1000 }] })).body.data.quoteId;
  await request(app).post(`/api/v1/admin/quotes/${quoteId}/approve`).set(A);
  await request(app).post(`/api/v1/quotes/${quoteId}/decision`).set(bearer(client.token)).send({ decision: "approve" });
  const bookingId = (await request(app).post("/api/v1/admin/bookings").set(A).send({ quoteId })).body.data.bookingId as string;
  const wo = await request(app).post(`/api/v1/admin/bookings/${bookingId}/work-order`).set(A).send({ instructions: "Mount and upload proof" });
  expect(wo.status, JSON.stringify(wo.body)).toBe(201);
  return { inv, client, leadId, quoteId, bookingId, woId: wo.body.data[0].workOrderId as string, from, to };
}

/** P-8 Layer 1: two before and three after photos (fresh bytes, the Appendix G minimum) with the installer's name. */
export function installationProof(app: Express, token: string, woId: string, inv: string, fields: Record<string, string | number> = {}, o: { before?: number; after?: number } = {}) {
  let r = request(app).post(`/api/v1/work-orders/${woId}/installation-proof`).set(bearer(token)).field("inventoryId", inv).field("installerName", "Ramesh Kumar");
  for (const [k, v] of Object.entries(fields)) r = r.field(k, String(v));
  for (let i = 0; i < (o.before ?? 2); i++) r = r.attach("before", png(Math.random()), { filename: `before-${i}.png`, contentType: "image/png" });
  for (let i = 0; i < (o.after ?? 3); i++) r = r.attach("after", png(Math.random()), { filename: `after-${i}.png`, contentType: "image/png" });
  return r;
}

/** Adds fresh photos to a set built by hand with one before and one after photo, up to the approved minimum. */
export const restOfSet = (r: request.Test) =>
  (["before", "after", "after"] as const).reduce((x, phase, i) => x.attach(phase, png(Math.random()), { filename: `more-${i}.png`, contentType: "image/png" }), r);

/** Admin approves a Layer 1 set (a reason is given so flagged sets pass too). */
export const approveInstallation = (app: Express, adminToken: string, submissionId: string) =>
  request(app).post(`/api/v1/admin/installation-proofs/${submissionId}/decision`).set(bearer(adminToken)).send({ decision: "approve", reason: "Checked on review" });
