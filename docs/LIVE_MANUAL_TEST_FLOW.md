# OOHRENA — live manual test flow (15 Dec 2026)

Use this to confirm that everything works on the live site before launch. It replaces the old `MANUAL_TEST_PLAN.md` for live testing.

Do the parts in order. For every step, mark ✅ or ❌. For every ❌, write down:
- the user you were signed in as,
- the screen,
- what you did,
- what you saw,
- the ID on screen (for example `LD-2026-000012`),
- a screenshot.

Don't fix anything during the test. Just record what you see.

## 0. Setup

| What | Value |
|---|---|
| Website | https://oohrena-kappa.vercel.app |
| API health | https://oohrena-api.onrender.com/api/v1/system/health. It should show `"status":"ok"`, `"db":"up"` and `"commit":"f73d024"` or newer |
| Password | Ask the owner. It is the same for all test accounts. Never write it in a ticket or chat |

| Role | Email |
|---|---|
| Admin | admin@test.oohrena.local |
| Ops (QC, prices partner rates) | ops@test.oohrena.local |
| Finance (maker) | finance@test.oohrena.local |
| Finance B (checker) | finance2@test.oohrena.local |
| Client A / Client B | client@test.oohrena.local / client2@test.oohrena.local |
| Vendor A (KYC approved) / Vendor B | vendor@test.oohrena.local / vendor2@test.oohrena.local |
| Growth partner | partner@test.oohrena.local |
| Verifier / Auditor | verifier@test.oohrena.local / auditor@test.oohrena.local |

Rules for the tester:
- **One browser profile or incognito window per role**, so two people can stay signed in at once.
- **Start every name you type with `TEST LIVE`**, so these records are easy to find and delete later.
- Upload only test images. Never use a real bank account, PAN or Aadhaar. For a mobile number, use a test number you own.
- **Phone:** do Part B once on a phone, or in Chrome DevTools at 375 px wide.
- The first request after a quiet period can take about 30 seconds while the API wakes up. That is not a bug, but note it.

---

## Part A — Quick checks (10 minutes)

| # | Who | Step | Expected |
|---|---|---|---|
| A1 | Signed out | Open `/` | Home page loads. The logo is a full pin, not a dot. The footer is visible |
| A2 | Signed out | Phone width: tap the menu button at the top left | Menu shows Explore Media and For Vendors |
| A3 | Signed out | `/marketplace`: open the City list | Only cities that have listings are shown, not every city in India |
| A4 | Signed out | Open a listing, copy the address bar, open it in a new tab | The same listing opens (`/marketplace?listing=INV-…`) |
| A5 | Signed out | Open `/some-page-that-does-not-exist` | 404 page with "Go home" |
| A6 | Signed out | Open `/admin`, `/vendor`, `/finance` | Sent to sign-in |
| A7 | Anyone | Sign in with a wrong password | Error shown. The email stays filled in; only the password is cleared |
| A8 | Client A | Type `/admin` in the address bar | "Not available to your account" |

## Part B — One full campaign, start to finish (the main test)

This is what "MVP Ready" means: one campaign that runs fully in the live system. Write down every ID.

| # | Who | Step | Expected |
|---|---|---|---|
| B1 | Vendor A | Inventory → add a hoarding in Gwalior. Title starts `TEST LIVE`. Choose 3 photos in the create form | Draft saved and the photos upload right after the save |
| B2 | Vendor A | Press Submit **before** declaring the permit and the owner | Refused. The problems are listed next to Submit ("Declare the permit…", "Declare who owns the site") |
| B3 | Vendor A | Declare the permit (or "not required") and the site owner (Self). Submit | Status becomes In review |
| B4 | Vendor A | "Withdraw to edit", change the title, Submit again | Goes back to draft, then In review again |
| B5 | Admin | Listings → approve the new listing | Status Live |
| B6 | Signed out | Marketplace → Gwalior | The new listing shows |
| B7 | Client A | Open the listing → Request quotation. Pick dates about a week ahead. Pick a budget below the price | Warning: "Below the listed price (₹… for these dates)". You can still submit |
| B8 | Client A | Submit | "Inquiry received" with `LD-…`. "Track it" opens Inquiries; the row shows the site name and ID |
| B9 | Admin | Inbox → open the inquiry. Try "Build quotation" before assigning a vendor | Notice: assign a vendor first |
| B10 | Admin | Start review → assign Vendor A → build the quote → release it | Status Awaiting client. If over the client's budget, a warning shows |
| B11 | Client A | Quotations → open the quote → download the PDF → Approve | PDF opens. Status Approved |
| B12 | Admin | Create the booking from the approved quote → issue the vendor work order | `BK-…` and `WO-…` created |
| B13 | Finance | Create the invoice. Record the advance with a proof file | `PAY-…` created as Unverified |
| B14 | Finance | Try to verify your own payment | Not allowed ("Needs another checker") |
| B15 | Finance B | Verify it. A password prompt may appear first | Verified. "Recorded by" and "checked by" show **names**. History opens with a "Recorded" first row |
| B16 | Admin | Issue a printing order and an installation order to Vendor A. Upload artwork v1 | Orders created |
| B17 | Client A | Reject artwork v1 with a reason. Admin uploads v2. Client approves v2 | Reject asks for a reason. v2 is Approved |
| B18 | Vendor A → Ops | Vendor: accept, start and complete printing. Ops: QC fail with a note, then QC pass with photos, then dispatch | QC fail asks for a note. Then dispatched |
| B19 | Vendor A | Accept, start and complete installation. Upload proof: 2 before photos and 3 after photos, at the site on a phone if possible | Proof waiting for review. The location label shows exactly what the phone captured |
| B20 | Admin | Approve the proof. Then reject one proof with a reason, as a separate check | Reject needs a reason |
| B21 | Vendor A → Admin | Vendor submits All Clear with photos. Admin verifies it | All Clear verified |
| B22 | Admin → partner → Ops | Issue a monitoring order. The monitoring partner accepts, inspects with photos, and completes. Ops verifies | Inspection verified |
| B23 | Client A → Admin → Vendor A | Client reports damage. Admin marks it mandatory and issues a corrective order. Vendor completes it. Admin resolves it | Issue resolved. "Raised by" shows a **name** |
| B24 | Admin | Final verification → generate the proof report | `PRR-…` created |
| B25 | Client A | Campaign tracker shows all stages done. Download the proof report PDF and accept it | PDF opens with photos, times and locations |

