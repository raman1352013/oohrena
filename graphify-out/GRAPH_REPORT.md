# Graph Report - oohrena  (2026-12-07)

## Corpus Check
- 416 files · ~297,194 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 6, .example 1, .ico 1)

## Summary
- 3960 nodes · 12399 edges · 149 communities (146 shown, 3 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 223 edges (avg confidence: 0.84)
- Token cost: 861,492 input · 0 output

## Community Hubs (Navigation)
- Marketplace & Admin Queues UI
- API App, Audit & Partner Routes
- Web Build Dependencies
- Config, Seeds & Foundation Models
- Inventory & Availability Services
- Lead & Client Deal Screens
- Vendor Dashboard & Onboarding UI
- Auth Shell & Registration UI
- Reports & Campaign Board
- Config, Storage & Execution Service
- UI Menus & Primitives
- Finance & PDF Reports
- Quotes & Bookings Core
- Partner Network Admin & Cities
- Jobs, Notifications & Dev Server
- Listing Editor & Inventory API
- Sidebar & Sheet UI
- Execution Queues & Work Orders UI
- Router & Route Tree
- Official Partner Applications UI
- Vendor Blueprint Build Plan
- Dialogs, Carousel & Calendar UI
- Docker Compose
- Service Work Orders UI
- Auth Input Schemas
- Quote/Booking/Availability Tests
- API Test Helpers & Suites
- Execution Tests & Fixtures
- Vendor Dashboard Blueprint Spec
- Finance Contracts & Models
- AdQuick Benchmark & Market Plan
- Vendor Onboarding UX & Playbook
- Super Admin KPI Dashboard Images
- Vendor Onboarding Contracts
- Inventory Dashboard Mockups
- Partner Network Rate Cards
- API Dev Dependencies
- API Runtime Dependencies
- Quote Editor & Quote Maths
- Backup & Staff Scripts
- Official Partner Contracts
- Service Work Order Routes
- Availability Calendar UI
- Roles, Ownership & Remaining Work
- Inventory Category Contracts
- Manual Test Plan & Status
- MVP Audit & Acceptance Tests
- VBCC Subscription Plans
- Execution Contracts
- Referral Coins Logic
- MVP Compulsory Rules
- Audit Log & Settings Models
- Landing Page & Hero
- Web TS Config
- Continuation Appendices & Handover
- External Bookings
- App Header & Account Menu
- Error Reporting & Toasts
- Director Decisions & Clarifications
- Alerts & Toggles UI
- Database Schema Docs
- Double-Booking Prevention Spec
- CI Workflow
- Demo Flow Scripts
- City Rollout & Location Masters
- External Bookings Panel UI
- Master MVP Blueprint & Pilot Cities
- KYC & Payment Security Spec
- Vendor DB Table Spec
- shadcn Components Config
- Client Completion Report Spec
- Form Primitives
- Onboarding Wizard API
- Quote Cart & Shortlist
- External Booking Contracts
- Business ID Formats
- Onboarding Step Schemas
- SSR Server & Error Page
- Quick Quote Form
- Phase 1 Plan & Next Tasks
- About OOHRENA Brochure
- Shared Package Manifest
- Geo & City Masters
- Vendor KYC Contracts
- Handoff & Demo Script
- Onboarding Architecture & Anti-fraud
- Render Deploy Config
- API Scripts
- Root Package Manifest
- UI/UX Overhaul Prompt & Gap Review
- Command Palette UI
- Wallet Panel
- Agent Instructions & Pitfalls
- Demo Guide & README
- Vendor Inventory Tests
- Charts UI
- Client Transparency & ID Scheme
- Design Tokens & Bolt Memory
- Completion Report Modules
- MVP Ready Definition
- Partner Network Models
- API TS Config
- Overview & Hinglish Status
- Vendor Blueprint Platform Features
- Notification Providers
- Three-Layer Verification
- Deployment Guides
- Shared TS Config
- Service Work Order Models
- Navigation Menu UI
- Drawer UI
- Web Scripts
- Auth Gate & Role Routing
- System Settings Contracts
- Non-negotiable Rules
- IDs & Status Transitions
- Official Partner Models
- Referral & Coin Ledger Models
- VBCC Verification & Plans
- CCCC Booking Flow Spec
- API Error Types
- Multi-tenant Architecture Diagram
- Job Lock Models
- OTP Input UI
- Data Table Test
- Error Capture
- Execution Proof Spec
- Map View
- Security & Roles Spec
- Rate Level Validation
- Agent Rules & Route Docs
- Demo DB Reset
- Radio Group UI
- Admin Layout
- Referral API Client
- Vercel Config
- API Bundle Build
- Mongo App Role
- Hover Card UI
- Popover UI
- Progress UI
- Slider UI
- Switch UI
- Lead Detail Actions
- Admin Control Tower Spec
- Service Work Order Helpers
- Terms Page
- Rate Limiting
- Robots.txt

## God Nodes (most connected - your core abstractions)
1. `cn()` - 291 edges
2. `api()` - 179 edges
3. `Btn()` - 152 edges
4. `Pill()` - 120 edges
5. `KCard()` - 119 edges
6. `audit()` - 111 edges
7. `react` - 108 edges
8. `notFound()` - 103 edges
9. `Loading()` - 87 edges
10. `Empty()` - 82 edges

## Surprising Connections (you probably didn't know these)
- `Admin Control Tower` --semantically_similar_to--> `Admin Control Tower`  [INFERRED] [semantically similar]
  docs/continuation/OOHRENA_Continuation_Sections_17-29.pdf → reference docs/about-oohrena.pdf
- `COMPLETION_REPORT.md (docs/COMPLETION_REPORT.md)` --semantically_similar_to--> `Module status table (10 modules)`  [INFERRED] [semantically similar]
  docs/COMPLETION_REPORT.md → README.md
- `Leakage Prevention` --semantically_similar_to--> `Client Transparency First Promises`  [INFERRED] [semantically similar]
  docs/OOHRENA_Vendor_Dashboard_Technical_Blueprint.pdf → reference docs/about-oohrena.pdf
- `Clean Commercial visual direction (Midnight Navy, Saffron)` --semantically_similar_to--> `Design system tokens (navy/saffron/verified, oklch)`  [INFERRED] [semantically similar]
  apps/web/README.md → .bolt/memory.md
- `Design tokens only (CSS vars in styles.css)` --semantically_similar_to--> `Design system tokens (navy/saffron/verified, oklch)`  [INFERRED] [semantically similar]
  docs/AGENT_PROMPT_UI_UX_OVERHAUL.md → .bolt/memory.md

## Import Cycles
- 2-file cycle: `apps/api/src/services/execution.ts -> apps/api/src/services/installation-proof.ts -> apps/api/src/services/execution.ts`

## Hyperedges (group relationships)
- **Three-layer campaign verification flow to MVP Ready** — docs_adquick_benchmark_and_architecture_three_layer_verification, docs_handoff_remaining_tasks_p6_p8_built, docs_handoff_remaining_tasks_p9_all_clear, docs_handoff_remaining_tasks_p10_monitoring, docs_handoff_remaining_tasks_f1_exceptions_final_verification, docs_handoff_remaining_tasks_f2_completion_report, docs_adquick_benchmark_and_architecture_mvp_e2e_01 [INFERRED 0.85]
- **OOHRENA status state machines** — docs_ids_and_statuses_lead_lifecycle, docs_ids_and_statuses_kyc_lifecycle, docs_ids_and_statuses_listing_lifecycle, docs_ids_and_statuses_quote_decisions, docs_ids_and_statuses_wo_flow, docs_ids_and_statuses_payment_maker_checker, agents_transition_tables [INFERRED 0.85]
- **Deployment and launch runbook** — docs_deploy_vercel_render_vercel_render_architecture, docs_deploy_vercel_render_render_env_vars, docs_deploy_vercel_render_smoke_test, docs_launch_guide_target_setup, docs_launch_guide_api_env_vars, docs_launch_guide_backup_restore_drill, docs_launch_guide_go_live_checklist [INFERRED 0.85]
- **Three-layer site verification (Installation proof, All Clear, Independent monitoring)** — docs_mvp_completion_audit_p8_installation_proof_layer1, docs_mvp_completion_audit_p9_all_clear_layer2, docs_mvp_completion_audit_p10_independent_monitoring_layer3, docs_continuation_oohrena_continuation_sections_17_29_three_layer_verification, docs_continuation_oohrena_continuation_sections_17_29_derived_site_verification_status [EXTRACTED 1.00]
- **Referral coin crediting flow (no double coins)** — docs_vendor_onboarding_architecture_referral_model, docs_vendor_onboarding_architecture_coin_ledger, docs_vendor_onboarding_architecture_idempotency_keys, docs_vendor_onboarding_architecture_try_qualify, docs_vendor_onboarding_architecture_onuserregistered, docs_weekend_build_playbook_t5 [EXTRACTED 1.00]
- **Official partner network chain (application → rate card → quote line → service work order)** — docs_mvp_completion_audit_p1_official_partner_applications, docs_mvp_completion_audit_p3_service_catalogue, docs_mvp_completion_audit_p4_rate_cards, docs_mvp_completion_audit_p5_quote_service_lines, docs_mvp_completion_audit_p6_service_work_orders, docs_mvp_completion_audit_p7_creative_printing_qc_dispatch [EXTRACTED 1.00]
- **Transactional double-booking prevention across blueprints** — docs_oohrena_mvp_compulsory_modules_v1_0__1__double_booking_prevention, docs_oohrena_master_mvp_development_launch_blueprint_atomic_booking_confirmation, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_backend_double_booking_prevention, docs_oohrena_mvp_compulsory_modules_v1_0__1__temporary_hold_expiry [INFERRED 0.85]
- **Honest-claims trust rules (demo, GPS, real-time, verification)** — docs_oohrena_mvp_compulsory_modules_v1_0__1__product_trust_rules, docs_oohrena_mvp_compulsory_modules_v1_0__1__demo_vs_verified_data_type, docs_oohrena_mvp_compulsory_modules_v1_0__1__gps_label_honesty, docs_oohrena_master_mvp_development_launch_blueprint_latest_recorded_status_not_realtime, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_publishing_eligibility_gates [INFERRED 0.75]
- **Plans enforced by backend entitlement engine** — docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_vbcc_subscription_model, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_basic_plan, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_pro_plan, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_custom_enterprise_plan, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_entitlement_engine, docs_oohrena_vbcc_complete_vendor_flow_subscription_architecture_developer_blueprint_request_check_pipeline [EXTRACTED 1.00]
- **Asset verification: evidence, verifier console, lifecycle, re-verification** — docs_oohrena_vendor_dashboard_technical_blueprint_mandatory_asset_evidence, docs_oohrena_vendor_dashboard_technical_blueprint_verifier_console, docs_oohrena_vendor_dashboard_technical_blueprint_asset_verification_status_lifecycle, docs_oohrena_vendor_dashboard_technical_blueprint_re_verification_cycle, docs_oohrena_vendor_dashboard_technical_blueprint_asset_id_format_ohr_state_city_type_seq [EXTRACTED 1.00]
- **Three-layer trust: installation proof, All Clear, monitoring feeding derived site status and exceptions** — docs_continuation_oohrena_continuation_sections_17_29_layer_1_installation_proof, docs_continuation_oohrena_continuation_sections_17_29_layer_2_owner_vendor_all_clear, docs_continuation_oohrena_continuation_sections_17_29_layer_3_independent_monitoring, docs_continuation_oohrena_continuation_sections_17_29_derived_site_verification_status, docs_continuation_oohrena_continuation_sections_17_29_layer_conflict_rules, docs_continuation_oohrena_continuation_sections_17_29_exception_management_system [EXTRACTED 1.00]
- **Completion report built from proof index, quantity reconciliation, timeline, acceptance and integrity rules** — docs_continuation_oohrena_continuation_sections_17_29_client_campaign_completion_report, docs_continuation_oohrena_continuation_sections_17_29_site_wise_proof_index, docs_continuation_oohrena_continuation_sections_17_29_material_and_quantity_reconciliation, docs_continuation_oohrena_continuation_sections_17_29_campaign_timeline, docs_continuation_oohrena_continuation_sections_17_29_client_acceptance_states, docs_continuation_oohrena_continuation_sections_17_29_branded_completion_pdf, docs_continuation_oohrena_continuation_sections_17_29_report_data_integrity_rules_22h [EXTRACTED 1.00]
- **Vendor/inventory dashboard design references** — docs_whatsapp_image_2026_11_28_at_11_41_14_am_oohrena_vendor_dashboard_mockup, docs_whatsapp_image_2026_11_28_at_11_41_13_am__2__billboard_inventory_dashboard, docs_whatsapp_image_2026_11_28_at_11_41_13_am__1__adquick_inventory_timeline [INFERRED 0.75]
- **Pilot-City Launch Marketing Creatives** — docs_whatsapp_image_2026_11_30_at_11_44_04_am__1__billboard_ad, docs_whatsapp_image_2026_11_30_at_11_44_04_am_promo_poster, docs_whatsapp_image_2026_11_30_at_11_44_05_am_landscape_banner [INFERRED 0.85]
- **Five Pilot Cities across creatives and UI mocks** — docs_whatsapp_image_2026_11_30_at_11_44_04_am__1__pilot_cities, docs_whatsapp_image_2026_11_30_at_11_44_05_am_pilot_cities, docs_uxui_gemini_generated_image_7b4nt27b4nt27b4n_pilot_banner, docs_uxui_gemini_generated_image_nv71mhnv71mhnv71_city_chips [INFERRED 0.95]

## Communities (149 total, 3 thin omitted)

### Community 0 - "Marketplace & Admin Queues UI"
Cohesion: 0.04
Nodes (110): NewLeadDialog(), plus(), ageText(), Decision, DecisionDialog(), KYC_FILTERS, LISTING_FILTERS, ListingHistoryModal() (+102 more)

### Community 1 - "API App, Audit & Partner Routes"
Cohesion: 0.07
Nodes (97): createApp(), limitHandler, audit(), AuditEntry, computeLogHash(), redact(), SECRET_KEYS, verifyAuditChain() (+89 more)

### Community 2 - "Web Build Dependencies"
Cohesion: 0.03
Nodes (104): dependencies, clsx@^2.1.1, date-fns@^4.1.0, @hookform/resolvers@^5.2.2, leaflet@^1.9.4, lucide-react@^0.575.0, @oohrena/shared@*, @radix-ui/react-accordion@^1.2.12 (+96 more)

### Community 3 - "Config, Seeds & Foundation Models"
Cohesion: 0.06
Nodes (83): cfg, pw, Config, encryptString(), ensureReferralCode(), newReferralCode(), resolveReferredBy(), withTransaction() (+75 more)

### Community 4 - "Inventory & Availability Services"
Cohesion: 0.06
Nodes (84): parseCsv(), arePhotosSimilar(), computePerceptualHash(), parseQuery(), ACTIVE_BLOCK_STATUSES, AvailabilityBlock, AvailabilityRequest, blockSchema (+76 more)

### Community 5 - "Lead & Client Deal Screens"
Cohesion: 0.05
Nodes (73): ClientProfileCard(), save(), Form, opt(), toForm(), ClientHeading(), LABEL, MyInquiries() (+65 more)

### Community 6 - "Vendor Dashboard & Onboarding UI"
Cohesion: 0.06
Nodes (67): VendorPayables(), GiftBox(), Btn(), KCard(), Photo(), Pill(), PilotBanner(), tidy() (+59 more)

### Community 7 - "Auth Shell & Registration UI"
Cohesion: 0.06
Nodes (59): AuthShell(), Field(), FormError(), COLS, PILOT_CITIES, PinLogo(), Tone, tones (+51 more)

### Community 8 - "Reports & Campaign Board"
Cohesion: 0.06
Nodes (73): AdminShell(), CampaignBoard(), STATUS_TONE, Action(), AvailabilityStrip(), CAT_COLORS, Donut(), FILTERS (+65 more)

### Community 9 - "Config, Storage & Execution Service"
Cohesion: 0.06
Nodes (71): DEV_KEY, Env, envBool, FileStorage, smtpUrl, decrypt(), decryptString(), encrypt() (+63 more)

### Community 10 - "UI Menus & Primitives"
Cohesion: 0.05
Nodes (63): item(), AccordionContent, AccordionItem, AccordionTrigger, Avatar, AvatarFallback, AvatarImage, Breadcrumb (+55 more)

### Community 11 - "Finance & PDF Reports"
Cohesion: 0.07
Nodes (64): PdfBlock, pdfMoney, renderPdf(), Booking, Invoice, Payment, PaymentHistory, VendorPayable (+56 more)

### Community 12 - "Quotes & Bookings Core"
Cohesion: 0.09
Nodes (65): AppError, pdfRate(), assignmentSchema, BookingHistory, bookingHistorySchema, bookingSchema, LeadAssignment, Override (+57 more)

### Community 13 - "Partner Network Admin & Cities"
Cohesion: 0.07
Nodes (54): CityRollout(), TONE, LocationMasters(), OWN_QUEUE, OwnershipAdmin(), reject(), RATE_QUEUE, RATE_TONE (+46 more)

### Community 14 - "Jobs, Notifications & Dev Server"
Cohesion: 0.06
Nodes (45): cfg, pw, logger, notificationSchema, NotificationTemplate, templateSchema, jobRoutes(), runsQuerySchema (+37 more)

### Community 15 - "Listing Editor & Inventory API"
Cohesion: 0.06
Nodes (52): blank(), Form, fromListing(), issueMap(), ListingEditor(), onServerError(), payload(), pickCategory() (+44 more)

### Community 16 - "Sidebar & Sheet UI"
Cohesion: 0.05
Nodes (43): @radix-ui/react-separator@^1.1.8, @radix-ui/react-tooltip@^1.2.8, Separator, SheetContent, SheetContentProps, SheetDescription, SheetFooter(), SheetHeader() (+35 more)

### Community 17 - "Execution Queues & Work Orders UI"
Cohesion: 0.08
Nodes (46): InstallationQueue(), decide(), IssueRow(), IssueTracker(), ProofQueue(), decide(), FilterTab, ProofGallery() (+38 more)

### Community 18 - "Router & Route Tree"
Cohesion: 0.04
Nodes (53): getRouter(), Route, Route, Route, Route, Route, Route, Route (+45 more)

### Community 19 - "Official Partner Applications UI"
Cohesion: 0.07
Nodes (45): ACTION_LABEL, ADMIN_ONLY, capabilityRows(), Detail(), move(), record(), NEEDS_REASON, PartnerReview() (+37 more)

### Community 20 - "Vendor Blueprint Build Plan"
Cohesion: 0.06
Nodes (49): Sprint 1 — P1 inventory core (release gate), P1-A Request more info + maintenance status, Phase 1 task order (T7 → P1-A → V1.11 → … → staging), audit_logs (append-only), Blueprint acceptance tests (AT-INV, AT-KYC, AT-QUO, AT-PRF, AT-PAY…), Vendor Dashboard build plan from Technical Blueprint v1.0, Decisions needed (D1 quotes, D2 payments, D3 asset code, D4 roles, D5 contact, D6 release gate, D7), P1 exit: AT-INV-01…AT-INV-20 pass (+41 more)

### Community 21 - "Dialogs, Carousel & Calendar UI"
Cohesion: 0.06
Nodes (40): embla-carousel-react@^8.6.0, @radix-ui/react-alert-dialog@^1.1.15, react-day-picker@^9.14.0, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter() (+32 more)

### Community 22 - "Docker Compose"
Cohesion: 0.05
Nodes (47): build, depends_on, environment, ports, volumes, VITE_API_URL, args, context (+39 more)

### Community 23 - "Service Work Orders UI"
Cohesion: 0.08
Nodes (36): move(), reject(), handleDemo(), IssueForm(), QUEUE, ServiceWorkOrders(), WorkOrderCard(), cancel() (+28 more)

### Community 24 - "Auth Input Schemas"
Cohesion: 0.05
Nodes (41): acceptTerms, address, assignWorkOrderFieldInput, AssignWorkOrderFieldInput, changePasswordInput, clientProfileUpdate, ClientProfileUpdate, consentInput (+33 more)

### Community 25 - "Quote/Booking/Availability Tests"
Cohesion: 0.08
Nodes (27): dir, { app, cfg }, hold(), managed(), uploadDir, { app, cfg }, approvedQuote(), uploadDir (+19 more)

### Community 26 - "API Test Helpers & Suites"
Cohesion: 0.23
Nodes (23): { app }, uploadDir, { app, cfg }, clientPayload(), createStaff(), GOOD_PW, mobileFor(), ORIGIN (+15 more)

### Community 27 - "Execution Tests & Fixtures"
Cohesion: 0.15
Nodes (30): Notification, A(), { app, cfg }, exec(), setStatus(), upload(), uploadDir, V() (+22 more)

### Community 28 - "Vendor Dashboard Blueprint Spec"
Cohesion: 0.07
Nodes (37): Layer 1 Installation Proof, Security Requirements 24.3, API Overview /api/v1, Asset ID Format OHR-STATE-CITY-TYPE-SEQ, Asset Verification Status Lifecycle, AT-INV Verified Inventory P1 Gate, Audit Logs Hash-chain, Booking State Machine (+29 more)

### Community 29 - "Finance Contracts & Models"
Cohesion: 0.07
Nodes (34): creditNoteSchema, invoiceSchema, payableSchema, paymentHistorySchema, paymentSchema, FinanceBooking, InvoiceRow, K (+26 more)

### Community 30 - "AdQuick Benchmark & Market Plan"
Cohesion: 0.07
Nodes (33): Admin Control Tower, AdQuick (global OOH SaaS benchmark), AdQuick vs Hoardex vs OOHRENA gap analysis, Business Operating System for Outdoor Advertising, Client Campaign Control Center (CCCC), Double-ledger money flow (collections, commission, vendor payable), 43-entity ER overview, Feature classification matrix (V01–V18, C01–C12, A01–A14) (+25 more)

### Community 31 - "Vendor Onboarding UX & Playbook"
Cohesion: 0.09
Nodes (35): Immediate agent execution plan (T6–T10), Public vendor profile /v/:vendorId (approved, non-DEMO only), Referral settings (coins b2b 100, b2c 50, c2c 25, c2v 50, sv 35, welcome 25, daily cap 20), Owner questions Q1–Q11, R1 Quick sign-up, PAN/GST after sign-in, R2 Onboarding wizard = PDF form sections A–L online, R3 Referral codes + coin wallet + gift box, R4 Vendor ID live on marketplace (public profile) (+27 more)

### Community 32 - "Super Admin KPI Dashboard Images"
Cohesion: 0.07
Nodes (36): Super Admin top nav (Dashboard, Avails, CRM, Campaigns, Vendor Campaigns, Clients, Sites, Reports), Filters: Date, Vendor, Stage, State, Format, KPI: Client Receivables, KPI: Gross Client Revenue, KPI: Gross Margin ($ and %), KPI: Total Vendor Payable, Reconciliation Table (per campaign: vendor, stage, revenue, payable, margin, Excel export), Vendor / Financial Reconciliation Dashboard (UI screenshot) (+28 more)

### Community 33 - "Vendor Onboarding Contracts"
Cohesion: 0.06
Nodes (31): gstin, pan, ASSET_REVIEW, AssetReview, AVAILABILITY_UPDATE_FREQUENCIES, BUSINESS_TYPE_LABEL, BUSINESS_TYPES, BusinessType (+23 more)

### Community 34 - "Inventory Dashboard Mockups"
Cohesion: 0.07
Nodes (35): City Selector + Billboard ID Search Header, Inventory Overview Donut (Available/Booked/Maintenance/Not Operational) + Inventory by Format Bar Chart, Recent Inventory Table: Billboard ID (AST-GWL-…), Location, Format, Size, Facing, Status, Availability, Inventory KPI Cards: Total Assets, Approved, Pending Verification, Correction Required, Available Now, Booked, Performance Analytics: Bookings vs Revenue, Cities/Sites, MP map, Banner: MVP PILOT ACTIVE Orai | Jhansi | Gwalior | Guna | Shivpuri, Mock contains placeholder/inconsistent sample data (non-pilot cities, garbled text), Sidebar Nav: Business Profile, KYC & Verification, My Inventory, Bulk Upload, Locations, Availability Calendar, Inquiries & Bookings, Campaigns & Work Orders, Finance & Settlements, Reports, Team Mgmt, Subscription & Billing (+27 more)

### Community 35 - "Partner Network Rate Cards"
Cohesion: 0.08
Nodes (31): CAT, MyAssetRow, OWN, RateComparison, RATES, PartnerCategory, AllClearParty, AssetOwnershipInput (+23 more)

### Community 36 - "API Dev Dependencies"
Cohesion: 0.09
Nodes (32): devDependencies, mongodb-memory-server@^11.3.0, supertest@^7.3.2, tsx@^4.23.15, @types/cookie-parser@^1.4.10, @types/cors@^2.8.19, @types/express@^5.0.6, @types/ioredis@^4.28.10 (+24 more)

### Community 37 - "API Runtime Dependencies"
Cohesion: 0.06
Nodes (33): dependencies, @aws-sdk/client-s3@^3.1173.0, bcryptjs@^3.0.3, cookie-parser@^1.4.7, cors@^2.8.6, express@^5.3.0, helmet@^8.3.0, ioredis@^6.0.0 (+25 more)

### Community 38 - "Quote Editor & Quote Maths"
Cohesion: 0.07
Nodes (28): linesFrom(), QuoteEditor(), set(), adminLeadCreateInput, BOOKING_TRANSITIONS, bookingCancelInput, bookingCreateInput, bookingRescheduleInput (+20 more)

### Community 39 - "Backup & Staff Scripts"
Cohesion: 0.11
Nodes (24): cfg, execAsync, main(), parseArgs(), recordEvent(), runBackup(), runRestore(), cfg (+16 more)

### Community 40 - "Official Partner Contracts"
Cohesion: 0.06
Nodes (26): cities, EXECUTION_WORK, executionCapabilityInput, hours, monitoringCapabilityInput, PARTNER_APP_EDITABLE, PARTNER_APP_OPEN, PARTNER_APP_TRANSITIONS (+18 more)

### Community 41 - "Service Work Order Routes"
Cohesion: 0.10
Nodes (28): creativeUpload, Doc, hasApprovedCreative(), listQuery, qcPassedFor(), qcUpload, PROOF_MIME, canSwoTransition() (+20 more)

### Community 42 - "Availability Calendar UI"
Cohesion: 0.08
Nodes (25): CELL, Calendar, Entry, MyLead, OwnerCalendar, SearchParams, ShortlistItem, VendorRequest (+17 more)

### Community 43 - "Roles, Ownership & Remaining Work"
Cohesion: 0.08
Nodes (27): Finance maker-checker tests, Five roles: Client, Vendor, Admin, Finance, Growth Partner, Asset register & custody checklist (domain, repo, hosting, DB, storage, keys, backups), DATA_ENCRYPTION_KEY (AES-256-GCM master key), Owner sign-off (authorized signatory), Company Ownership & Control Confirmation, Deployment & operations (Docker, CI, staging, backups, monitoring), Finish Modules 1–8 (client profile, printable quote, tax invoice PDF, credit note) (+19 more)

### Community 44 - "Inventory Category Contracts"
Cohesion: 0.07
Nodes (24): AttrDef, AttrType, checkCategory(), CRITICAL_FIELDS, DATA_TYPES, dataTypeInput, FLEET, H (+16 more)

### Community 45 - "Manual Test Plan & Status"
Cohesion: 0.08
Nodes (23): Admin Control Tower tests, Bug report format, Client flow tests: inquiry → quote → booking, Cross-checks: states, 375px, ₹ formatting, immutable IDs, Growth Partner tests, OOHRENA Manual Test Plan (MVP first draft), Seeded test accounts (@test.oohrena.local), Vendor workspace tests (+15 more)

### Community 46 - "MVP Audit & Acceptance Tests"
Cohesion: 0.11
Nodes (23): MVP acceptance tests AT-01…AT-30, Admin Control Tower control areas (§19.1), Client Campaign Completion & Digital Proof Report, Layer conflict rules (automatic exceptions), Master Developer Prompt — Continuation §17–29 (4 Dec 2026), Exception categories & severities, Exception management & corrective action (EXC-, extends ISS-), Finance, procurement, collections & settlements (§23) (+15 more)

### Community 47 - "VBCC Subscription Plans"
Cohesion: 0.11
Nodes (21): Developer status report (WORKING/PARTIAL/UI-DEMO/NOT STARTED/BLOCKED), Admin Control Tower requirements (sensitive actions logged), Admin Subscription Management configuration (limits never hard-coded), Backend data architecture & data dictionary, Basic plan (free) = Manage, Custom / Enterprise plan = Scale, Developer acceptance tests T01–T34, Development phases 1–5 (Foundation & Pilot → Expansion) (+13 more)

### Community 48 - "Execution Contracts"
Cohesion: 0.08
Nodes (24): gpsLabel(), INSTALLATION_PHASE_LABEL, INSTALLATION_PHASES, installationDecisionInput, InstallationPhase, installationProofInput, InstallationProofInput, issueCreateInput (+16 more)

### Community 49 - "Referral Coins Logic"
Cohesion: 0.12
Nodes (23): canTransitionReferral(), coinAdjustInput, CoinAdjustInput, coinIdemKey, CoinReason, generateReferralCode(), maskName(), MAX_COIN_ADJUST (+15 more)

### Community 50 - "MVP Compulsory Rules"
Cohesion: 0.12
Nodes (21): Admin override with mandatory reason, Lead assignment only to approved vendors, Bilingual glossary (English–Hindi), Booking-wise reconciliation statement, Cancellation and rescheduling fee rules applied by system, Module 3 — Central Admin Control Tower, Module 1 — Client Portal, Critical edits (location, rate, size) re-enter review (+13 more)

### Community 51 - "Audit Log & Settings Models"
Cohesion: 0.11
Nodes (18): AuditLog, AuditLogDoc, auditLogSchema, blocked, SystemSetting, SystemSettingHistory, systemSettingHistorySchema, systemSettingSchema (+10 more)

### Community 52 - "Landing Page & Hero"
Cohesion: 0.12
Nodes (21): HeroParticles(), PALETTE, Particle, qs(), SearchItem, useSearch(), BRAND_STEPS, Footer() (+13 more)

### Community 53 - "Web TS Config"
Cohesion: 0.08
Nodes (23): compilerOptions, allowImportingTsExtensions, exactOptionalPropertyTypes, jsx, lib, module, moduleResolution, noEmit (+15 more)

### Community 54 - "Continuation Appendices & Handover"
Cohesion: 0.12
Nodes (23): Admin Control Tower, Appendix A Developer Clarifications C-01 to C-11, Appendix B Completeness Check, AT-30 One Real Campaign End-to-End, Developer Handover Deliverables, Final OOHRENA Operating Formula, Four Commercial Control Levels, Go-Live Checklist and Approval Record (+15 more)

### Community 55 - "External Bookings"
Cohesion: 0.20
Nodes (20): ExternalBooking, ExternalBookingDoc, externalBookingSchema, historySchema, vendorExternalBookingRoutes(), lockListing(), cancelExternalBooking(), checkDates() (+12 more)

### Community 56 - "App Header & Account Menu"
Cohesion: 0.13
Nodes (17): @radix-ui/react-dropdown-menu@^2.1.16, AccountMenu(), AppHeader(), initials(), LeadQuickSearch(), DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem (+9 more)

### Community 57 - "Error Reporting & Toasts"
Cohesion: 0.12
Nodes (13): Toaster(), ToasterProps, describeThrown(), LovableErrorOptions, LovableEvents, reportLovableError(), Window, captureReferralCode() (+5 more)

### Community 58 - "Director Decisions & Clarifications"
Cohesion: 0.11
Nodes (18): Developer clarifications C-01…C-11, Decisions needed (D-01, D-06, D-09, D-12, Q-01…Q-05), Director's directives (Dec 2026) — binding, Master MVP Development & Launch Blueprint v1.0, Master Blueprint open P0/P1 items (C02, A07, A06, T02, T05…), Module status table (14 modules), MVP Completion Audit and Gap Report (4 Dec 2026), MVP Completion & Integration Blueprint v1.0 (+10 more)

### Community 59 - "Alerts & Toggles UI"
Cohesion: 0.12
Nodes (18): class-variance-authority@^0.7.1, @radix-ui/react-toggle@^1.1.10, @radix-ui/react-toggle-group@^1.1.11, Alert, AlertDescription, AlertTitle, alertVariants, Badge() (+10 more)

### Community 60 - "Database Schema Docs"
Cohesion: 0.15
Nodes (22): Booking & availability concurrency lifecycle (availabilityRev, 48h hold), availability (per inventory per day), availability_requests holds (HLD-), bookings (BK-), campaigns (CMP-), clients collection (CLT-), credit_notes (CRN-), Entity-relationship diagram (Mermaid) (+14 more)

### Community 61 - "Double-Booking Prevention Spec"
Cohesion: 0.10
Nodes (18): Double booking prevented by backend transactions & DB constraints, Vendors cannot change confirmed bookings; change request only, External bookings block marketplace dates, Inquiry to settlement flow, KYC status lifecycle (Not Submitted…Suspended), Owned vs Authorized/Managed inventory, Stage 8: Availability Management, Stage 2: Business Profile (+10 more)

### Community 62 - "CI Workflow"
Cohesion: 0.10
Nodes (20): jobs, verify, name, on, pull_request, push, branches, branches (+12 more)

### Community 63 - "Demo Flow Scripts"
Cohesion: 0.15
Nodes (18): call(), chunk(), CRC, crc32(), day(), file(), Json, Listing (+10 more)

### Community 64 - "City Rollout & Location Masters"
Cohesion: 0.11
Nodes (17): cityRolloutSchema, historySchema, LocationMaster, locationMasterSchema, CITY_STATUS_LABEL, CITY_STATUSES, CITY_TRANSITIONS, cityRolloutCreateInput (+9 more)

### Community 65 - "External Bookings Panel UI"
Cohesion: 0.19
Nodes (17): BookingDialog(), save(), errText(), ExternalBookingsPanel(), iso(), STAGE_TONE, ExternalBookingForm, externalBookingsCsvUrl() (+9 more)

### Community 66 - "Master MVP Blueprint & Pilot Cities"
Cohesion: 0.12
Nodes (15): City status (Inactive/Internal/Pilot/Public) as config flag, Decisions Register D-01…D-19, OOHRENA Master MVP Development & Launch Blueprint, Database design: 43 entities in clusters, Five-city pilot (Orai, Jhansi, Gwalior, Guna, Shivpuri), Appendix A: Mermaid ER source, Organization-level data isolation (cross-org returns not found), MVP priority classification P0/P1/P2 (V01–V18, C01–C12, A01–A14, T01–T07) (+7 more)

### Community 67 - "KYC & Payment Security Spec"
Cohesion: 0.10
Nodes (19): Bank Account Verification and 48h Payout Hold, Duplicate Vendor Detection, KYC Documents, KYC Status State Machine, Payment Security Controls, Permission Matrix 2.1, Role auditor_readonly, Role corp_buyer (+11 more)

### Community 68 - "Vendor DB Table Spec"
Cohesion: 0.10
Nodes (20): Database Structure, Table asset_availability, Table asset_media, Table asset_verifications, Table assets, Table audit_logs, Table bookings, Table invoices (+12 more)

### Community 69 - "shadcn Components Config"
Cohesion: 0.11
Nodes (18): aliases, components, hooks, lib, ui, utils, iconLibrary, registries (+10 more)

### Community 70 - "Client Completion Report Spec"
Cohesion: 0.12
Nodes (17): Branded Completion PDF, Campaign Timeline, Client acceptance states (Report Available → Final Acceptance), Client Campaign Completion Report, Client dashboard 14 views & per-site card, Client Objection, Commission Slabs 20/15 Percent, Corrective Work Order (+9 more)

### Community 71 - "Form Primitives"
Cohesion: 0.14
Nodes (16): @radix-ui/react-label@^2.1.8, @radix-ui/react-slot@^1.2.4, react-hook-form@^7.71.2, FormControl, FormDescription, FormFieldContext, FormFieldContextValue, FormItem (+8 more)

### Community 72 - "Onboarding Wizard API"
Cohesion: 0.16
Nodes (15): OnboardingWizardProps, fetchOnboarding(), K, OnboardingSubmitResult, SavedOnboardingStep, saveOnboardingStep(), submitOnboarding(), useOnboarding() (+7 more)

### Community 73 - "Quote Cart & Shortlist"
Cohesion: 0.16
Nodes (12): useShortlist(), useToggleShortlist(), CART_MAX, CartSite, EMPTY, isSite(), listeners, QuoteCart (+4 more)

### Community 74 - "External Booking Contracts"
Cohesion: 0.12
Nodes (17): daysInclusive(), isoDate, range, BLOCK_TYPE_LABEL, BLOCK_TYPES, BlockType, dates(), details (+9 more)

### Community 75 - "Business ID Formats"
Cohesion: 0.15
Nodes (15): formatId(), formatInventoryId(), ID_FORMATS, IdPrefix, quoteVersionId(), Permission, PERMISSIONS, ROLE_LABELS (+7 more)

### Community 76 - "Onboarding Step Schemas"
Cohesion: 0.11
Nodes (17): isOnboardingStep(), ONBOARDING_STEP_SCHEMAS, ONBOARDING_STEPS, onboardingBusinessInput, onboardingCategoryInput, onboardingDeclarationInput, onboardingExecutionInput, onboardingSlaInput (+9 more)

### Community 77 - "SSR Server & Error Page"
Cohesion: 0.19
Nodes (12): @tanstack/react-start@1.168.60, consumeLastCapturedError(), renderErrorPage(), fetch(), getServerEntry(), isH3SwallowedErrorBody(), normalizeCatastrophicSsrResponse(), ServerEntry (+4 more)

### Community 78 - "Quick Quote Form"
Cohesion: 0.21
Nodes (16): Budget, BUDGETS, dayText(), firstErrors(), iso(), Length, LENGTHS, plus() (+8 more)

### Community 79 - "Phase 1 Plan & Next Tasks"
Cohesion: 0.13
Nodes (17): Founder's initial direction (28 Nov 2026 agenda), Blocked decisions D1–D7 (product owner), Feature branch workflow (PR into main, tests + typecheck + build), Later phases P2–P5 + non-functional, Next tasks handoff (24 Nov 2026, older plan), Sprint 2 — rest of P1 (KYC V1.1–V1.6 etc.), Founder's Technology Vision & Development Blueprint (DOC-20261126-WA0001), Owner decisions first (database, territory levels, Super Vendor Q6, D3, D6) (+9 more)

### Community 80 - "About OOHRENA Brochure"
Cohesion: 0.14
Nodes (16): Availability Calendar, Double-booking Prevention, Ab Advertising Sirf Dikhegi Nahi Track Bhi Hogi, About OOHRENA, Admin Control Tower, Booking Double-booking Prevention and 48h Hold, Built Module Status, Campaign Flow 8 Steps (+8 more)

### Community 81 - "Shared Package Manifest"
Cohesion: 0.14
Nodes (16): dependencies, zod@^4.6.7, devDependencies, typescript@^5.8.3, vitest@^4.1.10, exports, typescript, vitest (+8 more)

### Community 82 - "Geo & City Masters"
Cohesion: 0.16
Nodes (14): allMasterCities(), buildLocationEntries(), citiesForDistrict(), citiesForState(), CustomLocationRow, DistrictMaster, INDIA_GEO_MASTER, locationMasterCreateInput (+6 more)

### Community 83 - "Vendor KYC Contracts"
Cohesion: 0.12
Nodes (16): IFSC_RE, KYC_DOC_TYPES, KYC_STATUSES, KYC_TRANSITIONS, kycDecisionInput, KycDocType, KycStatus, MAX_PHOTO_BYTES (+8 more)

### Community 84 - "Handoff & Demo Script"
Cohesion: 0.15
Nodes (16): Open decisions for Director (Q-05, C02, Q-04), Partner network build order P-1…P-10, Three-layer verification (L1 install, L2 All Clear, L3 monitoring), Artwork approval (CRV-) before printing, Client questions Q-03, Q-04, Q-05, Demo flow steps 1–9 (marketplace → finance/audit), DEMO_SCRIPT_HINGLISH.md (docs/DEMO_SCRIPT_HINGLISH.md), Printing → QC → Dispatch → Installation gate (+8 more)

### Community 85 - "Onboarding Architecture & Anti-fraud"
Cohesion: 0.18
Nodes (12): Security & anti-fraud controls (self-referral, caps, enumeration), Onboarding/referral/wallet API contract, CoinLedger (CNL-) append-only ledger, Module boundaries (Identity, onboarding, review, referral & coins, public profile, network), Vendor onboarding, referral coins & vendor profile — architecture, Vendor onboarding state machine (draft → submitted → approved/rejected), referrals.onUserRegistered sign-up transaction, Referral (RFL-) model (+4 more)

### Community 86 - "Render Deploy Config"
Cohesion: 0.12
Nodes (15): key, sync, value, services, autoDeploy, branch, buildCommand, envVars (+7 more)

### Community 87 - "API Scripts"
Cohesion: 0.13
Nodes (15): scripts, build, create-staff, create-staff:prod, dev, dev:memory, migrate:pan-index, seed (+7 more)

### Community 88 - "Root Package Manifest"
Cohesion: 0.13
Nodes (14): engines, node, name, private, scripts, dev:api, dev:api:memory, dev:web (+6 more)

### Community 89 - "UI/UX Overhaul Prompt & Gap Review"
Cohesion: 0.15
Nodes (13): Acceptance tests T-01–T-14, mvp-gap-analysis.md (apps/web/.lovable/reviews/mvp-gap-analysis.md), Frontend-only (browser-array) MVP gap analysis, roadmap.md (apps/web/roadmap.md), Production MVP acceptance deferred until backend integration, Task 4 Vendor availability calendar (drag-to-block), Task 3 Campaign stepper + ProofGallery, Task 1 DataTable integration (+5 more)

### Community 90 - "Command Palette UI"
Cohesion: 0.15
Nodes (13): cmdk@^1.1.1, @radix-ui/react-dialog@^1.1.15, Command, CommandDialog(), CommandEmpty, CommandGroup, CommandInput, CommandItem (+5 more)

### Community 91 - "Wallet Panel"
Cohesion: 0.23
Nodes (12): KIND_LABEL, REASON_LABEL, REF_STATUS_LABEL, REF_STATUS_TONE, WalletPanel(), copyLink(), shareNative(), useMyReferrals() (+4 more)

### Community 92 - "Agent Instructions & Pitfalls"
Cohesion: 0.17
Nodes (11): Definition of done, AGENTS.md (AGENTS.md), Feature pattern: contract→model→service→route→tests→web, kit.tsx design primitives, Known pitfalls (router shadowing, Mongoose 9, replica set), npm workspaces monorepo (apps/api, apps/web, packages/shared), AGENTS.md (apps/web/AGENTS.md), ANTIGRAVITY_NEXT_STEPS_HINGLISH.md (docs/ANTIGRAVITY_NEXT_STEPS_HINGLISH.md) (+3 more)

### Community 93 - "Demo Guide & README"
Cohesion: 0.17
Nodes (12): State diagrams (availability, booking, payment, OPA, execution), Module 8: Invoicing, Payments & Reconciliation (COMPLETE), Demo logins per role, 15–20 min demo order, DEMO_GUIDE_HINGLISH.md (docs/DEMO_GUIDE_HINGLISH.md), Launch estimate (live link, pilot, public), Seeded demo data (LD-2026-000001 full chain), Financial maker-checker state machine (+4 more)

### Community 94 - "Vendor Inventory Tests"
Cohesion: 0.23
Nodes (12): addPhoto(), { app, cfg }, approvedVendor(), createListing(), hoarding(), liveListing(), newVendor(), PDF (+4 more)

### Community 95 - "Charts UI"
Cohesion: 0.22
Nodes (12): recharts@^2.15.4, ChartConfig, ChartContainer, ChartContext, ChartContextProps, ChartLegendContent, ChartStyle(), ChartTooltipContent (+4 more)

### Community 96 - "Client Transparency & ID Scheme"
Cohesion: 0.15
Nodes (11): Financial ledgers (Payment, Vendor Payable, Commission, Platform Revenue), Module D: Transaction & Execution Engine, Public ID scheme (VND/CLT/AST/LST/CMP/QTN/BKG/SBK/WO/PRF/PAY/INV/STL/TKT), End-to-end workflow (inquiry to closure, 12 steps), Lead ID (LD-2026-000001), Listing status: Draft→Pending→Approved/Rejected/Suspended, Status transition logic tables, Technical handover requirements (12 deliverables) (+3 more)

### Community 97 - "Design Tokens & Bolt Memory"
Cohesion: 0.17
Nodes (8): Design system tokens (navy/saffron/verified, oklch), memory.md (.bolt/memory.md), OOHRENA 360° OOH + Digital Ad Marketplace, Clean Commercial visual direction (Midnight Navy, Saffron), README.md (apps/web/README.md), Lead→Quote→Booking→WO→Campaign→Escrow record chain, Lovable editor project, Module 9: Reporting, Notifications & Audit (COMPLETE)

### Community 98 - "Completion Report Modules"
Cohesion: 0.17
Nodes (10): COMPLETION_REPORT.md (docs/COMPLETION_REPORT.md), Module 1: Client Discovery & Inquiry (COMPLETE), Module 10: Security, Roles & Admin Control (COMPLETE), Module 2: Vendor Onboarding & KYC (COMPLETE), Module 3: Inventory Lifecycle & Verification (COMPLETE), Module 4: Quotation & Proposal (COMPLETE), Module 5: Booking & Work Order (COMPLETE), Module 6: Campaign Execution & Proof (COMPLETE) (+2 more)

### Community 99 - "MVP Ready Definition"
Cohesion: 0.20
Nodes (12): MVP Ready = one real campaign end-to-end, Module acceptance criteria (OP-01…RPT-01), Admin Control Tower, AdQuick (benchmark), AdQuick vs OOHRENA gap analysis, Client Campaign Control Center (CCCC), ADQUICK_BENCHMARK_AND_ARCHITECTURE.md (docs/ADQUICK_BENCHMARK_AND_ARCHITECTURE.md), Database entities and API architecture (+4 more)

### Community 100 - "Partner Network Models"
Cohesion: 0.17
Nodes (11): AssetOwnership, assetOwnershipSchema, offerSchema, rateCardSchema, rateVersionSchema, serviceItemSchema, RATE_UNITS, ALL_CLEAR_PARTIES (+3 more)

### Community 101 - "API TS Config"
Cohesion: 0.17
Nodes (11): compilerOptions, esModuleInterop, module, moduleResolution, noEmit, noUncheckedIndexedAccess, skipLibCheck, strict (+3 more)

### Community 102 - "Overview & Hinglish Status"
Cohesion: 0.17
Nodes (11): Tool mein abhi kya-kya hai (built modules), Ek campaign shuru se ant tak (8-step flow), Client Transparency First promises, Overview design tokens (navy, saffron), FAQ (mobile, online payment, media types, vendor contact), Traceable ID chain LD → QT → BK → WO → CMP → PAY, Launch roadmap (1–2 din, 2–3 hafte, 4–6 hafte), OOHRENA Overview (Hinglish one-pager, 23 Nov 2026) (+3 more)

### Community 103 - "Vendor Blueprint Platform Features"
Cohesion: 0.18
Nodes (12): Background Jobs, Chat Filter, Contact Masking, Corporate Enquiry Flow, Double-entry Ledger, GST CGST SGST IGST Auto-calc, Leakage Prevention, Quotation Management (+4 more)

### Community 104 - "Notification Providers"
Cohesion: 0.29
Nodes (6): configureNotifications(), ConsoleNotificationProvider, NotificationProvider, SmtpNotificationProvider, UnconfiguredMessagingProvider, NotificationChannel

### Community 105 - "Three-Layer Verification"
Cohesion: 0.20
Nodes (11): Derived site verification status (server-evaluated), Layer 2 Owner Vendor All Clear, Layer 3 Independent Monitoring, Layer Conflict Rules, Mandatory Monitoring Outcomes, Monitoring Work Order, Reinspection workflow (new linked Monitoring WO), Three-Layer Verification System (+3 more)

### Community 106 - "Deployment Guides"
Cohesion: 0.22
Nodes (10): DEPLOY_VERCEL_RENDER.md (docs/DEPLOY_VERCEL_RENDER.md), Render environment variables (MONGODB_URI, DATA_ENCRYPTION_KEY, S3_*, SMTP_URL), Post-deploy smoke test, Vercel web + Render API with /api rewrite, API environment variables (config.ts), LAUNCH_GUIDE.md (docs/LAUNCH_GUIDE.md), Go-live checklist, Smoke test after every deploy (+2 more)

### Community 107 - "Shared TS Config"
Cohesion: 0.18
Nodes (10): compilerOptions, allowImportingTsExtensions, module, moduleResolution, noEmit, noUncheckedIndexedAccess, skipLibCheck, strict (+2 more)

### Community 108 - "Service Work Order Models"
Cohesion: 0.20
Nodes (9): Creative, creativeSchema, historySchema, ServiceWorkOrder, serviceWorkOrderSchema, CREATIVE_STATUSES, QC_RESULTS, SWO_STATUSES (+1 more)

### Community 109 - "Navigation Menu UI"
Cohesion: 0.24
Nodes (9): @radix-ui/react-navigation-menu@^1.2.14, NavigationMenu, NavigationMenuContent, NavigationMenuIndicator, NavigationMenuList, NavigationMenuTrigger, navigationMenuTriggerStyle, NavigationMenuViewport (+1 more)

### Community 110 - "Drawer UI"
Cohesion: 0.22
Nodes (8): vaul@^1.1.2, DrawerContent, DrawerDescription, DrawerFooter(), DrawerHeader(), DrawerOverlay, DrawerTitle, vaul

### Community 111 - "Web Scripts"
Cohesion: 0.20
Nodes (10): scripts, build, build:dev, dev, format, lint, preview, test (+2 more)

### Community 112 - "Auth Gate & Role Routing"
Cohesion: 0.31
Nodes (8): AuthGate(), GateMessage(), isPublicPath(), ROLE_HOME, ROLE_LABEL, rolesFor(), safeRedirect(), Route

### Community 113 - "System Settings Contracts"
Cohesion: 0.20
Nodes (9): DEFAULT_SYSTEM_SETTINGS, isSensitiveSetting(), SENSITIVE_SETTING_KEYS, settingApproveInput, SettingApproveInput, settingUpdateInput, SettingUpdateInput, SystemSettingItem (+1 more)

### Community 114 - "Non-negotiable Rules"
Cohesion: 0.25
Nodes (4): Official Partner = Verified Service Provider (OPA, isActivePartner), Vendor Business Control Center (VBCC) — do not modify, Service Work Orders (SWO-) to Active partners, VBCC Basic external bookings (XBK-)

### Community 115 - "IDs & Status Transitions"
Cohesion: 0.31
Nodes (9): nextId business ID formats, Status transition tables (409 INVALID_TRANSITION), IDS_AND_STATUSES.md (docs/IDS_AND_STATUSES.md), ID formats and prefixes table, Vendor KYC lifecycle (KYC_STATUSES), Lead lifecycle (LEAD_STATUSES), Inventory listing lifecycle + critical field guard, Quotation decisions and versioning (+1 more)

### Community 116 - "Official Partner Models"
Cohesion: 0.22
Nodes (8): checkSchema, docSchema, historySchema, officialPartnerApplicationSchema, PARTNER_APP_STATUSES, PARTNER_CATEGORIES, PARTNER_CHECK_RESULTS, PARTNER_DOC_TYPES

### Community 117 - "Referral & Coin Ledger Models"
Cohesion: 0.22
Nodes (8): blocked, CoinLedger, coinLedgerSchema, Referral, referralSchema, COIN_BUCKETS, COIN_REASONS, REFERRAL_STATUSES

### Community 118 - "VBCC Verification & Plans"
Cohesion: 0.22
Nodes (8): Asset verification statuses (Draft…Reverification Required), Eight availability statuses (Available Now…Seasonal Availability), Module A: VBCC (Vendor Business Control Center), Vendor dashboard (eleven cards), Vendor plans: Basic (Manage) / Pro (Grow) / Enterprise (Scale), Asset status lifecycle (Reverification never returns straight to Approved), Stage 6: Asset Verification, Three interfaces (VBCC, Admin Control Tower, Client Campaign Control Center) on one backend

### Community 119 - "CCCC Booking Flow Spec"
Cohesion: 0.28
Nodes (8): Booking flow: quote approved→hold→payment record→admin confirmation→Booking/Site Booking IDs→Work Order, Campaign brief with permanent Campaign ID, Module B: CCCC (Client Campaign Control Center), Site Booking (one per site, SBK), Availability status lifecycle (Available/Hold/Pending Vendor Confirmation/Booked/Expired/Blocked), Fixed-period hoardings / LED slots / vehicle fleet quantity logic, Module 5 — Smart Location & Availability Engine, Temporary holds with automatic expiry (default 48h)

### Community 120 - "API Error Types"
Cohesion: 0.25
Nodes (5): ApiError, ApiSuccess, ErrorCode, SessionUser, Role

### Community 121 - "Multi-tenant Architecture Diagram"
Cohesion: 0.43
Nodes (8): Business layer: shared app instance, Data layer: shared tables vs separate tables per tenant, Management layer: directory services, security, provisioning, Mediation layer (routes tenant ID to presentation/business), Multi-tenant architecture diagram, Presentation layer (per-tenant views), Shared server hardware & OS layer, Tenant users (Tenant 1/2/3)

### Community 122 - "Job Lock Models"
Cohesion: 0.29
Nodes (6): JobLock, JobLockDoc, jobLockSchema, JobRun, JobRunDoc, jobRunSchema

### Community 123 - "OTP Input UI"
Cohesion: 0.29
Nodes (6): input-otp@^1.4.2, InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot, input-otp

### Community 124 - "Data Table Test"
Cohesion: 0.29
Nodes (5): react-dom@^19.2.0, COLUMNS, Row, ROWS, react-dom

### Community 125 - "Error Capture"
Cohesion: 0.38
Nodes (4): describeError(), describeStatus(), originalConsoleError, safeStringify()

### Community 126 - "Execution Proof Spec"
Cohesion: 0.29
Nodes (5): Module E: Execution Proof & Trust Engine, Proof types (pre-install, install, post-install, periodic monitoring, maintenance, removal), Admin proof verification/rejection with mandatory reason, Module 7 — Campaign Execution & Proof of Display, Private storage served via signed expiring URLs

### Community 127 - "Map View"
Cohesion: 0.40
Nodes (5): react-leaflet@^5, Fit(), MapPoint, MapView(), react-leaflet

### Community 128 - "Security & Roles Spec"
Cohesion: 0.33
Nodes (5): API layer: auth, role permission, org isolation, entitlement, validation, rate limiting, Database backup and tested restore, Consent & confidentiality/anti-circumvention agreements, Five roles: Client, Vendor, Admin, Growth Partner, Finance/Audit, Module 10 — Security, Roles, Privacy & System Management

### Community 129 - "Rate Level Validation"
Cohesion: 0.40
Nodes (5): assetOwnershipInput, rateLevelIssues(), rateSetLevelsInput, serviceItemCreateInput, STARTER_SERVICE_ITEMS

### Community 130 - "Agent Rules & Route Docs"
Cohesion: 0.40
Nodes (4): oohrena.md (.agent/rules/oohrena.md), README.md (apps/web/src/routes/README.md), TanStack Start file-based routing conventions, routeTree.gen.ts auto-generated

### Community 131 - "Demo DB Reset"
Cohesion: 0.40
Nodes (3): dotenv@^17.2.0, collections, dotenv

### Community 132 - "Radio Group UI"
Cohesion: 0.40
Nodes (4): @radix-ui/react-radio-group@^1.3.8, RadioGroup, RadioGroupItem, @radix-ui/react-radio-group

### Community 133 - "Admin Layout"
Cohesion: 0.40
Nodes (4): ADMIN_TABS, AdminTab, AdminLayout(), Route

### Community 134 - "Referral API Client"
Cohesion: 0.40
Nodes (4): MyReferralsResponse, MyWalletResponse, CoinLedgerItem, ReferralListItem

### Community 135 - "Vercel Config"
Cohesion: 0.40
Nodes (4): buildCommand, framework, installCommand, $schema

### Community 136 - "API Bundle Build"
Cohesion: 0.50
Nodes (3): bundleWorkspaceOnly, esbuild@^0.28.2, esbuild

### Community 137 - "Mongo App Role"
Cohesion: 0.50
Nodes (3): appCollections, crud, target

### Community 138 - "Hover Card UI"
Cohesion: 0.50
Nodes (3): @radix-ui/react-hover-card@^1.1.15, HoverCardContent, @radix-ui/react-hover-card

### Community 139 - "Popover UI"
Cohesion: 0.50
Nodes (3): @radix-ui/react-popover@^1.1.15, PopoverContent, @radix-ui/react-popover

### Community 140 - "Progress UI"
Cohesion: 0.50
Nodes (3): @radix-ui/react-progress@^1.1.8, Progress, @radix-ui/react-progress

### Community 141 - "Slider UI"
Cohesion: 0.50
Nodes (3): @radix-ui/react-slider@^1.3.6, Slider, @radix-ui/react-slider

### Community 142 - "Switch UI"
Cohesion: 0.50
Nodes (3): @radix-ui/react-switch@^1.2.6, Switch, @radix-ui/react-switch

### Community 143 - "Lead Detail Actions"
Cohesion: 0.50
Nodes (4): run(), errMsg(), save(), run()

### Community 144 - "Admin Control Tower Spec"
Cohesion: 0.50
Nodes (3): Admin roles (Super Admin, Ops, Vendor Verification, Inventory Reviewer, Campaign Mgr, Finance, Support, City Ops, Auditor), Module C: Admin Control Tower (26 modules), Service partners assigned via work orders

### Community 145 - "Service Work Order Helpers"
Cohesion: 0.67
Nodes (3): iso(), shape(), withVendorNames()

## Ambiguous Edges - Review These
- `Vendor/Admin Dashboard UI Mockup (Overview)` → `Mock contains placeholder/inconsistent sample data (non-pilot cities, garbled text)`  [AMBIGUOUS]
  docs/uxui/Gemini_Generated_Image_7b4nt27b4nt27b4n.png · relation: conceptually_related_to

## Knowledge Gaps
- **269 isolated node(s):** `RFC-4180`, `robots.txt (apps/web/public/robots.txt)`, `roadmap.md (apps/web/roadmap.md)`, `Feature pattern: contract→model→service→route→tests→web`, `Known pitfalls (router shadowing, Mongoose 9, replica set)` (+264 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1139 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `cn()` connect `UI Menus & Primitives` to `Marketplace & Admin Queues UI`, `Radio Group UI`, `Lead & Client Deal Screens`, `Vendor Dashboard & Onboarding UI`, `Auth Shell & Registration UI`, `Reports & Campaign Board`, `Hover Card UI`, `Popover UI`, `Progress UI`, `Partner Network Admin & Cities`, `Slider UI`, `Switch UI`, `Sidebar & Sheet UI`, `Execution Queues & Work Orders UI`, `Official Partner Applications UI`, `Dialogs, Carousel & Calendar UI`, `Service Work Orders UI`, `Availability Calendar UI`, `Landing Page & Hero`, `App Header & Account Menu`, `Alerts & Toggles UI`, `Form Primitives`, `Quick Quote Form`, `Command Palette UI`, `Charts UI`, `Navigation Menu UI`, `Drawer UI`, `OTP Input UI`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **What connects `RFC-4180`, `robots.txt (apps/web/public/robots.txt)`, `roadmap.md (apps/web/roadmap.md)` to the rest of the system?**
  _269 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Marketplace & Admin Queues UI` be split into smaller, more focused modules?**
  _Cohesion score 0.0392088827203331 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Auth Shell & Registration UI` to `Marketplace & Admin Queues UI`, `Web Build Dependencies`, `Radio Group UI`, `Lead & Client Deal Screens`, `Vendor Dashboard & Onboarding UI`, `Reports & Campaign Board`, `UI Menus & Primitives`, `Hover Card UI`, `Popover UI`, `Partner Network Admin & Cities`, `Progress UI`, `Listing Editor & Inventory API`, `Sidebar & Sheet UI`, `Execution Queues & Work Orders UI`, `Slider UI`, `Official Partner Applications UI`, `Switch UI`, `Dialogs, Carousel & Calendar UI`, `Service Work Orders UI`, `Availability Calendar UI`, `Landing Page & Hero`, `App Header & Account Menu`, `Error Reporting & Toasts`, `Alerts & Toggles UI`, `External Bookings Panel UI`, `Form Primitives`, `Quote Cart & Shortlist`, `Quick Quote Form`, `Command Palette UI`, `Charts UI`, `Navigation Menu UI`, `Drawer UI`, `Auth Gate & Role Routing`, `OTP Input UI`, `Data Table Test`, `Map View`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Should `API App, Audit & Partner Routes` be split into smaller, more focused modules?**
  _Cohesion score 0.06969026548672566 - nodes in this community are weakly interconnected._
- **Why does `express` connect `API App, Audit & Partner Routes` to `Config, Seeds & Foundation Models`, `Inventory & Availability Services`, `API Dev Dependencies`, `API Runtime Dependencies`, `Config, Storage & Execution Service`, `Service Work Order Routes`, `Finance & PDF Reports`, `Quotes & Bookings Core`, `Jobs, Notifications & Dev Server`, `Audit Log & Settings Models`, `External Bookings`, `API Test Helpers & Suites`, `Execution Tests & Fixtures`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Vendor/Admin Dashboard UI Mockup (Overview)` and `Mock contains placeholder/inconsistent sample data (non-pilot cities, garbled text)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._