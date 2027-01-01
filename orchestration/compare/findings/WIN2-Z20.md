# Win(2) Z20: the prints without a desktop picture, and the web before and after G387 to G390 (1 Jan 2027)

Lane Z20 set each print of the practical-test list that had no desktop picture beside a fresh web print. Web Lite on main
9c38704ba, company 01 (Demo Jeweller, 2026-27). Desktop NextDm Lite (July 2025 build), company 01, 2023-24. SQL read-only;
web prints fetched with GET only; nothing printed on paper. Where a desktop picture already existed (D2 28 Dec, D3, D5 29 Dec,
D9 / Z14 1 Jan) it was reused. Where none existed, one was taken: the app's own View (OCX), or the .NET export route of D5
(`WIN2-D5-D6-PICTURES.md`, Method) where the layout cannot be reached from a Lite book. The desktop pictures named below stay
on the lab laptop unless linked; their masked copies are not part of this page. Numbers from G387; no money, tax or stock
print fault was found (no B number).

The Mac's decisions (1 Jan 2027) are in `docs/handbook/web/desktop-adaptations.md`, "Prints of Z20".

## The web before and after (mock data, 1366 x 768)

Before: main 3a866b7b5. After: this branch. Each picture is the print window of a browser case on the mock company of the
browser tests (invented names only), cut to the first 768 pixels.

| Item | Before | After |
|---|---|---|
| G387 SalesBillVr `Os Bal` (system default) | [`G387-vr-before-web.png`](../evidence/G387/G387-vr-before-web.png): `Os Bal : -63609.00 Dr` | [`G387-vr-after-web.png`](../evidence/G387/G387-vr-after-web.png): `Os Bal : -63,609.00 Dr` |
| G387 TagCanBill line `Oth Amt` (system default) | [`G387-tgc-before-web.png`](../evidence/G387/G387-tgc-before-web.png): `1200.00` | [`G387-tgc-after-web.png`](../evidence/G387/G387-tgc-after-web.png): `1,200.00`; the total `1200.00` (own format) |
| G388 SalesBillA4, book without a series | [`G388-a4-before-web.png`](../evidence/G387/G388-a4-before-web.png): `Invoice No -00001` | [`G388-a4-after-web.png`](../evidence/G387/G388-a4-after-web.png): `Invoice No 00001` |
| G388 PrRtnBillGst, book without a series | [`G388-prt-before-web.png`](../evidence/G387/G388-prt-before-web.png): `Invoice No : -00001` | [`G388-prt-after-web.png`](../evidence/G387/G388-prt-after-web.png): `Invoice No : 00001` |

G389 and G390 change no print (see below), so they have no pair of pictures.

## Priority 1

### 1a. A party with a debit balance on the bills (U450)

The file decides the sign per field: `negativeFormat NotNegative` (no minus) on SalesBillA4 / A4Gst / Hz / OrderBill /
CashBankBill / PurcBillA4 / PrRtnBill balance fields; `LeadingMinus` on SalesBillVr `@OpAmt` / `@ClAmt` and SalesRtnA4 `@OpAmt` /
`@ClAmt` (`extraction_output/rpt_formats.json`). Dr / Cr comes from `@OpAmtCrDr` (above 0 Cr, else Dr).

