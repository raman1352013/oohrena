import { todayIST } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { nextId } from "../lib/ids.js";
import { withTransaction } from "../lib/tx.js";
import { Booking } from "../models/booking.js";
import { Campaign, Issue, ProofSchedule } from "../models/execution.js";
import { markLiveOnInstallation } from "./execution.js";

/**
 * F13: a booking turns Live only at its first accepted installation. When its start date has passed
 * and no installation proof is approved, open one exception for Admin (once per booking, ever).
 */
export async function runStartWithoutInstall(today = todayIST()) {
  const startOfToday = new Date(`${today}T00:00:00Z`);
  const bookings = await Booking.find({ status: "confirmed", start: { $lt: startOfToday } }).select("_id start").lean();
  let processed = 0;
  for (const b of bookings) {
    const campaign = await Campaign.findOne({ bookingId: b._id }).select("_id").lean();
    if (!campaign) continue;
    const installed = await ProofSchedule.exists({ campaignId: campaign._id, approvedSubmissionId: { $ne: null } });
    // A7: installed before this rule existed but still "confirmed" → Live now.
    if (installed) { if (await markLiveOnInstallation(null, b._id, "Started with installation proof approved")) processed++; continue; }
    const already = await Issue.exists({ bookingId: b._id, category: "delayed_execution", raisedBy: "SYSTEM" });
    if (already) continue;
    const startDay = b.start.toISOString().slice(0, 10);
    await withTransaction(async (session) => {
      const id = await nextId("ISS");
      await Issue.create(
        [{
          _id: id, campaignId: campaign._id, bookingId: b._id, workOrderId: null, raisedBy: "SYSTEM", raisedByRole: "system",
          category: "delayed_execution", description: `Booking ${b._id} started on ${startDay} but no installation proof has been approved.`,
          owner: null, dueDate: null, status: "open", mandatory: false,
        }],
        { session },
      );
      await audit(null, { action: "booking.start_without_install.issue", entity: "booking", entityId: b._id, after: { issueId: id, start: startDay }, userId: null, role: "system" }, session);
    });
    processed++;
  }
  return { processedCount: processed };
}
