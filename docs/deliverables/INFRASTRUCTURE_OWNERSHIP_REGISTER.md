# OOHRENA MVP — infrastructure and credential ownership register

Mandate Part 16 deliverable **#26**. MVP rule (§8.7): **the company owns and controls** the domain, hosting, repository, database, files and backups. This register lists every account the system depends on and who controls it. **It never contains a password, key or token** — only where each secret lives and who can reach it.

Fill the blank columns with the owner (company role, not a personal email), then review every quarter and when someone leaves.

## 1. Accounts

| # | Service | Used for | Environment(s) | Account owner (company) | Admins (min. 2) | 2FA on | Billing | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | GitHub — repository `oohrena` | Source code, CI | all | | | | | Branch protection on `main` recommended |
| 2 | Render | API servers | testing (`oohrena-api`), production (to create) | | | | | Service env vars hold the API secrets |
| 3 | Vercel | Web app | testing (`oohrena-kappa`), production | | | | | Old project `oohrena` (oohrena.vercel.app) to retire |
| 4 | MongoDB Atlas | Database + snapshots | testing, production | | | | | App user has only the `oohrenaApp` role; admin user kept by the owner |
| 5 | Cloudflare R2 / AWS S3 | Files bucket, backup bucket | production | | | | | Bucket-scoped keys only |
| 6 | Email provider (ZeptoMail / Brevo / SES) | Reset, invites, notifications | production | | | | | SPF + DKIM on the domain |
| 7 | Domain registrar + DNS (`oohrena.com`) | Web and API addresses | production | | | | | Renewal date: |
| 8 | Uptime monitoring | Alerts | production | | | | | |
| 9 | SMS provider (later, DLT) | Mobile codes | — | | | | | Not integrated yet |

## 2. Secrets — where they live

| Secret | Where it is kept | Who can read it | Rotation |
|---|---|---|---|
| `DATA_ENCRYPTION_KEY` (32 bytes) | Render env (per environment) + **sealed offline copy with the owner** | Render admins | **Never** without a re-encryption plan — losing it makes KYC / bank / payment files unreadable |
| `MONGODB_URI` (app user) | Render env | Render admins | When a person with access leaves |
| `SMTP_URL` | Render env | Render admins | Yearly / on leave |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Render env | Render admins | Yearly / on leave |
| `BACKUP_S3_BUCKET` credentials | Render env | Render admins | Yearly / on leave |
| Atlas admin user | Owner's password manager | Owner | On leave |
| First Admin account password | The person themself | — | Their own; 2FA required |
| `SEED_PASSWORD` | Local development only — **never on testing or production** | Developers | — |

## 3. Rules

1. Company email and company card on every account; never a personal login.
2. At least two named company admins per account; 2FA on all of them.
3. Secrets only in the host's secret store or the owner's password manager — never in chat, email, tickets, documents or GitHub.
4. When someone leaves: remove their access everywhere the same day and rotate the secrets they could read (except the encryption key).
5. Keep this register in the repository; record each change with date and the person who made it.

| Date | Change | By |
|---|---|---|
| | | |