| Bill | Desktop picture (route, voucher) | Web picture (9c38704ba) | Fields / values | Number format | Verdict |
|---|---|---|---|---|---|
| SalesBillA4 | [`D5-SalesBillA4-desk.png`](../evidence/round2/D5-SalesBillA4-desk.png) (.NET, 032/00004, -60000) | `Z20-est4a4-print-web.png` (032/00004) | `Ledger Opening Bal : 60000.00 Dr` both; closing desk 60000 / web 60008 (web data: cash 1232 on a 1240 bill, the known W11 / D2 amount) | no minus, no separator both | **SAME** (balance); Invoice No differs: **G388** |
| SalesBillHz | [`D5-SalesBillHz-desk.png`](../evidence/round2/D5-SalesBillHz-desk.png) | `Z20-est4hz-print-web.png` | `60000.00 Dr` both (D5-01 fixed) | same | **SAME** |
| SalesBillVr | [`D5-SalesBillVr-desk.png`](../evidence/round2/D5-SalesBillVr-desk.png) (.NET) | `Z20-est4vr-print-web.png` | `Amt Bal : -60000.00 Dr`, `Os Bal : -60000.00 Dr` (web -60008) | minus kept both; separator: both none, but see **G387** | SAME on the .NET picture; G387 questions the picture |
| SalesBillA4Gst | [`D5-SalesBillA4Gst-desk.png`](../evidence/round2/D5-SalesBillA4Gst-desk.png) (.NET, 026/00040) | `Z20-sl49-print-web.png` (SL/00049, same content) | `3000.00 Dr` / `3000.00 Dr` both | same | **SAME** |
| OrderBill | [`D5-OrderBill-desk.png`](../evidence/round2/D5-OrderBill-desk.png) (020/00013) | `Z20-ord15-print-web.png` (SOR/00015) | desk `43142.00 Dr` to `42642.00 Dr`; web `60008.00 Dr` to `45008.00 Dr` (no minus now; D5-01 fixed) | same | **SAME** |
| **SalesRtnA4** | **new, in-app View (OCX)**: `Z20-srp1-desk.png`, `Z20-srp2-desk.png` (046/00008, party 500 Dr); `Z20-sr7p1-desk.png`, `Z20-sr7p2-desk.png` (046/00007); `Z20-sr6p2-desk.png` (046/00006) | `Z20-srt12-print-web.png` (SRT/00012) | desk `Amt Bal : -500.00 Dr` / `Os Bal : -500.00 Dr`; `-9902.00 Dr` / **`-34,902.00 Dr`**; `102,707.00 Cr`. Web `Amt Bal : -26881.00 Dr` / **`Os Bal : -21,481.00 Dr`** | minus and Dr both; Amt Bal (`@OpAmt`, own format) no separator, Os Bal (`@ClAmt`, system default) **grouped in threes** on both | **SAME** |
| CashBankBill | [`D5-CashBankBill-desk.png`](../evidence/round2/D5-CashBankBill-desk.png) | [`W12-rct16-print-web.png`](../evidence/round2/W12-rct16-print-web.png) (D5 compared) | `3000.00 Dr` / `2000.00 Cr` | same | SAME (D5, not re-printed) |
| PurcBillA4 / PrRtnBill | [`D5-PurcBillA4-desk.png`](../evidence/round2/D5-PurcBillA4-desk.png) (`1560.00 Dr` to `60.00 Dr`), [`D5-PrRtnBill-desk.png`](../evidence/round2/D5-PrRtnBill-desk.png) (Cr only) | none: the web has no type-F purchase / purchase-return book (D3) | - | - | desktop only |
| WhSalesBill / RateCutBill | `Z14-w2-view-desk.png` / `Z14-w2-view2-desk.png` (in-app), [`D5-rcb-view-desk.png`](../evidence/round2/D5-rcb-view-desk.png) | `Z14-w2-print-web.png`, `Z20-whs22-print-web.png`, `Z20-rcb30-print-web.png` | Oppning / Closing Bal `28250.00 Dr` no minus; zero = blank and `Dr`; `Closing Silver : -250.300 Dr` keeps the minus (the file has no Abs there) on both | same | **SAME** |

SalesRtnA4 also prints `Kasar Amount :` with KASAR_AMT in both the Paid and the Received column (rpt Field22 and Field44 both
`{SL_DATA.KASAR_AMT}`, `SalesRtnA4.xml:1716`, `:1728`): a receipt-side kasar 50 shows `50.00 | 50.00` (`Z20-srp2-desk.png`), a
refund kasar (RTN_KASAR_AMT 50) shows `0.00 |` (`Z20-g370r-p2-desk.png`). The web copies the file (`saleReturnPrint.ts`):
recorded only. `Party Name :` prints empty on the desktop (known D2 oddity; the web prints the name).

### 1b. WhSalesBill silver lines (U418, three decimals always)

Z14 reused (same day, same web build): desktop View of 034/00014 against web WHS/00004 company 03: silver issue 400.000 /
receive 199.800 / rate cut 50.000 / kasar 0.100 / Bill Outstanding 250.300 / Closing Silver `-250.300 Dr`, three decimals on both;
zero silver balance: `Oppning Silver :` blank and `Dr`; on WhSalesBill `Closing Silver : 0.000 Dr` printed on both. RateCutBill
(line-less Wh Sale): web WHS/00030 `Oppning Silver : 99.700 Dr`, `Closing Silver : -99.700 Dr` (U418 fixed). **SAME.**

