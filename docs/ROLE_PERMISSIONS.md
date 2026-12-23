# Roles and permissions

Written from `packages/shared/src/roles.ts` (the one source of truth) by `role-matrix.test.ts`. Don't edit by hand.

The API checks every request on the server. Another person's record answers **404**, a role without the permission **403**. Hiding a button is never the protection.

## Roles

| Role | Key | Cities | Work |
| --- | --- | --- | --- |
| Founder | `founder` | All | Owner's view: command centre, every city, audit log. Approves staff changes, sensitive settings and city opening. No daily operations |
| Director | `director` | All | Management view of every city. Approves staff changes and city opening. No audit log, settings or system pages |
| Central Admin | `admin` | All | Runs the marketplace: KYC, listings, quotes, bookings, work orders, settings, staff |
| City Manager | `city_manager` | Own cities (at least one) | Runs one or more cities: that city's command centre, inquiries, campaigns, issues |
| Field Executive | `field_executive` | Own cities (at least one) | Own field work in their city |
| Finance / Audit | `finance` | All, or limited to some | Records and verifies money (never their own entry), invoices, payouts, reconciliation |
| Asset & KYC Verifier | `verifier` | All, or limited to some | Vendor KYC, listing and ownership verification |
| Operations | `ops` | All, or limited to some | Campaign operations: work orders, proof, All Clear, monitoring, issues |
| Auditor (Read-only) | `auditor` | All, or limited to some | Reads records, reports and the audit log. Changes nothing |
| Growth Partner | `growth_partner` | Own records only | Own inquiries and commission |
| Client / Agency | `client` | Own records only | Own inquiries, quotes, bookings, payments and proof |
| Vendor / Media Owner | `vendor` | Own records only | Own media, bookings, work orders, proof and payables |

## Rules on top of the table

- **City limit.** A person limited to cities gets only those cities' records in every list, count, report, file and search. Any other ID answers 404 and is written to the audit log (`access.city_denied`). A new API route is closed for them until its city filter is written (`middleware/city-guard.ts`).
- **A deal or campaign with sites in two cities** is open to a limited person only if both cities are theirs.
- **Second person.** A role change to or from Asset & KYC Verifier, Operations, Auditor (Read-only), Founder, Director, City Manager waits for another approver; nobody approves their own request or a change to their own account.
- **First Founder.** An Admin can create the very first Founder account. After that a person becomes Founder only through a role change that a Founder approves.
- **Maker and checker.** Whoever records a payment, proposes a rate or changes a sensitive setting can't approve it.
- **Password again.** Payment verification, bank details, role and city changes, overrides and backups ask for the password once more (10 minutes).
- **Two-factor sign-in** can be made compulsory (`REQUIRE_2FA_PRIVILEGED=true`) for Central Admin, Finance / Audit, Asset & KYC Verifier, Operations, Auditor (Read-only), Founder, Director, City Manager.

## Permissions

