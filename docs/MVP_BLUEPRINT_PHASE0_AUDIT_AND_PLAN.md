# OOHRENA MVP — Phase 0 Audit & Master Implementation Plan (Blueprint v1.0)

**Date:** December 2026  
**Source of Truth:** `OOHRENA_MASTER_MVP_DEVELOPER_BLUEPRINT_v1.0.pdf` + `OOHRENA_MVP_ARCHITECTURE_DIAGRAMS.pdf`  
**Pilot Market:** Orai, Jalaun District, Bundelkhand Zone, Uttar Pradesh (data-driven territory node — zero hardcoded city logic)  
**Pilot Acceptance Goal:** Complete one real Orai client campaign end-to-end:  
`Client Brief → Discovery → Quotation → Booking → Printing (QC & Dispatch) → Installation → Three-Layer Verification → Finance Reconciliation → Client Digital Proof Report → Closure`

---

## 1. Phase 0: Existing System Audit Matrix (Code-Verified)

Following the Blueprint's **Audit-First Rule** (*Reuse Existing Systems. Avoid Duplicate Architecture. Preserve Existing Data. Build Only Verified Gaps*), every module was verified directly against `packages/shared`, `apps/api`, and `apps/web`.

| # | Blueprint Module | Current Status | Codebase Reality | Action Plan |
|---|---|---|---|---|
| 1 | Auth, Sessions, 2FA, CSRF, Encryption | **Existing & Tested** | `routes/auth.ts`, `middleware/auth.ts`, `lib/crypto.ts`, `lib/signed-url.ts` | **Reuse** |
| 2 | Append-Only Hash-Chained Audit Trail | **Existing & Tested** | `models/audit-log.ts`, `lib/audit.ts` (update/delete blocked) | **Reuse** |
| 3 | 16-Role RBAC & Granular Admin Roles | **Existing but Incomplete** | Only 8 roles exist (`client`, `vendor`, `admin`, `growth_partner`, `finance`, `verifier`, `ops`, `auditor`) | **Extend in Phase 1** |
| 4 | Partner Onboarding & Multi-Category Org Approval | **Existing but Incomplete** | Full 8-step wizard exists, but lacks `media_vendor`, `printing_partner`, `monitoring_partner` & separate per-category approvals | **Extend in Phase 1** |
| 5 | Media Owner vs Media Vendor Authorization Letters | **Not Built** | `Inventory.ownership` is an enum only; no Owner-to-Vendor authorization entity with validity dates & All Clear authority | **Build in Phase 1** |
| 6 | 5-Level Territory Hierarchy (`State→Zone→District→City→Area`) | **Existing but Incomplete** | `LocationMaster` has 3 levels (`State → District → City`); missing `Zone` and `Area` | **Extend in Phase 1** |
| 7 | Inventory Approval vs Availability & Permit Expiry | **Existing but Incomplete** | `status` + `dataType` (`DEMO`/`VERIFIED`) & `availabilityRev` lock exist, but `permit.validTo` & independent `availabilityStatus` missing from schema | **Extend in Phase 1** |
| 8 | 4-Level Immutable Rate Card Versioning | **Not Built** | Only single `rate` + `indicativePrice` on `Inventory`; no immutable 4-level history (`Partner Base → Negotiated → Approved Procurement → Client Selling`) | **Build in Phase 1** |
| 9 | Client Campaign Brief & Discovery / Shortlist | **Existing & Tested** | `routes/leads.ts`, `routes/inventory.ts`, `Shortlist`, `marketplace.tsx` | **Extend in Phase 2** (expanded brief fields) |
| 10 | Immutable Quote Versioning (`V1, V2…`) | **Existing & Tested** | `services/quotes.ts`, `models/booking.ts` (server-side pricing + PDF) | **Reuse** |
| 11 | Transaction-Safe Booking & Hold Expiry | **Existing & Tested** | `services/availability.ts` (`withTransaction` + `availabilityRev` bump) | **Extend in Phase 2** (add `Idempotency-Key`) |
| 12 | 10-Type Linked Work Order Engine | **Not Built** | `WorkOrder` has unique `{ bookingId, vendorId }` (only 1 generic WO per vendor) | **Build in Phase 2** |
| 13 | Printing, QC (Partial Reject → Reprint) & Dispatch | **Not Built** | No printing batch, QC inspection, partial reprint WO, or dispatch handoff | **Build in Phase 2** |
| 14 | Three-Layer Verification Engine (L1 / L2 / L3) | **Not Built** | Single-layer `Proof` (`before`/`periodic`/`after`); missing L1 photo counts & GPS tolerance, L2 Owner All Clear (no hash reuse, no auto-clear, overdue escalation), L3 Independent Monitoring (conflict-of-interest guard) | **Build in Phase 3** |
| 15 | Exception Tickets & Corrective Work Orders | **Existing but Incomplete** | `Issue` pauses WO, but does not spawn Corrective WOs preserving proof history or block Final Verification | **Extend in Phase 3** |
| 16 | Versioned Digital Proof Report & Client Acceptance | **Existing but Incomplete** | `services/reports.ts` builds live PDF/CSV, but not versioned/immutable, does not block/stamp `INCOMPLETE`, no Client Acceptance | **Extend in Phase 3** |
| 17 | Manual Finance, Maker-Checker & Reconciliation | **Existing but Incomplete** | Invoices, Payments, Payables, Credit Notes & Reconciliation work; missing duplicate UTR block, category-wise payables, real OOHRENA GST/bank settings | **Extend in Phase 4** |
| 18 | Background Jobs & Notifications | **Existing but Incomplete** | Distributed-lock `JobRunner` works; `permit_expiry_check`, `reverify_reminder`, `sla_monitor`, `reconciliation` need wiring to real fields & escalations | **Extend across Phases 1–4** |

