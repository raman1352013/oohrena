# ID registry

Generated 2026-12-22 by `apps/api/scripts/gen-docs.ts` from `packages/shared/src/ids.ts` (formats) and the `nextId()` calls in `apps/api/src`. **Do not edit by hand** — change the code and run `npm run docs:gen -w @oohrena/api`.

Every business record gets a human-readable ID from the server (`nextId(PREFIX)` → an atomic counter per prefix and year). IDs are never typed by a user, never edited and never reused; gaps can appear when a transaction is rolled back. Listings use `INV-<category code>-000001` (e.g. `INV-HRD-000001`) from their own counter; quote versions add `-V<n>`. One sequence serves every city, so IDs stay unique across cities (UAT-ID-03).

| Prefix | Format | Example | What it identifies | Created in |
|---|---|---|---|---|
| `USR` | USR-000000 | `USR-000001` | user account (client, vendor, staff, partner) | apps/api/src/routes/auth.ts, apps/api/src/routes/vendors.ts, apps/api/src/seed-accounts.ts, apps/api/src/services/crm.ts, apps/api/src/services/staff.ts |
| `CLT` | CLT-000000 | `CLT-000001` | client organisation | apps/api/src/routes/auth.ts, apps/api/src/seed-accounts.ts |
| `VND` | VND-000000 | `VND-000001` | vendor organisation | apps/api/src/routes/vendors.ts, apps/api/src/seed-accounts.ts, apps/api/src/services/crm.ts |
| `VNU` | VNU-000000 | `VNU-000001` | vendor user mapping | apps/api/src/routes/vendors.ts, apps/api/src/services/crm.ts |
| `GP` | GP-000000 | `GP-000001` | growth partner | apps/api/src/seed-accounts.ts, apps/api/src/services/staff.ts |
| `LD` | LD-YYYY-000000 | `LD-2026-000001` | client inquiry (lead) | apps/api/src/routes/admin-tower.ts, apps/api/src/routes/leads.ts, apps/api/src/routes/partner.ts, apps/api/src/services/crm.ts |
| `QT` | QT-YYYY-000000 | `QT-2026-000001` | + -V1 suffix via quoteVersionId | apps/api/src/services/quotes.ts |
| `BK` | BK-YYYY-000000 | `BK-2026-000001` | booking | apps/api/src/routes/admin-tower.ts |
| `WO` | WO-YYYY-000000 | `WO-2026-000001` | vendor work order | apps/api/src/routes/admin-tower.ts |
| `CMP` | CMP-YYYY-000000 | `CMP-2026-000001` | campaign (from the inquiry on) | apps/api/src/models/campaign-stage.ts, apps/api/src/services/campaign-stages.ts |
| `PAY` | PAY-YYYY-000000 | `PAY-2026-000001` | payment (client receipt, refund or vendor payout) | apps/api/src/services/finance.ts |
| `TXI` | TXI-YYYY-000000 | `TXI-2026-000001` | tax invoice | apps/api/src/services/finance.ts |
| `CRN` | CRN-YYYY-000000 | `CRN-2026-000001` | credit note | apps/api/src/routes/deals.ts |
| `ISS` | ISS-YYYY-000000 | `ISS-2026-000001` | issue / complaint | apps/api/src/services/all-clear.ts, apps/api/src/services/execution.ts, apps/api/src/services/installation-proof.ts, apps/api/src/services/permit.ts, apps/api/src/services/start-alert.ts |
| `PRF` | PRF-YYYY-000000 | `PRF-2026-000001` | proof of display | apps/api/src/services/execution.ts, apps/api/src/services/installation-proof.ts |
| `EXP` | EXP-YYYY-000000 | `EXP-2026-000001` | report export | apps/api/src/services/reports.ts |
| `NTF` | NTF-YYYY-000000 | `NTF-2026-000001` | notification | apps/api/src/services/notifications.ts |
| `TPL` | TPL-0000 | `TPL-0001` | notification template | apps/api/src/routes/notifications.ts |
| `SSH` | SSH-YYYY-000000 | `SSH-2026-000001` | system setting history | apps/api/src/services/settings.ts |
| `RFL` | RFL-YYYY-000000 | `RFL-2026-000001` | referral | apps/api/src/services/referrals.ts |
| `CNL` | CNL-YYYY-000000 | `CNL-2026-000001` | coin ledger row | apps/api/src/routes/referrals.ts, apps/api/src/services/referrals.ts |
| `LOC` | LOC-000000 | `LOC-000001` | location master entry | apps/api/src/routes/locations.ts |
| `CTY` | CTY-000000 | `CTY-000001` | city rollout record | apps/api/src/lib/city-resolver.ts, apps/api/src/routes/cities.ts |
| `OPA` | OPA-YYYY-000000 | `OPA-2026-000001` | official partner application | apps/api/src/routes/official-partners.ts |
| `SVC` | SVC-000000 | `SVC-000001` | service catalogue item | apps/api/src/routes/partner-network.ts |
| `RTC` | RTC-YYYY-000000 | `RTC-2026-000001` | partner rate card | apps/api/src/routes/partner-network.ts |
| `SWO` | SWO-YYYY-000000 | `SWO-2026-000001` | service work order, P-6 | apps/api/src/routes/service-work-orders.ts |
| `CRV` | CRV-YYYY-000000 | `CRV-2026-000001` | creative version, P-7 | apps/api/src/routes/service-work-orders.ts |
| `INS` | INS-YYYY-000000 | `INS-2026-000001` | Layer 1 installation proof submission: one before/after set | apps/api/src/services/installation-proof.ts |
| `PRR` | PRR-YYYY-000000 | `PRR-2026-000001` | Digital Proof Report version, F-2 | apps/api/src/services/proof-report.ts |
| `MON` | MON-YYYY-000000 | `MON-2026-000001` | Layer 3 monitoring inspection, P-10 | apps/api/src/services/monitoring.ts |
| `ALC` | ALC-YYYY-000000 | `ALC-2026-000001` | Layer 2 All Clear, P-9 | apps/api/src/services/all-clear.ts |
| `XBK` | XBK-YYYY-000000 | `XBK-2026-000001` | vendor's own external booking, VBCC Basic | apps/api/src/services/external-bookings.ts |
| `AVR` | AVR-YYYY-000000 | `AVR-2026-000001` | listing verification round, V1.13 | apps/api/src/services/asset-verification.ts |
| `DPT` | DPT-000000 | `DPT-000001` | department | apps/api/src/routes/employees.ts, apps/api/src/seed-accounts.ts |
| `EMP` | EMP-000000 | `EMP-000001` | employee record beside a staff login | apps/api/src/routes/employees.ts, apps/api/src/seed-accounts.ts |
| `TSK` | TSK-YYYY-000000 | `TSK-2026-000001` | task | apps/api/src/services/tasks.ts |
| `DRP` | DRP-YYYY-000000 | `DRP-2026-000001` | daily report | apps/api/src/routes/tasks.ts |
| `SLD` | SLD-YYYY-000000 | `SLD-2026-000001` | sales lead: media owner or advertiser to win; a client inquiry is LD- | apps/api/src/services/crm.ts |
| `APT` | APT-YYYY-000000 | `APT-2026-000001` | appointment or field visit | apps/api/src/services/crm.ts |
| `AGT` | AGT-000000 | `AGT-000001` | agreement text, one per version | apps/api/src/services/agreements.ts |
| `AGR` | AGR-YYYY-000000 | `AGR-2026-000001` | agreement with a vendor | apps/api/src/services/agreements.ts |
| `TKT` | TKT-YYYY-000000 | `TKT-2026-000001` | support ticket: vendor, advertiser or employee | apps/api/src/services/support.ts |
| `SRV` | SRV-YYYY-000000 | `SRV-2026-000001` | site survey by field staff | apps/api/src/services/survey.ts |
| `TRT` | TRT-000000 | `TRT-000001` | training topic | apps/api/src/routes/training.ts |
| `TRR` | TRR-YYYY-000000 | `TRR-2026-000001` | training record: a vendor's team or an employee trained on a topic | apps/api/src/routes/training.ts |
