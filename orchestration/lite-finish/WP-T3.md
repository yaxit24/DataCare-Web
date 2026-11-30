# WP-T3 — Sales + Sales Order

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t3-sales-sales-order` (own worktree, from `origin/main`) |
| Port slot | 6 — `PARITY_TEST_PORT=55660`, `PARITY_API_PORT=55661`, `PARITY_WEB_PORT=55662`, `PARITY_TEST_PROJECT=wp-t3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/sales.ts`, `salesOrder*`, `txn/sales`, `txn/sales-order` |
| Closes | B13, B14, G06, G07, G18, U14 (order) |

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
|  [ ] B13 | Sales: party outstanding limit (AC_MAST.AMT_LIMIT) not enforced.                                                                                                                                                                                                  | TR_SALE.cs:14930-14966                                                   | S    | WP-T3 |
|  [ ] B14 | Sales: credit-note row can exceed the note's value; duplicate UPI ID across vouchers not refused; minimum labour % not enforced.                                                                                                                                  | TR_SALE.cs:6663, :7075, :13114                                           | S    | WP-T3 |
|  [ ] G06 | Sales Order         | Linked URD purchase from old gold on a 'T' book (D2); delete removes linked purchase                                                                                                                                    | M    | WP-T3         |
|  [ ] G07 | Sales Order         | Employee field + mandatory; cash received limit; type B; last-year confirm (Q14)                                                                                                                                        | S    | WP-T3         |
|  [ ] G18 | Sales Order (D16)   | Rate-cut postings: one-sided day-book 07 / ledger key 11 against 00008 exactly as the desktop (#269)                                                                                                                    | M    | WP-T3         |
|  [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |

Shared items: `U14`: only the F1 keys of your screens.

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55660'; $env:PARITY_API_PORT='55661'; $env:PARITY_WEB_PORT='55662'; $env:PARITY_TEST_PROJECT='wp-t3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55661"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T3.md (this brief) first.
Work only in this worktree on branch agent/wp-t3-sales-sales-order; use port slot 6 (PARITY_TEST_PORT=55660, API 55661, web 55662).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
