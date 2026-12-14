# OOHRENA — End-to-end test report (14 Dec 2026)

## Summary

| | |
|---|---|
| What was tested | One full campaign, start to finish: vendor listing → partner approvals → client inquiry → quote → booking → payment (maker-checker) → artwork → printing → QC → dispatch → installation → installation proof (Layer 1) → owner All Clear (Layer 2) → independent monitoring (Layer 3) → exception + corrective work → Admin final verification → proof report PDF → client acceptance |
| Code | `main` at commit `201d4d5`, API + web run locally |
| Database | The project's MongoDB Atlas database `oohrena` (records are real and stay there) |
| Users | 16 user roles/accounts (list below) |
| Result | **115 of 115 flow steps passed · 39 of 39 security/rule checks passed** |
| Total run time | 5 min 16 s (includes 2 forced 61-second waits for the login rate limit) |
| UI check | Client, Admin and Vendor screens opened in the browser — **6 UI/data issues found** (section 4); #1–#3 fixed on branch `fix/e2e-dec14-high-bugs` |

**Important:** this was a system test with generated photos on a local API. It does **not** count as "MVP Ready" (AGENTS.md rule 16). That needs one real campaign on the live system, with real site photos, real GPS and real partners. The live Render/Vercel deployment was not tested.

## 1. Records created by this test (search "TEST E2E" in Admin)

| Record | ID |
|---|---|
| Listing (Gwalior, Phoolbagh) | `INV-HRD-000009` |
| Inquiry → Quote | `LD-2026-000011` → `QT-2026-000005-V1` (₹74,340) |
| Booking → Campaign → Vendor work order | `BK-2026-000003` → `CMP-2026-000003` → `WO-2026-000003` |
| Invoice → Payment (advance ₹37,170) | `TXI-2026-000003` → `PAY-2026-000003` (recorded by Finance, verified by Finance B) |
| Official partner applications (now **Active**) | Vendor A printing `OPA-2026-000005`, Vendor A execution `OPA-2026-000006`, new monitoring vendor `VND-000013` `OPA-2026-000007` |
| Service work orders | printing `SWO-2026-000001`, installation `SWO-2026-000002`, monitoring `SWO-2026-000003`, corrective `SWO-2026-000004` |
| Installation proof → All Clear → Monitoring | `INS-2026-000003` → `ALC-2026-000002` → `MON-2026-000001` |
| Exception | `ISS-2026-000002` (raised by client, fixed, resolved) |
| Proof report | `PRR-2026-000001` v1 — COMPLETE, 3 pages, 6 images, accepted by client (copy: `docs/E2E_TEST_PROOF_REPORT_PRR-2026-000001.pdf`) |

Left over from two earlier, incomplete runs (same day):
- `INV-HRD-000007`: live listing with no booking.
- `INV-HRD-000008` / `BK-2026-000002` / `CMP-2026-000002`: Layers 1 and 2 are done. Exception `ISS-2026-000001` is **still open**, which is why the Admin overview shows "1 open issues".
- `VND-000012`: a registered monitoring vendor with no PAN and KYC not approved.

## 2. Results by user

| User (test account) | Steps | Passed |
|---|---|---|
| Admin | 47 | 47 |
| Vendor A — media owner / printing partner / execution partner | 38 | 38 |
| Client A | 19 | 19 |
| New vendor → Monitoring partner | 15 | 15 |
| Ops | 9 | 9 |
| Client B (other client — must see nothing) | 6 | 6 |
| Finance (maker) + Finance B (checker) | 6 | 6 |
| Public (not signed in) | 4 | 4 |
| Vendor B (KYC pending — must see nothing) | 3 | 3 |
| Auditor | 3 | 3 |
| Growth partner | 3 | 3 |
| Verifier | 1 | 1 |

## 3. Rules confirmed (selection of the 39 checks)

- **Another user's record returns 404:** Client B can't see or approve Client A's lead, quote, artwork, issue or report. Vendor B can't touch Vendor A's listing or proof. The installer can't open the monitoring order.
- **Wrong role returns 403:**
  - A client can't approve listings, create bookings, verify payments or do final verification.
  - A vendor can't read campaign verification or download the report.
  - An auditor or growth partner can't use admin actions.
