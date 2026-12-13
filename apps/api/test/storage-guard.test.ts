import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.js";
import { saveUpload } from "../src/lib/storage.js";
import { bearer, createStaff, startTestDb, stopTestDb, testApp } from "./helpers.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-f2s-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

beforeAll(startTestDb);
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

describe("F2 durable file storage", () => {
  it("refuses disk storage on Render, allows GridFS or S3 there", () => {
    const base = { MONGODB_URI: "x", NODE_ENV: "development", RENDER: "true" };
    expect(() => loadConfig(base)).toThrow(/wiped on every deploy/);
    expect(() => loadConfig({ ...base, FILE_STORAGE: "disk" })).toThrow(/wiped on every deploy/);
    expect(loadConfig({ ...base, FILE_STORAGE: "mongo" }).fileStorage).toBe("mongo");
    expect(loadConfig({ MONGODB_URI: "x", NODE_ENV: "development" }).fileStorage).toBe("disk");
  });

  it("lists files whose bytes are gone; Admin only; System shows the backend", async () => {
    const admin = await createStaff(app, cfg, "admin");
    const keep = await saveUpload(cfg, png, { kind: "proof", allowed: ["image/png"], maxBytes: 1e6, encryptAtRest: false, ownerUserId: admin.userId });
    const lost = await saveUpload(cfg, png, { kind: "inventory_photo", allowed: ["image/png"], maxBytes: 1e6, encryptAtRest: false, ownerUserId: admin.userId });
    rmSync(path.resolve(uploadDir, lost.storagePath));

    const r = await request(app).get("/api/v1/admin/system/missing-files").set(bearer(admin.token));
    expect(r.status).toBe(200);
    const ids = r.body.data.missing.map((f: { fileId: string }) => f.fileId);
    expect(ids).toContain(lost._id);
    expect(ids).not.toContain(keep._id);

    const o = await request(app).get("/api/v1/admin/system/overview").set(bearer(admin.token));
    expect(o.body.data.running).toMatchObject({ storage: "disk", environment: "test" });

    const finance = await createStaff(app, cfg, "finance");
    expect((await request(app).get("/api/v1/admin/system/missing-files").set(bearer(finance.token))).status).toBe(403);
  });
});
