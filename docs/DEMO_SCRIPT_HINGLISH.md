# OOHRENA: client demo script (Hinglish)

*Kal ke demo ke liye: kya dikhana hai, kis order mein, kya bolna hai, aur kya nahi dikhana.*
Setup aur saare logins: `docs/DEMO_GUIDE_HINGLISH.md` (section 1–2). Password kabhi screen pe mat dikhana.

**Kul samay: ~35 min.** Demo 25 min, sawaal 10 min.

---

## 0. Demo se 15 minute pehle

Repo ke root folder se, teen alag terminal mein:

```powershell
npm run dev:api:memory
```
```powershell
npm run dev:web
```
```powershell
npm run seed:demo -w @oohrena/api
```

Seed ke end mein ye lines aani chahiye:
- `vendor A is an Active printing partner (OPA-2026-000001)`
- `vendor A is an Active execution partner (OPA-2026-000002)`
- `printing work order SWO-2026-000001 issued; artwork v1 waiting for client A's approval`

Teen browser windows (alag profile ya incognito) kholo, sab mein http://localhost:8080 pe pehle se login kar ke rakho:

| Window | Login |
|--------|-------|
| 1 | `client@test.oohrena.local` (Client A) |
| 2 | `admin@test.oohrena.local` (Admin) |
| 3 | `vendor@test.oohrena.local` (Vendor A, ab Official Printing + Execution Partner bhi hai) |

> ⚠️ Data memory mein hai. API terminal band kiya to sab data chala jayega, aur teeno commands dobara chalani padengi.
> Ek baar printing → QC → dispatch kar diya to wahi data dobara nahi chalega. Practice ke baad API restart karke seed dobara karo.

---

## 1. Client ko kitna dikhana hai

| Dikhao ✅ (bana hua hai, chal raha hai) | Sirf bolo, "next phase mein aa raha hai" 🟡 | Mat dikhao ❌ |
|---|---|---|
| Marketplace search (9 shehar, 9 media types) | Installation proof ke extra checks: before/after photo set, GPS-mismatch flag, duplicate photo flag (P-8) | `/admin?tab=system`, jobs, settings (technical screens) |
| Inquiry → quote → client approve → booking | Owner/vendor ka "All Clear" report 7–15 din mein (P-9). Window aapse confirm karna hai | Lint/test output, terminal |
| Booking pe **Artwork approve/reject** (naya) | Independent monitoring partner ka check (P-10). Outcome text aapse confirm karna hai | Kisi bhi user ka password / `.env` |
| Official Partner: Printing / Execution / Monitoring alag-alag verify + activate | Exceptions list + Admin final sign-off (F-1) | Vendor B ka KYC data screen-share pe |
| **Service Work Orders** (naya): printing, installation etc. sirf Active partner ko | Campaign completion PDF report with saari 3 layers (F-2) | SMS OTP (provider account abhi nahi hai, 503 aayega) |
| **Printing → QC (photo ke saath) → Dispatch → Installation** (naya) | Hindi UI, Excel import | |
| Vendor work order + proof photo (GPS jaisa capture hua waisa label) | | |
| Finance: invoice, payment, maker-checker verify | | |
| Har action ka audit trail | | |

**Ek line mein client ko:** "Inquiry se lekar printing, QC, dispatch aur installation start tak poora chain system mein live hai. Teen-layer verification aur final proof report agla phase hai."

---

## 2. Demo flow (step by step)

### Step 1: Marketplace (2 min) · *Window 1, Client*
1. Top pe **Explore Media** → city pills (Gwalior, Mumbai, Delhi…) dikhao.
2. Koi ek listing kholo → photos, size, rate, "Subject to vendor confirmation" label.

**Bolo:** "Sirf verified inventory bookable hai. Demo listing kabhi bookable nahi hoti."

### Step 2: Inquiry → Quote → Booking (5 min) · *Window 1 + 2*
1. Client → **Bookings** → `BK-2026-000001` dikhao (quote ₹4,88,166, stepper: Inquiry → Quote → Booking).
2. Admin → **Inbox** → `LD-2026-000002` (New) kholo → review → vendor assign. Yahan quote banana optional hai; time kam ho to sirf dikhao.

**Bolo:** "Har inquiry aur quote Central Admin se hokar jaata hai. Client ko sirf final price dikhta hai, margin nahi."

### Step 3: Official Partner (2 min) · *Window 2, Admin*
1. Admin → **Official Partners** → tab **Active** → Vendor A ke do applications: Printing aur Execution.
2. Ek kholo: capability, rate card, documents, 3 checks (KYC, capability, rate card) sab verified.

**Bolo:** "Vendor register hone se partner nahi banta. Har category ka alag application, alag verification aur Admin activation hai."

### Step 4: Artwork approval ⭐ naya (3 min) · *Window 1, Client*
1. Client → **Bookings** → `BK-2026-000001` row → **Artwork** button.
2. `v1 · artwork-v1.pdf`, status **Pending** → link khol ke dikhao → **Approve**.

**Bolo:** "Client ke approve kiye bina printing shuru nahi ho sakti. Har version ka record rehta hai: kisne, kab approve kiya. Reject karne pe reason zaroori hai."

*(Optional: Admin → Service Work Orders → printing order kholo → **Upload version** se v2 daalo. Client ko phir se approval maangna padega.)*

### Step 5: Printing partner ka kaam ⭐ naya (3 min) · *Window 3, Vendor A*
1. Vendor → **Work Orders** → neeche **Partner work orders** → `SWO-2026-000001` (Printing, Issued).
2. Naam pe click → instructions, sites, approved artwork ka link.
3. **Accept** → **Start** → **Mark completed**.

