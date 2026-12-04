import { describe, expect, it } from "vitest";
import { assetOwnershipInput, rateLevelIssues, rateMargin, rateSetLevelsInput, STARTER_SERVICE_ITEMS, serviceItemCreateInput } from "./partner-network";
import { can } from "./roles";

describe("rate card levels", () => {
  it("procurement ≤ negotiated and client selling ≥ procurement", () => {
    expect(rateLevelIssues({ negotiated: 10, procurement: 9, clientSelling: 14 })).toEqual([]);
    expect(rateLevelIssues({ negotiated: 10, procurement: 11, clientSelling: 14 }).map((i) => i.path)).toEqual(["procurement"]);
    expect(rateLevelIssues({ negotiated: 10, procurement: 9, clientSelling: 8 }).map((i) => i.path)).toEqual(["clientSelling"]);
    expect(rateSetLevelsInput.safeParse({ negotiated: 10, procurement: 11, clientSelling: 14 }).success).toBe(false);
  });

  it("margin is computed from procurement and client selling", () => {
    expect(rateMargin({ procurement: 9, clientSelling: 12 })).toEqual({ amount: 3, pct: 25 });
    expect(rateMargin({ procurement: 0.1, clientSelling: 0.3 })).toEqual({ amount: 0.2, pct: 66.67 });
  });

  it("only Central Admin approves rates; clients have no rate access", () => {
    expect(can("admin", "rates.approve")).toBe(true);
    expect(can("ops", "rates.approve")).toBe(false);
    expect(can("client", "rates.read")).toBe(false);
  });
});

describe("service catalogue", () => {
  it("starter items are valid", () => {
    for (const s of STARTER_SERVICE_ITEMS) expect(serviceItemCreateInput.safeParse(s).success).toBe(true);
  });
});

describe("asset ownership", () => {
  it("third-party ownership needs authorisation and who gives the All Clear", () => {
    expect(assetOwnershipInput.safeParse({ ownerType: "self" }).success).toBe(true);
    expect(assetOwnershipInput.safeParse({ ownerType: "third_party", ownerName: "Gupta Estates" }).success).toBe(false);
    expect(
      assetOwnershipInput.safeParse({
        ownerType: "third_party",
        ownerName: "Gupta Estates",
        authorisationRef: "Agreement 12/2026",
        authorisedUntil: "2027-12-31",
        allClearBy: "owner",
      }).success,
    ).toBe(true);
  });
});
