# Data Backup

## Milestone state

Company → Data Backup is a **PARTIAL engineering milestone**. The operator-facing Backup path is implemented, and since B12 (WP-C3, Lite finish plan) an administrator can restore a downloaded archive through the same screen. This page does not establish desktop acceptance, disaster-recovery certification, or a production-sized restore capability.

## Desktop authority

The desktop menu dispatches `UT_BKP` from `MDI_FORM.cs:7471-7480`. The visible form has the `Backup Data` header, a path field, Select, a progress bar, and Backup (`UT_BKP.cs:630-918`). Restore is hidden at line 859. `Dattach` is hidden in the ordinary operator path and is only exposed for a configured SQL Server data path (`:899-901`, `:1099-1102`). Select opens the folder browser (`:925-936`). Load reads `USER_SET` rights (`:942-965`), while Cancel and Exit are handled at `:1099-1135`.

Backup requires `FRM_PRINT`, refuses a blank path with `Please Select Path and Try`, writes `Next<YY>[_<type>]_ddMMyy_HH.BAK`, replaces an existing same-hour file, backs up the company database and `NextMain`, then reports `Backup Process Complete.` (`UT_BKP.cs:1198-1251`). The timer only animates progress (`:1275-1285`). The operator narrative and screenshots are summarized in `project-memory/video-research/_kb/KB_master.md:225-253`.

The hidden Restore button (`:859`) has a handler (`BtnRestore_Click`, `:1253-1273`): it answers `You Have No Print Rights.....` without `FRM_PRINT` (`:1258-1261`) and `Please Select Path and Try` without a chosen file (`:1264-1267`), then runs `RESTORE DATABASE <company database> FROM disk='<file>'` (`:1271`) with no further question. It restores the company database only, never `NextMain`; the open dialog filters `*.Bak` (`:860`).

## Web milestone behavior

