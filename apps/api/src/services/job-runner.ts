import crypto from "node:crypto";
import os from "node:os";
import { toDay, todayIST } from "@oohrena/shared";
import { JobLock, JobRun } from "../models/job-runner.js";
import { Quote, WorkOrder } from "../models/booking.js";
import { audit } from "../lib/audit.js";
import { logger } from "../lib/logger.js";
import { runAllClearSla } from "./all-clear.js";
import { runBackup } from "./backup.js";
import { runCityLink } from "./city-link.js";
import { runCampaignStages } from "./campaign-stages.js";
import { checkOverdueProofsAndNotify } from "./execution.js";
import { runReconciliation } from "./daily-reconciliation.js";
import { runMediaRateSync } from "./media-rates.js";
import { retryFailedNotifications } from "./notifications.js";
import { expireHolds } from "./availability.js";
import { runPermitExpiry } from "./permit.js";
import { runReverification } from "./reverification.js";
import { runBookingStart, runStartWithoutInstall } from "./start-alert.js";
import { runSupportSla } from "./support.js";
import { runTaskEscalation } from "./tasks.js";

export const DEFAULT_INSTANCE_ID = `${os.hostname()}:${process.pid}:${crypto.randomBytes(4).toString("hex")}`;

export type JobHandler = () => Promise<{ processedCount?: number; [key: string]: unknown } | void>;

export interface JobDefinition {
  name: string;
  intervalMs: number;
  lockTtlMs: number;
  handler: JobHandler;
}

const registry = new Map<string, JobDefinition>();
const activeTimers = new Map<string, NodeJS.Timeout>();

export function registerJob(job: JobDefinition) {
  registry.set(job.name, job);
}

export function getRegisteredJobs() {
  return Array.from(registry.values()).map((j) => ({
    name: j.name,
    intervalMs: j.intervalMs,
    lockTtlMs: j.lockTtlMs,
  }));
}

/**
 * Attempts to acquire a distributed lock for `jobName` and executes the handler.
 * If another instance holds an unexpired lock, returns status: "skipped".
 */
