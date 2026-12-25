# RBAC permission matrix

Generated 2026-12-25 by `apps/api/scripts/gen-docs.ts` from `packages/shared/src/roles.ts` (the single source the API enforces). **Do not edit by hand** — change the code and run `npm run docs:gen -w @oohrena/api`.

Every API route checks one of these permissions on the server (`requirePermission`), then checks the record itself (someone else's record answers 404). City-limited people (City Manager, Field Executive, and any staff given cities) also pass the deny-by-default city guard (`middleware/city-guard.ts`). The web app uses the same matrix only to decide what to show.

**Scope:** `all` = every record (within the person's cities when they are city-limited) · `own` = records the person or their organisation owns · `asgn` = records assigned to them · blank = refused (403).

## Roles

| Role | Name | Kind |
|---|---|---|
| `client` | Client / Agency | External |
| `vendor` | Vendor / Media Owner | External |
| `admin` | Central Admin | Central management |
| `growth_partner` | Growth Partner | External |
| `finance` | Finance / Audit | Staff |
| `verifier` | Asset & KYC Verifier | Staff |
| `ops` | Operations | Staff |
| `auditor` | Auditor (Read-only) | Staff |
| `founder` | Founder | Central management |
| `director` | Director | Central management |
| `city_manager` | City Manager | Staff, always city-limited |
| `field_executive` | Field Executive | Staff, always city-limited |

Vendor team roles inside one vendor account: `owner` (Owner / Director), `manager` (Operations / Sales Manager), `field` (Field Executive / Installer), `accounts` (Accounts / Finance).

## Matrix (116 permissions × 12 roles)

### agreements

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `agreements.accept` |  | own |  |  |  |  |  |  |  |  |  |  |
| `agreements.manage` |  |  | all |  |  |  |  |  |  |  |  |  |
| `agreements.read` |  | own | all |  |  | all | all | all | all | all | all |  |

### allclear

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `allclear.decide` |  |  | all |  |  |  | all |  |  |  |  |  |
| `allclear.read` |  | asgn | all |  |  | all | all | all | all | all | all |  |
| `allclear.submit` |  | asgn | all |  |  |  | all |  |  |  |  |  |

### approvals

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `approvals.read` |  |  | all |  | all | all | all |  | all | all | all |  |

### audit

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `audit.read` |  |  | all |  | all |  |  | all | all |  |  |  |

### availability

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `availability.block` |  | own | all |  |  |  | all |  |  |  |  |  |
| `availability.respond` |  | own |  |  |  |  |  |  |  |  |  |  |

### campaigns

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `campaigns.monitor` |  |  | all |  |  |  | all |  | all | all | all |  |
| `campaigns.verification.read` | own |  | all |  |  | all | all | all | all | all | all |  |
| `campaigns.verify` |  |  | all |  |  |  |  |  |  |  |  |  |

### catalogue

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `catalogue.manage` |  |  | all |  |  |  | all |  |  |  |  |  |
| `catalogue.read` |  | all | all |  | all | all | all | all | all | all | all |  |

### cities

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `cities.approve` |  |  | all |  |  |  |  |  | all | all |  |  |
| `cities.manage` |  |  | all |  |  |  | all |  |  |  |  |  |
| `cities.mine` |  |  | all |  | all | all | all | all | all | all | all | all |
| `cities.read` |  |  | all |  |  | all | all | all | all | all | all |  |

### client

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `client.profile` | own |  |  |  |  |  |  |  |  |  |  |  |

### creatives

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `creatives.decide` | own |  | all |  |  |  |  |  |  |  |  |  |
| `creatives.read` | own |  | all |  |  |  | all | all | all | all | all |  |

### crm

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `crm.assign` |  |  | all |  |  |  |  |  |  |  | all |  |
| `crm.read` |  |  | all |  |  |  |  | all | all | all | all | own |
| `crm.report` |  |  | all |  |  |  |  | all | all | all | all |  |
| `crm.work` |  |  | all |  |  |  |  |  |  |  | all | own |

### dailyreports

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `dailyreports.read` |  |  | all |  |  |  |  | all | all | all | all |  |

### deals

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `deals.read` |  |  | all |  |  |  | all |  | all | all | all |  |

### employees

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `employees.manage` |  |  | all |  |  |  |  |  |  |  |  |  |
| `employees.read` |  |  | all |  |  |  |  | all | all | all | all |  |

### finance

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `finance.manage` |  |  |  |  | all |  |  |  |  |  |  |  |
| `finance.record` |  |  | all |  | all |  |  |  |  |  |  |  |
| `finance.status.read` |  |  | all |  | all |  |  | all | all | all |  |  |
| `finance.verify` |  |  |  |  | all |  |  |  |  |  |  |  |

### holds

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `holds.manage` |  |  | all |  |  |  | all |  |  |  |  |  |

### inventory

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `inventory.decide` |  |  | all |  |  | all |  |  |  |  |  |  |
| `inventory.manage` |  | own | all |  |  |  |  |  |  |  |  |  |
| `inventory.read` |  |  | all |  |  | all |  |  | all | all | all |  |

### issues

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `issues.manage` |  |  | all |  |  |  | all |  |  |  | all |  |
| `issues.read` |  |  | all |  |  |  | all |  | all | all | all |  |

### jobs

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `jobs.manage` |  |  | all |  |  |  |  |  |  |  |  |  |
| `jobs.read` |  |  | all |  |  |  |  | all | all |  |  |  |

### leads

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `leads.assign` |  |  | all |  |  |  | all |  |  |  | all |  |
| `leads.create` | own |  | all | own |  |  |  |  |  |  |  |  |
| `leads.read` | own |  | all | own |  |  | all |  | all | all | all |  |

### management

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `management.view` |  |  | all |  |  |  |  |  | all | all | all |  |

### monitoring

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `monitoring.decide` |  |  | all |  |  |  | all |  |  |  |  |  |
| `monitoring.read` |  |  | all |  |  | all | all | all | all | all | all |  |

### notifications

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `notifications.manage` |  |  | all |  |  |  |  |  |  |  |  |  |
| `notifications.read` |  |  | all |  |  |  | all |  | all |  |  |  |

### overrides

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `overrides.create` |  |  | all |  |  |  |  |  |  |  |  |  |

### ownership

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `ownership.declare` |  | own |  |  |  |  |  |  |  |  |  |  |
| `ownership.read` |  | own | all |  |  | all | all | all | all | all | all |  |
| `ownership.verify` |  |  | all |  |  | all |  |  |  |  |  |  |

### partner

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `partner.earnings.read` |  |  | all | own | all |  |  | all | all |  |  |  |

### partners

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `partners.apply` |  | own |  |  |  |  |  |  |  |  |  |  |
| `partners.approve` |  |  | all |  |  |  |  |  |  |  |  |  |
| `partners.read` |  | own | all |  |  | all | all | all | all | all | all |  |
| `partners.review` |  |  | all |  |  | all | all |  |  |  |  |  |

### payables

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `payables.read` |  | own |  |  | all |  |  | all |  |  |  |  |

### payments

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `payments.read.own` | own |  |  |  |  |  |  |  |  |  |  |  |

### proofreports

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `proofreports.accept` | own |  |  |  |  |  |  |  |  |  |  |  |
| `proofreports.generate` |  |  | all |  |  |  | all |  |  |  |  |  |
| `proofreports.read` | own |  | all |  |  |  | all | all | all | all | all |  |

### proofs

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `proofs.decide` |  |  | all |  |  |  | all |  |  |  |  |  |
| `proofs.read` |  |  | all |  |  |  | all |  | all | all | all |  |

### quotes

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `quotes.decide` | own |  |  |  |  |  |  |  |  |  |  |  |
| `quotes.manage` |  |  | all |  |  |  | all |  |  |  |  |  |

### rates

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `rates.approve` |  |  | all |  |  |  |  |  |  |  |  |  |
| `rates.negotiate` |  |  | all |  |  |  | all |  |  |  |  |  |
| `rates.propose` |  | own |  |  |  |  |  |  |  |  |  |  |
| `rates.read` |  | own | all |  | all |  | all | all | all | all |  |  |

### referral

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `referral.read` | own | own | all | own |  |  |  |  |  |  |  |  |

### reports

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `reports.admin` |  |  | all |  | all |  |  | all | all | all | all |  |
| `reports.client_campaign` | own |  | all |  | all |  |  | all | all | all |  |  |
| `reports.finance` |  |  | all |  | all |  |  | all | all | all |  |  |
| `reports.vendor_performance` |  | own | all |  | all |  |  | all | all | all | all |  |

### serviceorders

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `serviceorders.execute` |  | asgn |  |  |  |  |  |  |  |  |  |  |
| `serviceorders.manage` |  |  | all |  |  |  | all |  |  |  |  |  |
| `serviceorders.read` |  | asgn | all |  |  |  | all | all | all | all | all |  |

### settings

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `settings.approve` |  |  | all |  |  |  |  |  | all |  |  |  |
| `settings.manage` |  |  | all |  |  |  |  |  |  |  |  |  |
| `settings.read` |  |  | all |  |  |  |  | all | all |  |  |  |

### shortlist

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `shortlist.manage` | own |  |  |  |  |  |  |  |  |  |  |  |

### support

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `support.manage` |  |  | all |  |  |  | all |  |  |  | all |  |
| `support.raise` | own | own | own |  | own | own | own | own | own | own | own | own |
| `support.read` |  |  | all |  |  |  | all | all | all | all | all |  |

### surveys

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `surveys.read` |  |  | all |  |  | all | all | all | all | all | all | own |
| `surveys.review` |  |  | all |  |  | all |  |  |  |  | all |  |
| `surveys.work` |  |  | all |  |  |  | all |  |  |  | all | own |

### system

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `system.backup` |  |  | all |  |  |  |  |  | all |  |  |  |
| `system.deployments.read` |  |  | all |  |  |  |  | all | all |  |  |  |

### tasks

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `tasks.assign` |  |  | all |  |  |  | all |  | all | all | all |  |
| `tasks.read` |  |  | all |  |  |  |  | all | all | all | all |  |
| `tasks.work` |  |  | own |  | own | own | own | own | own | own | own | own |

### training

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `training.manage` |  |  | all |  |  |  | all |  |  |  |  |  |
| `training.read` |  | own | all |  |  |  | all | all | all | all | all | own |
| `training.record` |  |  | all |  |  |  | all |  |  |  | all | own |

### users

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `users.approve` |  |  | all |  |  |  |  |  | all | all |  |  |
| `users.cities.assign` |  |  | all |  |  |  |  |  | all |  |  |  |
| `users.manage` |  |  | all |  |  |  |  |  |  |  |  |  |
| `users.password.reset` |  |  | all |  |  |  |  |  |  |  |  |  |
| `users.read` |  |  | all |  |  |  |  |  | all | all |  |  |
| `users.role.assign` |  |  | all |  |  |  |  |  |  |  |  |  |

### vendor

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `vendor.bank.read` |  | own |  |  | all |  |  | all |  |  |  |  |
| `vendor.onboarding` |  | own |  |  |  |  |  |  |  |  |  |  |
| `vendor.profile` |  | own |  |  |  |  |  |  |  |  |  |  |
| `vendor.review` |  |  | all |  |  | all |  |  |  |  |  |  |

### vendors

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `vendors.activate` |  |  | all |  |  |  |  |  |  |  |  |  |
| `vendors.kyc.decide` |  |  | all |  |  | all |  |  |  |  |  |  |
| `vendors.read` |  |  | all |  |  | all |  |  | all | all | all |  |

### wallet

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `wallet.adjust` |  |  | all |  |  |  |  |  |  |  |  |  |
| `wallet.read` | own | own | all | own | all |  |  | all | all |  |  |  |

### workorders

| Permission | client | vendor | admin | growth_partner | finance | verifier | ops | auditor | founder | director | city_manager | field_executive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `workorders.execute` |  | asgn | all |  |  |  |  |  |  |  |  |  |
| `workorders.manage` |  |  | all |  |  |  | all |  |  |  |  |  |
| `workorders.read` | own | asgn | all |  |  |  | all |  | all | all | all |  |
