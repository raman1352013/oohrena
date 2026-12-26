# OOHRENA — tester ke liye guide (Hinglish)

*26 Dec 2026. Pehle yeh poora padho (15 minute), phir testing shuru karo.*

**Photos ke saath poora flow:** [`OOHRENA_USER_FLOW_HINGLISH.pdf`](OOHRENA_USER_FLOW_HINGLISH.pdf) (7 pages; English: [`OOHRENA_USER_FLOW_ENGLISH.pdf`](OOHRENA_USER_FLOW_ENGLISH.pdf)).

---

## 1. OOHRENA kya hai — ek line mein

**OOHRENA ek online marketplace aur control system hai outdoor advertising ke liye** — hoarding / billboard, unipole, LED screen, bus / auto branding, wall wrap jaisi jagahon par ad lagwane ke liye.

Teen log hain:

| Kaun | Kya karta hai |
|---|---|
| **Vendor (media owner)** | Jiske paas ad lagane ki jagah (site) hai. Apni sites system mein daalta hai, kaam karta hai, proof deta hai, paise leta hai. |
| **Client (brand / agency)** | Jo ad lagwana chahta hai. Sites dekhta hai, inquiry bhejta hai, quote approve karta hai, campaign ka proof dekhta hai. |
| **OOHRENA team** | Beech mein rehkar sab control karti hai: site verify, rate fix, quote, booking, kaam, proof check, paisa. **Client aur vendor seedha deal nahi karte** — sab OOHRENA ke through. |

Asli value: **har cheez ka saboot** — site sach mein hai ya nahi (permit, owner ke documents, GPS, photos), ad sach mein laga ya nahi (GPS wali photos, site owner ka "All Clear", alag monitoring team), aur paise ka poora hisaab (do log mil kar verify karte hain). Har action ka record (audit log) rehta hai. Ek hi system har city ke liye — pehli city **Orai** hai.

---

## 2. Kaun kaun login karta hai (roles)

| Role | Kaam |
|---|---|
| Client | Inquiry, quote, booking, proof report, payment dekhna |
| Vendor | Sites, rates, bookings, work orders, proof, All Clear, apni (offline) bookings, team, KYC |
| Admin (Central Admin) | Sab kuch manage: inquiry → quote → booking, vendors, listings, cities, users |
| Operations | Quote, work orders, QC, rate ki negotiation (approve nahi kar sakta) |
| Verifier | Vendor KYC aur sites verify karta hai |
| Finance (do log) | Invoice, payment record (maker), doosra verify karta hai (checker), vendor payouts |
| City Manager | Sirf apni city ka kaam aur team |
| Field Executive | Field par: site survey (GPS + photo), sales leads, tasks — tablet / phone par |
| Founder / Director | Upar se poori company ke numbers (command centre), approvals |
| Auditor | Sirf padh sakta hai, kuch badal nahi sakta |
| Growth Partner | Naye clients refer karta hai, commission dekhta hai |

---

## 3. Ek campaign ki poori kahani (yahi asli flow hai)

1. **Vendor site daalta hai** — Vendor → Inventory: title, city, size, rate, photos. Phir **permit** (ya "zaroorat nahi") aur **site ka maalik + document**. **GPS** (site par phone se) optional hai. Tabhi "Submit" hota hai.
2. **Verifier / Admin check karta hai** — Site Ownership (document) verify, phir approve. Site GPS verify na ho to Admin office se ek **GPS note** likh kar approve kar sakta hai (jaise "map par pin check kiya") — listing par "Approved without a GPS check" dikhega.
3. **Rate fix hota hai** — vendor rate propose karta hai → Operations baat karke rate tay karta hai (client ko yahi rate dikhta hai, OOHRENA sirf 5% platform fee leta hai) → **doosra Admin approve** karta hai. Bina approved rate ke us site ka quote nahi ban sakta.
4. **Client inquiry bhejta hai** — marketplace mein site dekhkar dates ke saath.
5. **Admin quote banata hai** → client approve karta hai → Admin **booking** banata hai → vendor ko **work order**.
6. **Finance** — invoice, client ka payment record (Finance 1) → **Finance 2 verify** karta hai.
7. **Kaam** — artwork approve → printing → QC (quality check) → dispatch → installation.
8. **Proof (teen layer)** — (1) vendor installation ki photos (2 pehle ki, 3 baad ki, GPS ke saath) → Admin approve; (2) site owner ka **All Clear** (10 din ke andar); (3) alag **monitoring** team inspection.
9. **Koi problem** (jaise flex phat gaya) → issue → theek karwana → band.
10. **Final verification** → **proof report PDF** client ko → client accept karta hai → campaign close.

---

## 4. Testing kaise karni hai

**Kahan:** `https://oohrena-kappa.vercel.app` — yeh **testing site** hai. (`oohrena.vercel.app` ek purani alag site hai — usse mat kholo.)

