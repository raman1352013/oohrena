# OOHRENA — production setup: kya lena hai, kitna kharcha, kaise jodna hai

Banaya: 22 Dec 2026. Steps ki detail: [`GO_LIVE_RUNBOOK.md`](GO_LIVE_RUNBOOK.md) §1–§2 aur [`DEPLOY_VERCEL_RENDER.md`](DEPLOY_VERCEL_RENDER.md). Prices third-party pages se Dec 2026 mein dekhe gaye hain — kharidne se pehle har service ka official pricing page ek baar zaroor dekhein. Dollar ko lagbhag ₹88 maana hai.

## 1. Seedhi baat

- Abhi jo Render + Vercel + Atlas chal raha hai woh **testing environment** hai (D40). Asli clients ke liye ek **alag production** banana suggest hai: naya API service, naya database, naye buckets, apna domain. Testing waala waise hi chalta rahega jahan team aur Claude Duet test karte hain. (Faisla: **D42**, neeche.)
- Pilot ke liye mahina kharcha lagbhag **$35–60 (₹3,000–5,500)**. Poore production (achha database backup ke saath) ke liye lagbhag **$105–135 (₹9,500–12,000)** mahina.
- Code mein kuch nahi badalna; sirf accounts aur settings.

## 2. Kya kya lena hai

| Cheez | Kis kaam ki | Pilot (pehle 1–2 mahine) | Production (asli clients badhne par) |
|---|---|---|---|
| **API server** — Render web service (Singapore region, `render.yaml` pehle se hai) | Backend: login, listings, quotes, proof, finance, PDFs | Starter: $7/mo (512 MB RAM) | **Standard: $25/mo** (2 GB RAM — PDF aur photo upload ke liye zyada theek) |
| **Website** — Vercel | Frontend jo clients / vendors kholte hain | **Pro: $20/mo** (free Hobby plan commercial use ke liye allowed nahi) | Pro: $20/mo (+ usage zyada ho to) |
| **Database** — MongoDB Atlas, region Mumbai | Saara data (vendors, listings, bookings, payments, audit) | Flex: $8–30/mo (cap $30) | **M10: lagbhag $57+/mo** (US rate; Mumbai thoda zyada ho sakta hai) — daily snapshots + point-in-time restore |
| **Files ka bucket** — Cloudflare R2 (private) | KYC documents, site photos, proof photos, payment proof | 10 GB free | $0.015 / GB / mahina (100 GB ≈ $1.5); download free |
| **Backup bucket** — doosra R2 bucket | App ka roz ka encrypted backup (`BACKUP_S3_BUCKET`) | free limit mein | kuch cents |
| **Email** — Zoho ZeptoMail (ya Brevo / Amazon SES) | Password reset, staff invite, notifications | ZeptoMail: lagbhag ₹150–210 per 10,000 emails (credits ~6 mahine); Brevo free 300/din | wahi |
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

| # | Step | Kaun | Time |
|---|---|---|---|
| 1 | Atlas: project + cluster (Mumbai), backup on, DB user sirf app ke role ke saath, network sirf Render ke IPs | tech | 30–45 min |
| 2 | R2: do private buckets (files, backups), versioning on, bucket-scoped keys | tech | 20 min |
| 3 | Email: ZeptoMail account, domain verify (SPF + DKIM DNS records) | tech | 30–60 min (DNS ke saath) |
| 4 | Render: naya web service `oohrena-api-prod` (Blueprint se), env vars bharo (§5), deploy, health URL `"status":"ok"` | tech | 30 min |
| 5 | Vercel: naya project (ya production domain), `API_PROXY_ORIGIN` = naya Render URL, deploy | tech | 20 min |
| 6 | Domain: `oohrena.com` → Vercel; Render mein `CORS_ORIGINS` aur `PUBLIC_WEB_URL` mein naya domain; dono redeploy | tech | 30 min + DNS |
| 7 | Pehla Admin `create-staff` se, baaki staff Admin → Users se (2 Admin, 2 Finance, Verifier, City Manager) | owner + tech | 30 min |
| 8 | Smoke test (runbook §6), photo upload → redeploy → photo phir bhi khule | tech | 20 min |
| 9 | Uptime alert health URL par; restore drill (`BACKUP_RESTORE_RUNBOOK.md`) | tech | 1–2 ghante |
| 10 | Sab Admin / Finance 2FA enrol → `REQUIRE_2FA_PRIVILEGED=true` | owner + staff | 30 min |

Kul milake ek tech person ka **1 din** (DNS verify hone mein kabhi kabhi 1–24 ghante lagte hain).

## 5. Render env vars (production) — sirf naam, values kabhi chat / GitHub mein nahi

`NODE_ENV=production` · `MONGODB_URI` · `DATA_ENCRYPTION_KEY` · `CORS_ORIGINS` · `PUBLIC_WEB_URL` · `SMTP_URL` · `EMAIL_FROM` · `S3_BUCKET` · `S3_REGION=auto` · `S3_ENDPOINT` · `S3_ACCESS_KEY_ID` · `S3_SECRET_ACCESS_KEY` · `BACKUP_S3_BUCKET` · `TRUST_PROXY=2` · `BCRYPT_COST=12` · `REQUIRE_2FA_PRIVILEGED` (pehle `false`, sab enrol hone ke baad `true`). `SEED_PASSWORD` production mein **kabhi nahi**.

`NODE_ENV=production` tabhi chalega jab `SMTP_URL` aur `BCRYPT_COST ≥ 12` set hon — warna API start hi nahi hogi (jaan-boojh kar).

## 6. Decision chahiye

| # | Kya | Suggest |
|---|---|---|
| D42 | Asli clients ke liye alag production environment, ya testing waale par hi | **Alag production** (upar §4). Testing waala team / Duet ke testing ke liye chalta rahe. |
| — | Pilot mein Atlas Flex ya seedha M10 | Pehle 4–6 hafte Flex + app ka roz ka backup R2 mein; asli paise ka kaam badhte hi M10 |
| — | Render Starter ya Standard | Production mein Standard (PDF / photo ke time 512 MB kam pad sakta hai) |

## Prices kahan se (Dec 2026, third-party summaries — official page se confirm karein)

- Render: [makerkit Render calculator](https://makerkit.dev/pricing-calculator/render), [Render pricing summary](https://render-web.onrender.com/pricing)
- MongoDB Atlas: [mongodb.com/pricing](https://www.mongodb.com/pricing?jmp=adref%3Futm_medium%3Dsp-synd), [devshot Atlas pricing](https://devshot.co/blog/mongodb-atlas-pricing)
- Vercel: [Vercel Pro vs Hobby](https://actualdatabase.com/vercel-pro-vs-hobby-limits/), [blitz Vercel pricing](https://blitz.cloud/guides/vercel-pricing/)
- Cloudflare R2: [flarelog R2 pricing](https://flarelog.dev/cloudflare-r2-pricing), [Upstash R2 pricing](https://upstash.com/kb/cloudflare-r2-pricing-in-2026-storage-operations-and-real-monthly-bills)
- ZeptoMail: [Zoho ZeptoMail](https://zoho.com/zeptomail/enterprise.html), [Reachkit ZeptoMail](https://reachkit.ai/directory/tools/zeptomail)
