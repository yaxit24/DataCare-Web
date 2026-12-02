> **Verifier notes (2 Dec 2026, against `origin/main` 74afeb57).** The "Web today" line below is out of date. Since **#382 (WP-R3, B02 ticked)** the web `reports/cash-book` page is the RP_CASH_BANK rebuild (`web/apps/web/app/(app)/reports/cash-book/`, `api/src/modules/reports/cashBankReport.ts`, `cashBankPrintData.ts`, `routes/cashBankReport.ts`): From / To (both start on the shop's today, kept inside the session year), Party Code with the MS_HELP of the cash, bank, card and loan groups (start account `00001` or the first CASH ON HAND account), Book with its help, Op Balance row, one row per voucher / counter account, running balance with CrDr, `Total :` row, Print (AcLedger from its own queries) and Excel. Recorded differences (`docs/handbook/web/desktop-adaptations.md` "Cash Bank report"): a From after To and a date outside the session year are refused with the web's own text; the Total is always a separate row and only when there is a movement; zero amounts blank; Op Balance spans years with a carried-opening copy left out; the session Data Type narrows the rows. Additions awaiting the owner: a CSV button and the old `export.pdf` alias. Not built: the double-click into the voucher (`DGV_DETL_DoubleClick`, `:3697-4132`). The desktop facts in sections 1-9 stand (single Op Balance row without a Total row is the desktop's behaviour, and the web adds no Total to an Op Balance alone). Section 5: the desktop Print does not test the Print right (`:3461`), only Excel does (`:2389`). No C7 finding exists for this page; it has not been compared on a running main build (worked examples in sections 8 and 9 are the test).

# Spec: Cash Bank report (desktop `RP_CASH_BANK`, Lite menu "Cash Bank")

Source: `unified/src/csharp/DataCareNext/RP_CASH_BANK.cs` (NextDm Jul 2025 has the same form). The same form is
opened by two menus: "Cash Bank" (`CurRpt = "Cash and Bank Report"`, caption `lblBook` = `CurRpt` set from
`MsUserRightForm`, RP_CASH_BANK.cs:2793-2797) and the scheme menu "Scheme Ledger" (not in Lite; ignore the
`CurRpt = "Scheme Ledger"` branches). Lite = ledger of ONE chosen account (cash or bank) for a date range, with an
opening row, one row per voucher and counter-account, a running balance and a total row.
Web today: generic page `/reports/cash-book` with Year/From/To only (plan B02); nothing below exists.

## 1. Screen: controls in tab order

| Source name | Label | Type | Default | Notes |
|---|---|---|---|---|
| `mFromDt` (TabIndex 0) | Date (from) | masked date dd/MM/yyyy | **today (`DC_Main.MsSysDate`)**, not the year start (`CLEAR_DATA`, RP_CASH_BANK.cs:3085-3100). Focus lands here on open (`mFromDt.Focus()`). | Enter runs `DC_Main.SetDate` (completes a partial date) then Tab (`mFromDt_KeyDown`, :4641-4655). Text is selected on focus (`GotFocus` :4673). |
| `mToDt` (1) | Date (to) | masked date | today (`MsSysDate`) | same handlers (:4657-4671) |
| `tAcCode` (2) | Party Code (label `Label2`, name box `tAcName`) | text | **`00001` / `CASH ON HAND`**, hard-coded in `CLEAR_DATA` (RP_CASH_BANK.cs:3105-3112), and the report is filled at once with these defaults | Enter: if the code exists in `AC_MAST` (CO_CODE, AC_CODE) shows the name and **runs the report**; if not found opens the help list (below). Text is upper-cased by the form KeyPress (:3423-3436). |
| `tBookCode` (3) / `tBookName` | Book | text | blank | Enter: blank = all books; a code that exists in `BOOK_DATA` shows `BOOK_NAME` and re-runs; unknown code opens the book help. |
| `cboScheme`, `cboCity`, `cboArea`, `cboEmp`, `nMembAmt`, `chkSchmPanding`, `tMembCode`, `chkComplete`, `nLineSkip` | Scheme / City / Area / Employ / Memb Amt / Only Panding / Memb Code / Only Complete / Line Skip | | | Used only by the Scheme Ledger menu (`CurRpt = "Scheme Ledger"`); `Label5`, `tBookCode`, `tBookName` are hidden in that mode (:3070-3078). Not part of Lite. |

