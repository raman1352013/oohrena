# Phase-1 gap status — code checked on 16 Dec 2026

Checked against the Founder's Phase-1 package of 13 Dec 2026 (Master Manual, Quick Reference, Gap Register, Closure & Acceptance Checklist). That package was written from the 11 Dec developer report. This file says what the **code on `main`** does today (commit `a098eae`, live API on Render runs the same commit). It is a developer statement, not QA evidence and not Founder acceptance.

**Numbering:** "D-01 … D-14" below are the **Founder's** decisions. The vendor-blueprint questions in `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md` also use "D8 … D13"; they are a different list (that file's D13 is about re-verification dates, not the Founder's D-13 photo age).

## Since the 11 Dec report (not in the Founder package)

- 13 Dec fix list F1–F13 built (running commit on health, storage guard, approved-quote queue, past-validity booking refused, bank verification queue, refunds list, one mobile rule, start-without-install exception, settings drift).
- 14 Dec live test report P0/P1/P2 built (payout needs verified bank + verified client receipts, duplicate bank detection, re-auth for bank change, field-level errors, …).
- Vendor blueprint: site GPS capture with accuracy limit and Admin field check (V1.9), Correction Requested + Expired statuses, photo types day / night / near / far, verifier console with Pass/Fail checklist rounds (V1.13), re-verification cycle of live listings with reminders and expiry (V1.17), vendor public profile.
- Automated tests: 424 (351 API, 15 web, 58 shared), all passing on GitHub CI since 16 Dec (CI had been red since 27 Nov because of lint and a library security notice; fixed).

## G-01 … G-18