The `/backup` page shows `Backup Data`, followed by a prominent recovery limitation: the integrity-checked company file does not replace the production disaster-recovery backup, holds no passwords or integration keys, and can be brought back by an administrator with Restore Data below. The desktop control order remains a read-only Backup Path field, Select, an accessible indeterminate progress indicator, Backup, and Cancel. Below it an administrator sees the Restore Data panel (see [Restore](#restore-b12)); nobody sees Dattach.

Select records only an in-memory acknowledgment that the browser Save dialog will choose the destination. The browser never sends or stores a path. Cancel and navigation clear that acknowledgment. Backup before Select performs no request and shows the exact message `Please Select Path and Try`. During a selected backup the page prevents duplicate dispatch, keeps progress visible through generation and browser handoff, uses the server filename, and shows `Backup Process Complete.` only when the whole file has arrived and the server has recorded a new backup (`GET /backup/last`, asked before and after, and again for a minute while it gets no answer). It shows how many megabytes have arrived, and calls the download broken when nothing has arrived for 2 minutes. A failed request shows its error. A download that breaks or is cut off says `The backup did not finish: …`, saves no file and never shows success. After a success the page shows the file's checksum, which Data Refresh asks for: it cannot be read from a packed file.

The authenticated `GET /backup` route is gated by the Print right of the caption Data Backup (`UT_BKP.cs:942-965`, `:1203-1207`; G225): without it the answer is `You Have No Print Rights.....` and nothing is generated or recorded. `GET /backup/last` (checksum, time and operator of the newest recorded backup) has the same gate. Their policy, and that of the restore routes, is declared in `web/apps/api/src/modules/rbac/routePolicyBackup.ts`. No company is too large to be backed up (B275). One backup of a company runs at a time, and three on a server; another is told so (`409 backup-running`).

## v3 archive content and scope (B275)

The download is a file of lines, each one a JSON object, packed with gzip. Neither writing nor reading it needs more memory than a batch of rows (500 rows or 4 MiB, or one larger row):

1. The first line is the header: kind, `version: 3`, time, tenant, company, the manifest with its schema fingerprint, and the tenant configuration.
2. One line per row, `{"table":…,"row":…}`, tables in the manifest's order, rows in primary-key order, values encoded without loss as in version 2.
3. The last line, `{"end":true,…}`, holds the totals, each table's row count and SHA-256 (over its rows' JSON in the order of the file), and the file's SHA-256 (over every line before it and the totals and table entries). A file without it was cut off and is refused.

The rows are read in one read-only `REPEATABLE READ` transaction and written straight to the answer; when the browser takes nothing, the reading waits, and after 5 minutes without movement the download is ended. The run is recorded when the last row has been taken and before the last line is sent, so a broken download records nothing and has no last line. When the server fails half-way it ends the answer there instead of breaking it off, because the web server does not pass a broken answer on and the browser would wait for ever; the page sees that nothing was recorded. Only a line that breaks while that last line is on its way leaves a recorded run without a file.

Version 2 files (one JSON document, made before B275) can still be restored. The table checksums of the two versions differ for the same rows, because version 2 sorts the rows first, which needs them all in memory. Code: `backupArchiveFormat.ts` (writing and reading the lines), `backupSource.ts` (which version a file is, and its rows), `backupDownload.ts` (the answer), `backupSql.ts` (the batches), in `web/apps/api/src/modules/ops/`.

The current live schema classifies 175 tables:

- **160 company-scoped tables included.** A table is included only when it has both `tenant_id` and `CO_CODE`. Every row read is filtered by the authenticated tenant and selected company. No location or fiscal-year filter is added, so every location and year belonging to that selected company is included.
- **14 tenant-shared tables excluded:** `APP_USER_DATA`, `BOOK_IDTL`, `HDD_MAST`, `AuthSession`, `MENU_DATA`, `MessageAttemptLog`, `STATE_MAST`, `TILE_DATA`, `USER_MAST`, `WEIGHT_MAST`, `COUNTRY_MAST`, `CompanyBackupRun`, `DataRepairRun`, and `audit_log`.
- **One system table excluded:** `_prisma_migrations`.

## Tenant configuration and secrets (N237, G249, D37)

The 14 tenant-shared tables stay out of `tables`. The NextMain equivalent travels in a separate versioned section, `tenantConfig` (`kind: datacare.tenant-config`, `version: 1`), whose descriptor (allowlist, excluded tables, excluded secrets) is repeated in `manifest.tenantConfig` and covered by the document checksum. It holds this tenant's rows of nine allowlisted tables, read column by column from `web/apps/api/src/modules/ops/backupTenantConfigPolicy.ts`: `MENU_DATA`, `TILE_DATA`, `USER_MAST`, `APP_USER_DATA`, `BOOK_IDTL`, `WEIGHT_MAST`, `HDD_MAST`, `STATE_MAST`, `COUNTRY_MAST`. A table or column that is not listed is never read (allowlist, not denylist); every other tenant-shared table is named in `excludedTables` with its reason. Bump the version whenever the policy changes.

Excluded secrets, listed by name in the archive and written as `null`: `LOGIN_MAST.LOGIN_PWD` (user password hashes), `BOOK_IDTL.SVR_PWD`, `CO_MAST.URL_PWD`, `CO_MAST.MAIL_API`, `DG_GOLD_MAST.API_KEY`, `E_MAST.ASP_PWD`, `E_MAST.E_LOGIN_PWD`. Sessions and refresh-token hashes (`auth_session`) and idempotency receipts (`api_command_receipt`) are never read. After a recovery an administrator re-enters the integration credentials and users reset their passwords. D37 was amended on 2026-11-22 to exclude the hashes: a downloadable archive that holds password hashes enables offline cracking, and disaster recovery uses `pg_dump`. The same amendment disabled restore from the archive; the Lite finish plan (B12, 30 November 2026) supersedes that part, and a restore never needs the hashes (see [Restore](#restore-b12)).

A secret-name pattern (`SECRET_COLUMN_PATTERN`) guards the policy: tests fail when an exported column of the live schema matches it and is not an excluded secret, when any matching column of an archive carries a value, or when a configuration column added after the review is exported. The integrity check refuses an archive whose excluded secret carries a value, whose config row has an unlisted column or another tenant, or whose section differs from its manifest. The browser case `data-backup.config.nextmain-allowlist` downloads the real archive through the screen and passes.

Database tests separately verify that selected-company rows from multiple locations and years are present, same-tenant other-company and other-tenant sentinels are absent, and repeated snapshots have stable normalized schema and table checksums. The existing 100,001-row database case remains the large-row ceiling evidence and is not duplicated. Physical-save confirmation, the full-Lite fixture, scratch import, and exact rights cases remain blocked rather than being represented as executable successes.

## Filename and same-hour adaptation

The response suggests `HemaCloud<YY>[_<type>]_ddMMyy_HH.json.gz`. `YY` comes from the authenticated session fiscal year. The optional sanitized type comes from persisted `CO_MAST.CO_TYPE`; blank or ambiguous type omits the segment. The route captures the API process's configured local business time before archive generation starts, matching the desktop path construction before backup at `UT_BKP.cs:1216-1248`; a generation that crosses an hour boundary keeps the starting hour in the filename. The archive independently keeps its UTC `generatedAt`. Tenant, user, company code, request input, and server paths are not included.

Two snapshots generated in the same hour receive the same suggested filename, matching the desktop replacement intent. The browser and operating system control the physical save, overwrite prompt, and duplicate-name behavior. The page cannot force the desktop `Kill`/replace semantics. File System Access physical-save confirmation remains open when that API is unavailable.

## Audit

When every row has been written and before the file's last line, `recordCompanyBackup` inserts an immutable `company_backup_run` row with tenant, company, checksum, document version, generation time, table/row counts, and operator. A replay of the identical checksum does not create a duplicate row. This proves that the file was generated and sent up to its last line, not completion of the browser's physical disk write. The same row is what a restore accepts as proof that this system made the file (see **Only files this system made** below).

## Restore (B12)

The Lite finish plan lists "a backup can be taken but never brought back" as bug B12. `logical-restore` is released from the parity containment registry (`web/packages/core/containment.mjs`, which cites the evidence below) and an administrator restores the archive Backup Data downloaded. Code: `web/apps/api/src/modules/ops/backup.ts` (the entry points that own a transaction: `streamCompanyBackup`, `recordCompanyBackup`, `withRestoreTransaction`, and `backupCompany` and `restoreCompany`, the version 2 pair that the tests and the restore drill use; WP-02A) and, beside it, `backupRestoreEngine.ts` (what a restore does inside the transaction), `backupRestoreSecrets.ts` (the live passwords and keys), `backupSql.ts` (the statements shared by backup and restore, and the one place an identifier is checked and quoted), `backupRestoreOps.ts` (the guarded preview and restore), `backupUploads.ts` (the files being sent) and `backupLimits.ts` (the size of a part, and the limit of version 2 files); the routes `web/apps/api/src/routes/backupDownload.ts` and `web/apps/api/src/routes/backupRestore.ts`; the policy of the routes in `web/apps/api/src/modules/rbac/routePolicyBackup.ts`; and `web/apps/web/components/BackupRestorePanel.tsx` with `web/apps/web/lib/backupUpload.ts`. The deliberate differences from the desktop are in [desktop-adaptations.md](desktop-adaptations.md#data-backup-restore).

**Screen.** The Restore Data panel, shown to administrators only (the desktop hides the button; the server refuses everyone else with `You Have No Print Rights.....`):

1. **Backup File** and **Check File**. Without a file the desktop's `Please Select Path and Try` appears and nothing is sent. A file that is not a backup is refused in the browser. The file is then sent once, in parts of 8 MiB, with the share that has arrived and **Stop Sending** (see **Sending the file**).
2. `POST /backup/restore/preview` reads the uploaded file as a stream and writes nothing to the database. It refuses what the restore would refuse: a cut-off file, a changed archive (row counts, table and file checksums), a file this system did not hand out (`backup-not-recorded`), another tenant or company, a schema other than the live one (an archive made before a migration), a table this version cannot restore, and any field of the request other than `uploadId` (`400 invalid-request`). It answers what the file is (company, name, time, rows), what is there now, the tables whose row counts differ, and how many logins now would be removed.
3. **Restore…** opens a confirmation: the company code typed again, the operator's own password and a reason of at least 12 characters, as the company reset asks. The button stays disabled until all three are given.
4. `POST /backup/restore` carries the `uploadId` and the three answers (and no other field). On success the panel says `Restore Process Complete.` with the rows restored and replaced and the run id, and asks for a reload.

**Sending the file.** `POST /backup/restore/uploads {size}` answers an `uploadId` and the size of a part, `PUT /backup/restore/uploads/:id?offset=N` takes one part, `DELETE` of that address gives it up. All are administrator-only.

- The file lies in a private folder of the API's temporary folder (`TMPDIR`), readable only by the API's own user, and belongs to the session, tenant and company that sent it; for any other it does not exist (`404 upload-not-found`). A session has one at a time.
- Parts come in order. The last part sent again unchanged (its answer was lost) is taken once; a gap, a changed or a surplus part is refused (`409 upload-part`), and an incomplete file is neither checked nor restored (`409 upload-incomplete`).
- It is deleted after a restore, by Stop Sending, when another file is chosen or the page is left or closed (`pagehide`), after an hour without use (a browser that was killed), and when the API stops or starts. A refused restore keeps it, so a wrong password does not send the file again.
- The only limit is the disk: a file that does not fit, with 256 MiB to spare, is refused with a plain message (`507 no-disk-space`) before anything is sent.
- A check or restore that takes longer than 25 seconds is answered `202 {running:true}`; the screen then asks `GET /backup/restore/uploads/:id?step=preview|restore` until it ends. The server goes on when the line drops.
- **Operating it.** The file is on one API process: several of them behind a balancer need the same session sent to the same one. Where `/tmp` is held in memory, set `TMPDIR` to a folder on a disk. The database needs room for the data about four times over during a restore (live rows, temporary copy, new rows, archived rows).

**Server.** One transaction (serializable, at most 4 hours) under the company's exclusive write key (the engine waits up to 10 s for in-flight writes, then answers a retryable 503; other companies and tenants are never blocked):

- **Only files this system made.** The checksums in an archive are plain SHA-256, not a signature: anyone who holds the file can change a row and compute them again. A restore therefore also requires the document checksum to be in `company_backup_run` for the same tenant and company, the append-only ledger `GET /backup` writes before it hands a file out; the check is made by the preview and again inside the restore transaction, before a live row is changed. The restore reads the file again: its rows go in batches into temporary tables of that transaction, and only when its last line and the ledger agree with them are the live rows replaced from there. A changed and re-sealed file, or one from another installation, is refused with `400 backup-not-recorded` and changes nothing. Recovery to another system, or after the ledger is lost, is by the physical backup (`pg_dump`), as before.
- **Policy.** `POST /backup/restore` is a `delete` action in the route policy (it deletes and rewrites the company's rows, like the company reset), `POST /backup/restore/preview` a `read` action; both are administrator-only and carry no business scope.
- **Failures are opaque.** A refusal of the file or of the request has a text the operator can act on. When the database itself refuses a row and the restore rolls back, the answer is `422 backup-restore-failed` with a fixed text and the request id as `correlationId`; the database's own message goes to the server log with that id and never to the caller.
- The database, role and row-level-security part of `/ready` must be green first (`assertRestoreReady`): a retryable 503 otherwise. The PDF renderer part is not asked.
- The password is checked before the lock is taken; the typed code and the reason before the transaction.
- Every company-scoped table (all years and locations) is replaced by the archive: rows are deleted children first, inserted parents first with their original row ids, read back and compared with the archive's per-table checksums, and owned sequences are advanced. Any refusal rolls everything back.
- **Replaced rows are kept.** In the statement that deletes them, every row is copied into `company_reset_archive` under a `data_repair_run` row (`operation_id='company-restore'`: who, when, why, rows inserted and deleted per table, `reauthenticated_at`) written in the same transaction. Support recovers rows with the SQL in [Recovering archived rows](desktop-adaptations.md#recovering-archived-rows-support); there is no self-service undo.
- **Passwords and integration keys survive.** An archive carries none (D37), so before the delete the live `LOGIN_MAST.LOGIN_PWD`, `CO_MAST.URL_PWD`/`MAIL_API`, `DG_GOLD_MAST.API_KEY` and `E_MAST.ASP_PWD`/`E_LOGIN_PWD` are read, and after the insert each goes back into the restored row with the same key (a login is found by company and name; the others by primary key). A login whose live row still has `PASSWORD_RESET_REQUIRED='Y'` (a temporary password) keeps that requirement, whatever the archive said. A login that exists only in the archive has no password until an administrator sets one; a login that exists only now is removed with the rest. `restoreSecretPlan` refuses (and its test fails) when an excluded secret sits in a table with no key to find its row by.
- **The operator keeps their login.** The principal is read from `LOGIN_MAST` on every request, so a restore is refused (`409 operator-not-in-backup`) when the archive has no active administrator login with the operator's name in the company (their own login row in another company is not touched).
- **Tenant configuration (X31).** The archive's `tenantConfig` section is loaded only into a table that has no row for the tenant (menus, tiles, states, countries and the other allowlisted tables are shared by every company of the tenant, and the section has no key that tells two versions of a row apart). A table with rows is left as it is and named in the answer; row ids are not copied. `BOOK_IDTL.SVR_PWD` stays null.
- Not restored: sessions, refresh tokens, idempotency receipts, the audit log, the backup and repair ledgers and every other tenant-shared table, because the archive does not contain them.

**Limits.** The archive must be of the same tenant and company as the signed-in session and of the live schema (the manifest fingerprint). A version 3 file has no size limit but the free disk space. A version 2 file is read into memory and keeps the limit it was made under: 256 MiB, or the whole number of bytes in `DATACARE_COMPANY_BACKUP_MAX_BYTES` (1 MiB to 1 GiB, read when the API starts; a value outside that range stops the start); a larger one is refused with `413 backup-too-large`. The web server passes requests of up to 48 MB, which is what a Data Import file needs, and holds one in memory at a time (`next.config.mjs`, `apiPassThrough`).

**Memory.** Peaks above idle, measured on 26 December 2026 with `web/scripts/backup-memory.mjs` (generated photos of 1 MB on the isolated database, the real API and web server; not part of CI; it fails above 400 MB):

| Photos | File | Process | Backup | Sending | Check File | Restore |
|---|---|---|---|---|---|---|
| 125 MB | 126 MB | API | 132 MB | 92 MB | 148 MB | 179 MB |
| 125 MB | 126 MB | web server | 68 MB | 66 MB | 70 MB | 49 MB |
| 500 MB | 502 MB | API | 76 MB | 44 MB | 126 MB | 161 MB |
| 500 MB | 502 MB | web server | 67 MB | 70 MB | 78 MB | 13 MB |

Idle was about 340 MB for the API and 225 MB for the web server. The peaks do not grow with the file; 2 GB itself has not been measured. Two things had to be kept out of memory: the part of a file as a plain buffer in the request's body, which a hook lists byte by byte (`UploadPart`), and the values of the database client's last statements (`forgetStatements`).

**Evidence.** `web/apps/api/test/backupRestoreRoute.db.test.ts` (route level: preview without writes, exact round trip with the other company and tenant untouched, passwords and keys kept and sign-in afterwards, ledger and archive rows, tenant configuration loaded into empty tables only, the refusals that change nothing including a changed and re-sealed file and an unknown field, the opaque 422, a cut-off file, parts missing, repeated or changed, another session's upload, a file changed on the server after its check, version 2 and unpacked files, the version 2 limit, a download the browser leaves, rollback of the archive and ledger rows with the data), `backupUploads.test.ts` (when uploads are deleted, disk space, the 202 answer), `backupLimits.test.ts`, `backupDownload.test.ts` (broken, unrecorded and stalled downloads), `routePolicy.test.ts` (the actions), `backupRestoreOps.test.ts` (readiness gate), `backupRestore.db.test.ts` (the WP-02A engine, unchanged), the browser cases `download.broken-has-no-success`, `restore.file-sent-once-in-parts`, `rollback.restore-refusals-change-nothing`, `rights.restore-admin-only`, `journey.restore-panel-states` and `journey.scratch-zero-diff` in `web/apps/web/test/features/modules/dataBackupRestore.mjs` (1366×768, through the real screen), and `web/scripts/restore-drill.mjs` on the isolated database (161 tables, 0 mismatches). The drill refuses to start unless it is pointed at the isolated test database (`web/scripts/lib/isolated-database.mjs`, `RESTORE_DRILL_REFUSED`; tested by `restoreDrillGuard.test.mjs`) and binds the tenant in every statement that changes data.

## Recovery drill

The full-year test (`web/apps/web/test/full-year-recovery.mjs`, run as in [speed.md](speed.md)) loses a whole year of a busy
shop twice and compares every row of all 180 tables afterwards. Measured on 27 Dec 2026 on an 8 GB Mac, 499,160 rows:

| Loss | Way back | File | Time |
|---|---|---|---|
| The server | `web/deploy/backup.sh`, then `web/deploy/restore.sh` on an empty database server | 6.4 MB | backup 1.4 s, restore 9 s |
| One shop's data: sale lines and stock deleted, ledger changed, items renamed | Data Backup, then Restore Data through the web server | 12.5 MB | backup 10 s, restore 96 s |

On the new server the row-level security, rights, indexes, constraints, triggers and functions are compared too (1,568), and
number sequences go on after the last number. A backup that breaks off leaves no file, a cut-off file is refused, and a
database with data is never written over. The rows are copies of a few vouchers, so real files are larger. What happened
after the last nightly file is lost with the server: up to one day of work.

## Open work

- **An API process that is killed during a download.** The web server leaves the browser waiting: no file, no `Backup Process Complete.` and nothing recorded, but no message either until the page is loaded again.
- **The browser's own memory.** The page writes the download into the browser's own storage on the disk as it arrives (origin private file system, `web/apps/web/lib/backupDownload.ts`) and hands it to the Save dialog from there when it is known to be complete. The copy is removed when the download breaks, 5 minutes after it was handed over, or at the next visit. A browser without that storage, or a page opened without https, keeps the file in memory: a 1 GB file then took Chromium to 1.4 GB (B3, 26 December 2026). For its short life the file needs its size twice on that disk.
- **A reset or a restore keeps photos at about twice their size** in `company_reset_archive`, as text (B3-06: 2.27 GB for 1.09 GB). Accepted: both are rare, and the rows are the only way back.
- **Recovery (N80 / G64 / X31).** Still to do on the real server: the encrypted copy of the nightly files in another place, an upgrade and its way back, and a decision whether one day of lost work is acceptable or the database must be copied all the time.
- **Browser/desktop runtime:** confirm physical save and overwrite behavior, and run the frozen matrix against the original Windows desktop. Desktop-match coverage remains 0%.
- **Fixture breadth:** populate every included table in a representative full-Lite fixture for the restore as well as the download.
