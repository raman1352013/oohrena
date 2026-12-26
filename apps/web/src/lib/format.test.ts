import { describe, expect, it } from "vitest";
import { addressLine, count, fmtDay, sizeText, valueText } from "./format";

describe("addressLine", () => {
  it("doesn't repeat a locality or city the address already names", () => {
    expect(addressLine("Near Maharaj Bada, Lashkar, Gwalior", "Lashkar", "Gwalior")).toBe(
      "Near Maharaj Bada, Lashkar, Gwalior",
    );
    expect(addressLine("near maharaj bada, LASHKAR", "Lashkar", "Gwalior")).toBe(
      "near maharaj bada, LASHKAR, Gwalior",
    );
  });

  it("keeps distinct parts and skips empty ones", () => {
    expect(addressLine("12 MG Road", "Lashkar", "Gwalior")).toBe("12 MG Road, Lashkar, Gwalior");
    expect(addressLine(undefined, " ", "Gwalior", null)).toBe("Gwalior");
    expect(addressLine()).toBe("");
  });
});

describe("fmtDay", () => {
  it("shows a calendar day as words, never as 2027-01-02", () => {
    expect(fmtDay("2027-01-02")).toMatch(/^02 Jan 2027$/);
    expect(fmtDay("2027-01-02T00:00:00.000Z")).toBe("02 Jan 2027");
  });

  it("shows the Indian day of a moment: an upload at 01:14 at night is today's, not yesterday's", () => {
    expect(fmtDay("2026-12-24T19:44:05.000Z")).toBe("25 Dec 2026");
    expect(fmtDay("2026-12-24T18:29:59.000Z")).toBe("24 Dec 2026");
    expect(fmtDay(null)).toBe("—");
  });
});

describe("sizeText", () => {
  it("names the face of a board, and nothing for media sold by vehicle or slot", () => {
    expect(sizeText({ widthFt: 40, heightFt: 20, illuminated: false })).toBe("40 × 20 ft");
    expect(sizeText({ fleetSize: 12 })).toBeNull();
  });
});

describe("count and valueText", () => {
  it("says 1 day, 2 days, 0 days", () => {
    expect([0, 1, 2].map((n) => count(n, "day"))).toEqual(["0 days", "1 day", "2 days"]);
  });

  it("shows a stored value in words, never as JSON", () => {
    expect(valueText({ widthFt: 20, lit: true })).toBe("Width ft: 20 · Lit: Yes");
    expect(valueText(["day", "night"])).toBe("day, night");
    expect([null, "", [], {}].map(valueText)).toEqual(["—", "—", "—", "—"]);
    expect(valueText(0)).toBe("0");
  });
});