**Bolo:** "Partner ko sirf apne work orders dikhte hain. Doosre partner ka ID khole to 'not found' aata hai."

> Agar Step 4 skip kiya aur artwork approve nahi hai, to **Start** pe error aayega: "Artwork is not approved yet". Ye bhi dikha sakte ho, ye rule hai. Admin chahe to **Artwork exception** reason ke saath record kar sakta hai.

### Step 6: QC + Dispatch ⭐ naya (3 min) · *Window 2, Admin*
1. Admin → sidebar **Service Work Orders** → Printing card → **Open**.
2. **Quality check**: 1–2 photo choose karo (laptop pe koi bhi print/flex photo rakh lo) → **QC pass**.
   *(Optional: pehle **QC fail** dikhao. Reason maangega, phir reprint ke baad **QC pass**.)*
3. **Dispatch** → "Own van UP92 T 1234" likho → Dispatch.
4. Card pe pills: **QC passed · Dispatched · Completed**, QC photo thumbnail.

**Bolo:** "QC photo ke bina pass/fail record nahi hota. QC pass hue bina dispatch nahi hota."

### Step 7: Installation order ⭐ naya (3 min) · *Window 2 + 3*
1. Admin → Service Work Orders → **Issue work order** → Booking `BK-2026-000001`, Type **Installation**, Active partner **Test Vendor A Media**, dono sites ✔ → **Issue**.
2. *(Dikhana ho to: Type badal ke **Monitoring** karo. Partner list mein "No active partner" aayega, kyunki monitoring partner active nahi hai.)*
3. Vendor window → Partner work orders → naya Installation order → **Accept** → **Start**. QC pass ho chuka hai, isliye start ho jayega.

**Bolo:** "QC pass hone se pehle installation start karne ki koshish karo to system rok deta hai."

### Step 8: Proof of display (2 min) · *Window 1, Client*
1. Client → Bookings → **Proof & updates** → Gwalior ki verified installation photo, location label "Location captured by device … m from site".

**Bolo:** "Hum 'GPS verified' nahi likhte, jo device ne capture kiya wahi dikhate hain."

### Step 9: Finance + Audit (2 min) · *Window 2*
1. Admin/Finance: invoice `TXI-2026-000001`, payment `PAY-2026-000001` (admin ne record kiya, finance ne verify kiya).
2. Bolo: "Jo payment record karta hai, wo khud verify nahi kar sakta (maker-checker)."
3. Agar `auditor@test.oohrena.local` se login hai to audit log: `service_work_order.qc_passed`, `creative.approved` jaise entries.

---

## 3. Kitna ban gaya (client ko batane ke liye)

**10 core modules: sab complete.** Client portal, vendor portal, admin control tower, inventory marketplace, availability engine, quote + booking, execution + proof, finance, reports + notifications, security + roles.

**Partner network + campaign chain:**

| # | Kaam | Status |
|---|------|--------|
| P-1 | Official Partner applications (Printing / Execution / Monitoring) | ✅ |
| P-2 | Site owner vs listing vendor | ✅ |
| P-3 | Service catalogue | ✅ |
| P-4 | Four-level rate cards (maker-checker) | ✅ |
| P-5 | Quote mein partner service lines | ✅ |
| P-6 | Typed service work orders | ✅ **naya** |
| P-7 | Artwork approval → printing → QC → dispatch | ✅ **naya** |
| P-8 | Installation proof extra checks (before/after, GPS mismatch, duplicate photo) | 🟡 next |
| P-9 | All Clear by owner/vendor | 🟡 Q-04 ka jawab chahiye |
| P-10 | Independent monitoring | 🟡 Q-03 ka jawab chahiye |
| F-1 | Exceptions + Admin final sign-off | 🟡 next |
| F-2 | Campaign completion & digital proof PDF | 🟡 next |

**"MVP Ready" chain ke 12 steps mein se 7 live hain:** inquiry → quote approval → booking → creative approval → printing → QC & dispatch → installation (basic proof). Baaki 5: Layer 1 extra checks, All Clear, monitoring, exceptions + final verification, final report.

**Tests:** API 241, web 12, shared 49, sab pass.

---

## 4. Client se kya poochna hai (demo ke end mein)

1. **Q-04:** All Clear report kitne din mein chahiye (7 ya 15)? Reminder kab-kab jaaye?
2. **Q-03:** Monitoring partner ke outcome options kya hon (jaise "Display OK", "Damaged", "Not visible")?
3. **Q-05:** Partner aur rate card approve kaun karega? Abhi Central Admin karta hai.
4. SMS provider (MSG91 / Gupshup / Twilio) ka account, taaki OTP chalu ho sake.
5. Kya client khud bhi artwork upload kare, ya sirf Admin/agency? Abhi sirf Admin/Ops upload karte hain, client approve karta hai.

---

## 5. Agar kuch atak jaye

| Problem | Kya karo |
|---------|----------|
| Page blank / login nahi ho raha | API terminal chal raha hai? Nahi to teeno commands dobara chalao |
| "No active partner" | Seed poora chala? Last 3 lines check karo (section 0) |
| Start pe "Artwork is not approved yet" | Client window se artwork approve karo (Step 4) |
| Installation Start pe "Printing QC has not passed" | Admin se QC pass karo (Step 6) |
| QC button disabled | Pehle photo choose karo |
