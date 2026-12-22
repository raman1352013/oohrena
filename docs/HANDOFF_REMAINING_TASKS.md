# OOHRENA — remaining tasks (handoff for any coding agent)

Status on 2026-12-22 (D43): **Site GPS is optional** (owner decision D43, branch `feat/gps-optional-approval`). Vendors submit without site GPS; an Admin (Listings → Approve & list, or the verifier console) approves a listing whose site GPS isn't verified by giving a **GPS note**; the API answers `409 GPS_NOTE_REQUIRED` without one. The waiver is kept on `site_gps` (`waivedBy` / `waivedAt` / `waiverNote`), audited as `inventory.gps.waived`, shown as "Approved without a GPS check", and cleared by a later device capture. The listing's own map pin stays mandatory. Tests: `site-gps.test.ts`. Docs, manuals, Duet prompt, UAT script / sheet updated.

Status on 2026-12-22 (night, later): **P4-6 deliverables done** — `docs/deliverables/README.md` maps the Mandate's 29 documents (28 submitted; #18 load-test report waits for P4-5). Reference docs are generated from the code by `npm run docs:gen -w @oohrena/api` into `docs/generated/` (API catalogue 427 endpoints, RBAC 115 permissions, authority matrix, schema + ERD 81 collections, ID registry 46 prefixes, 11 workflows) — rerun after changing routes, models, roles or transitions. Fill-in UAT workbook `docs/uat/OOHRENA_UAT_SHEET.xlsx` (88 Mandate cases, 104 Duet manual cases, defect log, summary with formulas). Tester guide in Hinglish: `docs/TESTER_GUIDE_HINGLISH.md`. Next: P4-5 load test (D36), owner decisions D41 / D42.

