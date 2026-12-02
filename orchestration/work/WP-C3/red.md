# WP-C3 red test report

What each new test does on the code without the change, by the command that ran it. Two layers, because the package
was built in two rounds, and one limit that the reader should know about first.

**The limit.** The first round (commit `fbf05dd5`, pull request 379) was committed as one commit that holds the tests
and the implementation, so the history does not show which came first. Layer A was made afterwards: the tests of that
commit were run against the production files of `origin/main`. It shows that they fail for the behaviour and not for a
typo. It does not show the order in which they were written. Layer B is the review round: the tests were written, run
and seen to fail before any production file changed, then the production code was changed.

Environment of every run: the isolated database of `web/scripts/parity-test-env.mjs`
(`PARITY_TEST_PROJECT=wp-c3 PARITY_TEST_PORT=55820 PARITY_API_PORT=55821 PARITY_WEB_PORT=55822`), queued through
`~/dc-qa/testslot.sh`.

## Layer A: the tests of commit `fbf05dd5` against `origin/main`'s production code

How the tree was made: the eight production files that commit modified were restored from `origin/main`
(`modules/ops/backup.ts`, `modules/rbac/routePolicy.ts`, `modules/rbac/utilityRefusal.ts`, `routes/txn.ts`,
`app/(app)/backup/page.tsx`, `packages/core/containment.mjs`, `containment.d.mts`, `scripts/restore-drill.mjs`) and the
three it added (`modules/ops/backupRestoreOps.ts`, `routes/backupRestore.ts`, `components/BackupRestorePanel.tsx`) were
replaced by an empty module, so that a browser module that hashes its listed inputs still finds them. The test files were
left as committed. The tree was put back afterwards.

| Command (from `web/`) | Result |
|---|---|
| `pnpm --filter @datacare/core exec vitest run containment` | 3 failed, 2 passed |
| `pnpm --filter @datacare/web exec vitest run test/dataBackupPage.test.ts test/parityContainment.test.ts` | 3 failed, 7 passed |
| `node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run backupRestoreRoute backupRestoreOps routePolicy parityContainmentRoutes utilityRefusal` | 27 failed, 89 passed (116) |
| `FEATURE_E2E_MODULES=data-backup node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs` | applicable 19, passed 14, failed 5 |

Failures, by what they say:

| Test | Failing on the old code because |
|---|---|
| core `containment`: three tests | the registry still lists `logical-restore` (`expected [ 'logical-restore', …(2) ] to deeply equal [ 'production-cutover-load', …(1) ]`, and `to not include 'logical-restore'`) and the drill still contains `parityContainmentProblem('logical-restore')` |
| web `dataBackupPage`, `parityContainment` (3) | the page notice does not say an administrator can restore; `<BackupRestorePanel />` is not mounted; the panel source has no `NO_FILE` check (`expected 'export {};\n' to contain 'const NO_FILE = …'`) |
| `backupRestoreOps.test.ts` (5) | `TypeError: assertRestoreReady is not a function`, `previewBackupRestore is not a function` |
| `backupRestoreRoute.db.test.ts`, secret plan | `TypeError: restoreSecretPlan is not a function` |
| `backupRestoreRoute.db.test.ts`, preview, round trip, forced password change, ledger and archive, tenant configuration, and the refusals (17) | the restore routes do not exist; a request that carries the 1.78 MB archive is answered by Fastify's default `413 FST_ERR_CTP_BODY_TOO_LARGE` before routing, where the test expects 200, 400, 403 or 409 |
| `parityContainmentRoutes.test.ts` | `POST /backup/restore: expected 503 not to be 503`: the route is still the containment refusal |
| `routePolicy.test.ts` (2) | the route universe has 866 routes, expected 867; `/backup/restore/preview` has no policy entry |
| `utilityRefusal.test.ts` | the restore has no desktop Print-right refusal (`expected undefined to be 'You Have No Print Rights.....'`) |

Browser cases that failed on the old tree: `entry.visible-backup-only` (the page still says the restore is
contained), `rollback.restore-refusals-change-nothing` (no Check File button), `rights.restore-admin-only`
(`/api/backup/restore/preview` does not exist), `journey.restore-panel-states`, `journey.scratch-zero-diff` (no file
input to set). The other 14 passed, as they should: they test the Backup button, which this package does not change.

## Layer B: the review round (PR 379 reviews), tests first

The tests below were added or changed first and run against the production code of the first round.

| Command | Result |
|---|---|
| `... vitest run backupRestoreRoute backupRestoreOps routePolicy backupDownload backupLimits restoreDrillGuard` (API, isolated database) | 17 failed, 106 passed (123) |
| `pnpm --filter @datacare/core exec vitest run containment` | 1 failed, 4 passed |

