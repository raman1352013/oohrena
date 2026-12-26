# OOHRENA MVP — UAT script for the Orai team (P4-2)

Prepared 22 Dec 2026. The **88 UAT cases of the Global-Ready MVP Mandate**, written as steps on OOHRENA's own screens. Evidence that each case already passes the automated tests: [`P4_TEST_EVIDENCE.md`](P4_TEST_EVIDENCE.md). Results go into [`P4_ACCEPTANCE_REGISTER.md`](P4_ACCEPTANCE_REGISTER.md). **Fill-in Excel version of these 88 cases:** [`uat/OOHRENA_UAT_SHEET.xlsx`](uat/OOHRENA_UAT_SHEET.xlsx) (sheet "UAT cases", with a status list, a defect log and a summary that counts by itself).

## How to run it

1. **Where:** the testing site (`https://oohrena-kappa.vercel.app`) until production exists; repeat the critical cases on production before Go (D42).
2. **Who:** the Orai team — each person signs in with **their own named account** (or a test account the Admin gives them). Never share a login. Passwords never go in this sheet.
3. **Test data:** start every name you type with `UAT` (e.g. `UAT Phoolbagh Hoarding`) so the records are easy to find. Nothing is deleted afterwards (D40).
4. **Order:** four sessions, about half a day each. Later cases use records from earlier ones.
5. **For each case:** do the steps, write what really happened in *Actual result*, mark **Pass / Fail / Blocked**, and for a Fail add a defect number from the defect log below (with a screenshot). Don't fix anything during UAT.
6. **Phone / tablet:** run Session 1 cases EA-01 and EA-03 and Session 2 case VO-01 on the field tablet.
7. Cases marked *Development team* or *hosting* are shown to the UAT lead by the developers.

Accounts needed: Founder, Director, two Admins, City Manager (city A), Field Executive (city A), a Field Executive or City Manager in city B, Operations, Verifier, two Finance users, Auditor, one vendor owner, one client.

The testing site has a test account for each of them (all `@test.oohrena.local`; the owner gives the password): founder@, director@, admin@, admin2@, citymanager.orai@ and field.orai@ (city A = Orai), citymanager@ and field@ (city B = Gwalior), ops@, verifier@, finance@, finance2@, auditor@, vendor@, vendor2@, client@, client2@, partner@.

## Session 1 — Access, administration, cities

