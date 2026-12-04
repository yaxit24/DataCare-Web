# C6 Company master - desktop reference spec (Lite DataCareNext, MS_COMPANY.cs)

**Verifier notes (2 Dec 2026, checked against `unified/src/csharp/DataCareNext/` and `origin/main`; plan rows U245, U246, G207-G209 in `C6-VERIFY.md`):**

- Verified: Lite refusal text `You Cant Creat New Company For DataCare Next Lite Version` (`MS_COMPANY.cs:6056`), `BtnExit_Click` :5991, `BtnDelete_Click` :6254, the three tabs and the Lite field set against [`C6-company-open-web.png`](../../evidence/C6/C6-company-open-web.png) and the desktop pictures.
- Added: the web has no Exit button here (U246); the bottom bar is New, Edit, Save, Cancel, Delete, Print.
- Not re-read: the full delete table list (section 5) and the Fan / UAE side effects (section 4); none is reachable in Lite except the CO_MAST save.

Source: `unified/src/csharp/DataCareNext/MS_COMPANY.cs`. Screenshots (desktop): `evidence/desktop/C6-company-open-desk.png` (new mode), [`C6-company-co01-desk.png`](../../evidence/C6/C6-company-co01-desk.png), [`C6-company-tax-desk.png`](../../evidence/C6/C6-company-tax-desk.png), [`C6-company-bank-desk.png`](../../evidence/C6/C6-company-bank-desk.png), [`C6-company-co01-tax-desk.png`](../../evidence/C6/C6-company-co01-tax-desk.png), [`C6-company-co01-bank-desk.png`](../../evidence/C6/C6-company-co01-bank-desk.png); web `evidence/C6/C6-company-open-web.png`.

## 1. Screen
Title "Company Master". Left: "SEARCH RECORD" box (`Text1`, filters `CO_NAME LIKE '<text>%'`) and grid `DGV` (Code 80 / Name 320, from CO_MAST ordered by CO_CODE). Right: tab control `TabMenu` with **Company Detail** (`Pnl1`), **Tax Detail** (`Pnl2`), **Bank Detail** (`Pnl3`). Buttons: Save 0, Print 1, Cancel 2, Delete 3, Exit 4 (tab indexes).

Company Detail (name, label, max length, tab index): `tCoCode` Co Code 2 (0); `cboWithOldCoMast` With Old Company Master (146; **visible in add mode only**, hidden once a company is loaded, :5976); `tCoName` Co Name 50 (1); `tAddress1/2/3` Address1-3 50 (2-4); `tCountry` Country 25 (5); `tStateCode` State code 2 + `TState` State name 25 (6); `tCity` City 25 (7); `tPinCode` Pin Code 10 (8); `tPhone` Phone No 15 (9); `tPhone2` Phone No2 15 (10); `tMobile` Mobile No 15 (11); `tMobile2` Mobile No2 15 (12); `tEmail` Email 50 (13); `cboWorkType` Work Type (14); `cboMetalType` Metal Type (15); `cboRptHader` Report Hader (16); `tCoType` Co Type 1 (**disabled**, grey); `tMailApi` (hidden unless `MsEmailOpen`).
Tax Detail: `tGstNo` Gst No 30 (17); `tCstNo` Cst No 30 (18); `tPanNo` Pan No 30 (19); `tDhiranNo` Dhiran No 30 (20); `tJudrection` Jurisdiction 30 (21).
Bank Detail: `tBankName` Bank Name 50 (22); `tBankArea` Branch Name 40 (23); `tBankAcNo` Bank AcNo 30 (24); `tRtgsNo` Rtgs No 30 (25); panel `Panel1` with `tHttpPath` Http Path 150, `tUrlPath` Ftp Path 150 and a Set button (`btnUrlSet`; message `Url Path is Set`, :7479-7489).

Combo lists (`Items.Add`, :5713-5723): Report Hader = Company, Location, Both (stored first letter C/L/B, default Company); Work Type = Retail, WhSales (R/W, default Retail); Metal Type = Gold, Silver, Other (G/S/O, default Gold); With Old Company Master = blank plus every CO_CODE (default blank).
Opening (new mode): Co Code shows the next free code (screen `02`), focus on Co Name, grid lists the existing companies.
Labels change for UAE (State becomes Emirates, Pin Code P/O - Box, TRN No, I BAN No): not Lite.

