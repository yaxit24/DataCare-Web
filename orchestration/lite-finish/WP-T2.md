# WP-T2 — Sales Return

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t2-sales-return` (own worktree, from `origin/main`) |
| Port slot | 5 — `PARITY_TEST_PORT=55650`, `PARITY_API_PORT=55651`, `PARITY_WEB_PORT=55652`, `PARITY_TEST_PROJECT=wp-t2` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/salesReturn*`, `saleReturn*`, `txn/sale-return` |
| Closes | B03, B04, B16, U20, U14 (return) + unblocks 3 browser cases, B22, B40, U104, B113, B211, B214, G202, B222, B223 |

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
|  [x] B03 | **Sales Return credit-note print has no lines**: page calls `/api/sales/credit-note` which reads SL_DETL; returns live in SL_DETL_RTN. `/sales-returns/:vchNo/print` is never called.                                                                             | sale-return/page.tsx:767,:781; invoice.ts:38                             | S–M  | WP-T2 |
|  [x] B04 | **Sales Return `RTN_*` header columns not written** (G246): RTN_NET_AMT, RTN_TOT_AMT, RTN_CASH_AMT, RTN_CHQ_AMT, RTN_CARD_AMT, RTN_KASAR_AMT, RTN_BILL_OS. Sales Report's return variant misses web returns; the edit log reads 0. 3 browser cases blocked on it. | TR_SALE_RTN.cs:12707-12809; salesReturn.ts:443/508; salesQuery.ts:59/171 | M    | WP-T2 |
|  [x] B16 | Sales Return: counter code not mandatory on received tags when COUNTER_STK='Y'.                                                                                                                                                                                   | TR_SALE_RTN.cs:12321-12347                                               | S    | WP-T2 |
|  [x] U20 | Sales Return: no print prompt after save.                                                                                                                                                                                                                                                                                                                                                                                 | TR_SALE_RTN.cs:13598                                            | S                               | WP-T2                 |
|  [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return *(done in WP-T2)*, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |
|  [x] B22 | **Sales Return does not write BILL_OS_DATA**: desktop writes one outstanding row when the party is not 00045 and the bill total ≠ 0 (TR_SALE_RTN.cs:13194-13270); web `createSaleReturn` writes none (`salesReturn.ts:683-687`).                                  | verified 30 Nov                                                          | S    | WP-T2 |
|  [x] B40 | **Sales Return opens with a blank date and saves anyway**, with a wrong date: at 00:55 IST on 1 Dec the return of bill 00001 (1 Dec) was stored as 29 Nov, before its own bill (B37). Desktop defaults the voucher date to today. The save message appears far below the fold. | business test 1 Dec | S | WP-T2 |
|  [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return *(done in WP-T2)*, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [ ] B113 | **Other screens still resolve tax by rate** (spec review of #347): Sale Return (`sale-return/page.tsx:240,:392` → `salesReturn.ts:308-312`), Hallmark Sale (`hallmark-sale/page.tsx:71,:153` → `/sales`), Purchase and Purchase Return (`purchase.ts:570`, `purchaseReturn.ts:306` when the Tax Code box is blank). With two tax masters at one rate they are still refused (B100). Send the tax code like Sales does after WP-X1F (shared `SaleTaxField`). *(WP-T5: Hallmark Sale done — the bill tax by its code, and the hallmark charge with its own Hm Tax code and rate (HM_TAX_CODE / HM_TAX_PRC, leg 12 to that code's TAX_AC, GST rows 10/20/30; TR_SALE_HM.cs:13484-13525, :11082-11084; Ac_Ledr.cs:101; Ac_Tax.cs:98-102), Hm Amt derived from the lines (:13833). Sale Return and Purchase remain with WP-T2 and WP-T1.)* | Mac QA 1 Dec | S | WP-T2, WP-T5, WP-T1 |
|  [ ] B211 | **Sales Return always reverses 3% GST; the desktop Sales Return book is tax-free unless the book type is 'T'.** Desktop presets the GST row (tax code 10) only when `FormBookType == "T"` (`TR_SALE_RTN.cs:10017-10030`); the Lite "Sales Return" book 046 is 'F' (the "Credit Note" book 346 is 'T'), so importing the taxed bill 026/00001 shows `Sale Tax 0.00`, Total 64,500.00 and saves no TAX_DATA and no GST ledger leg. Web: Tax % defaults to 3 (`sale-return/page.tsx:240`) and the import takes the bill's rate (`:307`, `salesReturn.ts:784`): SRT/00001 TAX_PRC 3, TAX_AMT 387, TOT_AMT 13,287, 2 TAX_DATA rows, a GST AC_DATA leg. Default the tax from the book type (F or blank: none; T: GST row from the tax list, code 10). **High** (GST register and party ledger differ by 3%). Related B113 (resolve by code). Verify: return 2 g at 450/g in book 046: no GST, no TAX_DATA; the same return in a T book: GST 3%. Details: [WIN2-BATCH-3 #b211](compare/findings/WIN2-BATCH-3.md#b211) | Win(2) compare 2 Dec (C1-05) **Win(2) 2 Dec, Lite:** Win(2) 2 Dec C8 data parity: with the whole bill 026/00005 (64,500) imported, the desktop return is 64,500 untaxed and the web 66,435 with 1,935 GST; the 1,935 is the entire difference of C8 KUMAR's Ledr Report (Cr 74,500.00 desktop, 76,435.00 web) and the web CDNR line 66,435. Evidence: compare/findings/WIN2-BATCH-12.md. | S–M | WP-T2F |
|  [ ] B214 | **Sales Return: every returned line becomes a BAR_DETL row (new serial); a typed untagged item gets a new tag number.** Desktop: item typed, tag blank, last row, new row (col 57 = 'A', `TR_SALE_RTN.cs:3788`) gives `NewTagNo` (`:4596-4604`, `:4666+`) `ORG00001`; save writes SL_DETL_RTN TAG_NO/TAG_SRNO/VCH_SRNO, MAIN_STOCK TR_TYPE I / ITM_SIGN +, one BAR_DATA and one BAR_DETL row (`:13057`, `:13140`). Web: `TAG_NO` `N` (`salesReturn.ts:432, :611`), BAR_DATA and BAR_DETL 0 rows, so the returned piece is not in Tag Stock and cannot be sold or scanned by tag. **High.** Reuse the Tag Opening tag-number generator (B124 prefix rule). Related B16, B04. Verify: return ORG 1 pc 2 g without a tag: BAR_DETL 1 row with the new tag, Tag Stock lists it at 2.000 g. Details: [WIN2-BATCH-3 #b214](compare/findings/WIN2-BATCH-3.md#b214) | Win(2) compare 2 Dec (C1-14) **Win(2) 2 Dec, Lite 046/00003 (C1-20): the desktop writes BAR_DATA 1 row and BAR_DETL one row per Receive row, the sold tag line (`ENTRY_TYPE 'P'`, `ORG00001`) and the tag-less line (`N`) included, with a new VCH_SRNO per row shared by SL_DETL_RTN and MAIN_STOCK (`TR_SALE_RTN.cs:13057-13152, :13895-13952`); the web writes no BAR row and keeps the old tag serial on SL_DETL_RTN / MAIN_STOCK (`salesReturn.ts:434-435, :604-605`). So B214 covers every returned line, not only an item typed without a tag.** | M | WP-T2F |
|  [ ] G202 | Sales Return | **No "items given" grid and no Payment / Received settlement: an exchange needs two vouchers.** The desktop return voucher has a top grid for new items handed out (TagNo, ItCode, Design, Size, Pcs, GrWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt) saved to SL_DETL (ENTRY_TYPE C, stock out) beside the "Receive Item" grid saved to SL_DETL_RTN (`TR_SALE_RTN.cs:12960`, `:13030`, header RTN_* `:12707-12809`), netted in a Payment / Received panel. Desktop 046/00002 (1 pc 4 g out, 1 pc 2 g back, cash 6,450): SL_DATA NET_AMT 6450, RTN_NET_AMT 12900, RTN_TOT_AMT 6450; SL_DETL 1, SL_DETL_RTN 1, MAIN_STOCK 2, AC_DATA 6, ROJ_MEL_DATA 2. Web `sale-return/page.tsx` has only "Returned Items" and a refund block. **High** (the daily jewellery exchange). Verify: repeat the scenario: Net Payment 6,450 and the rows above. Details: [WIN2-BATCH-3 #g202](compare/findings/WIN2-BATCH-3.md#g202) **Win(2) 2 Dec:** | L | WP-T2F |
|  [ ] B222 | **Sales Return: SL_DETL_RTN carries `ENTRY_TYPE 'R'` and no PR_CODE, RATE_TYPE, TAG_TYPE, ITM_REMARK, TAG_LBR_RATE / AMT, TBL_CODE or TOT_AMT.** Desktop writes `ENTRY_TYPE 'P'` (`TR_SALE_RTN.cs:14299`), ITM_REMARK (`:14319`), TAG_LBR_RATE and TAG_LBR_AMT (`:14446-14450`), TOT_AMT (`:14466`), RATE_TYPE (`:14501`), PR_CODE (`:14505`), TAG_TYPE (`:14509`), TBL_CODE from the counter cell, LBR_TYPE from the line. Lite 046/00003 both rows: ENTRY_TYPE `P`, TBL_CODE `001`, LBR_TYPE `G`, TAG_LBR_RATE 450, TAG_LBR_AMT 900, TOT_AMT 12900, RATE_TYPE `G`, TAG_TYPE `G`, PR_CODE `OR`, ITM_REMARK `GOLD ORNAMETNS`. Web `salesReturn.ts:429-492` writes `ENTRY_TYPE 'R'` and the other columns only from `line.in.*`, and the Import carries only item, tag, pcs, gross, net, touch, rate and making (`sale-return/page.tsx:340-352`), so SRT/00003 has them NULL (IT_TYPE probably too: the day-book row shows IT_TYPE `O`, B223). The return print, the Sales Report return variant and the product-wise return graph read these columns. Import the item-master and tag columns with the bill line (and default them from ITEM_MAST / BAR_DETL for a typed line), write `ENTRY_TYPE 'P'`, TOT_AMT = NET_AMT in a book without tax (B211). B04 covers only the RTN_* header. Verify: Lite scenario R3 (046, no tax): each SL_DETL_RTN row has the values above. Evidence: [WIN2-BATCH-7 #c1](compare/findings/WIN2-BATCH-7.md#c1)-21 (`C1-sr-saved-desk.png`, `C1-sr-saved-web.png`) Win(2) 2 Dec C8 data parity: the return import also carries no DESIGN_NO or ITM_SIZE (sale-return/page.tsx:342-350); web SRT/00004 SL_DETL_RTN and MAIN_STOCK are blank where the desktop 046/00004 has D8 and 8 (TR_SALE_RTN.cs:14342, :14350); import them from the bill line. Evidence: compare/findings/WIN2-BATCH-12.md#c8-03. | M | WP-T2F |
|  [ ] B223 | **Sales Return: the day-book rows (ROJ_MEL_DATA) have IT_TYPE `O`, SIGN `+` and extra party and GST rows; the desktop writes the item rows with the item's IT_TYPE and SIGN `-`.** Desktop `SaleReturn_RojMel` (`Ac_Rojmel.cs:584-615`, called at `TR_SALE_RTN.cs:13423`): in a book that is not type T one row per returned line from SL_DETL_RTN, `DR_AMT = NET_AMT`, `IT_TYPE` of the item, `SIGN '-'`, pcs / weights / rate / labour (`:590`), items given as key `04` (`:594`, G202), a party / cheque / card / kasar row only when RTN_BILL_OS, RTN_CHQ_AMT, RTN_CARD_AMT or RTN_KASAR_AMT is non-zero (`:586`, `:596-606`) and a GST row only when TAX_AMT <> 0 (`:608`); a cash refund writes none. Lite 046/00003: 2 rows (DR 12,900 each, IT_TYPE `G`, SIGN `-`, ITM_PCS 1, ITM_GWT 2, ITM_NWT 2, LBR_RATE 450, LBR_AMT 900). Web `salesReturn.ts:640-679` (`buildSaleRojmel(..., false)`) writes SIGN `+`, IT_TYPE from `line.in.itType` (blank after Import, so `O`), no labour columns, a party row `CR 26,574` (IT_TYPE `A`) and a GST row 774 (B211), 4 rows. The Rojmel report's metal in/out columns read IT_TYPE and SIGN, so a return shows the wrong metal direction. Rebuild the rows from `SaleReturn_RojMel` per book type after B43 (ledger layout) and B222 (IT_TYPE). Verify: Lite scenario R3: web ROJ_MEL_DATA 2 rows, IT_TYPE `G`, SIGN `-`. Evidence: [WIN2-BATCH-7 #c1](compare/findings/WIN2-BATCH-7.md#c1)-22 (`C1-sr-saved-desk.png`, `C1-sr-saved-web.png`) | S–M | WP-T2F |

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
