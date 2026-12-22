import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "../src/models/audit-log.js";
import { Counter, SystemEvent, User } from "../src/models/foundation.js";
import { StoredFile } from "../src/models/files.js";
import { Inventory } from "../src/models/inventory.js";
import { backupStatus, configureBackup, restoreBackup, runBackup, verifyBackupFile, writeBackup } from "../src/services/backup.js";
import { executeJob, registerDefaultJobs, registerJob, runDueJobs } from "../src/services/job-runner.js";
import { JobRun } from "../src/models/job-runner.js";
import { approvedVendor, liveListing } from "./fixtures.js";
import { EXTERNAL_TEST_DB, GOOD_PW, bearer, createStaff, startTestDb, stopTestDb, testApp, withDb } from "./helpers.js";

/** Stands in for a second server when the tests run on TEST_MONGODB_URI; drops the databases it handed out. */
function externalOther(uri: string): Pick<MongoMemoryServer, "getUri" | "stop"> {
  const used = new Set<string>();
  return {
    getUri: (db?: string) => {
      if (db) used.add(db);
      return withDb(uri, db ?? "");
    },
    stop: async () => {
      for (const db of used) {
        const c = await mongoose.createConnection(withDb(uri, db)).asPromise();
        await c.dropDatabase().catch(() => undefined);
        await c.close();
      }
      return true;
    },
  } as Pick<MongoMemoryServer, "getUri" | "stop">;
}