### 1c. Tax caption `CGST : 1.50% :` (U472)

Desktop 026/00046 (.NET route): `CGST : 1.50% : 995.51`, `SGST : 1.50% : 995.51`. Web SL/00049: `CGST : 1.50% : 575.28`,
`SGST : 1.50% : 575.28`; PRT/00014 `CGST : 1.50% : 513.75`. Caption and the two-decimal rate equal. **SAME.** (The web's HSN table
under the lines is U416, known.)

## G387: a system-default number prints grouped on the desktop's own View, not on the .NET export route

- Same voucher, same field, same value: SalesRtnA4 046/00007 `@ClAmt` (`Os Bal`; use system defaults, separator stored on). The
  in-app View (OCX, the app's path, CO_SET_NEW.CRYSTAL_RPT = 'O') prints **`-34,902.00 Dr`** (`Z20-sr7p2-desk.png`); the .NET
  export route prints **`-34902.00 Dr`** (`Z20-srtn7-net-desk.png`). 046/00006 on the View: `102,707.00 Cr`, groups of three,
  not `1,02,707.00`; the web's `,` format is groups of three too (`billFormats.ts`).
- U483 had taken the .NET pictures as the desktop: SalesBillVr `Amt Bal` / `Os Bal` without separator and the TagCanBill line
  Oth Amt `1200.00`. Both are system-default fields with the same stored format as SalesRtnA4's `Os Bal` (checked in
  `rpt_formats.json`: SalesBillVr PHa Field7 `{@OpAmt}` and GF1p Field54 `{@ClAmt}`, TagCanBill GH2a Field13
  `{BAR_CAN_DETL.OTH_AMT}`, SalesRtnA4 PFg Field54 `{@ClAmt}`: useSystemDefaults true, LeadingMinus, useThousandsSeparator true,
  2 decimals, `,`). SalesRtnA4's `Amt Bal` (PHa Field53) has its own format without a separator and prints without one.
- The app's own View of the Sales and Tag Cancel bills still fails on the lab laptop (0x800A5023 / 0x800A5036, LAB-SETUP), so the
  real desktop Vr / TagCanBill page cannot be shown.
- **Decided by the Mac:** follow the app's own View. The two U483 fields follow their file again: `-60,000.00 Dr`, `1,200.00`.
  The other decisions that rested on an export picture were looked through; only these two had set a field apart from its file
  (table in `WIN2-D5-D6-PICTURES.md`, "Correction of 1 Jan 2027").

## G388: Invoice No when the book's BOOK_SR_NAME is NULL

- File: `@RefNo` = `{BOOK_DATA.BOOK_SR_NAME} & "-" & {SL_DATA.VCH_NO}` (`SalesBillA4.xml:724-728`; PrRtnBillGst the same on
  PR_DATA, `PrRtnBillGst.xml:602-605`). Crystal gives NULL for the whole string when one part is NULL, so the field prints nothing.
- Desktop: BOOK_DATA 032 / 046 / 048 / 020 have BOOK_SR_NAME NULL (041 has ''). Estimate 032/00004 prints `Invoice No :` blank
  ([`D5-SalesBillA4-desk.png`](../evidence/round2/D5-SalesBillA4-desk.png)); Purchase Return 048/00012 through PrRtnBillGst
  prints it blank (`Z20-PrRtnBillGst-net-desk.png`). Book 041 ('') prints `-000nn / Ref No :`.
- Web before: `Invoice No  -00004` (`Z20-est4a4-print-web.png`), `-00013 / Ref No : F1/RTN/001` (`Z20-prt13-print-web.png`),
  `-00014 / Ref No : LB/RTN/001` (`Z20-prt14-print-web.png`).
- **Decided by the Mac (WEB-CHANGE):** a bill without its number helps nobody. The web prints `00004` and
  `00013 / Ref No : F1/RTN/001` where the series is NULL or blank.

## Priority 2: voucher bills

