# C6 Year Create - desktop reference spec (Lite DataCareNext, MS_YEAR.cs)

**Verifier notes (2 Dec 2026, checked against `unified/src/csharp/DataCareNext/` and `origin/main`; plan rows U245, U246, G207-G209 in `C6-VERIFY.md`):**

- Verified: Esc closes (`MS_YEAR.cs:951-957`), `BtnExit_Click` :922, Cancel recomputes the defaults (:993-1055), Delete is the user-delete leftover (:970), the two `Application.Exit()` calls (:1395, :1399), the screen ([`C6-year-open-desk.png`](../../evidence/C6/C6-year-open-desk.png): three boxes, bar Print Save Cancel Delete Exit).
- Correction (section 1): the web is not missing a Create button; it has "Create Year" for the desktop's Save, but no Save, Cancel or Exit in a bar (U245). The web adds a year list under the form.
- Not re-read: the table list of `DeleteOldYear_Data` and the new-company parameter copy (sections 4-5); both are Pro/new-company paths and not reached in Lite. The web keeps one database (recorded, G41, Q11).

Source: `unified/src/csharp/DataCareNext/MS_YEAR.cs`. Screenshots: `evidence/desktop/C6-year-open-desk.png` (desktop), `evidence/C6/C6-year-open-web.png` (web).

## 1. Screen (tab order)
| # | name | label | type | default / enabled |
|---|---|---|---|---|
| 0 | `tYearCode` | Create New Year | TextBox, upper-cased (KeyPress forces UCase, blocks `'`, :936-948) | financial year that contains today: month 4-12 gives `YYYY-YYYY+1`, month 1-3 gives `YYYY-1-YYYY` (:1019-1043); screen showed `2026-2027` |
| 1 | `tMonth` | (none) | TextBox, **visible only when `MsAlterYear='Y'`** (company ALTER_YEAR), else hidden and "04" (:884-893) | today's month `MM` (alter-year) or `04` |
| 2 | `mOpDate` | Opening Date | masked date dd/MM/yyyy | `01/04/<first year>` (alter-year `01/<MM>/<first year>`; UAE `01/01/YYYY`); screen `01/04/2026` |
| 3 | `mClDate` | Closing Date | masked date | `31/03/<second year>` (alter-year `01/<MM>/<year+1>`; UAE `31/12/YYYY`); screen `31/03/2027` |

Buttons: Save (`BtnSave`), Print (`BtnPrint`), Cancel (`BtnCancel`), Delete (`BtnDelete`), Exit (`BtnExit`). There is no button named Create: **Save creates the year**.

## 2. Keys / flow
- Esc closes the form (:951-957). Enter in `tYearCode` (non-blank) runs DISPLAY_DATA (reads the YEAR_MAST row of that CO_YEAR + YEAR_MONTH, fills the dates, EntryMode "E" if it exists else "A"), then Tab (:1079-1088).
- Enter in `mOpDate` / `mClDate` runs `DC_Main.SetDate` (completes partial dates, refuses wrong ones); on success Tab. In alter-year mode the month box follows the opening date's month (:1096-1114).
- Cancel (`BtnCancel_Click`, :993-1055) clears all boxes and recomputes the defaults above; CLEAR_DATA calls it; EntryMode = "A".

## 3. Messages (exact)
- `You Have No Rights.....` Save in edit mode without Edit right (:1149).
- `You Have No Print Rights.....` Print without Print right (:966). Print does nothing else.
- Delete: `Are You Sure To Delete This User now?` then `Delete Success.` It deletes the LOGIN_MAST and USER_SET rows whose user name equals the **year code text** (:970-990), a copy-paste leftover (recorded adaptation "Year Create Delete", not ported).
- `All Master And Parameter are Created...Now ReOpen Sofware...` (:1361) when the save belongs to a new company (NewCompCode set).
- `New Year are Created...Now ReOpen Sofware...` (:1369, :1388) normal new year.
- `Year Is Already Exist...Now ReOpen Sofware...` (:1394) when the year already existed (EntryMode "E").
- After the box the program runs `Application.Exit()` in add mode (:1396-1399): the desktop must be restarted (plan Q11: the web shows the message and a "Switch to <year>" button).

