import type { Request, Response } from "express";
import { photoQuery, type PhotoWidth } from "@oohrena/shared";
import type { Config } from "../config.js";
import { parseQuery } from "../middleware/validate.js";
import { photoInWidth } from "./images.js";
import { readUpload } from "./storage.js";

type StoredFile = { _id: string; mime: string; storagePath: string; encrypted: boolean; storage?: string | null };

/**
 * Answers with a stored file; whether this person may see it is checked before. A page that shows a photo asks for the width
 * it needs (`?w=640`): a phone photo is 3–8 MB, this wide it is about 0.1 MB. `copy` is the width for those who ask for none,
 * where the photo itself (with the phone's data in it) isn't for everybody.
 */
export async function sendFile(cfg: Config, req: Request, res: Response, f: StoredFile, o: { cache: string; name?: boolean; copy?: PhotoWidth }) {
  const { w = o.copy } = parseQuery(photoQuery, req);
  const small = w && f.mime.startsWith("image/") ? await photoInWidth(cfg, f, w) : null;
  const mime = small ? "image/jpeg" : f.mime;
  const body = small ?? (await readUpload(cfg, f));
  res.setHeader("Content-Type", mime);
  res.setHeader("Cache-Control", o.cache);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (o.name) res.setHeader("Content-Disposition", `inline; filename="${f._id}.${mime.split("/")[1]}"`);
  res.send(body);
}
