// Reads the route list of a Vercel build (NITRO_PRESET=vercel, API_PROXY_ORIGIN set) and checks what Vercel does with it:
// - /api goes from Vercel's edge straight to the API. Through our function an upload over 4.5 MB is refused (413) and every call
//   takes the way over the USA; the live site did that until 25 Dec 2026.
// - pages carry the security headers.
// Usage: NITRO_PRESET=vercel API_PROXY_ORIGIN=https://… npm run build && npm run check:vercel
import { readFileSync } from "node:fs";

const file = new URL("../.vercel/output/config.json", import.meta.url);
const { routes } = JSON.parse(readFileSync(file, "utf8"));
const beforeFiles = routes.slice(
  0,
  routes.findIndex((r) => r.handle),
);
/** The rules Vercel applies to a path before it looks for files: up to the first match that doesn't say `continue`. */
const applied = (path) => {
  const out = [];
  for (const r of beforeFiles) {
    if (!new RegExp(`^${r.src}$`).test(path)) continue;
    out.push(r);
    if (!r.continue) break;
  }
  return out;
};

const problems = [];
const api = applied("/api/v1/system/health").at(-1);
if (!/^https?:\/\/[^/]+\/api\/\$1$/.test(api?.dest ?? ""))
  problems.push(`/api doesn't go straight to the API; Vercel stops at ${JSON.stringify(api)}`);
const headers = Object.assign({}, ...applied("/login").map((r) => r.headers ?? {}));
for (const name of ["Content-Security-Policy", "X-Frame-Options", "Strict-Transport-Security"])
  if (!headers[name]) problems.push(`pages lack the ${name} header`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`/api → ${api.dest}; pages carry ${Object.keys(headers).length} security headers`);
