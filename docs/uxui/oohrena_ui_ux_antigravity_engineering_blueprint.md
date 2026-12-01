# OOHRENA — UI/UX Architecture & Antigravity Build Blueprint

**Product:** OOHRENA (The Business Operating System for Outdoor Advertising)  
**Tagline:** *Every Media. One Marketplace.*  
**Pilot Cities:** Orai (Validation) → Jhansi → Gwalior → Guna → Shivpuri  
**Target Stack:** React / Next.js + Tailwind CSS + Lucide Icons + Recharts (Responsive, Mobile-First)

---

## 1. Brand Identity & Design System Tokens

Antigravity ko exact visual consistency dene ke liye ye design tokens har prompt mein enforce karein:

### Color Palette
* **Primary Brand (Deep Navy):** `#0B2545` — Sidebar backgrounds, primary headers, high-trust dark surfaces.
* **Secondary / Trust Accent (Teal):** `#0E8A82` — Active navigation states, "OOHRENA Verified" badges, approved statuses, primary action highlights.
* **Action / Conversion CTA (Vibrant Orange):** `#E8812A` — Primary conversion buttons (`Explore Media`, `List Your Media`, `Upgrade to Pro`), pilot alerts, booking highlights.
* **Canvas / Background:** `#F8FAFC` (Slate 50) — Main dashboard workspace background.
* **Card Surface:** `#FFFFFF` with `1px solid #E2E8F0` border and subtle shadow (`shadow-sm`).

### Semantic Status Badges (Consistent Across All Portals)
* **Approved / Verified / Available Now:** Emerald/Teal tint (`bg-emerald-50 text-emerald-700 border-emerald-200`)
* **Booked / Campaign Live:** Blue tint (`bg-blue-50 text-blue-700 border-blue-200`)
* **Pending Verification / Under Review:** Amber tint (`bg-amber-50 text-amber-700 border-amber-200`)
* **Correction Required / Hold Expiring:** Orange tint (`bg-orange-50 text-orange-700 border-orange-200`)
* **Rejected / Suspended / Maintenance:** Rose/Red tint (`bg-rose-50 text-rose-700 border-rose-200`)

### Typography & Layout Rules
* **Font Family:** `Inter` or `Plus Jakarta Sans` (Clean geometric sans-serif; tabular numerals `tabular-nums` for IDs, dimensions, and financial ledgers).
* **Public IDs:** Always display immutable IDs in monospace or semi-bold badges (`VND-0000123`, `AST-ORI-0000321`, `LST-0000321`, `BKG-00045`, `WO-00045-03`).
* **Mobile-First Rule:** Desktop tables must gracefully collapse into structured mobile cards on smaller screens; proof upload flows must feature large touch targets for camera/GPS capture.

---

## 2. Core UX Guardrails (From OOHRENA PRDs)

1. **No Fake Real-Time Claims:** Campaign tracking must display *"Latest Recorded Status with Timestamp"* (e.g., `Proof Uploaded • 01 Dec 2026, 02:30 PM`), never misleading "Live GPS Tracking" labels.
2. **Honest Proof Labelling:** Verification badges on vendor uploads should state **"Reviewed by OOHRENA"**, not "Independently Audited" unless field inspection occurred.
3. **Strict Privacy Isolation:** Public discovery and Client portals **never** display vendor names, phone numbers, KYC documents, or payout breakdowns—only the **Public Listing ID (`LST-XXXX`)**.
4. **Entitlement Transparency (Basic vs. Pro vs. Enterprise):**
   * Basic (`Free`) is a complete, genuinely useful daily workspace.
   * Pro features (`Analytics`, `Team Roles`, `Bulk Proof`, `Automation`) appear with clear, non-intrusive `PRO` or `Upgrade` badges—never locking the vendor's own essential data or CSV exports.
5. **Financial Ledger Separation:** Always distinguish **Campaign GMV / Gross Collection** from **Vendor Payable** and **OOHRENA Recognized Revenue**.

---

## 3. Master Antigravity Prompts (Module-by-Module)

Neeche diye gaye prompts ko ek-ek karke Antigravity mein paste karein (saath mein humne jo mockups generate kiye hain unhe reference image ke roop mein attach karein).

---