## Part C — Money and safety checks (from the 14 Dec report)

| # | Who | Step | Expected |
|---|---|---|---|
| C1 | Finance | Bookings → reconciliation of a booking where the client paid only part | No Pay button for the vendor. The reason is shown instead (client not paid enough / bank not verified) |
| C2 | Finance | Bank accounts | Two vendors with the same account, or the same holder name and IFSC, show a duplicate flag. Verify asks for a review note |
| C3 | Finance | Bank accounts | A holder name different from the vendor's name shows "Holder name differs from vendor" |
| C4 | Vendor A | KYC → bank: type the account number twice, wrongly once | "Numbers don't match" |
| C5 | Vendor A | Change an existing bank account | Asks for the password again. Notice that payouts pause until Finance verifies |
| C6 | Finance | Click each top card (To verify, Overdue invoices, Payables…) | Opens the matching tab. The page heading is the tab name |
| C7 | Finance | Refunds tab | Pending refunds plus a "Refund history" list |
| C8 | Finance | All payments | Mode shows NEFT / UPI in capitals. Dates look like "20 Jan 2027" |
| C9 | Admin | Vendors list | Same PAN / mobile / owner name is flagged. Approve KYC is disabled when there is no PAN |
| C10 | Admin | Proof queue | Proofs waiting 2+ days show "Waiting N days" |
| C11 | Admin | Users | One filter row. Search finds a user by name or email |
| C12 | Admin | Open a vendor's page | Plain labels ("Response time (hours)"), not "Response Time H" |
| C13 | Client B | Open Client A's `LD-…` / `BK-…` links | "Not found". Client B sees none of Client A's data |

## Part D — Forms and small fixes

| # | Who | Step | Expected |
|---|---|---|---|
| D1 | Client A | Profile → save with GSTIN `ABC123`, PIN `12`, mobile `abc` | Every bad field is marked with the reason. Required fields show `*`. State starts on "Select state" |
| D2 | Client A | Profile → save valid values | The card updates at once, without a page reload |
| D3 | Any | Sign up with the name `<b>x</b>` | Refused: "Remove < and > from the name" |
| D4 | Any | Sign up with the name `ramesh kumar` | Saved and shown as "Ramesh Kumar" |
| D5 | Any | Account → change password. Use a different confirm | "Passwords don't match". The sidebar stays visible on `/account` |
| D6 | Partner | New referral → mobile `12345` | Error on the mobile field. All errors show at once |
| D7 | Partner / Client / Vendor | Sidebar | "Reports" is in the sidebar |
| D8 | Vendor A | Inventory | Under your rate: "Marketplace ₹… (+N%)" |
| D9 | Vendor A | Team | The owner is listed |
| D10 | Vendor A | KYC & Profile → set display name, logo, about, cities. Open `/v/<your VendorID>` | The public page shows them |
| D11 | Vendor A | My bookings → add an offline booking (`XBK-`) → Export CSV | Booking saved. The CSV downloads |
| D12 | Vendor A | Wallet / Reports | Coins have a unit. Reports with no data say "No data yet", not "100%" |
| D13 | Client A | Inquiries → status filter | Has "Quote approved". Approved inquiries are not counted as open |

## Part E — Known open items (not bugs; waiting on decisions)

Don't report these as bugs:
- Pricing shown to the client (5% fee) vs the vendor commission.
- Partner commission rules and payout.
- When pending coins become available, and what a coin is worth.
- An expired approved quote.
- Input GST shows 0.
- Old test listings on the live site (`TEST E2E`, `qweqe` and similar).

## Report format

1. One table per user: step #, ✅/❌, the ID, and about how many seconds the screen took.
2. A list of every ❌ with a screenshot.
3. The 5 slowest screens.
4. Anything that looked wrong on the phone.

Send the report to the developer, who fixes the ❌ items in order: money and safety (Part C) first, then Part B, then the rest.
