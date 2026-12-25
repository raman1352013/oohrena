import { describe, expect, it } from "vitest";
import { campaignProgressStep } from "./verification";

describe("campaignProgressStep (client tracker)", () => {
  it("a confirmed booking is on Execution", () => {
    expect(campaignProgressStep({ bookingStatus: "confirmed", finalVerified: false, reportComplete: false })).toBe(3);
    expect(campaignProgressStep({ bookingStatus: "live", finalVerified: false, reportComplete: false })).toBe(3);
  });
  it("final verification or a completed booking moves it to Report", () => {
    expect(campaignProgressStep({ bookingStatus: "confirmed", finalVerified: true, reportComplete: false })).toBe(4);
    expect(campaignProgressStep({ bookingStatus: "completed", finalVerified: false, reportComplete: false })).toBe(4);
    expect(campaignProgressStep({ bookingStatus: "closed", finalVerified: false, reportComplete: false })).toBe(4); // closing takes nothing back
  });
  it("all done only with final verification and a COMPLETE report", () => {
    expect(campaignProgressStep({ bookingStatus: "confirmed", finalVerified: true, reportComplete: true })).toBe(5);
    expect(campaignProgressStep({ bookingStatus: "completed", finalVerified: false, reportComplete: true })).toBe(4);
  });
});
