# OOHRENA — Go-live runbook (pilot launch)

Banaya: 22 Dec 2026. Live code: commit `66396c8` (Render API + Vercel web).
Live web: `https://oohrena-kappa.vercel.app` · API health: `https://oohrena-api.onrender.com/api/v1/system/health`

**Launch ka matlab:** pilot launch. Sirf woh sites public hongi jo poori tarah verify ho chuki hain; baaki roz batch mein aati rahengi. Client ka kaam (inquiry → quote → booking → proof → invoice → payment) system mein hoga; payment offline (bank / UPI) aur Finance record karega.

Har step ke saamne naam likho kisne kiya aur kab. Koi step fail ho to **wahi ruko**, aage mat badho.

---

## 0. Go / No-go — kal subah yeh sab "haan" ho tabhi launch

| # | Shart | Kaise check karein | Haan? |
|---|---|---|---|
| G1 | Live par koi test / demo listing public nahi | Signed out hokar marketplace kholo — "TEST", "metro", "listing title by vendor", Mumbai/Pune demo sites nahi dikhni chahiye | ☐ |
| G2 | 2 Admin, 2 Finance, 1 Verifier, har launch city ka 1 City Manager — sab naam wale login | Admin → Users | ☐ |
| G3 | Email chal raha hai | "Forgot password" try karo — mail aana chahiye | ☐ |
| G4 | Photos / files sahi jagah save ho rahe hain aur backup on hai | Admin → System (storage), §1.3 | ☐ |
| G5 | Launch city Pilot ya Public hai | Admin → Cities | ☐ |
| G6 | Kam se kam 15 sites poori tarah live (§5 ka har step) + har site ka approved media rate | Admin → Listings, Admin → Media Rates | ☐ |
| G7 | Smoke test (§6) pass | §6 checklist | ☐ |
| G8 | Clients ko dene wala link tay hai aur sahi app khulta hai | §1.4 | ☐ |

---

## 1. Aaj — hosting setup (owner / tech person)

Secrets (password, keys) kabhi chat, WhatsApp, GitHub ya is file mein mat likho. Sirf Render / Vercel ke dashboard mein.

### 1.1 Database — pehle yeh decide karo (D40)
Live database mein abhi test vendors, test bookings, test payments aur 13 test listings hain.

- **Option A (suggested): naya saaf database.** Atlas mein naya database / cluster banao, Render ka `MONGODB_URI` usse badlo. Purana database chhod do (delete mat karo) — wapas jaana pade to kaam aayega. Sirf tab chuno jab purane database mein koi asli vendor / site data na ho.
- **Option B: purana database saaf karo** (§3). Asli data bacha rehta hai, lekin test bookings / payments reports mein dikhte rahenge.

Atlas tier check karo: **free M0 (512 MB) launch ke liye nahi chalega** — backup nahi hota aur photos se jaldi bhar jaata hai. Kam se kam M10, region Mumbai, Cloud Backup on.

### 1.2 Email (SMTP) — zaroori
Bina email ke password reset aur staff invite nahi jaate.
1. Brevo / ZeptoMail / Amazon SES mein account, sender domain verify (SPF + DKIM DNS record).
2. Render → oohrena-api → Environment: `SMTP_URL` (`smtps://USER:PASSWORD@host:465`) aur `EMAIL_FROM` (`OOHRENA <no-reply@aapka-domain>`).
3. Save → Render khud redeploy karega. Health URL `"status":"ok"` dikhaye.
4. `NODE_ENV` abhi `staging` hi rehne do (dono mein cookies secure hain). `production` par tabhi jao jab SMTP chal jaye aur `BCRYPT_COST` 12 ho — warna API start nahi hogi.

