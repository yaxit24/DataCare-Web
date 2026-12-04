# C6 Data Refresh — desktop reference spec (Lite desktop NextDm Jul 2025; authority `unified/src/csharp/DataCareNext/MS_UPDATE.cs`)

**Verifier notes (2 Dec 2026, checked against `unified/src/csharp/DataCareNext/` and `origin/main`; plan rows U245, U246, G207-G209 in `C6-VERIFY.md`):**

- Verified: completion and label texts (`MS_UPDATE.cs:2343, 2397, 2680, 2848, 8821, 9035`), the Print-right check in Account and Stock (:2338-2342; Stock :2676), the Lite button set ([`C6-refresh-open-desk.png`](../../evidence/C6/C6-refresh-open-desk.png)), `Visible = false` rules for the repair buttons are as listed.
- Not re-read: the line ranges of Field Update (~3,200 statements) and Old Field (~1,768); counts come from the tester and agree with the plan (G48: 1,768 Old Field statements).
- The Print-right difference (desktop checks it in two buttons, the web in six actions) is confirmed from the source and not filed (low, no desktop run).

Screenshots: [`C6-refresh-open-desk.png`](../../evidence/C6/C6-refresh-open-desk.png) (web: [`C6-refresh-open-web.png`](../../evidence/C6/C6-refresh-open-web.png)). The web design is already documented in `docs/handbook/web/data-refresh.md` and `orchestration/lite-finish/DATA-REFRESH-RECIPES.md`; this file is the desktop side only.

## 1. Screen (form `MS_UPDATE`, title "Data Refresh", tab "Data Refresh 132")
Controls (visible on Lite): `btnAprUpdate` "Approval Adj" (top, alone); `btnAc` "Account" and `btnStock` "Stock" (one row below); a grey separator bar; then stacked `btnFildUpdate` "Field Update", `btnImgData` "Image Data", `btnFildUpdate2` "Old Field". Bottom bar: Print, Save, Cancel, Delete, Exit (Print/Delete do nothing: `BtnPrint_Click :2309`, `BtnDelete_Click :2330`). `ProgressBar1` is hidden until a run (Maximum 119 for Account `:2346`, 72 for Stock). The header label `lblBook` is renamed during a run: "Account Refersh" (`:2343`), "Stock Refersh" (`:2680`), "Apporval Refersh" (`:8811`).
Not on the Lite screen: `btnMfg` (only when `MsMfgType = 'M'`, `:2121-2124`) and the small repair routines `BtnCrmData :9057`, `btnProblemQry :9244`, `btnTagDiffSet :32333`, `btnTagStkDelete :32423`, `BtnCounter :32465`, `btnBarIdtl :32496`, `BtnSlWtDiff :32537`, `btnOthSet :32561`, `BtnMfg :32597`, `BtnOpbal :32662`, `btnSchmData :32705`, `btnBarDtlReset :33011`, `btnStkTypeSet :33043`.
`mFromDt` / `mToDt` are filled with the system date at load (`:2119-2120` region) and are used by Stock only when `MsCurDayPosting = 'Y'` (`:2854`).
Tab order: Approval Adj, Account, Stock, Field Update, Image Data, Old Field. Only the `&` mnemonics as shortcuts.

## 2. Rights and messages (exact text)
- The Print right of the menu (`USER_SET.FRM_PRINT`, loaded in `MS_UPDATE_Load :2029-2040`) is checked ONLY by Account (`:2339`) and Stock (`:2676`): MsgBox "You Have No Print Rights....." (no title). Approval Adj, Field Update, Image Data and Old Field check no right.
- No "Are you sure" prompt on Account, Stock or Approval Adj: the click starts the run. No transaction (every statement auto-commits, a failure leaves a half-rebuilt year). No undo.
- Completion boxes: "Account Refersh Process Complete." (`:2397`), "Stock Refresh Process Complete." (`:2848`), "Approval Refersh Process Complete." (`:8821`), "Image Data Carete Process Complete." (`:9035`), Field Update "Field Is Update ok....Please Re open Software" (`:8773`), Old Field "Old Field Is Update ok....Please Re open Software" (`:16362`, the program then ends).

