import request from "supertest";
import { expect } from "vitest";
import type { Express } from "express";
import type { Role } from "@oohrena/shared";
import type { Config } from "../src/config.js";
import { cityRowFor } from "../src/lib/city-resolver.js";
import { nextId } from "../src/lib/ids.js";
import { AllClear } from "../src/models/all-clear.js";
import { AvailabilityBlock } from "../src/models/availability.js";
import { Campaign } from "../src/models/execution.js";
import { Employee } from "../src/models/employee.js";
import { User } from "../src/models/foundation.js";
import { hashPassword } from "../src/services/session.js";
import { PDF, approveInstallation, approvedVendor, bookedWorkOrder, dayPlus, installationProof, liveListing } from "./fixtures.js";
import { GOOD_PW, bearer, createStaff, mobileFor, uniq } from "./helpers.js";

export const GWALIOR = { stateCode: "MP", district: "Gwalior", city: "Gwalior" } as const;
export const JHANSI = { stateCode: "UP", district: "Jhansi", city: "Jhansi" } as const;

/** A staff login limited to the given cities. */
export async function limitedStaff(app: Express, cfg: Config, role: Role, cityIds: string[]) {
  const email = `${role}-${uniq()}@example.test`;
  const userId = await nextId("USR");
  await User.create({ _id: userId, email, mobile: mobileFor(), fullName: `Limited ${role}`, passwordHash: await hashPassword(cfg, GOOD_PW), role, isStaff: true, cityIds });
  const res = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email, password: GOOD_PW });
  expect(res.status).toBe(200);
  return { token: res.body.data.token as string, userId, email };
}

export type CityData = Awaited<ReturnType<typeof cityChain>>;