`all` = every record (inside the person's cities), `assigned` = records given to them, `own` = their own records, `–` = no access.

| Permission | Founder | Director | Admin | City Mgr | Field Exec | Finance | Verifier | Ops | Auditor | Partner | Client | Vendor |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `agreements.accept` | – | – | – | – | – | – | – | – | – | – | – | own |
| `agreements.manage` | – | – | all | – | – | – | – | – | – | – | – | – |
| `agreements.read` | all | all | all | all | – | – | all | all | all | – | – | own |
| `allclear.decide` | – | – | all | – | – | – | – | all | – | – | – | – |
| `allclear.read` | all | all | all | all | – | – | all | all | all | – | – | assigned |
| `allclear.submit` | – | – | all | – | – | – | – | all | – | – | – | assigned |
| `approvals.read` | all | all | all | all | – | all | all | all | – | – | – | – |
| `audit.read` | all | – | all | – | – | all | – | – | all | – | – | – |
| `availability.block` | – | – | all | – | – | – | – | all | – | – | – | own |
| `availability.respond` | – | – | – | – | – | – | – | – | – | – | – | own |
| `campaigns.monitor` | all | all | all | all | – | – | – | all | – | – | – | – |
| `campaigns.verification.read` | all | all | all | all | – | – | all | all | all | – | own | – |
| `campaigns.verify` | – | – | all | – | – | – | – | – | – | – | – | – |
| `catalogue.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `catalogue.read` | all | all | all | all | – | all | all | all | all | – | – | all |
| `cities.approve` | all | all | all | – | – | – | – | – | – | – | – | – |
| `cities.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `cities.mine` | all | all | all | all | all | all | all | all | all | – | – | – |
| `cities.read` | all | all | all | all | – | – | all | all | all | – | – | – |
| `client.profile` | – | – | – | – | – | – | – | – | – | – | own | – |
| `creatives.decide` | – | – | all | – | – | – | – | – | – | – | own | – |
| `creatives.read` | all | all | all | all | – | – | – | all | all | – | own | – |
| `crm.assign` | – | – | all | all | – | – | – | – | – | – | – | – |
| `crm.read` | all | all | all | all | own | – | – | – | all | – | – | – |
| `crm.report` | all | all | all | all | – | – | – | – | all | – | – | – |
| `crm.work` | – | – | all | all | own | – | – | – | – | – | – | – |
| `dailyreports.read` | all | all | all | all | – | – | – | – | all | – | – | – |
| `deals.read` | all | all | all | all | – | – | – | all | – | – | – | – |
| `employees.manage` | – | – | all | – | – | – | – | – | – | – | – | – |
| `employees.read` | all | all | all | all | – | – | – | – | all | – | – | – |
| `finance.manage` | – | – | – | – | – | all | – | – | – | – | – | – |
| `finance.record` | – | – | all | – | – | all | – | – | – | – | – | – |
| `finance.status.read` | all | all | all | – | – | all | – | – | all | – | – | – |
| `finance.verify` | – | – | – | – | – | all | – | – | – | – | – | – |
| `holds.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `inventory.decide` | – | – | all | – | – | – | all | – | – | – | – | – |
| `inventory.manage` | – | – | all | – | – | – | – | – | – | – | – | own |
| `inventory.read` | all | all | all | all | – | – | all | – | – | – | – | – |
| `issues.manage` | – | – | all | all | – | – | – | all | – | – | – | – |
| `issues.read` | all | all | all | all | – | – | – | all | – | – | – | – |
| `jobs.manage` | – | – | all | – | – | – | – | – | – | – | – | – |
| `jobs.read` | all | – | all | – | – | – | – | – | all | – | – | – |
| `leads.assign` | – | – | all | all | – | – | – | all | – | – | – | – |
| `leads.create` | – | – | all | – | – | – | – | – | – | own | own | – |
| `leads.read` | all | all | all | all | – | – | – | all | – | own | own | – |
| `management.view` | all | all | all | all | – | – | – | – | – | – | – | – |
| `monitoring.decide` | – | – | all | – | – | – | – | all | – | – | – | – |
| `monitoring.read` | all | all | all | all | – | – | all | all | all | – | – | – |
| `notifications.manage` | – | – | all | – | – | – | – | – | – | – | – | – |
| `notifications.read` | all | – | all | – | – | – | – | all | – | – | – | – |
| `overrides.create` | – | – | all | – | – | – | – | – | – | – | – | – |
| `ownership.declare` | – | – | – | – | – | – | – | – | – | – | – | own |
| `ownership.read` | all | all | all | all | – | – | all | all | all | – | – | own |
| `ownership.verify` | – | – | all | – | – | – | all | – | – | – | – | – |
| `partner.earnings.read` | all | – | all | – | – | all | – | – | all | own | – | – |
| `partners.apply` | – | – | – | – | – | – | – | – | – | – | – | own |
| `partners.approve` | – | – | all | – | – | – | – | – | – | – | – | – |
| `partners.read` | all | all | all | all | – | – | all | all | all | – | – | own |
| `partners.review` | – | – | all | – | – | – | all | all | – | – | – | – |
| `payables.read` | – | – | – | – | – | all | – | – | all | – | – | own |
| `payments.read.own` | – | – | – | – | – | – | – | – | – | – | own | – |
| `proofreports.accept` | – | – | – | – | – | – | – | – | – | – | own | – |
| `proofreports.generate` | – | – | all | – | – | – | – | all | – | – | – | – |
| `proofreports.read` | all | all | all | all | – | – | – | all | all | – | own | – |
| `proofs.decide` | – | – | all | – | – | – | – | all | – | – | – | – |
| `proofs.read` | all | all | all | all | – | – | – | all | – | – | – | – |
| `quotes.decide` | – | – | – | – | – | – | – | – | – | – | own | – |
| `quotes.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `rates.approve` | – | – | all | – | – | – | – | – | – | – | – | – |
| `rates.negotiate` | – | – | all | – | – | – | – | all | – | – | – | – |
| `rates.propose` | – | – | – | – | – | – | – | – | – | – | – | own |
| `rates.read` | all | all | all | – | – | all | – | all | all | – | – | own |
| `referral.read` | – | – | all | – | – | – | – | – | – | own | own | own |
| `reports.admin` | all | all | all | all | – | all | – | – | all | – | – | – |
| `reports.client_campaign` | all | all | all | – | – | all | – | – | all | – | own | – |
| `reports.finance` | all | all | all | – | – | all | – | – | all | – | – | – |
| `reports.vendor_performance` | all | all | all | all | – | all | – | – | all | – | – | own |
| `serviceorders.execute` | – | – | – | – | – | – | – | – | – | – | – | assigned |
| `serviceorders.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `serviceorders.read` | all | all | all | all | – | – | – | all | all | – | – | assigned |
| `settings.approve` | all | – | all | – | – | – | – | – | – | – | – | – |
| `settings.manage` | – | – | all | – | – | – | – | – | – | – | – | – |
| `settings.read` | all | – | all | – | – | – | – | – | all | – | – | – |
| `shortlist.manage` | – | – | – | – | – | – | – | – | – | – | own | – |
| `support.manage` | – | – | all | all | – | – | – | all | – | – | – | – |
| `support.raise` | own | own | own | own | own | own | own | own | own | – | own | own |
| `support.read` | all | all | all | all | – | – | – | all | all | – | – | – |
| `surveys.read` | all | all | all | all | own | – | all | all | all | – | – | – |
| `surveys.review` | – | – | all | all | – | – | all | – | – | – | – | – |
| `surveys.work` | – | – | all | all | own | – | – | all | – | – | – | – |
| `system.backup` | all | – | all | – | – | – | – | – | – | – | – | – |
| `system.deployments.read` | all | – | all | – | – | – | – | – | all | – | – | – |
| `tasks.assign` | all | all | all | all | – | – | – | all | – | – | – | – |
| `tasks.read` | all | all | all | all | – | – | – | – | all | – | – | – |
| `tasks.work` | own | own | own | own | own | own | own | own | own | – | – | – |
| `training.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `training.read` | all | all | all | all | own | – | – | all | all | – | – | own |
| `training.record` | – | – | all | all | own | – | – | all | – | – | – | – |
| `users.approve` | all | all | all | – | – | – | – | – | – | – | – | – |
| `users.cities.assign` | all | – | all | – | – | – | – | – | – | – | – | – |
| `users.manage` | – | – | all | – | – | – | – | – | – | – | – | – |
| `users.password.reset` | – | – | all | – | – | – | – | – | – | – | – | – |
| `users.read` | all | all | all | – | – | – | – | – | – | – | – | – |
| `users.role.assign` | – | – | all | – | – | – | – | – | – | – | – | – |
| `vendor.bank.read` | – | – | – | – | – | all | – | – | all | – | – | own |
| `vendor.onboarding` | – | – | – | – | – | – | – | – | – | – | – | own |
| `vendor.profile` | – | – | – | – | – | – | – | – | – | – | – | own |
| `vendor.review` | – | – | all | – | – | – | all | – | – | – | – | – |
| `vendors.activate` | – | – | all | – | – | – | – | – | – | – | – | – |
| `vendors.kyc.decide` | – | – | all | – | – | – | all | – | – | – | – | – |
| `vendors.read` | all | all | all | all | – | – | all | – | – | – | – | – |
| `wallet.adjust` | – | – | all | – | – | – | – | – | – | – | – | – |
| `wallet.read` | all | – | all | – | – | all | – | – | all | own | own | own |
| `workorders.execute` | – | – | all | – | – | – | – | – | – | – | – | assigned |
| `workorders.manage` | – | – | all | – | – | – | – | all | – | – | – | – |
| `workorders.read` | all | all | all | all | – | – | – | all | – | – | own | assigned |
