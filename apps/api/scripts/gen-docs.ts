/**
 * Writes the reference documents that must always match the code (Mandate Part 16: #4 RBAC matrix, #7 database
 * schema, #8 ER diagram, #9 unique IDs, #13 API catalogue) into docs/generated/. Never edit those files by hand: change the code
 * and run this again.
 *
 *   npm run docs:gen -w @oohrena/api
 *
 * Reads the role matrix from @oohrena/shared, the Mongoose models from src/models (no database needed) and the
 * routes from src/app.ts + src/routes/*.ts (by reading the source).
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose, { type Schema, type SchemaType } from "mongoose";
import * as shared from "@oohrena/shared";
import { CENTRAL_ROLES, CITY_BOUND_ROLES, PERMISSIONS, ROLES, ROLE_LABELS, STAFF_ROLES, VENDOR_ROLES, VENDOR_ROLE_LABELS } from "@oohrena/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.resolve(here, "..");
const repo = path.resolve(apiDir, "../..");
const outDir = path.join(repo, "docs/generated");
mkdirSync(outDir, { recursive: true });

const today = new Date().toISOString().slice(0, 10);
const header = (title: string, what: string) =>
  `# ${title}\n\nGenerated ${today} by \`apps/api/scripts/gen-docs.ts\` from ${what}. **Do not edit by hand** — change the code and run \`npm run docs:gen -w @oohrena/api\`.\n`;
const cell = (s: unknown) => String(s ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
const table = (head: string[], rows: unknown[][]) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");

/* ------------------------------------------------------------------ RBAC matrix */
function rbac() {
  const perms = PERMISSIONS as Record<string, Partial<Record<string, string>>>;
  const groups = new Map<string, string[]>();
  for (const p of Object.keys(perms)) {
    const g = p.split(".")[0]!;
    groups.set(g, [...(groups.get(g) ?? []), p]);
  }
  const short: Record<string, string> = { all: "all", own: "own", assigned: "asgn" };
  let md = header("RBAC permission matrix", "`packages/shared/src/roles.ts` (the single source the API enforces)");
  md += `\nEvery API route checks one of these permissions on the server (\`requirePermission\`), then checks the record itself (someone else's record answers 404). City-limited people (City Manager, Field Executive, and any staff given cities) also pass the deny-by-default city guard (\`middleware/city-guard.ts\`). The web app uses the same matrix only to decide what to show.\n\n`;
  md += `**Scope:** \`all\` = every record (within the person's cities when they are city-limited) · \`own\` = records the person or their organisation owns · \`asgn\` = records assigned to them · blank = refused (403).\n\n`;
  md += `## Roles\n\n${table(["Role", "Name", "Kind"], ROLES.map((r) => [`\`${r}\``, ROLE_LABELS[r], (CENTRAL_ROLES as readonly string[]).includes(r) ? "Central management" : (CITY_BOUND_ROLES as readonly string[]).includes(r) ? "Staff, always city-limited" : (STAFF_ROLES as readonly string[]).includes(r) ? "Staff" : "External"]))}\n\n`;
  md += `Vendor team roles inside one vendor account: ${VENDOR_ROLES.map((v) => `\`${v}\` (${VENDOR_ROLE_LABELS[v]})`).join(", ")}.\n\n`;
  md += `## Matrix (${Object.keys(perms).length} permissions × ${ROLES.length} roles)\n`;
  for (const [g, list] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    md += `\n### ${g}\n\n${table(["Permission", ...ROLES], list.sort().map((p) => [`\`${p}\``, ...ROLES.map((r) => (perms[p]![r] ? short[perms[p]![r]!] ?? perms[p]![r] : ""))]))}\n`;
  }
  writeFileSync(path.join(outDir, "RBAC_MATRIX.md"), md);
  return Object.keys(perms).length;
}

/* ------------------------------------------------------------------ schema + ERD */
type Field = { path: string; type: string; required: boolean; enumValues: string[]; ref: string | null };

async function schema() {
  const modelsDir = path.join(apiDir, "src/models");
  const fileOf = new Map<string, string>();
  for (const f of readdirSync(modelsDir).filter((f) => f.endsWith(".ts")).sort()) {
    const before = new Set(mongoose.modelNames());
    await import(pathToFileURL(path.join(modelsDir, f)).href);
    for (const n of mongoose.modelNames()) if (!before.has(n)) fileOf.set(n, `apps/api/src/models/${f}`);
  }
  const models = mongoose.modelNames().sort().map((n) => mongoose.model(n));
  const collOf = new Map(models.map((m) => [m.modelName, m.collection.collectionName]));

  // Which collection an "...Id" field points at: the model whose name matches the field (vendorId → Vendor).
  const byKey = new Map<string, string>();
  for (const m of models) {
    const c = m.collection.collectionName;
    byKey.set(m.modelName.toLowerCase(), c);
    byKey.set(c.toLowerCase().replace(/s$/, "").replace(/_/g, ""), c);
  }
  const ALIAS: Record<string, string> = {
    user: "User", createdby: "User", decidedby: "User", approvedby: "User", verifiedby: "User", recordedby: "User", assignedto: "User", actor: "User", owner: "User", participant: "User", trainer: "User", surveyor: "User", reviewer: "User", manager: "User", raisedby: "User",
    inventory: "Inventory", listing: "Inventory", site: "Inventory", city: "CityRollout", client: "ClientProfile", partner: "PartnerApplication", campaign: "Campaign", workorder: "WorkOrder", serviceworkorder: "ServiceWorkOrder", agreement: "VendorAgreement", template: "AgreementTemplate", topic: "TrainingTopic", employee: "Employee", department: "Department", designation: "Designation",
  };
  /** Fields that hold the record's own key, not a link to another collection. */
  const OWN_KEY = new Set(["notification_templates.templateId", "notifications.notificationId"]);
  const targetOf = (field: string): string | null => {
    const base = field.replace(/\.\$\*$/, "").split(".").pop()!.replace(/Ids?$/, "").toLowerCase();
    if (!base || base === "") return null;
    const alias = ALIAS[base];
    if (alias && collOf.has(alias)) return collOf.get(alias)!;
    return byKey.get(base) ?? null;
  };

  const fieldsOf = (s: Schema, coll: string, prefix = ""): Field[] => {
    const out: Field[] = [];
    s.eachPath((p: string, t: SchemaType) => {
      if (p === "__v") return;
      const full = prefix + p;
      const anyT = t as SchemaType & { schema?: Schema; caster?: { instance?: string }; enumValues?: string[]; options: { ref?: string; enum?: unknown } };
      const sub = anyT.schema;
      const type = sub ? `[${"Sub-document"}]` : anyT.instance === "Array" ? `[${anyT.caster?.instance ?? "Mixed"}]` : anyT.instance;
      const ev = (anyT.enumValues ?? (Array.isArray(anyT.options?.enum) ? (anyT.options.enum as string[]) : [])) as string[];
      const ref = anyT.options?.ref ? collOf.get(String(anyT.options.ref)) ?? String(anyT.options.ref) : /Ids?$/.test(p) && p !== "_id" && !OWN_KEY.has(`${coll}.${full}`) ? targetOf(p) : null;
      out.push({ path: full, type, required: !!t.isRequired, enumValues: ev.filter((x) => x !== null && x !== undefined).map(String), ref });
      if (sub) out.push(...fieldsOf(sub, coll, `${full}[].`));
    });
    return out;
  };

  let md = header("Database schema and ER diagram", "the Mongoose models in `apps/api/src/models`");
  md += `\nOne MongoDB database for every city (city is a field / link, never a separate database — acceptance 16). Records point at each other **by ID** (\`vendorId\`, \`inventoryId\`, …), never by embedding another module's document. IDs are server-generated (\`nextId(PREFIX)\`, see \`docs/IDS_AND_STATUSES.md\`) and never change.\n\n`;
  md += `${models.length} collections.\n\n## Index\n\n${table(["Collection", "Model", "Source"], models.map((m) => [`[\`${m.collection.collectionName}\`](#${m.collection.collectionName.replace(/_/g, "-")})`, m.modelName, fileOf.get(m.modelName) ?? ""]))}\n`;

  const edges = new Set<string>();
  const sections: string[] = [];
  for (const m of models) {
    const c = m.collection.collectionName;
    const fields = fieldsOf(m.schema as unknown as Schema, c);
    for (const f of fields) if (f.ref && f.ref !== c) edges.add(`${f.ref}|${c}|${f.path}`);
    const idx = m.schema.indexes().map(([k, o]) => `${Object.entries(k).map(([a, b]) => `${a}${b === 1 ? "" : `:${b}`}`).join("+")}${(o as { unique?: boolean }).unique ? " (unique)" : ""}`);
    sections.push(`### ${c}\n\nModel \`${m.modelName}\` · ${fileOf.get(m.modelName) ?? ""}${idx.length ? ` · indexes: ${idx.map((i) => `\`${i}\``).join(", ")}` : ""}\n\n${table(
      ["Field", "Type", "Required", "Allowed values", "Points to"],
      fields.map((f) => [`\`${f.path}\``, f.type, f.required ? "yes" : "", f.enumValues.length ? f.enumValues.slice(0, 12).join(", ") + (f.enumValues.length > 12 ? ", …" : "") : "", f.ref ? `\`${f.ref}\`` : ""]),
    )}\n`);
  }

  const ent = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_");
  const rel = [...edges].map((e) => e.split("|")).sort();
  md += `\n## ER diagram\n\nEach line is one ID field: the record on the right holds the ID of the record on the left (one to many). Rendered by GitHub as a Mermaid diagram.\n\n\`\`\`mermaid\nerDiagram\n${rel.map(([a, b, f]) => `  ${ent(a!)} ||--o{ ${ent(b!)} : "${f}"`).join("\n")}\n\`\`\`\n`;
  md += `\n## Collections\n\n${sections.join("\n")}`;
  writeFileSync(path.join(outDir, "SCHEMA_AND_ERD.md"), md);
  return { collections: models.length, relations: rel.length };
}