Bottom button bar (`PnlBotam`): `BtnPrint` "&Print" (Alt+P), `BtnSave` "&Excel" (Alt+E), `BtnCancel` "&Cancel" (Alt+C),
`BtnDelete` "&Delete" (inert in this report), `BtnExit` "E&xit" (Alt+X). `BtnExit.Text` becomes "&Back" while a
Scheme drill-down is open.

Grid `DGV_DETL` columns, in order (`DGV_DETL_FILL`, RP_CASH_BANK.cs:3134-3343):
`Sr` (50) | `Book` (90) | `VchNo` (70) | `Date` (90, dd/MM/yyyy) | `Party Name` (240) | `Area` (180) | `Dr Amt` (110, N2,
right) | `Cr Amt` (110, N2, right) | `Bal Amt` (120, N2, right) | `CrDr` (60, centred) | hidden: `CoBook`, `AcCode`, `MainBook`.

## 2. Enter / F-key flow, help lists, messages

* Esc (form KeyDown :3438-3459): when `BtnExit.Text` is "&Back" returns from the scheme drill-down, otherwise closes the form.
* The report fills when a valid account is accepted in `tAcCode` or a book is accepted in `tBookCode`; there is no Run button.
  After filling, the account code text is selected (`SelectionStart = 0`, `SelectionLength = Len`) so the operator can type
  another account straight away.
* `tAcCode` help (MS_HELP, `HelpSelect = 1`), query (:3640-3650): `AC_MAST` joined to `AC_GROUP`; columns `AcNameL`(270),
  `AcCodeL`(80), `GroupL`(170), `AreaL`(180), `AddressL`(220), `CityL`(160), `MobileL`(110). When the location is not `00`
  the query is restricted to the location's accounts (:3640 first branch, `DC_Main.MLc_code <> "00"`).
* `tBookCode` help (:4695-4710): `BOOK_NAME As BookNameL` (300) and `CO_BOOK As BookL` (100) from `BOOK_DATA` for the company and
  location, ordered by `BOOK_NAME`.
* No message boxes on the Lite path.

## 3. Calculations and the report query

Opening (`dataTable`, :3160): for `A.AC_CODE = tAcCode` (the cash or bank account itself), `A.VCH_DATE < From`
(plus `A.DATA_TYPE = MsDataType` when the session data type is not `C`, plus `A.CO_BOOK = tBookCode` when a book is typed):

```
DrAmt = CASE WHEN SUM(CR_AMT-DR_AMT) < 0 THEN ABS(SUM(CR_AMT-DR_AMT)) ELSE 0 END
CrAmt = CASE WHEN SUM(CR_AMT-DR_AMT) > 0 THEN ABS(SUM(CR_AMT-DR_AMT)) ELSE 0 END
```
(gold/silver fine columns are also selected but the Lite grid does not show them).

Rows (`dataTable2`, :3162): `AC_DATA A LEFT JOIN BOOK_DATA B (CO_CODE, LC_CODE, CO_BOOK) LEFT JOIN AC_MAST C ON C.AC_CODE = A.LD_CODE`,
`WHERE A.CO_CODE=? AND A.LC_CODE=? AND A.AC_CODE=<cash/bank account> AND A.VCH_DATE BETWEEN From AND To` (+ data type, + book),
`GROUP BY B.BOOK_NAME, A.CO_BOOK, A.VCH_NO, A.VCH_DATE, A.LEDR_KEY, A.LD_CODE, C.AC_NAME, C.AC_ADD1, C.AC_MOBILE, B.MAIN_BOOK, C.AC_AREA`
`ORDER BY A.VCH_DATE, B.BOOK_NAME`. Dr/Cr are the net per group, split exactly like the opening formula.
So a voucher appears **once per counter account (LD_CODE)** that touched the cash/bank account.