/** Priority 1, Backup & Restore (acceptance 15, G-16): restored into a separate database server and checked there. */
describe("Backup and restore", () => {
  // GridFS keeps the uploaded files inside the database, as on staging, so the backup has to carry them too.
  const { app, cfg: base } = testApp({ FILE_STORAGE: "mongo" });
  const uriOf = (c: typeof mongoose.connection) => `mongodb://${c.host}:${c.port}/${c.name}?directConnection=true`;
  let cfg = base;
  let other: Pick<MongoMemoryServer, "getUri" | "stop">;
  let dir = "";
  let file = "";
  let admin: { token: string; userId: string; email: string };
  let vendorId = "";
  let listing = "";
  const target = (db: string) => other.getUri(db);

  beforeAll(async () => {
    await startTestDb();
    // The separate environment: its own server, or other databases on TEST_MONGODB_URI's server.
    other = EXTERNAL_TEST_DB ? externalOther(EXTERNAL_TEST_DB) : await MongoMemoryServer.create();
    cfg = { ...base, MONGODB_URI: uriOf(mongoose.connection) };
    dir = await mkdtemp(path.join(os.tmpdir(), "oohrena-test-"));
    file = path.join(dir, "one.oohbkp");
    admin = await createStaff(app, cfg, "admin");
    const v = await approvedVendor(app, admin.token);
    vendorId = v.vendorId;
    listing = await liveListing(app, v.token, admin.token);
  }, 120_000);
  afterAll(async () => {
    await stopTestDb();
    await other?.stop();
    await rm(dir, { recursive: true, force: true });
  });

  it("writes one encrypted file with every collection, and reads it back", async () => {
    const r = await writeBackup(cfg, mongoose.connection.db as never, file);
    expect(r.consistent).toBe(true); // all collections from the same moment
    const names = r.collections.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["users", "vendors", "inventory", "audit_logs", "files", "uploads.files", "uploads.chunks", "counters"]));
    expect(names).not.toContain("sessions"); // nobody stays signed in through a restore
    expect(r.collections.find((c) => c.name === "inventory")!.count).toBe(await Inventory.countDocuments({}));
    const raw = await readFile(file);
    expect(raw.length).toBe(r.bytes);
    for (const s of [admin.email, vendorId, "passwordHash"]) expect(raw.includes(Buffer.from(s)), s).toBe(false);
    expect((await verifyBackupFile(cfg, file)).documents).toBe(r.documents);
  });

  it("a damaged file, a cut file, another key or another kind of file is refused", async () => {
    const raw = await readFile(file);
    const bad = path.join(dir, "bad.oohbkp");
    const flipped = Buffer.from(raw);
    flipped[Math.floor(raw.length / 2)]! ^= 1;
    await writeFile(bad, flipped);
    await expect(verifyBackupFile(cfg, bad)).rejects.toThrow(/damaged|different DATA_ENCRYPTION_KEY/);
    await writeFile(bad, raw.subarray(0, raw.length - 100));
    await expect(verifyBackupFile(cfg, bad)).rejects.toThrow();
    await expect(verifyBackupFile({ encryptionKey: Buffer.alloc(32, 7) }, file)).rejects.toThrow(/damaged|different DATA_ENCRYPTION_KEY/);
    await writeFile(bad, "hello, this is only a text file, not a backup at all");
    await expect(restoreBackup(cfg, bad, target("bad"))).rejects.toThrow(/isn't an OOHRENA backup/);
  });

  it("restores into a separate server with the same documents and indexes, and the app works on it", async () => {
    const report = await restoreBackup(cfg, file, target("restored"));
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.collections.every((c) => c.ok && c.restored === c.count)).toBe(true);
    expect(report.indexes).toBeGreaterThan(40);

    const live = uriOf(mongoose.connection);
    const doc = (await StoredFile.findOne({ kind: "kyc_document" }).lean())!;
    const before = { users: await User.countDocuments({}), audit: await AuditLog.countDocuments({}), inv: await Inventory.findById(listing).lean(), seq: (await Counter.findById("VND").lean())!.seq };
    await mongoose.disconnect();
    try {
      await mongoose.connect(target("restored"));
      expect(await User.countDocuments({})).toBe(before.users);
      expect(await AuditLog.countDocuments({})).toBe(before.audit);
      expect(await Inventory.findById(listing).lean()).toEqual(before.inv);
      expect((await Counter.findById("VND").lean())!.seq).toBe(before.seq); // IDs go on from the right number
      // The old session is gone; the same password works; an encrypted KYC file opens.
      expect((await request(app).get("/api/v1/auth/me").set(bearer(admin.token))).status).toBe(401);
      const login = await request(app).post("/api/v1/auth/login").set("x-auth-mode", "token").send({ email: admin.email, password: GOOD_PW });
      expect(login.status).toBe(200);
      const f = await request(app).get(`/api/v1/files/${doc._id}`).set(bearer(login.body.data.token));
      expect(f.status).toBe(200);
      expect(f.headers["content-type"]).toContain("pdf");
      // Unique rules came along: the same email can't register twice.
      await expect(mongoose.connection.collection("users").insertOne({ _id: "USR-X", email: admin.email } as never)).rejects.toThrow(/duplicate key/);
    } finally {
      await mongoose.disconnect();
      await mongoose.connect(live);
    }
  }, 60_000);

  it("never touches the live database, and not a database that already has data", async () => {
    const users = await User.countDocuments({});
    await expect(restoreBackup(cfg, file, cfg.MONGODB_URI, { replace: true })).rejects.toThrow(/live database/);
    await expect(restoreBackup(cfg, file, target("restored"))).rejects.toThrow(/already has/);
    expect((await restoreBackup(cfg, file, target("restored"), { replace: true })).ok).toBe(true);
    await expect(restoreBackup(cfg, file, other.getUri())).rejects.toThrow(/database name/);
    expect(await User.countDocuments({})).toBe(users);
  }, 60_000);

  it("the daily job says clearly when there is nowhere to keep the backup", async () => {
    configureBackup(cfg);
    registerDefaultJobs();
    expect((await executeJob("db_backup")).status).toBe("completed");
    const ev = await SystemEvent.findOne({ type: "backup" }).sort({ at: -1 }).lean();
    expect(ev!.detail).toMatchObject({ ok: false, by: "system" });
    expect(ev!.detail.error).toContain("BACKUP_S3_BUCKET");
    expect(await runBackup(cfg)).toMatchObject({ ok: false });
    expect(await backupStatus(cfg)).toMatchObject({ configured: false, stale: true, lastGood: null });
  });

  it("Admin can download an encrypted backup after signing in again; others can't", async () => {
    const dl = (token: string) => request(app).post("/api/v1/admin/system/backups/download").set(bearer(token)).buffer(true).parse((res, cb) => { const parts: Buffer[] = []; res.on("data", (c: Buffer) => parts.push(c)); res.on("end", () => cb(null, Buffer.concat(parts))); });
    const auditor = await createStaff(app, cfg, "auditor");
    expect((await dl(auditor.token)).status).toBe(403);
    const ok = await dl(admin.token);
    expect(ok.status).toBe(200);
    expect(ok.headers["content-disposition"]).toMatch(/oohrena-.*\.oohbkp/);
    const saved = path.join(dir, "download.oohbkp");
    await writeFile(saved, ok.body as Buffer);
    expect((await verifyBackupFile(cfg, saved)).documents).toBeGreaterThan(50);
    expect(await AuditLog.countDocuments({ action: "system.backup.download", userId: admin.userId })).toBe(1);
    const st = (await request(app).get("/api/v1/admin/system/backups").set(bearer(admin.token))).body.data;
    expect(st.lastGood).toMatchObject({ where: "download" });
    expect(st.stale).toBe(false);
    // Without a bucket "Back up now" is refused with the reason, and a read-only role can't add fake events.
    expect((await request(app).post("/api/v1/admin/system/backups/run").set(bearer(admin.token))).status).toBe(409);
    expect((await request(app).post("/api/v1/admin/system/events").set(bearer(auditor.token)).send({ type: "restore", detail: { ok: true } })).status).toBe(403);
    // Signed in long ago: sign in again first.
    await mongoose.connection.collection("sessions").updateMany({ userId: admin.userId }, { $set: { reauthAt: new Date(Date.now() - 3600_000) } });
    expect((await dl(admin.token)).status).toBe(401);
  }, 60_000);

  it("daily jobs run when due even if the server restarted, and not twice", async () => {
    let runs = 0;
    registerJob({ name: "daily_test", intervalMs: 86_400_000, lockTtlMs: 60_000, handler: async () => { runs++; } });
    await runDueJobs("one");
    expect(runs).toBe(1);
    await runDueJobs("two"); // a fresh process an hour later
    expect(runs).toBe(1);
    await JobRun.updateMany({ jobName: "daily_test" }, { $set: { startedAt: new Date(Date.now() - 86_400_001) } });
    await runDueJobs("three");
    expect(runs).toBe(2);
  }, 60_000);
});