| Finding | Test | Failing lines, in words |
|---|---|---|
| Standards 1: a re-sealed archive is trusted | `refuses a changed archive whose checksums were recomputed, because this server never made it` (`backupRestoreRoute.db.test.ts`) | the preview answered 200 for a file whose rows were edited and whose checksums were computed again |
| Standards 2: the drill can reach another database | `restoreDrillGuard.test.mjs`, eight refusal cases | `expected 'RESTORE_DRILL_FAILED: Authentication …' to contain 'RESTORE_DRILL_REFUSED'`: with the application port, another host, no owner URL, no runtime URL, no database name from the wrapper, two different databases, a database the wrapper did not create or the owner login as the runtime login, the drill went on to load and connect |
| Standards 2: unscoped deletes | `restoreDrillGuard.test.mjs`, `names the tenant in every statement that changes rows` | `DELETE FROM "${table}" WHERE "CO_CODE"::text=$1::text` has no `tenant_id` |
| Standards 2: shared guard | `containment.test.ts`, `keeps the restore-drill CLI on the isolated database only` | the drill has no `RESTORE_DRILL_REFUSED` before its dynamic imports |
| Standards 3: policy action | `routePolicy.test.ts`, `keeps Data Backup restore and its file check administrator-only…` | `/backup/restore` has action `update`, expected `delete` |
| Standards 4: database text returned | `a database refusal part-way through rolls back…` | status 400 with `duplicate key value violates unique constraint "AC_MAST_pkey"` in the body, expected 422 with a fixed text and the request id |
| Standards 9: unknown fields | `refuses a field it does not know instead of dropping it`, preview and restore | preview and restore answered 200 and ran with the extra field dropped |
| Spec 1: size asymmetry | `backupLimits.test.ts` | `Cannot find module '../src/modules/ops/backupLimits.js'` |
| Spec 1 | `backupDownload.test.ts`, `hands out a file of exactly the limit…` | `serialized` is undefined: the download has no size check |
| Spec 1 | `backupRestoreRoute.db.test.ts`, the two cases of "the size limit is one limit…" | First run: the first case failed with the over-limit archive handed out (`expected 200 to be 413`); the second failed on its own premise (`expected 1785983 to be greater than 2228224`: the fixture archive is 1,785,983 bytes, smaller than the envelope its first draft assumed), which is not red for the right reason, so the premise was corrected. Second run, with `companyBackupMaxBytes` made to return the fixed 256 MiB, which is what the old code had (edited temporarily in the working tree and put back): the first case again `expected 200 to be 413`; the second, a preview of an archive over a 1 MiB limit, answered 200 where 413 is expected |

Browser step added in the review round: in `rollback.restore-refusals-change-nothing`, a changed file whose checksums
were computed again must be refused with "not made by Backup Data on this system" and no Restore button. It was run
against the compiled API with the recorded-file check switched off (the compiled `assertRecordedBackup` condition
replaced by `false &&`, outside the source tree, put back afterwards):
`FEATURE_E2E_MODULES=data-backup FEATURE_E2E_CASES=data-backup.rollback.restore-refusals-change-nothing ...` gave
`FAIL data-backup.rollback.restore-refusals-change-nothing`, `locator.waitFor: Timeout 30000ms exceeded`, `waiting for
getByText(/not made by Backup Data on this system/) to be visible`. The forged file had been accepted by the preview.

Findings that needed no new red test: Standards 5 and Spec 2 (decisions and file ownership: recorded as plan questions
Q16 to Q19 and in the WP-C3 row, awaiting the main agent), Standards 6 (this report), Standards 7 (file sizes, checked by
`wc -l` below), Standards 8 (identifier quoting: covered by every database test that backs up and restores all 161
tables through `quoteIdentifier`), Spec 3 (G49 stays open, K02).

## After the changes

| Command | Result |
|---|---|
| `... vitest run backupRestore backupRoute backupTenantConfig backupDownload backupLimits backupFilename restoreDrillGuard routePolicy txBudgetCoverage txBudget isolatedDatabase parityContainmentRoutes utilityRefusal idempotencyRoutePolicy companyMasterContainment` | 18 files, 191 tests passed |
| `FEATURE_E2E_MODULES=data-backup ... run-features.mjs`, default edition and `FEATURE_E2E_EDITION=L` | applicable 19, passed 19, failed 0, both times |
| `SURFACE_ROUTES=/backup SURFACE_WORKERS=1 ... run-surface.mjs` | `SURFACE_PASSED`, 4 buttons, 0 findings |
| `node scripts/parity-test-env.mjs -- node scripts/restore-drill.mjs` | `RESTORE_DRILL_OK`, 161 tables checked, 0 mismatches |
| `pnpm --filter @datacare/web test` | 84 files, 905 tests passed |
| `pnpm --filter @datacare/core exec vitest run containment` | 5 passed |

File sizes against the baselines of origin/main: `modules/ops/backup.ts` 602 to 248 (the restore engine is in
`backupRestoreEngine.ts`, 506; `backupRestoreSecrets.ts`, 143; `backupSql.ts`, 127), `modules/rbac/routePolicy.ts`
1466 to 1465 (the backup policy is in `routePolicyBackup.ts`), `app.ts` 1222 to 1201 (the download route is in
`routes/backupDownload.ts`), `modules/ops/backupRestoreOps.ts` 371, `dataBackup.mjs` 871 to 633 (the restore cases are
in `dataBackupRestore.mjs`, 350; the shared helpers in `dataBackupSupport.mjs`, 216).