| Print | Desktop picture | Web picture (9c38704ba unless named) | Fields / values | Number formats | Verdict |
|---|---|---|---|---|---|
| SalesBillA4 | [`D5-SalesBillA4-desk.png`](../evidence/round2/D5-SalesBillA4-desk.png) (.NET, 032/00004) | `Z20-est4a4-print-web.png` | columns SNo to Taxable, Labour header, line `62.00`, Labour blank, Other `-`, total row `1232.00` under Labour and `0.00` Other (web `1240.00`, data); words; Op / Cl Dr | same (no separator) | SAME except **G388**, U416 HSN table (known), web company / party block without address (U419 known) |
| SalesBillHz | [`D5-SalesBillHz-desk.png`](../evidence/round2/D5-SalesBillHz-desk.png) | `Z20-est4hz-print-web.png` | same columns and rows; Bill Oustanding `0.00` desk / `8.00` web (data) | same | SAME |
| SalesBillVr | [`D5-SalesBillVr-desk.png`](../evidence/round2/D5-SalesBillVr-desk.png) | `Z20-est4vr-print-web.png` | same; words lowercase, no "only" on both | see G387 | SAME (G387 decided) |
| SalesBillA4Gst | [`D5-SalesBillA4Gst-desk.png`](../evidence/round2/D5-SalesBillA4Gst-desk.png), `D9-C1-print-desk.png` | `Z20-sl49-print-web.png` | as D5 (figures equal) | same | SAME (U416 known) |
| PrRtnBill | [`D5-PrRtnBill-desk.png`](../evidence/round2/D5-PrRtnBill-desk.png) (048/00012) | none (web PRT is type T) | - | - | desktop only |
| **PrRtnBillGst** | **new** `Z20-PrRtnBillGst-net-desk.png` (.NET route, 048/00012; the Lite desktop has no type-T purchase-return book, D3) | `Z20-prt13-print-web.png` (PRT/00013, same content) | line 7.500 / 7.500 / 6300.00 / 47250.00, Other blank on the line, total row 47250.00 / **4125.00** / 51375.00; Net 51375.00; Total 51375.00; words FIFTY-ONE THOUSAND THREE HUNDRED SEVENTY-FIVE ONLY; Bill Outstanding 51375.00 | same, no separator (own-format fields) | **SAME figures**; differences: G388; tax 0: desktop prints no CGST / SGST rows, web an HSN table of zeros (U416 known); `State : Gujarat` on the desktop is lab data |
| PurcBillA4 | [`D5-PurcBillA4-desk.png`](../evidence/round2/D5-PurcBillA4-desk.png) | none (no type-F web purchase book) | - | - | desktop only |
| PurcBillA4Gst | [`D5-PurcBillA4Gst-desk.png`](../evidence/round2/D5-PurcBillA4Gst-desk.png) | [`W12-pr30-print-web.png`](../evidence/round2/W12-pr30-print-web.png) (D5 compared) | - | - | SAME (D5) |
| OrderBill | [`D5-OrderBill-desk.png`](../evidence/round2/D5-OrderBill-desk.png) | `Z20-ord15-print-web.png` | columns, Delevery, Total Advance, words; balances without minus | same | SAME |
| OrdVchImg | [`D5-OrdVchImg-desk.png`](../evidence/round2/D5-OrdVchImg-desk.png) (identical to OrderBill: no IMAGE_DATA rows) | web picks it only with ORD_IMG_PRINT = Y (not changed) | = OrderBill | = | SAME by file |
| RateCutBill | [`D5-rcb-view-desk.png`](../evidence/round2/D5-rcb-view-desk.png) (in-app), [`D5-RateCutBill-net-desk.png`](../evidence/round2/D5-RateCutBill-net-desk.png) | `Z20-rcb30-print-web.png` | as D5; silver now 3 decimals | U418 fixed | SAME |
| TagReNumberVch | none: no Tag ReNumber menu on the Lite desktop and no renumbered tag in the lab data | `Z20-ren23-print-web.png` | web only | - | not reachable on the desktop |
| WhSalesBill | `Z14-w1/w2-view*-desk.png`, [`D2-bill-whs8-p1-desk.png`](../evidence/round2/D2-bill-whs8-p1-desk.png) | `Z14-w1/w2-print-web.png`, `Z20-whs22-print-web.png` | as Z14 / D2 | silver 3 decimals | SAME |
| WhSalesRtnBill | not reachable: no Wh Sl Return in the Lite menus, no WH RTN book (D3) | no WH RTN book, no Print button (D3) | - | - | not reachable on either |
| WhSalesIsuRec | D3 pictures | D3 web picture | figures SAME (D3) | - | SAME (D3, not re-printed) |
| **SalesRtnA4 (full)** | **new, in-app** `Z20-srp1/srp2-desk.png` (046/00008 exchange), `Z20-g370r-p1/p2-desk.png` (046/00009), `Z20-sr7p1/p2-desk.png`, `Z20-sr6p2-desk.png` | `Z20-srt12-print-web.png` (SRT/00012, issue and receive) | Issue Item / Received Item bands with SNO running on, tag and name, Pcs / Gr / Net, Lbr Rate / Lbr Amt / Oth Amt `0.00`, Net Amount; footer Cr Gold / Dr Gold, Paid Amt / Received Amt, Total / Cash / Card / Chq / Kasar / Bill Oustanding, Vch Desc, Os Bal, For, signatures | Amt Bal own format, Os Bal system default (grouped) on both | **SAME** (Party Name empty on the desktop: known D2 oddity) |

