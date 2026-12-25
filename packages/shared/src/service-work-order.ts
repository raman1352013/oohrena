import { z } from "zod";
import type { PartnerCategory } from "./official-partner";
import { todayIST } from "./availability";

/**
 * P-6 — typed service work orders (SWO-2026-000001), issued by Admin/Ops to an Active Official Partner.
 * Separate from the vendor media work order (WO-), which is VBCC and unchanged.
 */
export const SWO_TYPES = ["design", "printing", "installation", "site_condition", "monitoring", "maintenance"] as const;
export type SwoType = (typeof SWO_TYPES)[number];

export const SWO_TYPE_LABEL: Record<SwoType, string> = {
  design: "Design",
  printing: "Printing",
  installation: "Installation",
  site_condition: "Site condition",
  monitoring: "Monitoring",
  maintenance: "Maintenance",
};

/** The Official Partner category a vendor must be Active in to receive this type of work. */
export const SWO_CATEGORY: Record<SwoType, PartnerCategory> = {
  design: "printing",
  printing: "printing",
  installation: "execution",
  site_condition: "execution",
  maintenance: "execution",
  monitoring: "monitoring",
};

export const SWO_STATUSES = ["issued", "accepted", "rejected", "in_progress", "completed", "cancelled"] as const;
export type SwoStatus = (typeof SWO_STATUSES)[number];
/** Work the partner still has to answer or finish. */
export const SWO_OPEN_STATUSES = ["issued", "accepted", "in_progress"] as const satisfies readonly SwoStatus[];

export const SWO_STATUS_LABEL: Record<SwoStatus, string> = {
  issued: "Issued",
  accepted: "Accepted",
  rejected: "Rejected",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const SWO_TRANSITIONS: Record<SwoStatus, readonly SwoStatus[]> = {
  issued: ["accepted", "rejected", "cancelled"],
  accepted: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  rejected: [],
  completed: [],
  cancelled: [],
};

export const canSwoTransition = (from: SwoStatus, to: SwoStatus) => SWO_TRANSITIONS[from].includes(to);

const reason = z.string().trim().min(3, "Give a reason (at least 3 characters)").max(1000);
const id = z.string().trim().min(1).max(60);

export const swoCreateInput = z
  .object({
    type: z.enum(SWO_TYPES),
    bookingId: id,
    inventoryIds: z.array(id).min(1, "Choose at least one site").max(200),
    vendorId: id,
    instructions: z.string().trim().max(3000).optional(),
    // Live test 17 Dec (A8): a due date in the past is refused.
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((d) => d >= todayIST(), "Due date can't be in the past").optional(),
    /** Printing only: pieces to print. With it, QC counts accepted/rejected pieces (Blueprint §13, T-034). */
    quantity: z.coerce.number({ error: "Enter the number of pieces" }).int("Enter a whole number").min(1, "Pieces must be at least 1").max(100000).optional(),
  })
  .strict()
  .refine((v) => v.quantity === undefined || v.type === "printing", { path: ["quantity"], message: "Quantity applies to printing only" });
export type SwoCreateInput = z.infer<typeof swoCreateInput>;

export const swoReasonInput = z.object({ reason }).strict();
export const swoNoteInput = z.object({ note: z.string().trim().max(1000).optional() }).strict();

/* ---------- P-7: creative → printing → QC → dispatch ---------- */

export const CREATIVE_STATUSES = ["pending", "approved", "rejected"] as const;
export type CreativeStatus = (typeof CREATIVE_STATUSES)[number];

export const creativeDecisionInput = z
  .object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(1000).optional() })
  .strict()
  .refine((v) => v.decision === "approve" || (v.reason && v.reason.length >= 3), {
    path: ["reason"],
    message: "A reason is required to reject artwork",
  });
export type CreativeDecisionInput = z.infer<typeof creativeDecisionInput>;

export const QC_RESULTS = ["pending", "passed", "partial", "failed"] as const;
export type QcResult = (typeof QC_RESULTS)[number];

/** Multipart fields sent with QC photos. A fail needs a reason. */
const count = z.coerce.number().int().min(0).max(100000);
export const qcInput = z
  .object({
    result: z.enum(["pass", "fail", "partial"]),
    note: z.string().trim().max(1000).optional(),
    /** Required when the work order has a quantity: accepted + rejected must equal it. */
    acceptedQty: count.optional(),
    rejectedQty: count.optional(),
  })
  .refine((v) => (v.result === "pass" && !v.rejectedQty) || (v.note && v.note.length >= 3), {
    path: ["note"],
    message: "A reason is required when pieces are rejected",
  });
export type QcInput = z.infer<typeof qcInput>;

export const dispatchInput = z
  .object({
    carrier: z.string().trim().min(2, "Who is carrying it?").max(120),
    reference: z.string().trim().max(120).optional(),
    note: z.string().trim().max(1000).optional(),
    /** Pieces sent; never more than QC accepted (T-035). Defaults to the accepted count. */
    quantity: z.coerce.number().int().min(1).max(100000).optional(),
  })
  .strict();
export type DispatchInput = z.infer<typeof dispatchInput>;

/** Multipart fields sent with delivery photos (Blueprint §13.1: receiver, time, photo, damage notes). */
export const deliveryInput = z
  .object({
    receivedBy: z.string().trim().min(2, "Who received it?").max(120),
    damage: z.string().trim().max(1000).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
export type DeliveryInput = z.infer<typeof deliveryInput>;

export type CreativeItem = {
  creativeId: string;
  bookingId: string;
  version: number;
  name: string;
  mime: string;
  status: CreativeStatus;
  url: string;
  uploadedAt: string;
  decidedBy: string | null;
  decidedByRole: string | null;
  decidedAt: string | null;
  reason: string | null;
};

export type SwoItem = {
  serviceWorkOrderId: string;
  type: SwoType;
  status: SwoStatus;
  bookingId: string;
  inventoryIds: string[];
  vendorId: string;
  vendorName?: string;
  partnerApplicationId: string;
  instructions: string | null;
  dueDate: string | null;
  creativeException: { reason: string; by: string; at: string } | null;
  /** Printing: pieces ordered (null on work orders issued without a count). */
  quantity: number | null;
  /** Set on a reprint: the printing work order whose rejected pieces it replaces. */
  parentSwoId: string | null;
  qc: { result: QcResult; note: string | null; by: string | null; at: string | null; photos: string[]; acceptedQty: number | null; rejectedQty: number | null; reprintSwoId: string | null };
  dispatch: { carrier: string; reference: string | null; note: string | null; by: string; at: string; quantity: number | null } | null;
  delivery: { receivedBy: string; damage: string | null; note: string | null; by: string; at: string; photos: string[] } | null;
  history: { from: SwoStatus | null; to: SwoStatus; by: string; at: string; reason: string | null }[];
  createdAt: string;
};
