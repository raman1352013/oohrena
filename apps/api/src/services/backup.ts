import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, open, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import mongoose from "mongoose";
import type { Config } from "../config.js";
import { SystemEvent } from "../models/foundation.js";
import { putPrivateObject } from "../lib/storage.js";

/**
 * Priority 1, Backup & Restore (Scope §12, G-16). No mongodump needed: the driver reads every collection, so it runs
 * on Render and on a laptop alike. One encrypted file holds all documents and index definitions.
 *
 * File: "OOHBKP1\n" | 12-byte IV | AES-256-GCM( gzip( frames ) ) | 16-byte tag.
 * Frame: 1 letter + one BSON document. H header, C collection start (name, indexes), D document, E collection end
 * (count, digest), M manifest. The digest is the XOR of each document's SHA-256, so it doesn't depend on order and
 * the restored database can be checked document by document, not just by counts.
 */
const { BSON, MongoClient } = mongoose.mongo;
type Db = mongoose.mongo.Db;
type Doc = mongoose.mongo.Document;

const MAGIC = Buffer.from("OOHBKP1\n", "latin1");
const HEAD = MAGIC.length + 12;
const TAG = 16;
/** Sign-in state and locks are never restored: after a restore everyone signs in again. */
export const BACKUP_SKIPS: readonly string[] = ["sessions", "two_factor_challenges", "job_locks"];
/** Keep number types exactly as stored. */
const EXACT = { promoteValues: false, promoteLongs: false } as const;

export type CollectionStat = { name: string; count: number; digest: string; indexes: number };
export type BackupManifest = {
  db: string; startedAt: string; finishedAt: string; documents: number; collections: CollectionStat[]; skipped: string[];
  /** true = every collection was read at the same moment (snapshot read). */
  consistent: boolean;
};
export type BackupResult = BackupManifest & { bytes: number; sha256: string; durationMs: number };
export type RestoreReport = {
  ok: boolean; target: string; documents: number; collections: (CollectionStat & { restored: number; ok: boolean })[]; indexes: number;
  backupTakenAt: string; durationMs: number; problems: string[];
};

/** Backups get their own key, derived from DATA_ENCRYPTION_KEY, so there is no extra secret to lose. */
const backupKey = (cfg: Pick<Config, "encryptionKey">) => Buffer.from(hkdfSync("sha256", cfg.encryptionKey, "oohrena", "backup-v1", 32));

class Digest {
  private acc = Buffer.alloc(32);
  add(bytes: Uint8Array) {
    const h = createHash("sha256").update(bytes).digest();
    for (let i = 0; i < 32; i++) this.acc[i]! ^= h[i]!;
  }
  hex() { return this.acc.toString("hex"); }
}
const frame = (type: string, doc: Doc) => Buffer.concat([Buffer.from(type, "latin1"), BSON.serialize(doc)]);

/* ---------- Writing ---------- */
async function* framesOf(db: Db, out: { manifest?: BackupManifest }, snapshot: boolean): AsyncGenerator<Buffer> {
  const startedAt = new Date().toISOString();
  const session = snapshot ? db.client.startSession({ snapshot: true }) : undefined;
  try {
    yield frame("H", { format: "oohrena-backup", version: 1, db: db.databaseName, startedAt });
    const names = (await db.listCollections({}, { nameOnly: false }).toArray())
      .filter((c) => c.type === "collection" && !c.name.startsWith("system.") && !BACKUP_SKIPS.includes(c.name)).map((c) => c.name).sort();
    const collections: CollectionStat[] = [];
    for (const name of names) {
      const coll = db.collection(name);
      const indexes = (await coll.indexes()).filter((i) => i.name !== "_id_");
      yield frame("C", { name, indexes });
      const digest = new Digest();
      let count = 0;
      for await (const doc of coll.find({}, { ...EXACT, batchSize: 200, ...(session ? { session } : {}) })) {
        const bytes = BSON.serialize(doc);
        digest.add(bytes);
        count++;
        yield Buffer.concat([Buffer.from("D", "latin1"), bytes]);
      }
      const st = { name, count, digest: digest.hex(), indexes: indexes.length };
      collections.push(st);
      yield frame("E", st);
    }
    out.manifest = {
      db: db.databaseName, startedAt, finishedAt: new Date().toISOString(), documents: collections.reduce((n, c) => n + c.count, 0),
      collections, skipped: [...BACKUP_SKIPS], consistent: snapshot,
    };
    yield frame("M", out.manifest);
  } finally {
    await session?.endSession();
  }
}