Row building (:3190-3300):
1. If opening Dr+Cr <> 0, first row: Sr 1, Book = text `Op Balance`, Dr/Cr = opening, Bal = |CrTotal - DrTotal|, CrDr = "Cr" when Cr > Dr, "Dr" when Dr > Cr, "" when equal.
2. For each query row: Sr, Book = `BOOK_NAME`, VchNo, Date, Party Name, Area = `AC_AREA`, Dr, Cr.
   Party Name rules: `MAIN_BOOK = 'SALES'` -> `SL_DATA.AC_NAME` of that CO_BOOK+VCH_NO; `MAIN_BOOK = 'PURCHASE'` -> `PR_DATA.AC_NAME`;
   `MAIN_BOOK = 'MEMB ENTRY'` -> member name from `AD_DATA/AD_MEMB`; otherwise the counter account's `AC_NAME`.
   (So a cash receipt in a sale shows the **customer**, not "SALES A/C".)
3. Running balance: `Bal = |sumCr - sumDr|` over all rows so far (opening included), `CrDr` per the same rule.
4. After the last row: one blank row, then a total row: Party Name = `Total :`, Dr = sum Dr, Cr = sum Cr, Bal = |Cr - Dr|, CrDr by sign.
   (Opening is included in these totals.)

Rounding: values are shown with format N2; the engine does no extra rounding on the row amounts.

## 4. Save: nothing. The report only reads. `BtnDelete` is not wired for this report.

## 5. Print / Excel

* `BtnPrint_Click` (:3461-3592), Crystal path: sets formula `{AC_DATA.CO_CODE} = .. AND {AC_DATA.LC_CODE} = .. AND {AC_DATA.CO_YEAR} = ..
  AND {AC_DATA.AC_CODE} = <acc> AND {AC_DATA.VCH_DATE} >= #From# AND <= #To#` (+ book) and passes the opening balance
  `Sum(CR_AMT-DR_AMT) ... VCH_DATE < From` (Cr positive, rounded "0.00") to the report. Report body = the grid content above.
* `BtnSave_Click` "&Excel" (:2357-2785) exports the grid.
* On the comparison laptop the Crystal print fails; compare the on-screen grid. (See COVERAGE in findings/C7.md.)

## 6. Edition branches

Everything above is the Lite path. `Scheme Ledger` mode, `nLineSkip`, `chkComplete`, `chkSchmPanding`, `cboScheme`, `cboEmp`,
`nMembAmt`, `tMembCode` belong to the scheme (member / chit) module and are not in the Lite menu list.

## 7. Screenshots

`evidence/C7/C7-cashbank-open-desk.png` (as opened: From = To = 02/12/2026, Party Code 00001 CASH ON HAND, one row `Op Balance` Cr 1,43,890.00, Bal 1,43,890.00 Cr), [`C7-cashbank-year-cash-desk.png`](../../evidence/C7/C7-cashbank-year-cash-desk.png) (From 01/04/2023, To 31/03/2024: 10 rows + total), web [`C7-cash-open-web.png`](../../evidence/C7/C7-cash-open-web.png).

## 8. Worked example (desktop Next23, account 00001 CASH ON HAND, 01/04/2023 to 31/03/2024, no book)

Typed: click From, `^a01042023{Enter}`, `^a31032024{Enter}`, `{Enter}` in Party Code. Opening: no AC_DATA row before 01/04/2023, so no Op Balance row.
Query result (`SELECT ... FROM AC_DATA WHERE AC_CODE='00001' GROUP BY CO_BOOK,VCH_NO,VCH_DATE,LEDR_KEY,LD_CODE`, same as the screen):

