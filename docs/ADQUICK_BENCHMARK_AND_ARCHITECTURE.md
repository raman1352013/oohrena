# OOHRENA — AdQuick Benchmark & Indian Market Implementation

Response to the Director's note *"AdQuick Benchmark & Indian Market Implementation Direction"* (Dec 2026).
Status as of 4 Dec 2026, branch `feat/official-partner-applications`.

**Ground rules this document follows**

- Learn from AdQuick's **workflows**, never copy its interface, names or features 1:1.
- **Do not modify VBCC; build on it.** Every new module links to the existing `Vendor` and `Inventory` records.
- **Official Partner = Verified Service Provider.** It is never granted by vendor registration.
- **MVP Ready = one real campaign completed end-to-end in Orai** (see §7, test MVP-E2E-01).
- Product philosophy, in order: Build Vendor Utility → Build Client Trust → Enable Transactions → Prove Revenue → Scale the Ecosystem.

About the AdQuick facts below: they come from AdQuick's own public pages (products, vendors and enterprise pages) and
from trade press. They are company-reported and were not tested hands-on. Re-check them before quoting them externally.

---

## 1. AdQuick vs OOHRENA — feature gap analysis

**What AdQuick does (public description)**
- **Advertiser side.** Map-based planning across inventory from 1,500+ media owners. Users compare by price, location
  and demographics, and add points of interest and heatmaps. Self-serve buying ("AdQuick Go") and managed campaigns.
- **Vendor side.** Media owners run inventory, availability, holds, contracts and proof of posting in one system.
- **Measurement.** Conversion tracking, device-ID passback and causal lift studies. Retargeting of people exposed to OOH.
- **Programmatic and enterprise.** A DSP for digital OOH, an open API, roles and permissions, and a Slack integration.

**What India needs that AdQuick does not centre on**

| Need | Why |
|---|---|
| Very small vendors | Many own 1–20 sites, run on WhatsApp, and have no IT. |
| Fragmented production | Printing, installation and monitoring are separate local businesses, not the media owner. |
| GST | GST invoices are compulsory; CGST+SGST vs IGST depends on place of supply. |
| City permissions | Municipal permission and its expiry date are tracked per site. |
| Proof | Trust is low, so three-layer proof is needed. |
| Language and device | Hindi and English, mobile-first. |

| Capability area | AdQuick (public) | OOHRENA today | Gap / action |
|---|---|---|---|
| Inventory discovery (map, filters, compare) | Yes | **Existing**: map + list, city/PIN/GPS radius, compare, shortlist | Add audience/POI layers later (Phase 2). |
| Inventory management by vendor | Yes | **Existing** (VBCC): listings, CSV import, photos, availability calendar | Excel (.xlsx) upload, maintenance log (§2). |
| Holds and conflict control | Yes | **Existing**: transactional 48 h holds, exactly-one-wins, vendor confirmation | — |
| Contracts / proposals | Yes | **Existing**: versioned quotations `QT-…-V1`, approve/reject/revise | Vendor-side cost proposal (D1). |
| Vendor lead pipeline | Yes (receives RFPs) | **Partial**: vendor sees requests and holds | Vendor inquiry pipeline view (§2). |
| Proof of posting | Yes | **Existing**: GPS/time-stamped proofs, admin verify | **Proposed**: three-layer verification (L1/L2/L3). |
| Production (print / install) network | Coordinated by managed service | **In development**: Official Partner applications (P-1 built) | P-2…P-7 typed work orders, rate cards, QC. |
| Independent monitoring | Not a public feature | **In development**: monitoring partner category exists | P-10 monitoring work orders. |
| Measurement / attribution | Conversion tracking, lift studies | Not built | **Phase 2** (out of MVP scope, AGENTS rule 13). |
| Programmatic DOOH / DSP | Yes | Not built | **Phase 2**. |
| Payments | Online | **Existing**: manual receipts, proof file, maker-checker | Gateway is Phase 2 (founder D2). |
| GST invoices, credit notes | Not India-specific | **Existing**: `TXI-`, `CRN-`, SAC 998361 | — |
| Commission and settlement | Platform margin | **Partial**: platform fee line, payables | Commission slabs (20 %/15 %, configurable) and `STL-` settlements. |
| Roles, audit trail | Enterprise roles | **Existing**: RBAC matrix, append-only audit log, 2FA | — |
| Disputes | — | **Partial**: issue tracker | Dispute workflow on top of issues. |
| City-wise rollout | — | **Existing**: city status Inactive/Internal/Pilot/Public | — |
| Hindi UI | — | Not built | Externalise text, add Hindi (P1). |
| WhatsApp onboarding and notifications | — | **Partial**: WhatsApp as lead source; notification templates | Needs a WhatsApp Business API provider (owner account). |
| Open API / integrations | Yes | Internal REST API only | Phase 2. |

