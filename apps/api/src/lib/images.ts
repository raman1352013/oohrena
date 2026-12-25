import type { PhotoWidth } from "@oohrena/shared";
import type sharpLibrary from "sharp";
import type { Sharp } from "sharp";
import type { Config } from "../config.js";
import { logger } from "./logger.js";
import { readUpload } from "./storage.js";
import { turns } from "./turns.js";

let library: Promise<typeof sharpLibrary | null> | undefined;

/**
 * The image library, loaded when the first photo needs it. It brings its own program for each kind of server; if that is
 * missing the app still runs and pages get the photos as they were uploaded (`npm run smoke` notices).
 */
function imageLibrary() {
  library ??= import("sharp").then(
    ({ default: sharp }) => {
      // A small server: nothing is kept after a photo is done, and one thread per photo.
      sharp.cache(false);
      sharp.concurrency(1);
      return sharp;
    },
    (err: unknown) => {
      logger.error({ err }, "The image library doesn't load: photos go out in full size and similar photos aren't found");
      return null;
    },
  );
  return library;
}

/** Photos worked on at one moment. The next ones wait, their files not read yet: a page can ask for dozens at once. */
const photoTurns = turns(3);
/** More than any phone's photo that fits the upload limits. A small file can claim to be a picture of any size. */
const MOST_DOTS = 120_000_000;

/** The picture upright, on white where it is see-through, as `make` wants it. Null when the file can't be read as a picture. */
async function draw(read: () => Buffer | Promise<Buffer>, make: (picture: Sharp) => Sharp): Promise<Buffer | null> {
  const sharp = await imageLibrary();
  if (!sharp) return null;
  const turn = photoTurns(1);
  await turn.ready;
  try {
    const photo = await read();
    return await make(sharp(photo, { limitInputPixels: MOST_DOTS }).autoOrient().flatten({ background: "#ffffff" })).toBuffer().catch(() => null);
  } finally {
    turn.end();
  }
}

/** The photo as `size` × `size` grey dots (0–255), row by row. */
export const greyDots = (photo: Buffer, size: number) => draw(() => photo, (p) => p.greyscale().resize(size, size, { fit: "fill" }).raw());

type StoredPhoto = { _id: string; storagePath: string; encrypted: boolean; storage?: string | null };

/** Small photos made lately, the longest unused first: a listing page asks for the same ones again and again. */
const KEEP_BYTES = 24 * 1024 * 1024;
const kept = new Map<string, { photo: Promise<Buffer | null>; bytes: number }>();
let keptBytes = 0;

function forget(key: string) {
  keptBytes -= kept.get(key)?.bytes ?? 0;
  kept.delete(key);
}

/** A stored photo in the width a page needs. Null when it can't be made smaller: send the file itself. */
export async function photoInWidth(cfg: Config, f: StoredPhoto, width: PhotoWidth): Promise<Buffer | null> {
  // Never enlarged; the phone's own data (place, model) stays out.
  const make = () => draw(() => readUpload(cfg, f), (p) => p.resize({ width, withoutEnlargement: true }).jpeg({ quality: 78 }));
  if (f.encrypted) return make(); // encrypted where it is stored, so no open copy stays in memory either

  const key = `${f._id}:${width}`;
  const known = kept.get(key);
  if (known) {
    kept.delete(key);
    kept.set(key, known);
    return known.photo;
  }
  const entry = { photo: make(), bytes: 0 };
  kept.set(key, entry);
  try {
    const photo = await entry.photo;
    if (kept.get(key) === entry) {
      entry.bytes = photo?.length ?? 0;
      keptBytes += entry.bytes;
      for (const oldest of kept.keys()) {
        if (keptBytes <= KEEP_BYTES) break;
        forget(oldest);
      }
    }
    return photo;
  } catch (e) {
    if (kept.get(key) === entry) forget(key);
    throw e;
  }
}
