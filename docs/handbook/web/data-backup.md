# Data Backup

## Milestone state

Company → Data Backup is a **PARTIAL engineering milestone**. The operator-facing Backup path is implemented, and since B12 (WP-C3, Lite finish plan) an administrator can restore a downloaded archive through the same screen. This page does not establish desktop acceptance, disaster-recovery certification, or a production-sized restore capability.

## Desktop authority

The desktop menu dispatches `UT_BKP` from `MDI_FORM.cs:7471-7480`. The visible form has the `Backup Data` header, a path field, Select, a progress bar, and Backup (`UT_BKP.cs:630-918`). Restore is hidden at line 859. `Dattach` is hidden in the ordinary operator path and is only exposed for a configured SQL Server data path (`:899-901`, `:1099-1102`). Select opens the folder browser (`:925-936`). Load reads `USER_SET` rights (`:942-965`), while Cancel and Exit are handled at `:1099-1135`.

Backup requires `FRM_PRINT`, refuses a blank path with `Please Select Path and Try`, writes `Next<YY>[_<type>]_ddMMyy_HH.BAK`, replaces an existing same-hour file, backs up the company database and `NextMain`, then reports `Backup Process Complete.` (`UT_BKP.cs:1198-1251`). The timer only animates progress (`:1275-1285`). The operator narrative and screenshots are summarized in `project-memory/video-research/_kb/KB_master.md:225-253`.

The hidden Restore button (`:859`) has a handler (`BtnRestore_Click`, `:1253-1273`): it answers `You Have No Print Rights.....` without `FRM_PRINT` (`:1258-1261`) and `Please Select Path and Try` without a chosen file (`:1264-1267`), then runs `RESTORE DATABASE <company database> FROM disk='<file>'` (`:1271`) with no further question. It restores the company database only, never `NextMain`; the open dialog filters `*.Bak` (`:860`).

## Web milestone behavior

