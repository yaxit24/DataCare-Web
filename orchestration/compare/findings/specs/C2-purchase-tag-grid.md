# Spec C2: Purchase, new-tag grid (desktop `TR_PURC`, Lite book `Gold Purchase Tax` 041)

## Verifier notes (2 Dec 2026, checked against the Jun 2026 source)

Changed in place:
- Section 3 serial: the query depends on the company type. `MCo_Type` blank or `P` reads `BAR_DETL.TAG_SRNO` of company + location + PR_CODE + TAG_TYPE, top 2 descending (`TR_PURC.cs:11225-11228`; this is what the lab saw: ORG00004). Any other company type reads the highest numeric part (characters 4 on) of `SRNO_MAST.TAG_NO` of that location and product (`:11222-11224`). The web should read the same tables according to `CO_TYPE`, or document that Lite uses the BAR_DETL branch only.
- Tag fine: `BAR_DETL` / `MAIN_STOCK` `ITM_FINE` and `KR_FINE` are the tag grid's own Fine column (`:13375-13393`); the tag grid has no Touch cell, so a tag created in the grid has fine = net weight.
- The `csharp_nextdm` copy has the same logic about 410 lines earlier (`NewTagNo` at `:10813`).
Checked and unchanged: 5-digit padding (4 with `MsVbImport = Y`), location digit only when the location is not 00, bump past rows already in the grid (`:11282-11293`), `SRNO_MAST` row per tag, `WITH_STOCK = N` on the item line, Lite exclusion of the one customer's registration, `MsTagRpt`, `MsRendomTag`, `MsLastYearTagSires` variants.
Web status on `origin/main` 1b7f9b08: no tag grid; `purchase.ts:775-779` draws `nextTagNoTx` (3-letter prefix, global per location) only for `VCH_SRNO`; Tag Opening already has the per-product rule (`modules/stock/tagOpeningNumbers.ts`), reuse it.


Seen on the Lite desktop NextDm 12 Jul 2025 (Next23), 2 Dec 2026, lane C2. Source: `unified/src/csharp/DataCareNext/TR_PURC.cs` (authority) and `csharp_nextdm/TR_PURC.cs` (same logic). Screenshots: [`r2-p-open-desk.png`](../../evidence/C2/r2-p-open-desk.png), [`r2-t-itemrow-desk.png`](../../evidence/C2/r2-t-itemrow-desk.png), [`r2-t-counterhelp-desk.png`](../../evidence/C2/r2-t-counterhelp-desk.png), [`r2-t-row1-desk.png`](../../evidence/C2/r2-t-row1-desk.png), [`r2-t-before-save-desk.png`](../../evidence/C2/r2-t-before-save-desk.png), [`r2-t-saved-desk.png`](../../evidence/C2/r2-t-saved-desk.png); web for contrast [`r2-fullgrid-web.png`](../../evidence/C2/r2-fullgrid-web.png), [`r2-tag-web-before-save-web.png`](../../evidence/C2/r2-tag-web-before-save-web.png).

## 1. Screen, in tab order

Header: `tVchNo` (Vch No, next number, selected on open) > `mVchDate` (default today; must be typed inside the working year) > `tBillNo` (Ref No) > `tAcCode` (Party Code, F1 / blank Enter opens the account help) > first cell of the item grid. Item Wt boxes top right, `SI Bil No` boxes (not used).

Item grid (`TEXT_PR`, one row per purchase line; the tag rows belong to it):
`Sr, ItCode, ItName (filled), WthStk (default N), Pcs, GrWt, [stone grid TEXT_PR_IDTL entered after GrWt], OthWt, NetWt (filled = GrWt - OthWt), Touch, West%, Fine (filled), NetFine (filled), Rate, ItAmt (filled = NetFine x Rate), LType (default G), LRate, LAmt (filled), OthAmt, TotAmt (filled), Com%, ...`.
Enter order for the example line: ItCode, ItName, WthStk, Pcs, GrWt, stone grid, OthWt, NetWt, Touch, West%, Fine, NetFine, Rate, ItAmt, LType, LRate, LAmt, OthAmt, TotAmt, then Enter starts the next row. `WthStk` (default N) is saved as `PR_DETL.WITH_STOCK`; with N and no tag rows the voucher writes no `MAIN_STOCK` (voucher 041/00005 of this run); type Y on a line that has no tag rows to put it in stock.

