# OOHRENA — monorepo

360° Outdoor + Digital Advertising Marketplace. Requirements: `docs/OOHRENA_MVP_Compulsory_Modules_v1.0 (1).pdf` (primary).

**Start here:** [`AGENTS.md`](AGENTS.md) (rules, structure, how to add features) → [`docs/REMAINING_WORK.md`](docs/REMAINING_WORK.md) (what's left, in order) → [`docs/LAUNCH_GUIDE.md`](docs/LAUNCH_GUIDE.md) (deploy & launch).

```
apps/web         React (TanStack Start) frontend
apps/api         Express + MongoDB (Mongoose) REST API — /api/v1
packages/shared  Roles & permission matrix, ID formats, zod API contracts (used by web + api)
docs/            Requirement and handover PDFs
```

## Setup

```sh
npm install                      # all workspaces, from the repo root
cp apps/api/.env.example apps/api/.env   # set MONGODB_URI (must be a replica set, e.g. Atlas) and SEED_PASSWORD
npm run seed:api                 # one test account per role (non-production only)
npm run dev:api                  # http://localhost:4000/api/v1/system/health
npm run dev:web                  # http://localhost:8080 (proxies /api to :4000)
```

No MongoDB yet? `npm run dev:api:memory` runs the API on an in-memory replica set, seeded with the
test accounts below (password = `SEED_PASSWORD` in `apps/api/.env`) and the demo data described next,
loaded through the real endpoints on every start (`DEMO_DATA=0` for an empty database). Data resets on every restart.

Demo data: 9 live listings (all media types), a full chain (inquiry → quote → booking → work order →
installation proof → invoice → verified payment), a quote waiting for client2, leads in New / Under review,
a partner referral and vendor2 KYC documents (details: `docs/DEMO_GUIDE_HINGLISH.md`). To fill another
running API: `npm run seed:demo -w @oohrena/api` (uses `API_URL`, default `http://localhost:4000`). To fill the
`MONGODB_URI` database (dev/staging only; refuses production): `npm run seed:staging -w @oohrena/api`.

With a real database (Atlas, staging): `npm run seed:staging -w @oohrena/api` seeds the test accounts and
the same demo chain into `MONGODB_URI`, through an in-process API. It refuses `NODE_ENV=production` and
skips the chain if it has already been seeded.

| Role | Email |
|------|-------|
| Admin | admin@test.oohrena.local |
| Finance / Audit (maker + checker) | finance@test.oohrena.local, finance2@test.oohrena.local |
| Client A / B | client@test.oohrena.local, client2@test.oohrena.local |
| Vendor A (KYC approved) / B (KYC pending) | vendor@test.oohrena.local, vendor2@test.oohrena.local |
| Growth Partner | partner@test.oohrena.local |
| Operations (prices partner rates) | ops@test.oohrena.local |
| Asset & KYC Verifier | verifier@test.oohrena.local |
| Auditor (read-only) | auditor@test.oohrena.local |
| Founder / Director | founder@test.oohrena.local, director@test.oohrena.local |
| City Manager / Field Executive (Gwalior only) | citymanager@test.oohrena.local, field@test.oohrena.local |

```sh
```

Tests: `npm test` (API tests start an in-memory MongoDB replica set; no external DB needed).
Before every push: `npm run check` (typecheck + web lint + web tests). End to end: `npm run dev:api:memory`, then `npm run e2e` (one whole campaign through the API; CI runs it on every push). Before a launch or a release to production: `npm run rehearse` (the built API in production mode on an empty database: first Admin, invite emails, sign-ups, KYC, city, the whole campaign, then a day's work of the city team: tasks, sales leads, survey, support, training, agreement, a vendor's own booking; all in Orai; also in CI).
If the in-memory MongoDB hangs on your machine, run the API tests against your own replica set: `docker compose up -d mongo`, then set `TEST_MONGODB_URI=mongodb://localhost:27017/?replicaSet=rs0&directConnection=true` and run `npm run test:api` (each test file gets its own database, dropped afterwards).

## API conventions

- Success `{ "data": ... }`, failure `{ "error": { "code", "message", "details?" } }`.
- Auth: HttpOnly `oohrena_sid` cookie for the browser (state-changing requests must come from an allowed `Origin`);
  `Authorization: Bearer <token>` for non-browser clients (send `X-Auth-Mode: token` on login to receive one).
- Every endpoint checks role **and** ownership on the server. Foreign IDs return 404, wrong role 403.
- IDs are server-generated and immutable: `USR-000001`, `VND-000001`, `LD-2026-000001`, `QT-2026-000001-V1`, ...
- Critical actions write to `audit_logs` (append-only; `npm run -s db:role -w @oohrena/api` prints the database role that locks it).

## Module status

| # | Module | Status |
|---|--------|--------|
| 10 | Security, Roles, Privacy & System | COMPLETE — API: auth, sessions, RBAC matrix, lockout, rate limit per visitor (also behind Vercel + Render), CSRF, append-only audit log, consents, health. 2FA (RFC 6238 TOTP + hashed recovery codes, encrypted at rest), recent re-auth (requireRecentAuth for sensitive actions), admin user creation/suspension/reactivation/sessions, Central Admin password reset (Users → Manage → Reset password: one-time 14-character temporary password shown once, only its hash stored, every session ended, audited, email notice, the next sign-in can only choose a new password — `admin-password-reset.test.ts`), account security (forgot/reset password, mobile OTP, email verification, change password, logout-all), public privacy/terms/confidentiality pages, Growth Partner portal API + UI, system telemetry & deploy/backup logging. Roles Founder, Director, City Manager and Field Executive; staff can be limited to cities (checked on every API route); command centre and one approval queue; city readiness review; encrypted daily backup with a tested restore ([runbook](docs/BACKUP_RESTORE_RUNBOOK.md)). |
| 1 | Client Portal | COMPLETE — register/login/profile edit screen, marketplace search (city pills, locality, landmark, PIN, GPS radius, split map+list, budget, dates), listing detail with calendar, shortlist + compare + estimated budget dock, inquiry with unique Lead ID, searchable/filterable DataTables for "My inquiries" and quotes, quote review & decision, bookings with 5-stage campaign stepper, client payments, tabbed verified campaign proof gallery with lightbox, printable quote PDF on real data. |
| 2 | Vendor Portal | COMPLETE — registration, KYC documents (encrypted, type-checked), bank details (encrypted, masked), resubmission, own inventory DataTable (search/filter/sort/CSV export/mobile cards) with photos (pages load small copies, the original stays with the vendor and the reviewers) and perceptual similarity checks, submit, history, CSV import, interactive drag-to-select availability calendar (live/on-request mode, block dates), hold confirmation, assigned work orders, proof uploads, own payables and payouts. VBCC Basic: **My bookings** — the vendor's own external bookings (`XBK-`: client, campaign, dates, units, private amount) that block the same days on the marketplace in the double-booking transaction (T27), edit with reason + history, cancel with reason, CSV export (logged); block status Maintenance / Not available; dashboard counts external bookings as booked and shows Maintenance / unavailable and Correction required. |
| 3 | Central Admin Control Tower | COMPLETE — live dashboard metrics, central inbox DataTable (web/phone/WhatsApp/partner), inventory DataTable (city/format/status filters, CSV export), bookings DataTable, lead review, assignment only to approved vendors (blocked attempts logged), quote pricing approval, booking/WO control, overrides with mandatory reason, KYC/listing review, duplicate flags & photo perceptual similarity, 2FA for admin (enrolment, `/account` on/off), campaign monitoring board, `ADMIN_ALLOWED_IPS` IP controls, user management (suspend needs a reason) & system overview, city rollout status (Inactive / Internal / Pilot / Public) gating public search, Official Partner applications (Printing / Execution / Monitoring — each category verified, approved and activated separately), service catalogue, four-level partner rate cards with maker-checker approval, site owner vs listing vendor, quote service lines priced from approved partner rate versions, typed service work orders (`SWO-`: design / printing / installation / site condition / monitoring / maintenance) issued only to Active partners, artwork versions (`CRV-`) with client/admin approval, printing gate (approved artwork or recorded exception), QC pass/fail with photos and dispatch, installation gate on QC. |
| 4 | Unified Media Inventory Marketplace | COMPLETE — 9 categories with attribute templates, `INV-<CAT>-000001` IDs, Draft→Pending→Approved (plus Correction requested and Expired when the permit lapses), critical edits re-enter review, site ownership with an encrypted ownership / authorisation document — approval only on a verified declaration (G-08), field history, photo types Day / Night / Near / Far, verifier console (Admin → Verify listings: queue by SLA due with risk flags, declared data beside the evidence, `AVR-` rounds with a Pass/Fail checklist, approve only when every item passes and the re-verification date is set, reject / correction with a reason code, conflict-of-interest check), re-verification of live listings (due date on every approval, reminders 30/14/7/1 days, Expired past the date with running bookings kept, vendor / Admin request, re-verification rounds that keep the listing live), site GPS capture (device fix within 20 m accuracy, or a typed pin that needs an Admin field check before approval), CSV import with row errors, public catalogue API (no vendor identity/rate), location and category filters. |
| 5 | Smart Location & Availability Engine | COMPLETE — per-day capacity (fixed periods with 15-day minimum, LED slots, fleet quantity), transactional 48 h holds (parallel requests: exactly one wins), auto-expiry, vendor confirmation flow, admin/vendor blocks, "Subject to vendor confirmation" labelling, map + list search, rescheduling. |
| 6 | Quotation & Booking Engine | COMPLETE — `QT-…-V1` versions (older stay readable), itemised media/production/installation, platform fee line, CGST+SGST / IGST, server-computed totals, validity (expired can’t be approved), release places holds, client approve/reject/revise with comments, `BK-` only from approved quote and only once every site is confirmed (managed hold, or the vendor confirmed an on-request hold; declined/lapsed holds block it), holds→booked in one transaction, `WO-` per vendor, cancellation fee by six lifecycle stages (each % pending CA in Settings; days-before-start schedule until all are set), reschedule subject to availability (the campaign, open work and proof dates move along), a cancelled booking closes all its open work, booking history, printable quote PDF on real API data. |
| 7 | Campaign Execution & Proof of Display | COMPLETE — work orders carry creative files (admin uploads, assigned vendor downloads), `CMP-` campaign per booking, proof schedule (installation / weekly / end), strict WO transitions (no skipping; installation proof required; completion only after end date), Layer 1 installation proof (P-8: `INS-` before/after photo set + installer identity, reused-file 409, GPS-missing / GPS-mismatch / near-duplicate flags, approve or correction-with-reason as a set), Layer 2 All Clear (P-9: `ALC-` task opened when Layer 1 is approved, for the party from asset ownership; fresh photos only (installation or earlier All Clear photo → 409), Appendix H checklist + declaration, GPS flags, Admin/Ops verify or send back with reason, Admin may record for an off-platform owner with a reason; due 10 calendar days after installation (Founder D-07), Admin/Ops extension within a limit and Admin-only override, both with a reason and kept on the case; hourly job reminds, marks Overdue and Escalates with a missing-proof issue — never an automatic All Clear), Layer 3 independent monitoring (P-10: `monitoring` service work order, never to the site's installer — 409 conflict of interest; `MON-` inspection with Appendix I checks, severity, reinspection flag and ≥2 fresh photos; Admin/Ops verify or send back), exceptions + final verification (F-1: triage with mandatory flag, client-safe text and cost responsibility; corrective work as a linked service work order; per-site L1/L2/L3 summary; final verification blocked with the reasons until complete, Super Admin override with reason → `Override` row; client sees their own summary), campaign closure (Founder D-10: checklist of the eight conditions in order — work orders done with no open service work order, Layer 1 proof every site, All Clear every site, monitoring where required, every exception resolved, finance reconciled, complete report issued, client acceptance or 5-day window — plus Admin final verification and booking period; normal close refused while any is open, Admin-only override with a reason, audited), Digital Proof Report (F-2: versioned immutable `PRR-` snapshot per Appendix K, stamped INCOMPLETE until final verification, audited PDF download, client acceptance or revision request), Issue Raised → back to previous state, photo/video proof with server timestamp + device time, honest GPS label with distance from site, admin verify / reject-with-reason → vendor re-upload, client gallery shows verified proof only via 10-minute signed links, overdue alerts and periodic reminder job, booking Live/Completed sync, issue tracker (owner, due date, resolution). |
| 8 | Finance, Payments & Reconciliation | COMPLETE — `TXI-` tax invoice from booking with SAC 998361 and CGST/SGST vs IGST by place of supply, Tax Invoice PDF, client receipts / vendor payouts / refunds as `PAY-` records that need a proof file and start Unverified, maker-checker (recorder can never verify; only Finance verifies), DataTable for payment verification & history (search/filter/sort/CSV export), edits only before verification with field-level payment history, vendor payables (pending → due on verified proof → paid), refunds capped by cancellation rule, booking reconciliation with consistency checks in JSON/CSV/PDF (exports logged), a daily check of every booking that lists and emails Finance the ones that don't add up, `CRN-` credit notes with the GST they give back and a PDF, Finance-only full bank details (every view logged), Admin sees status only, `Idempotency-Key` on payment recording and booking creation so a retried submit is applied once. |
| 9 | Reporting, Notifications & Audit Trail | COMPLETE — without `SMTP_URL` outside development an email is recorded as failed, not sent (Admin → System → Email shows the provider, sender, link address, last sent / failed and has Send test email), failed email/SMS retried after 5 / 30 / 120 min with every attempt logged (G-15; sign-in links and codes never retried), report_exports collection logs all exports; client campaign report (JSON/CSV/PDF with verified proofs and spend); vendor performance scorecard; funnel conversion report; revenue & margin report (a cancelled booking counts its fee only); operational exceptions report; audit search & export; notification templates and event-driven dispatcher with console/log provider; role-scoped reports web UI with downloads. |
| P2 | Employees, Tasks, Sales CRM (management list, 20 Dec 2026) | BUILT — `EMP-` employee master with departments, reporting line and exit with handover; `TSK-` tasks with independent review, evidence and escalation, daily reports counted from records; `SLD-` sales leads with follow-ups, field visits, consent and conversion into a vendor registration or a client inquiry. Tests: `employees`, `tasks`, `crm`. Owner decisions D27–D31 open |
| P3 | Media rates, campaign stages, proof rules, vendor agreements and activation, support tickets, site surveys, My day (management list, 20 Dec 2026) | PARTIAL — site surveys by field staff (`SRV-`, accepted by someone else into the vendor's draft listing) and My day for field and operations staff; support tickets (`TKT-`) for vendors, advertisers and employees with departments, escalation, confirmation, reopening and an SLA report; vendor agreements (versioned text, acceptance, end dates) and Registered / Verified / Active; versioned media rates per listing (vendor, negotiated, client rate — the client rate is the negotiated rate since D41, OOHRENA earns only the 5 % platform fee; validity; second-person approval), quotes only from the approved rate in use; one Campaign ID from the inquiry on with nine stages recorded in order. Tests: `media-rates`, `quote-media-rates`, `campaign-stages`. Open: `docs/REMAINING_WORK.md` |

Known follow-up: upgrade zod 3 → 4 (advisory GHSA-mrhx-c7xc-m3w5; mitigated by request-size and array limits).
