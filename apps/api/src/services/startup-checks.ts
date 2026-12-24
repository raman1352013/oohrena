import mongoose from "mongoose";
import type { Config } from "../config.js";
import { missingRights } from "../lib/db-role.js";
import { logger } from "../lib/logger.js";
import { User } from "../models/foundation.js";

/**
 * Production must not run on the testing database: its seeded accounts include Admins, all with one shared password, and
 * real clients would land among test records (D40, D42). The API refuses to start and says why.
 */
export async function assertNoTestAccounts(cfg: Pick<Config, "NODE_ENV">) {
  if (cfg.NODE_ENV !== "production") return;
  const n = await User.countDocuments({ createdBy: "seed", status: { $ne: "suspended" } });
  if (n) throw new Error(`This database has ${n} working test accounts, so it is a testing database. Point MONGODB_URI at the production database, or suspend those accounts first.`);
}

/**
 * The database user's role has to know every collection. One made for an earlier release lacks the newer ones, and the API
 * would start, then fail screen by screen. It refuses instead, and the host keeps the previous version running.
 * Only a clear answer stops it: the small Atlas plans limit some commands, and that must not keep a good server down.
 */
export async function assertDatabaseRights(cfg: Pick<Config, "NODE_ENV">) {
  if (cfg.NODE_ENV !== "production") return;
  const db = mongoose.connection.db!;
  let info: { authenticatedUsers?: unknown[]; authenticatedUserPrivileges?: Parameters<typeof missingRights>[0] };
  try {
    info = (await db.command({ connectionStatus: 1, showPrivileges: true })).authInfo ?? {};
  } catch (err) {
    logger.warn({ err }, "the database user's rights can't be read here, so they are not checked");
    return;
  }
  if (!info.authenticatedUsers?.length) return; // a database without logins (a rehearsal on your own replica set)
  const missing = missingRights(info.authenticatedUserPrivileges ?? [], db.databaseName);
  if (!missing.length) return;
  // Not one right in the list: the list is cut short, not the role. Without any, making the indexes would have failed before.
  if (missing.length === missingRights([], db.databaseName).length) {
    logger.warn("the database doesn't list its user's rights, so they are not checked");
    return;
  }
  throw new Error(`The database user may not change ${missing.length} of the app's collections (${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}). Update its role: npm run -s db:role -w @oohrena/api -- --update`);
}