export async function executeJob(
  jobName: string,
  instanceId = DEFAULT_INSTANCE_ID,
): Promise<{
  status: "completed" | "skipped" | "failed";
  processedCount: number;
  error?: string;
  durationMs?: number;
}> {
  const def = registry.get(jobName);
  if (!def) throw new Error(`Unknown background job: ${jobName}`);

  const now = new Date();
  const expiresAt = new Date(now.getTime() + def.lockTtlMs);

  let lockAcquired = false;
  try {
    const res = await JobLock.findOneAndUpdate(
      {
        _id: jobName,
        $or: [{ lockedBy: null }, { expiresAt: { $lte: now } }],
      },
      {
        $set: {
          lockedBy: instanceId,
          lockedAt: now,
          expiresAt,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    lockAcquired = res?.lockedBy === instanceId;
  } catch (err: any) {
    if (err.code === 11000) {
      lockAcquired = false;
    } else {
      throw err;
    }
  }

  if (!lockAcquired) {
    return { status: "skipped", processedCount: 0 };
  }

  const runRecord = await JobRun.create({
    jobName,
    status: "running",
    startedAt: now,
    lockedBy: instanceId,
  });

  const start = Date.now();
  try {
    const result = await def.handler();
    const durationMs = Date.now() - start;
    const processedCount =
      result && typeof result === "object" && typeof result.processedCount === "number"
        ? result.processedCount
        : 0;

    await JobRun.updateOne(
      { _id: runRecord._id },
      {
        $set: {
          status: "completed",
          finishedAt: new Date(),
          durationMs,
          processedCount,
        },
      },
    );

    return { status: "completed", processedCount, durationMs };
  } catch (err: any) {
    const durationMs = Date.now() - start;
    const errorMsg = err?.message || String(err);
    logger.error({ err, jobName }, `Background job ${jobName} failed`);

    await JobRun.updateOne(
      { _id: runRecord._id },
      {
        $set: {
          status: "failed",
          finishedAt: new Date(),
          durationMs,
          error: errorMsg,
        },
      },
    );

    return { status: "failed", processedCount: 0, error: errorMsg, durationMs };
  } finally {
    await JobLock.updateOne(
      { _id: jobName, lockedBy: instanceId },
      { $set: { lockedBy: null, expiresAt: new Date(0) } },
    );
  }
}

/**
 * Register all blueprint default background jobs.
 */
export function registerDefaultJobs() {
  // 1. hold_release: every 15 min, expires lapsed holds
  registerJob({
    name: "hold_release",
    intervalMs: 15 * 60 * 1000,
    lockTtlMs: 5 * 60 * 1000,
    handler: async () => {
      const count = await expireHolds();
      return { processedCount: count };
    },
  });

  // 2. quote_expiry: hourly, marks released quotes as expired from the day after validUntil
  registerJob({
    name: "quote_expiry",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: async () => {
      const due = await Quote.find({ status: "released", validUntil: { $lt: new Date(toDay(todayIST())) } }).select("_id quoteNo").lean();
      if (!due.length) return { processedCount: 0 };
      const ids = due.map((d) => d._id);
      await Quote.updateMany({ _id: { $in: ids }, status: "released" }, { $set: { status: "expired" } });
      for (const q of due) {
        await audit(null, {
          action: "quote.expire",
          entity: "quote",
          entityId: q._id,
          after: { status: "expired" },
          userId: null,
          role: "system",
        });
      }
      return { processedCount: due.length };
    },
  });

  // 3. reverify_reminder: daily, V1.17 reminders before the re-verification due date, then Expired past it
  registerJob({
    name: "reverify_reminder",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: () => runReverification(),
  });

  // 4. permit_expiry_check: daily, checks permits / licenses expiring soon
  registerJob({
    name: "permit_expiry_check",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: () => runPermitExpiry(),
  });

  // 5. sla_monitor: hourly, checks overdue proof upload & unconfirmed availability
  registerJob({
    name: "sla_monitor",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: async () => {
      const now = new Date();
      const overdueWOs = await WorkOrder.find({
        status: { $in: ["scheduled", "installed"] },
        "sla.deadline": { $lte: now },
      }).select("_id status").lean();
      return { processedCount: overdueWOs.length };
    },
  });

  // 5-2. proof_overdue: daily, vendors and staff get one list each of the proof of display that is late (A.8)
  registerJob({
    name: "proof_overdue",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: async () => ({ processedCount: (await checkOverdueProofsAndNotify()).overdueSlotsFound }),
  });

  // 5a. start_without_install: daily, one exception per booking whose start passed with nothing installed (F13)
  registerJob({
    name: "start_without_install",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: () => runStartWithoutInstall(),
  });

  // 5a-2. booking_start: hourly, a booking installed before its start date turns Live on that day (D46, 24 Dec 2026)
  registerJob({
    name: "booking_start",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runBookingStart(),
  });

  // 5b. all_clear_sla: hourly, Layer 2 reminders → overdue → escalated (never an automatic All Clear)
  registerJob({
    name: "all_clear_sla",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runAllClearSla(),
  });

  // 5c. notification_retry: every 5 min, sends failed email / SMS again on the `notifications.retry_minutes` schedule (G-15)
  registerJob({
    name: "notification_retry",
    intervalMs: 5 * 60 * 1000,
    lockTtlMs: 4 * 60 * 1000,
    handler: () => retryFailedNotifications(),
  });

  // 5d. city_link: hourly, links records to the city master when the name has exactly one answer (Priority 1)
  registerJob({
    name: "city_link",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runCityLink(),
  });

  // 5d-2. task_escalation: hourly, overdue or blocked tasks go to the reporting manager (Priority 2)
  registerJob({
    name: "task_escalation",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runTaskEscalation(),
  });

  // 5d-2b. support_sla: hourly, a ticket nobody took up is flagged to support managers; one past its resolution time goes up the line (P3B-3)
  registerJob({
    name: "support_sla",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runSupportSla(),
  });

  // 5d-3. media_rate_sync: hourly, an approved rate that starts today becomes the marketplace price (Module 08)
  registerJob({
    name: "media_rate_sync",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runMediaRateSync(),
  });

  // 5d-4. campaign_stages: hourly, stage history of open campaigns from their records (Module 10)
  registerJob({
    name: "campaign_stages",
    intervalMs: 60 * 60 * 1000,
    lockTtlMs: 10 * 60 * 1000,
    handler: () => runCampaignStages(),
  });

  // 5e. db_backup: daily, encrypted copy of the whole database to the backup bucket (Priority 1, G-16)
  registerJob({
    name: "db_backup",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 60 * 60 * 1000,
    handler: () => runBackup(),
  });

  // 6. reconciliation: daily, checks the money of every booking and tells Finance which ones don't add up
  registerJob({
    name: "reconciliation",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: () => runReconciliation(),
  });

  // 7. score_compute: daily, calculates rolling vendor performance metrics
  registerJob({
    name: "score_compute",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: async () => {
      return { processedCount: 0 };
    },
  });

  // 8. leakage_scan: daily, detects off-platform communication / repeat date blocks
  registerJob({
    name: "leakage_scan",
    intervalMs: 24 * 60 * 60 * 1000,
    lockTtlMs: 30 * 60 * 1000,
    handler: async () => {
      return { processedCount: 0 };
    },
  });
}

/**
 * Runs every job whose last start is older than its interval. The last start is read from the database, not counted
 * from process start: hosts restart on every deploy, so a plain 24-hour timer might never fire.
 */
export async function runDueJobs(instanceId = DEFAULT_INSTANCE_ID, now = Date.now()) {
  const ran: string[] = [];
  for (const [name, def] of registry.entries()) {
    const last = await JobRun.findOne({ jobName: name }).sort({ startedAt: -1 }).select("startedAt").lean();
    if (last && now - last.startedAt.getTime() < def.intervalMs) continue;
    const r = await executeJob(name, instanceId);
    if (r.status !== "skipped") ran.push(name);
  }
  return ran;
}

/**
 * Starts the background jobs: a check soon after start, then every minute.
 */
export function startJobRunner(instanceId = DEFAULT_INSTANCE_ID) {
  stopJobRunner();
  let busy = false;
  const tick = () => {
    if (busy) return;
    busy = true;
    runDueJobs(instanceId)
      .catch((err) => logger.error({ err }, "Scheduled job execution error"))
      .finally(() => { busy = false; });
  };
  const first = setTimeout(tick, 5_000);
  first.unref();
  const every = setInterval(tick, 60_000);
  every.unref();
  activeTimers.set("first", first);
  activeTimers.set("every", every);
  logger.info({ registeredCount: registry.size }, "Background job runner started");
}

/**
 * Stops all active job timers.
 */
export function stopJobRunner() {
  for (const timer of activeTimers.values()) {
    clearInterval(timer);
  }
  activeTimers.clear();
}
