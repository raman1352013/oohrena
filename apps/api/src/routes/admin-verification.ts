import { Router } from "express";
import {
  adminReverifyRequestInput,
  checklistMarkInput,
  roundDecisionInput,
  startReverifyCycleInput,
  startRoundInput,
  type AdminReverifyRequestInput,
  type ChecklistMarkInput,
  type RoundDecisionInput,
  type StartReverifyCycleInput,
  type StartRoundInput,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { requireReadOrWrite, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { decideRound, markItem, startRound, verifyCase, verifyQueue } from "../services/asset-verification.js";
import { notFound } from "../lib/errors.js";
import { Inventory, type InventoryDoc } from "../models/inventory.js";
import { requestReverify, reverifyOverview, startCycleForUndated } from "../services/reverification.js";
import { cityScopeOf, listingScope } from "../services/city-scope.js";

/** V1.13 verifier console: queue, case view, rounds with a Pass/Fail checklist. Admin and verifier roles. */
export function adminVerificationRoutes(cfg: Config) {
  const r = Router();
  r.use(requireReadOrWrite("inventory.read", "inventory.decide"));

  r.get("/queue", async (req, res) => {
    res.json({ data: await verifyQueue(listingScope(cityScopeOf(req))) });
  });

  /** V1.17: live listings due for re-verification, asked for, or expired because the date passed. */
  r.get("/reverification", async (req, res) => {
    res.json({ data: await reverifyOverview(undefined, listingScope(cityScopeOf(req))) });
  });

  /** V1.17: ask for re-verification now (for example after a buyer complaint); a reason is required. */
  r.post("/listings/:id/reverification-request", validateBody(adminReverifyRequestInput), async (req, res) => {
    const i = await Inventory.findById(String(req.params.id)).lean<InventoryDoc>();
    if (!i) throw notFound("Listing not found");
    res.json({ data: await requestReverify(req, i, "admin", (req.body as AdminReverifyRequestInput).reason) });
  });

  /** V1.17: give live listings approved before V1.17 their first due date (today + reverify.cycle_days). Admin only. */
  r.post("/reverification/start-cycle", requireRole("admin"), validateBody(startReverifyCycleInput), async (req, res) => {
    res.json({ data: await startCycleForUndated(req, (req.body as StartReverifyCycleInput).reason) });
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
