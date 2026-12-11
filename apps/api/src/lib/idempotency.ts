import crypto from "node:crypto";
import type { Request, Response } from "express";
import { AppError, badRequest } from "./errors.js";
import { IdempotencyRecord } from "../models/idempotency.js";

const TTL_MS = 24 * 60 * 60 * 1000;

function stable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  return `{${Object.entries(v as Record<string, unknown>)
    .filter(([, x]) => x !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
    .join(",")}}`;
}

/** Body plus the bytes of every uploaded file: the same key with a different file is a different request. */
function requestHash(req: Request) {
  const files = [req.file, ...(Array.isArray(req.files) ? req.files : Object.values(req.files ?? {}).flat())]
    .filter((f): f is Express.Multer.File => !!f)
    .map((f) => ({ field: f.fieldname, sha: crypto.createHash("sha256").update(f.buffer).digest("hex") }));
  return crypto.createHash("sha256").update(stable({ body: req.body ?? {}, files })).digest("hex");
}

/**
 * Optional `Idempotency-Key` header on a write. Without it the request runs normally.
 * Same key + same request → the stored response (header `Idempotency-Replayed: true`); same key + different
 * request → 409 IDEMPOTENCY_CONFLICT; same key while the first is still running → 409. A failed request frees the key.
 */
export async function withIdempotency<T>(req: Request, res: Response, statusCode: number, run: () => Promise<T>): Promise<void> {
  const key = req.header("Idempotency-Key")?.trim();
  if (!key) {
    res.status(statusCode).json({ data: await run() });
    return;
  }
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw badRequest("Idempotency-Key must be 8–128 letters, digits, '.', '_', ':' or '-'");
  const scope = { key, userId: req.user?.userId ?? "anonymous", method: req.method.toUpperCase(), path: `${req.baseUrl}${req.path}` };
  const hash = requestHash(req);

  try {
    await IdempotencyRecord.create({ ...scope, requestHash: hash, state: "pending", expiresAt: new Date(Date.now() + TTL_MS) });
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e;
    const prev = await IdempotencyRecord.findOne(scope).lean();
    if (!prev) throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This request is being retried; try again");
    if (prev.requestHash !== hash) throw new AppError(409, "IDEMPOTENCY_CONFLICT", "This Idempotency-Key was already used for a different request");
    if (prev.state !== "done") throw new AppError(409, "IDEMPOTENCY_CONFLICT", "The first request with this Idempotency-Key is still running");
    res.setHeader("Idempotency-Replayed", "true");
    res.status(prev.statusCode!).json(prev.responseBody);
    return;
  }

  let body: { data: T };
  try {
    body = { data: await run() };
  } catch (e) {
    await IdempotencyRecord.deleteOne({ ...scope, state: "pending" });
    throw e;
  }
  await IdempotencyRecord.updateOne({ ...scope, state: "pending" }, { $set: { state: "done", statusCode, responseBody: body } });
  res.status(statusCode).json(body);
}
