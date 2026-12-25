import { z } from "zod";
import { pinCode, stateCode, stateCodeOf, stateName, type StateCode } from "./geo";
import { email, gstin, mobile } from "./schemas/auth";
import { IFSC_RE } from "./vendor";

/**
 * OOHRENA's own company, as it stands on tax invoices and credit notes and where clients send their money. It is the setting
 * `company.details`, entered by one Admin and approved by another. Until 24 Dec 2026 the PDFs carried a made-up GSTIN and
 * bank account from the code; production now issues no invoice until the real details are approved.
 */

/** The first two digits of a GSTIN are the state it is registered in. */
const GST_STATES: Record<string, StateCode> = {
  "01": "JK", "02": "HP", "03": "PB", "04": "CH", "05": "UK", "06": "HR", "07": "DL", "08": "RJ", "09": "UP", "10": "BR", "11": "SK", "12": "AR",
  "13": "NL", "14": "MN", "15": "MZ", "16": "TR", "17": "ML", "18": "AS", "19": "WB", "20": "JH", "21": "OD", "22": "CG", "23": "MP", "24": "GJ",
  "26": "DH", "27": "MH", "29": "KA", "30": "GA", "31": "LD", "32": "KL", "33": "TN", "34": "PY", "35": "AN", "36": "TS", "37": "AP", "38": "LA",
};
/** Numbers still seen on older registrations: Daman and Diu before 2020, Andhra Pradesh before Telangana. */
const OLD_GST_STATES: Record<string, StateCode> = { "25": "DH", "28": "AP" };
export function stateOfGstin(g: string | null | undefined): StateCode | null {
  const digits = (g ?? "").trim().slice(0, 2);
  return GST_STATES[digits] ?? OLD_GST_STATES[digits] ?? null;
}

/** As a tax invoice writes it: "Uttar Pradesh (09)". */
export function placeOfSupplyLabel(code: StateCode): string {
  const digits = Object.entries(GST_STATES).find(([, s]) => s === code)?.[0];
  return digits ? `${stateName(code)} (${digits})` : stateName(code);
}

/** The last character of a GSTIN is a check digit, so a mistyped one is caught. */
export function gstinChecks(g: string): boolean {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = chars.indexOf(g[i]!) * (i % 2 ? 2 : 1);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return g[14] === chars[(36 - (sum % 36)) % 36];
}

/** GST by kind: CGST + SGST inside one state, IGST between two. */
export function gstParts(gst: number, isInterState: boolean) {
  const cgst = isInterState ? 0 : Math.round(gst / 2);
  return { cgst, sgst: isInterState ? 0 : gst - cgst, igst: isInterState ? gst : 0 };
}

/**
 * GST on an invoice: CGST + SGST inside the supplier's state, IGST to another one. The place of supply is the client's state:
 * from the GSTIN, else the billing address, else (not known) the supplier's own.
 */
export function splitGst(gst: number, supplier: StateCode | null, client: { gstin?: string | null | undefined; state?: string | null | undefined }) {
  const place = stateOfGstin(client.gstin) ?? stateCodeOf(client.state) ?? supplier;
  const isInterState = !!supplier && !!place && place !== supplier;
  return { place, isInterState, ...gstParts(gst, isInterState) };
}

const text = (max: number, message: string) => z.string({ error: message }).trim().min(2, message).max(max);
export const companyDetailsInput = z
  .object({
    legalName: text(200, "Enter the company's registered name"),
    gstin: gstin.refine((g) => gstinChecks(g), "This GSTIN has a typing mistake: its check digit doesn't match"),
    address: z
      .object({ line1: text(200, "Enter the address"), line2: z.string().trim().max(200).optional(), city: text(80, "Choose a city"), stateCode, pin: pinCode })
      .strict(),
    /** Where clients pay; printed on every invoice. */
    bank: z
      .object({
        accountName: text(160, "Enter the account holder's name"),
        accountNo: z.string().trim().regex(/^[0-9]{9,18}$/, "Account number must be 9–18 digits"),
        ifsc: z.string().trim().toUpperCase().regex(IFSC_RE, "Enter a valid 11-character IFSC"),
        bankName: text(120, "Enter the bank's name"),
      })
      .strict(),
    email: email.optional(),
    phone: mobile.optional(),
  })
  .strict()
  .refine((v) => stateOfGstin(v.gstin) === v.address.stateCode, { path: ["gstin"], message: "This GSTIN is registered in another state than the address" });
export type CompanyDetails = z.infer<typeof companyDetailsInput>;

/** The details as a person reads them, line by line. */
export const companyRows = (d: CompanyDetails): [label: string, value: string][] => [
  ["Registered name", d.legalName],
  ["GSTIN", d.gstin],
  ["Address", [d.address.line1, d.address.line2, d.address.city, stateName(d.address.stateCode), d.address.pin].filter(Boolean).join(", ")],
  ["Clients pay to", d.bank.accountName],
  ["Account number", d.bank.accountNo],
  ["IFSC", d.bank.ifsc],
  ["Bank", d.bank.bankName],
];
