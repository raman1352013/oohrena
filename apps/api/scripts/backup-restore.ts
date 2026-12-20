/**
 * Database backup, restore and restore drill (Priority 1; runbook: docs/BACKUP_RESTORE_RUNBOOK.md).
 * Needs no mongodump. Files are encrypted with a key derived from DATA_ENCRYPTION_KEY.
 *
 *   npm run backup -w @oohrena/api -- backup  [--out ./backup.oohbkp]
 *   npm run backup -w @oohrena/api -- verify  --file ./backup.oohbkp
 *   npm run backup -w @oohrena/api -- restore --file ./backup.oohbkp [--replace]      (target: RESTORE_TARGET_URI)
 *   npm run backup -w @oohrena/api -- drill   [--keep] [--report ./drill.json]        (target: RESTORE_TARGET_URI)
 *
 * The target address holds a password, so it is read from the RESTORE_TARGET_URI environment variable, never from
 * the command line. `drill` = backup + verify + restore into that separate database + check, then it empties the
 * target again (keep it with --keep). The live database is only read; a restore into it is refused.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { loadConfig } from "../src/config.js";
import { SystemEvent } from "../src/models/foundation.js";
import { backupName, restoreBackup, verifyBackupFile, writeBackup, type RestoreReport } from "../src/services/backup.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    action: { type: "string" }, out: { type: "string" }, file: { type: "string" }, report: { type: "string" },
    replace: { type: "boolean", default: false }, keep: { type: "boolean", default: false },
  },
});
const action = positionals[0] ?? values.action;
const cfg = loadConfig();
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)} MB`;
const target = () => {
  const uri = process.env.RESTORE_TARGET_URI;
  if (!uri) throw new Error("Set RESTORE_TARGET_URI to the separate database (mongodb://…/<database name>)");
  return uri;
};

/** Connects without building indexes: a backup must not change the live database. */
async function live<T>(fn: () => Promise<T>): Promise<T> {
  await mongoose.connect(cfg.MONGODB_URI, { serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false });
  try {
    return await fn();
  } finally {
    await mongoose.disconnect();
  }
}
const backupTo = (file: string) =>
  live(async () => {
    const r = await writeBackup(cfg, mongoose.connection.db as never, file);
    console.log(`Backup: ${r.documents} documents in ${r.collections.length} collections, ${mb(r.bytes)}, ${(r.durationMs / 1000).toFixed(1)} s${r.consistent ? ", one point in time" : ""}`);
    return r;
  });
const record = (type: "backup" | "restore", detail: Record<string, unknown>) => live(() => SystemEvent.create({ type, detail }));
function print(r: RestoreReport) {
  console.log(`Restore into ${r.target}: ${r.ok ? "OK" : "PROBLEMS"} — ${r.documents} documents, ${r.indexes} indexes, ${(r.durationMs / 1000).toFixed(1)} s`);
  for (const p of r.problems) console.log(`  ${p}`);
}

async function main() {
  if (action === "backup") {
    const file = path.resolve(values.out ?? backupName());
    const r = await backupTo(file);
    await verifyBackupFile(cfg, file);
    await record("backup", { ok: true, by: "script", where: "file", bytes: r.bytes, sha256: r.sha256, documents: r.documents, collections: r.collections.length, consistent: r.consistent, durationMs: r.durationMs });
    console.log(`Checked and saved to ${file}`);
  } else if (action === "verify") {
    if (!values.file) throw new Error("Add --file <backup file>");
    const m = await verifyBackupFile(cfg, values.file);
    console.log(`The file is complete: ${m.documents} documents in ${m.collections.length} collections, taken ${m.startedAt}`);
  } else if (action === "restore") {
    if (!values.file) throw new Error("Add --file <backup file>");
    const r = await restoreBackup(cfg, values.file, target(), { replace: values.replace });
    print(r);
    // In a real recovery the old database may be gone; the restore itself still counts.
    await record("restore", { ok: r.ok, by: "script", documents: r.documents, collections: r.collections.length, indexes: r.indexes, durationMs: r.durationMs, problems: r.problems.slice(0, 20) }).catch(() => console.log("The restore event couldn't be written to the old database."));
    if (!r.ok) process.exitCode = 1;
  } else if (action === "drill") {
    const dir = await mkdtemp(path.join(os.tmpdir(), "oohrena-drill-"));
    try {
      const file = path.join(dir, backupName());
      const t0 = Date.now();
      const b = await backupTo(file);
      const r = await restoreBackup(cfg, file, target(), { replace: values.replace });
      print(r);
      const detail = { ok: r.ok, by: "drill", documents: r.documents, collections: r.collections.length, indexes: r.indexes, backupMs: b.durationMs, durationMs: r.durationMs, totalMs: Date.now() - t0, problems: r.problems.slice(0, 20) };
      await record("restore", detail);
      if (values.report) await writeFile(values.report, JSON.stringify({ at: new Date().toISOString(), ...detail, perCollection: r.collections }, null, 2));
      if (!values.keep) {
        const c = new mongoose.mongo.MongoClient(target());
        await c.db().dropDatabase();
        await c.close();
        console.log("Drill database emptied again.");
      }
      if (!r.ok) process.exitCode = 1;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  } else {
    console.log("Use one of: backup, verify, restore, drill (see the top of this file)");
    process.exitCode = 1;
  }
}

main().catch(async (err: Error) => {
  console.error("Failed:", err.message);
  if (action === "backup" || action === "drill") await record(action === "drill" ? "restore" : "backup", { ok: false, by: "script", error: err.message.slice(0, 300) }).catch(() => undefined);
  process.exit(1);
});
