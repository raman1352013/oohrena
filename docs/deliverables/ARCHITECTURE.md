# OOHRENA MVP — architecture

Mandate Part 16 deliverables **#2 Final architecture, #5 Geography master design, #6 Organisation and employee design, #10 Module dependency matrix, #16 Security architecture** (summary). State on 22 Dec 2026, `main`. Generated references: [schema + ERD](../generated/SCHEMA_AND_ERD.md), [API catalogue](../generated/API_CATALOGUE.md), [RBAC](../generated/RBAC_MATRIX.md), [IDs](../generated/ID_REGISTRY.md), [workflows](../generated/WORKFLOWS.md).

## 1. The shape in one picture

```mermaid
flowchart LR
  subgraph Users
    C[Clients / agencies]
    V[Vendors and their teams]
    S[OOHRENA staff: Founder, Director, Admin, City Manager, Field Executive, Operations, Verifier, Finance, Auditor]
    G[Growth partners]
  end
  W["Web app (React 19 + TanStack Start)<br/>Vercel — one site, every role"]
  A["API (Node 22, Express 5)<br/>Render — /api/v1"]
  J["Job runner (in the API process)<br/>17 scheduled jobs"]
  D[("MongoDB replica set (Atlas)<br/>one database, every city")]
  F[("Files: S3 / R2 bucket or GridFS<br/>sensitive files encrypted")]
  E["Email (SMTP)"]
  B[("Backup bucket<br/>encrypted daily copy")]
  C & V & S & G --> W
  W -- "same-origin /api proxy, session cookie" --> A
  A --> D
  A --> F
  A --> E
  J --> D
  J --> B
```

