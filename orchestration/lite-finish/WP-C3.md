# WP-C3 — **(Mac)** Data Backup restore; Lite Soft import against a real `.mdb` (K02). Owns `modules/ops/backup*.ts`, `routes/backupDownload.ts`, `routes/backupRestore.ts`, `rbac/routePolicyBackup.ts`, the Data Backup page and `BackupRestorePanel`, `scripts/restore-drill.mjs`; also releases `logical-restore` in WP-01's `packages/core/containment.mjs` (its own exit gate, coordinated here); decisions Q16-Q19

Wave 3 — prints, restore, share (3 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-c3-mac-data-backup-restore-lite-soft-import` (own worktree, from `origin/main`) |
| Port slot | 22 — `PARITY_TEST_PORT=55820`, `PARITY_API_PORT=55821`, `PARITY_WEB_PORT=55822`, `PARITY_TEST_PROJECT=wp-c3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | (see scope) |
| Closes | B12, G49, U276, U291, U298, G211 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

| ID | Item | Evidence | Size | Lane |
|---|---|---|---|---|
|  [x] B12 | *(WP-C3: administrators check and restore the file Backup Data downloaded (UT_BKP.cs:1253-1273); only a file this system made, one size limit for the download and the restore, the replaced rows archived; decisions Q16-Q19 await confirmation. Browser cases in `dataBackupRestore.mjs`.)* No usable Data Backup **restore** (POST /backup/restore gated off; tenantConfig import not built). A backup can be taken but never brought back. | txn.ts:4576-4578                                                         | M–L  | WP-C3 |
|  [ ] G49 | *(Left (20 Dec, owner): a real Lite Soft .mdb (K02).)* Data Import  | Real Lite Soft `.mdb` never tested (K02). *WP-C3 (1 Dec): no sample `.mdb` exists in the repository or on the Mac; the importer is tested only on table fixtures. Stays open until the owner supplies one.* *(Win(2) M1, 22 Dec: a synthetic Lite Soft .mdb (invented data, Jet 4) and its generator are in orchestration/compare/lab/litesoft-synthetic/; imported on the web into an isolated tenant, every table matches the desktop's own Jet queries on the same file (counts, money, gold / silver fine, stones, truncation, second company, year filter). A desktop run needs a disposable desktop install: Lite refuses a company other than 01 (MS_COMPANY.cs:5911-5915) and BtnLite_Click writes HDD_MAST.REF_NO with no WHERE, company 01's LOCT_MAST and exits (UT_IMPORT.cs:8434-8444). Real owner .mdb (K02) still open.)* | S    | WP-C3        |
|  [x] U276 | **Data Import is always listed on the web; the desktop hides it until Ctrl+O** (final QA Q6B-04): MDI_FORM.cs:11872-11875 hides the item on every build of the Other tab, Ctrl+O reveals it (:12597-12602); web `lib/liteMenus.ts:40`. Open decision for the fixing session: Ctrl+O reveal, or record "always listed (admin-only)". **Done (WP-u6), Ctrl+O chosen:** Data Import is left out of the sidebar until Ctrl+O and hidden again on leaving for another screen (NextDm MDI_FORM.cs:11707-11710, :12432-12436; `NavItem.hiddenUntilCtrlO`, Shell); recorded in desktop-adaptations.md. Tests: `editionNavLite.test.ts`, browser `data-import` entry.menu-hidden-until-ctrl-o, `edition.real-stack.mjs`. | [WIN2-QA-3 Q6B-04](compare/findings/WIN2-QA-3.md), `Q-import-1-web.png` *(Win(2) round 7: PASS.)* | S | WP-C3 |
|  [x] U291 | **Data Refresh opened from the menu: focus stays on the menu link, so Esc does nothing; Exit sits at y 998, below the window** (V13-05, rest of U162). | [WIN2-VERIFY-7 V13-05](compare/findings/WIN2-VERIFY-7.md) *(Win(2) round 7: PASS: Esc closes, Exit inside the window.)* | S | WP-C3 |
|  [ ] U298 | **Data Import preview: an opening that is imported (account missing from the master) is listed under the heading "Not imported"** (M1-01): `app/(app)/utilities/data-import/page.tsx`; use a heading that matches each row. | [WIN2-REALDATA-R5 M1-01](compare/findings/WIN2-REALDATA-R5.md) | S | WP-C3 |
|  [ ] G211 | **Data Import (docs): record three deliberate web differences** (M1-02): the over-width refusal before writing, the refusal of a file with no rows for this company (`dataImportLite.ts:507-525`), and Cancel doing nothing where the desktop still says "Process Are Complete...." and exits (`UT_IMPORT.cs:8443-8444`); add to `data-import.md` and `desktop-adaptations.md`. | [WIN2-REALDATA-R5 M1-02](compare/findings/WIN2-REALDATA-R5.md) | S | WP-C3 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55820'; $env:PARITY_API_PORT='55821'; $env:PARITY_WEB_PORT='55822'; $env:PARITY_TEST_PROJECT='wp-c3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55821"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-C3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-C3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-C3.md (this brief) first.
Work only in this worktree on branch agent/wp-c3-mac-data-backup-restore-lite-soft-import; use port slot 22 (PARITY_TEST_PORT=55820, API 55821, web 55822).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
