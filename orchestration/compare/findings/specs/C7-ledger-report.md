> **Verifier notes (2 Dec 2026, against `origin/main` 74afeb57).** Web status, replacing the "Web today" lines below: WP-R1 (#378) built the `Op Balance` row (B111), the selector row Type / Ac Group / Khata / Ref by / City / Area / State / With Zero Balance / Opning Balance / Vch Summ and Gold Col Show (G50), From = year opening and To = today (U07), the Cr / Dr closing tiles (U114), the first-remark rule (U115) and the voucher zoom for Sales, Sales Return, Purchase, Purchase Return, Purchase HM, Fine Jv and Tag Transfer (G51; the other families are G110). Still different and confirmed: (1) the Voucher Summary shows a Party Name column (`AccountLedgerGrid.tsx:127, :167`, one `DetailGrid` for both views) that the desktop hides (`RP_LEDR.cs:7759-7760`): U234; (2) the summary does not run on open and there is no Search box (`useAccountLedger.ts:173-178`; desktop `RP_LEDR_Activated :6381-6401`, `tSearch_TextChanged :5682-5778`): G203. The web's Report drop-down replaces the desktop's Vch Summ check box plus the Ledr / In Out / Ac Purc buttons; the In Out / Ac Sale / Ac Purc / voucher-wise Gold and Silver prints are G111. Time Wise (Debit Ageing) is hidden in Lite on both (`RP_LEDR.cs:4587-4589`). Enter on a row also opens the voucher on the web (a keyboard addition, `desktop-adaptations.md` "Voucher zoom").

# Spec: Ledger Report (desktop `RP_LEDR`, Lite menu "Ledger Report", sidebar caption "Ledr Report")

Source: `unified/src/csharp/DataCareNext/RP_LEDR.cs` (11,814 lines; NextDm Jul 2025 behaves the same on the screens seen).
Screens seen on the Lite desktop (Next23, 2023-24, 2 Dec 2026): `evidence/C7/C7-ledger-open-desk.png` (summary),
[`C7-ledger-search-desk.png`](../../evidence/C7/C7-ledger-search-desk.png) (live search), [`C7-ledger-detail-desk.png`](../../evidence/C7/C7-ledger-detail-desk.png) (detail of C1 RAMESH), [`C7-ledger-opbal-desk.png`](../../evidence/C7/C7-ledger-opbal-desk.png)
(Opning Balance), [`C7-ledger-vchsumm-c1ramesh-desk.png`](../../evidence/C7/C7-ledger-vchsumm-c1ramesh-desk.png) (voucher summary), [`C7-ledger-print-desk.png`](../../evidence/C7/C7-ledger-print-desk.png) (Yes/No box),
[`C7-ledger-print-after-no-desk.png`](../../evidence/C7/C7-ledger-print-after-no-desk.png) (printed ledger). Web today: `/reports/account-ledger` ([`C7-ledger-open-web.png`](../../evidence/C7/C7-ledger-open-web.png),
[`C7-ledger-summary-all-web.png`](../../evidence/C7/C7-ledger-summary-all-web.png), [`C7-ledger-ledger-detail-c1ramesh-web.png`](../../evidence/C7/C7-ledger-ledger-detail-c1ramesh-web.png), [`C7-ledger-voucher-summary-c1ramesh-web.png`](../../evidence/C7/C7-ledger-voucher-summary-c1ramesh-web.png)).

The form is one window with **three panels** that replace each other: (A) Account Summary, (B) Ledger Detail of one account, (C) Voucher Summary
of one account (when the check box "Vch Summ" is ticked). The web models them as a "Report" drop-down; the desktop has no drop-down.

## 1. Screen, in tab order

### A. Account Summary (`PnlAcSumm`, shown on open)
Header: caption `lblBook` = "Ledger Report" (the menu text; `CurRpt`), three check boxes top row: `chkZero` "With Zero Balance" (default off),
`chkOpBal` "Opning Balance" (off), `chkVchSum` "Vch Summ" (off; on when `DC_Main.MsLdrSumm = "Y"`, RP_LEDR.cs:4528-4531).
Filter row (left to right): `tSearch` (first box, TabIndex 1159 in the designer, focus on open: `CurActCtrl = tSearch`, :4598), `tSerchAll` placeholder
"Ac Or Mobile" (TabIndex 1), `cboAcType` "Type" (items blank, A, B, C, D, E; default blank), `cboCity` "City", `cboArea` "Area", `cboState` "State"
(drop-downs filled with distinct `AC_MAST.AC_CITY/AC_AREA/AC_STATE`, :4470-4525), `tAcGrCode` "Ac Group" (Enter opens the AC_GROUP help: columns
GrCode 100, AcGroupL 300, MainGroupL 300, :8139-8183), `tKhataNo` "Khata" (Enter with a code opens the khata help, :9277), `tRefAc` "Ref by" (Enter: help of accounts, :9509).
Hidden unless `MsLcBoxShow`: `tLcCode`. Hidden in Lite (`MsSoftType`): `BtnTimeWise` "Time Wise" for L and B (:4587-4590).
Grid `DGV_AC` (read-only): SrNo(50) | Party Name(315) | Mobile(110) | DrAmt(125, N2) | CrAmt(125, N2) | DrGold(100, N3) | CrGold(100, N3) |
DrSilver(100, N2 or N3 when `MsSilverWt3Digit = "Y"`) | CrSilver(100). Hidden columns: Code, RefBy/Address, City, KhataNo.
Below the grid: a blank row and a `Total :` row (sums of the visible rows), then the strip `DgvTot` with the raw totals of **all** accounts
(`1584912.25 | 1584412 | 5.5 | 14.297 | 0 | 0`, no thousands separators) that does not change while the search box filters the grid.
Bottom bar: Excel (`BtnSave`), Print (`BtnPrint`), Cancel (`BtnCancel`), Exit (`BtnExit`). A status text bottom right shows the selected row's mobile / address.

### B. Ledger Detail (`DGV_DETL`)
Reached by Enter (`DGV_KeyDown`, :8216) or double-click (`DGV_DoubleClick`, :6449) on a summary row, or by typing an account code in `tAcCode` + Enter (:8069).
Top: `Date` From (`mFromDt`) and To (`mToDt`), defaults **From = year opening `DC_Main.MOp_dt` (01/04/2023)**, **To = system date (02/12/2026)** (:4595-4596),
`Ac Code` box `tAcCode` + name `tAcName` + `F1` button (help, :9451), `Ref By :` label, address and mobile labels `lblAdd1`/`lblMobile`.
Grid columns in order (RP_LEDR.cs:6862-7000): Sr | Book | VchNo | Date | Party Name | Cr Amt | Dr Amt | Bal Amt | CrDr | Cr Gold | Dr Gold | Bal Gold | CrDr |
Cr Silver | Dr Silver | Bal Silver | CrDr (hidden: Bill no, CoBook, AcCode, MainBook, Remark; Remark is visible only when the user right / setting asks for it).
Bottom bar (detail): Ac Purc (`btnPurcRpt`), In Out (`BtnJmaUdhar`; text "Ac Sale" when `MsWorkType = "W"`), JmaUdr (`BtnDelete`), Silver, Gold, Excel, **Ledr** (= Print, text changes), Main, **Back1** (`BtnExit.Text`).
Month panel (`PnlMonth`, `DGV_MONTH`, check box `chkHalfMonth` "Half Month Show") belongs to Time Wise and is hidden in Lite.

### C. Voucher Summary (`DGV_VCH`)
Same header as B. Columns: Sr | Book | VchNo | Date | Cr Amt | Dr Amt | Bal Amt | CrDr | gold and silver blocks as in B. **Party Name is added then hidden** (:7759-7760). Button bar as B, exit text "Back".

## 2. Enter / F-key flow, help lists, messages
* F1 (form KeyDown :6001): focus to `tSearch`. Up/Down (:6076): focus into the summary grid (first press selects row 1, second moves down). Enter on a grid row opens B (or C when "Vch Summ" is ticked).
* Esc (:5998-6095): from B ("Back1") returns to A and re-runs `AcSumm()`; from C ("Back") returns to A; from A closes the form. Ticking/unticking a check box re-runs `AcSumm()` (`chkZero_CheckedChanged` :8184; `chkOpBal`, :9460).
* Typing in `tSearch` filters the summary grid by name while typing (`tSearch_TextChanged` :5682); `tSerchAll` the same on name or mobile (:5778). No Enter needed.
* Account help (`tAcCode` Enter with an unknown code, :8069): list of AC_MAST joined to AC_GROUP, columns AcNameL 270, AcCodeL 80, GroupL 170, AreaL 180, AddressL 220, CityL 160, MobileL 110, filtered to the location unless `MsAllBranchAcShow = "Y"`.
* Message boxes (exact text): `You Have No Print Rights.....` (Print/Excel without the user's print right, :6105, :3540, :8236, :8880, :9073); `Please Select Lc Code and Try...` (:6125, :8667); `Hz Repor With Gold and Silver....` Yes/No (:6226, when printing the detail with gold: Yes = Hz layout); `Hz Jama Udhar Gold Report` / `Hz Jama Udhar Silver Report` / `Hz Jama Udhar Gold Voucher Wise Summ Report` / `Silver Report Summery` (Yes/No, Gold/Silver/JmaUdr prints); `This Is a Opening Ledger Voucher You Cant Zoom ....` (double-click on the Op Balance row, :10665); `You Have No Rights...` (voucher zoom without the form right, :10650, :11145); `Voucher Desc Not found...` (:11754, :11780).
* Double-click on a detail/summary row opens the original voucher form for that book (G51 for the web).

## 3. Calculations and queries (every figure = SUM over AC_DATA)
Common: `A.CO_CODE = company`, `A.LC_CODE = tLcCode` when typed, `A.DATA_TYPE = MsDataType` unless `MsDataType = "C"`. The database is one financial year (`Next23`), so no year filter; on the web filter by the session year.
Signed amounts: money = `SUM(CR_AMT - DR_AMT)`; gold = `SUM(CASE WHEN IT_TYPE='G' THEN (CASE WHEN SIGN='+' THEN FINE_WT ELSE -FINE_WT END) ELSE 0 END)`; silver the same with `IT_TYPE='S'`. Positive = Cr, negative = Dr.
Split used everywhere: `DrAmt = CASE WHEN net < 0 THEN ABS(net) ELSE 0 END`, `CrAmt = CASE WHEN net > 0 THEN ABS(net) ELSE 0 END`, likewise DrGold/CrGold/DrSilver/CrSilver.

**A. Account Summary** (`AcSumm`, :6403-6436). One row per account:
```
SELECT ROW_NUMBER() OVER (ORDER BY B.AC_NAME) SrNo, A.AC_CODE, B.AC_NAME, B.AC_ADD1, B.AC_MOBILE, B.AC_REF_NAME AC_REFBY, B.AC_CITY, B.AC_KHATA_NO,
       DrAmt, CrAmt, DrGold, CrGold, DrSilver, CrSilver                    -- the signed split above
FROM AC_DATA A LEFT JOIN AC_MAST B ON B.CO_CODE=A.CO_CODE AND B.AC_CODE=A.AC_CODE
WHERE A.CO_CODE=? [AND A.LC_CODE=?] AND A.VCH_DATE <= <system date> [AND A.DATA_TYPE=?]
      [AND B.AC_TYPE=?] [AND B.AC_GR=?] [AND B.AC_KHATA_NO=?] [AND B.AC_CITY=?] [AND B.AC_REF_CODE=?] [AND B.AC_AREA=?] [AND B.AC_STATE=?]
      [AND B.AC_GR NOT IN (<MsUserNotShowGr>) when the user type is U]
GROUP BY A.AC_CODE,B.AC_NAME,B.AC_ADD1,B.AC_MOBILE,B.AC_REF_NAME,B.AC_CITY,B.AC_KHATA_NO
HAVING <unless With Zero Balance> ROUND(DrAmt,2)+ROUND(CrAmt,2)+gold/silver parts <> 0
ORDER BY B.AC_NAME
```
"Opning Balance" ticked: the same query with `A.VCH_DATE < DC_Main.MOp_dt` (strictly before the year opening) and **no HAVING** (:6409-6417). On screen: only C5 RAMESH Cr 500.00 / CrGold 8.797 for the mock data ([`C7-ledger-opbal-desk.png`](../../evidence/C7/C7-ledger-opbal-desk.png)).
Worked example (desktop Next23): `SELECT AC_CODE, SUM(CR_AMT-DR_AMT)` gives BANK A/C -9,100 (shown DrAmt 9,100.00), C1 RAMESH +17,500 (CrAmt 17,500.00), C2 MEHTA +1,060,102, C2 PUNE +284,280, C3 RAMESH +4,550 (DrGold 5.500 because gold net -5.5), C3 SURESH -220 (CrGold 5.500), C5 RAMESH +500 (CrGold 8.797), CARD A/C -10,000, CASH ON HAND +143,890, DISCOUNT A/C -500, GST TAX -41,147.25, KASAR AVAK A/C. +40, KASAR JAVK A/C -70, PURCHASE GOLD A/C -1,413,375, PURCHASE OLD GOLD A/C -110,500, SALES GOLD A/C +73,550; C1 PUNE nets 0 and is hidden. Total strip Dr 1584912.25, Cr 1584412, DrGold 5.5, CrGold 14.297.
Note: the summary ignores the From/To boxes (they do not exist on this panel); the date limit is always the system date.

**B. Ledger Detail** (`DGV_DETL_FILL`, :6862-7268). Opening (one row, `dataTable`): `SELECT split FROM AC_DATA A ... WHERE A.AC_CODE = <acc> AND A.VCH_DATE < From`. If Dr+Cr (or gold/silver) is not zero the first grid row is `Op Balance` (Book column) with the Dr/Cr, and the running totals start from it (web B111 asks the same).
Rows (`dataTable2`): one row per (voucher, counter account):
```
SELECT B.BOOK_NAME, A.CO_BOOK, A.VCH_NO, A.ENTRY_TIME, A.LEDR_KEY, A.LD_CODE AC_CODE, C.AC_NAME, C.AC_ADD1, C.AC_MOBILE, A.LDR_NAME, split...
FROM AC_DATA A LEFT JOIN BOOK_DATA B ON (CO_CODE,LC_CODE,CO_BOOK) LEFT JOIN AC_MAST C ON C.AC_CODE = A.LD_CODE
WHERE A.AC_CODE=<acc> AND A.VCH_DATE BETWEEN From AND To [AND DATA_TYPE]
GROUP BY B.BOOK_NAME,A.CO_BOOK,A.VCH_NO,A.ENTRY_TIME,A.LEDR_KEY,A.LD_CODE,C.AC_NAME,C.AC_ADD1,C.AC_MOBILE,B.MAIN_BOOK,A.LDR_NAME
ORDER BY A.ENTRY_TIME, B.BOOK_NAME, A.VCH_NO
```
Party Name column = `C.AC_NAME` of the counter account (`LD_CODE`); for bill books the bill number comes from PR_DATA/KR_DATA/MFG_DATA/SL_DATA/RATE_CUT_DATA (`BILL_NO`, :6891) and the remark from `REMARK_DATA` (first remark of the voucher by SR_NO, :6894, U115).
Running balance after each row: `Bal = ABS(sumCr - sumDr)`, `CrDr = "Cr"` if sumCr > sumDr, `"Dr"` if less, blank (Bal cell empty) when equal; the same independently for gold and silver. Total row: sums of Cr, Dr, the final Bal with its Cr/Dr.
Worked example, C1 RAMESH (000203), 01/04/2023 to 02/12/2026, 12 rows then total `Cr 1,18,320.00 | Dr 1,00,820.00 | Bal 17,500.00 | Cr` (screen [`C7-ledger-detail-desk.png`](../../evidence/C7/C7-ledger-detail-desk.png)):
row 1 Sales Ret.. 00001 01/12/2023 SALES GOLD A/C Cr 16,500.00, Bal 16,500.00 Cr; row 2 CASH ON HAND Dr 16,500.00, Bal blank (net 0); row 3 Sales Ret.. 00002 SALES GOLD A/C Cr 12,900.00, Bal 12,900.00 Cr; row 4 SALES GOLD A/C Dr 6,450.00, Bal 6,450.00 Cr; row 5 CASH ON HAND Dr 6,450.00, Bal blank; row 6 Gold Tax I.. 00001 C1 RAMESH Dr 66,420.00, Bal 66,420.00 Dr; row 7 CARD A/C Cr 10,000.00, Bal 56,420.00 Dr; row 8 CASH ON HAND Cr 55,900.00, Bal 520.00 Dr; row 9 KASAR JAVK A/C Cr 20.00, Bal 500.00 Dr; row 10 DISCOUNT A/C Cr 500.00, Bal blank; row 11 Gold URD .. 00001 C1 RAMESH Cr 22,500.00, Bal 22,500.00 Cr; row 12 Order Ca.. 00001 02/12/2023 CASH ON HAND Dr 5,000.00, Bal 17,500.00 Cr.
Note the detail is **not date-ordered**: rows come in `ENTRY_TIME` order (the Order Cancel of 02/12 sits last because it was entered last).

**C. Voucher Summary** (`DGV_VCH_FILL`, :7694-8065). Opening as B. Rows: one per voucher: `SUM(A.DR_AMT) DrAmt, SUM(A.CR_AMT) CrAmt` (plain sums, **not netted**, so a sale shows Cr 66,420 and Dr 66,420 on the same row) and gold/silver by sign (`SUM(CASE WHEN IT_TYPE='G' AND SIGN='-' THEN FINE_WT ... ) DrGold`, `SIGN='+'` CrGold), `GROUP BY B.BOOK_NAME,A.CO_BOOK,A.VCH_NO,A.ENTRY_TIME,A.AC_CODE,...`, `ORDER BY A.ENTRY_TIME,B.BOOK_NAME,A.VCH_NO`. Bal runs on `sumCr - sumDr` as in B; screen [`C7-ledger-vchsumm-c1ramesh-desk.png`](../../evidence/C7/C7-ledger-vchsumm-c1ramesh-desk.png): Sales Ret.. 00001 Cr 16,500.00 Dr 16,500.00 (Bal blank); Sales Ret.. 00002 12,900.00 / 12,900.00; Gold Tax I.. 00001 66,420.00 / 66,420.00; Gold URD .. 00001 Cr 22,500.00 Bal 22,500.00 Cr; Order Ca.. 00001 Dr 5,000.00 Bal 17,500.00 Cr; total 1,18,320.00 / 1,00,820.00 / 17,500.00 Cr.

## 4. Save / edit / delete: none (read-only report). `BtnDelete` is re-used as the "JmaUdr" print button.

## 5. Print / Excel
* Summary Print (`BtnPrint_Click`, :6097-6380): Crystal "Ledr Report As On <system date>" for the accounts shown. Detail "Ledr" button after `Hz Repor With Gold and Silver....` = No: Crystal preview (seen, [`C7-ledger-print-after-no-desk.png`](../../evidence/C7/C7-ledger-print-after-no-desk.png)): company name and address, `Ledr Report As On 02/12/2026`, columns `Ac Name | Debit Rs | Credit Rs | Balance`, party name `C1 RAMESH`, `Opening Balance : 0.00 0.00`, one line per counter account `TGSL 00001 01/12/2023 SALES GOLD A/C 66420.00 66420.00 Dr` (Book **code**, voucher no, date, counter account, Debit / Credit swapped to the party's view, running balance with Dr/Cr), `Transaction Total : 100820.00 118320.00`, `Closing Balance : 17500.00 17500.00 Cr`. Note that the print shows the voucher codes (TGSL, SLURD, GSRTN, ODCAN) and one line per voucher x counter account; Dr and Cr columns are the **party's** view (Debit = what the party owes), the opposite of the grid's Cr Amt / Dr Amt order.
* `Excel` (`BtnSave_Click`) exports the grid shown. `Gold` / `Silver` / `JmaUdr` / `In Out` / `Ac Purc` are drill-down prints (G52).
* On this laptop the Ledger print worked (viewer opened in about 5 s); the Sales Reg / Item Wise / Group Sales prints raised `0x800A5036` (see C7.md coverage).

## 6. Edition branches
Lite (`MsSoftType = "L"`): `BtnTimeWise` hidden (:4587-4590); `BtnJmaUdhar` text "In Out", "Ac Sale" when `MsWorkType = "W"`; the Gold Col box (`chkGoldCol`) only for `MsMetalType = "S"` (:4531-4534). Registration-specific lines exist (`SSRegSrNo` = one customer's registration ticks With Zero Balance, one customer's registration hides Vch Summ, one customer's registration renames Dr/Cr headers, one customer's registration changes number formats) and are not part of the generic Lite behaviour.
