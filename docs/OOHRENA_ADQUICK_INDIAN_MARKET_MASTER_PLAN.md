# OOHRENA — Master Implementation Blueprint & Indian Market Direction
## Benchmark Analysis: AdQuick (Global SaaS) vs. Hoardex (India Directory) vs. OOHRENA (Operating Ecosystem)
**Version:** 1.0 | **Date:** November 2026 / 2027 Baseline  
**Document Type:** Master Product, Technical Architecture & Execution Blueprint  
**Target Pilot:** Orai (Validation Baseline) → Jhansi → Gwalior → Guna → Shivpuri (5-City Pilot)  
**Brand Identity:** "The Business Operating System for Outdoor Advertising" | **Tagline:** "Every Media. One Marketplace."

---

## 1. Executive Summary & Brand Positioning

### 1.1 The Core Mission
OOHRENA is not merely a listing portal or a lead-generation directory. It is the **Business Operating System for Outdoor Advertising** in India. It connects four critical stakeholders onto one synchronized, transparent transaction engine:
1. **Media Owners & Vendors**: Who manage physical and digital assets, availability calendars, work orders, and revenue settlements through the **Vendor Business Control Center (VBCC)**.
2. **Brands, Advertisers & Agencies**: Who plan, discover, compare, quote, book, and monitor verifiable outdoor campaigns through the **Client Campaign Control Center (CCCC)**.
3. **Central Operations & Verification Staff**: Who govern KYC, asset verification, quotations, holds, and double-entry settlements through the **Admin Control Tower**.
4. **Service & Execution Partners**: Who handle field mounting, flex printing, electrical maintenance, and geotagged photographic proof.

### 1.2 The Five-Stage Product Philosophy
```
[1. First Build Trust] ──► [2. Then Build Utility] ──► [3. Then Enable Transactions] ──► [4. Then Prove Repeat Revenue] ──► [5. Finally, Scale Ecosystem]
```
1. **First Build Trust**: Pre-verified inventory, independent KYC, dual-gate publishing eligibility, and zero ghost listings.
2. **Then Build Utility**: Give vendors a genuinely useful, free business workspace (VBCC Basic) on Day 1 to manage their own business (assets, rate cards, external offline bookings, work orders).
3. **Then Enable Transactions**: Transparent, itemized quotation versions, concurrency-locked holds, and atomic booking commitments.
4. **Then Prove Repeat Revenue**: Timely payouts, verifiable field execution proof, maker-checker finance, and dispute-free settlement.
5. **Finally, Scale Ecosystem**: Expand from the Orai baseline across the 5 pilot cities (Jhansi, Gwalior, Guna, Shivpuri), Tier-2/3 Indian clusters, and eventually pan-India.

### 1.3 Mascot, Cultural Identity & Indian Trust Engineering
As highlighted in OOHRENA's pilot launch billboard creatives:
*   **The Mascot (Bal Ganesha in Corporate Attire with Tablet)**: Symbolizes wisdom, auspicious beginnings (*Shubh Aarambh*), intellect (*Buddhi*), and removing friction (*Vighnaharta*). It immediately creates emotional resonance, warmth, and high trust among traditional Indian media owners and local businesses.
*   **Visual Trust Palette**: OOHRENA Corporate Navy (`#0B2545`), Growth Teal (`#0E8A82`), and Action Orange (`#E8812A`).
*   **The 5 Pilot Cities Showcase**: Featuring authentic architectural landmarks (Orai, Jhansi Fort, Gwalior Fort, Guna, Shivpuri Chhatris) to position OOHRENA not as an aloof foreign software, but as a grass-roots, empowering Indian platform built for Indian ground realities.

---

## 2. AdQuick vs. Hoardex vs. OOHRENA: Detailed Benchmark Gap Analysis

