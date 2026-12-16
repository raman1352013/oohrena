import { Router } from "express";
import multer from "multer";
import {
  MAX_PROOF_BYTES, allClearDeadlineInput, allClearDecisionInput, allClearListQuery, allClearSubmitInput,
  type AllClearDeadlineInput, type AllClearDecisionInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { badRequest } from "../lib/errors.js";
import { requirePermission } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { withIdempotency } from "../lib/idempotency.js";
import { changeAllClearDeadline, decideAllClear, getAllClear, listAllClears, submitAllClear } from "../services/all-clear.js";

/** Up to 10 fresh site photos per All Clear report. */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PROOF_BYTES, files: 10, fields: 20 } });

/**
 * P-9 Layer 2 All Clear. Vendors see only tasks they are responsible for (others: 404);
 * Admin/Ops review; Admin/Ops may record a report for an owner who is not on OOHRENA, with a reason.
 */
export function allClearRoutes(cfg: Config) {
  const r = Router();

  r.get("/", requirePermission("allclear.read"), async (req, res) => {
    res.json({ data: await listAllClears(cfg, req, parseQuery(allClearListQuery, req)) });
  });

  r.get("/:id", requirePermission("allclear.read"), async (req, res) => {
    res.json({ data: await getAllClear(cfg, req, String(req.params.id)) });
  });

  /** multipart: photos[] + checklist booleans, remarks?, declarantName, declaration=true, capturedAt?, lat?, lng?, accuracyM?, onBehalfReason? (staff) */
  r.post("/:id/submit", requirePermission("allclear.submit"), upload.array("photos", 10), async (req, res) => {
    const meta = allClearSubmitInput.safeParse(req.body ?? {});
    if (!meta.success) throw badRequest("Please check the All Clear details", meta.error.flatten());
    const files = (req.files ?? []) as Express.Multer.File[];
    await withIdempotency(req, res, 201, () => submitAllClear(cfg, req, String(req.params.id), files, meta.data));
  });

  r.post("/:id/decision", requirePermission("allclear.decide"), validateBody(allClearDecisionInput), async (req, res) => {
    res.json({ data: await decideAllClear(cfg, req, String(req.params.id), req.body as AllClearDecisionInput) });
  });

  /** D-07: move the deadline later with a reason. Beyond the extension limit only Admin may (override). */
  r.post("/:id/deadline", requirePermission("allclear.decide"), validateBody(allClearDeadlineInput), async (req, res) => {
    res.json({ data: await changeAllClearDeadline(cfg, req, String(req.params.id), req.body as AllClearDeadlineInput) });
  });

  return r;
}
