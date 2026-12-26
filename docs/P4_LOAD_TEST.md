# P4-5 Performance and Load Test Report (Mandate deliverable #18)

Run: 26 Dec 2026, 18:23 IST · API commit `a0c8ff4` · script `apps/api/scripts/load-test.mjs` (first run: 24 Dec 2026, `558aa64`, p95 44 ms, also all marks passed)

## What was measured

| Mandate case | How |
|---|---|
| UAT-LP-01 Concurrent users | 25 virtual people at once for 60 s, each opening a page every 0.5–2 s (think time): 50 % visitors (marketplace list with and without a city, listing details, availability, city list), 20 % clients (inquiries, quotes, bookings), 15 % vendors (inventory, work orders), 15 % staff (Admin inbox, bookings, funnel report) |
| UAT-LP-02 Document upload load | 10 vendors at once each create a draft listing and upload 3 photos in one request (PNG, 800 × 500; the same type, size, duplicate and photo-similarity checks as live) |
| UAT-LP-03 Search and report performance | Marketplace search and the funnel report are part of the mix above; p95 per page in the table |
| UAT-LP-04 Background jobs and rate limits | Not re-measured here: jobs run when due and not twice (`backup-restore.test.ts`), sign-in is limited per IP (`foundation.test.ts`). The run used raised limits (one IP for every virtual person) |

**Pass marks:** D36 (OD-12) is not decided yet; the owner's suggested pilot numbers are used — 25 people at once, 95 % of list pages under 2 s, no failed uploads, no server errors. Change them in the script (`P95_LIMIT_MS`, `--users`) once D36 is decided and run again.

## Where it ran

The owner's Windows laptop: one API process (`npm run dev:api:memory`, launch config `api-memory-e2e` with raised rate limits) on an in-memory MongoDB with the demo data, the load script on the same machine. So this measures the application code (queries, indexes, encryption, photo checks), not Render / Atlas: network time to Render and Atlas, the Render instance size and a cold start (~30–60 s after idle on small plans) come on top. A staging run on the production plan gives the hosting number.

## Results

| Pass mark (D36 suggested) | Result | Pass |
|---|---|---|
| 25 people at once | 25 virtual users for 62 s | Yes |
| 95 % of list pages under 2 s | p95 51 ms over 2996 list requests | Yes |
| No failed uploads | 10 of 10 vendors uploaded 3 photos | Yes |
| No server errors | 0 server errors / timeouts | Yes |

| Page / action | Requests | Errors | p50 ms | p95 ms | p99 ms | Max ms |
|---|---:|---:|---:|---:|---:|---:|
| sign-in | 3 | 0 | 670 | 713 | 713 | 713 |
| Marketplace list | 578 | 0 | 12 | 35 | 72 | 98 |
| Listing detail | 578 | 0 | 10 | 34 | 70 | 102 |
| Listing availability | 267 | 0 | 10 | 30 | 53 | 94 |
| Vendor inventory | 173 | 0 | 28 | 81 | 212 | 219 |
| Vendor work orders | 173 | 0 | 17 | 52 | 110 | 133 |
| Client inquiries | 219 | 0 | 38 | 105 | 180 | 201 |
| Client quotes | 219 | 0 | 12 | 48 | 90 | 108 |
| Client bookings | 219 | 0 | 16 | 53 | 136 | 171 |
| City list | 172 | 0 | 19 | 42 | 80 | 98 |
| Admin inbox | 172 | 0 | 22 | 48 | 96 | 118 |
| Admin bookings | 172 | 0 | 13 | 43 | 81 | 96 |
| Funnel report | 54 | 0 | 16 | 46 | 84 | 84 |
| Create draft listing | 10 | 0 | 1409 | 2970 | 2970 | 2970 |
| Upload 3 photos | 10 | 0 | 1735 | 3262 | 3262 | 3262 |

3,019 requests in 62 s (about 49 per second) while browsing; no errors.

## Reading the result

- **Pass on all four suggested marks.** Every list page answered in well under the 2 s mark (slowest p95: client inquiries 105 ms), so on this data the code leaves a wide margin for network and hosting time.
- **Creating a listing and uploading photos are the heavy actions:** with 10 vendors at the same moment a draft took 1.4 s (p50) to 3.0 s (worst), and 3 photos 1.7 s to 3.3 s — duplicate and photo-similarity checks run on every save. All 10 succeeded. Vendors do this a few times a day, not 10 at the same second; watch it if a CSV import or a survey team adds many sites at once.
- Sign-in takes about 0.7 s on purpose (password hashing); it is not a list page.
- Not measured here: Render cold start, Atlas latency, more data than the demo set (list pages are paged; inquiries and bookings are capped at 200 rows per screen). Re-run on staging before scale-up and after D36 sets the official numbers.

## Run it again

```powershell
npm run dev:api:memory            # or the staging API; RATE_LIMIT_PER_MINUTE / AUTH_RATE_LIMIT_PER_MINUTE raised (launch config "api-memory-e2e")
$env:SEED_PASSWORD = "<seeded accounts' password>"; node apps/api/scripts/load-test.mjs --users 25 --seconds 60 --uploaders 10 --md docs/P4_LOAD_TEST_RESULT.md
```

Never against the live site without the owner's OK: it creates `TEST LOAD` draft listings with photos, and from one computer it trips the per-IP rate limits, so the numbers would measure the limiter instead of the server. For a hosting-size result run it against a staging copy on the same Render / Atlas plan as production.
