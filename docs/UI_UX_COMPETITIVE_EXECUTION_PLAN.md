# OOHRENA — UI/UX Competitive Execution Plan

**Reference:** `docs/OOHRENA_ADQUICK_INDIAN_MARKET_MASTER_PLAN.md` (benchmark + gap analysis)  
**Inspiration:** AdQuick (global), Hoardex (Indian)  
**Rules:** Follow `AGENTS.md` strictly — kit primitives only, no explanatory text, no `window.prompt/confirm`.

---

## Component Inventory (Already Built)

| Component | File | Status |
|---|---|---|
| DataTable (reusable) | `apps/web/src/components/app/DataTable.tsx` | ✅ Done — awaiting integration |
| Kit primitives | `apps/web/src/components/app/kit.tsx` | ✅ Stable |
| ask() dialog helper | `apps/web/src/components/app/ask.tsx` | ✅ Stable |
| AdminShell layout | `apps/web/src/routes/admin.tsx` | ✅ Stable |
| Marketplace page | `apps/web/src/routes/marketplace.tsx` | ✅ Exists, needs enhancement |
| Landing page | `apps/web/src/routes/index.tsx` | ✅ Exists, needs hero redesign |

---

## TASK 1 — DataTable Integration Across All Dashboards

**Goal:** Replace every raw `<table>` and hardcoded `.slice()` with the new `<DataTable>` component.  
**Rules:** Keep all existing modals/dialogs. Never break existing mutations.

### 1A — `apps/web/src/components/app/vendor/InventoryPanel.tsx`

Replace the raw `<table>` block with:

```tsx
import DataTable, { ColumnDef } from "@/components/app/DataTable";

const cols: ColumnDef<Listing>[] = [
  {
    header: "Site",
    accessorKey: "title",
    cell: (row) => (
      <div className="flex items-center gap-2">
        <Photo src={row.photos?.[0]} size={40} />
        <div>
          <div className="font-medium text-sm">{row.title}</div>
          <div className="text-xs text-[var(--mute)] font-mono">{row._id}</div>
        </div>
      </div>
    ),
  },
  { header: "Category", accessorKey: "category" },
  { header: "City", accessorKey: "city", filterable: true },
  {
    header: "Rate (₹)",
    accessorKey: "rateMonthly",
    sortable: true,
    cell: (row) => `₹${row.rateMonthly?.toLocaleString("en-IN") ?? "—"}`,
  },
  {
    header: "Status",
    accessorKey: "status",
    filterable: true,
    filterOptions: ["draft", "pending_review", "approved", "rejected", "suspended"],
    cell: (row) => <Pill status={row.status} />,
  },
  {
    header: "Updated",
    accessorKey: "updatedAt",
    sortable: true,
    cell: (row) => new Date(row.updatedAt).toLocaleDateString("en-IN"),
  },
  {
    header: "",
    accessorKey: "_id",
    cell: (row) => (/* existing action buttons: Edit, Availability, History */),
  },
];

<DataTable
  data={listings}
  columns={cols}
  searchable
  searchPlaceholder="Search sites…"
  exportFilename="my-inventory"
  actions={<Btn onClick={openAdd}>Add site</Btn>}
/>
```

**Mobile card:** photo thumbnail + site name + status pill + edit button.

---

### 1B — `apps/web/src/components/app/client/MyInquiries.tsx`

```tsx
const cols: ColumnDef<Lead>[] = [
  { header: "ID", accessorKey: "_id", cell: (r) => <span className="font-mono text-xs">{r._id}</span> },
  { header: "Requirement", accessorKey: "requirement" },
  { header: "City", accessorKey: "city", filterable: true },
  { header: "Date range", accessorKey: "startDate", cell: (r) => `${r.startDate} → ${r.endDate}` },
  {
    header: "Status",
    accessorKey: "status",
    filterable: true,
    filterOptions: ["new", "under_review", "assigned", "quoted", "won", "lost", "closed"],
    cell: (r) => <Pill status={r.status} />,
  },
  { header: "Created", accessorKey: "createdAt", sortable: true, cell: (r) => new Date(r.createdAt).toLocaleDateString("en-IN") },
];
```

---

