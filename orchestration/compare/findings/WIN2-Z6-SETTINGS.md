# Win(2) lane Z6: Settings (Mac's order, 31 Dec)

Light lane, source only: no browser, no server, no DB run. Web `origin/main` d9404d051 (O1 Settings #702/#704). Desktop:
the NextDm (Lite) copy `unified/src/csharp_nextdm/DataCareNext/`; "csharp" below means the other copy `unified/src/csharp/`.

Where the settings live:

- Web: the Settings page `web/apps/web/app/(app)/company/settings/page.tsx` posts `/shop-settings`, which goes through
  `shopSettings.ts` and then `settings/settings.ts saveSettings`. A blank choice ("(not set)") is stored as null
  (`settings.ts:94-95`). Screens read the values through `GET /settings` (`lib/companySettings.ts`, cached; the page clears
  the cache after a save, `page.tsx:75`) or on the server through `shared/settingsBehavior.ts` or a direct `CO_SET` /
  `CO_SET_NEW` select.
- Desktop: `MS_OPNCOMP.cs` loads each column into a `DC_Main.Ms*` variable when the company opens and replaces a blank with
  a default. They are edited in UT_SETTING, UT_SETTING_MAIN and UT_SET_ADMIN.

## 1. The ten settings

| # | Setting (desktop variable, blank default) | Desktop: where it is read and what it changes | Web: where it is read | Verdict per screen / print |
|---|---|---|---|---|
| 1 | `CO_SET_NEW.PRINT_FORM_BTN` (MsPrintFormBtn, blank→E `MS_OPNCOMP.cs:1167-1170`; edited `UT_SETTING_MAIN.cs:8637-8645`) | `MS_PRINT.cs:398-411, :556-568`: the Print Menu button that has the focus first (P Print, V View, anything else Exit). Used by every form that opens MS_PRINT. | `components/PrintMenuButtons.tsx:12-17` → the shared `PrintMenu` (`WholesalePrintBar.tsx:165`). Used by Sales (`txn/sales/useSalePrint.tsx`), Purchase (`txn/purchase/page.tsx`, `VoucherPrintMenuButton`), Sales Return (`SaleReturnPrintMenu`), Purchase Return (`txn/purchase-return/page.tsx:865`), Wh Sales (`WholesalePrintBar`) and Sales Order (`txn/sales-order/page.tsx:1376`). | SAME on all six. **G356**: on the desktop, `MS_OPNCOMP.cs:1179-1190` writes `"Calibri"`, `"0"` or `"20"` into MsPrintFormBtn when FONT_NAME is blank, FONT_STYLE_TYPE ≥ 5 or GRID_ROW_HIGHT < 20 (it should have set the font variables). The focus then starts on Exit whatever PRINT_FORM_BTN says. The web keeps the setting. This cannot happen on the installer template (Calibri, 0, 20). |
| 2 | `CO_SET.DUP_PRINT` (MsSlDupPrint, blank→N `:877-879`; edited `UT_SETTING.cs:4410`) | The form sets `MsDupPrintStatus` and `MS_PRINT.cs:389-396` then ticks Duplicate. NextDm forms that do this: Sales `TR_SALE.cs:16256-16258`, Sales Return `TR_SALE_RTN.cs:15054-15056`, Purchase Return `TR_KR_ISU.cs:5381-5383`, Wh Sales `TR_WH_SALE.cs:13619-13621`. **Not** NextDm Purchase (`TR_PURC.cs:13541-13551` opens MS_PRINT without it) and not Sales Order. | Sales `salePrintChoice.ts:104-106`. Purchase `routes/purchaseVoucher.ts:115` (`duplicatePrint`) → `txn/purchase/page.tsx:259,271`. Purchase Return `purchaseReturnHelps.ts:31` → `page.tsx:865`. Sales Return `txn/sale-return/page.tsx:660`. Wh Sales `wholesalePrintChoice.ts`. Sales Order `duplicate={false}` (`sales-order/page.tsx:1376`). | SAME on Sales, Sales Return, Purchase Return, Wh Sales and Sales Order. **G355** on Purchase: the web ticks Duplicate under 'Y'. It cites `TR_PURC.cs:13957-13961`, which is in the csharp copy. The NextDm (Lite) TR_PURC never sets MsDupPrintStatus, so the Lite desktop prints only the Original. The two desktop copies disagree; this is logged, not fixed. |
| 3 | `CO_SET.EMP_CODE_MANDATORY` (MsEmpCodeMendetry, blank→N `:909-911`; edited `UT_SETTING_MAIN.cs:8505`) | Save refused without an employee: Sales `TR_SALE.cs:14861`, Purchase `TR_PURC.cs:12402`, Sales Return `TR_SALE_RTN.cs:12020, :12083`, Purchase Return `TR_KR_ISU.cs:4901`, Wh Sales `TR_WH_SALE.cs:12767, :12786` (the employee box is blanked `:11990`), Sales Order `TR_SALE_ORD.cs:8955, :8982`. | Sales `saleSaveOrder.ts:57-62`. Purchase `purchase.ts:1401, :2139` → `saveGuards.ts:229`. Purchase Return `purchaseReturn.ts:311`, `purchaseReturnLifecycle.ts:259`. Sales Return `saleReturnSaveChecks.ts:53-59`, `savedSaleReturn.ts:610`. Wh Sales `wholesaleSaveChecks.ts:89-95`, `wholesaleEntryHelps.ts:140`. Sales Order `orderLifecyclePolicy.ts:277` → `saveGuards.ts:335`. | SAME on all six. A purchase saved together with its sale (`linkedSale`) is checked by the Sales save. |
| 4 | `CO_SET_NEW.NEGATIVE_STK_SALE` (MsNegativeStkSale, blank→**Y** `:1047-1049`; edited `UT_SET_ADMIN.cs:2419`) | Loose sale below stock refused under 'N': Sales `TR_SALE.cs:10286`, Purchase Return `TR_KR_ISU.cs:3859`. Not read by Purchase, Sales Return, Wh Sales or Sales Order. | `sales.ts:998-1047` through `settingsBehavior.ts:386` (blank→Y `:429`); Purchase Return `purchaseReturn.ts:348`. | SAME on all six. |
| 5 | `CO_SET_NEW.SL_NWT_LOCK` (MsSlNwtLock, blank→N `:1051-1053`; edited `UT_SET_ADMIN.cs:2420`) | Sales `TR_SALE.cs:9264, :9274, :9302`: on a row **with a tag** (col 1 not blank) and for a user who is **not an administrator** (`MCo_UserType != "A"`), GrWt, LsWt, NetWt (cols 12-14), Mrp (30) and LDisc%, LDiscAmt, NtLbrAmt (31-33) are read-only. Wh Sales `TR_WH_SALE.cs:8601` (issued Fine, col 26) and `:6776` (received Fine, col 15), for every user. | Sales `txn/sales/page.tsx:218` → `SaleItemsGrid.tsx:621-626`; Sales Quotation `sales-quotation/page.tsx:347, :1288`; Wh Sales `WholesaleVoucherForm.tsx:901-905`. | Wh Sales SAME. Purchase, Sales Return, Purchase Return and Sales Order do not read it on either side: SAME. **B386 FAULT** on Sales and Sales Quotation: see below. |
| 6 | `CO_SET.RATE_MAST_OPEN` (MsRateMastOpen, blank→**Y** `:773-776`; edited `UT_SETTING.cs:4371`) | `MS_OPNCOMP.cs:1371-1382`: under 'Y', a company opened on a day with no RATE_MAST row for its location opens Daily Rate first (MsDailyRateGen). No voucher screen reads it. | `components/DailyRateFirst.tsx:29` | **B385 FAULT, fixed**: the web read a blank as 'N'. |
| 7 | `CO_SET.CASH_LIMIT` (MsCashLimit, <0→0 `:921-923`, 0 = no limit; edited `UT_SETTING_MAIN.cs:8508`) | Save refused when cash plus the party's earlier cash (LedrCash) is over the limit: Sales `TR_SALE.cs:14811-14816` (not SL QUOT, not party 00045), Sales Return `TR_SALE_RTN.cs:12054-12079` (not 00045), Sales Order `TR_SALE_ORD.cs:8967-8972` (not 00020). Purchase, Purchase Return and Wh Sales do not read it. | `settingsBehavior.ts:296-300` (negative→0, 0 disables). Sales `saleSaveOrder.ts:46` → `tender.ts:229-235`. Sales Return `saleReturnReceivedChecks.ts:48-55`. Sales Order `salesOrderSaveChecks.ts:107` (00020 is the web company's ORDADV). | SAME on all six. |
| 8 | `CO_SET.PAN_CARD_VAL` (MsPanCardVal, 0→200000 `:869-871`; edited `UT_SETTING.cs:4401-4403`) | Sales only, `TR_SALE.cs:14944-14958`: tax book, not SL QUOT, Net Amt (row 0) ≥ the value → a named party with a PAN is needed. | `settingsBehavior.ts:301-303` (0→200000); `sales.ts:885` → `saleEntryGuards.ts:38-58`, core `saleBill.ts:56-60`. | SAME. The other five screens read it on neither side. |
| 9 | `CO_SET_NEW.SILVER_THREE_DIGIT` (MsSilverWt3Digit, blank→N `:1247-1249`; edited `UT_SETTING_MAIN.cs:8657`) | Silver balances at 0.000 or 0.00: Purchase bill formulas `TR_PURC.cs:13591-13592, :13618-13619`; Purchase Return bill `TR_KR_ISU.cs:5461-5462`; Wh Sales bill `TR_WH_SALE.cs:13721-13722, :13777-13778`; Account Ledger `RP_LEDR.cs:5252, :5272, :5420, :5424, :8810-8963`. | Wh Sales `wholesaleBalances.ts:58-60`; Ledger `accountLedgerDefaultsSql.ts:90-96`, `ledgerFinePrints.ts:281-284`, `ledgerSumm.ts:152`, `AccountLedgerGrid.tsx:17`. Purchase print: PurcBillA4 hides its silver fields (`purchasePrint.ts:44-48`, U360). | SAME on Wh Sales, Ledger and Purchase (nothing printed). **G358** on Purchase Return: the web PrRtnBill prints only the Bal and Gold lines (`documents/purchaseReturnBill.ts:191-192`), but `PrRtnBill.spec.json` has `@OpSilver` / `@ClSilver` fields with no suppress flag. Whether the desktop prints silver lines there, and at how many decimals, needs a desktop print to settle. Sales, Sales Return and Sales Order read it on neither side. |
| 10 | `CO_SET.LEDR_BILL_COL` (MsLedrBillColShow, blank→N `:937-939`; edited `UT_SETTING_MAIN.cs:8719`) | Account Ledger only, `RP_LEDR.cs:6922, :7098, :7313, :7749`: the Bill / BillNo column of the drill-down grids. | `accountLedgerDrill.ts:47-53` → `AccountLedgerGrid.tsx:160`. The select has no `tenant_id`, but CO_SET has forced RLS (`packages/db/prisma/rls.sql:58-59`), so only the tenant's own row is read. | SAME. No voucher screen or bill reads it. |