| Test ID | Who | Steps | Expected result | Actual result | Pass / Fail | Defect |
|---|---|---|---|---|---|---|
| UAT-FD-01 | Founder | Admin → Overview. Click a figure (e.g. Sites live) and count the records it opens. | Every figure opens its records and the count matches; all cities visible. |  |  |  |
| UAT-FD-02 | Director | Overview and Approvals open. Then open Admin → System, or try to add a user under Users. | Views and approvals work; System, settings and user creation are refused. |  |  |  |
| UAT-FD-03 | Founder | Compare Overview figures (vendors approved, sites live, bookings active, campaigns live, issues open, money invoiced) with the lists behind them. | Each figure equals its list — no placeholder numbers. |  |  |  |
| UAT-AC-01 | Admin | Employees → add a department and a designation → add an employee with a login and a role. Then Reports → Audit log. | EMP- / department IDs created; audit entries show who did it and when. |  |  |  |
| UAT-AC-02 | Operations (stands for the ordinary Admin, D35) | Try to open a vendor's KYC document, any Finance screen and the audit log. | Each is refused and the refusal is logged. Note D35 in the result. |  |  |  |
| UAT-AC-03 | Admin + a second Admin | Users → change a staff member's role with a reason → second Admin approves in Approvals → check the audit log. | Change recorded with who, what, when, before and after. Note D34 (permissions per role are fixed in the code). |  |  |  |
| UAT-EA-01 | Field Executive | Open My day, Tasks and Sales leads. | Only own tasks, visits and leads. |  |  |  |
| UAT-EA-02 | Field Executive of city A | Paste the address of a city-B inquiry or lead (ID from Admin). | Refused; Admin sees the refusal logged. Area-level limits wait for D33. |  |  |  |
| UAT-EA-03 | Field Executive, on the tablet | Open every menu item. | Only the role's sections; no Users, System or Finance. |  |  |  |
| UAT-CC-01 | Admin | Cities → add a city (state, district). | City gets its CTY- ID in the same application — no new site or database. |  |  |  |
| UAT-CC-02 | Admin | Try to set the new city to Pilot → then do the readiness review (manager, areas, staff, verifier, approved vendor, training, support) → set Pilot. | First attempt refused; after a passed review it opens; history keeps the reason. |  |  |  |
| UAT-CC-03 | Admin | Add the same city again. | Refused with a clear message. |  |  |  |
| UAT-TM-01 | Admin | Location Masters → add a zone and an area under the city. | Each has its parent shown; IDs unique. |  |  |  |
| UAT-TM-02 | Admin | Change the city's manager, or an employee's reporting manager / areas; open the history. | Change applied; earlier values kept in history. |  |  |  |
| UAT-TM-03 | City Manager of city A | Open a city-B record by its address. | Refused (city level; area level waits for D33). |  |  |  |
| UAT-RR-01 | Client, then Vendor | Paste an admin address (e.g. /admin?tab=users) or another account's record ID. | Refused; no data shown. |  |  |  |
| UAT-RR-02 | The person who submitted a record | Try to approve your own submission (KYC you uploaded, your own payment entry, your own survey). | Blocked every time (maker-checker). |  |  |  |
| UAT-RR-03 | Admin with two-factor enrolled | Sign out, sign in: try without the code, then with it. (Needs REQUIRE_2FA_PRIVILEGED=true on the server.) | No access without the code; access after a valid code. |  |  |  |
| UAT-SC-01 | Any staff user, two browsers | Sign in on both → Account & Security → Signed-in devices → Sign out everywhere (or Admin suspends the user). | The other browser is signed out on its next action. |  |  |  |
| UAT-SC-04 | Development team | Run the refusal list (role-matrix tests and Duet module M25) and show the results. | Each action with too few rights is refused by the server. |  |  |  |
| UAT-AL-01 | Admin | Approve something, then Reports → Audit log → Details. | Who, what, when, before / after, reason and the record ID present. |  |  |  |
| UAT-AL-02 | Admin | Look for any way to edit or delete an audit entry. | None exists. |  |  |  |
| UAT-AL-03 | Verifier / Admin | Approve one item and reject another with a reason; open the audit log. | Both reasons recorded. |  |  |  |

## Session 2 — Workforce, sales CRM, vendor onboarding, KYC

| Test ID | Who | Steps | Expected result | Actual result | Pass / Fail | Defect |
|---|---|---|---|---|---|---|
| UAT-TA-01 | Admin + Field Executive | Tasks → new task to the Field Executive → accept → start → submit with evidence → Admin reviews → approve → complete. | Every status in order, each with person and time. |  |  |  |
| UAT-TA-02 | Admin | Return a submitted task for rework with a reason; cancel another task with a reason. | Rework loop works; the cancelled task keeps its reason and history. |  |  |  |
| UAT-TA-03 | Field Executive | Look at a task whose due date has passed (nobody edits it). | Shows Overdue by itself and goes up the reporting line. |  |  |  |
| UAT-TA-04 | Admin | Complete a task about a site; open the site in Listings. | The site's verification status hasn't changed. |  |  |  |
| UAT-RP-01 | Field Executive, then City Manager | Daily reports → submit today's report → the manager opens it. | Visible to the manager; figures come from records. |  |  |  |
| UAT-RP-02 | Admin | Change a record (e.g. approve a listing) and refresh Overview. | The figure changes. |  |  |  |
| UAT-RP-03 | City Manager, then Field Executive | Open Overview / reports. | Each sees only their own scope. |  |  |  |
| UAT-EX-01 | Admin | Employees → exit an employee (hand over open work). | Login refused at once; their records stay. |  |  |  |
| UAT-EX-02 | Admin | Check the handed-over tasks. | Tasks moved with their history. |  |  |  |
| UAT-EX-03 | The exited employee's tablet | Try any action / sign in again. | Refused. |  |  |  |
| UAT-VO-01 | Field Executive | Sales leads → new media-owner lead → appointment → meeting / visit (GPS + photo) → consent → Register as vendor. | Vendor record created and linked to the lead (VND- shown on the lead). |  |  |  |
| UAT-VO-02 | Field Executive | Create a lead with the same mobile again. | Duplicate warning or block. |  |  |  |
| UAT-VO-03 | Admin | Open the new vendor's page. | Registered, Verified and Active shown separately; registration alone is not Active. |  |  |  |
| UAT-VO-04 | Field Executive, then City Manager | Record the meeting outcome on the appointment; the manager opens the lead. | Outcome stored and visible to the manager. |  |  |  |
| UAT-CN-01 | Field Executive | On the lead, read the privacy notice and record consent. | Consent stored with date and user. (Wording: D29.) |  |  |  |
| UAT-CN-02 | Field Executive | Try Register as vendor on a lead without consent. | Blocked. |  |  |  |
| UAT-CN-03 | Field Executive | Change the consent status on the lead. | The earlier consent stays in history. |  |  |  |
| UAT-KY-01 | Vendor | KYC & Profile → upload PAN and the documents on the checklist. | Stored and listed under the vendor; Admin sees them. |  |  |  |
| UAT-KY-02 | Employee A, then Verifier B | A uploads a vendor's KYC from the sales lead and tries to approve it; B approves. | A is blocked; B can decide. |  |  |  |
| UAT-KY-03 | Admin, then Vendor | Reject the KYC with a reason → the vendor fixes and resubmits → approve. | Reason visible to the vendor; history kept. |  |  |  |
| UAT-KY-04 | Another vendor / a client | Open the KYC document address. | Refused; access logged. |  |  |  |

