import mongoose from "mongoose";
import type { Config } from "../config.js";
import { missingRights } from "../lib/db-role.js";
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
 */
export async function assertDatabaseRights(cfg: Pick<Config, "NODE_ENV">) {
  if (cfg.NODE_ENV !== "production") return;
  const db = mongoose.connection.db!;
  const { authInfo } = await db.command({ connectionStatus: 1, showPrivileges: true });
  if (!authInfo.authenticatedUsers.length) return; // a database without logins (a rehearsal on your own replica set)
  const missing = missingRights(authInfo.authenticatedUserPrivileges, db.databaseName);
  if (missing.length) throw new Error(`The database user may not change ${missing.length} of the app's collections (${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}). Update its role: npm run -s db:role -w @oohrena/api -- --update`);
}