### 1C — `apps/web/src/components/app/client/QuotesBookings.tsx` (`MyQuotations`)

```tsx
const cols: ColumnDef<Quote>[] = [
  { header: "Quote ID", accessorKey: "_id", cell: (r) => <span className="font-mono text-xs">{r._id}</span> },
  { header: "Sites", accessorKey: "lineItems", cell: (r) => `${r.lineItems?.length ?? 0} sites` },
  { header: "Total (₹)", accessorKey: "grandTotal", sortable: true, cell: (r) => `₹${r.grandTotal?.toLocaleString("en-IN")}` },
  { header: "Valid until", accessorKey: "validUntil" },
  {
    header: "Status",
    accessorKey: "status",
    filterable: true,
    filterOptions: ["released", "approved", "expired", "booked"],
    cell: (r) => <Pill status={r.status} />,
  },
  { header: "", accessorKey: "_id", cell: (r) => <Btn size="sm" onClick={() => openQuote(r._id)}>View</Btn> },
];
```

---

### 1D — `apps/web/src/components/app/admin/InventoryDashboard.tsx`

**Remove** `.slice(0, 25)` on line ~206. Replace with:

```tsx
const cols: ColumnDef<Listing>[] = [
  { header: "Site", accessorKey: "title" },
  { header: "City", accessorKey: "city", filterable: true, filterOptions: ["Orai", "Jhansi", "Gwalior", "Guna", "Shivpuri"] },
  { header: "Format", accessorKey: "format", filterable: true, filterOptions: ["Billboard", "Unipole", "Gantry", "LED", "Transit"] },
  { header: "Size", accessorKey: "size" },
  { header: "Vendor", accessorKey: "vendorName" },
  {
    header: "Status",
    accessorKey: "status",
    filterable: true,
    filterOptions: ["pending_review", "approved", "rejected", "suspended"],
    cell: (r) => <Pill status={r.status} />,
  },
];
```

---

### 1E — `apps/web/src/routes/admin.index.tsx` (leads/bookings table ~line 158)

Wrap the existing table with DataTable. Columns:

```tsx
// Bookings
{ header: "Booking ID", accessorKey: "_id", cell: (r) => <span className="font-mono text-xs">{r._id}</span> },
{ header: "Client", accessorKey: "clientName" },
{ header: "Sites", accessorKey: "siteCount" },
{ header: "Amount (₹)", accessorKey: "totalAmount", sortable: true },
{ header: "Status", accessorKey: "status", filterable: true },
{ header: "Created", accessorKey: "createdAt", sortable: true },
```

---

### 1F — `apps/web/src/routes/finance.tsx` (payments table ~line 232)

```tsx
{ header: "Payment ID", accessorKey: "_id" },
{ header: "Booking", accessorKey: "bookingId" },
{ header: "Amount (₹)", accessorKey: "amount", sortable: true },
{ header: "Mode", accessorKey: "mode", filterable: true, filterOptions: ["bank_transfer", "upi", "cheque", "cash"] },
{ header: "Status", accessorKey: "status", filterable: true, filterOptions: ["unverified", "verified", "rejected"] },
{ header: "Date", accessorKey: "paidAt", sortable: true },
```

**After each sub-task:** `npm run typecheck` → fix errors → commit.

---

## TASK 2 — Marketplace Discovery Enhancement

**File:** `apps/web/src/routes/marketplace.tsx`

### 2A — Sticky City Filter Bar
Add a horizontally scrollable row of city pills below the main filter bar:

```tsx
const CITIES = ["Orai", "Jhansi", "Gwalior", "Guna", "Shivpuri"];

<div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
  {CITIES.map((c) => (
    <button
      key={c}
      onClick={() => setCity(c === city ? "" : c)}
      className={`shrink-0 px-3 py-1 rounded-full text-sm border transition-colors ${
        city === c
          ? "bg-[var(--saffron)] text-white border-[var(--saffron)]"
          : "border-[var(--line)] text-[var(--ink)] hover:border-[var(--saffron)]"
      }`}
    >
      {c}
    </button>
  ))}
</div>
```

### 2B — Map Toggle (Leaflet, already installed)
Add a "🗺 Map" toggle Btn in the filter bar. When active, render:

