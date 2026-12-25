# OOHRENA — Go-live runbook (pilot launch)

Banaya: 22 Dec 2026, update 24 Dec 2026. Live code: jo GitHub `main` par hai (Render API + Vercel web khud deploy karte hain; health page par `commit` dekho).

**Status 24 Dec 2026 (`npm run smoke`, signed out):** health ok, API = `main`, saare public pages khulte hain, bina login private API 401, CORS sahi. **25 Dec (`e7b939d`): 20 pass, 0 fail, 3 warning** (test listings, unke rate, purani photos); usi din do live kharabiyan theek hui: 4.5 MB se badi photo website se nahi jaati thi, aur poori site ki ek hi limit thi. Rukawat: (1) ~~D42~~ **decided 24 Dec: alag production banega** (testing set-up par test listings aur test Admin logins hain, isliye wahan asli client nahi). **[`PRODUCTION_SETUP.md`](PRODUCTION_SETUP.md) §4 kholo aur upar se neeche karo**, phir yahan §4–§6; (2) ~~D41~~ decided 24 Dec: sirf 5% fee (built); (3) hosting: SMTP email, file + backup bucket (§1); (4) staff logins 2 Admin + 2 Finance (§2); (5) launch city readiness + 15–25 asli sites approved media rate ke saath (§4–5). Code mein koi launch-blocker baaki nahi.

**Rehearsal 25 Dec 2026 (`npm run rehearse`, ab Orai mein):** neeche wala poora din, aur uske baad city team ka roz ka kaam: employees, photo wala task aur review, daily report, sales lead se vendor registration tak, site survey, support ticket, training, agreement, vendor ki apni booking — 184 / 184 pass. Har role (12) ki har screen browser mein bhi kholi gayi.

**Rehearsal 24 Dec 2026 (raat):** asli build, `NODE_ENV=production`, bilkul khaali database, koi demo data nahi — pehla Admin, email se staff, client / vendor sign-up, KYC, city kholna, aur poori campaign: 89 / 89 pass (kam-adhikar wala database user, R2 jaisa bucket). Isme ek chhupa blocker mila aur theek hua: mail server jawab na de to client ki inquiry 90 second aur listing / KYC approve 30 second atakta tha; ab aadha second, mail background mein jaati hai.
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
| G9 | Company details (naam, GSTIN, pata, bank account) doosre Admin ne approve kar di hain — iske bina production mein tax invoice nahi banti | Admin → System → Company details | ☐ |

---

## 0.1 Ghar par practice (asli launch se pehle, apne laptop par)

Production jaisa poora system laptop par khulta hai: khaali database, koi demo data nahi, sirf pehla Admin. Kuch bhi internet par nahi jaata; band karne par practice ka data mit jaata hai.

```powershell
npm run practice
```

3–5 minute baad terminal mein website ka address (`http://localhost:8090`), pehle Admin ka email aur password dikhta hai. Emails (staff invite, password link) asli mein nahi jaate: terminal mein likhi `emails.txt` file mein milte hain, link wahin se copy karo. Phir isi order mein, bilkul launch ke din jaisa:

1. Admin → Users → doosra Admin, 2 Finance, Verifier, City Manager ko invite karo; har ek ka password `emails.txt` ke link se banao (alag browser / incognito mein).
2. Admin → System → Company details bharo; doosre Admin se Approve karao.
3. Admin → Cities → launch city jodo; §4 ke steps se kholo.
4. Vendor sign-up → onboarding → KYC approve → ek site (§5).
5. Client sign-up → inquiry → quote → booking → proof → invoice → payment (§7).

Sab records pehle se bhare dekhne hain to `npm run rehearse -- --stay` (poora din khud chala kar system khula chhod deta hai). `Ctrl+C` se band hota hai.

---

## 1. Aaj — hosting setup (owner / tech person)

Secrets (password, keys) kabhi chat, WhatsApp, GitHub ya is file mein mat likho. Sirf Render / Vercel ke dashboard mein.

