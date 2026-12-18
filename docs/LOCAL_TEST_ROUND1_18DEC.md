# Local test round 1 (18 Dec 2026) — kya chala, kya fix hua, kya baaki

Kahan: local (`npm run dev:api:memory` + `npm run dev:web`), demo data ke saath, browser width 1024 px. Live site ko haath nahi lagaya. Saare records local in-memory DB me the (restart par mit jaate hain).

## Poora flow jo chalaya (sab sahi chala)

| Step | Role | Result |
|---|---|---|
| Marketplace → Phoolbagh listing → quote form, purani start date | Client A | "Start date can't be in the past" — rok diya |
| Sahi date se inquiry | Client A | LD-2026-000006 bani |
| Start review → Test Vendor A assign | Admin | Under review, VND-000001 assigned |
| Quote draft → Approve pricing & release | Admin | QT-2026-000003-V1: ₹52,000 + 5 % fee + 18 % GST = ₹64,428; dates 48 h hold |
| Quote review → Approve | Client A | Vendor ka rate client ko nahi dikha; approve ke baad "OOHRENA is confirming the booking…" |
| Create booking → Issue work order | Admin | BK-2026-000002 Confirmed, WO-2026-000002 vendor ko |
| Bina proof ke "Mark installed / live" | Vendor A | "Upload installation proof first…" — rok diya |
| Work order acknowledge | Vendor A | Ho gaya |
| Demo installation proof INS-2026-000002 approve | Admin | All Clear tasks bane, due 10 din baad (28 Dec, Founder D-07) |
| All Clear: khaali form | Vendor A | Photo, naam, declaration ke errors ek saath |
| All Clear photo ke saath | Vendor A | ALC-2026-000001 review me; "GPS not available" flag |
| Wahi photo doosre All Clear me | Vendor A | "This photo was already used as evidence…" — rok diya |
| All Clear verify | Admin | GPS na hone par reason maanga, phir Verified; photo admin ko dikhi |
| Raise invoice | Finance A | TXI-2026-000002, advance 50 % = ₹32,214 |
| Client payment record (evidence ke saath) | Finance A | PAY-2026-000002 Unverified; khud verify nahi kar sakta ("Needs another checker") |
| Verify | Finance B | Verified; evidence file khulti hai (200, image/png) |
| /admin kholna | Partner | "Not available to your account" |

Matlab: live par photos / files ka gayab hona (A12, V3, F1) code ka bug nahi, sirf live storage setting hai — local par upload aur download dono chalte hain.

## Mile bugs — is branch me fix (`fix/local-test-round1`)

| # | Kahan | Kya galat tha | Fix |
|---|---|---|---|
| R1 | Saari tables ke apne-aap bane status filter | "live", "under_review" jaise code chhote akshar me | Filter option ab "Live", "Under review" (value wahi) — DataTable me ek jagah |
| R2 | Client → Inquiries, City filter | Multi-site inquiry ka "Gurugram, Bengaluru" ek option | Har shehar alag option; kisi bhi shehar par match |
| R3 | Admin → Lead detail (1024 px) | Vendor card ka "Assign" button aur lamba email card se bahar | Lambe text card ke andar wrap; input sikud sakta hai |
| R4 | Quote validity, All Clear, work-order queue, invoice due | Dates "2026-12-23" format me | "23 Dec 2026" (`fmtDay`) |
| R5 | Client Quotes, Admin Bookings / Campaigns | 18 Dec ke table design ka default: pehla column 260 px — chhota ID column chauda, Sites / Status dab gaye ya screen se bahar | Default hataya; sirf jis column ko chahiye wahi `minWidth` (Inventory listing 300, Sites 220) |
| R6 | Vendor overview, "Inventory by format" | Format ke naam ek-doosre par chadhte the | Horizontal bars, naam baayi taraf |
| R7 | Vendor overview, Inventory donut | "100%" kat kar "10" | Jagah kam ho to legend donut ke neeche |
| R8 | Vendor → All Clear form | Photo chunne ke baad bhi "Add a photo…" error rehta tha | Har field ka error theek karte hi hat jaata hai |
| R9 | Finance, galat `?tab=` link | Khaali page | Default list ("To verify") khulti hai |

Test: `data-table.test.tsx` me min width, status labels aur right-align ke cases.

## Sawaal owner ke liye (code nahi badla)

1. **[Decided 18 Dec: khaali rakho — D18, built]** **All Clear checklist pehle se ticked aata hai** ("No damage", "No dispute pending" waghera). Vendor bina dekhe bhej sakta hai. Kya default khaali rakhna chahiye taaki vendor har item khud tick kare? (Suggestion: haan.)
2. **Campaign start se pehle booking "Live"** — demo me BK-2026-000001 ki dates 1 Jan 2027 se hain, par installation proof approve hote hi (17 Dec ka A7 fix) booking "Live" dikhti hai. Kya "Live" sirf start date se hona chahiye, aur usse pehle "Installed"? (Suggestion: start date se Live.)

## Chhote, abhi nahi kiye

- Login ke baad 3–4 second purana sign-in form dikhta hai jabki URL /admin ho chuka (C4 jaisa).
- Admin overview ka "Live sites by format" chart bhi chhota hai (vendor wala fix wahan bhi lag sakta hai).
- Lead detail par 2 shehar wali inquiry ka City sirf ek shehar dikhata hai.
- All Clear ke Due / Overdue tab URL me nahi (reload par "To review").
- 1024 px par kai tables me actions column side-scroll ke baad dikhta hai.
- Ops, Verifier, Auditor aur Vendor B ke screens is round me nahi khole.