| Sr | Book (BOOK_NAME) | VchNo | Date | Party Name | Dr Amt | Cr Amt | Bal Amt | CrDr |
|---|---|---|---|---|---|---|---|---|
| 1 | Cash Receipt (001) | 00001 | 01/12/2023 | C3 RAMESH | 1,000.00 | | 1,000.00 | Dr |
| 2 | Gold Purchase Tax (041) | 00002 | 01/12/2023 | C2 MEHTA | | 2,00,000.00 | 1,99,000.00 | Cr |
| 3 | Gold Tax Invoice (026) | 00001 | 01/12/2023 | C1 RAMESH | 55,900.00 | | 1,43,100.00 | Cr |
| 4 | Gold Tax Invoice (026) | 00002 | 01/12/2023 | C1 PUNE | 29,960.00 | | 1,13,140.00 | Cr |
| 5 | Sales Return (046) | 00001 | 01/12/2023 | C1 RAMESH | | 16,500.00 | 1,29,640.00 | Cr |
| 6 | Sales Return (046) | 00002 | 01/12/2023 | C1 RAMESH | | 6,450.00 | 1,36,090.00 | Cr |
| 7 | Order Cancel (081) | 00001 | 02/12/2023 | C1 RAMESH | | 5,000.00 | 1,41,090.00 | Cr |
| 8 | Cash Receipt (001) | 00002 | 05/12/2023 | C3 RAMESH | 1,500.00 | | 1,39,590.00 | Cr |
| 9 | Cash Receipt (001) | 00002 | 05/12/2023 | C3 SURESH | 700.00 | | 1,38,890.00 | Cr |
| 10 | Contra Entry (017) | 00001 | 09/12/2023 | BANK A/C | | 5,000.00 | 1,43,890.00 | Cr |
| | | | | Total : | 89,060.00 | 2,32,950.00 | 1,43,890.00 | Cr |

(Bal = |running Cr - running Dr|; the side letter flips as soon as Cr passes Dr, row 2. Rows are ordered by VCH_DATE then BOOK_NAME; a voucher with two counter accounts (Cash Receipt 00002) gives two rows. Row 3 and 4 show the customer name because MAIN_BOOK is SALES; Sales Return and Order Cancel show the counter account from `LD_CODE`.)
With From = To = 02/12/2026 (the defaults) the opening is the whole history: one `Op Balance` row, Dr 0.00, Cr 1,43,890.00, Bal 1,43,890.00 Cr, and the total row is not added when there is a single row (seen on screen [`C7-cashbank-open-desk.png`](../../evidence/C7/C7-cashbank-open-desk.png): the single Op Balance row has no Total row under it; the total block is built at the end of `DGV_DETL_FILL`, RP_CASH_BANK.cs:3300-3340, and was not shown for one row on this build).



## 9. Second worked example: a bank account (desktop Next23, account 00075 BANK A/C, 01/04/2023 to 31/03/2024, no book)
Typed: Party Code `00075` + Enter (name `BANK A/C` appears, report refreshes at once). Screen [`C7-cash2-bank-desk.png`](../../evidence/C7/C7-cash2-bank-desk.png). The grid has four rows, no opening row (the account has no opening balance), running balance and CrDr:

| Sr | Book | VchNo | Date | Party Name (counter account) | Dr Amt | Cr Amt | Bal Amt | CrDr |
|---|---|---|---|---|---|---|---|---|
| 1 | Gold Tax In... (026) | 00002 | 01/12/2023 | C1 PUNE | 3,000.00 | | 3,000.00 | Dr |
| 2 | Bank Reciev... | 00001 | 07/12/2023 | C3 RAMESH | 2,000.00 | | 5,000.00 | Dr |
| 3 | Bank Payment | 00001 | 08/12/2023 | C3 SURESH | | 900.00 | 4,100.00 | Dr |
| 4 | Contra Entry | 00001 | 09/12/2023 | CASH ON HAND | 5,000.00 | | 9,100.00 | Dr |
| | | | Total : | | 10,000.00 | 900.00 | 9,100.00 | Dr |

Checks: Dr total 10,000 = 3,000 + 2,000 + 5,000, Cr 900, closing 9,100 Dr = `SELECT SUM(DR_AMT - CR_AMT) FROM AC_DATA WHERE AC_CODE='00075'` (the Account Summary of the Ledger Report shows the same 9,100.00 Dr in its first row, [`C7-ledger-open-desk.png`](../../evidence/C7/C7-ledger-open-desk.png)). The Party Name column holds the counter account of each voucher, not the account being listed, and the sale line is the bank part of the Gold Tax Invoice (cash and card parts of the same bill are other rows of other accounts).
The web page `/reports/cash-book` for the same account cannot be compared because it has no account box and lists both cash and bank lines of the year, dates as `2026-12-01T00:00:00.000Z` and amounts as bare numbers ([`C7-r2-cash-open-web.png`](../../evidence/C7/C7-r2-cash-open-web.png)).