## Session 3 — Media inventory, verification, agreements, activation, support

| Test ID | Who | Steps | Expected result | Actual result | Pass / Fail | Defect |
|---|---|---|---|---|---|---|
| UAT-MS-01 | Vendor | Inventory → add three listings (or one survey + two listings). | Three separate INV- records under the vendor. |  |  |  |
| UAT-MS-02 | Verifier | Verify only one of them; open the vendor page. | The vendor isn't treated as fully verified; the others stay pending. |  |  |  |
| UAT-MS-03 | Admin | Look for any way to create a site without a vendor. | None — listings come only from a vendor or a survey accepted for a vendor. |  |  |  |
| UAT-ID-01 | Admin | Look at the IDs on Vendors and Listings. | No duplicates. |  |  |  |
| UAT-ID-02 | Vendor / Admin | Edit a listing and a vendor profile. | IDs unchanged. |  |  |  |
| UAT-ID-03 | Admin | Create comparable records in the second city. | IDs continue the same sequence; unique across cities. |  |  |  |
| UAT-VF-01 | Verifier (not on the vendor's team) | Verify listings → open the site → decide. | Decision recorded with the verifier's name. |  |  |  |
| UAT-VF-02 | Verifier / Admin | Look at a site that has photos and GPS but no review; approve one whose site GPS isn't verified. | Not verified until reviewed; approving without a verified GPS asks for a GPS note and shows "Approved without a GPS check" (D43). |  |  |  |
| UAT-VF-03 | Verifier | Verify listings → open a site whose vendor recorded a permit: compare the Permit row with the Ownership row; then open Site Ownership. | Two separate records: the permit (number, authority, dates, document, recorded by the vendor) and the ownership evidence (verified or rejected on its own). |  |  |  |
| UAT-VF-04 | Admin | Open the listing's history after several decisions. | All decisions with reasons. |  |  |  |
| UAT-AG-01 | Admin + second Admin | Agreements → new text version → second Admin approves → issue to the vendor. | The approved version is applied and recorded. (Real text from legal.) |  |  |  |
| UAT-AG-02 | Vendor owner, then Admin | Vendor → Agreement → accept; Admin opens it. | Status, effective and expiry dates visible. |  |  |  |
| UAT-AG-03 | Admin | Create a new text version. | Earlier versions kept; issued agreements keep their own copy. |  |  |  |
| UAT-AV-01 | Admin | For a vendor with KYC, an agreement and a verified site: vendor page → Activate. | Active Media Partner. |  |  |  |
| UAT-AV-02 | Admin | Try the same for a vendor without a verified site. | Not activated; the missing item shown. |  |  |  |
| UAT-AV-03 | Vendor | Availability calendar → block dates / add an offline booking. | Availability recorded, changes kept. |  |  |  |
| UAT-SP-01 | Vendor, then Admin | Support → raise a ticket; Admin assigns a department and a person. | Assigned and visible to the assignee. |  |  |  |
| UAT-SP-02 | Admin, then Vendor | Escalate → resolve with a note → vendor confirms. | Closed; every step in history. |  |  |  |
| UAT-SP-03 | Vendor | Reopen the ticket with a reason. | Reopened; history kept. |  |  |  |

## Session 4 — Campaign, finance, exports, backup, second city, security, load

| Test ID | Who | Steps | Expected result | Actual result | Pass / Fail | Defect |
|---|---|---|---|---|---|---|
| UAT-CW-01 | Client, then Admin / Operations | Client sends an inquiry → Admin Inbox → assign a vendor → build the quote from approved rates → release. | Only authorised staff can issue it; the rate comes from the approved media rate. |  |  |  |
| UAT-CW-02 | Verifier / Field Executive | Try to build or release a quote. | Refused. |  |  |  |
| UAT-CW-03 | Admin, Vendor, partners | Booking → work orders (vendor and printing / installation) → installation proof → All Clear → monitoring. | Each step recorded with its evidence. |  |  |  |
| UAT-CW-04 | Admin, then Client | Generate the proof report; open each entry. | Built only from stored, verified records; each entry traces to one. |  |  |  |
| UAT-FW-01 | Finance A, then Finance B | Record a client payment with proof; B verifies. | A second person is required. |  |  |  |
| UAT-FW-02 | Finance A | Try to verify your own entry. | Blocked. |  |  |  |
| UAT-FW-03 | Finance | After the controlled campaign: reconciliation for its booking. | Invoices and payments reconcile; no unexplained difference. (Needs the real campaign, G10.) |  |  |  |
| UAT-FW-04 | Admin / Finance | Look for online payment or automatic settlement anywhere. | None; payouts are manual with maker-checker. |  |  |  |
| UAT-DE-01 | Field Executive / Client | Look for Export CSV on audit, offline bookings and reports. | No export, or refused. |  |  |  |
| UAT-DE-02 | Admin | Export the audit log CSV. | The export itself is logged with user and scope. |  |  |  |
| UAT-DE-03 | A user without finance / KYC rights | Export what you can and open the file. | No bank numbers or PAN in it. |  |  |  |
| UAT-SC-02 | Anyone | Open the site with http:// in the address. | Moved to https://; padlock shown. (On production.) |  |  |  |
| UAT-SC-03 | Signed out / another user | Paste a KYC file address. | Refused. |  |  |  |
| UAT-BR-01 | Development / hosting | Show the daily backup event (Admin → System) with BACKUP_S3_BUCKET set. | Backup completed and recorded. |  |  |  |
| UAT-BR-02 | Development / hosting | Restore the latest backup to staging (docs/BACKUP_RESTORE_RUNBOOK.md). | Restored; integrity check passed; result written down. |  |  |  |
| UAT-BR-03 | Management + development | Management sets the recovery objectives; run the drill. | Result compared with the objectives. |  |  |  |
| UAT-SR-01 | Admin | Create the second (dummy) city. | Same application and database. |  |  |  |
| UAT-SR-02 | Teams of both cities | Lead → registration → KYC → listing → activation in both cities. | Same workflow works in both. |  |  |  |
| UAT-SR-03 | City-scoped users | Open the other city's lists and records. | No cross-city access. |  |  |  |
| UAT-SR-04 | Founder | Overview with and without the city filter. | Both cities appear; totals add up. |  |  |  |
| UAT-SR-05 | Development team | Show the repository and the database (System page commit; Atlas). | One codebase, one shared database. |  |  |  |
| UAT-LP-01 | Development team (P4-5) | Concurrent-user run with the load tool. | Measured against approved thresholds (D36). |  |  |  |
| UAT-LP-02 | Development team (P4-5) | Document uploads in volume. | Measured against thresholds. |  |  |  |
| UAT-LP-03 | Development team (P4-5) | Searches and reports on a large test dataset. | Response times recorded. |  |  |  |
| UAT-LP-04 | Development team (P4-5) | Background jobs and burst requests. | Limits enforced; behaviour recorded. |  |  |  |

## Defect log

| # | Test ID | What happened (steps to reproduce) | Expected | Screenshot | Severity (blocks launch / should fix / cosmetic) | Fixed in (commit) | Retested by / date |
|---|---|---|---|---|---|---|---|
| D-001 | | | | | | | |
| D-002 | | | | | | | |
| D-003 | | | | | | | |

## Sign-off

| | Name | Signature | Date |
|---|---|---|---|
| UAT lead (Orai) | | | |
| Development lead | | | |
| Authorized management | | | |
