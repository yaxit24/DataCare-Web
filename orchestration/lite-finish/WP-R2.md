# WP-R2 — **(Windows)** RP_ALL family: Sales, Purchase, Approval, Order reports

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-r2-windows-rp-all-family-sales-purchase-app` (own worktree, from `origin/main`) |
| Port slot | 16 — `PARITY_TEST_PORT=55760`, `PARITY_API_PORT=55761`, `PARITY_WEB_PORT=55762`, `PARITY_TEST_PROJECT=wp-r2` |
| Depends on | WP-T2 merged (the return variant reads the RTN_* columns) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/reports/rpAll*`, those pages |
| Closes | B10, G53, G54, G58, G61, B102, B103, U106, U126, U127, U236, U269, U270, U271, U272, U289, U290 |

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
|  [x] B10 | Sales Report session data type A/B not applied (also Purchase and Order reports).                                                                                                                                                                                 | RP_ALL.cs:7572-7945; salesQuery/purchaseQuery/orderQuery                 | S    | WP-R2 |
|  [x] G53 | Sales Report                       | 7 of 13 buttons disabled: Sales Bill, Wh Sales, Cash/Bank Bill, Wh Summ, Emp WhSales, Counter Sales, Labour Work *(WP-R2: all seven run; the bill buttons list the vouchers and print each with its web voucher print, D8, Cash/Bank one print per voucher; desktop-adaptations.md.)*                                                                             | L    | WP-R2 |
|  [x] G54 | Sales / Order Report               | PDF output (grid/CSV/XLSX only today)                                                                                                                                                        | M    | WP-R2 |
|  [x] G58 | Purchase Rpt / Approval Rpt | Print content checks vs desktop report queries (Purchase Rpt PDF columns and totals; AprInOut/AprPan tag footer fields, tag header suppressed); Approval Rpt NULL-tag footer. *(WP-R2: the printed decimals and the HuId print were split off to G61.)* | S    | WP-R2 |
|  [ ] G61 | *(Left (20 Dec, owner): both parts need a desktop print (K04): Approval Rpt printed decimals (part 1) and the HuId number format check (part 2 is built).)* Approval Rpt / HuId | *(WP-R2F: part (2) done: the HuId PDF now prints the `TagHuIdRpt` layout from `TagHuIdRpt.xml` Section3-14: its own columns, `PR_NAME` / `GR_NAME` headers, caption-less group footer, `TOTAL :` product and report footers; tests `inventoryReportResiduals.test.ts`, `reportPdf.test.ts`. The number format of the `.rpt` is binary, so verify against a desktop print (K04). Part (1), the Approval Rpt printed decimals, stays open: it needs a desktop run, K04.)* Split from G58 (WP-R2). (1) Approval Rpt printed decimals: `extraction_output/rpt_xml/Apr*.xml` carry no number format and the `.rpt` files are binary (Q08), so the web prints 3/2/0 places (D19) and the browser case `output.numeric-display-precision` stays blocked until a desktop run (K04). (2) HuId print: BtnPrint stages TAG_STOCK_PRINT and opens TagHuIdRpt (RP_HUID.cs:2189-2240): groups PR_CODE then GR_CODE, TagNo, Pcs, Gr Wt, Net Wt, HuId1-4 with their weights, group and product "TOTAL :" and a report total (TagHuIdRpt.xml); the web HuId export prints the screen grid instead. | S | WP-R2F (Windows) |
|  [x] B102 | Sales Report **Item Wise** and **Group Sales** refuse valid City and Area filters (desktop applies them, RP_ALL). | Mac QA 1 Dec | S | WP-R2 |
|  [x] B103 | Purchase Rpt **Group Purc** refuses valid City and Area filters. | Mac QA 1 Dec | S | WP-R2 |
|  [x] U106 | Purchase Rpt: the desktop's report buttons and Cancel/Exit flow are replaced by one dropdown and Run. | Mac QA 1 Dec | S | WP-R2 |
|  [x] U126 | Sales Report, Approval Rpt and Order Report: data cells flex-wrap out from under their column headers. | Mac QA 1 Dec | S | WP-R2 |
|  [x] U127 | Order Report: mnemonic markers print literally and the Alt shortcuts do nothing. | Mac QA 1 Dec | S | WP-R2 |
|  [x] U236 | *(WP-R2F: the grid and its Total row show Pcs and Qty as whole numbers, weights keep three decimals; `RP_HUID.cs:2068-2078`. Case `huid-report.output.pcs-qty-whole-numbers`, `inventoryReportResiduals.test.ts`.)* **HuId Report: Pcs and its Total print with three decimals (`1.000`, `3.000`); the desktop grid shows whole numbers.** Desktop `GridView1` shows stored values and sums Qty and Pcs with format `{0}` (`RP_HUID.cs:2068-2078`): Pcs `1`, footer `2` (`C7-huid-stocktag-year-desk.png`). Web: `reports/huid/HuidGrid.tsx:19-27` prints every value as the server returns it, so the numeric(x,3) Pcs column reads `1.000` and the total `3.000`, like a weight. Show Pcs (and Qty) as whole numbers in the grid and its Total row; the weight columns keep the stored three-decimal scale (web-wide weight format, D19). Verify: HuId Report, In Tag, three tags: Pcs 1, 1, 1 and Total 3. Evidence: [WIN2-BATCH-5 #c7](compare/findings/WIN2-BATCH-5.md#c7)-10 (`C7-huid-stocktag-year-desk.png`, `C7-r2-huid-in-tag-web.png`) | S | WP-R2F (Windows) |
|  [x] U269 | **Order Report, Order Adjust: order number, date and name print inside the Band column; Order No / Order Date / Name stay empty** (final QA Q5-01): desktop columns Order No, Order Date, Name, Order Adv, Order Adjust, Panding Amt per order (RP_ALL.cs:8501-8566, OrdAdvAdj.rpt); web `rpAll/orderLayouts.ts:146-160` puts them in the group label. **Done (WP-u6):** the OrdAdvAdj order band prints VCH_NO, VCH_DATE, AC_NAME in the Order No / Order Date / Name cells with a blank Band cell (`labelInColumns` on the group, `RpAllGroup.cells`; screen, CSV, Excel, print). Tests: `rpAllOrder.test.ts`, `rpAllOrder.db.test.ts`, browser `order-report` adjust cases (`adjustRow`). | [WIN2-QA-3 Q5-01](compare/findings/WIN2-QA-3.md), `Q-order-order-adjust-viewer-desk.png`, `Q-order-4-web.png` *(Win(2) workflow W1: Order Adjust figures match the desktop after an order > sale chain; the layout (still open) unchanged.)* *(Win(2) round 7: PASS.)* | S | WP-R2 |
|  [x] U270 | **Report prints: zero amounts `0.00` on the web, `-` on the desktop** (final QA Q5-02): Purchase Reg (Cash/Card/Kasar), Order Advance (Card/Chq/Old Gold/Old Silver), Sales Item Wise (Other, MRP; dates dd/MM/yy on the desktop), Approval InOut (Panding); same dash-for-zero rule as U244 for Gst prints. **Done (WP-u6):** the .rpt XML does not record Crystal's zero format, so the fields follow the desktop prints: per-band `zeroText` on the RP_ALL column (Purc Reg CASH/CARD/Kasar rows `-`, DATE TOTAL CARD blank and Kasar `-`; Order Advance Card/Chq/OldGold/Old Silver `-`; SalesItem Other `-` rows/bands/Total, MRP blank rows and `-` bands/Total, Bill Date dd/MM/yy; Approval InOut Panding `-` in lines and footers, `0` in the product band). Tests: `rpAllZeroFormat.test.ts`, browser `purchase-report` output, `order-report` advance, `sales-report` further buttons, `approval-report` InOut. Not changed (outside the row): the Purc Reg GRAND TOTAL and the SalesItem item-type band print whole numbers on the desktop. | [WIN2-QA-3 Q5-02](compare/findings/WIN2-QA-3.md), `Q-purch2-purc-reg-viewer-desk.png`, `Q-purch-3-web.png` *(Win(2) round 7: PASS.)* | S | WP-R2 |
|  [x] U271 | **Tag Stock and HuId grids show raw field names as captions** (final QA Q5-03): web `VchTyp`, `TagNo`, `NetWt`, `LcCode` (`reports/tagStockColumns.ts:33-60`, `huidTagReport.ts:485`); desktop `Vch Typ`, `Tag No`, `Net Wt`, `Lc Code`; in screen, CSV and Excel. **Done (WP-u6):** `gridCaption` splits the alias into words as the DevExpress grid does (`Vch Typ`, `Net Wt`, `Lc Code`, `Hu Id2`; `Grwt`, `Lbrprc` stay) for every Tag Stock and HuId grid column, so screen, CSV, Excel and grid print agree; the Tag Less 2 Time grid (DGV_ADJUST) and the Crystal prints keep their own captions. Tests: `tagStock.routes.db.test.ts`, `tagStockChecks.db.test.ts`, browser `tag-stock`, `huid-report`, `tag-cancel`, `tag-opening`, `stock-report` header reads. | [WIN2-QA-3 Q5-03](compare/findings/WIN2-QA-3.md), `Q-tag-in-tag2-after-desk.png`, `Q-tag-2-web.png` *(Win(2) round 7: PASS on screen (CSV / Excel not read).)* | S | WP-R2 |
|  [x] U272 | **Approval Rpt, Order Report, Sales Report filters: a typed code shows no name** (final QA Q5-04): desktop fills the name box beside every code box (Pr Code `OR` gives `ORNAMENTS`, Lc Code `00 H/O MAIN BRANCH`) and moves on; web shows no name and F1 opens nothing on these three screens (Purchase Rpt does open its help). **Done (WP-u6):** each code box on the three screens has a read-only name box (`<label> Name`) beside it, filled on Enter and, for lc Code, at open (RP_ALL.cs:6590-6603 tLcName = MLc_Name; :7247-7254, :7346-7353, :7432, :9215-9222). F1 not claimed (the desktop showed none). Tests: browser `order-report` entry/lookup, `sales-report` entry/lookup, `approval-report` lookups. | [WIN2-QA-3 Q5-04](compare/findings/WIN2-QA-3.md), `Q-apprf-1-desk.png`, `Q-approval-2-web.png` *(Win(2) round 7: PASS.)* | S | WP-R2 |
|  [ ] U289 | **Ledger drill-down Print (AcLedger): with only an opening balance the columns shift left** (V13-03, next to G117). | [WIN2-VERIFY-7 V13-03](compare/findings/WIN2-VERIFY-7.md) *(Win(2) round 7: PASS.)* | S | WP-R2 |
|  [ ] U290 | **Tag Stock prints title `As on Date <From> To <To>`; the running desktop prints `As on Date <To>`** (V13-04, next to G121 / G122; RP_TAG.cs:8589 with CRYSTAL_RPT O). | [WIN2-VERIFY-7 V13-04](compare/findings/WIN2-VERIFY-7.md) *(Win(2) round 7: PASS: As on Date <To>.)* | S | WP-R2 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55760'; $env:PARITY_API_PORT='55761'; $env:PARITY_WEB_PORT='55762'; $env:PARITY_TEST_PROJECT='wp-r2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55761"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-R2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-R2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-R2.md (this brief) first.
Work only in this worktree on branch agent/wp-r2-windows-rp-all-family-sales-purchase-app; use port slot 16 (PARITY_TEST_PORT=55760, API 55761, web 55762).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