## 3. Account (`btnAc_Click :2334`, `AcRefresh :2401`)
1. `BOOK_DATA` / `BOOK_DETL`: DATA_TYPE = 'A' where blank; `CASH_DATA.CLR_DATE = VCH_DATE` where NULL.
2. `DELETE FROM BANK_RECONCILE`, then re-insert (LEDR_KEY, CLR_DATE) from AC_DATA joined to AC_MAST with `AC_GR IN ('02','22','23')` (cash/bank groups) so the clearing dates survive the rebuild.
3. `AcRefresh`: delete the working year's `AC_DATA` (every book except '888', the opening posting), `ROJ_MEL_DATA`, `TAX_DATA`, `DHRN_DATA`, and `SL_ORD_ADJ` rows dated before the year start; run `Ac_Tax.Ord_in_Ord`; recompute `DHRN_ISU_DATA.DHRN_REC_AMT/UNCHAK_DHRN_REC` and `BUL_DATA.ADJ_WT/OLD_SRNO` (from RATE_CUT_ISU / RATE_CUT_REC); then rebuild in this order, one progress step per builder (`:2426-2666`): Dhiran/Loan/Scheme outstanding data, Mfg Rec/Isu, `AcOp_Ledr` (opening), then per family Ledr + Rojmel (+ GST): Order, Sales, Purchase, Cash, Bank, Wh Sales (+`Bul_Sales_GST`), Contra, Kr Isu, Kr Rec, Order Adj, Tag Wt Diff, Scheme, Scheme Adj, Dhiran Isu/Rec/IntRec, Labour (+`LbrWork_GST`), Sale Return, Loan Rec/IntRec/Isu, Old Sale, Other Purchase, Bill to Bill, Rep Cust/Kr, Purchase Return, Emp Jv, Card Adj, VP, VP Adj, EInvoice, Jdt Rec, Other Commission, Tag Split, Location Amt, Stock In/Out, Fine Cut, Wh Sales Return, Item Sale, Item Purchase, B2B, Hedging Fix, Dg Gold Booking, Mfg Lot Isu/Rec, Fan Purchase/Sale. Each builder re-posts from the voucher tables exactly as the voucher Save does (Ac_Ledr.cs, Ac_Rojmel.cs, Ac_Tax.cs).
4. For every `BOOK_DATA` book with `CUR_USE='Y'` and `BOOK_TBL_NAME <> ''`: `Ac_Tax.Vch_Remark(book,"",n)`, n = 1 for LDR_ADJ_DATA, 2 for ITM_LOT_DETL, 3 for CASH_DATA/CONTRA_DATA/BUL_DATA/AD_DATA, else 0 (rebuilds the voucher remark).
5. Restore the saved clearing dates: for each BANK_RECONCILE row `UPDATE AC_DATA SET CLR_DATE = <saved or NULL> WHERE LEDR_KEY = ...`.
6. Not Lite: serials `VK106NEVK` / `VK128NEVK` in year 2024-2025 also keep book '000' (`AcRefresh` first branch).

## 4. Stock (`btnStock_Click :2671`, `StockRefresh :2852`)
A. Source corrections before the rebuild (`:2685-2815`, about 56): BAR_DETL ITM_FINE = ITM_NWT x (ITM_TOUCH + ITM_WEST_PRC) / 100 where fine <= 0 (mirrored to SL_DETL_RTN); TAG_SRNO from the right 5 characters of TAG_NO (4 when `MsVbImport='Y'`; skipped when `MsRendomTag='Y'`); blank TAG_NO -> 'N'; KR_NET_WT = ITM_NWT where 0; KR_FINE copied into RATE_CUT_ISU and SL_DETL; DATA_TYPE copied from the sale / rate-cut / cancel / labour / order / karigar book into BAR_DETL (only `MsSoftType` A or E, not Lite); blank EMP_ISU / APR_ISU / TAG_NO normalised in BAR_DETL, LBR_ISU_DETL, KR_DETL, APR_DETL, BAR_CAN_DETL; VCH_SRNO/PR_CODE/IT_TYPE/TAG_TYPE copied from ITEM_MAST; employee-issue approval rows reset; SL_DETL TAG_NWT = ITM_NWT where 0.
B. `StockRefresh`: if `MsCurDayPosting='Y'` delete MAIN_STOCK only between the date boxes (from-date never earlier than year start - 1 day); otherwise delete all MAIN_STOCK of the company+location. Always delete the year's `LOT_DETL` and `DM_DATA`, `DM_KR_DATA`. ProgressBar maximum 72.
C. Rebuild order (74 builders, `:2852-3045`): lot builders `PrKr_Lot, Itm_Mfg_Lot, TagGen_Lot, StkAdj_Lot`; 22 diamond detail builders `Dm_Itm_Opbl_Detl ... Dm_Apr_Trfr_Detl`; then stock builders `Itm_Opbl_Stk, Tag_Opbl_Stk, Tag_Can_Stk, Apr_Isu_Stk, Apr_Rtn_Stk, Order_Stk, Sale_Stk, Purc_Stk, Wh_Sale_Stk, Kr_Isu_Stk, Kr_Rec_Stk, Tag_Wt_Diff_Stk, Labour_Stk, SaleReturn_Stk, OldSale_Stock, Loan_Rec/Int/Isu_Stk, Purc_Rtn_Stk, Consi_Rec/Isu_Stk, OutWord_Stk, InWord_Stk, EInvoice_Stk, Jdt_Stk, Dhrn_Isu/Int/Rec_Stk, Tag_Split_Stk, Mlting_Stk, Tag_Counter_trfr_Stk, Fine_CUT_Stk, Mfg_*_Stk, Bill_to_Bill_Stk, Tour_Isu/Rtn_Stk, Item_Lot_Stk, Ord_Adj_Stk, Wh_Sale_Rtn_Stk, Item_Sl_Stk, Item_Pr_Stk, Fan_OutWord/InWord_Stk` (Ac_Stock.cs). Each inserts MAIN_STOCK rows (ITM_SIGN '+'/'-', BOOK_NAME, KR_NWT/KR_FINE, VCH_DATE, ENTRY_TIME = voucher time) from its source table.
D. Finish: MAIN_STOCK.DATA_TYPE from BAR_DETL (A/E only); NULL ITM_SIZE and DESIGN_NO -> ''; `TBL_CODE='001'` where blank (`:3046`); serial `VS021NPVS` has an extra fine fix (not Lite). Then the completion box.

