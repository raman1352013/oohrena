import { createHash } from "node:crypto";
import type { Request } from "express";
import { audit } from "../lib/audit.js";
import { AppError, badRequest } from "../lib/errors.js";
import { AllClear } from "../models/all-clear.js";
import { Proof } from "../models/execution.js";
import { StoredFile } from "../models/files.js";
import { MonitoringInspection } from "../models/monitoring.js";

export const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/**
 * Layers 2 and 3 need fresh photos: a file already used anywhere as evidence (Layer 1 proof, an All Clear,
 * a monitoring inspection, any site) is refused with 409 and the attempt is logged. Returns the hashes.
 */
export async function assertNeverUsed(req: Request, at: { action: string; entity: string; entityId: string }, buffers: Buffer[]) {
  const hashes = buffers.map(sha256);
  if (new Set(hashes).size !== hashes.length) throw badRequest("The same photo was attached twice", { fieldErrors: { photos: ["Each photo must be different"] } });
  // Older Layer 1 proofs may predate Proof.sha256, so the stored-file checksum is checked too.
  const fileIds = (await StoredFile.find({ kind: "proof", sha256: { $in: hashes } }).select("_id").lean()).map((f) => String(f._id));
  const [l1, l2, l3] = await Promise.all([
    Proof.findOne({ $or: [{ sha256: { $in: hashes } }, { fileId: { $in: fileIds } }] }).select("_id").lean(),
    AllClear.findOne({ "submissions.photos.sha256": { $in: hashes } }).select("_id").lean(),
    MonitoringInspection.findOne({ "submissions.photos.sha256": { $in: hashes } }).select("_id").lean(),
  ]);
  const ref = l1?._id ?? l2?._id ?? l3?._id;
  if (ref) {
    await audit(req, { ...at, after: { matches: ref } });
    throw new AppError(409, "CONFLICT", `This photo was already used as evidence (${ref}). Take a fresh photo at the site.`, { matches: ref });
  }
  return hashes;
}