| Feature Dimension | AdQuick (US / Global Benchmark) | Hoardex (Indian Aggregator Benchmark) | OOHRENA (Indian Operating Ecosystem) |
| :--- | :--- | :--- | :--- |
| **Core Product Identity** | Programmatic & Managed OOH marketplace software. | Traditional online billboard listing directory & lead broker. | **Complete Business Operating System (VBCC + CCCC + Control Tower).** |
| **Primary Target Market** | US, UK, Canada, Enterprise Brands & Tech Agencies. | Metro & Tier-1 Indian cities, ad-hoc inquiry seekers. | **Tier-2 & Tier-3 Indian cities first (Orai baseline), expanding to Tier-1 & Metro.** |
| **Vendor Workspace (ERP/SaaS)** | Lightweight supplier portal; expects vendors to have APIs or sync inventory. | None. Vendors are treated as lead recipients via phone calls. | **Comprehensive VBCC (Basic Free, Pro, Enterprise). Vendors manage inventory, calendars, work orders, and payables daily.** |
| **Inventory Verification** | Self-serve uploads with automated vendor profile sync. | Basic manual moderation; high risk of stale/unverified boards. | **Dual-Gate Verification**: Vendor KYC and Asset Physical Verification are strictly decoupled. Geo-coordinates, illumination, and municipality permissions vetted. |
| **Availability & Double-Booking** | API-driven holds; mostly reliant on US media owner inventory systems. | Manual telephone confirmation; no live calendar or reservation engine. | **Atomic Database-Level Concurrency Control**: Bumps `availabilityRev` in MongoDB transactions. Expiring holds, external booking entry to block dates. |
| **Quotation & Pricing** | Automated instant pricing estimates & dynamic CPMs. | Hidden rates; "Request Call" or negotiated telephone quotes. | **Server-Computed Transparent Itemized Quotes**: Media rent, printing, mounting, platform fee, and GST (SAC 998361) itemized. Versioned immutable quotes. |
| **Execution Proof** | Automated webcams, partner feeds, or basic photo upload. | Ad-hoc WhatsApp photo forwarding with no tamper verification. | **Execution Proof & Trust Engine**: 4-stage photos (Pre-install, Mount, Illuminated Night, Periodic Monitoring) with timestamp and GPS metadata. Expiring signed URLs. |
| **Financial Settlement** | US Credit Cards, ACH, Net 30/60 invoices, US Dollar payouts. | Offline checks/cash/direct transfer; platform acts as lead agent. | **Append-Only Double Ledgers with Maker-Checker**: Segregates Gross Collections, Platform Commission, and Vendor Payables. GST & TDS compliance. |
| **Language & Localization** | English only; US date & address formats. | English website; Hindi telephone calls. | **Bilingual Ready (Hindi & English)**: UI strings externalized; localized Indian address formats, lakhs/crores currency formatting. |
| **Communication Channels** | Email notifications, Slack integrations, Webhook APIs. | Phone calls, unstructured personal WhatsApp chats. | **WhatsApp-Assisted Automation + Push**: Hold alerts, OTP sign-in, work order assignment, and proof rejection notifications via official WhatsApp templates. |
| **Subscription Model** | SaaS tiers for media planners + take rate on programmatic ads. | Free listing or annual paid directory banner listing. | **Freemium Utility (VBCC Basic = Free forever for essential ops)**; Pro = Automation/Team/Analytics; Marketplace Commission only on completed transactions. |

---

## 3. Feature Classification Matrix (Status & Priority)

In accordance with `AGENTS.md` and the Master Blueprint conventions:
*   **Implemented & Tested (P0/Core)**: Already built in the monorepo, covered by automated test suites (222+ tests passing).
*   **In Development (P1/Active)**: Current active sprint backlog.
*   **Proposed for Future Phases (P2/Enterprise)**: Planned for multi-city scale and enterprise tiers.

### 3.1 Vendor Business Control Center (VBCC)
| ID | Feature Name | Classification | Priority | Monorepo Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **V01** | Vendor OTP Sign-up, Save & Resume | **Implemented & Tested** | P0 | `apps/api/src/routes/vendors.ts`, `apps/web/src/routes/vendor.tsx` |
| **V02** | 8-Step Business Profile & Guided Wizard | **Implemented & Tested** | P0 | `apps/web/src/components/app/vendor/OnboardingWizard.tsx` |
| **V03** | KYC Document Upload & Admin Review | **Implemented & Tested** | P0 | Encrypted at rest (`AES-256-GCM`), maker-checker approval in API |
| **V04** | Single Asset Upload with Dimensions & Photos | **Implemented & Tested** | P0 | `apps/api/src/routes/inventory.ts`, photo uploads via signed URLs |
| **V05** | Bulk CSV Upload with Row Validation & Retry | **In Development** | P1 | Contract defined in `packages/shared`; parser endpoint in design |
| **V06** | Excel (.xlsx) Bulk Import | **Proposed** | P2 | Planned for Phase 3 |
| **V07** | Asset Verification Workflow (Queue & History) | **Implemented & Tested** | P0 | Decoupled from KYC; reasons mandatory on rejection |
| **V08** | Availability Calendar & 8 Status States | **Implemented & Tested** | P0 | Managed & on-request availability states in `services/availability.ts` |
| **V09** | Concurrency-Locked Double Booking Prevention | **Implemented & Tested** | P0 | Atomic MongoDB transactions bumping `availabilityRev` |
| **V10** | External Offline Booking Record Entry | **In Development** | P1 | API supports availability blocking; UI quick-block dialog active |
| **V11** | Vendor Overview Dashboard (11 Metric Cards) | **Implemented & Tested** | P0 | `apps/web/src/routes/vendor.tsx` summary stats cards |
| **V12** | Work Orders & 4-Stage Proof Upload | **Implemented & Tested** | P0 | `services/execution.ts`, proof upload with client review |
| **V13** | Payment & Settlement History View | **Implemented & Tested** | P0 | `apps/api/src/routes/finance.ts` (`/vendors/me/payables`) |
| **V14** | Basic Business Reports & CSV Export | **Implemented & Tested** | P1 | Campaign reports JSON/CSV in `routes/reports.ts` |
| **V15** | Support Tickets & Dispute Resolution | **In Development** | P1 | Schema defined; ticket lifecycle wired to admin |
| **V16** | Subscription Entitlement Engine (Basic Active) | **Implemented & Tested** | P1 | Models in `models/referral.ts` & `models/settings.ts` |
| **V17** | Pro Analytics, Team Roles (7 RBAC) & Automation| **Proposed** | P2 | Blueprinted for Pro Subscription Phase |
| **V18** | Custom/Enterprise Multi-Branch & Super Vendor | **Proposed** | P2 | Territory hierarchy designed in `packages/shared/src/vendor.ts` |

