# Win(2) D5 and D6: bill pictures with the comparison table, and the screen pictures for #480 (29 Dec 2026)

The Mac asked for these pictures in #480. D5 (the bills) ran on 28-29 Dec 2026 and D6 (the screens) on 29 Dec 2026, from 00:50
to 01:09 local time. Desktop NextDm Lite, July 2025 build (`NextDm.exe` 12 Jul 2025), user abc, company 01, location 00, year
2023-24. The desktop ran on a vendor-agreed trial extension that the owner confirmed. Web lab: company 01, location 01, year
2026-27. The first web bill prints are from build a2da8b194 (28 Dec). The W15 re-prints are from 37ba24b60 (29 Dec, current
main when they were made). Lab data only: the names are lane-prefixed invented names (C1, E3, F1, D5 ...). The company header
on the desktop bills is the lab company's own. Each screen picture is cropped above the taskbar (y < 728). Every picture is
palette-reduced. The full notes are in the lanes' files (`findings\D5.md` and `findings\D6.md` on Win(2)). This page publishes
the pictures and the table. Only PNG files are published: the PDFs the bills were exported to are not masked and stay on the
lab laptop.

## D5: the bills

### Method

The bills were not printed from the app, because the old Crystal OCX fails there (0x800A5023 / 0x800A5036, LAB-SETUP). Each
bill was opened outside the app, through the .NET Crystal runtime that the newer app uses for its own print path (UT_REPORT):

- 32-bit PowerShell loaded `CrystalDecisions.CrystalReports.Engine` 13.0.4000.0 and opened a **copy** of
  `C:\DataCareNextS\Report\<name>.rpt`. The copy was deleted after each run, and no .rpt was saved.
- Connection: the rpt files connect through **ODBC, DSN `Next`**, with Windows sign-in (`Trusted_Connection`). The DSN points to
  database Next23 on the local SQL Express. Each table and sub-report got the DSN, database Next23 and Windows sign-in. No user
  or password was looked up, copied or typed. The DSN was read, not changed. The first try gave the server name instead of the
  DSN and failed with `Failed to open the connection.`. The second try worked.
- Read-only: nothing was written (no INSERT, UPDATE or DELETE, no setting, no staging table). None of these bills reads a
  staging table.
- Selection formula: the `RptFormula` / `SelectionFormula` line of the bill's `BtnPrint_Click`, UT_REPORT branch
  (`unified/src/csharp_nextdm/DataCareNext/`). Formula fields: the values that branch passes to UT_REPORT (`UT_REPORT.cs:254-345`).
  They were worked out by read-only SQL in the same way as `DC_Main.MsAcBal` (`DC_Main.cs:1451-1476`): CR - DR of AC_DATA for the
  party, company 01, location 00, 2023-2024, with `ENTRY_TIME <` (opening) or `<=` (closing) the voucher's date and time.
- The bill was exported to PDF, and page 1 was turned into the PNG published here.
- Is this route the same as the app? For RateCutBill, the app's own OCX View (`D5-rcb-view-desk.png`) and this .NET route
  (`D5-RateCutBill-net-desk.png`) give the same page, field for field.

### Formula values used

| Bill | rpt | Selection formula (company 01, location 00, year 2023-2024) | Formula fields set | Source of the line |
|---|---|---|---|---|
| SalesBillA4Gst | SalesBillA4Gst | SL_DATA 026 / 00040 | OpAmt -3000.00, ClAmt -3000.00 | `TR_SALE.cs:16326-16349` (RtlSale) |
| SalesBillA4 / Hz / Vr | each rpt | SL_DATA 032 / 00004 | OpAmt -60000.00, ClAmt -60000.00 | same |
| PurcBillA4Gst | PurcBillA4Gst | PR_DATA 041 / 00014 | OpAmt 15000.00, ClAmt 317159.00 (book type T: the button sets no gold, and the rpt has no OpGold field) | `TR_PURC.cs:13556-13597` (WithFine) |
| PurcBillA4 | PurcBillA4 | PR_DATA 035 / 00001 | OpAmt -1560.00, ClAmt -60.00, OpGold 5.5, ClGold 5.5, OpSilver 0, ClSilver 0 | same |
| PrRtnBill | PrRtnBill | PR_DATA 048 / 00012 | OpAmt 317159.00, ClAmt 265784.00, OpGold 3, ClGold 3, OpSilver 0, ClSilver 0 | `TR_KR_ISU.cs:5390-5418` |
| OrderBill | OrderBill | SL_ORD_DATA 020 / 00013 | OldItem 'N', OpAmt -43142.00, ClAmt -42642.00 | `TR_SALE_ORD.cs:9796-9830` |
| OrdVchImg | OrdVchImg | same | same (the button picks OrdVchImg only when ORD_IMG_PRINT = Y; the setting was not changed, so the file was run directly) | same |
| OrderCancelVch | OrderCancelVch | SL_ORD_ADJ 081 / 00010 | none ("All" sets no field) | `TR_SL_ORD_ADJ.cs:3809-3815` |
| CashBankBill | CashBankBill (book 001, type F) | CASH_DATA 001 / 00010 | OpAmt -3000.00, ClAmt 2000.00 (party 000227), InVoiceType 'ACCOUNT COPY' | `TR_CASH.cs:3268-3313` |
| TagCanBill | TagCanBill | BAR_CAN_DATA 016 / 00004 | none | `TR_TAG_CAN.cs:5401-5407` |