### Prompt 1: Public Marketplace Landing Page & Media Discovery
> **Copy-Paste Prompt:**
> Build a modern, high-trust B2B SaaS marketplace landing page and media discovery interface for **OOHRENA** (*The Business Operating System for Outdoor Advertising* | Tagline: *Every Media. One Marketplace.*).
>
> **Visual Theme:** Deep Navy (`#0B2545`), Teal (`#0E8A82`), and Orange (`#E8812A`) on a crisp `#F8FAFC` background using Inter typography and Lucide icons.
>
> **Sections to Build:**
> 1. **Sticky Top Navbar:** OOHRENA logo on left, links (`Explore Media`, `How It Works`, `For Vendors`, `For Brands`), right-side `Login` ghost button and solid Orange `List Your Media (Free)` CTA button.
> 2. **Hero & Interactive Search Widget:** Bold headline *"Discover, Plan, Book & Verify Outdoor Media Across India"*. Floating horizontal search bar with dropdowns for **City** (`Orai`, `Jhansi`, `Gwalior`, `Guna`, `Shivpuri`), **Media Format** (`Hoarding`, `Unipole`, `Digital LED`, `Pole Kiosk`, `Bus Shelter`), **Date Range Picker**, and an Orange `Explore Media` search button.
> 3. **Active Pilot Cities Bar:** Clean horizontal pill bar highlighting the 5 pilot cities (`Orai (U.P.)`, `Jhansi (U.P.)`, `Gwalior (M.P.)`, `Guna (M.P.)`, `Shivpuri (M.P.)`) with active filter states.
> 4. **Featured Verified Inventory Grid (3-Column):** Interactive billboard cards inspired by Hoardex/Airbnb. Each card displays: real billboard site photo, green `OOHRENA Verified` badge, Public Listing ID (`LST-ORI-0012`), locality (`MG Road, Orai`), specs pill (`40x20 ft • Frontlit`), availability status (`Available Now`), indicative monthly rate (`₹45,000/mo`), and two buttons: `Shortlist` (heart/bookmark icon) and `View Details` (Teal). *Crucial: Do not show vendor personal info on public cards.*
> 5. **Interactive "How It Works" Dual-Tab Switcher:** Toggle between **For Brands & Agencies** (1. Discover Verified Sites → 2. Request Itemized Quote → 3. Atomic Booking → 4. Timestamped Execution Proof) and **For Media Vendors** (1. Free VBCC Workspace → 2. Upload & Verify Inventory → 3. Receive Bookings → 4. Transparent Settlements).
> 6. **Footer:** Clean enterprise footer with Hindi/English language toggle switcher (`EN | हिंदी`), pilot city links, and trust badges.

---

### Prompt 2: Vendor Business Control Center (VBCC Dashboard)
> **Copy-Paste Prompt:**
> Build the **OOHRENA Vendor Business Control Center (VBCC)** web application dashboard. Reference modern B2B inventory dashboards (clean data density, visual charts, actionable tables) in Deep Navy (`#0B2545`), Teal (`#0E8A82`), and Orange (`#E8812A`).
>
> **Layout Structure:**
> 1. **Left Fixed Sidebar (`#0B2545`):** OOHRENA branding at top, followed by the 16-item navigation grouped cleanly:
>    - *Core:* `Overview` (active Teal pill), `Business Profile`, `KYC & Verification` (green `Verified` badge), `My Inventory` (count badge `482`), `Bulk Upload`, `Locations & Territories`, `Availability Calendar`.
>    - *Operations:* `Inquiries & Bookings`, `Campaigns & Work Orders` (badge `12`), `Finance & Settlements`.
>    - *Growth (Pro):* `Reports & Analytics`, `Team Management` (subtle Orange `PRO` badge), `Subscription & Billing`.
>    - *System:* `Notifications` (red badge `3`), `Help & Support`, `Settings`.
>    - Bottom card: Plan indicator (`BASIC: FREE` or `PRO` toggle) with a non-intrusive upgrade prompt.
> 2. **Top Header Bar:** City/Territory scope selector (`Gwalior, MP`), global search input (`Search by Asset ID, location, or format...`), notification bell, and Vendor ID pill (`VND-0001024 • Rajesh Media Pvt. Ltd.`).
> 3. **Pilot Status Banner:** Slim top alert strip: `MVP PILOT ACTIVE: Orai | Jhansi | Gwalior | Guna | Shivpuri`.
> 4. **Top KPI Summary Row (6 Cards):** `Total Assets (482)`, `Approved (178)`, `Pending Verification (36)`, `Correction Required (12)`, `Available Now (124)`, `Booked (246)` with crisp icons and status accents.
> 5. **Analytics & Territory Row (2-Column):**
>    - *Left Card:* **Inventory Overview** Donut Chart breaking down Available (`36.9%`), Booked (`51.0%`), Under Maintenance (`5.8%`), and Not Operational (`6.2%`).
>    - *Right Card:* **Inventory by Format** Bar Chart (Hoarding, Unipole, Pole Kiosk, Digital LED, Wall Wrap, Bus Shelter).
> 6. **Interactive Inventory & Availability Table:** Searchable, filterable data table (`All Cities`, `All Formats`, `All Status`) with columns: Thumbnail, `Asset ID` (`AST-GWL-00101`), `Location`, `Format & Size` (`40x20 ft • Lit`), `Status Badge`, `Availability`, and quick action icons (`View`, `Calendar`, `Edit`). Include a toggle to switch between **Table View** and **Gantt Availability Timeline View** (inspired by AdQuick, showing date bars for Available, Booked, and Temporary Holds).
> 7. **Bottom Row:** **Work Orders & Proof Queue** (showing pending installation/monitoring photo uploads with stage tags) and **Finance: Payables & Settlements** (showing Net Vendor Payable separated from Gross Booking Value, plus a `CSV Export` button).

