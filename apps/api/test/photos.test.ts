import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { arePhotosSimilar, computePerceptualHash, hammingDistance } from "../src/lib/phash.js";
import { signFileUrl } from "../src/lib/signed-url.js";
import { errorHandler } from "../src/middleware/errors.js";
import { takingTurns } from "../src/middleware/upload.js";
import { Proof } from "../src/models/execution.js";
import { DuplicateFlag, Inventory } from "../src/models/inventory.js";
import { approvedVendor, bookedWorkOrder, declareSite, listingBody, liveListing, png, restOfSet } from "./fixtures.js";
import { bearer, createStaff, registerClient, startTestDb, stopTestDb, testApp } from "./helpers.js";

/** A made-up street photo as a phone saves it: a sky, buildings, a board. Another `seed` is another place. */
async function photo(seed: number, width = 2400, height = 1800) {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const rgb = () => `rgb(${[0, 0, 0].map(() => Math.floor(rnd() * 255)).join(",")})`;
  const boxes = Array.from({ length: 12 }, () => `<rect x="${rnd() * width}" y="${rnd() * height}" width="${(0.1 + rnd() * 0.3) * width}" height="${(0.1 + rnd() * 0.4) * height}" fill="${rgb()}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="${rnd()}" y2="1"><stop offset="0" stop-color="${rgb()}"/><stop offset="1" stop-color="${rgb()}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>${boxes}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 95 }).toBuffer();
}
/** What a photo looks like after WhatsApp: smaller, saved again. */
const overWhatsApp = (p: Buffer) => sharp(p).resize(1200).jpeg({ quality: 65 }).toBuffer();
const jpg = (filename: string) => ({ filename, contentType: "image/jpeg" });

const uploadDir = mkdtempSync(path.join(tmpdir(), "oohrena-photos-"));
const { app, cfg } = testApp({ UPLOAD_DIR: uploadDir });
let admin: { token: string };
let vendor: { token: string; vendorId: string };

beforeAll(async () => {
  await startTestDb();
  admin = await createStaff(app, cfg, "admin");
  vendor = await approvedVendor(app, admin.token);
});
afterAll(async () => {
  await stopTestDb();
  rmSync(uploadDir, { recursive: true, force: true });
});

const addPhoto = async (id: string, p: Buffer, token = vendor.token) => {
  const r = await request(app).post(`/api/v1/vendors/me/inventory/${id}/photos`).set(bearer(token)).attach("photos", p, jpg("site.jpg"));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.data.photos.at(-1).fileId as string;
};

describe("A page gets photos in the width it shows", () => {
  it("a phone photo comes small and upright, without the phone's data; the photo itself opens only for its vendor and the reviewers", async () => {
    // Held upright: the phone stores the picture lying down and a note to turn it.
    const phone = await sharp(await photo(1)).withMetadata({ orientation: 6 }).toBuffer();
    const id = await liveListing(app, vendor.token, admin.token);
    // An approved listing goes back to review with a new photo, so it is put there directly.
    const draft = (await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody())).body.data.inventoryId as string;
    const fileId = await addPhoto(draft, phone);
    const row = (await Inventory.findById(draft).lean())!.photos.at(-1)!;
    await Inventory.updateOne({ _id: id }, { $push: { photos: row } });
    const url = `/api/v1/inventory/${id}/photos/${fileId}`;

    const card = await request(app).get(`${url}?w=640`);
    expect(card.status).toBe(200);
    expect(card.headers["content-type"]).toBe("image/jpeg");
    expect(card.headers["cache-control"]).toBe("public, max-age=300");
    const m = await sharp(card.body as Buffer).metadata();
    expect([m.width, m.height, m.orientation, m.exif]).toEqual([640, 853, undefined, undefined]);
    expect((card.body as Buffer).length).toBeLessThan(phone.length / 4);
    expect((await sharp((await request(app).get(`${url}?w=1280`)).body as Buffer).metadata()).width).toBe(1280);
    // The second visitor gets the same picture.
    expect(((await request(app).get(`${url}?w=640`)).body as Buffer).equals(card.body as Buffer)).toBe(true);

    const noWidth = await sharp((await request(app).get(url)).body as Buffer).metadata();
    expect([noWidth.width, noWidth.exif]).toEqual([1280, undefined]);
    expect(((await request(app).get(`/api/v1/files/${fileId}`).set(bearer(vendor.token))).body as Buffer).equals(phone)).toBe(true);
    expect((await request(app).get(`/api/v1/files/${fileId}`).set(bearer((await registerClient(app)).token))).status).toBe(404);
    expect((await request(app).get(`${url}?w=641`)).status).toBe(400);
    // Off the marketplace, off the page: also for a photo that was just shown.
    await Inventory.updateOne({ _id: id }, { $set: { status: "suspended" } });
    expect((await request(app).get(`${url}?w=640`)).status).toBe(404);
  });

  it("a width opens nothing that the file itself doesn't: only the owner and the reviewers see a draft's photo", async () => {
    const draft = (await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody())).body.data.inventoryId as string;
    const url = `/api/v1/files/${await addPhoto(draft, await photo(2))}?w=320`;
    const own = await request(app).get(url).set(bearer(vendor.token));
    expect(own.status).toBe(200);
    expect(own.headers["cache-control"]).toBe("private, no-store");
    expect(own.headers["content-disposition"]).toMatch(/\.jpeg"$/);
    expect((await sharp(own.body as Buffer).metadata()).width).toBe(320);
    expect((await request(app).get(url)).status).toBe(401);
    expect((await request(app).get(url).set(bearer((await registerClient(app)).token))).status).toBe(404);
  });

  it("the link in a client's proof opens in a width too; the photo needs the link either way", async () => {
    const x = await bookedWorkOrder(app, admin.token, vendor);
    const sent = await restOfSet(request(app).post(`/api/v1/work-orders/${x.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", x.inv).field("installerName", "Ramesh Kumar").attach("before", await photo(3), jpg("b.jpg")).attach("after", await photo(4), jpg("a.jpg")));
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const { fileId } = (await Proof.findOne({ workOrderId: x.woId, phase: "after_installation" }).sort({ _id: 1 }).lean())!;
    const link = signFileUrl(cfg, fileId);
    const r = await request(app).get(`${link}&w=640`);
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("private, max-age=300");
    expect((await sharp(r.body as Buffer).metadata()).width).toBe(640);
    expect((await request(app).get(`/api/v1/files/signed/${fileId}?w=640`)).status).toBe(404);
  });

  it("a file that only looks like a picture comes as it is", async () => {
    const draft = (await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody())).body.data.inventoryId as string;
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]);
    const r = await request(app).get(`/api/v1/files/${await addPhoto(draft, broken)}?w=640`).set(bearer(vendor.token));
    expect(r.status).toBe(200);
    expect((r.body as Buffer).equals(broken)).toBe(true);
  });
});

