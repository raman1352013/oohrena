# API catalogue

Generated 2026-12-26 by `apps/api/scripts/gen-docs.ts` from `apps/api/src/app.ts` and `apps/api/src/routes/*.ts`. **Do not edit by hand** — change the code and run `npm run docs:gen -w @oohrena/api`.

434 endpoints under `/api/v1`. Every request goes through: request ID → security headers → CORS (configured origins only) → JSON body limit 100 KB → rate limit (per IP; stricter on sign-in) → session → privileged-IP rule → CSRF guard for cookie writes → city guard. Errors come back as `{ "error": { "code", "message", "requestId", "details"? } }`: 400 `VALIDATION_ERROR` (with the fields), 401, 403 `FORBIDDEN`, 404 (also for someone else's record), 409 `CONFLICT` / `INVALID_TRANSITION`, 413, 429, 500.

**Guard** is what the server checks before the handler: a permission from [RBAC_MATRIX.md](RBAC_MATRIX.md), a vendor-team role, or "password again" for sensitive actions. Inside the handler every route also checks the record itself. "public" routes need no sign-in (25: sign-up / sign-in, public marketplace, public vendor profile, health, signed file links).

Clients send the session cookie (web app) or `Authorization: Bearer <token>` with `x-auth-mode: token`. Money-moving POSTs accept an `Idempotency-Key` header.

## Areas

| Area | Endpoints |
|---|---|
| [admin/audit-logs](#admin-audit-logs) | 2 |
| [admin/bookings](#admin-bookings) | 6 |
| [admin/campaigns](#admin-campaigns) | 6 |
| [admin/cities](#admin-cities) | 9 |
| [admin/dashboard](#admin-dashboard) | 1 |
| [admin/departments](#admin-departments) | 3 |
| [admin/duplicates](#admin-duplicates) | 2 |
| [admin/employees](#admin-employees) | 7 |
| [admin/installation-proofs](#admin-installation-proofs) | 2 |
| [admin/inventory](#admin-inventory) | 11 |
| [admin/issues](#admin-issues) | 4 |
| [admin/jobs](#admin-jobs) | 4 |
| [admin/leads](#admin-leads) | 6 |
| [admin/locations](#admin-locations) | 3 |
| [admin/monitoring-inspections](#admin-monitoring-inspections) | 2 |
| [admin/notification-templates](#admin-notification-templates) | 3 |
| [admin/official-partners](#admin-official-partners) | 4 |
| [admin/overrides](#admin-overrides) | 2 |
| [admin/permits](#admin-permits) | 1 |
| [admin/proofs](#admin-proofs) | 3 |
| [admin/quotes](#admin-quotes) | 6 |
| [admin/service-work-orders](#admin-service-work-orders) | 9 |
| [admin/settings](#admin-settings) | 6 |
| [admin/system](#admin-system) | 7 |
| [admin/users](#admin-users) | 13 |
| [admin/vendors](#admin-vendors) | 4 |
| [admin/verifications](#admin-verifications) | 8 |
| [admin/work-orders](#admin-work-orders) | 1 |
| [agreements](#agreements) | 8 |
| [all-clears](#all-clears) | 5 |
| [asset-ownership](#asset-ownership) | 6 |
| [audit-logs](#audit-logs) | 2 |
| [auth](#auth) | 19 |
| [availability-requests](#availability-requests) | 2 |
| [bookings](#bookings) | 5 |
| [campaign-stages](#campaign-stages) | 4 |
| [campaigns](#campaigns) | 4 |
| [cities](#cities) | 2 |
| [clients](#clients) | 4 |
| [consents](#consents) | 2 |
| [creatives](#creatives) | 3 |
| [crm](#crm) | 25 |
| [daily-reports](#daily-reports) | 3 |
| [files](#files) | 2 |
| [finance](#finance) | 23 |
| [geo](#geo) | 2 |
| [holds](#holds) | 3 |
| [inventory](#inventory) | 9 |
| [leads](#leads) | 3 |
| [management](#management) | 4 |
| [me](#me) | 1 |
| [media-rates](#media-rates) | 6 |
| [my-day](#my-day) | 1 |
| [notifications](#notifications) | 1 |
| [official-partners](#official-partners) | 3 |
| [partner](#partner) | 3 |
| [proof-reports](#proof-reports) | 3 |
| [public](#public) | 2 |
| [quotes](#quotes) | 3 |
| [rate-cards](#rate-cards) | 7 |
| [referrals](#referrals) | 1 |
| [reports](#reports) | 7 |
| [service-catalogue](#service-catalogue) | 4 |
| [shortlists](#shortlists) | 3 |
| [staff](#staff) | 2 |
| [support](#support) | 9 |
| [surveys](#surveys) | 12 |
| [system](#system) | 1 |
| [tasks](#tasks) | 10 |
| [training](#training) | 11 |
| [vendor-activation](#vendor-activation) | 3 |
| [vendors](#vendors) | 2 |
| [vendors/me](#vendors-me) | 56 |
| [wallet](#wallet) | 3 |
| [work-orders](#work-orders) | 5 |

### admin/audit-logs

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/audit-logs` | audit.read | apps/api/src/routes/audit.ts:42 |
| GET | `/api/v1/admin/audit-logs/verify-chain` | audit.read | apps/api/src/routes/audit.ts:29 |

### admin/bookings

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/bookings` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:180 |
| POST | `/api/v1/admin/bookings` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:208 |
| POST | `/api/v1/admin/bookings/:id/reschedule` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:276 |
| POST | `/api/v1/admin/bookings/:id/work-order` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:245 |
| GET | `/api/v1/admin/bookings/awaiting` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:192 |
| GET | `/api/v1/admin/bookings/work-orders` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:186 |

### admin/campaigns

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/campaigns` | campaigns.monitor | apps/api/src/routes/execution.ts:187 |
| POST | `/api/v1/admin/campaigns/:id/close` | campaigns.verify | apps/api/src/routes/verification.ts:30 |
| GET | `/api/v1/admin/campaigns/:id/closure` | campaigns.verification.read | apps/api/src/routes/verification.ts:26 |
| POST | `/api/v1/admin/campaigns/:id/final-verification` | campaigns.verify | apps/api/src/routes/verification.ts:34 |
| POST | `/api/v1/admin/campaigns/:id/proof-reports` | proofreports.generate | apps/api/src/routes/verification.ts:47 |
| POST | `/api/v1/admin/campaigns/:id/verification-config` | campaigns.verify | apps/api/src/routes/verification.ts:21 |

### admin/cities

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/cities` | cities.read | apps/api/src/routes/cities.ts:125 |
| POST | `/api/v1/admin/cities` | cities.manage | apps/api/src/routes/cities.ts:134 |
| PUT | `/api/v1/admin/cities/:id/manager` | cities.manage | apps/api/src/routes/cities.ts:214 |
| GET | `/api/v1/admin/cities/:id/readiness` | cities.read | apps/api/src/routes/cities.ts:230 |
| POST | `/api/v1/admin/cities/:id/readiness` | cities.approve | apps/api/src/routes/cities.ts:233 |
| PATCH | `/api/v1/admin/cities/:id/status` | cities.manage | apps/api/src/routes/cities.ts:186 |
| GET | `/api/v1/admin/cities/links` | cities.manage | apps/api/src/routes/cities.ts:174 |
| POST | `/api/v1/admin/cities/links` | cities.manage | apps/api/src/routes/cities.ts:182 |
| POST | `/api/v1/admin/cities/links/run` | cities.manage | apps/api/src/routes/cities.ts:177 |

### admin/dashboard

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/dashboard` | deals.read | apps/api/src/routes/admin-tower.ts:335 |

### admin/departments

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/departments` | employees.read | apps/api/src/routes/employees.ts:43 |
| POST | `/api/v1/admin/departments` | employees.manage | apps/api/src/routes/employees.ts:46 |
| PATCH | `/api/v1/admin/departments/:id` | employees.manage | apps/api/src/routes/employees.ts:55 |

### admin/duplicates

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/duplicates` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:200 |
| POST | `/api/v1/admin/duplicates/:id/resolve` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:206 |

### admin/employees

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/employees` | employees.read | apps/api/src/routes/employees.ts:74 |
| POST | `/api/v1/admin/employees` | employees.manage | apps/api/src/routes/employees.ts:93 |
| GET | `/api/v1/admin/employees/:id` | employees.read | apps/api/src/routes/employees.ts:125 |
| PATCH | `/api/v1/admin/employees/:id` | employees.manage | apps/api/src/routes/employees.ts:129 |
| POST | `/api/v1/admin/employees/:id/activate` | employees.manage | apps/api/src/routes/employees.ts:157 |
| POST | `/api/v1/admin/employees/:id/exit` | employees.manage; password again (recent sign-in) | apps/api/src/routes/employees.ts:166 |
| POST | `/api/v1/admin/employees/:id/rejoin` | employees.manage; password again (recent sign-in) | apps/api/src/routes/employees.ts:184 |

### admin/installation-proofs

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/installation-proofs` | proofs.read | apps/api/src/routes/execution.ts:124 |
| POST | `/api/v1/admin/installation-proofs/:id/decision` | proofs.decide | apps/api/src/routes/execution.ts:143 |

### admin/inventory

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/inventory` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:60 |
| GET | `/api/v1/admin/inventory/:id/availability` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:182 |
| POST | `/api/v1/admin/inventory/:id/block` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:190 |
| DELETE | `/api/v1/admin/inventory/:id/block/:blockId` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:196 |
| PATCH | `/api/v1/admin/inventory/:id/data-type` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:170 |
| POST | `/api/v1/admin/inventory/:id/decision` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:159 |
| GET | `/api/v1/admin/inventory/:id/gps` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:49 |
| POST | `/api/v1/admin/inventory/:id/gps/field-check` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:54 |
| GET | `/api/v1/admin/inventory/:id/history` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:150 |
| GET | `/api/v1/admin/inventory/:id/permit` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:42 |
| GET | `/api/v1/admin/inventory/summary` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:99 |

### admin/issues

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/issues` | issues.read | apps/api/src/routes/execution.ts:172 |
| PATCH | `/api/v1/admin/issues/:id` | issues.manage | apps/api/src/routes/execution.ts:179 |
| POST | `/api/v1/admin/issues/:id/corrective` | issues.manage | apps/api/src/routes/verification.ts:42 |
| POST | `/api/v1/admin/issues/:id/triage` | issues.manage | apps/api/src/routes/verification.ts:38 |

### admin/jobs

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/jobs` | jobs.read | apps/api/src/routes/jobs.ts:21 |
| POST | `/api/v1/admin/jobs/:name/run` | jobs.manage | apps/api/src/routes/jobs.ts:52 |
| POST | `/api/v1/admin/jobs/check-overdue-proofs` | leads.assign | apps/api/src/routes/admin-tower.ts:379 |
| GET | `/api/v1/admin/jobs/runs` | jobs.read | apps/api/src/routes/jobs.ts:26 |

### admin/leads

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/leads` | deals.read | apps/api/src/routes/leads.ts:128 |
| POST | `/api/v1/admin/leads` | leads.assign | apps/api/src/routes/admin-tower.ts:49 |
| GET | `/api/v1/admin/leads/:id` | deals.read | apps/api/src/routes/admin-tower.ts:74 |
| POST | `/api/v1/admin/leads/:id/assign` | leads.assign | apps/api/src/routes/admin-tower.ts:124 |
| DELETE | `/api/v1/admin/leads/:id/assign/:vendorId` | leads.assign | apps/api/src/routes/admin-tower.ts:142 |
| POST | `/api/v1/admin/leads/:id/status` | leads.assign | apps/api/src/routes/admin-tower.ts:113 |

### admin/locations

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/locations` | settings.read | apps/api/src/routes/locations.ts:54 |
| POST | `/api/v1/admin/locations` | settings.manage | apps/api/src/routes/locations.ts:59 |
| PATCH | `/api/v1/admin/locations/:id` | settings.manage | apps/api/src/routes/locations.ts:128 |

### admin/monitoring-inspections

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/monitoring-inspections` | monitoring.read | apps/api/src/routes/monitoring.ts:12 |
| POST | `/api/v1/admin/monitoring-inspections/:id/decision` | monitoring.decide | apps/api/src/routes/monitoring.ts:20 |

### admin/notification-templates

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/notification-templates` | notifications.manage | apps/api/src/routes/notifications.ts:16 |
| POST | `/api/v1/admin/notification-templates` | notifications.manage | apps/api/src/routes/notifications.ts:22 |
| PUT | `/api/v1/admin/notification-templates/:id` | notifications.manage | apps/api/src/routes/notifications.ts:39 |

### admin/official-partners

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/official-partners` | partners.read | apps/api/src/routes/official-partners.ts:264 |
| GET | `/api/v1/admin/official-partners/:id` | partners.read | apps/api/src/routes/official-partners.ts:274 |
| POST | `/api/v1/admin/official-partners/:id/checks` | partners.review | apps/api/src/routes/official-partners.ts:281 |
| POST | `/api/v1/admin/official-partners/:id/decision` | partners.review | apps/api/src/routes/official-partners.ts:308 |

### admin/overrides

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/overrides` | overrides.create | apps/api/src/routes/admin-tower.ts:329 |
| POST | `/api/v1/admin/overrides` | overrides.create; password again (recent sign-in) | apps/api/src/routes/admin-tower.ts:305 |

### admin/permits

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/permits` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-inventory.ts:38 |

### admin/proofs

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/proofs` | proofs.read | apps/api/src/routes/execution.ts:108 |
| POST | `/api/v1/admin/proofs/:id/decision` | proofs.decide | apps/api/src/routes/execution.ts:118 |
| GET | `/api/v1/admin/proofs/overdue` | proofs.read | apps/api/src/routes/execution.ts:148 |

### admin/quotes

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/quotes` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:151 |
| POST | `/api/v1/admin/quotes` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:164 |
| GET | `/api/v1/admin/quotes/:id` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:159 |
| PATCH | `/api/v1/admin/quotes/:id` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:167 |
| POST | `/api/v1/admin/quotes/:id/approve` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:171 |
| POST | `/api/v1/admin/quotes/:id/revise` | read deals.read / write quotes.manage | apps/api/src/routes/admin-tower.ts:174 |

### admin/service-work-orders

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/service-work-orders` | serviceorders.read | apps/api/src/routes/service-work-orders.ts:166 |
| POST | `/api/v1/admin/service-work-orders` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:190 |
| GET | `/api/v1/admin/service-work-orders/:id` | serviceorders.read | apps/api/src/routes/service-work-orders.ts:184 |
| POST | `/api/v1/admin/service-work-orders/:id/cancel` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:195 |
| POST | `/api/v1/admin/service-work-orders/:id/creative-exception` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:204 |
| POST | `/api/v1/admin/service-work-orders/:id/delivery` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:275 |
| POST | `/api/v1/admin/service-work-orders/:id/dispatch` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:255 |
| POST | `/api/v1/admin/service-work-orders/:id/qc` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:217 |
| GET | `/api/v1/admin/service-work-orders/partners` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:175 |

### admin/settings

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/settings` | settings.read | apps/api/src/routes/settings.ts:19 |
| DELETE | `/api/v1/admin/settings/:key` | settings.manage | apps/api/src/routes/settings.ts:29 |
| PUT | `/api/v1/admin/settings/:key` | settings.manage | apps/api/src/routes/settings.ts:36 |
| POST | `/api/v1/admin/settings/:key/approve` | settings.approve | apps/api/src/routes/settings.ts:50 |
| POST | `/api/v1/admin/settings/:key/reject` | settings.approve | apps/api/src/routes/settings.ts:64 |
| GET | `/api/v1/admin/settings/drift` | settings.read | apps/api/src/routes/settings.ts:24 |

### admin/system

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/system/backups` | system.deployments.read | apps/api/src/routes/system.ts:102 |
| POST | `/api/v1/admin/system/backups/download` | system.backup; password again (recent sign-in) | apps/api/src/routes/system.ts:115 |
| POST | `/api/v1/admin/system/backups/run` | system.backup; password again (recent sign-in) | apps/api/src/routes/system.ts:105 |
| GET | `/api/v1/admin/system/deployments` | system.deployments.read | apps/api/src/routes/system.ts:55 |
| GET | `/api/v1/admin/system/missing-files` | system.deployments.read | apps/api/src/routes/system.ts:89 |
| GET | `/api/v1/admin/system/overview` | system.deployments.read | apps/api/src/routes/system.ts:61 |
| POST | `/api/v1/admin/system/test-email` | settings.manage | apps/api/src/routes/system.ts:82 |

### admin/users

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/users` | users.read | apps/api/src/routes/admin-users.ts:59 |
| POST | `/api/v1/admin/users` | users.manage | apps/api/src/routes/admin-users.ts:85 |
| POST | `/api/v1/admin/users/:id/approve-action` | users.approve; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:172 |
| PUT | `/api/v1/admin/users/:id/cities` | users.cities.assign; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:328 |
| POST | `/api/v1/admin/users/:id/reactivate` | users.manage; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:134 |
| POST | `/api/v1/admin/users/:id/reject-action` | users.approve; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:235 |
| POST | `/api/v1/admin/users/:id/reset-password` | users.password.reset; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:260 |
| POST | `/api/v1/admin/users/:id/role` | users.role.assign; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:346 |
| DELETE | `/api/v1/admin/users/:id/sessions` | users.manage | apps/api/src/routes/admin-users.ts:317 |
| GET | `/api/v1/admin/users/:id/sessions` | users.manage | apps/api/src/routes/admin-users.ts:288 |
| DELETE | `/api/v1/admin/users/:id/sessions/:sessionId` | users.manage | apps/api/src/routes/admin-users.ts:308 |
| POST | `/api/v1/admin/users/:id/suspend` | users.manage; password again (recent sign-in) | apps/api/src/routes/admin-users.ts:94 |
| GET | `/api/v1/admin/users/names` | users.read | apps/api/src/routes/admin-users.ts:52 |

### admin/vendors

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/vendors` | read vendors.read / write vendors.kyc.decide | apps/api/src/routes/admin-vendors.ts:33 |
| GET | `/api/v1/admin/vendors/:id` | read vendors.read / write vendors.kyc.decide | apps/api/src/routes/admin-vendors.ts:100 |
| POST | `/api/v1/admin/vendors/:id/kyc-decision` | read vendors.read / write vendors.kyc.decide | apps/api/src/routes/admin-vendors.ts:144 |
| PATCH | `/api/v1/admin/vendors/:id/review` | read vendors.read / write vendors.kyc.decide; vendor.review | apps/api/src/routes/admin-vendors.ts:131 |

### admin/verifications

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/admin/verifications/listings/:id` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:49 |
| POST | `/api/v1/admin/verifications/listings/:id/reverification-request` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:38 |
| POST | `/api/v1/admin/verifications/listings/:id/rounds` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:53 |
| GET | `/api/v1/admin/verifications/queue` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:28 |
| GET | `/api/v1/admin/verifications/reverification` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:33 |
| POST | `/api/v1/admin/verifications/reverification/start-cycle` | read inventory.read / write inventory.decide; role: admin | apps/api/src/routes/admin-verification.ts:45 |
| PATCH | `/api/v1/admin/verifications/rounds/:roundId/checklist` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:57 |
| POST | `/api/v1/admin/verifications/rounds/:roundId/decision` | read inventory.read / write inventory.decide | apps/api/src/routes/admin-verification.ts:61 |

### admin/work-orders

| Method | Path | Guard | Source |
|---|---|---|---|
| POST | `/api/v1/admin/work-orders/:id/creatives` | workorders.manage | apps/api/src/routes/execution.ts:90 |

### agreements

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/agreements` | agreements.read | apps/api/src/routes/agreements.ts:51 |
| POST | `/api/v1/agreements` | agreements.read; agreements.manage | apps/api/src/routes/agreements.ts:57 |
| GET | `/api/v1/agreements/:id` | agreements.read | apps/api/src/routes/agreements.ts:62 |
| POST | `/api/v1/agreements/:id/accept` | agreements.read; agreements.accept; vendor team: owner | apps/api/src/routes/agreements.ts:72 |
| POST | `/api/v1/agreements/:id/terminate` | agreements.read; agreements.manage | apps/api/src/routes/agreements.ts:77 |
| GET | `/api/v1/agreements/templates` | agreements.read | apps/api/src/routes/agreements.ts:38 |
| POST | `/api/v1/agreements/templates` | agreements.read; agreements.manage | apps/api/src/routes/agreements.ts:42 |
| POST | `/api/v1/agreements/templates/:id/decision` | agreements.read; agreements.manage | apps/api/src/routes/agreements.ts:46 |

### all-clears

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/all-clears` | allclear.read | apps/api/src/routes/all-clear.ts:24 |
| GET | `/api/v1/all-clears/:id` | allclear.read | apps/api/src/routes/all-clear.ts:28 |
| POST | `/api/v1/all-clears/:id/deadline` | allclear.decide | apps/api/src/routes/all-clear.ts:45 |
| POST | `/api/v1/all-clears/:id/decision` | allclear.decide | apps/api/src/routes/all-clear.ts:40 |
| POST | `/api/v1/all-clears/:id/submit` | allclear.submit | apps/api/src/routes/all-clear.ts:33 |

### asset-ownership

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/asset-ownership` | ownership.read | apps/api/src/routes/partner-network.ts:554 |
| POST | `/api/v1/asset-ownership/:inventoryId/verify` | ownership.verify | apps/api/src/routes/partner-network.ts:564 |
| GET | `/api/v1/asset-ownership/me` | ownership.declare | apps/api/src/routes/partner-network.ts:445 |
| PUT | `/api/v1/asset-ownership/me/:inventoryId` | ownership.declare | apps/api/src/routes/partner-network.ts:469 |
| POST | `/api/v1/asset-ownership/me/:inventoryId/documents` | ownership.declare | apps/api/src/routes/partner-network.ts:523 |
| GET | `/api/v1/asset-ownership/undeclared` | ownership.read | apps/api/src/routes/partner-network.ts:461 |

### audit-logs

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/audit-logs` | audit.read | apps/api/src/routes/audit.ts:42 |
| GET | `/api/v1/audit-logs/verify-chain` | audit.read | apps/api/src/routes/audit.ts:29 |

### auth

| Method | Path | Guard | Source |
|---|---|---|---|
| POST | `/api/v1/auth/2fa/disable` | signed in | apps/api/src/routes/auth.ts:263 |
| POST | `/api/v1/auth/2fa/enroll/start` | public | apps/api/src/routes/auth.ts:194 |
| POST | `/api/v1/auth/2fa/enroll/verify` | public | apps/api/src/routes/auth.ts:206 |
| POST | `/api/v1/auth/2fa/login` | public | apps/api/src/routes/auth.ts:164 |
| POST | `/api/v1/auth/2fa/setup` | signed in | apps/api/src/routes/auth.ts:231 |
| POST | `/api/v1/auth/2fa/verify` | signed in | apps/api/src/routes/auth.ts:247 |
| POST | `/api/v1/auth/change-password` | signed in | apps/api/src/routes/auth.ts:359 |
| POST | `/api/v1/auth/forgot-password` | public | apps/api/src/routes/auth.ts:312 |
| POST | `/api/v1/auth/login` | public | apps/api/src/routes/auth.ts:91 |
| POST | `/api/v1/auth/logout` | signed in | apps/api/src/routes/auth.ts:376 |
| POST | `/api/v1/auth/logout-all` | signed in | apps/api/src/routes/auth.ts:383 |
| GET | `/api/v1/auth/me` | signed in | apps/api/src/routes/auth.ts:470 |
| POST | `/api/v1/auth/reauth` | signed in | apps/api/src/routes/auth.ts:285 |
| POST | `/api/v1/auth/register` | public | apps/api/src/routes/auth.ts:69 |
| POST | `/api/v1/auth/reset-password` | public | apps/api/src/routes/auth.ts:333 |
| POST | `/api/v1/auth/send-email-verification` | signed in | apps/api/src/routes/auth.ts:437 |
| POST | `/api/v1/auth/send-mobile-otp` | signed in | apps/api/src/routes/auth.ts:391 |
| POST | `/api/v1/auth/verify-email` | public | apps/api/src/routes/auth.ts:454 |
| POST | `/api/v1/auth/verify-mobile` | signed in | apps/api/src/routes/auth.ts:410 |

### availability-requests

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/availability-requests` | availability.respond | apps/api/src/routes/availability.ts:52 |
| POST | `/api/v1/availability-requests/:id/vendor-response` | availability.respond | apps/api/src/routes/availability.ts:62 |

### bookings

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/bookings` | signed in | apps/api/src/routes/deals.ts:114 |
| GET | `/api/v1/bookings/:id` | signed in | apps/api/src/routes/deals.ts:132 |
| POST | `/api/v1/bookings/:id/cancel` | signed in | apps/api/src/routes/deals.ts:151 |
| GET | `/api/v1/bookings/:id/cancellation` | signed in | apps/api/src/routes/deals.ts:142 |
| GET | `/api/v1/bookings/:id/proofs` | signed in | apps/api/src/routes/execution.ts:155 |

### campaign-stages

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/campaign-stages` | campaigns.monitor | apps/api/src/routes/campaign-stages.ts:25 |
| GET | `/api/v1/campaign-stages/:id` | signed in | apps/api/src/routes/campaign-stages.ts:31 |
| PUT | `/api/v1/campaign-stages/:id/plan` | quotes.manage | apps/api/src/routes/campaign-stages.ts:38 |
| POST | `/api/v1/campaign-stages/:id/printing` | quotes.manage | apps/api/src/routes/campaign-stages.ts:43 |

### campaigns

| Method | Path | Guard | Source |
|---|---|---|---|
| POST | `/api/v1/campaigns/:id/issues` | signed in | apps/api/src/routes/execution.ts:167 |
| GET | `/api/v1/campaigns/:id/proof-reports` | proofreports.read | apps/api/src/routes/verification.ts:55 |
| GET | `/api/v1/campaigns/:id/verification` | campaigns.verification.read | apps/api/src/routes/verification.ts:16 |
| GET | `/api/v1/campaigns/by-booking/:bookingId` | signed in | apps/api/src/routes/execution.ts:241 |

### cities

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/cities/mine` | cities.mine; signed in | apps/api/src/routes/cities.ts:84 |
| GET | `/api/v1/cities/rollout` | public | apps/api/src/routes/cities.ts:78 |

### clients

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/clients/me` | client.profile | apps/api/src/routes/clients.ts:23 |
| PUT | `/api/v1/clients/me` | client.profile | apps/api/src/routes/clients.ts:29 |
| GET | `/api/v1/clients/me/credit-notes` | payments.read.own | apps/api/src/routes/finance.ts:375 |
| GET | `/api/v1/clients/me/payments` | payments.read.own | apps/api/src/routes/finance.ts:370 |

### consents

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/consents` | signed in | apps/api/src/routes/system.ts:35 |
| POST | `/api/v1/consents` | signed in | apps/api/src/routes/system.ts:39 |

### creatives

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/creatives` | creatives.read | apps/api/src/routes/service-work-orders.ts:468 |
| POST | `/api/v1/creatives` | serviceorders.manage | apps/api/src/routes/service-work-orders.ts:477 |
| POST | `/api/v1/creatives/:id/decision` | creatives.decide | apps/api/src/routes/service-work-orders.ts:500 |

### crm

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/crm/appointments` | crm.read | apps/api/src/routes/crm.ts:133 |
| POST | `/api/v1/crm/appointments/:id/cancel` | crm.read | apps/api/src/routes/crm.ts:152 |
| GET | `/api/v1/crm/appointments/:id/photos/:fileId` | crm.read | apps/api/src/routes/crm.ts:174 |
| POST | `/api/v1/crm/appointments/:id/reschedule` | crm.read | apps/api/src/routes/crm.ts:147 |
| POST | `/api/v1/crm/appointments/:id/visit` | crm.read | apps/api/src/routes/crm.ts:164 |
| GET | `/api/v1/crm/leads` | crm.read | apps/api/src/routes/crm.ts:45 |
| POST | `/api/v1/crm/leads` | crm.read | apps/api/src/routes/crm.ts:56 |
| GET | `/api/v1/crm/leads/:id` | crm.read | apps/api/src/routes/crm.ts:61 |
| PATCH | `/api/v1/crm/leads/:id` | crm.read | apps/api/src/routes/crm.ts:65 |
| POST | `/api/v1/crm/leads/:id/appointments` | crm.read | apps/api/src/routes/crm.ts:142 |
| POST | `/api/v1/crm/leads/:id/assign` | crm.read; crm.assign | apps/api/src/routes/crm.ts:74 |
| POST | `/api/v1/crm/leads/:id/consent` | crm.read | apps/api/src/routes/crm.ts:101 |
| POST | `/api/v1/crm/leads/:id/follow-ups` | crm.read | apps/api/src/routes/crm.ts:90 |
| POST | `/api/v1/crm/leads/:id/follow-ups/:followUpId/done` | crm.read | apps/api/src/routes/crm.ts:94 |
| POST | `/api/v1/crm/leads/:id/inquiry` | crm.read | apps/api/src/routes/crm.ts:127 |
| POST | `/api/v1/crm/leads/:id/invite` | crm.read | apps/api/src/routes/crm.ts:108 |
| POST | `/api/v1/crm/leads/:id/kyc-documents` | crm.read | apps/api/src/routes/crm.ts:112 |
| POST | `/api/v1/crm/leads/:id/lost` | crm.read | apps/api/src/routes/crm.ts:78 |
| POST | `/api/v1/crm/leads/:id/notes` | crm.read | apps/api/src/routes/crm.ts:84 |
| POST | `/api/v1/crm/leads/:id/register-vendor` | crm.read | apps/api/src/routes/crm.ts:104 |
| POST | `/api/v1/crm/leads/:id/reopen` | crm.read | apps/api/src/routes/crm.ts:81 |
| POST | `/api/v1/crm/leads/:id/stage` | crm.read | apps/api/src/routes/crm.ts:70 |
| POST | `/api/v1/crm/leads/:id/visits` | crm.read | apps/api/src/routes/crm.ts:169 |
| GET | `/api/v1/crm/report` | crm.read; crm.report | apps/api/src/routes/crm.ts:181 |
| GET | `/api/v1/crm/stages` | crm.read | apps/api/src/routes/crm.ts:40 |

### daily-reports

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/daily-reports` | tasks.work | apps/api/src/routes/tasks.ts:176 |
| GET | `/api/v1/daily-reports/mine` | tasks.work | apps/api/src/routes/tasks.ts:144 |
| PUT | `/api/v1/daily-reports/mine` | tasks.work | apps/api/src/routes/tasks.ts:153 |

### files

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/files/:id` | signed in | apps/api/src/routes/files.ts:28 |
| GET | `/api/v1/files/signed/:id` | public | apps/api/src/routes/files.ts:19 |

### finance

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/finance/bookings` | finance.manage | apps/api/src/routes/finance.ts:93 |
| GET | `/api/v1/finance/bookings/:id/status` | finance.status.read | apps/api/src/routes/finance.ts:358 |
| GET | `/api/v1/finance/credit-notes` | finance.manage | apps/api/src/routes/finance.ts:138 |
| GET | `/api/v1/finance/credit-notes/:id` | signed in | apps/api/src/routes/finance.ts:143 |
| GET | `/api/v1/finance/invoices` | finance.manage | apps/api/src/routes/finance.ts:117 |
| POST | `/api/v1/finance/invoices` | finance.record | apps/api/src/routes/finance.ts:113 |
| GET | `/api/v1/finance/invoices/:id` | signed in | apps/api/src/routes/finance.ts:121 |
| GET | `/api/v1/finance/overview` | finance.manage | apps/api/src/routes/finance.ts:74 |
| GET | `/api/v1/finance/payables` | finance.manage | apps/api/src/routes/finance.ts:220 |
| GET | `/api/v1/finance/payments` | finance.record | apps/api/src/routes/finance.ts:171 |
| POST | `/api/v1/finance/payments` | finance.record | apps/api/src/routes/finance.ts:167 |
| PATCH | `/api/v1/finance/payments/:id` | finance.record | apps/api/src/routes/finance.ts:188 |
| GET | `/api/v1/finance/payments/:id/history` | finance.manage | apps/api/src/routes/finance.ts:197 |
| GET | `/api/v1/finance/payments/:id/proof` | finance.manage | apps/api/src/routes/finance.ts:208 |
| POST | `/api/v1/finance/payments/:id/verify` | finance.verify; password again (recent sign-in) | apps/api/src/routes/finance.ts:192 |
| GET | `/api/v1/finance/reconciliation` | finance.manage | apps/api/src/routes/finance.ts:330 |
| GET | `/api/v1/finance/reconciliation/:bookingId` | finance.manage | apps/api/src/routes/finance.ts:335 |
| POST | `/api/v1/finance/refunds` | finance.record | apps/api/src/routes/finance.ts:169 |
| GET | `/api/v1/finance/refunds/pending` | finance.manage | apps/api/src/routes/finance.ts:311 |
| GET | `/api/v1/finance/vendor-banks` | finance.manage | apps/api/src/routes/finance.ts:281 |
| POST | `/api/v1/finance/vendor-payments` | finance.record | apps/api/src/routes/finance.ts:168 |
| GET | `/api/v1/finance/vendors/:id/bank` | vendor.bank.read; password again (recent sign-in) | apps/api/src/routes/finance.ts:248 |
| POST | `/api/v1/finance/vendors/:id/bank/verify` | finance.verify; password again (recent sign-in) | apps/api/src/routes/finance.ts:315 |

### geo

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/geo/locations` | public | apps/api/src/routes/locations.ts:36 |
| GET | `/api/v1/geo/locations/added` | public | apps/api/src/routes/locations.ts:43 |

### holds

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/holds` | holds.manage | apps/api/src/routes/availability.ts:19 |
| POST | `/api/v1/holds` | holds.manage | apps/api/src/routes/availability.ts:28 |
| DELETE | `/api/v1/holds/:holdId` | holds.manage | apps/api/src/routes/availability.ts:32 |

### inventory

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/inventory` | public | apps/api/src/routes/inventory.ts:60 |
| GET | `/api/v1/inventory/:id` | public | apps/api/src/routes/inventory.ts:103 |
| GET | `/api/v1/inventory/:id/availability` | public | apps/api/src/routes/inventory.ts:110 |
| GET | `/api/v1/inventory/:id/photos/:fileId` | public | apps/api/src/routes/inventory.ts:120 |
| GET | `/api/v1/inventory/categories` | public | apps/api/src/routes/inventory.ts:38 |
| GET | `/api/v1/inventory/cities` | public | apps/api/src/routes/inventory.ts:43 |
| GET | `/api/v1/inventory/compare` | public | apps/api/src/routes/inventory.ts:95 |
| GET | `/api/v1/inventory/search` | public | apps/api/src/routes/inventory.ts:83 |
| GET | `/api/v1/inventory/search/geo` | public | apps/api/src/routes/inventory.ts:88 |

### leads

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/leads` | leads.read | apps/api/src/routes/leads.ts:90 |
| POST | `/api/v1/leads` | leads.create | apps/api/src/routes/leads.ts:34 |
| GET | `/api/v1/leads/:id` | leads.read | apps/api/src/routes/leads.ts:113 |

### management

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/management/approvals` | approvals.read | apps/api/src/routes/management.ts:27 |
| GET | `/api/v1/management/cities` | management.view | apps/api/src/routes/management.ts:16 |
| GET | `/api/v1/management/metrics` | management.view | apps/api/src/routes/management.ts:21 |
| GET | `/api/v1/management/overview` | management.view | apps/api/src/routes/management.ts:12 |

### me

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/me/employee` | tasks.work | apps/api/src/routes/employees.ts:202 |

### media-rates

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/media-rates` | rates.read; vendor team: owner, manager, accounts | apps/api/src/routes/media-rates.ts:50 |
| GET | `/api/v1/media-rates/:inventoryId` | rates.read; vendor team: owner, manager, accounts | apps/api/src/routes/media-rates.ts:56 |
| POST | `/api/v1/media-rates/:inventoryId` | rates.read; vendor team: owner, manager, accounts; vendor team: owner, manager | apps/api/src/routes/media-rates.ts:61 |
| POST | `/api/v1/media-rates/:inventoryId/decision` | rates.read; vendor team: owner, manager, accounts; rates.approve | apps/api/src/routes/media-rates.ts:85 |
| POST | `/api/v1/media-rates/:inventoryId/offers` | rates.read; vendor team: owner, manager, accounts; vendor team: owner, manager | apps/api/src/routes/media-rates.ts:71 |
| POST | `/api/v1/media-rates/:inventoryId/price` | rates.read; vendor team: owner, manager, accounts; rates.negotiate | apps/api/src/routes/media-rates.ts:79 |

### my-day

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/my-day` | tasks.work | apps/api/src/routes/my-day.ts:19 |

### notifications

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/notifications/delivery` | notifications.read | apps/api/src/routes/notifications.ts:62 |

### official-partners

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/official-partners/me/applications` | partners.read | apps/api/src/routes/official-partners.ts:113 |
| GET | `/api/v1/official-partners/me/applications/:id` | partners.read | apps/api/src/routes/official-partners.ts:119 |
| POST | `/api/v1/official-partners/me/applications/:id/submit` | partners.apply; vendor team: owner, manager | apps/api/src/routes/official-partners.ts:231 |

### partner

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/partner/earnings` | partner.earnings.read | apps/api/src/routes/partner.ts:128 |
| GET | `/api/v1/partner/leads` | leads.read | apps/api/src/routes/partner.ts:88 |
| POST | `/api/v1/partner/leads` | leads.create | apps/api/src/routes/partner.ts:30 |

### proof-reports

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/proof-reports` | proofreports.read | apps/api/src/routes/verification.ts:51 |
| POST | `/api/v1/proof-reports/:id/acceptance` | proofreports.accept | apps/api/src/routes/verification.ts:65 |
| GET | `/api/v1/proof-reports/:id/pdf` | proofreports.read | apps/api/src/routes/verification.ts:59 |

### public

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/public/vendors/:vendorId` | public | apps/api/src/routes/public.ts:28 |
| GET | `/api/v1/public/vendors/:vendorId/logo` | public | apps/api/src/routes/public.ts:18 |

### quotes

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/quotes` | quotes.decide | apps/api/src/routes/deals.ts:77 |
| GET | `/api/v1/quotes/:id` | signed in | apps/api/src/routes/deals.ts:82 |
| POST | `/api/v1/quotes/:id/decision` | quotes.decide | apps/api/src/routes/deals.ts:103 |

### rate-cards

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/rate-cards` | rates.read | apps/api/src/routes/partner-network.ts:226 |
| POST | `/api/v1/rate-cards` | rates.propose | apps/api/src/routes/partner-network.ts:262 |
| GET | `/api/v1/rate-cards/:id` | rates.read | apps/api/src/routes/partner-network.ts:256 |
| POST | `/api/v1/rate-cards/:id/decision` | rates.approve | apps/api/src/routes/partner-network.ts:352 |
| POST | `/api/v1/rate-cards/:id/levels` | rates.negotiate | apps/api/src/routes/partner-network.ts:327 |
| POST | `/api/v1/rate-cards/:id/offers` | signed in; permission checked in the handler | apps/api/src/routes/partner-network.ts:313 |
| GET | `/api/v1/rate-cards/compare` | rates.negotiate | apps/api/src/routes/partner-network.ts:242 |

### referrals

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/referrals/me` | referral.read | apps/api/src/routes/referrals.ts:31 |

### reports

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/reports/client-campaign/:campaignId` | reports.client_campaign | apps/api/src/routes/reports.ts:33 |
| GET | `/api/v1/reports/exceptions` | reports.admin | apps/api/src/routes/reports.ts:110 |
| GET | `/api/v1/reports/exports` | reports.admin | apps/api/src/routes/reports.ts:134 |
| POST | `/api/v1/reports/exports` | signed in | apps/api/src/routes/reports.ts:129 |
| GET | `/api/v1/reports/funnel` | reports.admin | apps/api/src/routes/reports.ts:74 |
| GET | `/api/v1/reports/revenue` | reports.finance | apps/api/src/routes/reports.ts:92 |
| GET | `/api/v1/reports/vendor-performance` | reports.vendor_performance | apps/api/src/routes/reports.ts:52 |

### service-catalogue

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/service-catalogue` | catalogue.read | apps/api/src/routes/partner-network.ts:88 |
| POST | `/api/v1/service-catalogue` | catalogue.manage | apps/api/src/routes/partner-network.ts:98 |
| PATCH | `/api/v1/service-catalogue/:id` | catalogue.manage | apps/api/src/routes/partner-network.ts:112 |
| POST | `/api/v1/service-catalogue/starter` | catalogue.manage | apps/api/src/routes/partner-network.ts:103 |

### shortlists

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/shortlists` | shortlist.manage | apps/api/src/routes/leads.ts:161 |
| POST | `/api/v1/shortlists` | shortlist.manage | apps/api/src/routes/leads.ts:162 |
| DELETE | `/api/v1/shortlists/:inventoryId` | shortlist.manage | apps/api/src/routes/leads.ts:174 |

### staff

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/staff/areas` | cities.mine | apps/api/src/routes/employees.ts:232 |
| GET | `/api/v1/staff/assignable` | tasks.work | apps/api/src/routes/employees.ts:210 |

### support

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/support/assignees` | support.raise | apps/api/src/routes/support.ts:86 |
| GET | `/api/v1/support/sla` | support.raise; support.read | apps/api/src/routes/support.ts:91 |
| GET | `/api/v1/support/tickets` | support.raise | apps/api/src/routes/support.ts:40 |
| POST | `/api/v1/support/tickets` | support.raise | apps/api/src/routes/support.ts:80 |
| GET | `/api/v1/support/tickets/:id` | support.raise | apps/api/src/routes/support.ts:97 |
| POST | `/api/v1/support/tickets/:id/action` | support.raise | apps/api/src/routes/support.ts:107 |
| POST | `/api/v1/support/tickets/:id/assign` | support.raise | apps/api/src/routes/support.ts:101 |
| GET | `/api/v1/support/tickets/:id/files/:fileId` | support.raise | apps/api/src/routes/support.ts:122 |
| POST | `/api/v1/support/tickets/:id/messages` | support.raise | apps/api/src/routes/support.ts:113 |

### surveys

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/surveys` | surveys.read | apps/api/src/routes/surveys.ts:36 |
| POST | `/api/v1/surveys` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:51 |
| GET | `/api/v1/surveys/:id` | surveys.read | apps/api/src/routes/surveys.ts:56 |
| PATCH | `/api/v1/surveys/:id` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:60 |
| POST | `/api/v1/surveys/:id/cancel` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:99 |
| POST | `/api/v1/surveys/:id/decision` | surveys.read; surveys.review | apps/api/src/routes/surveys.ts:104 |
| PUT | `/api/v1/surveys/:id/gps` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:65 |
| POST | `/api/v1/surveys/:id/photos` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:70 |
| DELETE | `/api/v1/surveys/:id/photos/:fileId` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:79 |
| GET | `/api/v1/surveys/:id/photos/:fileId` | surveys.read | apps/api/src/routes/surveys.ts:85 |
| POST | `/api/v1/surveys/:id/submit` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:94 |
| GET | `/api/v1/surveys/vendors` | surveys.read; surveys.work | apps/api/src/routes/surveys.ts:46 |

### system

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/system/health` | public | apps/api/src/routes/system.ts:25 |

### tasks

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/tasks` | tasks.work | apps/api/src/routes/tasks.ts:38 |
| POST | `/api/v1/tasks` | tasks.work; tasks.assign | apps/api/src/routes/tasks.ts:69 |
| GET | `/api/v1/tasks/:id` | tasks.work | apps/api/src/routes/tasks.ts:74 |
| POST | `/api/v1/tasks/:id/action` | tasks.work | apps/api/src/routes/tasks.ts:78 |
| POST | `/api/v1/tasks/:id/assign` | tasks.work | apps/api/src/routes/tasks.ts:86 |
| POST | `/api/v1/tasks/:id/comments` | tasks.work | apps/api/src/routes/tasks.ts:98 |
| POST | `/api/v1/tasks/:id/due` | tasks.work | apps/api/src/routes/tasks.ts:92 |
| POST | `/api/v1/tasks/:id/escalate` | tasks.work | apps/api/src/routes/tasks.ts:104 |
| POST | `/api/v1/tasks/:id/evidence` | tasks.work | apps/api/src/routes/tasks.ts:113 |
| GET | `/api/v1/tasks/:id/files/:fileId` | tasks.work | apps/api/src/routes/tasks.ts:124 |

### training

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/training/people` | training.read; training.record | apps/api/src/routes/training.ts:213 |
| GET | `/api/v1/training/records` | training.read | apps/api/src/routes/training.ts:127 |
| POST | `/api/v1/training/records` | training.read; training.record | apps/api/src/routes/training.ts:136 |
| GET | `/api/v1/training/records/:id` | training.read | apps/api/src/routes/training.ts:170 |
| POST | `/api/v1/training/records/:id/files` | training.read; training.record | apps/api/src/routes/training.ts:187 |
| GET | `/api/v1/training/records/:id/files/:fileId` | training.read | apps/api/src/routes/training.ts:204 |
| POST | `/api/v1/training/records/:id/outcome` | training.read; training.record | apps/api/src/routes/training.ts:174 |
| GET | `/api/v1/training/topics` | training.read | apps/api/src/routes/training.ts:92 |
| POST | `/api/v1/training/topics` | training.read; training.manage | apps/api/src/routes/training.ts:101 |
| PATCH | `/api/v1/training/topics/:id` | training.read; training.manage | apps/api/src/routes/training.ts:110 |
| GET | `/api/v1/training/vendors` | training.read; training.record | apps/api/src/routes/training.ts:122 |

### vendor-activation

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/vendor-activation/:vendorId` | vendors.read | apps/api/src/routes/agreements.ts:90 |
| POST | `/api/v1/vendor-activation/:vendorId` | vendors.activate | apps/api/src/routes/agreements.ts:93 |
| GET | `/api/v1/vendor-activation/me` | vendor.profile | apps/api/src/routes/agreements.ts:87 |

### vendors

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/vendors/me` | vendor.profile | apps/api/src/routes/vendors.ts:90 |
| POST | `/api/v1/vendors/register` | public | apps/api/src/routes/vendors.ts:62 |

### vendors/me

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/vendors/me/audit` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:345 |
| GET | `/api/v1/vendors/me/bank` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:299 |
| PUT | `/api/v1/vendors/me/bank` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:304 |
| GET | `/api/v1/vendors/me/documents` | vendor.profile | apps/api/src/routes/vendors.ts:108 |
| POST | `/api/v1/vendors/me/documents` | vendor.profile | apps/api/src/routes/vendors.ts:114 |
| GET | `/api/v1/vendors/me/external-bookings` | vendor team: owner, manager, accounts | apps/api/src/routes/external-bookings.ts:21 |
| POST | `/api/v1/vendors/me/external-bookings` | vendor team: owner, manager | apps/api/src/routes/external-bookings.ts:39 |
| GET | `/api/v1/vendors/me/external-bookings/:id` | vendor team: owner, manager, accounts | apps/api/src/routes/external-bookings.ts:44 |
| PATCH | `/api/v1/vendors/me/external-bookings/:id` | vendor team: owner, manager | apps/api/src/routes/external-bookings.ts:49 |
| POST | `/api/v1/vendors/me/external-bookings/:id/cancel` | vendor team: owner, manager | apps/api/src/routes/external-bookings.ts:54 |
| GET | `/api/v1/vendors/me/inventory` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:50 |
| POST | `/api/v1/vendors/me/inventory` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:65 |
| GET | `/api/v1/vendors/me/inventory/:id` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:200 |
| PATCH | `/api/v1/vendors/me/inventory/:id` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:216 |
| GET | `/api/v1/vendors/me/inventory/:id/availability` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:321 |
| POST | `/api/v1/vendors/me/inventory/:id/availability` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:329 |
| PATCH | `/api/v1/vendors/me/inventory/:id/availability-mode` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:343 |
| DELETE | `/api/v1/vendors/me/inventory/:id/availability/:blockId` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:336 |
| GET | `/api/v1/vendors/me/inventory/:id/gps` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:188 |
| PUT | `/api/v1/vendors/me/inventory/:id/gps` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:194 |
| GET | `/api/v1/vendors/me/inventory/:id/history` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:205 |
| GET | `/api/v1/vendors/me/inventory/:id/permit` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:173 |
| PUT | `/api/v1/vendors/me/inventory/:id/permit` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:179 |
| POST | `/api/v1/vendors/me/inventory/:id/photos` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:269 |
| DELETE | `/api/v1/vendors/me/inventory/:id/photos/:fileId` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:308 |
| PATCH | `/api/v1/vendors/me/inventory/:id/photos/:fileId` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:293 |
| POST | `/api/v1/vendors/me/inventory/:id/reverification-request` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:147 |
| POST | `/api/v1/vendors/me/inventory/:id/submit` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:370 |
| POST | `/api/v1/vendors/me/inventory/:id/withdraw` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:354 |
| POST | `/api/v1/vendors/me/inventory/import` | vendor team: owner, manager | apps/api/src/routes/vendor-inventory.ts:79 |
| GET | `/api/v1/vendors/me/inventory/reverification` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:141 |
| GET | `/api/v1/vendors/me/inventory/status-today` | vendor team: owner, manager, accounts | apps/api/src/routes/vendor-inventory.ts:153 |
| POST | `/api/v1/vendors/me/kyc/resubmit` | vendor.profile; vendor team: owner, manager | apps/api/src/routes/vendors.ts:324 |
| GET | `/api/v1/vendors/me/onboarding` | vendor.profile | apps/api/src/routes/vendors.ts:130 |
| PATCH | `/api/v1/vendors/me/onboarding/:step` | vendor.profile; vendor team: owner, manager | apps/api/src/routes/vendors.ts:136 |
| POST | `/api/v1/vendors/me/onboarding/submit` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:142 |
| GET | `/api/v1/vendors/me/payables` | vendor.profile; vendor team: owner, accounts | apps/api/src/routes/vendors.ts:340 |
| GET | `/api/v1/vendors/me/profile` | vendor.profile | apps/api/src/routes/vendors.ts:363 |
| PUT | `/api/v1/vendors/me/profile` | vendor.profile; vendor team: owner, manager | apps/api/src/routes/vendors.ts:368 |
| PUT | `/api/v1/vendors/me/profile/logo` | vendor.profile; vendor team: owner, manager | apps/api/src/routes/vendors.ts:382 |
| GET | `/api/v1/vendors/me/proofs/overdue` | vendor.profile; vendor team: owner, manager, field | apps/api/src/routes/vendors.ts:357 |
| GET | `/api/v1/vendors/me/service-work-orders` | serviceorders.read | apps/api/src/routes/service-work-orders.ts:386 |
| GET | `/api/v1/vendors/me/service-work-orders/:id` | serviceorders.read | apps/api/src/routes/service-work-orders.ts:393 |
| POST | `/api/v1/vendors/me/service-work-orders/:id/accept` | serviceorders.execute; vendor team: owner, manager | apps/api/src/routes/service-work-orders.ts:401 |
| POST | `/api/v1/vendors/me/service-work-orders/:id/complete` | serviceorders.execute; vendor team: owner, manager, field | apps/api/src/routes/service-work-orders.ts:431 |
| GET | `/api/v1/vendors/me/service-work-orders/:id/inspections` | serviceorders.read | apps/api/src/routes/service-work-orders.ts:441 |
| POST | `/api/v1/vendors/me/service-work-orders/:id/inspections` | serviceorders.execute; vendor team: owner, manager, field | apps/api/src/routes/service-work-orders.ts:447 |
| POST | `/api/v1/vendors/me/service-work-orders/:id/reject` | serviceorders.execute; vendor team: owner, manager | apps/api/src/routes/service-work-orders.ts:406 |
| POST | `/api/v1/vendors/me/service-work-orders/:id/start` | serviceorders.execute; vendor team: owner, manager, field | apps/api/src/routes/service-work-orders.ts:416 |
| GET | `/api/v1/vendors/me/team` | vendor.profile; vendor team: owner, manager | apps/api/src/routes/vendors.ts:154 |
| DELETE | `/api/v1/vendors/me/team/:userId` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:285 |
| PATCH | `/api/v1/vendors/me/team/:userId` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:267 |
| POST | `/api/v1/vendors/me/team/:userId/invite` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:254 |
| POST | `/api/v1/vendors/me/team/invite` | vendor.profile; vendor team: owner | apps/api/src/routes/vendors.ts:185 |
| GET | `/api/v1/vendors/me/work-orders` | workorders.read | apps/api/src/routes/deals.ts:237 |
| PATCH | `/api/v1/vendors/me/work-orders/:id/assign` | workorders.execute; vendor team: owner, manager | apps/api/src/routes/deals.ts:248 |

### wallet

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/wallet/:userId` | wallet.read | apps/api/src/routes/referrals.ts:167 |
| POST | `/api/v1/wallet/adjust` | wallet.adjust | apps/api/src/routes/referrals.ts:136 |
| GET | `/api/v1/wallet/me` | wallet.read | apps/api/src/routes/referrals.ts:100 |

### work-orders

| Method | Path | Guard | Source |
|---|---|---|---|
| GET | `/api/v1/work-orders/:id` | signed in | apps/api/src/routes/deals.ts:203 |
| POST | `/api/v1/work-orders/:id/acknowledge` | availability.respond | apps/api/src/routes/deals.ts:219 |
| GET | `/api/v1/work-orders/:id/execution` | workorders.execute | apps/api/src/routes/execution.ts:43 |
| POST | `/api/v1/work-orders/:id/proofs` | workorders.execute; vendor team: owner, manager, field | apps/api/src/routes/execution.ts:65 |
| POST | `/api/v1/work-orders/:id/status` | workorders.execute; vendor team: owner, manager, field | apps/api/src/routes/execution.ts:38 |
