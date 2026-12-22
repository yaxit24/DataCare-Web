# Win(2) fix verification, round 8 + desktop answers 1-10 (22 Dec 2026)

Lab web built from `main` **ef898c6f** (contains #528-#537 since round 7's bc92b8f8). Lanes: V15 (web re-test at
1366x768) and D4 (the Mac's ten desktop questions on issue #480, live Lite NextDm + source). Also on #480: the cutover
inventory run (R24, R25 restored copies, lab NextMain; reports posted there, totals only).
Earlier rounds: [5](WIN2-VERIFY-5.md), [6](WIN2-VERIFY-7.md), [7](WIN2-VERIFY-8.md).

## Summary

- **V15:** B264, U292, U273 **PASS**; B265 **PASS for SL_ROW_CHANGE N** (Y not testable in the GUI on the one lab
  company); B258 no regression; #537 Contra PASS, Purchase Return rows / legs / stock as expected. New: B266 (medium,
  Wh Sales Fine keeps a blanked ghat), U293, U294 (Purchase Return import cursor and ItName).
- **D4 (desktop):** SAL-040 cursor goes to stone ItCode; SRT-131 MRP tag returns as LBR_AMT = MRP, ITM_MRP 0; PRT-104
  the desktop drops the money of imported lines after the first (row 2 NET_AMT 0; `CommPassTotal(R)` ignores R);
  SOR-121 K labour saves LBR_RATE 0 (divides by 1000 twice); WHS-303 loose TAG_GWT / TAG_NWT 10 / 10; PUR-284 Print
  closing balance 0.00 by source; PUR-285 `-500.00` + `Dr`. Bill printing fails on the lab laptop (Crystal
  0x800A5023 / 0x800A501E), so SAL-676 layout is read from the report XML. SRT-132 and Q10 blocked (no touch / Lbr%
  data without a setting change). The desktop bugs (PRT-104, SOR-121, PUR-284, SRT-131) are recorded as measured; the
  Mac decides copy or keep.

## New plan rows

- [ ] B266 | **Wh Sales: the walk blanks a tag's hidden GhtWt but the saved Fine keeps it; the desktop works the Fine out again** (V15-01): desktop blanks GhtWt (TR_WH_SALE.cs NextDm :8418) and recomputes Fine = (NetWt + GhtWt) x (Touch + West%) / 100 (:9336-9373), giving 0.060 for the V15 tag (source; no lab desktop tag has a ghat); web RATE_CUT_ISU 00017 saves ITM_GHT_WT 0, ITM_FINE 0.061. The screen's `withoutHiddenCells` drops the fine only when `storedFine` is set, so the API's `walkHiddenIssueCells` never sees the ghat. 
- [ ] U293 | **Purchase Return: after the import the cursor stays in Orig Voucher; the desktop ends in the party (AcCode)** (V15-02): `TR_KR_ISU.cs` ~:6983-6990 `tAcCode.Focus()`. 
- [ ] U294 | **Purchase Return: imported rows show an empty ItName; the desktop fills it from ITEM_MAST** (V15-03): `TR_KR_ISU.cs:6923`; the web save still stores IT_DESC. 

## Lane V15 (web re-test)

## VERIFY-V15 (Win(2) fix verification round 8, lane V15; web main ef898c6f, company 01, location 01, year 2026-27, 1366x768)

