# Prompt for Claude Duet: manual test of every OOHRENA feature (browser)

**Owner ke liye (Hinglish):** `---` ke neeche ka poora text Claude Duet ko paste karo. Duet testing site par browser mein ek QA tester ki tarah har feature haath se click karega — har role se, har module mein — aur har case ka pass / fail, record ID aur screenshot ke saath report dega. Kuch bhi delete ya "saaf" nahi karega (live database testing ke liye hai, D40). Ek baar mein poora na ho to module wise chalao (jaise "sirf M01–M08 karo"). Results bharne ke liye Excel: [`uat/OOHRENA_UAT_SHEET.xlsx`](uat/OOHRENA_UAT_SHEET.xlsx) — sheet "Duet manual cases" (har case ki ek line) aur "Defect log"; "Summary" khud ginti karta hai.

Last updated: 26 Dec 2026. Developer-side automated tests GitHub CI par chalte hain — woh is prompt ka hissa nahi hain. 24 Dec ko Claude ne full test suite, E2E script, M26 (local) aur 13 roles ke har screen ka sweep kiya; fixes T1–T8 `docs/REMAINING_WORK.md` mein. Is baar M10–M25, M26 aur M27 (24 Dec ke fixes live pe) zaroor chalao.

---

You are a careful manual QA tester for **OOHRENA**, an outdoor-advertising marketplace. Test every feature **in the browser, through the website's own screens**, the way real users would. Do not call APIs, do not read code, do not change any settings you are not told to change.

