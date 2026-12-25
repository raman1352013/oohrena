import { describe, expect, it } from "vitest";
import type { CompanyDetails } from "./company";
import { settingChange, settingName, settingText } from "./settings";

const company: CompanyDetails = {
  legalName: "Example Outdoor Media Pvt Ltd",
  gstin: "09ABCDE1234F1Z5",
  address: { line1: "1 Station Road", city: "Orai", stateCode: "UP", pin: "285001" },
  bank: { accountName: "Example Outdoor Media Pvt Ltd", accountNo: "123456789012", ifsc: "ABCD0123456", bankName: "Example Bank" },
};

describe("what a setting change says to the person who approves it", () => {
  it("company details read line by line, and only the lines that differ", () => {
    const first = settingChange("company.details", null, company);
    expect(first).toContain("Registered name: Example Outdoor Media Pvt Ltd");
    expect(first).toContain("Address: 1 Station Road, Orai, Uttar Pradesh, 285001");
    expect(first).not.toMatch(/[{}"]|undefined/);

    const moved = settingChange("company.details", company, { ...company, bank: { ...company.bank, accountNo: "999999999999" } });
    expect(moved).toBe("Account number: 123456789012 → 999999999999");
  });

  it("cancellation stages name the stage and say when the CA's figure is still missing", () => {
    const text = settingChange("cancellation.stage_fee_pct", null, { quote_approved: 5 });
    expect(text).toMatch(/Quote approved: 5%/);
    expect(text).toMatch(/pending CA/);
    expect(settingChange("cancellation.stage_fee_pct", { quote_approved: 5 }, { quote_approved: 10 })).toBe("Quote approved: 5% → 10%");
  });

  it("plain values, switches and lists", () => {
    expect(settingChange("quote.validity_days", 7, 10)).toBe("7 → 10");
    expect(settingChange("verification.checklist_required", false, true)).toBe("Off → On");
    expect(settingChange("reverify.reminders", [30, 14, 7, 1], [30, 7])).toBe("30, 14, 7, 1 → 30, 7");
    expect(settingChange("quote.validity_days", null, 10)).toBe("Not entered → 10");
  });

  it("a value reads in words, never as JSON", () => {
    expect(settingText("company.details", company)).toContain("Registered name: Example Outdoor Media Pvt Ltd · ");
    expect(settingText("company.details", company)).not.toMatch(/[{}"]/);
    expect(settingText("verification.checklist_required", true)).toBe("On");
    expect(settingText("reverify.reminders", [30, 7])).toBe("30, 7");
    expect(settingText("company.details", null)).toBe("Not entered");
  });

  it("a known setting has a name; any other keeps its key", () => {
    expect(settingName("company.details")).toBe("Company details");
    expect(settingName("quote.validity_days")).toBe("quote.validity_days");
  });
});
