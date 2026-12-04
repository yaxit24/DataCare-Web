# WP-V2F — **(Mac)** Follow-up of merged WP-V2: Contra ledger legs by BOOK_INOUT, Fine Jv F1 fine totals, Contra/Fine Jv text case and keyboard flow

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v2f-mac-follow-up-of-merged-wp-v2-contra-led` (own worktree, from `origin/main`) |
| Port slot | 27 — `PARITY_TEST_PORT=55870`, `PARITY_API_PORT=55871`, `PARITY_WEB_PORT=55872`, `PARITY_TEST_PROJECT=wp-v2f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/contra*`, `fineJv*`, `vouchers/list.ts` (Fine Jv branch only), their pages and routes, `web/apps/web/test/features/modules/contraEntry*.mjs` and `fineJv*.mjs` with their case files; shared tests it must edit because B108 makes the seeded inward `CON` post no leg: `accountRefresh*.db.test.ts`, `booksPosting.routes.db.test.ts`, `contraDelete.db.test.ts`, `financeBookSelection.routes.db.test.ts`, `voucherRightOverride.routes.db.test.ts`, `dataRefreshUndo.db.test.ts` with `support/dataRefreshUndoSuite.ts` (WP-D3's undo cases), `books.mjs`, `dataRefresh.mjs`, `cash-receipt-payment.journey.mjs` (one line each, the book set to outward), the row order of `contraResiduals.routes.db.test.ts` (sorted without `row_id`, which flipped two equal legs when their ids crossed a power of ten), and the expectations U107 changes in `reopenVoucher.db.test.ts` (descriptions in capitals); the shared `catalogue.mjs` fixture contract (the reviewed legacy vouchers) |
| Closes | B108, B109, U107, U108 |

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
|  [x] B108 | **Contra writes AC_DATA legs on an inward Contra book.** CON is MAIN_BOOK CONTRA, BOOK_INOUT 'I'; the web always writes two ledger legs (`contra.ts:307-342,433-442`). Desktop `Contra_Ledr` inserts money legs only for MAIN_BOOK 'CONTRA' **and BOOK_INOUT 'O'** (Ac_Ledr.cs:842-845). **High.** | Mac QA 1 Dec | S | WP-V2 (follow-up) |
|  [x] B109 | Fine Jv F1 list shows **Total 0** for a 5.125 g voucher: the generic list sums CONTRA_DATA.DR_AMT (`vouchers/list.ts:100-109`), Fine Jv stores money as 0. Desktop help shows summed CrFine and DrFine per account (TR_CONTRA.cs:3135-3156). | Mac QA 1 Dec Win(2) 2 Dec Lite re-check: fixed on 1b7f9b08; the web Fine Jv F1 list shows CrFine and DrFine per account (00003 C3 RAMESH 0.000 5.500, C3 SURESH 5.500 0.000), the same columns and sums as the Lite desktop help; the web adds a Load button column (C3L-finejv-f1-desk.png, C3F-finejv-f1-web.png). | S | WP-V2 (follow-up) |
|  [x] U107 | Contra / Fine Jv keep lowercase and apostrophes in narrations (CONTRA_DATA, AC_DATA, ROJ_MEL_DATA, REMARK_DATA); the desktop form upper-cases every key and drops the apostrophe (TR_CONTRA.cs:2621-2633). | Mac QA 1 Dec | S | WP-V2 (follow-up) |
|  [x] U108 | Fine Jv keyboard: Enter on Item Type stays there (desktop enters grid row 1, TR_CONTRA.cs:3419-3429); Enter from row-2 Fine leaves the grid instead of traversing the counterpart cell and appending the next account (:2032-2075); row-2 Cr/Dr stays editable (desktop read-only after row 1, :1625-1631). | Mac QA 1 Dec | S | WP-V2 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55870'; $env:PARITY_API_PORT='55871'; $env:PARITY_WEB_PORT='55872'; $env:PARITY_TEST_PROJECT='wp-v2f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55871"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V2F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V2F.md (this brief) first.
Work only in this worktree on branch agent/wp-v2f-mac-follow-up-of-merged-wp-v2-contra-led; use port slot 27 (PARITY_TEST_PORT=55870, API 55871, web 55872).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
