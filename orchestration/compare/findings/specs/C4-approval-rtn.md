# C4 spec: Approval Rtn (desktop TR_APR_ISU, book "APR RTN")

## Verifier notes (2 Dec 2026, checked against the Jun 2026 source)

Checked against `TR_APR_ISU.cs`; no clear error found. Confirmed: pending list and `All Item In This Voucher Import?` (`:7630`, `tIsuNo_KeyDown :7599`, `btnIsuNo_Click :7537`), party set from the issue (`:7623-7628`), `BAR_DETL.APR_ISU = 'N', APP_TRFR = 'N'` on save (`:6416`), the "Is Approval Returne" delete refusal only for books with `FormBookInOut = 'O'` (`:6627`). Two cautions: (1) the calculations section refers to the Approval Isu spec, whose LbrAmt line and LType default were corrected (no `W` type; default `MsLbrType`); (2) Vch No Enter loads an existing voucher number and F1 / Up / Down navigate (see the Approval Isu spec), so the header table row 1 `Enter -> date` holds only for a number that is not yet saved. Section 7 "web today" is from the tested build 71d4c6ed; `origin/main` has not changed `ApprovalVoucherForm.tsx` or `ApprovalGrid.tsx`, but the modal tag help (WP-X2F, #376) now answers F1 / unknown tags.


Same form class as Approval Isu (see `C4-approval-isu.md` for the grid columns, the cell calculations `CommPassTotal`, the component grid, the key list, the save refusals, the delete refusals and the print dialog; only the differences are listed here). Source `unified/src/csharp/DataCareNext/TR_APR_ISU.cs`, branch `FormMainBook == "APR RTN"`. Seen on the desktop NextDm Lite, 2 Dec 2026. Screens `evidence/C4/C4-ar-*-desk.png`. Web today: `/txn/tour-return` (`ApprovalVoucherForm kind="return"`, API `POST /api/tour/return`, `modules/tour/approvalRows.ts:140`). Differences filed: C4-03, C4-05 in `findings/C4.md`; plan rows G27, G28, B115, U15 still reproduce.

## 1. Screen
Title `Approval Return`. Header controls in Enter order:

| # | Control | Label | Notes |
|---|---|---|---|
| 1 | `tVchNo` + `F1` | Vch No | next number of book 019 (`00001` here); F1 = voucher list (VchNo, VchDate, PartyName, VchDesc, User); Enter -> date |
| 2 | `mVchDate` | Vch Date | default system date, time and day name beside it; Enter -> Isu No |
| 3 | `tIsuNo`, `tIsuYrCd`, `tIsuDbCd` + F1 (`btnIsuNo`) | Isu No | three boxes: issue voucher no (5 digits), issue year (`2023-2024`), issue book (`018`); filled by the list or by typing the number |
| 4 | `tAcCode` + `tAcName` | Party Code | set from the chosen issue (`APR_DETL.AC_CODE`, name from AC_MAST, :7622-7628) and still editable |
| 5 | grid `MSG` | | same columns as the issue plus hidden IsuNo (36), Year (37), Book (38), SrNo (39), ItRec (35) |
| 6 | component grid | | as the issue |
| 7 | Employee, Vch Desc | | as the issue |
| 8 | buttons | `< >`, Whatsapp, Print, Save, Cancel, Delete, Exit | as the issue |

## 2. Flow (`tIsuNo_KeyDown` :7599-7828, `btnIsuNo_Click` :7537)
1. Vch No Enter -> date; type `01/12/2023` Enter -> `tIsuNo` (cursor in the first Isu box).
2. Enter on a blank Isu No (or an issue number that has no open line: `ISU_REC = 'N'` rows of APR_DETL for that year/book/number) opens the pending list `DataCare Help`: columns VchNo, VchDate, PartyName, TagQty (number of open tags), Year, Book; one row per approval issue with at least one open line (all parties). Screen [`C4-ar-isuhelp-desk.png`](../../evidence/C4/C4-ar-isuhelp-desk.png): `00001 | 01/12/2023 | C1 RAMESH | 1 | 2023-2024 | 018`.
3. Enter on the row fills the three Isu boxes (`00001`, `2023-2024`, `018`); the party code/name fill from the issue (`C1 RAMESH 000203`) ([`C4-ar-isu-picked-desk.png`](../../evidence/C4/C4-ar-isu-picked-desk.png)).
4. Enter on the filled Isu No: for an issue with open lines the box `All Item In This Voucher Import?` (Yes / No, title `DataCareNext`, :7630) appears ([`C4-ar-isu-enter2-desk.png`](../../evidence/C4/C4-ar-isu-enter2-desk.png)).
   - Yes: every open line of the issue is copied into the grid (loop :7640-7828), one grid row per line, with: TagNo (blank for tag `N`), ItCode, item name, Counter, Design, Size, HmId, BagWt, Pcs, GrWt (issue Gr - already adjusted Gr), NetWt, LsWt (Gr - Net), GhtWt, Touch, West%, Fine, Lbr%, LType, LbrRate, LbrAmt, OthAmt, ItRate, ItAmt, Mrp, KrNwt, KrTouch, KrWst%, KrFine, KrCode, IsuNo / Year / Book / SrNo of the issue, RATE_TYPE, IT_TYPE, PR_CODE, VCH_SRNO, image id; then `CommPassTotal`. The cursor goes back to Party Code ([`C4-ar-imported-desk.png`](../../evidence/C4/C4-ar-imported-desk.png), row: ORG00002, ORG, 001, D1, 8, 1, 5.250, 0.250, 5.000, Fine 5.000, G, 450.00, LbrAmt 2362.0).
   - No: the grid stays empty; the operator types tags (below).
5. Typing / picking a tag in the grid (TagNo col 5, :4739-5005): only tags of this party's open issue lines can be chosen. Help columns: TagNo, DesignNo (or DesignNo, TagNo when `MsDesignHelp = 'Y'`), ItName, ItCode, DesignNoL, GrWt, NetWt (+ hidden Mrp, VCH_SRNO, IsuNo, Year, Book, SrNo), ordered by year, book, voucher, SR_NO; when an Isu No is filled only that issue's lines are offered. The row is filled from the issue line. A tag already in the grid gives `Duplicate Tag No`.
6. Save with Alt+S; Esc from an empty row goes to Employee.

## 3. Calculations
As Approval Isu (`CommPassTotal`), run on the imported values. A partly returned line uses Gr = issue Gr - `ADJ_GWT` (consignment issue only; for Lite approval the whole tag returns).

## 4. Save (`BtnSave_Click`; refusals identical to the issue)
Example from the desktop: voucher `00001`, date 01/12/2023, issue 018/00001, tag ORG00002.
- `APR_DATA`: CO_BOOK `019`, VCH_NO 00001, AC_CODE 000203, VCH_DATE 01/12/2023, VCH_TIME 01/12/2023 10:39:54, HD_VCH_NO 00001, ISU_NO `00001`, ISU_LC_CODE 00, ISU_YRCD `2023-2024`, ISU_DBCD `018`, MAIN_USER ABC, USER_UPDATE N, USER_DELETE N.
- `APR_DETL`: CO_BOOK 019, VCH_TYPE `APRTN`, INOUT_TYPE `I`, ENTRY_TYPE `A`, BOOK_NAME `APR RTN`, SR_NO 1, OLD_SRNO 1, IT_CODE ORG, TAG_NO ORG00002, VCH_SRNO 100612000001, DESIGN_NO D1, ITM_SIZE 8, ITM_PCS 1, ITM_GWT 5.25, ITM_NWT 5, ITM_FINE 5, LBR_TYPE G, LBR_RATE 450, LBR_AMT 2362, OTH_AMT 100, NET_AMT 2462, KR_NET_WT 5, KR_FINE 5, RATE_TYPE G, IT_TYPE G, PR_CODE OR, ISU_NO 00001, ISU_YRCD 2023-2024, ISU_DBCD 018, ISU_SRNO 1 (the issue line's OLD_SRNO), ISU_REC N, ORNA_REC_DATE = voucher date, ISU_LC_CODE 00, EMP_SALE N, DESIGN_IMG_ID N.
- `APR_IDTL` for component rows (none here).
- `UPDATE APR_DETL SET ISU_REC = 'Y'` on the issue lines named by ISU_YRCD / ISU_DBCD / ISU_NO / ISU_SRNO (the 018 line shows `ISU_REC Y` afterwards).
- `UPDATE BAR_DETL SET APR_ISU = 'N', APP_TRFR = 'N'` for the returned tags (`BAR_DETL` of the tag, book 000, `APR_ISU` = N).
- `MAIN_STOCK` through `Ac_Stock.Apr_Rtn_Stk`: CO_BOOK 019, VCH_NO 00001, VCH_TYPE APRTN, BOOK_NAME APR RTN, AC_CODE 000203, IT_CODE ORG, TAG_NO ORG00002, VCH_SRNO 100612000001, TR_TYPE `I`, ITM_SIGN `+`, ITM_QTY 1, ITM_PCS 1, ITM_GWT 5.25, ITM_NWT 5, ITM_FINE 5, LBR_AMT 2362, OTH_AMT 100, KR_NWT 5, KR_FINE 5, DESIGN_NO D1, ITM_SIZE 8. After the save the tag has MAIN_STOCK rows `+` (book 000 opening), `-` (book 018 issue), `+` (book 019 return).
- `DM_DATA` rebuilt (`Dm_Apr_Trfr_Detl`); `Ac_Tax.Vch_Remark`. No ledger, day-book or tax rows.
- Then `CLEAR_DATA()` and the copies dialog (Original / Duplicate / Triplicate; View / Print / Exit); no "saved" message.

Delete: same checks as the issue except the "is Approval Returne" check (it applies to the issue book only, `FormBookInOut = 'O'`); Yes writes `DELETE_DATA`, sets the issue lines' `ISU_REC = 'N'` and `BAR_DETL.APR_ISU = 'Y'` again, deletes REMARK_DATA, TEMP_BOOK_DATA, MAIN_STOCK, DM_DATA, APR_DATA, APR_DETL, APR_IDTL, BAR_DETL, BAR_IDTL of the voucher and says `Delete Success.` (:6608-6687).

## 5. Print
`AprBill.RPT`, title `Approval Return` ([`C4-ar-view-desk.png`](../../evidence/C4/C4-ar-view-desk.png)): same layout and columns as the issue; row `ORG00002 - GOLD ORNAMETNS | 1 | 5.250 | 5.000 | - | - | 100.00 | 2462.00`, total `1 | 5.250 | 5.000 | | 0.00 | 100.00 | 2462.00`, `Vch Desc :` empty.

## 6. Edition branches
Lite: book `APR RTN` only. CON ISU (consignment issue: partial returns with ADJ_GWT / ADJ_NWT, `CON_ISU_REC`) and KARIGAR ORDER are other registrations.

## 7. Web today (for the builder)
`/txn/tour-return` lets the operator type issue book, year and number and press `Load lines`; it shows `Loaded 1 open line(s) from issue 00003`; it does not fill the party (Save says `Please Insert Party and try` until the party is typed: B115), has no pending-issue list (G27), no `All Item In This Voucher Import?` box (G28), writes books `TRR` / issue book `TUR` of the web company, and saves `Saved — Approval Return #2` without clearing (C4-03). The rows written (APR_DATA ISU_*, APR_DETL ISU_REC 'Y' on the issue, BAR_DETL.APR_ISU 'N', MAIN_STOCK `+`, TR_TYPE `I`) match this spec; the worked amounts are zero (C4-02).
