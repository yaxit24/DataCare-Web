# WP-T3 — Sales + Sales Order

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t3-sales-sales-order` (own worktree, from `origin/main`) |
| Port slot | 6 — `PARITY_TEST_PORT=55660`, `PARITY_API_PORT=55661`, `PARITY_WEB_PORT=55662`, `PARITY_TEST_PROJECT=wp-t3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/sales.ts`, `salesOrder*`, `txn/sales`, `txn/sales-order` |
| Closes | B13, B14, G06, G07, G18, U14 (order), B25, B26, B27, B29, U25, B35, B36, B38, U104, B114, G104, G105, B119, B120, B122, U118, U119, U120, U121, G107, G108, B128, U209, U210 |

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
|  [ ] G07 | Sales Order         | Employee field + mandatory; cash received limit; type B; last-year confirm (Q14) (employee-mandatory, type-B and after-closing refusals done in WP-X1; cash limit and the Q14 confirmation remain)                                                                                                                                        | S    | WP-T3         |
|  [ ] G18 | Sales Order (D16)   | Rate-cut postings: one-sided day-book 07 / ledger key 11 against 00008 exactly as the desktop (#269)                                                                                                                    | M    | WP-T3         |
|  [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |
|  [ ] B25 | **Sale line `TOT_AMT` excludes GST**: on every compared line the desktop's `SL_DETL.TOT_AMT` is exactly 1.03 × the web's (line total including 3% GST, TR_SALE.cs:15436 from grid column 35); ledger postings agree, but reports and prints that read `SL_DETL.TOT_AMT` differ. | replay 30 Nov (36 lines) | S–M | WP-T3 |
|  [ ] B26 | **Sale header `OLD_GL` / `OLD_GL_AMT` stay 0 when old gold is taken** (15 real sales); ledger rows and SL_PR_DETL agree. | replay 30 Nov | S | WP-T3 |
|  [ ] B27 | **Sale stock rows**: `MAIN_STOCK.SR_NO` is 2 higher than the desktop's on 265 rows; `VCH_SRNO` (tag serial) is lost on 3 tagged lines; `KR_NET_WT`/`KR_NWT` differ on 9 lines (≤ 1 g on 5). Check against Sale_Stk (Ac_Stock.cs:98-132) before changing. | replay 30 Nov | M | WP-T3 |
|  [ ] B29 | **Ledger/day-book row shape differs on a few vouchers**: Sales 3 vouchers (3 AC_DATA rows missing + 3 extra) and 10 extra ROJ_MEL_DATA rows; Wholesale 2 AC_DATA missing + 2 extra, 1 extra day-book row; Sales Order 4 extra day-book rows; Contra 1 voucher `CRDR_TYPE`. Compare each with its desktop builder. *(WP-V2: the Contra voucher could not be examined without the real year; hypothesis: a stored blank or odd CRDR_TYPE that the replay's side() normalises to DR. Still open for the Contra part. WP-T4: the wholesale part could not be examined either, without the real year on this machine; the builders follow Ac_Ledr.cs:613-687 and Ac_Rojmel.cs:221-286 condition by condition.)* | replay 30 Nov | M | WP-T3 / WP-T4 / WP-V2 |
|  [ ] U25 | **Columns the web fills that the real 2024-25 data leaves empty**: SL_DETL `ITM_CGST_AMT`/`ITM_SGST_AMT` (TR_SALE never writes them), line `TAX_PRC` (0 on the desktop, 3 on the web, 93 sale and 9 purchase lines), `RATE_WITH` ('' vs 'N'), SL_DATA `LBR_AMT`/`OTH_AMT`, SL_DETL `TBL_CODE`, SL_ORD_DETL `TAG_NO`, MAIN_STOCK `ITM_LOT` (NULL vs '') and, on a purchase, `ITM_DISC` (NULL vs '0'; the Stock check reports both as `minor`). Check each against the current desktop source: align when the source writes something else, otherwise record as a web addition in `desktop-adaptations.md`. | replay 30 Nov | S | WP-T3 (sales), WP-T1 (purchase) |
|  [ ] B35 | **Sales: a scanned tag is priced at Rate 0 although the day's rate is saved.** When the tag has no MRP the desktop reads RATE_MAST.GR_RATE for the item's group on the voucher date (fallback: the loaded rate view) and sets Rate = GR_RATE/10 for gram-wise (RateType G), ×10 for K, as-is for 1 (TR_SALE.cs:12545-12575; item path :12854-12870). Web `applySaleTagPick` (lib/lineRecalc.ts:388-407) copies only BAR_DETL.ITM_RATE. A cashier who misses it bills only the making charge. **High.** | business test 1 Dec | S | WP-T3 |
|  [ ] B36 | **Sales: the tag's labour is not carried into the line on scan** (BAR_DETL.LBR_RATE 450 → Making/g blank; also check LBR_PRC, less weight, other amount, MRP against the desktop's tag-scan block around TR_SALE.cs:12500-12545). | business test 1 Dec | S | WP-T3 |
|  [ ] B38 | **Voucher No shows a fixed placeholder, not the next number.** Cash/Bank (`PaymentForm.tsx:281` `placeholder="00001"`) still shows 00001 after receipt 00001 is saved and after reload; Sales shows `auto` and `00001` in two boxes. Desktop shows the book's next number on load and after each save. Check every voucher form. | business test 1 Dec | S | WP-V1 (Cash/Bank done), WP-T3 (Sales) |
|  [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [ ] B114 | Sales approval import (Apr No) drops the labour: the API returns labourRate 500 but no labour type, so Making/g arrives blank (`lib/saleResidual.ts:179`) and the bill loses ₹500/g unless retyped. Desktop copies LBR_PRC, LBR_TYPE, LBR_RATE, LBR_AMT from the approval (TR_SALE.cs:20245-20257). (Tag-scan path is B36.) | Mac QA scenarios 1 Dec | S | WP-T3 |
|  [ ] G104 | Company setup / Sales **Win(2) 1 Dec (C2-02):** when books 043/044 are seeded, BOOK_DETL SR_NO 1 must be the old-gold purchase account: Purc_Ledr posts to the book slot-1 account when ITM_TYPE ≠ 'A' (`Ac_Ledr.cs:395, :410, :414, :419`); web 043 slot 1 is PURCHASE, desktop 00010. | **New companies get no Gold/Silver URD purchase books and no tax ('T') purchase book, so old gold cannot be taken on a sale** — the Sales "Old Gold purchase…" only says "Create a Gold URD Purchase book… or choose one in Settings" (Settings is not a Lite menu). `seedCompany.ts:239-300` creates SL (T) but not 043/044; PR/PRT have a blank BOOK_TYPE. Desktop always creates and enables books 043/044 (MS_UPDATE.cs:24500-24520) and opens them from the sale (TR_SALE.cs:18993-19060; D2). Seed them (and the tax purchase book the desktop template has) for every new company. **High.** | S | WP-T3 |
|  [ ] G105 | Sales | Ord No (advance): no pending-order F1 help and the open advance is not filled; desktop fills ADV_AMT minus already adjusted and opens a pending-orders list for an unknown number (TR_SALE.cs:7293-7356, help :7299). | S | WP-T3 |
|  [ ] B119 | **Sales: Oth Amt is left out of the on-screen line and bill totals** but the server saves it — SL/00008 showed Total 23,564 / Balance Due 3,514, saved 23,770 / outstanding 3,720. The preview reads a hidden field instead of the grid cell (`sales/page.tsx:381-399` vs `:716`). Desktop adds it into the line amount (TR_SALE.cs:11548). **High.** | Mac QA 1 Dec | S | WP-T3 |
|  [ ] B120 | **Sales: Making/g is charged on net weight although the company labour type is Gross**: 450/g on 6.75 g gross = ₹3,037.50 on the desktop, web charged ₹2,970 and wrote LBR_TYPE 'N' (`lineRecalc.ts:296-304` forces 'N' for typed making). Desktop: a new line takes the company labour type `MsLbrType` (TR_SALE.cs:9135) and computes by it (:11104). **High.** | Mac QA 1 Dec | S | WP-T3 |
|  [ ] B122 | **After Save, Sales and Purchase keep the saved bill loaded in edit mode** — no clear, no next voucher number, no print; the next keystrokes edit the saved bill. Desktop: CLEAR_DATA then BtnPrint_Click (TR_SALE.cs:16263-16264; TR_PURC.cs:13777-13778). **High.** | Mac QA 1 Dec | S | WP-T3, WP-T1 |
|  [ ] U118 | Sales: Enter on Party goes to Apr No and then stays in the approval search box; desktop goes on to the grid's Tag cell (TR_SALE.cs:17835-17843). | Mac QA 1 Dec | S | WP-T3 |
|  [ ] U119 | Sales delete: prompt reads "Delete voucher 00009?" (not the desktop text), no "Delete Success." and focus is lost afterwards (TR_SALE.cs:16299-16392). | Mac QA 1 Dec | S | WP-T3 |
|  [ ] U120 | Sales item grid: 18 headers over 16 cells, so "Total" and "Fine" sit over the wrong columns. | Mac QA 1 Dec | S | WP-T3 |
|  [ ] U121 | (verify) Sales UPI row: typing the account code does not fill the account name. | Mac QA 1 Dec | S | WP-T3 |
|  [ ] G107 | Sales | The grid has no LType / LbrAmt cells, so fixed, per-piece or per-kg labour cannot be entered (TR_SALE.cs:8850-8866). | S | WP-T3 |
|  [ ] G108 | Sales | Employee not defaulted to 001; SL_DATA.EMP_CODE saved blank (desktop defaults it, TR_SALE.cs:14101-14114). | S | WP-T3 |
|  [ ] B128 | **Sales with a bill discount: GST returns contradict the bills.** TAX_DATA.NET_AMT is stored after the discount and DISC_AMT holds the discount again, so GSTR-1 B2CS and HSN disagree with the vouchers (B2CS 485,545 vs 487,045 taxable; HSN 629,789 / 18,893.68 vs 628,289 / 18,848.67). Desktop copies the pre-discount SL_DATA.NET_AMT and DISC_AMT into TAX_DATA (Ac_Tax.cs:92-96) and B2CS subtracts once (RP_GST.cs:2679-2683); after save it spreads header tax and discount to SL_DETL.IT_TAX_AMT / IT_DISC_AMT (TR_SALE.cs:16138-16158, :16168-16187) and HSN uses item amount − item discount (RP_GST.cs:2718-2720, :2945-2964). **High** (statutory returns). **Win(2) 1 Dec: still reproduces** (C1-01): web TAX_DATA SL/00001 = 64000 / 500 / 960 per row, IT_TAX_AMT not spread from the header tax (`salePosting.ts:215-216`). | Mac QA 1 Dec | S | WP-T3, WP-R3 |
|  [ ] U209 | **Sales item row: Enter order and columns differ from the desktop grid.** Desktop order and columns per `TR_SALE.cs:11896-13173` (incl. L Type, Lbr Amt, Tot Amt, stone grid `:8003+`); the web short grid skips them, puts Design/Size/Ls Wt after Rate and Making, and does not show the derived Net Wt (`lineRecalc.ts:153` computes gross minus less). Verify: the desktop key sequence for one tag-less line gives the same focus path and columns. Medium. | Win(2) compare 1 Dec (C1-02) | M | WP-T3 |
|  [ ] U210 | **Sales card/cheque bank account: no help after the amount.** Desktop opens the account help right after the card/cheque amount (`TR_SALE.cs:15036-15042`); the web has a plain text box in the collapsed "Desktop settlement and invoice fields" panel (`sales/page.tsx:989-998`). B17 is the Hallmark Sale twin. Verify: type a card amount, Enter: the account help opens. Medium. | Win(2) compare 1 Dec (C1-03) | S | WP-T3 |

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