### 3.2 Client Campaign Control Center (CCCC)
| ID | Feature Name | Classification | Priority | Monorepo Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **C01** | Client Registration with Mobile OTP & Profiles | **Implemented & Tested** | P0 | `apps/api/src/routes/auth.ts`, `Client` organization model |
| **C02** | Campaign Brief Creation (Permanent Campaign ID)| **Implemented & Tested** | P0 | `CMP-YYYY-XXXXX` format in `services/deals.ts` |
| **C03** | Media Discovery with Multi-Filter (City, Type)| **Implemented & Tested** | P0 | `apps/web/src/routes/marketplace.tsx`, approved listings only |
| **C04** | Listing Detail View (No Vendor KYC Leak) | **Implemented & Tested** | P0 | Public listing projection masks vendor identity & private costs |
| **C05** | Shortlist Management (Save, Remove, Notes) | **Implemented & Tested** | P1 | `apps/api/src/routes/leads.ts` (`/shortlists`) |
| **C06** | Side-by-Side Site Comparison & Team Share | **Proposed** | P2 | Client team collaboration planned for Phase 2 |
| **C07** | Quotation System with Immutable Versions | **Implemented & Tested** | P0 | `QT-YYYY-XXXXX-vN`, server-side GST, print-ready PDF |
| **C08** | Booking: Temporary Hold, Payment & Booking ID | **Implemented & Tested** | P0 | `BK-YYYY-XXXXX`, atomic commit with hold conversion |
| **C09** | Client Dashboard & Live Site Status Tracking | **Implemented & Tested** | P0 | `apps/web/src/routes/client.tsx`, status badges & metrics |
| **C10** | Payments, Invoices & Tax Credit Notes | **Implemented & Tested** | P0 | Tax invoice PDF generation (SAC 998361) |
| **C11** | Creative Artwork Upload for Work Orders | **Implemented & Tested** | P1 | Admin attaches artwork; assigned vendor opens securely |
| **C12** | Multi-City Campaign Grouping | **Implemented & Tested** | P1 | Campaigns split into city-wise Site Bookings |

### 3.3 Admin Control Tower
| ID | Feature Name | Classification | Priority | Monorepo Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **A01** | Control Tower Dashboard with City Filters | **Implemented & Tested** | P0 | `apps/web/src/routes/admin.tsx` with unified `AdminShell` |
| **A02** | Vendor KYC & Asset Verification Review Queues | **Implemented & Tested** | P0 | Separate queues, mandatory rejection reason codes |
| **A03** | Listing Management (Publish, Unpublish Gate) | **Implemented & Tested** | P0 | Multi-gate publishing logic in `services/inventory.ts` |
| **A04** | Quotation, Booking & Payment Management | **Implemented & Tested** | P0 | Full maker-checker lifecycle in admin routers |
| **A05** | Work Order Quality Review & Proof Approval | **Implemented & Tested** | P0 | Admin reviews vendor-submitted photos with corrections |
| **A06** | Vendor Settlement & Payout Processing | **Implemented & Tested** | P0 | Maker-checker finance verification before payout |
| **A07** | Configurable Commission & Platform Margin | **Implemented & Tested** | P0 | Versioned system settings with maker-checker approvals |
| **A08** | Staff RBAC (Admin, Finance, Verifier, Ops) | **Implemented & Tested** | P0 | Matrix in `packages/shared/src/roles.ts` |
| **A09** | 5-City Master Management & Public Status Gate | **Implemented & Tested** | P0 | Orai, Jhansi, Gwalior, Guna, Shivpuri status configuration |
| **A10** | Periodic Campaign Monitoring Schedule | **In Development** | P1 | Monitoring interval logic |
| **A11** | Realized Revenue Dashboard | **Implemented & Tested** | P1 | Gross Collection vs. OOHRENA Commission segregation |
| **A12** | Subscription & Entitlement Management | **In Development** | P1 | Admin subscription plan management |
| **A13** | Service Partner & Installer Assignment | **In Development** | P1 | External mounting team assignment |
| **A14** | Tamper-Evident Audit Log Explorer | **Implemented & Tested** | P0 | Append-only SHA-256 chained audit logs |

---

## 4. End-to-End User Journeys & Screen Specifications