/* ------------------------------------------------------------------ API catalogue */
type Route = { method: string; path: string; guard: string; source: string };

function api() {
  const routesDir = path.join(apiDir, "src/routes");
  const appSrc = readFileSync(path.join(apiDir, "src/app.ts"), "utf8").replace(/\r\n/g, "\n");
  // factory name → where it is defined
  type Seg = { file: string; name: string; start: number; text: string; lineOffset: number };
  const segs = new Map<string, Seg>();
  for (const f of readdirSync(routesDir).filter((f) => f.endsWith(".ts"))) {
    const src = readFileSync(path.join(routesDir, f), "utf8").replace(/\r\n/g, "\n");
    const starts = [...src.matchAll(/export function (\w+)\s*\(/g)].map((m) => ({ name: m[1]!, at: m.index! }));
    starts.forEach((s, i) => {
      const end = i + 1 < starts.length ? starts[i + 1]!.at : src.length;
      segs.set(s.name, { file: `apps/api/src/routes/${f}`, name: s.name, start: s.at, text: src.slice(s.at, end), lineOffset: src.slice(0, s.at).split("\n").length - 1 });
    });
  }

  const guardText = (s: string) => {
    const g: string[] = [];
    for (const m of s.matchAll(/requirePermission\(\s*"([^"]+)"/g)) g.push(m[1]!);
    for (const m of s.matchAll(/requireReadOrWrite\(\s*"([^"]+)"\s*,\s*"([^"]+)"/g)) g.push(`read ${m[1]} / write ${m[2]}`);
    for (const m of s.matchAll(/requireVendorRole\(([^)]*)\)/g)) g.push(`vendor team: ${m[1]!.replace(/"/g, "").replace(/\s+/g, " ")}`);
    for (const m of s.matchAll(/requireRole\(([^)]*)\)/g)) g.push(`role: ${m[1]!.replace(/"/g, "")}`);
    for (const m of s.matchAll(/\bvendorRole\(([^)]*)\)/g)) g.push(`vendor team: ${m[1]!.replace(/"/g, "").replace(/\s+/g, " ")}`);
    if (/\brequireAuthed\b/.test(s)) g.push("signed in; permission checked in the handler");
    if (/requireRecentAuth\(/.test(s)) g.push("password again (recent sign-in)");
    if (/requireAuth\b/.test(s)) g.push("signed in");
    return g;
  };

  const routes: Route[] = [];
  const seen = new Set<string>();
  const walk = (factory: string, mount: string, inherited: string[]) => {
    const seg = segs.get(factory);
    if (!seg || seen.has(`${factory}@${mount}`)) return;
    seen.add(`${factory}@${mount}`);
    const lines = seg.text.split("\n");
    const guards: { prefixes: string[] | null; g: string[] }[] = [];
    lines.forEach((l, i) => {
      const lineNo = seg.lineOffset + i + 1;
      const use = l.match(/\b\w+\.use\(\s*(?:(\[[^\]]*\]|"[^"]*")\s*,\s*)?(.*)$/);
      if (use && !/\.(get|post|put|patch|delete)\(/.test(l)) {
        const prefixes = use[1] ? [...use[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]!) : null;
        const sub = use[2]!.match(/^(\w+Routes)\(/);
        if (sub && prefixes) {
          for (const p of prefixes) walk(sub[1]!, (mount + p).replace(/\/+$/, "") || "/", [...inherited, ...guards.filter((x) => !x.prefixes).flatMap((x) => x.g)]);
        } else {
          const g = guardText(use[2]!);
          if (g.length) guards.push({ prefixes, g });
        }
      }
      const r = l.match(/\b\w+\.(get|post|put|patch|delete)\(\s*"([^"]+)"/);
      if (!r) return;
      const p = r[2]!;
      const own = guardText(lines.slice(i, i + 3).join(" ").split(/async\s*\(/)[0]!);
      const router = guards.filter((x) => !x.prefixes || x.prefixes.some((pre) => p === pre || p.startsWith(pre.endsWith("/") ? pre : `${pre}/`) || pre === "/")).flatMap((x) => x.g);
      const all = [...new Set([...inherited, ...router, ...own])];
      routes.push({ method: r[1]!.toUpperCase(), path: `/api/v1${(mount === "/" ? "" : mount) + (p === "/" ? "" : p)}` || "/api/v1", guard: all.join("; ") || "public", source: `${seg.file}:${lineNo}` });
    });
  };
  for (const m of appSrc.matchAll(/v1\.use\(\s*"([^"]+)"\s*,\s*(\w+Routes)\(/g)) walk(m[2]!, m[1]!.replace(/\/+$/, "") || "/", []);

  routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  const publicOnes = routes.filter((r) => r.guard === "public");
  const areaOf = (p: string) => p.replace(/^\/api\/v1\//, "").split("/").slice(0, p.includes("/admin/") || p.includes("/vendors/me/") ? 2 : 1).join("/");
  const areas = new Map<string, Route[]>();
  for (const r of routes) areas.set(areaOf(r.path), [...(areas.get(areaOf(r.path)) ?? []), r]);

  let md = header("API catalogue", "`apps/api/src/app.ts` and `apps/api/src/routes/*.ts`");
  md += `\n${routes.length} endpoints under \`/api/v1\`. Every request goes through: request ID → security headers → CORS (configured origins only) → JSON body limit 100 KB → rate limit (per IP; stricter on sign-in) → session → privileged-IP rule → CSRF guard for cookie writes → city guard. Errors come back as \`{ "error": { "code", "message", "requestId", "details"? } }\`: 400 \`VALIDATION_ERROR\` (with the fields), 401, 403 \`FORBIDDEN\`, 404 (also for someone else's record), 409 \`CONFLICT\` / \`INVALID_TRANSITION\`, 413, 429, 500.\n\n`;
  md += `**Guard** is what the server checks before the handler: a permission from [RBAC_MATRIX.md](RBAC_MATRIX.md), a vendor-team role, or "password again" for sensitive actions. Inside the handler every route also checks the record itself. "public" routes need no sign-in (${publicOnes.length}: sign-up / sign-in, public marketplace, public vendor profile, health, signed file links).\n\nClients send the session cookie (web app) or \`Authorization: Bearer <token>\` with \`x-auth-mode: token\`. Money-moving POSTs accept an \`Idempotency-Key\` header.\n`;
  md += `\n## Areas\n\n${table(["Area", "Endpoints"], [...areas.entries()].map(([a, l]) => [`[${a}](#${a.replace(/[^a-z0-9-]/gi, "-").toLowerCase()})`, l.length]))}\n`;
  for (const [a, l] of areas) md += `\n### ${a}\n\n${table(["Method", "Path", "Guard", "Source"], l.map((r) => [r.method, `\`${r.path}\``, r.guard, r.source]))}\n`;
  writeFileSync(path.join(outDir, "API_CATALOGUE.md"), md);
  return { endpoints: routes.length, public: publicOnes.length };
}

/* ------------------------------------------------------------------ ID registry */
function ids() {
  const src = readFileSync(path.join(repo, "packages/shared/src/ids.ts"), "utf8").replace(/\r\n/g, "\n");
  const rows: { prefix: string; yearly: boolean; pad: number; note: string }[] = [];
  for (const m of src.matchAll(/^\s+([A-Z]{2,4}):\s*\{\s*yearly:\s*(true|false),\s*pad:\s*(\d+)\s*\},?\s*(?:\/\/\s*(.*))?$/gm)) {
    rows.push({ prefix: m[1]!, yearly: m[2] === "true", pad: Number(m[3]), note: (m[4] ?? "").trim() });
  }
  const used = new Map<string, Set<string>>();
  const scan = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) scan(full);
      else if (e.name.endsWith(".ts")) {
        const t = readFileSync(full, "utf8");
        for (const m of t.matchAll(/nextId\(\s*"([A-Z]{2,4})"/g)) used.set(m[1]!, (used.get(m[1]!) ?? new Set()).add(path.relative(repo, full).replace(/\\/g, "/")));
      }
    }
  };
  scan(path.join(apiDir, "src"));
  // Where ids.ts carries only an example in its comment.
  const NAME: Record<string, string> = { USR: "user account (client, vendor, staff, partner)", VND: "vendor organisation", LD: "client inquiry (lead)", BK: "booking", WO: "vendor work order", CMP: "campaign (from the inquiry on)", PAY: "payment (client receipt, refund or vendor payout)" };
  const example = (r: (typeof rows)[number]) => `${r.prefix}-${r.yearly ? "2026-" : ""}${"1".padStart(r.pad, "0")}`;
  let md = header("ID registry", "`packages/shared/src/ids.ts` (formats) and the `nextId()` calls in `apps/api/src`");
  md += `\nEvery business record gets a human-readable ID from the server (\`nextId(PREFIX)\` → an atomic counter per prefix and year). IDs are never typed by a user, never edited and never reused; gaps can appear when a transaction is rolled back. Listings use \`INV-<category code>-000001\` (e.g. \`INV-HRD-000001\`) from their own counter; quote versions add \`-V<n>\`. One sequence serves every city, so IDs stay unique across cities (UAT-ID-03).\n\n`;
  md += table(["Prefix", "Format", "Example", "What it identifies", "Created in"], rows.map((r) => [`\`${r.prefix}\``, r.yearly ? `${r.prefix}-YYYY-${"0".repeat(r.pad)}` : `${r.prefix}-${"0".repeat(r.pad)}`, `\`${example(r)}\``, r.note.replace(/^[A-Z]{2,4}-[\d-]+\s*/, "").replace(/^\((.*)\)$/, "$1") || NAME[r.prefix] || "—", [...(used.get(r.prefix) ?? [])].sort().join(", ") || "—"]));
  md += "\n";
  writeFileSync(path.join(outDir, "ID_REGISTRY.md"), md);
  return rows.length;
}

/* ------------------------------------------------------------------ authority matrix */
function authority() {
  const perms = PERMISSIONS as Record<string, Partial<Record<string, string>>>;
  const cols = ["founder", "director", "admin", "city_manager"] as const;
  const decides = /(approve|decide|verify|manage|assign|override|close|activate|accept|negotiate|issue|exit|suspend)/;
  const rows = Object.keys(perms).sort().filter((p) => cols.some((c) => perms[p]![c]));
  let md = header("Founder / Director / Admin authority matrix", "`packages/shared/src/roles.ts`");
  md += `\nWhat the management roles may see and decide, as the server enforces it (Mandate Part 3). Rows marked **decides** are actions that change a record's state (approve, decide, verify, manage, assign, override, …). Full matrix for every role: [RBAC_MATRIX.md](RBAC_MATRIX.md).\n\n`;
  md += `Rules on top of the matrix (enforced in code, tested): nobody decides their own record (listing, ownership, survey, KYC they uploaded, proof, All Clear, monitoring report, task, payment); second-person approval for media rates, agreement text, city gating, staff role changes / suspension / reinstatement, payments, wallet adjustments over the limit; every override needs a reason and is audited; a City Manager acts only inside their cities.\n\n`;
  md += table(["Permission", "Kind", ...cols], rows.map((p) => [`\`${p}\``, decides.test(p) ? "decides" : "reads", ...cols.map((c) => perms[p]![c] ?? "")]));
  md += "\n";
  writeFileSync(path.join(outDir, "AUTHORITY_MATRIX.md"), md);
  return rows.length;
}

/* ------------------------------------------------------------------ workflows (status transitions) */
function workflows() {
  const maps = Object.entries(shared as Record<string, unknown>).filter(([k, v]) => /TRANSITIONS$/.test(k) && v && typeof v === "object") as [string, Record<string, readonly string[]>][];
  const id = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_");
  let md = header("Workflows — status transitions", "the `*_TRANSITIONS` tables in `packages/shared/src`");
  md += `\nEvery status change goes through one of these tables on the server; any other jump answers **409 INVALID_TRANSITION**. Each change is audited with the person, the time and (for reject / cancel / override) the reason. Rendered by GitHub as Mermaid state diagrams.\n`;
  for (const [name, map] of maps.sort(([a], [b]) => a.localeCompare(b))) {
    const edges = Object.entries(map).flatMap(([from, tos]) => (tos ?? []).map((to) => `  ${id(from)} --> ${id(to)}`));
    const rowsOf = Object.entries(map).map(([f, t]) => ["`" + f + "`", (t ?? []).map((x) => "`" + x + "`").join(", ") || "— (final)"]);
    md += `\n## ${name.replace(/_TRANSITIONS$/, "").replace(/_/g, " ").toLowerCase()} (\`${name}\`)\n\n${table(["From", "Can move to"], rowsOf)}\n\n\`\`\`mermaid\nstateDiagram-v2\n${edges.join("\n")}\n\`\`\`\n`;
  }
  writeFileSync(path.join(outDir, "WORKFLOWS.md"), md);
  return maps.length;
}

const p = rbac();
const s = await schema();
const a = api();
const i = ids();
const au = authority();
const wf = workflows();
console.log(`docs/generated: authority ${au} rows · ${wf} workflows · RBAC ${p} permissions · ${s.collections} collections, ${s.relations} relations · ${a.endpoints} endpoints (${a.public} public) · ${i} ID prefixes`);
process.exit(0);