```tsx
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
// Place a Marker for each listing that has lat/lng
// Clicking marker = scroll to listing card or highlight it
```

Split layout on desktop: `grid-cols-[400px,1fr]` with map on right, card list on left.

### 2C — Enhanced Listing Cards
Each marketplace card should show:
- **Photo** (or placeholder with format icon)
- **Verified badge** (from `kit.tsx` `Pill` with `status="approved"`) — only when `verificationStatus === "verified"`
- **Dimensions** e.g. `20×10 ft`
- **Rate** as `₹X,XXX / month` (not just a number)
- **"Subject to vendor confirmation"** notice for `on_request` availability (required by AGENTS.md rule 8)

### 2D — Shortlist Dock
Floating bar at bottom when ≥1 site is shortlisted:

```tsx
<div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-[var(--navy)] text-white px-6 py-3 rounded-full shadow-xl flex items-center gap-4">
  <span>{shortlist.length} sites selected</span>
  <span className="text-[var(--saffron)]">~₹{estimatedTotal.toLocaleString("en-IN")}/mo</span>
  <Btn variant="primary" size="sm" onClick={requestQuote}>Request Quote</Btn>
</div>
```

**Commit:** `feat(web): marketplace city pills, map toggle, enhanced cards, shortlist dock`

---

## TASK 3 — Client Campaign Stepper (CCCC)

**File:** `apps/web/src/components/app/client/QuotesBookings.tsx`

### 3A — Visual Campaign Stepper
Add above the quote detail view:

```tsx
const STEPS = ["Inquiry", "Quotation", "Booking", "Execution", "Report"];

function CampaignStepper({ currentStep }: { currentStep: number }) {
  return (
    <ol className="flex items-center gap-0 w-full mb-6">
      {STEPS.map((step, i) => (
        <li key={step} className="flex items-center flex-1">
          <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors ${
            i < currentStep ? "bg-[var(--verified)] border-[var(--verified)] text-white"
            : i === currentStep ? "bg-[var(--saffron)] border-[var(--saffron)] text-white"
            : "bg-white border-[var(--line)] text-[var(--mute)]"
          }`}>{i < currentStep ? "✓" : i + 1}</div>
          <div className={`text-xs mt-1 ml-1 ${i <= currentStep ? "text-[var(--ink)]" : "text-[var(--mute)]"}`}>{step}</div>
          {i < STEPS.length - 1 && (
            <div className={`flex-1 h-0.5 mx-2 ${i < currentStep ? "bg-[var(--verified)]" : "bg-[var(--line)]"}`} />
          )}
        </li>
      ))}
    </ol>
  );
}
```

Map booking status → `currentStep`:
- `new` / `under_review` = 0 (Inquiry)
- `quoted` = 1 (Quotation)
- `confirmed` / `active` = 2 (Booking)
- `in_progress` = 3 (Execution)
- `completed` = 4 (Report)

### 3B — Proof Gallery (Client View)
New component `apps/web/src/components/app/client/ProofGallery.tsx`:

```tsx
// Props: proofs: Array<{ _id, photoUrl, type: "installation"|"night"|"monitoring", capturedAt, siteId }>
// Renders: Tabs (Installation | Night | Monitoring) each with a photo grid 3-col on desktop, 2-col mobile
// Each photo: signed URL via useSignedUrl hook, click = lightbox (use a simple fixed overlay, no library)
// Empty tab: <Empty title="No photos yet" />
```

**Commit:** `feat(web): campaign stepper and client proof gallery`

---

## TASK 4 — Vendor Availability Calendar (VBCC)

**File:** `apps/web/src/components/app/vendor/OwnerAvailabilityDialog.tsx` (or new `AvailabilityCalendar.tsx`)

### 4A — Visual Monthly Calendar Grid

```tsx
// 7-col CSS grid, Sun–Sat header row, day cells colored by status:
// available    → bg-[var(--verified-soft)] border-[var(--verified)]
// booked       → bg-red-50 border-red-300
// hold_pending → bg-[var(--hold-soft)] border-[var(--hold)]
// maintenance  → bg-orange-50 border-orange-300
// available (unconfirmed) → bg-gray-50 border-dashed border-[var(--line)]