- **Reason is mandatory (400):** listing rejection, artwork rejection, QC fail, installation proof rejection, monitoring send-back, and a report revision request.
- **Maker-checker:** the person who records a payment can't verify it. A payment without a proof file is refused.
- **Order of work enforced (409):**
  - Printing can't start before the artwork is approved.
  - Installation can't start before QC passes, and dispatch is refused after a failed QC.
  - Monitoring can't complete before every site is inspected.
  - A booking can't be made twice from the same quote.
  - An issue can't close while its corrective order is open.
  - Final verification is refused while an exception is open.
  - A report can't be accepted twice.
- **Partner rule:** work goes only to **Active** partners in the right category. A monitoring order to a non-monitoring partner is refused.
- Wrong password → 401. No session → 401.

## 4. Issues found

| # | Severity | Where | What happens | Proof |
|---|---|---|---|---|
| 1 | High — **fixed** | Client → Overview "Campaign tracker" and Bookings | `BK-2026-000003` is installed, verified and its report accepted, but the tracker still ticks only Inquiry + Quotation. Booking, Execution and Report stay unticked. **Fix:** `GET /bookings` now returns `progressStep` (shared `campaignProgressStep`): Execution after booking, Report after final verification, all done with a COMPLETE report. | Seen in browser as Client A |
| 2 | Medium — **fixed** | Admin → Campaigns, "Verification" column | "Open" is the button that opens the dialog, not a status. The list didn't show the final status at all, though `GET /campaigns/CMP-2026-000003/verification` returns `final.status = verified`. **Fix:** the list API sends `finalVerification`, and the column shows a status pill (Not verified / Verified) next to the button. | Browser + API |
| 3 | High — **fixed** | Vendor login | 3 of the 6 KYC-approved vendors in the database have no `onboarding.submittedAt`, Test Vendor A among them. They land in the onboarding wizard ("2 / 8") instead of their dashboard, so they can't see work orders in the UI. They were approved before the onboarding wizard existed. **Fix:** a KYC-approved vendor is never sent to the wizard; no data change needed. | Browser as Vendor A + DB count |
| 4 | Medium | Client → "Proof of display" | Header says "Scheduled" and "Layer 3 not required", while the same screen shows "L3 Verified". | Screenshot |
| 5 | Medium | Vendor work order `WO-2026-000003` | Stays `scheduled` after the installation proof was approved. Possibly because the campaign starts 17 Dec, but the status doesn't reflect that the site is installed. | DB |
| 6 | Medium | Client → Bookings | A "Cancel" button is still shown on a finally verified booking. Whether the API refuses the cancel was **not tested** (it would cancel a real record). | Browser |
| 7 | Medium | Speed | Median step 0.96 s. 14 steps over 2 s, slowest 8.4 s (table below). From this computer one Atlas round trip is ~75 ms, so these steps make roughly 50–100 database calls one after another. On Render (near Atlas) it should be faster, but it needs measuring on live. | Timings below |
| 8 | Medium | Login rate limit | 10 logins per minute per IP address (`AUTH_RATE_LIMIT_PER_MINUTE`). The 12th login in a minute got "Too many requests" (429). An office where many staff share one internet connection can hit this at the start of the day. Founder decision: keep it or raise it. | Run 1 |
| 9 | Low | All Clear submit by another vendor | With an incomplete form the API answers 400 (validation) before 404 (ownership). With a complete form it correctly answers 404, so no data leaks. | Run 2 vs run 3 |
| 10 | Info | Emails | `SMTP_URL` is not set locally, so reset, invite and verification emails are not sent. Check that it is set on Render. | API log |
| 11 | Info | Data hygiene | The Admin listings contain junk entries ("qwqw", "qweqe", city "KUALA LUMPUR", "listing title") from manual testing. F7 in the handoff covers removing them. | Admin → Inventory |

## 5. Slowest steps (run 3)

| Time | User | Step |
|---|---|---|
| 8.4 s | Admin | Create booking (transaction, holds capacity) |
| 8.1 s | Admin | Issue vendor work order (WO-) |
| 7.5 s | Admin | Approve quote (release to client) |
| 7.2 s | Client A | Approve quote |
| 6.9 s | Admin | Approve monitoring vendor KYC |
| 6.7 s | Client A | Send inquiry |
| 5.6 s | Admin | Approve listing (goes live) |
| 4.1 s | Admin | Approve installation proof |
| 4.0 s | Finance B | Verify payment |
| 3.4 s | Client A | Raise issue |

Each login takes about 1.1 s. That is password hashing by design, not a problem.

## 6. Not covered by this test

