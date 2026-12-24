/**
 * Prints the command that gives the API's database user its role: everything the app needs, and no way to change or delete
 * the audit log. The collections come from the models, so the command is always complete. Steps: docs/PRODUCTION_SETUP.md §4.
 *
 *   npm run -s db:role -w @oohrena/api                  Atlas CLI command for a new role
 *   npm run -s db:role -w @oohrena/api -- --update      the same for a role that exists (after a release with a new collection)
 *   npm run -s db:role -w @oohrena/api -- --mongosh     for a MongoDB you run yourself: paste into mongosh as its admin
 *   npm run -s db:role -w @oohrena/api -- --json        the createRole command as JSON (launch-rehearsal.mjs)
 *   --db NAME                                           another database name (default "oohrena")
 *
 * It only prints; it never connects to a database.
 */
import { parseArgs } from "node:util";
import "../src/app.js"; // registers every model
import { appRole } from "../src/lib/db-role.js";

const { values } = parseArgs({ options: { db: { type: "string", default: "oohrena" }, update: { type: "boolean" }, mongosh: { type: "boolean" }, json: { type: "boolean" } } });
const db = values.db;
const role = appRole();

// Atlas keeps its own roles in "admin"; the same here, so the rehearsal and a self-run MongoDB match it.
const command = {
  createRole: role.name,
  privileges: [
    { resource: { db, collection: "" }, actions: role.everywhere },
    ...role.changeable.map((collection) => ({ resource: { db, collection }, actions: role.changing })),
  ],
  roles: [{ role: role.inherits, db }],
};

if (values.json) console.log(JSON.stringify(command));
else if (values.mongosh) console.log(`db.getSiblingDB("admin").runCommand(${JSON.stringify(command, null, 1)})`);
else {
  // createIndex → CREATE_INDEX, as Atlas spells them.
  const atlas = (action: string) => action.replace(/[A-Z]/g, "_$&").toUpperCase();
  const rights = [...role.everywhere.map((a) => `${atlas(a)}@${db}`), ...role.changeable.flatMap((c) => role.changing.map((a) => `${atlas(a)}@${db}.${c}`))];
  console.log(`atlas customDbRoles ${values.update ? "update" : "create"} ${role.name} --inheritedRole ${role.inherits}@${db} --privilege "${rights.join(",")}"`);
}
process.exit(0);
