import { describe, expect, it } from "vitest";
import { cancellationQuote, cancellationStageFeesInput, cancellationStageOf, stageFeesReady } from "./cancellation";
import { DEFAULT_SYSTEM_SETTINGS, SETTING_SCHEMAS, isSensitiveSetting } from "./settings";

const ALL_SET = { quote_approved: 10, advance_paid: 20, creative_approved: 30, printing_started: 50, installed: 75, campaign_live: 100 };

describe("D16 cancellation stages", () => {
  it("takes the furthest stage reached, starting from the approved quote", () => {
    expect(cancellationStageOf({})).toBe("quote_approved");
    expect(cancellationStageOf({ advance_paid: true })).toBe("advance_paid");
    // Stages can be reached out of order (artwork approved before the advance): the furthest one counts.
    expect(cancellationStageOf({ creative_approved: true })).toBe("creative_approved");
    expect(cancellationStageOf({ advance_paid: true, printing_started: true, installed: false })).toBe("printing_started");
    expect(cancellationStageOf({ installed: true, campaign_live: true })).toBe("campaign_live");
  });

  it("uses the days-before-start fee while any stage % is pending CA", () => {
    const pending = DEFAULT_SYSTEM_SETTINGS["cancellation.stage_fee_pct"];
    expect(stageFeesReady(pending)).toBe(false);
    expect(stageFeesReady({ ...ALL_SET, installed: null })).toBe(false);
    const q = cancellationQuote(100000, "2027-02-10", "2027-01-01", "printing_started", pending);
    expect(q).toMatchObject({ basis: "days", stage: "printing_started", stageLabel: "Printing started", daysBefore: 40, feePct: 10, fee: 10000, refundable: 90000 });
  });

  it("uses the stage % once every stage has one", () => {
    expect(stageFeesReady(ALL_SET)).toBe(true);
    const q = cancellationQuote(64428, "2027-02-10", "2027-01-01", "printing_started", ALL_SET);
    expect(q).toMatchObject({ basis: "stage", feePct: 50, fee: 32214, refundable: 32214, rule: 'Stage "Printing started": 50% fee', daysBefore: 40 });
  });

  it("accepts only whole % from 0 to 100 or null for every stage, and needs a second Admin", () => {
    expect(SETTING_SCHEMAS["cancellation.stage_fee_pct"]).toBe(cancellationStageFeesInput);
    expect(cancellationStageFeesInput.safeParse(DEFAULT_SYSTEM_SETTINGS["cancellation.stage_fee_pct"]).success).toBe(true);
    expect(cancellationStageFeesInput.safeParse(ALL_SET).success).toBe(true);
    for (const bad of [{ ...ALL_SET, installed: 101 }, { ...ALL_SET, installed: 12.5 }, { ...ALL_SET, installed: "10" }, { ...ALL_SET, extra: 1 }, { quote_approved: 10 }]) {
      expect(cancellationStageFeesInput.safeParse(bad).success).toBe(false);
    }
    expect(isSensitiveSetting("cancellation.stage_fee_pct")).toBe(true);
  });
});
