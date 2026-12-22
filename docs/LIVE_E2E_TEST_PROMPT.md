# Prompt for a browser agent: live end-to-end test

Paste the text below into the browser agent. Replace `<LIVE_URL>` with the live web address (testing site: `https://oohrena-kappa.vercel.app`). Updated 22 Dec 2026 for the listing rules of 14–20 Dec (permit, owner + document, GPS, media rate).

---

You are testing the live OOHRENA website at <LIVE_URL> in the browser. Run ONE complete advertising campaign from start to finish, the way real users would, and write a report. Use only the website's own screens. Don't call APIs directly.

**Sign-in:** I will sign in for you. When you need a different user, stop and tell me which one, for example "Please sign in as Client A". Never type passwords yourself. The test accounts are:
- Admin: admin@test.oohrena.local
- Ops: ops@test.oohrena.local
- Finance: finance@test.oohrena.local
- Finance B: finance2@test.oohrena.local
- Client A: client@test.oohrena.local
- Client B: client2@test.oohrena.local
- Vendor A: vendor@test.oohrena.local
- Verifier: verifier@test.oohrena.local
- Monitoring partner: e2e-monitor-…@test.oohrena.local (the vendor whose name starts "TEST E2E … Monitoring Services")

Start every name you type with "TEST LIVE" so the records are easy to find later.

**Steps, in this order. For each step note the user, the screen, what you did, the record ID shown (LD-, QT-, BK-, CMP-, WO-, SWO-, PAY-, INS-, ALC-, MON-, ISS-, PRR-), pass or fail, and about how many seconds the screen took:**
1. **Vendor A:** add a hoarding listing in Gwalior with 3 photos. Declare the permit (or mark it not required), declare the site owner as self and attach an ownership document (PDF / JPG), capture GPS on the phone at the site (or type the pin). Check that Submit lists what is missing before you do these, then submit.
2. **Verifier:** verify the ownership declaration (Site Ownership). **Admin:** approve the listing. **Vendor A:** propose a media rate (Rates); **Ops:** set the negotiated and client rate; **Admin:** approve the rate (Ops can't). Check that the listing shows in the public marketplace search for Gwalior.
3. **Client A:** search Gwalior, open the listing, and send an inquiry for dates about one week from today.
4. **Admin:** move the inquiry to under review, assign it to Vendor A, build a quote and release it.
5. **Client A:** open the quote, download its PDF, and approve it.
6. **Admin:** create the booking from the approved quote, then issue the vendor work order.
7. **Finance:** create the invoice and record the advance payment with a proof file. **Finance B** verifies it. Check that Finance (the maker) cannot verify their own entry.
8. **Admin:** issue a printing service work order to Vendor A (Active printing partner) and an installation order (Active execution partner). Upload artwork v1.
9. **Client A:** reject artwork v1 with a reason. **Admin** uploads v2, and **Client A** approves it.
10. **Vendor A:** accept and start printing, then complete it. **Ops:** QC fail with a note, QC pass with photos, then dispatch. **Vendor A:** accept, start and complete installation.
11. **Vendor A:** acknowledge the work order and upload installation proof: 2 before photos and 3 after photos, taken on a phone at the site if possible. **Admin:** approve the proof.
12. **Vendor A:** submit All Clear with photos. **Admin:** verify it.
13. **Admin:** issue a monitoring order to the monitoring partner. **Monitoring partner:** accept, start, submit an inspection with photos, and complete. **Ops:** verify the inspection.
14. **Client A:** report a problem (damage) on the campaign. **Admin:** triage it as mandatory and issue a corrective maintenance order to Vendor A. **Vendor A:** complete it. **Admin:** resolve the issue.
15. **Admin:** do the final verification and generate the proof report.
16. **Client A:** check that the campaign tracker shows all 5 stages done. Download the proof report PDF and accept it.

**Also check these refusals:**
- Client B must not see Client A's inquiry, quote, booking or report.
- A client must not reach any /admin page.
- Reject, QC fail and send-back must ask for a reason.

**Report:** one table per user with the step, result, ID and seconds; a list of every error message or wrong screen, with a screenshot; and the 5 slowest screens. Don't fix anything. Just record what you see.
