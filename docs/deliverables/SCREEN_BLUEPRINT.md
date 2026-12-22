# OOHRENA MVP — screen-by-screen blueprint

Mandate Part 16 deliverable **#12**. Every screen of the web app as built on 22 Dec 2026, by workspace. One web app serves every role; a person sees only the sections their role opens (the server checks again on every call). Screens list records in the shared `DataTable` (search, column filters, sort, CSV where allowed), with loading, empty and error states, and work at phone width.

## Public site (signed out)

| Screen | Address | Purpose |
|---|---|---|
| Home | `/` | Pilot cities, featured live listings, entry to search and sign-up |
| Marketplace | `/marketplace` | Search live listings by city / locality / category, list or map; a listing's own link `?listing=INV-…`; shortlist and inquiry |
| Vendor profile | `/v/VND-…` | Approved vendor's public profile and live listings |
| Sign in / Register / Forgot / Reset password | `/login`, `/register`, `/forgot-password`, `/reset-password` | Accounts; vendor sign-up `?as=vendor` |
| Policies | `/privacy`, `/terms`, `/confidentiality` | Accepted at sign-up |

## Client workspace (`/client`)

| Section | Purpose |
|---|---|
| Overview | Open inquiries, quotes to review, active bookings, invoices to pay, campaign tracker with stages |
| Inquiries | Own inquiries with the sites named; status filter incl. "Quote approved" |
| Quotations | Open, download PDF, approve / reject |
| Bookings | Bookings and campaign progress, proof and updates, proof report download and acceptance, raise an issue |
| Payments | Invoices, payments, balance |
| Support · Wallet · Profile · Reports | Tickets; referral coins; company profile; campaign reports |

## Vendor workspace (`/vendor`)

| Section | Purpose |
|---|---|
| Overview | Bookings, work orders, proofs due, re-verification card, earnings |
| Inventory | Listings: create, photos, permit, GPS, submit, withdraw to edit, availability calendar, bulk CSV import |
| Requests | Availability requests and booking confirmations |
| Rates | Propose media rates; see the negotiated rate (never the client rate) |
| My bookings | OOHRENA bookings and own offline bookings (`XBK-`), CSV |
| Work Orders | Acknowledge, installation proof (before / after), service work orders as a partner |
| All Clear | Site-condition reports within 10 days of installation |
| Finances · Wallet | Payables, payments received, statement; coins |
| KYC & Profile | KYC documents, bank account (re-auth to change), public profile |
| Agreement | Current agreement, accept (owner only), PDF |
| Team | Members and their vendor roles (owner, manager, field, accounts) |
| Official Partner | Partner applications per category, rate cards |
| Site Ownership | Owner declarations and documents per listing |
| Support · Training | Tickets; training records |

## Admin workspace (`/admin`) — sections depend on the role

| Group | Sections |
|---|---|
| Management | **Overview** (command centre, every figure opens its records) · **My day** (staff without the command centre) · **Approvals** (one queue: rates, agreements, surveys, staff actions, …) |
| Work | **Tasks** · **Daily reports** · **Sales leads** (CRM) · **Site surveys** · **Training** · **Support** |
| Campaigns | **Inbox** (inquiries → assign vendor → quote builder) · **Bookings** · **Campaigns** (by stage, closure checklist, final verification, proof report) · **Service Work Orders** · **Proofs** · **All Clear** · **Monitoring** · **Issues** |
| Supply | **Vendors** (KYC decision, vendor page with activation) · **Inventory** · **Listings** (suspend / reinstate, history) · **Verify listings** (verifier console, re-verification queue) · **Permits** · **Site Ownership** · **Agreements** · **Official Partners** · **Media Rates** · **Partner Rates** · **Service Catalogue** |
| Company | **Employees** (departments, designations, reporting line, exit) · **Users** (invite, roles, suspend) · **Cities** (rollout status, readiness review, not linked) · **Location Masters** · **System** (health, commits, storage, missing files, settings, jobs, backups) |
| Reports | `/reports`: funnel, revenue, exceptions, vendors, proof reports, audit log (by permission) |

Detail pages: inquiry `/admin/leads/LD-…`, sales lead `/admin/sales/SLD-…`, task `/admin/tasks/TSK-…`, vendor `/admin/vendors/VND-…`; print views for quotes and campaign dossiers.

## Finance workspace (`/finance`)

Payments to verify (maker-checker queue) · Bookings (invoices, records) · Vendor payables (payout guard) · Refunds · Bank accounts (masked, view logged, duplicate flags) · Unverified · Tasks · Daily reports · Support.

## Growth partner workspace (`/partner`)

Refer (client lead) · Referrals · Commission · Wallet.

## Account (every signed-in user)

`/account`: profile, change password, two-factor setup, sign out everywhere.