---

### Prompt 3: Client Campaign Control Center (CCCC)
> **Copy-Paste Prompt:**
> Build the **OOHRENA Client Campaign Control Center (CCCC)** dashboard for Brands and Advertising Agencies to plan, quote, book, and monitor outdoor campaigns. Use OOHRENA's Navy (`#0B2545`), Teal (`#0E8A82`), and Orange (`#E8812A`) palette.
>
> **Key Views & Components:**
> 1. **Sidebar Navigation:** `Overview`, `Explore Media`, `Saved Shortlists`, `My Campaigns`, `Quotations`, `Bookings & Site Tracking`, `Execution Proof`, `Payments & Invoices`, `Creative Assets`, `Support`.
> 2. **Top KPI Cards:** `Active Campaigns (3)`, `Shortlisted Sites (14)`, `Pending Quotations (2)`, `Sites Live (42)`, `Pending Proof Reviews (5)`.
> 3. **Itemized Quotation Drawer/Modal (`QTN-00045-v2`):** Show transparent line-item pricing per site (`Site Rental`, `Printing Cost`, `Installation & Mounting`, `OOHRENA Service Fee`, `GST`, and `Grand Total`), quotation validity countdown, version history selector, and `Approve Quotation & Place Hold` button.
> 4. **Site-Wise Campaign Tracking & Proof Gallery:** Display confirmed bookings (`BKG-00045` / `SBK-00045-03`) with a 4-stage proof timeline (`Pre-Installation` → `Installation` → `Periodic Monitoring` → `Final Completion`). Each proof card shows the site photo, `"Reviewed by OOHRENA"` badge, upload timestamp, and GPS tag (or `"GPS Not Available"` where absent—never claim real-time tracking).

---

### Prompt 4: OOHRENA Admin Control Tower
> **Copy-Paste Prompt:**
> Build the **OOHRENA Admin Control Tower** internal operations dashboard for verifying vendors, approving assets, managing bookings, and reconciling ledgers. Use Deep Navy (`#0B2545`), Teal (`#0E8A82`), and Orange (`#E8812A`).
>
> **Key Components:**
> 1. **Global City Filter & Role Indicator:** Top header filter (`All Cities`, `Orai`, `Jhansi`, `Gwalior`, `Guna`, `Shivpuri`) + Staff Role badge (`Operations Admin` / `Verification Reviewer`).
> 2. **Priority Work Queue KPIs:** `KYC Pending (8)`, `Assets to Verify (24)`, `Open Quotes (11)`, `Holds Expiring Soon (4)`, `Proofs to Review (15)`, `Settlements Due (6)`.
> 3. **Split-Screen Verification Workbench (KYC & Asset Review):**
>    - *Left Panel:* Queue list sorted by age/priority.
>    - *Right Panel:* Document/Photo viewer, 7-point Publishing Eligibility Checklist (`Vendor KYC Verified`, `Asset Approved`, `Ownership/Auth Doc Valid`, `Rate Card Active`, `Availability Set`, `No Overlap Conflict`, `City Public`), mandatory **Reason/Remarks input**, and `Approve`, `Request Correction`, or `Reject` buttons that write to an immutable Audit Log.
> 4. **Financial Ledger Separation Card:** Visual reconciliation widget showing `Gross Client Collections` split cleanly into `Vendor Payables`, `OOHRENA Commission Revenue`, `Subscription Revenue`, and `Taxes` (explicitly ensuring GMV is never shown as OOHRENA revenue).

---

## 4. Antigravity Execution Checklist (Step-by-Step)

1. **Step 1 — Setup Design System:** Antigravity mein pehle **Section 1 & 2** paste karke base theme (`tailwind.config` colors, sidebar shell, status badges, aur `EN | हिंदी` toggle) generate karein.
2. **Step 2 — Reference Images Attach Karein:** Chat mein maine jo **Dashboard (`watermarked_img_11682386048719880878.png`)** aur **Landing Page (`watermarked_img_355843432165717008.png`)** ke mockups banaye hain, unhe save karke Antigravity ke prompt box mein attach karein.
3. **Step 3 — Build Portals Sequentially:** Pehle **Prompt 1 (Public Landing + Explore)**, phir **Prompt 2 (Vendor VBCC)**, phir **Prompt 3 (Client CCCC)**, aur aakhir mein **Prompt 4 (Admin Control Tower)** run karein.
4. **Step 4 — Wire Role Switcher for Demo:** Client ya investors ko dikhane ke liye top navbar mein ek temporary **"Demo Role Switcher"** (`Public Visitor` | `Vendor (Basic/Pro)` | `Client Brand` | `Admin Control Tower`) lagwa lein taaki ek hi URL par saare flows seamless dikhein.