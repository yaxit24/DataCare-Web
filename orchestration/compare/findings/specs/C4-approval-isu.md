# C4 spec: Approval Isu (desktop TR_APR_ISU, book "APR ISU")

## Verifier notes (2 Dec 2026, checked against the Jun 2026 source)

Changed in place:
- Section 1, row 1 (Vch No) and section 2 step 1: Enter on Vch No is `DISPLAY_DATA()` (`TR_APR_ISU.cs:7188-7210`): a typed number that exists in APR_DATA is loaded (edit mode); F1 opens the list, Up goes to the last voucher, Down to the first (`BtnLast_Click`, `BtnFirst_Click`). The spec said Enter does not load a typed number.
- Section 3, LbrAmt: the rule is P = Pcs x rate; N = Net x rate when `MsLbrWithGht = 'N'`, else (Net + GhtWt) x rate; K = (Net + GhtWt) x rate / 1000; every other letter (G and any other) = GrWt x rate (`:4228-4270`). There is no `W` type (the spec listed one).
- Section 3, NetWt: Net is recomputed as Gr - Ls whenever the Gross cell changed since it was last worked out (`:3955-3992`, cache column 66) and whenever both Ls and Gr are non-zero; it is not "only when no Net was typed".
- Section 1.1 LType: the default is the company setting `DC_Main.MsLbrType` (`:3413`, also copied from the tag / issue line `LBR_TYPE` when one is picked, `:4665`, `:5884`), not a fixed `G`. On the tested company the setting is `G`.
- Section 2 step 11: Enter in Vch Desc moves to Save (`tVchDesc_KeyDown :7504-7512`).
- Section 2 step 2: the party help query has variants by `MsAllBranchAcShow` and location (`:7372-7385`); the one described is the all-branch / location 00 variant.
Checked and unchanged: the save refusal list and its order (`:6020-6064`), delete refusals (`:6619-6686`), BtnSave tail `CLEAR_DATA(); BtnPrint_Click` (`:6430-6445`; when the form was opened from another form with `FormVchNo` set it closes instead), Duplicate Tag No (`:4823`, `:5005`), CommPassTotal Fine and ItAmt rules, Net Amt 1 decimal (`:3942`). The screen/key-flow part is Lite behaviour; `MsSoftType` branches at `:2437`, `:7516`, `:8100` are other editions.


Source: `unified/src/csharp/DataCareNext/TR_APR_ISU.cs` (one form class for APR ISU, APR RTN, CON ISU, CON REC, KARIGAR ORDER; this spec is the Lite "APR ISU" book only). Seen on the desktop NextDm Lite, 2 Dec 2026, company 01, year 2023-24. Screens: `evidence/C4/C4-ai-*-desk.png`. Web today: `/txn/tour` (`web/apps/web/app/(app)/txn/tour/page.tsx` -> `ApprovalVoucherForm kind="issue"`, API `POST /api/tour/issue`, `modules/tour/approvalVoucher.ts`, `approvalRows.ts`). Differences are filed as C4-02 .. C4-05 in `findings/C4.md`.

## 1. Screen

Title (label `lblBook`): `Approval Issue` (`lblBook.Text = "Approval Issu"` in the designer, :1884; the book name from BOOK_DETL replaces it at run time, the title bar of the tab reads `Approval Isu <n>`).

Controls in Enter order (names are the UI Automation ids):