## Priority 3: reports (desktop pictures from D2, 28 Dec; web re-printed on 9c38704ba)

| Print | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Stock Report Group | [`D2-stk-group-p1-desk.png`](../evidence/round2/D2-stk-group-p1-desk.png) (grid `D2-stk-group-grid-desk.png`) | `Z20-stkg-print-web.png` | columns, `-` zeros, 3 decimals, no commas, red rule above the total: SAME. **Row labels differ: G389** |
| Stock Report Product | `D2-stk-product-p1-desk.png` | `Z20-stkp-print-web.png` | SAME (rows FN / OG / OR / Q4 by code, Code / Item Name last) |
| Stock Report Counter | `D2-stk-counter-p1-desk.png` | `Z20-stkc-print-web.png` | SAME (Code / Item Name first, Gwt columns, Table Total) |
| Stock Report Safe | Yes: [`D2-stk-safe-yes-p1-desk.png`](../evidence/round2/D2-stk-safe-yes-p1-desk.png); No: LAB-SETUP (SafeStkRpt.rpt missing, 0x800A501B) | `Z20-stks-print-web.png` | Yes SAME; No not comparable |
| Tag Stock Summ Yes / No | `D2-ts-summ-yes-p1-desk.png`, `D2-ts-summ-no-p1-desk.png` | `Z20-tagsy-print-web.png`, `Z20-tagsn-print-web.png` | SAME |
| Ledger, account print Yes (gold and silver), Dr / Cr size (U413) | `D2-ledgs-yes-off-p1-desk.png`, `D2-ledgs-yes-on-p1-desk.png` | `Z20-lwoff-print-web.png` | SAME (U413: Dr / Cr same height, bold navy) |
| Ledger Gold Vch Summ off Yes (JmUdFineHz) | [`D2-gold-yes-off-p1-desk.png`](../evidence/round2/D2-gold-yes-off-p1-desk.png) | `Z20-lgYoff-print-web.png` | D2-05 fixed: Udhar Opening `10.000` (no minus), empty Jma cells blank, West `1.00`. SAME |
| Ledger Gold Vch Summ off No (JmUdFine, G342) | [`D2-gold-no-off-p1-desk.png`](../evidence/round2/D2-gold-no-off-p1-desk.png) | `Z20-lgNoff-print-web.png` | D2-05 fixed: Opening `10.000`, dates `27/12/2026`, West `1.00`. SAME (desktop oddities not copied: closing Cr Fine 2750.000, one FJV line missing, stone row repeated) |
| Ledger Silver No (JmUdFineSl) | [`D2-silver-No-off-p1-desk.png`](../evidence/round2/D2-silver-No-off-p1-desk.png) | D2 web picture | SAME (D2) |
| Ledger JmaUdr (JmUdAmt) | [`D2-jmaudr-off-p1-desk.png`](../evidence/round2/D2-jmaudr-off-p1-desk.png) | `Z20-ljoff-print-web.png` | D2-07 fixed: `Net Closing Balance 0.000 Udhar`, dates 4 digits. SAME |
| Ledger In Out | [`D2-inout-off-p1-desk.png`](../evidence/round2/D2-inout-off-p1-desk.png) | `Z20-lioff-print-web.png` | D2-01 money part fixed (Udr total 200, not 400). Still different: the ring line WSAL 00022 prints Oth `200` on the web, `-` on the desktop (the 200 only on the OTHER CHARGES line on both): **G390** |
| Stock InOut `Closing Balance :` (ItemLedger.xml:912) | `D2-itemledger-f1gld-p1-desk.png`, `-end-desk.png` | `Z20-iof1-print-web.png` | SAME: the line prints on both |
| Vch Summ ON Gold / Silver | the desktop prints no lines (D2-06, NOT-PROVEN) | the web prints the summary | D2-06: see below |

