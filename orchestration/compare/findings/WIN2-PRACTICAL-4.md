# Win(2) missing return kinds on the desktop (MK1), Data Refresh check + Apply/Undo on a copy (R11), print answers + B296 recheck (A2) (27 Dec 2026)

Follow-up of [WIN2-PRACTICAL-3](WIN2-PRACTICAL-3.md) (P6, R8-R10). MK1 made on the live Lite desktop the return and cancel kinds the lab year
Next23 did not have yet; R11 ran Data Refresh > Account on that year **as stored**, with Apply and Undo on an isolated throwaway copy only
(PR #608); A2 answered the ASK-WIN print questions on the desktop after the Crystal runtime install and rechecked B296 on the web. Lab data only
(Next23 is invented lab data, so voucher numbers and lab party names are shown). Asked and numbered on issue #480. Earlier:
[P1-P3 and B1-B3](WIN2-PRACTICAL-1.md), [P4-P5 and B4](WIN2-PRACTICAL-2.md), [P6 and R8-R10](WIN2-PRACTICAL-3.md).

| Run | What | Build tested |
|---|---|---|
| MK1 | desktop only: Purchase Rtn by cash, cheque, card and IGST with kasar; Credit Note GST cash refund and with kasar; three Sales Orders and an Order Cancel refunded to the bank; Order Cancel of two orders (save failed); Purchase with GST on an F book (B292) | desktop NextDm Lite (lab build July 2025), company 01, 2023-24 (Next23), dates 21/12/2023; no web |
| R11 | Data Refresh > Account check of all families on Next23 reloaded as stored (with the MK1 vouchers) into the web test company on the isolated cluster; Apply, re-check and Undo for Purchase Rtn, Sales Return and Order Cancel on that copy only, with a before / after diff of 20 tables | PR #608 head **96482fc70**, against Next23 as stored |
| A2 | ASK-WIN print questions MAD-026, MEM-024, MGR-027, MPA-055, MTX-022 (master printed lists), SAL-676 (tax bill print), SRT-132 (touch on a Sales Return import); B296 recheck | desktop NextDm Lite (July 2025) + web `main` **a8bd659e** |

The results sheet (section 4 of `PRACTICAL-TEST.md`) is updated in this PR for Purchase Rtn, Sales Return, Order Cancel, Data Refresh, the five
master prints and Sales. Apply ran only on the throwaway copy of the isolated cluster; nothing was written to SQL Server (SELECTs only, rolled
back); no desktop Data Refresh, Year Create or Balance TrFr; no desktop setting, book, COL_MAST or master changed.

## Summary

- **Money, stock and tax.** No web fault. R11: every MK1 voucher matches the desktop row for row on AC_DATA, ROJ_MEL_DATA and TAX_DATA; Apply
  changed only the rows R10 predicted plus the half-saved 081/00008 (B297, decided below), and Undo restored all 20 tables exactly. A2: the
  SAL-676 bill has equal money on both apps (Net 12,000, Disc 500, GST 345, Total 11,845, Old Gold 4,800, UPI 2,000, Cash 1,000, Os 4,045).
- **MK1** (desktop only, July 2025 build): Purchase Rtn 048/00008-00011 (cash, cheque, card, IGST + kasar 60), Credit Note 346/00010 (GST cash
  refund) and 346/00011 (kasar 51), Sales Orders 020/00011-00013, Order Cancel 081/00007 (bank refund, first `[02_0]` day-book row), Purchase
  035/00002 (GST on an F book). Rulings (Mac):
  - MK1-02, Credit Note kasar on two accounts (ledger 00057 slot 3, day book 00042 slot 4): **the desktop's way, the web follows it**
    (`saleReturnPosting.ts:141`, `:241`); R11 shows the match.
  - 035/00002 (GST on an F book, no TAX_DATA): **as expected (B292)**.
  - 081/00008 (two orders, half-saved): **no equality sample**; only what the check says about it is recorded (R11, B297).
  - MK1-01, Order Cancel of two orders fails with a primary-key error: **a desktop fault, not copied**; the web numbers its rows 1..n. Recorded.
  - MK1-03, Purchase tax 0.00 when the tax is picked last: **a desktop slip** (two of three pick paths recalculate, `TR_PURC.cs:14809`, `:14818`;
    the third does not, `:14828-14832`); the web always recalculates. Recorded.
  - (4) Purchase Rtn on a tax (T) book: none is switched on; **left to the web's own tests** of the tax register.
  - Wh Sales Return: **no book** (no `WH RTN` book in company 01), as in R8.
- **R11** (PR #608 head 96482fc70, Next23 as stored, isolated copy): check Purchase Rtn **10 / 1 / 0 / 0 of 11**, Sales Return **12 / 6 / 0 / 0
  of 18**, Order Cancel **7 / 0 / 1 / 0 of 8** (match / differs / missing / unverified); the non-matches are the known 2020-build (048/00001) and
  July 2025 day-book AC_NAME (046/00001-00006) items, plus 081/00008 "missing". Apply (copy only) changed 22 rows in AC_DATA and ROJ_MEL_DATA;
  after Apply 11/11, 18/18 and 8/8 match; Undo puts every row back (row_ids included). The authority gates (preview hash, typed confirmation,
  reason, re-authentication, backup reference) refused each missing piece before any write. Rulings (Mac):
  - **Apply and Undo right on all three families; #608 settled.**
  - R11-01 = **B297** (Order Cancel Apply writes the 1,000 refund of the half-saved 081/00008): **decided "warned, not refused".** The
    desktop's own refresh re-posts every stored voucher (`MS_UPDATE.cs:2354-2562`) and the stored data cannot tell lost postings from a save
    that broke off, so "missing" stays repairable and the preview carries a warning on every voucher with nothing posted (every family, covers
    Sales Order 020/00001 too). On #608; once #608 is on main, look once that the warning shows on 081/00008.
  - R11-02 (Contra 017/00001, Fine Jv 078/00001 row 1 MAIN_USER null vs '', 2020 build): note only.
- **A2** (desktop July 2025 + web a8bd659e):
  - Printed lists **MAD-026, MEM-024, MGR-027, MPA-055, MTX-022: closed.** This install has no desktop layout for them: the .NET Crystal engine
    is missing (`CrystalDecisions.ReportAppServer.CommLayer` 13.0.4000.0 not found at `UT_REPORT..ctor()`) and AcMast, PartyMast, GroupMast,
    EmpMast, TaxMast `.rpt` are not shipped. **LAB-SETUP.** Only the record filters come from the source; the web prints are captured.
  - **SAL-676:** money equal on both apps (desktop 026/00028 + URD 043/00006, web SL/00036 + URD 043/00010); no UPI line on either (SAME).
    Desktop Sales View still fails (`0x800A5023`, LAB-SETUP suspected), so the layout is read from the rpt XML. Filed on #480: A2-01 = **U334**
    (low; the invoice number lacks the series prefix: desktop `T1-00028`, web `00036`), A2-02 = **U335** (low; heading: desktop the book name
    `Gold Tax Invoice`, web `TAX INVOICE`), A2-03 = **U336** (low, web only; a master's print panel and its printed document differ).
  - **SRT-132: blocked** (no Lite Sales screen shows Touch; no tag or tax line has one); answered **by source**: the whole-bill import copies
    KR_TOUCH / KR_WEST_PRC / KR_FINE, so a touch of 92 does not travel; the web does the same. Measured on neither app.
  - **B296: PASS** on a8bd659e (web SL/00037, Gr Wt 5 -> 6 g: KR_NET_WT 6.000, KR_NWT 6), closes P6-01.
  - TPR-040 waits for a printer.
- **Lab setup.** Desktop July 2025 build; the .NET Crystal engine is missing (only the COM viewer the bill previews use is installed) and the
  five master `.rpt` files are absent; SalesBillA4Gst View fails while Credit Note, Wh Sales, Gstr 3 and label previews work. Sale 026/00026 was
  deleted on the desktop in P6, so Sales has 29 vouchers in R11.

## Lane MK1

## MK1: desktop-written Purchase Rtn / Credit Note / Order Cancel vouchers for the Data Refresh > Account check (R8 follow-up), plus B292 taxed purchase on an F book

Lane MK1, 27 Dec 2026 00:40-01:20 (desktop clock shows 26/12/2026). Desktop only (NextDm Lite, July 2025 build), company 01, 2023-24,
DB Next23, all dates **21/12/2023**, lab data. No web used. Locks: 00:40-00:52 (Purchase Rtn), 00:54-01:00 (Credit Note),
01:00-01:11 (Sales Orders + Order Cancel), 01:12-01:15 (Purchase); each released. Desktop left on the main window, company 01 2023-24.
No settings, books, COL_MAST or masters changed; no party created (an IGST supplier-side party already existed: 000210 C8 SHAH,
Maharashtra, AC_GST_TYPE I). Helpers `lanes\MK1\` (`d.py`, `st.py` guarded, `dump.py`). Row dumps:
`evidence\practical\MK1-<book>-<vch>-rows-desk.txt`. Screenshots `evidence\practical\MK1-*-desk.png` (DataCare window only, cropped at y 728).

Notation: `[nn]` = LEDR_KEY suffix after `01002023-2024<book><vch>`; AC/LD = AC_CODE/LD_CODE. All AC_DATA rows IT_TYPE A, FINE_WT 0.
ENTRY_TIME on every row = voucher date + the time the form was opened (e.g. `2023-12-21 00:41:52`).

### Vouchers created

| # | Kind | Voucher | Party | Content | Payment | Tax / extras |
|---|---|---|---|---|---|---|
| 1 | Purchase Rtn | **048/00008** (MK1PR1) | 000219 P1 SONI SUPPLIERS | ORG loose 2.000 g x 6000 = 12,000 | **cash 12,000** | none |
| 2 | Purchase Rtn | **048/00009** (MK1PR2) | 000219 | ORG 1.000 g x 6000 = 6,000 | **cheque 6,000**, BANK A/C 00075, Chq MK1CHQ1 | none |
| 3 | Purchase Rtn | **048/00010** (MK1PR3) | 000219 | ORG 1.500 g x 6000 = 9,000 | **card 9,000**, CARD A/C 00040 | none |
| 4 | Purchase Rtn on a tax (T) book | **not possible** | - | - | - | see below |
| 5 | Purchase Rtn **IGST** | **048/00011** (MK1PR5) | 000210 C8 SHAH (Maharashtra, I) | ORG 2.000 g x 6000 = 12,000 + GST 3% 360 = 12,360 | cash 12,300 + **kasar 60** | IGST 360 (PR_DATA.IGST_TAX), F book so no TAX_DATA |
| 6 | Credit Note GST, cash refund | **346/00010** | 000218 P1 RAMESH | import of sale 026/00027: P1GLD 2.000 g x 5704 = 11,408 + labour 1,000 = 12,408 + GST 372.24 = 12,780 | **cash 12,780** | SGST/CGST 186.12 each, labour |
| 7 | Credit Note with **kasar** | **346/00011** | 000218 | import of sale 026/00024: P1GLD 5.000 g x 5704 = 28,520 + labour 2,500 = 31,020 + GST 930.60 = 31,951 | cash 31,900 + **kasar 51** | SGST/CGST 465.30 each, labour |
| - | Sales Orders (for 8/9) | **020/00011** (MK1O1), **020/00012** (MK1O2), **020/00013** (MK1O3) | 000203 C1 RAMESH | ORG 1.000 g x 6000 = 6,000, DelDate 28/12/2023 | advance cash 1,000 / 1,000 / 500 | - |
| 8 | Order Cancel, **bank refund** | **081/00007** | 000203 | order 020/00011, OrdAmt 1000, Adj 1000, Ksar 0, Paid 1000 | **PaiidAc 00075 BANK A/C** | - |
| 9 | Order Cancel of **two orders** | **081/00008: save FAILED half-way** | 000203 | row 1 order 00012 (1000, paid 1000 cash), row 2 order 00013 (500, ksar 50, paid 450 cash) | - | see MK1-01 |
| B292 | Purchase with GST on F book | **035/00002** (MK1PB1) | 000219 | ORG 1.000 g x 6000 = 6,000 + GST 3% 180 = 6,180, WthStk N | left open (BILL_OS 6,180) | tax amount had to be typed (MK1-03) |

### Rows read (SQL, read-only)

#### Purchase Rtn (book 048, BOOK_TYPE F; BOOK_DETL 1 00008, 2 00001, 3 00057, 4 00041, 5 00015)
- **048/00008 cash** (`MK1-048-00008-rows-desk.txt`): PR_DATA NET 12000, TOT 12000, CASH_AMT 12000, BILL_OS 0. PR_DETL SR 1 ORG 1/2/2, fine 2, rate 6000, WITH_STOCK Y.
  AC_DATA `[01]` 000219/00008 Dr 12000; `[11]` 00008/000219 Cr 12000; `[20]` 000219/00001 Cr 12000; `[21]` 00001/000219 Dr 12000.
  ROJ_MEL_DATA one row `[01_1]` 00008 Cr 12000 (metal row, IT_TYPE G, 2 g). **No day-book row for the cash leg and no `[05]` party row** (BILL_OS 0).
  TAX_DATA 0, BILL_OS_DATA 0. MAIN_STOCK ORG `-` 1 pc 2 g. Screen: Net 12,000, Total 12,000, Cash 12,000, Os 0.00 ([`MK1-10-prt-cash-desk.png`](../evidence/practical/MK1-10-prt-cash-desk.png)).
- **048/00009 cheque** (`MK1-048-00009-rows-desk.txt`): PR_DATA CHQ_AMT 6000, BANK_AC 00075, CHQ_NO MK1CHQ1. AC_DATA `[01]` Dr 6000, `[11]` Cr 6000,
  `[16]` 000219/00075 Cr 6000, `[17]` 00075/000219 Dr 6000. ROJ_MEL_DATA `[01_1]` 00008 Cr 6000 + **`[06]` 00075/000219 Dr 6000** (bank row in the day book).
  TAX_DATA 0, BILL_OS_DATA 0. Screen [`MK1-14-prt2-chq-desk.png`](../evidence/practical/MK1-14-prt2-chq-desk.png) (cheque no shown cut as `K1CHQ1` in the narrow cell; stored in full).
- **048/00010 card** (`MK1-048-00010-rows-desk.txt`): PR_DATA CARD_AMT 9000, CARD_AC 00040. AC_DATA `[01]` Dr 9000, `[11]` Cr 9000, `[18]` 000219/00040 Cr 9000,
  `[19]` 00040/000219 Dr 9000. ROJ_MEL_DATA `[01_1]` Cr 9000 + **`[07]` 00040/000219 Dr 9000**. Screen [`MK1-15-prt3-card-desk.png`](../evidence/practical/MK1-15-prt3-card-desk.png).
- **048/00011 IGST + kasar** (`MK1-048-00011-rows-desk.txt`): PR_DATA NET 12000, TAX_CODE 10, TAX_PRC 3, TAX_AMT 360, **IGST_TAX 360**, SGST/CGST 0, AC_GST_TYPE I,
  TOT 12360, CASH 12300, KASAR 60, BILL_OS 0. AC_DATA `[01]` 000210/00008 Dr 12360; `[11]` 00008 Cr 12000; **`[14]` 00085 GST TAX Cr 360** (TAX_MAST code 10
  SR 0 account, not 00087 IGST TAX); `[20]` 000210/00001 Cr 12300; `[21]` 00001 Dr 12300; **`[22]` 000210/00057 Cr 60; `[23]` 00057 KASAR JAVK Dr 60** (book slot 3).
  ROJ_MEL_DATA `[01_1]` 00008 Cr 12000; `[03]` 00085 Cr 360; **`[08]` 00057 `KSR - C8 SHAH` Dr 60**. **TAX_DATA 0** (book 048 is F: `Ac_Tax.cs:229-250` needs T).
  Screen: Tax `GST 3%` 3.00 360.00, Total 12,360, Cash 12,300, Kasar shown `60` (unformatted, focus jumped to Employee), Os 0.00 ([`MK1-17-prt5-pay-desk.png`](../evidence/practical/MK1-17-prt5-pay-desk.png)).

#### Credit Note (book 346, BOOK_TYPE T; BOOK_DETL 1 00003, 2 00001, 3 00057, 4 00042, 5 00076)
- **346/00010 GST cash refund** (`MK1-346-00010-rows-desk.txt`): SL_DATA ISU 026/00027 (2023-2024), TAX_CODE 10, TAX_AMT 372.24 (CGST/SGST 186.12), RTN_NET 12408,
  RTN_TOT 12780, **RTN_CASH_AMT 12780**, RTN_BILL_OS 0. SL_DETL_RTN SR 1 P1GLD 2 g x 5704, LBR 500/g 1000, NET 12408, VCH_SRNO 103122100571.
  AC_DATA `[01_1]` 000218/00003 Cr 12408; `[02_1]` 00003/000218 Dr 12408; `[12]` 000218/00085 Cr 372.24; `[13]` 00085/000218 Dr 372.24; **`[24]` 000218/00001 Dr 12780;
  `[25]` 00001/000218 Cr 12780**. ROJ_MEL_DATA `[02]` 000218/00003 `RTN - P1 RAMESH` Dr 12408; `[11]` 00085 `GST - P1 RAMESH` Dr 372.24 (no cash row).
  TAX_DATA SR 1 SGST 1.5 % 186.12, SR 2 CGST 1.5 % 186.12, NET 12408, TOT 12780, TRAN_TYPE S, **TAX_SIGN -**. BILL_OS_DATA 0. MAIN_STOCK P1GLD `+` 2 g (TR_TYPE I).
  Screen: Net 12,408.00, Sale Tax GST 3% 372.24, Total 12,780.00, Cash (Payment col) 12,780.00, Os 0.00 ([`MK1-31-cn-cash-desk.png`](../evidence/practical/MK1-31-cn-cash-desk.png)).
- **346/00011 kasar** (`MK1-346-00011-rows-desk.txt`): ISU 026/00024; TAX 930.60 (465.30 x 2); RTN_NET 31020, RTN_TOT 31951, RTN_CASH 31900, **RTN_KASAR_AMT 51**, OS 0.
  AC_DATA `[01_1]` Cr 31020; `[02_1]` Dr 31020; `[12]`/`[13]` 930.60; `[24]` 000218/00001 Dr 31900; `[25]` 00001 Cr 31900; **`[28]` 000218/00057 Dr 51; `[29]` 00057/000218 Cr 51**.
  ROJ_MEL_DATA `[02]` Dr 31020; **`[10]` 00042 `KSR - P1 RAMESH` Cr 51**; `[11]` 00085 Dr 930.60. TAX_DATA SGST/CGST 465.30 each, sign -. MAIN_STOCK P1GLD + 5 g.
  Screen [`MK1-36-cn2-kasar-desk.png`](../evidence/practical/MK1-36-cn2-kasar-desk.png) (Total 31,951, Cash 31,900, Kasar 51.00, Os 0.00).
  **Oddity (source behaviour, both builds' text):** the kasar posts to **00057 KASAR JAVK** in AC_DATA (BOOK_DETL slot 3, `Ac_Ledr.cs:1381` `B.SR_NO = 3`) but to **00042 KASAR AVAK**
  in ROJ_MEL_DATA (slot 4, `Ac_Rojmel.cs:606` `B.SR_NO = 4`). Ledger and day book name different accounts for the same 51.

#### Sales Orders and Order Cancel (book 081, no BOOK_DETL rows; literals 00001/00042)
- Orders 020/00011, 00012, 00013: SL_ORD_ADJ `020 +` SR_NO 1, ORD_AMT 1000 / 1000 / 500 (dumps `MK1-020-000nn-rows-desk.txt`).
- **081/00007 bank refund** (`MK1-081-00007-rows-desk.txt`): SL_ORD_ADJ **SR_NO 0**, ORD_NO 00011, ORD_SIGN -, ORD_AMT 1000, ORD_BAL_AMT 1000, PAID 1000, **PAID_AC 00075**, KASAR 0.
  AC_DATA `[_001]` (STR(0)+'001') 000203/00075 Dr 1000; `[_002]` 00075/000203 Cr 1000. ROJ_MEL_DATA **`[01_0]` 000203/00075 Dr 1000 and `[02_0]` 00075 `C1 RAMESH` Cr 1000** -
  the `02` row (`Ac_Rojmel.cs:396`, `PAID_AC <> '00001'`) is now exercised. TEMP_BOOK_DATA 1 row. Screen [`MK1-59-oc1-ready-desk.png`](../evidence/practical/MK1-59-oc1-ready-desk.png) (Total 1000/1000/0/1000).
- **081/00008 two orders: see MK1-01.** Stored after the failure: SL_ORD_ADJ **only row 1** (order 00012, SR_NO 0, PAID 1000, PAID_AC 00001); order 00013 still open
  (500 advance, listed in the cancel help). **AC_DATA 0 rows, ROJ_MEL_DATA 0 rows** (the ledger posting runs after the failed insert), TEMP_BOOK_DATA 1 row
  (`MK1-081-00008-rows-desk.txt`). For the account check this is an Order Cancel header row with no legs: expected rows (order 00012 refund 1000 cash) vs desktop none.

#### B292: taxed purchase on an F book (book 035 Gold Purchase, BOOK_TYPE F)
- **035/00002** (`MK1-035-00002-rows-desk.txt`): PR_DATA NET 6000, TAX_CODE 10, TAX_PRC 3, TAX_AMT 180, CGST 90 / SGST 90, TOT 6180, BILL_OS 6180 (left open).
  PR_DETL SR 1 ORG 1 g x 6000, VCH_TYPE FGPR, WITH_STOCK blank (screen WthStk N), TAX_CODE 00. AC_DATA `[01]` 000219/00008 **Cr 6180**; `[09]` 00008/000219 Dr 6000;
  **`[12]` 00085/000219 Dr 180**. ROJ_MEL_DATA `[01_1]` 00008 Dr 6000 (metal row); **`[03]` 00085 Dr 180**; `[08]` 000219 Cr 6180. **TAX_DATA 0**, BILL_OS_DATA 0, MAIN_STOCK 0.
  So the F book takes a tax and posts its ledger and day-book legs, but writes no GST register row (same as the Purchase Rtn 048 case, R8-05; the web gate
  `purchaseRefresh.ts:93` would refuse this voucher).
- Screen: tax name `GST 3%` typed in the Tax cell was accepted (3.00), **but the tax amount stayed 0.00 and Total 6,000** ([`MK1-76-pur-tax-desk.png`](../evidence/practical/MK1-76-pur-tax-desk.png)); typing 180 in the amount
  cell gave Total 6,180 ([`MK1-77-pur-taxamt-desk.png`](../evidence/practical/MK1-77-pur-taxamt-desk.png)). See MK1-03.

### Could not be made

- **(4) Purchase Rtn on a tax (T) purchase-return book: none is switched on.** BOOK_DATA company 01: PURC RETURN books 048 (F, Y), 049 (F, Y), 103 Mrp Purchase Return (R, **N**),
  348 Debit Note (T, **N**, no BOOK_DETL rows). The Purchase Rtn book help offers only `Purchase Return Gold` / `Purches Return Silver` ([`MK1-02-prt-bookhelp-desk.png`](../evidence/practical/MK1-02-prt-bookhelp-desk.png)).
  Switching 348 on is a book setting (not allowed). Nothing saved for (4); the GST-on-F-book case is covered by 048/00011 (IGST) and the earlier 048/00007 (local).
- **(9) one Order Cancel of two orders: the desktop cannot save it** (MK1-01).

### Findings / oddities (for the lead to number)

#### MK1-01 [desktop behaviour] Order Cancel with two orders in one voucher fails with a primary-key error and leaves a half-saved voucher
- Severity: high on the desktop (data left half-written), informational for the web (the web must not copy it).
- Scenario: Other > Order Cancel, Vch 00008, date 21/12/2023; OrdNo Enter -> help -> 00012 (C1 RAMESH, 1000), Enter through to PaiidAc 00001; row 2 OrdNo Enter -> help -> 00013
  (500), AdjAmt 500, KsarAmt 50 -> PaidAmt 450, PaiidAc 00001 ([`MK1-64-oc2-fixed-desk.png`](../evidence/practical/MK1-64-oc2-fixed-desk.png): totals 1500 / 1500 / 50 / 1450). Save.
- Desktop: message box `Error Found: Violation of PRIMARY KEY constraint 'PK__SL_ORD_A__974BD0BD297189D4'. Cannot insert duplicate key in object 'dbo.SL_ORD_ADJ'. The duplicate key
  value is (01, 00, 2023-2024, 081, 00008, 0). The statement has been terminated. Click Ok to Exit.` ([`MK1-65-oc2-pkerror-desk.png`](../evidence/practical/MK1-65-oc2-pkerror-desk.png)). OK leaves the form open in edit mode
  (`TR_SL_ORD_ADJ.cs:3698-3703`: BtnSave enabled, EntryMode "E"); I pressed Cancel (no second save). The number 00008 is consumed (next voucher offered 00009,
  [`MK1-67-oc2-cancel-desk.png`](../evidence/practical/MK1-67-oc2-cancel-desk.png)) and SL_ORD_ADJ keeps **row 1 only**, with **no AC_DATA and no ROJ_MEL_DATA**: the advance of order 00012 is closed in SL_ORD_ADJ but the
  1000 cash refund is in no ledger. I left it as the desktop stored it (no delete), so the Mac's check can see it; the lead may delete 081/00008 on the desktop if wanted.
- Cause (source): the save never sets SL_ORD_ADJ.SR_NO (`TR_SL_ORD_ADJ.cs:3526-3582`, as R8-01 found), so every row of a voucher gets SR_NO 0, and SR_NO is part of the
  primary key: a second row is a duplicate key. The insert is not in a transaction, so the first row stays. This also answers R8's "several orders in one voucher (SR_NO matters)":
  on this build a desktop Order Cancel can only hold one order. Not LAB-SETUP: the PK comes from the table definition and the missing SR_NO from the source.
- Web note: the web writer numbers rows `i + 1` (`orderCancel.ts:758`) and can save two orders; that is a correct behaviour, not a gap. For the account check, desktop data will
  only ever have one row per Order Cancel (SR_NO 0), except a half-saved voucher like 081/00008.

#### MK1-02 [desktop behaviour] Credit Note kasar: ledger account 00057 but day-book account 00042
- 346/00011: AC_DATA `[28]/[29]` use BOOK_DETL slot 3 (00057 KASAR JAVK, `Ac_Ledr.cs:1381`), ROJ_MEL_DATA `[10]` uses slot 4 (00042 KASAR AVAK, `Ac_Rojmel.cs:606`). Same 51.
  The web's Sales Return posting/derive must follow this split exactly to "match" in the account check (worth checking `saleReturnPosting.ts`).
- On Purchase Rtn the kasar uses slot 3 in both tables (048/00011: AC `[22]/[23]` 00057, ROJ `[08]` 00057).

#### MK1-03 [U, desktop] Purchase: a tax picked after the lines is not calculated (tax 0.00)
- 035/00002: after the line (Net 6,000), clicking the Tax cell and typing `GST 3%` filled the name and 3.00 but left Tax Amt 0.00 / Total 6,000. The tax is recalculated only when
  Net Amt changes (`TR_PURC.cs:15068-15073`, `if (OldNetAmt != ...)`). Typing 180 by hand saved TAX_AMT 180. On Purchase Rtn (048/00011) the same order of entry did calculate 360
  at once (different form, `TR_KR_ISU.cs`). A trained operator picks the tax first or types the amount; record only.

#### Other oddities seen
- Day label stays `Saturday` (the system date's weekday) after typing 21/12/2023 (a Thursday) on Purchase Rtn, Credit Note, Sales Order and Order Cancel (known quirk, P4).
- Credit Note bill help still lists sale 026/00027 right after it was returned on 346/00010 ([`MK1-33-cn2-help-desk.png`](../evidence/practical/MK1-33-cn2-help-desk.png); P6 saw the same).
- Order Cancel help still lists order 00012 while it is already in row 1 of the same voucher ([`MK1-62-oc2-help2-desk.png`](../evidence/practical/MK1-62-oc2-help2-desk.png)).
- No day-book (ROJ_MEL_DATA) row is written for **cash** legs on Purchase Rtn or Credit Note (cash book = day book); cheque `[06]`, card `[07]` and bank Order Cancel `[02_0]` rows are written.
- Purchase Rtn party balance on screen rises with the return (22388 Cr -> 34388 Cr before the cash was typed), as P2 noted; with the payment it goes back to 22388.
- Purchase 035 header `Item Wt` showed `-15.000 / -16.500` for ORG (item stock balance on the screen).
- Sales Order: an Enter with an empty DelDate keeps the cursor there; on order 00012 one Enter too few put `28122023` into OthAmt (screen Total 28,128,023.00, [`MK1-50-so2-desk.png`](../evidence/practical/MK1-50-so2-desk.png));
  corrected in the cell before saving (saved OthAmt 0, [`MK1-51-so2-fix-desk.png`](../evidence/practical/MK1-51-so2-fix-desk.png)). My keying error, no desktop check catches a huge OthAmt.
- Lab helper: dump.py takes ~2 min per voucher (one PowerShell per table); no effect on data.

### Coverage
- Done on the desktop through the screens, saved and rows read: Purchase Rtn cash / cheque / card / IGST+kasar; Credit Note GST cash refund / kasar; Sales Orders x3; Order Cancel
  bank refund; Purchase GST on F book (B292). Each: screen totals screenshot, Print Menu -> Exit (no View/print), SQL rows.
- Not possible: Purchase Rtn on a T book (none in use); Order Cancel of two orders (PK error, MK1-01).
- Not done: web side (not in this lane); Order Cancel of a gold order (not asked); Wh Sales Return (no WH RTN book, R8).
- Never run: Exit / Lite Soft, Company Reset, Year Create, Balance TrFr, Data Refresh, Backup, Restore, Import. No setting, book, COL_MAST or master changed.

## Lane R11

## R11: Data Refresh > Account check + Apply/Undo (isolated copy) on lab year Next23 with PR #608 (agent/mac-return-apply 96482fc70)

Lane R11, 27 Dec 2026. Lab data only (Next23 = invented lab data). Apply ran ONLY on tenant `replay-next23` on the isolated
cluster 55497 (throwaway copy). Nothing on 55470, tenant default, SQL Server (SELECT only, rolled back), `C:\DataCareNextS\SqlData\`,
the repo or the desktop.

### Short answer
- Check: every MK1 voucher matches in full on AC_DATA, ROJ_MEL_DATA and TAX_DATA (Purchase Rtn 048/00008-00011 cash, cheque,
  card, IGST+kasar; Credit Notes 346/00010 cash refund, 346/00011 kasar 00057 ledger / 00042 day book; Order Cancel 081/00007
  bank refund with its `[02_0]` day-book row). Purchase 035/00002 (GST on F book, no TAX_DATA) is "differs" on day-book row keys
  only (July 2025 numbering), not refused.
- **081/00008 (half-saved by the desktop's two-order PK error) is reported "missing" and the Order Cancel Apply offers and
  performs a repair of it**: it writes a 1000 cash refund (2 AC_DATA legs + 1 day-book row) for a voucher whose desktop save
  failed. This is the one thing outside the expected diff. Finding R11-01.
- Apply otherwise did exactly what R10 predicted: 046/00001-00006 day-book AC_NAME (8 rows), 048/00001 `[03]`->`[11]` + party
  day-book row `[05]`. No other table or column changed (TAX_DATA, BILL_OS_DATA, MAIN_STOCK, voucher tables untouched).
- Re-check after Apply: Purchase Rtn 11/11, Sales Return 18/18, Order Cancel 8/8 match. Undo of the three runs puts every row
  back exactly (0 content differences, even the AC_DATA row_ids), and the check returns to the pre-Apply counts.

### Setup
- Worktree `C:\Users\DELL\wt\win2-r11` at **96482fc70** (PR #608 head, detached). `pnpm install --frozen-lockfile --prefer-offline
  --filter @datacare/api...` and `pnpm --filter @datacare/api... build`: ok (lockfile identical to 64010193).
- Diff 64010193..96482fc70: no migration, no `packages/db`, no `apps/api/integration` change. `prisma migrate status` on 55497:
  **up to date**, nothing applied.
- Cluster 55497 started (`pgsql\bin\pg_ctl -D realdata\pg start -w`).

### Step 2: reload replay-next23 as stored (R8 way)
- `realdata\scripts\r8\run-n23-r11.sh --book 214` (copy of `run-n23b.sh` pointing at the worktree, OUT `out\n23-r11`): the oracle
  wiped and reloaded `replay-next23`; context load **3,788 rows / 64 tables, 0 refused** (R8: 3,683); 0 vouchers replayed (book 214
  is empty), so every family is as the desktop stored it. `fixdates-n23.cjs`: 0 rows needed it. Log `realdata\out-n23-r11.log`.
- All MK1 vouchers present: PR_DATA 048/00008-00011, 035/00002; SL_DATA 346/00010-00011; SL_ORD_ADJ 081/00007, 081/00008 (1 row,
  SR_NO 0); AC_DATA 081 = 7 vouchers (081/00008 has none).
- **Sale 026/00026 is gone from Next23**: DELETE_DATA has 026/00026 (P1 RAMESH, 2 rows) deleted on the desktop at 26 Dec 18:24
  (another lane; not mine, not investigated). So Sales has 29 vouchers instead of 30.

### Step 3: check only, R10 -> R11 (match / differs / missing / unverified of total)

| Family | R10 (045ea6c10) | R11 (96482fc70, fresh load) | change |
|---|---|---|---|
| **Purchase Rtn** (048) | 6 / 1 / 0 / 0 of 7 | **10 / 1 / 0 / 0 of 11** | +048/00008-00011 (MK1) all match |
| **Sales Return** (046 + 346) | 10 / 6 / 0 / 0 of 16 | **12 / 6 / 0 / 0 of 18** | +346/00010, 346/00011 (MK1) match |
| **Order Cancel** (081) | 6 / 0 / 0 / 0 of 6 | **7 / 0 / 1 / 0 of 8** | +081/00007 match; **081/00008 missing** |
| Party Opening | 13 / 0 / 0 / 0 | 13 / 0 / 0 / 0 | none |
| Purchase (035, 041, 043) | 0 / 10 / 0 / 9 of 19 | 0 / **11** / 0 / 9 of 20 | +035/00002 differs (day-book keys only) |
| Contra (017) | 6 / 1 / 0 / 0 | 6 / 1 / 0 / 0 | 017/00001: row-2 MAIN_USER now equal (#608 per-row user) |
| Sales (026, 032) | 0 / 28 / 1 / 1 of 30 | 0 / 27 / 1 / 1 of 29 | 026/00026 deleted on the desktop |
| Sales Order (020) | 9 / 0 / 1 / 0 of 10 | 12 / 0 / 1 / 0 of 13 | +020/00011-00013 (MK1 orders) match |
| Wh Sales (034) | 7 / 0 / 0 / 0 | 7 / 0 / 0 / 0 | none |
| Cash/Bank | 19 / 3 / 0 / 0 | 19 / 3 / 0 / 0 | none |
| Fine Jv (078) | 5 / 1 / 0 / 0 | 5 / 1 / 0 / 0 | 078/00001: row-2 MAIN_USER now equal (#608) |
| Wh Sales Return | 0 | 0 | no `WH RTN` book |

Outputs: `realdata\n23-r11-acct.out`, `realdata\out\n23-r11\<family>-detail.json`; side by side
`out\n23-r11\sbs\r11-full.json` (`r9\sidesfull.mjs`, rolled-back transaction) and `out\n23-r11\r11-match.txt` (`r9\match.cjs`,
rows paired by account/ledger/Dr/Cr/fine). Per-voucher R10 vs R11 detail of Sales Order, Cash/Bank, Wh Sales, Party Opening:
identical; Sales: identical apart from the deleted 026/00026; Purchase: identical apart from the new 035/00002.

#### Side by side of the MK1 vouchers (desktop as stored -> web expected; every row equal unless stated)
Notation `[key]` = LEDR_KEY tail, account/ledger Dr/Cr.

| voucher | AC_DATA | ROJ_MEL_DATA | TAX_DATA | status |
|---|---|---|---|---|
| 048/00008 cash | `[01]` 000219/00008 Dr 12000; `[11]` Cr 12000; `[20]` 000219/00001 Cr 12000; `[21]` 00001 Dr 12000 | `[01_1]` 00008 Cr 12000 (no cash row, no `[05]`) | 0/0 | match |
| 048/00009 cheque | `[01]`/`[11]` 6000; `[16]` 000219/00075 Cr 6000; `[17]` 00075 Dr 6000 | `[01_1]` Cr 6000; `[06]` 00075 Dr 6000 | 0/0 | match |
| 048/00010 card | `[01]`/`[11]` 9000; `[18]` 000219/00040 Cr 9000; `[19]` 00040 Dr 9000 | `[01_1]` Cr 9000; `[07]` 00040 Dr 9000 | 0/0 | match |
| 048/00011 IGST+kasar | `[01]` 000210/00008 Dr 12360; `[11]` Cr 12000; **`[14]` 00085 Cr 360**; `[20]`/`[21]` 12300; `[22]` 000210/00057 Cr 60; `[23]` 00057 Dr 60 | `[01_1]` Cr 12000; **`[03]` 00085 Cr 360**; `[08]` 00057 Dr 60 | 0/0 (F book) | match |
| 346/00010 GST cash refund | `[01_1]` 000218/00003 Cr 12408; `[02_1]` Dr 12408; `[12]`/`[13]` 372.24 (00085); `[24]` 000218/00001 Dr 12780; `[25]` 00001 Cr 12780 | `[02]` Dr 12408; `[11]` 00085 Dr 372.24 (no cash row) | 2/2 equal | match |
| 346/00011 kasar | `[01_1]`/`[02_1]` 31020; `[12]`/`[13]` 930.60; `[24]`/`[25]` 31900; **`[28]` 000218/00057 Dr 51; `[29]` 00057 Cr 51** | `[02]` Dr 31020; **`[10]` 00042 Cr 51**; `[11]` 00085 Dr 930.60 | 2/2 equal | **match** (Mac's expectation holds: ledger slot 3, day book slot 4) |
| 081/00007 bank refund | `[_001]` 000203/00075 Dr 1000; `[_002]` 00075/000203 Cr 1000 | `[01_0]` 000203/00075 Dr 1000; **`[02_0]` 00075/000203 Cr 1000** | 0/0 | **match** |
| 081/00008 half-saved | desktop **none**; web `[_001]` 000203/00001 Dr 1000, `[_002]` 00001/000203 Cr 1000 | desktop none; web `[01_0]` 000203/00001 Dr 1000 | 0/0 | **missing** (see R11-01) |
| 035/00002 GST on F book | `[01]` 000219/00008 Cr 6180; `[09]` 00008 Dr 6000; `[12]` 00085 Dr 180: equal, same keys | `[01_1]` 00008 Dr 6000 equal; `03`->`06` 00085 Dr 180; `08`->`13` 000219 Cr 6180 (keys only) | 0/0 | differs (keys only) |

Also re-confirmed side by side (match): 048/00007 (local GST on F book), 346/00008 (only line SR_NO 2), 081/00001, 081/00004.

#### Every non-match, with its reason
- **Purchase Rtn 048/00001 (differs)**: 2020-build data, as R8/R10: AC `[03]` vs web `[11]` (same 00008/000206 Cr 55200); web adds
  ROJ `[05]` 000206/00008 Dr 55200. `Ac_Ledr.cs:520-529`, `Ac_Rojmel.cs:781`.
- **Sales Return 046/00001-00006 (differs)**: day-book return-line AC_NAME '' vs party name, 8 rows, July 2025 build vs March
  `Ac_Rojmel.cs:590`. No money. Unchanged from R10.
- **Order Cancel 081/00008 (missing)**: desktop half-save (MK1-01: second SL_ORD_ADJ row hit the PK because SR_NO is always 0,
  `TR_SL_ORD_ADJ.cs:3526-3582`; the posting runs after the failed insert, so no AC_DATA / ROJ_MEL_DATA). Stored: SL_ORD_ADJ row 1
  only (order 00012, paid 1000 cash). The check derives the source-correct rows for that one row and calls it "missing". Not an
  equality sample (Mac). Finding R11-01.
- **Purchase 035/00002 (differs)**: ROJ keys 03->06, 08->13 only (July 2025 day-book key numbering, LAB.md); AC_DATA identical,
  TAX_DATA none on both. The B292 refusal (`purchaseRefresh.ts`, non-T book WITH a GST register) is not hit because the F book
  writes no TAX_DATA. As the Mac expected. (An Apply on Purchase would renumber these day-book keys; Purchase Apply not run.)
- Purchase other 10 differs / 9 unverified, Sales 27/1/1, Sales Order 020/00001 missing, Cash/Bank 3, Contra 017/00001, Fine Jv
  078/00001: same vouchers and causes as R10 (R8/R9). Contra 017/00001 and Fine Jv 078/00001 now differ only on IT_DESC (both legs)
  and on row 1's MAIN_USER **null stored vs '' expected** (the 2020 build left row 1's user null); row 2's 'ABC' is now equal
  thanks to #608's per-row user.

### Step 4: Apply on the isolated copy (tenant replay-next23, 55497 only)

How (headless, same functions the screen's endpoints call, `routes/dataRepair.ts` -> `previewRepair` / `applyRepair` / `undoRun`):
`realdata\scripts\r11\apply.mjs` (refuses to run unless DATABASE_URL is 127.0.0.1:55497). What Apply requires (`authorityFor`,
`dataRepair.ts:253-261`, risk `danger`):
- a **preview hash** from the preview of the same data (re-derived under the lock; stale = refused);
- the typed **confirmation** `data-refresh-account-<family> 01`;
- a **reason** (written);
- the operator's **password** (re-authentication against LOGIN_MAST): I set a throwaway random password on the copy's operator
  login (hash only, never printed or saved);
- a **backup reference**: the checksum of a real company backup in `company_backup_run` < 24 h old: made with `backupCompany` +
  `recordCompanyBackup` on the copy (3,043 rows / 161 tables).
- Refusals proven on all three families, each before any write: no password -> `reauthentication-required`; no backup ->
  `backup-reference-required`; no confirmation -> `confirmation-required` (`this operation is danger risk; type
  "data-refresh-account-purchase-return 01" to confirm`).

Previews (what the screen would show): Purchase Rtn AC_DATA +1/-1, ROJ +1; Sales Return ROJ update 8; **Order Cancel AC_DATA +2,
ROJ +1 (= 081/00008)**; applyAvailable true, not refused, on all three.

Applied: runs 5 (purchase-return), 7 (sales-return), 9 (order-cancel), each `deduplicated: false`.

#### Apply diff: before/after snapshot of AC_DATA, ROJ_MEL_DATA, TAX_DATA, BILL_OS_DATA, MAIN_STOCK, BANK_RECONCILE, PR_DATA, PR_DETL, SL_DATA, SL_DETL, SL_DETL_RTN, SL_ORD_ADJ, SL_ORD_DATA, SL_ORD_DETL, OP_DATA, CONTRA_DATA, CASH_DATA, TEMP_BOOK_DATA, DM_DATA, UPI_DATA (whole tenant, content compared without row_id/created_at/updated_at)
(`scripts\r11\snap.cjs`, `diff.cjs`; `out\n23-r11\apply-diff.txt`.) 22 row changes in total, all in AC_DATA and ROJ_MEL_DATA:

| table | voucher | row | change |
|---|---|---|---|
| AC_DATA | 048/00001 | `[03]` 00008/000206 Cr 55200 | removed |
| AC_DATA | 048/00001 | `[11]` 00008/000206 Cr 55200 (same columns, BILL_NO C2R1, MAIN_USER ABC, ENTRY_TIME 2023-12-01 23:14:15 carried) | added |
| ROJ_MEL_DATA | 048/00001 | `[05]` 000206/00008 Dr 55200, AC_NAME `C2 MEHTA` | added |
| ROJ_MEL_DATA | 046/00001 | `02_1` AC_NAME '' -> `C1 RAMESH` | changed |
| ROJ_MEL_DATA | 046/00002 | `02_1` AC_NAME '' -> `C1 RAMESH` | changed |
| ROJ_MEL_DATA | 046/00003 | `02_1`, `02_2` AC_NAME '' -> `C1 RAMESH` | changed (2) |
| ROJ_MEL_DATA | 046/00004 | `02_1` AC_NAME '' -> `C8 KUMAR` | changed |
| ROJ_MEL_DATA | 046/00005 | `02_1`, `02_2` AC_NAME '' -> `Q1 RAMESH` | changed (2) |
| ROJ_MEL_DATA | 046/00006 | `02_1` AC_NAME '' -> `W1 KAPADIA` | changed |
| **AC_DATA** | **081/00008** | `[_001]` 000203/00001 **Dr 1000**, VCH_TYPE ODCAN, HD_VCH_NO 00008, MAIN_USER ABC, PARTY_AC_CODE 000203, ENTRY_TIME 2023-12-21 01:07:15 | **added (unexpected)** |
| **AC_DATA** | **081/00008** | `[_002]` 00001/000203 **Cr 1000** | **added (unexpected)** |
| **ROJ_MEL_DATA** | **081/00008** | `[01_0]` 000203/00001 **Dr 1000**, AC_NAME C1 RAMESH | **added (unexpected)** |

- No other column of any row changed; TAX_DATA, BILL_OS_DATA, MAIN_STOCK, BANK_RECONCILE and every voucher table: 0 changes.
  The 26 AC_DATA rows of 046/00001-00006 and the 048/00001 `[01]` row were deleted and re-inserted with identical content (new
  row_id only; 28 row_ids replaced). Other tables written: `data_repair_run` (previewed/applied rows) and `company_backup_run`.
- Expected by R10: only the 046 AC_NAME and the 048/00001 rekey + `[05]`: **held, plus 081/00008** (3 rows, 1000 money).

#### Re-check after Apply (all families, `out\n23-r11\after\`)
Purchase Rtn **11/0/0/0**, Sales Return **18/0/0/0**, Order Cancel **8/0/0/0** match; every other family exactly as before Apply.

#### Undo (offered: runs 5, 7, 9 `can_undo`)
Undo requires the same authority: confirmation `undo data-refresh-account-<family> 01`, reason, password, fresh backup checksum
(`dataRefreshUndo.ts:301-310`). Undone 9 -> run 10 (AC -2, ROJ -1), 7 -> 11 (AC 26/26, ROJ 11/11), 5 -> 12 (AC 2/2, ROJ +1/-2).
Snapshot after undo vs before Apply: **0 content changes in all 20 tables, AC_DATA row_ids identical too**
(`out\n23-r11\undo-diff.txt`). Check after undo: Purchase Rtn 10/1/0/0, Sales Return 12/6/0/0, Order Cancel 7/0/1/0 (= pre-Apply).

### Step 5: against the Mac's expectation
- Purchase Rtn and Sales Return Apply did exactly and only what the Mac/R10 said: 048/00001 `[03]`->`[11]` + `[05]`, and the
  party name into 8 day-book rows of 046/00001-00006. The MK1 vouchers (cash/cheque/card/IGST/kasar, GST cash refund, kasar
  split 00057/00042) were already equal and Apply left them alone.
- **Order Cancel Apply did more than it should: it wrote the 1000 refund of the half-saved 081/00008** (R11-01). The Mac asked
  that it not even be offered.
- Undo is exact.

### Findings (for the lead to number)

#### R11-01 = B297 (decided: warned, not refused) [B] Data Refresh > Account > Order Cancel: a desktop voucher whose save failed (no postings at all) is "missing" and Apply writes its refund
- Severity: medium (Apply writes money, 1000 cash refund to party 000203, into the ledger and day book for a voucher the desktop
  never finished; the operator's real intention was two orders, 1000 + 450 + kasar 50).
- Scenario: Next23 081/00008 (MK1-01): desktop Order Cancel of orders 00012 and 00013 fails with `Violation of PRIMARY KEY
  constraint 'PK__SL_ORD_A__974BD0BD297189D4' ... duplicate key value is (01, 00, 2023-2024, 081, 00008, 0)`; SL_ORD_ADJ keeps
  row 1 (SR_NO 0, order 00012, PAID 1000, PAID_AC 00001); AC_DATA 0, ROJ_MEL_DATA 0. Load as stored, Data Refresh > Account >
  Order Cancel, preview, Apply.
- Desktop: the posting (`Ac_Ledr.cs:928-937`, `Ac_Rojmel.cs:392-400`) runs only after all SL_ORD_ADJ inserts succeed; a failed
  save leaves the header row without postings (`TR_SL_ORD_ADJ.cs:3526-3582`, no transaction).
- Web: `accountRefresh.ts:387` marks a voucher with expected rows and 0 stored rows "missing"; `applyFamilyTx`
  (`accountRefresh.ts:633`) repairs every differs/missing voucher, so it inserted AC `[_001]` 000203/00001 Dr 1000, `[_002]`
  00001/000203 Cr 1000, ROJ `[01_0]` Dr 1000.
- Evidence: `realdata\out\n23-r11\order-cancel-detail.json`, `apply.json` (preview diffs AC +2 ROJ +1), `apply-diff.txt`.
- Needed: for Order Cancel (desktop rows SR_NO 0), a voucher with no AC_DATA and no ROJ_MEL_DATA at all should be reported
  "unverified" (reason e.g. "desktop save did not finish: no postings stored") and never repaired; the operator re-enters or
  deletes it on purpose. Related: Sales Order 020/00001 (R9, half-saved by the missing UPI_DATA) is "missing" in the same way and
  would be written by a Sales Order Apply (Sales Order is in ACCOUNT_REFRESH_VERIFIED).
- How to verify: reload Next23 as stored; Order Cancel check shows 081/00008 unverified with that reason; preview diffs empty
  (or only the real differences); Apply changes 0 rows.

#### R11-02 [note] Contra 017/00001 / Fine Jv 078/00001: row 1's MAIN_USER null (2020 build) vs '' expected
- After #608 (per-row user), row 2 matches ('ABC'); row 1 still differs only because the stored value is null and the web writes
  ''. 2020-build data, no money. If null and '' should compare equal for MAIN_USER, the normaliser is the place; otherwise no action.

#### Lab data notes (no finding)
- Sale 026/00026 deleted on the desktop 26 Dec 18:24 (DELETE_DATA), by another lane.

### Coverage / rules
- Check of 12 families on a fresh as-stored load; side by side of all MK1 vouchers and the remaining non-matches.
- Apply / re-check / Undo on Purchase Rtn, Sales Return, Order Cancel, only on `replay-next23` @ 55497. Not applied: Purchase,
  Sales, Sales Order, etc.
- SQL Server: only the loader's SELECTs (Windows auth, rolled back). Nothing written to 55470, tenant default, `SqlData`, repo; no
  desktop use. On the copy only: operator login password hash replaced (throwaway), company_backup_run rows, data_repair_run rows.
- New lab files: `realdata\scripts\r8\run-n23-r11.sh`, `realdata\scripts\r11\snap.cjs`, `diff.cjs`, `apply.mjs`.

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Worktree removed: `git worktree remove --force`
reported a delete error, so the folder was deleted by hand, then `git worktree prune`. `git worktree list` no longer shows it,
the folder is gone and the repo's `git status` shows 0 lines.

## Lane A2

## A2: ASK-WIN desktop answers after the Crystal runtime install (MAD-026, MEM-024, MGR-027, MPA-055, MTX-022, SAL-676, SRT-132) + B296 recheck

Lane A2, Win(2), 27 Dec 2026. Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (Next23). Web: http://127.0.0.1:4001, main **a8bd659e**,
company 01, 2026-27. Source `NextDm <FILE>.cs:<n>` = `unified/src/csharp_nextdm/DataCareNext/`, plain `<FILE>.cs:<n>` = authority
`unified/src/csharp/DataCareNext/`. Screens: `evidence\desktop\A2-*-desk.png` / `-web.png` (desktop shots cropped above the taskbar).
Helpers `lanes\A2\` (`d.py`, `st.py`, `exc.py` read the .NET exception text; `mprint.mjs`, `sale676.mjs`, `prt676.mjs`, `b296new.mjs`, `edit.mjs`).
Desktop locks (LANE=A2): block 1 (Q1 master prints), block 2 (Q2 sale + prints), each released; desktop left on company 01 2023-24 main
window, Tran 1 ribbon, no tab open ([`A2-q2-end-desk.png`](../evidence/desktop/A2-q2-end-desk.png)). No setting, COL_MAST, PRINT_MAST (`Set` not pressed) or book changed.

### Short answers

| # | Question | Answer | Measured / source |
|---|---|---|---|
| 1 | Printed lists MAD-026 (Address), MEM-024 (Employee), MGR-027 (Group), MPA-055 (Party), MTX-022 (Tax) | **Closed: no desktop layout on this install.** Print on all five raises at once (no Print Menu) the .NET box `Unhandled exception has occurred in your application. ... The type initializer for 'CrystalDecisions.CrystalReports.Engine.ReportDocument' threw an exception.`; Details: `System.IO.FileNotFoundException: Could not load file or assembly 'CrystalDecisions.ReportAppServer.CommLayer, Version=13.0.4000.0, Culture=neutral, PublicKeyToken=692fbea5521e1304' or one of its dependencies. The system cannot find the file specified.` at `UT_REPORT..ctor()` ← `MS_ACCT / MS_GROUP / MS_EMP / MS_TAX .BtnPrint_Click` (Address: same text). And the files the buttons load, **AcMast, PartyMast, GroupMast, EmpMast, TaxMast `.rpt`, are still not in `C:\DataCareNextS\Report`** (252 files) nor in `rpt_xml`. Title, columns, order, sort, left-out rows: **not knowable from this lab**; only the record filters are (table in §1). Web prints exist (D8 layout) and are described in §1 | [`A2-q1-party-print-desk.png`](../evidence/desktop/A2-q1-party-print-desk.png), [`A2-q1-party-print-details-desk.png`](../evidence/desktop/A2-q1-party-print-details-desk.png), [`A2-q1-addr-print-desk.png`](../evidence/desktop/A2-q1-addr-print-desk.png), [`A2-q1-group-print-desk.png`](../evidence/desktop/A2-q1-group-print-desk.png), [`A2-q1-emp-print2-desk.png`](../evidence/desktop/A2-q1-emp-print2-desk.png), [`A2-q1-tax-print-desk.png`](../evidence/desktop/A2-q1-tax-print-desk.png). `UT_REPORT.cs` NextDm :254 `ReportDc.Load(...\Report\<RptName>.rpt)`; RptName/RptFormula `MS_ACCT.cs` NextDm :6697 (no RptFormula set), `MS_ADD_MAST.cs` NextDm :3683-3684, `MS_GROUP.cs` NextDm :1818-1819, `MS_EMP.cs` NextDm :1593-1594, `MS_TAX.cs` NextDm :1966-1967. **LAB-SETUP** (two reasons, §1) |
| 2 | SAL-676: tax bill with discount, UPI, old gold; heading, number prefix, UPI line per print file | Bill made on both: desktop **026/00028** (Ref A2S676, C1 RAMESH, ORG 1 pc 2 g × 6000 = 12,000, Disc 500, GST 3 % 345, Total 11,845, Old Gold 1 g touch 80 × 6000 = 4,800 via URD **043/00006**, UPI 2,000 BANK A/C, Cash 1,000, Os **4,045**); web **SL/00036** (same figures, URD 043/00010). The desktop Print file box holds **blank + SalesBillA4Gst** (PRINT_MAST 01/SALES/T). **SalesBillA4Gst → View: `Error Found: Exception from HRESULT: 0x800A5023 Click Ok to Exit.`** (still, after the runtime install); **blank file → View: unhandled `Exception from HRESULT: 0x800A501B`** (Crystal OCX `set_Action`, `\Report\.RPT`). So by the report file: heading **`Gold Tax Invoice`** (BOOK_NAME), number **`T1-00028 / Ref No : A2S676`** (BOOK_SR_NAME `T1`), **no UPI line** (UPI_AMT UseCount 0; `Cash Amount :` = CASH_AMT 1,000), `Gold Amount :` 4,800, `Bill Outstanding :` 4,045. Web View: heading **`TAX INVOICE`**, number **`00036 / Ref No : A2S676`** (no `T1-` although the web SL book has BOOK_SR_NAME `T1`), no UPI line, Cash Amount 1,000.00, Gold Amount 4,800.00, Bill Outstanding 4,045.00 | [`A2-q2-before-save-desk.png`](../evidence/desktop/A2-q2-before-save-desk.png), [`A2-q2-saved-desk.png`](../evidence/desktop/A2-q2-saved-desk.png), [`A2-q2-view-desk.png`](../evidence/desktop/A2-q2-view-desk.png), [`A2-q2-combo-desk.png`](../evidence/desktop/A2-q2-combo-desk.png), [`A2-q2-blank-view-desk.png`](../evidence/desktop/A2-q2-blank-view-desk.png); web [`A2-q2-ready-web.png`](../evidence/desktop/A2-q2-ready-web.png), [`A2-q2-printmenu-web.png`](../evidence/desktop/A2-q2-printmenu-web.png), [`A2-q2-print-web.png`](../evidence/desktop/A2-q2-print-web.png). `SalesBillA4Gst.xml` L747-751 (@RefNo), L752 + Field3 L957 (@RptTitle), L195 (UPI_AMT UseCount 0); `TR_SALE.cs` NextDm :16308 (file from the combo), :13780-13817 (combo = PRINT_MAST). Web `modules/documents/saleSettlement.ts:129-133`, `modules/sales/salePrintChoice.ts:21-28`. **DIFF A2-01, A2-02**; UPI line SAME; View failure **LAB-SETUP (suspected)** |
| 3 | SRT-132: touch-92 sale imported in Sales Return | **BLOCKED (no change made)**: no Lite Sales screen shows Touch (COL_MAST SALES `Touch` N, D4), no tag has a touch (BAR_DETL ITM_TOUCH ≠ 0: 0 rows), every Gold Tax Invoice line has ITM_TOUCH 0 (SQL, incl. my 026/00028); only Wh Sales lines carry touch and Sales Return does not import those. **From source: the 92 does not travel.** The whole-bill import puts the sold line's **KR_TOUCH / KR_WEST_PRC / KR_FINE** (tag karigar values) into Touch / West% / Fine, ITM_TOUCH only for one customer's registration (`TR_SALE_RTN.cs:16581-16595`), and **ITM_STYLE** from the sold line (:16570). The Enter walk from GrWt (`:4383-4396` case 10 → `CommPassTotal_Pr`) recomputes Fine only if NetWt / Touch / West differ from their shadow columns 46/47/48, which the import set equal (:16575-16594, :4866-4909); but whenever Touch + West = 0 it sets **Fine = NetWt + GhtWt** (:4910-4913). Save: ITM_TOUCH = col 16, ITM_WEST_PRC = col 17, ITM_FINE = col 18, ITM_STYLE = col 6 (:13995-14041). Expected SL_DETL_RTN for a touch-92 loose sale (KR_TOUCH 0): **ITM_TOUCH 0, ITM_WEST_PRC 0, ITM_FINE = net weight, ITM_STYLE = sold style**. Web: whole-bill import reads KR_* into touch/fine (`modules/sales/salesReturn.ts:938-956`, B261 comment) = desktop by source; not measured on either app | SQL (§3); source lines quoted. Web not run (the web Sales hides Touch too, so no touch-92 sale can be typed there either) |
| 4 | B296 recheck on a8bd659e (#599) | **PASS.** Web SL/00037 (A2B296, ORG 5 g × 6000) reopened by F1, Gross 5 → 6, Enter walk, Save (PUT 200, `Saved — Voucher #37`): SL_DETL ITM_GWT/NWT/FINE 6, **KR_NET_WT 6.000**; MAIN_STOCK ITM_GWT/NWT/FINE 6, **KR_NWT 6** (before: 5 / 5). Equals the desktop P6 measurement | [`A2-q4-new-saved-web.png`](../evidence/desktop/A2-q4-new-saved-web.png), [`A2-q4-edit-open-web.png`](../evidence/desktop/A2-q4-edit-open-web.png), [`A2-q4-edit-ready-web.png`](../evidence/desktop/A2-q4-edit-ready-web.png), [`A2-q4-edit-saved-web.png`](../evidence/desktop/A2-q4-edit-saved-web.png); SQL §4. Closes P6-01 / B296 |

TPR-040: skipped (waits for a printer).

### 1. Printed lists (MAD-026, MEM-024, MGR-027, MPA-055, MTX-022)

Desktop (lock block 1): Master > Party / Address / Group / Employee / Tax, Print (bottom bar) on each; screenshot; Details expanded and read; Continue;
form closed with its own Exit.
- Party Master: [`A2-q1-party-open-desk.png`](../evidence/desktop/A2-q1-party-open-desk.png) → Print → box [`A2-q1-party-print-desk.png`](../evidence/desktop/A2-q1-party-print-desk.png), details [`A2-q1-party-print-details-desk.png`](../evidence/desktop/A2-q1-party-print-details-desk.png).
- Address Master: [`A2-q1-addr-open-desk.png`](../evidence/desktop/A2-q1-addr-open-desk.png) → [`A2-q1-addr-print-desk.png`](../evidence/desktop/A2-q1-addr-print-desk.png) (same text).
- Item Group Master (the Lite `Group` menu): [`A2-q1-group-open-desk.png`](../evidence/desktop/A2-q1-group-open-desk.png) → [`A2-q1-group-print-desk.png`](../evidence/desktop/A2-q1-group-print-desk.png) (stack `MS_GROUP.BtnPrint_Click`).
- Employee Master: Print first gives the form's own name check `This Employee Name already Exist in  '005'  Employee Code...Please Change Employee Name...`
  ([`A2-q1-emp-print-desk.png`](../evidence/desktop/A2-q1-emp-print-desk.png); lab row 005 has a blank name, as D5 saw) because focus leaves the empty name box. I typed a name into the box (not saved),
  Print → the same Crystal box ([`A2-q1-emp-print2-desk.png`](../evidence/desktop/A2-q1-emp-print2-desk.png), stack `MS_EMP.BtnPrint_Click`), Continue, Cancel; Exit again raised the name box, so I typed
  `A2 TMP` and pressed Exit: the form closed without saving (EMP_MAST still 001-006, SQL).
- Tax Master: [`A2-q1-tax-open-desk.png`](../evidence/desktop/A2-q1-tax-open-desk.png) → [`A2-q1-tax-print-desk.png`](../evidence/desktop/A2-q1-tax-print-desk.png) (stack `MS_TAX.BtnPrint_Click`).

Exact text (all five): box title `01 - DATACARE SOFTECH  - 2023-2024 - ABC - L`, `Unhandled exception has occurred in your application. If you click Continue,
the application will ignore this error and attempt to continue. If you click Quit, the application will close immediately.` / `The type initializer for
'CrystalDecisions.CrystalReports.Engine.ReportDocument' threw an exception.`; Details: `System.TypeInitializationException ... ---> System.IO.FileNotFoundException:
Could not load file or assembly 'CrystalDecisions.ReportAppServer.CommLayer, Version=13.0.4000.0, Culture=neutral, PublicKeyToken=692fbea5521e1304' or one of
its dependencies. The system cannot find the file specified.` `at CrystalDecisions.CrystalReports.Engine.ReportDocument..cctor()` ... `at DataCareNext.UT_REPORT..ctor()`.

**LAB-SETUP** (proven by the stack and the file system, not a desktop rule):
1. The master prints go through the **.NET** Crystal engine (`UT_REPORT` builds a `ReportDocument`), while the bill prints that now preview (Wh Sales,
   Credit Note, Gstr 3, labels) use the **ActiveX/COM** Crystal control (`AxCrystal.AxCrystalReport`). The runtime installed on 26 Dec serves the COM path only:
   `C:\Windows\Microsoft.NET\assembly\GAC_MSIL` holds **no CrystalDecisions.* assembly**, and only the wrapper DLLs sit in `C:\DataCareNextS`
   (`CrystalDecisions.CrystalReports.Engine.dll`, `.Shared`, `.ReportSource`, `.Windows.Forms`, ...; no `ReportAppServer.CommLayer`).
2. Even with the engine, `ReportDc.Load(...\Report\AcMast.rpt)` etc. would fail: **AcMast, PartyMast, GroupMast, EmpMast, TaxMast `.rpt` are not shipped**
   (`C:\DataCareNextS\Report` 252 files, `rpt_xml` neither). So the layouts cannot be seen on this laptop, whatever is installed.

What the source fixes (record selection only):

| Master | RptName | Record filter | Source |
|---|---|---|---|
| Party | AcMast | **none set**: `BtnPrint_Click` sets RptName and a WhatsApp number but not `DC_Main.RptFormula`, so the report runs with whatever formula the previous print in the session left (empty after start) | `MS_ACCT.cs` NextDm :6688-6702 |
| Address | PartyMast | `{ADD_MAST.CO_CODE}= co AND {ADD_MAST.LC_CODE}= lc` | `MS_ADD_MAST.cs` NextDm :3683-3684 |
| Group | GroupMast | `{GROUP_MAST.CO_CODE}= co` | `MS_GROUP.cs` NextDm :1818-1819 |
| Employee | EmpMast | `{EMP_MAST.CO_CODE}= co` | `MS_EMP.cs` NextDm :1593-1594 |
| Tax | TaxMast | `{TAX_MAST.CO_CODE}= co` | `MS_TAX.cs` NextDm :1966-1967 |

Web (a8bd659e, `mprint.mjs`): each master's Print opens an on-screen panel with `Print now`, and `/api/masters/<m>/print?format=html` gives the document
(`modules/documents/masterPrint.ts`: company name, report title, `<RptName> · date`, columns, `Records : n`; D8 because the .rpt files are missing).
- Party ([`A2-q1-party-print-web.png`](../evidence/desktop/A2-q1-party-print-web.png), [`A2-q1-party-printdoc-web.png`](../evidence/desktop/A2-q1-party-printdoc-web.png)): title **Account Master**, `AcMast`; Ac Code, Ac Name, Group, Address, City, Mobile,
  Gst No; rows = the screen's party list (location 01 list, starts 00050, 1002xx; `partyMaster.ts:1137-1165`).
- Address ([`A2-q1-addr-printdoc-web.png`](../evidence/desktop/A2-q1-addr-printdoc-web.png)): title **Party Master**, `PartyMast`; Ac Code, Ac Name, Address, City, Pin, Mobile, Phone; 6 records.
- Group ([`A2-q1-group-printdoc-web.png`](../evidence/desktop/A2-q1-group-printdoc-web.png)): **Group Master**, `GroupMast`; Gr Code, Gr Name, Item Type, Trade Type, Gr Rate Touch, Purc Touch, Melting %,
  West %, Sales Ac, Purchase Ac, Hsn Code, Rate Tax %; 18 records, code order.
- Employee ([`A2-q1-emp-printdoc-web.png`](../evidence/desktop/A2-q1-emp-printdoc-web.png)): **Employee Master**, `EmpMast`; Employee Code, Employee Name, Account Code, User Name, Amount, Day Hour; 6.
- Tax ([`A2-q1-tax-printdoc-web.png`](../evidence/desktop/A2-q1-tax-printdoc-web.png)): **Tax Master**, `TaxMast`; Tax Code, Sr, Tax Type, Tax Desc, Tax %, Add Tax %, Ac Code; 34 (header + detail rows).
- Web-only inconsistency (no desktop reference needed): the on-screen panel and the printed document of the same master differ: Group panel shows Type
  `Gold`, the document `G`; Employee panel column order Name, User Name, Account Code, the document Account Code, User Name; panel numbers `0.00`/`1500.00`,
  document `0`/`1,500.00` ([`A2-q1-group-print-web.png`](../evidence/desktop/A2-q1-group-print-web.png) vs [`A2-q1-group-printdoc-web.png`](../evidence/desktop/A2-q1-group-printdoc-web.png), [`A2-q1-emp-print-web.png`](../evidence/desktop/A2-q1-emp-print-web.png) vs [`A2-q1-emp-printdoc-web.png`](../evidence/desktop/A2-q1-emp-printdoc-web.png)).
  Proposed row A2-03 (low).

Answer for the Mac: MAD-026 / MEM-024 / MGR-027 / MPA-055 / MTX-022 cannot be measured against a desktop layout on this laptop; the record filters above are
the only desktop facts. The D8 web layout stays the reference until a real install with the five .rpt files is available.

### 2. SAL-676

Desktop (lock block 2), Tran 1 > Sales > book help `Estimate / Gold Tax Invoice` → Gold Tax Invoice ([`A2-q2-open-desk.png`](../evidence/desktop/A2-q2-open-desk.png), [`A2-q2-form-desk.png`](../evidence/desktop/A2-q2-form-desk.png), Print box
shows `SalesBillA4Gst`): Vch **00028**, date `20/12/2023`, Ref `A2S676`, Party `000203` C1 RAMESH ([`A2-q2-party-desk.png`](../evidence/desktop/A2-q2-party-desk.png)); TagNo blank Enter → ItCode `ORG`
(rate 5704 offered from the Daily Rate), Pcs 1, GrWt 2 (stone grid, Enter), ItRate `6000` → ItAmt 12,000 ([`A2-q2-s7-desk.png`](../evidence/desktop/A2-q2-s7-desk.png)); Enter to row 2, Esc → Disc
Amt `500` → Tax 345, Total 11,845 ([`A2-q2-s9-desk.png`](../evidence/desktop/A2-q2-s9-desk.png)); Enter ×3 → Old Gold Amt `4800` Enter → tab **Purchase 2 = Gold URD Purchase 043/00006**, `Sl Bil No
00028 / 026`, date offered 26/12/2026 ([`A2-q2-urd1-desk.png`](../evidence/desktop/A2-q2-urd1-desk.png)) → date `20/12/2023`, ItCode help → OLD GOLD (OG), Pcs 1, GrWt 1, Touch 80 → Fine 0.800, Rate 6000
→ ItAmt 4,800 ([`A2-q2-urd6-desk.png`](../evidence/desktop/A2-q2-urd6-desk.png)) → Save → `Old Gold Purchase Print... ?` → No → back on the sale, Old Gold `1.000 / 4800.00`, Os 7,045 ([`A2-q2-s11-desk.png`](../evidence/desktop/A2-q2-s11-desk.png));
clicked Upi / Cash col 1, **F1** → UPI panel, AcCode `00075` BANK A/C, UpiType blank Enter moves on, UpiAmt `2000`, Enter on the empty row closes it
([`A2-q2-upi1-desk.png`](../evidence/desktop/A2-q2-upi1-desk.png)..[`A2-q2-upi4-desk.png`](../evidence/desktop/A2-q2-upi4-desk.png)); Upi / Cash col 3 `1000` → **Os 4,045** ([`A2-q2-before-save-desk.png`](../evidence/desktop/A2-q2-before-save-desk.png)). Save → Print Menu at once
([`A2-q2-saved-desk.png`](../evidence/desktop/A2-q2-saved-desk.png)).
Rows: SL_DATA 026/00028 NET 12000, DISC 500, TAX 345, TOT 11845, CASH 1000, **UPI 2000**, OLD_GL 1, OLD_GL_AMT 4800, BILL_OS 4045; UPI_DATA 00075 2000 type
blank; PR_DATA 043/00006 NET/TOT 4800.

Prints (View only):
- **SalesBillA4Gst** (Original ticked) → View → `Error Found: Exception from HRESULT: 0x800A5023` / `Click Ok to Exit.` ([`A2-q2-view-desk.png`](../evidence/desktop/A2-q2-view-desk.png)).
- **blank** (first entry of the box; picked, not `Set`) → bottom Print → Print Menu → View → unhandled `Exception from HRESULT: 0x800A501B.` (stack
  `Crystal.CrystalCtrl.set_Action` ← `TR_SALE.BtnPrint_Click`; the file name becomes `\Report\.RPT`, `TR_SALE.cs` NextDm :16308) ([`A2-q2-blank-view-desk.png`](../evidence/desktop/A2-q2-blank-view-desk.png)).
  Continue; box set back to SalesBillA4Gst ([`A2-q2-combo-back-desk.png`](../evidence/desktop/A2-q2-combo-back-desk.png)).
- The box lists PRINT_MAST rows for the company, book's main type and book type (`TR_SALE.cs` NextDm :13780-13817): company 01 has SALES/T
  **SalesBillA4Gst** only (SALES/M: SalesBillA4, SalesBillHz, SalesBillVr, for the Estimate). Other Sales .rpt files on disk (SalesBillHzGst, SalesBillOs,
  SalesBillOrgDup, SalesBillA4_WithImage) are not offered.
- LAB-SETUP (suspected): SalesBillA4Gst still fails with 0x800A5023 although the COM viewer now previews Wh Sales, Credit Note (SalesRtnA4Gst, same
  `towords` formula), Gstr 3 and labels; the cause is inside the SalesBillA4Gst render (D4: error 20515, "error in formula"), not a desktop rule. Not
  NOT-PROVEN for money: no money/stock row depends on it.

By the report file (desktop expected for 026/00028): `{@RptTitle}` = BOOK_DATA.BOOK_NAME → **`Gold Tax Invoice`** (L752, Field3 L957); `{@RefNo}` =
BOOK_SR_NAME & "-" & VCH_NO & " / Ref No : " & BILL_NO → **`T1-00028 / Ref No : A2S676`** (L747-751; 026 BOOK_SR_NAME `T1`); item line
`N - GOLD ORNAMETNS` (TAG_NO 'N' on a loose line, @ItemName L722-726); `Net Amount :` 12,000, discount line 500 (section suppressed when DISC_AMT = 0, L2151),
CGST/SGST 172.50, Total 11,845, **`Cash Amount :` 1,000** (CASH_AMT for a non-00045 party), **`Gold Amount :` 4,800**, **`Bill Outstanding :` 4,045**;
**no UPI line** (SL_DATA.UPI_AMT UseCount 0, L195), so the 2,000 UPI prints nowhere.

Web (`sale676.mjs`, `prt676.mjs`): SL/00036, same keys (loose ORG, Discount ₹ 500, Old Gold ₹ → URD modal OG 1 g 80 % 6000 → Done, + UPI row BANK 2000 (UPI Type
took GPAY, known P3-06), Cash ₹ 1000); totals equal at every step ([`A2-q2-row-web.png`](../evidence/desktop/A2-q2-row-web.png), [`A2-q2-og-web.png`](../evidence/desktop/A2-q2-og-web.png), [`A2-q2-ready-web.png`](../evidence/desktop/A2-q2-ready-web.png)); Save → `Old Gold Purchase
Print... ? (043/00010)` ([`A2-q2-saved-web.png`](../evidence/desktop/A2-q2-saved-web.png)); POST 201. SL_DATA SL/00036 NET 12000, DISC 500, TAX 345, TOT 11845, CASH 1000, UPI 2000, OLD_GL_AMT 4800,
BILL_OS 4045 = desktop. Print file box: blank + SalesBillA4Gst (same as desktop). View ([`A2-q2-printmenu-web.png`](../evidence/desktop/A2-q2-printmenu-web.png), [`A2-q2-print-web.png`](../evidence/desktop/A2-q2-print-web.png),
[`A2-q2-printfull-web.png`](../evidence/desktop/A2-q2-printfull-web.png)): `TAX INVOICE` + `ORIGINAL FOR RECIPIENT`, `Invoice No 00036 / Ref No : A2S676`, `Book / Vch SL / 00036`, item
`N - GOLD ORNAMETNS`, Net 12,000.00, Discount -500.00, CGST/SGST 172.50, Grand Total 11,845.00, Cash Amount 1,000.00, Gold Amount 4,800.00, Bill
Outstanding 4,045.00; no UPI line. ([`A2-q2-err-web.png`](../evidence/desktop/A2-q2-err-web.png) is the dry run's stop, not an error.)

#### A2-01 = U334 [U] Sales print — invoice number lacks the book series prefix (desktop `T1-00028`, web `00036`)
- Severity: low (printed document; a GST invoice number with its series is what the customer and the GST return see)
- Scenario: Sales, Gold Tax Invoice / SL, Ref `A2S676`, C1 RAMESH, loose ORG 2 g × 6000, Disc 500, old gold 4800 (URD), UPI 2000, cash 1000; Save; Print → View.
- Desktop (expected): SalesBillA4Gst `{@RefNo}` = `BOOK_SR_NAME-VCH_NO / Ref No : BILL_NO` → `T1-00028 / Ref No : A2S676` (`SalesBillA4Gst.xml` L747-751;
  file chosen at `TR_SALE.cs` NextDm :16308). Live View fails here (0x800A5023, LAB-SETUP), so this is the report file, not paper.
- Web (actual): `Invoice No 00036 / Ref No : A2S676` though BOOK_DATA SL has BOOK_SR_NAME `T1` (web SQL); `modules/documents/saleSettlement.ts:129-133`
  (`saleInvoiceNo` uses VCH_NO only). The web purchase print already prefixes (`modules/purchase/purchasePrint.ts:209`).
- Evidence: [`A2-q2-print-web.png`](../evidence/desktop/A2-q2-print-web.png), [`A2-q2-view-desk.png`](../evidence/desktop/A2-q2-view-desk.png), [`A2-q2-saved-desk.png`](../evidence/desktop/A2-q2-saved-desk.png); SQL SL_DATA/BOOK_DATA as above.
- Edition check: SalesBillA4Gst is the only file of the Lite tax book (PRINT_MAST 01/SALES/T).
- Needed: Invoice No = `<BOOK_SR_NAME>-<VCH_NO>` plus ` / Ref No : <BILL_NO>` when a Ref No exists; `-<VCH_NO>` when the series is blank (as the formula).
- Fix hint: `saleInvoiceNo` takes the book's series (read with the book name in the sales bill builders `modules/sales/salesBill.ts:99`, `invoice.ts:99`).
- Verify: View SL/00036 → `T1-00036 / Ref No : A2S676`.
- Plan check: U158 (seeded series T1, Gst prints read T1-<no>) covers the series value, not the sales bill number; not covered otherwise.

#### A2-02 = U335 [U] Sales print — heading is the fixed `Tax Invoice`, desktop prints the book name
- Severity: low
- Desktop (expected): `{@RptTitle}` = `{BOOK_DATA.BOOK_NAME}` (`SalesBillA4Gst.xml` L752, Field3 L957) → `Gold Tax Invoice` for 026.
- Web (actual): `TAX INVOICE` from the file map (`modules/sales/salePrintChoice.ts:21-28`, title 'Tax Invoice'). Note the web's book is named `Sales`
  (BOOK_DATA SL), so the book-name rule would print `Sales` there; the template book name is `Gold Tax Invoice` (seedLiteSalesBooks.ts:12).
- Needed: heading = the voucher book's BOOK_NAME (as the web cash/bank, purchase-return, order-cancel and wholesale prints already do, e.g.
  `modules/documents/cashBankBill.ts:10`).
- Verify: View SL/00036 → heading = BOOK_NAME of SL.
- Plan check: none found.

UPI line: SAME (neither prints UPI; cash line = CASH_AMT on both).

### 3. SRT-132 (blocked, source answer)

- Why blocked: COL_MAST company 01 SALES `Touch` N (D4); SQL `SELECT ... FROM BAR_DETL WHERE CO_CODE='01' AND ITM_TOUCH<>0` → 0 rows; SL_DETL 026 lines
  00018-00028 all ITM_TOUCH 0, ITM_FINE = ITM_NWT. Typing a touch needs a COL_MAST change: not done.
- Source (authority `TR_SALE_RTN.cs`): bill import `tIsuNo` (:16545-16625): Touch col 16 / shadow 47 = `KR_TOUCH`, West col 17 / 48 = `KR_WEST_PRC`, Fine col 18 =
  `KR_FINE`, except one customer's registration with ITM_TOUCH ≠ 0 (:16581-16588, uses ITM_TOUCH/ITM_WEST_PRC/ITM_FINE); Style col 6 = `ITM_STYLE` (:16570);
  GrWt col 10 / 45, NetWt col 12 / 46 copied (:16575-16578). Enter on GrWt (:4383-4396) → `CommPassTotal_Pr` (:4866): GrWt = shadow, NetWt = shadow,
  Touch = shadow, West = shadow → no recompute; then `if Touch + West == 0 → Fine = NetWt + GhtWt` (:4910-4913). Save SL_DETL_RTN ITM_STYLE col 6,
  ITM_TOUCH col 16, ITM_WEST_PRC col 17, ITM_FINE col 18 (:13995-14041). Same in NextDm (:16445-16465, shadow columns 46/47 instead of 47/48).
  KR_TOUCH on a sale line comes from the picked tag (`TR_SALE.cs:12595-12597`); a loose line has 0.
- So for a sale line with touch 92: the return line saves **ITM_TOUCH = the tag's KR_TOUCH (0 for a loose line), ITM_WEST_PRC = KR_WEST_PRC, ITM_FINE = KR_FINE,
  or NetWt + GhtWt when both are 0; ITM_STYLE = the sold line's style**. The 92 is not carried by the whole-bill import (the F1 single-line pick does carry
  ITM_TOUCH, `:3931-3934`).
- Web: `modules/sales/salesReturn.ts:938-956` reads both sets; the comment says the whole-bill import uses KR_* and the single-line pick ITM_* (B261) = desktop.
  Not measured (web Sales hides Touch as well). Status: NOT MEASURED, source-equal.

### 4. B296 recheck (web, a8bd659e)

`b296new.mjs`: new SL/00037, 20/12/2026, Ref A2B296, 100203, loose ORG 1 pc 5 g × 6000 (30,000 + 900) saved ([`A2-q4-new-saved-web.png`](../evidence/desktop/A2-q4-new-saved-web.png)). Rows before:
SL_DETL KR_NET_WT 5.000, MAIN_STOCK KR_NWT 5. `edit.mjs` (P6 edit6): F1 on Voucher No → 00037, Gross line 1 `6`, Enter walk, Esc, Save → PUT 200,
`Saved — Voucher #37` ([`A2-q4-edit-open-web.png`](../evidence/desktop/A2-q4-edit-open-web.png), [`A2-q4-edit-ready-web.png`](../evidence/desktop/A2-q4-edit-ready-web.png), [`A2-q4-edit-saved-web.png`](../evidence/desktop/A2-q4-edit-saved-web.png); Net 36,000, Tax 1,080, Total 37,080). Rows after:
SL_DETL ITM_GWT 6.000, ITM_NWT 6.000, ITM_FINE 6.000, **KR_NET_WT 6.000**, NET 36000; MAIN_STOCK (SR_NO 3) ITM_GWT/NWT/FINE 6, **KR_NWT 6**. PASS (desktop P6: 6).

### Data created

| App | Item | State |
|---|---|---|
| Desktop | Sales 026/00028 (20/12/2023, A2S676, C1 RAMESH 000203, ORG 2 g, 11,845, disc 500, UPI 2000, cash 1000, Os 4045) + URD 043/00006 (OG 1 g 80 %, 4800) | saved, kept |
| Web | SL/00036 (20/12/2026, A2S676, 100203, same figures) + URD 043/00010 | saved, kept |
| Web | SL/00037 (20/12/2026, A2B296, 100203, ORG 5 g → edited to 6 g, 37,080) | saved, edited, kept |
| Desktop | Employee Master: temporary names typed only to leave the form (`A2 PRINT TEST`, `A2 TMP`) | **not saved** (EMP_MAST unchanged) |

### Lab incidents / notes
- Every master Print: the .NET Crystal type-initializer box (Continue each time). Sales View: 0x800A5023 (SalesBillA4Gst), 0x800A501B (blank file).
- Employee Master cannot be left with an empty name because lab row 005 has a blank name (lab data; D5).
- The URD form opens on the system date 26/12/2026 (outside 2023-24); typed 20/12/2023 (known, P3).
- No ribbon Exit / Lite Soft / Set button; no setting, COL_MAST or book changed; every form closed with its own Exit; no other lane's tab was open.

### Coverage

| Check | Result |
|---|---|
| Q1 desktop Print on Party / Address / Group / Employee / Tax | all five: .NET Crystal box, exact text + inner exception recorded; .rpt files absent (LAB-SETUP) |
| Q1 web print of the five masters | panel + document captured; title, columns, order, records listed; panel/document inconsistency (A2-03 proposed) |
| Q2 bill on both apps | totals, tenders, old gold URD, UPI equal (SL_DATA both) |
| Q2 desktop prints per file | SalesBillA4Gst 0x800A5023, blank 0x800A501B; layout answered from rpt XML |
| Q2 web print | View captured; A2-01, A2-02; UPI line SAME |
| Q3 SRT-132 | BLOCKED on desktop (no touch can be typed); source answer; web by code only |
| Q4 B296 | PASS on a8bd659e |

### Proposed row A2-03 (web-only, low)
#### A2-03 = U336 [U] Master prints — on-screen print panel and printed document of the same master differ
- Severity: low. Web a8bd659e: Group panel Type `Gold`/`Silver`, document `G`/`S`; Employee panel order Code, Name, User Name, Account Code, Amount, Day Hour,
  document Code, Name, Account Code, User Name, Amount, Day Hour; panel `0.00` / `1500.00`, document `0` / `1,500.00`; Party panel caption `Code`, document
  `Ac Code`; Address panel `Pin Code`/`Mobile No`, document `Pin`/`Mobile`.
- Evidence: [`A2-q1-group-print-web.png`](../evidence/desktop/A2-q1-group-print-web.png) vs [`A2-q1-group-printdoc-web.png`](../evidence/desktop/A2-q1-group-printdoc-web.png), [`A2-q1-emp-print-web.png`](../evidence/desktop/A2-q1-emp-print-web.png) vs [`A2-q1-emp-printdoc-web.png`](../evidence/desktop/A2-q1-emp-printdoc-web.png).
- Needed: one column set per master for both (the document's, `modules/documents/masterPrint.ts`), so what the operator sees is what prints.
- Desktop reference: none on this laptop (LAB-SETUP, §1); not a desktop difference.
