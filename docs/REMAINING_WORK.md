# OOHRENA — remaining work to MVP acceptance

Source of truth: `docs/OOHRENA_MVP_Compulsory_Modules_v1.0 (1).pdf`. Rules and patterns: `AGENTS.md` (read it first).
Do the sections **in order**. Tick each box when its acceptance checks pass. Every task needs API tests (positive **and** negative) and a browser check with the seeded accounts.

Status on branch `feat/mvp-api-monorepo` (commit 19e1583): Modules 1–8 and 10 run on the real API; 96 automated tests pass.

---

## Management priority list (20 Dec 2026)

Plan: `docs/MVP_PRIORITY_PLAN_20DEC.md`.

- [x] **P1 Founder / Director / City Manager roles, command centre, approval queue** — `management-roles.test.ts`
- [x] **P1 City-wise data restriction** (every API route, both by list and by ID) — `city-scope.test.ts`
- [x] **P1 City master linking** — `city-link.test.ts`
- [x] **P1 Backup and restore** (tool + automated restore test) — `backup-restore.test.ts`; staging drill is a hosting step
- [x] **P1 Second city by configuration only** — `second-city.test.ts`
- [x] **P2 Employee master** (departments, designations, reporting line, exit with handover) — `employees.test.ts`
- [x] **P2 Tasks and daily reports** (assign → accept → submit → independent review, evidence, escalation) — `tasks.test.ts`
- [x] **P2 Sales CRM** (media owner / advertiser leads, follow-ups, visits, consent, conversion, report) — `crm.test.ts`

Next pieces, in order. One small branch each, pushed as soon as it typechecks (owner, 20 Dec 2026). Full test runs come later; until then only the tests of the changed part.
Checked on 20 Dec 2026 against the Global-Ready MVP Mandate v1.0, MVP Scope Clarification v1.0 and the module-wise status report of 19 Dec. Items marked (new) were in those documents and missing from this list.

**Business execution (P3)**

- [x] **P3-1 Media rates, API** (vendor, negotiated and client rate per listing, validity, second-person approval, history) — `media-rates.test.ts`
- [x] **P3-2 Media rates, screens** — Vendor → Rates, Admin → Media Rates, approval queue
- [x] **P3-3 Quotes use only an approved rate inside its validity** (rate and vendor cost come from the approved version; typed ones are refused; the marketplace price follows the rate in use) — `quote-media-rates.test.ts`
- [x] **P3-4 Campaign stages, API** — one Campaign ID from the inquiry on, Inquiry → … → Completion in order, with person and time — `campaign-stages.test.ts`
- [x] **P3-5 Campaign stages, screens** — Admin → Campaigns → By stage, the inquiry page, the client's inquiry list
- [x] **P3-6 Proof rules** — approved minimums (2 before / 3 after photos, All Clear 10 days) can't be set lower, and a lower stored value counts as the minimum; nobody decides on their own proof, All Clear, monitoring report, listing, ownership declaration or partner application — `proof-rules.test.ts`

**Build Now items of the Mandate that don't exist in the code yet (P3B)**

- [x] **P3B-1 Vendor agreements** (Module 06, UAT-AG-01…03) — text in versions approved by a second Admin; issued / accepted / active / expired / replaced / terminated, dates, the accepted text kept; Admin → Agreements, the vendor page, Vendor → Agreement, PDF — `agreements.test.ts`
- [x] **P3B-1b** Rates linked to the agreement (acceptance item 7) — a media rate version approved while the vendor's agreement is in force carries its `AGR-` ID; the agreement (screen and PDF) lists the rates approved under it, with the one in use; vendors never see the client rate — `agreement-rates.test.ts`
- [x] **P3B-2 Vendor activation** (UAT-AV-01/02, VO-03) — Registered, Verified and Active are separate; Active needs KYC, an agreement in force and a verified site, and stops when one of them ends. Shown only: it blocks no listing or booking — `agreements.test.ts`
- [x] **P3B-3 Support tickets** (UAT-SP-01…03, Mandate 5.11) — vendors, advertisers and employees raise `TKT-` tickets (support can type one for a caller); assign to a department and a person, escalate to the department head and up the line, resolve, the raiser confirms or reopens with a reason; append-only history, internal notes, files; SLA job and report (D39) — `support.test.ts`
- [x] **P3B-4 Site survey by field staff** (EMP-006, gate G5) — Admin → Site surveys: a Field Executive records a vendor's site (`SRV-`) with the listing details, a device location within `gps.max_accuracy_m` and photos; a verifier, Admin or City Manager (never the surveyor) accepts or returns it; accepting a new site gives it its Site ID as the vendor's draft listing with the survey's photos and device GPS; the vendor completes it and sends it for verification; one survey per site and day; in the approval queue and My day — `survey.test.ts`
- [x] **P3B-5 My Dashboard for field staff** (EMP-001) — Admin → My day (the landing page of field and operations staff; management keeps the command centre): today's and overdue tasks, today's visits, late and due follow-ups, open leads by stage, daily report sent, own tickets, today's figures — all from the person's own records — `my-day.test.ts`
- [x] **P3B-6 Training records** (gate G7, Mandate 5.2 / 5.5) — Admin → Training, Vendor → Training: topics (`TRT-`) for vendors or employees; sessions (`TRR-`) for a vendor's team or an employee, given / planned → given, missed or cancelled (reason), attendance file; nothing deleted; Admin / Operations add, rename and switch topics off or on (reason) on the same screen — `training.test.ts`
- [ ] **P3B-7 Emergency access** (new; Mandate 3.6) — reason, two-factor, time limit, ends by itself, reviewed afterwards
- [ ] **P3B-8 Security incidents and Founder risk view** (new; FND-005, FND-003 / DIR-003 department figures)
- [ ] **P3B-9 Photo age rule** (G-04) — the setting `photo.max_age_days` exists, nothing uses it yet. Owner 24 Dec 2026: not now (after launch)

**Final acceptance (P4)**

