import { describe, expect, it } from "vitest";
import { dayIST, timeIST, todayIST } from "./availability";

describe("the Indian day of a moment", () => {
  it("between 00:00 and 05:30 in India it is already the new day", () => {
    expect(dayIST("2026-12-24T18:29:59.999Z")).toBe("2026-12-24");
    expect(dayIST("2026-12-24T18:30:00.000Z")).toBe("2026-12-25");
    expect(dayIST(new Date("2026-12-31T19:00:00Z"))).toBe("2027-01-01");
    expect(todayIST(Date.parse("2026-12-24T19:44:05Z"))).toBe("2026-12-25");
    expect(timeIST("2026-12-24T19:44:05.000Z")).toBe("2026-12-25 01:14 IST");
  });

  it("a stored calendar day stays that day", () => {
    expect(dayIST("2026-12-25")).toBe("2026-12-25");
    expect(dayIST(new Date("2026-12-25T00:00:00.000Z"))).toBe("2026-12-25");
  });
});