function sealer(key: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  let started = false;
  return new Transform({
    transform(chunk: Buffer, _enc, cb) {
      if (!started) { this.push(Buffer.concat([MAGIC, iv])); started = true; }
      cb(null, c.update(chunk));
    },
    flush(cb) {
      if (!started) this.push(Buffer.concat([MAGIC, iv]));
      this.push(c.final());
      this.push(c.getAuthTag());
      cb();
    },
  });
}

async function writeOnce(cfg: Pick<Config, "encryptionKey">, db: Db, file: string, snapshot: boolean): Promise<BackupResult> {
  const t0 = Date.now();
  const out: { manifest?: BackupManifest } = {};
  const hash = createHash("sha256");
  let bytes = 0;
  const meter = new Transform({ transform(chunk: Buffer, _e, cb) { hash.update(chunk); bytes += chunk.length; cb(null, chunk); } });
  await pipeline(Readable.from(framesOf(db, out, snapshot), { objectMode: false }), createGzip(), sealer(backupKey(cfg)), meter, createWriteStream(file));
  return { ...out.manifest!, bytes, sha256: hash.digest("hex"), durationMs: Date.now() - t0 };
}

/** Takes a backup of `db` into an encrypted file. Uses one point in time when the server supports snapshot reads. */
export async function writeBackup(cfg: Pick<Config, "encryptionKey">, db: Db, file: string): Promise<BackupResult> {
  try {
    return await writeOnce(cfg, db, file, true);
  } catch (e) {
    // A standalone server has no snapshot reads; the collections are then read one after another (marked in the manifest).
    if (!/snapshot/i.test((e as Error).message)) throw e;
    return writeOnce(cfg, db, file, false);
  }
}

/* ---------- Reading ---------- */
async function* readFrames(cfg: Pick<Config, "encryptionKey">, file: string): AsyncGenerator<{ type: string; bytes: Buffer }> {
  const size = (await stat(file)).size;
  if (size < HEAD + TAG) throw new Error("This isn't an OOHRENA backup file");
  const fh = await open(file, "r");
  const head = Buffer.alloc(HEAD);
  const tag = Buffer.alloc(TAG);
  try {
    await fh.read(head, 0, HEAD, 0);
    await fh.read(tag, 0, TAG, size - TAG);
  } finally {
    await fh.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("This isn't an OOHRENA backup file");
  const d = createDecipheriv("aes-256-gcm", backupKey(cfg), head.subarray(MAGIC.length));
  d.setAuthTag(tag);
  const gunzip = createGunzip();
  const done = pipeline(createReadStream(file, { start: HEAD, end: size - TAG - 1 }), d, gunzip);
  done.catch(() => undefined);
  let buf: Buffer = Buffer.alloc(0);
  const chunks = gunzip[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  try {
    for (;;) {
      const next = await fromFile(chunks.next());
      if (next.done) break;
      buf = buf.length ? Buffer.concat([buf, next.value]) : next.value;
      let at = 0;
      while (buf.length - at >= 5) {
        const len = buf.readInt32LE(at + 1);
        if (len < 5) throw new Error(BAD_FILE); // a BSON document is never shorter
        if (buf.length - at < 1 + len) break;
        yield { type: String.fromCharCode(buf[at]!), bytes: buf.subarray(at + 1, at + 1 + len) };
        at += 1 + len;
      }
      buf = buf.subarray(at);
    }
    await fromFile(done);
  } finally {
    gunzip.destroy();
  }
  if (buf.length) throw new Error("The backup file is incomplete");
}

const BAD_FILE = "The backup file is damaged, or it was made with a different DATA_ENCRYPTION_KEY";
/** A wrong key and a changed byte look the same to AES-GCM and gzip; say so in plain words. Disk errors keep their own text. */
async function fromFile<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    throw (e as NodeJS.ErrnoException).syscall ? e : new Error(BAD_FILE);
  }
}

