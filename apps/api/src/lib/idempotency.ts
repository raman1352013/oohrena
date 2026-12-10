import crypto from "node:crypto";
import type { Request, Response } from "express";
import { AppError } from "./errors.js";
import { IdempotencyRecord } from "../models/production.js";

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

function canonicalHash(payload: unknown): string {
  return crypto.createHash("sha256").update(stableStringify(payload ?? {})).digest("hex");
}

/**
 * Reusable Idempotency-Key wrapper for state-changing write endpoints (bookings, payments).
 * - If no `Idempotency-Key` header is sent, executes normally.
 * - If the same `(key, userId, method, path)` is replayed with the same payload hash, returns the original response.
 * - If reused with a different payload hash, returns `409 IDEMPOTENCY_CONFLICT`.
 */
export async function withIdempotency<T>(
  req: Request,
  res: Response,
  statusCode: number,
  executor: () => Promise<T>,
): Promise<void> {
  const rawKey = req.header("Idempotency-Key")?.trim();
  if (!rawKey) {
    const data = await executor();
    res.status(statusCode).json({ data });
    return;
  }
  if (rawKey.length < 4 || rawKey.length > 128) {
    throw new AppError(400, "VALIDATION_ERROR", "Idempotency-Key must be between 4 and 128 characters");
  }

  const scope = {
    key: rawKey,
    userId: req.user?.userId ?? "anonymous",
    method: req.method.toUpperCase(),
    path: `${req.baseUrl}${req.path}`,
  };
  const fileSha256 = req.file?.buffer
    ? crypto.createHash("sha256").update(req.file.buffer).digest("hex")
    : null;
  const requestHash = canonicalHash({
    body: req.body ?? {},
    fileSize: req.file?.size ?? null,
    fileName: req.file?.originalname ?? null,
    fileSha256,
  });

  const existing = await IdempotencyRecord.findOne(scope).lean();
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Idempotency-Key was already used with a different request payload");
    }
    res.setHeader("Idempotency-Replayed", "true");
    res.status(existing.statusCode).json(existing.responseBody);
    return;
  }

  const data = await executor();
  const responseBody = { data };

  try {
    await IdempotencyRecord.create({
      ...scope,
      requestHash,
      statusCode,
      responseBody,
    });
  } catch (err: unknown) {
    // Handle concurrent race on identical Idempotency-Key cleanly
    if (typeof err === "object" && err !== null && "code" in err && (err as { code?: number }).code === 11000) {
      const race = await IdempotencyRecord.findOne(scope).lean();
      if (race) {
        if (race.requestHash !== requestHash) {
          throw new AppError(409, "IDEMPOTENCY_CONFLICT", "Idempotency-Key was already used with a different request payload");
        }
        res.setHeader("Idempotency-Replayed", "true");
        res.status(race.statusCode).json(race.responseBody);
        return;
      }
    }
    throw err;
  }

  res.status(statusCode).json(responseBody);
}