| # | Control | Label | Type | Default | Enabled / notes |
|---|---|---|---|---|---|
| 1 | `tVchNo` | Vch No | text 5 digits | next number of the book, `00001` (MAX(VCH_NO)+1 in APR_DATA, :9235 pattern) | Enter loads the typed voucher number when it exists (`DISPLAY_DATA`), otherwise goes on to the date. `F1` button / F1 key opens the voucher list (VchNo, VchDate, PartyName, VchDesc, User) and loads the chosen voucher (edit mode); Up = last voucher, Down = first (verifier fix, `:7188-7210`). |
| 2 | `mVchDate` | Vch Date | masked dd/MM/yyyy | system date (here 02/12/2026) | beside it `mTime` (HH:mm:ss, current time, read-only) and the day name (read-only). Enter goes to Party Code. |
| 3 | `tAcCode` + `tAcName` | Party Code | text + read-only name | blank | Enter on a blank or unknown code opens the party help; on a known code fills the name and moves to the grid TagNo (`tAcCode_KeyDown` :7355). |
| 4 | grid `MSG` | see 1.1 | MSFlexGrid with a `TEXT_ENTRY` editor | 1 empty row | |
| 5 | component grid `MSG_IDTL` | see 1.2 | MSFlexGrid with `TEXT_IDTL` | 1 empty row | reached after Gr Wt (see 2) |
| 6 | `tEmpCode` + name | Employee | text | blank (mandatory only when `MsEmpCodeMendetry = 'Y'`) | Esc from an empty grid row moves here; Enter opens the employee help (list of employees, e.g. `C5 EMPS ONE`, code `002`) |
| 7 | `tVchDesc` | Vch Desc | multi-line text | blank | |
| 8 | buttons | `<` `>` (previous / next voucher), Whatsapp check box, Print, Save, Cancel, Delete, Exit | | | Alt+P, Alt+S, Alt+C, Alt+D, Alt+X |
| 9 | right of grid | picture box (tag image), `lblItem` shows `<item name> : It Name` for the current row | | | |

Totals row under the grid (`MSG_TOT`): Pcs, GrWt, LsWt, NetWt, Fine, ... NetAmt; note that the empty row below a filled one counts its default Pcs 1 (the total showed Pcs 2 with one tag, [`C4-ai-before-save-desk.png`](../../evidence/C4/C4-ai-before-save-desk.png)).

### 1.1 Main grid columns (`MSG_CLEAR` :3053-3358; index = grid column)
0 Sr; 5 TagNo; 6 ItCode; 7 Counter; 8 Design; 9 Size; 10 HmId; 13 BagWt (hidden in Lite screen); 14 Pcs; 15 GrWt; 16 LsWt; 17 NetWt; 18 Ght% (hidden); 19 GhtWt (hidden); 20 Touch; 21 West%; 22 Fine; 23 ItRate; 24 ItAmt; 25 Lbr% (hidden); 26 LType (default `MsLbrType`, `G` on the tested company); 27 LbrRate; 28 LbrAmt; 29 OthAmt; 30 Mrp; 31 LDisc%; 32 LDiscAmt; 33 NetAmt; 34 KrCode; 55 Image. Hidden helper columns hold: 36 IsuNo, 37 Year, 38 Book, 39 SrNo (return only), 41 VCH_SRNO of the tag, 44 KrNwt, 47 KrTouch, 48 KrWst%, 49 KrFine, 57 OLD_SRNO, 58 RATE_TYPE, 59 IT_TYPE, 61 PR_CODE, 62 item name, 75 EmpSale, 76 DesignImgId, 77 ConIsuRec. Screen order left to right on the 1366 px desktop: Sr, TagNo, ItCode, Counter, Design, Size, HmId, Pcs, GrWt, LsWt, NetWt, Touch, West%, Fine, ItRate, ItAmt, LType, LbrRate, LbrAmt, then (scroll) OthAmt, Mrp, LDisc%, LDiscAmt, NetAmt, KrCode, Image.

### 1.2 Component grid `MSG_IDTL` (`MSG_IDTL_CLEAR` :2415)
Sr, ItCode, ItName, Pcs, Weight, KrWt, Con%, P/W, Rate, ItAmt, NetAmt (screen [`C4-ai-before-save-desk.png`](../../evidence/C4/C4-ai-before-save-desk.png)). Stored in APR_IDTL (section 4).

## 2. Enter / key flow (observed with `lanes/C4/dwalk.py`, confirmed in source)