```
                              ┌──────────────────────────────────────────────┐
                              │            OOHRENA PLATFORM                   │
                              └──────────────────────┬───────────────────────┘
                                                     │
         ┌───────────────────────────────────────────┼───────────────────────────────────────────┐
         ▼                                           ▼                                           ▼
┌─────────────────────────┐               ┌─────────────────────────┐               ┌─────────────────────────┐
│          VBCC           │               │          CCCC           │               │   ADMIN CONTROL TOWER   │
│   (Vendor Workspace)    │               │    (Client Workspace)   │               │   (Central Governance)  │
├─────────────────────────┤               ├─────────────────────────┤               ├─────────────────────────┤
│ • Onboarding Wizard     │               │ • Marketplace Discovery │               │ • Vendor KYC Queue      │
│ • Inventory Management  │               │ • Map View & Shortlist  │               │ • Asset Verification    │
│ • Availability Calendar │               │ • Campaign Brief & RFQ  │               │ • Quotation Generator   │
│ • Work Order Execution  │               │ • Booking & Invoices    │               │ • Booking Concurrency   │
│ • Photo Proof Upload    │               │ • Live Tracking & Proof │               │ • Proof Review Studio   │
│ • Settlement Ledger     │               │ • Post-Campaign Report  │               │ • Maker-Checker Finance │
└─────────────────────────┘               └─────────────────────────┘               └─────────────────────────┘
```

### 4.1 Vendor Business Control Center (VBCC) Screen Flow
1. **Screen V-01: Quick Register & Mobile OTP** (`/vendors/register`)
   - Inputs: Mobile number, Name, Legal Entity Name, City (e.g. Orai), Password.
   - Referral code prefilled automatically from 30-day touch cookie.
   - Clean verification via SMS/WhatsApp OTP. Issues permanent `VND-XXXXXX` ID.
2. **Screen V-02: 8-Step Onboarding Wizard** (`/vendor?tab=onboarding`)
   - Stepper: Business Entity → Category Selection → Operating Territory → Execution Capabilities → SLA Declaration → Document Upload (PAN/GST) → Bank Details (Masked) → Legal Declaration.
   - Local storage draft auto-save; returns 25 Coin Welcome Bonus on submission.
3. **Screen V-03: VBCC Unified Dashboard** (`/vendor`)
   - Left Navigation (16 items, adaptive for Basic/Pro).
   - Metric Cards: Total Assets, Approved Assets, Pending Review, Live Bookings, Active Work Orders, Due Proofs, Unsettled Payables.
4. **Screen V-04: Inventory Management & Add Asset** (`/vendor?tab=inventory`)
   - Asset table with photo thumbnail, location, dimensions, category, illumination, base rate.
   - Modal for single asset creation with GPS coordinates, physical specs, and ownership proof doc.
5. **Screen V-05: Availability Calendar & External Hold Entry** (`/vendor?tab=availability`)
   - Visual monthly grid for each asset.
   - Displays: `Available`, `Temporarily On Hold`, `Booked (OOHRENA)`, `Offline Booking (Direct)`, `Maintenance`.
   - Vendors can block dates sold offline so OOHRENA marketplace never double-books.
6. **Screen V-06: Work Orders & Execution Studio** (`/vendor?tab=workorders`)
   - Displays assigned work orders from confirmed client bookings.
   - Upload tabs: Pre-Mounting Inspection, Flex Mounting, Night Illumination, and Completion.
   - Client and Admin review status displayed with clear feedback notes.
7. **Screen V-07: Payables & Settlement Statements** (`/vendor?tab=finance`)
   - Transparent itemization of earnings per booking, TDS deductions, GST component, and net disbursement status.

### 4.2 Client Campaign Control Center (CCCC) Screen Flow
1. **Screen C-01: Public Marketplace & Media Discovery** (`/marketplace`)
   - Filter bar: City (Orai, Jhansi, etc.), Category (Hoarding, Unipole, Gantry, Digital LED), Dimensions, Illumination, Price Range, Availability Dates.
   - Map & Grid toggle view. Real-world photos, verified status pill, indicative price or "Request Quote".
2. **Screen C-02: Listing Detail & Shortlist** (`/marketplace/:listingId`)
   - High-resolution photographs, location landmarks, traffic orientation, size specs.
   - Add to Campaign Shortlist button. Vendor identity and private wholesale margins are strictly masked.
3. **Screen C-03: Campaign Brief & RFQ Submission** (`/client?tab=briefs`)
   - Client selects target dates, shortlisted media assets, estimated budget, and target audience objective.
   - Submits formal Request for Quotation (RFQ).
4. **Screen C-04: Quotation Review & Approval** (`/client?tab=quotes`)
   - View formal, itemized quotes issued by Central Admin (`QTN-YYYY-XXXXX`).
   - Line items: Media rental, printing cost, mounting charges, OOHRENA platform fee, 18% GST (SAC 998361).
   - Action buttons: "Approve Quotation" (places temporary hold) or "Request Revision" with remarks.
