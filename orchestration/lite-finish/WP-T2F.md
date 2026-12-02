# WP-T2F — Sales Return follow-up (after merged WP-T2)

Split from WP-T2 by the Windows main agent on 2 December 2026 to run in parallel. The plan is the source of truth; if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t2f-sales-return-follow-up` (own worktree, from `origin/main`) |
| Port slot | `PARITY_TEST_PORT=55990`, `PARITY_API_PORT=55991`, `PARITY_WEB_PORT=55992`, `PARITY_TEST_PROJECT=wp-t2f` |
| Files you own | `modules/sales/salesReturn*`, `saleReturn*`, `txn/sale-return`, their tests |
| Closes | B211, B214, G202 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

WP-T2 merged on 2 December (#355). These rows were added after it. B211 mirrors B210 (Sales Order tax-free unless the book type is T), so read the book-type rule once.

The rows as they stand in the plan (read the full row there, with its evidence):

- | [ ] B211 | **Sales Return always reverses 3% GST; the desktop Sales Return book is tax-free unless the book type is 'T'.** Desktop presets the GST row (tax code 10) only when `FormBookType == "T"` (`TR_SALE_RTN.cs:10017-10030`); the Lite "Sales Return" book 046 is 'F' (the "Credit Note" book 346 is 'T'), so importing the taxed bill 026/00001 shows `Sale Tax 0.00`, Total 64,500.00 and saves no TAX_DATA and no GST ledger leg. Web: Tax % defaults to 3 (`sale-return/page.tsx:240`) and the import takes the bill's rate (`:307`, `salesReturn.ts:784`): SRT/00001 TAX_PRC 3, TAX_AMT 387, TOT_AMT 13,287, 2 TAX_DATA rows, a GST AC_DATA leg. Default the tax from the book type (F or blank: none; T: GST row from the tax list, code 10). **High** (GST register and party ledger differ by 3%). Related B113 (resolve by code). Verify: return 2 g at 450/g in book 046: no GST, no TAX_DATA; the same return in a T book: GST 3%. Details: [WIN2-BATCH-3 #b211](compare/findings/WIN2-BATCH-3.md#b211) | Win(2) compare 2 Dec (C1-05) | S–M | WP-T2 |
- | [ ] B214 | **Sales Return: a returned item typed without a tag becomes a new tag on the desktop (BAR_DATA, BAR_DETL, tagged MAIN_STOCK); the web keeps `N` and writes no BAR rows.** Desktop: item typed, tag blank, last row, new row (col 57 = 'A', `TR_SALE_RTN.cs:3788`) gives `NewTagNo` (`:4596-4604`, `:4666+`) `ORG00001`; save writes SL_DETL_RTN TAG_NO/TAG_SRNO/VCH_SRNO, MAIN_STOCK TR_TYPE I / ITM_SIGN +, one BAR_DATA and one BAR_DETL row (`:13057`, `:13140`). Web: `TAG_NO` `N` (`salesReturn.ts:432, :611`), BAR_DATA and BAR_DETL 0 rows, so the returned piece is not in Tag Stock and cannot be sold or scanned by tag. **High.** Reuse the Tag Opening tag-number generator (B124 prefix rule). Related B16, B04. Verify: return ORG 1 pc 2 g without a tag: BAR_DETL 1 row with the new tag, Tag Stock lists it at 2.000 g. Details: [WIN2-BATCH-3 #b214](compare/findings/WIN2-BATCH-3.md#b214) | Win(2) compare 2 Dec (C1-14) | M | WP-T2 |
- | [ ] G202 | Sales Return | **No "items given" grid and no Payment / Received settlement: an exchange needs two vouchers.** The desktop return voucher has a top grid for new items handed out (TagNo, ItCode, Design, Size, Pcs, GrWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt) saved to SL_DETL (ENTRY_TYPE C, stock out) beside the "Receive Item" grid saved to SL_DETL_RTN (`TR_SALE_RTN.cs:12960`, `:13030`, header RTN_* `:12707-12809`), netted in a Payment / Received panel. Desktop 046/00002 (1 pc 4 g out, 1 pc 2 g back, cash 6,450): SL_DATA NET_AMT 6450, RTN_NET_AMT 12900, RTN_TOT_AMT 6450; SL_DETL 1, SL_DETL_RTN 1, MAIN_STOCK 2, AC_DATA 6, ROJ_MEL_DATA 2. Web `sale-return/page.tsx` has only "Returned Items" and a refund block. **High** (the daily jewellery exchange). Verify: repeat the scenario: Net Payment 6,450 and the rows above. Details: [WIN2-BATCH-3 #g202](compare/findings/WIN2-BATCH-3.md#g202) | L | WP-T2 |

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
You are implementing WP-T2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T2F.md (this brief) first.
Work only in this worktree on branch agent/wp-t2f-sales-return-follow-up.
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour; tick a plan row only when it is fully done and tested.
Do not edit files owned by other work packages; if you must, keep the change minimal and say so in the PR.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
