import { describe, expect, it } from "vitest";
import {
  ALL_CLEAR_TRANSITIONS,
  evaluateGpsTolerance,
  evaluatePhotoFreshness,
  evaluateSiteVerification,
} from "./verification";

describe("Phase 3 Verification shared contracts", () => {
  it("never allows All Clear to auto-transition from overdue directly to verified", () => {
    expect(ALL_CLEAR_TRANSITIONS.overdue).toEqual(["submitted"]);
    expect(ALL_CLEAR_TRANSITIONS.pending).not.toContain("verified");
  });

  it("enforces L1 counts (2 before + 3 after + checklist), L2, L3 and zero mandatory exceptions", () => {
    const incomplete = evaluateSiteVerification({
      inventoryId: "INV-HRD-000001",
      l1BeforeCount: 1,
      l1AfterCount: 2,
      l1BeforeVerifiedCount: 1,
      l1AfterVerifiedCount: 2,
      l1ChecklistSaved: false,
      l2Status: "overdue",
      l3Required: true,
      l3Status: "pending",
      openMandatoryExceptions: 1,
    });
    expect(incomplete.readyForFinalVerification).toBe(false);
    expect(incomplete.blockers.length).toBe(6);

    const complete = evaluateSiteVerification({
      inventoryId: "INV-HRD-000001",
      l1BeforeCount: 2,
      l1AfterCount: 3,
      l1BeforeVerifiedCount: 2,
      l1AfterVerifiedCount: 3,
      l1ChecklistSaved: true,
      l2Status: "verified",
      l3Required: true,
      l3Status: "verified",
      openMandatoryExceptions: 0,
    });
    expect(complete.readyForFinalVerification).toBe(true);
    expect(complete.blockers).toEqual([]);
  });

  it("evaluates GPS tolerance and photo freshness accurately", () => {
    expect(evaluateGpsTolerance(85, 100)).toBe(true);
    expect(evaluateGpsTolerance(145, 100)).toBe(false);
    expect(evaluateGpsTolerance(null, 100)).toBeNull();

    const now = new Date("2026-12-10T10:00:00Z");
    const fresh = evaluatePhotoFreshness(new Date("2026-12-08T10:00:00Z"), now, 30);
    expect(fresh.freshnessOk).toBe(true);
    expect(fresh.ageDays).toBe(2);

    const stale = evaluatePhotoFreshness(new Date("2026-10-01T10:00:00Z"), now, 30);
    expect(stale.freshnessOk).toBe(false);

    const future = evaluatePhotoFreshness(new Date("2026-12-10T12:00:00Z"), now, 30);
    expect(future.freshnessOk).toBe(false);
    expect(future.clockSkewWarning).toBe(true);
  });
});