5. **Screen C-05: Confirmed Booking & Tracking** (`/client?tab=bookings`)
   - Displays confirmed bookings (`BKG-YYYY-XXXXX`) and associated Site Bookings.
   - Payment upload (bank transfer / UPI transaction receipt).
6. **Screen C-06: Live Campaign Proof Gallery** (`/client?tab=tracking`)
   - Dedicated campaign gallery displaying approved vendor installation photos.
   - Time-stamped, GPS-tagged imagery available via expiring signed URLs.
   - One-click export of Campaign Performance Dossier (PDF).

### 4.3 Admin Control Tower Screen Flow
1. **Screen A-01: Tower Executive Overview** (`/admin?tab=overview`)
   - Global City Filter (All Cities / Orai / Jhansi / Gwalior / Guna / Shivpuri).
   - Priority Action Worklists: KYC Verification Queue, Asset Review Queue, Open Quotes, Expiring Holds, Pending Proof Approvals, Payout Settlements Due.
2. **Screen A-02: Asset Verification Studio** (`/admin?tab=inventory-review`)
   - Split-screen comparison: Vendor-uploaded specifications and photos vs. municipality permissions.
   - Decision controls: Approve, Reject with mandatory reason code, or Request Correction.
3. **Screen A-03: Quotation Builder** (`/admin?tab=quotes`)
   - Admin reviews client inquiry, pulls approved vendor inventory, inputs platform margin, and computes exact GST tax schedule.
   - Emits immutable revision versions (`v1`, `v2`).
4. **Screen A-04: Maker-Checker Financial Settlement** (`/admin?tab=finance`)
   - Maker (Operations/Admin) records client payment receipts.
   - Checker (Finance Admin only) verifies bank credit and marks verified.
   - Vendor payable auto-calculated and released only after Proof Approval.

---

## 5. Technical Architecture & Database Entity Design

OOHRENA is built as a **High-Performance Modular Monolith** in TypeScript across Node.js/Express (API) and TanStack Start/React (Web), backed by a MongoDB Replica Set with ACID transaction guarantees.

### 5.1 Centralized Backend Domain Boundaries
```
apps/api/src/
├── models/             # 43 Domain Entities (Mongoose Schemas with strict indexing)
│   ├── foundation.ts   # Users, Organizations, Vendors, Clients, Consents
│   ├── inventory.ts    # Assets, Asset Photos, Documents, Verification Records
│   ├── deals.ts        # Leads, Quotations, Quotation Versions, Bookings, Site Bookings
│   ├── execution.ts    # Work Orders, Execution Proofs, Issues, Artwork
│   ├── finance.ts      # Payments, Vendor Payables, Settlements, Invoices
│   ├── referral.ts     # Referrals, Append-Only CoinLedger
│   ├── settings.ts     # Versioned System Settings with Maker-Checker
│   └── audit-log.ts    # Tamper-Evident Append-Only Audit Chain (SHA-256)
├── services/           # Business Logic Engines (Isolated Transactions)
│   ├── availability.ts # Concurrency Engine (availabilityRev locks)
│   ├── quotes.ts       # GST & Itemized Math Engine
│   ├── execution.ts    # Work Order & Proof Schedule Engine
│   ├── finance.ts      # Maker-Checker Double-Entry Ledger Engine
│   ├── referrals.ts    # Coin Wallet & Anti-Fraud Qualification Engine
│   └── onboarding.ts   # Multi-Step Vendor State Machine
└── routes/             # REST HTTP Endpoints (Permission Matrix + Zod Validation)
```

### 5.2 Complete 43-Entity Data Architecture (ER Overview)

```mermaid
erDiagram
    USERS ||--o{ VENDOR_MEMBERSHIPS : "has"
    ORGANIZATIONS ||--o{ USERS : "employs"
    ORGANIZATIONS ||--o{ VENDORS : "operates"
    ORGANIZATIONS ||--o{ CLIENTS : "operates"
    VENDORS ||--o{ KYC_RECORDS : "submits"
    CITIES ||--o{ LOCATIONS : "contains"
    CITIES ||--o{ ASSETS : "locates"
    VENDORS ||--o{ ASSETS : "submits"
    ASSETS ||--o{ ASSET_DOCUMENTS : "evidenced by"
    ASSETS ||--o{ ASSET_PHOTOS : "shown in"
    ASSETS ||--o{ ASSET_VERIFICATION_RECORDS : "verified by"
    ASSETS ||--o{ RATE_CARDS : "priced by"
    ASSETS ||--o{ AVAILABILITY_RECORDS : "has"
    ASSETS ||--o{ BOOKING_HOLDS : "held in"
    CLIENTS ||--o{ CAMPAIGNS : "creates"
    CAMPAIGNS ||--o{ CAMPAIGN_SITES : "includes"
    CAMPAIGNS ||--o{ QUOTATIONS : "priced by"
    QUOTATIONS ||--o{ QUOTATION_VERSIONS : "versioned as"
    QUOTATION_VERSIONS ||--o| BOOKINGS : "approved into"
    BOOKINGS ||--o{ SITE_BOOKINGS : "splits into"
    BOOKINGS ||--o{ PAYMENTS : "paid by"
    BOOKINGS ||--o{ INVOICES : "invoiced by"
    SITE_BOOKINGS ||--o| WORK_ORDERS : "executed by"
    WORK_ORDERS ||--o{ EXECUTION_PROOFS : "evidenced by"
    EXECUTION_PROOFS ||--o{ PROOF_REVIEWS : "reviewed in"
    BOOKINGS ||--o{ VENDOR_PAYABLES : "creates"
    VENDOR_PAYABLES ||--o{ SETTLEMENTS : "settled by"
    PLANS ||--o{ FEATURE_ENTITLEMENTS : "defines"
    ORGANIZATIONS ||--o{ SUBSCRIPTIONS : "holds"
    SUBSCRIPTIONS ||--o{ BILLING_RECORDS : "charges"
    USERS ||--o{ AUDIT_LOGS : "acts in"
    USERS ||--o{ COIN_LEDGER : "holds balance"
```

