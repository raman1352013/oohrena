import { describe, expect, it } from "vitest";
import { mobile, normalizeMobile } from "./schemas/auth";
import { adminLeadCreateInput } from "./quote";

describe("F11 shared 10-digit mobile rule", () => {
  it("accepts 10 digits starting 6-9 with or without +91 / 0, stored the same way", () => {
    for (const v of ["9876543210", "+919876543210", "919876543210", "09876543210", "+91 98765-43210"]) {
      expect(mobile.parse(v)).toBe("+919876543210");
    }
  });
  it("refuses short, long and 0-5 leading numbers", () => {
    for (const v of ["+91123123123", "12345", "5876543210", "+9198765432101", "98765 4321"]) {
      expect(normalizeMobile(v), v).toBeNull();
      expect(mobile.safeParse(v).success, v).toBe(false);
    }
  });
  it("the admin lead form uses it (LD-2026-000009 case)", () => {
    const contact = (m: string) => adminLeadCreateInput.shape.contact.safeParse({ name: "Ravi", mobile: m });
    expect(contact("+91123123123").success).toBe(false);
    expect(contact("9876543210").data?.mobile).toBe("+919876543210");
  });
});
