import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Booking } from "../src/models/booking.js";
import { Issue } from "../src/models/execution.js";
import { runStartWithoutInstall } from "../src/services/start-alert.js";
import { approveInstallation, approvedVendor, bookedWorkOrder, installationProof } from "./fixtures.js";
import { createStaff, setPhotoMinimums, startTestDb, stopTestDb, testApp } from "./helpers.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-f13-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin = "";
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  await setPhotoMinimums(1, 1);
  admin = (await createStaff(app, cfg, "admin")).token;
  vendor = await approvedVendor(app, admin);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

/** The day after the booking's start, as the job would see it. */
const dayAfterStart = async (bookingId: string) => {
  const b = (await Booking.findById(bookingId).lean())!;
  return new Date(b.start.getTime() + 86400_000).toISOString().slice(0, 10);
};

describe("F13 booking started with nothing installed", () => {
  it("opens one exception for Admin, and only one", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const today = await dayAfterStart(x.bookingId);
    await runStartWithoutInstall(today);
    await runStartWithoutInstall(today);
    const issues = await Issue.find({ bookingId: x.bookingId, category: "delayed_execution" }).lean();
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ raisedBy: "SYSTEM", status: "open", clientVisible: false });
  });

  it("does nothing before the start date or once installation is approved", async () => {
    const x = await bookedWorkOrder(app, admin, vendor);
    const b = (await Booking.findById(x.bookingId).lean())!;
    await runStartWithoutInstall(b.start.toISOString().slice(0, 10));
    expect(await Issue.countDocuments({ bookingId: x.bookingId, category: "delayed_execution" })).toBe(0);

    const y = await bookedWorkOrder(app, admin, vendor);
    const ins = await installationProof(app, vendor.token, y.woId, y.inv, {}, { before: 1, after: 1 });
    await approveInstallation(app, admin, ins.body.data.submissionId);
    await Booking.updateOne({ _id: y.bookingId }, { $set: { status: "confirmed" } }); // even if it hadn't turned Live
    await runStartWithoutInstall(await dayAfterStart(y.bookingId));
    expect(await Issue.countDocuments({ bookingId: y.bookingId, category: "delayed_execution" })).toBe(0);
  });
});
