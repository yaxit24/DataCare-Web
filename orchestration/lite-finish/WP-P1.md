# WP-P1 — **(Windows)** Print content parity (D8): purchase/sales-return/order/Wh variants, master prints, Tag Print labels

Wave 3 — prints, restore, share (3 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-p1-windows-print-content-parity-d8-purchase` (own worktree, from `origin/main`) |
| Port slot | 21 — `PARITY_TEST_PORT=55810`, `PARITY_API_PORT=55811`, `PARITY_WEB_PORT=55812`, `PARITY_TEST_PROJECT=wp-p1` |
| Depends on | WP-T1, WP-T2, WP-T3 and WP-T4 merged ([`ORDER.md`](ORDER.md)) |
| Files you own | (see scope) |
| Closes | G04, G08, G10, G14, G29, G30, B116, G106, B132, B133, B134, B135, B136, B216, U232 |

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
|  [ ] G04 | Purchase            | Print variants: PurcBillA4, PurcBillA4Gst, OldItmSaleVch, KrRecVch; duplicate print                                                                                                                                     | M    | WP-P1         |
|  [ ] G08 | Sales Order         | Order print: old-item (SL_PR_DETL) section                                                                                                                                                                              | S    | WP-P1         |
|  [ ] G10 | Sales Return        | Print variants SalesRtnA4Gst / SalesRtnA4 (after B03)                                                                                                                                                                   | M    | WP-P1         |
|  [ ] G14 | Wh Sales            | Print file choice: `PrintVchSet()` fills `cboPrintfile` from PRINT_MAST on load and prints that layout (TR_WH_SALE.cs:11929-11990, :13751-13805); web prints a fixed HTML. Reuse `salePrintChoice.ts`. Duplicate print. | S–M  | WP-P1         |
|  [ ] G29 | Tag Print                          | Crystal label positions/fonts; physical printer acceptance (K03)                                                                                                                     | M    | WP-P1 |
|  [ ] G30 | Party, Address, Employee, Tax, Group | Master prints (AcMast, PartyMast, EmpMast, TaxMast, GroupMast) as web layouts from the desktop report queries (D8)                                               | M (all five) | WP-P1         |
|  [ ] B116 | Sales invoice PDF: the HSN tax summary prints the taxable value **before** the bill discount (90,000) while tax and TAX_DATA use 89,000. Desktop taxes net minus discount (TR_SALE.cs:19202). | Mac QA scenarios 1 Dec | S | WP-P1 |
|  [ ] G106 | Sales print | (verify) The bill shows neither the customer's opening/closing balance (desktop passes OpAmt/ClAmt, TR_SALE.cs:16503-16507) nor the settlement lines (cash, card, order advance, kasar, balance due). The SalesBillHzGST.RPT layout is not in the repository; confirm the lines from the report fields. | S | WP-P1 |
|  [ ] B132 | Sales print — item identity and amount columns do not match the desktop invoice. Web: The row says only `K1G1` and the columns are Rate ₹6,500.00, Making ₹4,500.00 and Taxable ₹69,500.00. It never prints tag `K1TG01`, item name `K1 GOLD ITEM`, or the base item amount ₹65,000.00. It also substitutes its own invoice footer wording for the desktop footer. Desktop: The selected sales report is printed for the exact company/location/year/book/voucher and receives the opening and closing balances (`TR_SALE.cs:16435-16506`). Its row is `TAG_NO + " - " + ITEM_MAST.IT_NAME`, then Rate, `SL_DETL.ITM_AMT`, Other Charge (`LBR_AMT + OTH_AMT`) and `SL_DETL.NET_AMT` (`web/apps/api/report-specs/SalesBillA4Gst.spec.json:623-647,720-798,1748-1751,1784-1787`). The footer says `Terms & conditi | Mac QA K5 1 Dec | S | WP-P1 |
|  [ ] B133 | Purchase Rtn print — a non-tax return is rendered with the wrong report fields. Web: The print always uses a GST-invoice-shaped table: Description, HSN, Pcs, Gross Wt, Net Wt, Rate, Making and Taxable, followed by an HSN tax summary. It omits Touch %, West %, Fine Wt, Receive Amt, voucher description, kasar, outstanding, and opening/closing money, gold and silver balances. The alrea Desktop: A Purchase Return whose book type is not `T` selects `PrRtnBill`, applies the voucher key, and passes opening/closing money and metal balances (`TR_KR_ISU.cs:5466-5474,5517-5533`). `PrRtnBill` orders its columns as Item Name, Pcs, Gr Wt, Net Wt, Touch %, West %, Fine Wt, Rate and Amount, then prints Receive Amt, Vch Desc, Kasar, Outstanding and the balances (`web/apps/api/report-specs/PrRtnBill.spec.json:299-386,697- | Mac QA K5 1 Dec | S | WP-P1 |
|  [ ] B134 | Cash/Bank prints — receipts are merged and the displayed total does not equal the rows. Web: All four documents use generic `RECEIPT VOUCHER` / `PAYMENT VOUCHER` titles and omit `Amt Bal` and `Net Due Amount`. RCT merges payments from two different parties into one receipt. Its displayed rows are ₹1,000.00 and ₹500.00, but the table says Total ₹1,502.50 because it adds row 1's separately di Desktop: Cash/Bank selects `CashBankBill` or `CashBankBillAc`, filters the exact voucher, and passes `CustOpAmt` and `CustClAmt` (`TR_CASH.cs:3251-3288,3325-3335`). The report title is `BOOK_DATA.BOOK_NAME`; it prints `Amt Bal`, `REC_AMT`, `Net Due Amount` and `IT_DESC` (`web/apps/api/report-specs/CashBankBill.spec.json:48-55,186-229,288-319,343-380`). Its voucher group includes `SR_NO`, and words are based on that row's `REC **High.** | Mac QA K5 1 Dec | S | WP-P1 |
|  [ ] B135 | Contra print — debit/credit order and content differ from ContraBill. Web: The table is `Sr / Account / Description / Dr / Cr`, followed by Dr/Cr totals, amount in words, an `Authorised Signatory` footer and a new declaration. The first account therefore appears under Dr before Cr, and the desktop's `Party signature.` / `signature.` labels are gone. Desktop: Contra selects `ContraBill` for the exact voucher (`TR_CONTRA.cs:2996-3026,3061-3069`). The report order is `Party Name / Cr Amount / Dr Amount`; each narration is a second detail band under its party. It contains no serial column, total row, amount-in-words block or declaration, and its footer prints `For`, `Party signature.` and `signature.` (`web/apps/api/report-specs/ContraBill.spec.json:193-218,241-283,345-377`) | Mac QA K5 1 Dec | S | WP-P1 |
|  [ ] B136 | Sales Order print — blank address formulas render as literal zeroes. Web: The company block contains a standalone `0`; the party block contains two more `0` lines. These are visible operator-facing address values. Desktop: A detailed order selects `OrderBill` (`TR_SALE_ORD.cs:9815-9817,9890-9904`). Its address fields are string formulas: party address 1 + address 2, party address 3 + city, and analogous company/location address strings (`web/apps/api/report-specs/OrderBill.spec.json:225-252,537-546,654-662,1699-1708,1735-1750`). Empty strings may leave separators or blank lines, but the report does not calculate numeric zeroes. | Mac QA K5 1 Dec | S | WP-P1 |
|  [ ] B216 | **Tag Print: a new company has no PRINT_MAST label files, so the Print file Name list is empty and Print answers "Unknown print file:".** Desktop: Load lists the company's `PRINT_MAST` rows of type TAG (QR when QR_CODE_GEN is on) and selects the one marked `PRINT_SET_A = 'Y'` (`UT_TAG_PRINT.cs:4925-4957`); Print sends that file to Crystal (`:5209`). A desktop company has the rows from its template (TAG BarPrint10 Y, BarSatoPrint N, QR QrPrint10 Y, SALES SalesBillA4Gst / SalesBillA4 / SalesBillVr / SalesBillHz, WH SALES WhSalesBill, RATE CUT RateCutItmBill; listed in `docs/master-parity-plan-2026-09-29/evidence/audit-2026-10-01/desktop-conventions.json`; `MS_UPDATE.cs:21754` QR, `:22582-22606` SALES, `:29107` WH SALES, `:29115` RATE CUT) and a year create copies them (`MS_YEAR.cs:1546-1547, :1585-1586`). Web: `tagPrintSetup` reads PRINT_MAST (`tagPrintScreen.ts:150-175`) and refuses a name it does not hold (`:200`, `:537`), but nothing inserts rows for a new company (`seedCompany.ts` has none; `companyClone.ts:385` only clones): count 0, so the box is empty and Print is refused. The same table feeds the Sales print choice (`salePrintChoice.ts:70`), Tag Opening label print (`tagOpeningPrint.ts:176`) and the RP_ALL sales layouts (`salesMoreQuery.ts:180`); `orchestration/work/TEMPLATE-MASTERS.md:27` ("0 seeded, desktop-only") is out of date. Seed the nine default rows with every new company, and with the company clone / year create as the desktop does, so Tag Print opens with `BarPrint10` selected; keep `Unknown print file:` for a name not in the list. The web has no own layout for `BarSatoPrint`; it prints with the BarPrint10 layout (`tagPrint.ts:353-359`), acceptable. Verify: create a company; Other > Tag Print shows `BarPrint10`; load an Only Tag Entry voucher and Print: the label sheet opens, no red line. Coordinate the `seedCompany.ts` edit with G201 / G104 (WP-T3). Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-13 (`C4-tp-open-desk.png`, `C4-tp-loaded-desk.png`, `C4-tp3-open-web.png`, `C4-tp3-print-web.png`) | M | WP-P1 |
|  [ ] U232 | **Tag Print: Save without Hm Id Update and Delete show web-made messages; the desktop does nothing.** Desktop: `BtnSave_Click` returns at once unless `Hm Id Update` is ticked (`UT_TAG_PRINT.cs:5073-5078`); `BtnDelete_Click` is empty (`:5097-5099`). Web: `Save writes the Hm Id data only; tick Hm Id Update to change it.` and `Delete does nothing on this screen.` (`tag-print/page.tsx:45, :47`, used `:621, :1022`), kept on purpose per the page's header comment (`:34-38`) but not recorded in `desktop-adaptations.md`. Remove both messages (the click does nothing visible), or record them as an adaptation and close this row. Verify: with a voucher loaded, Save and Delete leave the screen unchanged. Evidence: [WIN2-BATCH-4 #c4](compare/findings/WIN2-BATCH-4.md#c4)-14 (`C4-tp2-save2-desk.png`, `C4-tp2-delete2-desk.png`, `C4-tp3-save-web.png`, `C4-tp3-delete-web.png`) | S | WP-P1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55810'; $env:PARITY_API_PORT='55811'; $env:PARITY_WEB_PORT='55812'; $env:PARITY_TEST_PROJECT='wp-p1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55811"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-P1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-P1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-P1.md (this brief) first.
Work only in this worktree on branch agent/wp-p1-windows-print-content-parity-d8-purchase; use port slot 21 (PARITY_TEST_PORT=55810, API 55811, web 55812).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
