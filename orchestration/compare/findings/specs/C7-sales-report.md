> **Verifier notes (2 Dec 2026, against `origin/main` 74afeb57).** (1) Row `tCustName`: it is **not** a filter of the Sales or Purchase buttons. In `RP_ALL.cs` the box is read only by the order branch (`btnOrdRpt_Click :8401`, `btnOrdAdvance_Click :8467`, `btnOrdAdj_Click :8533`, `btnOrdWithBill_Click :9759`, `BtnOrdMakePan_Click :10961`, `btnDesignSumm_Click :11871`, `btnbillwiseordadj_Click :12629`) and by its own Enter check (`:9685`); on Sales Report and Purchase Rpt it is visible but does nothing, so finding C7-06 was rejected. (2) The "web enables 6 buttons (G53)" note is out of date: since #374 (WP-R2) all 13 buttons run, with the mnemonic captions (U127), PDF output (G54) and the session data type (B10); the table cells no longer wrap (U126). (3) The statement "Print / Save / Delete do nothing on this panel in Lite" stands. (4) The report content of Sales Reg, Item Wise, Group Sales and Employ Sales was not compared on the web after #374.

# Spec: Sales Report (desktop `RP_ALL`, panel "Sales", Lite menu "Sales Report")

Source: `unified/src/csharp/DataCareNext/RP_ALL.cs` (12,662 lines). The same form class `RP_ALL` serves Sales Report, Purchase Rpt, Approval Rpt,
Order Report (and, outside Lite, Schemes, Item In/Out, Bullion); the opened menu decides which panel is shown (`RP_ALL_Load`, :6629-6770: `PanelSale`
for Sales Report, `PanelPurc`, `PanelApr`, `PanelOrder`). Screens: `evidence/C7/C7-sales-open-desk.png`, [`C7-sales-salesreport-dlg-desk.png`](../../evidence/C7/C7-sales-salesreport-dlg-desk.png),
[`C7-sales-salesreport-desk.png`](../../evidence/C7/C7-sales-salesreport-desk.png), [`C7-sales-sales-reg-desk.png`](../../evidence/C7/C7-sales-sales-reg-desk.png) (print failure box); web [`C7-sales-open-web.png`](../../evidence/C7/C7-sales-open-web.png), [`C7-sales-sales-report-dlg-web.png`](../../evidence/C7/C7-sales-sales-report-dlg-web.png),
[`C7-sales-sales-report-web.png`](../../evidence/C7/C7-sales-sales-report-web.png).

Every button of this report runs a **Crystal print/preview**, not an on-screen grid. The web shows the same content as a table (D8 allows this).

## 1. Screen, in tab order (centred block, caption "Sales Report")

| Source name | Label | Type | Default | Notes |
|---|---|---|---|---|
| `mFromDt` (TabIndex 0) / `mToDt` (1) | From / To Date | masked dd/MM/yyyy | both = system date (02/12/2026) for Sales; Purchase From = year opening (RP_ALL.cs:7175-7203); Approval and Order From = 01/01/2010 | focus on From at open (screenshot: From selected); Enter runs `DC_Main.SetDate` then Tab (`mFromDt_KeyDown`, :7510) |
| `tLcCode` (2) + `tLcName` | lc Code (the caption renders "Ic Code") | text | `00` + `H/O MAIN BRANCH` (session location) | Enter: unknown code opens the location help (:7680); the name is shown next to the code |
| `tBookCode` (3) + `tBookName` | Book | text | blank | Enter: blank allowed; unknown code opens the book help (`BOOK_NAME`, `CO_BOOK`), :7288 |
| check box `Select Book` | Select Book | check | off | ticking opens a multi-select of books; `Book Selection Not Done...` / `Book Selection is Ok...` boxes (:11392, :11398); the chosen codes go into `ScelectBook` and the formula `{SL_DATA.CO_BOOK} in [..]` |
| `tItCode` (4) + `tItName` | Pr Code | text | blank | Enter: product help (:7431) |
| `tGrCode` (5) + `tGrName` | Gr Code | text | blank | Enter: group help (:9208) |
| `tAcCode` (6) + `tAcName` | Party Code | text | blank | Enter: account help (:7336) |
| `tCustName` (7) | Cust Name | text | blank | **missing on the web** (C7-06); Enter handler :9676 |
| `cboCity` (8), `cboArea` (9) | City, Area | combo | blank | distinct AC_MAST city / area |
| `cboItemTyp` (10) | Item Type | combo | blank (all) | first letter goes to `ITEM_MAST.IT_TYPE` |
| `cboEmploy` | Employ | combo | blank | code = first 3 chars of the text |