## 2. Hidden columns × six screens

How it works on the desktop: the form's COL_MAST loop gives a `YES_NO='N'` column width 0 (Sales `TR_SALE.cs:8963-8979`,
Purchase `TR_PURC.cs:6279`, Sales Return issued `TR_SALE_RTN.cs:5936` (book SALES) and received `:3741` (SALES RETURNE),
Purchase Return `TR_KR_ISU.cs:3161-3172` (PURC RETURN), Wh Sales `TR_WH_SALE.cs:8234` (WH_ISU) and `:6266` (WH_REC),
Sales Order `TR_SALE_ORD.cs:5451`). The cell still holds its value and the save writes it. Only the Enter walk over a
freshly picked row blanks hidden cells (Sales Lite `:9143-9173`, Wh Sales `:8423-8449`). A reopened row is not walked
unless the operator walks it.

How the web works: it filters the hidden column out of the display only (`lib/gridColumnSetup.ts:12-20`,
`SaleItemsGrid saleGridColumns`, `wholesaleColumns.ts:237`, `SalesOrderItemGrid.tsx:73-74`, `PurchaseEntryForm.tsx:329`).
The line state keeps every field. The walk blanking is copied only on a tag pick.

| Screen (book) | Save payload: the hidden fields are sent | Edit / re-save: the stored value is kept | Server normaliser | Hidden computed column (LbrAmt / OthAmt / LAmt) in totals | Verdict |
|---|---|---|---|---|---|
| Sales (SALES) | `txn/sales/page.tsx:862-936`: Counter `tblCode`, Design, Size, HuId, BagWt, Ght%, GhtWt, Touch, West%, Fine, RtWith, Lbr%, LType / LbrRate / LbrAmt (`saleGridRowLabour`), GhtAmt, OthAmt, LDisc%, LDiscAmt, PrCost (`tagCost`, `SaleItemsGrid.tsx:119`). | A reopened row is sent with `storedRow` (`page.tsx:933`; `sales.ts:677` keeps it only on an edit) and `walkLiteMrpLinesTx` leaves it unwalked (`saleLiteMrp.ts:134-160`, C10). A row whose tag is picked again loses `storedRow` (`lib/saleLiteMrp.ts:185`) and is walked, as on the desktop. | `saleLiteMrp.ts:97-109` (new rows only), `mrpPricedLine` (a stored row with Mrp > 0 on a company that shows Mrp; same rule as `TR_SALE.cs:11146-11165`) | `calc()` / `saleLineTotalsView` take the line, not the column setup (`page.tsx:414-450`) | SAME |
| Purchase (PURC_AC) | `lib/purchaseGridLine.ts:373-450` sends every grid field, and `carryUnmanaged` (`lib/purchaseCarry.ts:62-74`) carries the reopened line's other fields. PsWt is never saved (`purchaseGridLine.ts:57`). | Yes: the line's grid comes from the stored line (`purchaseGridLine.ts:87`, WP-28). | `purchaseBookRules.ts:359-378` uses the setup only for LotNo / ItmLot visibility and WthStk. | Grid engine, no setup argument | SAME. Not examined: whether NextDm TR_PURC blanks hidden cells on the Enter walk of a new row, as Sales and Wh Sales do. |
| Sales Return (SALES issued / SALES RETURNE received) | Issued `lib/saleReturnIssued.ts:312` `issuedLinePayload`; received `lib/saleReturnReceived.ts:444` `receivedLinePayload`. Hidden cells travel with the line (`saleReturnReceived.ts:130`). | Yes: a reopened line sends its values. The server's `walkIssuedMrpTx` (`saleReturnIssued.ts:39-60`) acts only on a tagged line with Mrp ≠ 0, and a walked line was stored with ITM_MRP 0. Mrp of SALES and Fine of SALES RETURNE cannot be hidden from the Settings page, for this reason (`core/shopSettings.ts` SHOP_GRIDS note). | `saleReturnIssued.ts`, `issuedKarigar` (values the caller sends are kept, `:110`) | Totals from the lines | SAME |
| Purchase Return (PURC RETURN) | `lib/purchaseReturnForm.ts:479-521` `lineCommand`: a reopened line sends its loaded view plus the changed cells. | Yes. Only a picked tag's hidden GhtWt is walked (`walkHiddenReturnCells` `:368-375`, PRT-257; not under SL_ROW_CHANGE, `PurchaseReturnGrid.tsx:123-127`). | none | `gridTotals` (`:551`) from the lines | SAME |
| Wh Sales (WH_ISU / WH_REC) | `lib/wholesaleVoucher.ts:885` `linePayload` with `CARRIED_CELLS`. A reopened line takes back its stored cells (`:1360-1385`, B146). | Yes: a reopened issue line comes with `detailsCopied: true` (`wholesaleVoucher.ts:1378`; the read always gives `details`, `rateCut.ts:1681, :1756`), and the server then does not walk it (`wholesaleLineDefaults.ts:119-127`). **G357**: once the operator edits the stone panel of a reopened line, `detailsCopied` becomes false (`WholesaleVoucherForm.tsx:1298`). The server then walks every hidden WH_ISU cell (`wholesaleHiddenCells.ts:141-167`), including Style, Color and BagWt (cols 7, 8, 11). On the desktop the stone grid is entered from GrWt Enter (`TR_WH_SALE.cs:11259-11285`), so only cells after col 15 can have been walked over. | `wholesaleHiddenCells.ts`, `wholesaleLineDefaults.ts` | `computeLine` from the line | SAME, except G357 (an edge case, recorded as a difference) |
| Sales Order (SALE_ORDER) | `lib/salesOrderForm.ts:446` `salesOrderPayload` from the rows. The grid only leaves out hidden cells (`SalesOrderItemGrid.tsx:76-299`, `SalesOrderRowSpecs.tsx:41`). | Yes. `walkHiddenOrderCells` runs only on a tag scan (`sales-order/page.tsx:506-512`). | `salesOrderColumns.ts:51-55` reads RtFix only, and RtFix cannot be hidden from the Settings page. | Totals from the rows; the footer cell is hidden, but the total is not changed | SAME |

