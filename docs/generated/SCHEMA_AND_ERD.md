# Database schema and ER diagram

Generated 2026-12-26 by `apps/api/scripts/gen-docs.ts` from the Mongoose models in `apps/api/src/models`. **Do not edit by hand** — change the code and run `npm run docs:gen -w @oohrena/api`.

One MongoDB database for every city (city is a field / link, never a separate database — acceptance 16). Records point at each other **by ID** (`vendorId`, `inventoryId`, …), never by embedding another module's document. IDs are server-generated (`nextId(PREFIX)`, see `docs/IDS_AND_STATUSES.md`) and never change.

82 collections.

## Index

| Collection | Model | Source |
|---|---|---|
| [`agreement_templates`](#agreement-templates) | AgreementTemplate | apps/api/src/models/agreement.ts |
| [`all_clears`](#all-clears) | AllClear | apps/api/src/models/all-clear.ts |
| [`appointments`](#appointments) | Appointment | apps/api/src/models/crm.ts |
| [`asset_ownership`](#asset-ownership) | AssetOwnership | apps/api/src/models/partner-network.ts |
| [`asset_permits`](#asset-permits) | AssetPermit | apps/api/src/models/asset-permit.ts |
| [`asset_reverify`](#asset-reverify) | AssetReverify | apps/api/src/models/asset-reverify.ts |
| [`asset_verifications`](#asset-verifications) | AssetVerification | apps/api/src/models/asset-verification.ts |
| [`audit_logs`](#audit-logs) | AuditLog | apps/api/src/models/audit-log.ts |
| [`availability`](#availability) | AvailabilityBlock | apps/api/src/models/availability.ts |
| [`availability_requests`](#availability-requests) | AvailabilityRequest | apps/api/src/models/availability.ts |
| [`bookings`](#bookings) | Booking | apps/api/src/models/booking-cities.ts |
| [`booking_history`](#booking-history) | BookingHistory | apps/api/src/models/booking-cities.ts |
| [`campaigns`](#campaigns) | Campaign | apps/api/src/models/execution.ts |
| [`campaign_stages`](#campaign-stages) | CampaignStageRecord | apps/api/src/models/campaign-stage.ts |
| [`city_rollouts`](#city-rollouts) | CityRollout | apps/api/src/models/booking-cities.ts |
| [`clients`](#clients) | Client | apps/api/src/models/booking-cities.ts |
| [`coin_ledger`](#coin-ledger) | CoinLedger | apps/api/src/models/referral.ts |
| [`consents`](#consents) | Consent | apps/api/src/models/booking-cities.ts |
| [`counters`](#counters) | Counter | apps/api/src/models/booking-cities.ts |
| [`creatives`](#creatives) | Creative | apps/api/src/models/service-work-order.ts |
| [`credit_notes`](#credit-notes) | CreditNote | apps/api/src/models/finance.ts |
| [`daily_reports`](#daily-reports) | DailyReport | apps/api/src/models/task.ts |
| [`departments`](#departments) | Department | apps/api/src/models/employee.ts |
| [`duplicate_flags`](#duplicate-flags) | DuplicateFlag | apps/api/src/models/booking-cities.ts |
| [`employees`](#employees) | Employee | apps/api/src/models/employee.ts |
| [`execution_updates`](#execution-updates) | ExecutionUpdate | apps/api/src/models/execution.ts |
| [`external_bookings`](#external-bookings) | ExternalBooking | apps/api/src/models/external-booking.ts |
| [`growth_partners`](#growth-partners) | GrowthPartner | apps/api/src/models/booking-cities.ts |
| [`idempotency_records`](#idempotency-records) | IdempotencyRecord | apps/api/src/models/idempotency.ts |
| [`inventory`](#inventory) | Inventory | apps/api/src/models/booking-cities.ts |
| [`inventory_history`](#inventory-history) | InventoryHistory | apps/api/src/models/booking-cities.ts |
| [`invoices`](#invoices) | Invoice | apps/api/src/models/finance.ts |
| [`issues`](#issues) | Issue | apps/api/src/models/execution.ts |
| [`job_locks`](#job-locks) | JobLock | apps/api/src/models/job-runner.ts |
| [`job_runs`](#job-runs) | JobRun | apps/api/src/models/job-runner.ts |
| [`leads`](#leads) | Lead | apps/api/src/models/lead.ts |
| [`lead_assignments`](#lead-assignments) | LeadAssignment | apps/api/src/models/booking-cities.ts |
| [`location_masters`](#location-masters) | LocationMaster | apps/api/src/models/booking-cities.ts |
| [`media_rates`](#media-rates) | MediaRate | apps/api/src/models/media-rate.ts |
| [`monitoring_inspections`](#monitoring-inspections) | MonitoringInspection | apps/api/src/models/monitoring.ts |
| [`notifications`](#notifications) | Notification | apps/api/src/models/notification.ts |
| [`notification_templates`](#notification-templates) | NotificationTemplate | apps/api/src/models/notification.ts |
| [`official_partner_applications`](#official-partner-applications) | OfficialPartnerApplication | apps/api/src/models/official-partner.ts |
| [`overrides`](#overrides) | Override | apps/api/src/models/booking-cities.ts |
| [`payments`](#payments) | Payment | apps/api/src/models/finance.ts |
| [`payment_history`](#payment-history) | PaymentHistory | apps/api/src/models/finance.ts |
| [`proofs`](#proofs) | Proof | apps/api/src/models/execution.ts |
| [`proof_reports`](#proof-reports) | ProofReport | apps/api/src/models/proof-report.ts |
| [`proof_schedule`](#proof-schedule) | ProofSchedule | apps/api/src/models/execution.ts |
| [`quotes`](#quotes) | Quote | apps/api/src/models/booking-cities.ts |
| [`rate_cards`](#rate-cards) | RateCard | apps/api/src/models/partner-network.ts |
| [`reconciliation_issues`](#reconciliation-issues) | ReconciliationIssue | apps/api/src/models/finance.ts |
| [`referrals`](#referrals) | Referral | apps/api/src/models/referral.ts |
| [`report_exports`](#report-exports) | ReportExport | apps/api/src/models/report-export.ts |
| [`sales_leads`](#sales-leads) | SalesLead | apps/api/src/models/crm.ts |
| [`service_catalogue`](#service-catalogue) | ServiceItem | apps/api/src/models/partner-network.ts |
| [`service_work_orders`](#service-work-orders) | ServiceWorkOrder | apps/api/src/models/service-work-order.ts |
| [`sessions`](#sessions) | Session | apps/api/src/models/booking-cities.ts |
| [`shortlists`](#shortlists) | Shortlist | apps/api/src/models/availability.ts |
| [`site_gps`](#site-gps) | SiteGps | apps/api/src/models/site-gps.ts |
| [`site_surveys`](#site-surveys) | SiteSurvey | apps/api/src/models/survey.ts |
| [`files`](#files) | StoredFile | apps/api/src/models/files.ts |
| [`support_tickets`](#support-tickets) | SupportTicket | apps/api/src/models/support.ts |
| [`system_events`](#system-events) | SystemEvent | apps/api/src/models/booking-cities.ts |
| [`system_settings`](#system-settings) | SystemSetting | apps/api/src/models/settings.ts |
| [`system_setting_history`](#system-setting-history) | SystemSettingHistory | apps/api/src/models/settings.ts |
| [`tasks`](#tasks) | Task | apps/api/src/models/task.ts |
| [`task_activity`](#task-activity) | TaskActivity | apps/api/src/models/task.ts |
| [`ticket_activity`](#ticket-activity) | TicketActivity | apps/api/src/models/support.ts |
| [`training_records`](#training-records) | TrainingRecord | apps/api/src/models/training.ts |
| [`training_topics`](#training-topics) | TrainingTopic | apps/api/src/models/training.ts |
| [`two_factor_challenges`](#two-factor-challenges) | TwoFactorChallenge | apps/api/src/models/booking-cities.ts |
| [`users`](#users) | User | apps/api/src/models/booking-cities.ts |
| [`vendors`](#vendors) | Vendor | apps/api/src/models/booking-cities.ts |
| [`vendor_activations`](#vendor-activations) | VendorActivation | apps/api/src/models/agreement.ts |
| [`vendor_agreements`](#vendor-agreements) | VendorAgreement | apps/api/src/models/agreement.ts |
| [`vendor_bank`](#vendor-bank) | VendorBank | apps/api/src/models/vendor-kyc.ts |
| [`vendor_documents`](#vendor-documents) | VendorDocument | apps/api/src/models/vendor-kyc.ts |
| [`vendor_payables`](#vendor-payables) | VendorPayable | apps/api/src/models/finance.ts |
| [`vendor_profiles`](#vendor-profiles) | VendorProfile | apps/api/src/models/vendor-profile.ts |
| [`vendor_users`](#vendor-users) | VendorUser | apps/api/src/models/booking-cities.ts |
| [`work_orders`](#work-orders) | WorkOrder | apps/api/src/models/booking-cities.ts |

## ER diagram

Each line is one ID field: the record on the right holds the ID of the record on the left (one to many). Rendered by GitHub as a Mermaid diagram.

```mermaid
erDiagram
  agreement_templates ||--o{ vendor_agreements : "templateId"
  bookings ||--o{ all_clears : "bookingId"
  bookings ||--o{ availability : "bookingId"
  bookings ||--o{ booking_history : "bookingId"
  bookings ||--o{ campaigns : "bookingId"
  bookings ||--o{ creatives : "bookingId"
  bookings ||--o{ credit_notes : "bookingId"
  bookings ||--o{ invoices : "bookingId"
  bookings ||--o{ issues : "bookingId"
  bookings ||--o{ monitoring_inspections : "bookingId"
  bookings ||--o{ payments : "bookingId"
  bookings ||--o{ proof_schedule : "bookingId"
  bookings ||--o{ proofs : "bookingId"
  bookings ||--o{ reconciliation_issues : "bookingId"
  bookings ||--o{ service_work_orders : "bookingId"
  bookings ||--o{ vendor_payables : "bookingId"
  bookings ||--o{ work_orders : "bookingId"
  campaigns ||--o{ all_clears : "campaignId"
  campaigns ||--o{ issues : "campaignId"
  campaigns ||--o{ monitoring_inspections : "campaignId"
  campaigns ||--o{ proof_reports : "campaignId"
  campaigns ||--o{ proof_schedule : "campaignId"
  campaigns ||--o{ proofs : "campaignId"
  campaigns ||--o{ work_orders : "campaignId"
  city_rollouts ||--o{ appointments : "cityId"
  city_rollouts ||--o{ bookings : "cityIds"
  city_rollouts ||--o{ campaigns : "cityIds"
  city_rollouts ||--o{ daily_reports : "cityIds"
  city_rollouts ||--o{ inventory : "cityId"
  city_rollouts ||--o{ leads : "cityIds"
  city_rollouts ||--o{ quotes : "cityIds"
  city_rollouts ||--o{ sales_leads : "cityId"
  city_rollouts ||--o{ service_work_orders : "cityIds"
  city_rollouts ||--o{ site_surveys : "cityId"
  city_rollouts ||--o{ support_tickets : "cityId"
  city_rollouts ||--o{ tasks : "cityId"
  city_rollouts ||--o{ training_records : "cityId"
  city_rollouts ||--o{ users : "cityIds"
  city_rollouts ||--o{ vendors : "cityId"
  city_rollouts ||--o{ work_orders : "cityIds"
  clients ||--o{ bookings : "clientId"
  clients ||--o{ campaigns : "clientId"
  clients ||--o{ credit_notes : "clientId"
  clients ||--o{ invoices : "clientId"
  clients ||--o{ leads : "clientId"
  clients ||--o{ payments : "clientId"
  clients ||--o{ proof_reports : "clientId"
  clients ||--o{ quotes : "clientId"
  clients ||--o{ shortlists : "clientId"
  departments ||--o{ employees : "departmentId"
  departments ||--o{ support_tickets : "departmentId"
  external_bookings ||--o{ availability : "externalBookingId"
  files ||--o{ all_clears : "submissions[].photos[].fileId"
  files ||--o{ asset_ownership : "documents[].fileId"
  files ||--o{ asset_permits : "fileId"
  files ||--o{ creatives : "fileId"
  files ||--o{ inventory : "photos[].fileId"
  files ||--o{ monitoring_inspections : "submissions[].photos[].fileId"
  files ||--o{ official_partner_applications : "documents[].fileId"
  files ||--o{ proofs : "fileId"
  files ||--o{ site_surveys : "photos[].fileId"
  files ||--o{ tasks : "evidence[].fileId"
  files ||--o{ ticket_activity : "files[].fileId"
  files ||--o{ training_records : "files[].fileId"
  files ||--o{ vendor_documents : "fileId"
  files ||--o{ work_orders : "creatives[].fileId"
  inventory ||--o{ all_clears : "inventoryId"
  inventory ||--o{ asset_verifications : "inventoryId"
  inventory ||--o{ availability : "inventoryId"
  inventory ||--o{ availability_requests : "inventoryId"
  inventory ||--o{ bookings : "items[].inventoryId"
  inventory ||--o{ bookings : "services[].inventoryId"
  inventory ||--o{ external_bookings : "inventoryId"
  inventory ||--o{ inventory_history : "inventoryId"
  inventory ||--o{ invoices : "lines[].inventoryId"
  inventory ||--o{ issues : "inventoryId"
  inventory ||--o{ leads : "inventoryIds"
  inventory ||--o{ monitoring_inspections : "inventoryId"
  inventory ||--o{ proof_schedule : "inventoryId"
  inventory ||--o{ proofs : "inventoryId"
  inventory ||--o{ quotes : "items[].inventoryId"
  inventory ||--o{ quotes : "services[].inventoryId"
  inventory ||--o{ service_work_orders : "inventoryIds"
  inventory ||--o{ shortlists : "items[].inventoryId"
  inventory ||--o{ site_surveys : "inventoryId"
  inventory ||--o{ work_orders : "items[].inventoryId"
  invoices ||--o{ credit_notes : "invoiceId"
  invoices ||--o{ payments : "invoiceId"
  issues ||--o{ all_clears : "issueId"
  issues ||--o{ service_work_orders : "issueId"
  leads ||--o{ availability : "leadId"
  leads ||--o{ bookings : "leadId"
  leads ||--o{ campaign_stages : "leadId"
  leads ||--o{ lead_assignments : "leadId"
  leads ||--o{ quotes : "leadId"
  payments ||--o{ payment_history : "paymentId"
  quotes ||--o{ bookings : "quoteId"
  rate_cards ||--o{ bookings : "services[].rateCardId"
  rate_cards ||--o{ quotes : "services[].rateCardId"
  sales_leads ||--o{ appointments : "salesLeadId"
  service_work_orders ||--o{ monitoring_inspections : "serviceWorkOrderId"
  tasks ||--o{ task_activity : "taskId"
  training_topics ||--o{ training_records : "topicId"
  users ||--o{ audit_logs : "userId"
  users ||--o{ city_rollouts : "managerId"
  users ||--o{ clients : "userId"
  users ||--o{ coin_ledger : "userId"
  users ||--o{ consents : "userId"
  users ||--o{ daily_reports : "userId"
  users ||--o{ employees : "managerId"
  users ||--o{ employees : "userId"
  users ||--o{ growth_partners : "userId"
  users ||--o{ idempotency_records : "userId"
  users ||--o{ notifications : "userId"
  users ||--o{ sales_leads : "ownerId"
  users ||--o{ sessions : "userId"
  users ||--o{ tasks : "reviewerId"
  users ||--o{ training_records : "participantId"
  users ||--o{ training_records : "trainerId"
  users ||--o{ two_factor_challenges : "userId"
  users ||--o{ vendor_users : "userId"
  users ||--o{ vendors : "userId"
  vendor_agreements ||--o{ media_rates : "versions[].agreementId"
  vendors ||--o{ asset_permits : "vendorId"
  vendors ||--o{ asset_reverify : "vendorId"
  vendors ||--o{ asset_verifications : "vendorId"
  vendors ||--o{ availability : "vendorId"
  vendors ||--o{ availability_requests : "vendorId"
  vendors ||--o{ bookings : "items[].vendorId"
  vendors ||--o{ external_bookings : "vendorId"
  vendors ||--o{ files : "vendorId"
  vendors ||--o{ inventory : "vendorId"
  vendors ||--o{ lead_assignments : "vendorId"
  vendors ||--o{ media_rates : "vendorId"
  vendors ||--o{ monitoring_inspections : "vendorId"
  vendors ||--o{ official_partner_applications : "vendorId"
  vendors ||--o{ payments : "vendorId"
  vendors ||--o{ proof_schedule : "vendorId"
  vendors ||--o{ proofs : "vendorId"
  vendors ||--o{ quotes : "items[].vendorId"
  vendors ||--o{ rate_cards : "vendorId"
  vendors ||--o{ service_work_orders : "vendorId"
  vendors ||--o{ site_gps : "vendorId"
  vendors ||--o{ site_surveys : "vendorId"
  vendors ||--o{ training_records : "vendorId"
  vendors ||--o{ vendor_agreements : "vendorId"
  vendors ||--o{ vendor_bank : "vendorId"
  vendors ||--o{ vendor_documents : "vendorId"
  vendors ||--o{ vendor_payables : "vendorId"
  vendors ||--o{ vendor_users : "vendorId"
  vendors ||--o{ work_orders : "items[].vendorId"
  vendors ||--o{ work_orders : "vendorId"
  work_orders ||--o{ all_clears : "workOrderId"
  work_orders ||--o{ execution_updates : "workOrderId"
  work_orders ||--o{ issues : "workOrderId"
  work_orders ||--o{ proof_schedule : "workOrderId"
  work_orders ||--o{ proofs : "workOrderId"
```

## Collections

### agreement_templates

Model `AgreementTemplate` · apps/api/src/models/agreement.ts · indexes: `nameKey+version (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `name` | String | yes |  |  |
| `nameKey` | String | yes |  |  |
| `version` | Number | yes |  |  |
| `status` | String |  | draft, approved, rejected, replaced |  |
| `body` | String | yes |  |  |
| `createdBy` | String | yes |  |  |
| `decidedBy` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `reason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### all_clears

Model `AllClear` · apps/api/src/models/all-clear.ts · indexes: `campaignId+inventoryId (unique)`, `status+dueDate`, `responsibleVendorId+status`, `submissions.photos.sha256`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `campaignId` | String | yes |  | `campaigns` |
| `bookingId` | String | yes |  | `bookings` |
| `workOrderId` | String | yes |  | `work_orders` |
| `inventoryId` | String | yes |  | `inventory` |
| `installationSubmissionId` | String | yes |  |  |
| `responsibleVendorId` | String |  |  |  |
| `windowDays` | Number | yes |  |  |
| `installedOn` | Date |  |  |  |
| `dueDate` | Date | yes |  |  |
| `deadlineChanges` | [Sub-document] |  |  |  |
| `deadlineChanges[].at` | Date | yes |  |  |
| `deadlineChanges[].by` | String | yes |  |  |
| `deadlineChanges[].role` | String | yes |  |  |
| `deadlineChanges[].kind` | String | yes | extension, override |  |
| `deadlineChanges[].fromDue` | Date | yes |  |  |
| `deadlineChanges[].toDue` | Date | yes |  |  |
| `deadlineChanges[].reason` | String | yes |  |  |
| `status` | String |  | due, overdue, escalated, submitted, verified, rejected, cancelled |  |
| `wasLate` | Boolean |  |  |  |
| `remindersSent` | [Mixed] |  |  |  |
| `overdueAt` | Date |  |  |  |
| `escalatedAt` | Date |  |  |  |
| `issueId` | String |  |  | `issues` |
| `submissions` | [Sub-document] |  |  |  |
| `submissions[].at` | Date | yes |  |  |
| `submissions[].by` | String | yes |  |  |
| `submissions[].byVendorId` | String |  |  |  |
| `submissions[].basis` | String | yes | responsible_vendor, admin_on_behalf |  |
| `submissions[].onBehalfReason` | String |  |  |  |
| `submissions[].declarantName` | String | yes |  |  |
| `submissions[].checks.creativeAsAgreed` | Boolean | yes |  |  |
| `submissions[].checks.visibleFromRoad` | Boolean | yes |  |  |
| `submissions[].checks.noDamageOrTampering` | Boolean | yes |  |  |
| `submissions[].checks.structureAndLighting` | Boolean | yes |  |  |
| `submissions[].checks.noDisputePending` | Boolean | yes |  |  |
| `submissions[].remarks` | String |  |  |  |
| `submissions[].late` | Boolean | yes |  |  |
| `submissions[].capturedAt` | Date |  |  |  |
| `submissions[].lat` | Number |  |  |  |
| `submissions[].lng` | Number |  |  |  |
| `submissions[].accuracyM` | Number |  |  |  |
| `submissions[].gpsSource` | String | yes | device, none |  |
| `submissions[].distanceM` | Number |  |  |  |
| `submissions[].flags` | [Sub-document] |  |  |  |
| `submissions[].flags[].code` | String | yes |  |  |
| `submissions[].flags[].detail` | String |  |  |  |
| `submissions[].photos` | [Sub-document] |  |  |  |
| `submissions[].photos[].fileId` | String | yes |  | `files` |
| `submissions[].photos[].mime` | String | yes |  |  |
| `submissions[].photos[].sha256` | String | yes |  |  |
| `decidedBy` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `decisionReason` | String |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### appointments

Model `Appointment` · apps/api/src/models/crm.ts · indexes: `salesLeadId`, `cityId`, `assigneeId`, `at`, `status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `salesLeadId` | String | yes |  | `sales_leads` |
| `cityId` | String | yes |  | `city_rollouts` |
| `assigneeId` | String | yes |  |  |
| `at` | Date | yes |  |  |
| `place` | String |  |  |  |
| `purpose` | String | yes |  |  |
| `status` | String |  | scheduled, completed, rescheduled, cancelled |  |
| `walkIn` | Boolean |  |  |  |
| `rescheduledTo` | String |  |  |  |
| `reason` | String |  |  |  |
| `visit` | [Sub-document] |  |  |  |
| `visit[].outcome` | String | yes | interested, needs_time, not_interested, not_available, registered |  |
| `visit[].metWith` | String |  |  |  |
| `visit[].notes` | String | yes |  |  |
| `visit[].lat` | Number |  |  |  |
| `visit[].lng` | Number |  |  |  |
| `visit[].accuracyM` | Number |  |  |  |
| `visit[].photos` | [Mixed] |  |  |  |
| `visit[].at` | Date | yes |  |  |
| `visit[].by` | String | yes |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### asset_ownership

Model `AssetOwnership` · apps/api/src/models/partner-network.ts · indexes: `listingVendorId`, `status+updatedAt`, `ownerVendorId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `listingVendorId` | String | yes |  |  |
| `ownerType` | String | yes | self, third_party |  |
| `ownerName` | String |  |  |  |
| `ownerVendorId` | String |  |  |  |
| `ownerContact` | String |  |  |  |
| `authorisationRef` | String |  |  |  |
| `authorisedUntil` | Date |  |  |  |
| `allClearBy` | String | yes | listing_vendor, owner |  |
| `status` | String | yes | declared, verified, rejected |  |
| `note` | String |  |  |  |
| `verifiedBy` | String |  |  |  |
| `verifiedAt` | Date |  |  |  |
| `declaredBy` | String | yes |  |  |
| `documents` | [Sub-document] |  |  |  |
| `documents[].fileId` | String | yes |  | `files` |
| `documents[].uploadedAt` | Date | yes |  |  |
| `documents[].uploadedBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### asset_permits

Model `AssetPermit` · apps/api/src/models/asset-permit.ts · indexes: `vendorId`, `required+validTo`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `required` | Boolean | yes |  |  |
| `permitNumber` | String |  |  |  |
| `authority` | String |  |  |  |
| `validFrom` | String |  |  |  |
| `validTo` | String |  |  |  |
| `fileId` | String |  |  | `files` |
| `remindersSent` | [Mixed] |  |  |  |
| `expiredNotifiedFor` | String |  |  |  |
| `updatedBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### asset_reverify

Model `AssetReverify` · apps/api/src/models/asset-reverify.ts · indexes: `vendorId`, `dueOn`, `requestedAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `dueOn` | Date |  |  |  |
| `remindersSent` | [Mixed] |  |  |  |
| `requestedAt` | Date |  |  |  |
| `requestedBy` | String |  |  |  |
| `requestSource` | String |  | vendor, admin |  |
| `requestReason` | String |  |  |  |
| `expiredFor` | Date |  |  |  |
| `lastRoundId` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### asset_verifications

Model `AssetVerification` · apps/api/src/models/asset-verification.ts · indexes: `vendorId`, `inventoryId+roundNo (unique)`, `inventoryId (unique)`, `status+nextDue`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `inventoryId` | String | yes |  | `inventory` |
| `vendorId` | String | yes |  | `vendors` |
| `roundNo` | Number | yes |  |  |
| `kind` | String |  | first, reverify |  |
| `method` | String | yes | desk, field |  |
| `verifierId` | String | yes |  |  |
| `status` | String | yes | open, approved, rejected, correction_requested, cancelled |  |
| `checklist` | [Sub-document] |  |  |  |
| `checklist[].item` | String | yes | photos, location, size, permit, ownership |  |
| `checklist[].result` | String |  | pass, fail |  |
| `checklist[].note` | String |  |  |  |
| `checklist[].markedAt` | Date |  |  |  |
| `reasonCode` | String |  |  |  |
| `remarks` | String |  |  |  |
| `startedAt` | Date | yes |  |  |
| `decidedAt` | Date |  |  |  |
| `nextDue` | Date |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### audit_logs

Model `AuditLog` · apps/api/src/models/audit-log.ts · indexes: `at:-1`, `userId+at:-1`, `entity+entityId+at:-1`, `action+at:-1`, `hash`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `at` | Date | yes |  |  |
| `userId` | String |  |  | `users` |
| `role` | String |  |  |  |
| `actorType` | String |  | user, system, impersonation |  |
| `action` | String | yes |  |  |
| `entity` | String | yes |  |  |
| `entityId` | String |  |  |  |
| `before` | Mixed |  |  |  |
| `after` | Mixed |  |  |  |
| `reason` | String |  |  |  |
| `ip` | String |  |  |  |
| `device` | String |  |  |  |
| `userAgent` | String |  |  |  |
| `requestId` | String |  |  |  |
| `prevHash` | String | yes |  |  |
| `hash` | String | yes |  |  |
| `_id` | ObjectId |  |  |  |

### availability

Model `AvailabilityBlock` · apps/api/src/models/availability.ts · indexes: `inventoryId`, `vendorId`, `status`, `expiresAt`, `externalBookingId`, `inventoryId+status+from+to`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `inventoryId` | String | yes |  | `inventory` |
| `vendorId` | String | yes |  | `vendors` |
| `kind` | String | yes | hold, booking, block |  |
| `from` | Date | yes |  |  |
| `to` | Date | yes |  |  |
| `qty` | Number | yes |  |  |
| `status` | String | yes | held, pending_vendor, booked, blocked, released, expired, declined |  |
| `expiresAt` | Date |  |  |  |
| `leadId` | String |  |  | `leads` |
| `bookingId` | String |  |  | `bookings` |
| `reason` | String |  |  |  |
| `blockType` | String |  | maintenance, not_available |  |
| `externalBookingId` | String |  |  | `external_bookings` |
| `source` | String | yes | admin, vendor, system |  |
| `createdBy` | String | yes |  |  |
| `endedAt` | Date |  |  |  |
| `endedBy` | String |  |  |  |
| `_id` | ObjectId |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### availability_requests

Model `AvailabilityRequest` · apps/api/src/models/availability.ts · indexes: `holdId (unique)`, `vendorId`, `status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `holdId` | String | yes |  |  |
| `inventoryId` | String | yes |  | `inventory` |
| `vendorId` | String | yes |  | `vendors` |
| `from` | Date | yes |  |  |
| `to` | Date | yes |  |  |
| `qty` | Number | yes |  |  |
| `requestedAt` | Date | yes |  |  |
| `respondBy` | Date | yes |  |  |
| `status` | String |  | pending, confirmed, declined, expired, cancelled |  |
| `respondedAt` | Date |  |  |  |
| `respondedBy` | String |  |  |  |
| `channel` | String |  |  |  |
| `note` | String |  |  |  |
| `_id` | ObjectId |  |  |  |

### bookings

Model `Booking` · apps/api/src/models/booking-cities.ts · indexes: `quoteId (unique)`, `leadId`, `clientId`, `status`, `cityIds`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `quoteId` | String | yes |  | `quotes` |
| `leadId` | String | yes |  | `leads` |
| `clientId` | String |  |  | `clients` |
| `status` | String |  | draft, confirmed, live, completed, closed, cancelled |  |
| `items` | [Sub-document] |  |  |  |
| `items[].inventoryId` | String | yes |  | `inventory` |
| `items[].vendorId` | String | yes |  | `vendors` |
| `items[].title` | String | yes |  |  |
| `items[].category` | String | yes |  |  |
| `items[].city` | String | yes |  |  |
| `items[].pricingUnit` | String | yes | per_month, per_day, per_slot, per_vehicle_month, per_sqft, per_impression_block |  |
| `items[].from` | Date | yes |  |  |
| `items[].to` | Date | yes |  |  |
| `items[].qty` | Number | yes |  |  |
| `items[].rate` | Number | yes |  |  |
| `items[].mediaRateVersion` | Number |  |  |  |
| `items[].billableUnits` | Number | yes |  |  |
| `items[].production` | Number | yes |  |  |
| `items[].installation` | Number | yes |  |  |
| `items[].media` | Number | yes |  |  |
| `items[].lineTotal` | Number | yes |  |  |
| `items[].vendorCost` | Number | yes |  |  |
| `items[].description` | String |  |  |  |
| `services` | [Sub-document] |  |  |  |
| `services[].lineId` | String | yes |  |  |
| `services[].category` | String | yes |  |  |
| `services[].itemId` | String | yes |  |  |
| `services[].itemName` | String | yes |  |  |
| `services[].unit` | String | yes |  |  |
| `services[].spec` | String | yes |  |  |
| `services[].rateCardId` | String | yes |  | `rate_cards` |
| `services[].rateVersion` | Number | yes |  |  |
| `services[].applicationId` | String | yes |  |  |
| `services[].partnerVendorId` | String | yes |  |  |
| `services[].inventoryId` | String |  |  | `inventory` |
| `services[].qty` | Number | yes |  |  |
| `services[].unitPrice` | Number | yes |  |  |
| `services[].procurement` | Number | yes |  |  |
| `services[].gstPct` | Number | yes |  |  |
| `services[].amount` | Number | yes |  |  |
| `services[].cost` | Number | yes |  |  |
| `services[].description` | String |  |  |  |
| `start` | Date | yes |  |  |
| `end` | Date | yes |  |  |
| `subtotal` | Number |  |  |  |
| `serviceFee` | Number |  |  |  |
| `gst` | Number |  |  |  |
| `total` | Number |  |  |  |
| `blockIds` | [Mixed] |  |  |  |
| `createdBy` | String | yes |  |  |
| `cancellation` | [Sub-document] |  |  |  |
| `cancellation[].at` | Date |  |  |  |
| `cancellation[].by` | String |  |  |  |
| `cancellation[].reason` | String |  |  |  |
| `cancellation[].daysBefore` | Number |  |  |  |
| `cancellation[].feePct` | Number |  |  |  |
| `cancellation[].fee` | Number |  |  |  |
| `cancellation[].refundable` | Number |  |  |  |
| `cancellation[].rule` | String |  |  |  |
| `cancellation[].stage` | String |  |  |  |
| `cancellation[].basis` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |

### booking_history

Model `BookingHistory` · apps/api/src/models/booking-cities.ts · indexes: `bookingId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `bookingId` | String | yes |  | `bookings` |
| `fromStatus` | String |  |  |  |
| `toStatus` | String | yes |  |  |
| `changedBy` | String | yes |  |  |
| `reason` | String |  |  |  |
| `at` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |

### campaigns

Model `Campaign` · apps/api/src/models/execution.ts · indexes: `bookingId (unique)`, `clientId`, `cityIds`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `bookingId` | String | yes |  | `bookings` |
| `clientId` | String |  |  | `clients` |
| `start` | Date | yes |  |  |
| `end` | Date | yes |  |  |
| `status` | String |  | scheduled, live, completed, closed, cancelled |  |
| `layer3Required` | Boolean |  |  |  |
| `finalVerification.status` | String |  | pending, verified, verified_with_override |  |
| `finalVerification.by` | String |  |  |  |
| `finalVerification.at` | Date |  |  |  |
| `finalVerification.note` | String |  |  |  |
| `finalVerification.overrideReason` | String |  |  |  |
| `finalVerification.basis` | Mixed |  |  |  |
| `closure` | [Sub-document] |  |  |  |
| `closure[].by` | String |  |  |  |
| `closure[].at` | Date |  |  |  |
| `closure[].note` | String |  |  |  |
| `closure[].overrideReason` | String |  |  |  |
| `closure[].checks` | Mixed |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |

### campaign_stages

Model `CampaignStageRecord` · apps/api/src/models/campaign-stage.ts · indexes: `leadId (unique)`, `outcome+stage+updatedAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `leadId` | String | yes |  | `leads` |
| `stage` | String |  | inquiry, planning, quotation, approval, work_order, printing, installation, verification, completion |  |
| `outcome` | String |  | open, completed, lost, cancelled |  |
| `history` | [Sub-document] |  |  |  |
| `history[].stage` | String | yes | inquiry, planning, quotation, approval, work_order, printing, installation, verification, completion |  |
| `history[].at` | Date | yes |  |  |
| `history[].by` | String |  |  |  |
| `history[].ref` | String |  |  |  |
| `history[].note` | String |  |  |  |
| `history[].recordedAt` | Date | yes |  |  |
| `plan` | [Sub-document] |  |  |  |
| `plan[].text` | String |  |  |  |
| `plan[].by` | String |  |  |  |
| `plan[].at` | Date |  |  |  |
| `printing` | [Sub-document] |  |  |  |
| `printing[].note` | String |  |  |  |
| `printing[].by` | String |  |  |  |
| `printing[].at` | Date |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### city_rollouts

Model `CityRollout` · apps/api/src/models/booking-cities.ts · indexes: `status`, `stateCode+cityKey (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `stateCode` | String | yes | AP, AR, AS, BR, CG, GA, GJ, HR, HP, JH, KA, KL, … |  |
| `city` | String | yes |  |  |
| `cityKey` | String | yes |  |  |
| `status` | String | yes | inactive, internal, pilot, public |  |
| `history` | [Sub-document] |  |  |  |
| `history[].from` | String |  | inactive, internal, pilot, public |  |
| `history[].to` | String | yes | inactive, internal, pilot, public |  |
| `history[].by` | String | yes |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].reason` | String | yes |  |  |
| `createdBy` | String | yes |  |  |
| `auto` | Boolean |  |  |  |
| `managerId` | String |  |  | `users` |
| `readiness` | Mixed |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### clients

Model `Client` · apps/api/src/models/booking-cities.ts · indexes: `userId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `companyName` | String |  |  |  |
| `gstin` | String |  |  |  |
| `billingAddress` | [Sub-document] |  |  |  |
| `billingAddress[].line1` | String |  |  |  |
| `billingAddress[].line2` | String |  |  |  |
| `billingAddress[].city` | String |  |  |  |
| `billingAddress[].state` | String |  |  |  |
| `billingAddress[].pin` | String |  |  |  |
| `contacts` | [Sub-document] |  |  |  |
| `contacts[].name` | String |  |  |  |
| `contacts[].email` | String |  |  |  |
| `contacts[].mobile` | String |  |  |  |
| `contacts[].designation` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### coin_ledger

Model `CoinLedger` · apps/api/src/models/referral.ts · indexes: `userId`, `idemKey (unique)`, `userId+createdAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `bucket` | String | yes | pending, available |  |
| `delta` | Number | yes |  |  |
| `reason` | String | yes | referral_reward, welcome_bonus, release, reversal, admin_adjust |  |
| `refType` | String |  |  |  |
| `refId` | String |  |  |  |
| `idemKey` | String | yes |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date | yes |  |  |

### consents

Model `Consent` · apps/api/src/models/booking-cities.ts · indexes: `userId`, `userId+document+version (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `userId` | String | yes |  | `users` |
| `document` | String | yes | privacy_policy, terms_of_use, confidentiality_anti_circumvention |  |
| `version` | String | yes |  |  |
| `acceptedAt` | Date | yes |  |  |
| `ip` | String |  |  |  |
| `_id` | ObjectId |  |  |  |

### counters

Model `Counter` · apps/api/src/models/booking-cities.ts

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `seq` | Number | yes |  |  |

### creatives

Model `Creative` · apps/api/src/models/service-work-order.ts · indexes: `bookingId+version (unique)`, `bookingId+status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `bookingId` | String | yes |  | `bookings` |
| `version` | Number | yes |  |  |
| `fileId` | String | yes |  | `files` |
| `name` | String | yes |  |  |
| `mime` | String | yes |  |  |
| `status` | String | yes | pending, approved, rejected |  |
| `uploadedBy` | String | yes |  |  |
| `decidedBy` | String |  |  |  |
| `decidedByRole` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `reason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### credit_notes

Model `CreditNote` · apps/api/src/models/finance.ts · indexes: `invoiceId`, `bookingId`, `clientId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `invoiceId` | String | yes |  | `invoices` |
| `bookingId` | String | yes |  | `bookings` |
| `clientId` | String |  |  | `clients` |
| `supplier` | Mixed |  |  |  |
| `originalAmount` | Number | yes |  |  |
| `cancellationFee` | Number | yes |  |  |
| `refundAmount` | Number | yes |  |  |
| `gstAdjusted` | Number | yes |  |  |
| `taxableAmount` | Number |  |  |  |
| `cgst` | Number |  |  |  |
| `sgst` | Number |  |  |  |
| `igst` | Number |  |  |  |
| `totalCredit` | Number |  |  |  |
| `reason` | String | yes |  |  |
| `ruleApplied` | String |  |  |  |
| `issuedAt` | Date | yes |  |  |
| `issuedBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### daily_reports

Model `DailyReport` · apps/api/src/models/task.ts · indexes: `userId+day (unique)`, `day`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `day` | String | yes |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |
| `summary` | String | yes |  |  |
| `problems` | String |  |  |  |
| `plan` | String |  |  |  |
| `figures` | Mixed | yes |  |  |
| `submittedAt` | Date | yes |  |  |
| `versions` | [Sub-document] |  |  |  |
| `versions[].summary` | String | yes |  |  |
| `versions[].problems` | String |  |  |  |
| `versions[].plan` | String |  |  |  |
| `versions[].figures` | Mixed | yes |  |  |
| `versions[].at` | Date | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### departments

Model `Department` · apps/api/src/models/employee.ts · indexes: `nameKey (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `name` | String | yes |  |  |
| `nameKey` | String | yes |  |  |
| `designations` | [Mixed] |  |  |  |
| `headId` | String |  |  |  |
| `active` | Boolean |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### duplicate_flags

Model `DuplicateFlag` · apps/api/src/models/booking-cities.ts · indexes: `resolution`, `entityType+entityA+entityB (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `entityType` | String | yes | inventory, lead |  |
| `entityA` | String | yes |  |  |
| `entityB` | String | yes |  |  |
| `score` | Number | yes |  |  |
| `reasons` | [Mixed] |  |  |  |
| `resolution` | String |  | open, confirmed, dismissed |  |
| `resolvedBy` | String |  |  |  |
| `resolvedAt` | Date |  |  |  |
| `note` | String |  |  |  |
| `_id` | ObjectId |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### employees

Model `Employee` · apps/api/src/models/employee.ts · indexes: `userId (unique)`, `departmentId`, `managerId`, `status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `departmentId` | String | yes |  | `departments` |
| `designation` | String | yes |  |  |
| `managerId` | String |  |  | `users` |
| `areaIds` | [Mixed] |  |  |  |
| `joinedOn` | String | yes |  |  |
| `status` | String |  | onboarding, active, exited |  |
| `exit` | [Sub-document] |  |  |  |
| `exit[].lastDay` | String |  |  |  |
| `exit[].reason` | String |  |  |  |
| `exit[].handoverTo` | String |  |  |  |
| `exit[].by` | String |  |  |  |
| `exit[].at` | Date |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].by` | String | yes |  |  |
| `history[].what` | String | yes |  |  |
| `history[].reason` | String |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### execution_updates

Model `ExecutionUpdate` · apps/api/src/models/execution.ts · indexes: `workOrderId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `workOrderId` | String | yes |  | `work_orders` |
| `fromStatus` | String | yes | scheduled, installed, inspection_due, completed, issue_raised, cancelled |  |
| `status` | String | yes | scheduled, installed, inspection_due, completed, issue_raised, cancelled |  |
| `note` | String |  |  |  |
| `byUser` | String | yes |  |  |
| `at` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |

### external_bookings

Model `ExternalBooking` · apps/api/src/models/external-booking.ts · indexes: `vendorId+from:-1`, `vendorId+inventoryId+from:-1`, `vendorId+status+from:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `inventoryId` | String | yes |  | `inventory` |
| `clientName` | String | yes |  |  |
| `campaignName` | String |  |  |  |
| `from` | Date | yes |  |  |
| `to` | Date | yes |  |  |
| `qty` | Number | yes |  |  |
| `amount` | Number |  |  |  |
| `notes` | String |  |  |  |
| `status` | String | yes | active, cancelled |  |
| `blockId` | String |  |  |  |
| `cancelReason` | String |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].by` | String | yes |  |  |
| `history[].action` | String | yes | created, updated, cancelled |  |
| `history[].from` | String |  |  |  |
| `history[].to` | String |  |  |  |
| `history[].reason` | String |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### growth_partners

Model `GrowthPartner` · apps/api/src/models/booking-cities.ts · indexes: `userId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `name` | String | yes |  |  |
| `city` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### idempotency_records

Model `IdempotencyRecord` · apps/api/src/models/idempotency.ts · indexes: `key+userId+method+path (unique)`, `expiresAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `key` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `method` | String | yes |  |  |
| `path` | String | yes |  |  |
| `requestHash` | String | yes |  |  |
| `state` | String | yes | pending, done |  |
| `statusCode` | Number |  |  |  |
| `responseBody` | Mixed |  |  |  |
| `expiresAt` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### inventory

Model `Inventory` · apps/api/src/models/booking-cities.ts · indexes: `vendorId`, `cityId`, `status`, `location:2dsphere`, `status+dataType+city+category`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `category` | String | yes | hoarding, unipole, wall_wrap, erickshaw_auto, transit, railway_metro, led_screen, mobile_led_van, indoor_retail |  |
| `title` | String | yes |  |  |
| `description` | String |  |  |  |
| `city` | String | yes |  |  |
| `cityId` | String |  |  | `city_rollouts` |
| `locality` | String | yes |  |  |
| `landmark` | String |  |  |  |
| `address` | String | yes |  |  |
| `pin` | String | yes |  |  |
| `location.type` | String |  | Point |  |
| `location.coordinates` | [Mixed] | yes |  |  |
| `attributes` | Mixed |  |  |  |
| `rate` | Number | yes |  |  |
| `pricingUnit` | String | yes | per_month, per_day, per_slot, per_vehicle_month, per_sqft, per_impression_block |  |
| `quantity` | Number | yes |  |  |
| `faces` | Number |  |  |  |
| `faceDirection` | String |  |  |  |
| `trafficSide` | String |  |  |  |
| `illumination` | String |  | yes, no, na |  |
| `minBookingDays` | Number |  |  |  |
| `leadTimeDays` | Number |  |  |  |
| `nextFreeDate` | String |  |  |  |
| `ownership` | String |  | owned, agreement, authorised, other |  |
| `rateIncludes` | Mixed |  |  |  |
| `printingRate` | Number |  |  |  |
| `mountingRate` | Number |  |  |  |
| `gstApplicable` | Boolean |  |  |  |
| `gstRatePct` | Number |  |  |  |
| `rateValidUntil` | String |  |  |  |
| `minBookingValue` | Number |  |  |  |
| `indicativePrice` | Number |  |  |  |
| `photos` | [Sub-document] |  |  |  |
| `photos[].fileId` | String | yes |  | `files` |
| `photos[].sha256` | String | yes |  |  |
| `photos[].pHash` | String |  |  |  |
| `photos[].uploadedBy` | String | yes |  |  |
| `photos[].uploadedAt` | Date | yes |  |  |
| `photos[].capturedAt` | Date |  |  |  |
| `photos[].kind` | String |  | day, night, near, far |  |
| `status` | String |  | draft, pending, correction_requested, approved, rejected, suspended, expired |  |
| `statusReason` | String |  |  |  |
| `dataType` | String |  | DEMO, VERIFIED |  |
| `version` | Number |  |  |  |
| `availabilityMode` | String |  | on_request, managed |  |
| `availabilityRev` | Number |  |  |  |
| `availabilityUpdatedAt` | Date |  |  |  |
| `submittedAt` | Date |  |  |  |
| `approvedBy` | String |  |  |  |
| `approvedAt` | Date |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### inventory_history

Model `InventoryHistory` · apps/api/src/models/booking-cities.ts · indexes: `inventoryId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `inventoryId` | String | yes |  | `inventory` |
| `field` | String | yes |  |  |
| `old` | Mixed |  |  |  |
| `new` | Mixed |  |  |  |
| `changedBy` | String | yes |  |  |
| `changedAt` | Date | yes |  |  |
| `version` | Number | yes |  |  |
| `reason` | String |  |  |  |
| `_id` | ObjectId |  |  |  |

### invoices

Model `Invoice` · apps/api/src/models/finance.ts · indexes: `bookingId (unique)`, `clientId`, `status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `bookingId` | String | yes |  | `bookings` |
| `clientId` | String |  |  | `clients` |
| `billTo.companyName` | String |  |  |  |
| `billTo.gstin` | String |  |  |  |
| `billTo.address` | Mixed |  |  |  |
| `supplier` | Mixed |  |  |  |
| `lines` | [Sub-document] |  |  |  |
| `lines[].description` | String |  |  |  |
| `lines[].inventoryId` | String |  |  | `inventory` |
| `lines[].amount` | Number |  |  |  |
| `subtotal` | Number | yes |  |  |
| `serviceFee` | Number | yes |  |  |
| `cgst` | Number | yes |  |  |
| `sgst` | Number | yes |  |  |
| `igst` | Number |  |  |  |
| `gst` | Number | yes |  |  |
| `sacCode` | String |  |  |  |
| `placeOfSupply` | String |  |  |  |
| `isInterState` | Boolean |  |  |  |
| `total` | Number | yes |  |  |
| `advancePct` | Number | yes |  |  |
| `advanceAmount` | Number | yes |  |  |
| `issuedAt` | Date | yes |  |  |
| `dueDate` | Date | yes |  |  |
| `status` | String |  | issued, partially_paid, paid, cancelled |  |
| `issuedBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### issues

Model `Issue` · apps/api/src/models/execution.ts · indexes: `campaignId`, `bookingId`, `status`, `campaignId+mandatory+status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `campaignId` | String | yes |  | `campaigns` |
| `bookingId` | String | yes |  | `bookings` |
| `workOrderId` | String |  |  | `work_orders` |
| `raisedBy` | String | yes |  |  |
| `raisedByRole` | String | yes |  |  |
| `category` | String | yes | installation, damage, visibility, creative, access_permission, payment, missing_proof, site_unavailable, owner_dispute, quality, printing_defect, monitoring_failure, … |  |
| `description` | String | yes |  |  |
| `owner` | String |  |  |  |
| `dueDate` | Date |  |  |  |
| `status` | String |  | open, in_progress, resolved |  |
| `resolutionNote` | String |  |  |  |
| `resolvedAt` | Date |  |  |  |
| `resolvedBy` | String |  |  |  |
| `inventoryId` | String |  |  | `inventory` |
| `mandatory` | Boolean |  |  |  |
| `clientVisible` | Boolean |  |  |  |
| `clientNote` | String |  |  |  |
| `costResponsibility` | String |  | undecided, partner, owner, oohrena |  |
| `triagedBy` | String |  |  |  |
| `triagedAt` | Date |  |  |  |
| `correctiveWorkOrderIds` | [Mixed] |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### job_locks

Model `JobLock` · apps/api/src/models/job-runner.ts · indexes: `expiresAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `lockedBy` | String |  |  |  |
| `lockedAt` | Date |  |  |  |
| `expiresAt` | Date |  |  |  |

### job_runs

Model `JobRun` · apps/api/src/models/job-runner.ts · indexes: `jobName`, `status`, `startedAt`, `jobName+startedAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `jobName` | String | yes |  |  |
| `status` | String | yes | running, completed, failed, skipped |  |
| `startedAt` | Date | yes |  |  |
| `finishedAt` | Date |  |  |  |
| `durationMs` | Number |  |  |  |
| `processedCount` | Number |  |  |  |
| `error` | String |  |  |  |
| `lockedBy` | String | yes |  |  |
| `_id` | ObjectId |  |  |  |

### leads

Model `Lead` · apps/api/src/models/lead.ts · indexes: `clientId`, `partnerId`, `cityIds`, `status`, `createdAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `source` | String | yes | web, phone, whatsapp, growth_partner, agency, other, sales |  |
| `clientId` | String |  |  | `clients` |
| `partnerId` | String |  |  |  |
| `createdBy` | String | yes |  |  |
| `inventoryIds` | [Mixed] |  |  | `inventory` |
| `city` | String |  |  |  |
| `stateCode` | String |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |
| `category` | String |  | hoarding, unipole, wall_wrap, erickshaw_auto, transit, railway_metro, led_screen, mobile_led_van, indoor_retail |  |
| `from` | Date | yes |  |  |
| `to` | Date | yes |  |  |
| `qty` | Number |  |  |  |
| `budget` | Number |  |  |  |
| `requirement` | String |  |  |  |
| `status` | String |  | new, under_review, assigned, quoted, won, lost, closed |  |
| `contact.name` | String |  |  |  |
| `contact.email` | String |  |  |  |
| `contact.mobile` | String |  |  |  |
| `contact.company` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### lead_assignments

Model `LeadAssignment` · apps/api/src/models/booking-cities.ts · indexes: `leadId`, `leadId+vendorId+status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `leadId` | String | yes |  | `leads` |
| `vendorId` | String | yes |  | `vendors` |
| `assignedBy` | String | yes |  |  |
| `assignedAt` | Date | yes |  |  |
| `status` | String |  | active, removed |  |
| `reason` | String |  |  |  |
| `_id` | ObjectId |  |  |  |

### location_masters

Model `LocationMaster` · apps/api/src/models/booking-cities.ts · indexes: `locationId (unique)`, `stateCode`, `active`, `stateCode+districtKey+cityKey+areaKey (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `locationId` | String | yes |  |  |
| `stateCode` | String | yes | AP, AR, AS, BR, CG, GA, GJ, HR, HP, JH, KA, KL, … |  |
| `zone` | String |  |  |  |
| `zoneKey` | String |  |  |  |
| `district` | String | yes |  |  |
| `city` | String | yes |  |  |
| `area` | String |  |  |  |
| `districtKey` | String | yes |  |  |
| `cityKey` | String | yes |  |  |
| `areaKey` | String |  |  |  |
| `active` | Boolean |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### media_rates

Model `MediaRate` · apps/api/src/models/media-rate.ts · indexes: `vendorId`, `versions.status+updatedAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `versions` | [Sub-document] |  |  |  |
| `versions[].version` | Number | yes |  |  |
| `versions[].status` | String | yes | negotiating, pending_approval, approved, rejected, superseded |  |
| `versions[].unit` | String | yes | per_month, per_day, per_slot, per_vehicle_month, per_sqft, per_impression_block |  |
| `versions[].vendorRate` | Number | yes |  |  |
| `versions[].negotiated` | Number |  |  |  |
| `versions[].clientRate` | Number |  |  |  |
| `versions[].validFrom` | String | yes |  |  |
| `versions[].validUntil` | String | yes |  |  |
| `versions[].offers` | [Sub-document] |  |  |  |
| `versions[].offers[].side` | String | yes | vendor, oohrena |  |
| `versions[].offers[].amount` | Number | yes |  |  |
| `versions[].offers[].note` | String |  |  |  |
| `versions[].offers[].by` | String | yes |  |  |
| `versions[].offers[].at` | Date | yes |  |  |
| `versions[].previousClientRate` | Number |  |  |  |
| `versions[].pricedBy` | String |  |  |  |
| `versions[].pricedAt` | Date |  |  |  |
| `versions[].decidedBy` | String |  |  |  |
| `versions[].decidedAt` | Date |  |  |  |
| `versions[].agreementId` | String |  |  | `vendor_agreements` |
| `versions[].reason` | String |  |  |  |
| `versions[].createdBy` | String | yes |  |  |
| `versions[].createdAt` | Date | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### monitoring_inspections

Model `MonitoringInspection` · apps/api/src/models/monitoring.ts · indexes: `serviceWorkOrderId+inventoryId (unique)`, `status+createdAt`, `bookingId+inventoryId`, `submissions.photos.sha256`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `serviceWorkOrderId` | String | yes |  | `service_work_orders` |
| `bookingId` | String | yes |  | `bookings` |
| `campaignId` | String |  |  | `campaigns` |
| `inventoryId` | String | yes |  | `inventory` |
| `vendorId` | String | yes |  | `vendors` |
| `status` | String | yes | submitted, verified, rejected |  |
| `outcome` | String | yes | satisfactory, issues_found |  |
| `submissions` | [Sub-document] |  |  |  |
| `submissions[].at` | Date | yes |  |  |
| `submissions[].by` | String | yes |  |  |
| `submissions[].inspectorName` | String | yes |  |  |
| `submissions[].checks.creativeCondition` | Boolean | yes |  |  |
| `submissions[].checks.placementAndVisibility` | Boolean | yes |  |  |
| `submissions[].checks.structureAndLighting` | Boolean | yes |  |  |
| `submissions[].severity` | String | yes | none, minor, major, critical |  |
| `submissions[].findings` | String |  |  |  |
| `submissions[].reinspectionRequired` | Boolean | yes |  |  |
| `submissions[].reinspectionReason` | String |  |  |  |
| `submissions[].capturedAt` | Date |  |  |  |
| `submissions[].lat` | Number |  |  |  |
| `submissions[].lng` | Number |  |  |  |
| `submissions[].accuracyM` | Number |  |  |  |
| `submissions[].gpsSource` | String | yes | device, none |  |
| `submissions[].distanceM` | Number |  |  |  |
| `submissions[].flags` | [Sub-document] |  |  |  |
| `submissions[].flags[].code` | String | yes |  |  |
| `submissions[].flags[].detail` | String |  |  |  |
| `submissions[].photos` | [Sub-document] |  |  |  |
| `submissions[].photos[].fileId` | String | yes |  | `files` |
| `submissions[].photos[].mime` | String | yes |  |  |
| `submissions[].photos[].sha256` | String | yes |  |  |
| `decidedBy` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `decisionReason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### notifications

Model `Notification` · apps/api/src/models/notification.ts · indexes: `notificationId (unique)`, `userId`, `status`, `status+nextAttemptAt`, `createdAt:-1`, `event+createdAt:-1`, `channel+status+createdAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `notificationId` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `channel` | String | yes | email, sms, whatsapp |  |
| `template` | String | yes |  |  |
| `event` | String |  | lead.created, quote.released, quote.decision, booking.created, booking.rescheduled, booking.cancelled, workorder.issued, serviceorder.issued, serviceorder.cancelled, serviceorder.rejected, hold.requested, proof.rejected, … |  |
| `recipient` | String |  |  |  |
| `status` | String |  | queued, sent, failed |  |
| `sentAt` | Date |  |  |  |
| `providerRef` | String |  |  |  |
| `error` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `attempts` | Number |  |  |  |
| `lastAttemptAt` | Date |  |  |  |
| `nextAttemptAt` | Date |  |  |  |
| `attemptLog` | [Sub-document] |  |  |  |
| `attemptLog[].at` | Date |  |  |  |
| `attemptLog[].ok` | Boolean |  |  |  |
| `attemptLog[].error` | String |  |  |  |
| `pendingSubject` | String |  |  |  |
| `pendingBody` | String |  |  |  |

### notification_templates

Model `NotificationTemplate` · apps/api/src/models/notification.ts · indexes: `templateId (unique)`, `event`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `templateId` | String | yes |  |  |
| `event` | String | yes | lead.created, quote.released, quote.decision, booking.created, booking.rescheduled, booking.cancelled, workorder.issued, serviceorder.issued, serviceorder.cancelled, serviceorder.rejected, hold.requested, proof.rejected, … |  |
| `channel` | String | yes | email, sms, whatsapp |  |
| `subject` | String | yes |  |  |
| `body` | String | yes |  |  |
| `approvedBy` | String |  |  |  |
| `active` | Boolean |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### official_partner_applications

Model `OfficialPartnerApplication` · apps/api/src/models/official-partner.ts · indexes: `vendorId+category (unique)`, `status+category+submittedAt`, `category+status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `category` | String | yes | printing, execution, monitoring |  |
| `status` | String | yes | draft, submitted, under_review, documents_required, approved, rejected, active, suspended, deactivated |  |
| `open` | Boolean | yes |  |  |
| `capability` | Mixed |  |  |  |
| `rateCard` | [Mixed] |  |  |  |
| `rateCardVersion` | Number |  |  |  |
| `documents` | [Sub-document] |  |  |  |
| `documents[].docId` | String | yes |  |  |
| `documents[].type` | String | yes | facility_photo, equipment_list, work_sample, team_list, insurance, other |  |
| `documents[].fileId` | String | yes |  | `files` |
| `documents[].uploadedBy` | String | yes |  |  |
| `documents[].uploadedAt` | Date | yes |  |  |
| `checks.kyc` | [Sub-document] |  |  |  |
| `checks.kyc[].result` | String |  | pending, verified, rejected |  |
| `checks.kyc[].by` | String |  |  |  |
| `checks.kyc[].at` | Date |  |  |  |
| `checks.kyc[].note` | String |  |  |  |
| `checks.capability` | [Sub-document] |  |  |  |
| `checks.capability[].result` | String |  | pending, verified, rejected |  |
| `checks.capability[].by` | String |  |  |  |
| `checks.capability[].at` | Date |  |  |  |
| `checks.capability[].note` | String |  |  |  |
| `checks.rateCard` | [Sub-document] |  |  |  |
| `checks.rateCard[].result` | String |  | pending, verified, rejected |  |
| `checks.rateCard[].by` | String |  |  |  |
| `checks.rateCard[].at` | Date |  |  |  |
| `checks.rateCard[].note` | String |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].from` | String |  | draft, submitted, under_review, documents_required, approved, rejected, active, suspended, deactivated |  |
| `history[].to` | String | yes | draft, submitted, under_review, documents_required, approved, rejected, active, suspended, deactivated |  |
| `history[].by` | String | yes |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].reason` | String |  |  |  |
| `submittedAt` | Date |  |  |  |
| `activatedAt` | Date |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### overrides

Model `Override` · apps/api/src/models/booking-cities.ts

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `entity` | String | yes |  |  |
| `entityId` | String | yes |  |  |
| `field` | String | yes |  |  |
| `oldValue` | Mixed |  |  |  |
| `newValue` | Mixed |  |  |  |
| `reason` | String | yes |  |  |
| `adminUserId` | String | yes |  |  |
| `at` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |

### payments

Model `Payment` · apps/api/src/models/finance.ts · indexes: `direction`, `bookingId`, `clientId`, `vendorId`, `status`, `direction+referenceKey`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `direction` | String | yes | client_receipt, vendor_payout, refund |  |
| `bookingId` | String | yes |  | `bookings` |
| `invoiceId` | String |  |  | `invoices` |
| `clientId` | String |  |  | `clients` |
| `vendorId` | String |  |  | `vendors` |
| `amount` | Number | yes |  |  |
| `mode` | String | yes | neft, rtgs, imps, upi, cheque, cash, card, other |  |
| `reference` | String | yes |  |  |
| `referenceKey` | String |  |  |  |
| `paidOn` | Date | yes |  |  |
| `proofFileId` | String | yes |  |  |
| `note` | String |  |  |  |
| `ruleApplied` | String |  |  |  |
| `reason` | String |  |  |  |
| `status` | String |  | unverified, verified, rejected |  |
| `recordedBy` | String | yes |  |  |
| `recordedByRole` | String | yes |  |  |
| `verifiedBy` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `rejectReason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### payment_history

Model `PaymentHistory` · apps/api/src/models/finance.ts · indexes: `paymentId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `paymentId` | String | yes |  | `payments` |
| `field` | String | yes |  |  |
| `old` | Mixed |  |  |  |
| `new` | Mixed |  |  |  |
| `changedBy` | String | yes |  |  |
| `reason` | String |  |  |  |
| `at` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |

### proofs

Model `Proof` · apps/api/src/models/execution.ts · indexes: `campaignId`, `bookingId`, `workOrderId`, `vendorId`, `status`, `submissionId`, `sha256`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `campaignId` | String | yes |  | `campaigns` |
| `bookingId` | String | yes |  | `bookings` |
| `workOrderId` | String | yes |  | `work_orders` |
| `vendorId` | String | yes |  | `vendors` |
| `inventoryId` | String | yes |  | `inventory` |
| `scheduleId` | String |  |  |  |
| `type` | String | yes | before, periodic, after |  |
| `fileId` | String | yes |  | `files` |
| `mime` | String | yes |  |  |
| `uploadedAt` | Date | yes |  |  |
| `capturedAt` | Date |  |  |  |
| `lat` | Number |  |  |  |
| `lng` | Number |  |  |  |
| `accuracyM` | Number |  |  |  |
| `gpsSource` | String | yes | device, none |  |
| `distanceM` | Number |  |  |  |
| `uploadedBy` | String | yes |  |  |
| `note` | String |  |  |  |
| `status` | String |  | uploaded, verified, rejected |  |
| `verifiedBy` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `rejectReason` | String |  |  |  |
| `replacesProofId` | String |  |  |  |
| `submissionId` | String |  |  |  |
| `phase` | String |  | before_installation, after_installation |  |
| `installerName` | String |  |  |  |
| `installerMobile` | String |  |  |  |
| `quantityInstalled` | Number |  |  |  |
| `sha256` | String |  |  |  |
| `pHash` | String |  |  |  |
| `flags` | [Sub-document] |  |  |  |
| `flags[].code` | String | yes |  |  |
| `flags[].detail` | String |  |  |  |
| `flags[].refProofId` | String |  |  |  |

### proof_reports

Model `ProofReport` · apps/api/src/models/proof-report.ts · indexes: `campaignId+version (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `campaignId` | String | yes |  | `campaigns` |
| `clientId` | String |  |  | `clients` |
| `version` | Number | yes |  |  |
| `completeness` | String | yes | COMPLETE, INCOMPLETE |  |
| `snapshot` | Mixed | yes |  |  |
| `sha256` | String | yes |  |  |
| `generatedBy` | String | yes |  |  |
| `acceptance` | [Sub-document] |  |  |  |
| `acceptance[].decision` | String | yes | accepted, revision_requested |  |
| `acceptance[].by` | String | yes |  |  |
| `acceptance[].at` | Date | yes |  |  |
| `acceptance[].remarks` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### proof_schedule

Model `ProofSchedule` · apps/api/src/models/execution.ts · indexes: `campaignId`, `workOrderId`, `vendorId`, `dueDate`, `status`, `bookingId+type`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `campaignId` | String | yes |  | `campaigns` |
| `bookingId` | String | yes |  | `bookings` |
| `workOrderId` | String | yes |  | `work_orders` |
| `vendorId` | String | yes |  | `vendors` |
| `inventoryId` | String | yes |  | `inventory` |
| `type` | String | yes | before, periodic, after |  |
| `dueDate` | Date | yes |  |  |
| `latestProofId` | String |  |  |  |
| `receivedProofId` | String |  |  |  |
| `latestSubmissionId` | String |  |  |  |
| `approvedSubmissionId` | String |  |  |  |
| `status` | String |  | due, uploaded, verified, rejected, cancelled |  |
| `_id` | ObjectId |  |  |  |

### quotes

Model `Quote` · apps/api/src/models/booking-cities.ts · indexes: `quoteNo`, `leadId`, `clientId`, `status`, `cityIds`, `quoteNo+version (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `quoteNo` | String | yes |  |  |
| `version` | Number | yes |  |  |
| `leadId` | String | yes |  | `leads` |
| `clientId` | String |  |  | `clients` |
| `status` | String |  | draft, released, approved, rejected, revision_requested, expired, superseded |  |
| `validUntil` | Date | yes |  |  |
| `items` | [Sub-document] |  |  |  |
| `items[].inventoryId` | String | yes |  | `inventory` |
| `items[].vendorId` | String | yes |  | `vendors` |
| `items[].title` | String | yes |  |  |
| `items[].category` | String | yes |  |  |
| `items[].city` | String | yes |  |  |
| `items[].pricingUnit` | String | yes | per_month, per_day, per_slot, per_vehicle_month, per_sqft, per_impression_block |  |
| `items[].from` | Date | yes |  |  |
| `items[].to` | Date | yes |  |  |
| `items[].qty` | Number | yes |  |  |
| `items[].rate` | Number | yes |  |  |
| `items[].mediaRateVersion` | Number |  |  |  |
| `items[].billableUnits` | Number | yes |  |  |
| `items[].production` | Number | yes |  |  |
| `items[].installation` | Number | yes |  |  |
| `items[].media` | Number | yes |  |  |
| `items[].lineTotal` | Number | yes |  |  |
| `items[].vendorCost` | Number | yes |  |  |
| `items[].description` | String |  |  |  |
| `services` | [Sub-document] |  |  |  |
| `services[].lineId` | String | yes |  |  |
| `services[].category` | String | yes |  |  |
| `services[].itemId` | String | yes |  |  |
| `services[].itemName` | String | yes |  |  |
| `services[].unit` | String | yes |  |  |
| `services[].spec` | String | yes |  |  |
| `services[].rateCardId` | String | yes |  | `rate_cards` |
| `services[].rateVersion` | Number | yes |  |  |
| `services[].applicationId` | String | yes |  |  |
| `services[].partnerVendorId` | String | yes |  |  |
| `services[].inventoryId` | String |  |  | `inventory` |
| `services[].qty` | Number | yes |  |  |
| `services[].unitPrice` | Number | yes |  |  |
| `services[].procurement` | Number | yes |  |  |
| `services[].gstPct` | Number | yes |  |  |
| `services[].amount` | Number | yes |  |  |
| `services[].cost` | Number | yes |  |  |
| `services[].description` | String |  |  |  |
| `mediaTotal` | Number |  |  |  |
| `productionTotal` | Number |  |  |  |
| `installationTotal` | Number |  |  |  |
| `servicesTotal` | Number |  |  |  |
| `subtotal` | Number |  |  |  |
| `serviceFeePct` | Number |  |  |  |
| `serviceFee` | Number |  |  |  |
| `taxable` | Number |  |  |  |
| `cgst` | Number |  |  |  |
| `sgst` | Number |  |  |  |
| `gst` | Number |  |  |  |
| `total` | Number |  |  |  |
| `currency` | String |  |  |  |
| `terms` | String |  |  |  |
| `holdIds` | [Mixed] |  |  |  |
| `createdBy` | String | yes |  |  |
| `releasedAt` | Date |  |  |  |
| `releasedBy` | String |  |  |  |
| `decision` | String |  | approve, reject, revise |  |
| `decisionComment` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `decidedBy` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |

### rate_cards

Model `RateCard` · apps/api/src/models/partner-network.ts · indexes: `applicationId+itemId (unique)`, `vendorId+updatedAt:-1`, `itemId+approvedVersion`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `applicationId` | String | yes |  |  |
| `category` | String | yes | printing, execution, monitoring |  |
| `itemId` | String | yes |  |  |
| `approvedVersion` | Number |  |  |  |
| `versions` | [Sub-document] |  |  |  |
| `versions[].version` | Number | yes |  |  |
| `versions[].status` | String | yes | negotiating, pending_approval, approved, rejected, superseded |  |
| `versions[].partnerBase` | Number | yes |  |  |
| `versions[].negotiated` | Number |  |  |  |
| `versions[].procurement` | Number |  |  |  |
| `versions[].clientSelling` | Number |  |  |  |
| `versions[].gstPct` | Number | yes |  |  |
| `versions[].offers` | [Sub-document] |  |  |  |
| `versions[].offers[].side` | String | yes | partner, oohrena |  |
| `versions[].offers[].amount` | Number | yes |  |  |
| `versions[].offers[].note` | String |  |  |  |
| `versions[].offers[].by` | String | yes |  |  |
| `versions[].offers[].at` | Date | yes |  |  |
| `versions[].pricedBy` | String |  |  |  |
| `versions[].decidedBy` | String |  |  |  |
| `versions[].decidedAt` | Date |  |  |  |
| `versions[].reason` | String |  |  |  |
| `versions[].createdBy` | String | yes |  |  |
| `versions[].createdAt` | Date | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### reconciliation_issues

Model `ReconciliationIssue` · apps/api/src/models/finance.ts · indexes: `bookingId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `bookingId` | String | yes |  | `bookings` |
| `checks` | [Sub-document] | yes |  |  |
| `checks[].name` | String |  |  |  |
| `checks[].detail` | String |  |  |  |
| `firstSeenAt` | Date | yes |  |  |
| `lastSeenAt` | Date | yes |  |  |
| `resolvedAt` | Date |  |  |  |
| `_id` | ObjectId |  |  |  |

### referrals

Model `Referral` · apps/api/src/models/referral.ts · indexes: `referrerUserId`, `refereeUserId (unique)`, `referrerUserId+createdAt:-1`, `status`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `referrerUserId` | String | yes |  |  |
| `refereeUserId` | String | yes |  |  |
| `kind` | String | yes | b2b, b2c, c2c, c2v, sv |  |
| `status` | String |  | pending, qualified, rewarded, rejected |  |
| `coins` | Number | yes |  |  |
| `reason` | String |  |  |  |
| `qualifiedAt` | Date |  |  |  |
| `rewardedAt` | Date |  |  |  |
| `rejectedAt` | Date |  |  |  |
| `rejectionReason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### report_exports

Model `ReportExport` · apps/api/src/models/report-export.ts · indexes: `report`, `requestedBy`, `at:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `report` | String | yes |  |  |
| `params` | Mixed |  |  |  |
| `requestedBy` | String | yes |  |  |
| `role` | String | yes |  |  |
| `format` | String | yes | json, csv, pdf |  |
| `at` | Date | yes |  |  |

### sales_leads

Model `SalesLead` · apps/api/src/models/crm.ts · indexes: `status`, `mobile`, `cityId`, `ownerId`, `dupKey`, `nextFollowUpAt`, `createdAt:-1`, `converted.id`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `kind` | String | yes | vendor, advertiser |  |
| `status` | String |  | open, converted, lost |  |
| `stage` | String | yes |  |  |
| `stageAt` | Date | yes |  |  |
| `businessName` | String | yes |  |  |
| `contactName` | String | yes |  |  |
| `mobile` | String | yes |  |  |
| `email` | String |  |  |  |
| `cityId` | String | yes |  | `city_rollouts` |
| `area` | String |  |  |  |
| `areaId` | String |  |  |  |
| `categories` | [Mixed] |  |  |  |
| `industry` | String |  |  |  |
| `source` | String | yes | field_visit, phone, walk_in, referral, website, social_media, event, other |  |
| `campaign` | String |  |  |  |
| `expectedValue` | Number |  |  |  |
| `ownerId` | String | yes |  | `users` |
| `createdBy` | String | yes |  |  |
| `dupKey` | String | yes |  |  |
| `followUps` | [Sub-document] |  |  |  |
| `followUps[].followUpId` | String | yes |  |  |
| `followUps[].dueAt` | Date | yes |  |  |
| `followUps[].note` | String |  |  |  |
| `followUps[].status` | String |  | open, done, cancelled |  |
| `followUps[].outcome` | String |  |  |  |
| `followUps[].doneAt` | Date |  |  |  |
| `followUps[].by` | String | yes |  |  |
| `followUps[].doneBy` | String |  |  |  |
| `nextFollowUpAt` | Date |  |  |  |
| `consents` | [Sub-document] |  |  |  |
| `consents[].status` | String | yes | given, withdrawn |  |
| `consents[].version` | String | yes |  |  |
| `consents[].text` | String | yes |  |  |
| `consents[].name` | String | yes |  |  |
| `consents[].method` | String | yes | in_person, phone, written |  |
| `consents[].note` | String |  |  |  |
| `consents[].by` | String | yes |  |  |
| `consents[].at` | Date | yes |  |  |
| `lostReason` | String |  |  |  |
| `closedAt` | Date |  |  |  |
| `converted` | [Sub-document] |  |  |  |
| `converted[].type` | String | yes | vendor, inquiry |  |
| `converted[].id` | String | yes |  |  |
| `converted[].by` | String |  |  |  |
| `converted[].at` | Date | yes |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].by` | String |  |  |  |
| `history[].what` | String | yes |  |  |
| `history[].note` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### service_catalogue

Model `ServiceItem` · apps/api/src/models/partner-network.ts · indexes: `category+nameKey+unit (unique)`, `active+category`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `category` | String | yes | printing, execution, monitoring |  |
| `name` | String | yes |  |  |
| `nameKey` | String | yes |  |  |
| `unit` | String | yes | per_sqft, per_piece, per_site, per_visit, per_day, per_km, lump_sum |  |
| `spec` | String | yes |  |  |
| `active` | Boolean |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### service_work_orders

Model `ServiceWorkOrder` · apps/api/src/models/service-work-order.ts · indexes: `parentSwoId`, `issueId`, `cityIds`, `vendorId+createdAt:-1`, `bookingId+type`, `status+type+createdAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `type` | String | yes | design, printing, installation, site_condition, monitoring, maintenance |  |
| `status` | String | yes | issued, accepted, rejected, in_progress, completed, cancelled |  |
| `bookingId` | String | yes |  | `bookings` |
| `inventoryIds` | [Mixed] | yes |  | `inventory` |
| `vendorId` | String | yes |  | `vendors` |
| `partnerApplicationId` | String | yes |  |  |
| `instructions` | String |  |  |  |
| `dueDate` | Date |  |  |  |
| `creativeException` | [Sub-document] |  |  |  |
| `creativeException[].reason` | String |  |  |  |
| `creativeException[].by` | String |  |  |  |
| `creativeException[].at` | Date |  |  |  |
| `quantity` | Number |  |  |  |
| `parentSwoId` | String |  |  |  |
| `qc.result` | String |  | pending, passed, partial, failed |  |
| `qc.acceptedQty` | Number |  |  |  |
| `qc.rejectedQty` | Number |  |  |  |
| `qc.reprintSwoId` | String |  |  |  |
| `qc.note` | String |  |  |  |
| `qc.by` | String |  |  |  |
| `qc.at` | Date |  |  |  |
| `qc.photos` | [Mixed] |  |  |  |
| `dispatch` | [Sub-document] |  |  |  |
| `dispatch[].carrier` | String |  |  |  |
| `dispatch[].reference` | String |  |  |  |
| `dispatch[].note` | String |  |  |  |
| `dispatch[].by` | String |  |  |  |
| `dispatch[].at` | Date |  |  |  |
| `dispatch[].quantity` | Number |  |  |  |
| `delivery` | [Sub-document] |  |  |  |
| `delivery[].receivedBy` | String |  |  |  |
| `delivery[].damage` | String |  |  |  |
| `delivery[].note` | String |  |  |  |
| `delivery[].by` | String |  |  |  |
| `delivery[].at` | Date |  |  |  |
| `delivery[].photos` | [Mixed] |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].from` | String |  | issued, accepted, rejected, in_progress, completed, cancelled |  |
| `history[].to` | String | yes | issued, accepted, rejected, in_progress, completed, cancelled |  |
| `history[].by` | String | yes |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].reason` | String |  |  |  |
| `issueId` | String |  |  | `issues` |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |

### sessions

Model `Session` · apps/api/src/models/booking-cities.ts · indexes: `tokenHash (unique)`, `userId`, `expiresAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `tokenHash` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `issuedAt` | Date | yes |  |  |
| `expiresAt` | Date | yes |  |  |
| `lastSeenAt` | Date |  |  |  |
| `revokedAt` | Date |  |  |  |
| `reauthAt` | Date |  |  |  |
| `ip` | String |  |  |  |
| `device` | String |  |  |  |
| `_id` | ObjectId |  |  |  |

### shortlists

Model `Shortlist` · apps/api/src/models/availability.ts · indexes: `clientId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `clientId` | String | yes |  | `clients` |
| `items` | [Sub-document] |  |  |  |
| `items[].inventoryId` | String | yes |  | `inventory` |
| `items[].addedAt` | Date | yes |  |  |
| `items[]._id` | ObjectId |  |  |  |
| `_id` | ObjectId |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### site_gps

Model `SiteGps` · apps/api/src/models/site-gps.ts · indexes: `vendorId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `source` | String | yes | device, manual |  |
| `lat` | Number |  |  |  |
| `lng` | Number |  |  |  |
| `accuracyM` | Number |  |  |  |
| `capturedAt` | Date | yes |  |  |
| `capturedBy` | String | yes |  |  |
| `roadName` | String |  |  |  |
| `roadType` | String |  | highway, arterial, local, junction |  |
| `sideOfRoad` | String |  | left, right, median |  |
| `visibilityDistanceM` | Number |  |  |  |
| `fieldCheckedBy` | String |  |  |  |
| `fieldCheckedAt` | Date |  |  |  |
| `fieldCheckNote` | String |  |  |  |
| `fieldCheckedLat` | Number |  |  |  |
| `fieldCheckedLng` | Number |  |  |  |
| `waivedBy` | String |  |  |  |
| `waivedAt` | Date |  |  |  |
| `waiverNote` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### site_surveys

Model `SiteSurvey` · apps/api/src/models/survey.ts · indexes: `vendorId`, `inventoryId`, `cityId`, `status`, `surveyedBy`, `inventoryId+surveyDay (unique)`, `createdAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `inventoryId` | String |  |  | `inventory` |
| `site` | Mixed |  |  |  |
| `cityId` | String |  |  | `city_rollouts` |
| `status` | String | yes | draft, submitted, accepted, returned, cancelled |  |
| `surveyedBy` | String | yes |  |  |
| `surveyDay` | String | yes |  |  |
| `metWith` | String |  |  |  |
| `notes` | String |  |  |  |
| `gps` | [Sub-document] |  |  |  |
| `gps[].lat` | Number |  |  |  |
| `gps[].lng` | Number |  |  |  |
| `gps[].accuracyM` | Number |  |  |  |
| `gps[].at` | Date |  |  |  |
| `photos` | [Sub-document] |  |  |  |
| `photos[].fileId` | String | yes |  | `files` |
| `photos[].sha256` | String | yes |  |  |
| `photos[].pHash` | String |  |  |  |
| `photos[].kind` | String |  | day, night, near, far |  |
| `photos[].capturedAt` | Date |  |  |  |
| `photos[].at` | Date | yes |  |  |
| `submittedAt` | Date |  |  |  |
| `decidedBy` | String |  |  |  |
| `decidedAt` | Date |  |  |  |
| `reason` | String |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].by` | String | yes |  |  |
| `history[].what` | String | yes |  |  |
| `history[].note` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### files

Model `StoredFile` · apps/api/src/models/files.ts · indexes: `sha256`, `vendorId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `kind` | String | yes | kyc_document, inventory_photo, proof, payment_proof, creative, permit_document, vendor_logo, ownership_document, task_evidence, visit_photo, support_file, training_evidence |  |
| `mime` | String | yes |  |  |
| `size` | Number | yes |  |  |
| `sha256` | String | yes |  |  |
| `storagePath` | String | yes |  |  |
| `storage` | String |  | s3, mongo, disk |  |
| `encrypted` | Boolean | yes |  |  |
| `ownerUserId` | String | yes |  |  |
| `vendorId` | String |  |  | `vendors` |
| `originalName` | String |  |  |  |
| `uploadedAt` | Date |  |  |  |

### support_tickets

Model `SupportTicket` · apps/api/src/models/support.ts · indexes: `status`, `orgId`, `raisedBy`, `departmentId`, `assigneeId`, `cityId`, `relatedId`, `status+createdAt`, `createdAt:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `subject` | String | yes |  |  |
| `description` | String | yes |  |  |
| `category` | String | yes | account, kyc, listing, booking, work_order, proof, payment, technical, other |  |
| `priority` | String |  | normal, high, urgent |  |
| `status` | String | yes | open, assigned, escalated, resolved, closed, reopened |  |
| `source` | String | yes | vendor, client, staff |  |
| `orgId` | String |  |  |  |
| `raisedBy` | String | yes |  |  |
| `recordedForOrg` | Boolean |  |  |  |
| `departmentId` | String |  |  | `departments` |
| `assigneeId` | String |  |  |  |
| `cityId` | String |  |  | `city_rollouts` |
| `relatedId` | String |  |  |  |
| `firstResponseAt` | Date |  |  |  |
| `resolvedAt` | Date |  |  |  |
| `resolvedBy` | String |  |  |  |
| `resolution` | String |  |  |  |
| `closedAt` | Date |  |  |  |
| `closedBy` | String |  |  |  |
| `reopenCount` | Number |  |  |  |
| `reopenedAt` | Date |  |  |  |
| `escalationLevel` | Number |  |  |  |
| `escalatedTo` | [Mixed] |  |  |  |
| `escalatedAt` | Date |  |  |  |
| `responseAlertAt` | Date |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### system_events

Model `SystemEvent` · apps/api/src/models/booking-cities.ts

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `type` | String | yes | error, deploy, backup, restore |  |
| `detail` | Mixed |  |  |  |
| `at` | Date |  |  |  |
| `_id` | ObjectId |  |  |  |

### system_settings

Model `SystemSetting` · apps/api/src/models/settings.ts · indexes: `key (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `key` | String | yes |  |  |
| `value` | Mixed |  |  |  |
| `version` | Number |  |  |  |
| `effectiveFrom` | Date |  |  |  |
| `changedBy` | String | yes |  |  |
| `pendingValue` | Mixed |  |  |  |
| `pendingChangedBy` | String |  |  |  |
| `pendingReason` | String |  |  |  |
| `pendingRequestedAt` | Date |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### system_setting_history

Model `SystemSettingHistory` · apps/api/src/models/settings.ts · indexes: `key`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `key` | String | yes |  |  |
| `version` | Number | yes |  |  |
| `value` | Mixed | yes |  |  |
| `changedBy` | String | yes |  |  |
| `reason` | String | yes |  |  |
| `createdAt` | Date |  |  |  |

### tasks

Model `Task` · apps/api/src/models/task.ts · indexes: `status`, `assigneeId`, `reviewerId`, `createdBy`, `cityId`, `relatedId`, `dueAt`, `status+dueAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `title` | String | yes |  |  |
| `description` | String |  |  |  |
| `type` | String |  | general, vendor_visit, kyc_collection, site_survey, site_check, client_followup, installation_check, document |  |
| `priority` | String |  | low, normal, high, urgent |  |
| `status` | String | yes | created, assigned, accepted, in_progress, pending_information, submitted, under_review, rework_required, approved, completed, cancelled |  |
| `assigneeId` | String |  |  |  |
| `reviewerId` | String |  |  | `users` |
| `createdBy` | String | yes |  |  |
| `cityId` | String |  |  | `city_rollouts` |
| `relatedId` | String |  |  |  |
| `dueAt` | Date | yes |  |  |
| `evidenceNeeded` | Boolean |  |  |  |
| `evidence` | [Sub-document] |  |  |  |
| `evidence[].fileId` | String | yes |  | `files` |
| `evidence[].name` | String | yes |  |  |
| `evidence[].mime` | String | yes |  |  |
| `evidence[].note` | String |  |  |  |
| `evidence[].lat` | Number |  |  |  |
| `evidence[].lng` | Number |  |  |  |
| `evidence[].accuracyM` | Number |  |  |  |
| `evidence[].by` | String | yes |  |  |
| `evidence[].at` | Date | yes |  |  |
| `workedBy` | [Mixed] |  |  |  |
| `blockedReason` | String |  |  |  |
| `blockedAt` | Date |  |  |  |
| `submittedAt` | Date |  |  |  |
| `approvedBy` | String |  |  |  |
| `completedAt` | Date |  |  |  |
| `escalationLevel` | Number |  |  |  |
| `escalatedTo` | [Mixed] |  |  |  |
| `escalatedAt` | Date |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### task_activity

Model `TaskActivity` · apps/api/src/models/task.ts · indexes: `taskId+at`, `by+at:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `taskId` | String | yes |  | `tasks` |
| `at` | Date | yes |  |  |
| `by` | String |  |  |  |
| `type` | String | yes | created, assigned, status, comment, evidence, due, escalated, handover |  |
| `from` | String |  |  |  |
| `to` | String |  |  |  |
| `text` | String |  |  |  |
| `_id` | ObjectId |  |  |  |

### ticket_activity

Model `TicketActivity` · apps/api/src/models/support.ts · indexes: `ticketId+at`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `ticketId` | String | yes |  |  |
| `at` | Date | yes |  |  |
| `by` | String |  |  |  |
| `byStaff` | Boolean |  |  |  |
| `type` | String | yes | created, assigned, status, escalated, message |  |
| `from` | String |  |  |  |
| `to` | String |  |  |  |
| `toUser` | String |  |  |  |
| `text` | String |  |  |  |
| `internal` | Boolean |  |  |  |
| `files` | [Sub-document] |  |  |  |
| `files[].fileId` | String | yes |  | `files` |
| `files[].name` | String | yes |  |  |
| `files[].mime` | String | yes |  |  |
| `_id` | ObjectId |  |  |  |

### training_records

Model `TrainingRecord` · apps/api/src/models/training.ts · indexes: `topicId`, `vendorId`, `participantId`, `day`, `status`, `trainerId`, `cityId`, `day:-1`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `topicId` | String | yes |  | `training_topics` |
| `audience` | String | yes | vendor, staff |  |
| `vendorId` | String |  |  | `vendors` |
| `attendees` | [Mixed] |  |  |  |
| `participantId` | String |  |  | `users` |
| `day` | String | yes |  |  |
| `mode` | String | yes | in_person, phone, video, app |  |
| `status` | String | yes | scheduled, completed, missed, cancelled |  |
| `notes` | String |  |  |  |
| `trainerId` | String | yes |  | `users` |
| `cityId` | String |  |  | `city_rollouts` |
| `files` | [Sub-document] |  |  |  |
| `files[].fileId` | String |  |  | `files` |
| `files[].name` | String |  |  |  |
| `files[].mime` | String |  |  |  |
| `files[].by` | String |  |  |  |
| `files[].at` | Date |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].by` | String | yes |  |  |
| `history[].what` | String | yes |  |  |
| `history[].note` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### training_topics

Model `TrainingTopic` · apps/api/src/models/training.ts · indexes: `nameKey (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `name` | String | yes |  |  |
| `nameKey` | String | yes |  |  |
| `audience` | String | yes | vendor, staff |  |
| `description` | String |  |  |  |
| `active` | Boolean |  |  |  |
| `createdBy` | String | yes |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### two_factor_challenges

Model `TwoFactorChallenge` · apps/api/src/models/booking-cities.ts · indexes: `tokenHash (unique)`, `expiresAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `tokenHash` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `purpose` | String |  | login, setup |  |
| `attempts` | Number |  |  |  |
| `expiresAt` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |

### users

Model `User` · apps/api/src/models/booking-cities.ts · indexes: `email (unique)`, `mobile (unique)`, `referralCode (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `email` | String | yes |  |  |
| `mobile` | String | yes |  |  |
| `fullName` | String | yes |  |  |
| `passwordHash` | String | yes |  |  |
| `role` | String | yes | client, vendor, admin, growth_partner, finance, verifier, ops, auditor, founder, director, city_manager, field_executive |  |
| `vendorRole` | String |  | owner, manager, field, accounts |  |
| `isStaff` | Boolean |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |
| `status` | String |  | active, pending, suspended |  |
| `pendingAction` | [Sub-document] |  |  |  |
| `pendingAction[].type` | String | yes | role_change, suspend, reactivate, exit |  |
| `pendingAction[].targetRole` | String |  | client, vendor, admin, growth_partner, finance, verifier, ops, auditor, founder, director, city_manager, field_executive |  |
| `pendingAction[].targetCityIds` | [Mixed] |  |  |  |
| `pendingAction[].exit` | [Sub-document] |  |  |  |
| `pendingAction[].exit[].lastDay` | String |  |  |  |
| `pendingAction[].exit[].reason` | String |  |  |  |
| `pendingAction[].exit[].handoverTo` | String |  |  |  |
| `pendingAction[].reason` | String | yes |  |  |
| `pendingAction[].proposedBy` | String | yes |  |  |
| `pendingAction[].proposedAt` | Date | yes |  |  |
| `orgId` | String |  |  |  |
| `emailVerifiedAt` | Date |  |  |  |
| `mobileVerifiedAt` | Date |  |  |  |
| `failedLogins` | Number |  |  |  |
| `lockedUntil` | Date |  |  |  |
| `lastLoginAt` | Date |  |  |  |
| `createdBy` | String |  |  |  |
| `twoFactorEnabled` | Boolean |  |  |  |
| `twoFactorSecretEncrypted` | String |  |  |  |
| `twoFactorRecoveryCodes` | [Mixed] |  |  |  |
| `passwordResetTokenHash` | String |  |  |  |
| `passwordResetExpiresAt` | Date |  |  |  |
| `mustChangePassword` | Boolean |  |  |  |
| `emailVerificationTokenHash` | String |  |  |  |
| `emailVerificationExpiresAt` | Date |  |  |  |
| `mobileOtpHash` | String |  |  |  |
| `mobileOtpExpiresAt` | Date |  |  |  |
| `mobileOtpAttempts` | Number |  |  |  |
| `referralCode` | String |  |  |  |
| `referredByCode` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendors

Model `Vendor` · apps/api/src/models/booking-cities.ts · indexes: `userId (unique)`, `cityId`, `pan (unique)`, `kycStatus+onboarding.submittedAt`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `userId` | String | yes |  | `users` |
| `legalName` | String | yes |  |  |
| `pan` | String |  |  |  |
| `gstin` | String |  |  |  |
| `city` | String | yes |  |  |
| `cityId` | String |  |  | `city_rollouts` |
| `kycStatus` | String |  | pending, approved, rejected, suspended |  |
| `kycReason` | String |  |  |  |
| `approvedBy` | String |  |  |  |
| `approvedAt` | Date |  |  |  |
| `categories` | [Mixed] |  | media_owner, aggregator, execution_partner, agency, proposed_super_vendor, other |  |
| `business` | Mixed |  |  |  |
| `category` | Mixed |  |  |  |
| `territory` | Mixed |  |  |  |
| `execution` | Mixed |  |  |  |
| `sla` | Mixed |  |  |  |
| `declaration` | Mixed |  |  |  |
| `review` | Mixed |  |  |  |
| `onboarding.savedSteps` | Map |  |  |  |
| `onboarding.savedSteps.$*` | Date |  |  |  |
| `onboarding.submittedAt` | Date |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_activations

Model `VendorActivation` · apps/api/src/models/agreement.ts

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `active` | Boolean |  |  |  |
| `history` | [Sub-document] |  |  |  |
| `history[].action` | String | yes | activate, deactivate |  |
| `history[].by` | String | yes |  |  |
| `history[].at` | Date | yes |  |  |
| `history[].reason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_agreements

Model `VendorAgreement` · apps/api/src/models/agreement.ts · indexes: `vendorId`, `status+expiresOn`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `templateId` | String | yes |  | `agreement_templates` |
| `templateName` | String | yes |  |  |
| `templateVersion` | Number | yes |  |  |
| `body` | String | yes |  |  |
| `effectiveFrom` | String | yes |  |  |
| `expiresOn` | String | yes |  |  |
| `status` | String |  | issued, accepted, terminated |  |
| `issuedBy` | String | yes |  |  |
| `issuedAt` | Date | yes |  |  |
| `accepted` | [Sub-document] |  |  |  |
| `accepted[].by` | String |  |  |  |
| `accepted[].name` | String |  |  |  |
| `accepted[].at` | Date |  |  |  |
| `accepted[].ip` | String |  |  |  |
| `ended` | [Sub-document] |  |  |  |
| `ended[].by` | String |  |  |  |
| `ended[].at` | Date |  |  |  |
| `ended[].reason` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_bank

Model `VendorBank` · apps/api/src/models/vendor-kyc.ts · indexes: `vendorId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `vendorId` | String | yes |  | `vendors` |
| `accountName` | String | yes |  |  |
| `accountNoEnc` | String | yes |  |  |
| `accountLast4` | String | yes |  |  |
| `ifsc` | String | yes |  |  |
| `bankName` | String |  |  |  |
| `verifiedBy` | String |  |  |  |
| `verifiedAt` | Date |  |  |  |
| `_id` | ObjectId |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_documents

Model `VendorDocument` · apps/api/src/models/vendor-kyc.ts · indexes: `vendorId`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `vendorId` | String | yes |  | `vendors` |
| `type` | String | yes | pan, gst, business_registration, ownership_proof, municipal_permission, authorisation, address_proof, rate_card, cancelled_cheque, other |  |
| `fileId` | String | yes |  | `files` |
| `status` | String |  | uploaded, verified, rejected |  |
| `verifiedBy` | String |  |  |  |
| `verifiedAt` | Date |  |  |  |
| `uploadedBy` | String | yes |  |  |
| `_id` | ObjectId |  |  |  |
| `uploadedAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_payables

Model `VendorPayable` · apps/api/src/models/finance.ts · indexes: `vendorId`, `status`, `bookingId+vendorId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `bookingId` | String | yes |  | `bookings` |
| `vendorId` | String | yes |  | `vendors` |
| `base` | Number | yes |  |  |
| `gst` | Number | yes |  |  |
| `amount` | Number | yes |  |  |
| `paid` | Number |  |  |  |
| `status` | String |  | pending, due, partially_paid, paid, cancelled |  |
| `dueDate` | Date | yes |  |  |
| `_id` | ObjectId |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_profiles

Model `VendorProfile` · apps/api/src/models/vendor-profile.ts

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `displayName` | String |  |  |  |
| `about` | String |  |  |  |
| `contactPhone` | String |  |  |  |
| `contactEmail` | String |  |  |  |
| `website` | String |  |  |  |
| `cities` | [Mixed] |  |  |  |
| `logoFileId` | String |  |  |  |
| `updatedBy` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### vendor_users

Model `VendorUser` · apps/api/src/models/booking-cities.ts · indexes: `vendorId`, `userId`, `vendorId+userId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `vendorId` | String | yes |  | `vendors` |
| `userId` | String | yes |  | `users` |
| `role` | String | yes | owner, manager, field, accounts |  |
| `status` | String |  | active, suspended |  |
| `invitedBy` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |

### work_orders

Model `WorkOrder` · apps/api/src/models/booking-cities.ts · indexes: `bookingId`, `vendorId`, `status`, `campaignId`, `assignedUserId`, `cityIds`, `bookingId+vendorId (unique)`

| Field | Type | Required | Allowed values | Points to |
|---|---|---|---|---|
| `_id` | String | yes |  |  |
| `bookingId` | String | yes |  | `bookings` |
| `vendorId` | String | yes |  | `vendors` |
| `items` | [Sub-document] |  |  |  |
| `items[].inventoryId` | String | yes |  | `inventory` |
| `items[].vendorId` | String | yes |  | `vendors` |
| `items[].title` | String | yes |  |  |
| `items[].category` | String | yes |  |  |
| `items[].city` | String | yes |  |  |
| `items[].pricingUnit` | String | yes | per_month, per_day, per_slot, per_vehicle_month, per_sqft, per_impression_block |  |
| `items[].from` | Date | yes |  |  |
| `items[].to` | Date | yes |  |  |
| `items[].qty` | Number | yes |  |  |
| `items[].rate` | Number | yes |  |  |
| `items[].mediaRateVersion` | Number |  |  |  |
| `items[].billableUnits` | Number | yes |  |  |
| `items[].production` | Number | yes |  |  |
| `items[].installation` | Number | yes |  |  |
| `items[].media` | Number | yes |  |  |
| `items[].lineTotal` | Number | yes |  |  |
| `items[].vendorCost` | Number | yes |  |  |
| `items[].description` | String |  |  |  |
| `instructions` | String | yes |  |  |
| `creativeNote` | String |  |  |  |
| `creatives` | [Sub-document] |  |  |  |
| `creatives[].fileId` | String | yes |  | `files` |
| `creatives[].name` | String | yes |  |  |
| `creatives[].mime` | String | yes |  |  |
| `creatives[].size` | Number | yes |  |  |
| `creatives[].uploadedBy` | String | yes |  |  |
| `creatives[].uploadedAt` | Date | yes |  |  |
| `status` | String |  | scheduled, installed, inspection_due, completed, issue_raised, cancelled |  |
| `previousStatus` | String |  | scheduled, installed, inspection_due, completed, issue_raised, cancelled |  |
| `campaignId` | String |  |  | `campaigns` |
| `assignedUserId` | String |  |  |  |
| `issuedAt` | Date | yes |  |  |
| `issuedBy` | String | yes |  |  |
| `acknowledgedAt` | Date |  |  |  |
| `acknowledgedBy` | String |  |  |  |
| `createdAt` | Date |  |  |  |
| `updatedAt` | Date |  |  |  |
| `cityIds` | [Mixed] |  |  | `city_rollouts` |