- **One application and one database for every city.** A city is a record (`CTY-`) that other records link to, never a separate deployment (acceptance 16, UAT-SR-05). The second city (Jhansi) runs on the same code and data, by configuration only — see `apps/api/test/second-city.test.ts`.
- **Monorepo:** `apps/api` (server), `apps/web` (browser app), `packages/shared` (zod contracts, roles and permissions, ID formats, status transition tables, settings — used by both sides so the rules can't drift).
- **The server is the only authority.** The web app shows what the shared role matrix allows, but every rule (permission, record ownership, city limit, transition, money) is checked again on the server.

## 2. Components

| Component | Technology | Notes |
|---|---|---|
| Web app | React 19, TanStack Start / Router, Vite 8, Tailwind 4, shadcn/ui | One app with workspaces per role: public site, `/client`, `/vendor`, `/admin`, `/finance`, `/partner`. Deployed on Vercel; `/api/*` is proxied to the API so the session cookie stays first-party. |
| API | Node 22, Express 5, Mongoose 9, zod 4, pino | `/api/v1`, 434 endpoints. Pipeline per request: request ID → security headers (helmet: CSP, HSTS, frame deny) → CORS (configured origins) → JSON limit 100 KB → rate limits (general + sign-in) → session → privileged-IP rule → CSRF guard for cookie writes → city guard → route permission → handler (object check, zod, transition table, audit). |
| Database | MongoDB replica set (Atlas, Mumbai recommended) | 82 collections. Transactions for holds, bookings and money. Records point at each other by ID; VBCC records (Vendor, Inventory, KYC, availability, vendor work orders) are never re-shaped — new data about a listing lives in its own collection keyed by `inventoryId`. |
| Files | S3-compatible bucket (Cloudflare R2 / AWS S3) or MongoDB GridFS | Type read from the bytes; KYC, payment and evidence files encrypted at rest (AES-256-GCM, `DATA_ENCRYPTION_KEY`); private, served after a permission check or through an HMAC-signed, expiring link. |
| Jobs | In-process job runner (`services/job-runner.ts`) | Runs each job when due, also after a restart, never twice. Jobs: `hold_release` (15 min), `notification_retry` (5 min), hourly `quote_expiry`, `booking_start`, `sla_monitor`, `all_clear_sla`, `city_link`, `task_escalation`, `support_sla`, `media_rate_sync`, `campaign_stages`; daily `proof_overdue`, `reverify_reminder`, `permit_expiry_check`, `start_without_install`, `db_backup`, `reconciliation` (every booking through the Finance checks; mismatches in `reconciliation_issues`, one email per Finance user). `score_compute` and `leakage_scan` are registered but do nothing yet. |
| Notifications | SMTP provider (any) | Retries after 5 / 30 / 120 min; sign-in links and codes are never stored or retried; development prints to the log only. |
| Backups | `services/backup.ts` | Daily encrypted file of every collection (+ GridFS files) to `BACKUP_S3_BUCKET`; tested restore into a separate server; Atlas snapshots on top. |
| CI | GitHub Actions | Job 1: audit, typecheck, web lint, all tests (~564), both builds. Job 2: the end-to-end campaign script on a fresh in-memory database. |

## 3. Environments

| Environment | Where | Purpose |
|---|---|---|
| Local | `npm run dev:api:memory` + `npm run dev:web` | In-memory database with demo data; seeded test accounts |
| Testing (live today) | Render `oohrena-api` + Vercel `oohrena-kappa` + Atlas | The team's testing site (D40); test data stays |
| Production | Being created (D42, decided 24 Dec 2026) — `docs/PRODUCTION_SETUP.md` | Real clients; own database, buckets, keys and domain |

## 4. Geography master (#5)

- **Levels:** State → Zone → District → City → Area. A built-in India master (states, districts, cities) is served publicly; Admin adds custom entries (`LOC-`) and the Zone and Area levels (Orai sits in Bundelkhand; areas sit under a city). Duplicates are refused. (`models/location-master.ts`, test `location-master`.)
- **City rollout record (`CTY-`):** status Inactive → Internal → Pilot → Public, each change with a reason and history; opening (Pilot / Public) needs a passed readiness review (city manager, areas, staff, verifier, approved vendor, training, support); public search shows only Public cities and Pilot ones to signed-in clients. (`models/city-rollout.ts`; tests `city-rollout`, `city-link`.)
- **City link:** every vendor, listing, inquiry, quote, booking, work order and campaign carries its `CTY-` link (job `city_link` fills and flags it; Admin → Cities → Not linked lists the rest).
- **City limits:** City Managers and Field Executives always work inside their cities; any staff member can be given cities. One deny-by-default guard (`middleware/city-guard.ts`) refuses a city-limited person on any route that has no city filter yet, and logs the refusal. Per-area limits wait for decision D33.

## 5. Organisation and employee design (#6)

- **User** (`USR-`) is the login; **Employee** (`EMP-`) sits beside it with department (`DPT-`), designation, reporting manager (no circles; history kept), areas inside the person's city, and status. Adding an employee creates the login and an invite; the person sets the password.
- **Exit:** open work must be handed over first; access ends at once; records stay; roles that need a second person wait for that person's approval.
- **Tasks** (`TSK-`): assign → accept → start → submit (evidence) → review by someone else → complete; rework and cancel need reasons; overdue is computed by the system and escalates up the reporting line (`task_escalation`). Finishing a task never changes the record it is about.
- **Daily reports:** one per person per day, figures counted from records; earlier text kept on edit. **My day** is the landing page of staff without the command centre.
- **Management:** Founder / Director / Admin see the command centre (every figure opens its records) and one approval queue; see [authority matrix](../generated/AUTHORITY_MATRIX.md).

## 6. Module dependency matrix (#10)

The 12 modules of the MVP Scope Clarification. "Needs" = the module reads records of that module; nothing writes into another module's records except through its own service.

| # | Module | Needs | Used by |
|---|---|---|---|
| 01 | Founder & Director dashboard | 02–12 (reads their figures) | — |
| 02 | Central Admin control tower | 03, 06, 07, 10 | 01 |
| 03 | Employee & role management | Geography (cities, areas) | 02, 04, 05, 11, 12 |
| 04 | Task & activity management | 03 | 01, 05, 07 (surveys) |
| 05 | Sales & marketing CRM | 03, 04, 06 (registers vendors) | 01 |
| 06 | Vendor registration & KYC | Geography | 05, 07, 08, 09, 10 |
| 07 | Media inventory | 06 | 08, 10, 11 |
| 08 | Rate card management | 07, agreements (06) | 10 |
| 09 | Partner management | 06 | 10, 11 |
| 10 | Campaign management | 07, 08, 09 | 11, 12 |
| 11 | Proof & verification | 10, 09 | 12 |
| 12 | Reports, basic finance, audit & security | 10, 11 (and audit from all) | 01 |

## 7. Security architecture (#16) — summary

Layers: HTTPS + HSTS → security headers and CSP → CORS allow-list → rate limits → session (hashed random token, 12 h, HttpOnly / Secure / SameSite cookie, revoked on logout, role change and password change) → two-factor for privileged roles (switch `REQUIRE_2FA_PRIVILEGED`) → CSRF guard → city guard → permission per route → object check per record (foreign IDs answer 404) → zod validation → transition tables → maker-checker and "not your own" rules → audit hash chain. Sensitive data: encrypted at rest (KYC, bank, payment evidence), masked in views, never logged, never exported. Full review and its fixes: [`P4_SECURITY_REVIEW.md`](../P4_SECURITY_REVIEW.md).