## Faults

### B385 — RATE_MAST_OPEN blank read as 'N' (fixed)

The desktop replaces a blank RATE_MAST_OPEN with 'Y' (`MS_OPNCOMP.cs:773-776`) and then opens Daily Rate first on a day
with no rate (`:1371-1382`). The web read a blank as 'N' (`DailyRateFirst.tsx:29`, `companyFlag(settings, 'RATE_MAST_OPEN')`,
whose default is 'N'). The new Settings page lets an administrator pick "(not set)", and that is saved as null
(`settings.ts:94-95`). From then on the desktop asks for the day's rate after login and the web does not.

Fix: `dailyRateOpensFirst` reads the flag with blank → 'Y'. Test: `web/apps/web/test/dailyRateFirst.test.ts`. On the old
default, 2 of 5 cases fail; with the fix, 5 of 5 pass.

### B386 — SL_NWT_LOCK on Sales locks the wrong cells, rows and users (described, not fixed: the fix needs `SaleItemsGrid`, Mac's file)

Desktop `TR_SALE.cs:9264-9306`: under 'Y' the lock applies only on a row with a tag (`mSG[Row,1] != ""`) and only for a
user who is not an administrator (`MCo_UserType != "A"`, LOGIN_CATG, `MS_LOGIN.cs:569`). It makes GrWt, LsWt, NetWt
(cols 12-14), Mrp (col 30, except two registration serials) and LDisc%, LDiscAmt, NtLbrAmt (cols 31-33) read-only.