Buttons (13, all enabled; web enables 6, plan G53): `&Sales Report`, `&Sales Reg`, `&Item Wise`, `Employ  Sales`, `&Sales Bill`, `&Cash/Bank Bill`,
`Emp  WhSales`, `&Wh Sales`, `&Wh Summ`, `&Counter Sales`, `&Group Sales`, `&Sale With Order`, `&Labour Work` (the B2B and Item Bill buttons are hidden, :4410, :4437).
Bottom bar: Print, Save, Cancel, Delete, Exit (Print/Save/Delete do nothing on this panel in Lite; Esc or Exit closes).

## 2. Flow, help lists, message boxes
* Typing a valid code + Enter fills the name next to it and moves on (Tab order above). An unknown code opens `MS_HELP` for that master. Blank + Enter moves on (all).
* Pressing a report button builds the Crystal selection formula from the boxes and shows the preview (`Module_Save.ShowReportPreview` / `Cr.Action`). Esc/Exit closes the preview, the form stays.
* Message boxes (exact text): `Sales Return (Creditnote) Report` Yes/No (default button No, MsgBoxStyle 260) after **Sales Report**, **Sales Reg** and **Item Wise** (:7584, :7734, :7838) and after **Sales Bill** (:9053, style 4): **Yes** = the sales-return version of the report (`SaleRtnReport`, `SalesRtnSumm`, `SalesRtnItem`, filter `RTN_NET_AMT <> 0`), **No** = the sales version; `Wh Sales Bill Print` (Wh Summ, :11009); `Only Item Sales With Order` (Sale With Order, :11749); `Only Design Summery Report..` (Group Sales, :11889, :11906); `Please Select Book Code First And Try...` (Cash/Bank Bill without a Book, :9810); `Book Selection Not Done...` / `Book Selection is Ok...`.
* On this laptop the preview of Sales Reg / Item Wise / Group Sales did not open: unhandled exception box `Exception from HRESULT: 0x800A5036.` (Crystal engine, Continue/Quit; Continue returns to the form). Sales Report itself opened.