**Login:** test accounts `@test.oohrena.local` wale hain (jaise `admin@test.oohrena.local`, `vendor@test.oohrena.local`, `client@test.oohrena.local`, `finance@…`, `finance2@…`, `verifier@…`, `ops@…`, `founder@…`, `director@…`, `auditor@…`, `partner@…`, `client2@…`, `vendor2@…`, doosra Admin `admin2@…`; **Orai ki team:** `citymanager.orai@…`, `field.orai@…`; Gwalior ki team: `citymanager@…`, `field@…`). **Password owner alag se dega — kabhi report, screenshot ya chat mein mat likhna.**

**Niyam:**
- Jo bhi naam / title type karo, `TEST` se shuru karo (jaise `TEST Phoolbagh Hoarding`) — baad mein dhoondhna aasaan.
- **Kuch delete mat karo.** Yeh testing database hai, purana test data rehne do.
- Har role ke liye **alag browser window / incognito** kholo (ek mein client, ek mein admin).
- Har module ka main screen **phone par bhi** ek baar kholo.

**Kya test karna hai (order mein):**
1. Pehle section 3 wala poora campaign ek baar chalao.
2. Phir [`CLAUDE_DUET_TEST_PROMPT.md`](CLAUDE_DUET_TEST_PROMPT.md) — 25 modules, ~100 cases, har case mein likha hai kya karna hai aur kya dikhna chahiye.
3. Official acceptance ke liye [`P4_UAT_SCRIPT.md`](P4_UAT_SCRIPT.md) — Mandate ke 88 cases, result likhne ke columns ke saath.

**Result kahan likhna hai:** Excel sheet [`uat/OOHRENA_UAT_SHEET.xlsx`](uat/OOHRENA_UAT_SHEET.xlsx) — "Duet manual cases" aur "UAT cases" mein har case ki line, sirf peele cells bharo (Actual result, Status dropdown se, Defect ID, Record IDs, Tested by, Date). Bugs "Defect log" sheet mein. "Summary" sheet pass / fail khud ginti karti hai.

**Har screen par yeh dekho:**
- Koi error ya khaali / tuta hua page to nahi?
- Naam ki jagah code to nahi dikh raha (`USR-…`, `undefined`, `NaN`)?
- Dates "20 Jan 2027" jaise, paise ₹ ke saath?
- Save karne ke baad list bina refresh ke update hui?
- Phone par kuch kat to nahi raha, side mein scroll to nahi?
- Screen kitne second mein khuli (5 second se zyada ho to note karo)?

---

## 5. Yeh bug NAHI hain — system jaan-boojh kar mana karta hai

| Kya hota hai | Kyun |
|---|---|
| Permit ya maalik ke bina site submit nahi hoti | Bina saboot site live nahi hogi |
| Site GPS verify na ho to Approve par "GPS note" maangta hai | Office se approve ho sakta hai, par kaaran likhna padta hai (D43) |
| Jisne kaam kiya / document daala, wahi approve nahi kar sakta | Do-aadmi niyam (maker-checker) |
| Finance 1 apna hi payment verify nahi kar sakta | Doosra Finance user karega |
| Bina approved rate ke site ka quote nahi banta | Rate pehle approve hona zaroori |
| Expire hua quote (valid until nikal gaya) booking nahi banta | Naya quote banana padega |
| Doosre client / vendor ka record "not found" dikhata hai | Kisi ka data kisi aur ko nahi dikhna chahiye |
| Reject / cancel par reason maangta hai | Har faisle ka kaaran record hota hai |
| Proof mein 2 pehle + 3 baad ki photos se kam par mana | Minimum photos ka niyam |
| Vendor ka bank verify na ho to "Pay" button nahi, reason dikhta hai | Bina verified bank paisa nahi jaata |
| City Manager / Field Executive ko doosri city ka data nahi dikhta | City ka niyam |
| Booking start date par nahi, pehli site lagne par "Live" hoti hai | Jaan-boojh kar aisa hai |
| 5 galat password ke baad account kuch der ke liye lock | Security |

**Abhi bana hi nahi (bug report mat karo, sirf note):** mobile OTP / SMS, online payment, emergency access, security incidents wala page, photo kitni purani chalegi wala niyam, booking se pehle advance.

---

## 6. Bug kaise report karein

Har bug ke liye yeh likho:

```
Bug #:            (1, 2, 3…)
Case / screen:    (jaise M07-2 ya Admin → Inbox)
Login:            (kis role se — password nahi)
Kya kiya:         1) …  2) …  3) …
Kya hona chahiye: …
Kya hua:          … (error ka exact text copy karo)
Screenshot:       (zaroor)
Kitna zaroori:    Launch rokta hai / Theek karna chahiye / Chhota (design)
Kab:              tareekh + time
```

Aakhir mein ek summary do: kitne case chale, kitne pass, kitne fail, aur 3 sabse badi problems.