### 1.1 Database (D40 — decided 22 Dec 2026)
Live database **testing environment hai** — kuch saaf nahi karna, naya database nahi. Test ke liye nayi entries banao (naam mein "TEST" rakho taaki pehchaan rahe). Asli clients ke liye alag production database tab banega jab owner kahe.

### 1.2 Email (SMTP) — zaroori
Bina email ke password reset aur staff invite nahi jaate.
1. **Turant (pehle din):** company Gmail → 2-Step Verification on → App passwords → `smtps://NAAM%40gmail.com:APPPASSWORD@smtp.gmail.com:465` (500 mail/din). **Baad mein:** Brevo / ZeptoMail / Amazon SES, sender domain verify (SPF + DKIM DNS record) — inke account review mein 1–3 din lag sakte hain. Render ke free plan par email nahi jaati; Starter chahiye.
2. Render → oohrena-api → Environment: `SMTP_URL` (`smtps://USER:PASSWORD@host:465`) aur `EMAIL_FROM` (`OOHRENA <no-reply@aapka-domain>`).
3. Save → Render khud redeploy karega. Health URL `"status":"ok"` dikhaye.
   - `PUBLIC_WEB_URL=https://oohrena-kappa.vercel.app` bhi set karo — email ke links isi address par khulte hain (na ho to `CORS_ORIGINS` ka pehla address lagta hai).
   - Check: Admin → System → **Email** card: Provider green (SMTP host), "Links open" sahi address, **Send test email** → apne inbox mein aaye. Fail ho to provider ka error wahin "Last failed" mein dikhta hai (jaise sender verify nahi hai).
   - SMTP ke bina (23 Dec 2026 se) email "failed" record hota hai, "sent" nahi — pehle Add staff "Invitation sent" dikhata tha jabki kuch nahi jaata tha. Tab tak staff ko Users → Manage → **Reset password** se temporary password do.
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

Pehla Admin (sirf naye database par, ya agar koi Admin login nahi hai) — sabse aasan Render → Shell se (`PRODUCTION_SETUP.md` §4, step 9), ya trusted machine se, live env ke saath:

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

## 3. Live data

D40 (owner, 22 Dec 2026): live database testing ke liye hai, isme test data rehna theek hai. Koi clean-up nahi. G1 sirf production database par lagega.

---

## 4. City kholna (har launch city)

City Pilot / Public tabhi hoti hai jab readiness review pass ho (setting `city.readiness_required` on hai).

1. **Admin → Cities** → city add karo (agar nahi hai), status Internal.
2. City Manager assign karo (uske login mein woh city honi chahiye).
3. **Admin → Location Masters** → city ke areas / localities (forms mein suggestion ban kar aate hain). Har form mein shehar isi list se chunna hota hai, type nahi hota: India ke saare 788 zile pehle se hain. Koi chhota kasba na mile to yahin jodo, ya paas ka shehar chuno aur kasba address mein likho.
4. Staff aur ek Verifier ko city do (Admin → Users).
5. Kam se kam ek vendor ka KYC approved (§5).
6. **Readiness review** → "team trained" aur "support contact diya" tick karo.
7. Status → **Pilot** (ya Public), reason likho. Approvals mein doosre person ki zaroorat ho to woh approve kare.
8. **Pilot mein sites kaun dekhe (D51):** Admin → System → `marketplace.city_gating`. **Off** (abhi yahi hai): har approved site sabko dikhti hai, city Internal ya Pilot ho tab bhi. **On** (doosra Admin approve kare): Internal = sirf staff, Pilot = login kiye clients + staff, Public = sab. 25 Dec ko practice system par dono tarah chala kar dekha: sahi chalta hai.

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
Vendor → **Inventory** → Bulk import (CSV) → "Download template". Columns: `title, category, city, state, locality, landmark, address, pin, lat, lng, rate, pricing_unit, quantity, description` (+ `attr_…` size wagairah). Category id: `hoarding`, `unipole`, `wall_wrap`, `transit`, `railway_metro`, …; pricing_unit jaise `per_month`. Ek baar mein 500 rows tak. **Pehle dry run** — ek bhi row galat ho to kuch import nahi hota aur har galat row ka reason dikhta hai. Sab drafts bante hain; photos aur GPS har site par alag se.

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

