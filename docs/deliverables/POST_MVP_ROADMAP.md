# OOHRENA — post-MVP development roadmap

Mandate Part 16 deliverable **#29**. Nothing here is authorised for build: each item needs management approval (change request) after MVP acceptance. Order is a suggestion based on dependencies and business value.

## Stage A — finish and harden the MVP (before / right after Go)

| Item | Why | Depends on |
|---|---|---|
| Decisions D15, D16, D17, C-04, C-10, OD-11 and the Mandate FND/DIR text built | Close the open Build Now items | Owner answers |
| Load test and fixes (P4-5) | Know the limits before scale | D36 |
| SMS OTP with a DLT-registered sender | Mobile sign-in and field verification | DLT registration |
| Per-request CSP nonces; external penetration test | Security defence-in-depth before public scale | — |
| Redis for rate limits; second API server | Availability | Production plan |

## Stage B — Phase 2 (architected now, built later)

| Item | What it adds | Ready in the data model |
|---|---|---|
| Super Vendor network | Territory tree (State → Zone → District → Area) separate from the vendor network tree; Super Vendors with granted permissions; effective-dated relationships | Geography master with zones and areas; vendor and listing records keyed by ID |
| Online payments and settlements | Payment gateway, webhooks, escrow / milestone release, ledger | Invoices, payments, payables, idempotency keys, maker-checker |
| Advanced campaign dashboard; national / state analytics | Cross-city reporting and trends | Every record linked to a city; campaign stages stored as data |
| Integrations | KYC / PAN verification APIs, GST e-invoice, WhatsApp / email providers, map services | Documented API, structured KYC records |
| Advanced HR and payroll | Attendance, payroll | Employee master with departments, designations, reporting lines |
| AI assistance | Pricing suggestions, photo checks, lead scoring | Clean, audited, structured data |
| Multi-language and offline field app | Hindi UI, offline capture with sync | Shared contracts, device GPS capture |

## Stage C — scale

Multiple API servers behind a load balancer, read replicas for reports, object-storage CDN for photos, per-city operations dashboards, data retention and archival rules, SOC-style security programme.
