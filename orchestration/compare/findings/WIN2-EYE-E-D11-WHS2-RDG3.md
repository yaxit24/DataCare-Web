# Win(2) EYE, lane E, D11, WHS2 and RDG3: prints as pages, the Company form after Save, a Credit Note exchange, two print checks (1 Jan 2027)

Five Win(2) lanes from 1 Jan 2027. EYE and lane E looked at prints as whole pages, desktop beside web. D11 ran on the Lite
desktop (NextDm Lite, user abc, company 01, year 2023-24). WHS2 and RDG3 only read files, code and the lab web database.
D10 is already in the repo: [WIN2-D10-RPT26-G391.md](WIN2-D10-RPT26-G391.md) (#754).

Pictures are in [`win2-eye-e-d11/`](win2-eye-e-d11/) and, for G502, in [`../evidence/G502/`](../evidence/G502/). They are
PNGs only. Mobiles, GSTINs and the desktop's Service End date are masked. The names are mock or lab names (Demo Jeweller,
E2E Jeweller, D11 EXCHANGE PARTY, C2 MEHTA). The desktop prints carry the lab company's own header.

## EYE: Lite prints compared as pages

EYE read pairs of pictures only: no browser, no code, no SQL. It found two kinds of difference.

| Kind | Prints | What the eye sees | What became of it |
|---|---|---|---|
| Broken copy of the desktop page | Order forms | Totals under the last line, open frame | G393, #756 (merged) |
| Broken copy | TagCanBill, OrderCancelVch | Open frame, no column rules; no Rs box, no stamp box | G394, #759 (merged) |
| Broken copy | Tag numbers and HUIDs on the Crystal prints | Cut or shrunk | G397, #769 (approved, with `main` in) |
| Broken copy | Ledger Gold No and Silver No; long party name in the Sales Report; WhSalesBill balance captions | Frame stops under Net Fine; name shrunk to a tiny font; captions wrap | G398a-c, #770 (merged) |
| Broken copy | GSTR 1 (and GSTR 2) | Grand Total on every page; loose head | G502, #772 (merged) |
| Web design, not a copy | The `docChrome` voucher bills: SalesBillA4 / A4Gst / Hz / Vr, PurcBillA4Gst, PrRtnBillGst, SalesRtnA4, Credit Note, CashBankBill, RateCutBill, WhSalesBill | Blue head row, no outer frame, totals under the lines, footer in dashed rules | Open with the owner (1 Jan 2027); until then no bill is switched. G396, #767 (merged) keeps their colours on paper without Background graphics |

The reports (ledgers, stock, HUID, cash and bank, order report, GSTR 3) looked the same as the desktop to the eye. The small
report faults went to lane E.

## Lane E: the Company form after Save, and the eye list's gaps

### Company > Company after Save: SAME

| Side | What happens | Source |
|---|---|---|
| Desktop | Save of company 01 shows "Data Are Saved.", then `CLEAR_DATA()`: a blank form, Co Code = highest + 1, cursor in Co Name | `MS_COMPANY.cs:5899` (Save), `:6063-6074` (existing company), `:5633-5708` (CLEAR_DATA) |
| Web | `PUT /company-identity` 200, "Data Are Saved.", a blank form with Co Code 04, cursor in Co Name | `masters/companies/page.tsx:430-456` (onSave), `:157-180` (startNew) |

Verdict: **SAME**. No number. Two small differences are deliberate and already recorded: the web keeps State 24 / GUJARAT
(owner decision O5), and the web shows a status line where the desktop shows a modal box. Picture:
[`E-co-2-aftersave-web.png`](win2-eye-e-d11/E-co-2-aftersave-web.png).

### New print findings and what became of them

All prints were made as real A4 PDF pages, not cut from a wide window.