// Click a day: toggle between available / blocked (vendor offline quick-block)
// Click-drag range: block multiple days (use onMouseDown + onMouseEnter + onMouseUp)
```

### 4B — Legend Row

```tsx
const LEGEND = [
  { color: "var(--verified-soft)", label: "Available" },
  { color: "red-50", label: "Booked" },
  { color: "var(--hold-soft)", label: "On hold" },
  { color: "orange-50", label: "Maintenance" },
];
```

### 4C — API Integration
- `GET /api/v1/listings/:id/availability?month=YYYY-MM` — fetch existing holds/bookings for the month
- `POST /api/v1/listings/:id/block-dates` — vendor offline block (new endpoint if not existing)
- Optimistic update: flip day color immediately, revert on error

**Commit:** `feat(web): vendor availability calendar with visual day grid and drag-to-block`

---

## TASK 5 — Landing Page Hero Redesign

**File:** `apps/web/src/routes/index.tsx`

### 5A — Hero Section
```tsx
// Full-width dark navy gradient section
// Left: tagline "Every Media. One Marketplace." in 3xl bold
// Sub: "India's first verified OOH marketplace — Orai, Jhansi, Gwalior, Guna, Shivpuri"
// Search widget: City dropdown + Format dropdown + Date range picker + "Find Sites" CTA button (saffron)
// Right: rotating billboard mockup image (use the OOHRENA brand images from the uploaded visuals)
```

### 5B — Five Pilot Cities Row
```tsx
const CITIES = [
  { name: "Orai", state: "U.P.", landmark: "Vindhyavasini Temple" },
  { name: "Jhansi", state: "U.P.", landmark: "Jhansi Fort" },
  { name: "Gwalior", state: "M.P.", landmark: "Gwalior Fort" },
  { name: "Guna", state: "M.P.", landmark: "Parvati River Bridge" },
  { name: "Shivpuri", state: "M.P.", landmark: "Madhav National Park" },
];
// 5-col grid of cards with: city name large, state badge, landmark text, site count badge
// Click = navigate to /marketplace?city=<City>
```

### 5C — Two-Way CTA Blocks
```tsx
// Side by side cards:
// LEFT: "For Brands & Clients" → hero icon, 3 benefit bullets, Btn "Explore Inventory" → /marketplace
// RIGHT: "For Vendors & Media Owners" → hero icon, 3 benefit bullets, Btn "List Your Sites" → /vendor/register
```

### 5D — Trust Strip
```tsx
// Horizontal strip: 3 stat badges
// "500+ Sites Listed" | "5 Pilot Cities" | "Verified Inventory Only"
// Use <Stats> from kit or simple bold number + label pattern
```

### 5E — How It Works
```tsx
// 4 steps as numbered cards: Discover → Plan → Book → Track
// Each: big step number (saffron), icon, 1-line description
// No explanatory paragraphs — keep it to 1 sentence max per step
```

**Commit:** `feat(web): landing page hero redesign with city grid, search widget, and two-way CTAs`

---

## Verification Checklist (After Every Task)

```powershell
npm run typecheck        # must be 0 errors
npm run build -w @oohrena/web   # must succeed
npm test                 # 222+ tests must pass
# Then: manual browser check with seeded accounts (vendor, client, admin)
```

---

## Git Strategy

```
feat/ui-datatables-integration   → Task 1
feat/marketplace-enhancement     → Task 2
feat/cccc-stepper-proofs        → Task 3
feat/vbcc-availability-calendar → Task 4
feat/landing-hero-redesign      → Task 5
```

Merge each to `main` after verification. One commit per task.

---

## Design Tokens Reference

| Token | Usage |
|---|---|
| `--navy` | Primary dark background, headers |
| `--saffron` | Primary CTA, active states, highlights |
| `--saffron-deep` | Hover state for saffron elements |
| `--canvas` | Page background |
| `--line` | Borders, dividers |
| `--ink` | Primary text |
| `--mute` | Secondary/placeholder text |
| `--verified` | Approved/success green |
| `--verified-soft` | Light green background |
| `--hold` | Pending/hold amber |
| `--hold-soft` | Light amber background |

All tokens are defined in `apps/web/src/styles.css`. **Never hardcode hex values.**
