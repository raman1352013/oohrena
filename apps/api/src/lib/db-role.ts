import mongoose from "mongoose";
import { UPLOADS_BUCKET } from "./storage.js";

/** Nobody may change or delete these records, not even through the API's own database login. */
const APPEND_ONLY = ["audit_logs"];

/**
 * What the API's database user may do in production: read everything, add records and indexes everywhere, and change or
 * delete records in every collection except the append-only ones. It can't drop a collection or the database. MongoDB knows
 * no "all but this one", so the collections are named one by one, straight from the models: the list that was kept by hand
 * had 44 of 81, and the API could not start with it (24 Dec 2026).
 */
export function appRole() {
  const models = Object.values(mongoose.models).map((m) => m.collection.name);
  const files = ["files", "chunks"].map((x) => `${UPLOADS_BUCKET}.${x}`);
  return {
    name: "oohrenaApp",
    inherits: "read",
    everywhere: ["insert", "createCollection", "createIndex", "dropIndex"],
    changing: ["update", "remove"],
    changeable: [...new Set([...models, ...files])].filter((c) => !APPEND_ONLY.includes(c)).sort(),
  };
}

type Privilege = { actions: string[]; resource: { db?: string; collection?: string; anyResource?: boolean } };

/** The model collections a database user with these privileges can't change; empty = its role is complete. */
export function missingRights(privileges: Privilege[], db: string): string[] {
  const covers = (r: Privilege["resource"], c: string) =>
    !!r.anyResource || ((r.db === "" || r.db === db) && (r.collection === "" || r.collection === c));
  const role = appRole();
  return role.changeable
    .filter((c) => !c.startsWith(`${UPLOADS_BUCKET}.`)) // only written when no file bucket is set
    .filter((c) => !role.changing.every((action) => privileges.some((p) => p.actions.includes(action) && covers(p.resource, c))));
}
