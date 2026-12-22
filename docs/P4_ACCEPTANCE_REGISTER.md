# OOHRENA MVP — acceptance register (P4-4)

Prepared by the development team on 22 Dec 2026 for management sign-off. Sources: **MVP Scope Clarification v1.0 §5** (acceptance items 1–16) and the **Global-Ready MVP Mandate v1.0** (Feature Acceptance Register, Part 15 gates G1–G10, Go decision). Evidence details: [`P4_TEST_EVIDENCE.md`](P4_TEST_EVIDENCE.md).

**How to read it.** The development team fills *Evidence* and *Developer status* only. **Pass, Status after QA / UAT, Accepted, names and dates are left blank for management** — nothing here is marked accepted. "Developer tested" means: code complete and proved by automated tests that pass on GitHub CI (commit `372f93d`, [run](https://github.com/raman1352013/oohrena/actions/runs/51060757945)); it is state **04** of the Mandate's scale, not QA, UAT or Founder acceptance.

Mandate status scale: 01 Requirement Documented · 02 Development Started · 03 Code Complete · 04 Developer Tested · 05 QA Verified · 06 UAT Passed · 07 Pilot Validated · 08 Founder Accepted.

## A. Acceptance items 1–16 (Scope Clarification §5)

| # | Acceptance item | Evidence (automated tests / E2E sections) | Developer status | Still needed | Pass (management) | Checked by / date |
|---|---|---|---|---|---|---|
| 1 | Founder, Director and Admin login and permissions | management-roles (UAT-FD-01…03), staff-roles, role-matrix, foundation (401 / 403) | Developer tested | — |  |  |
| 2 | Employee roles restricted at API level | city-scope (UAT-RR-01, EA-02), role-matrix, staff-roles, vendor-rbac; E2E 41 refusal checks | Developer tested | Per-area limits: D33 |  |  |
| 3 | Orai team manages actual assigned tasks | tasks (UAT-TA-01…04, EA-01), employees, my-day | Developer tested | Needs real Orai tasks by the Orai team |  |  |
| 4 | Sales CRM end to end | crm (UAT-VO-01…04, CN-01…03): appointment, visit, follow-up, conversion report | Developer tested | Consent wording: D29 |  |  |
| 5 | Vendor registration and approval | vendor-inventory (approve, reject with reason, resubmit), onboarding, crm (UAT-KY-02), agreements; E2E 1 | Developer tested | — |  |  |
| 6 | Media inventory created, verified and approved | vendor-inventory, permit, ownership-document, site-gps, photo-kinds, verifier-console, listing-status-d8, survey; E2E 1 | Developer tested | — |  |  |
| 7 | Rate cards and agreements managed | media-rates, agreement-rates, partner-network (four-level rate cards), agreements | Developer tested | Agreement text from legal |  |  |
| 8 | Separate partner approval workflows | official-partners, service-work-orders (non-Active partner → 409); E2E 2 | Developer tested | — |  |  |
| 9 | Inquiry-to-work-order with stage history | campaign-stages (skipping blocked), quotes-bookings, quote-to-booking; E2E 3 | Developer tested | — |  |  |
| 10 | Actual installation proof with GPS and timestamp | installation-proof (before / after sets, GPS mismatch, duplicate image); E2E 6 | Developer tested | Real field proof in Orai needed |  |  |
| 11 | Monitoring and verification; objection raised and resolved | monitoring, final-verification, all-clear; E2E 7–8 | Developer tested | — |  |  |
| 12 | Evidence-based Proof Report | proof-report; E2E 9 (PDF downloaded, other client refused) | Developer tested | — |  |  |
| 13 | Basic finance and operational reporting | finance, deals-finance-hardening, reports-notifications (T-12 reconciles); E2E 4 | Developer tested | — |  |  |
| 14 | Audit logs available, not alterable | audit-chain (AT-AUD-01/02, hash chain), foundation (login / logout), DB role on audit_logs | Developer tested | — |  |  |
| 15 | Backup and recovery test | backup-restore (restore into a separate server, app works on it) | Developer tested | Staging drill + BACKUP_S3_BUCKET |  |  |
| 16 | Second dummy city by configuration | second-city (Jhansi), city-link, city-scope | Developer tested | — |  |  |

"A screen, button, UI mockup, screenshot or incomplete demonstration is not proof of functional completion" (Scope §5) — every row above points to a test that exercises the API, not to a screen.

## B. Feature Acceptance Register (Mandate)

| No. | Feature (MVP component) | Evidence (test files) | Current status | Status after QA / UAT | Founder accepted |
|---|---|---|---|---|---|
| 1 | Central Identity and Access | foundation, security-auth, auth-hardening, staff-roles, role-matrix | 04 Developer Tested |  |  |
| 2 | Geography Master | location-master, city-link, city-rollout | 04 Developer Tested |  |  |
| 3 | Organization and Employee Master | employees | 04 Developer Tested |  |  |
| 4 | Central Task Engine | tasks | 04 Developer Tested |  |  |
| 5 | Field Tablet Workspace | my-day, survey, crm (visits with GPS + photo); web admin-access | 04 Developer Tested |  |  |
| 6 | Vendor CRM | crm | 04 Developer Tested |  |  |
| 7 | Vendor Registration and Consent | onboarding, onboarding-signup, crm | 04 Developer Tested |  |  |
| 8 | KYC Management | vendor-inventory, vendor-review, crm, city-scope | 04 Developer Tested |  |  |
| 9 | Media Inventory | vendor-inventory, photo-kinds, site-gps, permit, ownership-document, survey | 04 Developer Tested |  |  |
| 10 | Site Verification | verifier-console, listing-status-d8, reverification, proof-rules | 04 Developer Tested |  |  |
| 11 | Agreement Management | agreements, agreement-rates | 04 Developer Tested |  |  |
| 12 | Vendor Activation | agreements | 04 Developer Tested |  |  |
| 13 | Basic Vendor Support | support | 04 Developer Tested |  |  |
| 14 | HQ Control Tower | management-roles | 04 Developer Tested |  |  |
| 15 | Founder Command Centre — minimum pilot version | management-roles | 04 Developer Tested |  |  |
| 16 | Director / Admin Control | management-roles, staff-roles | 04 Developer Tested |  |  |
| 17 | Audit and Security | audit-chain, security-auth, auth-hardening, city-scope, file-storage | 04 Developer Tested |  |  |
| 18 | Basic Reporting | reports-notifications, tasks (daily reports), management-roles | 04 Developer Tested |  |  |
| 19 | Second Dummy City Replication Test | second-city | 04 Developer Tested |  |  |

## C. Final MVP Ready Gates (Mandate Part 15)

| Gate | Name | Pass criteria | Evidence ref. | Developer status | Gate status (management) |
|---|---|---|---|---|---|
| G1 | Architecture Verified | Existing MVP audited, architecture documented, approved foundation preserved | docs/MVP_COMPLETION_AUDIT.md, docs/SCHEMA.md, docs/openapi.yaml, docs/DEVELOPER_WORK_LIST.md | Partly ready — architecture document and ERD come with P4-6 |  |
| G2 | Central Governance Verified | Founder, Director and Admin access, delegated authority, roles and audit tested | Acceptance 1, 2, 14 | Evidence ready |  |
| G3 | City Foundation Verified | Orai geography, territories, employee assignments and unique IDs work | location-master, city-link, employees, foundation | Evidence ready — Orai data entered on production |  |
| G4 | Vendor Workflow Verified | Lead to registration, KYC, review and approval works | Acceptance 4, 5 | Evidence ready |  |
| G5 | Inventory Workflow Verified | Vendor to multiple Site IDs, survey, verification, permissions and approval works | Acceptance 6; survey | Evidence ready |  |
| G6 | Workforce Control Verified | Tablet workspace, tasks, daily reports, review and HQ reporting work | Acceptance 3; my-day, management-roles | Evidence ready |  |
| G7 | Vendor Relationship Verified | Agreement, activation, support and training records work | agreements, support, training | Evidence ready — agreement text from legal |  |
| G8 | Replication Verified | Second dummy city uses the same process without a separate application or database | Acceptance 16 | Evidence ready |  |
| G9 | Security Verified | Access restrictions, audit, session revocation, document security and recovery arrangements tested | docs/P4_SECURITY_REVIEW.md (no critical / high; F1, F2, F4, F5 fixed); auth-hardening, security-auth, city-scope, file-storage, backup-restore | Partly ready — 2FA switch on production (F3) and the staging restore drill |  |
| G10 | Business Workflow Verified | At least one controlled real-world campaign completes its approved workflow with genuine evidence and finance reconciliation | E2E on test data (99 steps) | Open — needs the real controlled campaign and its approvals (OD-14) |  |

If a gate is not passed, the Mandate asks to mark the project **HOLD** or **REWORK** and not hide incomplete items.

## D. Go decision (Mandate Part 15)

| Requirement | Where it stands (development team) | Confirmed (management) |
|---|---|---|
| QA evidence | Automated: ~564 tests green on CI; E2E 99/99 steps, 41/41 checks. Manual QA run: docs/CLAUDE_DUET_TEST_PROMPT.md — not run yet |  |
| UAT evidence | 88 UAT cases mapped (P4_TEST_EVIDENCE.md): 70 automated, 3 by the E2E script, 5 manual, 5 partly, 3 not built, 2 people / hosting. UAT by the Orai team not started |  |
| No unresolved critical security or data-integrity defects | P4-3 review done (docs/P4_SECURITY_REVIEW.md): no critical or high finding; Medium F1 / F2 fixed, F3 is the 2FA switch on production. External penetration test not done |  |
| Required operational readiness | Production servers, email, buckets, staff logins: docs/PRODUCTION_SETUP.md, docs/GO_LIVE_RUNBOOK.md |  |
| Legal and finance readiness | Agreement text, privacy / terms, consent wording (D29), CA letter |  |
| Founder / authorized management acceptance | This register |  |

## Sign-off

| Role | Name | Signature | Date |
|---|---|---|---|
| Development Lead (evidence submitted) | | | |
| Authorized Management (accepted) | | | |
| Founder | | | |
