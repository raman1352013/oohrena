# OOHRENA MVP — technical handover

Mandate Part 16 deliverables **#24 Technical handover documentation** and **#25 Source code and repository handover**. State on 22 Dec 2026. Read with [`../../AGENTS.md`](../../AGENTS.md) (every product, security and code rule) and [`../DEVELOPER_WORK_LIST.md`](../DEVELOPER_WORK_LIST.md) (what is done and what is next).

## 1. Repository

| | |
|---|---|
| Repository | GitHub `raman1352013/oohrena` (to be moved under a company organisation — see the ownership register) |
| Default branch | `main` — always deployable; every merge deploys (Render API, Vercel web) |
| Branches | one task = one branch: `feat/…`, `fix/…`, `chore/…`, `docs/…`; merged with `--no-ff`; CI runs on `main`, `feat/*`, `fix/*`, `chore/*` and pull requests |
| CI | `.github/workflows/ci.yml`: (1) audit, typecheck, web lint, all tests, both builds; (2) end-to-end campaign on a fresh in-memory database |
| Not in git (on purpose) | `.env` files, uploads, the founder blueprint PDFs, build output (`.output`, `dist`) |
| Line endings | LF everywhere (`.gitattributes`) |
| Node | 22 (`engines`) |

```
apps/api          Express 5 API — src/app.ts (pipeline + mounts), routes/, services/, models/, middleware/, lib/,
                  scripts/ (dev-memory, demo-flow, e2e-campaign, create-staff, backup-restore, gen-docs, seeds), test/
apps/web          React 19 + TanStack Start — src/routes/ (file routes), src/components/app/ (screens; kit.tsx = shared UI),
                  src/lib/ (API hooks per module, auth, format)
packages/shared   zod contracts, roles + permission matrix, ID formats, *_TRANSITIONS tables, settings defaults
docs/             plans, runbooks, P4 acceptance set, deliverables/, generated/ (from code — don't edit by hand)
```

## 2. Run it

```sh
npm ci
npm run dev:api:memory     # API on :4000 with an in-memory MongoDB + demo data (SEED_PASSWORD in apps/api/.env)
npm run dev:web            # web on :8080
npm run check              # typecheck + web lint + web tests — before every push
npm run test:api           # API tests (each file gets its own in-memory replica set)
npm run e2e                # with dev:api:memory running: one whole campaign, 99 steps + 41 refusal checks
npm run docs:gen -w @oohrena/api   # rewrite docs/generated/ from the code
```

Seeded accounts (local only): `founder@`, `director@`, `admin@`, `citymanager@`, `field@`, `ops@`, `verifier@`, `finance@`, `finance2@`, `auditor@`, `client@`, `client2@`, `vendor@`, `vendor2@`, `partner@` — all `@test.oohrena.local`, password = `SEED_PASSWORD`. Where the in-memory MongoDB hangs (some Windows machines): set `TEST_MONGODB_URI` to your own replica set (README → Tests).

## 3. How a feature is built (AGENTS §5)

shared zod contract → Mongoose model (new collection keyed by the record it belongs to; never re-shape VBCC) → service (business rules, transitions, audit) → route (`requirePermission` + object check; someone else's record → 404) → API tests (positive and 400 / 403 / 404 / 409) → web hooks (`src/lib/*-api.ts`) + screen (`kit.tsx` components; loading / empty / error; phone width) → docs (README status, `REMAINING_WORK.md`, handoff top).

Pitfalls that have bitten before:
- New `/vendors/me/*` endpoints go **inside `routes/vendors.ts`** (catch-all order).
- A new staff route stays **closed for city-limited people** until its city filter is written and the route is listed in `middleware/city-guard.ts`.
- Money is computed on the server only; IDs only from `nextId(PREFIX)`; every status change through the shared transition table and `audit()`.
- Owner decisions go into the decisions table (`VENDOR_BLUEPRINT_BUILD_PLAN.md`) before code; never pick between two documents yourself.
- No Phase 2 items (AGENTS rule 13).

## 4. Where things are

| Need | Look at |
|---|---|
| Every endpoint, its guard and source line | [`generated/API_CATALOGUE.md`](../generated/API_CATALOGUE.md) |
| Who may do what | [`generated/RBAC_MATRIX.md`](../generated/RBAC_MATRIX.md), [`generated/AUTHORITY_MATRIX.md`](../generated/AUTHORITY_MATRIX.md) |
| Collections, fields, links | [`generated/SCHEMA_AND_ERD.md`](../generated/SCHEMA_AND_ERD.md) |
| ID prefixes | [`generated/ID_REGISTRY.md`](../generated/ID_REGISTRY.md) |
| Status flows | [`generated/WORKFLOWS.md`](../generated/WORKFLOWS.md) |
| Architecture, geography, employees, modules | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Settings (thresholds, SLAs, photo rules) | `packages/shared/src/settings.ts`; changed in Admin → System with maker-checker |
| Background jobs | `apps/api/src/services/job-runner.ts` (17 jobs) |
| Configuration / env vars | `apps/api/src/config.ts`; production list in `PRODUCTION_SETUP.md` §5 |
| Deploy, rollback, backup | [`DEPLOYMENT_AND_ROLLBACK.md`](DEPLOYMENT_AND_ROLLBACK.md), `BACKUP_RESTORE_RUNBOOK.md` |
| Tests as evidence | `P4_TEST_EVIDENCE.md`, `P4_UAT_SCRIPT.md`, `P4_SECURITY_REVIEW.md` |
| Decisions and their dates | `VENDOR_BLUEPRINT_BUILD_PLAN.md` → Decisions needed |
| History of what was built and why | `HANDOFF_REMAINING_TASKS.md` (newest first) |

## 5. Handing the repository over

1. Create a company GitHub organisation; transfer the repository (Settings → Transfer) — history, issues and Actions move with it.
2. Add at least two company owners; protect `main` (require CI green, no force push).
3. Re-connect Render and Vercel to the transferred repository (they follow the new path after re-authorising).
4. Update the remote on every developer machine: `git remote set-url origin <new-url>`.
5. Record the change in the [ownership register](INFRASTRUCTURE_OWNERSHIP_REGISTER.md).

Third-party code: open-source npm packages only (see `package-lock.json`); production dependencies are audited on every push. No vendored or proprietary code.
