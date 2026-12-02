# WP-X3F — **(Mac)** Follow-up of merged WP-X3: every writer stamps `MAIN_STOCK.ENTRY_TIME` from the voucher time as the desktop does (Ac_Stock.cs:114-115), through the shared stock-row helper so the Windows writers' open PRs are not touched

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-x3f-mac-follow-up-of-merged-wp-x3-every-writ` (own worktree, from `origin/main`) |
| Port slot | 36 — `PARITY_TEST_PORT=55960`, `PARITY_API_PORT=55961`, `PARITY_WEB_PORT=55962`, `PARITY_TEST_PROJECT=wp-x3f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | the shared MAIN_STOCK row builder in `modules/shared` or `modules/stock`, its callers only if unavoidable |
| Closes | B131 |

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
|  [x] B131 | The web writers leave `MAIN_STOCK.ENTRY_TIME` empty on their stock rows (proved for Sales and Purchase); the desktop copies the voucher time (Ac_Stock.cs:114-115, `A.VCH_TIME`; the web column holds the date only). The Data Refresh Stock check compares it, so every web sale and purchase shows as `minor` (never a match) until the writers fill it. *(WP-X3F: the posting layer gives every MAIN_STOCK row of a write set that carries no ENTRY_TIME its voucher's VCH_TIME, or its own VCH_DATE when the voucher has no time (`shared/stockEntryTime.ts`, called from `posting.ts`), so Sales, Purchase, Sales Return, Purchase Rtn and the other write-set writers store the voucher's date; the Stock check finds a web sale a match and a web purchase `minor` only in ITM_LOT and ITM_DISC (U25). No writer file changed. Tests: `stockEntryTime.test.ts`; every Lite stock writer over HTTP through create, unchanged save, a new date and delete (`stockEntryTimeRoutes*.db.test.ts`); the writers outside Lite (`stockEntryTime*.db.test.ts`); `stockRefreshWriters*.db.test.ts`; in UTC and IST; red record `orchestration/work/WP-X3F/red.md`.)* | WP-D3 Stock check (`stockRefreshWriters.db.test.ts`) | S | WP-X3F (Mac) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55960'; $env:PARITY_API_PORT='55961'; $env:PARITY_WEB_PORT='55962'; $env:PARITY_TEST_PROJECT='wp-x3f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55961"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-X3F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-X3F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-X3F.md (this brief) first.
Work only in this worktree on branch agent/wp-x3f-mac-follow-up-of-merged-wp-x3-every-writ; use port slot 36 (PARITY_TEST_PORT=55960, API 55961, web 55962).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
