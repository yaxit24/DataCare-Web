# WP-C3 cases: Data Backup restore (B12) — case list

Feature slug: `data-backup` (browser module `web/apps/web/test/features/modules/dataBackup.mjs`; the restore cases
are in `dataBackupRestore.mjs`, the helpers both use in `dataBackupSupport.mjs`). Database tests are
`web/apps/api/test/backupRestoreRoute.db.test.ts` (route level) and `backupRestore.db.test.ts` (the WP-02A engine,
unchanged by this package).

Scope of the package: B12 (a backup can be taken but never brought back). G49 (Lite Soft import against a real `.mdb`)
stays open: it needs the sanitised file of K02 (`orchestration/LITE-FINISH-PLAN.md`), and no case is written for it.

## Desktop authority

- `UT_BKP.cs:859` the Restore button is never shown (`Visible = false`); `:899-901` Dattach is hidden too.
- `UT_BKP.cs:1253-1273` the handler: `You Have No Print Rights.....` without the Print right (`:1258-1261`),
  `Please Select Path and Try` without a chosen file (`:1264-1267`), then `RESTORE DATABASE <company database> FROM
  disk='<file>'` (`:1271`) with no further question. Company database only, never `NextMain`; the file is a `.BAK`.
- `UT_BKP.cs:1198-1251` Backup, whose text `Backup Process Complete.` (`:1250`) the restore's completion mirrors.

The web restores the JSON archive that Backup Data downloads. Everything that differs from the desktop is a recorded
adaptation (`docs/handbook/web/desktop-adaptations.md`, "Data Backup restore"); the decisions the plan has not
answered are Q16 to Q19 in `orchestration/LITE-FINISH-PLAN.md`, each with the default the work follows.

## Expected values

Never read back from the restore's own output. They come from the archive taken through the real `GET /backup` before
the changes (its per-table checksums), from the rows the test wrote itself, and from the rules in
`docs/handbook/web/data-backup.md`. The size-limit boundary uses a limit set around the size of the archive that was
actually generated (limit = size, size − 1).

## Cases

