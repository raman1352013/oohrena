import { registerDefaultJobs, startJobRunner } from "./services/job-runner.js";
import { initSettings } from "./services/settings.js";
import { loadConfig } from "./config.js";
import { connectDb } from "./db.js";
import { createApp } from "./app.js";
import { SystemEvent } from "./models/foundation.js";
import { logger } from "./lib/logger.js";
import { backupBucket, configureBackup } from "./services/backup.js";
import { configureNotifications, ensureDefaultTemplates } from "./services/notifications.js";
import { assertDatabaseRights, assertNoTestAccounts } from "./services/startup-checks.js";

const cfg = loadConfig();
configureNotifications(cfg);
configureBackup(cfg);
if (!backupBucket(cfg) && cfg.NODE_ENV !== "development") logger.warn("No backup bucket is set (BACKUP_S3_BUCKET or S3_BUCKET): the daily database backup can't run");
if (cfg.NODE_ENV !== "development" && cfg.fileStorage === "disk") logger.warn("Uploads go to the local disk, which is lost on redeploy on most hosts: set S3_BUCKET or FILE_STORAGE=mongo");
else logger.info(`Uploads are stored in: ${cfg.fileStorage}`);
if (!cfg.SMTP_URL) logger.warn("SMTP_URL is not set: password reset, invite and verification emails are NOT delivered");
await connectDb(cfg.MONGODB_URI);
await assertNoTestAccounts(cfg);
await assertDatabaseRights(cfg);
await initSettings();
await ensureDefaultTemplates();
await SystemEvent.create({ type: "deploy", detail: { event: "api_start", env: cfg.NODE_ENV, version: process.env.npm_package_version ?? null } });

// Start distributed background job runner (hold release, reverify reminders, permit checks, etc.)
registerDefaultJobs();
startJobRunner();

const app = createApp(cfg);
app.listen(cfg.PORT, () => logger.info(`OOHRENA API listening on :${cfg.PORT} (${cfg.NODE_ENV})`));