### 1.3 Files aur backup
- Abhi bina bucket ke files MongoDB (GridFS) mein jaati hain — redeploy par bachi rehti hain, lekin database ka size badhta hai.
- **Suggested:** Cloudflare R2 bucket (private, versioning on). Render mein `S3_BUCKET`, `S3_REGION=auto`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. Purani files apni jagah se padhi jaati rahengi.
- Backup: doosra private bucket, Render mein `BACKUP_S3_BUCKET` — app roz encrypted backup lega. Ek restore drill `docs/BACKUP_RESTORE_RUNBOOK.md` se (launch ke pehle hafte mein bhi chalega, lekin backup on aaj hi).
- `DATA_ENCRYPTION_KEY` ki ek copy owner ke paas offline, seal karke. **Key gayi to bank number aur KYC files kabhi nahi khulenge.** Key kabhi mat badlo.
- Check: Admin → System → storage aur environment dekho; ek photo upload karo, Render se "Manual Deploy" karo, photo phir bhi khulni chahiye.

### 1.4 Link / domain
- Asli app `oohrena-kappa.vercel.app` par hai. **`oohrena.vercel.app` par ek purana dusra site khulta hai** (BOOSTER OS, "Zero Lead Leakage" claim wala) — clients ko woh link mat do; ho sake to woh project band karo ya usse naye app par redirect karo.
- `oohrena.com` lagana hai to: Vercel (kappa project) → Domains → `oohrena.com` add, DNS update. Phir Render mein `CORS_ORIGINS` aur `PUBLIC_WEB_URL` mein naya domain daalo, Vercel redeploy. Agar kal tak DNS na ho paaye to kappa link se launch karo, domain baad mein.

### 1.5 2FA
Saare Admin / Finance login 2FA enrol kar lein (Account page), uske baad Render mein `REQUIRE_2FA_PRIVILEGED=true`. Pehle sab enrol, phir switch — warna log bahar ho jayenge.

---

## 2. Staff logins (Admin)

Pehla Admin (sirf naye database par, ya agar koi Admin login nahi hai) — trusted machine se, live env ke saath:

```powershell
$env:STAFF_PASSWORD = "<lamba alag password>"; npm run create-staff -w @oohrena/api -- --role admin --email <naam@company> --name "Poora Naam" --mobile +91XXXXXXXXXX
```

Baad mein `STAFF_PASSWORD` hata do. Baaki sab **Admin → Users** se invite karo (email jaayega).

| Kaun | Kitne | Kyun |
|---|---|---|
| Admin | **2** | Media rate aur agreement text ko doosra Admin approve karta hai. Doosre Admin ke bina koi rate approve nahi → koi quote nahi |
| Finance | **2** | Payment record ek karta hai, verify doosra (maker-checker) |
| Verifier | 1+ | Listing, ownership aur KYC check. Jisne documents upload kiye woh khud approve nahi kar sakta |
| City Manager | har city 1 | City kholne ki shart |
| Field Executive | jitne field log | Site survey (GPS + photos) |
| Operations | zaroorat ho to | Quote, work order, rate |

Phir **Admin → Employees** → departments banao, har staff ka record poora karo (reporting manager ke bina escalation nahi chalega).

Ek hi aadmi har kaam nahi kar sakta: jo survey karta hai woh accept nahi karta, jo KYC upload karta hai woh approve nahi karta, jo payment record karta hai woh verify nahi karta. Isliye kam se kam 3 alag log chahiye.

---

## 3. Live data saaf karna (sirf Option B mein)

1. List nikalo (sirf padhta hai, kuch nahi badalta), live `MONGODB_URI` ke saath:
   ```powershell
   npx tsx apps/api/scripts/list-suspect-listings.ts
   ```
2. Har test listing: **Admin → Listings** → Suspend, reason "Test data — launch clean-up". (Suspend audited hai; delete nahi karna.)
3. Test vendors: **Admin → Vendors** → KYC Suspend (unki saari live listings khud chhup jaati hain).
4. Test client / staff logins: **Admin → Users** → Suspend.
5. Galat city wale naam ("delhi", "KUALA LUMPUR"): listing suspend karo; city list **Admin → Cities** se saaf.
6. Check: signed out hokar home + marketplace — sirf asli sites.

