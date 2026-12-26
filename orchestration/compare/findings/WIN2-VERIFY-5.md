# Win(2) fix verification, round 5 + desktop answers (21 Dec 2026)

Lab web built from `main` **bcf80d8f** (contains #491 #493 #495 #499 #500 #501 #503 #504 #506 #511 since round 4's
acd11820). Lanes: V12 (web re-test of those merges at 1366x768), D2 (desktop answers asked by the Mac on issue #480,
live Lite NextDm + source), plus the lead's trace of the Stock Adjust TR_TYPE `P` and the MainAcSumm.rpt search. The
R4 real-data replay on bcf80d8f follows in its own PR. Earlier rounds: [1](WIN2-VERIFY-1.md), [2](WIN2-VERIFY-2.md),
[3](WIN2-VERIFY-3.md), [4](WIN2-VERIFY-4.md).

## Summary

- **V12: 20 PASS** (U265, B250, B248, B148 / #495 MRP blanking, B147, B144 follow-up, U279, U280, U266, B251, U262,
  U263, U264, U268, U277, #501 dates, U136/U137 sanity, **B247** on a new F-type PURC RETURN book); B249 PASS on the
  branch with the rate fill blocked by lab data (no Daily Rate for the day); U267 PASS except the Group wording
  (answered by D2); **U274 PARTIAL** (filed U282); new low **U281** (Wh Sales print below the form).
- **D2:** on Lite Sales every hidden cell the Enter walk crosses is blanked (Counter col 4, cols 6 and 8 exempt; Fine
  recomputed from NetWt + GhtWt); a no-tag line saves TBL_CODE ''. Group Trade Type values are BAL_GR data copied
  from the old company (a fresh company shows `GOLD`; the web's `Gold` matches only the Item Type combo). D1's
  leftover party D1 PARTY is deleted.
- **Stock Adjust TR_TYPE `P`:** written by the save of the installed NextDm.exe (12 Jul 2025), whose embedded insert
  maps `'+' THEN 'P'`; both source trees (Jun 2026 `csharp` and `csharp_nextdm`) map `'+' THEN 'I'`
  (`Ac_Stock.cs:54`, called from `TR_TAG_CAN.cs:5271`). No triggers in Next23; ENTRY_TIME equals the voucher time.
  Per D13 the web keeps `I`; recorded as an installed-build difference (the `csharp_nextdm` decompile is not that exe
  for this statement).
- **MainAcSumm.rpt** (Ledger drill-down &Main print, `RP_LEDR.cs:11683`) is in none of the four desktop installs on
  this laptop (`C:\DataCareNextS` 247 .rpt, `C:\DataCareNextS-2020` 128, `C:\DataCareSetup` 155,
  `C:\DataCareNext-2026-staging` 0): owner item (the Mac notes it on G119).

## New plan rows

| ID | Gap | WP |
|---|---|---|
| U281 | Wh Sales: the print shown after Save sits below the form; the work area scrolls 1102/724 | WP-A2 |
| U282 | Books: boxes still overlap (Trfr Book over Vch Serice, Book Short over Book Name, Item Type over Transaction Name) | WP-C1 |

## Lane V12 (web re-test)

## VERIFY-V12 (Win(2) fix verification round 5, lane V12; web main bcf80d8f, company 01, year 2026-27, 1366x768)

Test data: party `V12 RAMESH` (web 100223, Party master, `Data Are Saved.`). Drivers: `lanes\V12\`. Desktop behaviour from the earlier findings (WIN2-QA-1/2/3, D1, VERIFY-V6..V11) and the source lines cited; desktop re-run only where stated.

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| U265 Tag Opening Enter from Date, clear + print after save | #503 | PASS | `/txn/tag-opening` opens in Voucher No 00014; Enter -> Date (21/12/2026); Enter -> **Item Type** (G); Enter -> Item code row 1 (desktop Vch No > Vch Date > It Type > grid ItCode, TR_TAG_OPBL.cs:11928-11935, :12561-12597). Typed 4 tags (Q4Q4G 10 g; ORG 5 g lbr G 100; ORG 5 g lbr G 100; ORG 5 g Mrp 25000), Save: `Saved — voucher #14 · 4 tag(s)`, Voucher No at once **00015**, empty grid, Print Menu (Original / Duplicate / Triplicate, Print, View, Exit) open (desktop CLEAR_DATA + BtnPrint_Click :11133-11138; print-choice difference recorded in desktop-adaptations "Tag Opening print choice (U265)"). | [`V-U265-date-enter-web.png`](../evidence/verify/V-U265-date-enter-web.png), [`V12-top-filled-web.png`](../evidence/verify/V12-top-filled-web.png), [`V-U265-web.png`](../evidence/verify/V-U265-web.png) |
| B250 Tag Opening LBR_PRC on gram labour | #500 | PASS | Same voucher TOP 00014, row 1 item Q4Q4G (ITEM_MAST LBR_PRC 8, IT_LBR_RATE 450), nothing typed in the labour cells: screen LType G, LbrRate 450.00, LbrAmt 4500.00. BAR_DETL Q4G100004: **LBR_PRC 0.0000**, LBR_TYPE G, LBR_RATE 450, LBR_AMT 4500 = desktop Q4G00001 (LBR_PRC 0 / G / 450 / 4500, WIN2-QA-2 Q4-03). Lite COL_MAST TAG_DETL `Lbr%` = N on the web company. | [`V12-top-filled-web.png`](../evidence/verify/V12-top-filled-web.png), SQL BAR_DETL TOP 00014 |
| B248 Wh Sales no tag labour (Lite) | #491 | PASS | Wh Sales WHS, V12 RAMESH (100223). Issue grid columns on screen: TagNo, ItCode, Pcs, GrWt, OthWt, NetWt, Touch, West%, Fine, ItRate, ItAmt, OthAmt, NetAmt (no LType / LbrRate / LbrAmt / Lbr% / Mrp / ORate / OFine). Line 1 tag ORG100025 (my Tag Opening tag, labour G 100 = 500 on BAR_DETL) + Enter, ItRate 6000: ItAmt 30,000.00, NetAmt **30,000.00** (no 500). Saved WHS 00010: RATE_CUT_ISU line 1 LBR_TYPE '', LBR_RATE 0, LBR_AMT 0, NET_AMT 30,000; RATE_CUT_DATA SL_LBR_AMT 0; AC_DATA only party Dr 55,000 / SALES Cr 55,000 (no LBRINC legs 15/16). Desktop: SL_LBR_AMT 0, bill without the tag labour (WIN2-QA-1 Q2-02, [`Q-whsales-3-desk.png`](../evidence/finalqa/Q-whsales-3-desk.png); COL_MAST WH_ISU LType/LbrRate/LbrAmt N). | [`V-B248-whs-filled-web.png`](../evidence/verify/V-B248-whs-filled-web.png), SQL WHS 00010 |
| #495 / B148 Wh Sales MRP tag, hidden cells blanked | #495 | PASS | Same voucher, line 2 tag ORG100027 (my tag, BAR_DETL ITM_MRP 25000, no labour) + Enter: ItAmt **25,000.00**, NetAmt **25,000.00**, ItRate blank, no Mrp cell on screen; Enter walk Pcs > GrWt > OthWt > NetWt > Touch > West% > ItRate > Per > OthAmt > next TagNo, amounts unchanged. Saved RATE_CUT_ISU line 2: ITM_RATE 0, **ITM_AMT 25,000, ITM_MRP 0, ITM_OTH_RATE 0, ITM_OTH_FINE 0**, LBR_* 0, OTH_AMT 0, NET_AMT 25,000; RATE_CUT_DATA SL_ITM_AMT 55,000 / SL_NET_AMT 55,000. Equal to the desktop D1 part 2 (034/00003 ORG00011: ITM_AMT 25000, ITM_MRP 0, ITM_OTH_RATE 0, ITM_OTH_FINE 0, NET_AMT 25000; NextDm TR_WH_SALE.cs:9823-9846, MSG_EnterCell :8424-8456). Note (D1): the Jun 2026 authority :9838 prices at the MRP only for one customer's registration; the web follows NextDm, as the running Lite desktop does. | [`V-B248-whs-filled-web.png`](../evidence/verify/V-B248-whs-filled-web.png), SQL WHS 00010 |
| B147 Wh Sales print right after save | #495 | PASS + V12-01 (low, nearby) | WHS 00011 (ORG100028, 6000 = 30,000): Save -> `Saved voucher 00011`, Voucher No at once 00012, and the saved voucher's print shows in the page with no Load (iframe `Wholesale Sale print`: WHOLESALE SALE, V12 RAMESH, Vch No 00011, GOLD ORNAMETNS (ORG100028) 1 5.000 5.000 ... 30,000.00, Oppning Bal 55,000 Dr, Closing Bal 85,000 Dr). Same after WHS 00010 and 00012. Desktop: CLEAR_DATA then BtnPrint_Click (NextDm TR_WH_SALE.cs:13427, :13438-13439); in-page print recorded in desktop-adaptations "Wh Sales after Save (B244, B147)". Nearby: the print panel is added **below** the form, so the work area scrolls 1102/724 after the save and the print starts at y 718 (out of view) - see V12-01. | [`V-B147-web.png`](../evidence/verify/V-B147-web.png), [`V-B147-saved-web.png`](../evidence/verify/V-B147-saved-web.png), [`V-B147-print-web.png`](../evidence/verify/V-B147-print-web.png) |
| B144 follow-up: approval import copies touch / westage / fine / bag wt / labour %; Rate Cut col 62 | #493 | PASS (Wh Sales) / Rate Cut not Lite | Approval Isu TUR 00011 (V12 RAMESH: ORG100026; ORG100029 with Touch 92 typed). Wh Sales, Apr No + Enter: `Approval Help` (VchNo, VchDate, PartyName, TagQty, Year, Book), typed 00011, Enter: confirm `All Approval Tag In This Voucher Import?` (TR_WH_SALE.cs:16622) Yes: party 100223, 2 lines (line 2 Touch 92, Fine 4.600). Saved WHS 00012: RATE_CUT_ISU per line = APR_DETL: KR_NET_WT 5 / 5, KR_TOUCH 0 / 0, KR_WEST_PRC 0 / 0, **KR_FINE 5.000 / 5.000**, BAG_WT 0 / 0, LBR_PRC 0 / 0, ITM_TOUCH 92 on line 2, OLD_SRNO (col 62) 1 / 2 = APR_DETL.OLD_SRNO, ISU_NO 00011; APR_DETL ISU_REC Y. Hidden labour kept (LBR_AMT 500 each, NET_AMT 500): the bulk import is not walked (`:16997` tAcCode.Focus, plan B148 note). Only KR_FINE / KR_NET_WT / touch carry non-zero values on this company (the tag rows have no westage, bag weight or Lbr%), so the zero copies prove less. Rate Cut is not in the Lite web (`This screen is not part of the Lite edition.`, V11), col 62 not testable here. Observation: after the import the focus is on BODY (desktop ends on `tAcCode.Focus()`, `:16997`); not filed. | [`V-B144-apr-ask-web.png`](../evidence/verify/V-B144-apr-ask-web.png), [`V-B144-imported-web.png`](../evidence/verify/V-B144-imported-web.png), [`V-B144-saved-web.png`](../evidence/verify/V-B144-saved-web.png), SQL |
| B249 Approval Isu tag rate from the rate master | #491 | PASS (no-rate-view branch) / fill BLOCKED (no 21/12 daily rate) | Approval Isu TUR 00011 dated 21/12/2026, V12 RAMESH, tag ORG100026 (ORG, group GO, no MRP) + Enter: ItRate stays 0, row shows Pcs 1, GrWt 5, NetWt 5, Touch 0; saved APR_DETL ITM_RATE 0, ITM_AMT 0, LBR_AMT 500, NET_AMT 500. This is the desktop's own result here: the fill runs only when `DC_Main.RtView != null` (TR_APR_ISU.cs:5073), and RtView holds only the RATE_MAST rows **of the login date** (MS_OPNCOMP.cs:1368-1376); the web company has GO rates on 02/12 and 20/12/2026 but **none on 21/12**, so the desktop would also leave the tag's ITM_RATE 0. The web code reads the same rule (`modules/tour/approvalTagRate.ts`: `rateViewLoaded` = a row of the business day). The 7042-style fill itself could not be shown without saving a Daily Rate for 21/12/2026 on the shared company (other lanes' Sales prices), which I did not do. Note: the desktop with `MsRateMastOpen` Y sets `MsDailyRateGen` at login when today's rate is missing (:1377), so a desktop operator is normally asked for today's rate first. Re-test: on a day with a RATE_MAST row for the login date, Approval Isu tag pick of a GO tag gives ItRate = GR_RATE/10. | [`V-B249-isu-tag-web.png`](../evidence/verify/V-B249-isu-tag-web.png), [`V-B249-isu-filled-web.png`](../evidence/verify/V-B249-isu-filled-web.png), SQL APR_DETL TUR 00011, RATE_MAST |
| U279 Sales fits 1366x768 in every state | #506 | PASS | `/txn/sales` (lanes\V12\u279.mjs): no book `main.content` 724/724, document 768/768, no horizontal overflow; book SL 724/724; filled (V12 RAMESH, ORG 2 g 6000 + GST = 12,360, Card 12,360 CARD A/C) 724/724; after Alt+S `Saved — Voucher #16` (Vch No 00017): **724/724**, the Saved panel (net/tax/cgst/sgst/total + the TAX INVOICE print) opens over the form above the action bar with a Close button; after Close 724/724. Recorded in desktop-adaptations "Desktop form layout of the voucher screens" (Sales, U02). | [`V-U279-nobook-web.png`](../evidence/verify/V-U279-nobook-web.png), [`V-U279-filled-web.png`](../evidence/verify/V-U279-filled-web.png), [`V-U279-web.png`](../evidence/verify/V-U279-web.png), [`V-U279-closed-web.png`](../evidence/verify/V-U279-closed-web.png) |
| U280 Tag Cancel first Update saves | #506 | PASS | New TGC 00006: ORG100030 + Enter, Save `Saved voucher 00006`. Reloaded, `Previous voucher` -> 00006 (line 1 ORG100030), clicked TagNo line 1, Ctrl+A, typed ORG100031, Esc, **one** click on Update: `Updated voucher 00006`, one `PUT /api/stock/tag-cancel/00006 200`, no message box. BAR_CAN_DETL TGC 00006 line 1 ORG100031 (TBL_CODE 001); MAIN_STOCK only ORG100031 out (TR_TYPE O, 5.000), ORG100030 back in stock. Desktop BtnSave_Click saves the committed grid in the same click (TR_TAG_CAN.cs:4942, :4994-5017). | [`V-U266-tc-web.png`](../evidence/verify/V-U266-tc-web.png), [`V-U280-web.png`](../evidence/verify/V-U280-web.png), SQL |
| U266 Stock Adjust / Tag Cancel typed tag: Sign '-' and next row | #503 | PASS | Stock Adjust SAJ 00005: TagNo line 1 typed ORG100030 + Enter: row filled (ORG, Counter 001, **Sign -**, Pcs 1, 5.000 / 5.000, Fine 5.000) and focus **TagNo line 2**. Tag Cancel (TGC 00006 above): ORG100030 + Enter fills the row and focus goes to TagNo line 2 (Tag Cancel has no Sign cell on the web row). Desktop TR_TAG_CAN.cs:3980-3982 (Sign '-'), :4029-4050 (next row, col 1); [`Q-stockadj-3-desk.png`](../evidence/finalqa/Q-stockadj-3-desk.png). | [`V-U266-sa-web.png`](../evidence/verify/V-U266-sa-web.png), [`V-U266-tc-web.png`](../evidence/verify/V-U266-tc-web.png) |
| B251 Stock Adjust tag-less line counter | #500 | PASS | Same SAJ 00005, line 2: ItCode ORG + Enter -> Counter line 2 (blank); Enter opens the counter help (`Counter / Code`, `MAIN STOCK 001`); Enter picks it: Counter 001. Sign + (typed over the default '-'), Pcs 1, GrWt 0.500: NetWt / Fine 0.500. Save `Saved voucher 00005` + Print Menu. MAIN_STOCK SAJ 00005: line 2 TAG_NO N, NWT 0.5, FINE 0.5, **TBL_CODE 001** (desktop 063/00002 sr 2 TBL_CODE 001, [`Q-stockadj-5-desk.png`](../evidence/finalqa/Q-stockadj-5-desk.png)). Observation, not filed: desktop MAIN_STOCK 063 rows with sign + carry TR_TYPE `P`, the web writes `I`; both sources' Tag_Can_Stk write `CASE WHEN A.ITM_SIGN = '+' THEN 'I'` (Ac_Stock.cs:54 main and NextDm), so the desktop's P does not come from the source we have (lead to check if it matters). | [`V-B251-help-web.png`](../evidence/verify/V-B251-help-web.png), [`V-B251-filled-web.png`](../evidence/verify/V-B251-filled-web.png), [`V-B251-saved-web.png`](../evidence/verify/V-B251-saved-web.png), SQL |
| U262 Cash/Bank multi-line grid party balance | #503 | PASS | Cash Received (`/txn/receipt`), Multi-line ticked: label under the grid `: Amt`; Line 1 party 100223 + Enter: **`86000.00 : Dr Amt`** (SQL Cr - Dr of 100223 in 2026-27 = -86,000); Line 2 party 100222 + Enter: **`126575.00 : Cr Amt`** (SQL +126,575); Cancel: `: Amt`. Desktop TR_CASH.cs:2275-2289 / :2786-2804 / :2664, [`Q-cashrec-8-desk.png`](../evidence/finalqa/Q-cashrec-8-desk.png) (`7785.00 : Cr Amt`). Not saved. | [`V-U262-line1-web.png`](../evidence/verify/V-U262-line1-web.png), [`V-U262-web.png`](../evidence/verify/V-U262-web.png) |
| U263 Order Cancel help, Enter walk, focus after save | #503 | PASS | Sales Order SOR 00008 (V12 RAMESH, ORG 4 g 6000 + labour 450, advance 5000, `Sales order #8 saved`). Order Cancel: Vch No > Vch Date > OrdNo; Enter opens `Pending orders` with **8 columns** Party Name, AcCode, VchNo, Order Dt, Amount, AdjAmt, **Year, Book** (`V12 RAMESH 100223 00008 21/12/2026 5000.00 0.00 2026-2027 SOR`). After the pick Enter visits AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt, PaidAmt, PaiidAc, **Paid Ac Name**, then next row OrdNo (desktop TR_SL_ORD_ADJ.cs:2774-2779; read-only display of AcCode / Ac Name / OrdAmt / PaidAmt / Paid Ac Name recorded in desktop-adaptations "Order Cancel read-only Enter stops (U263)"). AdjAmt 4500, KsarAmt 500, Save: `Posted — Order Cancel #5`, cursor in **Vch No = 00006** (next number) (desktop CLEAR_DATA `tVchNo.Focus()`, :3181). | [`V-U263-help-web.png`](../evidence/verify/V-U263-help-web.png), [`V-U263-filled-web.png`](../evidence/verify/V-U263-filled-web.png), [`V-U263-web.png`](../evidence/verify/V-U263-web.png) |
| U264 Fine Jv Ac Name stop; Contra CrAmt then DrAmt | #503 | PASS | Fine Jv: Vch No > Vch Date > metal > Cr/Dr row 1 (DR) > AcCode row 1; 100223 + Enter -> **Ac Name row 1** (editable input, `V12 RAMESH`) -> It Desc -> CrFine (0.000) -> DrFine (desktop AcCode, Ac Name, It Desc, CrFine, DrFine, [`Q-finejv-3-desk.png`](../evidence/finalqa/Q-finejv-3-desk.png)). Contra: Voucher No > date > Dr/Cr row 1 (DR) > Account; BANK + Enter -> Name (BANK A/C) -> Narration -> **CrAmt (0.00)** -> Amount (DrAmt) (desktop TR_CONTRA.cs:2032-2075, [`Q-contra-5-desk.png`](../evidence/finalqa/Q-contra-5-desk.png)). Not saved. | [`V-U264-finejv-web.png`](../evidence/verify/V-U264-finejv-web.png), [`V-U264-contra-web.png`](../evidence/verify/V-U264-contra-web.png) |
| U267 Tag Print columns; Party Lcs No; Group Trade Type | #503 | PASS (Tag Print, Party recorded) / Group BLOCKED | Tag Print grid headers: Sr, Y/N, TagNo, ItCode, Counter, Design, Size, Pcs, GrWt, NetWt, LbrRate, LbrAmt, OthAmt, Mrp, KrCode = the Lite desktop's columns except LCode (desktop [`Q-tagprint-2-desk.png`](../evidence/finalqa/Q-tagprint-2-desk.png) lists LCode; web COL_MAST TAG_DETL `LCode` = N, so hidden by the company's own setup, UT_TAG_PRINT.cs:2035-2052); GhtWt / Touch / West% / Fine gone. Party: Pan No > State > District > Main Ac, no `Lcs No` box (0 elements); recorded in desktop-adaptations "Party has no Lcs No box (U267, C5-21)". Group Trade Type wording (`Gold` vs `GOLD`): the plan row is still open for a check on a fresh desktop company; this lab may not create companies, so not checked (BLOCKED). | [`V-U267-tagprint-web.png`](../evidence/verify/V-U267-tagprint-web.png), [`V-U267-party-web.png`](../evidence/verify/V-U267-party-web.png) |
| U268 Party Opening Enter on Cr/Dr lists | #503 | PASS | Party Opening, Party Code 100223 + Enter -> VchNo row 1 -> opening-amount -> `Opening Amount Cr or Dr` -> opening-gold -> `Opening Gold Fine Cr or Dr` -> opening-silver -> `Opening Silver Fine Cr or Dr` -> **Save** (desktop TR_AC_OPBL.cs:3152-3181: cboSilver focuses Save). The next Enter on Save saved the form (`POST /api/ac-opbl 200`): an all-zero OP_DATA row for my own party 100223 (OP_AMT 0, FINE_BAL 0, no AC_DATA), as the desktop's Enter on Save would. | [`V-U268-web.png`](../evidence/verify/V-U268-web.png) |
| U274 Books Enter in Vch Serice with no slot rows | #504 | PARTIAL (V12-02) | Books, blank form: Enter in Vch Serice 3x stays in **Vch Serice** (no loop to Trfr Book) (MS_BOOK.cs:2974-2983). With a transaction name chosen (PURC RETURN) the grid fills 3 slot rows and Enter from Vch Serice goes to Account Desc row 1, then AcCode. Left: the row's second part, `Trfr Book overlaps the Vch Serice box`, is unchanged: boxes `book-vchSeries` 413-563 px and `book-trfrBook` 556-626 px (7 px overlap); same kind elsewhere on the form: `book-name` 499-799 under `book-short` 727-797, `book-family` (Transaction Name) 408-608 under `book-itemType` 545-675. | [`V-U274-norows-web.png`](../evidence/verify/V-U274-norows-web.png), [`V-U274-web.png`](../evidence/verify/V-U274-web.png), [`V12-books-open-web.png`](../evidence/verify/V12-books-open-web.png) |
| B247 Purchase Rtn on a non-tax (F) book | #492 | PASS | Web only (as asked): Masters > Books, new book **V12 `V12 RTN`** (short V12RT, Cur In Use Yes, Transaction Name PURC RETURN, Item Type All, Outword, **Invoice type Free = F**; slot rows filled from the family: 1 PURCHASE, 2 CASH, 3 ROUNDOFF) -> `Data Are Saved.`; BOOK_DATA V12 BOOK_TYPE F, MAIN_BOOK PURC RETURN. PRT left untouched (T). Purchase Return, book V12: Tax **(none)**, Tax % **0** at once. V12/00001: supplier 100223, Bill V12R1, tag Q4G100004 (Q4Q4G 10 g, making 450/g), Rate 6000: foot `Taxable ₹64,500 · Tax ₹0 · Total ₹64,500`; saved `Return saved — Voucher #1 · debited supplier ₹64,500` (first save went out without the rate, 4,500, and was corrected with Load + Update). PR_DATA NET 64,500, **TAX_AMT 0, TOT 64,500**; AC_DATA 2 legs only: supplier Dr 64,500, PURCHASE Cr 64,500 (no GSTINPUT); TAX_DATA 0 rows for book V12. Desktop (WIN2-QA-1 Q2-01, [`Q-purchasertn-2-desk.png`](../evidence/finalqa/Q-purchasertn-2-desk.png)): book 048 F, Net = Total 61,000 (10 g x 6000 + 1,000 labour), Tax 0, no GST row; tax only for book type T (TR_KR_ISU.cs:4563-4577, Ac_Tax.cs:229-246). Same shape. Note: the task text called it a "Sales Return" book; B247 and PRT are the Purchase Rtn family, so the new book is a PURC RETURN book. | [`V-B247-book-saved-web.png`](../evidence/verify/V-B247-book-saved-web.png), [`V-B247-filled-web.png`](../evidence/verify/V-B247-filled-web.png), [`V-B247-edit-web.png`](../evidence/verify/V-B247-edit-web.png), [`V-B247-updated-web.png`](../evidence/verify/V-B247-updated-web.png), SQL |
| U277 Data Backup Exit and Esc | #504 | PASS | Backup Data bar: Select, Backup, Cancel, **Exit**, Check File. Opened from Data Backup in the menu (after the dashboard): Esc -> back to the dashboard; again, Exit -> back to the dashboard; no backup request sent (UT_BKP.cs:1126-1135, :1162-1168). (Opened as the first page of a fresh tab, Esc stays: the screen closes with `router.back()`, which has no page to go back to; an operator always arrives from another page, so not filed.) Nothing pressed inside the form. | [`V-U277-backup-web.png`](../evidence/verify/V-U277-backup-web.png) |
| #501 default dates on the IST business day | #501 | PASS (no plan row) | The commit (`fix(dates): business-day today in IST, not UTC (huid-report and other default dates)`) names no plan row: it is test-side (huidSeed waits for the default dates; localDate test of 23:30 UTC = next day in IST) and says the screen already reads the browser's local day. HuId Report opened at 07:5x IST 21 Dec: From **21/12/2026**, To **21/12/2026** (RP_HUID.cs:1620-1621 system date). At this hour UTC is also 21 Dec, so the 00:00-05:30 IST window the fix is about was not exercised here. | [`V-501-huid-web.png`](../evidence/verify/V-501-huid-web.png) |
| U136, U137 (quick look, #504) | #504 | PASS (sanity) | Tag Stock opens with It Type **G** (gold company; RP_TAG.cs:3584-3591). Company: Esc closes the form (went back to the previous page) (MS_COMPANY.cs:6313-6316). B155, B156, U138-U144: not on the screens of this round, not looked at. | console output (ui4.mjs) |
| U274 / U277 note | - | - | `U274` and `U277` are the only Win(2) rows in #504's commit message (`Win2 U277`, `Win2 U274`); its B147/B148 there were renumbered B155/B156. | - |

Test data left on the web (all V12 RAMESH 100223 unless stated): Party V12 RAMESH; Party Opening OP_DATA 100223 all zero (Enter on Save, U268); Tag Opening TOP 00014 (Q4G100004, ORG100025-27, ORG100027 Mrp 25000) and TOP 00015 (ORG100028-31); Wh Sales WHS 00010 (ORG100025 + MRP tag ORG100027), WHS 00011 (ORG100028), WHS 00012 (approval import of TUR 00011: ORG100026, ORG100029); Approval Isu TUR 00011 (billed by WHS 00012); Sales SL 00016 (ORG 2 g, card); Tag Cancel TGC 00006 (now ORG100031); Stock Adjust SAJ 00005 (ORG100030 out, tag-less ORG 0.5 g in, counter 001); Sales Order SOR 00008 and Order Cancel ORC 00005 (adj 4500, ksar 500); **book V12 `V12 RTN`** (PURC RETURN, type F) and Purchase Return V12/00001 (Q4G100004, 64,500). Not saved: Cash Received, Fine Jv, Contra (Enter walks only); an Order Cancel walk on V1 RAMESH's order 00005 (and C1's in row 2) was cancelled without saving. Desktop: not touched, lock not taken (desktop behaviour from WIN2-QA-1/2/3, D1 and the source lines cited). Daily Rate not entered (B249).

### Findings

#### V12-01 [U] Wh Sales: the print shown after Save sits below the form; the work area scrolls 1102/724 (nearby B147 / U02)
- Severity: low
- Scenario (exact, repeatable): web `/txn/wholesale-sale` at 1366x768, party 100223, TagNo ORG100028 + Enter, ItRate 6000, Save.
- Desktop (expected): Save clears the form and runs BtnPrint_Click on the saved voucher (NextDm TR_WH_SALE.cs:13427, :13438-13439): the print window opens over the form, the operator sees it at once; the form itself fits the window (U02).
- Web (actual): `Saved voucher 00011`, Voucher No 00012, and the saved voucher's print is drawn as an iframe (`Wholesale Sale print`) **under** the form: its top is at y 718 of 768, `main.content` scrollHeight / clientHeight goes from 724/724 to **1102/724**; the operator has to scroll to see the print ([`V-B147-saved-web.png`](../evidence/verify/V-B147-saved-web.png) shows only the grey top edge; [`V-B147-print-web.png`](../evidence/verify/V-B147-print-web.png) after scrolling). Sales got the same thing fixed in #506 (U279): the Saved note and the bill print open in one panel over the form above the action bar, with Close ([`V-U279-web.png`](../evidence/verify/V-U279-web.png)).
- Evidence: [`V-B147-web.png`](../evidence/verify/V-B147-web.png), [`V-B147-saved-web.png`](../evidence/verify/V-B147-saved-web.png), [`V-B147-print-web.png`](../evidence/verify/V-B147-print-web.png); driver `lanes\V12\whs2.mjs`.
- Edition check: Wh Sales is a Lite menu; the print after save is B147.
- Needed: after a Wh Sales save, the print is visible without scrolling and the work area stays 724/724 (e.g. the Sales way: one panel over the form with Close). Why: the desktop operator sees the print immediately; on the web it looks as if nothing printed.
- Fix hint: `app/(app)/txn/wholesale-sale` page: the post-save print container (reuse the Sales saved-panel layout from #506).
- How to verify: same steps: right after Save the print is on screen and `main.content` reads 724/724; Close returns to the cleared form.
- Plan check: B147 (ticked, #495) is about printing at all; U02 / U279 cover Sales only; desktop-adaptations "Wh Sales after Save (B244, B147)" records the in-page print but not its place.

#### V12-02 [U] Books: boxes still overlap (Trfr Book over Vch Serice, Book Short over Book Name, Item Type over Transaction Name) (rest of U274)
- Severity: low
- Scenario (exact, repeatable): web Masters > Books at 1366x768, blank form; read the input boxes' left/right edges.
- Desktop (expected): MS_BOOK lays the boxes side by side without overlap ([`Q-books-walk-web.png`](../evidence/finalqa/Q-books-walk-web.png) was filed against the web overlap in WIN2-QA-3 Q6B-02).
- Web (actual): `book-vchSeries` 413-563 px and `book-trfrBook` 556-626 px (7 px, the part named in U274); `book-name` 499-799 px runs under `book-short` 727-797 px (72 px: the Book Name box's right part is hidden); `book-family` (Transaction Name) 408-608 px under `book-itemType` 545-675 px (63 px) ([`V12-books-open-web.png`](../evidence/verify/V12-books-open-web.png)). The Enter part of U274 is fixed.
- Evidence: [`V12-books-open-web.png`](../evidence/verify/V12-books-open-web.png), [`V-U274-norows-web.png`](../evidence/verify/V-U274-norows-web.png); driver `lanes\V12\bk1.mjs` (prints the boxes).
- Edition check: Books is a Lite company utility (QA part 3 compared it).
- Needed: no box overlaps another on the Books form at 1366x768. Why: look only (a long book name is cut).
- Fix hint: `app/(app)/masters/books/page.tsx` grid column widths of the header rows.
- How to verify: the box edges above no longer overlap (right edge of each box <= left edge of the next).
- Plan check: U274 (ticked, #504) names the Trfr Book overlap; the fix commit covers only the Enter stay.

## Lane D2 (desktop answers)

## D2: desktop answers for the Mac (Sales hidden cells on Lite; Group Trade Type source) + D1 cleanup

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, voucher date typed 15/12/2023. Source authority:
`unified/src/csharp/DataCareNext/` (Jun 2026). NextDm's own source is `unified/src/csharp_nextdm/DataCareNext/`. The logic
read here is the same in both, only the line numbers move (given as "NextDm :n"). Screenshots are in `evidence\desktop\`.
SQL was read-only, with `scripts\sql-desktop.ps1 Next23 ...`. Desktop lock held 07:58-08:21 IST, then released.

### Short answer (Q1): Sales 026, tag pick, Enter walk to the end of the row, Save

Test tag **ORG00010** (ORG, 1 pc, 3.000 g, BAR_DETL ITM_FINE **0**, LBR_RATE 100). Voucher 026/00007, party C1 RAMESH.

| SL_DETL field | Grid col | Hidden on Lite? | Tag (BAR_DETL) | Saved | Blanked by the walk? |
|---|---|---|---|---|---|
| TBL_CODE | 4 Counter | yes (COL_MAST SALES Counter N) | 001 | **001** | **no**: col 4 is exempt (`Col != 4 & != 6 & != 8`) |
| ITM_STYLE | 7 Style | yes (width 0 when MsSoftType is not A/E, `TR_SALE.cs:8780-8789`) | '' | '' | yes, it lands on 7 (Design 6 → Size 8) |
| BAG_WT | 10 BagWt | yes (COL_MAST N) | 0 | 0 | yes, it lands on 10 (HuId 9 → Pcs 11) |
| ITM_GHT_PRC | 15 Ght% | yes (COL_MAST N) | 0 | 0 | yes: the first cell of the hidden run 15-20 (NetWt 14 → RtWith 21) |
| FIX_WEST_PRC | 16 FixGht% | yes (not on screen; no COL_MAST row, and I did not find the line that hides it) | – | 0 | yes (run 15-20) |
| ITM_GHT_WT | 17 GhtWt | yes (COL_MAST N) | 0 | 0 | yes (run 15-20) |
| ITM_TOUCH | 18 Touch | yes (COL_MAST N) | 0 | 0 | yes (run 15-20) |
| ITM_WEST_PRC | 19 West% | yes (COL_MAST N) | 0 | 0 | yes (run 15-20) |
| ITM_FINE | 20 Fine | yes (COL_MAST N) | **0** | **3** | blanked, then **recomputed**: touch+west = 0, so fine = NetWt + GhtWt (`CommPassTotal`, `TR_SALE.cs:10753-10760`) |
| RATE_WITH | 21 RtWith | **no, visible on Lite** (no COL_MAST row; header width 900, `TR_SALE.cs:8922-8924`) | (not on the tag) | **N** | no. It is not hidden. It is filled at row add with `MsSlAmtType` (`TR_SALE.cs:9161`) |

Source: `MSG_EnterCell` `TR_SALE.cs:9214-9240` (NextDm :9143-9169). Tag pick fill `:12512-12539` (NextDm :12382-12404):
col 4 TBL_CODE, 7 ITM_STYLE, 10 BAG_WT, 15 ITM_GHT_PRC, 17 ITM_GHT_WT, 18 ITM_TOUCH, 19 ITM_WEST_PRC, 20 ITM_FINE. RtWith is
not filled from the tag. Save `:15387-15432` (NextDm :15226-15265): TBL_CODE = [4], ITM_STYLE = [7], BAG_WT = [10],
ITM_GHT_PRC = [15], FIX_WEST_PRC = [16], ITM_GHT_WT = [17], ITM_TOUCH = [18], ITM_WEST_PRC = [19], ITM_FINE = [20],
RATE_WITH = [21].

**What the web should do (recorded, no decision):** after a Lite Sales tag pick and a full Enter walk, the line keeps
TBL_CODE (Counter) and RATE_WITH. It saves Style '', BagWt 0, Ght% 0, FixGht% 0, GhtWt 0, Touch 0 and West% 0, and Fine =
NetWt + GhtWt, whatever values the tag carried. In practice that means Fine = NetWt, because GhtWt was blanked too.

#### Every hidden cell, or only the first one?
**Every hidden cell the walk crosses is blanked, except cols 4, 6 and 8.** The loop only blanks the cell it lands on and then
steps `mSG.Col += 1` over the next hidden ones. But setting `Col` from code raises `EnterCell` again for the new cell,
and that nested call blanks it and steps on. The proof on this desktop is lane D1's Wh Sales MRP test (`D1.md` §2). There,
Mrp is the **third** cell of the hidden run ORate 38 / OFine 39 / Mrp 40 (OthAmt 37 → NetAmt 41, `TR_WH_SALE.cs` NextDm
headers :8123-8165). The tag put 25000 into col 40 (NextDm `:10710`), and nothing else writes col 40 on that path (the only
other writer is the `ColValue` import at NextDm `:10307`). The voucher still saved ITM_MRP 0. If only the first cell
were blanked, 25000 would have been saved.

**Limit of the Sales evidence:** in Sales itself the touch/west/ght/bag/style cells can't be shown non-zero with this lab's
data. Every BAR_DETL tag has ITM_TOUCH, ITM_WEST_PRC, ITM_GHT_PRC, ITM_GHT_WT and BAG_WT = 0, and ITM_STYLE = ''. Every
ITEM_MAST has IT_TOUCH / IT_WEST = 0. On Lite there is no screen that can put them on a tag:
- Tag Opening hides BagWt, Ght%, GhtWt, Touch, West% and Fine (COL_MAST TAG_DETL all N). Its own `MSG_EnterCell` blanks
  every 0-width cell with **no** exceptions (NextDm `TR_TAG_OPBL.cs:5562-5570`).
- The only default it could pick up is IT_TOUCH / IT_WEST from the item (NextDm `TR_TAG_OPBL.cs:8104-8120`), and the Lite
  Item master has no touch/west field. IT_TOUCH is written only by conversion/import code such as `MS_PRODUCT.cs:3380`.

So I did **not** create a D2 Tag Opening. It could only have produced the same all-zero tag, and a Tag Opening can't be
deleted cleanly on this lab desktop (NextImage, see the Lab data notes). The one non-zero hidden value a lab tag carries is
ITM_FINE. ORG00010 shows that the saved Fine does not come from the tag: tag 0, saved 3.000 = NetWt.

#### The walk as seen on the screen (tag row ORG00010)
Tag pick ([`D2-sale-tag.png`](../evidence/desktop/D2-sale-tag.png); the NextImage .NET box appeared and I answered Continue; [`D2-sale-tag2.png`](../evidence/desktop/D2-sale-tag2.png)): ItRate blank,
ItAmt 0.00, LbrRate 100.00, LbrAmt 300.00, TotAmt 300.00, Net 300, GST 3% 9.00, Total 309.00. The cursor stays on TagNo.
Enter by Enter: ItCode ([`D2-sale-walk01.png`](../evidence/desktop/D2-sale-walk01.png)) → Design (walk02, crossed Counter 4 and OrdNo 5) → Size (walk03, crossed Style 7) →
HuId (walk04) → Pcs (walk05/06, crossed BagWt 10) → GrWt → LsWt → NetWt → **RtWith** ([`D2-sale-walk10.png`](../evidence/desktop/D2-sale-walk10.png): one Enter from
NetWt crossed cols 15-20) → ItRate → ItAmt → LType → LbrRate → LbrAmt → OthAmt → TotAmt → Tax% ([`D2-sale-walk18.png`](../evidence/desktop/D2-sale-walk18.png)) →
NetAmt ([`D2-sale-rowdone.png`](../evidence/desktop/D2-sale-rowdone.png)) → row 2 ([`D2-sale-row2.png`](../evidence/desktop/D2-sale-row2.png)). On the tag row, GrWt did not open the stone grid.

#### No-tag line (row 2, `N`)
`N` + Enter opened the `DataCare HD Help` list of untagged stock. Typing `ORG` + Enter picked an untagged GSRTN stock row
(ORG, 1 pc, 10.000 g, LbrRate 450, BAR_DETL TBL_CODE '' and ITM_FINE 0). The NextImage box appeared again and I answered
Continue ([`D2-notag-item.png`](../evidence/desktop/D2-notag-item.png), [`D2-notag-item2.png`](../evidence/desktop/D2-notag-item2.png)). Enter from GrWt went into the stone sub-grid ItCode
([`D2-notag-netwt.png`](../evidence/desktop/D2-notag-netwt.png)). Enter on the empty stone row came back to NetWt ([`D2-notag-a.png`](../evidence/desktop/D2-notag-a.png)). **Enter from NetWt went straight
to RtWith** ([`D2-notag-afternetwt.png`](../evidence/desktop/D2-notag-afternetwt.png)). **Touch / West% (and Ght%, FixGht%, GhtWt, Fine) can't be reached on Lite**, so
nothing can be typed into them. The `MSG_EnterCell` loop steps over 0-width cells in both directions (`Msgleft`,
`:9228-9233`). Row done: [`D2-notag-rowdone.png`](../evidence/desktop/D2-notag-rowdone.png).

Saved row 2: TAG_NO `N`, **TBL_CODE ''**, ITM_TOUCH 0, ITM_WEST_PRC 0, ITM_FINE **10** (= NetWt; the stock row had 0),
RATE_WITH N, LBR_RATE 450, LBR_AMT 4500. Side note for the web: the "TBL_CODE 001 when Counter is empty" default at
`TR_SALE.cs:15388-15394` applies only when grid TagNo is **blank**. A line where the operator typed `N` keeps `N` in col 1, so
the save takes the else branch (`:15397-15400`, TBL_CODE = col 4). Col 4 holds whatever the stock pick put there (here '').

#### Save and delete
Save ([`D2-sale-save.png`](../evidence/desktop/D2-sale-save.png), print menu Original/Duplicate/Triplicate → **Exit**). SL_DETL 026 (VCH_TYPE TGSL) 00007:

| TAG_NO | TBL_CODE | ITM_STYLE | BAG_WT | ITM_NWT | ITM_GHT_PRC | FIX_WEST_PRC | ITM_GHT_WT | ITM_TOUCH | ITM_WEST_PRC | ITM_FINE | RATE_WITH | LBR_RATE | LBR_AMT | ITM_MRP |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ORG00010 | 001 | '' | 0 | 3 | 0 | 0 | 0 | 0 | 0 | 3 | N | 100 | 300 | 0 |
| N | '' | '' | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 10 | N | 450 | 4500 | 0 |

MAIN_STOCK TGSL 00007: ORG00010 sign − NWT 3 FINE 3, N sign − NWT 10 FINE 10. Reload with `<` (NextImage box, Continue,
[`D2-sale-loaded.png`](../evidence/desktop/D2-sale-loaded.png)) → Delete → `Are You Sure To Delete This Voucher now?` ([`D2-sale-delask.png`](../evidence/desktop/D2-sale-delask.png)) → Yes → `Delete Success.`
([`D2-sale-deleted.png`](../evidence/desktop/D2-sale-deleted.png)). Then SL_DETL / SL_DATA / MAIN_STOCK / AC_DATA for 00007 were all 0 rows. The Sales tab was closed with its
own Exit ([`D2-end.png`](../evidence/desktop/D2-end.png)).

### Q2 (source only): where the Group master Trade Type values come from

**They come from data (table BAL_GR). They are not a fixed list in MS_GROUP and not a seed in code.**
- Trade Type help in the Group master: `SELECT TRAD_NAME As TradNameL, TRAD_TYPE as CodeL FROM BAL_GR WHERE CO_CODE = ...
  ORDER BY TRAD_NAME` (`MS_GROUP.cs:2280-2296`, NextDm `:2284`, same). The only literal `"Gold"` in MS_GROUP is the
  **Item Type** combo `cboItemTyp` (`MS_GROUP.cs:1642-1648`: Gold, Silver, Diamond, Real Stone, Emitation, Other, Platinum).
  That is a different field, and a likely source of the web's `Gold`.
- New company / new year: Company create sets `NewCompCode` and opens MS_YEAR (`MS_COMPANY.cs:6195-6209`). MS_YEAR backs up
  and restores the current year database into the new one (`MS_YEAR.cs:1296-1352`), then runs `NewCompParmCreat`
  (`:1360`). That **copies BAL_GR rows** from the chosen old company (`MsOldCoCode`, `:1522-1523`) or else from company
  **01** (`:1561-1562`). NextDm has the same line numbers. Company Reset keeps the base rows (`DELETE FROM BAL_GR ... AND
  CAST(SALE_AC AS INT) > 7`, `MS_COMPANY.cs:7008`). MS_TRADE (Trade master) is the editor of BAL_GR (`MS_TRADE.cs:861-931`).
- No CREATE/INSERT seed for BAL_GR in MS_UPDATE. It only has ALTERs plus `UPDATE BAL_GR SET IT_TYPE = 'G' WHERE TRAD_TYPE = 'GO'`
  (OG→G, SL→S, OS→S, OT→O, `MS_UPDATE.cs:23232-23263`). That confirms the expected codes but not the names.
- Lab data (Next23, only CO_CODE 01): GO **GOLD**, OG OLD GOLD, OS OLD SILVER, OT OTHER, SL SILVER.

**Would a fresh company show `GOLD`?** Yes, if it is created on this installation: its BAL_GR is a copy of company 01's
(or the chosen old company's) rows, and those say `GOLD`. The very first company's rows come from the shipped database
(the installer/backup), not from source. So the upper-case names are data, and the codes GO/OG/SL/OS/OT are what the code
relies on.

### Step 0: D1 cleanup

- 07:58 [`D2-start.png`](../evidence/desktop/D2-start.png): Party master tab `Party 9` showed the box **`Are You Sure To Delete This Account now?`** (exact text,
  "Account", not "Record") for 000215 D1 PARTY. SQL before answering: AC_MAST 1, OP_DATA 0, AC_DATA 0, APR_DETL 0,
  RATE_CUT_DATA 0, SL_DATA 0, SL_DETL 0, MAIN_STOCK 0.
- Yes → `Delete Success.` ([`D2-cl-party-yes.png`](../evidence/desktop/D2-cl-party-yes.png)) → OK → the tab's own Exit ([`D2-cl-party-closed.png`](../evidence/desktop/D2-cl-party-closed.png)). AC_MAST 000215 = 0 rows.
- Ledger Report 1 (another lane's tab) was left untouched. I never clicked the ribbon Exit or Lite Soft.

### Vouchers / masters created or deleted

| Item | Status |
|---|---|
| Party D1 PARTY 000215 (left by D1) | **deleted** (AC_MAST 0) |
| Sales Gold Tax Invoice 026 (TGSL) 00007, C1 RAMESH 000203, ORG00010 + one N line (GSRTN untagged 10 g) | created, then **deleted** (`Delete Success.`, all rows 0); ORG00010 back in stock |
| Tag Opening | none created (reason above) |
| Tag ORG00011 / Tag Opening 000/00006 (D1, NextImage) | not touched, still in stock as in the Lab data notes |

### Lab incidents
- NextImage .NET box (`Cannot open database "NextImage" requested by the login. The login failed. Login failed for user 'sa'.`)
  appeared on the tag pick, on the N stock pick and on the voucher reload. I answered Continue each time (known).
- Typing `00007` + Enter in Vch No on a new voucher did not load it: focus moved to the date and the number stayed 00008.
  The `<` button loaded it. Not investigated.

### Coverage
| Check | Result |
|---|---|
| Step 0 D1 PARTY delete + tab close | pass (SQL 0 rows) |
| Q1 grid column per field, hidden state on Lite | pass (screen + COL_MAST + source) |
| Q1 tag pick → walk → save SL_DETL values | pass (SQL). Values other than Fine can't be non-zero with the lab data or Lite screens |
| Q1 blank every hidden cell vs only the first | source + D1 Wh Sales Mrp (3rd cell of a run saved 0): every cell except 4/6/8 |
| Q1 no-tag line: Touch/West reachable? | pass: not reachable (NetWt → RtWith) |
| Q1 delete | pass |
| Q2 trade type origin | source + lab data |