| Print | Finding | Sev | What became of it |
|---|---|---|---|
| GSTR 1 | Grand Total on every page; head block not boxed; flat IGST / CGST / SGST head; invoice over 2 lines; Indian separators ([`E-gstr1-a4-p1-web.png`](win2-eye-e-d11/E-gstr1-a4-p1-web.png)) | B | G502, #772 (merged), by the March `Gstr_1.xml` |
| OrderCancelVch (before #759) | Boxed title bar, square frame, no Rs box, no stamp box ([`E-orc5-a4-p1-web.png`](win2-eye-e-d11/E-orc5-a4-p1-web.png)) | B | G394, #759 (merged) |
| Silver ledger No | Frame and column rules stop under Net Fine / Closing, as Gold No | C | G398a, #770 (merged) |
| WhSalesBill WHS/00004 | Vch Desc missing; only Gr Wt totalled; Bill Total 1,000 under Outstanding 57,100 ([`E-whs4-a4-p1-web.png`](win2-eye-e-d11/E-whs4-a4-p1-web.png)) | B (to check) | Checked by WHS2 (below) |
| Purchase Report | Prints the Sales Report column set | C | Checked by RDG3: G500 (below) |
| Bill Wise Adjust | Total Adv. filled on bill lines | C | Checked by RDG3: G501 (below) |
| Other reports | Tiny dates (Sales Item Wise Yes, Purchase Item Wise); changed titles; empty OTHER group with zeros; a page per book or per party | C | A comfort list; no number |
| Order reports | SOR/00001-00003 print no party name | - | Data, not the renderer: B212 (RDG3) |
| Confirmed SAME on A4 | AprBill, Tag Stock Summ Yes / No (the page number prints), Sales Order, Sales Return Register, Purchase Register, Order Adjust, Making Panding, Stock Product / Safe, Ac Purc ledger | - | - |

## D11: a Credit Note exchange, Gstr 1 / 3 / HSN, a long Vch Desc, the Company form

November 2023 was empty before the test. New party 000234 D11 EXCHANGE PARTY (Gujarat, no GSTIN, B2C).

### Two exchanges on Credit Note 346

The screen taxes only the Payment-column net: `Sale Tax = round(Payment Net x 3 / 100)` (`TR_SALE_RTN.cs:16255-16277`).

| Voucher | New piece | Return | Screen | Stored | Picture |
|---|---|---|---|---|---|
| 346/00017 | 10 g, 60,000 | 4 g, 24,000 | Received 36,000, tax 0 | SL_DATA TAX_AMT 0, TOT_AMT 36000; TAX_DATA NET_AMT 24000, TAX 0; no tax legs in AC_DATA | [`D11-ex1-ready-desk.png`](win2-eye-e-d11/D11-ex1-ready-desk.png) |
| 346/00018 | 4 g, 24,000 | 10 g, 60,000 | Payment 36,000, tax 1,080, total 37,080 | SL_DATA TAX_AMT 1080, RTN_TOT_AMT 37080; TAX_DATA NET_AMT 60000, TAX 540 + 540; AC_DATA GST leg 1,080 | [`D11-ex2-ready-desk.png`](win2-eye-e-d11/D11-ex2-ready-desk.png) |

The line rows (SL_DETL, SL_DETL_RTN) carry no tax on either voucher.

### Gstr 1, Gstr 3 and HSN, 01/11/2023 to 30/11/2023

| Report | What printed | Source |
|---|---|---|
| Gstr 1 ([`D11-gstr1-desk.png`](win2-eye-e-d11/D11-gstr1-desk.png)) | CR-00017 24,000 plus, no tax; CR-00018 60,000 plus, 540 / 540, total 37,080; Grand Total 84,000 / 540 / 540 / 37,080 | Lab `Gstr_1.rpt` is the 2019 file, with no TAX_SIGN. The March file negates the `-` rows |
| Gstr 3 ([`D11-gstr3-desk.png`](win2-eye-e-d11/D11-gstr3-desk.png)) | Inward Intra State 84,000 / 540 / 540; Payable blank; Balance 84,000 / 540 / 540 | Lab `Gstr_3.rpt` is byte-identical to `unified/reports/Gstr_3.rpt`. It does negate: Payable is blank only if Sum(@GrossVal) < 0. The minus sign is just not printed |
| HSN | 7113: Nwt -14.000, Amount -84,000, Tax 0 | `RP_GST.cs:2664-2718`: only the returned goods, no tax; the new pieces are in no union |

### Order print with a 101-letter Vch Desc

Sales Order 020/00018, exported through the .NET runtime from `OrderBill.RPT` (md5-identical to the repo's). The description
wraps to three lines. The rule under Net Amount (Line11, Top 285) stays at 285 twips, so it runs between line 1 and line 2
of the description. The in-app View failed with 0x800A5036: LAB-SETUP, not a product finding. Pictures:
[`D11-order-ready-desk.png`](win2-eye-e-d11/D11-order-ready-desk.png),
[`D11-order-print-desk.png`](win2-eye-e-d11/D11-order-print-desk.png),
[`D11-order-desc-zoom-desk.png`](win2-eye-e-d11/D11-order-desc-zoom-desk.png).

### The Company form

It opens in new-company mode (Co Code 02). Enter on row 01 loads company 01 in edit. Save was not pressed: it always
re-inserts CO_MAST and updates a trial value (`MS_COMPANY.cs:5931`, `:5977`, `:6042`). By the source, Save of 01 ends in
`CLEAR_DATA()`, the same state as lane E's web picture. Pictures:
[`D11-company-open-desk.png`](win2-eye-e-d11/D11-company-open-desk.png),
[`D11-company-01-edit-desk.png`](win2-eye-e-d11/D11-company-01-edit-desk.png).

### Decisions

| Item | Decision | Who, when, where |
|---|---|---|
| Exchange tax on the net, Gstr 1 / 3 / HSN figures | SAME as the web | Win(3), 1 Jan 2027, #751 |
| Credit Note exchange, the Gstr 3 sign, G500 | Written in the handbook | #763, 1 Jan 2027 |
| Order print Vch Desc crossing the rule | As the desktop (the xml) | G393 #756 already prints it so |
| A note on the above for the web build | U502 note | #773 (Win(3)) |

## WHS2: the WhSalesBill summary (G399)

WHS/00004: one line, 999 GOLD, fine 9.350 sold at 6000 (56,100) with labour 1,000; net 57,100.

| Caption | Web | Desktop | Value | Verdict |
|---|---|---|---|---|
| Isu/Rec Fine, Sales Amt | `wholesaleSaleBill.ts:157` SL_NET_AMT - DR_AMT | `WhSalesBill.xml:522` @SlAmt | 57100 | SAME |
| Bill Total, Sales Amt | `:177` DR_AMT + SL_LBR_AMT | `:471` @DrTot | 1000 | SAME (the desktop's own formula) |
| Bill Outstanding, Sales Amt | `:187` SL_BILL_OS | Field25 `:1959` | 57100 | SAME |
| Sales Fine (all rows) | `:155`, `:175`, `:185` | @IsuFine, @TotIsuFine | blank | SAME: sold at a rate, so no fine leg |
| Totals under the lines | `:83-87` Gr Wt per group | the only summary field `:549` | 10.00 | SAME |
| Vch Desc | `:206-207` hidden when empty | Section30 `:1986`, always printed | empty | DIFFERENT (C) |

**G399 closed SAME**: Bill Total is rate-cut money plus labour, by the desktop's design. Not a money fault. The Vch Desc
caption went into G398c, #770.

## RDG3: Purchase Report head, SOR party names, Bill Wise Adjust

| No | Finding | Source | Verdict | What became of it |
|---|---|---|---|---|
| G500 | The web Purchase Report prints the Sales Report head | Repo `PurcReport.xml:687-870` has the same captions as `SaleReport.xml:725-908`; the lab `PurcReport.RPT` is a 2019 file (blob `c7bec482`, repo `2b810c7d`) | LAB-SETUP: the web follows the repo file | The March file decides (U398). Open question: which file the customer package ships |
| - | SOR/00001-00003 print no party name | `SL_ORD_DATA.AC_NAME` is empty; reports print that field (`OrdAdvRpt.xml:508`, `orderQuery.ts:53`) | Data, saved by an early build | B212, fixed on main (`salesOrder.ts:637`); the lab rows were never repaired |
| - | Bill Wise Adjust: sales-bill lines print the bill total | `OrdAdjBillWise.xml:725` SL_DATA.TOT_AMT | SAME | Not a fault |
| G501 | Bill Wise Adjust: Order Cancel lines print `0.00` | `orderQuery.ts:157` COALESCE to 0; desktop NULL prints blank | DIFFERENT (small) | #770 (merged) |

## G502 pictures (GSTR 1 and GSTR 2 on A4, mock data)

| Picture | What it shows |
|---|---|
| [`G502-gstr1-a4-p1-before.png`](../evidence/G502/G502-gstr1-a4-p1-before.png) | Before: loose head, flat tax head, Indian separators |
| [`G502-gstr1-a4-p2-before.png`](../evidence/G502/G502-gstr1-a4-p2-before.png) | Before: page 2 with a boxed Grand Total row |
| [`G502-gstr1-a4-p1-after.png`](../evidence/G502/G502-gstr1-a4-p1-after.png) | After: closed head grid, two-row tax head, no separators |
| [`G502-gstr1-a4-p2-after.png`](../evidence/G502/G502-gstr1-a4-p2-after.png) | After: Grand Total once, after the last bill |
| [`G502-gstr2-a4-p1-after.png`](../evidence/G502/G502-gstr2-a4-p1-after.png) | After: GSTR 2 with the same paper (rows 1-2 only) |
| [`G502-gstr2-a4-p2-after.png`](../evidence/G502/G502-gstr2-a4-p2-after.png) | After: GSTR 2 Grand Total once |
