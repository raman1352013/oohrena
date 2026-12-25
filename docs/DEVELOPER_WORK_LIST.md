# OOHRENA — developer work list (done, left, to improve)

Written 22 Dec 2026 for the next developer. State at that time: `main` = `be67848`, **GitHub CI green** (audit, typecheck, all API + web tests, both builds, web lint). Local end-to-end script: **99/99 flow steps, 41/41 rule checks**. Live testing site: web `https://oohrena-kappa.vercel.app`, API `https://oohrena-api.onrender.com/api/v1/system/health`. The live database is the **testing environment** (D40): test there with new entries named `TEST …`; don't clean it up.

**Owner ke liye (Hinglish):** pilot launch (kuch verified sites + pehle clients) setup ke 1–3 din baad ho sakta hai — shartein §7 mein. Poori MVP acceptance (P4 documents, UAT, ek asli campaign) mein lagbhag 2–3 hafte, aapke decisions aur team ki speed par depend.

---

## 1. Read first (in this order)

1. `AGENTS.md` — every product, security and code rule. `CLAUDE.md` — how work is done here (one task = one branch, decisions go to the owner, merge `--no-ff` and push `main`).
2. `docs/HANDOFF_REMAINING_TASKS.md` — dated log of what was built and why (newest at the top).
3. `docs/REMAINING_WORK.md` — the checklist (P1–P4); tick boxes there.
4. `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md` — **"Decisions needed" table** (D1–D50). Never pick an answer yourself; ask the owner and write the answer + date in the row before coding.
5. `docs/GO_LIVE_RUNBOOK.md` — hosting and launch steps. `docs/CLAUDE_DUET_TEST_PROMPT.md` — the manual, browser-only test of every feature (Claude Duet / QA).

