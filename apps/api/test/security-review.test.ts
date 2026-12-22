import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { csvSafe } from "../src/lib/csv.js";
import { toCsvRow } from "../src/services/reports.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** P4-3 security review: fixes found in the review, each with its check. */
describe("P4-3 security review fixes", () => {
  const { app, cfg } = testApp();
  let admin: { token: string };

  beforeAll(async () => {
    await startTestDb();
    admin = await createStaff(app, cfg, "admin");
  }, 120_000);
  afterAll(stopTestDb);

  it("CSV exports show formula-like text as text (=, +, -, @, tab, CR), and leave numbers alone", () => {
    for (const bad of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "\tx", "\rx"]) expect(csvSafe(bad)).toBe(`'${bad}`);
    expect(csvSafe("Orai hoarding")).toBe("Orai hoarding");
    expect(toCsvRow(["=1+1", -500, 42, "TEST \"quoted\"", null])).toBe('"\'=1+1","-500","42","TEST ""quoted""",""');
  });

  it("?partnerId must be one plain ID: a list or odd characters are refused (400), one ID works", async () => {
    const get = (q: string) => request(app).get(`/api/v1/partner/leads${q}`).set(bearer(admin.token));
    expect((await get("?partnerId=GP-1&partnerId=GP-2")).status).toBe(400);
    expect((await get("?partnerId=%24ne")).status).toBe(400);
    const ok = await get("?partnerId=GP-000001");
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual([]);
  });
});
