# OOHRENA — Admin manual

Mandate Part 16 deliverable **#21**. For Central Admins (and, where noted, Founder, Director, Operations). Screens are in the left menu of `/admin`; you see only the sections your role opens. Every action is recorded in the audit log with your name.

**Golden rules:** use your own named account (never share it) with two-factor on · every reject, cancel, override or suspension needs a written reason · you can never approve something you created or uploaded yourself — another person must · never change data outside the screens.

## 1. Your day

1. **Overview** — the command centre: live figures (vendors, sites, bookings, campaigns, issues, money). Click a figure to see the records behind it. Use the city filter to look at one city.
2. **Approvals** — everything waiting for you in one queue (media rates, agreement text, surveys, staff changes, city gating…). Open, check, approve or reject with a reason.
3. **Inbox** — new client inquiries. Work them the same day (quote SLA is in settings).
4. **Proofs**, **All Clear**, **Issues** — evidence and problems waiting for a decision.

## 2. Inquiry → quote → booking

1. **Inbox** → open the inquiry (`LD-…`) → *Under review*.
2. **Assign a vendor** for each site.
3. **Build quote** — lines come from the site's **approved media rate**; you can't type another rate. A budget below the price shows a warning. "Valid until" is pre-filled from settings.
4. **Release** — the client sees it under Quotations and approves (or rejects with a reason).
5. **Bookings → Approved, waiting for booking** → create the booking (`BK-…`); dates are held. An expired quote can't be booked — make a new version.
6. Issue the vendor **work order** (`WO-…`) from the booking. For printing / installation by a partner, issue a **Service Work Order** (`SWO-…`) — only Active partners of that category are offered.

## 3. Execution and proof

1. **Campaigns** → the campaign: upload artwork; the client approves or asks for a change (versions are kept). Printing can't start on unapproved artwork unless you record an exception with a reason.
2. Operations does **QC** (fail with a note / pass with photos) and dispatch; installation starts only after QC passes.
3. **Proofs** — the vendor uploads 2 "before" and 3 "after" photos with GPS. Flags show a far GPS or a reused photo. Approve, or send back with a reason.
4. **All Clear** — the site owner / vendor reports the site condition within 10 days of installation. Verify it; overdue ones escalate by themselves.
5. **Monitoring** — issue a monitoring order to an independent monitoring partner (not the installer); Operations verifies the inspection.
6. **Issues** — client complaints: triage, issue a corrective work order, resolve with a note.
7. **Campaigns → Closure** — the checklist (D-10.1 … D-10.8) must be complete; then **Final verification** and **Generate proof report** (PDF for the client). Override is Admin-only and needs a reason.

## 4. Vendors and sites

- **Vendors** — KYC queue. Open a vendor: documents, PAN, bank, duplicate flags (same PAN / mobile / name). **Approve KYC** (needs PAN) or reject with a reason. Suspending a vendor hides all their live listings at once.
- **Verify listings** (Verifier / Admin) — the verifier console: check each item, then approve, reject or ask for correction with a reason code. Re-verification queue shows listings coming due.
- **Site Ownership** — verify the owner declaration after opening its document. A listing can be approved only with a verified ownership declaration.
- **Permits** — permit status and expiry; expired permits take listings out of search.
- **Listings** — every listing: suspend / reinstate with a reason, history, typed-pin field checks. **Approve & list** works from the office: when the site GPS isn't verified, the dialog asks for a **GPS note** (how you checked the pin, e.g. on the map) and the listing shows "Approved without a GPS check" (D43).
- **Media Rates** — Operations sets the negotiated and client rate; a second person (Admin) approves. Revisions create new versions; old ones stay.
- **Agreements** — write agreement text versions (a second Admin approves), issue to a vendor; only the vendor's owner can accept. The vendor page shows activation: Registered / Verified / Active.
- **Official Partners** — review partner applications per category (printing, execution, monitoring); approve, then activate.

## 5. People and cities

- **Users** — invite staff (named, with a role and, for city roles, their cities). Role changes and suspensions of staff need a second Admin in Approvals; your password is asked again.
- **Employees** — departments and designations; each employee's record, reporting manager and areas; **Exit**: hand over open work first, access ends at once, records stay.
- **Cities** — rollout status (Inactive → Internal → Pilot → Public). A city opens only after the **readiness review** passes (manager, areas, staff, verifier, approved vendor, training, support). "Not linked" lists records without a city.
- **Location Masters** — zones, districts, cities, areas.
- **Training** — training topics (add, edit, switch off with a reason) and training records.
- **Support** — assign tickets to a department and person; escalate; resolve with a note. Internal notes are never shown to the vendor or client.

## 6. Money (Finance workspace, `/finance`)

Finance user 1 records a payment with proof; **Finance user 2 verifies** (nobody verifies their own). Vendor payouts are possible only when the vendor's bank is verified and the client's money is verified; otherwise the reason is shown instead of "Pay". Refunds also go through maker-checker. Bank accounts are masked; viewing one is logged.

## 7. System

**System** (Admin): API and web commit, environment, storage, missing files, settings (changes go through a second person), job runs, backups. **Reports → Audit log**: every action with who, what, when, before / after and reason; exports are logged.

## 8. When something goes wrong

Wrong listing live → suspend it (reason). Wrong payment entry → reject it (reason), never delete. Suspicious account → suspend the user. Site down → tell the technical team ([`DEPLOYMENT_AND_ROLLBACK.md`](DEPLOYMENT_AND_ROLLBACK.md)). Always raise a **Support** ticket so there is a record.
