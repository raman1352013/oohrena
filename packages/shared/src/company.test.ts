import { describe, expect, it } from "vitest";
import { companyDetailsInput, gstinChecks, placeOfSupplyLabel, splitGst, stateOfGstin } from "./company";
import { stateCodeOf } from "./geo";
import { DEFAULT_SYSTEM_SETTINGS, SETTING_SCHEMAS, isSensitiveSetting } from "./settings";

/** GSTINs with a right check digit, made for these tests (PAN ABCDE1234F). */
const withCheck = (first14: string) => [..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c) => first14 + c).find(gstinChecks)!;
const UP = withCheck("09ABCDE1234F1Z");
const MP = withCheck("23ABCDE1234F1Z");

const details = (o: Record<string, unknown> = {}) => ({
  legalName: "Example Outdoor Media Pvt Ltd", gstin: UP,
  address: { line1: "1 Station Road", city: "Orai", stateCode: "UP", pin: "285001" },
  bank: { accountName: "Example Outdoor Media Pvt Ltd", accountNo: "123456789012", ifsc: "abcd0123456", bankName: "Example Bank" },
  ...o,
});
const problems = (v: unknown) => (companyDetailsInput.safeParse(v).error?.issues ?? []).map((i) => `${i.path.join(".")}: ${i.message}`);

describe("the company on a tax invoice", () => {
  it("knows the state and the check digit of a GSTIN", () => {
    expect(gstinChecks("27AAPFU0939F1ZV")).toBe(true); // a published example
    expect(gstinChecks("27AAPFU0939F1ZW")).toBe(false);
    expect(gstinChecks("27AAPFU0993F1ZV")).toBe(false); // two digits swapped
    expect([stateOfGstin(UP), stateOfGstin(MP), stateOfGstin("99X"), stateOfGstin(null)]).toEqual(["UP", "MP", null, null]);
    expect([placeOfSupplyLabel("UP"), placeOfSupplyLabel("DH"), placeOfSupplyLabel("AP")]).toEqual(["Uttar Pradesh (09)", "Dadra and Nagar Haveli and Daman and Diu (26)", "Andhra Pradesh (37)"]);
    expect([stateCodeOf("uttar pradesh "), stateCodeOf("up"), stateCodeOf("Uttar"), stateCodeOf("")]).toEqual(["UP", "UP", null, null]);
  });

  it("splits GST by the two states: same → CGST + SGST, another → IGST", () => {
    expect(splitGst(101, "UP", { gstin: UP })).toEqual({ place: "UP", isInterState: false, cgst: 51, sgst: 50, igst: 0 });
    expect(splitGst(101, "UP", { gstin: MP, state: "Uttar Pradesh" })).toEqual({ place: "MP", isInterState: true, cgst: 0, sgst: 0, igst: 101 }); // the GSTIN decides
    expect(splitGst(100, "UP", { state: "Madhya Pradesh" })).toMatchObject({ place: "MP", igst: 100 });
    expect(splitGst(100, "UP", {})).toMatchObject({ place: "UP", isInterState: false, cgst: 50 }); // no address on record
    expect(splitGst(100, null, { gstin: MP })).toMatchObject({ place: "MP", isInterState: false, cgst: 50, igst: 0 }); // a test invoice
  });

  it("accepts only complete, consistent details", () => {
    expect(problems(details())).toEqual([]);
    expect(companyDetailsInput.parse(details()).bank.ifsc).toBe("ABCD0123456");
    expect(problems(details({ gstin: MP }))).toEqual(["gstin: This GSTIN is registered in another state than the address"]);
    expect(problems(details({ gstin: "27AAFCO0000A1Z5" }))[0]).toMatch(/gstin: This GSTIN has a typing mistake/); // the made-up one of old
    expect(problems(details({ bank: { ...details().bank, accountNo: "12-34" } }))).toEqual(["bank.accountNo: Account number must be 9–18 digits"]);
    expect(problems(details({ bank: undefined }))).toHaveLength(1);
    expect(problems({ ...details(), extra: 1 })).toHaveLength(1);
  });

  it("starts empty and needs a second Admin", () => {
    expect(DEFAULT_SYSTEM_SETTINGS["company.details"]).toBeNull();
    expect(isSensitiveSetting("company.details")).toBe(true);
    expect(SETTING_SCHEMAS["company.details"]).toBe(companyDetailsInput);
  });
});
