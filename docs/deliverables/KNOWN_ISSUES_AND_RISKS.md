# OOHRENA MVP — known issues and risk register

Mandate Part 16 deliverable **#27**. State on 22 Dec 2026. Each risk has an owner and a next step; management reviews this list before Go.

**Likelihood / impact:** H high · M medium · L low.

## 1. Known issues (in the product today)

| # | Issue | Effect | Workaround / next step | Owner |
|---|---|---|---|---|
| K1 | Mobile OTP / SMS not integrated (needs a DLT-registered sender) | Mobile codes answer `503 SMS_NOT_CONFIGURED`; sign-in works by email + password | Integrate after DLT registration (change request) | Owner |
| K2 | Load / performance measured for the pilot only (P4-5, 26 Dec 2026: 25 people at once, p95 51 ms, 0 errors, on a laptop); the pass marks (D36) are still a suggestion | Unknown behaviour above the pilot load | Confirm D36; run `apps/api/scripts/load-test.mjs` again before growing beyond the pilot | Owner → development |
| K3 | Activation (Registered / Verified / Active) is shown but blocks nothing | A vendor without an agreement can still be booked | Decide when activation should block (owner) | Owner |
| K4 | Per-area access, ordinary Admin role, on-screen permission editing not built (D33–D35) | 5 UAT cases only partly met | Owner decisions | Owner |
| K5 | Features waiting on decisions: advance before booking (D15), cancelling a Live campaign (D48), the CA's % for the cancellation stages, finance switch (D17), photo age (C-10), emergency access (OD-11), security incidents view (Mandate text) | Not available | Build after each answer (½–2 days each) | Owner → development |
| K6 | Some early listing photos were lost on Render's wiped disk (before GridFS / S3) | Broken images on old test listings | Admin → System → Missing files; vendors re-upload | Operations |
| K7 | Web CSP keeps `'unsafe-inline'` for scripts (server-rendered hydration) | Weaker XSS defence-in-depth (React escaping still applies) | Per-request nonces later | Development |
| K8 | Rate limits are per server in memory | Limits multiply with 2+ API servers | Set `REDIS_URL` before scaling out | Development |
| K9 | Local API tests hang on some Windows machines (in-memory mongod) | Slower local testing | `TEST_MONGODB_URI` with an own replica set; GitHub CI | Development |

## 2. Risks

| # | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | **Loss of `DATA_ENCRYPTION_KEY`** — KYC, bank and payment files become unreadable | L | H | Key in the host's secret store + sealed offline copy with the owner; never rotated without a migration | Owner |
| R2 | **Data loss** (cluster failure, bad release, human error) | L | H | Atlas backups + app's daily encrypted backup to another provider; tested restore; restore drill on staging (pending) | Hosting |
| R3 | **Testing and real data mixed** — real clients served on the testing environment | M | H | Separate production (D42) before real clients | Owner |
| R4 | **Privileged account taken over** | M | H | 2FA on every Admin / Finance account then `REQUIRE_2FA_PRIVILEGED=true`; named accounts only; lockout; audit log | Owner + hosting |
| R5 | **Single person knows the system** | M | H | This handover set, generated reference docs, CI, runbooks; two company admins on every hosting account | Owner |
| R6 | **Hosting accounts in a personal name** | M | M | Move every account to company email with 2FA (ownership register) | Owner |
| R7 | **Free / small plans run out** (Atlas M0 storage, Render 512 MB, Vercel Hobby commercial ban) | M | M | Production plan in `PRODUCTION_SETUP.md` (M10, Standard, Vercel Pro, R2) | Owner |
| R8 | **Email not delivered** (no SMTP / poor domain reputation) | M | M | SMTP provider with SPF + DKIM verified; test reset mail in the smoke test | Hosting |
| R9 | **Owner decisions late** (D41, D42, D15…) | H | M | Decisions table with suggested answers; build what doesn't depend on them | Owner |
| R10 | **Unverified claims on old site** (`oohrena.vercel.app`, "Zero Lead Leakage") — trust / legal | M | M | Retire or redirect the old project; MVP trust rules | Owner |
| R11 | **Field evidence quality** (wrong GPS, reused photos) | M | M | Device GPS within 20 m or field check; duplicate-image flags; independent monitoring; verifier can't be the uploader | Operations |
| R12 | **Legal texts not final** (agreement, privacy, terms, consent wording) | M | M | Legal review before real use; versions are recorded when accepted | Owner |
| R13 | **Dependency vulnerability** | L | M | `npm audit --omit=dev` on every push; update promptly | Development |
| R14 | **Scope creep** delaying acceptance | M | M | Scope freeze register; change requests in writing | Management |

## 3. Review

Re-check this register at every release and before Go; close an item only with evidence (commit, test, document or decision with date).
