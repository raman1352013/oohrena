import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConfig, type Config } from "../src/config.js";
import { bytesExist, putPrivateObject, readUpload, saveUpload } from "../src/lib/storage.js";
import { StoredFile } from "../src/models/files.js";
// @ts-expect-error plain JavaScript, shared with scripts/launch-rehearsal.mjs
import { startFakeR2 } from "../scripts/fake-r2.mjs";
import { PDF, png } from "./fixtures.js";
import { startTestDb, stopTestDb } from "./helpers.js";

type FakeR2 = { endpoint: string; objects: Map<string, { body: Buffer; type: string }>; refused: string[]; stop: () => void };

/** Production keeps KYC files, photos, proof and backups in Cloudflare R2; the testing site has no bucket. */
describe("files in an S3-compatible bucket (Cloudflare R2)", () => {
  let r2: FakeR2;
  let cfg: Config;
  const dir = mkdtempSync(path.join(tmpdir(), "oohrena-r2-"));
  beforeAll(async () => {
    await startTestDb();
    r2 = (await startFakeR2()) as FakeR2;
    cfg = loadConfig({
      NODE_ENV: "staging", MONGODB_URI: "x", DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      S3_BUCKET: "files", S3_ENDPOINT: r2.endpoint, S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "secret",
    });
  });
  afterAll(async () => {
    r2.stop();
    rmSync(dir, { recursive: true, force: true });
    await stopTestDb();
  });

  it("sends nothing R2 doesn't implement, and reads the same bytes back", async () => {
    const photo = png(5);
    const p = await saveUpload(cfg, photo, { kind: "inventory_photo", allowed: ["image/png"], maxBytes: 1024 * 1024, encryptAtRest: false, ownerUserId: "USR-T" });
    const k = await saveUpload(cfg, PDF, { kind: "kyc_document", allowed: ["application/pdf"], maxBytes: 1024 * 1024, encryptAtRest: true, ownerUserId: "USR-T" });
    expect([p.storage, k.storage, r2.refused]).toEqual(["s3", "s3", []]);
    expect(r2.objects.get(`files/${p.storagePath}`)).toMatchObject({ type: "image/png", body: photo });
    // KYC files are already encrypted by the app before they leave it.
    expect(r2.objects.get(`files/${k.storagePath}`)!.body.includes(PDF)).toBe(false);
    for (const [f, bytes] of [[p, photo], [k, PDF]] as const) {
      const doc = (await StoredFile.findById(f._id).lean())!;
      expect(await bytesExist(cfg, doc)).toBe(true);
      expect(Buffer.compare(await readUpload(cfg, doc), bytes)).toBe(0);
    }
    r2.objects.delete(`files/${p.storagePath}`);
    expect(await bytesExist(cfg, p)).toBe(false);
    await expect(readUpload(cfg, p)).rejects.toMatchObject({ status: 404 });
  });

  it("a backup goes up as a stream and is checked for its size", async () => {
    const file = path.join(dir, "backup.bin");
    const bytes = Buffer.alloc(300_000, 9);
    writeFileSync(file, bytes);
    await putPrivateObject(cfg, "backups", "daily/one.bin", file, bytes.length);
    expect(r2.objects.get("backups/daily/one.bin")!.body.equals(bytes)).toBe(true);
    expect(r2.refused).toEqual([]);
  });
});