Ground rules that bite: never re-shape VBCC (Vendor, Inventory, KYC, availability, vendor work orders) — new data about a listing goes in its own collection keyed by `inventoryId`; every route has `requirePermission` + an object check (someone else's record → 404); zod on every input; `audit()` on every status change; a new staff route stays closed for city-limited people until it is listed in `middleware/city-guard.ts`; no Phase 2 items (AGENTS rule 13).

## 2. Done (all on `main`, with tests)

| Area | What works | Tests |
|---|---|---|
| Marketplace + inquiry | Public search by city, listing link, vendor profile `/v/VND-…`, client inquiry `LD-` | `availability-search`, `public-vendor` |
| Listing verification | Permit, site owner + document, site GPS (device / typed pin + field check), photo kinds, verifier console, Correction Requested / Expired, re-verification cycle | `permit`, `ownership-document`, `site-gps`, `photo-kinds`, `verifier-console`, `reverification`, `listing-status-d8` |
| Media rates | Vendor / negotiated / client rate, versions, second-person approval, linked to the agreement; quotes use only the approved rate in use | `media-rates`, `quote-media-rates`, `agreement-rates` |
| Quote → booking | Quote builder, validity, PDF, approval, booking with hold, vendor confirmation | `quotes-bookings`, `quote-to-booking`, `booking-vendor-confirmation` |
| Work orders | Vendor `WO-`; partner service orders `SWO-` (design, printing, installation, site condition, monitoring, maintenance); creative → printing → QC → dispatch | `service-work-orders`, `execution`, `qc-quantities` |
| Proof (3 layers) | Installation proof (2 before / 3 after, GPS and duplicate flags), All Clear within 10 days, independent monitoring | `installation-proof`, `all-clear`, `monitoring`, `proof-rules` |
| Campaign close | Exceptions, Founder D-10's 8 closure conditions, final verification, proof report PDF, campaign stages `CMP-` | `closure`, `final-verification`, `proof-report`, `campaign-stages` |
| Finance | Invoices, maker-checker payments, refunds, payouts only on verified bank + verified client money, bank account checks | `finance`, `deals-finance-hardening` |
| Vendor workspace | Own offline bookings `XBK-`, rates, agreement, team roles, wallet, support, training, bulk CSV import (500 rows, all-or-nothing) | `external-bookings`, `vendor-rbac`, `vendor-inventory` |
| Partners | Official partner applications (printing / execution / monitoring), service catalogue, four-level rate cards | `official-partners`, `partner-network` |
| Management | Founder / Director / City Manager / Field Executive roles, command centre, one approval queue, deny-by-default city limit, city readiness, second city by config | `management-roles`, `city-scope`, `city-link`, `city-rollout`, `second-city` |
| Staff | Employees + departments + reporting line + exit, tasks with independent review and escalation, daily reports, My day, site surveys | `employees`, `tasks`, `my-day`, `survey` |
| Sales CRM | Leads `SLD-`, follow-ups, visits with GPS + photo, consent, conversion | `crm` |
| Support | Tickets `TKT-`, departments, escalation, SLA job (D39) | `support` |
| Agreements | Versioned text, second Admin approves, vendor owner accepts, PDF, activation (shown, blocks nothing) | `agreements` |
| Training | Records `TRR-`; topics `TRT-` with a screen (Admin → Training) | `training` |
| System | Audit chain, backup + tested restore, job runner (catches up after restarts), email retry, health page with commit, missing-files check, idempotency keys | `audit-chain`, `backup-restore`, `job-runner`, `notification-retry`, `idempotency` |
| E2E | `apps/api/scripts/e2e-campaign.mjs` — one campaign through the real API, 11 sections | run by hand (§6) |

## 3. Build next — no decision needed (≈ 5–9 working days)

| # | Task | Done when | Estimate |
|---|---|---|---|
| P4-1 | Test evidence report | Made from a real run: GitHub CI + the E2E script + the manual run (`docs/CLAUDE_DUET_TEST_PROMPT.md`); each module, acceptance items 1–16, the 88 UAT cases | ½–1 day |
| P4-2 | UAT script for the Orai team | Step-by-step per role, with expected result per step | ½ day |
| P4-3 | Security review | Findings list, fixes (one branch each), retest; cover auth, sessions, uploads, object access (404), city guard, rate limits, audit | 1–2 days + fixes |
| P4-4 | Acceptance register | Items 1–16 and gates G1–G10, with evidence links, blank sign-off columns | 2–3 hours |
| ~~P4-5~~ | Load test — **done 24 Dec 2026** | `apps/api/scripts/load-test.mjs` + `docs/P4_LOAD_TEST.md` (local run passes D36's suggested marks; re-run on staging once D36 is decided) | — |
| P4-6 | Deliverables | API catalogue (`docs/openapi.yaml` is a start), schema + ERD (`docs/SCHEMA.md` is a start), Admin / Employee / Vendor manuals, deploy + rollback plan, risk register, handover | 2–4 days |

## 4. Blocked on the owner (build as soon as the answer comes)

| Item | Needs | Estimate after answer |
|---|---|---|
| P3B-8 Security incidents + Founder risk / department view | The Mandate text for FND-005, FND-003, DIR-003 (the PDF is not in the repo) | 1–2 days |
| P3B-7 Emergency access | Founder approval of the design (OD-11): reason, two-factor, time limit, ends by itself, reviewed after | 1 day |
| P3B-9 Photo age rule | C-10: how old a photo may be (`photo.max_age_days` exists, unused) | ½ day |
| Advance before booking | D15 (suggested "Awaiting advance" booking status) | ½–1 day |
| ~~Cancellation stages~~ | **D16 decided and built 24 Dec 2026**; the CA's six % go into Admin → System → Cancellation stages | — |
| Cancel a Live campaign | D48: refused today (suggested: keep for the pilot) | ½ day |
| Production finance switch | D17: what it blocks | ½ day |
| Monitoring started automatically | C-04: triggers and ₹ threshold | ½ day |
| ~~Price model shown to clients~~ | **D41 decided and built 24 Dec 2026:** client rate = negotiated, only the 5 % fee | — |
| ~~Printing / installation charges~~ | **D47 decided 24 Dec 2026:** keep as now (service lines keep their margin; D41 is media only) | — |
| Smaller P1 / P2 leftovers | What a coin is worth; pending-coin release; partner payout bank + withdraw; input GST (vendors have no GSTIN); helper text for Work Orders / All Clear / Site Ownership / Partner; mandatory KYC document list (F12) | per item |
| Confirm defaults | D9–D12, D19–D39 run on a suggested default; D29 consent text before real CRM use | — |

## 5. Improve (known issues, no product decision)

1. ~~Local API tests hang on Windows~~ — **done 22 Dec:** set `TEST_MONGODB_URI` to your own replica set (`docker compose up -d mongo`) and the API tests use it, one database per file, dropped after (README → Tests).
2. ~~E2E script is not in CI~~ — **done 22 Dec:** CI job "End-to-end campaign" runs it on every push and fails on any failed step; results kept 14 days as an artifact. Locally: `npm run e2e`.
3. ~~CI stayed red 21–22 Dec unnoticed~~ — **done 22 Dec:** test fixed; `npm run check` before every push; CI now lints before testing so a red test can't hide lint errors. Still: look at the CI result after each push.
4. ~~GitHub Actions on Node 20~~ — **done 22 Dec:** checkout v7, setup-node v7, cache v6, upload-artifact v7; the MongoDB binary cache now actually works.
5. ~~18 web lint warnings~~ — **done 22 Dec:** 0 warnings (hooks fixed, helpers moved to `lib/`, shadcn `ui/` exempt).
6. ~~Line endings~~ — **done 22 Dec:** `.gitattributes` keeps LF everywhere, binaries untouched.
7. **Verifier landing page** — since My day (21 Dec) verifiers land on My day, not Approvals. The test now locks this in; confirm with the owner that it's wanted.
8. **Scale-out** — rate limits are in memory; set `REDIS_URL` before running 2+ API instances. SMS OTP returns `503 SMS_NOT_CONFIGURED` until a DLT-registered sender is integrated.
9. **Old live photos** — some early photos were lost on Render's wiped disk; Admin → System → Missing files lists them; vendors re-upload. New files go to MongoDB GridFS (or S3 once `S3_BUCKET` is set).
10. **`oohrena.vercel.app`** serves an old, separate Next.js site; the real app is the `oohrena-kappa` project. Retire or redirect the old one (Vercel access needed).

## 6. How to verify any change

```sh
npm run check               # typecheck + web lint + web tests
npm run test:api            # if mongod hangs locally: TEST_MONGODB_URI (README → Tests), or GitHub CI
npm run build -w @oohrena/api && npm run build -w @oohrena/web
# end to end, API only:
npm run dev:api:memory      # terminal 1, wait for the demo data
npm run e2e                 # terminal 2: 99 steps, 42 checks, exits 1 on any failure
npm run rehearse            # production mode on an empty database: first-day set-up, the campaign, a day's work of the team (about 2 min)
# browser: npm run dev:web → http://localhost:8080, seeded accounts (password = SEED_PASSWORD in apps/api/.env)
```

Then update `README.md` status, `docs/REMAINING_WORK.md`, the build plan checkbox and the top of `docs/HANDOFF_REMAINING_TASKS.md`; commit, `git merge --no-ff` into `main`, push.

## 7. When can we launch?

| Stage | What it means | Earliest | Needs |
|---|---|---|---|
| **Pilot launch** | A first set of verified sites live, first clients served, payments recorded offline | **1–3 days** after setup starts | SMTP email; file bucket + backup bucket; 2 Admin + 2 Finance + Verifier + City Manager logins; launch city through readiness review; first 15–25 sites through the per-site steps (runbook §5); smoke test (runbook §6) |
| **MVP acceptance** | Everything the Mandate asks, signed off | **about 2–3 weeks** | §3 done (5–9 days), §4 answers and builds (4–7 days after answers), UAT by the Orai team (2–3 days), one real campaign end to end, restore drill, CA letter, management sign-off |

The estimates assume one developer full time; owner answers and real-site work (documents, GPS at the site) move them most.

## 8. Not now (Phase 2, AGENTS rule 13)

Super Vendor network (founder's Technology Vision blueprint), state / national screens, payroll, AI, multi-language, offline sync, public online payments, automatic settlements.
