import { describe, expect, it } from "vitest";
import { gstWithin, platformRows } from "./finance";
import { GST_PCT } from "./quote";

describe("gstWithin", () => {
  it("finds the GST inside an amount that includes it", () => {
    expect([0, 118, 6443].map(gstWithin)).toEqual([0, 18, 983]);
  });
  it("gives back the GST that was added to a whole amount", () => {
    for (let net = 1; net < 5000; net += 7) {
      const gst = Math.round((net * GST_PCT) / 100);
      expect(gstWithin(net + gst), String(net)).toBe(gst);
    }
  });
});

describe("platformRows", () => {
  const platform = { commission: 900, serviceFee: 100, cancellationFee: 0, workCost: 0, outputGst: 180, inputGst: 20, netGst: 160, grossMargin: 1000 };
  it("the first two rows explain the margin, also after a cancellation", () => {
    const running = platformRows({ status: "live", platform });
    expect(running.map(([k]) => k)).toEqual(["Commission", "Service fee", "Output GST", "Input GST", "Net GST", "Gross margin"]);
    expect(running[0]![1] + running[1]![1]).toBe(1000);
    const cancelled = platformRows({ status: "cancelled", platform: { ...platform, commission: 0, serviceFee: 0, cancellationFee: 500, workCost: 700, grossMargin: -200 } });
    expect(cancelled.slice(0, 2)).toEqual([["Cancellation fee (before GST)", 500], ["Cost of work done", 700]]);
    expect(cancelled.at(-1)).toEqual(["Gross margin", -200]);
  });
});
