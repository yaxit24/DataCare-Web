# WP-V2 — Contra, Fine Jv, Order Cancel

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v2-contra-fine-jv-order-cancel` (own worktree, from `origin/main`) |
| Port slot | 10 — `PARITY_TEST_PORT=55700`, `PARITY_API_PORT=55701`, `PARITY_WEB_PORT=55702`, `PARITY_TEST_PROJECT=wp-v2` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/contra*`, `fineJv*`, `sales/orderCancel*`, their pages |
| Closes | U10, U16, G23, G24, B29, B108, B109, U107, U108, G101 |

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
|  [x] U10 | Account balance label (desktop LOpAmt) missing on Contra, Fine Jv (fine balance), Order Cancel; Cash/Bank shows it only in single-party mode and not as of the voucher date.                                                                                                                                                                                                                                              | TR_CONTRA.cs:1975-1990; TR_SL_ORD_ADJ.cs:2674                   | S each                          | WP-V2                 |
|  [x] U16 | Order Cancel F1 voucher list should show party, description, user, OrdAmt, PaidAmt like the desktop.                                                                                                                                                                                                                                                                                                                      | BtnF1_Click                                                     | S                               | WP-V2                 |
|  [x] G23 | Contra, Fine Jv                    | RE_TRFR data-transfer flag                                                                                                                                                           | S    | WP-V2 |
|  [x] G24 | Fine Jv                            | Reopen of a both-sides row 1: desktop shows Sum CrFine and Sum DrFine separately (TR_CONTRA.cs:2467, :2500-2513); web shows the net on one side (`fineJv.ts:612-621`). Display only. | S    | WP-V2 |
|  [ ] B29 | **Ledger/day-book row shape differs on a few vouchers**: Sales 3 vouchers (3 AC_DATA rows missing + 3 extra) and 10 extra ROJ_MEL_DATA rows; Wholesale 2 AC_DATA missing + 2 extra, 1 extra day-book row; Sales Order 4 extra day-book rows; Contra 1 voucher `CRDR_TYPE`. Compare each with its desktop builder. *(WP-V2: the Contra voucher could not be examined without the real year; hypothesis: a stored blank or odd CRDR_TYPE that the replay's side() normalises to DR. Still open for the Contra part.)* | replay 30 Nov | M | WP-T3 / WP-T4 / WP-V2 |
|  [ ] B108 | **Contra writes AC_DATA legs on an inward Contra book.** CON is MAIN_BOOK CONTRA, BOOK_INOUT 'I'; the web always writes two ledger legs (`contra.ts:307-342,433-442`). Desktop `Contra_Ledr` inserts money legs only for MAIN_BOOK 'CONTRA' **and BOOK_INOUT 'O'** (Ac_Ledr.cs:842-845). **High.** | Mac QA 1 Dec | S | WP-V2 (follow-up) |
|  [ ] B109 | Fine Jv F1 list shows **Total 0** for a 5.125 g voucher: the generic list sums CONTRA_DATA.DR_AMT (`vouchers/list.ts:100-109`), Fine Jv stores money as 0. Desktop help shows summed CrFine and DrFine per account (TR_CONTRA.cs:3135-3156). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
|  [ ] U107 | Contra / Fine Jv keep lowercase and apostrophes in narrations (CONTRA_DATA, AC_DATA, ROJ_MEL_DATA, REMARK_DATA); the desktop form upper-cases every key and drops the apostrophe (TR_CONTRA.cs:2621-2633). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
|  [ ] U108 | Fine Jv keyboard: Enter on Item Type stays there (desktop enters grid row 1, TR_CONTRA.cs:3419-3429); Enter from row-2 Fine leaves the grid instead of traversing the counterpart cell and appending the next account (:2032-2075); row-2 Cr/Dr stays editable (desktop read-only after row 1, :1625-1631). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
|  [ ] G101 | Cash/Bank, Fine Jv | Save does not start the print: desktop clears and calls BtnPrint_Click after every save (TR_CASH.cs:3098-3104; TR_CONTRA.cs:2897-2903), then applies print rights and print/preview settings. Contra already does. | S | WP-V1, WP-V2 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55700'; $env:PARITY_API_PORT='55701'; $env:PARITY_WEB_PORT='55702'; $env:PARITY_TEST_PROJECT='wp-v2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55701"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V2.md (this brief) first.
Work only in this worktree on branch agent/wp-v2-contra-fine-jv-order-cancel; use port slot 10 (PARITY_TEST_PORT=55700, API 55701, web 55702).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
