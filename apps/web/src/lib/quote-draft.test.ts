import { afterEach, describe, expect, it } from "vitest";
import type { DayAvailability } from "@oohrena/shared";
import {
  hasQuoteDraft,
  saveQuoteDraft,
  sitesKey,
  takeQuoteDraft,
  takenDays,
  type QuoteDraft,
} from "./quote-draft";

const day = (date: string, state: DayAvailability["state"], free = state === "available" ? 1 : 0) =>
  ({ date, capacity: 1, used: 1 - free, free, state }) as DayAvailability;

describe("quote draft kept across Sign in", () => {
  afterEach(() => window.sessionStorage.clear());
  const draft: QuoteDraft = {
    sites: sitesKey(["INV-HRD-000002", "INV-HRD-000001"]),
    from: "2027-02-05",
    length: "custom",
    customTo: "2027-02-19",
    qty: "1",
    budget: "50000",
    note: "shop launch",
  };

  it("belongs only to the same sites, in any order, and is used once", () => {
    saveQuoteDraft(draft);
    expect(hasQuoteDraft(["INV-HRD-000003"])).toBe(false);
    expect(hasQuoteDraft(["INV-HRD-000001", "INV-HRD-000002"])).toBe(true);
    expect(takeQuoteDraft(["INV-HRD-000001", "INV-HRD-000002"])).toEqual(draft);
    expect(takeQuoteDraft(["INV-HRD-000001", "INV-HRD-000002"])).toBeUndefined();
  });

  it("ignores a broken stored value", () => {
    window.sessionStorage.setItem("oohrena.quoteDraft", "{not json");
    expect(hasQuoteDraft(["INV-HRD-000001"])).toBe(false);
  });
});

describe("takenDays", () => {
  const days = [
    day("2027-01-04", "available"),
    day("2027-01-05", "booked"),
    day("2027-01-06", "blocked"),
    day("2027-01-07", "hold"),
    day("2027-01-08", "hold", 1),
    day("2027-01-09", "expired"),
  ];

  it("lists booked, blocked and full days inside the chosen dates only", () => {
    expect(takenDays(days, "2027-01-01", "2027-01-31").map((d) => d.date)).toEqual([
      "2027-01-05",
      "2027-01-06",
      "2027-01-07",
    ]);
    expect(takenDays(days, "2027-01-06", "2027-01-06").map((d) => d.date)).toEqual(["2027-01-06"]);
    expect(takenDays(days, "2027-02-01", "2027-02-28")).toEqual([]);
    expect(takenDays(undefined, "2027-01-01", "2027-01-31")).toEqual([]);
  });
});