describe("The same photo is recognised", () => {
  it("after WhatsApp, smaller, brighter or cropped a little; another photo isn't, and a blank one says nothing", async () => {
    const [a, b] = [await photo(11), await photo(12)];
    const hash = (await computePerceptualHash(a))!;
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    const copies = {
      WhatsApp: await overWhatsApp(a),
      "very small": await sharp(a).resize(400).jpeg({ quality: 50 }).toBuffer(),
      brighter: await sharp(a).modulate({ brightness: 1.15 }).jpeg().toBuffer(),
      "as PNG": await sharp(a).resize(1200).png().toBuffer(),
      cropped: await sharp(a).extract({ left: 36, top: 27, width: 2328, height: 1746 }).jpeg().toBuffer(),
    };
    for (const [how, copy] of Object.entries(copies)) expect(arePhotosSimilar(hash, (await computePerceptualHash(copy))!), how).toBe(true);
    expect(hammingDistance(hash, (await computePerceptualHash(b))!)).toBeGreaterThan(16);
    expect(await computePerceptualHash(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#777" } }).jpeg().toBuffer())).toBeNull();
    expect(await computePerceptualHash(Buffer.from("not a picture"))).toBeNull();
  });

  it("proof for one site made from another site's photo is flagged for the Admin; a fresh photo isn't", async () => {
    const [x, y] = [await bookedWorkOrder(app, admin.token, vendor), await bookedWorkOrder(app, admin.token, vendor)];
    const send = (w: typeof x, before: Buffer, after: Buffer) =>
      restOfSet(request(app).post(`/api/v1/work-orders/${w.woId}/installation-proof`).set(bearer(vendor.token)).field("inventoryId", w.inv).field("installerName", "Ramesh Kumar").attach("before", before, jpg("b.jpg")).attach("after", after, jpg("a.jpg")));
    const theirs = await photo(21);
    expect((await send(x, await photo(20), theirs)).status).toBe(201);
    const r = await send(y, await photo(22), await overWhatsApp(theirs));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const proofs = (await request(app).get(`/api/v1/work-orders/${y.woId}/execution`).set(bearer(admin.token))).body.data.proofs as { flags: { code: string; refProofId: string | null }[] }[];
    const near = proofs.flatMap((p) => p.flags).filter((f) => f.code === "near_duplicate");
    expect(near).toHaveLength(1);
    expect(near[0]!.refProofId).toMatch(/^PRF-/);
  });

  it("a listing with another listing's photo is flagged, however far away it stands", async () => {
    const theirs = await photo(31);
    const make = async (p: Buffer, place: Record<string, unknown>) => {
      const id = (await request(app).post("/api/v1/vendors/me/inventory").set(bearer(vendor.token)).send(listingBody(place))).body.data.inventoryId as string;
      await addPhoto(id, p);
      await declareSite(app, vendor.token, id);
      const r = await request(app).post(`/api/v1/vendors/me/inventory/${id}/submit`).set(bearer(vendor.token));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return id;
    };
    const first = await make(theirs, { lat: 26.21, lng: 78.18 });
    const copy = await make(await overWhatsApp(theirs), { lat: 26.25, lng: 78.22 });
    const other = await make(await photo(32), { lat: 26.29, lng: 78.26 });
    const [a, b] = [first, copy].sort();
    expect((await DuplicateFlag.findOne({ entityA: a, entityB: b }).lean())?.reasons).toContain("Visually similar photo");
    expect(await DuplicateFlag.countDocuments({ $or: [{ entityA: other }, { entityB: other }] })).toBe(0);
  });
});

describe("Large uploads take turns", () => {
  it("the next one waits until there is room, one that never fits is refused, and nobody waits for one that left", async () => {
    const small = express();
    const log: string[] = [];
    const open: Record<string, () => void> = {};
    const name = (req: express.Request) => String(req.query.name);
    const read: express.RequestHandler = (req, _res, next) => { log.push(`start ${name(req)}`); req.resume(); req.once("end", () => next()); };
    // Signing in takes a moment; "left" is gone before it is over.
    const signIn: express.RequestHandler = async (req, res, next) => { if (name(req) === "left") { log.push("left"); await once(res, "close"); } next(); };
    small.post("/", signIn, takingTurns(1000)(read, 5000), (req, res) => { open[name(req)] = () => { log.push(`end ${name(req)}`); res.json({}); }; });
    small.use(errorHandler);
    const server = small.listen(0);
    const until = async (ok: () => boolean) => { for (let i = 0; !ok() && i < 200; i++) await new Promise((r) => setTimeout(r, 10)); expect(ok()).toBe(true); };
    try {
      const send = (n: string, bytes: number) => { const r = request(server).post(`/?name=${n}`).set("Content-Type", "application/octet-stream").send(Buffer.alloc(bytes)); return Object.assign(r, { answer: r.then((x) => x.status, () => 0) }); };
      const left = send("left", 900);
      await until(() => log.length === 1);
      left.abort();
      await left.answer;
      const a = send("a", 600);
      await until(() => !!open.a);
      const b = send("b", 700);
      const c = send("c", 800);
      await new Promise((r) => setTimeout(r, 150));
      expect(log).toEqual(["left", "start a"]);
      expect(await send("too-large", 1001).answer).toBe(413);
      b.abort();
      await new Promise((r) => setTimeout(r, 100));
      open.a!();
      expect(await a.answer).toBe(200);
      await until(() => !!open.c);
      open.c!();
      expect(await c.answer).toBe(200);
      expect(log).toEqual(["left", "start a", "end a", "start c", "end c"]);
    } finally {
      server.close();
    }
  });
});
