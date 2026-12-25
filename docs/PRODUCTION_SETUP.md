# OOHRENA — production setup: kya lena hai, kitna kharcha, kaise jodna hai

Banaya: 22 Dec 2026. Steps ki detail: [`GO_LIVE_RUNBOOK.md`](GO_LIVE_RUNBOOK.md) §1–§2 aur [`DEPLOY_VERCEL_RENDER.md`](DEPLOY_VERCEL_RENDER.md). Prices third-party pages se Dec 2026 mein dekhe gaye hain — kharidne se pehle har service ka official pricing page ek baar zaroor dekhein. Dollar ko lagbhag ₹88 maana hai.

## 1. Seedhi baat

- Abhi jo Render + Vercel + Atlas chal raha hai woh **testing environment** hai (D40). Asli clients ke liye ek **alag production** banana suggest hai: naya API service, naya database, naye buckets, apna domain. Testing waala waise hi chalta rahega jahan team aur Claude Duet test karte hain. (**D42 — owner ka faisla, 24 Dec 2026: haan, alag production.**)
- Pilot ke liye mahina kharcha lagbhag **$35–60 (₹3,000–5,500)**. Poore production (achha database backup ke saath) ke liye lagbhag **$105–135 (₹9,500–12,000)** mahina.
- Code taiyar hai (24 Dec 2026): `render.production.yaml` production ka Render Blueprint hai, aur `npm run rehearse` poora pehla din ek khaali production system par chala kar dekh chuka hai (25 Dec: Orai mein 184 / 184 checks, 122 campaign steps; kam-adhikar wala database user, R2 jaisa bucket aur email ke saath). Ab sirf accounts aur settings baaki hain — neeche §4, **upar se neeche, isi order mein**.

## 2. Kya kya lena hai

| Cheez | Kis kaam ki | Pilot (pehle 1–2 mahine) | Production (asli clients badhne par) |
|---|---|---|---|
| **API server** — Render web service (Singapore region, `render.yaml` pehle se hai) | Backend: login, listings, quotes, proof, finance, PDFs | Starter: $7/mo (512 MB RAM) | **Standard: $25/mo** (2 GB RAM — PDF aur photo upload ke liye zyada theek) |
| **Website** — Vercel | Frontend jo clients / vendors kholte hain | **Pro: $20/mo** (free Hobby plan commercial use ke liye allowed nahi) | Pro: $20/mo (+ usage zyada ho to) |
| **Database** — MongoDB Atlas, region Mumbai | Saara data (vendors, listings, bookings, payments, audit) | Flex: $8–30/mo (cap $30) | **M10: lagbhag $57+/mo** (US rate; Mumbai thoda zyada ho sakta hai) — daily snapshots + point-in-time restore |
| **Files ka bucket** — Cloudflare R2 (private) | KYC documents, site photos, proof photos, payment proof | 10 GB free | $0.015 / GB / mahina (100 GB ≈ $1.5); download free |
| **Backup bucket** — doosra R2 bucket | App ka roz ka encrypted backup (`BACKUP_S3_BUCKET`) | free limit mein | kuch cents |
| **Email** — pehle din company Gmail (App Password), phir Zoho ZeptoMail (ya Brevo / Amazon SES) | Password reset, staff invite, notifications | Gmail: free, 500 mail/din, turant chalta hai. ZeptoMail: lagbhag ₹150–210 per 10,000 emails (credits ~6 mahine), account review ~2 working days | ZeptoMail / Brevo / SES apne domain se |
| **Domain** — `oohrena.com` | Clients ko dene wala address; API `api.oohrena.com` | ~₹1,000–1,500 / saal (agar pehle se nahi hai) | wahi |
| **Uptime alert** — UptimeRobot / Better Stack | Site band ho to turant SMS / email | free | free |
| Baad mein: **SMS (DLT)** | Mobile OTP (abhi band) | — | DLT registration + per SMS charge |
| Baad mein: **Redis** | Sirf jab 2+ API servers chalayein | — | Upstash free / chhota plan |

**Mahina total (lagbhag):**
- Pilot: Render Starter 7 + Vercel 20 + Atlas Flex 8–30 + email ~2 = **$37–59**
- Production: Render Standard 25 + Vercel 20 + Atlas M10 57+ + R2 / email ~5 = **$107–135**

Agar data India mein hi rakhna zaroori ho (kisi client ki shart), to API server bhi Mumbai mein chahiye — Render ke paas Mumbai nahi hai; tab AWS Mumbai (Lightsail / App Runner) lena padega. Abhi zaroorat nahi.

## 3. Accounts kaise banane hain (zaroori niyam)

1. Har account **company email** se banao (kisi ek insaan ke personal email se nahi), **2FA on**, aur **kam se kam 2 company admins**. Login kabhi share mat karo. (MVP document §8.7: domain, hosting, repo, database, backups company ke control mein.)
2. Card / billing bhi company ka.
3. `DATA_ENCRYPTION_KEY` banao, Render mein daalo, aur ek copy owner ke paas offline seal karke. **Yeh key gayi to bank numbers aur KYC files kabhi nahi khulenge.** Production aur testing ki key alag.

