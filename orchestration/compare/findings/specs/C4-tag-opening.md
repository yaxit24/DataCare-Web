# C4 spec: Tag Opening and Only Tag Entry (desktop TR_TAG_OPBL)

## Verifier notes (2 Dec 2026, checked against the Jun 2026 source)

Changed in place:
- Section 3 LbrAmt: P = Pcs x rate; N = Net x rate, or (Net + GhtWt) x rate unless `MsLbrWithGht = 'N'`; K = (Net + GhtWt) x rate / 1000; any other letter (G) = GrWt x rate (`TR_TAG_OPBL.cs:6925-6962`). There is no `W` type; the spec listed one in sections 2 and 3.
- Section 1.1 / 2 step 7 LType: default is `DC_Main.MsLbrType` (`:5555`, `:8174`), `G` on the tested company.
- Section 2 step 3 and the Tag No rule: the generated number is not "SRNO_MAST.TAG_SRNO + 1". The serial is the highest `BAR_DETL.TAG_SRNO` of the company, location, PR_CODE and TAG_TYPE plus 1 (company-type variants read SRNO_MAST, `:9690-9710`), formatted `00000` (`0000` when `MsVbImport = 'Y'`), raised above a serial a grid row above already took (`:9760-9776`); number = PR_CODE + TAG_TYPE + `Val(LC_CODE)` when LC_CODE is not `00` + serial (`:9778-9785`). The reference "section 3 of C4-06" is dropped (C4-06 is rejected: already built on `origin/main`, `modules/stock/tagOpeningNumbers.ts`).
- Section 2 step 8: `Please Save Voucher Befoure Exit...` (`:10688`) appears only when the setting `MsTagVchAutoSave = 'Y'` and a row is unsaved; with the setting off, Exit closes the tab without asking (what the tester saw).
Checked and unchanged: the column list and index order (`:5060-5230`), Net = Gr - Ls, Fine rule, the save refusal list, delete refusals. `SSRegSrNo` / `MsSoftType` branches are other editions.
Web status on `origin/main` e55f7acf (WP-M2, #359 landed after the tested build): arithmetic (B33), stones grid (G103), Employee / Vch Desc (G34) and the generated number rule (B124) are built; the remaining differences are the field order and the LType / LCode cells (C4-07).


Source `unified/src/csharp/DataCareNext/TR_TAG_OPBL.cs` (one form for Tag Opening = `FormMainBook` "TAG OPBL", Only Tag Entry = "TAG GEN", and the manufacturing/JDTR variants that Lite does not have). Seen on the desktop NextDm Lite 2 Dec 2026, company 01, location 00, year 2023-24; screens `evidence/C4/to-*-desk.png`, `C4-to-*-desk.png`. Web today: `/txn/tag-opening` and `/txn/tag-opening?mode=TAG%20GEN` (`web/apps/web/app/(app)/txn/tag-opening/page.tsx`, API `modules/stock/tagOpeningLifecycle.ts`, `stockVoucherLifecycle.ts`). Findings: C4-06, C4-07 (and plan rows B20, B33, B34, B112, B123, B124, G34, G35, G103, U17, U18, U21, U29, U110 still reproduce).

## 1. Screen
Title `Opening Stock` (lblBook `Tag Oppning`, :3056). Header:

| Control | Label | Notes |
|---|---|---|
| `tVchNo` + F1 | Vch No | next number of the book (`00001`); F1 = voucher list; Enter -> date |
| `mVchDate`, time, day | Vch Date | default system date; Enter -> It Type |
| two small boxes right of the date | Lot No / Lot Touch (`nLotTouch`) | Lite shows them empty (used for lot-wise tags) |
| `cboItemTyp` | It Type | Gold / Silver / Diamond / Real Stone / Emitation / Other / Platinum, default `Gold`; the type filters the item help |
| Only Tag Entry only: `tItCode`, item name, `nitPcs`, `nitNwt`, `nitGwt` | Stock Item Code | the loose stock item the tags are made from; blank at Save gives `Stock item code Insert First...` (:10815); label `lblItem` shows `<item name> : It Name` |
| `cboPrintfile` + `Set` (BtnTagSet) | Print file Name | label file, default `BarPrint10`; `Set` stores it (`Tag Print Report Default Set`, :12362) |
| grid `MSG` | | section 1.1 |
| `MSG_TOT` | Total | pcs, gross, ls, net, labour, other, mrp |
| HuWt, HuId2, HuId3, HuId4 + weights | | hallmark ids for the current tag (`Please Insert HmId2 Weight and try...` etc.) |
| component grid `MSG_IDTL` | | section 1.2 |
| `tEmpCode` + name, `tVchDesc` | Employee, Vch Desc | employee mandatory when `MsEmpCodeMendetry = 'Y'` |
| `nLableSkip` | Lable Skip | blank labels to skip on the first printed sheet |
| image panel, camera / picture / scissor buttons | | tag image capture |
| buttons | `<` `>` voucher navigation, Exel, Print, Save, Cancel, Delete, Exit | Alt+P/S/C/D/X |

### 1.1 Main grid columns (index = `MSG` column, from `MSG_CLEAR` :5060-5500)
0 Sr; 3 ItCode; 5 TagNo; 6 Counter; 7 Design; 8 Style (only `MsSoftType` A/E); 9 Color; 10 Size; 11 HuId; 12 BagWt; 13 Pcs; 14 GrWt; 15 LsWt; 16 NetWt; 17 KrOthWt; 18 KrNwt; 19 KrGht%; 20 KrGht; 21 KrTouch; 22 KrWst%; 23 KrFine (21-23 hidden for non-admin users when `MsUserKrTouchHide = 'Y'`); 24 LCode; 25 Ght%; 26 GhtWt; 27 Touch; 28 West%; 29 Fine; 30 Lbr%; 31 LType (default `G`); 32 LbrRate; 33 LbrAmt; 34 OthAmt; 35 KrLRate; 36 KrLAmt; 37 KrOthAmt; 38-42 SlType/OthRate/OthFine/TotFine/GwtTouch (one registration only); 43 ItRate; 44 ItAmt; 45 PrCost; 46 TagCost; 47 MMargin; 48 MainMrp; 49 Margin; 50 Mrp; 51 Image (default `N`); 52 Remark; 53 KrCod; 54-60 JDTR columns; 61 tag serial; 62 row serial; 65 PR_CODE; 66 TAG_TYPE; 67 TagId (VCH_SRNO) shown only with `MsTagVchSrnoUpdate`. Which columns are visible is decided per company by the table read into `RsClDetl` (BOOK_NAME `TAG_DETL`, COL_NAME, YES_NO, COL_NEW_NAME at :5385-5400): `YES_NO = 'N'` hides a column and `COL_NEW_NAME` renames it. On the tested company the visible set is: Sr, ItCode, TagNo, Counter, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LCode, LType, LbrRate, LbrAmt, OthAmt, PrCost, MMargin, MainMrp, Mrp, Image, KrCod ([`C4-to-itcode-help-desk.png`](../../evidence/C4/C4-to-itcode-help-desk.png); the screen without a chosen item hides ItCode/TagNo until it is reached: [`to-open-desk.png`](../../evidence/C4/to-open-desk.png)).

### 1.2 Component (stone) grid `MSG_IDTL` (:3980, 40 columns)
Sr, ItCode, ItName, DmCode, DmName, DmColor, DmSize, DmOrigin, DmRemark, DmSfNo, MotiPs, MotiWt, Pcs, PcsWt, KrAWt, KrA%, KrWt, KrLs%, KrLsWt, Weight, Con%, P/W, Rate, ItAmt, Disc%, DiscAmt, KrCon%, KrP/W, PRate, PAmt, KrLRate, KrLAmt, LbrRate, LbrAmt, NetAmt, ConWt, KrConWt, ItType, RowSrNo, OldKrWt, OldGrWt. Lite shows Sr, ItCode, ItName, Pcs, KrAWt, KrA%, KrWt, KrLs%, Weight, Con%, P/W, Rate, ItAmt, Disc%, DiscAmt, KrP... Saved in BAR_IDTL (:11188-11287).

## 2. Flow (observed with `lanes/C4/dwalk.py`, source `TEXT_ENTRY_KeyDown` :7606-10250)
1. Vch No Enter -> Vch Date (type `01/12/2023`, Enter) -> It Type (Enter) -> grid ItCode.
2. ItCode Enter on a blank cell: `DataCare Help` with columns ItemName, ItCode, Group for the items of the It Type (Gold: 999 GOLD / 999 / FINE GOLD, GOLD ORNAMETNS / ORG / GOLD ORNAMENTS, OLD GOLD / OG / OLD GOLD). Down + Enter picks ([`C4-to-itcode-help-desk.png`](../../evidence/C4/C4-to-itcode-help-desk.png)); the label `GOLD ORNAMETNS : It Name` appears; the next Enter moves on. A typed known code is accepted; an unknown code opens the help; changing the item of a saved row says `You Cant Change ItCode In Edit Mode Please Tag Transfer And Generate New Tag...` (:8128).
3. TagNo: filled automatically after the item (`ORG00003`: product + tag type + [location digit] + 5-digit serial, see verifier notes); Enter moves on; a hand-typed duplicate says `Duplicate Tag No` (:8562).
4. Counter (6): Enter on a blank opens help `MAIN STOCK / 001`; Enter picks 001; the next Enter moves to Design. When `MsCntrStk = 'Y'` the counter is mandatory at Save: `Please Insert Counter Code and Try Because It is Mandatory...` (:10801).
5. Design (7): a new design asks `Add New Design ?`; an existing one in the same voucher says `Duplicate Design No` (:8792-8821); Color (9) asks `Add New Color ? `; Size (10), HuId (11), Pcs (13, default 1).
6. GrWt (14): 0.000 stays on the cell. A non-zero value moves the cursor to the stone grid (`MSG_IDTL`, ItCode); Esc in the stone grid returns to LsWt (15). An empty stone row (Enter on empty ItCode) also returns.
7. LsWt: typed value or the total of the stone weights; NetWt (16) = GrWt - LsWt, filled when the cell is left and editable; LCode (24); LType (31, default `MsLbrType`, `G` on the tested company; letters P, N, K, anything else = gross); LbrRate (32); LbrAmt (33) computed; OthAmt (34); PrCost; MMargin; MainMrp; Mrp; Image `N`/`Y`; KrCod; at the last visible cell Enter adds the next row (ItCode first).
8. Ctrl+D removes the row after `This Row Record will Removed permantley ?` (Yes/No); a sold tag says `You Cant Delete This Tag Because Tag Use in Book = <book> And VchNo = <no> Transection....` (:7677-7700); in an unsaved voucher `Please Save This Voucher Then Effect....`. Esc in an empty first cell closes the tab (nothing changed); with unsaved rows and `MsTagVchAutoSave = 'Y'` `Please Save Voucher Befoure Exit...` (:10688).
9. Alt+S saves, Alt+C clears, Alt+D deletes, Alt+P prints labels, Alt+X exits.

## 3. Calculations (`CommPassTotal` :5947-6500)
- NetWt = GrWt - LsWt (3 decimals). Example typed: Gr 5.250, Ls 0.250 -> Net 5.000 (screen [`C4-to-lbr-typed-desk.png`](../../evidence/C4/C4-to-lbr-typed-desk.png)).
- Fine = (Net + GhtWt) x (Touch + West%)/100, or Net + GhtWt when Touch + West% = 0. Touch/West% hidden on the tested company: Fine 5.000 = Net.
- LbrAmt by LType: G = GrWt x LbrRate, N = Net x LbrRate, P = Pcs x LbrRate, K = (Net + Ght) x LbrRate/1000, N also adds Ght unless `MsLbrWithGht = 'N'`; `Math.Round(x, 0)` (round half to even), 2 decimals. Example: LType G, LbrRate 450 -> 5.250 x 450 = 2362.5 -> 2362.00 (screen shows 2362.00).
- ItAmt = Net x ItRate by rate type; the Mrp / MMargin cells are typed (not worked out in the tested path; read CommPassTotal :5947-6500 before building them).
- Totals row sums Pcs, GrWt, LsWt, NetWt, LbrAmt, OthAmt, PrCost etc.

## 4. Save (`BtnSave_Click` :10724-11358; one SQL transaction `TagEntTran`)
Refusals in order: licence expired (not ported, D5); `Please Change VchNo its Not Valid......`; `You Cant Save This Voucher Becouse This Company Type is B......`; `Please Select Employee Code and Try......`; `You Cant Save Entry Because Voucher Date Not Grater Then Closing Date... Please Change Date...` (date after the year's closing date; shown on the desktop with the date 02/12/2026, [`to-save-msg-desk.png`](../../evidence/C4/to-save-msg-desk.png); the web has the same text); `Error Found : Please Enter Book Detail First...`; `You Have No Rights.....`; counter mandatory (above); `Stock item code Insert First...` (Only Tag Entry). When the number is already used: `Current Voucher No has been changd New Voucher No is  '<n>'`.

Writes for the tested voucher (book `000`, vch `00001`, date 01/12/2023, 1 tag):
- `BAR_DATA`: CO_BOOK 000, VCH_NO 00001, VCH_DATE 01/12/2023, VCH_TIME, HD_VCH_NO 00001, STK_IT_CODE '' (Only Tag Entry: the stock item), EMP_CODE, VCH_DESC, MAIN_USER ABC, DATA_TRFR N, USER_UPDATE N, USER_DELETE N, LOT_NO, RE_TRFR N.
- `BAR_DETL` one row per tag: VCH_TYPE `OPSTK`, INOUT_TYPE `I`, ENTRY_TYPE `O`, BOOK_NAME `OPSTK`, SR_NO 1, OLD_SRNO 1, IT_CODE ORG, TAG_NO ORG00002, DESIGN_NO D1, TBL_CODE 001, ITM_SIZE 8, ITM_PCS 1, ITM_GWT 5.25, ITM_OTH_WT 0.25, ITM_NWT 5, ITM_FINE 5, KR_NET_WT 5, KR_FINE 5, LBR_RATE 450, LBR_TYPE G, LBR_AMT 2362, OTH_AMT 100, TAG_SRNO 2, VCH_SRNO 100612000001 (= company 1 + location 00 + year digit + month 12 + 6-digit serial, :9359 and :9421), RATE_TYPE G, IT_TYPE G, TAG_TYPE G, PR_CODE OR, APR_ISU N, HD_VCH_NO 00001, MAIN_USER ABC, DATA_TRFR N, DATA_TYPE A, DESIGN_IMG_ID N, EMP_ISU N.
- `BAR_IDTL`: one row per non-empty stone row (none in the example; the web writes a fake row per tag, B112).
- `SRNO_MAST`: (CO_CODE, LC_CODE, TAG_SRNO 000001, VCH_SRNO, TAG_NO, IT_CODE) the tag counter row.
- `MAIN_STOCK` through `Ac_Stock.Tag_Opbl_Stk`: CO_BOOK 000, VCH_NO 00001, VCH_TYPE TAGOP, BOOK_NAME `TAG OPBL`, IT_CODE ORG, TAG_NO ORG00002, VCH_SRNO as above, TBL_CODE 001, TR_TYPE `P`, ITM_SIGN `+`, ITM_QTY 1, ITM_PCS 1, ITM_GWT 5.25, ITM_NWT 5, ITM_FINE 5, LBR_RATE 450, LBR_AMT 2362, OTH_AMT 100, KR_NWT 5, KR_FINE 5, DESIGN_NO D1, ITM_SIZE 8, STK_DATE = voucher date.
- `LOT_DETL` (`TagGen_Lot`), `DM_DATA` (`Dm_Tag_Detl`), `TAG_SET` rows removed; `SL_ORD_DETL.TAG_GEN = 'Y'` for order-linked tags (B20).
- Only Tag Entry additionally takes the stock item out once: MAIN_STOCK row with TAG_NO `N`, ITM_SIGN `-`, TR_TYPE `O`, the voucher's total pieces and weights (the web writes this, `stockVoucherLifecycle.ts:656`).
After a successful save: `CLEAR_DATA()` and `BtnPrint_Click` (label print choice, `MS_PRINT` copies dialog; label file `BarPrint10`).

Delete (`BtnDelete_Click` :11359): `You Have No Rights.....`; `You Cant Delete This Voucher Because  Tag Use in Sales Transection....` when any tag of the voucher has a stock-out row (ITM_SIGN `-`); `Are You Sure To Delete This Voucher now?`; deletes BAR_DATA / BAR_DETL / BAR_IDTL / MAIN_STOCK / DM_DATA / LOT_DETL / SRNO_MAST rows of the voucher, resets `SL_ORD_DETL.TAG_GEN` to `N`, `Delete Success.`, clear.
Print (`BtnPrint_Click` :11469): `You Have No Print Rights.....`; fills TAG_PRINT_DATA from the saved tags and shows the label report chosen in Print file Name.

## 5. Editions
Lite: books TAG OPBL and TAG GEN only. MFG TAG, JDTR TAG, order-linked and VK/HM registration branches (`SSRegSrNo` checks at :5043, :5460, :9166, :10125) are not Lite.

