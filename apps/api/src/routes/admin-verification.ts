import { Router } from "express";
import { checklistMarkInput, roundDecisionInput, startRoundInput, type ChecklistMarkInput, type RoundDecisionInput, type StartRoundInput } from "@oohrena/shared";
import type { Config } from "../config.js";
import { requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { decideRound, markItem, startRound, verifyCase, verifyQueue } from "../services/asset-verification.js";

/** V1.13 verifier console: queue, case view, rounds with a Pass/Fail checklist. Admin and verifier roles. */
export function adminVerificationRoutes(cfg: Config) {
  const r = Router();
  r.use(requirePermission("inventory.decide"));

  r.get("/queue", async (_req, res) => {
    res.json({ data: await verifyQueue() });
  });

  r.get("/listings/:id", async (req, res) => {
    res.json({ data: await verifyCase(String(req.params.id)) });
  });

  r.post("/listings/:id/rounds", validateBody(startRoundInput), async (req, res) => {
    res.status(201).json({ data: await startRound(req, String(req.params.id), (req.body as StartRoundInput).method) });
  });

  r.patch("/rounds/:roundId/checklist", validateBody(checklistMarkInput), async (req, res) => {
    res.json({ data: await markItem(req, String(req.params.roundId), req.body as ChecklistMarkInput) });
  });

  r.post("/rounds/:roundId/decision", validateBody(roundDecisionInput), async (req, res) => {
    res.json({ data: await decideRound(req, cfg, String(req.params.roundId), req.body as RoundDecisionInput) });
  });

  return r;
}