## 4. Jodne ka order (production)

Har step ka "ho gaya" check likha hai. Check fail ho to aage mat badho. Passwords / keys sirf us service ke dashboard mein daalo — chat, WhatsApp ya GitHub mein kabhi nahi.

| # | Step | Ho gaya kab | Kaun | Time |
|---|---|---|---|---|
| 1 | **Code:** GitHub par `production` branch, `main` ke us commit par jiska CI green hai: `git push origin main:production` | Branch GitHub par dikhe | dev | 2 min |
| 2 | **Atlas:** naya project + cluster (Mumbai), backup on, app ka DB user (neeche "Atlas ka user"), network mein sirf Render ke IPs (testing wali service → Connect → Outbound; region same hai, to IPs bhi same). Connection address mein host ke baad **`/oohrena`** likho | Address `…mongodb.net/oohrena?…` jaisa ho | tech | 30–45 min |
| 3 | **R2:** do private bucket (files, backups), versioning on, sirf in do bucket ki key | Dono bucket "private" | tech | 20 min |
| 4 | **Email:** company Gmail → 2-Step Verification on → App passwords → naya. `SMTP_URL=smtps://NAAM%40gmail.com:APPPASSWORD@smtp.gmail.com:465` (`@` ki jagah `%40`, App Password bina space), `EMAIL_FROM=OOHRENA <NAAM@gmail.com>` | Step 9 mein test mail aaye | owner | 10 min |
| 5 | **Render:** New → Blueprint → yeh repo → Branch `production`, **Blueprint Path `render.production.yaml`** → values bharo (§5). `CORS_ORIGINS` mein website ka address, `www` wala bhi: `https://oohrena.com,https://www.oohrena.com` (domain na ho to Vercel ka address) | Health URL `"status":"ok"` | tech | 30 min |
| 6 | **Vercel (Pro):** Add New → Project → yeh repo → Root Directory `apps/web` → env `NITRO_PRESET=vercel`, `API_PROXY_ORIGIN=https://oohrena-api-prod.onrender.com` (aapka asli Render URL). Settings → Environments → Production → Branch Tracking = `production` | Website khule | tech | 20 min |
| 7 | **Domain:** `oohrena.com` aur `www` → Vercel. Address badla ho to Render mein `CORS_ORIGINS` + `PUBLIC_WEB_URL` theek karke redeploy | Website domain par khule | tech | 30 min + DNS |
| 8 | **Smoke:** `npm run smoke -- --web https://oohrena.com --api https://oohrena-api-prod.onrender.com/api/v1 --production` | "Website reaches the API", "A 6 MB photo gets through the website" aur "API sees the visitor's own address" PASS. (Listing na hone tak "Marketplace search" FAIL dikhega, woh §5 runbook ke baad theek hoga) | tech | 5 min |
| 9 | **Pehla Admin:** Render → service → Shell: `STAFF_PASSWORD='…' node apps/api/dist/scripts/create-staff.js --role admin --email … --name "…" --mobile +91…`. Login karke Admin → System → **Send test email** | Test mail inbox mein aaye | owner + tech | 15 min |
| 10 | **Baaki staff** Admin → Users se: 1 aur Admin, 2 Finance, Verifier, City Manager | Sabne apna password khud banaya | owner | 20 min |
| 10a | **Company details:** Admin → System → Company details → GST certificate wala naam, GSTIN, pata, bank account (account number do baar). **Doosra Admin** Approve kare. Client isi account mein paisa bhejega — cancelled cheque se milao | Card par sab dikhe, "Waiting" na ho | owner + Admin 2 | 10 min |
| 11 | **Files aur backup:** ek test photo upload karke kholo (R2 ke files bucket mein dikhni chahiye). Phir Admin → System → **Back up now** | Photo khule; "Last good backup" par aaj ki date | tech | 10 min |
| 12 | Sab Admin / Finance 2FA enrol → Render mein `REQUIRE_2FA_PRIVILEGED=true` | Login par code maange | owner + staff | 30 min |
| 13 | Uptime alert health URL par; restore drill (`BACKUP_RESTORE_RUNBOOK.md`) — pehle hafte mein | Drill ka result likha | tech | 1–2 ghante |

**Atlas ka user (step 2):** app ko utna hi adhikar do jitna chahiye; audit log app bhi badal ya mita nahi sakti.