- The live site (Render + Vercel), real phones, and a 1366 px / phone-width visual pass.
- Real photos with EXIF/GPS from a phone camera (generated images were used), and night photos.
- SMS OTP (no provider yet), email delivery, scheduled jobs (All Clear overdue → escalated, proof reminders), and booking cancellation / refunds / credit notes.
- External (VBCC) bookings `XBK-`, vendor payouts, CSV import, the referral wallet, and city gating.

## 7. Every step

### 0. System health + logins

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | public | API health | Flow | ✅ 200 | 67 ms |
| 2 | Admin | Login (admin@test.oohrena.local) | Flow | ✅ 200 | 1.1 s |
| 3 | Ops | Login (ops@test.oohrena.local) | Flow | ✅ 200 | 1.0 s |
| 4 | Finance | Login (finance@test.oohrena.local) | Flow | ✅ 200 | 1.0 s |
| 5 | Finance B | Login (finance2@test.oohrena.local) | Flow | ✅ 200 | 1.1 s |
| 6 | Client A | Login (client@test.oohrena.local) | Flow | ✅ 200 | 1.0 s |
| 7 | Client B | Login (client2@test.oohrena.local) | Flow | ✅ 200 | 1.0 s |
| 8 | Vendor A (media owner) | Login (vendor@test.oohrena.local) | Flow | ✅ 200 | 1.1 s |
| 9 | Vendor B (KYC pending) | Login (vendor2@test.oohrena.local) | Flow | ✅ 200 | 1.0 s |
| 10 | Auditor | Login (auditor@test.oohrena.local) | Flow | ✅ 200 | 1.6 s |
| 11 | Verifier | Login (verifier@test.oohrena.local) | Flow | ✅ 200 | 1.3 s |
| 12 | Growth partner | Login (partner@test.oohrena.local) | Flow | ✅ 200 | 1.7 s |
| 13 | Vendor A (media owner) | Read own vendor profile | Flow | ✅ 200 | 696 ms |
| 14 | public | Wrong password refused | Rule check (expects 401) | ✅ 401 | 1.0 s |
| 15 | public | No session → admin API refused | Rule check (expects 401) | ✅ 401 | 8 ms |

### 1. Vendor lists a site, Admin verifies it

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Vendor A (media owner) | Create listing (draft) | Flow | ✅ 201 | 737 ms |
| 2 | Vendor A (media owner) | Upload 3 site photos | Flow | ✅ 201 | 1.7 s |
| 3 | Vendor A (media owner) | Submit listing for review | Flow | ✅ 200 | 1.3 s |
| 4 | Vendor A (media owner) | Declare ownership (self) | Flow | ✅ 200 | 934 ms |
| 5 | Vendor B (KYC pending) | Other vendor edits this listing → 404 | Rule check (expects 404) | ✅ 404 | 518 ms |
| 6 | Client A | Client approves a listing → 403 | Rule check (expects 403) | ✅ 403 | 469 ms |
| 7 | Admin | Reject listing without reason → 400 | Rule check (expects 400) | ✅ 400 | 482 ms |
| 8 | Admin | Approve listing (goes live) | Flow | ✅ 200 | 5.6 s |
| 9 | Vendor A (media owner) | Set availability to managed | Flow | ✅ 200 | 889 ms |
| 10 | public | Listing visible in public search | Flow | ✅ 200 | 130 ms |