Tag grid (`TEXT_ENTRY`, `mSG2`), reached with **Esc from the item grid**: columns `Sr, ItCode, TagNo, Counter, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LCode, LType, LbrRate, LbrAmt, OthAmt, PrCost, Mrp, Image, KrCod`. Defaults of a new row: Pcs 1, LType G, Image N. Enter order:
1. `ItCode`: type `ORG` Enter (or F1 item help).
2. `TagNo`: filled by `NewTagNo` (section 3) when Enter leaves ItCode; editable; Enter.
3. `Counter`: Enter opens the help **Counter / Code** (one row here: `MAIN STOCK` / `001`), Enter picks it. From the second row on the previous Counter is copied and Enter passes.
4. `Design`, `Size`, `HuId`: Enter each. A HuId typed here sends the cursor to the HuId weight boxes (`nHmWt`, `tHmId2`) below the grid.
5. `Pcs` (1), `GrWt` (required: Enter does nothing while it is 0), stone grid (`TEXT_IDTL`, Enter passes), `LsWt`, `NetWt` (filled), `LCode`, `LType` (G), `LbrRate`, `LbrAmt` (filled = GrWt x LbrRate for G, rounded to the rupee, `TR_PURC.cs:7454-7463` logic), `OthAmt`, `PrCost`, `Mrp`, `Image` (N), `KrCod`, then the next row `ItCode`.
Esc again goes to the totals panel (`TEXT_ENTRY_2`): Disc, Tax name (`GST 3%`), Tcs, Cheque, Card, Cash, Kasar, then Save.

## 2. Help lists and messages
- Counter help (`DataCare HD Help`): header `Counter | Code`, rows from the counter master, Enter picks, Esc closes.
- No message box appeared for the example. Enter in a GrWt cell holding 0 stays in the cell. After Save the Print Menu (Original / Duplicate / Triplicate, View, Print, Exit) opens; Exit clears the form to the next Vch No.

## 3. Tag number rule (`NewTagNo`, `TR_PURC.cs:11177-11302`)
`TagNo = PR_CODE + TAG_TYPE + [Val(MLc_code) only when the location is not "00"] + serial`.
- `PR_CODE` and `TAG_TYPE` come from the item master (`ITEM_MAST.PR_CODE`, `TAG_TYPE`): item `ORG` has `OR` + `G`, so the prefix is `ORG`; item `999` has `FN` + `G`, prefix `FNG`.
- Serial: highest `BAR_DETL.TAG_SRNO` for the same `PR_CODE` + `TAG_TYPE` (this location) plus 1, formatted `00000` (5 digits; `0000` when `DC_Main.MsVbImport = 'Y'`). Rows already typed in the same grid bump the serial so two rows never get the same number (`:11280-11295`).
- Variants outside Lite: repeat-tag mode `MsTagRpt = Y` (`RepitTagNo`, `:10937`), random tags `MsRendomTag = Y` (`RendomTagGen`), last-year series `MsLastYearTagSires = Y`, and the year-series of registration one customer's registration with software type P. None of them was active in the Lite company.
- Worked example (location 00, `BAR_DETL` already had ORG serials 0-3): first tag `ORG00004`, second `ORG00005`. Location 01 would give `ORG100004`.

## 4. Calculations of the example (party `C2 MEHTA`, bill `C2T1`, date 01/12/2023, 3 % GST, same state)
Item row: `ORG`, Pcs 2, GrWt 15.5, Touch 91.6 -> Fine 14.198 (15.5 x 91.6 %, 3 decimals), Rate 6000 -> ItAmt 85188 (14.198 x 6000), L Type G, LRate 100 -> LAmt 1550 (15.5 x 100), TotAmt 86738.
Tag rows: ORG00004 Gr 10 Net 10 LbrRate 100 -> LbrAmt 1000; ORG00005 Gr 5.5 Net 5.5 -> 550.
Totals: Net 86738; Tax `GST 3%` = round(86738 x 3 %, 2) = 2602.14; Total 89340 (round to the rupee, `MsTotAmtRof`); Os Amt 89340.