---

## 6. State Machine & Flow Diagrams

### 6.1 End-to-End Booking & Availability Concurrency Lifecycle
Double-booking is prevented by atomic checks on `Inventory.availabilityRev` inside a MongoDB transaction:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / Agency
    participant Admin as OOHRENA Admin Tower
    participant Engine as Concurrency Engine (DB)
    actor Vendor as Media Owner (VBCC)
    participant Finance as Finance Maker-Checker

    Client->>Admin: 1. Submit Campaign Brief & Site Shortlist
    Admin->>Vendor: 2. Request Availability Confirmation (if on-request)
    Vendor-->>Admin: 3. Confirms Dates Free (or blocked offline)
    Admin->>Client: 4. Issue Itemized Quotation (v1) with GST
    Client->>Admin: 5. Client Approves Quotation
    activate Engine
    Note over Engine: MongoDB Session withTransaction<br/>Assert Asset Free<br/>Bump availabilityRev +1<br/>Create Hold (Hold Expire Timer: 48h)
    Engine-->>Client: 6. 48-Hour Temporary Hold Confirmed
    deactivate Engine
    Client->>Finance: 7. Submit Payment / Advance Transfer Receipt
    Finance->>Finance: 8. Maker records receipt; Checker verifies credit
    activate Engine
    Note over Engine: Convert Hold to Confirmed Booking<br/>Lock dates permanently<br/>Generate Site Bookings & Work Orders
    Engine-->>Vendor: 9. Work Order Issued in VBCC
    deactivate Engine
    Vendor->>Admin: 10. Upload 4-Stage Photo Proof
    Admin->>Client: 11. Review & Approve Proof; Live in Client Gallery
    Admin->>Finance: 12. Campaign Completed; Trigger Settlement
    Finance->>Vendor: 13. Net Payout Disbursed with TDS & GST Statement
```

### 6.2 Dual-Gate Verification State Machine (KYC vs. Asset Verification)
A verified vendor does **not** automatically have verified assets. Both gates must pass independently before an asset can be published to the public marketplace:

```mermaid
stateDiagram-v2
    [*] --> VendorRegistration: Mobile OTP
    VendorRegistration --> KYCSubmitted: Upload PAN, GST, Address
    state KYC_Workflow {
        KYCSubmitted --> KYCUnderReview
        KYCUnderReview --> KYCCorrectionRequired: Rejection with Reason
        KYCCorrectionRequired --> KYCUnderReview: Resubmit Docs
        KYCUnderReview --> KYCApproved: Verified by Verifier/Admin
        KYCUnderReview --> KYCSuspended: Violation
    }

    [*] --> AssetDraft: Vendor Adds Hoarding
    state Asset_Workflow {
        AssetDraft --> AssetSubmitted: Physical Specs & Proof
        AssetSubmitted --> AssetPendingVerification
        AssetPendingVerification --> AssetCorrectionRequired: Reason Recorded
        AssetCorrectionRequired --> AssetPendingVerification: Resubmission
        AssetPendingVerification --> AssetApproved: Admin Inspection / Specs OK
    }

    state Publishing_Gatekeeper {
        state "All 7 Gates Validated?" as Gates
        note right of Gates
          1. Vendor KYC Approved?
          2. Asset Physically Approved?
          3. Valid Rate Card Present?
          4. Availability Range Confirmed?
          5. No Booking Overlap?
          6. Municipal/Local Compliance?
          7. City Status is 'Public'?
        end note
    }

    KYCApproved --> Gates
    AssetApproved --> Gates
    Gates --> MarketplacePublished: Admin Approves Listing
    Gates --> Unpublished: Gate Fails / Expired
