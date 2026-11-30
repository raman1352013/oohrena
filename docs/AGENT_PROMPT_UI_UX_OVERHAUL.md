# OOHRENA — Agent Prompt: UI/UX Production Overhaul

## Context

You are working on **OOHRENA** — an outdoor advertising marketplace (India). The repo is an npm workspaces monorepo:
- `apps/api` — Express 5 + MongoDB REST API
- `apps/web` — React (TanStack Start/Router) frontend
- `packages/shared` — shared types, zod schemas, roles, maths

**Read these documents first, in order:**
1. `AGENTS.md` — project rules, non-negotiables, definition of done. STRICTLY follow all rules.
2. `docs/UI_UX_COMPETITIVE_EXECUTION_PLAN.md` — your task list (Tasks 1–5), exact column definitions, design decisions.
3. `docs/OOHRENA_ADQUICK_INDIAN_MARKET_MASTER_PLAN.md` — competitive benchmark for context (AdQuick vs Hoardex vs OOHRENA).
4. `README.md` — setup, test accounts.

---

## Your Goal

Build a **production-grade UI/UX** for OOHRENA that feels as polished and functional as AdQuick (global SaaS) and Hoardex (Indian market). The platform must work for three user types: **Clients** (brands/agencies), **Vendors** (media owners), and **Admin** (OOHRENA staff).

---

## Rules You Must Never Break

1. **Kit only.** Use `kit.tsx` primitives (`KCard`, `Pill`, `Btn`, `Empty`, `Loading`, `Stats`, `Tabs`, `Notice`, `Row`). Do not install new UI libraries.
2. **No explanatory text.** No eyebrows, taglines, hint text, or paragraphs explaining the product. Labels are short nouns. `<Empty title="No bookings" />` only — no hint prop.
3. **No `window.prompt/confirm`.** Use `await ask(...)` from `components/app/ask.tsx` for all user confirmations.
4. **Admin pages go in `AdminShell`** (`routes/admin.tsx`). New admin sections = new `?tab=` in AdminShell, not a new tab bar.
5. **Never edit `routeTree.gen.ts`** — it is auto-generated. Run `npm run build -w @oohrena/web` after adding new route files.
6. **Money computed server-side only.** Use `computeQuoteTotals` from `packages/shared`. Never trust client-sent amounts.
7. **`Loading` only.** Use `<Loading />` — never write "Loading your listings…".
8. **TypeScript strict.** `exactOptionalPropertyTypes` is on — optional props must be `x?: T | undefined`. Run `npm run typecheck` after every change.
9. **Design tokens only.** Use CSS vars: `--navy`, `--saffron`, `--saffron-deep`, `--canvas`, `--line`, `--ink`, `--mute`, `--verified`, `--verified-soft`, `--hold`, `--hold-soft`. Never hardcode hex values. All tokens are in `apps/web/src/styles.css`.
10. **Test suite green.** `npm test` must pass (222+ tests). Do not break existing tests.

---

## Setup

```powershell
npm install
# Terminal 1:
npm run dev:api:memory   # API on :4000 with in-memory MongoDB + seeded test accounts
# Terminal 2:
npm run dev:web          # Web on :8080, proxies /api to :4000
```

Test accounts (password from `SEED_PASSWORD` in `apps/api/.env` — default: `Test@1234`):
- **Admin:** `admin@oohrena.com`
- **Client:** `client@example.com`
- **Vendor:** `vendor@example.com`

---

## Tasks (Do In Order)

### TASK 1 — DataTable Integration

A reusable `DataTable` component is already built at:
`apps/web/src/components/app/DataTable.tsx`

**Wire it into these 6 files** (see `docs/UI_UX_COMPETITIVE_EXECUTION_PLAN.md` §Task 1 for exact column definitions):

| File | What to fix |
|---|---|
| `apps/web/src/components/app/vendor/InventoryPanel.tsx` | Replace raw `<table>` with DataTable (cols: Site photo+name+ID, Category, City filterable, Rate sortable, Status filterable, Updated sortable) |
| `apps/web/src/components/app/client/MyInquiries.tsx` | Replace div list with DataTable (cols: ID, Requirement, City filterable, Date range, Status filterable, Created sortable) |
| `apps/web/src/components/app/client/QuotesBookings.tsx` | Replace div list in `MyQuotations` with DataTable (cols: Quote ID, Sites, Total sortable, Valid until, Status filterable, View action) |
| `apps/web/src/components/app/admin/InventoryDashboard.tsx` | Remove `.slice(0, 25)`, add DataTable (cols: Site, City filterable, Format filterable, Size, Vendor, Status filterable) |
| `apps/web/src/routes/admin.index.tsx` | Bookings/leads table → DataTable |
| `apps/web/src/routes/finance.tsx` | Payments table → DataTable (cols: Payment ID, Booking, Amount sortable, Mode filterable, Status filterable, Date sortable) |

**After Task 1:** `npm run typecheck` → `npm run build -w @oohrena/web` → commit `feat(web): DataTable integration across all dashboards`

---

### TASK 2 — Marketplace Discovery Enhancement

**File:** `apps/web/src/routes/marketplace.tsx`

Add (see §Task 2 in the execution plan):
1. **City pill filter bar** — Orai | Jhansi | Gwalior | Guna | Shivpuri — sticky, horizontally scrollable
2. **Map toggle** — Leaflet map panel (react-leaflet is already installed). Desktop: split 400px card list + map. Mobile: toggle.
3. **Enhanced listing cards** — photo, Verified badge (only if `verificationStatus === "verified"`), dimensions, `₹X,XXX/month`, `"Subject to vendor confirmation"` for `on_request` items
4. **Shortlist dock** — floating bottom bar when ≥1 site selected: count + estimated total + "Request Quote" CTA

