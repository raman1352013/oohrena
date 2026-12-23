import { describe, expect, it } from "vitest";
import { addressLine, fmtDay } from "./format";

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
  });
});
