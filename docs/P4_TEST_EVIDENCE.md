# OOHRENA MVP — test evidence report (P4-1)

Prepared 22 Dec 2026 by the development team. Commit tested: `372f93d` on `main`. This report lists what proves each acceptance item and each of the **88 UAT cases** of the Global-Ready MVP Mandate. Management records results in [`P4_ACCEPTANCE_REGISTER.md`](P4_ACCEPTANCE_REGISTER.md).

## 1. How the evidence was produced

| Source | What it runs | Result | Where to see it |
|---|---|---|---|
| Automated tests (GitHub CI, job "Lint, Typecheck, Test, and Build") | API: 481 tests in 74 files, each file on its own in-memory MongoDB replica set; web: 24 tests in 6 files; shared contracts: ~59 tests in 10 files; plus security audit, typecheck, lint, both builds | All pass on `372f93d`; 26 Dec 2026 on `a0c8ff4`: API 584 tests in 89 files, web 51 in 13, shared 79 in 15, all pass | [CI run](https://github.com/raman1352013/oohrena/actions/runs/51060757945) |
| End-to-end campaign (GitHub CI, job "End-to-end campaign"; `npm run e2e` locally) | One whole campaign through the real API on fresh data, 11 sections: listing with permit / owner / GPS → verifier + Admin → media rate → partners → inquiry → quote → booking → invoice + maker-checker payment → creative → printing → QC → dispatch → installation proof → All Clear → independent monitoring → exception → corrective work → final verification → proof report → client acceptance → audit / auditor / growth partner | 99 / 99 flow steps, 41 / 41 refusal checks, ~20 s | same CI run, artifact `e2e-result` (JSON, proof report PDF, API log) |
| Practice run by the development team, 26 Dec 2026 | The 88 cases below and the 122 browser cases of 29 modules ([`CLAUDE_DUET_TEST_PROMPT.md`](CLAUDE_DUET_TEST_PROMPT.md)) in a real browser on the practice system: Orai data, all 12 roles signed in, Jhansi opened as second city | 86 of 88 pass, 2 need the real campaign or management (FW-03, BR-03); 122 of 122 browser cases pass; 22 faults found, all fixed and checked again | [`uat/OOHRENA_UAT_SHEET.xlsx`](uat/OOHRENA_UAT_SHEET.xlsx) |
| UAT by the Orai team | The 88 cases below, with real users, on the testing site | **Not started** — the yellow columns of the same sheet | — |

Every API test file states which rule it proves (test names quoted below). Each test also checks the refusals: wrong role → 403, someone else's record → 404, bad input → 400, invalid step → 409.

## 2. Acceptance items 1–16

| # | Item | Proved by | Still needed |
|---|---|---|---|
| 1 | Founder, Director and Admin login and permissions | management-roles (UAT-FD-01…03), staff-roles, role-matrix, foundation (401 / 403) | — |
| 2 | Employee roles restricted at API level | city-scope (UAT-RR-01, EA-02), role-matrix, staff-roles, vendor-rbac; E2E 41 refusal checks | Per-area limits: D33 |
| 3 | Orai team manages actual assigned tasks | tasks (UAT-TA-01…04, EA-01), employees, my-day | Needs real Orai tasks by the Orai team |
| 4 | Sales CRM end to end | crm (UAT-VO-01…04, CN-01…03): appointment, visit, follow-up, conversion report | Consent wording: D29 |
| 5 | Vendor registration and approval | vendor-inventory (approve, reject with reason, resubmit), onboarding, crm (UAT-KY-02), agreements; E2E 1 | — |
| 6 | Media inventory created, verified and approved | vendor-inventory, permit, ownership-document, site-gps, photo-kinds, verifier-console, listing-status-d8, survey; E2E 1 | — |
| 7 | Rate cards and agreements managed | media-rates, agreement-rates, partner-network (four-level rate cards), agreements | Agreement text from legal |
| 8 | Separate partner approval workflows | official-partners, service-work-orders (non-Active partner → 409); E2E 2 | — |
| 9 | Inquiry-to-work-order with stage history | campaign-stages (skipping blocked), quotes-bookings, quote-to-booking; E2E 3 | — |
| 10 | Actual installation proof with GPS and timestamp | installation-proof (before / after sets, GPS mismatch, duplicate image); E2E 6 | Real field proof in Orai needed |
| 11 | Monitoring and verification; objection raised and resolved | monitoring, final-verification, all-clear; E2E 7–8 | — |
| 12 | Evidence-based Proof Report | proof-report; E2E 9 (PDF downloaded, other client refused) | — |
| 13 | Basic finance and operational reporting | finance, deals-finance-hardening, reports-notifications (T-12 reconciles); E2E 4 | — |
| 14 | Audit logs available, not alterable | audit-chain (AT-AUD-01/02, hash chain), foundation (login / logout), DB role on audit_logs | — |
| 15 | Backup and recovery test | backup-restore (restore into a separate server, app works on it) | Staging drill + BACKUP_S3_BUCKET |
| 16 | Second dummy city by configuration | second-city (Jhansi), city-link, city-scope | — |

## 3. The 88 UAT cases

Summary: **70 automated test · 3 E2E script · 5 manual check · 5 partly (owner decision or gap) · 3 load test (local run, 26 Dec 2026) · 2 need people or hosting.**

"Actual result", "Pass / Fail" and "Defect ref." are left blank for the UAT run, as the Mandate asks.

| Test ID | Objective | Evidence today | Covered by | Note | Actual result | Pass / Fail | Defect ref. |
|---|---|---|---|---|---|---|---|
| UAT-FD-01 | Founder company-wide visibility | management-roles: “UAT-FD-01/03: the Founder's figures equal the records” | Automated test | — |  |  |  |
| UAT-FD-02 | Director dashboard scope | management-roles: “UAT-FD-02: a Director sees operations and approvals; security, settings and daily actions are refused” | Automated test | — |  |  |  |
| UAT-FD-03 | No placeholder figures | management-roles: figures equal the records; second-city: “HQ sees both cities and the totals add up” | Automated test | — |  |  |  |
| UAT-AC-01 | Admin creates department and employee | employees: “department and designation master, with unique IDs and an audit entry” | Automated test | — |  |  |  |
| UAT-AC-02 | Ordinary admin is restricted | staff-roles: Operations can't decide KYC or touch finance; city-scope and foundation: every refusal is logged | Partly — see note | D35: there is no separate “ordinary Admin” role; Operations is used for that. Owner to confirm. |  |  |  |
| UAT-AC-03 | Permission change is controlled | foundation: role change needs a reason, is audited, revokes sessions; staff-roles: second Admin approves | Partly — see note | D34: role permissions live in the code (reviewed with it); who has which role is changed on screen and audited. |  |  |  |
| UAT-EA-01 | Own-task visibility | tasks (UAT-EA-01); my-day | Automated test | — |  |  |  |
| UAT-EA-02 | Cross-territory denial at API level | city-scope (UAT-EA-02): records of another city refused; refusal logged | Partly — see note | D33: enforced per city; per-area limits wait for the owner. |  |  |  |
| UAT-EA-03 | Tablet workspace scope | web lib/admin-access: menu follows the role; My day for field staff | Automated test | Responsive web app on the tablet (D32); check on the real device in UAT. |  |  |  |
| UAT-CC-01 | Create a city through configuration | city-link (UAT-CC-01); second-city “Jhansi is set up from the admin screens' API” | Automated test | — |  |  |  |
| UAT-CC-02 | Activation needs readiness review | city-link: “UAT-CC-02: a city opens only after a passed readiness review” | Automated test | — |  |  |  |
| UAT-CC-03 | Duplicate city prevention | city-link: adding the same city again → 409 | Automated test | — |  |  |  |
| UAT-TM-01 | Territories under a city | location-master: Zone and Area levels, Orai in Bundelkhand, area under a city | Automated test | — |  |  |  |
| UAT-TM-02 | Reassign territory management | employees: “reporting manager: … every change keeps its history”, “areas belong to the person's own city”; city-link: city manager reassigned | Automated test | — |  |  |  |
| UAT-TM-03 | Territory scope enforcement | city-scope (UAT-TM-03) | Partly — see note | D33: city-level today; area-level waits for the owner. |  |  |  |
| UAT-RR-01 | Backend permission enforcement | city-scope (UAT-RR-01); role-matrix: “404 for foreign IDs” | Automated test | — |  |  |  |
| UAT-RR-02 | Self-approval blocked | proof-rules, management-roles, tasks, finance: nobody decides their own entry | Automated test | — |  |  |  |
| UAT-RR-03 | MFA for privileged accounts | auth-hardening: “mandatory 2FA: … session only after a valid code” | Automated test | Switch REQUIRE_2FA_PRIVILEGED=true on the server after everyone enrols. |  |  |  |
| UAT-TA-01 | Full task lifecycle | tasks (UAT-TA-01) | Automated test | — |  |  |  |
| UAT-TA-02 | Rework and cancellation | tasks (UAT-TA-02) | Automated test | — |  |  |  |
| UAT-TA-03 | Overdue is system-derived | tasks (UAT-TA-03); hourly job task_escalation | Automated test | — |  |  |  |
| UAT-TA-04 | Task completion is not business verification | tasks (UAT-TA-04) | Automated test | — |  |  |  |
| UAT-VO-01 | Lead-to-registration flow | crm (UAT-VO-01) | Automated test | — |  |  |  |
| UAT-VO-02 | Duplicate detection | crm (UAT-VO-02) | Automated test | — |  |  |  |
| UAT-VO-03 | Registered / Verified / Active are separate | agreements (UAT-VO-03); crm | Automated test | — |  |  |  |
| UAT-VO-04 | Meeting record | crm (UAT-VO-04) | Automated test | — |  |  |  |
| UAT-CN-01 | Record vendor consent | crm (UAT-CN-01…03) | Automated test | D29: the consent wording must be approved before real use. |  |  |  |
| UAT-CN-02 | Registration needs consent | crm (UAT-CN-01…03) | Automated test | — |  |  |  |
| UAT-CN-03 | Consent history | crm (UAT-CN-01…03) | Automated test | — |  |  |  |
| UAT-KY-01 | Submit KYC documents | vendor-inventory: “uploads KYC encrypted at rest and rejects files by real type” | Automated test | — |  |  |  |
| UAT-KY-02 | Independent KYC review | crm (UAT-KY-02): whoever uploaded can't decide | Automated test | — |  |  |  |
| UAT-KY-03 | Rejection and resubmission | vendor-inventory: reject with reason → vendor resubmits → pending → approved; onboarding: the reason shows before the eight steps are finished | Automated test | — |  |  |  |
| UAT-KY-04 | KYC document access control | vendor-inventory: “KYC files are private … (logged)”; city-scope: KYC opens for that city's verifier only | Automated test | — |  |  |  |
| UAT-MS-01 | Several sites for one vendor | vendor-inventory: unique Inventory ID per item; demo data and E2E: one vendor with many sites, each its own record | Automated test | — |  |  |  |
| UAT-MS-02 | Vendor and site verification are separate | agreements: activation needs KYC, an agreement and a verified site, each its own record | Automated test | — |  |  |  |
| UAT-MS-03 | No site without a vendor | Listings are created only through the vendor's own routes or an accepted survey for a vendor | Manual check | By design; show in UAT. |  |  |  |
| UAT-ID-01 | Unique Vendor and Site IDs | foundation: “never repeats under concurrent allocation”; vendor-inventory unique IDs | Automated test | — |  |  |  |
| UAT-ID-02 | ID stability | IDs are server-generated and never edited (AGENTS rule); unknown fields refused (vendor-review) | Manual check | Show in UAT: edit a record, the ID stays. |  |  |  |
| UAT-ID-03 | IDs unique across cities | second-city: Orai and Jhansi records share one ID sequence | Automated test | — |  |  |  |
| UAT-VF-01 | Independent site verification | verifier-console; proof-rules: nobody decides their own listing | Automated test | — |  |  |  |
| UAT-VF-02 | Photos or GPS alone don't verify | site-gps: approving without a verified site GPS needs a GPS note (D43), kept and audited; verifier-console: approve only after every item passes | Automated test | — |  |  |  |
| UAT-VF-03 | Permission review separate from ownership | permit; ownership-document (separate records, separate checks) | Automated test | — |  |  |  |
| UAT-VF-04 | Verification history | listing-status-d8: “history + audit kept”; verifier-console | Automated test | — |  |  |  |
| UAT-AG-01 | Approved agreement template | agreements (UAT-AG-01) | Automated test | Real agreement text from legal still needed. |  |  |  |
| UAT-AG-02 | Agreement status and dates | agreements (UAT-AG-02) | Automated test | — |  |  |  |
| UAT-AG-03 | Agreement version history | agreements (UAT-AG-03) | Automated test | — |  |  |  |
| UAT-AV-01 | Activate approved records | agreements (UAT-AV-01) | Automated test | Activation is shown only; it blocks nothing yet. |  |  |  |
| UAT-AV-02 | Unverified records can't activate | agreements (UAT-AV-02) | Automated test | — |  |  |  |
| UAT-AV-03 | Availability with history | availability-search; external-bookings (offline bookings block dates, edits audited) | Automated test | — |  |  |  |
| UAT-SP-01 | Raise and assign a vendor ticket | support (UAT-SP-01) | Automated test | — |  |  |  |
| UAT-SP-02 | Escalate and resolve | support (UAT-SP-02) | Automated test | SLA hours D39 to confirm. |  |  |  |
| UAT-SP-03 | Reopen a ticket | support (UAT-SP-03) | Automated test | — |  |  |  |
| UAT-RP-01 | Daily report | tasks (UAT-RP-01) | Automated test | — |  |  |  |
| UAT-RP-02 | HQ dashboard updates from records | management-roles: figures equal the records | Automated test | — |  |  |  |
| UAT-RP-03 | Report scope by role | management-roles: “a City Manager gets only theirs”; city-scope | Automated test | — |  |  |  |
| UAT-AL-01 | Audit content | audit-chain: “AT-AUD-01: … hash chain, actorType & requestId”, names, before / after, search by record | Automated test | — |  |  |  |
| UAT-AL-02 | Audit logs can't be edited | audit-chain: “AT-AUD-02: app-level immutability”; DB role insert + find only on audit_logs | Automated test | — |  |  |  |
| UAT-AL-03 | Approval reasons captured | verifier-console reason codes; closure override reason; finance reject reason | Automated test | — |  |  |  |
| UAT-SC-01 | Session revocation | foundation: “logs out and the token stops working”; role change revokes sessions; security-auth B.3/B.4 (sign out everywhere) | Automated test | — |  |  |  |
| UAT-SC-02 | Encryption in transit | P4-3: live testing site checked 22 Dec — HTTP redirects to HTTPS, HSTS 1 year; secure cookies in staging / production | Manual check | Re-check on the production servers. |  |  |  |
| UAT-SC-03 | Secure document storage | vendor-inventory: KYC files private (404 to others); file-storage: encrypted at rest | Automated test | — |  |  |  |
| UAT-SC-04 | Sample backend authorization | role-matrix; staff-roles; city-scope | Automated test | — |  |  |  |
| UAT-DE-01 | Export authorization | external-bookings: field staff and clients get 403 on export | Automated test | — |  |  |  |
| UAT-DE-02 | Export logging | reports-notifications: “logs every report … export in report_exports”, also the “Export CSV” of a table | Automated test | — |  |  |  |
| UAT-DE-03 | Restricted data excluded from exports | P4-3 review: no export carries bank or PAN fields; PAN / bank masked in views (foundation, vendor-inventory); exports formula-safe (security-review) | Manual check | Show in UAT with a restricted user. |  |  |  |
| UAT-EX-01 | Revoke access on exit | employees (UAT-EX-01…03) | Automated test | — |  |  |  |
| UAT-EX-02 | Task handover | employees (UAT-EX-01…03) | Automated test | — |  |  |  |
| UAT-EX-03 | Revoked device and session | employees (UAT-EX-01…03) | Automated test | — |  |  |  |
| UAT-BR-01 | Backup completes and is recorded | backup-restore: daily job; says clearly when there is nowhere to keep it | Automated test | Set BACKUP_S3_BUCKET on the server. |  |  |  |
| UAT-BR-02 | Restore to staging | backup-restore: “restores into a separate server … and the app works on it” | Automated test | Repeat once on staging and record it. |  |  |  |
| UAT-BR-03 | Recovery drill against objectives | docs/BACKUP_RESTORE_RUNBOOK.md | People / hosting | Management sets the recovery objectives; drill on staging. |  |  |  |
| UAT-SR-01 | Dummy city by configuration | second-city; city-link | Automated test | — |  |  |  |
| UAT-SR-02 | Same onboarding in both cities | second-city: “the same workflow runs in Jhansi” | Automated test | — |  |  |  |
| UAT-SR-03 | City data segregation | second-city: “the Jhansi team … gets nothing from Orai” | Automated test | — |  |  |  |
| UAT-SR-04 | Consolidated HQ reporting | second-city: “HQ sees both cities and the totals add up” | Automated test | — |  |  |  |
| UAT-SR-05 | No duplicate codebase or database | second-city: same database and collections before and after; one repository | Automated test | — |  |  |  |
| UAT-LP-01 | Concurrent users | `scripts/load-test.mjs` → `docs/P4_LOAD_TEST.md` | Pass (local) | 26 Dec 2026: 25 users 62 s, list p95 51 ms, 0 errors; D36 suggested marks |  |  |  |
| UAT-LP-02 | Document upload load | `scripts/load-test.mjs` → `docs/P4_LOAD_TEST.md` | Pass (local) | 10 vendors × 3 photos at once, 0 failed |  |  |  |
| UAT-LP-03 | Search and report performance | `scripts/load-test.mjs` → `docs/P4_LOAD_TEST.md` | Pass (local) | Marketplace list p95 35 ms, funnel report p95 46 ms |  |  |  |
| UAT-LP-04 | Background jobs and rate limits | foundation: login rate-limited per IP; backup-restore: jobs run when due, not twice | Partly — see note | Burst measurement in P4-5. |  |  |  |
| UAT-CW-01 | Requirement to authorized quotation | quote-media-rates; E2E section 3 | E2E script | — |  |  |  |
| UAT-CW-02 | Unauthorized quotation blocked | staff-roles: verifier can't touch quotes; role-matrix | Automated test | — |  |  |  |
| UAT-CW-03 | Work order to monitoring | service-work-orders; monitoring; E2E sections 5–7 | E2E script | — |  |  |  |
| UAT-CW-04 | Proof report only from real records | proof-report; E2E section 9 | E2E script | — |  |  |  |
| UAT-FW-01 | Separate payment approval | finance: “second Finance user verifies” | Automated test | — |  |  |  |
| UAT-FW-02 | Self-approval of payment blocked | finance: “maker can't verify own entry” | Automated test | — |  |  |  |
| UAT-FW-03 | Reconcile a controlled campaign | reports-notifications T-12 reconciles; finance statement balances; E2E section 4 | People / hosting | Needs the real controlled campaign (G10). |  |  |  |
| UAT-FW-04 | Automation disabled | No payment gateway or automatic settlement exists (Phase 2, AGENTS rule 13); payouts are manual maker-checker | Manual check | Show in UAT. |  |  |  |

## 4. What this evidence does not cover

- **Real-world proof:** a real installation in Orai (acceptance 10), real Orai tasks (acceptance 3) and one controlled real campaign with finance reconciliation (G10) need people in the field.
- **Load and performance** (UAT-LP-01…03): measured 24 and 26 Dec 2026 on a local run, all pass on D36's suggested marks (`docs/P4_LOAD_TEST.md`); a staging run on the production plan and D36's official numbers are still open. LP-04 partly (see the row).
- **Owner decisions** that change what is built: D33 (per-area access), D34 (permission editing on screen), D35 (ordinary Admin role), D29 (consent wording).
- **Hosting checks:** HTTPS / encryption in transit on the production servers, the staging restore drill, the backup bucket.
- **Manual UI behaviour** (layout, phone width, wording): seen in the practice run of 26 Dec 2026 (every screen of 12 roles at 375, 1024 and 1280 px); the opinion of the people in Orai is still missing.

## 5. How to reproduce

```sh
npm ci
npm run check                 # typecheck + web lint + web tests
npm run test:api              # or TEST_MONGODB_URI=… where the in-memory MongoDB hangs (README → Tests)
npm run dev:api:memory        # terminal 1
npm run e2e                   # terminal 2
```
