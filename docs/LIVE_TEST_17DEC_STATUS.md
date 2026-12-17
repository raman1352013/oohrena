# Live site test report (17 Dec 2026) — kya fix hua, kya aapko karna hai

Report: "OOHRENA live site test report" (oohrena-kappa.vercel.app). Code fixes branch `fix/live-test-dec17` par hain.

## A. Code me fix ho gaya

| ID | Kya badla |
|---|---|
| P6 | Quote form: listing jitni units hai usse zyada quantity par "Only N available" (form + server) |
| P7, C2 | Purani start date par "Start date can't be in the past"; poori tarah booked dates par "… is booked for these dates"; minimum period (15 din) server par bhi check |
| P8, V2, V4, PT2 | Saare "Too small: expected number…" / "received NaN" wale technical messages ab saaf English me ("Must be at least 1", "Enter a number", "Must be more than 0"). Sahi value daalte hi field ka error hat jaata hai |
| P3 | Marketplace city list: har shehar ek hi spelling me (location master wali), India ke bahar ke (KUALA LUMPUR) list me nahi; list search ke saath badalti nahi |
| P4 | Max price me minus nahi likha ja sakta |
| P5 | Max price ab "per month" hai; per-day listing 30 din ke hisaab se compare hoti hai |
| P9 | Galat listing link par turant "Listing … not found" |
| P11 | Card aur detail par ek hi address (landmark, locality, city) |
| P14 | `/marketplace?q=…` search box me aata hai |
| P10 | Naam kam se kam 2 akshar; galat referral code par "Use a referral code like OOH-AB2C3D" |
| P12, PT1 | State/District/City me error usi box ke neeche jo khaali hai; teeno par `*` |
| P13 | "What you do" ke checkbox square |
| PT7 | State list me sirf naam ("Telangana", bina "(TS)"); status filter "Under review" capital me |
| A14 | Site par koi issue open ho (damage, dispute…) to us site ka All Clear verify nahi hota — pehle issue resolve karo ya All Clear wapas bhejo |
| A7 | Pehli installation proof approve hote hi booking + campaign "Live"; purane atke campaign roz ke job se Live ho jaayenge |
| A8 | Work order form: pieces galat ya due date purani ho to error dikhta hai aur Issue button band; server bhi mana karta hai |
| A5 | "Approved, not booked" me expired quotes nahi gine jaate |
| C1 | Client ko approved quote par agla step dikhta hai ("OOHRENA is confirming the booking…" ya validity khatam hone par kya hoga) |
| C3 | Lead detail API me city ab sites se aati hai |
| A4 | Galat Lead ID par turant "not found" (8 sec wait nahi) |
| A13 | Sidebar me Verify listings, Official Partners, Site Ownership par count |
| A16 | Approve KYC disabled ho to wajah button ke paas likhi hoti hai |
| A19 | Issue status "Open", "In progress" capital me |
| A23 | Reports ka tab URL me (`/reports?tab=revenue`), reload par wahi tab |
| A24 | Revenue "By city" / "By category" ab booking total (fee + GST ke saath) ka hissa dikhate hain, month total se match |
| A25, PT6 | /account admin aur vendor ke apne sidebar me; partner menu me Reports nahi; duplicate "Account" item hata diya |
| A26 | Add staff me role pehle se "Central Admin" nahi; chunna zaroori |
| V9, PT4 | Vendor ka /reports vendor layout me; partner /reports par partner page par wapas |
| V1 | Width / height 300 ft se zyada nahi |
| V6 | Overview donut: "Correction required" aur "Draft" alag, card se match |
| F3 | Reconciliation: bina payout wale vendor par "not verified (no payout yet)" |
| F4, F5 | Finance Bookings me har booking ki sites ke naam aur "Invoice overdue since …"; Vendor payables me site naam |
| F7 | Record payment me amount aur evidence ke errors ek saath |
| PT3, PT5 | Wallet me "Sign-ups with your code" (referrals se alag); browser tab ka title section ke hisaab se |

## B. Aapko karna hai (data / settings) — code se nahi hoga

1. **Photos aur files gayab (A12, P1, V3, F1)** — sabse zaroori. Purani files Render ki local disk par thi (`/opt/render/project/src/uploads/...`), deploy par mit gayi. Render par `FILE_STORAGE` ko `mongo` (ya `s3`) set karo — disk nahi. Uske baad:
   - Admin → System → Missing files me list dekho.
   - Test listings ki photos: listings hata do (neeche 2).
   - Asli vendors / payments ke documents dobara upload karwane honge (KYC: vendor KYC & Profile se; payment evidence: Finance record dobara nahi, bas note).
2. **Junk / test listings hatao (P2, V8)** — Admin → Listings me suspend / reject: "qaweqwe" (KUALA LUMPUR), "wall", "unipole listings" (₹100), "listing title by vendor", "metro", teen "TEST E2E … Phoolbagh Hoarding", INV-HRD-000012 (height 99999). Read-only list: `cd apps/api; npx tsx scripts/list-suspect-listings.ts` (MONGODB_URI live ka).
3. **Junk vendors (A28, A18)** — "hhh" (VND-000008), "qweqe": KYC reject / suspend. VND-000001 ka KYC data khaali hai par approved — test vendor hai, chahe to re-review.
4. **City naam saaf karo (V8, A28)** — listings / vendors me "delhi" → "New Delhi", "solan" → "Solan", "qwqw" hatao.
5. **Ownership (A20, V7)** — Site Ownership → "Live without ownership declaration (14)": vendors se declare + document upload karwao, phir Verify. INV-HRD-000008 "To verify" hai.
6. **F2 duplicate bookings** — BK-2026-000002 aur BK-000003: ab Finance → Bookings me site naam dikhenge. Agar dono same site same dates hain to ek cancel karo (with reason) aur mujhe batao — double-booking guard check karunga.
7. **QA TEST records** (LD-2026-000014, XBK-2026-000001 etc.) — aap Raman ke saath decide karke hata do.
8. **2FA (sawaal)** — Central Admin account par two-factor ON karo (Account → Two-factor). Recommended.

## C. Bug nahi / decision

- **V5 (draft listing par offline booking)** — owner decision 14 Dec: vendor ki apni offline booking (`XBK-`) kisi bhi apni listing par chal sakti hai, live ho ya nahi. Isliye bug nahi.
- **Environment "staging"** — oohrena-kappa.vercel.app staging config par chal raha hai; live (oohrena.com) alag hoga. Aap Render me `APP_ENV` dekh lo.
- **Vendor register me GSTIN** — jaan-boojh kar: vendor GSTIN / PAN sign-up ke baad onboarding me maangte hain.

## D. Abhi nahi kiya (chhote / layout) — agle round me

A1 (Overview text), A2 (Approved/Live labels), A6 (Booking ID ka detail page nahi hai), A9, A10 (1440px column), A11 (purani listings bina GPS — re-verification se theek hoga), A17, A21, A22, C4 (header flash), C5 (sidebar height), F6 (bank row wrap).