### Per bill: desktop against web

The web prints were made by other lanes on 28 Dec. The thousands grouping (U415, W11-01) and the web's HSN table (U416) are
already recorded and are not repeated below.

| Bill | Desktop picture | Web picture | Result |
|---|---|---|---|
| SalesBillA4Gst | [`D5-SalesBillA4Gst-desk.png`](../evidence/round2/D5-SalesBillA4Gst-desk.png) (026/00040) | [`W12-sl49-print-web.png`](../evidence/round2/W12-sl49-print-web.png) (SL/00049, same content) | **Figures SAME**: 3 lines, totals `3 6.000 6.000 35052.00 3300.00 38352.00`, CGST / SGST 575.28, Total 39503.00, words, Cash 39503.00, Os 0.00, balances `3000.00 Dr`. Layout only: the desktop has a page number, an invoice-side `State :` row and the `Details of Receiver (Billed to)` heading. The web adds a `Book / Vch` row and the HSN table. Titles are each side's book name |
| SalesBillA4 | [`D5-SalesBillA4-desk.png`](../evidence/round2/D5-SalesBillA4-desk.png) (032/00004) | none (no web A4 print of an estimate) | desktop only: Invoice No blank, the total row prints `1232.00` under Labour, balances `60000.00 Dr` |
| SalesBillHz | [`D5-SalesBillHz-desk.png`](../evidence/round2/D5-SalesBillHz-desk.png) | [`W11-est4hz-print-web.png`](../evidence/round2/W11-est4hz-print-web.png) (032/00004); re-print [`W15-est4hz-print-web.png`](../evidence/round2/W15-est4hz-print-web.png) | the 1240 / 1232 amount is the known W11 data row. The web print of 28 Dec had a minus before the Dr balance (B372). The W15 re-print shows `60000.00 Dr` / `60008.00 Dr`, the same format as the desktop |
| SalesBillVr | [`D5-SalesBillVr-desk.png`](../evidence/round2/D5-SalesBillVr-desk.png) | [`W11-est4vr-print-web.png`](../evidence/round2/W11-est4vr-print-web.png); re-print [`W15-est4vr-print-web.png`](../evidence/round2/W15-est4vr-print-web.png) | the minus is kept on both (`Amt Bal : -60000.00 Dr`, `Os Bal`). Words lowercase without "only" on both. The web prints `-60,000.00` with a separator and this export picture does not (U483, taken back by G387 below: the export is no witness for a separator) |
| PurcBillA4Gst | [`D5-PurcBillA4Gst-desk.png`](../evidence/round2/D5-PurcBillA4Gst-desk.png) (041/00014) | [`W12-pr30-print-web.png`](../evidence/round2/W12-pr30-print-web.png) (041/00030; its line is the desktop's line 2) | rules SAME: line 6300.00 / 173880.00 / Taxable 185880.00, the Other Charg cell blank on the lines with the total under it, `-000nn / Ref No :` invoice no, no ledger balances, CGST / SGST 1.50 %, words "LAKHS", Bill Outstanding = Total |
| PurcBillA4 | [`D5-PurcBillA4-desk.png`](../evidence/round2/D5-PurcBillA4-desk.png) (035/00001, type F) | none (no web F-book purchase) | desktop only: 1000.00 + 500.00 = 1500.00, Fine 15.000, Opning Bal `1560.00 Dr` to Closing `60.00 Dr`, Gold `5.500 Cr` |
| PrRtnBill | [`D5-PrRtnBill-desk.png`](../evidence/round2/D5-PrRtnBill-desk.png) (048/00012, type F) | none (the web return is type T, PrRtnBillGst) | desktop only: 7.500 x 6300 + labour 4125 = 51375.00 with no labour column, `317159.00 Cr` to `265784.00 Cr`, Gold `3.000 Cr` |
| OrderBill | [`D5-OrderBill-desk.png`](../evidence/round2/D5-OrderBill-desk.png) (020/00013) | [`W10-ord15-print-web.png`](../evidence/round2/W10-ord15-print-web.png) (SOR/00015); re-print [`W15-ord15-print-web.png`](../evidence/round2/W15-ord15-print-web.png) | columns, words style, Delevery and Total Advance SAME. The 28 Dec web print had a minus before the Dr balance (B372). The W15 re-print shows `60008.00 Dr` / `45008.00 Dr`, the desktop's format (the figures are other vouchers) |
| OrdVchImg | [`D5-OrdVchImg-desk.png`](../evidence/round2/D5-OrdVchImg-desk.png) | none | same page as OrderBill for this voucher: the lab has no images (IMAGE_DATA 0 rows), so the image area is empty |
| OrderCancelVch | [`D5-OrderCancelVch-desk.png`](../evidence/round2/D5-OrderCancelVch-desk.png) (081/00010) | [`W12-orc5b-print-web.png`](../evidence/round2/W12-orc5b-print-web.png) (ORC/00005) | **SAME** rules: `Rs : 5000.00` (no separator), `Ruppes : FIVE THOUSAND`, Amt Bal `0.00 Dr` and Net Due `0.00 Cr`, Chq No row, no page number |
| CashBankBill | [`D5-CashBankBill-desk.png`](../evidence/round2/D5-CashBankBill-desk.png) (001/00010) | [`W12-rct16-print-web.png`](../evidence/round2/W12-rct16-print-web.png) (RCT/00016) | **SAME** rules: Amt Bal without minus plus Dr / Cr, `Rs : 5000.00`, words, Net Due. The desktop's `ACCOUNT COPY` label comes from the newer UT_REPORT View path; the July 2025 OCX View sets none, and the web prints `ORIGINAL`: not a finding |
| TagCanBill | [`D5-TagCanBill-desk.png`](../evidence/round2/D5-TagCanBill-desk.png) (016/00004) | [`W12-tgc8b-print-web.png`](../evidence/round2/W12-tgc8b-print-web.png) (TGC/00008, same content) | figures SAME (1 / 6.400 / 6.400, Rate and Item Amt `-`, totals `0.00` / `1200.00`, Party blank). Line Oth Amt: export picture `1200.00`, web `1,200.00` (U483, taken back by G387 below) |

### The Mac's rulings in #480

- **B372** (the web's minus before a Dr ledger balance on SalesBillHz and OrderBill): already fixed on main (#687). The W15
  re-prints on 37ba24b60 confirm it: `W15-est4hz-print-web.png` and `W15-ord15-print-web.png` print the plain amount and Dr,
  as `D5-SalesBillHz-desk.png` and `D5-OrderBill-desk.png` do.
- **U483**: the picture wins. The TagCanBill line Oth Amt prints without the comma. The SalesBillVr opening and closing balance
  (`Amt Bal`, `Os Bal`) print without the separator (`W15-est4vr-print-web.png` still has it; `D5-SalesBillVr-desk.png` does not).
  **Taken back by G387 (the Mac, 1 Jan 2027)**, see the correction below.

### Correction of 1 Jan 2027 (G387): the export route is no witness for a separator

Win(2) Z20 printed one voucher both ways: Sales Return 046/00007, `Os Bal` (`@ClAmt`, a system-default field with the separator
stored on). The app's own View (the OCX of the July 2025 build) prints `-34,902.00 Dr`; the .NET export route of this page prints
`-34902.00 Dr`. 046/00006 on the View: `102,707.00 Cr` (groups of three). So the export drops the separator of every
system-default field, and this page's pictures say nothing about those fields. The Mac decided to follow the app's own View
(`WIN2-Z20.md`).

Which rows of this page rest on an export picture for a separator, field by field (`extraction_output/rpt_formats.json`, id 17
"use system defaults" true, separator stored on):

| Bill | System-default fields on the page | What this page decided from the picture | Now |
|---|---|---|---|
| SalesBillVr | `@OpAmt` PHa Field7, `@ClAmt` GF1p Field54 | U483: no separator | **taken back**: `-60,000.00 Dr`, as the file and as SalesRtnA4's `Os Bal` on the View |
| TagCanBill | line Oth Amt GH2a Field13 (`BAR_CAN_DETL.OTH_AMT`) | U483: no separator | **taken back**: `1,200.00`; the total `#RTotal5` (own format, no separator) stays `1200.00` |
| SalesBillHz | line Lbr Rate / Oth Amt GH2a Field12 / Field13 | nothing (no figure of 1,000 or more on the picture) | the web follows the file (`2,`): no change |
| OrderBill, OrdVchImg | line Lbr Rate / Oth Amt GH2a Field12 / Field13 | nothing | the web follows the file: no change |
| PurcBillA4, PrRtnBill | SR_NO, Touch, West, Rate, Net Amt (Da Field8 to Field16) | nothing (figures read, no separator ruling) | the web follows the file (`PLAIN_PURCHASE`): no change |
| OrderCancelVch `Rs : 5000.00`, CashBankBill, the GST bills, RateCutBill | none printed: their amounts have their own format without a separator | SAME | the export is a good witness for own-format fields: no change |

Only the two U483 fields had been set apart from their file; `billFormats.test.ts` now holds every field of these bills against
its file with no exception. The web pictures before and after are in `WIN2-Z20.md`.
- **Page number, invoice-side State row, 'Details of Receiver' heading** on SalesBillA4Gst: web layout (D8), no change.
- **HSN table** on the web's SalesBillA4Gst and PurcBillA4Gst: the recorded addition (U416).

### RateCutBill: SAME

The lab had no Wh Sales voucher without lines, so one was made on each app through the screens, printed, compared and then
deleted: desktop 034/00011 and web WHS/00031, party `D5 RATECUT PARTY`, Ac Fine Cr 0.970 at 1gm Rate 7000, Ac Amt 6790.00.

| Picture | What it shows |
|---|---|
| [`D5-rcb-view-desk.png`](../evidence/round2/D5-rcb-view-desk.png) | Desktop Print Menu > View (the app's OCX), RateCutBill for 034/00011 |
| [`D5-RateCutBill-net-desk.png`](../evidence/round2/D5-RateCutBill-net-desk.png) | The same voucher through the .NET route (OpAmt 0.00, ClAmt -6790.00, OpGold 0.000, ClGold 0.970): the same page |
| [`D5-rcb31-print-web.png`](../evidence/round2/D5-rcb31-print-web.png) | Web WHS/00031, Print Menu > View (`file=WhSalesBill`, which the server turns into the RateCutBill layout) |

Both print `Receive (Jama) Fine : 0.970`, `10 Gm Rate : 7000.00`, Total amount 6790.00, Os Amt 6790.00, an empty Vch Desc,
Oppning Bal blank `Dr`, Closing Bal `6790.00 Dr`, OppningGold blank `Dr`, Closing Gold `0.970 Cr`, Oppning / Closing Silver
blank `Dr`, and leave out the zero rows. Layout only: the desktop has a page number `1` and a framed box. The title is each
side's book name (`Wh Sales` / `WHOLESALE SALE`). Hand sum: 0.970 x 7000 = 6790.00. The label says `10 Gm Rate`, but on both
apps the amount is per gram (the rpt's own label, copied by the web; recorded only).

### Masked in the D5 pictures

- Desktop bills: lane D5 covered the company mobile number and the party mobile number with white boxes. This copy adds the
  "(masked)" label on them. The company GSTIN on `D5-SalesBillA4Gst-desk.png`, `D5-SalesBillA4-desk.png` and
  `D5-PurcBillA4Gst-desk.png` is covered with a white box "(masked)".
- Web bills: the party mobile number is covered with a white box "(masked)" on `W12-sl49`, `W11-est4hz`, `W11-est4vr`, `W12-pr30`,
  `W10-ord15`, `W12-orc5b`, `W12-rct16`, `W15-est4hz`, `W15-est4vr` and `W15-ord15`. `W12-tgc8b` and `D5-rcb31` show no number.

## D6: the screens with a voucher open

Each voucher was loaded on its own screen with the `<` button (loads the previous saved voucher). Its header (book, number,
date, party) was checked read-only in Next23 for the sales, purchase, order and approval vouchers, and all were equal. Nothing
was saved, edited or deleted: each tab was closed with its own Exit, and no save question appeared. Reports were only run, not
printed. Each picture is the whole DataCare window, 1366 x 728, with DataCare alone in front. The Sales load raised the known
LAB-SETUP box for the missing NextImage database. It was answered Continue, and the picture was taken after it.

In every D6 picture the date after `Service End :` in the bottom bar is covered with a white box "(masked)".

| Picture | What it shows | Also masked |
|---|---|---|
| [`D6-sales-desk.png`](../evidence/round2/D6-sales-desk.png) | Sales, Gold Tax Invoice (026) 00040, 08/01/2024, 000227 E3 CUSTOMER ONE, 3 lines F1GLD, total 39,503.00 | nothing |
| [`D6-purchase-desk.png`](../evidence/round2/D6-purchase-desk.png) | Purchase, Gold Purchase Tax (041) 00016, 02/01/2024, 000226 E2 SUPPLIER TWO, 2 item lines, 2 tag lines and a stone line, total 1,99,714.00 | nothing |
| [`D6-sales-return-desk.png`](../evidence/round2/D6-sales-return-desk.png) | Sales Return (046) 00007, 15/12/2023, 000203 C1 RAMESH, tag ORG00016, 25,000.00 | nothing |
| [`D6-purchase-rtn-desk.png`](../evidence/round2/D6-purchase-rtn-desk.png) | Purchase Return Gold (048) 00014, 03/01/2024, 000225 E2 SUPPLIER ONE, 3 lines, total 1,08,522.00 | nothing |
| [`D6-sales-order-desk.png`](../evidence/round2/D6-sales-order-desk.png) | Sales Order (020) 00016, 12/01/2024, 000227 E3 CUSTOMER ONE, 1 line F1GLD 5.000, advance 5,000.00 | nothing |
| [`D6-wh-sales-desk.png`](../evidence/round2/D6-wh-sales-desk.png) | Wh Sales 00010, 12/01/2024, 000228 E3 CUSTOMER TWO, F1GLD 4.000 g at touch 92 = fine 3.680 | nothing |
| [`D6-approval-isu-desk.png`](../evidence/round2/D6-approval-isu-desk.png) | Approval Issue (018) 00012, 15/01/2024, 000227 E3 CUSTOMER ONE, F1GLD 1.000 | nothing |
| [`D6-approval-rtn-desk.png`](../evidence/round2/D6-approval-rtn-desk.png) | Approval Return (019) 00011, 15/01/2024, 000227 E3 CUSTOMER ONE, against Isu 00012 2023-2024 018 | nothing |
| [`D6-tag-opening-desk.png`](../evidence/round2/D6-tag-opening-desk.png) | Tag Opening (Opening Stock) 00015, 26/12/2023, Gold, ORG ORG00060 6.000 g, labour 3,000.00 | nothing |
| [`D6-order-cancel-desk.png`](../evidence/round2/D6-order-cancel-desk.png) | Order Cancel 00010, 14/01/2024, order 00016 000227 E3 CUSTOMER ONE 5,000.00, paid from 00001 CASH ON HAND | nothing |
| [`D6-stock-adjust-desk.png`](../evidence/round2/D6-stock-adjust-desk.png) | Stock Adjust 00004, 30/12/2023, + F1GLD 1 pc 1.000 g | nothing |
| [`D6-ledger-report-desk.png`](../evidence/round2/D6-ledger-report-desk.png) | Ledger Report account list on open: all accounts with a balance, 19 rows on view, totals 46,03,781.04 Dr / 45,72,276.49 Cr | the Mobile column (17 cells, masked by lane D6) |
| [`D6-ledger-party-vouchers-desk.png`](../evidence/round2/D6-ledger-party-vouchers-desk.png) | Ledger Report, 000203 C1 RAMESH opened by double-click on its row, 01/04/2023 - 28/12/2026: voucher rows Sales Ret / Gold Tax Invoice / Sales Order / Order Cancel / Gold URD | the party's mobile in the bottom bar (masked by lane D6) |
| [`D6-stock-report-desk.png`](../evidence/round2/D6-stock-report-desk.png) | Stock Report, Item tab, Gold, All, 01/04/2023 - 28/12/2026: 7 items and the total (Cl 24 pcs 304.400) | nothing |
| [`D6-tag-stock-desk.png`](../evidence/round2/D6-tag-stock-desk.png) | Tag Stock, Stock Tag, Gold, Tag Wise, as on 28/12/2026: 28 tags, 158.2 / 156.7 (the 2023-24 lab tags) | nothing |

The mobile numbers on the lab accounts are made-up numbers, and they are masked anyway. Every picture on this page was
opened and looked at. Apart from the boxes listed, none shows a realistic personal name, a phone number or a GST or
registration number.