/** Reads the whole file once: authentic, complete, and every collection matches its own count and digest. */
export async function verifyBackupFile(cfg: Pick<Config, "encryptionKey">, file: string): Promise<BackupManifest> {
  let manifest: BackupManifest | undefined;
  let count = 0;
  let digest = new Digest();
  for await (const f of readFrames(cfg, file)) {
    if (f.type === "C") { count = 0; digest = new Digest(); }
    else if (f.type === "D") { count++; digest.add(f.bytes); }
    else if (f.type === "E") {
      const e = BSON.deserialize(f.bytes) as CollectionStat;
      if (e.count !== count || e.digest !== digest.hex()) throw new Error(`Collection ${e.name} doesn't match its checksum`);
    } else if (f.type === "M") manifest = BSON.deserialize(f.bytes) as BackupManifest;
  }
  if (!manifest) throw new Error("The backup file is incomplete");
  return manifest;
}

/* ---------- Restoring ---------- */
const place = (c: InstanceType<typeof MongoClient>, db: string) => `${c.options.srvHost ?? c.options.hosts.map((h) => h.toString()).sort().join(",")}/${db}`.toLowerCase();

async function statsOf(db: Db, name: string) {
  const digest = new Digest();
  let count = 0;
  for await (const doc of db.collection(name).find({}, { ...EXACT, batchSize: 200 })) { digest.add(BSON.serialize(doc)); count++; }
  return { count, digest: digest.hex() };
}

/**
 * Restores a backup into ANOTHER database and proves it: same documents (count + digest) and indexes as the file.
 * Never touches the live database; a target that already has data is refused unless `replace` is set.
 */
export async function restoreBackup(cfg: Pick<Config, "encryptionKey" | "MONGODB_URI">, file: string, targetUri: string, opts: { replace?: boolean } = {}): Promise<RestoreReport> {
  const t0 = Date.now();
  const manifest = await verifyBackupFile(cfg, file);
  const client = new MongoClient(targetUri, { serverSelectionTimeoutMS: 10_000 });
  const live = new MongoClient(cfg.MONGODB_URI);
  const db = client.db();
  const target = place(client, db.databaseName);
  try {
    if (target === place(live, live.db().databaseName)) throw new Error("The target is the live database. Restore into a separate database, check it, then switch the app to it.");
    if (!new URL(targetUri.replace(/^mongodb(\+srv)?:/, "http:")).pathname.replace("/", "")) throw new Error("Put a database name at the end of the target address");
    await client.connect();
    const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith("system."));
    if (existing.length && !opts.replace) throw new Error(`The target database "${db.databaseName}" already has ${existing.length} collections. Use an empty one, or pass --replace`);
    for (const n of existing) await db.collection(n).drop();

    let name = "";
    let batch: Doc[] = [];
    let size = 0;
    let indexes = 0;
    const flush = async () => {
      if (batch.length) await db.collection(name).insertMany(batch, { ordered: true });
      batch = [];
      size = 0;
    };
    for await (const f of readFrames(cfg, file)) {
      if (f.type === "C") {
        const c = BSON.deserialize(f.bytes) as { name: string; indexes: (Doc & { key: Doc })[] };
        name = c.name;
        await db.createCollection(name);
        if (c.indexes.length) {
          await db.collection(name).createIndexes(c.indexes.map(({ v: _v, ns: _ns, ...i }) => i) as never);
          indexes += c.indexes.length;
        }
      } else if (f.type === "D") {
        batch.push(BSON.deserialize(f.bytes, EXACT));
        size += f.bytes.length;
        if (batch.length >= 500 || size > 8 * 1024 * 1024) await flush();
      } else if (f.type === "E") await flush();
    }

    const problems: string[] = [];
    const collections = [];
    for (const c of manifest.collections) {
      const got = await statsOf(db, c.name);
      const idx = (await db.collection(c.name).indexes()).length - 1;
      const ok = got.count === c.count && got.digest === c.digest && idx === c.indexes;
      if (!ok) problems.push(`${c.name}: ${got.count}/${c.count} documents, ${idx}/${c.indexes} indexes${got.digest === c.digest ? "" : ", content differs"}`);
      collections.push({ ...c, restored: got.count, ok });
    }
    return { ok: !problems.length, target, documents: collections.reduce((n, c) => n + c.restored, 0), collections, indexes, backupTakenAt: manifest.startedAt, durationMs: Date.now() - t0, problems };
  } finally {
    await client.close();
    await live.close();
  }
}