/** The whole business chain in one city, through the API: vendor → site → inquiry → booking → proof → money → issue. */
export async function cityChain(app: Express, cfg: Config, staff: { admin: string; admin2: string; finance: string; finance2: string }, city: { stateCode: "MP" | "UP"; district: string; city: string }, pin: string, lat: number) {
  const A = bearer(staff.admin);
  const vendor = await approvedVendor(app, staff.admin, { city: city.city, legalName: `${city.city} Outdoor Media` });
  const listing = { city: city.city, pin, lat, lng: 78.5, title: `${city.city} Station Hoarding`, locality: `${city.city} Station` };
  const b = await bookedWorkOrder(app, staff.admin, vendor, { listing });
  const cityId = await cityRowFor(city);
  const campaign = (await Campaign.findOne({ bookingId: b.bookingId }).lean())!;

  const proof = await installationProof(app, vendor.token, b.woId, b.inv);
  expect(proof.status, JSON.stringify(proof.body)).toBe(201);
  const submissionId = proof.body.data.submissionId as string;
  expect((await approveInstallation(app, staff.admin2, submissionId)).status).toBe(200);
  const allClear = (await AllClear.findOne({ bookingId: b.bookingId }).lean())!;

  const issue = await request(app).post(`/api/v1/campaigns/${campaign._id}/issues`).set(A).send({ workOrderId: b.woId, category: "other", description: `${city.city} light not working` });
  expect(issue.status, JSON.stringify(issue.body)).toBe(201);
  const invoice = await request(app).post("/api/v1/finance/invoices").set(bearer(staff.finance)).send({ bookingId: b.bookingId, advancePct: 50 });
  expect(invoice.status, JSON.stringify(invoice.body)).toBe(201);
  const pay = await request(app).post("/api/v1/finance/payments").set(bearer(staff.finance))
    .field("bookingId", b.bookingId).field("amount", "1000").field("mode", "neft").field("reference", `UTR${city.city}${uniq()}`).field("paidOn", dayPlus(0))
    .attach("file", PDF, { filename: "utr.pdf", contentType: "application/pdf" });
  expect(pay.status, JSON.stringify(pay.body)).toBe(201);
  // A second site stays free for holds, and a hold on it.
  const site2 = await liveListing(app, vendor.token, staff.admin, { ...listing, title: `${city.city} Bus Stand Hoarding`, lat: lat + 0.02 });
  const hold = await request(app).post("/api/v1/holds").set(A).send({ inventoryId: site2, from: dayPlus(60), to: dayPlus(80), qty: 1 });
  expect(hold.status, JSON.stringify(hold.body)).toBe(201);
  expect(await AvailabilityBlock.countDocuments({ inventoryId: site2 })).toBe(1);

  // Priority 2: the city's own field executive with a task, a sales lead, an appointment and a daily report.
  const field = await limitedStaff(app, cfg, "field_executive", [cityId]);
  const employeeId = await nextId("EMP");
  await Employee.create({ _id: employeeId, userId: field.userId, departmentId: "DPT-000001", designation: `${city.city} Field Executive`, joinedOn: dayPlus(-30), status: "active", createdBy: "test" });
  const F = bearer(field.token);
  const task = await request(app).post("/api/v1/tasks").set(A).send({ title: `${city.city} bus stand survey`, assigneeId: field.userId, cityId, dueAt: new Date(Date.now() + 86_400_000).toISOString() });
  expect(task.status, JSON.stringify(task.body)).toBe(201);
  const sales = await request(app).post("/api/v1/crm/leads").set(F).send({ kind: "vendor", businessName: `${city.city} Wall Paints`, contactName: "Owner", mobile: mobileFor(), cityId, categories: ["media_owner"], source: "phone" });
  expect(sales.status, JSON.stringify(sales.body)).toBe(201);
  const salesLeadId = sales.body.data.salesLeadId as string;
  const meet = await request(app).post(`/api/v1/crm/leads/${salesLeadId}/appointments`).set(F).send({ at: new Date(Date.now() + 86_400_000).toISOString(), purpose: `${city.city} first meeting` });
  expect(meet.status, JSON.stringify(meet.body)).toBe(201);
  expect((await request(app).put("/api/v1/daily-reports/mine").set(F).send({ summary: `${city.city} owners met` })).status).toBe(200);

  return {
    fieldId: field.userId, employeeId, taskId: task.body.data.taskId as string, salesLeadId, appointmentId: meet.body.data.appointments[0].appointmentId as string,
    cityId, city: city.city, vendor, site: b.inv, site2, leadId: b.leadId, quoteId: b.quoteId, bookingId: b.bookingId, woId: b.woId, campaignId: campaign._id,
    submissionId, allClearId: allClear._id, issueId: (issue.body.data.issueId ?? issue.body.data._id) as string, invoiceId: invoice.body.data.invoiceId as string, paymentId: pay.body.data.paymentId as string, holdId: hold.body.data.holdId as string,
    client: b.client,
  };
}

export async function twoCities(app: Express, cfg: Config) {
  const admin = await createStaff(app, cfg, "admin");
  const admin2 = await createStaff(app, cfg, "admin");
  const finance = await createStaff(app, cfg, "finance");
  const finance2 = await createStaff(app, cfg, "finance");
  const staff = { admin: admin.token, admin2: admin2.token, finance: finance.token, finance2: finance2.token };
  const a = await cityChain(app, cfg, staff, GWALIOR, "474001", 26.2);
  const b = await cityChain(app, cfg, staff, JHANSI, "284001", 25.45);
  return { staff, adminId: admin.userId, a, b };
}

/** Everything that identifies a city's records; none of it may reach someone limited to the other city. */
export const marksOf = (d: CityData) => [
  d.cityId, d.vendor.vendorId, d.site, d.site2, d.leadId, d.quoteId, d.bookingId, d.woId, d.campaignId, d.submissionId, d.allClearId, d.issueId, d.invoiceId, d.paymentId, d.holdId,
  d.fieldId, d.employeeId, d.taskId, d.salesLeadId, d.appointmentId, `${d.city} Field Executive`, `${d.city} bus stand survey`, `${d.city} Wall Paints`, `${d.city} first meeting`, `${d.city} owners met`,
  `${d.city} Outdoor Media`, `${d.city} Station Hoarding`, `${d.city} Bus Stand Hoarding`, `${d.city} light not working`,
];
