# CLAUDE.md — how Claude works on OOHRENA

Read [`AGENTS.md`](AGENTS.md) first and completely. It holds every product, security and code rule; this file does not repeat them. It adds the working rules Claude follows in every session, as agreed with the owner.

## 1. Before starting
- Start from `docs/HANDOFF_REMAINING_TASKS.md` (status + next task), then the documents AGENTS.md lists.
- Check `git status` and that `main` matches `origin/main` before cutting a branch.
- Audit what already exists before building (Master MVP Blueprint "audit first"): search the code; never build a second version of something that exists.

## 2. Decisions belong to the owner
- When two documents disagree, or a rule needs a number/text the documents don't give, **don't pick one**. Write it in the "Decisions needed" table of `docs/VENDOR_BLUEPRINT_BUILD_PLAN.md` (D-number, both sides, a suggested answer), ask the owner, and build only what doesn't depend on it.
- When the owner answers, write the answer and the date into that row before coding it.
- Decided so far: offline bookings (`XBK-`) allowed on any own listing (14 Dec 2026); **D8 — keep `INV-` as the one Asset ID, no `OHR-` code; add only Correction Requested and Expired statuses; photo kinds day / night / near / far** (15 Dec 2026); **D13 — start re-verification for listings approved before V1.17 only after the live data clean-up** (16 Dec 2026); Founder package of 13 Dec 2026 (`docs/PHASE1_GAP_STATUS.md`): **D-07 — All Clear due 10 calendar days after installation**. **D18 — All Clear checklist starts un-ticked** (18 Dec 2026). **D40 — the live database is the testing environment** (22 Dec 2026). **D43 — site GPS optional; an Admin approves without it with a GPS note** (22 Dec 2026).

## 3. Never re-shape VBCC
- Vendor, Inventory, KYC, availability and vendor work orders are the foundation (AGENTS rule 14).
- New data about a listing goes in its **own collection keyed by `inventoryId`** (pattern: `AssetPermit`, `AssetOwnership`, `SiteGps`). Only add statuses and fields; never rename or remove one.
- The vendor workspace must work for a vendor who gets no OOHRENA bookings (own bookings, proof, payments).

## 4. One task = one branch
1. `git checkout -b feat/<task>` from an up-to-date `main`.
2. Build in AGENTS §5 order: shared contract → model → service → route → API tests (including 400 / 403 / 404 / 409 cases) → web hooks + screen.
3. Old tests and fixtures are updated when a new rule changes the flow (e.g. `declareSite` in `test/fixtures.ts`).
4. Verify: `npm test`, `npm run typecheck`, `npm run build -w @oohrena/web`, then click the flow in the browser pane with `npm run dev:api:memory` + `npm run dev:web` and the seeded accounts.
5. Update `README.md` status table, `docs/REMAINING_WORK.md`, the build plan checkbox and the top of `docs/HANDOFF_REMAINING_TASKS.md`.
6. Commit with a clear message, `git merge --no-ff` into `main`, then **`git push origin main` without asking** (owner, 15 Dec 2026: testing runs from GitHub and the deploys).

## 5. Never
- Never commit `.env`, uploads, credentials, or the blueprint PDFs in `docs/` (kept out of git on purpose).
- Never merge the AI Studio branch `aistudio/dec10-production-verification`; port useful pieces one branch each onto the existing models.
- Never mark a task done with failing tests, a typecheck error, or a screen that wasn't opened.
- Never say something is live until Render / Vercel have deployed that commit.
- Never build Phase 2 items (AGENTS rule 13).

## 6. Talking to the owner
- Reply in simple Hinglish, short. Say what is built, what is verified, what is not, and what needs the owner's decision.
- Time estimates are ranges and say what they depend on (owner decisions, real-site work).