Status on 2026-12-22 (late night): **P4-1, P4-2, P4-3, P4-4 done.** `docs/P4_ACCEPTANCE_REGISTER.md` (acceptance 1–16, the Mandate's 19-feature register, gates G1–G10, Go decision; management columns blank), `docs/P4_TEST_EVIDENCE.md` (CI + E2E evidence; all 88 Mandate UAT cases mapped: 70 automated, 3 E2E, 5 manual, 5 partly, 3 load tests not built, 2 people / hosting), `docs/P4_UAT_SCRIPT.md` (the 88 cases as screen steps for the Orai team), `docs/P4_SECURITY_REVIEW.md` (no critical / high; fixed CSV formula injection, web CSP `unsafe-eval`, `partnerId` validation, nested log redaction — `security-review.test.ts`). Source PDFs (Mandate, Scope Clarification) are in the owner's Downloads, not in the repo. Next: P4-5 load test (thresholds D36), P4-6 deliverables. After deploy: check the live web console for CSP errors.

Status on 2026-12-22 (night): **Developer improvements merged** (branch `chore/dev-improvements`, `main` = `3382690`, CI green on both jobs). CI now has a second job **End-to-end campaign** (`dev:api:memory` + `e2e-campaign.mjs`, fails on any failed step; results kept 14 days); actions on current majors; lint runs before tests; the MongoDB binary cache works. `npm run check` (typecheck + web lint + web tests) before every push; `npm run e2e` locally. Web lint: 0 warnings. `.gitattributes` keeps LF. `TEST_MONGODB_URI` runs the API tests on your own replica set (one database per file, dropped after) where the in-memory mongod hangs. New docs: `docs/PRODUCTION_SETUP.md` (services, monthly cost, set-up order; **D42** separate production) and `docs/CLAUDE_DUET_TEST_PROMPT.md` is now the manual browser test of every feature (25 modules). Still open: P3B-7 / P3B-8 / P3B-9, P4-1…P4-6, owner decisions D41, D42, D15, D16, D17, C-04, C-10, OD-11, D36; hosting (SMTP, buckets, backup, domain, staff logins).

Status on 2026-12-22 (evening): **CI green again** (`be67848`): `admin-access.test.ts` still expected the menu from before My day, so CI had been red since 21 Dec and the build / lint steps were skipped. **New docs:** `docs/DEVELOPER_WORK_LIST.md` (done / build next / blocked on the owner / improve / launch timeline — the short brief for a new developer) and `docs/CLAUDE_DUET_TEST_PROMPT.md` (full test run: automated, E2E script, browser per role, live with the owner signing in, refusal rules, report format = P4-1 evidence). `docs/LIVE_E2E_TEST_PROMPT.md` steps 1–2 now follow the listing rules (permit, owner + document, GPS, verifier, media rate).

Status on 2026-12-22 (later): **D40 decided** — the live database is the testing environment; no clean-up, test with new entries. **E2E script fixed** (`apps/api/scripts/e2e-campaign.mjs`): declares permit, owner + document and GPS before submit; local run with `api-memory-verify`: 99/99 steps, 41/41 checks, 11 sections (listing → partners → inquiry/quote/booking → invoice + maker-checker payment → creative/printing/QC → Layer 1 proof + All Clear → Layer 3 monitoring → exception → final verification + proof report + client acceptance → audit). **Training topics screen built** (Admin → Training, below the records, Admin / Operations only): add, edit with reason, switch off / on with reason. Still open: P3B-7 (OD-11), P3B-8 (needs the Mandate text for FND-005 / FND-003 / DIR-003 — the PDF isn't in the repo), P3B-9 (C-10), P4.

Status on 2026-12-22: **Go-live runbook** for the pilot launch in `docs/GO_LIVE_RUNBOOK.md` (Hinglish): go / no-go list, hosting (SMTP, bucket, backup, Atlas tier, domain, 2FA), staff logins (2 Admin + 2 Finance are required: media rates need a second Admin), live data clean-up, opening a city (readiness review), the per-site steps to a quotable listing, smoke test, first client, rollback. Live check (22 Dec): API on `66396c8`; only Orai is Public; all 13 public listings are test or demo data; `oohrena.vercel.app` serves an old separate site — the app is on `oohrena-kappa.vercel.app`. **Owner:** D40 (new clean database or clean the old one) and D41 (price model shown to clients). No code change.

Status on 2026-12-21: **Support tickets built** (branch `feat/p3b-support-tickets`, `support.test.ts`; collections `support_tickets`, `ticket_activity`). Admin / Finance → Support, Vendor → Support, Client → Support. Vendors, advertisers and employees raise `TKT-` tickets (support managers can type one for a caller with the vendor / client ID); Admin, Operations and City Managers assign it to a department (Employees → departments) and a person in it; the department head can reassign. Escalation goes to the department head, then up the reporting line; resolve needs a note; the raiser confirms (closed) or reopens with a reason; staff can close a resolved ticket without an answer, with a reason. Raisers never see internal notes or staff names. Hourly job `support_sla` (D39: 24 h to take up, 72 h to resolve). **My day built** (P3B-5, branch `feat/p3b-my-day`, `GET /my-day`, `my-day.test.ts`): Admin → My day is the first page for field and operations staff (tasks due today and overdue, today's visits, follow-ups, daily report, own tickets); roles with the command centre don't get it. **Site surveys built** (P3B-4, branch `feat/p3b-site-survey`, collection `site_surveys`, `survey.test.ts`): Admin → Site surveys; the field executive saves a draft with the site details, a device location and photos, then submits; a verifier / Admin / City Manager (never the surveyor) accepts or returns it. Accepting a new site creates the vendor's draft listing (INV-) with the photos and a SiteGps device capture by the surveyor; the vendor adds the permit and site owner and sends it for verification as usual. `toDoc` now lives in `services/inventory.ts`. **Rates linked to the agreement** (P3B-1b, branch `feat/p3b-agreement-rates`, `agreement-rates.test.ts`): approving a media rate records the vendor's agreement in force that day (`versions.agreementId`); the agreement screen and PDF list the rates approved under it. **Training records built** (P3B-6, branch `feat/p3b-training-records`, `training.test.ts`): Admin → Training and Vendor → Training; topics are added through the API (`POST /training/topics`, Admin / Operations) — a topics screen is still to do. **Still open:** P3B-7 emergency access (waits on Mandate OD-11, Founder approval of the design), P3B-8 security incidents + Founder risk / department view, P3B-9 photo age rule (waits on C-10), and P4 (test evidence, UAT script, security review, acceptance register, load test, documents). Owner to confirm D39 (support SLA 24 / 72 / 24 h).

Status on 2026-12-20 (late night): **Proof rules, vendor agreements and activation built** (branches `feat/p3-proof-rules`, `feat/p3b-agreements`). **Proof rules**: the approved minimums can't be set lower and nobody decides on their own evidence (`assertNotOwn`, `proof-rules.test.ts`). **Agreements** (Admin → Agreements, the vendor page, Vendor → Agreement; collections `agreement_templates`, `vendor_agreements`): text in versions, a second Admin approves, each agreement keeps its own copy, only the vendor's owner accepts. **Activation** (`vendor_activations`, key vendorId): Registered / Verified / Active, worked out again on every read; it blocks nothing yet. The real agreement text is still needed from the owner / legal. Browser check (21 Dec, local): text → second Admin approves → issue → vendor owner accepts → PDF → Activate → "Active Media Partner" all work. The seeded accounts have one Admin, so to approve agreement text locally first add a second Admin under Admin → Users (local dev shows the invite link). Next: P3B-3 support tickets in `docs/REMAINING_WORK.md`.

Status on 2026-12-20 (night): **Media rates and campaign stages built** (branches `feat/p3-media-rates`, `feat/p3-campaign-stages`). **Media rates** (Vendor → Rates, Admin → Media Rates; collection `media_rates`, key `inventoryId`): the vendor proposes or OOHRENA starts from the listing's rate, offers from both sides, Admin/Ops sets the negotiated and the client rate, a second Admin approves; every revision is a new version. **A listing without an approved rate in use can't be quoted**, so after deploying every live listing needs one; typed rates and vendor costs are refused, and the marketplace price follows the rate in use (job `media_rate_sync`). **Campaign stages** (collection `campaign_stages`): the `CMP-` ID exists from the inquiry on and the running campaign keeps it; each stage is read from the record that proves it, with its person and time; quoted printing without a printing work order is recorded by hand; closing checks that no stage is missing. Next: P3-6, then P3B in `docs/REMAINING_WORK.md`.

Status on 2026-12-20 (later): **Priority 2 — operational control built** (branch `feat/p2-operational-control`; `employees`, `tasks`, `crm` tests). New collections only, nothing in Vendor / Inventory changed. **Employees** (Admin → Employees): `EMP-` record beside the login, departments with their designations, reporting line without circles, exit that ends access at once and hands open work over (roles that need a second person wait in Approvals). **Tasks** (Admin → Tasks, Finance → Tasks): `TSK-`, the person who did the work can never review it, append-only history, encrypted evidence, hourly job `task_escalation` sends overdue / blocked tasks up the reporting line; finishing a task never changes the record it is about. **Daily reports**: figures counted from records, one per day, earlier text kept. **Sales leads** (Admin → Sales leads): `SLD-`, kept apart from client inquiries (`LD-`); follow-ups, appointments, field visits with device location and photos, consent, duplicate check, registration of a vendor (they set their own password and accept the policies from the link) or a client inquiry, conversion report. Whoever uploads a vendor's KYC papers can't approve that KYC. New staff IDs are covered by the city guard test. **Owner:** confirm D27–D31 (D29 consent text before live use). **After deploy:** Admin → Employees → add departments, then complete the listed staff logins; escalation needs reporting managers. Next: Priority 3 (`feat/p3-business-execution`), which waits on D15 and D16.

Status on 2026-12-20: **Management priority list, Priority 1 built** (plan `docs/MVP_PRIORITY_PLAN_20DEC.md`, branch `feat/p1-architecture-security`). Founder / Director / City Manager / Field Executive roles with a command centre (Admin → Overview) where every figure opens its records; one approval queue (Admin → Approvals); city limit per staff member enforced by one deny-by-default guard (`middleware/city-guard.ts`: **a new staff route stays closed for city-limited people until its city filter is written and the route is listed there**); every record linked to its `CTY-` city (Admin → Cities → Not linked); city manager and readiness review before a city opens; encrypted daily backup with a tested restore (`docs/BACKUP_RESTORE_RUNBOOK.md`); second city (Jhansi) set up by configuration only, tested end to end. Tests: `management-roles`, `city-scope`, `city-link`, `backup-restore`, `second-city`. Background jobs now run when they are due even if the server restarted, so daily jobs (permit expiry, re-verification, backup) really run every day. **Owner / hosting:** set `BACKUP_S3_BUCKET`; confirm decisions D19–D26; run the restore drill on staging.

Status on 2026-12-18 (later): **Local test round 1** (branch `fix/local-test-round1`, report `docs/LOCAL_TEST_ROUND1_18DEC.md`). Full chain clicked locally with every main role: inquiry → quote → booking → work order → installation proof → All Clear → invoice → maker-checker payment; all guards held (past date, proof before installed, reused photo, maker can't verify). Uploads and downloads work locally, so the live missing files are the storage setting only. Fixed R1–R9 (status filter labels, multi-city filter, card overflow, ISO dates, first-column width default from the table pass, vendor charts, All Clear stale error, Finance unknown tab). Two owner questions in the report: pre-ticked All Clear checklist; booking Live before the start date.

Status on 2026-12-18: **Table design pass** (branch `feat/table-design`, `data-table.test.tsx`). `DataTable` now gives every table the same layout: uppercase compact headers, first column at least 260 px (Inventory listing 300 px) so titles don't squeeze, new `align: "right"` for money columns (finance, quotes, bookings, reports, review queue, vendor rate), and an `actions` column that is right-aligned and never wraps. Vendor Inventory listing cell shows title (2 lines max), locality and Asset ID; format and city stay in their own columns. Dev: the in-memory demo loader retries once when the keep-alive socket drops ("fetch failed"). No API or data change.

Status on 2026-12-17 (evening): **G-15 notification retry built** (branch `feat/g15-email-retry`, `notification-retry.test.ts`): failed sends retried after 5 / 30 / 120 min (job `notification_retry`), attempts logged; sign-in links / codes never stored or retried. **G-01, G-13, G-17 wait on the owner**: decisions D15 (advance before booking — suggest an "Awaiting advance" booking status), D16 (names of the six cancellation stages), D17 (what the production-finance switch blocks) in `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md`. Still open without a decision: G-11 / G-12 docs (API inventory, schema + ERD).

Status on 2026-12-17 (later): **G-08 ownership document built** (branch `feat/g08-ownership-document`, `ownership-document.test.ts`). Vendor → Site Ownership: attach the ownership / authorisation document (PDF/JPG/PNG, encrypted, up to 5). Admin/Verifier → Site Ownership: document links; Verify disabled until one is attached. A listing is approved only on a **verified** ownership declaration. Live impact: listings now waiting in review need the vendor to attach a document and someone to verify it before Approve works. Test config raises the general rate limit (tests only). Next: G-15 email retry; G-01 / G-13 / G-17 wait on owner decisions D15–D17.

Status on 2026-12-17: **G-14 closure — Founder D-10's eight conditions built** (branch `fix/g14-closure-eight-conditions`, `closure.test.ts`). The closure checklist (Admin → Campaigns → Open → Closure) now shows D-10.1 … D-10.8: work orders completed (vendor work orders done, no open service work order), Layer 1 proof approved every site, All Clear verified every site, monitoring verified where the campaign requires it, every exception resolved (was: mandatory only), finance reconciled, complete proof report issued, client acceptance or 5-day window; then Admin final verification and booking period. Normal close stays blocked while any is open; override Admin-only with a reason. Still waits on Founder C-08 (when the 5-day window starts; today: report issue). Next on the gap list: G-13 lifecycle stages (config) or G-15 email retry.

Status on 2026-12-16 (evening): **V1.17 re-verification built** (branch `feat/reverification`, `reverification.test.ts`). Due date on every approval in `asset_reverify`; daily job `reverify_reminder` (was a stub) reminds and then expires; vendor "Re-verification" card on Overview and Inventory; Admin → Listings "Re-verify"; Admin → Verify listings has a "Re-verification" queue; rounds have `kind` first | reverify. **D13 decided (owner, 16 Dec)**: press "N without a date" only after the live data clean-up; don't start the cycle for older listings before that. Next: V1.12 asset documents or V1.22 listing wizard. Local tests: run vitest outside the tool sandbox if `mongod` hangs.

Status on 2026-12-16: **GitHub CI is green again** (branch `fix/ci-green`). It had failed on every push since 27 Nov (Web Lint, then Typecheck, then from 11 Dec `npm audit --omit=dev`), so the API tests never ran on GitHub. Fixed: mongoose 9.13.6 (mongodb driver 7.9, GHSA-c5cf-gf4q-92vj), `eslint --fix` formatting on `apps/web`, one empty `catch`. Keep CI green: run `npm run lint -w @oohrena/web` and `npm audit --omit=dev` before pushing. Live site check (signed out, 16 Dec): home page shows test listings as "OOHRENA Verified", 5 of 6 featured photos return 404 (files lost from old disk storage — F2), city list has "KUALA LUMPUR" and lowercase "delhi" — clean up before any client demo (`scripts/list-suspect-listings.ts`, Admin → System → Missing files). Local note: on Windows, if `mongod` hangs right after loading `Schannel.dll`, the in-memory DB can't start; tests still run on GitHub CI.

Status on 2026-12-15: Sprint 1 started. **V1.9 Site GPS** built (branch `feat/site-gps-location`, `site-gps.test.ts`): device capture within `gps.max_accuracy_m`, or a typed pin; a typed or far pin blocks approval until Admin records a field check. **V1.14** checked — already enforced. **D8 decided (owner, 15 Dec): keep `INV-` as the one Asset ID.** V1.7 closed; V1.8 built as Correction Requested + Expired (branch `feat/listing-correction-expired`). Demo data (`scripts/demo-flow.ts`) declares permit, owner and GPS again, so `dev:api:memory` loads it. V1.11 photo kinds built (branch `feat/photo-kinds`); the minimum per listing waits on D9 (settings, off by default). V1.13 verifier console built (branch `feat/verifier-console`, `verifier-console.test.ts`): D10 (checklist items + reason codes), D11 (make the checklist mandatory; setting, off) and D12 (conflict-of-interest links) wait for the owner. Next: V1.17 re-verification (reads the round's `nextDue`). Working rules for Claude are in `CLAUDE.md`.

Status on 2026-12-14 (evening): P0 items from the live app test report (vendor / client / finance / partner / admin, 14 Dec) are built on branch `fix/test-report-dec14-p0` where no decision was needed:

| P0 from the report | Done in code |
|---|---|
| Listing submitted with permit "Not declared" and no site owner, then stuck at Approve | Submit refuses until the permit is declared (or marked not required) and the site owner is declared; the listing editor shows the owner form and lists problems beside Submit. Owner dropdown starts on "Select". |
| Finance Pay shown with client at 50% and vendor bank unverified | `payoutGuard`: payout needs a verified bank and verified client receipts (less refunds) covering all payouts; Pay is replaced by the reason; two new reconciliation checks |
| Three vendors share holder name + IFSC | Finance → Bank accounts flags same account number, or same holder name at the same IFSC; Verify needs a review note (audited) |
| Bank change without confirm / re-check | Account number typed twice; changing an existing account needs the password again (`REAUTH_REQUIRED`); notice that payouts pause |
| Re-auth never asked in the web app | `api()` asks for the password in the app dialog on `REAUTH_REQUIRED` and retries once (bank change, payment verify, bank verify) |
| Lists stale after save until reload | All `/api` responses `Cache-Control: no-store`; fetch uses `cache: "no-store"` (hooks already invalidated correctly) — re-check on live |

Decided (owner, 14 Dec): offline bookings (`XBK-`) stay allowed on any of the vendor's own listings, live or not — the vendor workspace must work without OOHRENA. Don't add a live-only guard.

Still open from the report (decision or ops): one pricing model shown to client and vendor (5% fee vs ~33% commission) · partner commission rules · approved-but-expired quote → booking (D-03) · junk/test listings shown as Verified (data clean-up with `scripts/list-suspect-listings.ts`) · daily backups + object storage (F2/F3) · admin "waiting for ownership" badge for old pending listings · P1/P2 items listed as open below.

P1 items from the same report, built on branch `feat/test-report-dec14-p1` (merged into `main`):

| P1 | Done in code |
|---|---|
| "Check the highlighted fields" with nothing highlighted | Every API validation message names each refused field; client profile and partner referral validate with the shared schema and mark all fields at once; required fields show `*` |
| Vendor rate vs marketplace price | Inventory table shows "Marketplace ₹14,400 (+20%)" under the vendor's rate |
| No edit while in review | `POST /vendors/me/inventory/:id/withdraw` (pending → draft, audited) + "Withdraw to edit" |
| Owner missing from Team | The vendor record's own user is listed as Owner |
| Wallet without a unit | "Available coins" / "Pending coins" |
| Vendor Reports "100%" with no proofs | Proof on-time / rejection rate are `null` → "No data yet" |
| Client can't tell which site an inquiry is for | `GET /leads` returns `sites` (title + ID); list shows it, note as sub-line |
| Partner form: browser pop-ups, 12345 accepted | Shared schema check (10-digit mobile), all errors on fields; heading follows the tab |
| Finance top cards not linked | Each card opens its tab |
| Bank holder name never compared | Finance → Bank accounts shows "Holder name differs from vendor" |
| Admin: quote over budget, vendor assigned late, "default 7 days", back link | Budget warning in builder; "Assign a vendor" before Build; label "Valid until" (server default from settings); back link opens Inbox |
| Admin: waiting proof not counted | Installation sets waiting 2+ days show "Waiting N days"; "Overdue" card renamed "Uploads overdue" |
| Admin: duplicate vendors, PAN before KYC | Vendor list flags same PAN / owner mobile / owner name; Approve KYC disabled without PAN (server already refused) |
| Sidebar badge unlabelled | Badge has "N waiting" title |
| Listing has no URL; cards go to a filtered page | `/marketplace?listing=INV-…` opens the listing; home and vendor-profile cards link there; "View Details" is one link, not a button in a link |
| Vendor profile shows "media_owner" | Category labels |

Not changed, by design: bookings/campaigns go Live when the first site is installed, not on the start date; a booking past its start with nothing installed raises a `start_without_install` exception (F13). Payables list only OOHRENA bookings — offline `XBK-` bookings are the vendor's own money.

Also built (branch `feat/vendor-profile`): editable public vendor profile — display name, logo, about, contact, cities (`VendorProfile` beside the Vendor record; `GET/PUT /vendors/me/profile`, `PUT /vendors/me/profile/logo`, shown on `/v/<VendorID>`; the KYC tab shows it instead of a second bank card) · photos can be chosen in the create form and upload right after the draft is saved.

P1 still open (owner decisions): intros for Work Orders / All Clear / Site Ownership / Partner (AGENTS §5a limits helper text — owner to confirm wording), pending-coin release rules (owner), partner payout bank + withdraw (money flow — owner), input GST always 0 (vendors have no GSTIN on file — check with Finance), proof photo minimums and the 14 undeclared live sites (F7/F8 owner decisions).

P2 items from the same report, built on branch `feat/test-report-dec14-p2`:

| P2 | Done in code |
|---|---|
| Budget below the site's price, no hint | Quote form warns "Below the listed price (₹X for these dates)" for per-month sites |
| "Track it" opens the overview | Opens the Inquiries tab |
| "Quote approved" missing from the inquiry filter; still counted as open | Filter has "Quote approved"; such inquiries no longer count as open |
| Reports only in the account menu | Reports in the client, vendor and partner sidebars |
| Logo shows as a dot | Each logo gets its own gradient id (a shared id broke every copy once the first was hidden) |
| Buttons inside links (View Details, Export CSV, Track it, Review…) | One element per control: links styled with `btnClass()` from `kit.tsx` |
| Finance: every tab headed "Payments"; raw dates | Heading is the tab name; dates show as "20 Jan 2027" across finance, quotes, bookings, work orders, requests, reports |
| Refunds: no history | Refunds tab lists past refunds (`GET /finance/payments?direction=refund`) |
| State starts on Madhya Pradesh | City pickers start on "Select state" |
| Admin vendor page: "Response Time H", "Proof Within Sla" | Plain labels ("Response time (hours)", "Proof within agreed time", …) |
| Admin Users: two filter rows | One toolbar; its search also searches the server |
| Sign-in clears the email on failure | Keeps the email, clears only the password |
| Change password: no confirm, rules unknown | Confirm field; rules in the label |
| HTML in names | Names (sign-up, client, company, vendor display name, offline-booking client) refuse `<` and `>` |
| City list shows every master city | Home and marketplace list only cities with public listings (`GET /inventory/cities`) |
| Browser "Please fill out this field" in onboarding | Onboarding forms use the app's own errors (`noValidate`) |
| No menu on phones | Public header has a menu button below `md` |

Also built (branch `feat/test-report-dec14-p2-rest`): finance payments show who recorded / checked by name; payment History starts with a "Recorded" entry, plain field labels and names · admin shows names instead of `USR-` IDs (issue "raised by", listing history, settings requests) via `GET /admin/users/names` + `<UserName>` · names typed all in lowercase are saved title-cased (`tidyName` in shared), and old names/cities show title-cased · `/account` opens inside the workspace sidebar · loading skeletons appear only after 200 ms (no flash on fast loads); photos already have fixed sizes.

P2 still open: what a coin is worth (owner) · removing test vendors and listings from live data (ops, with `scripts/list-suspect-listings.ts`) · Active bookings KPI "–" (not reproduced locally; shows "–" only while loading or on a failed request).

Status on 2026-12-13: the 13 Dec fix list (F1–F13, P2 UI) is built where it didn't wait on a decision — see the table below. Zone/Area, permit expiry, QC quantities, campaign closure and the blueprint checks (T-015/039/040/059) were merged on 11 Dec.

Status on 2026-12-11: P-1 … P-10, F-1, F-2, Idempotency-Key and VBCC Basic external bookings (`XBK-`) are built, tested and merged into `main`.
Next: run one real campaign end-to-end (AGENTS.md rule 16), then Sprint 1 inventory items (Zone/Area, permit expiry). AI Studio's Dec 10 work is on branch `aistudio/dec10-production-verification`: port pieces from it onto the existing models; never merge it as is. Cut one branch per task from `main`.

## Fix list of 13 Dec 2026 (live-app test vs Blueprint v1.0) — status

Built on `main` (one branch each, tests included). Live only after Render + Vercel deploy `main`.

| Fix | Done in code | Still needs |
|---|---|---|
| F1 | `/system/health` + Admin → System show API commit, web commit, storage, environment; `GET /proof-reports` + Reports → Proof reports (Admin and client) | Confirm Render/Vercel deployed the new commit |
| F2 | API refuses `disk` storage on Render; Admin → System → Missing files (`GET /admin/system/missing-files`) | Render: `NODE_ENV=staging` (or `S3_BUCKET`), no `FILE_STORAGE=disk`; vendors re-upload missing files |
| F3 | — (System page already records backup/restore events) | Atlas backups + one restore drill, then record both |
| F4 | Admin → Bookings "Approved, waiting for booking"; booking refuses past-validity quote (409); client inquiry shows "Quote approved"; PDF text fixed | D-02 (auto booking / advance), D-03 (what happens to an unbooked approved quote) |
| F5 | Booking work orders (`WO-`) listed on Admin → Service Work Orders; issue form links to Official Partners when none is Active | Approve real Orai partners; Founder OK on WO structure |
| F6 | — (rate cards appear once a partner is approved) | F5 partners; ch. 12 decision on versioning site rates |
| F7 | Pilot header/banner/chips/filter read `GET /cities/rollout`; Admin → Ownership lists live sites without a declaration; `scripts/list-suspect-listings.ts` (read-only) | Mark pilot cities in Admin → Cities; decide suspend-or-keep for undeclared sites; pick test listings to remove. Listing city is still free text (VBCC — not changed) |
| F8 | `GET /admin/settings/drift`; unknown keys removable with a reason; "Use default" through maker-checker | Founder OK on 2 before / 3 after, then approve on live |
| F9 | Finance → Bank accounts (masked list, View logged, Verify audited) | — |
| F10 | Finance → Refunds (list = overview count), Record refund with maker-checker | D-04 / D-12 for amounts |
| F11 | Shared 10-digit mobile rule (+91 / 0 stripped, 6–9 start, stored `+91…`); bad old numbers flagged on the lead page | — |
| F12 | — | List of mandatory KYC documents (Founder) |
| F13 | Daily `start_without_install` job: one exception per booking started with nothing installed | — |
| P2 | #13–#20, #27–#31 | Check visually at 1366 px and phone width on live |

## Rules for every task (from AGENTS.md — read it in full first)

- Follow AGENTS.md §5: shared zod contract → model → service → route → tests → web hooks/UI → docs.
- Every route: `requirePermission(...)` plus an object-level check. Someone else's record returns **404**.
- Validate every input with zod. Money is computed on the server only. Use `nextId("PREFIX")` for IDs.
- `audit(req, {...})` on every status change, approval, override and money action. Reasons are required for reject/cancel/override.
- Invalid status jumps return `409 INVALID_TRANSITION` (transition table in `packages/shared`).
- **Do not modify VBCC** (Vendor, Inventory, KYC, availability, vendor work orders). Reference those records by ID only.
- Partner work goes only to vendors with an **Active** application in that category (`isActivePartner`).
- New `/vendors/me/*` endpoints go **inside `routes/vendors.ts`** (catch-all pitfall).
- UI: only `kit.tsx` components; loading, empty and error states; works at phone width; no helper paragraphs (§5a).
- Done = `npm test`, `npm run typecheck` and `npm run build -w @oohrena/web` all green, plus README status table and `docs/REMAINING_WORK.md` updated.
- Never commit `.env`, uploads or credentials.

## A. Campaign execution chain (needed for "MVP Ready" = one real campaign end-to-end)

Do these in order. Spec: `docs/MVP_COMPLETION_AUDIT.md` §4, Completion Blueprint §14–17.

| # | Task | What to build | Acceptance (write as tests) |
|---|------|---------------|-----------------------------|
| P-6 ✅ built (`service-work-orders.test.ts`) | Typed work orders | New `ServiceWorkOrder` (new ID prefix, e.g. `SWO-`) with type: design / printing / installation / site_condition / monitoring / maintenance. Linked to booking + inventory IDs + partner application (`OPA-`). Admin/Ops issue it; the partner accepts or rejects (with a reason) and starts/completes it. Do not change the existing `WO-` model. | Issue to a partner who is not Active in that category → 409. Partner sees only their own (another partner's ID → 404). Client role → 403. Every status change audited. |
| P-7 ✅ built (`service-work-orders.test.ts`) | Creative → printing → QC → dispatch | Creative upload + client/admin approval (versions). The printing work order cannot start on unapproved artwork unless an exception with a reason is recorded. QC step (pass/fail with photos), then dispatch. | Start printing without approved creative → 409; with an exception and reason → OK and audited. Installation work order cannot start before QC passes → 409. |
| P-8 ✅ built (`installation-proof.test.ts`) | Installation proof (Layer 1) | Extend proof: separate before/after photo sets, installer identity, GPS-mismatch flag (distance from the inventory lat/lng above a configured limit), duplicate-image flag (hash already used). | Flags are set automatically and shown to Admin; proof without "after" photos is rejected (400). |
| P-9 ✅ built (`all-clear.test.ts`) | All Clear (Layer 2) | Site-condition report by the owner/vendor from `allClearVendorFor()` within a 7–15 day window. Never auto-generated. Missing → Overdue → Escalated (scheduled job). **Blocked on Q-04** (window + reminder schedule): build it with a config value, default 7 days. | Wrong vendor → 404. Report after Overdue still allowed but stays flagged. The job moves due → overdue → escalated. |
| P-10 ✅ built (`monitoring.test.ts`) | Independent monitoring (Layer 3) | Monitoring work order (type `monitoring`) to an Active monitoring partner; findings + photos; the installer cannot be the only verifier. **Blocked on Q-03**: ask the owner for the outcome texts. | Assigning monitoring to the same partner who installed it (as the only verifier) → 409. |
| F-1 ✅ built (`final-verification.test.ts`) | Exceptions + Admin final verification | Exceptions/corrective action list per campaign; Admin final sign-off only after Layers 1–3 are complete or the exception is closed. | Sign-off with open exceptions → 409. |
| F-2 ✅ built (`proof-report.test.ts`) | Campaign Completion & Digital Proof Report | Downloadable PDF (`lib/pdf.ts` `renderPdf`) for the client: sites, timestamps, GPS, photos (signed URLs or thumbnails), the three layers, exceptions, Admin verification. | Only the campaign's client + admin can download; other client → 404. Download audited. |
| C-02 | Campaign brief before quote | Campaign brief with its own Campaign ID before the quote (today the inquiry `LD-` acts as the brief). Ask the owner first whether `LD-` is enough. | — |

## B. Inventory + KYC (Vendor Blueprint, `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md`, AT-… tests)

Note: these touch VBCC. Only **add** fields, statuses and screens; never rename or remove existing ones.

**Sprint 1 (release gate):** V1.7 asset code · V1.8 full asset status list + status history (search/booking only for verified) · V1.9 location fields + GPS accuracy · V1.11 evidence photos (EXIF, distance flag, watermark) · V1.12 asset documents (permit/NOC/lease) + expiry auto-suspend · V1.13 verifier console · V1.14 KYC gate on verification · V1.17 re-verification reminders · V1.22 vendor inventory screens (table + map, wizard, detail).

**Sprint 2:** V1.10 size/specs · V1.15 critical-edit re-review · V1.16 duplicate asset within 15 m · V1.18 versioned media rate card · V1.19 availability reasons · V1.20 Excel import (500 rows) · V1.21 audit denied cross-vendor access · KYC V1.1–V1.6 (business profile, document types, new KYC states, agreement version, duplicate vendor flag, bank change with 48 h payout hold).

## C. Platform modules (`docs/REMAINING_WORK.md`)

- Module 9: reporting, notifications (email/SMS), audit-log viewer/export.
- Module 10: security items left there (session controls, rate limits review).
- Hardening (section D) and Deployment (section E, runbook in `docs/LAUNCH_GUIDE.md`).
- Handover deliverables (section F).
- SMS OTP provider (MSG91 / Gupshup / Twilio, DLT sender). Needs the owner's account; until then the OTP route returns 503.
- Lint debt: `npm run lint -w @oohrena/web` shows 473 issues, mostly Prettier. Run `eslint . --fix` on a separate branch.

## D. Later phases (do not start before A and B)

P2 search on verified assets, vendor enquiry inbox, negotiation chat · P3 field PWA, check-in/out, dispute pack · P4 ledger, gapless invoices, settlements · P5 vendor score, impersonation (read-only) · Hindi UI, resumable upload, WCAG 2.1 AA.
**Out of scope (Phase 2, AGENTS.md rule 13):** AI recommendations, dynamic pricing, payment-gateway escrow, native apps, social ads.

## Waiting on the owner (do not decide these yourself)

- Q-03 monitoring outcome texts (P-10) · Q-04 All Clear window + reminders (P-9) · Q-05 who approves partners/rate cards (built as Central Admin) · D1–D3 in `docs/NEXT_TASKS.md` · SMS provider account · written ownership confirmation.