```

### 6.3 Double-Ledger Financial Money Flow
OOHRENA enforces strict separation between gross customer collections, marketplace commission revenue, and vendor payables:

```mermaid
flowchart TD
    ClientPayment["Client Gross Campaign Payment<br/>(₹1,18,000 incl. 18% GST)"]
    
    subgraph Money_Segregation["Central Separation of Funds"]
        PaymentLedger["Payment Ledger (Append-Only)<br/>Receipt Verified by Finance Checker"]
        TaxPool["GST Collected (SAC 998361)<br/>₹18,000 Remitted to Govt"]
        GrossBase["Net Campaign Value<br/>₹1,00,000"]
    end

    subgraph Double_Ledgers["Revenue Allocation Ledgers"]
        PlatformRevenue["OOHRENA Recognized Revenue<br/>(15% Commission = ₹15,000)<br/>Credited to Platform Revenue Ledger"]
        VendorPayable["Vendor Payable Ledger<br/>(85% Media Payout = ₹85,000)<br/>Held in Escrow until Proof Approval"]
    end

    subgraph Settlement_Execution["Settlement to Vendor"]
        ProofVerified{"Execution Proof<br/>Approved by Admin?"}
        TDSDeduction["Less: 194C TDS (1% or 2%)"]
        FinalDisbursement["Bank Payout / NEFT Settlement<br/>With Detailed Settlement Advice"]
    end

    ClientPayment --> PaymentLedger
    PaymentLedger --> TaxPool
    PaymentLedger --> GrossBase
    GrossBase --> PlatformRevenue
    GrossBase --> VendorPayable
    VendorPayable --> ProofVerified
    ProofVerified -- Yes --> TDSDeduction
    TDSDeduction --> FinalDisbursement
    ProofVerified -- Rejection/Issue --> HoldSettlement["Hold Settlement until Proof Corrected"]
```

---

## 7. Indian Market Adaptation Engine (The 5-City Pilot Playbook)

### 7.1 Tier-2 / Tier-3 Operating Reality: The Orai Pilot
AdQuick succeeds in the US because inventory is digitized, contracts are standard, and payments are digital. In India—and specifically in our first pilot city **Orai (Jalaun, U.P.)**, followed by **Jhansi, Gwalior, Guna, and Shivpuri**—the operational reality is entirely different:
1. **WhatsApp as the Primary Business UI**:
   - Small media owners do not sit in front of laptops all day.
   - OOHRENA integrates WhatsApp transactional alerts:
     - *"Aapke site ORAI-001 ke liye quotation approve ho gaya hai. Kripya 24 ghante ke andar flex mounting shuru karein."*
     - Direct WhatsApp link to upload mounting photos from smartphone camera with auto-GPS capture.
2. **Offline Booking Synchronization (The "Dairy" Replacement)**:
   - Vendors routinely book boards offline to local politicians, coaching centers, or jewelry stores.
   - VBCC allows quick 2-tap date blocking: *"Sold locally from 10 Dec to 20 Dec"*. This instantly blocks the dates on OOHRENA's public marketplace, preventing awkward double-booking calls.
3. **Bilingual Hindi-English Capability**:
   - UI strings are externalized (`common.json`, `vendor.json`).
   - Technical terms are displayed with simple Hindi clarifications:
     - Illumination: *Lit (Light wali) / Non-Lit (Bina light wali)*.
     - Work Order: *Karyadesh / Flex lagane ka aadesh*.
     - Proof: *Lagane ke baad ki photo*.
4. **Indian Tax & Regulatory Compliance**:
   - Service Accounting Code **SAC 998361** (Advertising Services) with standard 18% GST calculation.
   - Support for Composition Scheme, Unregistered Small Vendors (Reverse Charge Mechanism - RCM), and Corporate Media Owners.
   - Automatic Section **194C TDS** deduction preview on vendor settlement statements.
   - Municipal permission and local Nagar Palika / Nagar Nigam tender document tracking per asset.

---

## 8. QA, Verification & Acceptance Testing Matrix

The implementation is verified against 42 functional acceptance tests (TC01–TC42) and 10 security test scenarios (S01–S10), ensuring zero regressions:

### 8.1 Key Functional Acceptance Tests (Master Sample)
*   **TC01 (Vendor Registration)**: Registration via mobile OTP; creates immutable `VND-XXXXXX` ID; resumable drafts.
*   **TC04 (KYC Isolation)**: KYC documents stored with AES-256-GCM encryption at rest; draft inventory preparation allowed while KYC is pending.
*   **TC08 (Decoupled Verification)**: Approving vendor KYC does **not** auto-approve assets. Asset inspection requires separate decision and audit logging.
*   **TC12 (Publishing Gatekeeper)**: Asset visible in public city search only when all 7 gates pass and Admin publishes.
*   **TC16/TC23 (Concurrency Double Booking)**: Two simultaneous requests for the same board and dates → Exactly 1 succeeds, second receives `409 CONFLICT`. Zero date overlaps.
*   **TC25/TC26 (Financial Ledger Integrity)**: Payments cannot be altered from the client side; edits allowed only via new adjusting ledger rows.
*   **TC28 (Proof Honesty)**: Missing GPS is honestly recorded as *"GPS Not Available"*; never fabricates simulated coordinates.
*   **TC35 (Subscription Entitlements)**: Attempting to call Pro-tier APIs on a Basic plan returns clean `403 FORBIDDEN` with upgrade prompt.

### 8.2 Security & Data Governance Controls (S01–S10)
*   **S01 (Cross-Tenant Isolation)**: Vendor A requesting `/api/v1/vendors/me/payables` or inventory of Vendor B receives `404 NOT FOUND` (never 403, preventing ID probing).
*   **S04 (RBAC Enforcement)**: Client calling vendor/admin routes receives `403 FORBIDDEN`.
*   **S07 (Signed URL Expiry)**: Uploaded KYC documents and high-res campaign proof files are accessible only via short-lived HMAC signed URLs (15-minute expiry).
*   **S10 (Audit Log Immutability)**: Attempting to update or delete rows in `audit_logs` or `coin_ledger` throws hard exceptions at the Mongoose schema layer.

---

## 9. Phased Execution Roadmap & Antigravity Agent Playbook

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                OOHRENA BUILD ROADMAP                                   │
├─────────────────────┬─────────────────────┬─────────────────────┬──────────────────────┤
│      PHASE 1        │      PHASE 2        │      PHASE 3        │       PHASE 4        │
│ Foundation & Pilot  │ Marketplace Trans.  │ Pro Subscriptions   │ Enterprise & Network │
├─────────────────────┼─────────────────────┼─────────────────────┼──────────────────────┤
│ • VBCC Basic (Free) │ • Itemized Quotes   │ • Entitlement Engine│ • Super Vendor Tree  │
│ • Vendor Onboarding │ • Booking & Hold    │ • Pro Dashboard     │ • Multi-Branch Orgs  │
│ • Asset KYC Vetting │ • Work Orders       │ • Advanced Calendar │ • Enterprise ERP API │
│ • 5 Pilot Cities    │ • 4-Stage Proofs    │ • Team RBAC (7)     │ • Multi-State Fleet  │
│ • Orai Baseline     │ • Settlement Ledger │ • Analytics & Auto  │ • National Scale     │
└─────────────────────┴─────────────────────┴─────────────────────┴──────────────────────┘
```