Abhi live par public listings (22 Dec): INV-HRD-000009, INV-HRD-000007 (TEST E2E), INV-MTR-000001 (delhi "metro"), INV-WLW-000001 ("listing title by vendor"), INV-HRD-000001…000004, INV-LED-000001, INV-LVN-000001, INV-IND-000001, INV-TRN-000001, INV-UNP-000001 (demo sites — Mumbai, Pune, Bengaluru, …). Inme se jo asli hai sirf use rakho.

---

## 4. City kholna (har launch city)

City Pilot / Public tabhi hoti hai jab readiness review pass ho (setting `city.readiness_required` on hai).

1. **Admin → Cities** → city add karo (agar nahi hai), status Internal.
2. City Manager assign karo (uske login mein woh city honi chahiye).
3. **Admin → Location Masters** → city ke areas / localities.
4. Staff aur ek Verifier ko city do (Admin → Users).
5. Kam se kam ek vendor ka KYC approved (§5).
6. **Readiness review** → "team trained" aur "support contact diya" tick karo.
7. Status → **Pilot** (ya Public), reason likho. Approvals mein doosre person ki zaroorat ho to woh approve kare.

Abhi live par sirf **Orai** Public hai.

---

## 5. Har location ko live karna (asli kaam)

### 5.1 Vendor
- Har site kisi vendor ke naam par hoti hai. Agar sites OOHRENA / Booster IT Publicity ki apni hain to **company khud ek vendor** ke roop mein register kare (company ka PAN).
- Vendor sign-up → **PAN** daale aur PAN document upload kare (KYC ke liye zaroori bas yahi hai) → **Admin → Vendors** → koi doosra (jisne upload nahi kiya) KYC Approve kare.

### 5.2 Sites daalne ke do raste

**Rasta A — field survey (suggested jab team site par ja rahi ho):**
Field Executive → **Admin → Site surveys** → site details + phone se GPS (accuracy 20 m ke andar) + photos → Submit. Koi doosra (Verifier / Admin / City Manager) Accept kare → vendor ki draft listing ban jaati hai photos aur GPS ke saath.

**Rasta B — CSV bulk import (jab list Excel mein ready hai):**
Vendor → **Inventory** → Bulk import (CSV) → "Download template". Columns: `title, category, city, locality, landmark, address, pin, lat, lng, rate, pricing_unit, quantity, description` (+ `attr_…` size wagairah). Category id: `hoarding`, `unipole`, `wall_wrap`, `transit`, `railway_metro`, …; pricing_unit jaise `per_month`. Ek baar mein 500 rows tak. **Pehle dry run** — ek bhi row galat ho to kuch import nahi hota aur har galat row ka reason dikhta hai. Sab drafts bante hain; photos aur GPS har site par alag se.

### 5.3 Har site ki checklist (submit se approve tak)

| # | Step | Kaun · kahan |
|---|---|---|
| 1 | Photos (kam se kam 1600 px lambi side) | Vendor → Inventory → listing |
| 2 | Permit declare (ya "not required") | Vendor → listing |
| 3 | Site owner declare + ownership / authorisation document (PDF / JPG / PNG) | Vendor → Site Ownership |
| 4 | GPS: phone se site par capture (20 m), **ya** pin type karo — tab Admin ko field check record karna padega | Vendor / Field Executive |
| 5 | Submit for verification | Vendor |
| 6 | Ownership verify (document dekh kar) | Admin / Verifier → Site Ownership |
| 7 | Listing approve | Verifier → Verify listings |
| 8 | Media rate: vendor rate propose kare ya Admin listing ke rate se shuru kare → negotiated + client rate set | Vendor → Rates / Admin → Media Rates |
| 9 | **Doosra Admin** rate approve kare | Admin → Approvals |

Step 9 ke baad hi site ka quote ban sakta hai. Andaza: documents ready hon to desk par 10–15 min ek site; field GPS alag. 2–3 log ek din mein lagbhag 40–80 sites.

**Kal ke liye:** sabse pakki 15–25 sites (permit + owner document ready, launch city mein). Baaki roz ek batch.

Note: purani approved listings ka re-verification cycle (D13) sirf saaf-safai ke baad shuru karna hai — abhi "N without a date" mat dabao.

---

## 6. Launch subah — smoke test (~15 min, signed out + test logins)

