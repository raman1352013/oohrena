import type { Config } from "../config.js";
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
