# WP-T2 — Sales Return

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t2-sales-return` (own worktree, from `origin/main`) |
| Port slot | 5 — `PARITY_TEST_PORT=55650`, `PARITY_API_PORT=55651`, `PARITY_WEB_PORT=55652`, `PARITY_TEST_PROJECT=wp-t2` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/salesReturn*`, `saleReturn*`, `txn/sale-return` |
| Closes | B03, B04, B16, U20, U14 (return) + unblocks 3 browser cases, B22, B40, U104, B113 |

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
|  [ ] B03 | **Sales Return credit-note print has no lines**: page calls `/api/sales/credit-note` which reads SL_DETL; returns live in SL_DETL_RTN. `/sales-returns/:vchNo/print` is never called.                                                                             | sale-return/page.tsx:767,:781; invoice.ts:38                             | S–M  | WP-T2 |
|  [ ] B04 | **Sales Return `RTN_*` header columns not written** (G246): RTN_NET_AMT, RTN_TOT_AMT, RTN_CASH_AMT, RTN_CHQ_AMT, RTN_CARD_AMT, RTN_KASAR_AMT, RTN_BILL_OS. Sales Report's return variant misses web returns; the edit log reads 0. 3 browser cases blocked on it. | TR_SALE_RTN.cs:12707-12809; salesReturn.ts:443/508; salesQuery.ts:59/171 | M    | WP-T2 |
|  [ ] B16 | Sales Return: counter code not mandatory on received tags when COUNTER_STK='Y'.                                                                                                                                                                                   | TR_SALE_RTN.cs:12321-12347                                               | S    | WP-T2 |
|  [ ] U20 | Sales Return: no print prompt after save.                                                                                                                                                                                                                                                                                                                                                                                 | TR_SALE_RTN.cs:13598                                            | S                               | WP-T2                 |
|  [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |
|  [ ] B22 | **Sales Return does not write BILL_OS_DATA**: desktop writes one outstanding row when the party is not 00045 and the bill total ≠ 0 (TR_SALE_RTN.cs:13194-13270); web `createSaleReturn` writes none (`salesReturn.ts:683-687`).                                  | verified 30 Nov                                                          | S    | WP-T2 |
|  [ ] B40 | **Sales Return opens with a blank date and saves anyway**, with a wrong date: at 00:55 IST on 1 Dec the return of bill 00001 (1 Dec) was stored as 29 Nov, before its own bill (B37). Desktop defaults the voucher date to today. The save message appears far below the fold. | business test 1 Dec | S | WP-T2 |
|  [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [ ] B113 | **Other screens still resolve tax by rate** (spec review of #347): Sale Return (`sale-return/page.tsx:240,:392` → `salesReturn.ts:308-312`), Hallmark Sale (`hallmark-sale/page.tsx:71,:153` → `/sales`), Purchase and Purchase Return (`purchase.ts:570`, `purchaseReturn.ts:306` when the Tax Code box is blank). With two tax masters at one rate they are still refused (B100). Send the tax code like Sales does after WP-X1F (shared `SaleTaxField`). | Mac QA 1 Dec | S | WP-T2, WP-T5, WP-T1 |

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
$env:PARITY_TEST_PORT='55650'; $env:PARITY_API_PORT='55651'; $env:PARITY_WEB_PORT='55652'; $env:PARITY_TEST_PROJECT='wp-t2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55651"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T2.md (this brief) first.
Work only in this worktree on branch agent/wp-t2-sales-return; use port slot 5 (PARITY_TEST_PORT=55650, API 55651, web 55652).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
