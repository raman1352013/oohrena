# Backup and restore

Code: `apps/api/src/services/backup.ts`, script `apps/api/scripts/backup-restore.ts`, test `apps/api/test/backup-restore.test.ts`.

## What a backup is

- One encrypted file (`oohrena-YYYY-MM-DD-hh-mm-ss.oohbkp`) with every collection, its indexes and the uploaded files that live in the database.
- AES-256-GCM, key made from the server's `DATA_ENCRYPTION_KEY`. **Without that key the file can't be opened.** Keep the key in the company safe, apart from the backups.
- Every collection has its own count and checksum. The file is read back and checked before it counts as a backup.
- All collections come from the same moment (snapshot read) on a replica set such as Atlas.
- Left out on purpose: sessions, sign-in challenges and job locks. After a restore everybody signs in again.
- Files kept in an S3 / R2 bucket (`FILE_STORAGE=s3`) are not in this file. Turn on versioning for that bucket.

## Set it up once (hosting)

| Step | Who |
|---|---|
| Make a private bucket for backups, in another account or provider than the database | Owner / hosting |
| On Render set `BACKUP_S3_BUCKET` (uses the `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` already there) | Owner / hosting |
| Bucket lifecycle: keep 35 days, then delete | Owner / hosting |
| Admin → System → Backups → **Back up now**, check the green row | Admin |

Until the bucket is set, the daily job records "No backup storage" and Admin → System shows it. **Download** still works: it gives the encrypted file to keep somewhere safe.

## Every day

Job `db_backup` runs once a day. Admin → System → Backups shows the last good backup and the last restore test. Older than a day turns red.

## Restore test (do it on staging before go-live, then every month)

Never into the live database: the script refuses the address in `MONGODB_URI`, and refuses a target that already has data unless `--replace` is given.

1. Make an empty database, e.g. `oohrena_restore` on a staging cluster.
2. Use the **same** `DATA_ENCRYPTION_KEY` as the backup.
3. In `apps/api`:

   ```sh
   # check a file without writing anything
   npm run backup -- verify --file oohrena-2026-12-20-01-00-00.oohbkp

   # restore it into the empty database and compare every collection and index
   RESTORE_TARGET_URI="mongodb+srv://…/oohrena_restore" npm run backup -- restore --file oohrena-2026-12-20-01-00-00.oohbkp

   # or both in one go: fresh backup → restore → compare
   RESTORE_TARGET_URI="mongodb+srv://…/oohrena_restore" npm run backup -- drill
   ```

4. Point a staging API at the restored database and check: sign in, one booking, its proof photos, its reconciliation, one KYC document, the audit log.
5. Write the result below and in Admin → System (the script records the restore event itself).

| Date | Backup used | Restored into | Records | Result | Checked by |
|---|---|---|---|---|---|
| 20 Dec 2026 | Made by the automated test | Separate test database server | All collections and indexes equal; sign-in and a KYC file opened | Passed (`backup-restore.test.ts`) | Automated test |
| | Real staging backup | | | **Still to do** | |

## If live data is lost or damaged

1. Stop traffic (suspend the API service on Render).
2. Choose the last good backup. Atlas point-in-time restore is faster if only minutes are lost.
3. Restore into a **new** database, run the checks of step 4 above.
4. Change `MONGODB_URI` to the new database, start the API, keep the old database untouched for the investigation.
5. Tell users what was lost (time of the backup → time of the problem) and write it in the audit report.

Targets proposed to the owner (decision D26): lose at most 24 hours of data, be back within 4 hours.