## 4. Save logic (`BtnSave_Click` :1140-1400)
1. Edit-right check. `flag` = true when no YEAR_MAST row exists for the year (alter-year key is `Mid(code,1,4)+month`).
2. Delete then insert the YEAR_MAST row in **both** databases (NextMain through `ExeQuteMc`, the year DB through `ExeQuteDc`): CO_CODE, CO_YEAR (alter-year `YYYY`+MM, else the typed code), OP_DATE, CL_DATE (text of the masked boxes), OLD_METHOD (`'N'` if alter-year else `'Y'`), YEAR_MONTH, MAIN_USER = logged user.
3. Add mode and `flag`: **creates a whole new SQL Server database** for the year (not rows): files `<app>\SqlData\Next<yy>.mdf/.ldf` (alter-year `Next<yy><MM>`; Pro company types P/B use `NxAc<yy>` / `NxAb<yy>`). Steps: `BACKUP DATABASE <current year DB> ... WITH COPY_ONLY` to `<previous>.BAK`, `BACKUP DATABASE NextMain`, `CREATE DATABASE`, `RESTORE FILELISTONLY`, `RESTORE ... WITH REPLACE` into the new files, `DBCC SHRINKDATABASE` twice. The new year starts as a full copy of the last year.
4. If `DC_Main.NewCompCode` is set (company just created in the Company form): `NewYearCode` = typed code, run `NewCompParmCreat` (section 5), message "All Master And Parameter...".
5. Otherwise set the session to the new year (`MCo_year`, `SqlData`, `DataConYear()`), run `DeleteOldYear_Data`, show "New Year are Created...".
6. `DeleteOldYear_Data` (:1403-1502), on the NEW database: deletes every row with `CO_YEAR <> new year` from AC_DATA, AD_ADJ/AD_DATA/AD_OS, APR_*, BAR_*, BILL_OS_DATA, BUL_DATA, CARD/CASH/CONTRA/CRNT/CUT_*, DELETE_DATA, DHRN_*, DM_DATA, DM_KR_DATA, E_DATA, EMP_DATA, FINE_DATA, INOUT_*, ITM_LOT_DETL, ITM_OPBL, KR_*, LBR_*, LDR_ADJ_DATA, LEDR_AC_DATA, LOCT_AMT, LOT_DETL, MAIN_STOCK, MFG_*, MLT_*, OP_DATA, OP_DETL, OP_LDR, PAY_*, PR_*, RATE_CUT_*, RATE_MAST, REP_*, ROJ_MEL_DATA, SL_*, SL_ORD_*, SL_PR_DETL, TAG_PRINT_DATA, TAG_STOCK_PRINT, TAG_SUM_DATA, TAX_DATA, UPI_DATA, USER_REQUEST, VP_ADJ_DATA, WEB_DATA; all rows of BANK_RECONCILE, ROJMEL_BAL, TEMP_AD_DATA, TEMP_ADD, TEMP_BOOK_DATA; USER_DATA / USER_REQUEST of other companies. Masters (AC_MAST, ITEM_MAST, BOOK_DATA, CO_SET ...) stay as in last year. **Balances are not carried here**: the operator runs Balance TrFr afterwards (spec C6-balance-trfr).

## 5. New company parameters (`NewCompParmCreat` :1504-1596)
For the company just created it deletes and re-inserts from the source company: `MsOldCoCode` (picked in the Company form "With Old Company Master") or `'01'`.
- With an old company: AC_GROUP; AC_MAST (asks `Import All Party from Ac Master Of <old> Compnay...?` Yes/No: Yes copies all parties with address/GST/PAN columns and DATA_TRFR 'N'; No copies only `AC_CODE < '00101'` of company 01, LC '00'); BAL_GR; BOOK_DATA (with MENU_NAME, BOOK_TBL_NAME, BOOK_TBL_DETL); BOOK_DETL; CO_SET; CO_SET_NEW; COL_MAST; CONV_MAST; EMP_MAST (all employees with TDS/PF columns); GROUP_MAST; ITEM_MAST; LOCT_MAST (company 01 LC 00, in both DBs); PRINT_MAST; PRODUCT_MAST (all); TABLE_MAST (all); TAX_MAST.
- Without: the same tables from company `01`, but AC_MAST only `CAST(AC_CODE AS INT) < 101`, EMP_MAST code `001`, PRODUCT_MAST codes DM, EM, FN, HM, OD, OG, OR, OS, OT, RD, SN, TABLE_MAST code `001`, LOCT_MAST LC 00. Then `MsOldCoCode = ""`.

## 6. Lite vs Pro
Lite cannot create a company other than 01 (spec C6-company), so branches 4 and 5 only run for Pro/Basic. Lite uses the normal `Next<yy>` path of step 3. UAE (`MCo_SName='UAE'`) uses calendar-year dates. Pro company types P/B use NxAc/NxAb database names.
