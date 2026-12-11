import { Router } from "express";
import { monitoringDecisionInput, monitoringListQuery, type MonitoringDecisionInput } from "@oohrena/shared";
import type { Config } from "../config.js";
import { requirePermission } from "../middleware/auth.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { decideInspection, listInspections } from "../services/monitoring.js";

/** P-10 Layer 3 review queue for Admin/Ops (Monitoring Manager): /api/v1/admin/monitoring-inspections. */
export function monitoringAdminRoutes(cfg: Config) {
  const r = Router();

  r.get("/", requirePermission("monitoring.read"), async (req, res) => {
    const q = parseQuery(monitoringListQuery, req);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.bookingId) filter.bookingId = q.bookingId;
    res.json({ data: await listInspections(cfg, req, filter) });
  });

  r.post("/:id/decision", requirePermission("monitoring.decide"), validateBody(monitoringDecisionInput), async (req, res) => {
    res.json({ data: await decideInspection(cfg, req, String(req.params.id), req.body as MonitoringDecisionInput) });
  });

  return r;
}