### 9.1 Immediate Agent Execution Plan (Tasks T6 to T10)
Any AI coding agent or team engineer working on this repository should execute the remaining onboarding and vendor ecosystem tasks in the following strict order:

1.  **Task T6 — Wallet, Share Link & Gift Box UI** (`feat/onboard-t6-wallet-giftbox-ui`):
    *   Implement `apps/web/src/lib/referral-api.ts` (hooks for wallet & referrals).
    *   Build `WalletPanel.tsx` with one-click WhatsApp share (`https://wa.me/?text=...`) and masked referee table.
    *   Build animated CSS `GiftBox.tsx` that triggers on onboarding submission and reveals the 25 Coin Welcome Bonus.
2.  **Task T7 — Advanced Listing Fields (PDF Sections E & G)** (`feat/onboard-t7-listing-fields`):
    *   Add asset-level fields: municipal permission number, lighting hours, material type, traffic flow direction.
3.  **Task T8 — Admin Vendor Review & Super Vendor Nomination** (`feat/onboard-t8-admin-review`):
    *   Admin approval queue for vendor submissions with masked PAN display.
    *   Super Vendor nomination flag and territory assignment.
4.  **Task T9 — Public Vendor Profile & SEO Showcase** (`feat/onboard-t9-public-vendor-profile`):
    *   Public route `/v/:vendorId` displaying approved hoardings, city coverage, and verified badge without leaking contact or wholesale rates.
5.  **Task T10 — Brand Asset Polish & Orai Pilot Launch Kit** (`feat/onboard-t10-brand-polish`):
    *   Integrate SVG branding, Bal Ganesha mascot artwork, and 5-city landmark showcase onto public landing page (`apps/web/src/routes/index.tsx`).

---

## 10. Conclusion: The Path Forward

By anchoring OOHRENA's design in **AdQuick's transparency and workflow sophistication**, while engineering deeply for **Indian ground realities (Hoardex's domain)**, OOHRENA creates an unassailable competitive moat:
1. **Media owners love it** because VBCC Basic is a free, high-utility business organizer that respects their privacy and syncs their offline diary.
2. **Brands and agencies trust it** because every hoarding is physically verified, holds are concurrency-safe, quotes are 100% itemized with GST, and mounting proof is tamper-evident.
3. **The business model is sound** because revenue is recognized from actual transactions and premium utility, without taking speculative balance-sheet risk.

*With the Orai validation baseline established, OOHRENA is positioned to become India's standard outdoor advertising infrastructure.*
