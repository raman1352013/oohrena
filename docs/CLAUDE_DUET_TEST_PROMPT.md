# Prompt for Claude Duet: run every OOHRENA test and write the evidence report

**Owner ke liye (Hinglish):** neeche `---` ke baad ka poora text Claude Duet ko paste karo. Woh repo mein saare automated tests, end-to-end script, har role ka browser check aur (aapke sign-in ke saath) live testing site par ek campaign chalayega, aur ek report `docs/TEST_RUN_<date>.md` mein likhega. Yeh report P4-1 (test evidence) ka saboot banegi. Live par password Duet khud nahi daalega — jab woh kahe "Please sign in as …", aap sign in karna.

Last checked: 22 Dec 2026, `main` = `be67848`, GitHub CI green; local E2E 99/99 steps, 41/41 checks.

---

You are testing OOHRENA, an outdoor-advertising marketplace (monorepo: `apps/api` Express + MongoDB, `apps/web` React/TanStack, `packages/shared` contracts). Your job is to **run every test we have, click every main flow, and write one evidence report**. You do not fix product code in this run; you record what you see.

## Rules

1. Read `AGENTS.md` and `CLAUDE.md` first. Work on a branch `test/run-<YYYYMMDD>` cut from an up-to-date `main` (`git checkout main && git pull`).
2. Don't change files under `apps/` or `packages/`. The only files you add are the report and screenshots (`docs/test-run-<YYYYMMDD>/`). If a test script itself is out of date (not the product), note it in the report under "Test script problems"; don't patch it.
3. Never commit `.env`, uploads, passwords or tokens. Never print a password in the report or chat.
4. Local test accounts: the seeded accounts below use the password in `SEED_PASSWORD` of `apps/api/.env` (local development only). On the live site, never type a password: stop and ask the owner to sign in as the user you need.
5. The live database is the team's **testing environment** (decision D40). Don't delete or "clean up" anything there. Start every name you type on live with `TEST DUET` so your records are easy to find.
6. Time-box: if a step hangs for more than 5 minutes, record it as "hung", note what you saw, and move on.
7. Finish by committing the report on your branch, merging it into `main` with `git merge --no-ff`, and pushing `main` (owner rule, CLAUDE.md §4.6). Report only; no code changes.

## Seeded test accounts (local `npm run dev:api:memory`)

| Role | Email |
|---|---|
| Founder | founder@test.oohrena.local |
| Director | director@test.oohrena.local |
| Admin | admin@test.oohrena.local |
| City Manager | citymanager@test.oohrena.local |
| Field Executive | field@test.oohrena.local |
| Operations | ops@test.oohrena.local |
| Verifier | verifier@test.oohrena.local |
| Finance (maker) | finance@test.oohrena.local |
| Finance B (checker) | finance2@test.oohrena.local |
| Auditor | auditor@test.oohrena.local |
| Client A | client@test.oohrena.local |
| Client B | client2@test.oohrena.local |
| Vendor A (KYC approved) | vendor@test.oohrena.local |
| Vendor B (KYC pending) | vendor2@test.oohrena.local |
| Growth partner | partner@test.oohrena.local |

## Part A — automated checks (record command, result, counts, duration)

Run from the repo root, in this order:

```sh
npm ci
npm run typecheck
npm run lint -w @oohrena/web          # 0 errors expected; list the warning count
npm run test:web                      # expected: 6 files, 24 tests pass
npm run test:api                      # ~75 files, each starts an in-memory MongoDB
npm run build -w @oohrena/api
npm run build -w @oohrena/web
npm audit --omit=dev
```

Notes:
- On this Windows machine `mongod` (in-memory MongoDB) can hang right after loading `Schannel.dll`, or inside a tool sandbox. If `npm run test:api` shows no progress for 5 minutes, stop it, record "local API tests hung", and use the latest GitHub Actions run on `main` as the evidence instead (workflow "CI", job "Lint, Typecheck, Test, and Build"): record its commit, each step's result and its URL.
- For any failing test: file, test name, the assertion message, and whether it also fails on GitHub CI.

## Part B — API end-to-end script (one full campaign, ~3 minutes)

1. Start the API with the in-memory database: `npm run dev:api:memory` (wait for "listening on :4000" and the demo data to finish loading).
2. In a second terminal, from the repo root:
   ```sh
   node apps/api/scripts/e2e-campaign.mjs apps/api/.env docs/test-run-<YYYYMMDD>/e2e-result.json
   ```
3. Expected (22 Dec): `Flow steps: 99/99 passed · Checks: 41/41 passed · Sections stopped: 0`, 11 sections:
   0 health + logins · 1 vendor lists a site, verifier + Admin approve, media rate approved · 2 official partners · 3 inquiry → quote → booking · 4 invoice + maker-checker payment · 5 creative → printing → QC → dispatch · 6 installation proof + All Clear · 7 independent monitoring · 8 exception → corrective work → closed · 9 final verification → proof report → client acceptance · 10 audit trail, auditor, growth partner.