### 2. Official partners (printing, execution, monitoring)

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | New vendor (monitoring) | Self-register as vendor | Flow | ✅ 201 | 3.2 s |
| 2 | New vendor (monitoring) | Upload PAN document | Flow | ✅ 201 | 1.0 s |
| 3 | New vendor (monitoring) | Upload GST document | Flow | ✅ 201 | 1.1 s |
| 4 | New vendor (monitoring) | Onboarding: business details + PAN | Flow | ✅ 200 | 989 ms |
| 5 | New vendor (monitoring) | Vendor approves own KYC → 403 | Rule check (expects 403) | ✅ 403 | 228 ms |
| 6 | Admin | Approve monitoring vendor KYC | Flow | ✅ 200 | 6.9 s |
| 7 | Vendor A (media owner) | Apply as printing partner | Flow | ✅ 201 | 1.9 s |
| 8 | Vendor A (media owner) | Add printing capability + rate card | Flow | ✅ 200 | 847 ms |
| 9 | Vendor A (media owner) | Upload facility_photo | Flow | ✅ 201 | 1.2 s |
| 10 | Vendor A (media owner) | Upload equipment_list | Flow | ✅ 201 | 1.3 s |
| 11 | Vendor A (media owner) | Upload work_sample | Flow | ✅ 201 | 1.1 s |
| 12 | Vendor A (media owner) | Submit printing application | Flow | ✅ 200 | 1.0 s |
| 13 | Admin | printing: move to under review | Flow | ✅ 200 | 1.6 s |
| 14 | Admin | printing: verify kyc | Flow | ✅ 200 | 1.3 s |
| 15 | Admin | printing: verify capability | Flow | ✅ 200 | 1.3 s |
| 16 | Admin | printing: verify rateCard | Flow | ✅ 200 | 846 ms |
| 17 | Admin | printing: approve | Flow | ✅ 200 | 754 ms |
| 18 | Admin | printing: activate | Flow | ✅ 200 | 1.4 s |
| 19 | Vendor A (media owner) | Apply as execution partner | Flow | ✅ 201 | 1.9 s |
| 20 | Vendor A (media owner) | Add execution capability + rate card | Flow | ✅ 200 | 1.8 s |
| 21 | Vendor A (media owner) | Upload team_list | Flow | ✅ 201 | 1.6 s |
| 22 | Vendor A (media owner) | Upload work_sample | Flow | ✅ 201 | 1.2 s |
| 23 | Vendor A (media owner) | Submit execution application | Flow | ✅ 200 | 1.6 s |
| 24 | Admin | execution: move to under review | Flow | ✅ 200 | 1.9 s |
| 25 | Admin | execution: verify kyc | Flow | ✅ 200 | 1.2 s |
| 26 | Admin | execution: verify capability | Flow | ✅ 200 | 1.3 s |
| 27 | Admin | execution: verify rateCard | Flow | ✅ 200 | 1.3 s |
| 28 | Admin | execution: approve | Flow | ✅ 200 | 1.3 s |
| 29 | Admin | execution: activate | Flow | ✅ 200 | 1.2 s |
| 30 | New vendor (monitoring) | Apply as monitoring partner | Flow | ✅ 201 | 1.3 s |
| 31 | New vendor (monitoring) | Add monitoring capability + rate card | Flow | ✅ 200 | 675 ms |
| 32 | New vendor (monitoring) | Upload team_list | Flow | ✅ 201 | 799 ms |
| 33 | New vendor (monitoring) | Submit monitoring application | Flow | ✅ 200 | 993 ms |
| 34 | Admin | monitoring: move to under review | Flow | ✅ 200 | 626 ms |
| 35 | Admin | monitoring: verify kyc | Flow | ✅ 200 | 764 ms |
| 36 | Admin | monitoring: verify capability | Flow | ✅ 200 | 1.1 s |
| 37 | Admin | monitoring: verify rateCard | Flow | ✅ 200 | 731 ms |
| 38 | Admin | monitoring: approve | Flow | ✅ 200 | 1.2 s |
| 39 | Admin | monitoring: activate | Flow | ✅ 200 | 1.2 s |

### 3. Client inquiry → Admin quote → Client approval → Booking

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Client A | Search Gwalior listings | Flow | ✅ 200 | 634 ms |
| 2 | Client A | Send inquiry (lead) | Flow | ✅ 201 | 6.7 s |
| 3 | Client B | Other client opens this lead → 404 | Rule check (expects 404) | ✅ 404 | 359 ms |
| 4 | Admin | Lead → under review | Flow | ✅ 200 | 701 ms |
| 5 | Admin | Unknown lead status → 400 | Rule check (expects 400) | ✅ 400 | 344 ms |
| 6 | Admin | Assign lead to vendor A | Flow | ✅ 201 | 1.4 s |
| 7 | Admin | Build quote (server computes totals) | Flow | ✅ 201 | 2.1 s |
| 8 | Admin | Approve quote (release to client) | Flow | ✅ 200 | 7.5 s |
| 9 | Client B | Other client approves this quote → 404 | Rule check (expects 404) | ✅ 404 | 343 ms |
| 10 | Client A | Download quote PDF | Flow | ✅ 200 | 1.1 s |
| 11 | Client A | Approve quote | Flow | ✅ 200 | 7.2 s |
| 12 | Client A | Client creates booking → 403 | Rule check (expects 403) | ✅ 403 | 246 ms |
| 13 | Admin | Create booking (transaction, holds capacity) | Flow | ✅ 201 | 8.4 s |
| 14 | Admin | Book the same quote twice → 409 | Rule check (expects 409) | ✅ 409 | 761 ms |
| 15 | Admin | Issue vendor work order (WO-) | Flow | ✅ 201 | 8.1 s |
| 16 | Client A | See booking in My bookings | Flow | ✅ 200 | 628 ms |