## 2. Keys
- Enter moves field to field (Co Code non-blank to the old-master combo; Co Name non-blank to the combo, then Address1 and on). Up/Down focus the grid; Enter or double-click on a grid row loads that company (`DISPLAY_DATA` :5882-5990), Co Code becomes read-only, EntryMode "E". Esc closes.
- State code Enter: looks up STATE_MAST; an unknown code opens the help list (columns State, Code, Short, ordered by name, widths 300/100/100) and fills code and name (:7209-7245).
- F1 in Co Name opens the e-invoice panel `GroupBox1` (Pro; UAE `pnlUae`). Ctrl+O enables Co Type and disables Save until Enter there. Ctrl+R shows the "Reset Compnay" check (`chkResetData`) only where `MsMasterResetAllData='Y'`. Double-click on the title shows `lblCoReset` (reset company, :6984-7184, message `Data Is Reset ok....`).
- Double-click on the bottom panel shows the **Lock Date** box (`mLockDate`): Enter runs `UPDATE CO_SET SET LOCK_DATE` for the open company, then `Lock Date Is Set...` (:7253-7277).
- Double-click on Gst No opens `PanelAbc` (data-type names A/B/C in CONV_MAST of company 01; Set asks `Record will Update permantley ?`, then `Data Type Is Updated....`).

## 3. Messages (exact)
`You Have No Rights.....`; `You Cant Creat New Company For DataCare Next Lite Version` (Lite and code other than 01, :6054-6057); `You Cant Creat More Then 2 New Company For DataCare Next Basic Version...` (type B, add mode, 2 or more CO_MAST rows); `Enter Company Detail` (code or name blank); `Please Insert Co Code ...`; `Please Insert Co Name ...`; `This Company Code already Exist in  '<CO_NAME>'  Company Name...Please Change Company Code...` (:6030); `This Company Name already Exist in  '<CO_CODE>'  Company Code...Please Change Company Name...` (:6764); `Data Are Saved.`; Delete: `You cant Delete Defoult company...` (code 01), `Please Select Company Code For Delete.`, `All Record From This Company Will Delete Permanently ?` (Yes/No), `Delete Success.`; `You Have No Print Rights.....`.

## 4. Save (`BtnSave_Click` :6042-6225)
Checks in order: edit right (edit mode); Lite and code other than 01; Basic limit; blank code or name. Then delete and insert the **CO_MAST** row in NextMain and in the year DB: CO_CODE, CO_NAME, LC_CODE (CurLcCode), CO_SNAME, CO_ADD1-3, CO_COUNTRY, CO_STATE (first 25), CO_STATE_CODE, CO_CITY, CO_PIN, CO_PHONE, CO_PHONE2, CO_MOBILE, CO_MOBILE2, CO_MAIL, MAIL_API, WORK_TYPE, METAL_TYPE, REP_ADD_TYPE (first letters), CO_GST_NO, CO_CSTNO, CO_PAN_NO, DHIRAN_NO, CO_JUD, BANK_NAME, BANK_AREA, BANK_AC_NO, BANK_RTGS_NO, MAIN_USER, CO_TYPE, HTTP_NAME, URL_NAME, URL_ID, URL_PWD, RTGS_TYPE ('Y' only when the reset check is ticked, else 'N').
Side effects: UAE sets CO_SET_NEW SALES_WITH_HMTAX / PURC_WITH_HMTAX 'Y'; a Fan account on another company writes FAN_AC_MAST; Co Type A/B sets BOOK_DATA TRFR_BOOK='Y'; `UPDATE LOCT_MAST SET TRY_DATE = today+10 days` for company 01 LC 00; then `Data Are Saved.`
Add mode: sets NewCompCode / NewMstCreat, switches the session to the new company and **opens Year Create** (spec C6-year-create) to create its first year and copy the masters (NewCompParmCreat). Edit mode: reloads the CO_MAST list and clears the form.

## 5. Delete (:6254-6415)
Refuses company 01; on Yes deletes the company's rows from about 100 tables (AC_*, AD_*, APR_*, BAL_GR, BOOK_*, CO_SET, CONV_MAST, ... CO_MAST) then `Delete Success.`

## 6. Lite vs Pro
Lite: only company 01 can exist (any other code is refused on Save), Co Type disabled, the e-invoice F1 panel and UAE labels are Pro/UAE, Fan company fields only with `FanMenuOpen='Y'`. All Lite fields appear in the screenshots above.
