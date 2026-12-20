import { expireHolds } from "../src/services/availability.js";
/**
 * Local development without MongoDB/Atlas: starts an in-memory replica set, seeds the
 * test accounts (password = SEED_PASSWORD from .env), runs the API and loads the demo chain
 * (demo-flow.ts) through it. Set DEMO_DATA=0 for an empty database.
 * All data is lost when this process stops. Never use for staging/production.
 */
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { password as passwordPolicy } from "@oohrena/shared";
import { loadConfig } from "../src/config.js";
import { connectDb } from "../src/db.js";
import { createApp } from "../src/app.js";
import { seedTestAccounts, seedTestEmployees } from "../src/seed-accounts.js";
import { runDemoFlow } from "./demo-flow.js";

process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(new URL("../../../node_modules/.cache/mongodb-memory-server", import.meta.url));

const pw = passwordPolicy.safeParse(process.env.SEED_PASSWORD ?? "");
if (!pw.success) throw new Error("Set SEED_PASSWORD in apps/api/.env (10+ chars, upper, lower, digit, symbol)");

const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const cfg = loadConfig({ NODE_ENV: "development", MONGODB_URI: rs.getUri("oohrena_dev") });
await connectDb(cfg.MONGODB_URI);
await seedTestAccounts(cfg, pw.data);
await seedTestEmployees(cfg);

// Holds stop counting at expiresAt anyway; this sweep marks them Expired for status displays and the audit log.
setInterval(() => void expireHolds().catch((e) => console.error("hold expiry sweep failed", e)), 60_000).unref();

const server = createApp(cfg).listen(cfg.PORT, () => {
  console.log(`OOHRENA API (in-memory MongoDB, data resets on restart) listening on :${cfg.PORT}`);
  // The database is empty on every start, so fill the demo chain through the real API (DEMO_DATA=0 skips it).
  if (process.env.DEMO_DATA === "0") return;
  runDemoFlow(`http://localhost:${cfg.PORT}`, pw.data)
    .then(() => console.log("Demo data loaded."))
    .catch((e) => {
      const code = (e as { cause?: { code?: string } }).cause?.code;
      console.error("Demo data failed to load:", e instanceof Error ? `${e.message}${code ? ` (${code})` : ""}` : e);
    });
});
const stop = async () => {
  server.close();
  await rs.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
