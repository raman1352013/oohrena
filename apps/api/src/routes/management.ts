import { Router } from "express";
import { MANAGEMENT_METRICS, approvalQuery, can, type MetricDef, type Role } from "@oohrena/shared";
import { requirePermission } from "../middleware/auth.js";
import { parseQuery } from "../middleware/validate.js";
import { approvalQueue } from "../services/approvals.js";
import { cityComparison, managementOverview } from "../services/management.js";

/** Priority 1: Founder, Director, Admin and City Manager command centre — /api/v1/management. `?cityId=` limits any of it to one city. */
export function managementRoutes() {
  const r = Router();

  r.get("/overview", requirePermission("management.view"), async (req, res) => {
    res.json({ data: await managementOverview(req) });
  });

  r.get("/cities", requirePermission("management.view"), async (req, res) => {
    res.json({ data: await cityComparison(req) });
  });

  /** The document behind the dashboard: every figure and the records it counts. */
  r.get("/metrics", requirePermission("management.view"), (req, res) => {
    const role = req.user!.role as Role;
    res.json({ data: (Object.entries(MANAGEMENT_METRICS) as [string, MetricDef][]).filter(([, d]) => !d.needs || can(role, d.needs)).map(([key, d]) => ({ key, ...d })) });
  });

  /** One approval queue. `mine=false` (management roles) also shows what other roles have to decide. */
  r.get("/approvals", requirePermission("approvals.read"), async (req, res) => {
    const { mine } = parseQuery(approvalQuery, req);
    res.json({ data: await approvalQueue(req, mine === "true") });
  });

  return r;
}