The `/backup` page shows `Backup Data`, followed by a prominent recovery limitation: the integrity-checked JSON company archive does not replace the production disaster-recovery backup, holds no passwords or integration keys, and can be brought back by an administrator with Restore Data below. The desktop control order remains a read-only Backup Path field, Select, an accessible indeterminate progress indicator, Backup, and Cancel. Below it an administrator sees the Restore Data panel (see [Restore](#restore-b12)); nobody sees Dattach.

Select records only an in-memory acknowledgment that the browser Save dialog will choose the destination. The browser never sends or stores a path. Cancel and navigation clear that acknowledgment. Backup before Select performs no request and shows the exact message `Please Select Path and Try`. During a selected backup the page prevents duplicate dispatch, keeps progress visible through generation and browser handoff, uses the server filename, and shows `Backup Process Complete.` only after download initiation succeeds. A failed request shows its error and never shows success.

The authenticated `GET /backup` route keeps its current admin policy for this milestone. Exact delegated Data Backup `FRM_PRINT` authorization remains the G225 handoff because active work owns `routePolicy.ts` and `formCatalog.ts`.

## v2 archive content and scope

The download remains the current JSON company-backup v2 document. It contains an integrity manifest, schema fingerprint, per-table row counts and SHA-256 checksums, losslessly encoded rows, totals, and a document checksum. The current live schema classifies 175 tables:

- **160 company-scoped tables included.** A table is included only when it has both `tenant_id` and `CO_CODE`. Every row read is filtered by the authenticated tenant and selected company. No location or fiscal-year filter is added, so every location and year belonging to that selected company is included.
- **14 tenant-shared tables excluded:** `APP_USER_DATA`, `BOOK_IDTL`, `HDD_MAST`, `AuthSession`, `MENU_DATA`, `MessageAttemptLog`, `STATE_MAST`, `TILE_DATA`, `USER_MAST`, `WEIGHT_MAST`, `COUNTRY_MAST`, `CompanyBackupRun`, `DataRepairRun`, and `audit_log`.
- **One system table excluded:** `_prisma_migrations`.

## Tenant configuration and secrets (N237, G249, D37)

The 14 tenant-shared tables stay out of `tables`. The NextMain equivalent travels in a separate versioned section, `tenantConfig` (`kind: datacare.tenant-config`, `version: 1`), whose descriptor (allowlist, excluded tables, excluded secrets) is repeated in `manifest.tenantConfig` and covered by the document checksum. It holds this tenant's rows of nine allowlisted tables, read column by column from `web/apps/api/src/modules/ops/backupTenantConfigPolicy.ts`: `MENU_DATA`, `TILE_DATA`, `USER_MAST`, `APP_USER_DATA`, `BOOK_IDTL`, `WEIGHT_MAST`, `HDD_MAST`, `STATE_MAST`, `COUNTRY_MAST`. A table or column that is not listed is never read (allowlist, not denylist); every other tenant-shared table is named in `excludedTables` with its reason. Bump the version whenever the policy changes.

Excluded secrets, listed by name in the archive and written as `null`: `LOGIN_MAST.LOGIN_PWD` (user password hashes), `BOOK_IDTL.SVR_PWD`, `CO_MAST.URL_PWD`, `CO_MAST.MAIL_API`, `DG_GOLD_MAST.API_KEY`, `E_MAST.ASP_PWD`, `E_MAST.E_LOGIN_PWD`. Sessions and refresh-token hashes (`auth_session`) and idempotency receipts (`api_command_receipt`) are never read. After a recovery an administrator re-enters the integration credentials and users reset their passwords. D37 was amended on 2026-11-22 to exclude the hashes: a downloadable archive that holds password hashes enables offline cracking, and disaster recovery uses `pg_dump`. The same amendment disabled restore from the archive; the Lite finish plan (B12, 30 November 2026) supersedes that part, and a restore never needs the hashes (see [Restore](#restore-b12)).

A secret-name pattern (`SECRET_COLUMN_PATTERN`) guards the policy: tests fail when an exported column of the live schema matches it and is not an excluded secret, when any matching column of an archive carries a value, or when a configuration column added after the review is exported. The integrity check refuses an archive whose excluded secret carries a value, whose config row has an unlisted column or another tenant, or whose section differs from its manifest. The browser case `data-backup.config.nextmain-allowlist` downloads the real archive through the screen and passes.

Database tests separately verify that selected-company rows from multiple locations and years are present, same-tenant other-company and other-tenant sentinels are absent, and repeated snapshots have stable normalized schema and table checksums. The existing 100,001-row database case remains the large-row ceiling evidence and is not duplicated. Physical-save confirmation, the full-Lite fixture, scratch import, and exact rights cases remain blocked rather than being represented as executable successes.

## Filename and same-hour adaptation

The response suggests `Next<YY>[_<type>]_ddMMyy_HH.json`. `YY` comes from the authenticated session fiscal year. The optional sanitized type comes from persisted `CO_MAST.CO_TYPE`; blank or ambiguous type omits the segment. The route captures the API process's configured local business time before archive generation starts, matching the desktop path construction before backup at `UT_BKP.cs:1216-1248`; a generation that crosses an hour boundary keeps the starting hour in the filename. The v2 archive independently keeps its UTC `generatedAt`. Tenant, user, company code, request input, and server paths are not included.

Two snapshots generated in the same hour receive the same suggested filename, matching the desktop replacement intent. The browser and operating system control the physical save, overwrite prompt, and duplicate-name behavior. The page cannot force the desktop `Kill`/replace semantics. File System Access physical-save confirmation remains open when that API is unavailable.

## Audit

After the v2 document is generated and before response handoff, `recordCompanyBackup` inserts an immutable `company_backup_run` row with tenant, company, checksum, document version, generation time, table/row counts, and operator. A replay of the identical checksum does not create a duplicate row. This proves generation and response admission, not completion of the browser's physical disk write.

## Restore (B12)

The Lite finish plan lists "a backup can be taken but never brought back" as bug B12. `logical-restore` is released from the parity containment registry (`web/packages/core/containment.mjs`, which cites the evidence below) and an administrator restores the archive Backup Data downloaded. Code: `web/apps/api/src/modules/ops/backup.ts` (the engine, WP-02A), `backupRestoreOps.ts` (the guarded preview and restore), `web/apps/api/src/routes/backupRestore.ts`, `web/apps/web/components/BackupRestorePanel.tsx`. The deliberate differences from the desktop are in [desktop-adaptations.md](desktop-adaptations.md#data-backup-restore).

**Screen.** The Restore Data panel, shown to administrators only (the desktop hides the button; the server refuses everyone else with `You Have No Print Rights.....`):

1. **Backup File** and **Check File**. Without a file the desktop's `Please Select Path and Try` appears and nothing is sent. A file that is not JSON is refused in the browser.
2. `POST /backup/restore/preview` reads the archive and writes nothing. It refuses what the restore would refuse: a changed archive (document, table and row checksums), another tenant or company, a schema other than the live one (an archive made before a migration), a table this version cannot restore. It answers what the file is (company, name, time, rows), what is there now, the tables whose row counts differ, and how many logins now would be removed.
3. **Restore…** opens a confirmation: the company code typed again, the operator's own password and a reason of at least 12 characters, as the company reset asks. The button stays disabled until all three are given.
4. `POST /backup/restore` carries the archive and the three answers. On success the panel says `Restore Process Complete.` with the rows restored and replaced and the run id, and asks for a reload.

**Server.** One `maintenance` transaction (serializable, 5 minutes) under the company's exclusive write key (the engine waits up to 10 s for in-flight writes, then answers a retryable 503; other companies and tenants are never blocked):

- The database, role and row-level-security part of `/ready` must be green first (`assertRestoreReady`): a retryable 503 otherwise. The PDF renderer part is not asked.
- The password is checked before the lock is taken; the typed code and the reason before the transaction.
- Every company-scoped table (all years and locations) is replaced by the archive: rows are deleted children first, inserted parents first with their original row ids, read back and compared with the archive's per-table checksums, and owned sequences are advanced. Any refusal rolls everything back.
- **Replaced rows are kept.** In the statement that deletes them, every row is copied into `company_reset_archive` under a `data_repair_run` row (`operation_id='company-restore'`: who, when, why, rows inserted and deleted per table, `reauthenticated_at`) written in the same transaction. Support recovers rows with the SQL in [Recovering archived rows](desktop-adaptations.md#recovering-archived-rows-support); there is no self-service undo.
- **Passwords and integration keys survive.** An archive carries none (D37), so before the delete the live `LOGIN_MAST.LOGIN_PWD`, `CO_MAST.URL_PWD`/`MAIL_API`, `DG_GOLD_MAST.API_KEY` and `E_MAST.ASP_PWD`/`E_LOGIN_PWD` are read, and after the insert each goes back into the restored row with the same key (a login is found by company and name; the others by primary key). A login whose live row still has `PASSWORD_RESET_REQUIRED='Y'` (a temporary password) keeps that requirement, whatever the archive said. A login that exists only in the archive has no password until an administrator sets one; a login that exists only now is removed with the rest. `restoreSecretPlan` refuses (and its test fails) when an excluded secret sits in a table with no key to find its row by.
- **The operator keeps their login.** The principal is read from `LOGIN_MAST` on every request, so a restore is refused (`409 operator-not-in-backup`) when the archive has no active administrator login with the operator's name in the company (their own login row in another company is not touched).
- **Tenant configuration (X31).** The archive's `tenantConfig` section is loaded only into a table that has no row for the tenant (menus, tiles, states, countries and the other allowlisted tables are shared by every company of the tenant, and the section has no key that tells two versions of a row apart). A table with rows is left as it is and named in the answer; row ids are not copied. `BOOK_IDTL.SVR_PWD` stays null.
- Not restored: sessions, refresh tokens, idempotency receipts, the audit log, the backup and repair ledgers and every other tenant-shared table, because the archive does not contain them.

**Limits.** The archive must be of the same tenant and company as the signed-in session and of the live schema (the manifest fingerprint). The request is limited to 256 MB (`RESTORE_BODY_LIMIT`); a larger company is restored by support from the physical backup. The body is turned away before it is read unless the caller is signed in as an administrator.

**Evidence.** `web/apps/api/test/backupRestoreRoute.db.test.ts` (route level: preview without writes, exact round trip with the other company and tenant untouched, passwords and keys kept and sign-in afterwards, ledger and archive rows, tenant configuration loaded into empty tables only, nine refusals that change nothing, rollback of the archive and ledger rows with the data), `backupRestoreOps.test.ts` (readiness gate), `backupRestore.db.test.ts` (the WP-02A engine, unchanged), the browser cases `rollback.restore-refusals-change-nothing`, `rights.restore-admin-only`, `journey.restore-panel-states` and `journey.scratch-zero-diff` in `web/apps/web/test/features/modules/dataBackup.mjs` (1366×768, through the real screen), and `web/scripts/restore-drill.mjs` on the isolated database (161 tables, 0 mismatches).

## Open work

- **Production-sized recovery (N80 / G64 / X31).** A restore of a real year, timed against the agreed RPO/RTO, with the physical `pg_dump` recovery as the disaster-recovery path; encrypted off-site retention, upgrade, rollback and outage evidence.
- **G225:** hand off the exact non-admin Data Backup `FRM_PRINT` route policy after the shared policy owners finish their work.
- **Browser/desktop runtime:** confirm physical save and overwrite behavior, and run the frozen matrix against the original Windows desktop. Desktop-match coverage remains 0%.
- **Fixture breadth:** populate every included table in a representative full-Lite fixture for the restore as well as the download.
