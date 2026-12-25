# Founder / Director / Admin authority matrix

Generated 2026-12-25 by `apps/api/scripts/gen-docs.ts` from `packages/shared/src/roles.ts`. **Do not edit by hand** — change the code and run `npm run docs:gen -w @oohrena/api`.

What the management roles may see and decide, as the server enforces it (Mandate Part 3). Rows marked **decides** are actions that change a record's state (approve, decide, verify, manage, assign, override, …). Full matrix for every role: [RBAC_MATRIX.md](RBAC_MATRIX.md).

Rules on top of the matrix (enforced in code, tested): nobody decides their own record (listing, ownership, survey, KYC they uploaded, proof, All Clear, monitoring report, task, payment); second-person approval for media rates, agreement text, city gating, staff role changes / suspension / reinstatement, payments, wallet adjustments over the limit; every override needs a reason and is audited; a City Manager acts only inside their cities.

| Permission | Kind | founder | director | admin | city_manager |
|---|---|---|---|---|---|
| `agreements.manage` | decides |  |  | all |  |
| `agreements.read` | reads | all | all | all | all |
| `allclear.decide` | decides |  |  | all |  |
| `allclear.read` | reads | all | all | all | all |
| `allclear.submit` | reads |  |  | all |  |
| `approvals.read` | reads | all | all | all | all |
| `audit.read` | reads | all |  | all |  |
| `availability.block` | reads |  |  | all |  |
| `campaigns.monitor` | reads | all | all | all | all |
| `campaigns.verification.read` | reads | all | all | all | all |
| `campaigns.verify` | decides |  |  | all |  |
| `catalogue.manage` | decides |  |  | all |  |
| `catalogue.read` | reads | all | all | all | all |
| `cities.approve` | decides | all | all | all |  |
| `cities.manage` | decides |  |  | all |  |
| `cities.mine` | reads | all | all | all | all |
| `cities.read` | reads | all | all | all | all |
| `creatives.decide` | decides |  |  | all |  |
| `creatives.read` | reads | all | all | all | all |
| `crm.assign` | decides |  |  | all | all |
| `crm.read` | reads | all | all | all | all |
| `crm.report` | reads | all | all | all | all |
| `crm.work` | reads |  |  | all | all |
| `dailyreports.read` | reads | all | all | all | all |
| `deals.read` | reads | all | all | all | all |
| `employees.manage` | decides |  |  | all |  |
| `employees.read` | reads | all | all | all | all |
| `finance.record` | reads |  |  | all |  |
| `finance.status.read` | reads | all | all | all |  |
| `holds.manage` | decides |  |  | all |  |
| `inventory.decide` | decides |  |  | all |  |
| `inventory.manage` | decides |  |  | all |  |
| `inventory.read` | reads | all | all | all | all |
| `issues.manage` | decides |  |  | all | all |
| `issues.read` | decides | all | all | all | all |
| `jobs.manage` | decides |  |  | all |  |
| `jobs.read` | reads | all |  | all |  |
| `leads.assign` | decides |  |  | all | all |
| `leads.create` | reads |  |  | all |  |
| `leads.read` | reads | all | all | all | all |
| `management.view` | decides | all | all | all | all |
| `monitoring.decide` | decides |  |  | all |  |
| `monitoring.read` | reads | all | all | all | all |
| `notifications.manage` | decides |  |  | all |  |
| `notifications.read` | reads | all |  | all |  |
| `overrides.create` | decides |  |  | all |  |
| `ownership.read` | reads | all | all | all | all |
| `ownership.verify` | decides |  |  | all |  |
| `partner.earnings.read` | reads | all |  | all |  |
| `partners.approve` | decides |  |  | all |  |
| `partners.read` | reads | all | all | all | all |
| `partners.review` | reads |  |  | all |  |
| `proofreports.generate` | reads |  |  | all |  |
| `proofreports.read` | reads | all | all | all | all |
| `proofs.decide` | decides |  |  | all |  |
| `proofs.read` | reads | all | all | all | all |
| `quotes.manage` | decides |  |  | all |  |
| `rates.approve` | decides |  |  | all |  |
| `rates.negotiate` | decides |  |  | all |  |
| `rates.read` | reads | all | all | all |  |
| `referral.read` | reads |  |  | all |  |
| `reports.admin` | reads | all | all | all | all |
| `reports.client_campaign` | reads | all | all | all |  |
| `reports.finance` | reads | all | all | all |  |
| `reports.vendor_performance` | reads | all | all | all | all |
| `serviceorders.manage` | decides |  |  | all |  |
| `serviceorders.read` | reads | all | all | all | all |
| `settings.approve` | decides | all |  | all |  |
| `settings.manage` | decides |  |  | all |  |
| `settings.read` | reads | all |  | all |  |
| `support.manage` | decides |  |  | all | all |
| `support.raise` | reads | own | own | own | own |
| `support.read` | reads | all | all | all | all |
| `surveys.read` | reads | all | all | all | all |
| `surveys.review` | reads |  |  | all | all |
| `surveys.work` | reads |  |  | all | all |
| `system.backup` | reads | all |  | all |  |
| `system.deployments.read` | reads | all |  | all |  |
| `tasks.assign` | decides | all | all | all | all |
| `tasks.read` | reads | all | all | all | all |
| `tasks.work` | reads | own | own | own | own |
| `training.manage` | decides |  |  | all |  |
| `training.read` | reads | all | all | all | all |
| `training.record` | reads |  |  | all | all |
| `users.approve` | decides | all | all | all |  |
| `users.cities.assign` | decides | all |  | all |  |
| `users.manage` | decides |  |  | all |  |
| `users.password.reset` | reads |  |  | all |  |
| `users.read` | reads | all | all | all |  |
| `users.role.assign` | decides |  |  | all |  |
| `vendor.review` | reads |  |  | all |  |
| `vendors.activate` | decides |  |  | all |  |
| `vendors.kyc.decide` | decides |  |  | all |  |
| `vendors.read` | reads | all | all | all | all |
| `wallet.adjust` | reads |  |  | all |  |
| `wallet.read` | reads | all |  | all |  |
| `workorders.execute` | reads |  |  | all |  |
| `workorders.manage` | decides |  |  | all |  |
| `workorders.read` | reads | all | all | all | all |