### G389: Stock Report Group print: the desktop prints a product's code and name on each item-group row

- Desktop, Stock Report, Gold, Group tab, Print (ItmStkWithGrid from REPORT_DATA): grid rows `916 GOLD ORNA`, `FINE GOLD`,
  `GOLD ORNAMENTS`, `OLD GOLD` (`D2-stk-group-grid-desk.png`); the print shows the same figures under `Q4 Q4 PRODUCT`, `FN FINE`,
  `OR ORNAMENTS`, `OG OLD GOLD` ([`D2-stk-group-p1-desk.png`](../evidence/round2/D2-stk-group-p1-desk.png)).
- Web: each row has the group's own code and name (`FGL FINE GOLD`, `GO GOLD ORNAMENTS`, `OG OLD GOLD`, `Q4G Q4 GOLD GROUP`), as
  the desktop grid does.
- **Decided by the Mac (WEB-CHANGE):** the web keeps the group's own name, as the desktop's own grid also says FINE GOLD. No code.

### G390: In Out, the ring line's Oth `200` against `-`

- Which formula: LedrInOut prints an item line in the group header of `@ItmTchGroup` (`IT_CODE + touch + west`; Section3 of the
  Jama sub-report 1.rpt and of the Udhar one, suppressed unless `ENTRY_TYPE = 'S'`, `LedrInOut.xml`). Its weights are
  `Sum ({@GrWt}, {@ItmTchGroup})` and the like, but Lbr is `{FINE_DATA.LBR_AMT}` (Field21), Oth `{FINE_DATA.OTH_AMT}` (Field22)
  and the amount `{@NetAmt}` (Field23): plain fields in a group header, which Crystal takes from the group's first record.
- Which column: the desktop fills FINE_DATA's stock rows from MAIN_STOCK with `A.OTH_AMT` (`RP_LEDR.cs:9157-9159`); Wh Sales
  writes MAIN_STOCK.OTH_AMT from RATE_CUT_ISU.OTH_AMT (`Ac_Stock.cs:144`).
- Is 200 in the grid on both? Yes. Wh Sales 034/00008 = web WSALE 00022 (findings F3): tag line F1GLD 8.250 g with Oth 0, and a
  loose F1GLD line 4.000 g of the same touch 92 and west 1 with a stone of 0.2 g at 1,000 = Oth 200; MAIN_STOCK equal column by
  column on both apps (W14: the web's rows 8.250 g Oth 0 and 4.000 g Oth 200). The two lines fall in one `@ItmTchGroup`: the
  desktop shows the first line's 0 as `-`; the web adds the group up (`ledgerInOutPrint.ts`) and shows 200.
- Not copied: the first record's figure depends on the order the lines were typed in (the same voucher typed the other way
  round would show 200 on the desktop too), and a group of one line, the usual case, prints the same on both. The 200 stands
  once in the amounts, on the `OTHER CHARGES` line (U476), as on the desktop. Recorded in the handbook.

### D2-06 on today's web: not mended, and by the file it needs no mending

- Today's web (main 3a866b7b5 with this branch) still prints the voucher-wise summary: browser case
  `account-ledger.output.gold-silver-summ` (Ledger Report, Vch Summ ticked, Gold, box `Hz Jama Udhar Gold Voucher Wise Summ
  Report` Yes) passed: layout JmUdFineHzSummVch, the account's legs and the rate cut as lines, the Jama and Udhar halves, Opening,
  Closing and Net Fine; Silver prints JmUdFineSlSum.
