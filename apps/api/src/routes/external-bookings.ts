import { Router } from "express";
import {
  EXTERNAL_BOOKING_STAGE_LABEL, dayIST, externalBookingCancelInput, externalBookingCreateInput, externalBookingListQuery, externalBookingUpdateInput,
  type ExternalBookingCreateInput, type ExternalBookingUpdateInput,
} from "@oohrena/shared";
import { requireVendorRole } from "../middleware/auth.js";
import { currentVendor } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { logReportExport, toCsvRow } from "../services/reports.js";
import {
  cancelExternalBooking, createExternalBooking, getExternalBooking, listExternalBookings, updateExternalBooking,
} from "../services/external-bookings.js";

/**
 * VBCC Basic — the vendor's own external booking records (`/vendors/me/external-bookings`).
 * Mounted inside routes/vendors.ts, before its /me catch-all. Owner and manager write; accounts read.
 */
export function vendorExternalBookingRoutes() {
  const r = Router();

  r.get("/", requireVendorRole("owner", "manager", "accounts"), async (req, res) => {
    const v = await currentVendor(req);
    const q = parseQuery(externalBookingListQuery, req);
    const items = await listExternalBookings(v._id, q);
    if (q.format !== "csv") return res.json({ data: items });

    await logReportExport(req, "vendor_external_bookings", { vendorId: v._id, inventoryId: q.inventoryId ?? null, status: q.status ?? null }, "csv");
    const lines = [toCsvRow(["Booking ID", "Site ID", "Site", "City", "Client", "Campaign", "From", "To", "Units", "Amount (INR)", "Status", "Cancel reason", "Notes", "Created"])];
    for (const i of items) {
      lines.push(toCsvRow([
        i.externalBookingId, i.inventoryId, i.listingTitle, i.city, i.clientName, i.campaignName, i.from, i.to, i.qty, i.amount,
        EXTERNAL_BOOKING_STAGE_LABEL[i.stage], i.cancelReason, i.notes, dayIST(i.createdAt),
      ]));
    }
    res.setHeader("Content-Disposition", `attachment; filename="external-bookings.csv"`);
    return res.type("text/csv").send(lines.join("\n"));
  });

  r.post("/", requireVendorRole("owner", "manager"), validateBody(externalBookingCreateInput), async (req, res) => {
    const v = await currentVendor(req);
    res.status(201).json({ data: await createExternalBooking(req, v._id, req.body as ExternalBookingCreateInput) });
  });

  r.get("/:id", requireVendorRole("owner", "manager", "accounts"), async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: await getExternalBooking(v._id, String(req.params.id)) });
  });

  r.patch("/:id", requireVendorRole("owner", "manager"), validateBody(externalBookingUpdateInput), async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: await updateExternalBooking(req, v._id, String(req.params.id), req.body as ExternalBookingUpdateInput) });
  });

  r.post("/:id/cancel", requireVendorRole("owner", "manager"), validateBody(externalBookingCancelInput), async (req, res) => {
    const v = await currentVendor(req);
    res.json({ data: await cancelExternalBooking(req, v._id, String(req.params.id), (req.body as { reason: string }).reason) });
  });

  return r;
}
