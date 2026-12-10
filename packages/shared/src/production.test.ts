import { describe, expect, it } from "vitest";
import {
  WORK_ORDER_TYPES,
  computePrintBatchMetrics,
  qcInspectionCreateInput,
  typedWorkOrderCreateInput,
} from "./production";

describe("Phase 2 shared production contracts", () => {
  it("defines all 10 Blueprint work order types", () => {
    expect(WORK_ORDER_TYPES).toHaveLength(10);
    expect(WORK_ORDER_TYPES).toContain("printing");
    expect(WORK_ORDER_TYPES).toContain("qc");
    expect(WORK_ORDER_TYPES).toContain("dispatch");
    expect(WORK_ORDER_TYPES).toContain("owner_all_clear");
    expect(WORK_ORDER_TYPES).toContain("independent_monitoring");
    expect(WORK_ORDER_TYPES).toContain("corrective_action");
  });

  it("requires defectNotes when rejectedQty > 0 in QC inspection input", () => {
    const fail = qcInspectionCreateInput.safeParse({ passedQty: 7, rejectedQty: 3 });
    expect(fail.success).toBe(false);

    const pass = qcInspectionCreateInput.safeParse({
      passedQty: 7,
      rejectedQty: 3,
      defectNotes: "Color banding on 3 panels",
    });
    expect(pass.success).toBe(true);
  });

  it("rejects unknown fields on strict typedWorkOrderCreateInput", () => {
    const res = typedWorkOrderCreateInput.safeParse({
      bookingId: "BK-2026-000001",
      vendorId: "VND-000001",
      workOrderType: "printing",
      instructions: "Print 10 star flex panels",
      unknownField: "hack",
    });
    expect(res.success).toBe(false);
  });

  it("computes print batch metrics and pipeline stage accurately", () => {
    const partial = computePrintBatchMetrics({
      status: "qc_partial",
      orderedQty: 10,
      printedQty: 10,
      qcPassedQty: 7,
      qcRejectedQty: 3,
      dispatchedQty: 4,
      deliveredQty: 0,
    });
    expect(partial.availableToDispatch).toBe(3);
    expect(partial.qcPassRatePct).toBe(70);
    expect(partial.stageIndex).toBe(3);

    const delivered = computePrintBatchMetrics({
      status: "delivered",
      orderedQty: 10,
      printedQty: 10,
      qcPassedQty: 10,
      qcRejectedQty: 0,
      dispatchedQty: 10,
      deliveredQty: 10,
    });
    expect(delivered.availableToDispatch).toBe(0);
    expect(delivered.qcPassRatePct).toBe(100);
    expect(delivered.stageIndex).toBe(4);
  });
});
