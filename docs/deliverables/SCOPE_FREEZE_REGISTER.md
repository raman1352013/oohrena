# OOHRENA MVP — scope freeze register

Mandate Part 16 deliverable **#11**. Frozen scope = the **12 Build Now modules** of the MVP Scope Clarification v1.0 plus the Build Now items of the Global-Ready MVP Mandate. State on 22 Dec 2026. Anything outside this list needs a written Change Request approved by management (Scope §8); the development team does not add, remove or redefine requirements on its own.

**Status words** (Scope §6.3): *Built* = working backend + screen + tests; *Pending* = part of it works or it waits on a decision; *Not built*.

## 1. The 12 modules

| # | Module | Status | What exists (evidence) | Open |
|---|---|---|---|---|
| 01 | Founder & Director dashboard | Built | Command centre where every figure opens its records; city filter; one approval queue (`management-roles`) | Security incidents + Founder risk / department view (P3B-8) — needs Mandate FND-005 / FND-003 / DIR-003 text |
| 02 | Central Admin control tower | Built | Inbox, quotes, bookings, campaigns, vendors, listings, cities, users, system page | — |
| 03 | Employee & role management | Built | Employees, departments, designations, reporting line, exit with handover; 12 roles; city limits (`employees`, `city-scope`) | Per-area access D33; ordinary Admin D35; permission editing on screen D34; emergency access P3B-7 (OD-11) |
| 04 | Task & activity management | Built | Tasks with independent review and escalation, daily reports, My day (`tasks`, `my-day`) | — |
| 05 | Sales & marketing CRM | Built | Leads, follow-ups, appointments, visits with GPS + photo, consent, duplicate check, conversion (`crm`) | Consent wording D29 |
| 06 | Vendor registration & KYC | Built | Sign-up, onboarding, KYC documents (encrypted), independent review, reject / resubmit, bank verification (`onboarding`, `vendor-inventory`, `crm`) | Mandatory KYC document list (F12) |
| 07 | Media inventory | Built | Listings with permit, owner + document, site GPS, photo kinds, verifier console, re-verification, bulk CSV, site surveys (`vendor-inventory`, `permit`, `ownership-document`, `site-gps`, `verifier-console`, `survey`) | Photo age rule P3B-9 (C-10) |
| 08 | Rate card management | Built | Media rates (vendor / negotiated / client, versions, second approval, linked to the agreement); partner rate cards (`media-rates`, `partner-network`) | — |
| 09 | Partner management | Built | Official partner applications per category, service catalogue, typed service work orders (`official-partners`, `service-work-orders`) | — |
| 10 | Campaign management | Built | Inquiry → quote → booking → work orders; campaign stages with history; creative → printing → QC → dispatch (`quotes-bookings`, `campaign-stages`, `execution`) | Advance before booking D15; the CA's % for the cancellation stages (D16 built) |
| 11 | Proof & verification | Built | Installation proof (GPS, duplicates), All Clear (10 days), independent monitoring, exceptions, final verification, proof report PDF (`installation-proof`, `all-clear`, `monitoring`, `proof-report`) | Monitoring is switched on by an Admin with a reason (C-04, decided 24 Dec 2026) |
| 12 | Reports, basic finance, audit & security | Built | Invoices, maker-checker payments, refunds, payouts, reconciliation, reports, audit hash chain, backup / restore (`finance`, `reports-notifications`, `audit-chain`, `backup-restore`) | Production finance switch D17; load test P4-5 done, its pass marks (D36) to be confirmed |

Mandate Build Now items added after the Scope document and built: vendor agreements and activation, support tickets, training records, site surveys, My day, second city by configuration.

## 2. Architect now — build later (not authorised)

Scope §4 and AGENTS rule 13. The data is structured so these can come later; **none is built**:

- Advanced enterprise campaign dashboard; national and state analytics
- Advanced HR and payroll
- AI automation
- Advanced third-party integrations (KYC APIs, e-invoice, SMS / WhatsApp providers) — none built unless separately authorised
- High-volume analytics and reporting optimisation
- Full accounting / ERP; public online payments and automatic settlements (payment gateway, escrow)
- Super Vendor network (founder's Technology Vision blueprint)
- Multi-language, offline sync

## 3. Decisions that change scope (open)

| # | Decision | Affects |
|---|---|---|
| ~~D41~~ | Price model shown to clients — decided 24 Dec 2026: the negotiated rate plus the 5 % platform fee | Quotes, client screens |
| ~~D42~~ | Separate production environment — decided 24 Dec 2026: yes | Launch |
| D15 / D17 / D48 | Advance before booking; finance switch; cancelling a Live campaign | Module 10, 12 |
| D33 / D34 / D35 | Per-area access; permission editing; ordinary Admin | Module 03 |
| D36 | Load-test pass marks | P4-5 |
| ~~C-04~~ | Monitoring triggers — decided 24 Dec 2026: an Admin switches it on | Module 11 |
| C-10 / OD-11 | Photo age; emergency access design | Modules 07, 03 |
| D29 | Consent wording | Module 05 |

Full table with both sides and suggested answers: `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md` → "Decisions needed".

## 4. Change request

A change request states: what changes and why; which module, rule or acceptance item it touches; effect on time and cost; risk; who asked; and the management approval with date. Approved changes are written into the decisions table before any code.