**Commit:** `feat(web): marketplace city pills, map, enhanced cards, shortlist dock`

---

### TASK 3 — Client Campaign Stepper

**File:** `apps/web/src/components/app/client/QuotesBookings.tsx`  
**New file:** `apps/web/src/components/app/client/ProofGallery.tsx`

1. **CampaignStepper component** — 5 stages: Inquiry → Quotation → Booking → Execution → Report. Visual `<ol>` with active/done/pending circle states and connector lines. Map booking status to current step.
2. **ProofGallery** — Tabbed grid (Installation | Night | Monitoring) with signed photo URLs. 3-col desktop, 2-col mobile. Lightbox on click (simple fixed overlay, no library). `<Empty title="No photos yet" />` for empty tabs.

**Commit:** `feat(web): campaign stepper and client proof gallery`

---

### TASK 4 — Vendor Availability Calendar

**File:** `apps/web/src/components/app/vendor/OwnerAvailabilityDialog.tsx` (or new `AvailabilityCalendar.tsx`)

1. **Monthly grid** — 7-col CSS grid. Each day cell colored by status:
   - Available → `--verified-soft` bg
   - Booked → red-50 bg
   - Hold pending → `--hold-soft` bg
   - Maintenance → orange-50 bg
2. **Click to block** — vendor can click a day to toggle available/blocked (offline quick-block)
3. **Drag range** — `onMouseDown` + `onMouseEnter` + `onMouseUp` to select a date range
4. **Legend row** — color key below the calendar
5. **API:** `GET /listings/:id/availability?month=YYYY-MM` for existing data. Optimistic update, revert on error.

**Commit:** `feat(web): vendor availability calendar with drag-to-block`

---

### TASK 5 — Landing Page Hero Redesign

**File:** `apps/web/src/routes/index.tsx`

1. **Hero** — Full-width navy gradient. Left: `"Every Media. One Marketplace."` (3xl bold) + search widget (City + Format dropdowns + "Find Sites" CTA). Right: brand billboard image.
2. **5 Pilot Cities** — Card row: Orai (U.P.), Jhansi (U.P.), Gwalior (M.P.), Guna (M.P.), Shivpuri (M.P.). Click → `/marketplace?city=X`.
3. **Two-way CTAs** — "For Brands & Clients" (→ `/marketplace`) | "For Vendors" (→ `/vendor/register`). No explanatory paragraphs — 3 bullet benefits max each.
4. **Trust strip** — `<Stats>` with: `500+` Sites Listed | `5` Pilot Cities | `100%` Verified Inventory.
5. **How It Works** — 4 numbered steps: Discover, Plan, Book, Track. 1 sentence each. No paragraphs.

**Commit:** `feat(web): landing page hero with city grid, search, and two-way CTAs`

---

## After All Tasks

1. Run full test suite: `npm test`
2. Run typecheck: `npm run typecheck`
3. Run build: `npm run build -w @oohrena/web`
4. Update `README.md` module status table
5. Update `docs/REMAINING_WORK.md` — tick completed items
6. Merge all feature branches to `main`
7. `git push origin main`

---

## Key Files Map

```
apps/web/src/
  components/app/
    DataTable.tsx           ← reusable table (already built)
    kit.tsx                 ← ONLY design primitives
    ask.tsx                 ← dialog helper (use instead of window.confirm)
    vendor/
      InventoryPanel.tsx    ← Task 1A
      OwnerAvailabilityDialog.tsx  ← Task 4
    client/
      MyInquiries.tsx       ← Task 1B
      QuotesBookings.tsx    ← Task 1C + Task 3A
      ProofGallery.tsx      ← Task 3B (NEW)
    admin/
      InventoryDashboard.tsx ← Task 1D
  routes/
    index.tsx               ← Task 5 (landing page)
    marketplace.tsx         ← Task 2
    admin.index.tsx         ← Task 1E
    finance.tsx             ← Task 1F
    admin.tsx               ← AdminShell layout (don't modify structure)
    routeTree.gen.ts        ← NEVER EDIT (auto-generated)
  styles.css                ← Tailwind v4 config + design tokens

packages/shared/src/
  roles.ts                  ← permissions matrix
  index.ts                  ← all shared exports

apps/api/src/
  app.ts                    ← router mounts (order matters)
  models/                   ← Mongoose schemas
  services/                 ← business logic
  routes/                   ← HTTP layer
```

---

## Common Pitfalls

- **Router shadowing:** New `/vendors/me/...` endpoints must go INSIDE `routes/vendors.ts`, not a new router.
- **Mongoose 9 strict typing:** Cast enum strings as `as never` or use the enum type directly.
- **Transactions need replica set.** Tests use `MongoMemoryReplSet` automatically.
- **`returnDocument: "after"`** not `new: true` in Mongoose 9.
- **Bookings need all holds confirmed** — see `assertHoldsConfirmed` in `services/availability.ts`.
- **Signed URLs for proof media** — always use `lib/signed-url.ts`, never serve raw file bytes.
- **Tailwind v4** — no `tailwind.config.js`. Tokens are in `styles.css` only.

---

## Product Philosophy

> Build Vendor Utility → Build Client Trust → Enable Transactions → Prove Revenue → Scale the Ecosystem.

OOHRENA is not a listing website. It is the **operating infrastructure** for India's outdoor advertising industry. Every screen should feel like a professional tool — not a startup demo.