| Gap | Founder rule | Code today | Status | Needs |
|---|---|---|---|---|
| G-01 (D-02) | Approved quote version → advance → Admin verifies payment → availability recheck → booking | Booking is created from an approved, unexpired quote once every site is confirmed; it does **not** wait for a verified payment. Invoices carry an advance %. | **Open — owner decision D15** (`VENDOR_BLUEPRINT_BUILD_PLAN.md`) | Code: configurable payment terms (50 % proposed default, Admin special terms) and a "payment verified" gate before booking |
| G-02 (D-07) | All Clear due 10 days after installation | **Built 16 Dec** (`fix/g02-all-clear-10-days`): due 10 calendar days from the installation-proof upload day (`proof.layer2.window_days` = 10, no 7 left); reminders, overdue, escalation as before; Admin/Ops extend with a reason (limit `proof.layer2.max_extensions` 1 × `extension_max_days` 5), beyond it Admin-only override; every move kept on the case and audited | **Built — evidence via UAT-09** | Live: Admin → Settings sets `proof.layer2.window_days` to 10 (live DB still holds 7). Founder C-09 (extension limit) |
| G-03 (D-09) | 100 m radius (proposed), configurable, exceptions, GPS alone not proof | Installation proof stores GPS + distance; beyond `proof.gps_mismatch_m` (**100 m**, configurable) it is flagged; a flagged set can be approved only with a reason; 2 before + 3 after photos required. Listing GPS: accuracy ≤ 20 m or Admin field check. | **Mostly built** | Founder C-05 (radius per asset type / non-urban); then per-type setting |
| G-04 (D-13) | Asset photos ≤ 30 days; expiry triggers re-verification | Setting `photo.max_age_days` = 30 exists but is **not enforced**; no photo capture date read. A re-verification flow now exists (V1.17, cycle 90 days) that an expired photo could trigger. | **Open** | Founder C-10 (at approval only, or continuously); then code **Owner (24 Dec 2026): not now — rule stays off until after launch.** |
| G-05 (S-02) | Vendor ID `VND-ORI-000123` | `VND-000001` | **Open** | Founder C-07 (city codes, what to do with existing IDs); then code |
| G-06 (D-08) | Monitoring mandatory on 4 triggers; ₹1,00,000 proposed threshold | Admin switches monitoring on per campaign with a reason; installer can never monitor own site; results Satisfactory / Issues found; final verification blocked while required monitoring is open | **Partly built** | Founder C-04 (what "campaign value" is); then automatic triggers (contract flag, value, failed All Clear) **Owner (24 Dec 2026): monitoring stays manual — Admin switches it on per campaign with a reason; no automatic triggers.** |
| G-07 (D-11) | 16 logical roles | 8 platform roles: client, vendor, admin, growth_partner, finance, verifier, ops, auditor. Plus vendor team roles owner / manager / field / accounts, and partner categories printing / execution / monitoring. Server-side checks on every endpoint; 403/404 tests. `docs/ROLE_PERMISSIONS.md` still describes 5 roles. | **Partly built** | Founder C-01, C-02; then map 16 → roles and update the matrix |
| G-08 | Ownership / authorisation **document** upload, verified before approval | **Built 17 Dec** (`feat/g08-ownership-document`): vendor attaches up to 5 documents (PDF / JPG / PNG, encrypted) to the ownership declaration on Site Ownership; Verify is refused without one; a listing is approved only when the declaration is **verified** (also missing / rejected / authorisation ended, as before). A new document or a changed owner / authorisation sends it back to "To verify" (a changed owner clears the old documents). Verifier, Ops, Auditor and Admin can open the documents; every staff view is logged. Live: sites approved earlier keep running; their next approval (re-verification, critical edit) needs it | **Built — evidence via UAT** | Live clean-up: ask vendors of pending listings to attach documents |
| G-09 | WhatsApp status | Not integrated. "WhatsApp" exists only as an inbox source label for leads logged by Admin. | **State: not in Phase-1 code** | Founder to confirm out of scope |
| G-10 | Payment gateway status | Not integrated (AGENTS rule: Phase 2). Manual payments with proof file, Finance maker-checker, duplicate UTR blocked. | **State: manual** | Founder C-12 (approve manual fallback) |
| G-11 | API inventory with examples | `docs/openapi.yaml` covers ~13 path groups; the API has ~300 endpoints | **Open (docs)** | Generate full inventory |
| G-12 | ERD, schema, migrations | `docs/SCHEMA.md` exists but misses 19 newer collections; MongoDB has no migrations (indexes live in the models) | **Open (docs)** | Update schema + ERD |
| G-13 (D-04) | Six lifecycle stages, configurable, no hard-coded % | Six stages read from the booking's records; % per stage in `cancellation.stage_fee_pct` with second-person approval; days-before-start fee until every % is set (D16) | **Built 24 Dec 2026** | CA/Legal for the six values; D48 (cancel a Live campaign) |
| G-14 (D-10) | Eight closure conditions, 5-day window | **Built 17 Dec** (`fix/g14-closure-eight-conditions`): the checklist shows the Founder's eight in order — 1 work orders completed (vendor work orders + no open service work order), 2 installation proof verified every site, 3 All Clear verified every site, 4 monitoring verified where required, 5 every exception resolved (was: mandatory only), 6 finance reconciled, 7 complete Digital Proof Report issued, 8 client accepted or 5-day window elapsed — then Admin final verification and booking period. Normal close refused while any is open; override Admin-only with a reason, audited | **Built — evidence via UAT-15** | Founder C-08 (window starts at report issue today) |
| G-15 | Email / SMS provider, retry logs | Email over SMTP supported (required in production); SMS not integrated (OTP returns 503). **Retry built 17 Dec** (`feat/g15-email-retry`): a failed send is tried again after 5, 30 and 120 minutes (`notifications.retry_minutes`, job `notification_retry` every 5 min), then left as failed; every attempt is on the notification row (`attempts`, `attemptLog`, `nextAttemptAt`) and in the Admin delivery log. Messages with a sign-in link or code (invite, password reset, OTP, email verify) are never stored or retried | **Retry built; provider open** | Provider choice (C-13) |
| G-16 | Security review, restore test | Backup/restore script exists; no restore on a copy of live data yet; no written security review | **Open (ops)** | Run restore drill; security review |
| G-17 (D-12) | Written CA approval before production finance | Finance built (invoices, credit notes, maker-checker, reconciliation); **no "production finance" switch** in code; CA review not done | **Open — owner decision D17** | CA letter; code: activation gate |
| G-18 | Real Orai pilot | Not started | **Open** | Founder / Operations |

Other decisions:

| Decision | Code today | Status |
|---|---|---|
| D-01 Admin-only quotation | Only Admin builds and issues quotes; versions; validity; PDF; client never sees vendor cost; vendor gets 403 | Built — evidence via UAT-03/04 |
| D-03 48 h hold, one extension | 48 h (`hold.payment_window_h`), auto-release job every 15 min; **no extension feature** | Open — Founder C-06 (extension length) |
| D-05 Contact visibility | Contacts never shown between client and vendor; bank-detail views logged | Built (stricter than D-05) — C-03 |
| D-06 All Clear authorisation | Only the party from the site-ownership record (owner or authorised vendor; owner/manager role) can submit | Built — evidence via UAT-08 |
| D-14 Inclusive dates | One shared `daysInclusive` function | Built — evidence via UAT-16 |
| S-03 / S-04 | 2 before + 3 after photos; permit reminders 60/30/7 | Built |

## What blocks Phase-1 acceptance today

1. Code gaps the developer can close without new answers: **G-01, G-02, G-08, G-13 (structure), G-14, G-15 retry, G-17 gate, G-11/G-12 docs.**
2. Code that waits on Founder answers: **G-03 (C-05), G-04 (C-10), G-05 (C-07), G-06 (C-04), G-07 (C-01/C-02), D-03 (C-06).**
3. Not code: restore drill + security review (G-16), CA letter (G-17), Email/SMS provider (G-15), UAT-01 … UAT-20 with evidence, real Orai pilot (G-18), live data clean-up, Founder sign-off.