1. tVchNo Enter -> mVchDate. Type `01/12/2023`, Enter -> `tAcCode`.
2. `tAcCode` Enter with a blank code: help `DataCare Help`, columns AcName, AcCode, Group, Area, Address, City, Mobile (all accounts except group `15`, `AC_MAST` of the location, ordered by name; `C1 RAMESH` 000203 was the 7th row). Enter picks; the code and name fill and the cursor stays on `tAcCode`; a second Enter goes to grid row 1 TagNo ([`C4-ai-partyhelp-desk.png`](../../evidence/C4/C4-ai-partyhelp-desk.png)).
3. TagNo (col 5) Enter on an empty cell: help `DataCare Help`, columns TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt; rows = every tag in stock (BAR_DETL not issued) plus a first row `N` per item for untagged stock ([`C4-ai-taghelp-desk.png`](../../evidence/C4/C4-ai-taghelp-desk.png): N / ORG00001 / ORG00002). Picking a tag fills the whole row (ItCode, Counter, Design, Size, Pcs, GrWt, LsWt, NetWt, Touch, West%, Fine, LType, LbrRate, LbrAmt, OthAmt, ... from BAR_DETL) and keeps the cursor on TagNo; the next Enter moves to the next row's TagNo (and adds the row). Picking the same tag again in the voucher gives `Duplicate Tag No` (OK) ([`C4-ai-msg1-desk.png`](../../evidence/C4/C4-ai-msg1-desk.png)).
4. Typing a TagNo directly and pressing Enter looks it up the same way; an unknown number opens the help.
5. ItCode (col 6) Enter: unknown code opens the item help (ItemName, ItCode, Group, rows of ITEM_MAST ordered by name); a known code fills item name, PR_CODE, IT_TYPE, TAG_TYPE, RATE_TYPE (:5224-5262) and clears the tag.
6. Counter (col 7) Enter: unknown/blank -> counter help (`MAIN STOCK` 001 ...), known -> keeps.
7. GrWt (col 15) Enter: zero -> stays; otherwise `CommPassTotal`, then the cursor jumps to the component grid (`MSG_IDTL` ItCode). Esc in the component grid returns to the main grid (to LsWt). Enter on an empty component ItCode goes on to the next cell/row.
8. Arrow keys move one cell, F1 in a cell opens its help (:4403), Del / Backspace clear a cell (:4477-4481), Ctrl+D removes the row after the box `This Row Record will Removed permantley ?` (Yes/No, :4359); in edit mode of a saved voucher Ctrl+D first says `Please Save This Voucher Then Effect....` (:4399).
9. After NetAmt/Mrp Enter on the last row a new row is added and the cursor goes to its first cell; on an earlier row it goes to the next row's first cell (:5315-5354).
10. Esc in an empty first cell of an unchanged form closes the tab. Esc in a row cell moves to Employee (`tEmpCode`), then Enter -> Vch Desc.
11. Enter in Vch Desc moves to Save. Alt+S saves (BtnSave). Alt+C clears (`CLEAR_DATA`, next voucher number). Alt+D deletes. Alt+X closes.

## 3. Calculations (`CommPassTotal` :3724-4314, runs when a cell is left)
- NetWt (col 17) = GrWt (15) - LsWt (16), 3 decimals, whenever Gross changed or both Gr and Ls are non-zero (`:3955-3992`).
- Fine (22) = (NetWt + GhtWt) x (Touch + West%) / 100; when Touch + West% = 0 then Fine = NetWt + GhtWt (:4008-4067). Example: Net 5.000, Touch 0 -> Fine 5.000 (screen).
- KrNwt (44) = GrWt - KrLs; KrFine (49) = (KrNwt + KrGht) x (KrTouch + KrWest)/100 or KrNwt + KrGht (:4100-4159).
- ItAmt (24) by RATE_TYPE: Net x Rate, Net x Rate/1000, Net x Rate/10 or Pcs x Rate, each `Math.Round(x, 0)` (:4184-4196).
- LbrAmt (28) by LType: P = Pcs x LbrRate; K = (Net + GhtWt) x LbrRate/1000; N = Net x LbrRate (or (Net + GhtWt) x LbrRate unless `MsLbrWithGht = 'N'`); every other letter, G included = GrWt x LbrRate; all `Math.Round(x, 0)` = round half to even, 2 decimals (:4247-4270). Example typed: GrWt 5.250 x 450 = 2362.5 -> 2362 (the screen shows 2362.0).
- When Lbr% (25) is given: LbrRate (27) = Rate x Lbr% / 100 (`MsLbrRof` decimals, :4207).
- LDiscAmt (32) = LbrAmt x LDisc% / 100 when both are non-zero (:3938).
- NetAmt (33) = ItAmt + LbrAmt + OthAmt + Mrp - LDiscAmt, shown with 1 decimal (:3942). Example: 0 + 2362 + 100 + 0 = 2462 (print shows 2462.00).
- Totals (`MSG_TOT_FILL` :3359): sums of Pcs, GrWt, LsWt, NetWt, Fine, ItAmt, LbrAmt, OthAmt, Mrp, NetAmt, LDiscAmt.

