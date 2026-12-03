# C6 Data Import (Other > Data Import, form UT_IMPORT "Old Softwar Import") - desktop reference spec

**Verifier notes (2 Dec 2026, checked against `unified/src/csharp/DataCareNext/` and `origin/main`; plan rows U245, U246, G207-G209 in `C6-VERIFY.md`):**

- Verified: `BtnLite_Click` :8413-8445 (Yes/No text, `.mdb` filter, the five calls in the stated order, `UPDATE HDD_MAST SET REF_NO = 'S'`, the OP_DATE and TRY_DATE updates, then the completion box and `Application.Exit()` after the `if`, so No ends with the box too); the menu is hidden at `MDI_FORM.cs:11870-11875` and shown again by Ctrl+O only inside the branch that also needs the Estimate Reset entry (`:12598-12603`).
- Correction: `Lite_BarData` starts at :8447 and `Lite_AcMast` at :8694 (the spec cites :8449 and :8630). Section 3 step 5 content is unchanged.
- Limit: no desktop picture exists (`evidence/desktop/C6-import-open-desk.png` is a 1-pixel strip), so this spec is source only and no finding rests on it. Plan decision D7 (Lite Soft only) holds.

Source only (no screenshot possible: the menu is hidden on the desktop, see 1). Source: `unified/src/csharp/DataCareNext/UT_IMPORT.cs`, `MDI_FORM.cs`.
Lite scope: only the **Lite Soft** button (`BtnLite`, text "&Lite Soft", `:2328`, handler `:8413-8445`). The form holds about 45 more importer buttons
for other products (Wh Soft, Retail Soft, Retail Dhrn/Schm/Loan, Plus Soft, Wh Apr, Wh Sql, Chudi Sql, ...); decision D7 keeps them out.

## 1. How the screen is reached
- MENU_DATA (NextMain) has Other / SM_CODE 15 "Data Import", SM_VIEW 'Y', SM_TYPE 'L' (inserted by `MS_USER.cs:3955`).
- The sidebar item (`SL15`, Hint "Data Import") is **hidden every time the Other tab is built**: `MDI_FORM.cs:11872-11875` sets `Visible = false`.
- It is shown again only by pressing **Ctrl+O** in the main window (`MDI_FORM.cs:12599-12602`, key code 79 + Control). Same trick hides/shows
  Estimate Reset (`:11876`), Data Export (`:11880`), Vch ReNumber.
- Click opens `UT_IMPORT` as an MDI child titled "Data Import <n>" (`MDI_FORM.cs:8606-8615`). Title label `lblBook` = "Old Software Import" (`:1991`), window text "Old Softwar Import" (`:3187`).
- Load (`UT_IMPORT_Load :3211`): reads USER_SET rights (Edit/Delete/Print) of the user for sub-menu "Data Import"; scales controls; themes. The same form serves
  "Estimate Reset" (CurProcess = "Estimate Reset": shows `mClDate` "Estimate Reset As On" + `btnReSet` and hides every importer button, `:3330-3372`).

## 2. Screen controls
Bottom bar: Print, Save, Cancel, Delete, Exit (`BtnExit :3393` closes). Esc closes the form (`UT_IMPORT_KeyDown :3422`). Every key typed is upper-cased and the apostrophe is swallowed (`:3405-3420`).
Body: a panel of importer buttons (Lite Soft among them), `ProgressBar1` (hidden until an import starts), `OpenFileDialog DlgOpn`, `FolderBrowserDialog dlgOpen`.
There are no text boxes: the source database is chosen only by the file dialog.

