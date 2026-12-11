# OOHRENA — MVP completion audit and gap report

Date: 4 Dec 2026. Branch: `feat/city-status-and-partner-network`.

Sources checked against the code on `main` (commit `6e98421`):

- **Master MVP Development & Launch Blueprint v1.0** (Part 1–10, Appendix B) — called *Master* below.
- **MVP Completion & Integration Blueprint v1.0** (Sections 1–18) — called *Completion* below. Its §3 asks for this audit
  *before* any restructuring, and its Definition of Done says the audit must be approved first.

Both PDFs say every feature is "Proposed" until the team confirms it against the code. This file does that.

---

## 1. Stack (Master D-01, Part 5.1)

| Question | Answer from the code |
|---|---|
| Language / framework | TypeScript. API: Express 5 (`apps/api`). Web: React + TanStack Start/Router (`apps/web`). Shared rules: `packages/shared`. One repo, npm workspaces. |
| Application style | Modular monolith — exactly what Master Part 5 recommends. One API, one web app with role areas (client, vendor, admin, finance, partner). |
| Database | **MongoDB (Mongoose 9) on a replica set**, not a relational DB. Master says a document DB is acceptable "only if the team proves equivalent guarantees". Proof in the repo: multi-document transactions (`lib/transactions.ts`), `availabilityRev` compare-and-set for holds/bookings (`services/availability.ts`), unique indexes on every business ID, concurrency test "parallel requests: exactly one wins". **Founder decision D-01 still needed to accept this.** |
| Auth / roles / isolation | Session cookie + bearer, RBAC matrix in `packages/shared/src/roles.ts`, object-level checks (other user's ID → 404), 2FA for staff, lockout, rate limits, CSRF. |
| Files | `saveUpload` / `readUpload`, S3 / Mongo / disk backends, AES-256-GCM for KYC and payment files, signed short-lived URLs for proof. |
| Jobs | `job-runner` with hold expiry, proof reminders, re-verify reminders. |
| Notifications | Template dispatcher with console/log provider. **No real SMS/OTP provider yet** (needs DLT sender). |
| Payments | Manual receipts with proof file, maker-checker. No gateway (Master marks gateway P1). |
| Tests | ~170 API tests (vitest + supertest + in-memory replica set), shared unit tests. |

## 2. Module status (Completion §3 table)

Working = built end-to-end with API tests. Partial = parts missing (listed).

| # | Module | Status | Gap against the two blueprints |
|---|---|---|---|
| 1 | Vendor registration | Working | Mobile OTP needs an SMS provider (owner item). |
| 2 | VBCC | Working | Dashboard has most of Master's 11 cards; check "Correction Required", "Unavailable" and "Vendor Payables" tiles. |
| 3 | Vendor profile | Working | Onboarding wizard, public vendor profile. |
| 4 | Media inventory | Working | Single upload + CSV import with row errors. Excel import is P2. |
| 5 | Asset approval | Partial | Draft → Pending → Approved works. Master's full list (Correction Required, Reverification Required, Suspended …) is build-plan V1.8 / V1.13. |
| 6 | Admin dashboard | Working | Global city filter not on every queue yet. |
| 7 | Client registration / dashboard | Working | Client types (individual / business / agency) — confirm field exists. |
| 8 | Campaign management | Partial | `CMP-` is created per booking. Master wants a **campaign brief with its own Campaign ID before the quote** (C02). Today the brief is the inquiry (`LD-`). |
| 9 | Booking | Working | Holds with expiry, atomic confirmation, `BK-` + `WO-` per vendor. Master's per-site booking ID (`SBK-`) is not separate. |
| 10 | Work orders | Partial | One work-order type (media/installation by the vendor). Completion §14 wants **separate** design / printing / installation / site-condition / monitoring / maintenance work orders assigned to partners. |
| 11 | Proof upload | Working | Server timestamp, honest GPS label, admin verify/reject, signed URLs. Completion §17 Layer 2 (owner All Clear) and Layer 3 (independent monitor) are **not built**. |
| 12 | Payment tracking | Working | Receipts, payables, refunds, credit notes, reconciliation. Commission is a config value, not a rate table with effective dates (Master A07). No settlement record (`STL-`). |
| 13 | Roles and permissions | Working | 8 roles. Master lists 9 admin roles (City Operations Manager scoped to cities, Campaign Manager, Support Executive). Partner categories don't exist as roles yet. |
| 14 | Database and APIs | Working | `docs/SCHEMA.md`, `docs/openapi.yaml`, `docs/ROLE_PERMISSIONS.md` are the ER / API inventory / matrix deliverables. |

## 3. Built in this branch

**City rollout status — Master A09 (P0), Part 3, TC39.**

- Cities are records with status Inactive / Internal / Pilot / Public (`CTY-000001`), each change needs a reason, is audited and
  kept in the city's history. Nothing is deleted; a city can be rolled back.
- Who sees what when gating is on: anonymous → Public; signed-in client → Pilot + Public; staff → Internal + Pilot + Public;
  Inactive and cities with no row → nobody. Applies to search, map search, catalogue, listing detail, availability,
  compare, public vendor profile, shortlist and new inquiries.
- The gate is the setting `marketplace.city_gating`, **off by default** so live listings don't disappear on deploy.
  Turning it on needs a second admin (maker-checker).
- Manage: Admin and Ops (`cities.manage`). Read: Admin, Ops, Verifier, Auditor.
- Admin → **Cities** tab with quick-add for Orai, Jhansi, Gwalior, Guna, Shivpuri.
- Tests: `apps/api/test/city-rollout.test.ts` (403 wrong role, 400 no reason, 409 duplicate / no-op, 404 unknown, TC39 visibility,
  maker-checker on the gate, rollback keeps the vendor's listing).

**To confirm with the Founder:** that Pilot cities are visible to signed-in clients (Master doesn't say; this matches
"Orai Controlled External Pilot … limited real clients").

## 4. Not built — Completion Blueprint (new scope)

In build order. Each line is one feature branch.

| Step | What | Completion § | Blocked on |
|---|---|---|---|
| P-1 | ✅ **Built** — Official Partner applications for Printing, Execution and Monitoring/Verification (`OPA-` IDs) on top of the existing Vendor ID. Draft → Submitted → Under review ⇄ Documents required → Approved / Rejected → Active ⇄ Suspended → Deactivated. Separate KYC, capability and rate-card checks; approval needs all three verified and vendor KYC approved; activation is a separate Admin step. Media Owner / Media Vendor stay in VBCC (not a partner category). | 4 | Q-05 still open: built as review = Admin/Ops/Verifier, approve/activate = Central Admin |
| P-2 | ✅ **Built** — `AssetOwnership` keyed by Inventory ID (listing unchanged): self / third-party owner, owner Vendor ID when registered, authorisation ref + expiry, who gives the All Clear; Admin/Verifier verify; `allClearVendorFor()` for P-9. | 5 | — |
| P-3 | ✅ **Built** — service catalogue per partner category (`SVC-`), Admin/Ops manage, starter list, deactivate with reason. | 6, 8, 9 | — |
| P-4 | ✅ **Built** — rate cards (`RTC-`) per partner application × service: partner base, negotiated, procurement, client selling; versioned; negotiation history; procurement ≤ negotiated, client selling ≥ procurement; priced by Admin/Ops, approved only by another Central Admin; comparison only within one service; partners never see client selling, clients see none. `approvedRate()` for P-5. | 7, 10 | Q-05 (built: approve = Central Admin) |
| P-5 | ✅ **Built** — quotes carry partner service lines (printing, installation & execution, monitoring; any catalogue item such as transport or dismantling) next to media lines. The server prices each line from the partner's current approved rate version (client selling × qty) and stores rate card, version, partner, procurement and cost on the line; the booking copies them. Refused (409): no approved version, partner not approved/active, item inactive, site not on the quote. Release is refused if a stored version is no longer the approved one until the draft is saved again. Clients see item, rate, qty and amount only; margin, finance reconciliation and reports subtract partner cost. Design, packaging and other one-off charges stay in the media line's production/installation amounts (no partner category for them yet). | 12, 13 | — |
| P-6 | ✅ **Built** — `ServiceWorkOrder` (`SWO-`) by type (design, printing, installation, site condition, monitoring, maintenance), linked to booking, sites and the partner's `OPA-` application; issued by Admin/Ops only to a vendor Active in the matching category (else 409); partner accepts, rejects (reason), starts, completes; another partner's ID → 404; every change audited. Screens: Admin → Service Work Orders; Vendor → Work Orders → Partner work orders. | 14 | — |
| P-7 | ✅ **Built** — artwork versions (`CRV-`) per booking; client (Bookings → Artwork) or Admin approves/rejects the latest version (reject needs a reason). Printing start → 409 unless the latest version is approved or Admin recorded an exception with a reason (audited). QC pass/fail with photos (signed URLs) after printing completes; a failed QC can be re-checked after reprint; dispatch only after QC passed. Installation start → 409 until printing QC passed for every site. | 15 | — |
| P-8 | ✅ **Built** — Layer 1 is one `INS-` set per site: before and after photos (`PRF-` each, with phase), installer name / mobile / quantity, server time, honest GPS label. Exact-file reuse at another site or layer → 409 (audited); GPS missing, GPS farther than `proof.gps_mismatch_m` from site, and perceptual near-duplicates are flagged; approving a flagged set needs a reason. Admin approves or asks for correction (reason); a correction keeps the earlier set. Layer 1 status is derived from the slot: Scheduled / Under admin review / Correction required / Approved. Screens: Vendor → Work orders → Add installation proof; Admin → Proofs → Installation proof. | 16, 17 | — |
| P-9 | ✅ **Built** — `ALC-` All Clear per campaign × site, opened when Layer 1 is approved and owed by `allClearVendorFor()`. Fresh photos only (Layer 1 / earlier All Clear photo → 409), Appendix H checklist + declaration, GPS flags; Admin/Ops verify or send back; Admin may record for an off-platform owner with a reason. `all_clear_sla` job: reminders → Overdue → Escalated + `missing_proof` issue; never automatic. Window `proof.layer2.window_days` (7, held to 7–15). Screens: Vendor → All Clear; Admin → All Clear. | 17 | Q-04 (default 7 days until decided) |
| P-10 | ✅ **Built** — `monitoring` service work order to an Active monitoring partner; the installer of a site (media WO vendor, installation partner, Layer 1 uploader) can never be its monitor (409 `CONFLICT_OF_INTEREST`, logged; also the reverse). `MON-` inspection per work order × site: Appendix I checks, severity, findings, reinspection flag, ≥2 fresh photos, GPS flags; Admin/Ops verify or send back. Screens: Vendor → Work orders → Partner work orders → Add inspection; Admin → Monitoring. | 17 | Q-03 (outcome wording; default Satisfactory / Issues found) |
| F-1 | ✅ **Built** — exceptions are `ISS-` records triaged by Admin/Ops (site, mandatory flag, client-safe text, cost responsibility); corrective work is a linked service work order and the exception can't close while it is open; an escalated All Clear opens a mandatory exception. Per-site L1/L2/L3 summary; Admin final verification only when complete (409 with blockers), Super Admin override with reason → `Override` row. Screens: Admin → Campaigns → Verification; Admin → Issues → Triage / Corrective work; Client → proof gallery shows the summary. | 15.4, 16 | — |
| F-2 | ✅ **Built** — versioned immutable Digital Proof Report (`PRR-`, Appendix K snapshot + SHA-256) from real records only; stamped INCOMPLETE until Admin final verification; audited PDF download for the campaign's client and staff; client accepts or asks for a revision once. Screens: Admin → Campaigns → Verification → Proof reports; Client → proof gallery. | 18, App. K | — |
| — | Exception resolution, Admin final approval, client digital proof report, partner payments | 18 | **Q-01: sections not received** |

## 5. Not built — Master Blueprint P0 / P1 items still open

| ID | Item | Priority | Note |
|---|---|---|---|
| V01/C01 | Mobile OTP sign-up | P0 | Code is there; needs an SMS provider with DLT sender (owner). |
| C02 | Campaign brief with Campaign ID before quotation | P0 | Today: inquiry `LD-`. Decide whether `LD-` *is* the brief or a `CMP-` brief comes first. |
| A07 | Commission rates with effective dates and history | P0 | Today: `PARTNER_COMMISSION_PCT` env value and quote platform fee. |
| A06 | Settlement records (`STL-`) | P0 | Payables + payouts exist; no settlement entity linking them. |
| T02 | Separate commission / platform-revenue ledgers | P0 | Reconciliation report computes them; no append-only ledgers. Build plan P4, blocked on D2. |
| T05 | Backup + restore drill | P0 | Ops task on Atlas, not code. |
| V10 | External booking records | P1 | ✅ Built (Dec 2026): `XBK-` records under Vendor → My bookings; block marketplace dates in the same transaction as holds/bookings (VBCC T27); maintenance / not-available block status; CSV export. |
| V16/A12 | Plans and entitlements tables (Basic only) | P1 | Not started. |
| V15/A14 | Support tickets | P1 | Not started. |
| T06 | Hindi UI | P1 | Text is not externalised yet. |
| A13 | Service partner management | P1 | Becomes P-1 … P-6 above. |

## 6. Decisions needed (merged list)

From Master Appendix B and Completion "Open Decisions". Nothing below has been decided by the dev team.

| ID | Decision |
|---|---|
| D-01 | Accept MongoDB (replica set + transactions + revision checks) as the production database. |
| D-06 / A07 | Commission rates and fee structure (stored as config with effective dates). |
| D-09 | Hold duration (today 48 h from `hold.payment_window_h`). |
| D-12 | Do clients see vendor identity or only the listing ID? (today: listing ID only). |
| Q-01 | Send the missing Completion sections (exception resolution, admin final approval, client proof report, payments, roles, data model, APIs, UI, QA, phases). |
| Q-03 | Last Layer 3 outcome (text cut off: "Unable t…"). |
| Q-04 | All Clear window (7–15 days) and reminder / escalation schedule. |
| Q-05 | Which admin roles approve partners, rates, quotations and exceptions. |
| New | Pilot-status cities visible to signed-in clients (as built) — confirm. |

## 7. Founder's initial direction (meeting agenda, 28 Nov 2026)

The agenda calls these "initial decisions" to be discussed and finalised. Treat them as the direction to build towards,
and keep each one configurable until the meeting minutes confirm it.

| Topic | Initial direction | What it means for the code |
|---|---|---|
| Quotation (D1) | The vendor gives a base rate and cost proposal; Admin does the commercial review; OOHRENA issues the final client quotation. | Vendor cost proposal → admin quote builder. Fits the 4 rate levels (partner base → negotiated → procurement → client selling). |
| Payment (D2 / D-08) | Phase 1: manual payment verification and reconciliation. Gateway later. | Matches what is built (receipts + proof file + maker-checker). |
| Client contact (D5 / D-12) | No direct personal contact at inquiry stage. After a confirmed booking, only necessary operational details, through authorised access. | Keep contact masked; add a scoped "operational details" view after booking. |
| Unique IDs (D-14) | Vendor, Asset, Campaign, Booking and Work Order IDs are permanent, unique and non-editable. | Already the rule (`nextId`, IDs never edited). |
| Commission (D-06 / A07) | Planning assumption: 20 % on bookings under ₹1 lakh, 15 % on ₹1 lakh and above. Configurable, never hard-coded; final structure after pilot economics. | Commission slabs as versioned settings with effective dates (maker-checker). |
| SMS | Provider account and API credentials owned by OOHRENA. | Owner opens the DLT/SMS account; keys go in the host's secret store. |
| Database (D-01) | Move from MongoDB to a relational DB only after a technical comparison (integrity, transactions, security, backup, migration cost/risk). | Deliverable: database technical comparison. No migration until decided. |

Deliverables the agenda asks for after the meeting, and where they stand:

| # | Deliverable | Where |
|---|---|---|
| 1 | Current development status report | §2 of this file, README module table |
| 2 | Phase 1 gap analysis | §4 and §5 of this file, `docs/PHASE1_PLAN_HINGLISH.md` |
| 3 | System architecture | §1 of this file; diagram still to draw |
| 4 | Database schema & ER diagram | `docs/SCHEMA.md`; ER diagram still to draw |
| 5 | Role & permission matrix | `docs/ROLE_PERMISSIONS.md`, `packages/shared/src/roles.ts` |
| 6 | Vendor & asset verification workflow | `docs/VENDOR_ONBOARDING_ARCHITECTURE.md`, `docs/IDS_AND_STATUSES.md` |
| 7 | Booking-to-settlement workflow | `docs/IDS_AND_STATUSES.md`; settlement entity not built (§5) |
| 8 | Security architecture | `AGENTS.md` §4, `docs/LAUNCH_GUIDE.md`; separate write-up still to do |
| 9 | Database technical comparison | Not started |
| 10 | Pending decisions list | §6 of this file |
| 11 | Module-wise roadmap | `docs/OOHRENA_Continuation_Sections_17-29` §26, §4 of this file |
| 12 | Responsible person & milestone timeline | Needs names from the Director |
| 13 | Testing & acceptance criteria | Continuation §25, Master Part 9 |

## 8. Director's directives (Dec 2026) — binding

1. **Do not modify VBCC — build on it.** VBCC (vendor account, onboarding, KYC, inventory, availability) is the foundation.
   New modules link to existing Vendor and Inventory records by ID. P-1 follows this: no vendor or inventory field changed.
2. **Official Partner = Verified Service Provider.** Vendor registration or a media list in VBCC never makes anyone an
   Official Printing / Execution / Monitoring-Verification Partner. Each category: own application, capability verification,
   KYC, rate card, Admin approval, activation. A vendor may apply for several; each is approved separately. → Built (P-1).
3. **MVP Ready = one real campaign completed end-to-end** in the actual system (inquiry → quote → booking → creative →
   printing → QC/dispatch → installation proof L1 → All Clear L2 → independent monitoring L3 → exceptions → Admin final
   verification → downloadable Client Campaign Completion & Digital Proof Report). Screens, partial modules, demo data or
   isolated tests don't count. The gap to that run is P-5 … P-10 plus the final report; see
   `ADQUICK_BENCHMARK_AND_ARCHITECTURE.md` §7 for the acceptance run (MVP-E2E-01).
4. **AdQuick benchmark direction** — study workflows, don't copy the interface; adapt to India; Orai first, then replicate.
   Deliverables 1–7 are in `docs/ADQUICK_BENCHMARK_AND_ARCHITECTURE.md`.
