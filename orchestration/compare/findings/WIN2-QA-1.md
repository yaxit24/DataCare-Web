# Win(2) final side-by-side QA, part 1 (20 Dec 2026 night): Sales and Purchase menus

The "is it done" check of `orchestration/WINDOWS-WAVE3.md` item 5: each Lite menu run end to end as an operator on the
live Lite desktop and on the web built from `main` **ad98fa0c**, at 1366x768, with both screenshots per difference
(brief: [lab/FINALQA.md](../lab/FINALQA.md)). Part 1 = lanes Q1 (Sales, Sales Return, Sales Order) and Q2 (Purchase,
Purchase Rtn, Wh Sales, Approval Isu, Approval Rtn). Screenshots: [evidence/finalqa/](../evidence/finalqa/).
Merges after ad98fa0c (#476, #479, #481) touch none of these findings.

## Summary

| Menu | Verdict |
|---|---|
| Sales | money, stock, ledger and tax rows equal (B128 now equal); 2 differences (B246 card account, U255) |
| Sales Return | all rows equal; 1 difference (U256) |
| Sales Order | rows equal; 1 difference (U257 header Enter flow) |
| Purchase | money, stock, ledger rows equal (89,723 / 46,309 on both); nothing new |
| Purchase Rtn | **B247 high** (GST on a non-tax return, B101 reproduces), U260 |
| Wh Sales | **B248 high** (tag labour charged), U258 |
| Approval Isu / Rtn | B249 (no rate from the rate master), U259 (U226 reproduces), U261, and the U100 class (Save disabled on an empty form) |

Not run in part 1: Sales Order edit/delete, return delete, desktop Estimate / old gold / order-into-sale / Credit Note
book, Purchase edit, report screens; desktop print preview fails on this laptop (HRESULT 0x800A5023), so no print
layout was compared.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| B246 | Card account missing on the web company: the Sales card help lists only BANK A/C and the card leg posts to BANK | WP-M1 |
| U255 | Sales: after a save the Card A/c caption (`BANK A/C`) stays under the empty box | WP-T3 |
| U256 | Sales Return: a full cash refund says `credited ₹X to customer` | WP-T2 |
| U257 | Sales Order header Enter flow: Enter on the Order date does not move; no Ref No box; party Enter stops at Customer Name | WP-T3 |
| B247 | Purchase Rtn charges 3% GST on a return in a non-tax book | WP-T1 |
| B248 | Wh Sales charges the tag labour; the Lite desktop does not | WP-T4 |
| B249 | Approval Isu / Rtn: a tag pick does not fill the rate from the rate master | WP-V3 |
| U258 | Wh Sales: Enter on a TagNo leaves nothing focused | WP-T4 |
| U259 | Approval Rtn: Enter on Vch Date goes to Party Code, the desktop goes to Isu No | WP-V3 |
| U260 | Purchase Rtn: Enter on Voucher No stops on the Load button | WP-T1 |
| U261 | Approval Isu / Rtn grid: Tag and Item cells about one character wide; Rtn clipped at Gross; Total Pcs counts the empty row | WP-V3 |

## Lane Q1

## QA-Q1: final side-by-side QA, Transaction tab: Sales (incl. Estimate book), Sales Return, Sales Order

Builds: desktop NextDm Jul 2025 Lite (`01 - DATACARE SOFTECH - 2023-2024 - ABC - L`, lab data), web `main` ad98fa0c from `C:\Users\DELL\wt\lab-build` (web code lines below are from that tree), 1366x768. Lane Q1, 20 Dec 2026 evening. Own data: party `Q1 RAMESH` (desktop `000212`, web `100220`, group 20, Local, Gujarat; the web party has mobile 9800000101, the desktop one none). Vouchers made: desktop Sales 026/00007 (edited, then deleted), Sales Return 046/00005, Sales Order 020/00003; web Sales SL/00014 (edited, printed, then deleted), Sales Return SRT/00008, Sales Order SOR/00007, Estimate-book voucher 032/00001 (a mis-keyed test: item 999, see Coverage; left in place, my data). Tag used: desktop ORG00002 (D1, 5.25 / 0.25 / 5.0) vs web ORG100008 (VD1, 5.25 / 0.25 / 5.0), values typed so both sides gave the same money. Scripts: `lanes\Q1\`.

Lab notes (not web findings): (1) every party pick and every tag pick on the desktop paused about 30 s and raised the `.NET` box `Cannot open database "NextImage" requested by the login` (missing `NextImage` database, known); answered with Continue. (2) Desktop print View still answers `Error Found: Exception from HRESULT: 0x800A5023 Click Ok to Exit.` (`Q-sales-10-desk.png`), so no desktop print can be compared. (3) The desktop lock was taken twice by me (about 15 min the first time because of the 30 s pauses; I waited for lane Q2 twice).

### Verdict table

| Menu | Verdict (MATCHES / n differences) | Scenario run | Known open rows re-checked |
|---|---|---|---|
| Sales (book `Gold Tax Invoice` 026 / `SL Sales`) | 2 differences (Q1-01 medium, Q1-02 low); money, stock, ledger, tax and edit all equal | Q1 RAMESH, one tag-less line (ORG 1 pc 10 g, rate 6000, labour 450/g) + one tagged line (tag pick, rate 7042, labour 450, oth 100), discount 500, GST 3%, card 20,000 + cash 84,722; save; load, edit discount to 600 and cash to 84,619, save; print; delete after it was returned. Old gold NOT run (see Coverage) | B128 (now equal: TAX_DATA 102172 / IT_TAX_AMT 1923.64 / 1123.52 / IT_DISC_AMT 378.77 / 221.23 on both), U247 (fixed, help opens), B122 (fixed, form clears), B35 (rate prefill: not comparable, lab rate tables differ), U209 (done, ItAmt / RtWith cells are the recorded gap), G201 (fixed: web book list has Estimate and SL), U25 / B120 (rows equal) |
| Sales Return (books `Sales Return` 046 / `SRT`) | 1 difference (Q1-03 low); rows equal in every money / stock / ledger column | Return of the whole sale 026/00007 (both lines, tag + tag-less) through the Sale Bill import, full cash refund 102,172 | B211 (fixed: Sale Tax 0, total 102,172 both), B214 / C1-14 / C1-20 (BAR_DATA / BAR_DETL now written on both), C1-21 / C1-22 (SL_DETL_RTN, ROJ_MEL equal), G202 (items-given grid exists), U20 (Print Menu on both) |
| Sales Order (book 020 / `SOR`) | 1 difference (Q1-04 medium); rows equal | Q1 RAMESH, ORG 1 pc 4 g, rate 6000, labour 450 (25,800), advance 5,000 cash; later pick of the order in a Sales bill (web only) | B210 (tax free: now equal), B212 (AC_NAME saved on web now), B220 / B221 (ORD_REC_AMT 5000, PR_CODE, RATE_TYPE, KR_NET_WT, KR_FINE, RATE_FIX equal), U248 / U222 (TagNo first; Enter path checked), U104 (first focus on Order No) |
| Estimate (Sales book 032) | not compared this run (desktop shown in C1 spec only); web book exists | web book 032 opens as the Sales form with Voucher No 00001; my keyed line missed its cells (see Coverage) | G201 (book list now has Estimate), G205 |
| Hallmark Sale | n/a: Lite desktop Tran 1 menu has no Hallmark Sale (Purchase, Purchase Rtn, Sales Order, Sales, Sales Return, Wh Sales, Cash Received, Cash Payment, Bank Received, Bank Payment, Contra Entry) | none | U25 verified by V10 |

### Findings

#### Q1-01 [U] Sales — the card account help lists only BANK A/C; the web company has no CARD A/C account, the desktop list has BANK A/C and CARD A/C
- Severity: medium (a card sale cannot be posted to the card receivable account; the card leg lands on the bank account)
- Scenario: Sales, book SL / 026, party Q1 RAMESH, one line, Card amount 20000, Enter in the Card amount box (U247 opens the help).
- Desktop (expected): the help `DataCare Help` has columns AcName / AcCode / GrName and two rows: `BANK A/C` 00075 `BANK CURRENT A/C`, `CARD A/C` 00040 `SUNDRY D/R - CARDS`. I picked CARD A/C; saved `SL_DATA.CARD_AC=00040`, AC_DATA card legs 00040 Dr 20,000 / party Cr 20,000 (`Q-sales-20-desk.png`). Desktop `AC_MAST` has 101 accounts including 00040 (AC_GR 19) and 00075 (AC_GR 22). Source `TR_SALE.cs:15036-15045`.
- Web (actual): the help (`Code` / `Name`) has one row `BANK / BANK A/C` (`Q-sales-20-web.png`); `SELECT "AC_CODE","AC_NAME","AC_GR" FROM "AC_MAST"` company 01: only BANK (group 22) in groups 19 / 22; the whole company has 57 accounts (desktop 101). The card amount was saved with `CARD_AC=BANK` (`SL_DATA`, AC_DATA row 5/6 on BANK).
- Evidence: `Q-sales-20-desk.png`, `Q-sales-20-web.png`; SQL above.
- Edition check: the Lite Sales card path (`TR_SALE.cs:15036-15045`), same for Pro.
- Needed: the web company seed (and the demo company 01) must carry the installer chart of accounts' card account (`CARD A/C`, group 19 `SUNDRY D/R - CARDS`, code in the web's own scheme) so the card help lists BANK A/C and CARD A/C as the desktop; the help should show the group name column. Why: card receipts are settled later from the card account in the books.
- Fix hint: company seed / `AC_MAST` template for new and existing companies (as B233 / B234 backfills); `GET /sales/settlement-accounts?form=sale`.
- How to verify: Sales, Card 10000, Enter: the list shows two rows (BANK A/C, CARD A/C); pick CARD A/C, save, AC_DATA has the card leg on the card account.
- Plan check: related to U210 / U247 (help opens) but differs: the list content. Not B234 (COL_MAST).

#### Q1-02 [U] Sales — after a save the Card A/c box is empty but its name caption (`BANK A/C`) stays under it
- Severity: low
- Scenario: Sales SL, card 20000, Card A/c BANK picked, save (`Saved — Voucher #14`).
- Desktop (expected): after Save the form clears completely (Print Menu opens, then a blank bill 00008) (`Q-sales-21-desk.png`).
- Web (actual): the form clears to the next voucher but the small caption `BANK A/C` remains under the empty Card A/C box (`Q-sales-21-web.png`, below the Card A/C box). Cause: `components/SaleSettlementAmount.tsx:31` keeps the name in its own state; it is cleared only when the typed code is emptied (`:63`), not when the parent resets `cardAc` (`sales/page.tsx:672`, reset after save).
- Needed: derive or clear the caption when the `account` prop becomes empty. Verify: save a card sale, then the Card A/C caption is blank.
- Plan check: not covered by B228 / U210 / U247.

#### Q1-03 [U] Sales Return — after a cash refund the web banner says "credited ₹1,02,172 to customer"; the desktop shows no such message (Print Menu only)
- Severity: low
- Scenario: Sales Return, party Q1 RAMESH, import bill 00014 / 026, Cash Amt (Payment) 102172, Save.
- Desktop (expected): Save opens the Print Menu (Original / Duplicate / Triplicate, View / Print / Exit) and the form clears to 00006; no banner (`Q-salesreturn-20-desk.png`). Ledger: party Dr 102,172 / cash Cr 102,172.
- Web (actual): `Return saved — Voucher #8 · credited ₹1,02,172 to customer` (`Q-salesreturn-20-web.png`) although the whole amount was refunded in cash (AC_DATA cash Cr 102,172, no credit note left). `sale-return/page.tsx:652-656` prints `credited` whenever `totals.side` is not `received`, ignoring the tender. The Print Menu is also shown, correct.
- Needed: when the settlement refunds the full total say `refunded ₹X in cash` (or no banner, as the desktop); say `credited` only for the part left as credit note. Verify: cash 102172 -> no `credited` wording; blank settlement -> `credited ₹1,02,172`.
- Plan check: related to U20 (Print Menu, done) but differs in wording.

#### Q1-04 [U] Sales Order — Enter on the Order date does not move on; no Ref No box; party Enter stops at a Customer Name box before the grid
- Severity: medium (a trained operator cannot key the header with Enter)
- Scenario: Sales Order opens (focus Order No). Enter, type a valid date 20/12/2026, Enter, Enter, Enter.
- Desktop (expected): Vch No Enter, Vch Date (typed `16122023`) Enter goes to Ref No, Enter goes to Party Code, typed `000212` Enter goes to the grid TagNo cell (`Q-salesorder-4-desk.png`: after the date and one more Enter the cursor is in Party Code). Source: `TR_SALE_ORD.cs:10334-10341` (`SetDate`, then `SendKeys.Send("{TAB}")`).
- Web (actual): `Order date = 20/12/2026` keeps the focus after every Enter (three Enters, still `Order date`); only Tab leaves it (`Q-salesorder-4-web.png`). `sales-order/page.tsx:835-841` renders `DesktopDateInput` without `onAdvance` (the Sales Return passes it at `sale-return/page.tsx:729`). There is no Ref No box in the header (desktop has `Ref No` between date and party; the web keeps it in the collapsed fields as `sales-header-billNo`), and after the customer code Enter the focus goes to `Customer Name` before `Tag item 1` (desktop: no name box, the name appears beside the code).
- Needed: `onAdvance` to Ref No (add the box to the header) then Customer account; Enter on the customer code lands in the first grid cell (TagNo) as on Sales. Verify: type date, Enter, Enter, code, Enter: focus is in `Tag item 1`.
- Plan check: related to U222 / U248 (grid path done); the header path is not in them.

### Coverage

Scoring: PASS equal, FAIL difference (finding), NOT RUN reason.

#### Sales
- Open: desktop book list (`Estimate`, `Gold Tax Invoice`) then Vch No 00007 with cursor in it; web Voucher No focused after picking the book, book list now has `032 - Estimate` and `SL - Sales` (G201 PASS). Defaults: desktop date 02/12/2026 (outside year, typed 15/12/2023), party 00045, employee 001, GST 3% row; web party WALKIN, GST 3%, employee 001 PASS. `Q-sales-1-desk.png` / `Q-sales-1-web.png` (open), `Q-sales-2-desk.png` (desktop screen).
- Fields / Enter flow: party Enter goes to the grid TagNo on both PASS (U118 fixed). Row path desktop: Print Name, Design, Size, HuId, Pcs, GrWt, stone grid, (LsWt) NetWt, RtWith, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, TotAmt, Tax%; web: Print Name, Design, Size, HuId, Pcs, Gross, stone, Net Wt, Rate, LType, Making/g, LbrAmt, Oth, Tot, Tax%, Net: PASS except the recorded ItAmt / RtWith cells (U209 note). Blank item Enter opens the item help on web (999 GOLD first row).
- Tag cell: desktop typed tag not in stock opens the tag list (columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp); web the same columns. Web accepts typed tag. Tag pick fills Pcs 1, Gross 5.25, Ls 0.25, Net 5, design, size on both (desktop also Rate 7042 / labour 450 / oth 100 from RATE_MAST and the tag; web: labour comes from the tag, here 0, and the rate stays blank: lab rate tables differ, B35 data state, not filed). The desktop pause of 30 s per pick is the NextImage lab fault.
- Totals (both screens): Net 102,172; Disc 500; GST 3,050.16; Total 104,722; after the edit Disc 600 / GST 3,047.16 / Total 104,619, Os 0: PASS. Card 20,000 + cash (84,722 / 84,619): PASS.
- Rows SL_DATA (NET 102172, DISC, TAX 3047.16, TOT 104619, CASH, CARD, CGST / SGST 1523.58, LBR_AMT 6862, OTH_AMT 100): PASS (web adds MOBILE of the party). SL_DETL: ITM_*, LBR_*, TOT_AMT, IT_TAX_AMT 1923.64 / 1123.52, IT_DISC_AMT 378.77 / 221.23, PR_CODE OR, RATE_TYPE G, ITM_REMARK: PASS. Differences only in codes (VCH_SRNO format, ISU_LC_CODE 00 / 01, party code) and `KR_NET_WT` of the tag line: desktop 5, web 5.25 (and MAIN_STOCK `KR_NWT` 5 vs 5.25). The cause is the tag itself: web tag ORG100008 has `BAR_DETL.KR_NET_WT = 5.250` (gross) while the desktop tag has 5 (net); the sale copies the tag. Looks like a web tag-creation default (Purchase / Tag Opening tag grid); not re-filed here (other lane's menu), worth a check by the Purchase lanes.
- Ledger: AC_DATA party Dr 105,219 (desktop) / 105,222 (web at disc 500; same sum at equal discount), card Cr 20,000, cash Cr, discount Cr, GST Cr 3,047.16: PASS in amounts and sides; sales legs are one row on the desktop (Cr 102,172 to 00003) and one per line on the web (64,500 / 37,672), the recorded D10 difference. ROJ_MEL: 5 rows on both (two G item rows IT_TYPE G SIGN -, GST, card, discount): PASS. TAX_DATA SGST / CGST 1523.58 each, NET_AMT 102172: PASS. BILL_OS_DATA 104619 settled: PASS. MAIN_STOCK 2 rows, sign -: PASS. BAR_DETL none: PASS.
- Edit: desktop F1 voucher list (VchNo, VchDate, RefNo, PartyName, VchDesc, RefBy, User, BillAmt) then the bill loads (employee name SELF filled); web loads by Voucher No + Enter (`Loaded #00014`), has an in-page "Recent vouchers" list (recorded adaptation) and the buttons Print / Update Invoice / Delete. Edit disc 600 + cash saved on both PASS (`Q-sales-9-desk.png`, `Q-sales-11-web.png`). Save messages: desktop none (Print Menu), web `Saved - Voucher #14` banner (recorded).
- Delete: desktop `Are You Sure To Delete This Voucher now?` then `Delete Success.` (`Q-sales-22-desk.png`, `Q-sales-23-desk.png`), also for a bill already returned; web the same two texts (`confirm` and `alert`), also allowed for a returned bill (`Q-sales-23-web.png`): PASS.
- Print: desktop Print Menu opens after Save (`Q-sales-5-desk.png`), View raises HRESULT 0x800A5023 (environment, `Q-sales-10-desk.png`); web Print opens the HTML invoice (`Q-sales-12-web.png`): lines show `N - GOLD ORNAMETNS` for the tag-less line (the `N` tag marker is printed as a code prefix); desktop layout cannot be shown here, so NOT COMPARED (candidate low: strip the `N`).
- Old gold: NOT RUN on the desktop (the old-gold grid is below the totals panel and each desktop pick cost 30 s of NextImage pause within the lock limit); V10 / earlier lanes covered the web URD purchase (C1 S3).
- Order into sale: web only: Ord No F1 lists pending orders (Party Name, AcCode, VchNo, Order Dt, Amount, AdjAmt), Enter fills Order Amt 5000 (`Q-sales-13-web.png`, `Q-sales-14-web.png`); desktop NOT RUN (time).
- Reports (stock, ledger screens): NOT RUN beyond SQL rows above.

#### Sales Return
- Open: desktop book list (`Credit Note`, `Sales Return`) then Vch No 00005 with cursor in Vch No; web opens with the book SRT chosen, Vch No focused (`Q-salesreturn-1-web.png`, `Q-salesreturn-2-desk.png`). Credit Note book: only the web book list shows `346 - Credit Note`; desktop book not run (same form).
- Import: desktop: Sale Bill boxes + `S` button, list of ALL sale bills (VchNo, VchDate, PartyName, Book, BillAmt) incl. the Estimate (`Q-salesreturn-3-desk.png`), pick fills 00007 / 2023-2024 / 026, Enter in TagNo asks `All Sales Tag In This Voucher Import?` (`Q-salesreturn-4-desk.png`; typing the bill number into TagNo instead opens the tag list, so a sold tag cannot be typed). Web: Orig Book + Orig Bill No + Import / Import remaining, no question (recorded, C1-09). Both import both lines; totals Net 102,172, Sale Tax 0, Total 102,172, Os 102,172 PASS (B211 fixed; `Q-salesreturn-9-desk.png`, `Q-salesreturn-4-web.png`).
- Save: cash 102172; rows SL_DATA RTN_NET / TOT / CASH 102172 (web additionally BILL_NO 00014 and `ISU_*`; desktop `ISU_NO 00007`, book 026): PASS; SL_DETL_RTN 2 rows equal in weights, rates, labour, oth, TAG_LBR_*, TAG_TYPE, PR_CODE (PASS); AC_DATA party Cr 64,500 + 37,672 / sales Dr, cash Dr 102,172 / Cr: PASS; ROJ_MEL 2 G rows DR: PASS; TAX_DATA none: PASS; MAIN_STOCK + sign both lines: PASS; BAR_DATA 1 + BAR_DETL 2 (tag-less line `N` too): PASS; BILL_OS none: PASS. Messages: Q1-03.
- Edit: web `Editing return #8` (Open); the Delete lives in the recent-vouchers list (recorded). Desktop edit / delete of a return NOT RUN.
- Print: desktop Print Menu; web Print Menu panel (Original / Duplicate / Triplicate, Print / View / Exit) plus `View Credit Note`: PASS.

#### Sales Order
- Open: desktop Vch No 00003 focused, defaults party 00020, Ref No, F1 and All buttons; web Order No focused (00007), `Load order` (`Q-salesorder-1-desk.png`, `Q-salesorder-0-web.png`). Header Enter path: Q1-04.
- Grid path: desktop Tag, ItCode, Design, Size, (Remark), Pcs, GrWt, stone grid, LsWt, NetWt, RtFix, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, DelDate, TotAmt; web Tag, Item, Design, Size, Remark, Pieces, Gross, Less, Net, Rate fix, Rate, Labour type, Labour rate, Labour amount, Other amount (then Delivery date): PASS apart from the recorded ItAmt cell.
- Totals: 4 g x 6000 = 24,000 + labour 1,800 (450 on gross 4) = 25,800 both; tax free; advance 5,000: desktop `Panding Amt` 20,800 on screen; web total banner `Sales order #7 saved - total 25,800` PASS.
- Rows: SL_ORD_DATA NET / TOT 25800, ADV_AMT 5000, CASH_AMT 5000, AC_NAME Q1 RAMESH PASS (web adds MOBILE of the party); SL_ORD_DETL ITM_*, LBR_*, KR_NET_WT 4, KR_FINE 4, PR_CODE OR, RATE_TYPE G, RATE_FIX N, ORD_REC_AMT 5000, TAG_GEN / TAG_SALE / DESIGN_ISU N PASS; SL_ORD_ADJ ORD_SIGN +, ORD_AMT 5000, ORD_NO / ORD_YRCD / ORD_DBCD PASS; AC_DATA cash Cr 5000 (party, LDR_NAME `CASH - Q1 RAMESH`) / cash Dr 5000 PASS; ROJ_MEL 1 row Cr 5000 PASS; TAX_DATA none PASS. `ORD_DEL_DATE`: desktop 2023-12-25; web NOT saved: my typed delivery date (ISO text into the masked cell) was garbled to `20/26/1225`, so the date compare is NOT RUN (cell `SalesOrderDeliveryCell`).
- Save message: desktop Print Menu (`Q-salesorder-3-desk.png`); web banner. Edit / delete of an order: NOT RUN (time); Order Cancel is another lane.
- Desktop gotcha noted: after the party Enter (30 s NextImage) keystrokes typed during the pause landed in Ref No (`Q1ORD1000212`), a lab artefact.

#### Estimate book (032) and Hallmark Sale
- Web `txn/estimate` is a compute-only page (Estimate / Quotation, no save) and the sidebar has no Estimate for Lite; the saving Estimate is the Sales page with book `032 - Estimate` (opens at Voucher No 00001). My keyed values went into the wrong cells (a WALKIN party Enter stops at Customer Name and Tax first), so a bill 032/00001 with item 999 and garbage weights was saved (the web accepted a line with Net 0 amounts). Not compared with the desktop 032 voucher (C1 spec `findings\specs\C1-estimate.md`). NOT RUN beyond open and save.
- Hallmark Sale is not in the Lite desktop menu.

#### What was not automated
Desktop grids unreadable (values from screenshots and SQL); desktop print / View (HRESULT); old gold, order into sale, Credit Note book and Estimate on the desktop (time under the 10 minute lock with 30 s NextImage pauses); reports (stock / ledger) by SQL only.

## Lane Q2

## QA-Q2 (final side-by-side, lane Q2: Purchase, Purchase Rtn, Wh Sales, Approval Isu, Approval Rtn)

Desktop: NextDm Lite, company 01, year 2023-24 (system date 02/12/2026, typed 15/12/2023). Web: main ad98fa0c, company 01, 2026-27, 1366x768. Test data: party `Q2 RAMESH` (desktop 000213, web 100219). Same content on both: Purchase 041 `Q2P1` (ORG 2 pcs 15.5 g touch 92 rate 6000 labour G 100, tags 10 g + 5.5 g) and `Q2P2` (ORG 2 pcs 8 g, tags 5 g + 3 g); Purchase Rtn of the 10 g tag, rate 6000; Wh Sales issue of the 5.5 g tag (touch 92, rate 6000) with receive OG 1 pc 4 g touch 75 rate 5500 and received cash 5000; Approval Isu of the 5 g tag and its Approval Rtn. Screenshots are `Q-<menu>-<n>-desk.png` / `-web.png` in `evidence\finalqa\`.

Vouchers made: desktop Purchase 041/00008, 00009; Purchase Rtn 048/00004 (deleted by me to test delete); Wh Sales 034/00002; Approval Isu 018/00003, Approval Rtn 019/00003. Web Purchase 041/00019, 00020; Purchase Rtn PRT #9 (deleted to test delete); Wh Sales WHS 00008; Approval Isu TUR 00009, Approval Rtn TRR #4.

| Menu | Verdict | Scenario run | Known open rows re-checked |
|---|---|---|---|
| Purchase | 0 new differences (matches on money, stock, rows; known open items below) | Book 041, two tagged purchases with labour (89,723.00 and 46,309.00 on both apps), empty-save message, delete refusal (tag used in a sale) | V10-06 (action bar) still open; B122 / print menu after save still differs (web keeps the voucher, no Print Menu); desktop-only note: second tag of a voucher gets ITM_FINE 0 (see Coverage) |
| Purchase Rtn | 2 differences (Q2-01 high, Q2-06 medium) | Return of tag ORG00007 / ORG100015, rate 6000, empty save, F1 list, delete | B101 marked `[x]` but reproduces; V10 fixes (making/g from the tag) confirmed on this build |
| Wh Sales | 2 differences (Q2-02 high, Q2-04 medium) | Party, tag issue line, receive OG line, received cash 5000, save, next voucher, empty save | V10-01 (next number after save) still open; V10-04 (Save disabled on empty form) still open |
| Approval Isu | 3 differences (Q2-03 medium, Q2-07 low, Q2-08 medium) | Party, tag pick, save, empty save, delete of an issue that was returned | V10-02 (New leaves Vch No empty) not re-run; U225 (N row in the tag help) still open |
| Approval Rtn | 3 differences (Q2-03, Q2-05 low, Q2-08) | Pending-issue picker, Isu No, import box, save, Total Pcs | U226 marked done but the Date-Enter order still differs (Q2-05) |

### Findings

#### Q2-01 [B] Purchase Rtn — a 3 % GST is added to a return in the non-tax book (B101 still reproduces)
- Severity: high (wrong money: supplier debited 62,830 instead of 61,000)
- Scenario: Purchase Rtn, book PRT (web) / `Purchase Return Gold` 048 (desktop), supplier Q2 RAMESH, Bill/Ref `Q2R1`, tag ORG100015 (desktop ORG00007: 1 pc, 10 g, labour G 100), Rate 6000, Save.
- Desktop (expected): Net Amt 61,000.00, Tax Amt 0.00, Total 61,000.00, Os 61,000.00; no GST row (`Q-purchasertn-2-desk.png`). Source: tax is read only when the book type is `T` (`TR_KR_ISU.cs:4563-4577`), `Ac_Tax.cs:229-246`; B101 in the plan.
- Web (actual): the screen keeps `Tax 10 - GST 3% (3%)`, Tax % 3, foot bar `Taxable 61,000 Tax 1,830 Total 62,830`; saved: message `Return saved - Voucher #9 · debited supplier ₹62,830`; `PR_DATA` NET 61000, TAX_AMT 1830, TOT 62830; `AC_DATA` has a `GSTINPUT` leg; `TAX_DATA` has two rows of 915 (CGST/SGST). `BOOK_DETL` PRT has `BOOK_TYPE` null (not a tax book). Code: `web/apps/api/src/modules/purchase/purchaseReturn.ts:515` uses `input.taxRatePct` as sent by the screen.
- Evidence: `Q-purchasertn-2-desk.png`, `Q-purchasertn-2-web.png`, `Q-purchasertn-3-desk.png`, `Q-purchasertn-3-web.png` (web, after save). SQL: `SELECT ... FROM "PR_DATA"/"AC_DATA"/"TAX_DATA" WHERE "CO_BOOK"='PRT' AND "VCH_NO"='00009'`.
- Edition check: Lite menu `Purchase Rtn`; non-tax book branch in `TR_KR_ISU.cs`.
- Needed: for a return book whose BOOK_TYPE is not `T`, the web must default Tax to none / 0 %, show Total = taxable, write no GST leg and no TAX_DATA rows (supplier debit 61,000).
- Fix hint: the return form's tax default and `purchaseReturn.ts` (ignore `taxRatePct` when the book is not a tax book).
- How to verify: repeat the scenario: total 61,000, `AC_DATA` has 2 legs (supplier, purchase), no `TAX_DATA` row.
- Plan check: B101 is `[x]` but not fixed on ad98fa0c (V10 only read PR_DETL totals).

#### Q2-02 [B] Wh Sales — tag labour is charged on the web (550) and ignored on the desktop; bill 30,910 vs 30,360
- Severity: high (wrong money)
- Scenario: Wh Sales, book WHS, party Q2 RAMESH, issue grid TagNo ORG100016 (desktop ORG00008, 5.5 g, tag labour G 100/g) + Enter, Touch 92, ItRate 6000; receive line OG 1 pc 4 g net 4 touch 75 rate 5500; Received Cash 5000; Save.
- Desktop (expected): after the tag Enter the row shows labour 550 in NetAmt, but once Touch / ItRate are typed the row is ItAmt 30,360.00 / NetAmt 30,360; totals `Net Amt Payment 16,500.00 Received 30,360.00`, Os Received 25,360 (`Q-whsales-3-desk.png`). The Lite desktop grid has no LType / LbrRate / LbrAmt cells (Enter goes ItRate > ItAmt > OthAmt > NetAmt). Saved `RATE_CUT_DATA`: `SL_ITM_AMT` 30360, `SL_LBR_AMT` 0, `SL_NET_AMT` 30360, `SL_TOT_AMT` 30360, `PR_NET_AMT` 16500, `SL_CASH_AMT` 5000. Source: labour columns exist in `TR_WH_SALE.cs:8120-8126` but are hidden for the Lite book (no `COL_MAST` row for WH SALES in Next23).
- Web (actual): the issue row carries LType G / LbrRate 100 / LbrAmt 550 from the tag; saved `RATE_CUT_DATA` `SL_ITM_AMT` 30360, `SL_LBR_AMT` 550, `SL_NET_AMT` 30910, `SL_TOT_AMT` 30910; page: Net Amt Payment 16500, Received 30910 (`Q-whsales-3-web.png`).
- Evidence: `Q-whsales-3-desk.png`, `Q-whsales-3-web.png`, `Q-whsales-2-desk.png`, `Q-whsales-2-web.png`. SQL: `SELECT SL_ITM_AMT,SL_LBR_AMT,SL_NET_AMT FROM RATE_CUT_DATA WHERE AC_CODE='000213'` (desktop) / party 100219 (web).
- Edition check: Lite Wh Sales (one book, no labour columns).
- Needed: on the Lite Wh Sales screen the issue amount is ItAmt + OthAmt only (no tag labour); or, if the owner wants labour, record that as a decision (compare lead rule: recorded, not decided here).
- Fix hint: wholesale-sale form / API labour handling for tag picks.
- How to verify: same data, Net Amt Received 30,360, `SL_LBR_AMT` 0.
- Plan check: related to C2-16 but different (amount, not field order).

#### Q2-03 [B] Approval Isu / Approval Rtn — picking a tag does not fill the rate from the daily rate; rate / amount stay 0
- Severity: medium (the approval note and the saved line carry no item amount)
- Scenario: Approval Isu, party Q2 RAMESH, TagNo ORG100017 (desktop ORG00009: 5 g net 5, labour G 100) typed + Enter; Save; then Approval Rtn of it.
- Desktop (expected): the row fills ItRate 7042.00 (RATE_MAST GO 70420 / 10 for the voucher date or the latest rate), ItAmt 35,210.00, LbrAmt 500, NetAmt 35,710; saved `APR_DETL` 018/00003 `ITM_RATE` 7042, `ITM_AMT` 35210, `LBR_AMT` 500, `NET_AMT` 35710; the return (019/00003) imports the same rate and amount (`Q-apprisu-2-desk.png`, `Q-apprrtn-4-desk.png`). Source `TR_APR_ISU.cs:5073-5107`: for book APR ISU, when the tag's Mrp is 0 and `MsWorkType = 'R'`, rate = `RATE_MAST.GR_RATE` of the tag's group for the voucher date (else the latest row) /10 for rate type G (x10 for K, as is for 1).
- Web (actual): row after the tag Enter: Pcs 1, Gross 5, Net 5, Touch 0, Fine 5; saved `APR_DETL` TUR/00009 `ITM_RATE` 0, `ITM_AMT` 0, `LBR_AMT` 500, `NET_AMT` 500; same on the return (`Q-apprisu-2-web.png`). The web `RATE_MAST` has GO 70420 for 01/12/2026.
- Evidence: `Q-apprisu-2-desk.png`, `Q-apprisu-2-web.png`, `Q-apprrtn-4-desk.png`, `Q-apprrtn-3-web.png`; SQL `SELECT ITM_RATE,ITM_AMT,NET_AMT FROM APR_DETL WHERE TAG_NO='ORG00009'` vs `"APR_DETL"` `TAG_NO='ORG100017'`.
- Edition check: `MsWorkType = 'R'` is the retail work type of this company; if a company has another work type the desktop leaves the rate blank (state which one the web company has).
- Needed: tag pick on Approval Isu fills ItRate from the rate master as above; ItAmt, NetAmt follow; the return imports them.
- Fix hint: approval tag lookup (`lookup.ts` tag help) + `approvalRows.ts` amounts.
- How to verify: Approval Isu with that tag: ItRate 7042.00, ItAmt 35210.00, NetAmt 35710.00 on screen and in `APR_DETL`.
- Plan check: C4-02 (amounts) is `[x]` for labour only; the rate fill is not covered.

#### Q2-04 [U] Wh Sales — Enter on a TagNo loses the focus (nothing has focus), the desktop goes on to the next cell
- Severity: medium (operator must use the mouse after every tag)
- Scenario: Wh Sales, book WHS, party Q2 RAMESH + Enter, type a TagNo in the issue grid line 1 and press Enter.
- Desktop (expected): the row fills (ItCode, Pcs, GrWt, NetWt, Fine, labour...) and the cursor stays in the row (ItCode, then ItName, HuId, Pcs, GrWt, stones, OthWt, NetWt, Touch, West%, Fine, NetFine, ItRate...; `Q-whsales-7-desk.png`).
- Web (actual): the row fills but `document.activeElement` is BODY; further Enter presses do nothing (`Q-whsales-6-web.png`).
- Evidence: `Q-whsales-7-desk.png`, `Q-whsales-6-web.png`.
- Needed: after a tag is filled the focus moves to the next cell of the same row (ItCode / Pcs), so Enter continues.
- Fix hint: the tag lookup callback in the wholesale-sale issue grid re-renders the row; restore focus on the next cell.
- How to verify: type a TagNo, Enter; the next Enter lands in the following cell.
- Plan check: not in the plan (other grids keep focus: Approval Isu lands in `ItCode line 1`).

#### Q2-05 [U] Approval Rtn — Enter on Vch Date goes to Party Code; the desktop goes to Isu No
- Severity: low
- Scenario: `/txn/tour-return`, Enter on Vch No, Enter on Vch Date.
- Desktop (expected): Vch No > Vch Date > Isu No (first Isu box) > Party; Enter on a blank Isu No opens the pending list (`Q-apprrtn-1-desk.png`, `Q-apprrtn-2-desk.png`). Source `TR_APR_ISU.cs:7188-7240, 7599`.
- Web (actual): Vch No > Vch Date > Party Code (`Q-apprrtn-5-web.png`); the operator must go back to Isu No with the mouse/Tab. Also after picking the issue from the list the web fills only the Isu boxes; the party appears after a second Enter plus the confirm (desktop fills the party at the pick).
- Evidence: `Q-apprrtn-1-desk.png`, `Q-apprrtn-5-web.png`.
- Needed: Enter on the date goes to Isu No.
- Plan check: U226 `[x]` says this order was done; it is not on ad98fa0c.

#### Q2-06 [U] Purchase Rtn — Enter on Voucher No stops on the Load button
- Severity: medium
- Scenario: `/txn/purchase-return`, focus is in Voucher No (00010); press Enter repeatedly.
- Desktop (expected): Vch No > Vch Date > Ref No > Party Code > TagNo; a typed existing number loads it (`Q-purchasertn-1-desk.png`).
- Web (actual): Enter moves to the `Load` button and stays there on every further Enter (`Q-purchasertn-9-web.png`); Date, supplier and tag cells need the mouse or Tab.
- Needed: Enter on Voucher No (a new number) goes to Date, then Bill No, Supplier, first tag.
- Evidence: `Q-purchasertn-1-desk.png`, `Q-purchasertn-9-web.png`.

#### Q2-07 [U] Approval Isu / Rtn — Save is disabled on an empty form, the desktop answers `Please Insert Party and try`
- Severity: low (same class as V10-04 for Wh Sales)
- Desktop: Alt+S on a dated empty form: `Please Insert Party and try` (`Q-apprisu-4-desk.png`; `TR_APR_ISU.cs` save refusals, spec C4).
- Web: Save button greyed, Alt+S does nothing, no message (`Q-apprisu-4-web.png`).
- Needed: enable Save and show the same text when the party is empty.

#### Q2-08 [U] Approval Isu / Rtn — grid cells and totals: Tag / Item cells squeezed to one character; Total Pcs counts the empty row (2 for one tag)
- Severity: medium (the tag number cannot be read in the grid)
- Web: Approval Isu grid at 1366x768 shows the TagNo and ItCode inputs about 20 px wide (`(`, `O`) while Pcs / Gross / Net are very wide (`Q-apprisu-2-web.png`); Approval Rtn is clipped at Gross (Net, Touch, Fine need horizontal scroll) and, after the import, shows `Total Pcs 2` for one returned tag because the trailing empty line counts its default Pcs 1 (`Q-apprrtn-3-web.png`).
- Desktop: TagNo, ItCode, Counter... readable in one row; `Total: 1 pcs 5.000 ...` (`Q-apprisu-2-desk.png`, `Q-apprrtn-4-desk.png`).
- Needed: column widths that show the whole tag number and ItCode; totals ignore a line with no tag/item.

### Coverage

- Purchase: header and item row Enter flow traced on the desktop (Vch No > Date > Ref No > Party > ItCode > ... > LType > LRate); tag grid second row copies Counter and LbrRate. Money matches on both apps (87,110 + 2,613.30 = 89,723.00; 44,960 + 1,348.80 = 46,309.00). Rows compared: `PR_DATA`, `PR_DETL` (WITH_STOCK N, LBR_TYPE G both), `AC_DATA` (BILL_NO now set on both), `ROJ_MEL_DATA` (3 rows both), `MAIN_STOCK` (2 tag rows), `BAR_DETL`, `SRNO_MAST`. Messages: empty save `Please Insert Party and try` (web); delete of a purchase whose tag was sold: web `You Cant Delete This Voucher Because Tag Use in Sales Transection....` after `Are You Sure To Delete This Voucher now?` (same text as the desktop source; desktop delete not run here: C2 saw a connection-string crash before). Not run: edit after save, print preview (Print Menu appears on the desktop, Crystal not captured; web print is the Recent vouchers link), Purchase Rpt. Note (record only): on this desktop the second tag of each purchase was saved with `BAR_DETL.ITM_FINE` / `KR_FINE` 0 (ORG00008, ORG00010) while the first has fine = net; the web gives fine = net on every tag; this may depend on my keystrokes (row 2 typed with Enter only) so it is not filed.
- Purchase Rtn: desktop form opens on the book help (two books), first Vch No Enter: date, Ref No, Party; TagNo fill gives ItCode ORG, Counter 001, Net 10, Fine 10, LType G, LRate 100; I had to click the Rate cell (Enter walks past it). Messages: date outside the year `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...`, empty `Please Insert Party and try`, delete `Are You Sure To Delete This Voucher now?` then `Delete Success.`; web: empty `Please Insert Party and try`, delete `Delete Success.` (V10-05 empty-save text now fixed). Desktop F1 list columns VchNo, VchDate, PartyName, RefNo, VchDesc, User, Grwt (web uses the Recent vouchers panel, a recorded adaptation). Desktop rows of the return were not read before deleting it (only screens: total 61,000, no tax).
- Wh Sales: header order matches (Vch No > Date > Item Type > West% > Ref No > Party). Desktop settlement block order: Ac Amt Dr > Ac Fine Cr > Ac Amt Cr > Ac Fine Dr > Ksr Fine Dr > Ksr Fine Cr > Conv % > Convrt Rate > 1gm Rate > payment cells > Employee. Desktop and web both default Employee 001 and Conv % 99.50 (C2-15 fixed). Desktop Payment/Received grid also has an `Order Amt` row and a `Print` file box (WhSalesBill) and `Wapp` / `Huld Prn` check boxes; not compared further. Rows: `RATE_CUT_DATA` equal except `SL_LBR_AMT` / `SL_NET_AMT` / `SL_TOT_AMT` (Q2-02); `SL_CASH_AMT` 5000, `PR_NET_AMT` 16500, EMP_CODE 001 on both. After save the web voucher number stays (V10-01 known). Not run: edit, delete, A / Q imports, fine settlement amounts, print.
- Approval Isu: blank Enter on TagNo opens the tag help on the desktop (columns TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt, first rows `N` for untagged stock): U225 still open. Delete refusal: desktop `You Cant Delete this Voucher Because This Voucher Is Approval Return....`; web `... Approval Returne....` (the Jun 2026 source `TR_APR_ISU.cs:6633` says `Returne....`, the NextDm build prints `Return....`: web follows the source, not filed). Stock rows: `MAIN_STOCK` on both: P + (purchase), O - (issue), I + (return), fine 5 each; `BAR_DETL.APR_ISU` N after the return on both.
- Approval Rtn: pending list: desktop VchNo, VchDate, PartyName, TagQty, Year, Book; web Vch No, Vch Date, Party Name, Issued, Adjusted, Balance, Year, Book (plan G27 `[x]`, recorded). Import box `All Item In This Voucher Import?` on both; web saved `Saved - Approval Return #4`.
- Reports/ledger: Purchase / Purchase Rtn / Wh Sales ledger and stock effect were read from `AC_DATA`, `MAIN_STOCK`, `ROJ_MEL_DATA` rows only; no report screen opened in this lane.
- Lab notes: the desktop had other lanes' tabs open (Purchase 1, Balance TrFr 137, Company 138, Address 139, Product 140, Group 141, Cash Received 143, Address 144), untouched. My tabs (Party, Purchase, Purchase Rtn, Wh Sales, Approval Isu x2, Approval Rtn) were closed with Alt+X. Lock held in six sessions, 4-8 minutes each. A "Data Are Saved." box after the Party save needed a click on OK through `d.py dkeys`.
- Test data left: desktop `Q2 RAMESH` 000213 with Purchase 041/00008 and 00009, Wh Sales 034/00002, Approval Isu 018/00003 and Return 019/00003; web `Q2 RAMESH` 100219 with Purchase 041/00019, 00020, Wh Sales WHS 00008, Approval Isu TUR 00009 and Return TRR 00004.
