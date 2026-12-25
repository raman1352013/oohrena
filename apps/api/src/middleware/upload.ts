import multer from "multer";
import type { Request, RequestHandler } from "express";
import { MAX_PHOTO_BYTES, MAX_PHOTOS_PER_LISTING } from "@oohrena/shared";
import { Vendor } from "../models/foundation.js";
import { AppError, forbidden, notFound } from "../lib/errors.js";
import { turns } from "../lib/turns.js";

/**
 * Files are held in memory while their request is handled, and the smallest server has 512 MB for everything. So the uploads
 * handled at one moment take at most this much together, and the next one waits for its turn. Turns are short: the host in
 * front of the API collects a slow upload first and then hands it over at once.
 */
const UPLOAD_MEMORY = 150 * 1024 * 1024;

/** Lets requests take files into memory one after another when they don't fit side by side. */
export function takingTurns(memory: number) {
  const take = turns(memory);
  /** `read` takes the files into memory; `most` is what it accepts, for a request that doesn't say how large it is. */
  return (read: RequestHandler, most: number): RequestHandler => async (req, res, next) => {
    const bytes = Number(req.headers["content-length"]) || Math.min(most, memory);
    if (bytes > memory) throw new AppError(413, "VALIDATION_ERROR", `The files are too large together (max ${Math.floor(memory / 1024 / 1024)} MB). Send fewer at once.`);
    if (res.destroyed) return; // left while the session was checked: there is no "close" any more to end the turn
    const turn = take(bytes);
    res.once("close", turn.end);
    await turn.ready;
    await read(req, res, next);
  };
}
const inTurn = takingTurns(UPLOAD_MEMORY);

/** In-memory multipart parsing; type and size are re-checked by signature in saveUpload. */
export function fileUpload(limits: { fileSize: number; files: number; fields: number }) {
  const form = multer({ storage: multer.memoryStorage(), limits });
  const most = limits.fileSize * limits.files;
  return {
    single: (name: string) => inTurn(form.single(name), most),
    array: (name: string, max: number) => inTurn(form.array(name, max), most),
    fields: (names: multer.Field[]) => inTurn(form.fields(names), most),
  };
}

export const upload = fileUpload({ fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS_PER_LISTING, fields: 20 });

/** The vendor organisation for the signed-in vendor user (server-side scoping: never from the URL). */
export async function currentVendor(req: Request) {
  if (req.user?.role !== "vendor" || !req.user.orgId) throw forbidden();
  const v = await Vendor.findById(req.user.orgId).lean();
  if (!v) throw notFound("Vendor profile not found");
  return v;
}