## 5. Approval Adj (`btnAprUpdate_Click :8809`)
`APR_DETL.ISU_REC='N'` for BOOK_NAME 'APR ISU'; set 'Y' for each issue row that a later return / sale / wh-sale / rate-cut row points at (EXISTS on ISU_YRCD, ISU_DBCD, ISU_NO, ISU_SRNO); `BAR_DETL.APR_ISU='N'` for all tags, then 'Y' for tags still out on an 'APR ISU' row.

## 6. Field Update (`btnFildUpdate_Click :3958`, statements `:5531-8777`)
About 3,200 statements, no prompt: `COL_MAST` report-column INSERTs (`:5531-7710`), 116 `ALTER TABLE` ADD/ALTER COLUMN (`:5558-8604`), BOOK_DATA / BOOK_DETL / BOOK_IDTL default books and flags (`:5601-8541`), MENU_DATA entries (`:5605-8685`), `TableCreate` (`:3051-3957`, 28 CREATE TABLEs: REP_DETL, CONTRA_DATA, TOUCH_MAST, FINE_DATA, ROJ_MEL_DATA, AD_*, SL_ORD_ADJ, DHRN_*, SL_DETL_RTN, BILL_OS_DATA, PAY_*, REPORT_DATA ...), 11 later CREATE TABLEs (FAN_*, MFG_ASMBL_DETL, COMM_DATA, DG_GOLD_*, AC_IMAGE, CRNT_DATA, DM_SIZE), `OpenTable_ColMast`, box "Field Is Update ok....Please Re open Software". Upgrades the desktop database structure; the web only needs the two data steps already in the handbook.

## 7. Image Data (`BtnImgData_Click :8825-9056`)
Creates, if missing, a separate SQL Server database for tag images (`CREATE DATABASE` with files next to the data database) and `TAG_IMAGE_DATA` (CO_CODE, LC_CODE, TAG_NO, VCH_SRNO, IMAGE_TYPE default 'T', MOB_IMAGE nvarchar(max), IMG_IMPORT, CONV_IMAGE), fills the flag columns with 'N'. Box "Image Data Carete Process Complete.".

## 8. Old Field (`btnFildUpdate2_Click :9412-32332`)
Runs `TableCreate()` (`:9428`) then about 1,768 ALTER / UPDATE / INSERT statements (one-time upgrade of data written by builds from 2013-2020). Ends with the "Old Field Is Update ok" box and exits the program (`:16362`). Index: `:9412-16362` main script, `:16362-32332` remaining blocks.

## 9. Edition branches
The six buttons above are the Lite screen. `MsSoftType` A/E branches (DATA_TYPE copies) are not Lite; `MsMfgType='M'` shows Mfg; serials VK106NEVK, VK128NEVK, VK178NEVK, VS021NPVS carry customer-specific fixes (not Lite).