4. Copy the summary line, every `FAIL` line and the 5 slowest steps (the `ms` column) into the report.

## Part C — browser check per role (local: API on :4000 + `npm run dev:web` on :8080)

Use the data the E2E script and demo loader just made. For every screen: it opens without an error, shows loading / empty / error states sensibly, the record IDs match, and it works at 1366 px and at phone width (375 px). Take one screenshot per role.

| Role | What to check |
|---|---|
| Signed out | Home, marketplace with city filter, a listing's own link (`/marketplace?listing=INV-…`), vendor profile `/v/VND-…`, phone menu |
| Client A | Overview, Inquiries, Quotations (PDF), Bookings, campaign tracker stages, Proof report download, Payments, Support ticket, Reports |
| Client B | Must not see any of Client A's inquiries, quotes, bookings or reports (open Client A's IDs by URL → not found) |
| Vendor A | Inventory (create, photos, permit, Site Ownership + document, GPS, submit, Withdraw to edit, Bulk import CSV dry run), Rates, Requests, My bookings + offline booking (`XBK-`), Work Orders, All Clear, Finances, Wallet, KYC & Profile, Agreement, Team, Support, Training |
| Vendor B | KYC pending: can't list a live site; sees what is missing |
| Admin | Overview (every figure opens its records), Approvals, Inbox → quote builder, Bookings, Campaigns (By stage, Closure checklist), Proofs, All Clear, Monitoring, Issues, Vendors, Listings, Verify listings, Permits, Site Ownership, Agreements, Official Partners, Media Rates, Employees, Users, Cities (readiness review), Location Masters, Training (records + topics), Support, System (health, commit, missing files) |
| Founder / Director | Command centre; Director has no System / settings / verification |
| City Manager | Only their city's records; no Users / System / Location Masters / rates |
| Field Executive | Lands on My day; Site surveys (draft with device GPS + photos → submit); Sales leads (visit with GPS + photo) |
| Verifier | Lands on My day; Verify listings; can't decide a survey or KYC they uploaded themselves |
| Operations | Media rate pricing (can't approve it), service work orders, QC |
| Finance / Finance B | Invoice, record payment with proof (maker), the maker can't verify, Finance B verifies; Refunds; Bank accounts (masked, View is logged); payout blocked without verified bank + client money |
| Auditor | Read-only; Audit log in Reports; no create / approve buttons |
| Growth partner | Referrals only; any admin URL → refused |

## Part D — live testing site (needs the owner to sign in)

- Web: `https://oohrena-kappa.vercel.app` (not `oohrena.vercel.app`, which is an old separate site).
- API health: `https://oohrena-api.onrender.com/api/v1/system/health` → record `status`, `db` and `commit`; the commit should match `main` on GitHub. If it doesn't, write "live is behind main" and test anyway.
- Follow `docs/LIVE_E2E_TEST_PROMPT.md` steps 1–16 (one campaign end to end), asking the owner to sign in for each user. Start names with `TEST DUET` (instead of that file's `TEST LIVE`).
- Also on live: Admin → System → storage setting and "Missing files" count; upload a photo, and note whether it opens again later.

## Part E — rules that must refuse (record the status / message shown)

- Submit a listing without permit, site owner or GPS → refused with the list of what is missing.
- Approve a listing whose ownership declaration isn't verified → refused.
- Quote a listing without an approved media rate in use → refused; the same person who priced a rate can't approve it.
- Booking from an expired quote → refused.
- Finance maker verifies their own payment → refused.
- Payout to a vendor without a verified bank or without verified client money → refused.
- Installation proof with fewer than 2 before / 3 after photos, or a reused photo → refused or flagged.
- Anyone deciding on their own record (listing, ownership, survey, KYC they uploaded, proof, All Clear) → refused.
- Reject / cancel / override without a reason → refused.
- Another client's or vendor's record by ID → "not found" (404), never shown.
- A city-limited person opening another city's record → refused.
- Five wrong passwords → account locked for a while.

## Report: `docs/TEST_RUN_<YYYYMMDD>.md`

1. **Summary** (top, 5 lines): commit tested, date, overall pass / fail, number of failures, anything that blocks a pilot launch.
2. **Part A** table: command · result · counts · minutes.
3. **Part B**: summary line, failures, 5 slowest steps.
4. **Part C**: one table per role — screen · pass / fail · record ID · note; screenshots in `docs/test-run-<YYYYMMDD>/`.
5. **Part D**: health result, steps 1–16 with IDs and seconds, storage check.
6. **Part E**: each rule · what happened · pass / fail.
7. **Failures**: numbered; for each: where, steps to reproduce, expected, actual, screenshot, and your guess of severity (blocks launch / should fix / cosmetic).
8. **Test script problems** (if any).
9. **Map to acceptance**: for each MVP acceptance item 1–16 (see `docs/REMAINING_WORK.md` P4 and `docs/MVP_COMPLETION_AUDIT.md`), which part of this run proves it, or "not covered".

End your chat reply with the report path, the summary, and the three most serious failures.
