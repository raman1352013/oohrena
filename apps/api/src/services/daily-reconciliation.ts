import { dayIST, type ReconciliationIssueRow } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { logger } from "../lib/logger.js";
import { Booking } from "../models/booking.js";
import { ReconciliationIssue } from "../models/finance.js";
import { JobRun } from "../models/job-runner.js";
import { staffRecipients } from "./city-scope.js";
import { reconcile } from "./finance.js";
import { notify } from "./notifications.js";

type Failing = { name: string; detail: string }[];
type FinanceUser = Awaited<ReturnType<typeof staffRecipients>>[number];

const failing = async (bookingId: string): Promise<Failing> =>
  (await reconcile(bookingId)).checks.filter((c) => !c.ok).map(({ name, detail }) => ({ name, detail }));

/**
 * Daily job: every booking goes through the same checks Finance sees on its Reconciliation screen. A booking that fails
 * is kept as an open issue until a later run finds it right, and each Finance user gets one message that lists the open
 * ones in their cities. It only reports: no payment, invoice or booking is changed to make the sums agree.
 */
export async function runReconciliation() {
  const bookings = await Booking.find({ status: { $ne: "draft" } }).select("_id cityIds").sort({ _id: 1 }).lean<{ _id: string; cityIds?: string[] }[]>();
  const inbox = new Map<string, { to: FinanceUser; lines: string[] }>();
  const unchecked: string[] = [];
  let mismatched = 0;
  for (const b of bookings) {
    let checks: Failing;
    try {
      checks = await failing(b._id);
      // A payment decided between two reads looks like a mismatch; only one that is still there on a second look counts.
      if (checks.length) checks = await failing(b._id);
    } catch (err) {
      // One broken record must not hide the others.
      logger.error({ err, bookingId: b._id }, "Reconciliation could not check a booking");
      unchecked.push(b._id);
      continue;
    }
    await recordResult(b._id, checks);
    if (!checks.length) continue;
    mismatched++;
    for (const to of await staffRecipients(["finance"], b.cityIds ?? [])) {
      const key = String(to.userId);
      const mine = inbox.get(key) ?? { to, lines: [] };
      mine.lines.push(`${b._id}: ${checks.map((c) => `${c.name} (${c.detail})`).join("; ")}`);
      inbox.set(key, mine);
    }
  }
  for (const { to, lines } of inbox.values()) await notify("reconciliation.mismatch", [to], { count: lines.length, list: lines.join("\n") });
  // Failing the run puts it on the System page; the bookings that could be checked are already recorded above.
  if (unchecked.length) throw new Error(`Could not check ${unchecked.length} of ${bookings.length} bookings: ${unchecked.slice(0, 10).join(", ")}`);
  return { processedCount: bookings.length, mismatched };
}

async function recordResult(bookingId: string, checks: Failing) {
  const now = new Date();
  const open = await ReconciliationIssue.findOne({ bookingId, resolvedAt: null }).lean();
  if (!checks.length) {
    if (!open) return;
    await ReconciliationIssue.updateOne({ _id: open._id }, { $set: { resolvedAt: now } });
    await audit(null, { action: "reconciliation.resolved", entity: "booking", entityId: bookingId, before: { checks: open.checks }, userId: null, role: "system" });
    return;
  }
  if (open) {
    await ReconciliationIssue.updateOne({ _id: open._id }, { $set: { checks, lastSeenAt: now } });
    return;
  }
  await ReconciliationIssue.create({ bookingId, checks, firstSeenAt: now, lastSeenAt: now });
  await audit(null, { action: "reconciliation.mismatch", entity: "booking", entityId: bookingId, after: { checks }, userId: null, role: "system" });
}

/** What the last run left open, for the Finance screen. `scope` is a filter on `bookingId`. */
export async function openReconciliationIssues(scope: Record<string, unknown>) {
  const [rows, last] = await Promise.all([
    ReconciliationIssue.find({ $and: [{ resolvedAt: null }, scope] }).sort({ firstSeenAt: 1 }).lean(),
    JobRun.findOne({ jobName: "reconciliation", status: { $in: ["completed", "failed"] } }).sort({ startedAt: -1 }).select("status finishedAt").lean(),
  ]);
  return {
    checkedAt: last?.finishedAt?.toISOString() ?? null,
    complete: last ? last.status === "completed" : null,
    issues: rows.map((r): ReconciliationIssueRow => ({
      bookingId: r.bookingId,
      since: dayIST(r.firstSeenAt),
      checks: r.checks.map((c) => ({ name: String(c.name), detail: String(c.detail) })),
    })),
  };
}
