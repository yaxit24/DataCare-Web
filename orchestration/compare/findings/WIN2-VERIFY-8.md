# Win(2) fix verification, round 7 + desktop answers (22 Dec 2026)

Lab web built from `main` **bc92b8f8** (contains #508 #509 #520 #524 #525 #526 #527 since round 6's da063f59). Lanes:
V14 (web re-test at 1366x768) and D3 (desktop answers asked by the Mac on issue #480, live Lite NextDm + source).
Earlier rounds: [5](WIN2-VERIFY-5.md), [6](WIN2-VERIFY-7.md), workflow [1](WIN2-WORKFLOW-1.md) [2](WIN2-WORKFLOW-2.md).

## Summary

- **V14: 22 PASS, 1 PARTIAL, no FAIL / REGRESSION.** PASS: B260 and B262 (the two high workflow rows), B263, U286,
  B261, U284, U285, U283, U287-U291, U269, U270, U271 (screen), U272, U275 (open), U276, U278, B157, B257. PARTIAL:
  U273 (cursor after Cancel, filed U292).
- **D3:** a Lite Sales tag row blanks the crossed hidden Lbr% (LBR_PRC 0; LbrRate drops to 0 when ItRate is set);
  EMP_CODE comes from the header; the live exe has no ItmLot column although the source forces it visible; RtWith has
  no COL_MAST row on the lab company (visible) and N on real R24 / R25; **SL_ROW_CHANGE decides the blanking: N
  (lab) walks and blanks, Y (real R25) skips the walk and keeps the tag values**, which explains B258 (filed B265);
  Sales Order delete ignores TAG_SALE / TAG_GEN / DESIGN_ISU and an adjusted order edit-saves without a message
  (filed B264); U283: no 9-character tag on the desktop, the layout predicts clipping.
- New rows: B264, B265, U292.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| B264 | Sales Order: the web refuses the delete of a flagged order and the edit-save of an adjusted order; the desktop allows both | WP-T3 |
| B265 | Sales and Wh Sales: hidden cells blanked even when SL_ROW_CHANGE is Y | WP-T4 |
| U292 | Company: after Cancel the cursor is not in Co Name | WP-C1 |

## Lane V14 (web re-test)

## VERIFY-V14 (Win(2) fix verification round 7, lane V14; web main bc92b8f8, company 01, location 01, year 2026-27, 1366x768)

Test data: party `V14 RAMESH` (web 100227, Party master, `Data Are Saved.`). Drivers: `lanes\V14\`. Desktop behaviour from
the findings on file (WF-W1, WF-W2, VERIFY-V13, WIN2-QA-3, D1, D2) and the source lines cited; desktop re-run only where stated.
Fixing commits on origin/main since da063f59: bc92b8f8 (#527), a543267d (#508), be0f514e (#526), c7164879 (#525),
4fdd9e6b (#509), d33e2e86 (#520).

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| B260 Purchase / URD WthStk N | #526 (be0f514e) | PASS | Purchase 041 (lanes\V14\pur.mjs), V14 RAMESH, Ref V14P1: line 1 ORG untagged 1 pc / 3 g / 92 / 6000 / LRate 120, Enter walk ItCode > Tag > **WthStk = N** > Pcs (cell between Tag and Pcs, as the desktop's col after ItName); line 2 the same walk, WthStk typed `Y`, 1 / 2 g. Save `Saved — Voucher #23`. Web PR_DETL 041/00023: SR 1 WITH_STOCK **N**, SR 2 **Y**; MAIN_STOCK 041/00023: **one** row (ORG, tag N, `+`, 1 / 2.000, fine 1.840) = only the Y line. Sales SL (lanes\V14\sl.mjs) > Old Gold purchase modal (043 Gold URD): OG walk Item > Tag > **WthStk = N** > Pcs; 1 / 2 / 75 / 6400 = 9,600, Done, Save `Saved — Voucher #18` (SL/00018). PR_DETL 043/00007 WITH_STOCK **N**, MAIN_STOCK 043/00007 **0 rows**. Desktop (WF-W1 W1-01): new row N, 043/00003 N, 0 MAIN_STOCK rows (TR_PURC.cs:6508-6517, Ac_Stock.cs:140): same. | [`V-B260-filled-web.png`](../evidence/verify/V-B260-filled-web.png), [`V-B260-saved-web.png`](../evidence/verify/V-B260-saved-web.png), [`V-B260-urd-web.png`](../evidence/verify/V-B260-urd-web.png), [`WF-1-3i-desk.png`](../evidence/workflow/WF-1-3i-desk.png), [`WF-3-4f-desk.png`](../evidence/workflow/WF-3-4f-desk.png) |
| B262 Sales Order delete after a sale adjusted it | #526 (be0f514e) | PASS | Sales Order SOR (lanes\V14\so.mjs): V14 RAMESH, Ref V14O1, untagged ORG 1 pc / 4 g / rate 5888 / labour 120 g, Upi/Cash advance 10,000, Save `Sales order #10 saved — total ₹24,032` (SL_ORD_ADJ SOR/00010 `+` 10000). Sale SL/00018 (sl.mjs) with the same untagged ORG line, Ord No (advance) 00010 / Order Amt 10000 (SL_ORD_ADJ SL/00018 `-` 10000) and the URD above. Sales Order, Voucher 00010, Load order, Delete (lanes\V14\del.mjs): confirm **`Are You Sure To Delete This Voucher now?`**, Yes, banner **`Delete Success.`**, `DELETE /api/sales-orders/00010` 200. After: SL_ORD_DATA / SL_ORD_DETL / AC_DATA / ROJ_MEL_DATA SOR/00010 **0 rows**; SL_ORD_ADJ: the order's `+` row gone, the sale's **`-` 10000 kept** (SL/00018); DELETE_DATA 1 row (SOR, Cr 10000). Desktop (WF-W2 W2-01): same message pair, same rows (TR_SALE_ORD.cs:9684-9745). | [`V-B262-order-saved-web.png`](../evidence/verify/V-B262-order-saved-web.png), [`V-B262-sale-saved-web.png`](../evidence/verify/V-B262-sale-saved-web.png), [`V-B262-dela-web.png`](../evidence/verify/V-B262-dela-web.png), [`V-B262-del-web.png`](../evidence/verify/V-B262-del-web.png), [`WF-5-1c-desk.png`](../evidence/workflow/WF-5-1c-desk.png), [`WF-5-1d-desk.png`](../evidence/workflow/WF-5-1d-desk.png) |
| B263 Sale delete: no DELETE_DATA for the linked URD | #526 (be0f514e) | PASS | Sales SL, Voucher 00018 (V14 RAMESH, with URD 043/00007), Load, Delete: `Are You Sure To Delete This Voucher now?` Yes, `Delete Success.`, `DELETE /api/sales/00018` 200. 043/00007 PR_DATA / PR_DETL / MAIN_STOCK / AC_DATA / ROJ_MEL_DATA 0 rows; SL_ORD_ADJ SL/00018 0 rows. DELETE_DATA at 04:44:26 (UTC): **only SL/00018** (SR 0 Dr 24753 Cr 9600, SR 1 Dr 24032), **no 043 row** (the two 043/00007 GLURD rows in the table are W1 KAPADIA's of 21 Dec 08:00, round 5, before the fix). Desktop (WF-W2 W2-02): only the sale's rows (TR_SALE.cs:16345-16364). | [`V-B263-dela-web.png`](../evidence/verify/V-B263-dela-web.png), [`V-B263-del-web.png`](../evidence/verify/V-B263-del-web.png), [`WF-5-2-desk.png`](../evidence/workflow/WF-5-2-desk.png); SQL DELETE_DATA by DELETE_TIME |
| U286 Purchase delete, tag sold: refused at once | #526 (be0f514e) | PASS | Purchase 041, Voucher 00022 (W1's, tag ORG100032 sold on SL/00017; MAIN_STOCK `-`), Load, Delete (lanes\V14\delno.mjs, any confirm would be answered No): **no Yes/No**, banner at once `You Cant Delete This Voucher Because  Tag Use in Sales Transection....`, **no request sent**, nothing changed. Desktop (WF-W2 W2-03): the same text straight away, OK only (TR_PURC.cs:13845-13850 before the confirm). Web shows it in the red message line instead of a MsgBox (the web message line, as its other refusals). | [`V-U286-web.png`](../evidence/verify/V-U286-web.png), [`V-U286a-web.png`](../evidence/verify/V-U286a-web.png), [`WF-5-3-desk.png`](../evidence/workflow/WF-5-3-desk.png) |
| U284 Only Tag Entry Stock Item Code Enter | #527 (bc92b8f8) | PASS | `/txn/tag-opening?mode=TAG GEN` (lanes\V14\ote.mjs): Voucher No 00003 Enter > Date Enter > Item Type Enter > Stock Item Code `ORG` Enter: focus **`Item code row 1`** (was Voucher No). Then 4 rows typed by the Enter walk (ItCode ORG, Pcs 1, GrWt 4 / 5 / 6 / 3, LbrRate 120; row 3 Mrp 25000), Alt+S `Saved — voucher #3 · 4 tag(s)`: BAR_DETL 00003 tags ORG100036 4 g, ORG100037 5 g, ORG100038 6 g Mrp 25000, ORG100039 3 g, Counter 001. Desktop (WF-W1 W1-03): cursor in grid row 1 ItCode ([`WF-1-6b-desk.png`](../evidence/workflow/WF-1-6b-desk.png); TR_TAG_OPBL.cs:12176-12236). | [`V-U284-web.png`](../evidence/verify/V-U284-web.png), [`V14-ote-saved-web.png`](../evidence/verify/V14-ote-saved-web.png), [`WF-1-6b-desk.png`](../evidence/workflow/WF-1-6b-desk.png) |
| U283 Label tag number fits | #525 (c7164879) | PASS | Tag Print (lanes\V14\tp.mjs): TagNo row 1 `ORG100036` Enter (focus TagNo row 2), `ORG100037` Enter, Alt+P: label page `BarPrint10`, 2 labels, each reads **`ORG100036` / `ORG100037` in full** (text box scrollWidth 64 = clientWidth 64, font 10.93 px, no clip), G. / N. weights, `LP: 120`, `Demo Jeweller`, barcode, `GO`. Desktop (WF-W1 W1-02, [`WF-1-8-desk.png`](../evidence/workflow/WF-1-8-desk.png)): full number (8-character location 00 numbers; a 9-character desktop label was never seen, as the row says). | [`V-U283-entry-web.png`](../evidence/verify/V-U283-entry-web.png), [`V-U283-web.png`](../evidence/verify/V-U283-web.png), [`WF-1-8-desk.png`](../evidence/workflow/WF-1-8-desk.png) |
| U285 Approval Isu next TagNo; Rtn no Orig Sr stop | #527 (bc92b8f8) | PASS | Approval Isu `/txn/tour` (lanes\V14\ai.mjs): Vch No 00013 Enter > Vch Date Enter > Party Code `100227` Enter > TagNo line 1; `ORG100039` Enter -> **TagNo line 2** at once; `ORG100036` Enter -> **TagNo line 3**; Alt+S `Saved — Approval Issue #13`. Approval Rtn `/txn/tour-return` (ar.mjs): Isu No Enter (help), pick my TUR 00013 row, Enter: `All Item In This Voucher Import?` No; Party Code 100227 Enter -> **TagNo line 1** (no Orig Sr stop); `ORG100039` Enter -> TagNo line 2; `ORG100036` Enter -> TagNo line 3; Alt+S `Saved — Approval Return #6` (TRR/00006, MAIN_STOCK `+` for both tags). Desktop (WF-W1 W1-04, [`WF-2-2a-desk.png`](../evidence/workflow/WF-2-2a-desk.png)): row filled and cursor in the next TagNo at once (TR_APR_ISU.cs:5208-5223, :7441-7445). Side note: each typed tag logs 4 console `404 (Not Found)` resource errors on both screens (look-ups while typing; no effect seen). | [`V-U285-isu-web.png`](../evidence/verify/V-U285-isu-web.png), [`V-U285-isu-saved-web.png`](../evidence/verify/V-U285-isu-saved-web.png), [`V-U285-rtn-web.png`](../evidence/verify/V-U285-rtn-web.png), [`V-U285-rtn-saved-web.png`](../evidence/verify/V-U285-rtn-saved-web.png), [`WF-2-2a-desk.png`](../evidence/workflow/WF-2-2a-desk.png) |
| B157 Lite Sales hidden cells / MRP tag | #509 (4fdd9e6b) | PASS (with the D2 data limit) | Sales SL (lanes\V14\sl2.mjs), V14 RAMESH, Ref V14S2: line 1 tag `ORG100036` (4 g, LbrRate 120) Enter -> Item, walk Print Name > Design > Size > HuId > Pcs > Gross > Stone ItCode > Net Wt > Rate (typed 5888) > LType > Making/g 120 > LbrAmt > Oth Amt > Tot Amt 24,032 > Tax% > Net Amt > Tag line 2 (no Style / BagWt / Ght / Touch / West / Mrp stop, as the Lite desktop walk [`D2-sale-walk01.png`](../evidence/desktop/D2-sale-walk01.png)..`walk10`); line 2 MRP tag `ORG100038` (6 g, BAR_DETL Mrp 25000): Rate blank, Making blank, **LbrAmt 25000, Tot Amt 25000**, no Mrp cell; line 3 untagged (below). Save `Saved — Voucher #18` (SL/00018, Taxable 77,600, Tax 3% 2,328, Total 79,928). SL_DETL all 3 lines: TBL_CODE **001** kept, ITM_STYLE '', BAG_WT 0, ITM_GHT_PRC 0, ITM_GHT_WT 0, ITM_TOUCH 0, ITM_WEST_PRC 0, **ITM_FINE = ITM_NWT** (4.000, 6.000, 4.750), RATE_WITH **N**. MRP line: ITM_RATE 0, ITM_AMT **0**, LBR_RATE 0, **LBR_AMT 25000**, ITM_MRP **0**, NET_AMT 25000 = desktop D1 026/00007 (ITM_RATE 0, ITM_AMT 0, LBR_RATE 0, LBR_AMT 25000, ITM_MRP 0, NET_AMT 25000; [`D1-q2-sale-rowdone.png`](../evidence/desktop/D1-q2-sale-rowdone.png), TR_SALE.cs:11109-11165, :11245-11252). Limit (same as D2): this lab's tags carry 0 in every hidden cell (BAR_DETL ORG100036/38: style '', bag/ght/touch/west 0), so the blanking of a non-zero tag value is not shown here, only the saved result. | [`V-B157-tags-web.png`](../evidence/verify/V-B157-tags-web.png), [`V-B157-saved-web.png`](../evidence/verify/V-B157-saved-web.png), [`D1-q2-sale-rowdone.png`](../evidence/desktop/D1-q2-sale-rowdone.png); SQL SL_DETL SL/00018 |
| B257 Karigar net wt with a stone row | #520 (d33e2e86) | PASS | Same sale, line 3 untagged ORG 1 pc / Gross 5, stone row `SN` (STONE) Pcs 1, Weight 0.5, Con% 0.5 (Lite stone grid: ItCode, ItName, Pcs, Weight, Con%, P/W, Rate, ItAmt, NetAmt; no KrWt cell), Rate 5888, Making 120: Ls Wt 0.250, Net Wt 4.75, Tot Amt 28,568. SL_IDTL SR 3: IT_GWT 0.500, **KR_WT 0.500**, IT_CON_PRC 0.5000, KR_CON_WT 0.000. SL_DETL SR 3 **KR_NET_WT 4.750** = 5 − round(0.5 × 0.5, 3); MAIN_STOCK (tag N) KR_NWT 4.75; tag lines with no stones 4.000 / 6.000 = Gr Wt. Desktop rule (NextDm TR_SALE.cs:8487-8507, :8545-8566; R4-02): KrNwt = Gr Wt − Σ(KrWt × Con%), KrWt = stone Gr Wt when 0: 4.750. Not re-run on the desktop (rule-level row; the R4 replay is the data check). | [`V14-sl2-stone-web.png`](../evidence/verify/V14-sl2-stone-web.png), [`V-B157-saved-web.png`](../evidence/verify/V-B157-saved-web.png); SQL SL_IDTL / SL_DETL SL/00018 |
| B261 Sales Return F1 bill-line pick | #527 (bc92b8f8) | PASS | Sales Return SRT (lanes\V14\sr.mjs): Party 100227 Enter, Orig Book `SL — Sales`, Orig Bill No `00018` (my sale above), focus Returned Items `Item row 1` (blank), **F1**: help `TagNo / ItName / ItmGwt / ItmNwt / Rate / LbrRate` = the bill's lines: `ORG100036 4.000 4.000 5888.00 120.00`, `ORG100038 6.000 6.000 0.00 0.00` (the MRP line, as SL_DETL holds it), `N 5.000 4.750 5888.00 120.00`. Pick ORG100036, Enter: row Item ORG, Tag ORG100036, Pcs 1, Gross 4, Net Wt 4, **Rate 5888, Making/g 120, Amount 24,032**; Ac Cr Amt 24,032.00. Save `Return saved — Voucher #11`: SL_DETL_RTN SRT/00011 ORG100036 rate 5888, LBR_RATE 120, ITM_AMT 23552, LBR_AMT 480, NET_AMT 24032; AC_DATA party Cr 24032 / SALES Dr 24032; MAIN_STOCK `+` ORG100036. A new return, same bill, F1: only `ORG100038` and `N` left (returned line gone). Desktop (WF-W1 W1-05, [`WF-3-6m-desk.png`](../evidence/workflow/WF-3-6m-desk.png), [`WF-3-6-desk.png`](../evidence/workflow/WF-3-6-desk.png)): same columns, unreturned tags, sale rate and labour, Ac Cr 24,032 (TR_SALE_RTN.cs:3872-3886, :3901-3966). | [`V-B261-f1-web.png`](../evidence/verify/V-B261-f1-web.png), [`V-B261-picked-web.png`](../evidence/verify/V-B261-picked-web.png), [`V-B261-saved-web.png`](../evidence/verify/V-B261-saved-web.png), [`V-B261-f1-after-web.png`](../evidence/verify/V-B261-f1-after-web.png), [`WF-3-6m-desk.png`](../evidence/workflow/WF-3-6m-desk.png) |
| U287 Wh Sales 724/724 after Save, Close, Load | #525 (c7164879) | PASS | `/txn/wholesale-sale` (lanes\V14\u287.mjs, V13's U281 driver): open `main.content` 724/724; V14 RAMESH, ItCode ORG, GrWt 5, ItRate 6000; before save 724/724; Save `Saved voucher 00016`, print panel over the form (iframe 249,333 742x360, `WHOLESALE SALE`, V14 RAMESH, Vch No 00016, 30,000.00), **724/724**; Close -> cleared form (Vch 00017) **724/724**; Voucher 00016 + Load `Loaded voucher 00016` **724/724**. The status line now sits in the action bar (`msg ok bar-status` at y 735-760), so it no longer grows the fieldset (V13-01 was 726/724). Desktop: no scroll (TR_WH_SALE fixed form). | [`V-U287-filled-web.png`](../evidence/verify/V-U287-filled-web.png), [`V-U287-web-web.png`](../evidence/verify/V-U287-web-web.png), [`V-U287-closed-web.png`](../evidence/verify/V-U287-closed-web.png), [`V-U287-loaded-web.png`](../evidence/verify/V-U287-loaded-web.png) |
| U288 Books list scrolls inside its box | #525 (c7164879) | PASS | `/masters/books` (lanes\V14\bk.mjs) at 1366x768: `main.content` **724/724** (V13: 1746/724); the record list is a fixed box `book-list-box` **370x469** at 271,156 that scrolls inside (scrollHeight 1574 / 467, 54 rows), no horizontal overflow; form, captions and buttons as V13 saw them. Desktop MS_BOOK DGV 404x469 scrolling inside ([`Q-books-1-desk.png`](../evidence/finalqa/Q-books-1-desk.png)). Width 370 vs 404: the web column is narrower by 34 px, rows and captions readable (look only, not counted). | [`V-U288-web.png`](../evidence/verify/V-U288-web.png), [`Q-books-1-desk.png`](../evidence/finalqa/Q-books-1-desk.png) |
| U289 AcLedger opening-only page columns | #527 (bc92b8f8) | PASS | Ledger Report 01/04/2026-31/12/2026 (lanes\V14\led.mjs): double click V13 RAMESH (Ledger Date 22/12/2026: drill From 22/12/2026, only `Op Balance` 60,000.00 Dr), Print, `Hz Repor With Gold and Silver....` No: `ac-ledger/export.pdf?acCode=100226&fromDate=2026-12-22` 200; the same for V14 RAMESH (4 movement rows SRT 00011, WSALE 00016, SL 00018, GPT 00023). The same print URLs with `format=html` rendered at A4 width (794 px): **Debit Rs 463-567, Credit Rs 567-660, Balance 660-749, `Opening Balance :` / `Transaction Total :` / `Closing Balance :` cells 10-463 on both pages** (V13: Debit Rs about x 470 on the opening-only page vs 575 with rows). Fixed colgroup + `table-layout:fixed` from AcLedger.xml twips (`ledgerAcPrints.ts:136-148`). Figures unchanged (Opening 60000.00, Transaction Total 60000.00 / 0.00, Closing 60000.00, 60000.00 Dr). Desktop: fixed Crystal places ([`C7-ledger-print-after-no-desk.png`](../evidence/C7/C7-ledger-print-after-no-desk.png)). | [`V-U289-opening-drill-web.png`](../evidence/verify/V-U289-opening-drill-web.png), `V-U289-opening.pdf`, [`V-U289-opening-print-web.png`](../evidence/verify/V-U289-opening-print-web.png), `V-U289-moves.pdf`, [`V-U289-moves-print-web.png`](../evidence/verify/V-U289-moves-print-web.png), [`C7-ledger-print-after-no-desk.png`](../evidence/C7/C7-ledger-print-after-no-desk.png) |
| U290 Tag Stock print title `As on Date <To>` | #527 (bc92b8f8) | PASS | `/reports/tag-stock` From 01/04/2026, To 22/12/2026 (lanes\V14\u290.mjs): Tag Wise All Tag + Print -> **`Tag Wise Stock As on Date 22/12/2026`**; Summ, Stock Tag + Print -> **`Tag Wise Stock Summary As on Date 22/12/2026`**; the Summ button (both answers) -> `Tag Wise Stock Summary As on Date 22/12/2026` (V13: `As on Date 01/04/2026 To 21/12/2026`). Desktop O branch (CRYSTAL_RPT `O`): `Tag Wise Stock Summary As on Date 31/03/2024` = text + To date (NextDm RP_TAG.cs:8585-8589; [`C7-rt-tag-summ-yes-viewer-desk.png`](../evidence/C7/C7-rt-tag-summ-yes-viewer-desk.png)). Counter print (:3279-3286) not run. | [`V-U290-tagwise-web.png`](../evidence/verify/V-U290-tagwise-web.png), [`V-U290-summ-print-web.png`](../evidence/verify/V-U290-summ-print-web.png), [`V-U290-summ-yes-web.png`](../evidence/verify/V-U290-summ-yes-web.png), [`V-U290-summ-no-web.png`](../evidence/verify/V-U290-summ-no-web.png), [`C7-rt-tag-summ-yes-viewer-desk.png`](../evidence/C7/C7-rt-tag-summ-yes-viewer-desk.png) |
| U291 Data Refresh from the menu: Esc, Exit | #525 (c7164879) | PASS | Dashboard, side menu `Data Refresh` (lanes\V14\esc.mjs): focus on open is inside the form (`MAIN Data Refresh`, V13: the menu link); **Esc -> /dashboard**; reopen, **Exit** in a fixed bar at 1296,731 48x31 (inside the 768 window; the page itself still scrolls 1010/724 behind it), click -> /dashboard. No request sent, nothing pressed inside the form. Desktop: Esc closes (NextDm MS_UPDATE.cs:2302-2305), focus on Save at open ([`Q-refresh-1-desk.png`](../evidence/finalqa/Q-refresh-1-desk.png)); the web focuses the form region rather than the Save button (no effect on Esc). | [`V-U291-open-web.png`](../evidence/verify/V-U291-open-web.png), [`Q-refresh-1-desk.png`](../evidence/finalqa/Q-refresh-1-desk.png) |
| U269 Order Adjust columns | #508 (a543267d) | PASS | Order Report From 01/04/2026, Order Adjust (lanes\V14\btn.mjs, rp.mjs): grid `Order No / Order Date / Name / Order Adv / Order Adjust / Panding Amt`, one row per order in its own cells (`00004 20/12/2026 V1 RAMESH 5000.00 5000.00 0.00`, `00008 21/12/2026 V12 RAMESH 5000.00 4500.00 500.00`, `00009 21/12/2026 W1 KAPADIA 10000.00 0.00 10000.00`), `TOTAL : 45100.00 19600.00 25500.00`, no Band column; Download PDF (`export.pdf?mode=adjust`, 200) `Order Adjust Report From 01/04/2026 To 22/12/2026`, number / date / name under their own captions. Orders 00001-00003 print no name: their SL_ORD_DATA.AC_NAME is stored blank (C1's early data), and the desktop column is `{SL_ORD_DATA.AC_NAME}` too (RP_ALL.cs:8501-8566), so not a defect. Desktop [`Q-order-order-adjust-viewer-desk.png`](../evidence/finalqa/Q-order-order-adjust-viewer-desk.png). | [`V-U269-1-web.png`](../evidence/verify/V-U269-1-web.png), [`V-U269-ordadj-grid-web.png`](../evidence/verify/V-U269-ordadj-grid-web.png), `V-U269-ordadj.pdf`, [`Q-order-order-adjust-viewer-desk.png`](../evidence/finalqa/Q-order-order-adjust-viewer-desk.png) |
| U270 Dash for zero on four prints | #508 (a543267d) | PASS | From 01/04/2026 (rp.mjs, PDF text by pdftotext): **Purc Reg** grid and PDF: CASH / CARD / Kasar `-` on zero rows (041/00001 `578860.00 - - 578860.00 -`), DATE TOTAL CARD blank, Kasar 20.00 where non-zero; **Order Advance** grid and PDF: Card / Chq / OldGold / Old Silver `-`; **Sales Item Wise** print: Other `-` on rows, bands and total, MRP blank on rows and `-` on bands, Bill Date `01/12/26` (dd/MM/yy); **Approval InOut** preview and PDF: Panding `-` on lines (`00001 ... 1 1 -`), `3` on the product band. Desktop [`Q-purch2-purc-reg-viewer-desk.png`](../evidence/finalqa/Q-purch2-purc-reg-viewer-desk.png), [`Q-order-order-advance-viewer-desk.png`](../evidence/finalqa/Q-order-order-advance-viewer-desk.png), [`Q-salesrpt-item-wise-viewer-desk.png`](../evidence/finalqa/Q-salesrpt-item-wise-viewer-desk.png), [`Q-appr-approval-inout-viewer-desk.png`](../evidence/finalqa/Q-appr-approval-inout-viewer-desk.png). Side note (not this row): on Approval Rpt the `Print` button sends nothing and opens nothing (the preview is already on screen); its `PDF` is the generic grid PDF with a `Rows` / `BAND` first column and a literal `TITLE` heading (`V-U270-aprinout.pdf`). | [`V-U270-purcreg-grid-web.png`](../evidence/verify/V-U270-purcreg-grid-web.png), `V-U270-purcreg.pdf`, [`V-U270-ordadv-grid-web.png`](../evidence/verify/V-U270-ordadv-grid-web.png), `V-U270-ordadv.pdf`, [`V-U270-slitem-print-web.png`](../evidence/verify/V-U270-slitem-print-web.png), [`V-U270-aprinout-grid-web.png`](../evidence/verify/V-U270-aprinout-grid-web.png), `V-U270-aprinout.pdf` |
| U271 Tag Stock / HuId grid captions | #508 (a543267d) | PASS (screen) | `/reports/tag-stock` From 01/04/2026 (lanes\V14\u271.mjs): In Tag `Vch Typ / Vch No / Vch Date / Day / Tag No / It Code / Counter / Design / Style / Size / Qty / Pcs / Grwt / Net Wt / Lbrprc / Lbr Rate / Lbr Amt / Oth Amt / Pr Cost / Mrp / Kr Name / Tag Id / Safe Name`; Stock Tag starts `Lc Code / Vch Typ ...`; All Tag the same words. `/reports/huid` Stock Tag `Vch Typ / Vch No / Stk Date / Tag No / It Code / Counter / Qty / Pcs / Grwt / Net Wt / Hu Id / Hu Wt / Hu Id2 ... / Kr Name / It Remark / Tag Id`. Desktop `Vch Typ, Vch No, Vch Date, Day, Tag No, It Code, Counter, Design, Style, Size, Qty, Pcs, Grwt, Net Wt, Lbrprc` ([`Q-tag-in-tag2-after-desk.png`](../evidence/finalqa/Q-tag-in-tag2-after-desk.png)), `Lc Code` ([`Q-tag-stock-tag-after-desk.png`](../evidence/finalqa/Q-tag-stock-tag-after-desk.png)), HuId `Vch Typ, Vch No, Stk Date, Tag No, It Code, Net Wt, Hu Id, Hu Wt, Hu Id2, Kr Name, It Rem..., Tag Id`. CSV / Excel captions not read (the CSV button gave my driver no download event). | [`V-U271-InTag-web.png`](../evidence/verify/V-U271-InTag-web.png), [`V-U271-StockTag-web.png`](../evidence/verify/V-U271-StockTag-web.png), [`V-U271-huid-StockTag-web.png`](../evidence/verify/V-U271-huid-StockTag-web.png), [`Q-tag-in-tag2-after-desk.png`](../evidence/finalqa/Q-tag-in-tag2-after-desk.png) |
| U272 Report filter name boxes | #508 (a543267d) | PASS | Approval Rpt, Order Report, Sales Report (lanes\V14\u272.mjs): at open read-only name boxes beside lc Code (`Main Counter`), Book, Pr Code, Gr Code, Party Code. Pr Code `OR` Enter -> **`ORNAMENTS`**, focus Gr Code; Gr Code `GO` Enter -> `GOLD ORNAMENTS`, focus Party Code; Party Code `100227` Enter -> `V14 RAMESH`, focus Cust Name (Sales: City). Same on all three. Desktop: `OR` -> `ORNAMENTS`, focus Gr Code ([`Q-apprf-1-desk.png`](../evidence/finalqa/Q-apprf-1-desk.png)), lc name `00 H/O MAIN BRANCH` (RP_ALL.cs:6590-6603). | [`V-U272-apr-web.png`](../evidence/verify/V-U272-apr-web.png), [`V-U272-ord-web.png`](../evidence/verify/V-U272-ord-web.png), [`V-U272-sal-web.png`](../evidence/verify/V-U272-sal-web.png), [`Q-apprf-1-desk.png`](../evidence/finalqa/Q-apprf-1-desk.png) |
| U273 Company opens / cancels to a blank new company | #508 (a543267d) | PARTIAL (V14-01) | `/masters/companies` (lanes\V14\co.mjs, u275.mjs; nothing saved, no request sent): opens in add mode, **Co Code 02**, every box blank, Work Type **Retail**, Metal Type **Gold**, Report Hader **Company**, Co Type disabled, Edit / Delete off, **focus in Co Name**. Cancel (click): the same blank form with code 02 again, but the **focus is lost (BODY)**, also 3 s later. Desktop: Cancel = CLEAR_DATA, which ends with `tCoName.Focus()` (NextDm MS_COMPANY.cs:6641-6650 -> :5633-5704). | [`V-U273-open-web.png`](../evidence/verify/V-U273-open-web.png), [`V-U273-cancel-web.png`](../evidence/verify/V-U273-cancel-web.png), [`Q-company-1-desk.png`](../evidence/finalqa/Q-company-1-desk.png) |
| U275 Balance TrFr with no later year | #508 (a543267d) | PASS (open only) | `/company/balance-transfer` (co.mjs, u275.mjs), no year after 2026-2027: message `There Are Not Found New Year Please Creat New Year And Try....`; buttons **live**: `Ac Balence`, Item Stock, Tag Stock, Sales Order, Approval, Bill Os Trfr, Bill Orna Isu, Item Lot Trfr, Exit, Cancel; **focus on `Ac Balence`** (caption as the desktop's). No button pressed (lab rule: never run Balance TrFr), so the "Yes repeats the message and sends nothing" part is not exercised here. Desktop [`Q-baltr-1-desk.png`](../evidence/finalqa/Q-baltr-1-desk.png), [`Q-baltr-2-desk.png`](../evidence/finalqa/Q-baltr-2-desk.png) (BtmSchm.cs:1334, :2142). | [`V-U275-web.png`](../evidence/verify/V-U275-web.png), [`Q-baltr-2-desk.png`](../evidence/finalqa/Q-baltr-2-desk.png) |
| U276 Data Import only after Ctrl+O | #508 (a543267d) | PASS | Dashboard sidebar Other: `Only Tag Entry, Tag Print, Order Cancel`, **no Data Import**; Ctrl+O -> `Data Import` listed (URL stays /dashboard); click `Tag Print` -> Data Import **hidden again**. The Data Import page itself was not opened (lab rule). Desktop: hidden until Ctrl+O, hidden again on rebuilding the tab (MDI_FORM.cs:11872-11875, :12597-12602; [`Q-import-1-desk.png`](../evidence/finalqa/Q-import-1-desk.png), [`Q-import-2-desk.png`](../evidence/finalqa/Q-import-2-desk.png), [`Q-import-3-desk.png`](../evidence/finalqa/Q-import-3-desk.png)). | [`V-U276-ctrlo-web.png`](../evidence/verify/V-U276-ctrlo-web.png), [`V-U276-after-web.png`](../evidence/verify/V-U276-after-web.png), [`Q-import-2-desk.png`](../evidence/finalqa/Q-import-2-desk.png) |
| U278 User Create without data-type controls | #508 (a543267d) | PASS | `/admin/users` (co.mjs): no `Data type` text or control anywhere on the page; fields User Name, Old Password, New Password, Confirm Password, User Type (User), user pick. Desktop: no data-type controls (MS_USER.cs :780-1298; [`Q-user-1-desk.png`](../evidence/finalqa/Q-user-1-desk.png)). Nothing typed or saved. | [`V-U278-web.png`](../evidence/verify/V-U278-web.png), [`Q-user-1-desk.png`](../evidence/finalqa/Q-user-1-desk.png) |

Desktop: no row needed a fresh desktop run (every desktop side is on file in WF-W1, WF-W2, VERIFY-V13, WIN2-QA-3, D1, D2); the desktop lock was never taken and nothing was sent to NextDm.

#### V14-01 [U] Company — after Cancel the cursor is not in Co Name (rest of U273)
- Severity: low
- Scenario (exact, repeatable): web sidebar Company > Company; click Cancel (nothing typed). Desktop: Company, Cancel.
- Desktop (expected): Cancel runs CLEAR_DATA, which blanks the form, gives the next code and ends with `tCoName.Focus()`: the cursor is in Co Name (NextDm `MS_COMPANY.cs:6641-6650` BtnCancel_Click -> CLEAR_DATA `:5633-5704`; same as the open, [`Q-company-1-desk.png`](../evidence/finalqa/Q-company-1-desk.png)).
- Web (actual): the form is cleared to a new company with Co Code 02, Retail / Gold / Company (correct), but `document.activeElement` is BODY right after and 3 s later; on open the cursor is in Co Name. Code: `web/apps/web/app/(app)/masters/companies/page.tsx:360-365` (`onCancel` calls `startNew(await load())`, no focus), `startNew` `:120-135`; `focusField` exists at `:106`.
- Evidence: [`V-U273-open-web.png`](../evidence/verify/V-U273-open-web.png) (focus Co Name), [`V-U273-cancel-web.png`](../evidence/verify/V-U273-cancel-web.png) (after Cancel); drivers `lanes\V14\co.mjs`, `lanes\V14\u275.mjs` (prints `company after Cancel (3 s) focus BODY`).
- Edition check: no edition branch in BtnCancel_Click / CLEAR_DATA.
- Needed: after Cancel, focus Co Name, as on open. Why: the operator types the next name at once (keyboard speed); today a click is needed.
- Fix hint: `companies/page.tsx` onCancel: `focusField('CO_NAME')` after `startNew`.
- How to verify: Company, Cancel: focus in Co Name (`company-CO_NAME`), Co Code 02.
- Plan check: U273 (ticked) names "Cancel clears to CLEAR_DATA ... cursor in Co Name"; the cursor part of Cancel is what is left. U249 was the open focus only.

### Lab incident (V14, 22 Dec, web only)

- 10:19 IST, Approval Rtn: my first driver typed the party code into **Isu No** (the Enter walk is Vch No > Vch Date > Isu No > Party), Enter took the help's row 1 = **C1 RAMESH's issue TUR/00002** (tag ORG000003), and Alt+S saved **TRR/00006** for C1 RAMESH (100203). Undone at once through the screen: Approval Rtn, Vch No 00006, Delete, `Are You Sure To Delete This Voucher now?` Yes, `Delete Success.` ([`V14-incident-trr6-loaded-web.png`](../evidence/verify/V14-incident-trr6-loaded-web.png), [`V14-incident-trr6-deleted-web.png`](../evidence/verify/V14-incident-trr6-deleted-web.png)). After: APR_DETL ORG000003 only TUR/00002, MAIN_STOCK ORG000003 TGN `+` / TUR `-` (as before). Left behind: one DELETE_DATA row for TRR/00006 (C1 RAMESH, my delete). The number TRR/00006 was then reused by my real return (V14 RAMESH).
- Voucher numbers of deleted vouchers are reused by the web: my sale SL/00018 (deleted) and my second sale are both SL/00018, as W1 KAPADIA's deleted SL/00018 before them; DELETE_DATA therefore holds three SL/00018 sets (tell them apart by DELETE_TIME / AC_NAME).
- One Playwright run (Sales Order delete) did not exit within 120 s after its work and was ended by the timeout; no browser process was left (`tasklist` showed no chrome-headless-shell).

### Data created (web, company 01, 2026-27)

Party V14 RAMESH 100227. Purchase 041/00023. Sales Order SOR/00010 (deleted, B262). Sale SL/00018 with URD 043/00007 (deleted, B263). Only Tag Entry TGN 00003: tags ORG100036 (4 g), ORG100037 (5 g), ORG100038 (6 g, Mrp 25000), ORG100039 (3 g). Approval Issue TUR/00013 (ORG100039, ORG100036), Approval Return TRR/00006 (both back). Sale SL/00018 (ORG100036, ORG100038, untagged ORG with stone SN). Sales Return SRT/00011 (ORG100036). Wh Sales WHS 00016. In stock now: ORG100036, ORG100037, ORG100039.

### Coverage

| Row | Checks done | Not done / why |
|---|---|---|
| B260 | grid cell place and default N (Purchase and URD modal), typed Y, PR_DETL, MAIN_STOCK | URD with a typed Y not saved (the 041 Y line covers the save rule) |
| B262 / B263 / U286 | messages, requests, SL_ORD_DATA/DETL, AC_DATA, ROJ_MEL, SL_ORD_ADJ both signs, DELETE_DATA by time; purchase refusal with no request | party ledger after the order delete not printed (the order rows are gone, so its 10,000 is gone from AC_DATA) |
| B261 | F1 list columns and rows, pick fill, save rows, second F1 without the returned line | typed sold tag path not run |
| U284 / U285 | Enter walks logged step by step | — |
| U283 | label page text and box fit | physical printer (G29) |
| U287 / U288 / U291 | scroll sizes, box sizes, Esc / Exit | — |
| U289 / U290 | print geometry (format=html render of the same URLs) and titles | Counter print title not run |
| U269 / U270 / U271 / U272 | grids, PDFs (pdftotext), print popups, captions, name boxes | U271 CSV / Excel captions |
| U273 / U275 / U276 / U278 | open state, Cancel, focus, captions, menu visibility | Balance TrFr buttons and Data Import page not pressed / opened (lab rules) |
| B157 / B257 | SL_DETL hidden fields, MRP line money fields, SL_IDTL, KR_NET_WT, MAIN_STOCK KR_NWT | non-zero hidden tag values (no such tag in the lab, as D2) |

## Lane D3 (desktop answers)

## D3: desktop answers for the Mac (Sales hidden cells 2/24/28/31/32/34, RtWith COL_MAST, SL_ROW_CHANGE, Sales Order B262 rest, U283)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, voucher dates typed 15/12/2023. Lane D3, 22 Dec 2026.
Source authority: `unified/src/csharp/DataCareNext/` (Jun 2026). Where NextDm's own source
(`unified/src/csharp_nextdm/DataCareNext/`) has other line numbers they are given as "NextDm :n"; the logic I relied on is the
same in both, with one exception noted under Q1 (col 2). Screenshots: `evidence\desktop\D3-*.png`. SQL: read-only,
`scripts\sql-desktop.ps1 Next23 ...`. No UIA tree walk was used (own helper `lanes\D3\d.py`: screenshots, keys, clicks at
coordinates read from my screenshots, focused element only).

Desktop lock: 10:22-10:30 (Sales), 10:30-10:34 (Wh Sales), 10:35-10:43 (Sales Order create), 10:43-10:46 (Sale against
the order), 10:46-10:50 (order edit + deletes), 10:51-10:52 (sale delete). Each released right after.

### Short answers

| # | Question | Answer | Measured / source |
|---|---|---|---|
| 1 | Lite Sales tag row with a tag Lbr%: LBR_PRC saved? | **0** (path-derived; no lab tag has a Lbr%) | No BAR_DETL row at all has LBR_PRC > 0 (every row LBR_PRC 0, LBR_TYPE `G`, LOT_NO '', EMP_CODE ''). Tag pick fills col 24 from BAR_DETL.LBR_PRC (`TR_SALE.cs:12585`, NextDm :12453); col 24 width 0 (COL_MAST SALES `Lbr%` N); the walk ItAmt 23 → LType 25 crosses it and `MSG_EnterCell` blanks it (:9214-9240, NextDm :9143); save writes col 24 (:15424, NextDm :15257). Side effect when ItRate ≠ 0: see Q1 notes |
| 1 | ITM_LOT / LOT_NO | ITM_LOT '' ; LOT_NO **NULL** | measured on 026/00008 (ORG00009). ITM_LOT = col 2 (:15471, NextDm :15304), tag pick never fills col 2; LOT_NO is not written by Sales at all |
| 1 | GHT_AMT | **0** | measured. Col 28 = round(GhtWt 17 × ItRate 22) in CommPassTotal (:10647, NextDm :10537); GhtWt is hidden and blanked, col 28 itself hidden (COL_MAST `GhtAmt` N) and crossed (LbrAmt 27 → OthAmt 29) |
| 1 | DISC_PRC / DISC_AMT | **0 / 0** | measured. Cols 31/32 hidden (COL_MAST `LDisc%`/`LDiscAmt` N), crossed (OthAmt 29 → TotAmt 35); the tag pick fills 31 only for MsSoftType A/E in a discount period (:12618-12631) |
| 1 | EMP_CODE | **001** = header Employee box | measured. Col 34 width 0 unless MsSoftType E (:8939-8948); then save takes `tEmpCode.Text` (:15473-15486, NextDm :15312), so the walk over col 34 does not matter |
| 2 | Live COL_MAST for Sales RtWith | **no row** (company 01 and 00) → RtWith shown, width 900 (`TR_SALE.cs:8922-8924`) | Next23 COL_MAST SALES rows listed below. Real installs R24/R25 have `RtWith` YES_NO **N** (and `EmpCod` N); Next21 has neither |
| 3 | Live CO_SET.SL_ROW_CHANGE | **N** (00 and 01) | read only. Real R25 has **Y** for companies 01/02, R24/Next21 N |
| 3 | Sales, tag on the last row, live N | hidden cells **blanked** (the row is walked) | session 1: after the pick the cursor stayed on TagNo row 1, no new row ([`D3-s1-tag3.png`](../evidence/desktop/D3-s1-tag3.png)); 20 Enters walked to row 2 ([`D3-s1-rowdone.png`](../evidence/desktop/D3-s1-rowdone.png)). With Y the pick adds a row and jumps to col 1 (:12720-12733, NextDm :12588) so the cells would be **kept** |
| 3 | Wh Sales, tag LBR_TYPE `G`, live N | RATE_CUT_ISU.LBR_TYPE **''** (blanked), LBR_RATE 0, LBR_AMT 0 | measured on 034/00004 (ORG00010). Pick fills col 34 (`TR_WH_SALE.cs:10702`, NextDm :10683); COL_MAST WH_ISU `LType` N; walk ItAmt → OthAmt crosses it; `MSG_EnterCell` (NextDm :8418) blanks it (exempt only 5/6/9); save :13112 (NextDm :13088). With Y: :11007-11021 (NextDm :10988) skips the walk on the last row → kept, which matches B258's real data (R25 SL_ROW_CHANGE Y) |
| 4a | Delete an order whose lines are TAG_SALE / TAG_GEN / DESIGN_ISU flagged, no sale | **Goes through** (source; not producible live) | `BtnDelete_Click` checks only lock date, Upi entry, rights, and for each line with TagNo and col 70 (TAG_STK_LESS) `Y` whether that tag is in SL_DETL (`TR_SALE_ORD.cs:9663-9692`, same NextDm). No flag column is read. Live: CO_SET_NEW.ORD_TAG_STK_LESS = N, so a Lite Sales Order saves all three flags N (:9263-9286); the other writers are Karigar Order / Inword / Purchase-Tag Opening with an order / Wh Sales / Sales. Delete of my order 020/00005 (after a sale adjusted it) → `Are You Sure To Delete This Voucher now?` → `Delete Success.` |
| 4b | Save (edit) of an order already adjusted in a sale | **Goes through, no message** | measured: 020/00005 adjusted by sale 026/00008 (SL_ORD_ADJ 026 `-` 1000); load, Ref No D3O1 → D3O1E, Alt+S → Print Menu (normal save) → SL_ORD_DATA BILL_NO D3O1E; SL_ORD_ADJ: order's `+` 1000 rewritten, sale's `-` 1000 untouched (:9475-9477 delete/rewrite only CO_BOOK 020 rows) |
| 5 | U283: 9-char tag on the desktop label | **Not observable live: no 9-character tag exists** (BAR_DETL / MAIN_STOCK all 8-char `ORG000nn`, `Q4G00002`). Source + W1 screen: it would be **clipped** | BarPrint10 Field5 `{TAG_PRINT_DATA.TAG_NO}` Width 960 twips (48 pt), **EnableCanGrow False** (`extraction_output/rpt_xml/BarPrint10.xml:433-445`). W1's preview [`WF-1-8-desk.png`](../evidence/workflow/WF-1-8-desk.png) (110 %): `ORG00014` spans x 470-537 = 67 px of a 70 px box (48 pt × 1.1 × 96/72); a 9th digit (~8 px) does not fit and a no-grow Crystal field cuts it. Prediction, not measured |

### Q1 details: Sales 026, tag ORG00009 (session 1)

Lite Sales grid on this desktop: TagNo, ItCode, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, RtWith, ItRate, ItAmt, LType,
LbrRate, LbrAmt, OthAmt, TotAmt, Tax%, NetAmt ([`D3-s1-sales-book.png`](../evidence/desktop/D3-s1-sales-book.png)). No ItmLot / Lbr% / GhtAmt / LDisc% / LDiscAmt /
EmpCod column.

Scenario: Tran 1 > Sales, book help `Gold Tax Invoice` ([`D3-s1-sales-open.png`](../evidence/desktop/D3-s1-sales-open.png)), Vch No 00008, date (Home, Shift+End,
Del, `15122023`), party 000203 C1 RAMESH, TagNo `ORG00009` Enter. NextImage .NET box ([`D3-s1-tag2.png`](../evidence/desktop/D3-s1-tag2.png)) → Continue.
Row: ORG 1 pc 5.000 g, ItRate blank, ItAmt 0.00, LType G, LbrRate 100, LbrAmt 500, TotAmt 500, Net 500, GST 3% 15,
Total 515 ([`D3-s1-tag3.png`](../evidence/desktop/D3-s1-tag3.png)). Cursor stayed on TagNo of row 1, no row added (SL_ROW_CHANGE N).

Enter walk, focus measured after each Enter (x of the editor): ItCode → Print Name box (`tItDesc`) → Design → Size →
HuId → Pcs → GrWt → stone grid ItCode (`TEXT_IDTL`) → NetWt → RtWith → ItRate → ItAmt → **LType** (crossed Lbr% 24) →
LbrRate → LbrAmt → OthAmt (crossed GhtAmt 28) → TotAmt (crossed Mrp 30, LDisc% 31, LDiscAmt 32, NtLbrAmt 33, EmpCod 34) →
Tax% → NetAmt → row 2 TagNo ([`D3-s1-rowdone.png`](../evidence/desktop/D3-s1-rowdone.png)). Enter from TagNo went straight to ItCode: **col 2 ItmLot is width 0
live** (see the source note below).

Save Alt+S → Print Menu → Exit ([`D3-s1-save.png`](../evidence/desktop/D3-s1-save.png), [`D3-s1-saved.png`](../evidence/desktop/D3-s1-saved.png)). SL_DETL 026/00008:

| TAG_NO | ITM_LOT | LOT_NO | LBR_PRC | LBR_TYPE | LBR_RATE | LBR_AMT | GHT_AMT | DISC_PRC | DISC_AMT | EMP_CODE | RATE_WITH | NET_AMT |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ORG00009 | '' | NULL | 0 | G | 100 | 500 | 0 | 0 | 0 | 001 | N | 500 |

SL_DATA EMP_CODE 001. Reload with `<` (NextImage box, Continue, [`D3-s1-loaded.png`](../evidence/desktop/D3-s1-loaded.png)) → Delete →
`Are You Sure To Delete This Voucher now?` ([`D3-s1-delask.png`](../evidence/desktop/D3-s1-delask.png)) → Yes → `Delete Success.` ([`D3-s1-deleted.png`](../evidence/desktop/D3-s1-deleted.png)) → OK →
Exit ([`D3-s1-end.png`](../evidence/desktop/D3-s1-end.png)). SL_DETL / SL_DATA / MAIN_STOCK / AC_DATA 00008: 0 rows.

Notes for the web (recorded, no decision):
- **Lbr% on a tag with a metal rate (path-derived, unmeasured):** CommPassTotal compares col 24 with its shadow col 83 on
  every call: if they differ and ItRate ≠ 0, then col 83 = col 24 and **LbrRate = ItRate × Lbr% / 100** (`TR_SALE.cs:10999-11021`,
  NextDm :10885-10900). The tag pick does not set col 83, so a tag with Lbr% 10 and a rate first gets LbrRate replaced by
  rate × 10 %. When the walk blanks col 24, the next CommPassTotal sees 0 ≠ 10 and sets **LbrRate = 0** (and LbrAmt
  follows), so the line arrives at the visible LbrRate cell with 0 and the operator must type it. With ItRate blank/0 (as on
  this lab, [`D3-s1-tag3.png`](../evidence/desktop/D3-s1-tag3.png)), nothing is recomputed: LBR_RATE/LBR_AMT keep the tag values and only LBR_PRC saves 0.
- **Col 2 (ItmLot), sources disagree with the screen:** both sources hide col 2 only when `MsItmWitLotStk` is not Y
  (`TR_SALE.cs:8740-8751`, NextDm :8670-8681), and `MS_OPNCOMP.MfgType()` sets `MsItmWitLotStk = "Y"` unconditionally at company
  open (`MS_OPNCOMP.cs:4994`, called :1325; NextDm :48609, :1332), CO_SET_NEW.ITM_WITH_LOT_STK is N. By source col 2 would be
  1000 wide and visible; the live NextDm shows no ItmLot column and the Enter goes TagNo → ItCode. The installed exe does not
  match the source here. COL_MAST row `LotNo` cannot hide it either (the header text is `ItmLot`, the COL_MAST filter matches
  header text, :9041). Whatever the width, the tag pick never writes col 2, so ITM_LOT is '' for a tag line.

COL_MAST, Next23, BOOK_NAME `SALES`, company 01 (all YES_NO): BagWt N, Counter N, Design Y, Fine N, Ght% N, GhtAmt N, GhtWt N,
Lbr% N, LbrAmt Y, LbrRate Y, LDisc% N, LDiscAmt N, LotNo N, LType Y, Mrp N, OthAmt Y, PrCost N, Size Y, Touch N, West% N.
Company 00 has the same minus GhtAmt / LDisc% / LDiscAmt. **No RtWith, no EmpCod row.**

### Q2: RtWith (SQL only)
Live company 01 (and 00): no `SALES`/`RtWith` row → `MSG_CLEAR` leaves the 900 width from `TR_SALE.cs:8922-8924` → shown
(also seen today, [`D3-s1-sales-book.png`](../evidence/desktop/D3-s1-sales-book.png), value `N`). R24: `RtWith` N for 00 and 01; R25: N for 00, 01, 02; those installs
also have `EmpCod` N. So the installer/real COL_MAST hides RtWith; this lab company simply lacks the row.

### Q3: SL_ROW_CHANGE (read only)
`SELECT CO_CODE, SL_ROW_CHANGE FROM CO_SET` → 00 N, 01 N. Loaded into `MsSlRowChange` at company open
(`MS_OPNCOMP.cs:673`), editable in Settings (`UT_SETTING.cs:4369/4942`, not touched).
- Sales: with N the last-row tag pick leaves the cursor on the row and the operator's Enter walk blanks every hidden cell it
  crosses (session 1; D2 for Fine). With Y (:12720-12733) the pick adds a row, `Col = 1` on it, and `return`: no walk, the
  tag's hidden values (Lbr%, Mrp, Style, BagWt, Ght%, Touch, West%...) stay in the row and are saved, unless the operator goes
  back into the row. A tag picked on a middle row is walked in both cases.
- Wh Sales (session 2): Tran 1 > Wh Sales, 034, Vch 00004, 15/12/2023, Item Type Gold, party 000203, TagNo `ORG00010`
  (BAR_DETL LBR_TYPE `G`, LBR_RATE 100). After the pick (no NextImage box this time) the row showed Fine 3.000, ItRate 0,
  ItAmt 0 and **Received 300.00** (the hidden tag labour, [`D3-s2-tag.png`](../evidence/desktop/D3-s2-tag.png)); the Enter walk (ItName, HuId, Pcs, GrWt, stone
  grid, OthWt, NetWt, Touch, West%, Fine, NetFine, ItRate, ItAmt, **OthAmt**, NetAmt, row 2) left **Received 0.00**
  ([`D3-s2-rowdone.png`](../evidence/desktop/D3-s2-rowdone.png)). Saved (Print Menu Exit). RATE_CUT_ISU 034/00004: TAG_NO ORG00010, **LBR_TYPE ''**, LBR_PRC 0,
  LBR_RATE 0, LBR_AMT 0, NWT 3, FINE 3, NET_AMT 0. Deleted (`Are You Sure To Delete This Voucher now?` → `Delete Success.`,
  [`D3-s2-delask.png`](../evidence/desktop/D3-s2-delask.png), [`D3-s2-deleted.png`](../evidence/desktop/D3-s2-deleted.png)); RATE_CUT_ISU / RATE_CUT_DATA / MAIN_STOCK / AC_DATA 0 rows.
  So with the live N the desktop blanks LType like the web does today; B258's `N` comes from companies with Y, where the
  last-row pick skips the walk (TR_WH_SALE.cs:11007-11021). Lite also skips the TOUCH_MAST labour lookup on the pick
  (`MsSoftType != "L"` in :10755).

### Q4: Sales Order (B262 rest)
Sessions 3-6. Order 020: Ref `D3O1`, party 000203, untagged line ORG 1 pc 2.000 g, RtFix N, ItRate 6000, LType G, LbrRate
100 → ItAmt 12000, LbrAmt 200, Total 12200, Upi/Cash advance 1000 ([`D3-s3-before-save2.png`](../evidence/desktop/D3-s3-before-save2.png)). Saved as **00005**
(SL_ORD_DETL flags TAG_SALE N / TAG_GEN N / DESIGN_ISU N; SL_ORD_ADJ 020 `+` 1000).
- Operator slip first (lab incident, not a finding): typing `20/12/2023` into the row's DelDate cell gave `20//1/2/20`;
  Save raised `Unhandled exception ... String was not recognized as a valid DateTime.Couldn't store <20//1/2/20> in
  ORD_DEL_DATE Column. Expected type is DateTime.` ([`D3-s3-save.png`](../evidence/desktop/D3-s3-save.png)) → Continue. It had already written **SL_ORD_DATA 00004**
  (header only, no DETL / AC_DATA / ADJ). I cancelled and later deleted 00004 from the screen (`Delete Success.`,
  [`D3-s5-orphan-deleted.png`](../evidence/desktop/D3-s5-orphan-deleted.png)). The order header is written before the lines and nothing rolls it back.
- Sale against it: Sales 026/00008, Ref D3S1, ORG00009, Ord No grid `00005` + Enter → `DataCare HD Help` of pending orders
  (C1 RAMESH 00005 1000.00, Q1 RAMESH 00003 5000.00, [`D3-s4-ordhelp2.png`](../evidence/desktop/D3-s4-ordhelp2.png)) → Enter → Ord Amt 1000, Os -485
  ([`D3-s4-ord.png`](../evidence/desktop/D3-s4-ord.png)); saved. SL_ORD_ADJ: 020/00005 `+` 1000, 026/00008 `-` 1000.
- **4b edit:** Sales Order, `<` loads 00005 with no warning ([`D3-s5-load.png`](../evidence/desktop/D3-s5-load.png)); Ref No → `D3O1E`, Alt+S → Print Menu (normal
  save, no message, [`D3-s5-editsave.png`](../evidence/desktop/D3-s5-editsave.png)). SL_ORD_DATA BILL_NO D3O1E, NET 12200, ADV 1000; DETL 1 row; SL_ORD_ADJ both rows
  as before. `BtnSave_Click` (:8925-9060) has no adjusted-order check; it deletes and rewrites only the order book's own
  SL_ORD_ADJ rows (:9475-9477).
- **4a delete:** reload 00005 → Delete → `Are You Sure To Delete This Voucher now?` ([`D3-s5-delask.png`](../evidence/desktop/D3-s5-delask.png)) → Yes →
  `Delete Success.` ([`D3-s5-deleted.png`](../evidence/desktop/D3-s5-deleted.png)). SL_ORD_DATA/DETL, AC_DATA, ROJ_MEL 0 rows; DELETE_DATA 020/00005 VCH_VAL_CR 1000;
  the sale's `-` row stayed until the sale was deleted. Flagged lines could not be made on the live Lite: CO_SET_NEW
  ORD_TAG_STK_LESS = N so the Sales Order screen saves DESIGN_ISU / TAG_GEN as cols 66/67 (`N`) (:9263-9286), and the only
  other writers are other screens (`TR_INOUT.cs:9954` INWORD, `TR_PURC.cs:13627`, `TR_TAG_OPBL.cs:11303-11312`,
  `TR_APR_ISU.cs:6396` KARIGAR ORDER, and the sale/wh-sale TAG_SALE updates). The delete code (:9663-9692) reads none of
  the three flags, so a flagged order with no sale deletes the same way. The only refusal text is
  `You Cant Delete This Order Because  This Tag <tag> Sales With  Book =  <book> And Vch No = <no> And Sr No = <sr> ... `
  (tagged line with col 70 `Y` whose tag is in SL_DETL, :9690).
- Sale deleted afterwards (session 6, [`D3-s6-deleted.png`](../evidence/desktop/D3-s6-deleted.png)): SL_DETL/SL_DATA/MAIN_STOCK/AC_DATA/BILL_OS_DATA 0, SL_ORD_ADJ
  for order 00005 0 rows.

### Q5: U283
`SELECT TAG_NO, LEN(TAG_NO) FROM BAR_DETL GROUP BY TAG_NO HAVING LEN(TAG_NO) >= 9` → no rows (also none in stock). The
desktop numbers tags `ORG` + 5 digits here (location 00), so no 9-character label exists, and making one needs a Tag
Opening that this lab cannot delete (NextImage, LAB.md data notes). I did not open Tag Print: with only 8-character tags it
would repeat W1's [`WF-1-8-desk.png`](../evidence/workflow/WF-1-8-desk.png). Answer from the report file + that screen: Field5 is 960 twips wide (48 pt), Arial 9
bold, CanGrow False, so a 9-character number is clipped at the right edge (8 chars already fill 67 of 70 px at 110 %).
Not measured on a 9-character tag.

### Vouchers created / deleted (all mine, all deleted)

| Voucher | Status |
|---|---|
| Sales Gold Tax Invoice 026/00008 (ORG00009, C1 RAMESH 000203), session 1 | created, **deleted** (0 rows) |
| Wh Sales 034/00004 (ORG00010, C1 RAMESH) | created, **deleted** (0 rows) |
| Sales Order 020/00004 (header only, after the DateTime exception) | created by the failed save, **deleted** from the screen |
| Sales Order 020/00005 (D3O1 → D3O1E, ORG 2 g, adv 1000) | created, edited, **deleted** (`Delete Success.`) |
| Sales 026/00008 (ORG00009 + Ord No 00005, session 4; number reused) | created, **deleted** (0 rows, ADJ 0) |
| Masters | none created (used C1 RAMESH 000203 and in-stock tags ORG00009 / ORG00010; both back in stock) |

DELETE_DATA now has my rows 020/00004 (1000), 020/00005 (1000) and the Sales / Wh Sales deletes, as any desktop delete does.

### Lab incidents
- NextImage .NET box (`Cannot open database "NextImage" requested by the login. The login failed. Login failed for user
  'sa'.`) on each Sales tag pick / reload: Continue (known). The Wh Sales pick did not raise it.
- The NextDm window shows `(Not Responding)` for ~15 s before that box ([`D3-s1-tag.png`](../evidence/desktop/D3-s1-tag.png)).
- Windows Update / Security toasts covered the bottom-right buttons; dismissed with their own X before clicking Delete.
- Sales Order DelDate typing slip and partial header save (above).
- I never clicked the ribbon Exit or Lite Soft; every form was closed with its own Exit; no other lane's tab was open.

### Coverage
| Check | Result |
|---|---|
| Q1 tag with Lbr% in stock | none exists (SQL) → source answer |
| Q1 hidden cols 2/24/28/31/32/34 on Lite, walk crossings | screen (focus x per Enter) + COL_MAST + source; col 2 source/exe mismatch noted |
| Q1 saved SL_DETL ITM_LOT / LOT_NO / LBR_PRC / GHT_AMT / DISC / EMP_CODE | pass (SQL, 026/00008) |
| Q1 Lbr% → LbrRate recompute with a rate | source only (lab tags have no Lbr%, ItRate blank) |
| Q2 COL_MAST RtWith | SQL Next23 / R24 / R25 / Next21 |
| Q3 SL_ROW_CHANGE live value | N (SQL, read only) |
| Q3 Sales last-row tag with N | walked (screen); Y path source only |
| Q3 Wh Sales LBR_TYPE with N | '' (screen + SQL) |
| Q4a flagged order delete | source + live delete of an adjusted, unflagged order (flags not producible on live Lite) |
| Q4b adjusted order edit save | pass, no refusal (screen + SQL) |
| Q5 9-char label | not observable (no 9-char tag); report-file + W1 screenshot measurement |
| Cleanup | all D3 vouchers deleted, SQL 0 rows |
