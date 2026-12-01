# WP-T4 — Wh Sales

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t4-wh-sales` (own worktree, from `origin/main`) |
| Port slot | 7 — `PARITY_TEST_PORT=55670`, `PARITY_API_PORT=55671`, `PARITY_WEB_PORT=55672`, `PARITY_TEST_PROJECT=wp-t4` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/wholesale*`, `txn/wholesale-sale` |
| Closes | B05, G11, G12, G13, U14 (Wh), B28, B29, U104, B129 |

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
|  [x] B05 | **Wh Sales never sets SL_ORD_DETL.TAG_SALE**: an order filled through Wh Sales never shows delivered.                                                                                                                                                             | TR_WH_SALE.cs:13341,:13571                                               | M    | WP-T4 |
|  [x] G11 | Wh Sales            | Import approval-issued tags (IsuNo, F1 AprTag, "All Approval Tag … Import?", APR_DETL/BAR_DETL updates)                                                                                                                 | M    | WP-T4         |
|  [x] G12 | Wh Sales            | Order-reserved tags F1 list                                                                                                                                                                                             | S–M  | WP-T4         |
|  [x] G13 | Wh Sales            | Import from Wh Quotation (BtnQtion)                                                                                                                                                                                     | M    | WP-T4         |
|  [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |
|  [x] B28 | *(WP-T4: both are desktop build differences recorded in the replay oracle, `integration/replay/lib.mjs` KNOWN_BUILD_DIFFERENCES: the data rounded loose-line fine to 2 decimals up to July 2024 while the source formats "0.000", TR_WH_SALE.cs:9373-9388; the loose-line counter is the line's own typed cell, TR_WH_SALE.cs:11258-11281, Ac_Stock.cs:153, which the data filled with '001'. The web follows the current source, D10.)* **Wholesale fine weight differs by ≤ 0.01 g** on 5 of 15 real vouchers (AC_DATA.FINE_WT, RATE_CUT_DATA.SL_FINE/TOT_FINE_DR, RATE_CUT_ISU.ITM_FINE, MAIN_STOCK.ITM_FINE, ROJ_MEL_DATA.ITM_FINE) — a rounding-step difference in fine; and `MAIN_STOCK.TBL_CODE` (counter) is empty on 12. | replay 30 Nov | S–M | WP-T4 |
|  [ ] B29 | **Ledger/day-book row shape differs on a few vouchers**: Sales 3 vouchers (3 AC_DATA rows missing + 3 extra) and 10 extra ROJ_MEL_DATA rows; Wholesale 2 AC_DATA missing + 2 extra, 1 extra day-book row; Sales Order 4 extra day-book rows; Contra 1 voucher `CRDR_TYPE`. Compare each with its desktop builder. *(WP-V2: the Contra voucher could not be examined without the real year; hypothesis: a stored blank or odd CRDR_TYPE that the replay's side() normalises to DR. Still open for the Contra part. WP-T4: the wholesale part could not be examined either, without the real year on this machine; the builders follow Ac_Ledr.cs:613-687 and Ac_Rojmel.cs:221-286 condition by condition.)* | replay 30 Nov | M | WP-T3 / WP-T4 / WP-V2 |
|  [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [ ] B129 | WP-T4 follow-up (#360 merged with the review open): **Tour Sale now runs the Wh Sales approval/order link updates** — `rateCut.ts:1997-1999` sets `links` for every non-bullion workflow including bookGuard 'tour-sale' (`tourSale.ts:19,27`); limit it to 'wholesale-sale'. Also: the approval import changes approval rows for any APR ISU book (desktop only book 018, TR_WH_SALE.cs:13343, :13573) and the quotation import lists any book (desktop 434, :17436-17441); `rateCut.ts:2001` still defaults the date with `new Date()`. Rows B05, G11, G13 are partly done (see the review on #360). | Mac QA 1 Dec | S | WP-T4 (follow-up) |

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
$env:PARITY_TEST_PORT='55670'; $env:PARITY_API_PORT='55671'; $env:PARITY_WEB_PORT='55672'; $env:PARITY_TEST_PROJECT='wp-t4'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55671"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T4)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T4 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T4.md (this brief) first.
Work only in this worktree on branch agent/wp-t4-wh-sales; use port slot 7 (PARITY_TEST_PORT=55670, API 55671, web 55672).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