Web (`txn/sales/page.tsx:218` → `SaleItemsGrid.tsx:621-626`; the same in `sales-quotation/page.tsx:347, :1288`) locks only
NetWt, on every row, for every user. Three things follow:

- On a loose row (no tag) the net weight cannot be typed, though the desktop allows it.
- An administrator is locked as well.
- On a tagged row, GrWt, Ls Wt, Mrp, LDisc% and LDiscAmt can still be typed over.

The smallest fix:

1. The page passes `netWeightLocked && !me.isAdmin` (`/me` gives `isAdmin`, `lib/formRights.ts:17-22`).
2. `SaleItemsGrid` takes the lock per row: `locked && saleRowTagged(l)`. It applies it to `grossWt`, `lessWt`, `netWt`,
   `mrp`, `discountPct` and `discountAmount`.

A browser case for the heavy lane, on a company with SL_NWT_LOCK 'Y':

- A non-admin user cannot type GrWt, NetWt or LDisc% on a scanned tag row, but can type NetWt on a loose row.
- An admin can type all of them.

## Differences (logged, no change)

- **G355**: Purchase Print Menu, DUP_PRINT 'Y'. The NextDm Lite desktop does not tick Duplicate (`TR_PURC.cs:13541-13551`);
  the csharp copy does (`TR_PURC.cs:13959-13961`). The web follows csharp (`routes/purchaseVoucher.ts:115`), and CLAUDE.md
  names the csharp copy as the authority. The lab desktop is NextDm, so a side-by-side print will differ here.
- **G356**: `MS_OPNCOMP.cs:1179-1190` overwrites MsPrintFormBtn when FONT_NAME is blank, FONT_STYLE_TYPE ≥ 5 or
  GRID_ROW_HIGHT < 20. This is a desktop bug; the web obeys PRINT_FORM_BTN.
- **G357**: Wh Sales, a reopened issue line whose stone panel is edited. The web walks all hidden WH_ISU cells (Style,
  Color and BagWt too); the desktop can walk only from GrWt onwards.
- **G358**: Purchase Return bill. The web prints no Opening / Closing Silver lines and the spec has the fields. A desktop
  print is needed to settle it and the SILVER_THREE_DIGIT format.

## For the heavy lane

- Unit test already run: `web/apps/web/test/dailyRateFirst.test.ts` (no DB).
- Browser: `web/apps/web/test/features/modules/dailyRate.mjs` case `entry.opens-first-without-todays-rate` (T01). Add a
  step that sets `RATE_MAST_OPEN` to NULL: Daily Rate must open first (B385).
- Browser, after B386 is fixed: the SL_NWT_LOCK case above.
