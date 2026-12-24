import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import "../src/app.js"; // registers every model
import { appRole, missingRights } from "../src/lib/db-role.js";
import { assertDatabaseRights } from "../src/services/startup-checks.js";
import { startTestDb, stopTestDb } from "./helpers.js";

/** The role itself is used for real in scripts/launch-rehearsal.mjs (CI): the whole campaign runs as this database user. */
describe("the API's database role", () => {
  beforeAll(startTestDb);
  afterAll(stopTestDb);

  const db = "oohrena";
  const each = (names: string[], actions = ["update", "remove"]) => names.map((collection) => ({ actions, resource: { db, collection } }));

  it("may change every collection the code has, except the audit log", () => {
    const role = appRole();
    const all = Object.values(mongoose.models).map((m) => m.collection.name);
    expect(all.length).toBeGreaterThan(75);
    expect(all).toContain("audit_logs");
    expect(all.filter((c) => !role.changeable.includes(c))).toEqual(["audit_logs"]);
    expect(role.changeable).toEqual(expect.arrayContaining(["uploads.files", "uploads.chunks"]));
    expect([...role.everywhere, ...role.changing].filter((a) => /drop(Collection|Database)|rename|collMod/.test(a))).toEqual([]);
  });

  it("a role from an earlier release is recognised by the collections it lacks", () => {
    const { changeable } = appRole();
    expect(missingRights(each(changeable), db)).toEqual([]);
    expect(missingRights(each(changeable.filter((c) => c !== "media_rates")), db)).toEqual(["media_rates"]);
    expect(missingRights([...each(changeable, ["update"]), ...each(changeable.filter((c) => c !== "tasks"), ["remove"])], db)).toEqual(["tasks"]); // both rights are needed
    // Rights on another database don't count; Atlas's own broad roles do.
    expect(missingRights([{ actions: ["update", "remove"], resource: { db: "test", collection: "" } }], db).length).toBeGreaterThan(75);
    for (const resource of [{ db, collection: "" }, { db: "", collection: "" }, { anyResource: true }]) expect(missingRights([{ actions: ["update", "remove"], resource }], db)).toEqual([]);
  });

  it("a database without logins passes; only production is checked", async () => {
    await expect(assertDatabaseRights({ NODE_ENV: "production" })).resolves.toBeUndefined();
    await expect(assertDatabaseRights({ NODE_ENV: "staging" })).resolves.toBeUndefined();
  });
});
