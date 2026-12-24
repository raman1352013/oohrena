import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

  it("stops production only on a clear answer that a collection is missing", async () => {
    const start = (NODE_ENV: "production" | "staging" = "production") => assertDatabaseRights({ NODE_ENV });
    await expect(start()).resolves.toBeUndefined(); // the test database has no logins

    const conn = mongoose.connection.db!;
    const answer = vi.spyOn(conn, "command");
    const rights = (names: string[]) => names.map((collection) => ({ actions: ["update", "remove"], resource: { db: conn.databaseName, collection } }));
    const says = (authenticatedUserPrivileges: unknown) => answer.mockResolvedValue({ authInfo: { authenticatedUsers: [{ user: "app" }], authenticatedUserPrivileges } } as never);
    const { changeable } = appRole();

    says(rights(changeable));
    await expect(start()).resolves.toBeUndefined();
    says(rights(changeable.filter((c) => c !== "media_rates")));
    await expect(start()).rejects.toThrow(/may not change 1 of the app's collections \(media_rates\).*db:role/);
    await expect(start("staging")).resolves.toBeUndefined();

    // Atlas's small plans limit some commands: no answer, or one without the rights, is not a missing right.
    for (const cut of [[], undefined, [{ actions: ["find"], resource: { db: conn.databaseName, collection: "" } }]]) {
      says(cut);
      await expect(start()).resolves.toBeUndefined();
    }
    answer.mockRejectedValue(new Error("command connectionStatus is not allowed in this atlas tier"));
    await expect(start()).resolves.toBeUndefined();
    answer.mockRestore();
  });
});