| Kind | Case | What it proves | Where |
|---|---|---|---|
| T01 Entry | `data-backup.journey.restore-panel-states` | An administrator sees Restore Data (Backup File, Check File), no Restore button and no Dattach until a file is checked; both panels fit 1366×768; no restore request before a file is checked | `dataBackupRestore.mjs`; `dataBackupPage.test.ts` (source contract, plain wording, no size named in the panel) |
| T06 Required / invalid | `data-backup.rollback.restore-refusals-change-nothing` | No file: `Please Select Path and Try`, no request. Not a backup: refused in the browser. A changed file: 400 and no Restore button. The same change with the checksums computed again: 400 "not made by Backup Data on this system" and no Restore button. Wrong password: 403 `The password is not correct.`. Wrong code or short reason: Restore stays disabled. Company, ledger and archive unchanged | `dataBackupRestore.mjs` |
| T06 Required / invalid | route refusals (`it.each`) | Typed code wrong, reason too short, password blank or wrong, caller not an administrator, archive changed after it was sealed, operator login missing, switched off or without administrator rights: each is refused and the company, the archive and the ledger are unchanged | `backupRestoreRoute.db.test.ts` "refuses without changing anything" |
| T06 Required / invalid | `refuses a changed archive whose checksums were recomputed…` | A file whose document, table and row checksums are all valid but which this server never handed out is refused by the preview and the restore (`backup-not-recorded`); nothing is written | `backupRestoreRoute.db.test.ts` |
| T06 Required / invalid | `refuses a field it does not know…` (preview and restore) | An unknown root field is a 400 `invalid-request`, not silently dropped; nothing is written | `backupRestoreRoute.db.test.ts` |
| T07 Create | `brings the company back exactly, keeps passwords and keys, and leaves everything else alone` | After a restore every company table has the archive's rows and checksums; the other company and the other tenant are untouched; both users sign in with their own passwords | `backupRestoreRoute.db.test.ts` |
| T07 Create | `records who restored what and why, and keeps every replaced row in the protected archive` | One `data_repair_run` row (operator, reason, per-table counts) and every replaced row in `company_reset_archive`, in the same transaction | `backupRestoreRoute.db.test.ts` |
| T07 Create | `data-backup.journey.scratch-zero-diff` | Through the screen: download, perturb the company, check the file, confirm with code, password and reason, restore; the company reads back as the artifact (same schema fingerprint and table checksums); later changes gone; the replaced rows are archived; the other company untouched | `dataBackupRestore.mjs` |
| T08 No-op | `previews what a restore would replace, without writing anything` | The file check reports the tables whose row counts differ and the logins a restore would remove, and writes nothing: the live checksums, the ledger and the archive are unchanged | `backupRestoreRoute.db.test.ts` |
| T11 Scope / rights | `data-backup.rights.restore-admin-only` | A user with every Data Backup right, Print included, sees no Restore panel and both routes answer 403 `You Have No Print Rights.....` | `dataBackupRestore.mjs` |
| T11 Scope / rights | `an archive of another company, or of another tenant, is refused…` | Source scope is checked before any write | `backupRestoreRoute.db.test.ts` |
| T11 Scope / rights | route policy | `POST /backup/restore` is a `delete` action, `POST /backup/restore/preview` a `read` action; both administrator-only with no business scope | `routePolicy.test.ts` |
| T11 Scope / rights | `a non-administrator gets the desktop Print-right refusal on the preview too` | The file check is not open to everyone | `backupRestoreRoute.db.test.ts`; `utilityRefusal.test.ts` |
| T12 Concurrency | engine lock; readiness gate | The restore waits boundedly for the company's write lock and changes nothing when it gives up (WP-02A); the database, role and row-level-security readiness is asked before the archive is read, by the file check and by the restore | `backupRestore.db.test.ts`; `backupRestoreOps.test.ts` |
| T14 Rollback | `a database refusal part-way through rolls back the rows, the archive copy and the ledger row, and tells the caller nothing about the database` | A row the database refuses rolls back everything; the answer is 422 `backup-restore-failed` with the request id and no database text | `backupRestoreRoute.db.test.ts` |
| T15 Config / history | `loads the tenant configuration of the backup into empty tables only` | The `tenantConfig` section fills tables that have no row for the tenant and never changes a table that has rows (X31) | `backupRestoreRoute.db.test.ts` |
| T15 Config / history | `keeps a pending forced password change…`; `knows, for every company table with an excluded secret, which live row gives it back` | Live passwords and keys survive; a temporary password is still changed at the next sign-in; a new excluded secret in a table with no key to match fails a test | `backupRestoreRoute.db.test.ts` |
| T16 Output | `hands out a file of exactly the limit, and restores it; one byte more is refused and nothing is recorded` | One limit for Backup Data and Restore Data: at the limit both work; one byte more is 413 `backup-too-large` and nothing is recorded | `backupRestoreRoute.db.test.ts`; `backupDownload.test.ts`; `backupLimits.test.ts` |
| T16 Output | `turns a restore larger than the limit away with 413 before reading it, and writes nothing` | A request over the limit never reaches the restore | `backupRestoreRoute.db.test.ts` |
| T17 Keyboard | `data-backup.journey.scratch-zero-diff` (focus step) | Focus moves to the Restore button once the file is checked | `dataBackupRestore.mjs` |
| T18 Full journey | `data-backup.journey.scratch-zero-diff` | As above | `dataBackupRestore.mjs` |
| Drill | `scripts/restore-drill.mjs` | Backup, restore and read-back of the whole company on the isolated database: 161 tables, 0 mismatches. It refuses to start on anything but that database and binds the tenant in every statement that changes data | `restoreDrillGuard.test.mjs`; `isolatedDatabase.test.ts` |

Kinds with no case of their own, and why: T02 (the panel has two controls, used by the journey), T03 (no
arithmetic), T04 (no lookup), T05 (no child grid), T09 and T10 (the restore is the edit and the delete of the whole
company, covered by T07 and T14). T13 (retry) has no case: a second restore of the same file is a new request that
repeats T07, and no test sends it twice.

## Not covered

- A restore of a production-sized year, timed against the agreed RPO and RTO (N80 / G64); the physical `pg_dump`
  recovery stays the disaster-recovery path.
- A comparison with the desktop's runtime: no Windows run exists, and the desktop restores a `.BAK` this system does
  not produce.
- G49, Lite Soft import against a real `.mdb`: blocked on K02.