/* ---------- Daily job ---------- */
let jobCfg: Config | null = null;
export function configureBackup(cfg: Config) { jobCfg = cfg; }
/** Backups leave the database's own host: an S3-compatible bucket (BACKUP_S3_BUCKET, or S3_BUCKET). */
export const backupBucket = (cfg: Config) => cfg.BACKUP_S3_BUCKET || cfg.S3_BUCKET || null;

/** Writes a backup to a temporary file and hands it over; the temporary file is always removed. */
export async function withTempBackup<T>(cfg: Config, fn: (file: string, r: BackupResult) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "oohrena-backup-"));
  try {
    const file = path.join(dir, "backup.oohbkp");
    const r = await writeBackup(cfg, mongoose.connection.db as unknown as Db, file);
    return await fn(file, r);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export const backupName = (at = new Date()) => `oohrena-${at.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.oohbkp`;

/** Background job `db_backup` and "Back up now". Every run leaves a system event, also when it can't run. */
export async function runBackup(cfg: Config | null = jobCfg, by = "system") {
  if (!cfg) throw new Error("Backup isn't configured");
  const bucket = backupBucket(cfg);
  if (!bucket) {
    await SystemEvent.create({ type: "backup", detail: { ok: false, by, error: "No backup storage. Set BACKUP_S3_BUCKET (or S3_BUCKET) on the server." } });
    return { processedCount: 0, ok: false };
  }
  try {
    return await withTempBackup(cfg, async (file, r) => {
      // The file is read back and checked before it counts as a backup.
      await verifyBackupFile(cfg, file);
      const key = `backups/${backupName()}`;
      await putPrivateObject(cfg, bucket, key, file, r.bytes);
      await SystemEvent.create({ type: "backup", detail: { ok: true, by, where: "storage", key, bytes: r.bytes, sha256: r.sha256, documents: r.documents, collections: r.collections.length, consistent: r.consistent, durationMs: r.durationMs } });
      return { processedCount: r.documents, ok: true };
    });
  } catch (e) {
    await SystemEvent.create({ type: "backup", detail: { ok: false, by, error: (e as Error).message.slice(0, 300) } });
    throw e;
  }
}

export type BackupStatus = {
  configured: boolean;
  lastGood: { at: Date; bytes: number; documents: number; where: string } | null;
  lastRestoreTest: { at: Date; ok: boolean; documents: number; durationMs: number } | null;
  /** The latest good backup is older than a day, or there is none. */
  stale: boolean;
  events: { type: string; at: Date; detail: Record<string, unknown> }[];
};
export async function backupStatus(cfg: Config, now = Date.now()): Promise<BackupStatus> {
  const [good, drill, events] = await Promise.all([
    SystemEvent.findOne({ type: "backup", "detail.ok": true }).sort({ at: -1 }).lean(),
    SystemEvent.findOne({ type: "restore" }).sort({ at: -1 }).lean(),
    SystemEvent.find({ type: { $in: ["backup", "restore"] } }).sort({ at: -1 }).limit(20).lean(),
  ]);
  const d = (good?.detail ?? {}) as { bytes?: number; documents?: number; where?: string };
  const r = (drill?.detail ?? {}) as { ok?: boolean; documents?: number; durationMs?: number };
  return {
    configured: !!backupBucket(cfg),
    lastGood: good ? { at: good.at!, bytes: d.bytes ?? 0, documents: d.documents ?? 0, where: d.where ?? "storage" } : null,
    lastRestoreTest: drill ? { at: drill.at!, ok: !!r.ok, documents: r.documents ?? 0, durationMs: r.durationMs ?? 0 } : null,
    stale: !good || now - good.at!.getTime() > 26 * 3600_000,
    events: events.map((e) => ({ type: e.type, at: e.at!, detail: (e.detail ?? {}) as Record<string, unknown> })),
  };
}
