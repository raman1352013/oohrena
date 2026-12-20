import { Router } from "express";
import { z } from "zod";
import { settingApproveInput, settingRejectInput, settingUpdateInput } from "@oohrena/shared";
import { audit } from "../lib/audit.js";
import { requirePermission } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  approveSetting,
  getAllSettings,
  proposeOrUpdateSetting,
  rejectSetting,
  removeUnknownSetting,
  settingsDrift,
} from "../services/settings.js";

export function settingsRoutes() {
  const r = Router();

  r.get("/", requirePermission("settings.read"), async (_req, res) => {
    const data = await getAllSettings();
    res.json({ data });
  });

  r.get("/drift", requirePermission("settings.read"), async (_req, res) => {
    res.json({ data: await settingsDrift() });
  });

  /** F8: an unknown (leftover) key is removed with a reason; the old value stays in the audit log. */
  r.delete("/:key", requirePermission("settings.manage"), validateBody(z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }).strict()), async (req, res) => {
    const key = String(req.params.key);
    const doc = await removeUnknownSetting(key);
    await audit(req, { action: "setting.remove_unknown", entity: "system_setting", entityId: key, before: { value: doc.value, version: doc.version }, reason: (req.body as { reason: string }).reason });
    res.json({ data: { key, removed: true } });
  });

  r.put("/:key", requirePermission("settings.manage"), validateBody(settingUpdateInput), async (req, res) => {
    const key = String(req.params.key);
    const { value, reason } = req.body;
    const { item, isSensitive } = await proposeOrUpdateSetting(key, value, req.user!.userId, reason);
    await audit(req, {
      action: isSensitive ? "setting.propose" : "setting.update",
      entity: "system_setting",
      entityId: key,
      after: { value, isSensitive, version: item.version, status: item.status },
      reason,
    });
    res.json({ data: item });
  });

  r.post("/:key/approve", requirePermission("settings.approve"), validateBody(settingApproveInput), async (req, res) => {
    const key = String(req.params.key);
    const { reason } = req.body ?? {};
    const item = await approveSetting(key, req.user!.userId, reason);
    await audit(req, {
      action: "setting.approve",
      entity: "system_setting",
      entityId: key,
      after: { value: item.value, version: item.version, status: item.status },
      reason: reason ?? null,
    });
    res.json({ data: item });
  });

  r.post("/:key/reject", requirePermission("settings.approve"), validateBody(settingRejectInput), async (req, res) => {
    const key = String(req.params.key);
    const { reason } = req.body as { reason: string };
    const out = await rejectSetting(key);
    await audit(req, { action: "setting.reject", entity: "system_setting", entityId: key, before: { pendingValue: out.rejected, proposedBy: out.proposedBy }, after: { value: out.item.value }, reason });
    res.json({ data: out.item });
  });

  return r;
}