### 4. Invoice + payment (maker-checker)

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Admin | Create invoice | Flow | ✅ 201 | 1.7 s |
| 2 | Finance | Payment without proof file → 400 | Rule check (expects 400) | ✅ 400 | 628 ms |
| 3 | Finance | Record advance payment with UTR proof (maker) | Flow | ✅ 201 | 2.0 s |
| 4 | Finance | Maker verifies own payment → refused | Rule check (expects 403) | ✅ 403 | 434 ms |
| 5 | Client A | Client verifies payment → 403 | Rule check (expects 403) | ✅ 403 | 192 ms |
| 6 | Finance B | Verify payment (checker) | Flow | ✅ 200 | 4.0 s |
| 7 | Client A | See own payments | Flow | ✅ 200 | 263 ms |

### 5. Creative approval → Printing → QC → Dispatch

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Admin | Issue printing work order to Active printing partner | Flow | ✅ 201 | 729 ms |
| 2 | Admin | Monitoring order to a non-monitoring partner → 409 | Rule check (expects 409) | ✅ 409 | 289 ms |
| 3 | Admin | Issue installation work order to Active execution partner | Flow | ✅ 201 | 857 ms |
| 4 | Vendor A (printing partner) | Accept printing order | Flow | ✅ 200 | 628 ms |
| 5 | Vendor A (printing partner) | Start printing before artwork approved → 409 | Rule check (expects 409) | ✅ 409 | 414 ms |
| 6 | Admin | Upload artwork v1 | Flow | ✅ 201 | 722 ms |
| 7 | Client A | Reject artwork without reason → 400 | Rule check (expects 400) | ✅ 400 | 158 ms |
| 8 | Client A | Reject artwork v1 with reason | Flow | ✅ 200 | 622 ms |
| 9 | Admin | Upload artwork v2 | Flow | ✅ 201 | 737 ms |
| 10 | Client B | Other client approves artwork → 404 | Rule check (expects 404) | ✅ 404 | 320 ms |
| 11 | Client A | Approve artwork v2 | Flow | ✅ 200 | 790 ms |
| 12 | Vendor A (printing partner) | Start printing | Flow | ✅ 200 | 739 ms |
| 13 | Vendor A (execution partner) | Accept installation order | Flow | ✅ 200 | 564 ms |
| 14 | Vendor A (execution partner) | Start installation before QC passed → 409 | Rule check (expects 409) | ✅ 409 | 411 ms |
| 15 | Vendor A (printing partner) | Complete printing | Flow | ✅ 200 | 545 ms |
| 16 | Ops | QC fail without note → 400 | Rule check (expects 400) | ✅ 400 | 306 ms |
| 17 | Ops | QC fail with note + photo | Flow | ✅ 200 | 711 ms |
| 18 | Ops | Dispatch after failed QC → 409 | Rule check (expects 409) | ✅ 409 | 237 ms |
| 19 | Ops | QC pass after reprint (2 photos) | Flow | ✅ 200 | 773 ms |
| 20 | Ops | Dispatch flex | Flow | ✅ 200 | 620 ms |
| 21 | Vendor A (execution partner) | Start installation | Flow | ✅ 200 | 679 ms |
| 22 | Vendor A (execution partner) | Complete installation order | Flow | ✅ 200 | 691 ms |

### 6. Layer 1 installation proof → Layer 2 All Clear

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Vendor A (media owner) | Acknowledge work order | Flow | ✅ 200 | 468 ms |
| 2 | Vendor A (media owner) | Proof without 'after' photos → 400 | Rule check (expects 400) | ✅ 400 | 348 ms |
| 3 | Vendor B (KYC pending) | Other vendor uploads proof → 404 | Rule check (expects 404) | ✅ 404 | 393 ms |
| 4 | Vendor A (media owner) | Upload installation proof (2 before, 3 after, GPS) | Flow | ✅ 201 | 2.5 s |
| 5 | Admin | Reject proof without reason → 400 | Rule check (expects 400) | ✅ 400 | 257 ms |
| 6 | Admin | Approve installation proof (Layer 1) | Flow | ✅ 200 | 4.1 s |
| 7 | Vendor A (media owner) | See All Clear task | Flow | ✅ 200 | 296 ms |
| 8 | New vendor (monitoring) | Other vendor submits All Clear → 404 | Rule check (expects 404) | ✅ 404 | 622 ms |
| 9 | Vendor A (media owner) | Submit All Clear (owner declaration + photo) | Flow | ✅ 201 | 1.2 s |
| 10 | Admin | Verify All Clear (Layer 2) | Flow | ✅ 200 | 645 ms |

