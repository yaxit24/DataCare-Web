# WP-R1 — **(Mac)** Ledger Report, Stock Report, Tag Stock

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-r1-mac-ledger-report-stock-report-tag-stock` (own worktree, from `origin/main`) |
| Port slot | 15 — `PARITY_TEST_PORT=55750`, `PARITY_API_PORT=55751`, `PARITY_WEB_PORT=55752`, `PARITY_TEST_PROJECT=wp-r1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `reports/account-ledger`, `stock-report`, `tag-stock` + their API modules |
| Closes | U07, G50, G51, G52, G55, G56, B111, U114, U115, U128, U129, U234, U235, G203, G204 |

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
|  [ ] U07 | **Report default dates.** Desktop: Ledger From = year opening, To = today (RP_LEDR.cs:4595); Purchase Rpt From = year opening (RP_ALL.cs:7175-7203); Stock, GST, HUID, Sales, Order, Approval already match. Web: Ledger opens blank (`useAccountLedger.ts:44`), Purchase Report today/today (`usePurchaseReport.ts:60`); Cash Bank has no dates (B02). **WP-R1 part done:** Ledger From = the session year's opening date (`YEAR_MAST.OP_DATE`), To = today, from the new `GET /reports/account-ledger/defaults`; Cancel restores them. The Purchase Rpt part (WP-R2) is still open, so the box stays unticked. | verified 30 Nov                                                 | S                               | WP-R1 / WP-R2         |
|  [x] G50 | Ledger Report                      | UI sends only view/acCode/from/to/withZero/fineType; desktop filters Type, Ac Group, Khata, Ref by, City, Area, State, Balance Type, Opening Balance, Half Month, Gold Col (API parses most) **Done (WP-R1):** Type, Ac Group, Khata, Ref by, City, Area, State, With Zero Balance, Opning Balance (what precedes the session year's opening, as the desktop; the summary reads neither date box, RP_LEDR.cs:6408-6426), Vch Summ (the drill-down view; default from `CO_SET.LDR_SUMM`) and Gold Col Show (silver companies, `CO_MAST.METAL_TYPE`); Enter in a selector runs. Balance Type (the one item `Dr`) and Half Month Show belong to Debit Ageing, which Lite and Basic hide (RP_LEDR.cs:4587-4589), so they are not offered (desktop-adaptations.md). | M    | WP-R1 |
|  [ ] G51 | Ledger Report                      | Voucher zoom for all ~25 desktop voucher forms (only Fine Jv zooms); reuse the HUID zoomHandler **Partly done (WP-R1):** `GET /reports/account-ledger/zoom` reuses the shared zoom handler with the ledger family table; double click and Enter on a Detail / Voucher Summary row open the voucher of Sales, Sales Return, Purchase, Purchase Return, Purchase HM, Fine Jv and Tag Transfer books, after the target menu's View right ("You Have No Rights..."). The other families open nothing until their screen reads `?vchNo=&coBook=` (G110). | S–M  | WP-R1 |
|  [ ] G52 | Ledger Report                      | In Out / Ac Sale / Ac Purc; fine prints Gold/Silver; voucher-wise summaries; JmaUdr; OP_LDR ageing union (WP-20 study gaps 1–8) **Open (WP-R1 read it):** the OP_LDR ageing union and Half Month belong to Time Wise, which Lite hides (RP_LEDR.cs:4587-4589), so they do not arise; JmaUdr, Gold and Silver are done (N255). Left: In Out / Ac Sale, Ac Purc, the voucher-wise Gold and Silver summaries and the summary Hz choice (G111). | M–L  | WP-R1 |
|  [ ] G55 | Stock Report                       | LC box; print content per dimension (D8); EMP ISU adjustment (verify) **Partly checked (WP-R1):** the LC box does not arise in Lite (`MsLcBoxShow`, edition E, MS_OPNCOMP.cs:1417-1428); the print title per dimension is in place (RP_STOCK.cs:4029-4051). Not done: the EMP ISU print switch (:4052-4106) and grid adjustment (:4907-4995), which act on `APR_DETL` book EMP ISU rows; no Lite menu writes them and the web writes none, but data imported from an edition with employee issue can hold them; and the print content per dimension (the templates are in `extraction_output/rpt_xml/`). Both are G112. | S–M  | WP-R1 |
|  [x] G56 | Tag Stock                          | Counter print (CntrTagSumRpt / CntrTagStkRpt); Zero Tag Id and Tag Less 2 Time checks **Done (WP-R1):** Counter (`BtnDelete_Click`, RP_TAG.cs:3254-3330): "'Yes' Then Counter Wise Summ Report?" picks CntrTagSumRpt or CntrTagStkRpt, laid out as the templates are (`extraction_output/rpt_xml/CntrTagStkRpt.xml`, `CntrTagSumRpt.xml`: groups, sort and suppress flags); Checks opens Zero Tag Id (RP_TAG.cs:10169-10185, the UNION ALL lists a row that fits both arms twice) and Tag Less 2 Time (:3154-3262) as read-only lists. See desktop-adaptations.md. | M    | WP-R1 |
|  [x] B111 | Ledger Report Detail and Voucher Summary omit the **opening balance row** and leave the opening out of the Dr/Cr footer totals (footer Cr ₹1,965.50 instead of ₹3,199.50; gold 0 instead of 8.370), although Closing includes it (`accountLedgerQueries.ts:374-420`). Desktop inserts an `Op Balance` row and adds the opening to the running Dr/Cr totals (RP_LEDR.cs:7023-7083, :7197-7231; Voucher Summary :7841-7900, :7994-8040). **Done (WP-R1):** the first row of Ledger Detail and Voucher Summary is the `Op Balance` row (Sr 1, the balance before From split into Dr/Cr and metals); the footer Dr/Cr and the closing include it; PDF, Excel and CSV read the same rows. | Mac QA 1 Dec | S | WP-R1 |
|  [x] U114 | Ledger Report "Closing Amt" tile shows a Dr balance as a negative number (-40,000.00) while the grid says 40,000.00 Dr; desktop labels Cr/Dr (RP_LEDR.cs:7038-7042). **Done (WP-R1):** the Opening and Closing tiles read `40.00 Dr` / `1.750 Cr`; gold and silver balances also get their Cr/Dr column in the grid. | Mac QA scenarios 1 Dec | S | WP-R1 |
|  [x] U115 | Ledger Detail's Remark column joins every remark of the voucher, other parties' lines too; desktop shows the voucher's first remark (RP_LEDR.cs:6894, :7178-7181). **Done (WP-R1):** the Remark column shows the voucher's first remark by SR_NO, matched on book, number, year and location. | Mac QA 1 Dec | S | WP-R1 |
|  [x] U128 | Tag Stock (Lite): shows a Location filter that is not available in Lite and leaks the code "scope-mismatch". **Done (WP-R1):** the Location box is gone (the desktop shows it only with `MsLcBoxShow`, MS_OPNCOMP.cs:1417-1428, edition E at the head office) and the screen no longer sends `lcCode`; the print title loses its `Branch - 01` prefix, as on the desktop (RP_TAG.cs:8625). | Mac QA 1 Dec | S | WP-R1 |
|  [x] U129 | Stock Report opens without focus on From (desktop focuses the from-date). **Done (WP-R1):** the cursor opens in From (RP_STOCK.cs:3717, :4262). | Mac QA 1 Dec | S | WP-R1 |
|  [ ] U234 | **Ledger Report, Voucher Summary: the web repeats a "Party Name" column that the desktop hides.** Desktop `DGV_VCH_FILL` adds "Party Name" and sets it invisible (`RP_LEDR.cs:7759-7760`), so the Voucher Summary reads Sr, Book, VchNo, Date, Cr Amt, Dr Amt, Bal Amt, CrDr, gold and silver groups, Remark; Ledger Detail keeps the column visible (`:6932`, the counter account). Web: one `DetailGrid` renders both views and always shows `Party Name` (`reports/account-ledger/AccountLedgerGrid.tsx:127, :167`, routed from `:16-34`), so every Voucher Summary row repeats the selected account (C1 RAMESH x 7) and the amounts move right. Hide the column when `result.view === 'voucher-summary'` (also in the CSV / Excel / PDF of that view if they list it). Verify: Voucher Summary for any party: header Sr, Book, Vch No, Date, Cr Amt, Dr Amt, Bal Amt ..., no Party Name; Ledger Detail still has it. Evidence: [WIN2-BATCH-5 #c7](compare/findings/WIN2-BATCH-5.md#c7)-01 (`C7-ledger-vchsumm-c1ramesh-desk.png`, `C7-r2-ledger-voucher-summary-c1ramesh-web.png`); spec [spec C7-ledger-report.md](compare/findings/specs/C7-ledger-report.md) | S | WP-R1 (follow-up) |
|  [ ] U235 | **Stock Report, InOut: the item picker has no "All" button.** Desktop `PnlIt` has All, Ok and Cancel under `DGV_ITM` (`RP_STOCK.cs:2182`); All ticks every row (`BtnAll_Click`, `:6061-6071`), Ok with none ticked says `Item Selection Not Done...` (`:5924-5942`), then the Stock Ledger Report for the ticked items opens. Web: `reports/stock-report/ItemPicker.tsx:11-42` has Ok and Cancel only (the Ok message already matches), so ticking every gold item takes one click per item. Add an All button beside Ok and Cancel that ticks every row (pressing it again leaves them ticked, as the desktop does). Verify: Stock Report, Item Type Gold, InOut, All: every box ticked; Ok opens the item ledger of all items. Evidence: [WIN2-BATCH-5 #c7](compare/findings/WIN2-BATCH-5.md#c7)-08 (`C7-stock3-inout-after-desk.png`, `C7-stock-inout-web-web.png`, `C7-r2-stock-inout-none-web.png`) | S | WP-R1 (follow-up) |
|  [ ] G203 | Ledger Report | **Opens on a ready Account Summary with a live name Search; the web opens empty and needs Run.** Desktop: `RP_LEDR_Activated` runs `AcSumm()` whenever the form shows the summary (`RP_LEDR.cs:6381-6401`, query `:6403-6436`, rows up to today), focus starts in `tSearch` ("SEARCH RECORD") which narrows the grid by name while typing (`tSearch_TextChanged :5682-5778`; a second box `tSerchAll` "Ac Or Mobile" also searches), Down moves into the grid (`:6076-6093`) and Enter opens that account's Ledger Detail with From = year opening, To = today (`:8216`, `:4595-4596`). Web: `account-ledger/useAccountLedger.ts:173-178` loads only the defaults on mount, the summary runs only from Run / Enter in a selector (`page.tsx:119, :213, :234`), there is no search box and no initial focus, so a party is reached only through Ledger Detail and the Account box (about 10 keys against 3). Run the Account Summary once the defaults are in, add a Search box first in tab order that filters the rows by name or mobile (starts with, case-insensitive) while the totals stay global, and make Down / Enter from it open that account's Ledger Detail. Verify: open the screen: summary without Run; type `C1 R`: one row; Down, Enter: detail of C1 RAMESH, From 01/04 of the year, To today. Evidence: [WIN2-BATCH-5 #c7](compare/findings/WIN2-BATCH-5.md#c7)-02 (`C7-ledger-open-desk.png`, `C7-ledger-search-desk.png`, `C7-ledger-detail-desk.png`, `C7-r2-ledger-open-web.png`); spec [spec C7-ledger-report.md](compare/findings/specs/C7-ledger-report.md) | M | WP-R1 (follow-up) |
|  [ ] G204 | Tag Stock | **Counter print (No, detail): the web adds an unlabelled sums line under each tag line; the desktop prints none.** Desktop `CntrTagStkRpt` for two tags of one item: tag lines, `ORNAMENTS TOTAL :`, one unlabelled counter line, `TOTAL :` (`C7-tag3-counter-no-viewer-desk.png`; button `BtnDelete_Click`, `RP_TAG.cs:3254-3330`). Web: `modules/reports/tagStockCounterPrint.ts:213` prints the template's Section10 sums (Item Pcs, Gross, Net, no label) after every tag, so ORG000001 is followed by a second line `1 / 5.250 / 0.000` (`C7-r2-tag-counter-dismiss-popup-web.png`). In `CntrTagStkRpt.xml` Section10 is the first group footer of TBL_CODE, PR_CODE, IT_CODE, TAG_NO (`extraction_output/rpt_xml/CntrTagStkRpt.xml:228-232, :738`), most likely the TagNo footer, and the desktop output shows it hidden: find the suppress condition (formula or `@` field) and drop the line in the detail print (the summary print has the product line instead). Title (`From ... To ...`, the N path) and the missing company address line are recorded adaptations (`desktop-adaptations.md` Tag Stock), not part of this row. Verify: Counter, Cancel (detail) with two tags of one item: tag lines, product total, one unlabelled counter line, TOTAL, as the desktop. Evidence: [WIN2-BATCH-5 #c7](compare/findings/WIN2-BATCH-5.md#c7)-11 (`C7-tag3-counter-no-viewer-desk.png`, `C7-tag3-counter-yes-viewer-desk.png`, `C7-r2-tag-counter-dismiss-popup-web.png`, `C7-r2-tag-counter-accept-popup-web.png`) | S | WP-R1 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55750'; $env:PARITY_API_PORT='55751'; $env:PARITY_WEB_PORT='55752'; $env:PARITY_TEST_PROJECT='wp-r1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55751"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-R1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-R1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-R1.md (this brief) first.
Work only in this worktree on branch agent/wp-r1-mac-ledger-report-stock-report-tag-stock; use port slot 15 (PARITY_TEST_PORT=55750, API 55751, web 55752).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