**Site:** `https://oohrena-kappa.vercel.app` (this is the testing site; `oohrena.vercel.app` is an old, different site — don't use it). Health: `https://oohrena-api.onrender.com/api/v1/system/health` should show `"status":"ok"`; note its `commit`.

## Rules

1. **Sign-in:** use the test accounts below. The owner gives you the password separately or signs you in. Never write a password into the report or a screenshot.
2. **Names:** start every name, title or note you type with `TEST DUET` (e.g. `TEST DUET Station Road Hoarding`). Use Orai unless a case says otherwise. Dates: about 7–14 days from today.
3. **Never delete** anything and never "clean up" old test data. Suspend / reject only the records you created in this run.
4. **For every case** record: case ID, user, what you did, the record ID shown (`INV-`, `LD-`, `QT-`, `BK-`, `CMP-`, `WO-`, `SWO-`, `PAY-`, `TKT-`, `TSK-`, `SLD-`, `SRV-`, `AGR-`, `TRT-`, …), **Pass / Fail / Blocked**, and roughly how many seconds the screen took.
5. **On any failure:** take a screenshot, copy the exact error text, write the steps to reproduce, and continue with the next case. If a case needs something an earlier case didn't produce, mark it **Blocked** with the reason.
6. **Every screen, every time:** no raw codes on screen (`USR-…` instead of a name, `media_owner`, `undefined`, `NaN`, `[object Object]`); dates read like "20 Jan 2027"; money shows ₹; after Save the list updates without a page reload; a page reload keeps you on the same tab.
7. **Phone check:** for each module, open its main screen once at phone width (about 375 px): nothing cut off, no sideways page scroll, the menu opens.
8. If a test account doesn't exist on the site, note it once and skip its cases.

## Test accounts (all `@test.oohrena.local`)

| Role | Email | | Role | Email |
|---|---|---|---|---|
| Founder | founder@ | | Client A | client@ |
| Director | director@ | | Client B | client2@ |
| Admin / second Admin | admin@, admin2@ | | Vendor A (KYC approved) | vendor@ |
| City Manager (Orai / Gwalior) | citymanager.orai@, citymanager@ | | Vendor B (KYC pending) | vendor2@ |
| Field Executive (Orai / Gwalior) | field.orai@, field@ | | Growth partner | partner@ |
| Operations | ops@ | | Finance (maker) | finance@ |
| Verifier | verifier@ | | Finance B (checker) | finance2@ |
| Auditor | auditor@ | | | |

(`admin@` means `admin@test.oohrena.local`, and so on.)

## Test cases

Run the modules in order — later ones use records from earlier ones. "→" means "then".

### M01 — Public site (signed out)
- **M01-1** Open home. Expected: loads, pilot city list shows only cities with live listings, featured cards have photos (no broken images).
- **M01-2** Explore Media / marketplace → choose a city. Expected: only listings of that city; each card shows price, size, locality.
- **M01-3** Open a listing → copy its link (`/marketplace?listing=INV-…`) → open it in a new tab. Expected: the same listing opens.
- **M01-4** Open a vendor's public profile (`/v/VND-…`) from a card. Expected: name, logo / about, their live listings.
- **M01-5** Privacy, Terms, Confidentiality pages open. Phone width: the menu button opens the menu.

### M02 — Sign-up, sign-in, account
- **M02-1** Register a new client (`TEST DUET Client`, a fresh email you control or the owner gives). Try mobile `12345` first. Expected: refused on the field ("10-digit…"), no browser pop-up; a name with `<b>` refused.
- **M02-2** Sign in with a wrong password. Expected: error, email kept, password cleared.
- **M02-3** Forgot password with a test email. Expected: "email sent" message (whether the mail arrives depends on email setup — note it).
- **M02-4** Account & Security → change password form. Expected: needs the current password and a confirm field; rules shown in the label. (Don't actually change a shared test account's password.)
- **M02-5** Account & Security → two-factor setup screen opens (don't finish it on shared accounts).

### M03 — Vendor onboarding and KYC
- **M03-1** Register as a vendor (`/register?as=vendor`, `TEST DUET Media`). Expected: onboarding steps; PAN; document upload; bank account typed twice; "Add your first site" after submit.
- **M03-2** Vendor B → KYC & Profile. Expected: shows what is missing; can't put a listing live while KYC is pending.
- **M03-3** Admin → Vendors → open the new vendor. Expected: duplicate flags if PAN / mobile / name match another vendor; **Approve KYC disabled without PAN**.
- **M03-4** Admin approves the new vendor's KYC (Admin did not upload its documents). Expected: approved; the vendor sees it. If the person approving uploaded the documents, expected: refused ("someone else must decide").
- **M03-5** Vendor A → KYC & Profile → edit public profile (display name, about, cities) → open `/v/<VendorID>`. Expected: changes shown publicly.

### M04 — Vendor lists a site
- **M04-1** Vendor A → Inventory → New listing (`TEST DUET Station Road Hoarding`, Orai, 40×20 ft, rate ₹40,000 per month) → Save draft → add 3 photos.
- **M04-2** Press Submit now. Expected: refused, with the list of what is missing (permit, site owner). GPS is optional (decision D43).
- **M04-3** Declare permit (or "not required") → Site Ownership: owner = self, attach an ownership document (PDF / JPG / PNG) → GPS: capture on the device, or type the pin. Submit. Expected: status "pending review".
- **M04-4** Withdraw to edit → change the title → Submit again. Expected: back to draft, then pending again; history kept.
- **M04-5** Inventory table. Expected: title (2 lines max), locality, Asset ID, and the vendor's own rate (OOHRENA adds no margin on it, D41).
- **M04-6** Bulk import (CSV) → Download template → fill 2 rows (one with a wrong category) → Check. Expected: nothing imported, the bad row named with its field. Fix it → Check → Import. Expected: 2 drafts created.
- **M04-7** Vendor B tries to open Vendor A's listing by its ID in the URL. Expected: not found.

### M05 — Verification
- **M05-1** Verifier → Site Ownership → the new listing. Expected: document link opens; Verify is disabled for a listing without a document. Verify it.
- **M05-2** Verifier → Verify listings → the new listing. Reject without a reason. Expected: refused. Use "Correction requested" with a reason → Vendor A sees the reason → fixes → resubmits.
- **M05-3** Approve it. Expected: status approved; no client price is asked (media rates have their own approval). If the site GPS isn't verified (not captured, typed pin or far fix), Approve asks for a **GPS note**; without it → error, with it → approved and the listing shows "Approved without a GPS check".
- **M05-4** Admin → Listings → Suspend the second CSV draft or your own extra listing with a reason → Reinstate. Expected: both audited, reason required.
- **M05-5** Verify listings → Re-verification queue opens.

### M06 — Media rates
- **M06-1** Vendor A → Rates → propose a rate for the new listing (valid from today, about a year). Expected: shown as proposed; **the vendor never sees the client rate**.
- **M06-2** Operations → Admin → Media Rates → send a counter-offer, then set the negotiated rate (it is the client rate too, D41). Then try to approve as Operations. Expected: approve not allowed for Ops.
- **M06-3** Admin → Approvals (or Media Rates) → approve. Expected: approved version in use; the marketplace price of the listing follows this rate.
- **M06-4** Signed out → marketplace → Orai. Expected: `TEST DUET Station Road Hoarding` is visible.

### M07 — Inquiry → quote → approval
- **M07-1** Client A → open the listing → Send inquiry (dates ~1–2 weeks ahead, a requirement note). Expected: `LD-` ID; client's Inquiries list shows the site name and ID.
- **M07-2** Admin → Inbox → open it → Under review → Assign a vendor → Build quote. Enter a budget lower than the price. Expected: budget warning; "Valid until" pre-filled; rate comes from the approved media rate (can't type another rate).
- **M07-3** Release the quote. Client A → Quotations → open → download PDF → approve. Expected: inquiry shows "Quote approved"; campaign ID `CMP-` visible.
- **M07-4** Client B → open Client A's quote / inquiry IDs by URL. Expected: not found.
- **M07-5** A client opens any `/admin` page. Expected: refused / sent away.

### M08 — Booking and vendor work order
- **M08-1** Admin → Bookings → "Approved, waiting for booking" → create the booking. Expected: `BK-` ID; dates held. If the site "Needs vendor confirmation", **Create booking** stays off until the vendor has confirmed the dates (M08-2 first).
- **M08-2** Vendor A → Requests → confirm the dates (before the booking) → after it: Work Orders → acknowledge. Expected: `WO-` moves forward.
- **M08-3** Try to book an approved quote whose "valid until" has passed (if any exists). Expected: refused.

### M09 — Finance (maker-checker)
- **M09-1** Finance → Bookings without invoice → create the invoice for `BK-…`. Expected: invoice number, PDF opens.
- **M09-2** Finance → record a client payment with a proof file. Expected: "Recorded" entry with the maker's name.
- **M09-3** Finance (same person) tries to verify it. Expected: refused. Finance B → Payments to verify → verify. Expected: verified, checker's name shown.
- **M09-4** Finance B → record another small payment → Finance rejects it without a reason. Expected: reason required.
- **M09-5** Finance → Vendor payables. Expected: "Pay" replaced by the reason when the vendor's bank is unverified or the client money isn't verified.
- **M09-6** Finance → Bank accounts. Expected: numbers masked; "View" asks for a reason / is logged; "same bank as another vendor" flag where it applies.
- **M09-7** Vendor A → Finances → bank account → change. Expected: number typed twice; your password is asked again when you signed in more than 10 minutes ago (don't save a real change on shared accounts — cancel at the password step).
- **M09-8** Finance → Refunds tab lists past refunds; Client A → Payments shows the invoice and paid amount.

### M10 — Creative, printing, QC, dispatch, installation
- **M10-1** Admin → Campaigns → the campaign → upload artwork v1. Client A rejects it with a reason; Admin uploads v2; Client A approves.
- **M10-2** Admin → Service Work Orders → issue a printing order to an Active printing partner and an installation order to an Active execution partner. Expected: `SWO-` IDs; a vendor without an Active partner application isn't offered.
- **M10-3** Partner (Vendor A if Active) → accept → start → complete printing. Starting printing before the artwork is approved should be refused unless an exception with a reason is recorded.
- **M10-4** Operations → QC fail with a note → QC pass with photos → dispatch. Expected: installation can't start before QC passes.

### M11 — Proof (three layers)
- **M11-1** Vendor A → Work Orders → upload installation proof with only 1 "after" photo. Expected: refused (needs 2 before / 3 after). Upload 2 before + 3 after.
- **M11-2** Upload a proof photo already used as proof elsewhere. Expected: the same file is refused; a photo that only looks the same is accepted and flagged for the Admin.
- **M11-3** Admin → Proofs → open → approve. Client A → campaign → Proof & updates shows it.
- **M11-4** Vendor A → All Clear → the checklist starts **un-ticked** → tick, add photos, submit. Admin → All Clear → verify. Expected: due date about 10 days after installation shown.
- **M11-5** Admin → Monitoring → issue a monitoring order to a monitoring partner who is not the installer. Expected: assigning it only to the installer is refused. Partner submits an inspection with photos → Operations verifies.

### M12 — Issues, final verification, closure, proof report
- **M12-1** Client A → campaign → report a problem (`TEST DUET flex torn`). Admin → Issues → triage as mandatory → corrective work order to Vendor A → Vendor A completes → Admin resolves with a note.
- **M12-2** Admin → final verification while an exception is still open. Expected: refused. After it's closed → final verification works.
- **M12-3** Admin → Campaigns → Closure checklist. Expected: D-10.1 … D-10.8 listed, each open item blocks normal close; override is Admin-only and needs a reason.
- **M12-4** Generate the proof report → Client A downloads the PDF → accepts. Client B can't open it. Expected: campaign tracker shows every stage ticked with person and time.

### M13 — Vendor workspace (works without OOHRENA bookings)
- **M13-1** Vendor A → My bookings → add an offline booking (`XBK-`) for `TEST DUET Client Offline` on any own listing. Expected: dates blocked on the listing's availability; it doesn't appear in OOHRENA Finance payables.
- **M13-2** Availability calendar: block / unblock dates.
- **M13-3** Team → invite a member with a role (`TEST DUET` name). Expected: the owner is listed as Owner; the member gets a link by email to choose a password and is "Invited" until the first sign-in; roles limit what members see.
- **M13-4** Finances, Wallet ("Available coins / Pending coins"), Reports ("No data yet" where there is none, never a fake 100%).
- **M13-5** Agreement tab shows the current agreement (accept only if a test agreement was issued to Vendor A in M15).

### M14 — Official partner application
- **M14-1** Vendor A → Official Partner → apply for a category (`TEST DUET` notes, capability, rate card). Admin → Official Partners → review → approve → activate. Expected: the vendor becomes Active in that category and can now get that kind of work order.

### M15 — Agreements and activation
- **M15-1** Admin → Agreements → new text version (`TEST DUET agreement v1`). Expected: the same Admin can't approve it; the second Admin (`admin2@`) approves.
- **M15-2** Issue it to Vendor A → Vendor A (owner) accepts → PDF downloads. A non-owner team member can't accept.
- **M15-3** Admin → vendor page → activation shows Registered / Verified / Active with the reason for each.

### M16 — Management, cities, approvals
- **M16-1** Founder / Director → Overview (command centre). Expected: every figure opens the records behind it. Director has no System, settings or Verify listings.
- **M16-2** Admin → Approvals: one queue of everything waiting (rates, agreements, surveys, staff actions).
- **M16-3** Admin → Cities → open an existing Internal city → Readiness review (don't add a city or change a city's status without the owner's OK). Expected: checks (manager, areas, staff, verifier, approved vendor, training, support); status can't become Pilot / Public until all pass.
- **M16-4** City Manager → sees only their city's inquiries, campaigns, listings, issues; no Users, System, Location Masters or rates. Opening another city's record by URL → refused.
- **M16-5** Admin → Location Masters opens; Cities → "Not linked" list opens.

### M17 — Staff: employees, tasks, daily reports, My day
- **M17-1** Admin → Employees → departments and designations exist (add `TEST DUET Dept` only if none) → open an employee: reporting line shown.
- **M17-2** Admin → Tasks → new task (`TEST DUET task`) to the Field Executive with a due date. Field Executive → accept → submit with evidence. The Field Executive can't review their own task; Admin reviews it.
- **M17-3** Field Executive → Daily reports → today's report: figures counted from records; one per day; editing keeps the earlier text.
- **M17-4** Field Executive and Verifier land on **My day** (tasks due / overdue, visits, follow-ups, own tickets). Admin / Founder / Director don't see My day.

### M18 — Sales CRM
- **M18-1** Field Executive → Sales leads → new media-owner lead (`TEST DUET Lead`) with a 10-digit mobile. Expected: duplicate warning if the mobile exists.
- **M18-2** Add a follow-up and a field visit with device location and a photo.
- **M18-3** Record consent → "Register as vendor". Expected: a registration link for the vendor to set their own password (don't complete it with a real person's details).
- **M18-4** Conversion report opens.

### M19 — Site surveys
- **M19-1** Field Executive → Site surveys → new survey (`TEST DUET Survey site`, Orai) with device location and photos → save draft → submit.
- **M19-2** Field Executive tries to accept their own survey. Expected: not allowed. Verifier → accept. Expected: a draft listing `INV-` appears for the vendor with the survey's photos and GPS.
- **M19-3** Verifier returns another survey with a reason → the Field Executive sees the reason.

### M20 — Support tickets
- **M20-1** Vendor A → Support → raise a ticket (`TEST DUET ticket`, with a file). Client A raises one too.
- **M20-2** Admin → Support → assign to a department and a person → add an **internal note** → escalate.
- **M20-3** Resolve without a note. Expected: refused. Resolve with a note.
- **M20-4** Vendor A → the ticket: sees the resolution, **not** the internal note or staff names → reopen with a reason → later confirm (closed).

### M21 — Training
- **M21-1** Admin → Training → Training topics → Add topic (`TEST DUET topic`, for Vendors). Empty form → errors on the fields.
- **M21-2** Edit the topic (reason required) → Switch off (reason required) → Switch on.
- **M21-3** Record training → choose the topic → Vendor ID of Vendor A → people trained → save. Vendor A → Training lists it.

### M22 — Growth partner
- **M22-1** Growth partner → Refer → submit a referral (`TEST DUET Referral`, mobile `12345` first → refused on the field).
- **M22-2** Referrals, Commission and Wallet tabs open with figures or "No data yet".
- **M22-3** Open any `/admin` page. Expected: refused.

### M23 — Auditor
- **M23-1** Auditor → screens open read-only: no create / approve / reject buttons anywhere.
- **M23-2** Reports → Audit log: your `TEST DUET` actions from today are listed with user and time.

### M24 — Admin users and system
- **M24-1** Admin → Users → invite a staff member (`TEST DUET Staff`, role Operations). Expected: invite created (link / email depending on setup).
- **M24-2** Suspend that user without a reason → refused; with a reason → password asked again → suspended (for staff, a second person may need to approve in Approvals).
- **M24-3** Admin → System → health (API commit, web commit, storage, environment), Missing files list, settings drift. Note the storage setting and the Missing files count.

### M25 — Cross-checks (do at the end)
- **M25-1** For each role, open one record of another account by pasting its ID URL. Expected: "not found" — never shown.
- **M25-2** Five wrong passwords on `client2@`. Expected: account locked for a while (tell the owner so they know).
- **M25-3** Sign out → the browser Back button doesn't show private pages.
- **M25-4** At phone width: Client Overview, Vendor Inventory, Admin Inbox, Finance payments — usable, no sideways scroll.

### M26 — Fixes of 23 Dec 2026 (check on the live site)
- **M26-1** Laptop width (about 1024 px): Client → Quotations, Finance → Bookings and To verify, Admin → Bookings, Vendor → Inventory. Expected: the action buttons (Review & decide / View, Raise invoice / Record payment, Verify, Open, Edit) are visible at the right edge **without scrolling the table sideways**.
- **M26-2** Signed out → open a listing → Request quotation → choose dates, a budget and a note → Next → "Already have an account? Sign in" → sign in as Client A. Expected: you are back on the **same listing** and the quote form opens again with the same dates, budget and note.
- **M26-3** In the quote form choose dates that the calendar shows as Booked. Expected: an orange line "N of these days are already booked (…)"; sending is still allowed.
- **M26-4** Admin → Bookings → **Open** (or click the booking ID). Expected: the inquiry page opens at the Booking card with Work orders, payment status, Reschedule and Cancel.
- **M26-5** Client A → Quotations → open a quote → **Download PDF**. Expected: the quote PDF opens. Also open `/print/quote/<QT-ID>` → Download PDF opens the PDF (not a "not found" page).
- **M26-6** Vendor → Work Orders → Proof schedule dates read like "05 Feb 2027"; Verifier console → Site owner reads "I own this site · Verified", the address doesn't repeat the locality / city; Vendor → listing editor → Ownership and Illumination options are words ("Owned by me", "Not applicable").

### M27 — Fixes of 24 Dec 2026 (check on the live site)
- **M27-1** Admin → Inbox: Dates read like "24 Dec 2026 – 23 Jan 2027"; Source reads "Growth partner" / "Website" (never `growth_partner`). Reports → By source and the audit log Role column show words too.
- **M27-2** Client A → Quotations: a quote that already has a booking shows **Booked** (the "Booked" status filter finds it); opening it says "Booked as BK-…".
- **M27-3** Client A → Payments: Due and Paid on read like "31 Dec 2026". Vendor A → Finances: "Due by 09 Feb 2027".
- **M27-4** Auditor → Service Work Orders opens without "Couldn't load"; Auditor → Location Masters has no "Add location" form.
- **M27-5** Phone width (375 px): Client Overview and Vendor Overview don't scroll sideways. Laptop width: Admin → System doesn't scroll sideways.

### M28 — Owner decisions D45 / D46 (24 Dec 2026, check on the live site)
- **M28-1** Signed out → a listing whose media rate isn't approved yet shows **"Price on request"** (card and details) and **Request quotation** still works. Setting a Max ₹ / month filter leaves such listings out.
- **M28-2** Admin → Media Rates → **Needs a rate** lists those listings; after a rate is approved (second Admin) the listing shows its price and leaves the tab.
- **M28-3** Vendor A → Inventory: such a listing says "Marketplace: Price on request until a media rate is approved".
- **M28-4** A booking whose installation is approved before its start date shows **Confirmed** (Admin → Bookings, Finance → Bookings) and turns **Live** on its start date (within the hour).
- **M28-5** Signed out → marketplace city filter lists the cities that have sites (it was empty on the live site before 24 Dec).

### M29 — D41 only the 5 % platform fee (24 Dec 2026, check on the live site)
- **M29-1** Admin → Media Rates → a rate being negotiated: the form asks only for the **Negotiated rate**, with the note that the client rate is the negotiated rate. After a second Admin approves, the marketplace shows that rate.
- **M29-2** A quote built from that rate: media line at the negotiated rate, then "Platform / service fee (5%)" and GST. The client never sees a markup on the media line.

**Known open questions — note what you see, don't count them as failures:** none from 24 Dec (D45 and D46 are decided — see M28).

## Report

Fill the workbook `docs/uat/OOHRENA_UAT_SHEET.xlsx`: one row per case in the sheet **"Duet manual cases"** (Actual result, Status from the list, Defect ID, Record IDs, Seconds, Tested by, Date, Notes) and one row per bug in **"Defect log"**. Change only the yellow cells. If the owner also asks for the official run, fill **"UAT cases"** the same way.

Then write one short report (Markdown) for the owner:

1. **Summary** — date, site, API commit from the health page, cases run / passed / failed / blocked, and the 3 most serious failures.
2. **Results table per module** — case ID · user · result · record ID · seconds · note.
3. **Failures** — numbered; for each: case ID, steps to reproduce, expected, actual, exact error text, screenshot, severity (**blocks launch** / should fix / cosmetic).
4. **Blocked cases** — and what they were waiting for (missing account, second Admin, partner not Active…).
5. **Slow screens** — the 5 slowest, with seconds.
6. **Records created** — every `TEST DUET` ID you made, so the team can find them.