### 7. Layer 3 independent monitoring

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Admin | Issue monitoring order to independent monitoring partner | Flow | ✅ 201 | 798 ms |
| 2 | Vendor A (media owner) | Installer opens monitoring order → 404 | Rule check (expects 404) | ✅ 404 | 335 ms |
| 3 | Monitoring partner | Accept monitoring order | Flow | ✅ 200 | 540 ms |
| 4 | Monitoring partner | Start monitoring | Flow | ✅ 200 | 568 ms |
| 5 | Monitoring partner | Complete before inspecting every site → 409 | Rule check (expects 409) | ✅ 409 | 409 ms |
| 6 | Monitoring partner | Submit site inspection (2 photos, GPS) | Flow | ✅ 201 | 1.5 s |
| 7 | Monitoring partner | Complete monitoring order | Flow | ✅ 200 | 643 ms |
| 8 | Ops | Send inspection back without reason → 400 | Rule check (expects 400) | ✅ 400 | 147 ms |
| 9 | Ops | Verify monitoring inspection (Layer 3) | Flow | ✅ 200 | 794 ms |

### 8. Exception → corrective work → closed

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Client A | Raise issue: flex torn | Flow | ✅ 201 | 3.4 s |
| 2 | Client B | Other client raises issue on this campaign → 404 | Rule check (expects 404) | ✅ 404 | 370 ms |
| 3 | Admin | Triage issue as mandatory | Flow | ✅ 200 | 557 ms |
| 4 | Admin | Final verification with open exception → 409 | Rule check (expects 409) | ✅ 409 | 384 ms |
| 5 | Admin | Issue corrective maintenance order | Flow | ✅ 201 | 936 ms |
| 6 | Admin | Close issue while corrective order open → 409 | Rule check (expects 409) | ✅ 409 | 310 ms |
| 7 | Vendor A (execution partner) | Accept corrective order | Flow | ✅ 200 | 569 ms |
| 8 | Vendor A (execution partner) | Start corrective order | Flow | ✅ 200 | 561 ms |
| 9 | Vendor A (execution partner) | Complete corrective order | Flow | ✅ 200 | 567 ms |
| 10 | Admin | Resolve issue | Flow | ✅ 200 | 3.1 s |

### 9. Admin final verification → Proof report → Client acceptance

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Admin | Campaign verification status | Flow | ✅ 200 | 524 ms |
| 2 | Vendor A (media owner) | Vendor reads campaign verification → 403 | Rule check (expects 403) | ✅ 403 | 189 ms |
| 3 | Client A | Client does final verification → 403 | Rule check (expects 403) | ✅ 403 | 166 ms |
| 4 | Admin | Final verification (sign-off) | Flow | ✅ 200 | 925 ms |
| 5 | Ops | Generate proof report | Flow | ✅ 201 | 1.1 s |
| 6 | Client A | Download proof report PDF | Flow | ✅ 200 | 454 ms |
| 7 | Client B | Other client downloads report → 404 | Rule check (expects 404) | ✅ 404 | 238 ms |
| 8 | Vendor A (media owner) | Vendor downloads report → 403 | Rule check (expects 403) | ✅ 403 | 168 ms |
| 9 | Client A | Request revision without remarks → 400 | Rule check (expects 400) | ✅ 400 | 157 ms |
| 10 | Client A | Accept proof report | Flow | ✅ 200 | 581 ms |
| 11 | Client A | Accept the same report twice → 409 | Rule check (expects 409) | ✅ 409 | 374 ms |

### 10. Oversight: audit trail, auditor, growth partner

| # | User | Step | Type | Result | Time |
|---|---|---|---|---|---|
| 1 | Auditor | Read audit log | Flow | ✅ 200 | 398 ms |
| 2 | Auditor | Auditor approves a listing → 403 | Rule check (expects 403) | ✅ 403 | 150 ms |
| 3 | Growth partner | Open own referral dashboard | Flow | ✅ 200 | 360 ms |
| 4 | Growth partner | Growth partner reads admin leads → 403 | Rule check (expects 403) | ✅ 403 | 167 ms |
| 5 | Vendor A (media owner) | Vendor payables view | Flow | ✅ 200 | 1.7 s |