### Explicitly Out of Scope for MVP (Future Scope)
- Online payment gateways, automated payouts, escrow/split settlement (manual entry & reconciliation in MVP)
- Native iOS / Android apps (responsive mobile web only)
- Automated AI image verification (manual Admin review only)
- Automatic All Clear on silence (**strictly forbidden** by Rule #9)
- DOOH ad-server scheduling & white-labelling

---

## 2. Locked Defaults for Open Decisions (Blueprint Appendix P: D-01 to D-14)

Until the Product Owner updates any value in Admin Settings, the system runs on these Blueprint-recommended defaults:

| ID | Decision Topic | Locked MVP Default | Configurable? |
|---|---|---|---|
| D-01 | Quote issuer | Central Admin / Campaign Manager (with Procurement-approved rates) | Via RBAC |
| D-02 | Booking confirmation conditions | Client approval of immutable quote version + all site holds confirmed | Enforced in API |
| D-03 | Temporary inventory hold duration | **48 hours** (`hold.payment_window_h`) | Admin Settings |
| D-04 | Cancellation & refund fee schedule | 30+d: 10%, 15–29d: 25%, 7–14d: 50%, <7d: 100% (Credit Note issued) | Shared policy |
| D-05 | Partner contact visibility | Hidden from Client until Admin release; Client pricing hidden from Partners | Enforced in API |
| D-06 | Layer 2 All Clear submitter | Media Owner, OR Media Vendor **only with Admin-approved active `OAZ` authority (`canSubmitAllClear: true`)** | Enforced in API |
| D-07 | Layer 2 All Clear submission window | **10 days** default (configurable 7–15 days); overdue triggers reminders + escalation + exception (NEVER auto-clear) | Admin Settings |
| D-08 | When Layer 3 Monitoring is mandatory | Campaign value threshold or client-contracted flag on Booking/Campaign | Campaign flag |
| D-09 | GPS tolerance for proof photos | **100 meters** from site coordinates (`gps.tolerance_m`) | Admin Settings |
| D-10 | Final campaign closure rule | All required verification layers verified + zero open mandatory exceptions + proof report issued | Enforced in API |
| D-11 | Admin override authority | **Super Admin (`admin`) only**, mandatory reason (≥5 chars), permanent `Override` + `AuditLog` | Enforced in API |
| D-12 | Tax / GST / TDS billing details | Configurable OOHRENA Supplier GSTIN, State Code (UP `09` for Orai), Bank Details — **requires CA sign-off before live billing** | Admin Settings |
| D-13 | Proof photo freshness limit | Max **30 days** (`proof.max_age_days`), server upload timestamp authoritative | Admin Settings |
| D-14 | Date range convention | Inclusive calendar days (`YYYY-MM-DD`, UTC midnight, IST "today") | Shared (`availability.ts`) |

---

## 3. Phased Implementation Roadmap

### Phase 1 — Governance Foundation (Current Sprint)
**Deliverables:**
1. **16-Role RBAC Matrix (`packages/shared/src/roles.ts`)**:
   - Preserve all 8 existing roles (`admin`, `finance`, `verifier`, `ops`, `auditor`, `client`, `vendor`, `growth_partner`) for 100% backward compatibility.
   - Add granular Blueprint Admin roles: `partner_manager`, `media_manager`, `procurement_manager`, `campaign_manager`, `printing_manager`, `execution_manager`, `monitoring_manager`, `support_staff`.
   - Enforce maker-checker on staff role changes/suspensions and strict Admin vs Finance separation.
2. **Multi-Category Partner Profiles & Independent Approvals (`vendor.ts`, `foundation.ts`, `vendors.ts`, `admin-vendors.ts`)**:
   - Support all Blueprint partner categories: `media_owner`, `media_vendor`, `printing_partner`, `execution_partner`, `monitoring_partner` (plus legacy `aggregator`, `agency`, `other`).
   - Add `categoryApprovals[]` on `Vendor` so one organization can apply for multiple partner categories and Admin/Partner Manager approves, rejects, or suspends each category independently with audit logging.
3. **5-Level Territory Hierarchy (`geo.ts`, `location-master.ts`, `locations.ts`, `LocationMasters.tsx`)**:
   - Upgrade from `State → District → City` to `State → Zone → District → City/Town → Area`.
   - Built-in regional Zone mapping (including **UP → Bundelkhand → Jalaun → Orai**) plus Admin CRUD for custom Zones and Areas.
4. **Media Owner vs Media Vendor Authorization Letters (`governance.ts`, `models/governance.ts`, `routes/governance.ts`)**:
   - New `OAZ-YYYY-XXXXXX` entity capturing Owner details, Authorized Vendor ID, asset scope, `canListInventory`, `canSubmitAllClear`, `validFrom`, `validTo`, supporting document file, and Admin approval/revocation workflow.
   - Exported `hasActiveAllClearAuthority()` guard for Phase 3.
5. **Asset Permits & Independent Availability (`inventory.ts`, `models/inventory.ts`, `job-runner.ts`)**:
   - Add structured `permit` subdocument (`authorityName`, `permitNumber`, `validFrom`, `validTo`, `status`, `documentFileId`), `zone`, `area`, `ownerAuthorizationId`, `availabilityStatus`, and `reverifyAt` on `Inventory`.
   - Wire `permit_expiry_check` background job and `GET /api/v1/admin/inventory/expiring-permits`.
6. **Immutable 4-Level Rate Card Versioning (`governance.ts`, `models/governance.ts`, `routes/governance.ts`)**:
   - New `RTV-YYYY-XXXXXX` versioned rate card supporting both inventory assets and partner service rate cards.
   - Tracks `partnerBaseRate`, `negotiatedRate`, `approvedProcurementRate`, `clientSellingRate` (all immutable after creation).
   - Strict confidentiality: Vendors/Partners never see `clientSellingRate` or margin; Clients cannot access procurement rate cards.
7. **Admin Governance UI & Automated Tests**:
   - Updated `UserManagement.tsx` (16 roles), `LocationMasters.tsx` (5-level territory), and new Admin `Governance` tab (`GovernancePanel.tsx`) covering Partner Category Approvals, Owner Authorizations, 4-Level Rate Cards, and Expiring Permits.
   - Full API + shared unit tests covering happy paths, RBAC denials (403), object isolation (404), invalid transitions (409), and immutability.

### Phase 2 — Campaign Operations & Printing/QC/Dispatch Pipeline
1. **10-Type Linked Work Order Engine**: Replace single `{ bookingId, vendorId }` constraint with typed linked WOs (`media_booking`, `design`, `printing`, `qc`, `dispatch`, `installation`, `owner_all_clear`, `independent_monitoring`, `corrective_action`, `maintenance`), linked via `parentWorkOrderId` and `campaignId`.
2. **Printing, QC & Dispatch Module**: Print spec sheet & batch records, QC inspection (pass / partial reject → auto-creates Reprint WO), Dispatch manifest (blocks dispatching rejected/uninspected quantities), delivery confirmation to Execution Partner.
3. **Booking Idempotency & Expanded Client Brief**: `Idempotency-Key` header support on booking confirmation & payment recording; expanded 15-section Client Campaign Brief fields.
4. **Printing & Execution Partner Workspace UI**: Dedicated tabs for Print/QC/Dispatch partners and Execution partners.

### Phase 3 — Three-Layer Verification, Exceptions & Digital Proof Report
1. **Layer 1 (Installation Proof)**: Enforce minimum 2 before + 3 after photos per site, configurable GPS tolerance (100m), SHA-256 photo dedup, server vs device timestamp validation, checklist.
2. **Layer 2 (Media Owner / Authorized Vendor All Clear)**: Dedicated All Clear submission workflow, hard check blocking reuse of Layer 1 SHA-256 photo hashes, `hasActiveAllClearAuthority()` check for Media Vendors, 7–15 day SLA window, automated overdue reminders + escalations + exception ticket (**never auto-clear on silence**).
3. **Layer 3 (Independent Monitoring)**: Separate inspection workflow + hard **Conflict-of-Interest block** preventing the installer org from acting as sole independent verifier on the same asset.
4. **Exceptions & Corrective Work Orders**: Open mandatory exceptions block Admin Final Verification; Corrective WOs link to original proofs without overwriting/deleting history.
5. **Versioned Digital Proof Report & Client Acceptance**: Immutable report versions (`v1, v2…`), generated strictly from real DB records, blocked or stamped `INCOMPLETE` when mandatory layers/exceptions are pending, plus Client Digital Acceptance record.

### Phase 4 — Finance Hardening, Hosting & Orai Pilot UAT
1. **Finance Hardening**: Unique index/check blocking duplicate UTR/payment references, Partner Category-wise Payables (Media, Printing, Execution, Monitoring), CA-verified OOHRENA supplier GSTIN/state/bank settings (removing placeholder hardcoded values).
2. **Background Jobs Completion**: Wire `reconciliation`, `score_compute`, `sla_monitor`, and `all_clear_overdue` escalation jobs.
3. **Deployment & Security Verification**: MongoDB Atlas replica set, API + Web deployment, GridFS/S3 storage verification, backup-restore drill.
4. **QA & Orai Pilot UAT**: Execute 60 acceptance tests (`T-001`..`T-060`) and complete the 15-step Orai Pilot walkthrough end-to-end.

---

## 4. Security & Governance Safeguards (Applied Across All Phases)
- **Server-Side RBAC & Isolation:** Every endpoint validates authentication, permission matrix, and object ownership (returning `404` for unauthorized foreign IDs to prevent enumeration).
- **Strict Input Validation:** All request bodies and query parameters validated via strict Zod schemas in `packages/shared`; NoSQL operator injection prevented by typed schemas.
- **Immutability & Confidentiality:** Rate card pricing fields and audit logs are immutable at the schema level; client selling rates and margins are stripped from partner responses, and procurement costs are stripped from client responses.
- **Auditability & Maker-Checker:** Every approval, rejection, revocation, override, rate version, and role change records an append-only hash-chained `AuditLog` entry with actor, role, before/after state, and mandatory reason.