**Pehle automatic hissa (2 min, koi login nahi):**

```powershell
npm run smoke -- --web https://oohrena-kappa.vercel.app --api https://oohrena-api.onrender.com/api/v1 --production
```

Yeh health + commit (`main` se match), website ka `/api` raasta sahi API tak jaata hai, 6 MB ki photo website se API tak pahunchti hai, API ko visitor ka apna IP dikhta hai (login limit isi par ginti hai), public pages, bina login private API = 401, CORS, marketplace listings, har photo khulti hai, test / demo listing to nahi (G1), city list, ek listing ka page check karta hai. `--production` ke saath test listing ya tooti photo = FAIL. Production ka apna address ho to `--web` / `--api` badlo. Koi FAIL → launch roko. Phir neeche ke login wale steps haath se.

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
- **"Too many requests" dikhe:** limit har internet address par ginti hai (10 login aur 300 request / minute), aur ek office ka Wi-Fi ek hi address hai. Poori team ek jagah baithi ho to us din Render mein `AUTH_RATE_LIMIT_PER_MINUTE=30` aur `RATE_LIMIT_PER_MINUTE=1000`, baad mein wapas. Alag-alag jagah ke logon ko bhi dikhe to `npm run smoke` chalao ("API sees the visitor's own address").
- **Email nahi aa rahi:** Admin → System → Email card: "Last failed" mein asli wajah likhi hoti hai. Kaam nahi rukta; mail 5, 30 aur 120 minute baad khud dobara jaati hai (invite aur password link nahi — woh dobara bhejo).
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
| D42 | Asli clients kahan — **decided 24 Dec 2026: alag production** (`PRODUCTION_SETUP.md` §4) | Setup baaki |
| — | Privacy page par `privacy@oohrena.com` likha hai: yeh mailbox banao, ya jo asli mailbox ho woh batao | **Haan** — client ki mail kahin nahi jayegi |
| D41 | Client ko kaunsa pricing dikhe — **decided 24 Dec 2026: sirf 5% platform fee** (client = vendor ka tay rate + 5% fee) | Built |
| D47 | Printing / installation charges bhi bina margin (D41 jaisa)? — **decided 24 Dec 2026: nahi, jaisa hai waisa** (service lines par margin rahega; D41 sirf media ke liye) | Decided |
| — | Vendor agreement ka asli text (legal) | Nahi (activation kuch block nahi karta) |
| D29 | Sales lead consent text | Sirf CRM use ke liye |
| D39 | Support SLA 24 / 72 / 24 h confirm | Nahi |
| D15 | Booking se pehle advance — **decided 24 Dec 2026: launch ke baad** | Nahi |
| D16 | Cancellation ke 6 stages — **built 24 Dec 2026**; CA ke 6 % aane par Admin → System → Cancellation stages mein bharo (dusra Admin approve kare). Tab tak din wala fee (10 / 25 / 50 / 100 %) | Nahi |
| D48 | Live campaign cancel ho sakti hai? Abhi nahi hoti | Nahi |
| D51 | Pilot mein Orai ki sites sabko dikhein ya sirf login kiye clients ko (§4 step 8)? Abhi sabko | Nahi |
| D49 | Cancel fee, jab client ne kuch nahi ya fee se kam diya ho: baaki maangna hai? Abhi fee sirf mile hue paise mein se rakhi jaati hai | Nahi |
| D50 | Cancel hui booking: fee ke andar GST aur credit note CA confirm kare; jisne print / install kar diya tha use kya milega? Abhi apne aap kisi ko paisa nahi jaata | Pehli asli cancellation |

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
