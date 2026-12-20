# MVP priority plan — 20 December 2026

Source: management's priority list of 20 Dec 2026, read with **MVP Scope Clarification v1.0** (12 modules, acceptance items 1–16), the **Global-Ready MVP Mandate v1.0** (18 Dec 2026) and the **Module-wise Build Status Report** (19 Dec 2026).
Order is fixed: Priority 1 → 2 → 3 → 4. One branch per priority, merged into `main` and pushed when its tests pass.

Status words: **Built** = works end to end with automated tests. It does not mean accepted: Section 5 needs recorded test evidence and written management sign-off.

## Priority 1 — Architecture & security (`feat/p1-architecture-security`)

| Item | Gap today | What is built | Proven by |
|---|---|---|---|
| Founder / Director roles | Roles don't exist | Roles `founder`, `director`, `city_manager`, `field_executive`; company-wide read for Founder, delegated approvals for Director; own dashboard with a city filter; every figure links to its records | `management-roles.test.ts` (acceptance 1) |
| City-wise data restriction | All staff see every city | `cityIds` on a staff account. One guard in front of every route: a record of another city is 404, a route that can't be limited to a city is 403 (deny by default). Lists, dashboards and reports are filtered | `city-scope.test.ts` walks every registered route (acceptance 2, 16) |
| City master linking | City is typed text | Each listing, vendor, inquiry, quote, booking, work order and campaign carries the ID of its city record (`CTY-`). New records must use a city from the master. Old records are linked by a job; the rest show under "Not linked" for Admin | `city-link.test.ts` |
| Backup & restore testing | No backup, no restore test; the script needs `mongodump`, which Render doesn't have | Encrypted backup written by the app itself, restore into a separate database, integrity check (counts + checksums), each run recorded on Admin → System | `backup-restore.test.ts` + drill report (acceptance 15) |
| Second city test | Never run | Second city added through the screens' own APIs only; the same vendor → KYC → listing → quote → booking flow in both cities; isolation and HQ totals compared | `second-city.test.ts` + report (acceptance 16) |

## Priority 2 — Operational control (`feat/p2-operational-control`)

| Item | What is built | Proven by |
|---|---|---|
| Employee master | `EMP-` record beside the staff account: department, designation, reporting manager (no loops), city, employment status, exit with handover and access revoked | `employees.test.ts` |
| Task & activity management | `TSK-` tasks: assign, accept, progress, blocked, submit, review (never by the person who did the work), rework, complete, cancel with reason; evidence files; history that can't be edited; overdue is worked out by the system; overdue and blocked tasks go to the reporting manager | `tasks.test.ts` (acceptance 3) |
| Sales & marketing CRM | `SLD-` sales leads (vendor acquisition, advertiser) kept apart from client inquiries (`LD-`): appointments, field visits with GPS, dated follow-ups, pipeline stages from settings, duplicate check, conversion into vendor registration or a client inquiry, conversion report | `crm.test.ts` (acceptance 4) |

## Priority 3 — Business execution (`feat/p3-business-execution`)

| Item | What is built | Proven by |
|---|---|---|
| Complete rate card system | Versioned media rates per listing: vendor rate, negotiated rate, client rate, validity, second-person approval, history; quotes use only an approved rate inside its validity | `media-rates.test.ts` (acceptance 7) |
| Campaign planning stage | One Campaign ID from the inquiry onwards; stages Inquiry → Planning → Quotation → Approval → Work Order → Printing → Installation → Verification → Completion, in order, with user and time | `campaign-stages.test.ts` (acceptance 9) |
| Advance payment control | Booking waits in "Awaiting advance"; no work order until Finance has verified the advance; special terms need a second person | `advance-payment.test.ts` (gap G-01) |
| Proof verification rules | Approved minimums (2 before, 3 after, 10-day All Clear, 100 m) can't be set lower; nobody approves their own evidence; monitoring switches on by itself for the approved triggers | `proof-rules.test.ts` (gap G-06) |

## Priority 4 — Final acceptance (`feat/p4-acceptance`)

| Item | What the code side delivers | Who closes it |
|---|---|---|
| Module-wise test evidence | Report generated from a real test run, test by test, per module and acceptance item | Development lead |
| UAT | Test script for the Orai team with accounts, steps and expected results | Orai users, Management |
| Security review | Written review: findings, fixes, retest | Development, then Management |
| CA sign-off | Finance pack and a switch that keeps finance provisional until the CA letter is recorded | Chartered Accountant |
| Management sign-off | Acceptance register, items 1–16, left blank | Founder / Management |

UAT, the CA letter, management sign-off, a real field proof in Orai (acceptance 10) and one real campaign (gate G10) need people. Code can't close them and this plan never marks them done.

## Impact on existing modules (VBCC is kept)

- Vendor and Inventory only **gain** a city link. No field, status or ID is renamed or removed.
- Employees, tasks, sales leads, media rates and campaign stages are new collections that point at existing records by ID.
- Existing staff accounts keep all-city access until Admin limits them, so nobody is locked out on deploy.
- Vendors who get no OOHRENA bookings are not affected: offline bookings (`XBK-`) don't use planning, advance or rate approval.

## Decisions

Open questions are in `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md` ("Decisions needed", D15 onwards). Where this plan had to choose, the choice is the suggested answer written there and sits behind a setting or a permission, so the owner can change it without a rewrite.
