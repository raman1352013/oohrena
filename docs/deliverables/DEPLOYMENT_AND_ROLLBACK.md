# OOHRENA MVP — deployment and rollback plan

Mandate Part 16 deliverable **#19** (with #20 backup and recovery in [`../BACKUP_RESTORE_RUNBOOK.md`](../BACKUP_RESTORE_RUNBOOK.md)). Set-up of new servers: [`../PRODUCTION_SETUP.md`](../PRODUCTION_SETUP.md); launch steps: [`../GO_LIVE_RUNBOOK.md`](../GO_LIVE_RUNBOOK.md); host details: [`../DEPLOY_VERCEL_RENDER.md`](../DEPLOY_VERCEL_RENDER.md).

## 1. How a change reaches the servers

1. One task = one branch (`feat/…`, `fix/…`, `chore/…`) from an up-to-date `main`.
2. Before pushing: `npm run check` (typecheck + web lint + web tests). Push the branch → GitHub CI runs both jobs (all tests + builds; end-to-end campaign and the launch rehearsal on an empty production system). Never merge a red CI.
3. `git merge --no-ff` into `main` → `git push origin main`.
4. **Render** builds and deploys the API from `main` automatically (`render.yaml`: `npm ci --include=dev && npm run build -w @oohrena/api`, start `node apps/api/dist/server.js`, health check `/api/v1/system/health`). Render switches traffic only after the health check passes; a failed build keeps the previous version running.
5. **Vercel** builds and deploys the web app from `main` automatically; `/api/*` is proxied to the API (`API_PROXY_ORIGIN`).
6. **Production** (once set up, D42) follows the branch `production`: after the testing site is checked, `git push origin main:production` updates its Render service (`render.production.yaml`) and its Vercel project together.
7. **Check:** health shows the new `commit`; Admin → System shows API and web commits; smoke test ([`GO_LIVE_RUNBOOK.md`](../GO_LIVE_RUNBOOK.md) §6) on production.

Database: indexes are created by the app on start (`syncIndexes`). There are **no destructive migrations**; when a release must change existing data it ships a reviewed script, an on-demand Atlas snapshot is taken first, and a reverse script is kept.

## 2. Release checklist

- [ ] CI green on the commit (both jobs)
- [ ] `README.md`, `docs/REMAINING_WORK.md`, `docs/HANDOFF_REMAINING_TASKS.md` updated
- [ ] New environment variables added on Render / Vercel **before** the deploy (names in `PRODUCTION_SETUP.md` §5)
- [ ] Data script (if any): snapshot taken, reverse script ready
- [ ] New collection in this release? Before production: run the command that `npm run -s db:role -w @oohrena/api -- --update` prints (Atlas). Forgotten, the new version refuses to start and the old one keeps running
- [ ] After deploy: health commit, smoke test, Admin → System → no new errors, Missing files unchanged
- [ ] Note the release in the handoff with date and commit

## 3. Rollback

| What broke | Do this | Time |
|---|---|---|
| API release (errors, health failing) | Render → service → Deploys → previous successful deploy → **Rollback**. Or `git revert` the merge on `main` and push. | 2–5 min |
| Web release | Vercel → project → Deployments → previous → **Promote to production** (instant). | 1 min |
| Both disagree (old web, new API) | Roll back both to the pair recorded in the handoff; the API stays compatible with the previous web version (fields are only added, never removed — CLAUDE.md §3). | 5 min |
| Wrong environment variable | Fix the value on Render / Vercel → redeploy. Never rotate `DATA_ENCRYPTION_KEY` (encrypted files would become unreadable). | 5 min |
| Data damaged by a release | Stop traffic (Render → suspend), restore the latest good Atlas snapshot or app backup into a **new** cluster, verify, switch `MONGODB_URI`, resume. Follow `BACKUP_RESTORE_RUNBOOK.md`. | 30–90 min |
| Bad record by a person | Never edit the database by hand. Use the screen's own action (suspend, reject, reverse with a reason) so it is audited. | — |

## 4. Who may deploy

Merging to `main` deploys. Only named company developers have push rights to `main`; Render, Vercel and Atlas access is listed in the [infrastructure ownership register](INFRASTRUCTURE_OWNERSHIP_REGISTER.md). Every deploy writes a `deploy` event (Admin → System).