1. Atlas CLI install karo ([MongoDB ka page](https://www.mongodb.com/docs/atlas/cli/current/install-atlas-cli/)), phir `atlas auth login` (browser khulega, owner login kare, project chuno).
2. Project folder mein `npm run -s db:role -w @oohrena/api` chalao. Woh ek lambi `atlas customDbRoles create oohrenaApp …` command chhapta hai; usko copy karke chalao.
3. Atlas → Database Access → Add New Database User → naam `oohrena_app`, password Atlas se generate, **Custom Roles → `oohrenaApp`**.

CLI mein dikkat aaye to launch ke din built-in role `readWrite` sirf database `oohrena` par chal jaata hai (app chalegi, bas audit log ka database-level taala nahi hoga); pehle hafte mein `oohrenaApp` par le aao.

Iske baad city aur sites: [`GO_LIVE_RUNBOOK.md`](GO_LIVE_RUNBOOK.md) §4–§6.

**Galat set-up ab chup-chaap nahi chalega.** Yeh galti ho to saaf message ke saath ruk jaata hai:

| Galti | Kahan rukega |
|---|---|
| `MONGODB_URI` mein database ka naam nahi | Render deploy (API start nahi hogi) |
| Testing wala database production mein laga diya (usme test Admin logins hain) | Render deploy |
| `CORS_ORIGINS`, `SMTP_URL` ya `DATA_ENCRYPTION_KEY` khaali | Render deploy |
| Database user ka role adhoora (nayi collection chhoot gayi) | Render deploy; message mein theek karne ka command |
| `API_PROXY_ORIGIN` khaali ya galat likha | Vercel build |
| Production website testing API se judi hai | `npm run smoke` |
| `TRUST_PROXY` galat (sab visitors ek hi IP gine jaate, puri site par 10 login aur 300 request / minute) | `npm run smoke` |
| Website ka `/api` Vercel ke function se jaata (4.5 MB se badi photo 413, har call America ghoom kar) | GitHub CI aur `npm run smoke` |

**Naya version production par bhejna:** `main` par push sirf testing site badalta hai. Testing par dekh lene ke baad `git push origin main:production` — Render aur Vercel dono saath update hote hain. Us version mein nayi collection ho to pehle Atlas ka role badhao: `npm run -s db:role -w @oohrena/api -- --update` jo command chhape, woh chalao (bhool gaye to naya version start nahi hota, purana chalta rehta hai).

Email ke baare mein: ZeptoMail apne naye account ka review ~2 working days batata hai, Amazon SES mein pehla jawab 24 ghante tak. Isliye pehle din Gmail; domain wali email (`no-reply@oohrena.com`, SPF + DKIM) review hote hi — sirf `SMTP_URL` aur `EMAIL_FROM` badalna hai. Render ke **free** plan par email ke ports band hote hain; Starter (paid) chahiye.

## 5. Render env vars (production) — sirf naam, values kabhi chat / GitHub mein nahi

`NODE_ENV=production` · `MONGODB_URI` · `DATA_ENCRYPTION_KEY` · `CORS_ORIGINS` · `PUBLIC_WEB_URL` · `SMTP_URL` · `EMAIL_FROM` · `S3_BUCKET` · `S3_REGION=auto` · `S3_ENDPOINT` · `S3_ACCESS_KEY_ID` · `S3_SECRET_ACCESS_KEY` · `BACKUP_S3_BUCKET` · `TRUST_PROXY=3` (Vercel, Render ka edge, Render ka andar wala proxy; smoke test confirm karta hai) · `BCRYPT_COST=12` · `MALLOC_ARENA_MAX=2` · `REQUIRE_2FA_PRIVILEGED` (pehle `false`, sab enrol hone ke baad `true`). Jinki value secret nahi hai woh `render.production.yaml` khud bharta hai; baaki Render ek baar poochta hai. `SEED_PASSWORD` production mein **kabhi nahi**.

`NODE_ENV=production` tabhi chalega jab `SMTP_URL` aur `BCRYPT_COST ≥ 12` set hon — warna API start hi nahi hogi (jaan-boojh kar).

## 6. Decisions

| # | Kya | Suggest |
|---|---|---|
| D42 | Asli clients ke liye alag production environment, ya testing waale par hi | **Decided 24 Dec 2026: alag production** (upar §4). Testing waala team / Duet ke testing ke liye chalta rahe. |
| — | Pilot mein Atlas Flex ya seedha M10 | Pehle 4–6 hafte Flex + app ka roz ka backup R2 mein; asli paise ka kaam badhte hi M10 |
| — | Render Starter ya Standard | Production mein Standard (PDF / photo ke time 512 MB kam pad sakta hai) |

## Prices kahan se (Dec 2026, third-party summaries — official page se confirm karein)

- Render: [makerkit Render calculator](https://makerkit.dev/pricing-calculator/render), [Render pricing summary](https://render-web.onrender.com/pricing)
- MongoDB Atlas: [mongodb.com/pricing](https://www.mongodb.com/pricing?jmp=adref%3Futm_medium%3Dsp-synd), [devshot Atlas pricing](https://devshot.co/blog/mongodb-atlas-pricing)
- Vercel: [Vercel Pro vs Hobby](https://actualdatabase.com/vercel-pro-vs-hobby-limits/), [blitz Vercel pricing](https://blitz.cloud/guides/vercel-pricing/)
- Cloudflare R2: [flarelog R2 pricing](https://flarelog.dev/cloudflare-r2-pricing), [Upstash R2 pricing](https://upstash.com/kb/cloudflare-r2-pricing-in-2026-storage-operations-and-real-monthly-bills)
- ZeptoMail: [Zoho ZeptoMail](https://zoho.com/zeptomail/enterprise.html), [Reachkit ZeptoMail](https://reachkit.ai/directory/tools/zeptomail)