Asli data mein test ke liye ek "TEST" naam ka client banao aur baad mein Suspend kar do.

1. Health URL → `"status":"ok","db":"up"`, commit wahi jo GitHub `main` par hai.
2. Signed out: home, marketplace, city filter — sirf asli sites, photos khulti hain, phone width par bhi.
3. Client sign-up → logout → login. Galat password 5 baar → lock.
4. Forgot password → mail aaya → link khula.
5. Client ek live site par inquiry bheje → **Admin → Inbox** mein aaye.
6. Admin vendor assign kare → quote banaye (rate approved version se aata hai) → client approve kare.
7. Booking + work order → vendor ko dikhe (Vendor → Work Orders).
8. Admin → System: storage sahi, koi missing file nahi.
9. Test inquiry / quote cancel karo, test client Suspend.

Kuch fail ho → launch roko, §8 dekho.

---

## 7. Pehla asli client — kaise chalana hai

1. Client khud sign-up kare (ya Sales team **Admin → Sales leads** se lead → client inquiry). Consent text (D29) approve hone tak CRM mein sirf woh data jo client ne khud diya.
2. Inquiry → Admin quote (validity 5 din, setting) → client approve.
3. Booking → vendor ko work order (`WO-`); printing / installation kisi partner se karwana ho to woh Official Partner Active ho (Service Work Orders) → installation proof (2 before / 3 after photos) → Admin verify.
4. All Clear: site owner / vendor 10 din ke andar.
5. Invoice → client payment bank / UPI se → Finance user 1 record kare (proof file ke saath) → Finance user 2 verify kare.
6. Vendor payout tabhi jab vendor ka bank verified ho aur client ki payment verified ho.
7. Campaign close → proof report PDF client ko.

Client ke saath saare commitments system ke hisaab se: koi reach / footfall ka number ya "Zero Lead Leakage" jaisa claim mat do.

---

## 8. Kuch toot jaye to

- **Site down:** health URL dekho. Render → Logs. Pichla commit wapas: Render → Deploys → pichla successful deploy → "Rollback". Vercel → Deployments → pichla → "Promote".
- **Galat listing public ho gayi:** Admin → Listings → Suspend (reason ke saath). Delete nahi.
- **Galat payment record:** Finance verify mat karo; reject with reason.
- **Data kharab:** API rok do, Atlas snapshot naye cluster mein restore, check, phir `MONGODB_URI` badlo (`docs/BACKUP_RESTORE_RUNBOOK.md`).
- Har problem: **Support** ticket (`TKT-`) banao taaki record rahe.

---

## 9. Launch ke baad — pehla hafta

- Roz: naye sites ka batch (§5), Admin → Approvals khali karo, Admin → Overview ke numbers dekho.
- Restore drill ek baar, result runbook mein.
- `NODE_ENV=production` (SMTP chalne ke baad), `REQUIRE_2FA_PRIVILEGED=true`.
- Privacy policy / terms / agreement text legal se final.
- Re-verification cycle (D13) shuru karo jab data saaf ho jaye.

---

## 10. Owner ke decisions (launch se pehle ya pehle hafte)

| | Kya | Launch rokta hai? |
|---|---|---|
| D40 | Naya saaf database ya purana saaf karna (§1.1) | **Haan** — aaj |
| D41 | Client ko kaunsa pricing dikhe: 5% platform fee ya ~33% commission | **Haan** — pehle quote se pehle |
| — | Vendor agreement ka asli text (legal) | Nahi (activation kuch block nahi karta) |
| D29 | Sales lead consent text | Sirf CRM use ke liye |
| D39 | Support SLA 24 / 72 / 24 h confirm | Nahi |
| D15 / D16 | Booking se pehle advance; cancellation stages | Nahi |

---

## Sign-off

| Kaam | Naam | Date / time |
|---|---|---|
| Hosting (§1) | | |
| Staff (§2) | | |
| Data clean-up (§3) | | |
| City khuli (§4) | | |
| Sites live, ginti: ___ (§5) | | |
| Smoke test (§6) | | |
| **Launch — Go** (owner) | | |