---

## 2. Feature classification — Existing / In development / Proposed

"Existing" means built and covered by API tests in this repository. "In development" means partly built or on an open
branch. "Proposed" means not started.

### 2.1 Vendor Business Control Center (VBCC) — foundation, do not modify

| Feature | Status |
|---|---|
| Vendor registration, onboarding wizard, KYC documents (encrypted), bank (masked) | Existing |
| Inventory management, 9 categories, `INV-<CAT>-` IDs, review on critical edits | Existing |
| Bulk upload | Existing (CSV with row errors) · **Proposed:** .xlsx upload |
| Asset-wise pricing | Existing (vendor rate, private) |
| Availability calendar, blocks, holds, conflict prevention | Existing |
| Asset maintenance log (damage, repair, light outage) | **Proposed** — new `AssetMaintenance` collection linked by `inventoryId`; no change to `Inventory` |
| Vendor inquiry / lead pipeline | Partial (requests + holds) · **Proposed:** pipeline board |
| Business reports, utilisation, revenue | Partial (scorecard, payables) · **Proposed:** occupancy % per asset |
| Compliance documents (municipal permission, expiry) | Partial (permission doc type) · **Proposed:** expiry tracking + reminders |

### 2.2 Client Campaign Control Center (CCCC)

| Feature | Status |
|---|---|
| Campaign brief, media discovery, shortlist, compare | Existing (brief = inquiry `LD-`; decision C02 open) |
| Request for quotation, quotation versions | Existing |
| Booking, payment upload, campaign tracking (5-stage stepper) | Existing |
| Site-wise installation proof and monitoring | Existing (L1 proofs) · **Proposed:** L2 All Clear, L3 monitoring |
| Final campaign report | Existing (JSON/CSV/PDF) · **Proposed:** Client Campaign Completion & Digital Proof Report with all three layers |

### 2.3 Admin Control Tower

| Feature | Status |
|---|---|
| Vendor and asset verification | Existing |
| Inquiry and quotation management | Existing |
| Booking and transaction control | Existing |
| Vendor assignment | Existing (approved vendors only) |
| Service partner management | **In development** — P-1 Official Partner applications, P-2 site owner vs vendor, P-3 service catalogue, P-4 four-level rate cards and P-5 quote lines from approved rate versions **built**; P-6…P-10 proposed |
| Payment, commission, settlement | Payments Existing · commission slabs + `STL-` settlements **Proposed** |
| Audit trail | Existing (append-only) |
| Dispute management | Partial (issues) · **Proposed:** dispute record with resolution and refund link |
| City rollout control | Existing |

### 2.4 Indian market adaptation

| Feature | Status |
|---|---|
| Mobile-first screens | Existing (every screen checked at phone width) |
| Simple onboarding | Existing (8-step wizard; restructuring proposal pending founder answer) |
| Hindi + English | **Proposed** (text externalisation first) |
| WhatsApp-assisted onboarding and notifications | **Proposed** — needs WhatsApp Business API account owned by OOHRENA |
| GST-ready quotation and invoice | Existing |
| City permission and compliance tracking | Partial · **Proposed** expiry tracking |
| Small vendors and large media owners | Existing (same VBCC; team sub-roles for large owners) |
| Flexible pricing (monthly, 15-day minimum, slots, per-vehicle) | Existing |