- [x] **P4-1 Test evidence report** — made from a real test run, per module, acceptance item 1–16 and the 88 UAT cases — `docs/P4_TEST_EVIDENCE.md` (CI + E2E; the manual Duet run and UAT results get attached)
- [x] **P4-2 UAT script** for the Orai team — `docs/P4_UAT_SCRIPT.md`: the 88 Mandate cases as steps on OOHRENA's screens, four sessions, result / defect columns and sign-off
- [x] **P4-3 Security review** — findings, fixes, retest — `docs/P4_SECURITY_REVIEW.md`: no critical / high; CSV formula injection, web CSP `unsafe-eval`, `partnerId` validation and nested log redaction fixed (`security-review.test.ts`); 2FA switch on production stays a hosting step
- [x] **P4-4 Acceptance register** 1–16 and gates G1–G10, left blank for management — `docs/P4_ACCEPTANCE_REGISTER.md` (also the Mandate's 19-feature register and the Go decision)
- [x] **P4-5 Load test** (new; UAT-LP-01…04) — `apps/api/scripts/load-test.mjs`, `docs/P4_LOAD_TEST.md` (24 Dec 2026); official thresholds wait for D36
- [x] **P4-6 Deliverables** (new; Mandate Part 16, 29 documents) — index `docs/deliverables/README.md`: 28 of 29 submitted (architecture, authority / RBAC, schema + ERD, IDs, API catalogue, workflows — the generated ones from `npm run docs:gen -w @oohrena/api` — scope freeze, screens, deploy / rollback, risks, ownership register, roadmap, handover, Admin / Employee / Vendor manuals); #18 load-test report waits for P4-5. UAT fill-in sheet `docs/uat/OOHRENA_UAT_SHEET.xlsx`

**Wait for the owner**

- [ ] **Advance before booking** — D15 (owner 24 Dec 2026: after launch)
- [x] **Cancellation stages** — D16 decided and built 24 Dec 2026 (six stages, % pending CA, days-based fee until then) — `cancellation-stages.test.ts`; open: the CA's numbers, D48 (cancel a Live campaign), D49 (fee above what was paid), D50 (GST on the fee, pay for work already done)
- [x] **Monitoring switched on by itself** — C-04 decided 24 Dec 2026: stays manual (Admin with a reason), nothing to build
- [ ] **Production finance switch** — D17
- [ ] **D33–D36** — area-level access, changing permissions on screen, a limited Admin, load thresholds
- [ ] Confirm D19–D31 (D29 consent text before live use)

Only people can close: UAT by Orai users, CA letter, management sign-off, real field proof and one real campaign, backup bucket and restore drill on staging, email / SMS provider, live data clean-up (typed cities, test vendors, weaker proof settings on staging).

Not built on purpose (Mandate Part 12, Scope Clarification §4): state / national screens, payroll, AI, multi-language, offline sync, public payments, automatic settlements.

## Master + Completion Blueprints (Dec 2026)

Audit and gap list: `docs/MVP_COMPLETION_AUDIT.md`. Work in the order of its §4 and §5.

- [x] **A09 City rollout status** (Inactive / Internal / Pilot / Public, gated search, reason + audit, maker-checker gate) — `city-rollout.test.ts` (TC39)
- [x] **P-1 Official Partner applications** (Printing / Execution / Monitoring; own capability, KYC, rate card, Admin approval, activation; VBCC untouched) — `official-partners.test.ts`
- [x] **P-2 Asset owner vs listing vendor** (declared beside the listing, verified by Admin/Verifier, decides who gives the All Clear) — `partner-network.test.ts`
- [x] **P-3 Service catalogue** (`SVC-` IDs, Admin/Ops manage, starter list, deactivate with reason) — `partner-network.test.ts`
- [x] **P-4 Four-level rate cards** (`RTC-` IDs; partner base → negotiated → procurement → client selling; versioned, negotiation history, maker-checker approval by Central Admin, like-for-like comparison, partners never see client selling) — `partner-network.test.ts`
- [x] P-5 quote lines from rate versions (`test/quote-service-lines.test.ts`)
- [x] **P-6 Typed service work orders** (`SWO-` IDs; design / printing / installation / site condition / monitoring / maintenance; issued by Admin/Ops only to a vendor Active in the matching partner category; partner accepts / rejects with reason / starts / completes; another partner's ID → 404; client → 403; every status change audited; vendor `WO-` untouched) — `service-work-orders.test.ts`
- [x] **P-7 Creative → printing → QC → dispatch** (`CRV-` artwork versions per booking, uploaded by Admin/Ops, approved or rejected with reason by the booking's client or Admin; printing can't start unless the latest version is approved or Admin records an exception with a reason; QC pass/fail with photos after printing; dispatch only after QC passes; installation can't start until printing QC passed for every site) — `service-work-orders.test.ts`
- [x] **V10 Vendor external booking records** (VBCC Basic §4.1 / Stage 8 / T27: `XBK-` records block the same marketplace days in the availability transaction; conflicts with OOHRENA holds/bookings → 409; edit with reason + history, cancel with reason; another vendor → 404; accounts read-only, field 403; CSV export logged; block status Maintenance / Not available; dashboard today-status) — `external-bookings.test.ts`
- [x] **P-8 Installation proof (Layer 1)** (`INS-` before/after photo set per site with installer name, mobile and quantity; minimum photo counts and GPS distance in system settings; the same file at another site or layer → 409 and logged; GPS missing / far from site / near-duplicate photo flagged, and approving a flagged set needs a reason; Admin approves the set or asks for correction with a reason; a correction is a new set that keeps the old one; single-file upload refused for the installation slot) — `installation-proof.test.ts`
- [x] **P-9 All Clear (Layer 2)** (`ALC-` task per campaign × site opened on Layer 1 approval, owed by `allClearVendorFor()`; fresh photos only — any Layer 1 or earlier All Clear photo → 409, logged; Appendix H checklist + named declaration, a failed item needs remarks; GPS flags; Admin/Ops verify (reason needed with a failed check or flag) or send back with reason; Admin can record for an owner not on OOHRENA with a reason; `all_clear_sla` job: reminders `proof.layer2.reminder_days_before`, due → Overdue, Overdue for `proof.layer2.escalate_after_days` → Escalated + `missing_proof` issue; a late report is accepted and stays marked late; verifying closes the issue) — `all-clear.test.ts`
- [x] **Idempotency-Key** on booking creation and payment / payout / refund recording (key reserved before the request runs, stored response replayed for 24 h, same key with a different request → 409 `IDEMPOTENCY_CONFLICT`, a failed request frees the key; web sends `book-<quoteId>` and one key per payment form) — `idempotency.test.ts`
- [x] **P-10 Independent monitoring (Layer 3)** (`monitoring` service work order to an Active monitoring partner; issuing it to an organisation that installed any of the sites — media work order vendor, installation partner or Layer 1 uploader — is 409 `CONFLICT_OF_INTEREST` and logged, and the reverse; `MON-` inspection per work order × site with the Appendix I checks, severity, findings, reinspection flag + reason, inspector name, ≥2 fresh photos (any photo already used as evidence → 409), GPS flags; outcome Satisfactory / Issues found until Q-03; the work order can't be completed until every site has a report; Admin/Ops verify (reason with a GPS flag) or send back with a reason, and a report sent back can be corrected after completion) — `monitoring.test.ts`
- [x] **F-1 Exceptions + Admin final verification** (Issue records triaged by Admin/Ops: site, **mandatory** flag that blocks final verification, client-visible text, cost responsibility, reason — audited; Blueprint §16.1 exception types added; corrective work is a P-6 service work order linked to the exception (same Active-partner and independence checks), and the exception can't be resolved while it is open; an escalated All Clear opens a mandatory exception for the site; per-campaign site summary L1/L2/L3 + open mandatory exceptions; Layer 3 required per campaign with a reason (D-08); final verification only when every site is complete, else 409 `VERIFICATION_INCOMPLETE` with blockers; Super Admin override needs a reason and writes an `Override` row (D-11); the basis is stored; the client sees their own summary with client-safe text only) — `final-verification.test.ts`
- [x] **F-2 Campaign Completion & Digital Proof Report** (each generation is a new immutable `PRR-` version with an Appendix K snapshot built only from records — cover, campaign summary, site index, per-site creative / printing QC + dispatch / Layer 1 set, installer, GPS label, photo counts / Layer 2 / Layer 3, client-visible exceptions + corrective work, Admin verification, finance summary, client acceptance — and its SHA-256; stamped INCOMPLETE with the reasons until Admin final verification; PDF download for the campaign's client and staff only (other client → 404), every download audited; the client accepts or asks for a revision (with remarks) on the latest complete version, once) — `proof-report.test.ts`

### Master MVP Developer Blueprint v1.0 gaps (Dec 2026)

- [x] **Territory Zone + Area** (Ch. 20: State → Zone → District → City → Area; Orai/Jalaun → Bundelkhand by default, Admin may name any zone; areas can be added under built-in cities; duplicates by key) — `location-master.test.ts`, `geo.test.ts`
- [x] **Duplicate payment reference blocked** (T-048: a reference used by a live payment in the same direction is refused with `DUPLICATE_REFERENCE`, ignoring case, spaces and dashes; also on edit; freed once the entry is rejected) — `finance.test.ts`
- [x] **Permit expiry** (Ch. 5.4, T-018, T-019: `AssetPermit` kept beside the listing — VBCC untouched; vendor declares number, authority, dates and an encrypted document, a renewal needs a new document; holds, bookings and listing approval are refused past the expiry with `PERMIT_EXPIRED`; daily job reminds vendor + Admin at 60/30/7 days (setting), then on expiry alerts and opens one `site_unavailable` exception per running booking; Admin → Permits lists expiring/expired) — `permit.test.ts`
- [x] **Site GPS capture** (Vendor Blueprint V1.9 / AT-INV-04, Master §4.6: `SiteGps` kept beside the listing — VBCC untouched; the vendor captures the pin on a device at the site — a fix worse than `gps.max_accuracy_m` (20 m) is refused — or says it was entered by hand; road name, road type, side of road, visible-from distance; submit needs the GPS declared; a typed pin, or a device fix more than `gps.photo_pin_max_m` (50 m) from the listing pin, shows "GPS field check pending" and blocks Approve until Admin records a field check with a note (audited); moving the pin later needs a new check) — `site-gps.test.ts`
- [x] **Listing statuses Correction Requested + Expired** (D8 / Master §4.4, §5.2: Admin sends a pending listing back with a note — the vendor sees it, edits, adds photos and resubmits; the daily permit job moves an approved listing whose permit lapsed to Expired — out of search, running bookings untouched and raised as before — and the vendor resubmits after uploading the renewed permit; every change in history + audit; existing status names kept) — `listing-status-d8.test.ts`
- [x] **Site photo types** (D8 / Master §5.1: each listing photo can be tagged Day / Night / Near / Far — on upload or later, audited, in the listing history, locked while in review; submit asks for the kinds in setting `photo.required_kinds` plus Night for a lit site if `photo.night_required_if_lit` — both empty/off until the owner decides D9) — `photo-kinds.test.ts`
- [x] **Verifier console** (Vendor Blueprint V1.13 / AT-INV-07…09: `AssetVerification` rounds kept beside the listing — VBCC untouched; Admin → Verify listings shows pending listings by SLA due (`verifier.sla_days`) with risk flags (new vendor, typed GPS pin, possible duplicate), the vendor's declared data beside the photos, GPS, permit and owner; a verifier (admin or verifier role) opens a desk or field round, marks photos / location / size / permit / owner Pass or Fail (a Fail needs a note), and approves only when all pass — the listing goes through the same approval gates and the round stores the re-verification date (`reverify.cycle_days`); reject / correction need a code from `verifier.reject_reasons` and a comment the vendor sees; one open round per listing, only its verifier can work on it; a verifier on the vendor's team, sharing its contact, or who edited the listing is refused (409); the old one-click Approve cancels an open round and is refused when `verifier.checklist_required` is on (D10–D12 wait for the owner)) — `verifier-console.test.ts`
- [x] **QC quantities, reprint, dispatch only accepted quantity, delivery confirmation** (Ch. 13, T-034, T-035: printing work orders may carry a piece count; QC records accepted/rejected pieces (pass / partial / fail), rejected pieces get a linked reprint work order automatically, dispatch can never exceed accepted pieces, delivery confirmation needs receiver + photo + optional damage note; work orders without a count keep pass/fail) — `qc-quantities.test.ts`
- [x] **Campaign closure rule** (D-10: Admin → Verification → Closure lists six checks read from records — final verification, no open mandatory exception, booking completed, finance reconciled (reconciliation checks pass, no unverified payment, nothing owed either way), COMPLETE report issued, client accepted or the `dispute.window_days` window elapsed without a revision request; close is blocked with the reasons unless Admin overrides with a reason (Override row + audit); closing also closes the completed booking) — `closure.test.ts`
- [x] **Listing approval needs ownership/authority** (T-015: approval is refused until the P-2 site-ownership declaration exists, isn't rejected and, for a third-party owner, the authorisation hasn't ended) and **installation proof minimums** (T-039: 2 before / 3 after by default, settings; T-040: every rejected set is kept, correction cycles are counted and the third opens one installation exception for Admin) — `blueprint-checks.test.ts`
- [x] **Upload retry on poor network** (T-059: Layer 1, All Clear and monitoring uploads carry an Idempotency-Key; the web retries a dropped or gateway-timed-out request up to 3 times with backoff and the same key, so a retry never stores a second record) — `blueprint-checks.test.ts`, `apps/web/src/lib/api.test.ts`
- [x] **Re-verification of live listings** (Vendor Blueprint V1.17 / AT-INV-11, AT-INV-12: `AssetReverify` kept beside the listing — VBCC untouched; every approval sets a due date `reverify.cycle_days` (90) ahead; the daily `reverify_reminder` job reminds the vendor at `reverify.reminders` (30/14/7/1) days, once each per due date, then moves an approved listing past its date to Expired — out of search, running bookings untouched, open round cancelled, vendor + Admin/Ops/verifiers told; the vendor asks for re-verification after updating photos / permit and the listing stays live; Admin asks with a reason (buyer complaint) from Admin → Listings; verifiers work a Re-verification queue in the console where a round approves (new cycle) or asks for correction (date kept); older listings get their first date only when Admin starts it — D13) — `reverification.test.ts`
- [ ] 16 Admin roles (Ch. 3, Appendix B) — waits for Founder decision D-11

### Founder Phase-1 gap register (13 Dec 2026) — status in `docs/PHASE1_GAP_STATUS.md`
- [x] **G-02 All Clear deadline (Founder D-07)** (due `proof.layer2.window_days` = 10 calendar days from the day the approved installation proof was uploaded, never already overdue when approved late; `POST /all-clears/:id/deadline` with a reason: Admin/Ops extension within `proof.layer2.max_extensions` × `proof.layer2.extension_max_days`, beyond it Admin-only override (Ops 403); overdue → due again with fresh reminders; history on the case, audited `allclear.extend` / `allclear.deadline_override`; vendor notified; limit = Founder C-09, decision D14) — `all-clear.test.ts`
- [x] **G-15 Notification retry** (failed email/SMS retried after `notifications.retry_minutes` = 5 / 30 / 120 min by job `notification_retry`, then left failed; `attempts`, `lastAttemptAt`, `nextAttemptAt`, `attemptLog` on each row and in `GET /notifications/delivery`; message text kept only while a retry is due; invite / password reset / OTP / email-verify never stored or retried; SMS provider still open — Founder C-13) — `notification-retry.test.ts`
- [ ] **G-01 advance before booking** — waits on owner decision D15
- [x] **G-13 cancellation stages** — built 24 Dec 2026 (D16); the % wait for the CA
- [ ] **G-17 production finance switch** — waits on owner decision D17
- [x] **G-08 Ownership document, verified before approval** (`POST /asset-ownership/me/:inventoryId/documents`, kind `ownership_document`, AES-256-GCM, max 5; verify needs a document (409); listing approval needs a verified declaration (409); new document → back to declared; changed owner / authorisation clears documents; Verifier/Ops/Auditor/Admin may open them, logged `asset_ownership.document.view`; vendor upload on Site Ownership, staff see document links and Verify is disabled until one is attached) — `ownership-document.test.ts`
- [x] **G-14 Closure: Founder's eight conditions (D-10)** (closure checklist rows in the Founder's order: work orders completed — vendor work orders done and no open service work order; Layer 1 proof approved every site; All Clear verified every site; monitoring verified where the campaign requires it; every exception resolved (stricter than the old "no open mandatory" row, kept only for old closure records); finance reconciled; complete proof report issued; client acceptance or `dispute.window_days` elapsed; plus Admin final verification and booking period; the checklist labels them D-10.1 … D-10.8; window start = report issue until Founder C-08) — `closure.test.ts`

### Fix list of 13 Dec 2026 (live app test) — details in `docs/HANDOFF_REMAINING_TASKS.md`

- [x] F1 running commit on health + Admin → System; proof reports under Reports — `proof-report.test.ts`, `foundation.test.ts`
- [x] F2 disk storage refused on Render; missing-files check — `storage-guard.test.ts` (Render setting change still needed)
- [ ] F3 Atlas backups + restore drill (hosting step)
- [x] F4 approved-quote queue, past-validity booking refused, "Quote approved" on the inquiry — `quote-to-booking.test.ts` (D-02/D-03 open)
- [x] F5 booking work orders listed with service work orders — `quote-to-booking.test.ts` (partners to approve)
- [ ] F6 rate cards — appear once a partner is approved
- [x] F7 pilot cities from rollout data; undeclared live sites list; suspect-listing script — `live-data-checks.test.ts`
- [x] F8 settings drift + remove unknown keys — `live-data-checks.test.ts`
- [x] F9 Finance bank-verification queue — `finance.test.ts`
- [x] F10 refunds list matching the count — `finance.test.ts`
- [x] F11 one 10-digit mobile rule — `packages/shared/src/mobile.test.ts`
- [ ] F12 required KYC documents — waits for the Founder's list
- [x] F13 exception when a booking starts with nothing installed — `start-alert.test.ts`
- [x] P2 small UI fixes #13–#20, #27–#31

### Local real-life test of 23 Dec 2026 (branch `fix/ux-round-dec23`)

Full chain clicked locally (visitor → client quote → Admin quote → booking → work order → Finance invoice + maker-checker payment → vendor acknowledge; Admin password reset → temporary password with spaces → forced change; vendor new listing → permit + owner → verifier approve with GPS note). All guards held. Fixed:

- [x] U1 table action buttons hidden off the right edge at laptop width — `DataTable` pins the `actions` column (`data-table.test.tsx`)
- [x] U2 "Sign in" from the quote form lost the listing, filters and typed form — returns to the same page and restores the draft once (`lib/quote-draft.ts`, `quote-draft.test.ts`)
- [x] U3 Admin → Bookings had no way into a booking — booking ID + "Open" go to the inquiry's booking card (work orders, payment, reschedule, cancel)
- [x] U4 quote form gave no warning for already-booked dates — warning from the availability calendar (`takenDays`)
- [x] U5 client quote dialog had no PDF; print page PDF used a relative `/api/v1` URL (broken on the hosted site) — both use `assetUrl`
- [x] U6 cosmetic: proof schedule ISO dates, raw "self" in the verifier console, repeated locality/city in the address (`addressLine`, `format.test.ts`), raw Ownership / Illumination options
- [x] Owner: D45 (listing on the marketplace before an approved media rate) and D46 (booking "Live" before its start date) decided 24 Dec 2026 — built on `feat/d45-d46-owner-decisions` (Price on request + Needs a rate; Confirmed until the start date, job `booking_start`)

### Full test round of 24 Dec 2026 (branch `fix/test-round-dec24`)

Full `npm test` on `main` (API 501, web 30, shared 59 with `TEST_MONGODB_URI`), typecheck, lint, both builds, E2E script (122/122 steps + 41/41 checks, then 99/99 + 41/41 after the fixes). Browser: M26 (23 Dec fixes) passed locally at 1024 px; the live web bundle already has them (booked-date warning, quote draft). Then every sidebar screen of 13 roles opened by a script that flags raw codes, ISO dates, `undefined`, error text, stuck loading and sideways scroll, at 1024 px and for the main roles at 375 px. Fixed:

- [x] T1 Admin → Inbox showed dates as `2027-01-23` and sources as `growth partner` — date range and `LEAD_SOURCE_LABEL` (shared); same label on the lead page
- [x] T2 Reports → By source showed `growth_partner`; audit log Role column showed role codes — labels
- [x] T3 Client → Payments (due, paid on), vendor payables ("Due by"), Reports due dates, All Clear "now due" toast, client overview "Valid until" showed ISO dates — "31 Dec 2026"
- [x] T4 Client → a booked quote stayed "Approved" with "OOHRENA is confirming the booking"; the "Booked" filter never matched — the list shows **Booked** and the dialog says "Booked as BK-…"
- [x] T5 Auditor → Service Work Orders: booking work orders answered 403, then "Couldn't load" — the section shows only to roles that can read deals
- [x] T6 Auditor (read-only) saw the Location Masters "Add location" form — shown only with `settings.manage` (the API already refused)
- [x] T7 Admin → System scrolled sideways at 1024 px (long setting values) — values wrap
- [x] T8 Phones (375 px): Client Overview and Vendor Overview scrolled sideways (a responsive grid without a base column grows to its widest line) — `grid-cols-1` added to 101 such grids; also booking work order rows, settings rows, long table filter selects, vendor bank status pill
- Live: early photos still answer 404 (known, improve #9 in `docs/DEVELOPER_WORK_LIST.md`); photos uploaded on 22–23 Dec load.

### Go-live work of 24 Dec 2026 (branch `fix/go-live-dec24`)

- [x] G-L1 public city list empty on the live site (only the Admin's own location entries were matched) — built-in India master plus those entries (`test-report-p2.test.ts`)
- [x] G-L2 `npm run smoke` — launch-morning checks without a login (`apps/api/scripts/smoke-live.mjs`, runbook §6)
- [x] P4-5 load test — `apps/api/scripts/load-test.mjs`, `docs/P4_LOAD_TEST.md` (local run passes D36's suggested marks)
- [x] D41 price model decided 24 Dec 2026 and built (`feat/d41-fee-only-pricing`): client rate = negotiated rate, only the 5 % platform fee
- [x] D47 decided 24 Dec 2026: printing / installation keep their margin as now (D41 is media only) — no code change
- [x] G-L3 `npm run rehearse` — the first day of a production on an empty database: built API in production mode, first Admin, staff by invite email, sign-ups, KYC, city, whole campaign; also in CI (`apps/api/scripts/launch-rehearsal.mjs`)
- [x] G-L4 A mail server that doesn't answer held an inquiry for 90 s and a KYC / listing approval for 30 s, and emails left before the change was saved — now after the commit, at most half a second, the rest in the background, retried after a restart (`mail-delivery.test.ts`)
- [x] G-L5 Production doesn't start on a testing database, without a database name or without `CORS_ORIGINS`; the Vercel build stops without `API_PROXY_ORIGIN` (`startup-checks.test.ts`)
- [x] G-L6 `render.production.yaml`; `npm run smoke` checks the website → API way and `TRUST_PROXY`; with `REDIS_URL` page calls no longer use up the sign-in limit
- [x] G-L8 Listing photos go up one per request, each saved and shown as it lands: ten phone photos in one request could outlast the web host's 120 s and lose them all (`photo-upload.test.ts`)
- [x] G-L9 Photos over 4.5 MB were refused on the live site (413): `/api` ran through a Vercel function in the USA. It is now the first rule of the Vercel build (`npm run check:vercel -w @oohrena/web`, also in CI). Live, 25 Dec 2026: 5 and 8 MB reach the API, an upload that takes 200 s isn't cut, a call takes ~230 ms instead of ~760 ms
- [x] G-L7 `TRUST_PROXY` is 3 in both Blueprints (Render's edge and inner proxy, then Vercel). With 2 the API took Vercel's address for the visitor's: 300 calls and 10 sign-ins a minute for the whole site together. Live, 25 Dec 2026: every visitor has their own limit, a made-up address through the website isn't believed; calls straight to the API's host also count per connection (`foundation.test.ts`)
- [x] D42 decided 24 Dec 2026: a separate production
- [x] G-L10 The documented database role listed 44 of the app's 81 collections, and the API could not start with it. It is now made from the models (`npm run -s db:role -w @oohrena/api`), the rehearsal and CI run as that user, and production refuses a role that lacks a collection (`db-role.test.ts`)
- [x] G-L11 Files and backups in Cloudflare R2: the app sent an encryption header that R2 lists as not implemented, and the SDK a checksum trailer for backups; neither is sent any more (R2 encrypts by itself). The rehearsal keeps all files and the backup in a pretend R2 that refuses both (`bucket-storage.test.ts`, `scripts/fake-r2.mjs`)
- [x] G-L12 Every page loaded the vendor's photo as the phone made it (3 to 8 MB each, so over 50 MB for 15 sites). Every stored photo now also comes in 320, 640 or 1280 dots width (`?w=`, `lib/send-file.ts`), upright and without the phone's data; public pages get only such copies, the photo itself opens for its vendor and the reviewers (`photos.test.ts`; `npm run smoke` checks it live)
- [x] G-L13 The "similar photo" flag compared the bytes of the file, not the picture, so it only ever found an identical file (which is refused anyway). It now compares what the photo shows (`lib/phash.ts`): a copy sent over WhatsApp, made smaller or brighter, or cropped a little is flagged on proofs and listings, a different photo isn't (`photos.test.ts`). Photos uploaded before 25 Dec 2026 keep their old number and never match
- [x] G-L14 A few vendors sending proof sets at the same moment could fill the 512 MB of the smallest server. Uploads handled at once take at most 150 MB together, the next one waits; three photos are worked on at once (`lib/turns.ts`)
- [x] G-L15 12 survey photos or 20 task files chosen together were refused after the tenth; every upload now takes as many files as its screen lets a person choose (`survey.test.ts`, `tasks.test.ts`)
- [x] G-L16 The rehearsal takes place in Orai, the launch city, and goes on after the campaign with the work of the other modules: employees, a task with a phone photo and its review, the daily report, a sales lead up to the registered vendor, a site survey, a support ticket, training, an agreement and a vendor's own booking (`scripts/daily-work.mjs`, `scripts/test-place.mjs`)
- [x] G-L17 A wrong task, lead or quote number showed its "not found" only after 8 seconds, because the website asked four times. A clear answer of the server now shows at once; only a broken connection or a server fault is tried again (`router.tsx`, `ask-again.test.ts`)
- [ ] Owner: open the accounts for production (`docs/PRODUCTION_SETUP.md` §4), D36 official load numbers, the mailbox behind `privacy@oohrena.com`; hosting per `docs/PRODUCTION_SETUP.md` §4

---

### Cancelled, moved and closed campaigns, 25 Dec 2026 (branch `fix/cancel-closes-work`)

- [x] C1 Cancelling a booking left work behind: partner orders, orders already installed, proof dates, All Clear tasks and the campaign stayed open, and All Clear reminders went on — `cancel-closes-work.test.ts`
- [x] C2 Approving an installation proof after the cancellation opened a new All Clear task
- [x] C3 Partners weren't told to stop; staff weren't told which work had begun (names only — nobody is paid by itself, D50)
- [x] C4 Rescheduling left the campaign, installed work orders, proof dates and partners' due dates on the old days; Campaigns → By stage and the client's tracker kept the days of the inquiry
- [x] C5 A cancelled booking showed the full campaign's commission, service fee and GST in the reconciliation and Reports → Revenue; now its fee (before GST), the GST inside it and the cost of work done — `finance.test.ts`, `reports-notifications.test.ts`
- [x] C6 Credit note: "GST Adjustment" was the GST of the fee, not the GST given back — `company-details.test.ts`, `deals-finance-hardening.test.ts`
- [x] C7 Closing a campaign took it out of Reports → Revenue, the funnel and the Growth Partner's commission, and moved the client's tracker one step back — `reports-notifications.test.ts`, `security-auth.test.ts`
- [x] C8 Reports → Revenue counted a cancelled booking's fee but not the cost of the work done for it; the margin now agrees with the booking's reconciliation, and "Cost of cancelled campaigns" has its own tile and column — `finance.test.ts`
- [x] C9 The client's campaign report of a cancelled booking asked for the unpaid part of the full invoice; it now shows the cancellation fee and the refund due — `reports-notifications.test.ts`
- [x] C10 Every PDF: text after a list of amounts began in the middle of the page and ran off it, a row was split over two pages, and each page's footer added an empty page — `pdf-layout.test.ts`
- [x] C11 PDFs: "→" was printed as "!’" and one Hindi letter spoiled the rest of its line. Our own texts say "to", "₹" is "Rs.", other scripts are a "?" (printing Hindi names needs an embedded font: not built) — `pdf-layout.test.ts`
- [x] C12 The campaign report called photos of the finished display "before"; it uses the names of the other screens. A partner order's due date is shown as a day, without "05:30"
- [x] C13 `partner-network.test.ts` failed when the clock's milliseconds happened to contain the price it looks for
- [x] C14 Partners (printing, installation, monitoring) got no e-mail when an order was issued to them or cancelled, and nobody was told when a partner rejected one — `service-work-orders.test.ts` (branch `feat/partner-order-message`)
- [x] C15 Proofs and Approvals didn't say that a waiting photo set belongs to a cancelled booking. Now the photo set, the single photo and the monitoring report show "Booking cancelled" there and under Monitoring; staff approve or reject (the photos stay for a person to decide, since they may mean pay: D50). A refusal asks the vendor for no new photos: no email, no exception (`cancel-closes-work.test.ts`, 26 Dec 2026)

**Client staging test, 30 Dec 2026** (LD-2026-000020 / CMP-2026-000020; branch `fix/client-staging-dec30`)

- [x] S1 A refused approval didn't say where to verify the site ownership. The error now carries a link to that listing under Site Ownership (also in Verify listings), and every listing row shows the ownership status (not declared / no document / to verify / verified / rejected / authorisation ended) — `ownership-document.test.ts`
- [x] S2 The approve dialog names an open duplicate flag and says that it doesn't block approval. D52 (owner, 30 Dec 2026): it stays a warning
- [x] S3 A rate waiting for approval shows who can approve it, or that a second Admin is missing. Approvals shows the amount, who can decide the viewer's own requests, and how many of them wait — `media-rates.test.ts`
- [x] S4 The quotation form showed a total without the media rent. While a site has no approved media rate there is no total and no draft, with a link to that rate (the API already refused such a draft with 409, `quote-media-rates.test.ts`)

### UAT practice round, 26 Dec 2026 (branches `fix/vendor-team-invite`, `fix/uat-dec26`)

All 88 UAT cases and the 122 browser cases (`docs/CLAUDE_DUET_TEST_PROMPT.md`) gone through by the development team in a real browser on the practice system (`npm run rehearse -- --stay`, Orai, every role signed in, second city Jhansi opened on the way). Results, record IDs and the defect log: `docs/uat/OOHRENA_UAT_SHEET.xlsx`. The official UAT by the Orai team is still open. The numbers D-… are those of the sheet's defect log.

- [x] D-001 Issues and listing history showed `USR-…` instead of names to Operations, City Managers and Verifiers — `execution.test.ts`, `price-on-request.test.ts`
- [x] D-002 One bank account number that can't be read hid Finance's whole list (500); it is marked now and the vendor enters it again — `finance.test.ts`
- [x] D-003 Vendor review: Approve looked possible before the PAN and the required documents were there
- [x] D-004 A new quotation didn't show the "Valid until" date it would get
- [x] D-005 "Approved, waiting for booking" didn't say that a site still waits for the vendor — `booking-vendor-confirmation.test.ts`
- [x] D-006 Listings couldn't be filtered by Draft
- [x] **D-007 (blocks launch) Every invited vendor team member got the same password, written in the source** — own link by email now, the old password opens no account (`vendor-rbac.test.ts`), live since 26 Dec 2026
- [x] D-008 Approving a listing asked for a client price, and a later approval could put another price in place of the approved media rate — `price-on-request.test.ts`
- [x] D-009 "Not allowed" on a lead page came only after seconds
- [x] D-010 The vendor's own page didn't mark a possible duplicate — `test-report-p1.test.ts`
- [x] D-011 Audit log: names, before / after and search by record number were missing — `audit-chain.test.ts`
- [x] D-012, D-020 A figure on the Overview opened the whole list; now every counted figure opens the same records
- [x] D-013 No way to sign out everywhere; Account & Security has Signed-in devices → Sign out everywhere
- [x] D-014 The check of the audit chain called two entries of the same moment tampering — `audit-chain.test.ts`
- [x] D-015 Refusals for a role weren't in the audit log, only refusals for another city — `foundation.test.ts` (`access.denied`)
- [x] D-016 Employee history showed IDs instead of names — `employees.test.ts`
- [x] D-017 A vendor whose KYC was turned down before the eight steps were finished didn't see the reason — `onboarding.test.ts`
- [x] D-018 Listing history kept no reasons — `listing-status-d8.test.ts`, `reverification.test.ts`
- [x] D-019 "Export CSV" of a table was made in the browser without a log entry, and formula-like names were saved as they were — `reports-notifications.test.ts`, `data-table.test.tsx`
- [x] D-021 Marketplace cards didn't show the size of the board — `format.test.ts`
- [x] D-022 On a vendor's page the menu marked "Overview" instead of "Vendors"
- Not a fault, for the owner to think about: final verification isn't held up by a client's issue that nobody has looked at yet (only one marked mandatory does); the closure checklist does count it.

## 0. Acceptance tests (MVP doc §4) — where each stands

| Test | Covered by | Status |
|------|-----------|--------|
| T-01 Vendor registration & KYC approval | `apps/api/test/vendor-inventory.test.ts` | Done |
| T-02 Inventory upload & admin approval | `vendor-inventory.test.ts` | Done |
| T-03 Public discovery by location | `availability-search.test.ts` | Done |
| T-04 Date-wise availability | `availability-search.test.ts` | Done |
| T-05 Double-booking prevention | `availability-search.test.ts` | Done |
| T-06 Inquiry submission & unique Lead ID | `availability-search.test.ts`, `quotes-bookings.test.ts` | Done |
| T-07 Admin vendor assignment | `quotes-bookings.test.ts` | Done |
| T-08 Quotation creation & client approval | `quotes-bookings.test.ts` | Done |
| T-09 Booking & Work Order generation | `quotes-bookings.test.ts`, `booking-vendor-confirmation.test.ts` | Done |
| T-10 Campaign proof upload & verification | `execution.test.ts` | Done |
| T-11 Client payment & vendor payable reconciliation | `finance.test.ts`, `daily-reconciliation.test.ts` | Done |
| T-12 Client campaign report generation (PDF/CSV) | `reports-notifications.test.ts` | Done |
| T-13 Role-based access & API security (all 5 roles) | `role-matrix.test.ts`, `security-auth.test.ts` | Done |
| T-14 Audit logs & backup restoration | audit: `foundation.test.ts`, restore: `backup-restore.ts` | Done |

The MVP is accepted only when all 14 pass **on staging** with evidence (screenshots, API responses, log entries).

---

## A. Module 9 — Reporting, Notifications & Audit Trail

Doc §Module 9. Reuse `apps/api/src/lib/pdf.ts` (`renderPdf`) and the CSV pattern in `services/finance.ts` (`reconciliationCsv`).

- [x] **A.1 Report exports log.** Model `report_exports` (`exportId, report, params, requestedBy, role, format, at`). Write one row for **every** report/audit/reconciliation export (also change the existing `finance.export` in `routes/finance.ts` to use it). Exports require the relevant permission.
- [x] **A.2 Client campaign report** — `GET /api/v1/reports/client-campaign/:campaignId?format=json|csv|pdf`. Client: own campaigns only (other → 404); Admin/Finance: all. Contents: booking + items + dates, work orders and statuses, **verified proof only** (thumbnails via signed URLs in JSON, listed in PDF/CSV with type, server upload time, GPS label), issues and resolutions, spend (invoice total, received, balance). Replace the demo `apps/web/src/routes/print.dossier.$campaignId.tsx` with a button on the client "Proof & updates" dialog that downloads PDF/CSV. **T-12:** compare report numbers with booking, proof and payment records in a test.
- [x] **A.3 Vendor performance** — `GET /api/v1/reports/vendor-performance` (Admin, Finance): per vendor — hold-confirmation response time (`availability_requests.respondedAt − requestedAt`), proof timeliness (uploaded vs `proof_schedule.dueDate`), proof rejection rate, issues raised against them, work-order completion rate, listings approved/rejected.
- [x] **A.4 Funnel** — `GET /api/v1/reports/funnel?from&to&source` (Admin, Finance): leads → quoted → won (booked) → completed, conversion %, by source. Test: numbers equal filtered list counts.
- [x] **A.5 Revenue** — `GET /api/v1/reports/revenue?from&to` (Admin, Finance): booking value, service fee, commission (subtotal − vendor cost), GST output/input, refunds; per month and per city/category. Use verified payments only for "received".
- [x] **A.6 Exceptions** — `GET /api/v1/reports/exceptions` (Admin, Finance): stale leads (new > 24 h), holds expiring < 12 h, overdue proof (`overdueSlots()`), unpaid/overdue invoices, payables due, open issues past due date, quotes expired without decision. Reuse the queries behind `GET /admin/dashboard`.
- [x] **A.7 Audit search UI + export** — admin/finance screen over the existing `GET /api/v1/audit-logs` (filters: user, entity, entityId, action, date) with CSV/PDF export (logged via A.1). Also log **views of sensitive records** and **logins** (logins are already audited).
- [x] **A.8 Notifications.** Models `notification_templates` (`templateId, event, channel email|sms|whatsapp, subject, body, approvedBy, active`) and `notifications` (`notificationId, userId, channel, template, status queued|sent|failed, sentAt, providerRef, error`).
  - A provider interface `send(channel, to, rendered) → providerRef` with a **console/log provider** for dev/test and real providers selected by env (e.g. SMTP/SES for email, MSG91/Twilio for SMS, WhatsApp Business API). Real providers need company accounts — mark them BLOCKED until the owner provides them; everything else must work with the log provider.
  - Fire on: lead created (admin + client), quote released (client), quote decision (admin), booking created (client, vendor), work order issued (vendor), hold request (vendor), proof rejected (vendor), proof verified (client), payment verified (client/vendor), issue raised/resolved, KYC decision (vendor), listing decision (vendor), overdue proof (vendor, admin — daily job `proof_overdue`: one message per vendor and per city with the whole list; only scheduled since 25 Dec 2026), booking rescheduled and booking cancelled (client, vendor, staff — 25 Dec 2026).
  - **Never** include bank details, KYC data or passwords in a message. Record delivery status per message. Endpoints: `GET/PUT /api/v1/admin/notification-templates`, `GET /api/v1/notifications/delivery` (Admin). Test: trigger lead/quote/booking events and assert rows + statuses.
- [x] **A.9 Reports screen** — replace demo `apps/web/src/routes/reports.tsx` with role-scoped tabs (client: own campaign reports; vendor: own performance; admin/finance: funnel, revenue, exceptions, vendor performance, audit) with PDF/CSV buttons.

## B. Module 10 — Security, Roles, Privacy & System (remaining)

- [x] **B.1 2FA (TOTP) for Admin and Finance.** Endpoints `POST /api/v1/auth/2fa/setup` (returns otpauth URI/QR, secret encrypted at rest), `POST /api/v1/auth/2fa/verify`. When enabled, login returns `2FA_REQUIRED` and a short-lived pending token; the session is issued only after a valid code. Recovery codes (hashed). Use a maintained TOTP library. Make 2FA **mandatory** for admin/finance in production (config flag).
- [x] **B.2 Recent re-authentication for sensitive actions** (doc: "sensitive actions require recent re-authentication"): role change, override, KYC/listing decisions, payment verify, bank view, exports. Store `reauthAt` on the session; `POST /auth/reauth` with password (+2FA). Middleware `requireRecentAuth(10 min)`.
- [x] **B.3 Admin user management.** Today staff accounts can only be made with `npm run create-staff -w @oohrena/api` (see LAUNCH_GUIDE). Add `POST /api/v1/admin/users` (create named Admin/Finance/Growth Partner; invite email with set-password link), suspend/reactivate, list sessions + revoke, and a screen. Role change exists: `POST /api/v1/admin/users/:id/role` (reason required, audited, revokes sessions) — add UI.
- [x] **B.3a Central Admin password reset (23 Dec 2026).** `POST /api/v1/admin/users/:id/reset-password` (`users.password.reset`, Central Admin only, recent re-auth): one-time temporary password (14 characters, A–Z, a–z, 2–9, symbol) returned once, only its hash stored; all the person's sessions end; old invite / reset links stop working; lockout cleared; `mustChangePassword` makes every other endpoint answer `403 PASSWORD_CHANGE_REQUIRED` (public pages answer as for a visitor) until `POST /auth/change-password`; audit `admin.user_password_reset`; email notice `user.password_reset_by_admin`. Not for one's own account, a Founder (D44), a suspended account (409), vendors or clients (404). Screen: Users → Manage → Reset password, temporary password dialog; every workspace shows "Choose a new password" while the flag is set. Tests: `admin-password-reset.test.ts`.
- [x] **B.4 Account security flows.** Email verification + mobile OTP at registration (doc Module 1), forgot/reset password (single-use, expiring, hashed tokens; never reveal whether an email exists), change password (revokes other sessions), logout everywhere.
- [x] **B.5 Privacy & consent.** Public pages `/privacy`, `/terms`, `/confidentiality` with versioned text (owner/legal provides wording). Registration already records consent v1.0 (`consents` collection); when the version changes, ask users to re-accept on next login (`GET/POST /api/v1/consents` exist).
- [x] **B.6 Role-permission matrix test (T-13).** One test file that creates all five roles and calls a representative endpoint for every permission in `packages/shared/src/roles.ts`, asserting allowed/403, plus foreign-ID → 404 for object-level checks. Export the matrix as `docs/ROLE_PERMISSIONS.md` (generate it from `roles.ts`).
- [x] **B.7 Growth Partner portal** (doc: partners bring leads; access limited to own leads and earnings).
  - `POST /api/v1/partner/leads` (source `growth_partner`, `partnerId` = caller's GP id, client contact captured), `GET /api/v1/partner/leads` (own only, statuses, no prices beyond what the client sees), `GET /api/v1/partner/earnings`.
  - **Business decision needed from the owner:** the partner commission rule (e.g. % of service fee or of booking value on completion/payment). Don't invent it — add a config value and ask.
  - Replace demo `apps/web/src/routes/partner.tsx` and remove the demo `RequestQuoteDialog.tsx`.
- [x] **B.8 System pages.** `GET /api/v1/admin/system/deployments` exists (reads `system_events`). Write a `deploy` event from CI on each release (version, commit, time) and a `backup`/`restore` event from the backup job. Show them on an admin "System" screen with error-event counts.

## C. Finish remaining pieces of Modules 1–8

- [x] **C.1 Client profile screen** (API exists: `GET/PUT /api/v1/clients/me` — company, GSTIN, billing address, contacts). Billing address feeds the tax invoice.
- [x] **C.2 Printable quote** — replace demo `print.quote.$quoteId.tsx` with `GET /api/v1/quotes/:id?format=pdf` (client own / admin) using `renderPdf`.
- [x] **C.3 Tax invoice PDF** — `GET /api/v1/finance/invoices/:id?format=pdf` (Finance; client for own). Include GSTINs, HSN/SAC for advertising services (owner/accountant confirms codes), CGST/SGST vs IGST by place of supply (currently always CGST+SGST — confirm with the accountant and implement IGST for inter-state).
- [x] **C.4 Credit note** on cancellation after invoicing (links invoice, cancellation fee, refund; since 25 Dec 2026 also the client, the taxable value and the CGST + SGST or IGST given back). The CA still has to confirm it (D50).
- [x] **C.5 Weekly/periodic proof reminders** feed A.8 notifications; overdue proof already listed in admin "Proof verification" tab.
- [x] **C.6 Remove the demo store**: delete `apps/web/src/lib/store.ts`, `gst.ts` (+ test), `images.ts`, `assets/*.jpg`, the admin "Export/Reset demo data" menu in `AppHeader.tsx`, and the yellow demo banner in `__root.tsx` once A.9, B.7, C.2 and A.2 replace the last users. Search for `@/lib/store` — it must return nothing.
- [x] **C.7 Duplicate listing photo similarity** — duplicates are flagged by location (30 m, same category) and by photos that show the same picture (G-L13).

## D. Hardening

- [x] **D.1 Upgrade zod 3 → 4** (advisory GHSA-mrhx-c7xc-m3w5) in all three workspaces; mostly `errorMap`→`error`, `required_error`→`error`, `.flatten()` changes. Run the full suite.
- [x] **D.2 `npm audit --omit=dev` clean** (or documented, accepted exceptions).
- [x] **D.3 Object storage**: replace local-disk `lib/storage.ts` read/write with S3-compatible storage (S3 / Cloudflare R2 / GCS) — private bucket, server-side encryption, signed GET URLs; keep the same `saveUpload/readUpload` interface. Local disk is not acceptable for multi-instance or for backups.
- [x] **D.4 Rate limiting store**: `express-rate-limit` uses memory; with more than one API instance use a Redis store. Also per-account throttling on login is already in the DB (lockout).
- [x] **D.5 Web security headers**: Content-Security-Policy (allow self, the API origin, OpenStreetMap tiles, unpkg leaflet CSS, Google Fonts), `frame-ancestors 'none'`, HSTS, Referrer-Policy, Permissions-Policy (camera/geolocation self). API already uses `helmet()`.
- [x] **D.6 Structured logging**: replace `console.*` with pino (JSON), request id per request (return it in `X-Request-Id`), never log bodies of auth/bank/payment routes. Errors already write `system_events`.
- [x] **D.7 Production build of the API**: compile with `tsc` to `dist/` (currently `tsx` runs TS directly). Add `build` + `start:prod` scripts and use them in Docker.
- [x] **D.8 Lint clean** (`npm run lint -w @oohrena/web` — many existing formatting-only issues; run prettier once in its own commit).

## E. Deployment & operations (see `docs/LAUNCH_GUIDE.md` for the runbook)

- [x] **E.1 Dockerfiles** for `apps/api` (multi-stage, non-root user, `NODE_ENV=production`, healthcheck on `/api/v1/system/health`) and `apps/web` (containerised or Cloudflare Workers via Nitro deploy).
- [x] **E.2 CI** (GitHub Actions): on PR and push — `npm ci`, security audit (`npm audit --omit=dev`), typecheck, tests across workspaces, API production build, web production build, and lint.
- [x] **E.3 Staging environment** separate from production (own DB, own secrets, same config), seeded with test accounts and a dataset that exercises all 14 acceptance tests (`npm run seed:staging -w @oohrena/api`; refuses to run against production). The demo chain is created through the real API (`scripts/demo-flow.ts`, shared with `seed:demo`), so records always match the models; re-runs skip it.
- [x] **E.4 Backups & restore (T-14).** Scripted `mongodump` & `mongorestore` runner (`apps/api/scripts/backup-restore.ts`) recording system events on backup and restore.
- [x] **E.5 Monitoring**: health check on `/api/v1/system/health`, error logging to `system_events`, structured Pino logging with request IDs.
- [x] **E.6 The DB role** `apps/api/scripts/db-role.ts` (audit_logs insert/find only) — made from the models, so it is always complete (24 Dec 2026).

## F. Handover deliverables (MVP doc §6) — produce these files

- [x] `docs/SCHEMA.md` — every collection, fields, indexes, relationships (ERD diagram, e.g. Mermaid).
- [x] `docs/openapi.yaml` — every endpoint with auth, inputs, outputs, errors, examples (OpenAPI 3.1 specification).
- [x] `docs/ROLE_PERMISSIONS.md` — five roles × module/action with own/assigned/all scope (from `roles.ts`, see B.6).
- [x] `docs/IDS_AND_STATUSES.md` — ID formats and every status transition table (copy from `packages/shared`).
- [x] `docs/LAUNCH_GUIDE.md` — keep current (deployment, rollback, backup/restore, env vars).
- [x] Test accounts & seeded staging data covering T-01…T-14 (E.3: `apps/api/scripts/seed-staging.ts`).
- [x] Module-wise completion report in the doc's §7 format (`docs/COMPLETION_REPORT.md`) — one section per module.
- [x] Written confirmation that the company owns domain, hosting, repository, database and backups (`docs/OWNERSHIP_CONFIRMATION.md`).

---

## Re-verified open items (2026-11-22)

Earlier ticks above were too optimistic. Status after the deploy-readiness pass:

- [x] API production build runs (`node apps/api/dist/server.js`; esbuild bundles `@oohrena/shared`). Verified against a replica set.
- [x] Web builds for Vercel (`NITRO_PRESET=vercel`, `/api/*` rewritten to the API, see `docs/DEPLOY_VERCEL_RENDER.md`) and for a Node container (`apps/web/Dockerfile`).
- [x] Password reset / invite / email-verification emails have templates and an SMTP provider (`SMTP_URL`, required in production); `/forgot-password` and `/reset-password` pages exist. Staff invites no longer return the token outside development.
- [x] 2FA: `/2fa/setup` refused once enabled; mandatory enrolment endpoints `/auth/2fa/enroll/start|verify`; 5-attempt limit per challenge; OTP from `crypto.randomInt` with a 5-attempt limit; `REQUIRE_2FA_PRIVILEGED="false"` now really means false.
- [x] **Web: login handles `2FA_SETUP_REQUIRED`** (QR + key + recovery codes + 6-digit code). `REQUIRE_2FA_PRIVILEGED=true` can now be turned on for staging/production.
- [x] **Web: `/account`** — two-factor on/off, change password, profile.
- [x] **Campaign monitoring board** (Module 3): `GET /admin/campaigns` + admin Campaigns section.
- [x] **Creative files on work orders** (Module 7): `POST /admin/work-orders/:id/creatives`; vendor downloads.
- [x] **Admin IP controls** (Module 3): `ADMIN_ALLOWED_IPS` for Admin/Finance; blocked attempts audited.
- [x] **No `window.prompt`/`confirm`**: one `ask()` dialog; user suspend requires a reason (rule 7).
- [ ] **SMS provider** for mobile OTP (DLT-registered sender: MSG91 / Gupshup / Twilio). Until then `/auth/send-mobile-otp` returns 503 outside development.
- [x] (Done 24 Nov 2026: `npm run typecheck` is clean for web too.) **Web has 38 TypeScript errors** in screens added later (`Btn tone/size`, `Row label/value` instead of `k/v`, `exactOptionalPropertyTypes`). Some are visible bugs (blank System Health rows). Fix them, then add `"typecheck": "tsc --noEmit"` to `apps/web/package.json` so CI checks the web app.
- [ ] Written ownership confirmation (Module 10) — the business owner signs this; it cannot be ticked by a developer.