## 3. Lite Soft flow (`BtnLite_Click :8413`)
1. `lblBook.Text = "Lite Software Import"`; progress bar shown.
2. MsgBox Yes/No: **"Are You Sure To Import Old Software Data In Next Software ?"** (title DC_Main.MsgTitle). No -> falls to the final message box below without importing? (code: the "Process Are Complete...." box and `Application.Exit()` at `:8443-8444` run after the `if`, so even **No ends with the completion box and the program exits**).
3. File dialog, title "Open File", filter `MDB (*.mdb)|*.mdb`; Cancel returns silently (`:8421-8426`).
4. `TrfrConn()` opens `Provider=Microsoft.Jet.OLEDB.4.0;Data Source=<file>` (`:3197-3199`); `ImpSoftType = "Lite"`.
5. Five steps, no transaction, progress bar per step:
   - `Lite_AcMast` (`:8630`): DELETE AC_MAST where AC_CODE >= '00101' (system heads below 00101 stay); reads old AC_MAST (AC_CODE > '00100') joined to AREA_MAST; per row cleans AC_ADD1/2/3 (any apostrophe blanks the field) and BR_DATE/AN_DATE; INSERT INTO AC_MAST (name, short, groups, address, GST, PAN, dates, area name ...); after the last row rewrites `AC_MAST_SRNO` (NextMain) with the last account (next code counter). Then `UPDATE CO_SET SET VB_IMPORT='Y'` and `DC_Main.MsVbImport='Y'` (`DC_Main.cs:2120`, `MS_ACCT.cs:6243` behave differently when set).
   - `Wh_Item` (`:4241`): DELETE+reload PRODUCT_MAST (PR_CODE, PR_NAME), GROUP_MAST (Lite branch `ImpSoftType=="Lite"` `:4262`: 18 columns incl. GR_TOUCH, MELTING_PRC, SALE_AC, PURC_AC, HSN_CODE, TAX_PRC, AVG_*), TABLE_MAST (TABLE_CODE, TABLE_NAME), ITEM_MAST (Lite branch `:4297`: IT_CODE, IT_NAME, IT_TYPE, TAG_TYPE, PR_CODE, GR_CODE, UNIT_NAME, RATE_TYPE, HSN_CODE, ITEM_RATE, LBR_PRC, CON_PRC, DISC_PRC, IT_TOUCH, IT_WEST, OTHER_RATE, MIN_STK, AVG_*, STK_DISPLAY, SAFE_NAME; table name via TABLE_MAST join).
   - `WH_AcOpbl` (`:4330`): DELETE OP_DATA; from the old AC_DATA sum per account up to the year closing date `DC_Main.MCl_dt`: Amount = SUM(CR_AMT-DR_AMT), gold fine = SUM(sign * FINE_WT where IT_TYPE 'G'), silver likewise 'S'; only accounts whose three figures sum to non-zero. INSERT OP_DATA (CO_YEAR = session year, CO_BOOK '000', VCH_NO '00000', OP_AMT/OP_SIGN, FINE_BAL/FINE_SIGN, SL_FINE_BAL/SL_FINE_SIGN, DATA_TYPE, MAIN_USER, ADD_USER, ADD_DATE).
   - `Lite_BarData` (`:8449`): DELETE BAR_DATA, BAR_DETL, BAR_IDTL of the company; old MAIN_TAG_DATA (year, TAG_NO and IT_CODE non blank) grouped by item; per item numbered header VCH_NO 00001.. in BAR_DATA (book '000'), one BAR_DETL row per tag still in stock (old BAR_DETL values, KR_* columns, NET_COST, MRP, etc.) and its BAR_IDTL stone/other rows. Progress per item.
   - `WH_ItOpbl` (`:3887`): DELETE ITM_OPBL; old MAIN_STOCK (year, VCH_DATE <= MCl_dt, loose stock only: TAG_NO blank) grouped by item: closing pcs, net wt, gross wt (sign + / -); ItAmt = pcs * ITEM_RATE; fine = net wt * AVG_TOUCH / 100 (3 decimals); rows with pcs+wt+gross = 0 skipped; INSERT ITM_OPBL (book '000', SR_NO, ITM_PCS, ITM_GWT, ITM_NWT, ITM_TOUCH, ITM_FINE, ITM_RATE, ITM_AMT, NET_AMT ...).
6. Then: `UPDATE HDD_MAST SET REF_NO='S'` (licence edition flag; this turns a Lite install into the Standard flag), `UPDATE YEAR_MAST SET OP_DATE = today` in NextMain and in the company database, `UPDATE LOCT_MAST SET TRY_DATE = today+10 WHERE CO_CODE='01' AND LC_CODE='00'` (`:8438-8441`).
7. MsgBox (information icon): **"Process Are Complete...."**, then `Application.Exit()`: the desktop closes.

## 4. Behaviour not checked by the desktop
No check that the company is empty (existing masters/openings are deleted and replaced), no preview, no transaction (a failure half way leaves a mix), no row-level error report.
It writes no MAIN_STOCK and no ledger legs; those come from the next Data Refresh (stock/account).

## 5. Edition
Lite Soft button is the only Lite path; all other buttons are other products (Pro/Wh/Plus/Retail). `Wh_Item`, `WH_AcOpbl`, `WH_ItOpbl` are shared with the Wh Soft importer (`:3457-3490`), Lite branches are the `ImpSoftType == "Lite"` conditions.
