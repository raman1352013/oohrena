# OOHRENA MVP — security review (P4-3)

Reviewed 22 Dec 2026 by the development team on `main` (from `372f93d`), plus header checks on the live testing site. Scope: API (`apps/api`), web app (`apps/web`), shared contracts, CI, and the deployed headers. Method: code review against a checklist (secrets, transport, sessions, authentication, authorization, input handling, uploads and files, audit, logging, exports, errors, dependencies), automated tests for each fix, and the existing test suite as regression. This is an internal review, not an external penetration test (see §5).

## 1. Summary

| # | Finding | Severity | Status |
|---|---|---|---|
| F1 | CSV exports did not neutralise formula-like text (`=`, `+`, `-`, `@`, tab, CR) — a typed client or vendor name could run as a formula when an export is opened in a spreadsheet | Medium | **Fixed** — `csvSafe` in `lib/csv.ts`, used by every CSV export of the server; the "Export CSV" of the tables follows since 26 Dec 2026 (F12); test `security-review.test.ts` |
| F2 | Web Content-Security-Policy allowed `'unsafe-eval'` for scripts | Medium | **Fixed** — removed; the production bundle uses no `eval` / `new Function` / WebAssembly (checked). Re-check on the live site after deploy |
| F3 | Two-factor login for Admin / Finance is available but not enforced by default (`REQUIRE_2FA_PRIVILEGED=false`) | Medium | **Hosting / owner** — enrol every privileged user, then set `REQUIRE_2FA_PRIVILEGED=true` on production (runbook §1.5) |
| F4 | `?partnerId=` on the growth-partner routes reached the database query unvalidated for staff (a list or odd characters) | Low | **Fixed** — one plain ID or 400; test `security-review.test.ts` |
| F5 | Log redaction covered only top-level keys (`password`, `pan`, …) | Low | **Fixed** — the same keys one level down are removed too |
| F6 | Web CSP keeps `'unsafe-inline'` for scripts (needed by the server-rendered page's inline hydration scripts) | Low | **Accepted for the MVP** — React escapes all output, there is no `dangerouslySetInnerHTML` in app code, names refuse `<` and `>`. Later: per-request nonces |
| F7 | Access below city level, an "ordinary Admin" role, and editing role permissions on screen are not built | Info | **Owner decisions** D33, D35, D34 |
| F8 | Rate limits are kept in memory per server | Info | Set `REDIS_URL` before running 2+ API servers |
| F9 | The old site at `oohrena.vercel.app` is a separate, unmaintained project making claims the MVP rules forbid | Info | **Hosting** — retire or redirect it |
| F10 | Every team member a vendor invited got the same password, and it stood in the source code, which anybody can read while the repository is public. Three accounts on the testing site had it; none had ever signed in | **High** | **Fixed 26 Dec 2026** — the member chooses a password from an emailed link, the old one opens no account any more; test `vendor-rbac.test.ts` |
| F11 | Refusals for a role were not in the audit log (only refusals for another city) | Low | **Fixed 26 Dec 2026** — `access.denied` with person and address; test `foundation.test.ts` |
| F12 | "Export CSV" of a table was made in the browser: not logged, formula-like text not neutralised | Medium | **Fixed 26 Dec 2026** — written to the export log and the audit log before the file is saved, formula-safe; tests `reports-notifications.test.ts`, `data-table.test.tsx` |
| F13 | The check of the audit chain reported two entries of the same moment as tampering | Low | **Fixed 26 Dec 2026**; test `audit-chain.test.ts` |
| F14 | The code repository on GitHub is public | Info | **Owner** — set it to private before the production starts; no secret is in it or in its history |

F1–F9: the review of 22 Dec 2026; no critical or high-severity issue was found in it. F10–F14: the practice round of 26 Dec 2026, which found one high-severity issue (F10). All code findings are fixed. No secret, key or credential of a real service is tracked in the repository.

## 2. What was checked and found in order

| Area | What is in place | Evidence |
|---|---|---|
| Secrets | Only `apps/api/.env.example` is tracked; no keys or tokens in code; production refuses to start without `DATA_ENCRYPTION_KEY`, and without `SMTP_URL` / `BCRYPT_COST ≥ 12` | `git ls-files`, `config.ts` |
| Transport | HTTPS only; HTTP redirects (API 301, web 308); HSTS 1 year with preload; CSP, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy | live headers on `oohrena-api.onrender.com` and `oohrena-kappa.vercel.app`, 22 Dec |
| Cookies and CORS | Session cookie `HttpOnly`, `Secure` in staging / production, `SameSite=Lax`; CORS only for configured origins; CSRF guard refuses cookie writes from foreign or missing origins; the web app keeps no token in browser storage | `session.ts`, `app.ts`; test foundation "blocks cookie-authenticated writes from foreign or missing origins (CSRF)" |
| Passwords and login | bcrypt cost 12; at least 10 characters with upper, lower, digit and symbol; lockout after 5 failures for 15 minutes; login limited to 10 a minute per IP | `config.ts`, `schemas/auth.ts`; tests foundation, auth-hardening |
| Accounts made for somebody else (staff, vendor by the sales team, vendor team member) | No password is made up or shown; the person sets it from an emailed link that works once, for 7 days, and accepts the policies there. Until 26 Dec 2026 vendor team members got one shared password (U7); it opens no account any more | `services/staff.ts`, `routes/vendors.ts`, `services/session.ts`; tests security-auth, crm, vendor-rbac |
| Sessions | Random token, only its hash stored, 12-hour expiry; logout, role change, password change and reset revoke sessions; sensitive actions need the password again | `session.ts`; tests foundation, security-auth |
| Two-factor | TOTP with recovery codes; a login challenge is burnt after 5 wrong codes; setup can't be silently replaced | auth-hardening, security-auth |
| Password reset and invites | Token hashed, 1 hour (invites 7 days), single use; same answer whether the email exists or not; links never written to logs outside development and never stored with the notification | `auth.ts`, `notifications.ts`, `staff.ts` |
| Authorization | Every route has a permission check (route-by-route scan; path-level guards where routers group them); someone else's record answers 404; city-limited people go through one deny-by-default guard, and refusals are logged | role-matrix, staff-roles, city-scope; E2E 41 refusal checks |
| Input | zod on every body and query that is used; Express 5's simple query parser (no nested objects, so no `$ne`-style operator injection); Mongoose `strictQuery`; every regular expression built from user text is escaped; names refuse `<` and `>` | `validate.ts`, `db.ts`, search services |
| Uploads and files | In memory with size and count limits; the real type is read from the bytes, not the name; storage paths are built by the server; KYC and payment files encrypted at rest (AES-256-GCM); private files only through permission checks or HMAC-signed, expiring links compared in constant time | `upload.ts`, `storage.ts`, `signed-url.ts`; tests vendor-inventory, file-storage |
| Audit | Every status change, approval, override and money action is audited with user, time and reason, and so is every refusal for a role or another city; hash chain; app-level immutability; the database role can only insert and read `audit_logs` | audit-chain; `scripts/db-role.ts` |
| Money and approvals | Amounts computed on the server; maker-checker on payments, rates, agreement text, staff role changes; nobody decides their own record | finance, media-rates, agreements, staff-roles, proof-rules |
| Personal data | PAN and bank numbers masked in views; bank changes need the account number twice and the password again; viewing a bank account is logged; exports contain no bank or PAN fields and every export is logged (since 26 Dec 2026 also the "Export CSV" of a table) | foundation, vendor-inventory, finance, reports-notifications |
| Errors | Clients get a code, message and request ID — never a stack trace or a database value | `middleware/errors.ts` |
| Dependencies | `npm audit --omit=dev` runs on every push and is clean | CI step "Security audit (production dependencies)" |
| Backups | Encrypted backup file; restore refuses a live or non-empty database; download needs the password again | backup-restore |

## 3. Fixes made in this review (retested)

| Fix | Files | Test |
|---|---|---|
| F1 CSV formula injection | `apps/api/src/lib/csv.ts` (`csvSafe`), `services/reports.ts` (`toCsvRow`), `services/finance.ts` (reconciliation CSV) | `security-review.test.ts` — formula-like text gets a leading apostrophe, numbers and quotes are kept; finance, audit-chain, reports-notifications, external-bookings and referrals tests still pass (54 / 54) |
| F2 CSP without `'unsafe-eval'` | `apps/web/vite.config.ts` | Build scanned: 0 uses of `eval`, `new Function`, WebAssembly or string timers in 120 assets; live console check after deploy |
| F4 `partnerId` validation | `apps/api/src/routes/partner.ts` | `security-review.test.ts` — a list or `$ne` → 400; one ID → 200 |
| F5 nested log redaction | `apps/api/src/lib/logger.ts` | covered by the logger's own redaction (no behaviour change for responses) |

## 4. Before production

1. Set `REQUIRE_2FA_PRIVILEGED=true` after every Admin / Finance user has enrolled (F3).
2. Atlas: network access limited to the API servers; the app's database user has only the `oohrenaApp` role (insert + find on `audit_logs`).
3. Production secrets only in the host's secret store; `DATA_ENCRYPTION_KEY` with a sealed offline copy; different keys from testing.
4. Retire or redirect `oohrena.vercel.app` (F9).
5. Before a public launch at scale: an external penetration test (see §5).

## 5. Not covered by this review

- An external penetration test or red-team exercise.
- The hosting accounts themselves (Render, Vercel, Atlas, DNS): who has access, 2FA on those accounts, network rules.
- Load and abuse at volume (P4-5).
- Mobile OTP / SMS (not integrated) and any third-party integration (none built).