Test data: party `V15 RAMESH` (web 100228, Party master, `Data Are Saved.`). Drivers: `lanes\V15\`. Desktop behaviour from
the findings on file (D3 in WIN2-VERIFY-8, D2, VERIFY-V14, REALDATA-R4) and the source lines cited; the desktop lock was
not taken (lane D4 holds the desktop; no row needed a new desktop run). Fixing commits: a67c40c2 (#535), 7fe1e523 (#536),
ef898c6f (#537).

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| B264 Sales Order: flagged order delete, adjusted order edit-save, sale edit after | #535 (a67c40c2) | PASS | **Adjusted order, edit-save:** Sales Order SOR (lanes\V15\so.mjs) V15 RAMESH, Ref V15O1, untagged ORG 1 pc / 2 g / RtFix N / ItRate 6000 / LType G / LbrRate 100, Upi/Cash advance 1000 (D3's order 020/00005 figures): `Sales order #10 saved — total ₹12,200`; SL_ORD_DETL flags N/N/N; SL_ORD_ADJ SOR/00010 `+` 1000. Sale SL (sl.mjs) Ref V15S1, untagged ORG 2 g 6000 / 100, Ord No (advance) 00010, Order Amt 1000: `Saved — Voucher #19`, SL_ORD_ADJ SL/00019 `-` 1000. Sales Order, Order number 00010, Load order (soedit.mjs): loads editable with **no warning**, Ref V15O1 -> V15O1E, Alt+S: **`Sales order #10 updated — total ₹12,200`** (PUT 200). Rows: SL_ORD_DATA BILL_NO V15O1E, NET 12200, ADV 1000, DETL 1 row; SL_ORD_ADJ order `+` 1000 rewritten, **sale `-` 1000 untouched** = D3 4b (020/00005 D3O1 -> D3O1E, Print Menu, ADJ both rows as before; TR_SALE_ORD.cs:8925-9060, :9475-9477). **Sale edit after the order edit** (sledit.mjs): SL 00019 Load (`Loaded #00019`, Ord No 00010 shown), Ref -> V15S1E, Alt+S `Saved — Voucher #19` (PUT 200), no error; SL_ORD_ADJ SL `-` 1000 + SOR `+` 1000; AC_DATA SL/00019 party Dr 12,566 / SALES Cr 12,200 / GST Cr 366, and the order advance pair party Cr 1,000 / CASH Dr 1,000 kept. **Adjusted order delete** (del.mjs): `Are You Sure To Delete This Voucher now?` Yes, **`Delete Success.`** (DELETE 200); SL_ORD_DATA / DETL / AC_DATA SOR/00010 0 rows, the order's `+` row gone, **sale `-` 1000 kept**; DELETE_DATA SOR/00010 V15 RAMESH VCH_VAL_CR 1000 (= D3 4a). **Sale edit after the order delete**: SL 00019 Load, Ref -> V15S1F, Alt+S `Saved — Voucher #19` (PUT 200, no `sales order #00010 not found`); SL_ORD_ADJ SL/00019 `-` 1000 (ORD_DBCD SOR, ORD_YRCD 2026-2027) kept, NET 12,200. **Flagged order** (flags cannot be made on the live Lite desktop, D3 4a; the web can, so tested): new order V15O2 (same figures, saved as SOR 00010, number reused), Only Tag Entry TGN 00004 (ote2.mjs) one tag ORG100040 ORG 1 pc / 2 g / LbrRate 100 with the row's more fields Ord No 00010, Ord Srno 1, Ord Yrcd 2026-2027, Ord Dbcd SOR: `Saved — voucher #4 · 1 tag(s)`, SL_ORD_DETL **TAG_GEN Y** (TAG_SALE N, DESIGN_ISU N). Order 00010 Load: no warning, Ref V15O2 -> V15O2E, Alt+S `Sales order #10 updated — total ₹12,200` (PUT 200); Delete: `Are You Sure To Delete This Voucher now?` Yes, **`Delete Success.`** (DELETE 200), SL_ORD_DATA / DETL / AC_DATA 0 rows. Desktop: the delete reads no flag (TR_SALE_ORD.cs:9663-9692), refuses only a col-70 `Y` tag already in SL_DETL (:9690). TAG_SALE / DESIGN_ISU flagged lines not produced (same code path: the delete and the Sales Order save no longer call `assertOrderUnconsumedTx`, salesOrder.ts runSalesOrderEditTx / runSalesOrderCancelTx; tests `salesOrderAdvanceAdj.db.test.ts`, `orderSessionCommands.db.test.ts`). | [`V-B264-web.png`](../evidence/verify/V-B264-web.png), [`V-B264-order-saved-web.png`](../evidence/verify/V-B264-order-saved-web.png), [`V-B264-sale-saved-web.png`](../evidence/verify/V-B264-sale-saved-web.png), [`V-B264-edit-loaded-web.png`](../evidence/verify/V-B264-edit-loaded-web.png), [`V-B264-edit-saved-web.png`](../evidence/verify/V-B264-edit-saved-web.png), [`V-B264-saleedit1-saved-web.png`](../evidence/verify/V-B264-saleedit1-saved-web.png), [`V-B264-orderdel-web.png`](../evidence/verify/V-B264-orderdel-web.png), [`V-B264-saleedit2-saved-web.png`](../evidence/verify/V-B264-saleedit2-saved-web.png), [`V-B264-tagord-filled-web.png`](../evidence/verify/V-B264-tagord-filled-web.png), [`V-B264-tagord-saved-web.png`](../evidence/verify/V-B264-tagord-saved-web.png), [`V-B264-flagedit-loaded-web.png`](../evidence/verify/V-B264-flagedit-loaded-web.png), [`V-B264-flagedit-saved-web.png`](../evidence/verify/V-B264-flagedit-saved-web.png), [`V-B264-flagdel-web.png`](../evidence/verify/V-B264-flagdel-web.png); desktop [`D3-s5-editsave.png`](../evidence/desktop/D3-s5-editsave.png), [`D3-s5-deleted.png`](../evidence/desktop/D3-s5-deleted.png) |
| B265 Sales / Wh Sales hidden cells and SL_ROW_CHANGE | #535 (a67c40c2) | PASS for N (GUI); Y: BLOCKED-in-GUI, code and tests read | **N (main company, CO_SET.SL_ROW_CHANGE `N`, not changed):** four V15 tags from Only Tag Entry TGN 00005 (ote3.mjs; the Lite tag grid has no Lbr% / Touch cell, so the non-zero hidden values are set through the row's more fields): ORG100041-44, ORG 1 pc / 3 g, LType G, LbrRate 100, **Style RING, West% 2, GhtWt 0.05** (BAR_DETL ITM_FINE 0.061). **Sales** SL (slN.mjs) V15 RAMESH, Ref V15N1: row 1 `ORG100041` (an earlier row once row 2 is filled) and row 2 `ORG100042` (the last row): each pick leaves the cursor on Item of the same row, **no row is added**, and the Enter walk is Item > Print Name > Design > Size > HuId > Pcs > Gross > Stone ItCode > Net Wt > Rate > LType > Making/g > LbrAmt > Oth Amt > Tot Amt > Tax% > Net Amt > next Tag (17 Enters, no hidden-cell stop), as D3's desktop walk ([`D3-s1-rowdone.png`](../evidence/desktop/D3-s1-rowdone.png)). Row: Rate blank, LType G, Making/g 100, Tot Amt 300. Save `Saved — Voucher #20` (Taxable 600, Tax 18, Total 618). SL_DETL SL/00020, **both rows**: ITM_STYLE '', ITM_WEST_PRC 0, ITM_GHT_WT 0, ITM_GHT_PRC 0, ITM_TOUCH 0, BAG_WT 0, **ITM_FINE 3.000 = NetWt** (hidden fine worked out again without the ghat), LBR_PRC 0, GHT_AMT 0, DISC_PRC 0, ITM_LOT '', EMP_CODE 001, RATE_WITH N, TBL_CODE 001, LBR_TYPE G, LBR_RATE 100, LBR_AMT 300, NET 300. Desktop N (D3 Q1, 026/00008 ORG00009 5 g: ITM_LOT '', LBR_PRC 0, LBR_TYPE G, LBR_RATE 100, LBR_AMT 500, GHT_AMT 0, DISC 0/0, EMP_CODE 001, RATE_WITH N; D2 for Style / West% / Ght: blanked; TR_SALE.cs:12720-12733, :9214-9240): same. **Wh Sales** (whN.mjs) V15 RAMESH: Issue line 1 `ORG100043`, line 2 `ORG100044` (last): no row added, walk ItCode > Pcs > GrWt > OthWt > NetWt > Touch > West% > ItRate > Rate per > OthAmt > next TagNo (no LType / LbrRate / LbrAmt cell); `Saved voucher 00017`. RATE_CUT_ISU 00017 both rows: **LBR_TYPE '', LBR_RATE 0, LBR_AMT 0**, ITM_GHT_WT 0, ITM_STYLE '', BAG_WT 0, NET 0 = D3 Q3 (034/00004 ORG00010: LBR_TYPE '', LBR_RATE 0, LBR_AMT 0; TR_WH_SALE.cs:10702, NextDm :8418). But ITM_FINE **0.061** with the ghat blanked: see V15-01 (not from #535). **Y:** the lab has only tenant `default`, company 01 (`SELECT DISTINCT tenant_id, "CO_CODE" FROM "CO_SET"` = 1 row), whose settings may not be changed, so the Y half was not run in the GUI. Code on main: API `saleRowChange.ts` (only an exact `Y`), `saleLiteMrp.ts walkLiteMrpLinesTx` (Y: tag lines not walked, a hidden Mrp prices the row; untagged lines walked), `wholesaleLineDefaults.ts:114-124` (Y: tag lines not walked); screens `lib/saleLiteMrp.ts saleTagOpensRow / saleRowsWithTag` (Y on the last row: tag cells kept, a blank row added, cursor to the next TagNo; an earlier row walked), `WholesaleVoucherForm.tsx opensRow` + `lib/wholesaleVoucher.ts pickedTagLine` (same for Wh Sales); `/sales/entry-helps` and `/wholesale-sales/entry-helps` return `rowChange`. Desktop: TR_SALE.cs:12720-12733 (NextDm :12588), TR_WH_SALE.cs:11007-11021 (NextDm :10988). Tests on main: `saleLiteMrp.routes.db.test.ts` (B265: only exact Y skips; Y tag keeps Touch/West/Ght/Style, ledger follows; Y MRP tag ITM_MRP 25000 prices the row; Y untagged line walked), `wholesaleHiddenCells.routes.db.test.ts` (N '' / 0 / 0, Y G / 100 / 550, +550 on the party; Y ghat fine 5.161; Y loose row walked), browser `sales-invoice b265.row-change-keeps-tag-cells` and `wholesale-sale b265.row-change-keeps-tag-labour` (last row kept + new row + cursor in the next TagNo; tag picked again on row 1 walked). Read only, not run. | [`V-B265-web.png`](../evidence/verify/V-B265-web.png), [`V-B265-tags-saved-web.png`](../evidence/verify/V-B265-tags-saved-web.png), [`V-B265-sl-pick1-web.png`](../evidence/verify/V-B265-sl-pick1-web.png), [`V-B265-sl-pick2-web.png`](../evidence/verify/V-B265-sl-pick2-web.png), [`V-B265-sl-filled-web.png`](../evidence/verify/V-B265-sl-filled-web.png), [`V-B265-sl-saved-web.png`](../evidence/verify/V-B265-sl-saved-web.png), [`V-B265-wh-pick1-web.png`](../evidence/verify/V-B265-wh-pick1-web.png), [`V-B265-wh-pick2-web.png`](../evidence/verify/V-B265-wh-pick2-web.png), [`V-B265-wh-filled-web.png`](../evidence/verify/V-B265-wh-filled-web.png), [`V-B265-wh-saved-web.png`](../evidence/verify/V-B265-wh-saved-web.png); desktop [`D3-s1-rowdone.png`](../evidence/desktop/D3-s1-rowdone.png), [`D3-s2-rowdone.png`](../evidence/desktop/D3-s2-rowdone.png) |
| B258 Wh Sales LType (no regression from #535) | #535 (a67c40c2) | PASS (as recorded) | Same Wh Sales 00017 as B265: with the lab's N the tag LType G is blanked (LBR_TYPE '', LBR_RATE 0, LBR_AMT 0), as D3 measured on the desktop with N (034/00004) and as V14 / round 7 recorded it; the real-data `N` kept by the desktop is the Y path, now B265 (code and tests above). No change in the N behaviour from #535. | [`V-B265-wh-saved-web.png`](../evidence/verify/V-B265-wh-saved-web.png), [`D3-s2-rowdone.png`](../evidence/desktop/D3-s2-rowdone.png) |
| U292 Company: cursor in Co Name after Cancel | #535 (a67c40c2) | PASS | `/masters/companies` (u292.mjs; nothing saved, no request sent): open = focus `company-CO_NAME`; typed `V15 TYPED`; **Cancel (click): Co Name blank, focus `company-CO_NAME` at 0.6 s and 3 s**; a typed `X` lands in Co Name; **Alt+C** clears it again and focus stays in Co Name. Desktop: CLEAR_DATA ends with `tCoName.Focus()` (MS_COMPANY.cs:6641-6650 -> :5633-5704). | [`V-U292-web.png`](../evidence/verify/V-U292-web.png), [`V-U292-altc-web.png`](../evidence/verify/V-U292-altc-web.png), [`Q-company-1-desk.png`](../evidence/finalqa/Q-company-1-desk.png) |
| U273 Company opens blank (no regression) | #508, #535 | PASS (open, as V14) | Same run: opens in add mode, **Co Code 02**, all boxes blank, Work Type Retail, Metal Type Gold, Report Hader Company, Edit / Delete off, list row `01 Demo Jeweller (Current)`, focus Co Name (V14: same). With U292 the V14 PARTIAL (cursor after Cancel) is closed. | [`V-U273-open-web.png`](../evidence/verify/V-U273-open-web.png), [`V-U292-web.png`](../evidence/verify/V-U292-web.png), [`Q-company-1-desk.png`](../evidence/finalqa/Q-company-1-desk.png) |
| #537 spot check: Purchase Return with import of a two-line purchase | #537 (ef898c6f) | PASS (rows), 2 low screen findings (V15-02, V15-03); PRT-104 still open | Purchase 041 (pur.mjs) V15 RAMESH, Ref V15P1, two untagged ORG lines, WthStk Y: 1 / 3 g / 92 / 6000 / G 120 and 1 / 2 g / 92 / 6000 / G 120: `Saved — Voucher #24` (PR_DETL ITM_AMT 16,560 / 11,040, LBR_AMT 360 / 240, NET 16,920 / 11,280; PR_DATA NET 28,200, tax 846). Purchase Return PRT (prt.mjs): Orig Purchase Year 2026-2027, Orig Purchase Book `041 — Gold Purchase Tax`, Orig Voucher `00024` Enter: supplier 100228 V15 RAMESH filled, then **`All Item In This Voucher Import?`** (Yes); grid row 1 ORG 1 / 3.000 / 3.000 / 92.00 / Fine 2.760 / 6000.00 / 16560.00 / G / 120.00 / 360.00 / Net 16920.00, row 2 ORG 1 / 2.000 / 2.000 / 92.00 / 1.840 / 6000.00 / 11040.00 / G / 120.00 / 240.00 / **Net 11280.00**; totals 2 / 5.000 / 5.000 / 4.600 / 27,600 / 600 / 28,200; Tax 10 GST 3% (PRT is a T book) 846, Total 29,046. No grid edit, Alt+S: `Return saved — Voucher #9 · debited supplier ₹29,046` (POST 201). PR_DETL PRT/00009: both lines with the purchase's figures (ITM_RATE 6000, ITM_AMT 16560 / 11040, LBR G 120, 360 / 240, NET 16920 / 11280, FINE 2.760 / 1.840, IT_DESC `GOLD ORNAMETNS`, RATE_TYPE G, ENTRY_TYPE P, WITH_STOCK Y, TAG_NO N); PR_DATA NET 28,200, TAX 846 (3 %, code 10); AC_DATA party Dr 29,046 / PURCHASE Cr 28,200 / GSTINPUT Cr 846; MAIN_STOCK two `-` rows 3.000 / 2.760 and 2.000 / 1.840 (KR_NWT / KR_FINE filled). Desktop source: import copies cols 2-45 from PR_DETL (TR_KR_ISU.cs:6918-6981, IT_NAME col 3 from ITEM_MAST :6923, Rate 24, ItAmt 25, LType 26, LRate 27, LAmt 28, OthAmt 16, Fine 15), calls `CommPassTotal(R)` (:6979), whose body works on `mSG.Row` (NextDm :3855-3900), and does not copy NetAmt col 29; the save stores col 29 as NET_AMT (:5207). So whether the desktop saves row 2 NET_AMT 11,280 or 0 without a walk is exactly the open **PRT-104 (ASK-WIN)** in `docs/parity/functions/purchase-return.md`; the web saves 11,280 (copied sum, `lib/purchaseReturnForm.ts:465-468`). Not measured here (desktop held by D4); recorded, not filed. | [`V-537-pur-filled-web.png`](../evidence/verify/V-537-pur-filled-web.png), [`V-537-pur-saved-web.png`](../evidence/verify/V-537-pur-saved-web.png), [`V-537-prt-imported-web.png`](../evidence/verify/V-537-prt-imported-web.png), [`V-537-prt-saved-web.png`](../evidence/verify/V-537-prt-saved-web.png) |
| #537 spot check: Contra (book direction) | #537 (ef898c6f) | PASS | BOOK_DATA: web `CON` Contra is now **BOOK_INOUT O** (CUR_USE Y), as desktop `017 Contra Entry` O (`214 Contra Entry 1` I, CUR_USE N). Contra (contra.mjs, QA-Q3's script): Vch 00007, 22/12/2026, Dr/Cr DR, Account `BANK` (Name BANK A/C), narration `v15 contra to bank`, Enter **stops on CrAmt 0.00** then Amount 5000 (Q3-05 flow), row 2 `CASH` (CASH ON HAND), `v15 contra cash`, CrAmt 5000, DrAmt, next row; Alt+S `Contra posted — Voucher #7`, Voucher No 00008 next. CONTRA_DATA CON/00007: SR 1 CASH Cr 5000 LDR_TYPE 0, SR 2 BANK Dr 5000 LDR_TYPE 1, INOUT_TYPE O, ENTRY_TYPE J; **AC_DATA two legs** CASH Cr 5,000 (IT_DESC V15 CONTRA CASH), BANK Dr 5,000 (V15 CONTRA TO BANK), BOOK_NAME CONTRA, SIGN ''; ROJ_MEL 2 rows. Desktop 017/00004 (QA-Q3): CONTRA_DATA SR 1 00001 CASH Cr 5000 LDR_TYPE 0, SR 2 00075 BANK Dr 5000 LDR_TYPE 1, INOUT O, ENTRY J; AC_DATA 00001 Cr 5000 / 00075 Dr 5000, BOOK_NAME CONTRA, SIGN '', IT_DESC = the row's narration (Contra_Ledr, Ac_Ledr.cs:840-845: `MAIN_BOOK 'CONTRA' AND BOOK_INOUT 'O'`, legs from CONTRA_DATA, IT_DESC A.IT_DESC). Same; VCH_TYPE is each app's book short name (desktop JV, web CON). The C8 / QA-Q3 "no AC_DATA on the web" difference is gone. | [`V-537-contra-row1-web.png`](../evidence/verify/V-537-contra-row1-web.png), [`V-537-contra-row2-web.png`](../evidence/verify/V-537-contra-row2-web.png), [`V-537-contra-ready-web.png`](../evidence/verify/V-537-contra-ready-web.png), [`V-537-contra-saved-web.png`](../evidence/verify/V-537-contra-saved-web.png), [`Q-contra-5-desk.png`](../evidence/finalqa/Q-contra-5-desk.png) |
| #536 spot check: HuId menu | #536 (7fe1e523) | PASS (open only) | `/reports/huid` opens for admin (focus From, no overflow, no console error). Year-change fine balances not exercised (lab rule: no Year Create / Balance TrFr). | [`V-536-huid-web.png`](../evidence/verify/V-536-huid-web.png) |

##### V15-01 [B] Wh Sales — a tag's ghat weight is blanked by the walk but the Fine keeps it
- Severity: medium (fine weight of a wholesale bill: party metal balance and stock fine; small per tag, grows with the ghat)
- Scenario (exact, repeatable): web Only Tag Entry (TGN), Stock Item Code ORG, row ORG 1 pc / Gross 3 / LbrRate 100, row's more fields West Pct 2, Itm Style RING, Ght Wt 0.05, Save (tag ORG100043: BAR_DETL ITM_NWT 3, ITM_GHT_WT 0.05, ITM_WEST_PRC 2, ITM_TOUCH 0, ITM_FINE 0.061). Wh Sales, party V15 RAMESH, Issue line 1 TagNo `ORG100043` Enter, Enter through the row to the next TagNo (ItCode, Pcs, GrWt, OthWt, NetWt, Touch, West%, ItRate, Rate per, OthAmt), Save. Company 01: COL_MAST WH_ISU `GhtWt` N, `Ght%` N; CO_SET SL_ROW_CHANGE N.
- Desktop (expected, source; not run because no lab desktop tag has a ghat): the pick fills NetWt col 17 = 3, Ght% 18, GhtWt 19 = 0.05 and their shadows 71 = 3 / 73 = 0.05, West% 21 = 2, Fine 26 = tag ITM_FINE 0.061 (NextDm `TR_WH_SALE.cs:10643-10681`). The Enter walk NetWt 17 -> Touch 20 crosses the hidden Ght% / GhtWt, and `MSG_EnterCell` blanks them (NextDm `:8418-8429`, exempt only cols 5/6/9). Leaving Touch (col 20) calls `CommPassTotal` (`:8670-8700`), which sees NetWt + GhtWt (3 + 0) differ from 71 + 73 (3.05) and works the Fine out again: `(col17 + col19) × (col20 + col21) / 100 - col24 + col25` = (3 + 0) × (0 + 2) / 100 = **0.060** (`:9336-9373`). The save writes col 19 and col 26: ITM_GHT_WT 0, **ITM_FINE 0.060**. The web's own comment says the same (`wholesaleHiddenCells.ts:129-131`: "works the fine out again without it").
- Web (actual): the row shows Fine 0.061 right after the pick and after the walk; RATE_CUT_ISU 00017 SR 1 and SR 2 (ORG100043, ORG100044): ITM_NWT 3.000, **ITM_GHT_WT 0.000, ITM_WEST_PRC 2, ITM_FINE 0.061**. The screen blanks GhtWt (`lib/wholesaleVoucher.ts withoutHiddenCells`, `:639-666`) but drops the fine only when `storedFine` is filled (`ghatGone ... && filled(line.storedFine)`), which a fresh tag pick does not set; the request then carries ghtWt 0 and the tag's fine, so the API's `walkHiddenIssueCells` (`apps/api/src/modules/sales/wholesaleHiddenCells.ts:148-153`) sees no ghat to remove (`hadGhat` false) and keeps 0.061.
- Evidence: [`V-B265-wh-pick1-web.png`](../evidence/verify/V-B265-wh-pick1-web.png), [`V-B265-wh-filled-web.png`](../evidence/verify/V-B265-wh-filled-web.png), [`V-B265-wh-saved-web.png`](../evidence/verify/V-B265-wh-saved-web.png); SQL `SELECT "TAG_NO","ITM_NWT","ITM_GHT_WT","ITM_WEST_PRC","ITM_FINE" FROM "RATE_CUT_ISU" WHERE ... "VCH_NO"='00017'` -> 3.000 / 0.000 / 2 / 0.061 twice; BAR_DETL ORG100043 ITM_FINE 0.061.
- Edition check: Lite Wh Sales (WH_ISU columns of the installer company hide Ght% / GhtWt; no MsSoftType branch in MSG_EnterCell / CommPassTotal). With SL_ROW_CHANGE Y on the last row the walk is skipped and 0.061 with GhtWt 0.05 is right (B265); this is the N path and a Y earlier row.
- Needed: when the walk blanks a non-zero tag ghat on Wh Sales (N, or Y on an earlier row), work the Fine out again from NetWt with ghat 0: (NetWt + 0) × (Touch + West% or FixWst%) / 100 - LessWt + HmFine, here 0.060; ItAmt as the web already keeps it. Why: the fine billed to the party and taken out of stock must match the weight left on the row.
- Fix hint: `web/apps/web/lib/wholesaleVoucher.ts` `withoutHiddenCells` (drop the fine when the ghat goes even without `storedFine`, or recompute it), or let the API detect a picked tag's ghat from BAR_DETL in `wholesaleHiddenCells.ts`.
- How to verify: the scenario above; the row shows Fine 0.060 after the pick/walk and RATE_CUT_ISU ITM_GHT_WT 0, ITM_FINE 0.060 (party fine leg 0.060). A desktop run with a ghat tag would settle it as measured.
- Plan check: B248 / B258 / B265 (labour, LType, SL_ROW_CHANGE) do not cover the fine; PRT-257 is Purchase Return. New.

##### V15-02 [U] Purchase Return — after the import the cursor stays in Orig Voucher; the desktop puts it in the party code
- Severity: low
- Scenario: Purchase Return, Orig Purchase Year 2026-2027, Book 041, Orig Voucher 00024, Enter, `All Item In This Voucher Import?` Yes.
- Desktop (expected): `tConsiNo_KeyDown` ends with `tAcCode.Focus()` after the import (and after No) (`TR_KR_ISU.cs:6983-6990`), so the operator confirms the supplier with Enter and walks on.
- Web (actual): focus stays in `Original purchase voucher` (00024) after the Yes (`prt.mjs` prints `focus INPUT[text] Original purchase voucher = 00024`); `purchase-return/page.tsx importPurchase` (:388-415) sets no focus.
- Evidence: [`V-537-prt-imported-web.png`](../evidence/verify/V-537-prt-imported-web.png).
- Edition check: no edition branch in tConsiNo_KeyDown.
- Needed: after the import (Yes or No) focus the Supplier (AC_CODE) box. Why: keyboard speed.
- Fix hint: `importPurchase`: focus the supplier input in `finally` when the lookup found the bill.
- How to verify: the scenario; focus on Supplier (AC_CODE) = 100228.
- Plan check: PRT-024/025/026 cover the question, supplier and Ref No, not the cursor; G100 was the question. New.

##### V15-03 [U] Purchase Return — imported rows show an empty ItName
- Severity: low (screen only; the save writes IT_DESC `GOLD ORNAMETNS` from the item)
- Scenario: as V15-02.
- Desktop (expected): the import fills col 3 ItName with ITEM_MAST.IT_NAME (`TR_KR_ISU.cs:6923`, query `SELECT A.*,B.IT_NAME ... LEFT JOIN ITEM_MAST` :6889).
- Web (actual): ItName cells of both imported rows are blank ([`V-537-prt-imported-web.png`](../evidence/verify/V-537-prt-imported-web.png)); `lib/purchaseReturnForm.ts linesFromPurchase` takes `view.itemName || view.itDesc`, and the purchase view of a web purchase (PR_DETL IT_DESC '' on 041/00024) gives neither. PR_DETL of the return holds IT_DESC `GOLD ORNAMETNS` (filled at save).
- Evidence: [`V-537-prt-imported-web.png`](../evidence/verify/V-537-prt-imported-web.png); SQL PR_DETL 041/00024 IT_DESC '' x2, PRT/00009 IT_DESC `GOLD ORNAMETNS` x2.
- Edition check: no branch.
- Needed: the imported row shows the item's name (ITEM_MAST.IT_NAME) as on the desktop. Why: the operator checks the lines before saving.
- Fix hint: return the item name with the purchase lines (`GET /purchases/:no`) or look it up in `linesFromPurchase`.
- How to verify: the scenario; ItName `GOLD ORNAMETNS` on both rows.
- Plan check: PRT-102 lists item, tag, serial... (copied) but not the name; new.

#### Observations (not filed)
- Web order numbers are reused after a delete (as V14 saw for sales): my deleted SOR 00010 (V15O1) and the next order V15O2 got the same number, so the sale SL/00019's kept `-` 1000 row (ORD_NO 00010, the deleted order) now names the new, unrelated order 00010 too. Its screen still showed Panding 11,200 (advance only), and it was deleted later, so no effect was seen; whether the desktop also reuses a deleted order number was not measured (D3 never deleted the last order before saving another).
- Only Tag Entry on Lite shows a long "more fields" block per row (karigar, MFG, ORD, hallmark...). Used here to make test tags; not compared with the Lite desktop tag grid (not in my rows).
- [`V-U273-open-web.png`](../evidence/verify/V-U273-open-web.png) was rewritten by my run (same file name as V14's, same open state).
- Lab: one Playwright run printed `401` / `403` console errors at the start (session refresh, then `Failed to load resource 403`); the page then worked; no browser left behind.

#### Data created (web, company 01, 2026-27)
Party V15 RAMESH 100228. Sales Order SOR/00010 V15O1 (edited V15O1E, deleted), SOR/00010 V15O2 (edited V15O2E, deleted). Sale SL/00019 (V15S1 -> V15S1E -> V15S1F, untagged ORG 2 g, keeps SL_ORD_ADJ `-` 1000 for the deleted order). Only Tag Entry TGN 00004 (ORG100040, ORD link to the deleted order) and TGN 00005 (ORG100041-ORG100044). Sale SL/00020 (ORG100041, ORG100042). Wh Sales 00017 (ORG100043, ORG100044). Purchase 041/00024 (V15P1, two lines). Purchase Return PRT/00009 (import of 041/00024). Contra CON/00007 (BANK Dr / CASH Cr 5,000). In stock: ORG100040.

#### Coverage
| Row | Checks done | Not done / why |
|---|---|---|
| B264 | adjusted order edit-save (message, rows, ADJ both signs), sale edit after the order edit and after its delete, adjusted order delete (messages, rows, DELETE_DATA), TAG_GEN flagged order edit and delete | TAG_SALE / DESIGN_ISU flagged lines not produced (same code path); desktop not re-run (D3 on file) |
| B265 | N: Sales and Wh Sales, earlier and last row, Enter walk, SL_DETL / RATE_CUT_ISU hidden cells | Y not run in the GUI: only one tenant / company (default / 01) and its settings must not change; code and tests read, not executed; the desktop Y path "operator walks back into a kept row" not modelled on the web (not checked) |
| B258 | N result unchanged | Y = B265 |
| U292 / U273 | open, Cancel by click and Alt+C, typing after Cancel | — |
| #537 | Purchase Return import + save rows, legs, stock; Contra book direction and legs | PRT-104 desktop measurement (desktop busy); return print |
| #536 | HuId report opens | year change (lab rule) |

Desktop lock never taken; nothing sent to NextDm.

## Lane D4 (desktop answers)

## D4: desktop answers for the Mac (SAL-040, SAL-676, SRT-131/132, PRT-104, SOR-121, PUR-284/285, WHS-303, SL_ROW_CHANGE N tag Lbr%)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, voucher dates typed 15/12/2023. Lane D4, 22 Dec 2026.
Source authority: `unified/src/csharp/DataCareNext/` (Jun 2026); NextDm line numbers given as "NextDm :n" (same logic unless said).
Screenshots: `evidence\desktop\D4-*.png`. SQL read-only via `scripts\sql-desktop.ps1 Next23`. Helper `lanes\D4\d.py` (copy of
D3's: full-screen shots, keys, clicks at coordinates read from my screenshots, focused element only, plus `ok <button>` that
clicks a `#32770` button). No UIA tree walk. Desktop lock: 15:05-15:29, 15:29-15:36, 15:41-15:53 (released after each).

### Short answers

| # | Question | Answer | Measured / source |
|---|---|---|---|
| 1 | SAL-040: tag without stones, Enter on GrWt | **Stone grid ItCode** (`TEXT_IDTL`, row 1 of the ItCode/ItName/Pcs/Weight/Con%/P/W/Rate/ItAmt/NetAmt grid). One more Enter on the empty stone ItCode → NetWt | measured, tag ORG00009 (no BAR_IDTL row exists for any lab tag), [`D4-s1-at-grwt.png`](../evidence/desktop/D4-s1-at-grwt.png) → [`D4-s1-after-grwt.png`](../evidence/desktop/D4-s1-after-grwt.png). `TR_SALE.cs:13088-13111` (NextDm :12960): GrWt (col 12) Enter always ends `MSG_IDTL.Row = Rows-1; MSG_IDTL.Col = 1; TEXT_IDTL.Focus()` with no "has stones" check |
| 2 | SAL-676: tax bill with discount, UPI, old gold, printed with each print file | **Printout BLOCKED** on this laptop (Crystal OCX error on View and on Print, also for Purchase); bill saved and rows read; layout answered from the report file | Bill 026/00008: Net 500, Disc 100, GST 3% 12, Total 412, Old Gold 2.000 g / 150 (via URD purchase 043/00003), Upi/Cash 100, Os 162 ([`D4-s2-before-save.png`](../evidence/desktop/D4-s2-before-save.png)). The print box `cboPrintfile` holds one file: **SalesBillA4Gst** ([`D4-s2-printfiles.png`](../evidence/desktop/D4-s2-printfiles.png)). View → `Error Found: Exception from HRESULT: 0x800A5023 Click Ok to Exit.`; Print → Microsoft Print to PDF Save-As, "Printing Page 1", then unhandled `COMException (0x800A5023)` at `Crystal.CrystalCtrl.set_Action` ← `TR_SALE.BtnPrint_Click` ([`D4-s2-printerr-details.png`](../evidence/desktop/D4-s2-printerr-details.png)), PDF 0 bytes (deleted). Layout from `SalesBillA4Gst.xml` in the Q2 section |
| 3 | SRT-131: Sales Return, MRP-25000 tag picked in the top grid, Enter through the row, save | Screen: ItRate/ItAmt blank, LbrRate blank, **LbrAmt 25000.00**, Net Amt 25000. SL_DETL: **ITM_MRP 0, LBR_RATE 0, LBR_AMT 25000, NET_AMT 25000** (LBR_TYPE G, LBR_PRC 0). Return-detail table SL_DETL_RTN: **0 rows** | measured: new tag ORG00016 (Tag Opening 000/00007, ORG 5.000 g, Mrp 25000, [`D4-s6-tagop-mrp.png`](../evidence/desktop/D4-s6-tagop-mrp.png)), Sales Return 046/00007, C1 RAMESH ([`D4-s7-srt-tag.png`](../evidence/desktop/D4-s7-srt-tag.png), [`D4-s7-srt-rowend.png`](../evidence/desktop/D4-s7-srt-rowend.png)). Pick: hidden col 23 Mrp ← BAR_DETL.ITM_MRP (`TR_SALE_RTN.cs:9073`, NextDm :8995). CommPassTotal: Mrp ≠ 0 → NetAmt(24) = Mrp, ItRate(16)/ItAmt(17)/LbrRate(20)/OthAmt(22) blanked, **LbrAmt(21) = NetAmt − OthAmt − ItAmt** (:7029-7060, NextDm :6958). Save writes ITM_MRP from col 23 (:14967, NextDm :14842), which the walk had blanked |
| 4 | SRT-132: sale with touch 92 imported in Sales Return | **BLOCKED (data)**: no Lite screen can give a tag or sale line touch 92 without a column-setting change | COL_MAST company 01: TAG_DETL `Touch` N, SALES `Touch` N, SALES RETURNE `Touch`/`West%`/`Fine` N; no SL_DETL or BAR_DETL row in Next23 has ITM_TOUCH ≠ 0 (SQL). COL_MAST is a company setting (not allowed) |
| 5 | PRT-104: Purc Rtn 048, Purc Bill = two-line purchase, Enter, Yes, grid untouched | Row 2 NetAmt **blank**, Net Amt cell **1000.00** (row 1 only; ItAmt total 1500). Saved PR_DETL SR_NO 2 **NET_AMT 0** (SR 1 1000), PR_DATA.NET_AMT **1000**; AC_DATA party Dr 1000 | measured: purchase 035/00001 (C3 SURESH, ORG 10 g × 100 = 1000, ORG 5 g × 100 = 500) → return 048/00004 ([`D4-s4-prtn-imported.png`](../evidence/desktop/D4-s4-prtn-imported.png), [`D4-s4-prtn-right.png`](../evidence/desktop/D4-s4-prtn-right.png)). Box `All Item In This Voucher Import?` → Yes. Import loop calls `CommPassTotal(DC_Main.R)` per row (`TR_KR_ISU.cs:6971`, NextDm :6900) but `CommPassTotal(int CRow)` (:3913, NextDm :3855) ignores CRow and uses `mSG.Row` (still 1) |
| 6 | SOR-121: GL→ORG, GrWt 1000, ItRate 1, LType K, LbrRate 500, Enter to row end | After LbrRate: LbrRate 500.00, **LbrAmt 500.00**, TotAmt 1500.00. After Enter on LbrAmt: **LbrRate 0.00**, LbrAmt 500.00, TotAmt 1500.00. Saved SL_ORD_DETL **LBR_RATE 0, LBR_AMT 500** (NET_AMT 1500) | measured, order 020/00004 (item ORG: no `GL` item exists on this desktop), [`D4-s5-so-lbr.png`](../evidence/desktop/D4-s5-so-lbr.png), [`D4-s5-so-rowend.png`](../evidence/desktop/D4-s5-so-rowend.png), [`D4-s5-so-rowend2.png`](../evidence/desktop/D4-s5-so-rowend2.png). CommPassTotal: LbrAmt(23) ≠ shadow col 85 → back-computes LbrRate; the K branch divides by 1000 instead of multiplying: `LbrRate = round(LbrAmt / (NetWt + GhtWt) / 1000, MsLbrRof)` = 500/1000/1000 → 0.00 (`TR_SALE_ORD.cs:6731-6783`, NextDm :6783; same at :6959) |
| 7 | PUR-284: saved 035 bill, Print, Original, Print (not View) | **No bill prints**: Print raises `Exception from HRESULT: 0x800A501E` (Crystal 20510 = invalid formula name) before any Save-As. By source the closing balance would be **0.00**: Print overwrites formula slot 1 (`ClAmt = …`) with `InVoiceType = …` | measured on 035/00001 right after Save ([`D4-s3-purc-print1.png`](../evidence/desktop/D4-s3-purc-print1.png), [`D4-s3-purc-print1-details.png`](../evidence/desktop/D4-s3-purc-print1-details.png): `TR_PURC.BtnPrint_Click` ← `BtnSave_Click`). NextDm `TR_PURC.cs:13612-13613` set `Cr[0] = "OpAmt = …"`, `Cr[1] = "ClAmt = …"`; :13657 `Cr[1] = "InVoiceType = 'ORIGINAL FOR RECIPIENT'"`. PurcBillA4.rpt (book type F) has no `InVoiceType` formula, only `InVoiceTipe` (`PurcBillA4.xml` L395) → 20510 here. If the formula existed, `ClAmt` keeps its stored text `0` (L366) → "0.00 Dr" |
| 8 | PUR-285: debit-balance supplier, 035 bill, View | **View BLOCKED** (`0x800A5023`, [`D4-s3-purc-view.png`](../evidence/desktop/D4-s3-purc-view.png)). From source + report file: **`-500.00` with `Dr` in a separate field to its right** (sign kept; zero also prints `Dr`) | supplier C3 SURESH, balance `1560.00 : Dr Amt` before the bill ([`D4-s3-purc-load.png`](../evidence/desktop/D4-s3-purc-load.png)). `MsAcBal` returns `SUM(CR_AMT-DR_AMT)` (`DC_Main.cs` NextDm :1451-1466), so a debit is negative; `OpAmt = <value "0.00">` (TR_PURC NextDm :13612); `OpAmtCrDr` = `if {@OpAmt} > 0 then 'Cr' else 'Dr'` (`PurcBillA4.xml` L399), no Abs(). The XML has no number-format attributes, so "-500.00" vs "(500.00)" is Crystal's default (leading minus), not proven |
| 9 | WHS-303: Wh Sales, loose ORG, GrWt 10.000, no TagNo | RATE_CUT_ISU **TAG_GWT 10, TAG_NWT 10** (TAG_NO `N`, ITM_GWT 10, ITM_NWT 10, ITM_FINE 10, PCS 0) | measured, Wh Sales 034/00004 (C1 RAMESH), [`D4-s8-whs-row.png`](../evidence/desktop/D4-s8-whs-row.png). The two older loose lab rows 034/00001 and 00003 also have TAG_GWT = TAG_NWT = 10. Save: `TAG_GWT = mSG[i, 98]`, `TAG_NWT = mSG[i, 99]` (`TR_WH_SALE.cs:13100-13101`, NextDm :13076-13077). I did not find which line fills cols 98/99 for a loose line (visible assignments are the tag-pick/import paths NextDm :10304-10632; no trigger, column default 0) |
| 10 | SL_ROW_CHANGE N, tag without MRP with Lbr% 10 + labour amount | **BLOCKED (data)**: Lbr% cannot be entered on any Lite tag screen (Tag Opening col 30 `Lbr%` hidden by COL_MAST TAG_DETL `Lbr%` N; the Purchase tag grid has no Lbr% column); no lab tag has LBR_PRC ≠ 0 | Source answer (Q10 section): **the Mac's reading holds when the line has an ItRate**: walk blanks Lbr% → LbrRate = ItRate × 0 / 100 = 0; LbrAmt is only recomputed when LbrRate ≠ 0, so **LbrAmt stays**; LBR_PRC saves 0. With ItRate blank/0 (what a tag pick gives on this lab) nothing is recomputed: LbrRate and LbrAmt keep the tag values, LBR_PRC saves 0 |
| 11-12 | Tag label Lable Skip / many stones | **Not run**: precondition "printing to PDF works" is not met for bills; label **View** does work ([`D4-s6-tagop-view.png`](../evidence/desktop/D4-s6-tagop-view.png), BarPrint10 preview of ORG00016: `ORG00016`, `G.5.000`, `N.5.000`, `MRP:25000`, `DATACARE SOFTECH`, barcode, `GO`) | no lab tag has stones; a multi-tag voucher with Lable Skip would add more undeletable Tag Opening data |

### Q1: SAL-040 details
Sales > Gold Tax Invoice (026), Vch 00008, date 15/12/2023, party 000203 C1 RAMESH, TagNo `ORG00009` Enter → NextImage .NET box
(known) → Continue. Row: ORG 1 pc 5.000/5.000, LType G, LbrRate 100, LbrAmt 500. Enter walk (focus measured each time):
TagNo → ItCode → Print Name (`tItDesc`) → Design → Size → HuId → Pcs → **GrWt** → Enter → **`TEXT_IDTL` (stone grid ItCode,
x 218-284, y 376)** → Enter on the empty stone cell → NetWt (x 722-788) → RtWith → ItRate → ItAmt → LType → LbrRate → LbrAmt →
OthAmt → TotAmt → Tax% → NetAmt → row 2. Same as D3's walk. Not saved (Cancel).

### Q2: SAL-676 details
Second entry of 026/00008: tag ORG00009 → Continue → clicked Disc Amt value cell, `100` Enter (Net 500, Disc 100, Tax 12 on
400, Total 412, [`D4-s2-disc.png`](../evidence/desktop/D4-s2-disc.png)); clicked Old Gold Amt value cell, `150` Enter → the desktop opens **Gold URD Purchase (043)**
as a second tab with party C1 RAMESH and `Sl Bil No 00008 / 026` ([`D4-s2-ogpurc.png`](../evidence/desktop/D4-s2-ogpurc.png); `TR_SALE.cs:18991-19012`: for a tax book,
a typed amount on row 9 sets `MsOldPurc` and opens book 043). There: date 15/12/2023, OG, 1 pc, 2.000 g, Touch 75, Rate 100 →
ItAmt 150 ([`D4-s2-urd3.png`](../evidence/desktop/D4-s2-urd3.png)); Save → box `Old Gold Purchase Print... ?` → No → back on the sale with Old Gold `2.000 / 150.00`
([`D4-s2-back-sale.png`](../evidence/desktop/D4-s2-back-sale.png)). Upi / Cash Amt `100` → Os 162 ([`D4-s2-before-save.png`](../evidence/desktop/D4-s2-before-save.png)). Save → Print Menu (Original ticked).
- Note (web check): the old-gold grid under the item grid (ItCode/Touch/Fine/Rate/RTyp/NetAmt) does **not** feed Old Gold Amt on a
  tax book; it only sums into rows 9/10 when the book type is M (`TR_SALE.cs:19333-19350`). I typed OG 2 g, 75, rate 100 there
  first: NetAmt 150 in the grid, Old Gold Amt stayed 0.00 ([`D4-s2-og3.png`](../evidence/desktop/D4-s2-og3.png), [`D4-s2-og4.png`](../evidence/desktop/D4-s2-og4.png)); that attempt was cancelled.
- Saved: SL_DATA 026/00008 NET 500, DISC_AMT 100, TAX_AMT 12, TOT_AMT 412, OLD_GL 2, OLD_GL_AMT 150, **CASH_AMT 100, UPI_AMT 0**
  (the `Upi / Cash Amt` row saves into CASH_AMT), KASAR 0. PR_DATA 043/00003 TOT 150, SL_BILL_NO 00008.
- Printing: see table. Sales `BtnPrint_Click` (NextDm `TR_SALE.cs:16249-16346`) uses the old Crystal OCX with formula slots
  Cr[2] `OpAmt = …`, Cr[3] `ClAmt = …`, Print sets Cr[1] `InVoiceType = 'ORIGINAL FOR RECIPIENT'` (formula exists in
  SalesBillA4Gst) and Destination printer; the error is a 20515 ("error in formula") raised while rendering page 1. The label
  report (BarPrint10) previews fine from Tag Opening, so Crystal itself runs; the bill reports fail. Not fixable from the lab.
- **SalesBillA4Gst layout (from `extraction_output/rpt_xml/SalesBillA4Gst.xml`, not a printout):** page header {@CoName},
  {@CoAdd1}, {@CoAdd2}, {@CoCity}, {@GstNo}, {@RptTitle} (= book name), {@InVoiceType}, {@CurPag}; `Invoice No :` {@RefNo},
  `Invoice Date :`, **`Ledger Opening Bal :` {@OpAmt} {@OpAmtCrDr}** and **`Ledger Closing Bal :` {@ClAmt} {@ClAmtCrDr}** (both
  suppressed when AC_CODE = 00045); `State :` CO_STATE; ` Details of Receiver (Billed to)  :` Name, Address (2 lines), Mobile,
  GSTIN. Columns: `SNo | Product Description | HSN Code | Pcs | Gr Wt. | Net Wt | Rate | Amount | Other Charg | Taxable Value`
  (line = SR_NO, @ItemName, HSN_CODE, PCS, GWT, NWT, ITM_RATE, ITM_AMT, LBR_AMT+OTH_AMT, NET_AMT); stone sub-lines from SL_IDTL.
  Totals line (pcs, gr, net, amount, other, net). Then, each suppressed when zero: `Net Amount :`, `Discount Amt :`,
  `IGST/CGST/SGST : x% :`, amount in words + `Total Amount :`, `Cash Amount :` ({@Cashamt}: for 00045 = TOT − ADV − OLD_GL −
  OLD_SL − KASAR, else CASH_AMT), `Card Amount  :`, `Chq Amount :`, ` Advance Amt  :`, **`Gold Amount :` OLD_GL_AMT**,
  `Silver Amount :`, `Scheme Amt :`, `Cash Paid  :`, `Kasar Amount  :`, and always **`Bill Outstanding :` BILL_OS**; footer
  terms, `Certified that …`, `Party signatory`, `Authorised signatory`. No discount column on the item line; there is **no
  separate UPI line** (UPI is inside CASH_AMT on this build). Expected for 026/00008: Net 500, Discount 100, CGST 1.5% 6,
  SGST 1.5% 6, Total 412, Cash 100, Gold 150, Bill Outstanding 162 (derived, not printed).

### Q3: SRT-131 details
Tag Opening (Master > Tag Opening, 000/00007): ORG, TagNo auto `ORG00016`, Counter 001, Pcs 1, GrWt 5 (Enter jumps to the stone
grid, Enter back), LbrRate/LbrAmt 0, Mrp `25000`, saved; BAR_DETL ORG00016 MRP 25000, LBR 0 ([`D4-s6-tagop-save.png`](../evidence/desktop/D4-s6-tagop-save.png)). Its Print
Menu View showed the label ([`D4-s6-tagop-view.png`](../evidence/desktop/D4-s6-tagop-view.png)). Sales Return (046, Vch 00007, 15/12/2023, party 000203): top grid TagNo
`ORG00016` Enter (no NextImage box): row ORG, GOLD ORNAMETNS, 1, 5.000/0.000/5.000, Net Amt 25000.00, Ac Dr Amt 25000
([`D4-s7-srt-tag.png`](../evidence/desktop/D4-s7-srt-tag.png)). Enter walk: ItCode → ItName → Design → Size → HmId → Pcs → GrWt → stone grid → OthWt → NetWt → ItRate →
ItAmt → LType → LbrRate → LbrAmt → OthAmt → … → row 2. Final row: LbrAmt **25000.00**, TotAmt/Net 25000 ([`D4-s7-srt-rowend.png`](../evidence/desktop/D4-s7-srt-rowend.png)).
Saved (Print Menu → Exit). SL_DETL 046/00007 SR 1: TAG ORG00016, ITM_RATE 0, ITM_AMT 0, **ITM_MRP 0**, LBR_TYPE G, **LBR_RATE 0**,
**LBR_AMT 25000**, **NET_AMT 25000**, LBR_PRC 0; SL_DATA NET/TOT 25000; SL_DETL_RTN 0 rows for this voucher. So the MRP price is
carried as labour, and the MRP itself is lost on the saved line.

### Q4: SRT-132 (blocked)
No screen in this Lite company shows a Touch cell on a tag or a sale line (COL_MAST above), so a touch-92 sale cannot be made
by an operator here, and no existing row has a touch. Making one needs COL_MAST TAG_DETL/SALES `Touch` = Y (company column
setup) — not done. Not measured.

### Q5: PRT-104 details
Purchase (Gold Purchase 035, Vch 00001, 15/12/2023, C3 SURESH 000202): ORG 1 pc 10.000 touch 100 rate 100 = 1000; ORG 1 pc 5.000
touch 100 rate 100 = 500; Total 1500 ([`D4-s3-purc-l2.png`](../evidence/desktop/D4-s3-purc-l2.png)). (A help pick put `999 GOLD` into an empty row 3; I cleared ItCode;
PR_DETL has only rows 1-2.) Purchase Rtn (048, Vch 00004, 15/12/2023): Enter skips Purc Bill, so I clicked it; Enter on the empty
box opened the help `VchNo | VchDate | PartyName | ItGwt | OthWt | ItmNwt | Year | Book` ([`D4-s4-prtn-help2.png`](../evidence/desktop/D4-s4-prtn-help2.png)), picked
00001 / 035, Enter → `All Item In This Voucher Import?` → Yes. Party C3 SURESH filled, focus Party Code. Grid row 1 NetAmt 1000.00,
row 2 NetAmt empty; Net Amt 1000.00, Total 1000.00, Os 1000.00; Ac `1000.00 : Cr Amt` ([`D4-s4-prtn-imported.png`](../evidence/desktop/D4-s4-prtn-imported.png),
[`D4-s4-prtn-right.png`](../evidence/desktop/D4-s4-prtn-right.png)). Saved without touching the grid: PR_DATA NET 1000, TOT 1000; PR_DETL SR 1 NET 1000, SR 2 ITM_AMT 500
NET **0**; AC_DATA 000202 Dr 1000 / 00008 Cr 1000. The 500 line is returned in weight but not in money.

### Q6: SOR-121 details
Sales Order 020/00004, 15/12/2023, C1 RAMESH, ORG, Pcs 1, GrWt `1000` (Enter → stone grid → LsWt), NetWt 1000, RtFix N, ItRate
`1` → ItAmt 1000, LType `K`, LbrRate `500` → LbrAmt 500.00, TotAmt 1500 ([`D4-s5-so-lbr.png`](../evidence/desktop/D4-s5-so-lbr.png), cursor on LbrAmt). Enter on LbrAmt →
OthAmt → DelDate: **LbrRate now 0.00**, LbrAmt 500.00 ([`D4-s5-so-rowend.png`](../evidence/desktop/D4-s5-so-rowend.png)). The cursor stays on an empty DelDate (needs a
date): typed `20122023` one key at a time → `20/12/2023`, Enter → row 2. Saved: SL_ORD_DETL LBR_TYPE K, **LBR_RATE 0, LBR_AMT 500**,
NET 1500; SL_ORD_DATA NET/TOT 1500. Cause (source): the LbrAmt-shadow branch (`if LbrAmt(23) ≠ col 85 …`, `TR_SALE_ORD.cs:6731-6745`)
recomputes LbrRate from LbrAmt per LType; K is `/ (NetWt+GhtWt) / 1000` (:6783), the inverse of K's `NetWt × rate / 1000`, so
500 → 0.0005 → 0.00. Any later recompute from the rate would then make LbrAmt 0 if the operator re-enters LbrRate.

### Q7 / Q8: PUR-284 / PUR-285 details
After Save of 035/00001 the Print Menu (Original ticked) → Print → unhandled `Exception from HRESULT: 0x800A501E` (Details:
`Crystal.CrystalCtrl.set_Action` ← `TR_PURC.BtnPrint_Click` ← `TR_PURC.BtnSave_Click`). Loaded 00001 with `<` (header shows
`1560.00 : Dr Amt` opening and `60.00 : Dr Amt` after the bill) → Print → View → `0x800A5023`. No printout possible.
- PurcBillA4 (book type F; `PurcBillA4Gst` for T books) page footer holds `Opning Bal :` {@OpAmt}{@OpAmtCrDr} | `Opning Gold :`
  {@OpGold}{@OpGodCrDr} and `Closing Bal :` {@ClAmt}{@ClAmtCrDr} | `Closing Gold :` {@ClGold}{@ClGoldCrDr} (silver lines always
  suppressed); stored formulas all `0`, CrDr formulas `if {@x} > 0 then 'Cr' else 'Dr'`.
- Print with Original: Cr[1] (ClAmt) is replaced by `InVoiceType = …` (NextDm `TR_PURC.cs:13657`), Duplicate/Triplicate the same
  (:13663/:13669). So on a printout the closing balance is never passed: **0.00 Dr** (if the report accepted the formula name).
  View keeps Cr[1] = `ClAmt = <real>`: real closing balance. On this build PurcBillA4 names the formula `InVoiceTipe`, so the
  Print of a 035 bill fails outright (measured 0x800A501E); a T book (PurcBillA4Gst has `InVoiceType`) would print with ClAmt 0.
- PUR-285: CustOpAmt = `SUM(CR_AMT − DR_AMT)` before the bill → a 500 debit is `-500`; the bill prints `-500.00` and `Dr`.

### Q9: WHS-303 details
Wh Sales 034/00004, 15/12/2023, Item Type Gold, West% 0, C1 RAMESH, TagNo empty → ItCode `ORG` → ItName → HuId → Pcs (0) → GrWt
`10` Enter → stone grid → OthWt → NetWt → Touch → West% → Fine → NetFine → ItRate → ItAmt → OthAmt → NetAmt → row 2
([`D4-s8-whs-row.png`](../evidence/desktop/D4-s8-whs-row.png): 10.000/0.000/10.000, Fine 10.000, amounts 0). Saved. RATE_CUT_ISU: TAG_NO `N`, ITM_GWT 10, ITM_NWT 10,
**TAG_GWT 10, TAG_NWT 10**.

### Q10: tag Lbr% with SL_ROW_CHANGE N (source only, blocked live)
`TR_SALE.cs` CommPassTotal (NextDm :10885-10900): `if Lbr%(24) ≠ shadow(83) and ItRate(22) ≠ 0 → 83 = 24; LbrRate(26) =
round(ItRate × Lbr% / 100)`; :11025-11045: only when the grid **Col is 24** and Lbr% = 0 are LbrRate and LbrAmt blanked — the
walk never stops on col 24 (width 0; `MSG_EnterCell` :9214-9240 blanks it and moves on), so CommPassTotal later runs with Col
25+; :11070-11080: LbrAmt(27) is recomputed only `if LbrRate ≠ 0 and LbrRate ≠ shadow(76)`. Hence, for a tag with Lbr% 10 and
labour amount A, live N, picked and walked:
- ItRate ≠ 0: pick → LbrRate = rate × 10 %, LbrAmt = wt × that (first CommPassTotal); walk blanks Lbr% → LbrRate = 0, LbrAmt stays
  at the last computed value; saved LBR_PRC 0, LBR_RATE 0, LBR_AMT = that amount, NET_AMT includes it.
- ItRate blank (a tag pick fills no rate on this lab, [`D4-s1-tag.png`](../evidence/desktop/D4-s1-tag.png)): nothing recomputes; LBR_PRC 0, LBR_RATE and LBR_AMT = tag
  values. Not measured.

### Vouchers / data created (all D4)
| Item | State |
|---|---|
| Sales 026/00008 (ORG00009, disc 100, URD old gold 150, Upi/Cash 100) | saved, **kept** (ORG00009 now sold) |
| Gold URD Purchase 043/00003 (OG 2 g, 150, SL_BILL_NO 00008) | saved, kept |
| Gold Purchase 035/00001 (C3 SURESH, 2 lines, 1500) | saved, kept |
| Purchase Rtn 048/00004 (from 035/00001, NET 1000) | saved, kept |
| Sales Order 020/00004 (ORG 1000 g K 500) | saved, kept |
| Tag Opening 000/00007, tag **ORG00016** (Mrp 25000) | saved; Tag Opening deletes stop on NextImage (LAB.md), so permanent |
| Sales Return 046/00007 (ORG00016, 25000) | saved, kept |
| Wh Sales 034/00004 (loose ORG 10 g) | saved, kept |
None deleted (time went to the questions); all can be deleted from their screens except the Tag Opening.

### Lab incidents
- Desktop bill printing (Sales SalesBillA4Gst, Purchase PurcBillA4) fails: View `0x800A5023`, Print `0x800A5023` (sales, after
  Save-As) / `0x800A501E` (035 purchase). Label preview (BarPrint10) works. Default printer is Microsoft Print to PDF (no physical
  printer installed).
- NextImage .NET box on every Sales tag pick / reload (Continue). None on Sales Return / Wh Sales / Tag Opening.
- No ribbon Exit / Lite Soft clicked; each form closed with its own Exit; no other lane's tab was open.

### Coverage
| Check | Result |
|---|---|
| Q1 focus after GrWt | measured (focus element) |
| Q2 save with disc/UPI/old gold | measured (SQL); printout blocked (Crystal), layout from rpt XML |
| Q3 Sales Return MRP tag | measured (screen + SQL) |
| Q4 touch 92 | blocked (COL_MAST hides Touch on every Lite screen; no data) |
| Q5 Purc Rtn import | measured (screen + SQL) + source cause |
| Q6 Sales Order K labour | measured (screen + SQL) + source cause |
| Q7 035 Print Original | measured error; closing value from source/rpt |
| Q8 debit opening format | View blocked; source/rpt answer |
| Q9 Wh Sales TAG_GWT/NWT | measured (SQL) |
| Q10 tag Lbr% | blocked (no Lbr% entry on Lite tag screens); source answer |
| Q11-12 labels | not run (precondition not met) |
