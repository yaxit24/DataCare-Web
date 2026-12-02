# WP-T3B — Sales Order (split from WP-T3)

Split from WP-T3 by the Windows main agent on 2 December 2026 to run in parallel. The plan is the source of truth; if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t3b-sales-order` (own worktree, from `origin/main`) |
| Port slot | `PARITY_TEST_PORT=55980`, `PARITY_API_PORT=55981`, `PARITY_WEB_PORT=55982`, `PARITY_TEST_PROJECT=wp-t3b` |
| Files you own | `modules/sales/salesOrder*`, `txn/sales-order` page and its components, their tests |
| Closes | B210, B212, U222, G06, G07, G18 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

WP-T3 (PR #372, still running) keeps every Sales row; you own only the Sales Order rows below. If a fix needs `modules/sales/sales.ts` or a shared Sales component, make the smallest change and note it in the PR so WP-T3 can merge it cleanly.

The rows as they stand in the plan (read the full row there, with its evidence):

- | [ ] B210 | **Sales Order always adds 3% GST; the desktop Sales Order book is tax-free unless the book type is 'T'.** Desktop: the tax row is preset only when `FormBookType == "T"` (`TR_SALE_ORD.cs:8462-8477`); on the Lite "Sales Order" book 020 (`BOOK_TYPE 'F'`) a blank Enter fills `TAX FREE` / 0.00 / code `00` (`:11054-11059`, saved `:9120`) and the operator can still pick a tax from the list. Web: the form opens with Tax % `3` (`lib/tourOrderForm.ts:326`, box `sales-order/page.tsx:598-605`) and saves TAX_PRC 3, TAX_AMT 1,161, TOT_AMT 39,861 with a blank TAX_CODE (`salesOrder.ts:1022, :1050`); the desktop shows Net and Total 38,700.00, `TAX_CODE 00`. Make the tax a picker defaulted from the book type (F or blank: TAX FREE, 0, code 00; T: company tax row) as Sales does (`sales/page.tsx:418`). **High** (order total and advance balance wrong by 3%). Verify: ORG 1 pc, 6 g, 6000/g, labour 450/g, advance 5,000: total 38,700.00, SL_ORD_DATA TAX_CODE `00`, TAX_AMT 0. Details: [WIN2-BATCH-3 #b210](compare/findings/WIN2-BATCH-3.md#b210) | Win(2) compare 2 Dec (C1-05) | S–M | WP-T3 |
- | [ ] B212 | **Sales Order: the customer name is not filled from the party and is saved blank.** Desktop fills the name after the code Enter and saves `SL_ORD_DATA.AC_NAME = tAcName.Text` (`TR_SALE_ORD.cs:9118`; SL_ORD_ADJ carries it, `TR_SL_ORD_ADJ.cs:3545`). The web Customer picker has no `resolveTypedCode` (`sales-order/page.tsx:581-589`), so a typed code leaves Customer Name empty and `salesOrder.ts:1020` saves it blank; the Order Cancel list and grid then show an empty Ac Name (`orderCancel.ts:541` copies it). Resolve the typed code on Enter (name from AC_MAST) and default AC_NAME from AC_MAST when blank on save. Verify: Customer `100203` Enter shows `C1 RAMESH`; SL_ORD_DATA and SL_ORD_ADJ AC_NAME = `C1 RAMESH`. Details: [WIN2-BATCH-3 #b212](compare/findings/WIN2-BATCH-3.md#b212) | Win(2) compare 2 Dec (C1-07, C1-11) | S | WP-T3 |
- | [ ] U222 | **Sales Order item row: Enter order and columns differ from the desktop grid.** Desktop order: TagNo, ItCode, Design, Size, Remark box, Pcs, GrWt, stone grid, LsWt, NetWt (filled), RtFix (N), ItRate, ItAmt, LType (G), LbrRate, LbrAmt, OthAmt, DelDate, TotAmt (`TR_SALE_ORD.cs:7894-7900`, `:12005`); DelDate needs 10 characters before the cell is left (silent refusal); Esc goes to the totals panel, first stop the Tax row, then Upi / Cash Amt (the advance). Web short row: Item, Design, Pcs, Gross, Net, Touch, Rate, Labour rate, Net Amt, Remark; LsWt, RtFix, LType, LbrAmt, OthAmt and the line delivery date sit in collapsed sections and the advance is a header box (`sales-order/page.tsx`). Reorder like U209 (Sales). Verify: the same keys visit the same field after each Enter; a blank delivery date keeps the cursor in the cell. Medium. Details: [WIN2-BATCH-3 #u222](compare/findings/WIN2-BATCH-3.md#u222) | Win(2) compare 2 Dec (C1-08) | M | WP-T3 |
- | [ ] G06 | Sales Order         | Linked URD purchase from old gold on a 'T' book (D2); delete removes linked purchase                                                                                                                                    | M    | WP-T3         |
- | [ ] G07 | Sales Order         | Employee field + mandatory; cash received limit; type B; last-year confirm (Q14) (employee-mandatory, type-B and after-closing refusals done in WP-X1; cash limit and the Q14 confirmation remain)                                                                                                                                        | S    | WP-T3         |
- | [ ] G18 | Sales Order (D16)   | Rate-cut postings: one-sided day-book 07 / ledger key 11 against 00008 exactly as the desktop (#269)                                                                                                                    | M    | WP-T3         |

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
You are implementing WP-T3B of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T3B.md (this brief) first.
Work only in this worktree on branch agent/wp-t3b-sales-order.
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour; tick a plan row only when it is fully done and tested.
Do not edit files owned by other work packages; if you must, keep the change minimal and say so in the PR.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