## 4. Save (`BtnSave_Click` :6007-6445)
Refusals, in order, all `MsgBox` with OK:
1. `You Cant Save New Entry Because Your lIcence Has been Expired Please Renew lIcence....` (new entry, licence expired; web D5: not ported).
2. `You Cant Save This Voucher Becouse This Company Type is B......` (new entry, company type B).
3. `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...` (date outside the year opening/closing).
4. `You Cant Save and Delete This Voucher Becouse Lock Date is = <date> ....` (date on or before the lock date).
5. `Please Select Employee Code and Try......` (when employee is mandatory).
6. `You Have No Rights.....` (edit mode without user edit right).
7. `Please Insert Party and try`.
8. `Please Insert VchNo and try`.
In add mode, when the voucher number already exists the box `Current Voucher No has been changd New Voucher No is  '<n>'` appears and the number is replaced by MAX+1.

Writes (example values from the tested voucher, desktop book `018`, vch `00001`, 01/12/2023, party 000203, tag ORG00002):
- `TEMP_BOOK_DATA` (CO_CODE, LC_CODE, CO_BOOK, VCH_NO = hidden voucher number, BOOK_NAME) - only when the totals of Mrp + NetAmt or GrWt + LbrAmt + OthAmt are non-zero.
- `APR_DATA`: CO_CODE 01, LC_CODE 00, CO_YEAR 2023-2024, CO_BOOK 018, VCH_NO 00001, AC_CODE 000203, VCH_DATE 01/12/2023, VCH_TIME 01/12/2023 10:21:51, HD_VCH_NO 00001, EMP_CODE 002, VCH_DESC `C4 ISSUE TEST`, ISU_NO '', ISU_LC_CODE 00, MAIN_USER ABC, USER_UPDATE N, USER_DELETE N (written only when the same totals are non-zero).
- `APR_DETL` one row per grid row that has an item code and Mrp, or Gr+LbrAmt+OthAmt non-zero: VCH_TYPE `APISU`, INOUT_TYPE `O`, ENTRY_TYPE `A`, BOOK_NAME `APR ISU`, SR_NO 1, OLD_SRNO 1, IT_CODE ORG, TAG_NO ORG00002 (`N` and VCH_SRNO 0 for untagged), VCH_SRNO 100612000001 (tag's key), TBL_CODE 001, DESIGN_NO D1, ITM_SIZE 8, ITM_PCS 1, ITM_GWT 5.25, ITM_OTH_WT 0.25, ITM_NWT 5, ITM_FINE 5, ITM_TOUCH 0, LBR_RATE 450, LBR_TYPE G, LBR_AMT 2362, OTH_AMT 100, NET_AMT 2462, KR_NET_WT 5, KR_FINE 5, RATE_TYPE G, IT_TYPE G, PR_CODE OR, ISU_REC `N`, ORNA_REC_DATE = voucher date, ISU_LC_CODE 00, CON_ISU_REC N, EMP_CODE 002, EMP_SALE N, DESIGN_IMG_ID N.
- `APR_IDTL` one row per non-empty component row (none in the example).
- `MAIN_STOCK` through `Ac_Stock.Apr_Isu_Stk(book, vch)`: CO_BOOK 018, VCH_NO 00001, SR_NO 1, ISR_NO 1, VCH_TYPE APISU, BOOK_NAME APR ISU, AC_CODE 000203, IT_CODE ORG, TAG_NO ORG00002, VCH_SRNO 100612000001, TR_TYPE `O`, ITM_SIGN `-`, ITM_QTY 1, ITM_PCS 1, ITM_GWT 5.25, ITM_NWT 5, ITM_FINE 5, LBR_RATE 450, LBR_AMT 2362, OTH_AMT 100, KR_NWT 5, KR_FINE 5, DESIGN_NO D1, ITM_SIZE 8, STK_DATE = voucher date.
- `BAR_DETL.APR_ISU = 'Y'` for every tagged line whose APR_DETL.ISU_REC = 'N' (`:6368`); `DM_DATA` rebuilt from the components (`Dm_Apr_Trfr_Detl`); `Ac_Tax.Vch_Remark`.
- No ledger (AC_DATA), no day-book and no tax rows: an approval issue is stock only.
- Edit (saved voucher loaded with F1): the same routine deletes the voucher's APR_DATA / APR_DETL / APR_IDTL / MAIN_STOCK rows and writes them again.

After the writes: `CLEAR_DATA()` (next voucher number) and `BtnPrint_Click` with `CurPrnVch` = the saved number; there is no "saved" message. The print choice dialog appears (check boxes Original [ticked] / Duplicate / Triplicate, buttons View / Print / Exit, `MS_PRINT`), View opens the Crystal viewer.

Delete (`BtnDelete_Click` :6608-6687), in order: lock date message (as above), `You Have No Rights.....`, `You Cant Delete this Voucher Because This Voucher Is Approval Returne....` when an APR_DETL row has ISU_YRCD/ISU_DBCD/ISU_NO = this voucher (seen on screen [`C4-ai-del-refused-desk.png`](../../evidence/C4/C4-ai-del-refused-desk.png)), `You Cant Delete this Voucher Because This Voucher Use In Wh Sales....` when a RATE_CUT_ISU row points to it, then `Are You Sure To Delete This Voucher now?` (Yes/No); Yes inserts a `DELETE_DATA` row per APR_DETL row (VCH_TYPE book short name, FINE_TYPE = IT_TYPE, VCH_FINE_CR = ITM_NWT, VCH_DESC `ItCode / <code>   TagNo / <tag>`), sets `BAR_DETL.APR_ISU = 'N'` for the tags, deletes REMARK_DATA, TEMP_BOOK_DATA, MAIN_STOCK, DM_DATA, APR_DATA, APR_DETL, APR_IDTL, BAR_DETL, BAR_IDTL of the voucher, shows `Delete Success.` and clears.

## 5. Print (`BtnPrint_Click` :6712-6870)
Report `AprBill.RPT` (or `AprBillImg.RPT` when `MsAprImgPrint = 'Y'`), selection `{APR_DATA.CO_CODE/LC_CODE/CO_YEAR/CO_BOOK/VCH_NO}` = the voucher; `InVoiceType` formula `ORIGINAL FOR RECIPIENT` / `DUPLICATE FOR SUPPLIER` / triplicate per the check boxes; no-print-right message `You Have No Print Rights.....`. Layout seen ([`C4-ai-view-desk.png`](../../evidence/C4/C4-ai-view-desk.png)): title `Approval Issue`, company block (name, address, Mo/Ph), box `ORIGINAL`, `Vch Date : 01/12/2023`, `Vch No : 00001`, `Party : C1 RAMESH` + address lines + `Mo : 9800000011`; columns SNO, Item Name (`ORG00002 - GOLD ORNAMETNS`), Pcs., Gr Wt., Net Wt, Rate, Item Amt, Oth Amt, Net Amount; row 1 / 1 / 5.250 / 5.000 / - / - / 100.00 / 2462.00; Total row 1, 5.250, 5.000, , 0.00, 100.00, 2462.00; `Vch Desc : C4 ISSUE TEST`; footer `For : <company>`, `Party signature.`, `signature.`. A component line is printed under a tag only when APR_IDTL has rows.

## 6. Edition branches
- Lite: book `APR ISU` only; KARIGAR ORDER, CON REC / CON ISU, JDTR, MFG are other registrations (`MsSoftType`, `SSRegSrNo`) and are not part of Lite.
- Ght%, GhtWt, BagWt, Lbr% columns are hidden on the Lite screen but stay in the row maths and the saved columns.
- `MsAprImgPrint` (image print) and the image capture panel (G25) are options; not needed for the first Lite build.

