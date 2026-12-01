# WP-D3 — **(Mac)** Data Refresh Stock check (preview), Old Field classification, undo of a run

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-d3-mac-data-refresh-stock-check-preview-old` (own worktree, from `origin/main`) |
| Port slot | 20 — `PARITY_TEST_PORT=55800`, `PARITY_API_PORT=55801`, `PARITY_WEB_PORT=55802`, `PARITY_TEST_PROJECT=wp-d3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/utilities/stockRefresh*`, `dataRefreshOps.ts` |
| Closes | G47, G48, U103 |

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
|  [ ] G47 | Data Refresh | Stock side (~75 Ac_Stock builders): check first, apply later                                                                                                                                                                                    | L    | WP-D3        |
|  [ ] G48 | Data Refresh | Old Field classification; undo of an applied run                                                                                                                                                                                                | M    | WP-D3        |
|  [ ] U103 | Data Refresh and Data Backup show developer text to operators ("MS_UPDATE.cs:2338, :2675", "unproved full AcRefresh ledger rebuild", "builder graph", "classification-pending milestone item", "integrity-checked JSON company archive"). Use plain operator wording. | Mac QA 1 Dec | S | WP-D3 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55800'; $env:PARITY_API_PORT='55801'; $env:PARITY_WEB_PORT='55802'; $env:PARITY_TEST_PROJECT='wp-d3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55801"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-D3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-D3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-D3.md (this brief) first.
Work only in this worktree on branch agent/wp-d3-mac-data-refresh-stock-check-preview-old; use port slot 20 (PARITY_TEST_PORT=55800, API 55801, web 55802).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