## 3. Calculations: the "Sales Report" button (answer No)
Crystal file `SaleReport.RPT`, title `RptTitel = 'Sales Report From dd/MM/yyyy To dd/MM/yyyy'`, selection formula (BtnSlRpt_Click, RP_ALL.cs:7572-7680):
```
{SL_DATA.CO_CODE}=co AND {SL_DATA.CO_YEAR}=year AND {SL_DATA.NET_AMT} <> 0 AND {SL_DATA.VCH_DATE} between From and To
[AND {SL_DATA.LC_CODE}=lc] [AND {SL_DATA.CO_BOOK}=book] [AND {SL_DATA.AC_CODE}=party] [AND {AC_MAST.AC_CITY}/AC_AREA/AC_STATE=..]
[AND {SL_DATA.EMP_CODE}=left(employ,3)] [AND {SL_DATA.CO_BOOK} in [selected books]] [AND {BOOK_DATA.DATA_TYPE}=session data type when A or B]
[AND {ITEM_MAST.IT_TYPE}=left(item type,1)]
```
(UAE company variant uses `NET_AMT + TOT_TAX_FREE_AMT <> 0`.) Sales returns are stored in `SL_DATA` too (books such as 046), so they appear under their own book heading.
Report layout seen ([`C7-sales-salesreport-desk.png`](../../evidence/C7/C7-sales-salesreport-desk.png), period 01/04/2023-31/03/2024): title `Sales Report From 01/04/2023 To 31/03/2024`; columns
`Tag No | Item Code & Name | Pcs | GrossWt | Net Wt | Net Amt / Rate | Disc / L.Rate | Tax / LbrAmt | Bill Tot / Net Amt`; groups by book: `026 Gold Tax Invoice`, `046 Sales Return`;
per voucher a bold line `01/12/2023 00001 C1 RAMESH 64500.00 500 1920.00 65920.00` then item lines `GOLD ORNAMETNS 1 10.000 10.000 6000.00 450.00 4500.00 64500.00`.
Worked example (desktop mock data): vouchers 026/00001 C1 RAMESH 64,500 + disc 500 + tax 1,920 = Bill 65,920; 026/00002 C1 PUNE 32,000 / 0 / 960 / 32,960; 026/00003 C1 RAMESH 64,500 / 500 / 1,920 / 65,920; 046/00002 (Sales Return) C1 RAMESH 6,450 / 0 / blank / blank (its `TOT_AMT` is 0 in `SL_DATA`). Footer: `167450 | 1000 | 4800 | 164800` (Net Amt = 64,500+32,000+64,500+**6,450**, i.e. the return is added to the net amount; Disc 1,000; Tax 4,800; Bill Tot 164,800 = the three sales only because the return's Bill Tot is empty) and a second line `4 | 29.000 | 29.000 | 11450.00` (pcs, gross, net weight, labour 4,500+2,000+4,500+450).
`SQL to reproduce` (Next23): `SELECT CO_BOOK,VCH_NO,AC_CODE,NET_AMT,DISC_AMT,TOT_AMT FROM SL_DATA WHERE NET_AMT <> 0 AND VCH_DATE BETWEEN '2023-04-01' AND '2024-03-31' ORDER BY CO_BOOK,VCH_NO`.

## 4. The other twelve buttons (Crystal file / what changes)
| Button | Report file (RptName) | Specifics |
|---|---|---|
| Sales Reg | `SalesSumm` (No) / `SalesRtnSumm` (Yes) | date-wise register: Bill no, date, party name, city, mobile, PAN, GST no, net amt, CGST, SGST, total, cash, bank, advance, old gold, old silver, kasar, outstanding |
| Item Wise | `SalesItem` / `SalesRtnItem` | item groups, per item the voucher lines with pcs, weight, rate, amount |
| Employ Sales | `EmpSaleReport` (:9192) | per employee, bill amount, kasar, net amount |
| Sales Bill | `SalesRtnA4Print` and the bill print forms (:9066) | Yes/No box as above; prints the invoices of the period |
| Wh Sales / Wh Summ / Emp WhSales | `WhSalesIsuRec` (:8989), Wh Summ (:11010), :11265 | wholesale-book variants; `Wh Sales Bill Print` Yes/No |
| Cash/Bank Bill | `CashBankBill` / `CashBankBillAc` (:9834-9838) | needs a Book; message `Please Select Book Code First And Try...` |
| Counter Sales | :11658 | counter-wise sales |
| Sale With Order | :11735 | `Only Item Sales With Order` Yes/No |
| Group Sales | :11928 | item-group totals; `Only Design Summery Report..` Yes/No |
| Labour Work | :12020 | labour (making) work report |
Each uses the same filter formula as section 3 with its own report file and extra tables.

## 5. Save / edit / delete: none (read-only).

## 6. Edition branches
Hidden in every edition shown here: `btnb2bSl`, `btnItmSl`. Company-name branch `MCo_SName = "UAE"` uses `SlTaxRpt`. Registration-specific bill prints (`SSRegSrNo`) exist inside the Sales Bill / Wh buttons and are not Lite behaviour.