- The file (`JmUdFineHzSummVch.xml`): the main report groups FINE_DATA by `@PartyAcGroup`; the two halves are sub-reports 1.rpt
  and 2.rpt in that group header (Section7), selecting the party's FINE_DATA rows from From to To; the detail (Section9) is
  suppressed only when `{@CrFine}+{@DrFine} = 0`. The Opening and the closing figures are page-header formulas the program
  passes (`OpBal`, `ClBal`, `OpAmtBal`, `ClAmtBal`, `RP_LEDR.cs:8645-8648`). So a page with Opening and Net Fine but no company
  line and no rows (`D2-gold-Yes-on-p1-desk.png`, viewer `0 of 0`) is a main report that got no FINE_DATA record at all; with
  records, the file prints the lines the web prints. Why the lab desktop's selection found none stays NOT-PROVEN (the nine
  FINE_DATA rows D2 saw were read after later prints, which refill FINE_DATA); it is not the file's design. The web stays as it
  is: recorded, no change.

## Open desktop questions (answers)

1. **`{@TagOth}` comma** (Approval InOut / Panding `1500.00`, AprBill `1,500.00`): both go through the same OCX on the lab
   (CO_SET_NEW.CRYSTAL_RPT = 'O'; `RP_ALL.cs:8201-8220`, `TR_APR_ISU.cs:6762-6800` use `Cr` for 'O'), and the three fields have the
   same format in the files (system default, separator on, 2 decimals: AprBill Field13, AprInOut / AprPan Field20). The same OCX
   groups SalesRtnA4 Os Bal. So the cause is in neither the file nor the engine choice; still unexplained, recorded as desktop
   behaviour. The web copies both (`1500.00`, `1200.00`, `2400.00`): SAME.
2. **A negative system-default field:** SalesRtnA4 Os Bal `-500.00 Dr`, `-34,902.00 Dr`: leading minus, no brackets, grouping kept.
   Web `-21,481.00 Dr`. SAME rule.
3. **A value of 1,00,000 or more on a system-default field:** SalesRtnA4 046/00006 Os Bal `102,707.00 Cr`: groups of three, not
   Indian `1,02,707.00`. Web `,` format is groups of three. SAME rule.
4. **U389 Ledger list zero format of group / grand totals:** D2: Group Total zeros `-`, Grand Total zeros `0.00` / `0.000`. Web
   now: Group Total `-`, Grand Total `0.000`: SAME (U389 PASS, as D2).
5. **MainAcSumm and HuId totals format:** HuId: lines `-`, all TOTAL zeros `0.000`; web the same: SAME. MainAcSumm: no desktop print
   possible (MainAcSumm.rpt is in neither the desktop's Report folder nor `rpt_formats.json`), so its totals format is unknown.
6. **Where the four missing files print from** (none is in the lab desktop's Report folder: LAB-SETUP / installer):
   - SafeStkRpt: Stock Report > Safe > Print, box `Safe Wise Summ Report` answered No (`RP_STOCK.cs:4032`, `:4158-4190`).
   - SalesRtnA4Print: Reports > Sales Report > Sales Bill, box `Sales Return (Creditnote) Report` answered Yes (`RP_ALL.cs:8937-9000`).
   - AprBillImg: Approval Isu > Print when CO_SET_NEW.APR_IMG_PRINT = 'Y' (`TR_APR_ISU.cs:6738`, `:6762`; lab 'N').
   - MainAcSumm: Ledger Report, an account with a Main Ac code: the Cancel button reads Main (`RP_LEDR.cs:11648-11683`); also
     Outstanding > Main Ac (`RP_OS.cs:5484-5573`, not a Lite menu).

## Left open

- A negative Panding TagOth (approval return with Oth Amt) was not made on the desktop.
- Vr / TagCanBill on the app's own View cannot be shown on the lab laptop (LAB-SETUP); G387 is decided on SalesRtnA4's View.
- MainAcSumm: no report file on the desktop, no picture possible.

## Saved / changed during Z20

Desktop (mock, left in place): party 000232 Z20 EXCHANGE PARTY (opening 500 Dr), Sales Return 046/00008 and 046/00009, Credit
Note 346/00015. Existing vouchers only opened and viewed. Web: nothing saved. No setting, book, print file, licence, trial or
clock touched; working date put back to 28/12/2026 at the end.