## 5. Save: rows written (voucher 041/00006, Next23)
- `PR_DATA` 1 row: `BILL_NO=C2T1, AC_CODE=000206, NET_AMT=86738, TAX_CODE=10, TAX_PRC=3, TAX_AMT=2602.14, CGST_TAX=SGST_TAX=1301.07, TOT_AMT=89340, BILL_OS=89340, LBR_AMT=1550, AC_GST_TYPE=L, SL_BILL_LC=00, SL_BILL_YRCD=2023-2024`.
- `PR_DETL` 1 row (the item row, not one per tag): `IT_CODE=ORG, ITM_PCS=2, ITM_GWT=ITM_NWT=15.5, ITM_TOUCH=91.6, ITM_FINE=14.198, LBR_TYPE=G, LBR_RATE=100, LBR_AMT=1550, ITM_RATE=6000, ITM_AMT=85188, TOT_AMT=NET_AMT=86738, WITH_STOCK=N, PR_CODE=OR, RATE_WITH=F, VCH_TYPE=TGLPR, INOUT_TYPE=I, ENTRY_TYPE=P, BOOK_NAME=PURCHASE`; `WITH_STOCK` source `:13149-13168`: when the WthStk column is shown (Lite) the cell value is saved (blank = Y), so the default N saves N; when the column is hidden the value is N if the first tag row has a TagNo and Y otherwise.
- `BAR_DETL` 2 rows (`:13335-13420`): `TAG_NO, TBL_CODE=001 (Counter), IT_CODE, ITM_PCS, ITM_GWT, ITM_NWT, ITM_FINE=NetWt (10 / 5.5), KR_NET_WT, KR_FINE (same), LBR_RATE, LBR_TYPE=G, LBR_AMT (1000 / 550), TAG_SRNO (4 / 5), VCH_SRNO (100612000004 / 100312000005), TAG_TYPE=G, PR_CODE=OR, RATE_TYPE=G, IT_TYPE=G, STK_DATE=voucher date, SL_TYPE=N`; no touch, rate or amount.
- `MAIN_STOCK` 2 rows (via `Ac_Stock`): `TAG_NO, TBL_CODE=001, TR_TYPE=P, ITM_SIGN=+, ITM_QTY=1, ITM_PCS=1, ITM_GWT, ITM_NWT, ITM_FINE (10 / 5.5), KR_NWT, KR_FINE, LBR_RATE, LBR_AMT, VCH_SRNO as BAR_DETL, SR_NO=2 (item line), ISR_NO 1 / 2`.
- `SRNO_MAST`: one row per tag (`TAG_SRNO 000004 / 000005`, `VCH_SRNO`, `TAG_NO`, `IT_CODE=ORG`; `:13455-13460`).
- `AC_DATA` 3 rows (all `BILL_NO=C2T1`): party `000206` Cr 89340 (`LD_CODE=00008`), purchase `00008` Dr 86738, GST `00085` Dr 2602.14. `TAX_DATA` 2 rows (SGST 1.5 % and CGST 1.5 %, `NET_AMT=86738`, `TAX_AMT=1301.07`, `TOT_AMT=89340`). `ROJ_MEL_DATA` per `Purc_Rojmel`.
- Edit (Vch No F1 list > pick > change > Save): deletes this voucher's `BAR_DETL` rows and writes them again (`:13298`); delete: refuses with `You Cant Delete This Voucher Because  Tag Use in Sales Transection....` when a tag is already sold, otherwise asks `Are You Sure To Delete This Voucher now?` then `Delete Success.` (`:13824-13890`); delete also removes `SRNO_MAST` rows (`:13871`).

## 6. Return of a purchased tag (`TR_PURC_RTN`, book `Purchase Return Gold` 048)
Typing TagNo `ORG00004` in the return grid and Enter fills ItCode, ItName, Counter 001, Pcs 1, GrWt 10, NetWt 10, Touch 0.00, Fine 10, LType G, LRate 100 (LAmt 1000). With Rate 6000: ItAmt 60000 (Fine 10 x 6000), Total 61000, no tax on this book. `PR_DETL` carries `TAG_NO, TBL_CODE, WITH_STOCK=Y, VCH_SRNO` of the purchase; `MAIN_STOCK` `TR_TYPE=O, ITM_SIGN=-`; the tag's `BAR_DETL` row stays. No original purchase voucher is needed.

## 7. Edition branches
Lite runs everything above. Pro-only or registration-only: year-series tag numbers (one customer's registration + software type P), random tags, repeat tags, `UAE`/one customer's registration ledger variants. Hallmark purchase has its own form (`TR_PURC_HM`).