### 2.5 Technical architecture

| Feature | Status |
|---|---|
| One centralised backend (`/api/v1`), one database | Existing |
| Role-based access + object-level checks (404 for others' records) | Existing |
| Data isolation (vendor sees own, client sees own, partner sees own) | Existing for vendors/clients · partners: built for applications, needed for typed work orders |
| Common transaction engine (MongoDB transactions, `availabilityRev`) | Existing |

---

## 3. Screen-wise user journeys

### 3.1 Vendor (VBCC)
1. **Sign up** (mobile + email) → **Onboarding wizard** (business, category, territory, execution, SLA, documents, bank, declaration).
2. **KYC** pending → Admin approves → **Inventory**: add listing / CSV upload → listing review → Live.
3. **Requests**: hold confirmations for on-request sites → confirm/decline.
4. **Work Orders** → upload installation proof → issue reporting.
5. **Finances**: payables, payouts · **Wallet** (referral coins) · **Team** (sub-roles).
6. **Official Partner** (new): apply for Printing / Execution / Monitoring → capability, rate card, documents → submit → status.

### 3.2 Official Partner (new, on top of VBCC)
1. Vendor → *Official Partner* tab → **Apply** for a category → Draft.
2. Fill **capability**, **rate card** (private), upload **evidence** → **Submit**.
3. If Admin asks for documents → edit → resubmit (rate card version increases).
4. On **Active**: receives typed work orders for that category only (P-6), executes, uploads proof.

### 3.3 Client (CCCC)
1. Browse marketplace (city status Public; Pilot when signed in) → filter / map → listing detail.
2. Shortlist → compare → **Send inquiry** (`LD-`).
3. Receives **quotation** (`QT-…-V1`) → approve / reject / request revision.
4. **Booking** (`BK-`) → upload payment proof → campaign stepper.
5. **Proof gallery** (verified proofs only) → **final report** download.

### 3.4 Admin Control Tower
1. **Inbox** → review inquiry → assign vendors → build quotation → release.
2. **Bookings** → create booking after all sites confirmed → work orders.
3. **Proofs** → verify / reject with reason · **Issues** → resolve.
4. **Vendors** → KYC review · **Listings** → asset review · **Official Partners** → checks → approve → activate.
5. **Cities** → rollout status · **System / Reports / Audit**.

### 3.5 Finance
Payments queue → verify (maker-checker) → invoices / credit notes → vendor payables → reconciliation export.

---

## 4. Database entities and API architecture

One Express API (`/api/v1`), one MongoDB replica set, shared zod contracts (`packages/shared`), and IDs from `nextId()`.

### 4.1 Entities

| Entity (collection) | ID | Owner module | Links |
|---|---|---|---|
| User (`users`) | `USR-` | Security | role, orgId |
| Vendor (`vendors`) | `VND-` | **VBCC** | userId, KYC, onboarding |
| VendorUser | `VNU-` | VBCC | vendor team sub-role |
| VendorDocument, VendorBank | — | VBCC | vendorId (encrypted files / account no.) |
| Inventory (`inventory`) | `INV-<CAT>-` | **VBCC** | vendorId, availabilityRev |
| Hold / Block, AvailabilityRequest | — | Availability | inventoryId, quote |
| Client | `CLT-` | Client | userId |
| Lead (inquiry / brief) | `LD-YYYY-` | CCCC / Admin | clientId, shortlist |
| Quote | `QT-YYYY-…-Vn` | Quotation | leadId, items, totals |
| Booking | `BK-YYYY-` | Booking | quote version |
| WorkOrder | `WO-YYYY-` | Execution | bookingId, vendorId |
| Campaign | `CMP-YYYY-` | Execution | bookingId |
| Proof | `PRF-YYYY-` | Execution | workOrderId, file, GPS |
| Issue | `ISS-YYYY-` | Execution | campaign / WO |
| Payment | `PAY-YYYY-` | Finance | booking, proof file, verifier |
| TaxInvoice / CreditNote | `TXI-` / `CRN-` | Finance | booking |
| AuditLog | — | All | append-only |
| CityRollout | `CTY-` | Admin | city status history |
| **OfficialPartnerApplication** | `OPA-YYYY-` | **Partner network (built)** | vendorId, category, capability, rateCard vN, checks |
| ServiceItem | `SVC-` | Partner network P-3 (built) | category, unit, spec |
| RateCard (4 levels, versioned) | `RTC-` | P-4 (built) | applicationId, itemId, versions[] with offers |
| AssetOwnership | = inventoryId | P-2 (built) | listing vendor, owner, All Clear party |
| TypedWorkOrder (print / install / monitor) | `WO-` + type (proposed) | P-6 | bookingId, partner applicationId |
| AllClearReport | `ACR-` (proposed) | P-9 | inventoryId, campaign, owner |
| MonitoringReport | `MON-` (proposed) | P-10 | monitoring WO, outcome (10 outcomes incl. "Unable to Verify") |
| Settlement | `STL-` (proposed) | Finance | payables, payouts, commission |
| CommissionSlab (versioned setting) | — (proposed) | Finance | effective dates, maker-checker |
| AssetMaintenance | `MNT-` (proposed) | VBCC extension (new collection) | inventoryId |

### 4.2 API surface (by router)

| Prefix | Purpose | Status |
|---|---|---|
| `/auth`, `/me`, `/consents` | sign-in, sessions, 2FA, OTP | Existing |
| `/vendors/me/*` | VBCC: onboarding, KYC, bank, inventory, team, payables | Existing |
| `/inventory`, `/public`, `/geo` | catalogue, search, compare, vendor profile | Existing |
| `/holds`, `/availability-requests` | holds and vendor confirmation | Existing |
| `/leads`, `/shortlists`, `/quotes`, `/bookings` | inquiry → quote → booking | Existing |
| `/work-orders`, `/proofs`, `/issues`, `/files` | execution and evidence | Existing |
| `/finance/*` | payments, invoices, payables, reconciliation | Existing |
| `/reports/*` | report exports | Existing |
| `/admin/*` | control tower, vendors, listings, cities, users, settings, jobs | Existing |
| **`/official-partners/me/applications`** | partner apply, edit, documents, submit | **Built** |
| **`/admin/official-partners`** | partner queue, checks, decisions | **Built** |
| `/service-catalogue`, `/rate-cards`, `/asset-ownership` | P-3 / P-4 / P-2 | **Built** |
| `/partner-work-orders/*` | P-6 typed work orders for active partners | Proposed |
| `/all-clear/*`, `/monitoring/*` | P-9 / P-10 | Proposed |
| `/finance/settlements`, `/admin/commission` | `STL-`, slabs | Proposed |

Every route checks the role permission (`requirePermission`) and object ownership, validates input with shared zod,
audits critical actions and uses transactions where several documents change.

---

## 5. State diagrams

### 5.1 Availability (per inventory, per day)

```mermaid
stateDiagram-v2
  [*] --> Free
  Free --> Held: quote released (managed site)
  Free --> PendingVendor: quote released (on-request site)
  PendingVendor --> Held: vendor confirms
  PendingVendor --> Declined: vendor declines
  Held --> Booked: booking created (transaction, availabilityRev++)
  Held --> Expired: 48 h lapse
  Held --> Released: quote rejected / superseded
  Free --> Blocked: vendor/admin block
  Blocked --> Free: unblock
  Booked --> Released: booking cancelled
  Declined --> [*]
  Expired --> Free
  Released --> Free
```

### 5.2 Booking

```mermaid
stateDiagram-v2
  [*] --> Draft: quote approved + all sites confirmed
  Draft --> Confirmed
  Draft --> Cancelled
  Confirmed --> Live: campaign start / installation proof
  Confirmed --> Cancelled: cancellation fee schedule
  Live --> Completed: end date passed + proofs
  Completed --> Closed: Admin final verification + report
```

### 5.3 Payment (maker-checker)

```mermaid
stateDiagram-v2
  [*] --> Unverified: recorded with proof file
  Unverified --> Unverified: edit (PaymentHistory row)
  Unverified --> Verified: Finance (not the recorder)
  Unverified --> Rejected: Finance, reason required
  Verified --> [*]
  Rejected --> [*]
```

### 5.4 Official Partner application (built)

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted: capability + rate card + required documents
  Submitted --> UnderReview
  Submitted --> Rejected
  UnderReview --> DocumentsRequired: reason
  DocumentsRequired --> Submitted: vendor edits (rate card vN+1)
  UnderReview --> Approved: KYC + capability + rate card verified, vendor KYC approved (Admin)
  UnderReview --> Rejected: reason (Admin)
  Approved --> Active: Admin activates
  Approved --> Rejected
  Active --> Suspended: reason
  Suspended --> Active
  Active --> Deactivated: reason
  Suspended --> Deactivated: reason
```

### 5.5 Campaign execution with three-layer verification (target)

```mermaid
stateDiagram-v2
  [*] --> CreativeApproved
  CreativeApproved --> Printing: print WO to Active Printing Partner
  Printing --> QC
  QC --> Printing: QC failed (reason)
  QC --> Dispatched
  Dispatched --> Installed: L1 installation proof (Execution Partner)
  Installed --> AllClear: L2 owner/vendor All Clear (7–15 days window)
  AllClear --> Monitored: L3 independent monitoring
  Monitored --> Exception: mismatch / Unable to Verify
  Exception --> Installed: corrective action + new proof
  Monitored --> AdminVerified
  AdminVerified --> ReportIssued: Client Campaign Completion & Digital Proof Report
```

---

## 6. Phase-wise development cost and timeline

**Assumptions (replace with real quotes).** The team is 2 full-stack developers, 1 QA (part-time) and 1 designer
(part-time). At an assumed blended ₹1.5–2.5 lakh per person-month, cost per person-week is about ₹35k–60k. Estimates
start from the current codebase.

| Phase | Scope | Effort (person-weeks) | Calendar | Indicative cost |
|---|---|---|---|---|
| A. Partner network core ✅ built | P-2 owner vs vendor, P-3 service catalogue, P-4 four-level rate cards | 6–8 | 3–4 weeks | ₹2.1–4.8 L |
| B. Production flow | P-5 quote lines from rate versions, P-6 typed work orders, P-7 creative → print → QC → dispatch | 8–10 | 4–5 weeks | ₹2.8–6.0 L |
| C. Three-layer verification | P-8 L1 before/after + flags, P-9 All Clear, P-10 monitoring, exceptions, Admin final verification | 8–10 | 4–5 weeks | ₹2.8–6.0 L |
| D. Final report + finance | Client Campaign Completion & Digital Proof Report, commission slabs, `STL-` settlements | 5–6 | 3 weeks | ₹1.8–3.6 L |
| E. Orai real-campaign run | MVP-E2E-01 with real vendors, partners and one client; fixes | 3–4 | 2–3 weeks | ₹1.1–2.4 L |
| F. Indian adaptation | Hindi UI, WhatsApp Business notifications, .xlsx upload, permission expiry tracking, maintenance log | 6–8 | 3–4 weeks (parallel with C/D) | ₹2.1–4.8 L |
| G. Scale to 4 more pilot cities | city playbook, ops tooling, monitoring partner recruitment | 3–4 | 2 weeks per city wave | ₹1.1–2.4 L |

Phases A → B → C → D → E are sequential. Total to **MVP Ready** (A–E): about 30–38 person-weeks, roughly 16–20 calendar
weeks with two developers, and an indicative ₹10.6–22.8 L in development cost.

Not included: SMS/WhatsApp/DLT fees, hosting (Atlas, storage), legal, field operations staff, marketing.

---

## 7. QA and acceptance criteria

### 7.1 Per-change criteria (definition of done, AGENTS §7)
- API tests for every rule, including the negative cases: wrong role → 403, another party's record → 404,
  missing reason → 400, invalid transition → 409.
- Typecheck clean; the web app builds; screens have loading, empty and error states and work at phone width.
- Critical actions are audited; money is computed only on the server; DEMO inventory is never bookable.

### 7.2 Module acceptance (examples)

| ID | Given / When / Then |
|---|---|
| OP-01 | A vendor with live listings has **no** partner category until an application is Active. |
| OP-02 | Approving needs all three checks (KYC, capability, rate card) verified **and** the vendor's KYC approved; otherwise 409. |
| OP-03 | Only Central Admin approves, rejects, activates, suspends or deactivates; Ops/Verifier → 403. |
| OP-04 | Only one open application per vendor per category; a rejected one frees the category. |
| OP-05 | A monitoring partner must declare independence from installation. |
| WO-T-01 | A print work order can only go to a vendor that `isActivePartner(vendor, "printing")`. |
| QC-01 | Installation can't start before QC passes; printing can't start on unapproved artwork without a recorded exception. |
| L2-01 | A missing All Clear becomes Overdue, then Escalated; it is never auto-generated. |
| L3-01 | A monitoring report by the installer alone does not verify the site. |
| RPT-01 | The final report lists every site with the L1, L2 and L3 evidence, timestamps, GPS labels and exceptions; download is audited. |

(OP-01…OP-05 are automated in `apps/api/test/official-partners.test.ts`. The 30 acceptance tests for Sections 17–29
are in `docs/continuation/OOHRENA_Continuation_Sections_17-29.pdf`, Section 25.)

### 7.3 MVP-E2E-01 — the "MVP Ready" run (Orai)

The MVP is declared Ready only when this run passes in the **real system**. It must use real accounts, real
evidence files, timestamps and GPS where they apply, and no demo data.

1. A client registers and sends an inquiry for Orai sites → `LD-` created.
2. Admin builds the quotation from approved rate versions → the client approves `QT-…-Vn`.
3. Sites are confirmed → `BK-` created → payment proof recorded → Finance verifies (a different user).
4. The creative is uploaded and approved by the client.
5. A print work order goes to an **Active Official Printing Partner** → printing → QC passed → dispatched.
6. An installation work order goes to an **Active Official Execution Partner** → L1 before/after proof with GPS and time.
7. The media owner / authorised vendor submits the **L2 All Clear** within the window.
8. An **Active Official Monitoring Partner** (independent of the installer) submits the **L3** report.
9. At least one exception is raised and closed with corrective action and new proof.
10. Admin does the final verification → booking Completed → Closed.
11. The client downloads the **Client Campaign Completion & Digital Proof Report**. The download is in the audit log.
12. The audit log shows every step with actor, time and reason. Each actor saw only their own records (spot-check 404s).

Result recording: date, environment, IDs used, pass/fail per step, and sign-off by the Director.

---

## 8. Orai-first operating plan

1. **Vendor utility.** Onboard Orai media owners into VBCC; verify assets; keep availability live.
2. **Client trust.** City status Pilot for Orai; verified listings only; three-layer proof.
3. **Transactions.** Manual payments with maker-checker; GST invoices.
4. **Revenue proof.** Commission slabs (20 % / 15 %, configurable), settlement records, margin report.
5. **Scale.** Copy the city playbook to Jhansi, Gwalior, Guna and Shivpuri by switching their city status.

## 9. Open decisions for the Director
- Q-05: which admin roles approve partners, rates, quotations and exceptions. Built as: review = Admin/Ops/Verifier;
  approve/activate = Central Admin.
- Whether `LD-` is the campaign brief or a separate `CMP-` brief comes first (C02).
- All Clear window and reminder schedule (Q-04).
- WhatsApp Business API and SMS provider accounts (OOHRENA-owned).
- The team size and rate behind §6, for a firm cost figure.
