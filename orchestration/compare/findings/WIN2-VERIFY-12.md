# Win(2) round 12: web re-test, desktop answers 39-42, replay R7, repair on a copy (26 Dec 2026)

Lab build `main` **4a69233f**. Lanes: V19 (web re-test of #556 #562 #564 #565 #566 #570), D8 (the Mac's desktop questions
39-42, live Lite), R7 (real-data replay, totals only), X1 (Data Refresh > Account Apply Sales repair on an isolated copy of
the lab web database). Asked on issue #480. Earlier: [R6 + D7](WIN2-REALDATA-R6.md), [rounds 10-11](WIN2-VERIFY-11.md).

## Summary

- **V19:** #556 (closed year, book 348 Debit Note in the desktop shape, linked-return delete refusal), #564 (Tag Stock,
  sort), #565 (B271 U299 U300 U301), #566 (Order Cancel typed cells), #562 (double Save, two windows, lost answer,
  logout) and #570 (B272 U302 G212, part-return question) PASS. One right per Cash/Bank menu blocked: Lite has no rights
  grid. New V19-01 (U303, Order Cancel employee box), V19-02 (Data Refresh Sales day-book keys after #558; decided: no code
  change, repair verified on a copy by X1), Tag Stock date box under Tag Search at 1366 (U304).
- **D8:** F1 on the Sales party opens the empty mobile-entry list, not the party help (39; web keeps the party help,
  SAL-427); WITH_MOBILE_ENTRY is N on every lab book (40); a whole-bill Sales Return saved untouched puts the sold fine
  back as 0 (41a, desktop fault, not copied: SRT-097), F1 or walked rows restore it (41b, 41c); the K labour rate saved
  is 0 or 50000 depending on a cell re-entry (42, desktop fault, not copied); a returned loose N line creates a BAR_DETL
  row with TAG_NO 'N' (R1). NextImage box on every tag pick: LAB-SETUP (suspected).
- **R7:** every family except SALES identical to R6; all 552 sale day-book rows renumbered by #558 with a web twin of
  equal content (no money effect); #570 refuses Apply on R24 for Cash/Bank and Sales with clear texts; oracle gaps R7-01
  and R7-02 and the B269 listing are repaired in PR #579.
- **X1:** on a copy, Apply Sales repair changed day-book LEDR_KEY only plus TAX_DATA.NET_AMT on 4 older discounted sales
  (X1-04, correct by `Ac_Tax.cs:92-94`, moves GST returns), undo exact. Found X1-01 (Backup 500 once a photo is stored,
  high) and X1-02 (confirmation code case), both fixed in #578; X1-03 (repair re-inserts unchanged rows, Cash Bank
  same-date order) decided as desktop-like.


## Lane V19 (web re-test)

## VERIFY-V19 (Win(2) verification, round 12, lane V19; web main 4a69233f, company 01, location 01, year 2026-27, 1366x768)

Scope (round 12 from the Mac on #480): #556 closed years / balance bar / book 348 / linked returns, #564 Cash/Bank rights /
Tag Stock / column sort, #565 B271 U299 U300 U301, #566 Order Cancel typed cells, #562 web conditions (double save, two
windows, network cut, ended login), #570 B272 / Data Refresh preview / Approval part return / U302 / G212.
Desktop side from the findings on file (D2-D7, VERIFY-V12..V18) and the NextDm source
(`unified/src/csharp_nextdm/DataCareNext/`); lane D8 holds the desktop, so no desktop re-run in this lane.
Test data: party `V19 RAMESH` (web 100233, Party master `Data Are Saved.`). Drivers in `lanes\V19\`. No row created through
API/SQL; SQL only to read. The year-2024-25 checks use a fresh login of their own (the shared session file is not switched).

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| 1a Closed year: ledger and balance bar | #556 (DAY-001) | **PASS** | Fresh login, year **2024-2025** (YEAR_MAST row 2; no voucher of company 01 has CO_YEAR 2024-2025, 553 AC_DATA rows are 2026-27). Ledger Report > Account Summary, From 01/04/2024 To 26/12/2026 (default To = today, as `RP_LEDR.cs:4596` `MsSysDate`), Run: `No ledger entries for the selected filters.` / `No accounts for the selected filters.` — the 2026-27 vouchers that the To date covers are not counted (= one database per year). Year 2026-27 the same report lists the parties (CARD A/C 12,960 Dr, C2 MEHTA 16,11,971 Cr ...). **Balance bar**, Cash Receipt party 100232 (V18 RAMESH): 2024-25 `₹0.00 no metal balance`; 2026-27 `₹7,876.00 Dr` = AC_DATA sum before the voucher's date/time (rows to 26/12 = 7,876 Dr; BKR 00005 dated 27/12/2026 Cr 500 is left out, total of all rows 7,376), as `MsAcBal` (`DC_Main.cs:1451-1471`, `ENTRY_TIME < voucher time`). Sales SL party 100232: 2026-27 `7876.00 : Dr Amt`; 2024-25 no amount label. Note (not filed): in 2024-25 the new Cash Receipt still opens on date 26/12/2026 and number 00001. | [`V19-yr2024-acsumm-web.png`](../evidence/verify/V19-yr2024-acsumm-web.png), [`V19-ldr-probe-web.png`](../evidence/verify/V19-ldr-probe-web.png), [`V19-bal2024-cashrec-web.png`](../evidence/verify/V19-bal2024-cashrec-web.png), [`V19-bal2026-cashrec-web.png`](../evidence/verify/V19-bal2026-cashrec-web.png), [`V19-bal2026-sales-web.png`](../evidence/verify/V19-bal2026-sales-web.png), [`V19-bal2024-sales-web.png`](../evidence/verify/V19-bal2024-sales-web.png) |
| 1b Book 348 Debit Note: purchase return with GST | #556 (WP-FX15) | **PASS** | Books (masters/books): 348 `Debit Note` / DRNOT / PURC RETURN / Outword / Tax Invoice, slots PURCHASE, CASH, ROUNDOFF, **Cur In Use N** (as migration `20261222170000`, template `MS_UPDATE.cs:27493`); set **Yes**, Save `Data Are Saved.` (PUT 200, BOOK_DATA CUR_USE Y). Purchase Return book `348 — Debit Note` Vch 00001, supplier 100233, keyboard path Supplier > TagNo > ItCode `ORG` > ItName > Counter > Design > Pcs 1 > GrWt 2 > OthWt > NetWt 2.000 > Touch 92 > West% > Fine 1.840 > Rate 6000 > ItAmt 11,040 > Ltype > LRate 100 > LAmt 200 > OthAmt > NetAmt 11,240 > TagNo row 2. Net 11,240, Tax 10 GST 3% 337.20, Total 11,577. Alt+S `Return saved — Voucher #1 · debited supplier ₹11,577`. **PR_DATA 348/00001** NET 11,240, TAX 337.20, TOT 11,577, BILL_OS 11,577, CGST/SGST 168.6; PR_DETL ORG TAG_NO N 1 / 2 g / touch 92 / fine 1.840 / LBR 200 / NET 11,240, VCH_TYPE DRNOT, WITH_STOCK Y; **TAX_DATA** SGST 168.60 + CGST 168.60, 1.5 % each, TAX_SIGN `+`, BOOK_NAME PURC RETURN, NET 11,240, TOT 11,577; **AC_DATA** party 100233 **Dr 11,577**, PURCHASE **Cr 11,240**, **one** tax line GSTINPUT **Cr 337.20** (the web's GST input account, the same account web purchases debit; desktop 00085 in its own chart) = desktop shape (`Ac_Tax.cs:229-250`, `Ac_Ledr.cs:481-560`); MAIN_STOCK `O -` ORG 2 g fine 1.840. Reopen (Load 00001): row, totals, `Cl Bal 11577.00 : Cr Amt` (blue) — the desktop form computes it the same way (`TR_KR_ISU.cs:6467-6529`: opening + outstanding, `> 0` = Cr), so not a difference. Small: Books slot 1 Account Desc reads `PURCHASE OLD SILVER A/C` for AcCode PURCHASE (label copied from 049; not filed). | [`V19-books348-on-filled-web.png`](../evidence/verify/V19-books348-on-filled-web.png), [`V19-books348-on-saved-web.png`](../evidence/verify/V19-books348-on-saved-web.png), [`V19-prt348-filled-web.png`](../evidence/verify/V19-prt348-filled-web.png), [`V19-prt348-saved-web.png`](../evidence/verify/V19-prt348-saved-web.png), [`V19-prt348-reopen-web.png`](../evidence/verify/V19-prt348-reopen-web.png) |
| 1c Loose piece sold, returned; delete of the bill refused | #556 (WP-FX15) | **PASS** (recorded difference) | Sales SL Ref V19S1, party 100233, Tag blank > Item `ORG` > Gross 1 > Rate 6000 > Making/g 100: Net 6,100, Tax 183, Total 6,283, `Saved — Voucher #25` (MAIN_STOCK SL `S -` ORG TAG_NO N 1 g). Sales Return SRT, party 100233, Orig Book SL / Bill 00025, Item row 1 **F1**: help `TagNo ItName ItmGwt ItmNwt Rate LbrRate` = `N GOLD ORNAMETNS 1.000 1.000 6000.00 100.00`; pick -> row ORG / Tag N / Counter 001 / 1 g / 6000 / LRate 100 / TotAmt 6,100; `Return saved — Voucher #14`: SL_DATA SRT/00014 ISU_NO 00025 / ISU_DBCD SL, RTN_NET / RTN_TOT / RTN_BILL_OS 6,100; SL_DETL_RTN ORG N 1 g NET 6,100; AC_DATA party Cr / SALES Dr 6,100; MAIN_STOCK `I +` ORG N 1 g. **Delete SL 00025** (◀ to 00025, Delete, `Are You Sure To Delete This Voucher now?` Yes): **`This bill cannot be deleted: its goods came back on Sales Return 00014 (book SRT) of 26/12/2026. Delete that voucher first.`** (DELETE 400); SL_DATA 00025 stays, no DELETE_DATA. Desktop allows the delete and the piece then stands twice (D7 Q34, `TR_SALE.cs:16113-16330`); the web refusal is recorded in `desktop-adaptations.md` "Linked returns (WP-FX15)" with this text. | [`V19-sl1-filled-web.png`](../evidence/verify/V19-sl1-filled-web.png), [`V19-sl1-saved-web.png`](../evidence/verify/V19-sl1-saved-web.png), [`V19-srt-f1-web.png`](../evidence/verify/V19-srt-f1-web.png), [`V19-srt-filled-web.png`](../evidence/verify/V19-srt-filled-web.png), [`V19-srt-saved-web.png`](../evidence/verify/V19-srt-saved-web.png), [`V19-sldel-loaded-web.png`](../evidence/verify/V19-sldel-loaded-web.png), [`V19-sldel-refused-web.png`](../evidence/verify/V19-sldel-refused-web.png) |
| 2a One right per Cash/Bank menu (Cash Received, Cash Payment, Bank Received, Bank Payment) | #564 (CPY-116, CRC-119, BPY-132, BRC-129) | **BLOCKED** in the Lite lab tenant (rights rows read: PASS) | User Create (admin/users) on this Lite company shows `Create New User / Old Password / New Password / Confirm Password / User Type` and the User Name box, **no rights grid and no Update User Right** (`UserRightsGrid` shows only when `rightsScreenVisible(edition)`; Lite hides it as the desktop does, `MS_USER.cs:1489-1495`, D36). So a user holding one of the four rights alone cannot be made through the screen here (and USER_SET may not be written by SQL), so no V19 user was created. Read only: USER_SET of company 01 has, for C6USER and Q6USER (488 rows each), separate rows `Cash / Bank` > `Cash Received`, `Cash Payment`, `Bank Received`, `Bank Payment` (+ `Multi-Party Receipt`, `Card / UPI Receipt`), all View/Edit/Delete/Print Y, twice each (one per location): the copy of migration `20261222180000_cash_bank_menu_rights` (nobody gained or lost access). Per-right open/save checks need a Basic-or-higher tenant (Mac's `cashBankMenuRights.db.test.ts`). | [`V19-users-probe-web.png`](../evidence/verify/V19-users-probe-web.png) |
| 2b Tag Stock checks, Adjust, double-click | #564 (RTG-009, 028, 046-048) | **PASS** | Tag Stock: Alt+S Stock Tag lists 31 rows; **Checks** shows the eight boxes `Tag Less But Tag Id Diff`, `Tag Wt And Sl Wt Diff`, `Tag Sam But It Code Diff`, `Tag Pcs And Sl Pcs Diff`, `Duplicat Tag`, `Tag Not In BarDetail`, `Zero Tag Id`, `Tag Less 2 Time` and **Adjust** (= RP_TAG chk boxes). Each ticked: `Tag Wt And Sl Wt Diff` with no Out list -> `Please Select Outword Tag List First And Try....`; after Alt+O Out Tag (1 row) -> empty; `Zero Tag Id` -> 9 rows (TAGOP 00004 V1T001, SL 00008 V1T001, SRT 00005 V1T001, TAGOP 00008 V7TAG1, TAGOP 00009 V9TAG1, TUR 00006 V9TAG1 ...); `Tag Pcs And Sl Pcs Diff` -> TUR 00014 N 3 / 1; `Duplicat Tag` on the Stock list -> empty grid `CoCode VchTyp TagNo Qty TagId` although ORG100008 stands twice in the list (TAGOP 00005 SRNO 17, SRT 00008 SRNO 34): same as the desktop query, which groups by CO_CODE, VCH_TYPE, TAG_NO, VCH_SRNO `HAVING COUNT(*) > 1` (`RP_TAG.cs:10060-10100`), so not a difference. **Adjust** (with Tag Less But Tag Id Diff ticked) asks `Adjust 0 Tag Now?`; answered No, nothing sent (WEB-CHANGE "asks first" recorded under Tag Stock repairs WP-FX16). Double-click on a Stock row -> `txn/purchase?vchNo=00007&coBook=041` `Loaded #00007`. Note (look only, not filed): at 1366 the second Date box is half hidden under the TAG SEARCH box. | [`V19-tagstk-open-web.png`](../evidence/verify/V19-tagstk-open-web.png), [`V19-tagstk-stock-web.png`](../evidence/verify/V19-tagstk-stock-web.png), [`V19-tagstk-checks-web.png`](../evidence/verify/V19-tagstk-checks-web.png), [`V19-tagstk-dup-web.png`](../evidence/verify/V19-tagstk-dup-web.png), [`V19-tagstk-wtdiff-web.png`](../evidence/verify/V19-tagstk-wtdiff-web.png), [`V19-tagstk-dblclick-web.png`](../evidence/verify/V19-tagstk-dblclick-web.png) |
| 2c Sort a report by a column heading | #564 (WP-FX16) | **PASS** | Tag Stock, Stock Tag list, Grwt column: before `5.250,5.500,2.000,2.000,...,10.000`; 1st click heading `Grwt ▲` -> `2.000,2.000,2.000,2.000,2.000,2.000,3.000,3.000`; 2nd click `Grwt ▼` -> `10.000,10.000,5.500,5.250,5.250,5.250,5.000,5.000` (ascending then descending, as the DevExpress heading click). | [`V19-tagstk-sort-asc-web.png`](../evidence/verify/V19-tagstk-sort-asc-web.png), [`V19-tagstk-sort-desc-web.png`](../evidence/verify/V19-tagstk-sort-desc-web.png) |
| 3a B271 Approval loose row 5 g changed to 6 g, then a 4 g return | #565 (V17-02) + #570 (part return) | **PASS** | Approval Isu (txn/tour) Vch 00015, party 100233, TagNo line 1 blank Enter -> help `TagNo DesignNo ItName ItCode GrWt NetWt Mrp` (loose `N` rows first: N ORG 5 / 2 / 10 / 1 g, then tags), type `N` Enter -> first N row (5 g): line `N ORG 001 Pcs 1 GrWt 5 NetWt 5 Fine 5 LType G LbrRate 450 LbrAmt 2250.00`; GrWt typed 6 Enter -> NetWt / Fine 6, LbrAmt 2700.00. Alt+S `Saved — Approval Issue #15`: APR_DETL TUR/00015 SR 1 N 1 / 6 / 6 / fine 6, LBR 450 / 2700, **KR_NET_WT 6.000, KR_FINE 6.000** (V17: 1.000; desktop GrWt - col 43 = 6, `TR_APR_ISU.cs:3955-3976`); MAIN_STOCK `O -` 6 g KR_NWT 6. Approval Rtn Vch 00008: Isu No help -> `00015 26/12/2026 V19 RAMESH 1 0 1 2026-2027 TUR`, import answered No -> Party 100233 > TagNo line 1 blank Enter -> issue-line help `N GOLD ORNAMETNS ORG 6.000 6.000 0.00 00015 2026-2027 TUR 1`, pick; GrWt 4 Enter -> NetWt / Fine 4, LbrAmt 1800.00; Alt+S -> the part-return question (3c below), Yes -> **`Saved — Approval Return #8`** (V17: POST 400 `karigarNetWt must be >= 0`). APR_DETL TRR/00008 N 1 / 4 / 4 / fine 4, LBR 1800, **KR_NET_WT 4.000 / KR_FINE 4.000**, ISU_NO 00015 / ISU_SRNO 1; MAIN_STOCK TRR `I +` 4 g KR_NWT 4; issue line TUR 00015 SR 1 **ISU_REC Y** (closed in full, `TR_APR_ISU.cs:6412-6417`, D7 Q25). | [`V19-ai-help-web.png`](../evidence/verify/V19-ai-help-web.png), [`V19-ai-filled-web.png`](../evidence/verify/V19-ai-filled-web.png), [`V19-ai-saved-web.png`](../evidence/verify/V19-ai-saved-web.png), [`V19-ar-filled-web.png`](../evidence/verify/V19-ar-filled-web.png), [`V19-ar-saved-yes-web.png`](../evidence/verify/V19-ar-saved-yes-web.png) |
| 3b U299 Approval Rtn: focus after a TagNo help pick | #565 (V17-03) | **PASS** | Approval Rtn, TagNo line 1 blank Enter -> issue-line help, Enter on the N row -> focus **`TagNo line 1 = N`** (V17: page body), row filled (Orig Sr 1, IsuNo 00015, 6 g); Enter -> **`TagNo line 2`** (= `TR_APR_ISU.cs:4786-4804`, `:4924-4937`). | [`V19-ar-help-web.png`](../evidence/verify/V19-ar-help-web.png), [`V19-ar-afterpick-web.png`](../evidence/verify/V19-ar-afterpick-web.png) |
| 3c U300 reopened number formats | #565 (V17-01) | **PASS** (stone cells still unformatted, as the PR says) | Read only, no save. Only Tag Entry TGN 00008 (V18) Load: row 1 ORG100053 Gross **5.000**, Net **5.000**, LbrRate **100.00**, LbrAmt **500.00**, OthAmt **2000.00**, Fine 5.000 (V17: 5 / 500); stone row SN Pcs 2, Rate `1000`, ItAmt `2000` (unformatted; listed under "Not changed" in #565). Tag Opening TOP 00005 Load: ORG100008 Gross 5.250, Less 0.250, Net 5.000. Wh Sales WHS 00019 (V17) Load: ORG100049 GrWt 5.000, NetWt 5.000, Fine 5.000, OthAmt 2000.00, NetAmt 2500.00. | [`V19-u300-tgn-web.png`](../evidence/verify/V19-u300-tgn-web.png), [`V19-u300-top-web.png`](../evidence/verify/V19-u300-top-web.png), [`V19-u300-whs-web.png`](../evidence/verify/V19-u300-whs-web.png) |
| 3d U301 Wh Sales party balance at 1366 | #565 (V17-04) | **PASS** | WHS 00019 reopened at 1366x768: the balance `Op 800.00 : Cr Amt : Fine · Cl 1700.00 : Dr Amt 5.000 : Dr Fine` stands in the **Issue** bar over the grid (`TR_WH_SALE.cs:5434`), the Party caption / box (x 263, y 139) are clear. | [`V19-u300-whs-web.png`](../evidence/verify/V19-u300-whs-web.png) |
| 4 Order Cancel typed cells (order grid, tag grid, employee) | #566 (ORC-017, 032, 041) | **PASS**, 1 new low finding (**V19-01** Employee box takes a 4th character, save answers raw schema text) | Sales Order SOR 00012 (so.mjs) V19 RAMESH 100233, ORG 1 g / 6000 / G 100 = 6,100, Upi / Cash Amt 2,000 (`Sales order #12 saved — total ₹6,100`; AC_DATA party Cr / CASH Dr 2,000). Order Cancel (oc19.mjs), OrdNo row 1 Enter -> `Pending orders` (`V19 RAMESH 100233 00012 26/12/2026 2000.00 0.00 2026-2027 SOR`), pick -> AcCode 100233, V19 RAMESH, OrdAmt 2000.00, AdjAmt 2000.00, Ksar 0.00, Paid 2000.00, CASH; Enter walk AcCode > Ac Name > It Desc > OrdAmt > AdjAmt > KsarAmt > PaidAmt > PaiidAc > Paid Ac Name > OrdNo row 2 (OrdNo of a picked row is read-only). **Refused / asked as listed in desktop-adaptations "Order Cancel: typed cells (WP-W3)"**: AcCode typed `ZZ9999` (Enter opens the account help; Esc keeps the text) -> Alt+S `Row 1 (order 00012): account ZZ9999 does not exist.`; AcCode cleared -> `Row 1 (order 00012): enter the AcCode; a row without an account would not be saved.`; AdjAmt 1000 + OrdAmt `-1000` -> `Order 00012: OrdAmt -1000.00 and AdjAmt 1000.00 cancel each other out, so the refund of 1000.00 would not be saved. Correct the OrdAmt.`; a row with AcCode 100233 + AdjAmt 500 and no OrdNo -> `Row 1: choose the order (OrdNo); without it the order's advance would stay open and could be refunded again.` (all POST 400, nothing saved); TagNo typed `V19NOTAG` Enter -> `Tags held by orders` help `No Record Found....` (the typed tag goes through the pick). **Accepted like the desktop**: AcCode typed **100234** (V19 SURESH) -> Ac Name V19 SURESH, Ac Name typed `V19 SURESH TYPED`, OrdAmt typed **1500**, AdjAmt **1000** -> PaidAmt 1000.00; tag grid row **without a tag**: ItCode `ORG` -> ItName GOLD ORNAMETNS, Counter 001, Design `V19D`, Pcs 1, GrWt 2, LsWt 0.1, NetWt 1.9 (typed; the desktop does not work NetWt from GrWt-LsWt either), Mrp 0; Employee **`V9Z`** (not in EMP_MAST). Alt+S -> question `Order 00012 (SOR) belongs to V19 RAMESH (100233), not to V19 SURESH TYPED (100234). It has 2000.00 advance open. You are cancelling 1000.00 of it on the account of V19 SURESH TYPED (100234). Continue? Yes saves the voucher and records that you confirmed it.` (POST 409 then, after Yes, 201) -> `Posted — Order Cancel #7`. **SL_ORD_ADJ** ORC/00007 AC_CODE 100234, **AC_NAME V19 SURESH TYPED**, ORD_NO 00012, ORD_AMT 1000, PAID_AMT 1000, **ORD_BAL_AMT 1500**, PAID_AC CASH, **EMP_CODE V9Z** (= `TR_SL_ORD_ADJ.cs:3536-3568`); **AC_DATA** 101 100234 Dr 1000 (LD CASH), 102 CASH Cr 1000 (the refund on the typed party's ledger, as the desktop); **APR_DETL** SR 1 **TAG_NO N**, IT_CODE ORG, TBL 001, DESIGN V19D, 1 pc / 2.000 / oth 0.100 / net 1.900, ITM_REMARK GOLD ORNAMETNS, ISU_REC Y, ENTRY_TYPE I, EMP_CODE V9Z (= desktop loose row `:3601-3649`, TAG_NO 'N', VCH_SRNO 0); **no MAIN_STOCK / BAR_DETL** row (as #566: `Ord_Adj_Stk` reads BAR_DETL only). Reopen (Vch No 00007 Enter): every typed value back (100234 / V19 SURESH TYPED / 1500.00 / 1000.00 / ORG V19D 1 2.000 0.100 1.900 / Employee V9Z). | [`V19-oc-open-web.png`](../evidence/verify/V19-oc-open-web.png), [`V19-oc-unknown-help-web.png`](../evidence/verify/V19-oc-unknown-help-web.png), [`V19-oc-unknown-web.png`](../evidence/verify/V19-oc-unknown-web.png), [`V19-oc-blank-web.png`](../evidence/verify/V19-oc-blank-web.png), [`V19-oc-cancelout-web.png`](../evidence/verify/V19-oc-cancelout-web.png), [`V19-oc-noorder-web.png`](../evidence/verify/V19-oc-noorder-web.png), [`V19-oc-tagtyped-web.png`](../evidence/verify/V19-oc-tagtyped-web.png), [`V19-oc-other-filled-web.png`](../evidence/verify/V19-oc-other-filled-web.png), [`V19-oc-other-saved-ask-web.png`](../evidence/verify/V19-oc-other-saved-ask-web.png), [`V19-oc-other-saved-web.png`](../evidence/verify/V19-oc-other-saved-web.png), [`V19-oc-other-reopen-web.png`](../evidence/verify/V19-oc-other-reopen-web.png), [`V19-oc-emp4-refused-web.png`](../evidence/verify/V19-oc-emp4-refused-web.png) |
| 5a Save pressed twice quickly | #562 | **PASS** | Cash Receipt (txn/receipt?mode=CASH, wc.mjs), party 100233. (1) Narration `V19 DOUBLE`, Amount 111, **Alt+S Alt+S** back to back: one `POST /receipts` (key 5775cd2c) 201, `Saved — Voucher #9`; a Save click 300 ms later landed on the already cleared new voucher and got `party account is required` (400, nothing written). (2) Narration `V19 DBLCLICK`, Amount 112, **double-click on Save**: exactly one POST (key 6c52891e) 201, `Saved — Voucher #10`. AC_DATA RCT: one 00009 (111) and one 00010 (112). | [`V19-wc-double-web.png`](../evidence/verify/V19-wc-double-web.png), [`V19-wc-dblclick-web.png`](../evidence/verify/V19-wc-dblclick-web.png) |
| 5b One voucher changed in two windows | #562 | **PASS** | Two browser contexts, each with its own login (wc2.mjs), both on Cash Receipt `<` -> RCT 00012 (`V19 WINDOW B`, 333.00). Window A: Amount 334, Alt+S `Saved — Voucher #12` (PUT 200). Window B (still showing 333.00): Narration typed, Alt+S -> **`This voucher was changed by someone else after you opened it. Reload it before saving or deleting.`** (PUT 409); B keeps what is on its screen; AC_DATA 00012 CR 334.00 (A's change kept, nothing lost). Desktop has no such check (one computer; recorded in desktop-adaptations "Two users on one voucher" and web-conditions.md). Lab note: two contexts that share one saved session file sign each other out (refresh-token rotation: `POST /auth/refresh 401`, `You are signed out...`), so the test needs two logins. | [`V19-wc-twowin-A-web.png`](../evidence/verify/V19-wc-twowin-A-web.png), [`V19-wc-twowin-B-web.png`](../evidence/verify/V19-wc-twowin-B-web.png) |
| 5c Network cut during Save, Save again | #562 | **PASS** | (1) Answer lost: Playwright route lets the first `POST /receipts` reach the server (201) and then resets the connection: screen `No answer from the server. Your entry is still on the screen. Check the line and press Save again; it will not be saved twice.`, entry kept (`V19 LOST`, 222.00); Alt+S again -> same Idempotency-Key d7089e89, 201 from the receipt, `Saved — Voucher #11`. (2) Offline (`context.setOffline(true)`): Alt+S -> the same message, entry kept; online again, Alt+S -> same key 110b201e, 201, `Saved — Voucher #12` (`V19 OFFLINE`, 333). AC_DATA RCT: exactly one 00011 (222) and one 00012 (333, later 334 by 5b); no duplicate number. | [`V19-wc-lost-cut-web.png`](../evidence/verify/V19-wc-lost-cut-web.png), [`V19-wc-lost-resaved-web.png`](../evidence/verify/V19-wc-lost-resaved-web.png), [`V19-wc-offline-web.png`](../evidence/verify/V19-wc-offline-web.png), [`V19-wc-offline-resaved-web.png`](../evidence/verify/V19-wc-offline-resaved-web.png) |
| 5d Login ended while a voucher is typed | #562 | **PASS** | Own login (not the shared session). Cash Receipt Vch 00013 typed (100233, `V19 LOGIN`, 444). Second tab of the same browser: Logout -> /login. Back in the first tab Alt+S -> **`You are signed out, and this was not saved. Your entry is still on the screen. Sign in again in a new tab, to the same company and year, then press Save again here.`** (POST 401), the page stays on the voucher with `V19 LOGIN` / 444.00. Signed in again in the second tab (company 01, Open), Alt+S in the first tab -> `Saved — Voucher #13` (POST 409 context check, then 201). AC_DATA RCT 00013 once, 444.00. | [`V19-wc-login-ended-web.png`](../evidence/verify/V19-wc-login-ended-web.png), [`V19-wc-login-resaved-web.png`](../evidence/verify/V19-wc-login-resaved-web.png) |
| 6a B272 Party Opening: GrWt with NetWt blank | #570 | **PASS** | Party Opening (txn/ac-opbl, acop19.mjs) Party Code 100233, bill 1 VN1 / 31/03/2026 / BL1 / 30 / ITM / ItType G; in GrWt typed `1` -> NetWt still blank, `10` -> NetWt still blank (V18: `1` per keystroke); Enter (cell left) -> **NetWt 10.000** (= `TR_AC_OPBL.cs:1816-1822`); Touch 91.6 -> **Gold Fine 9.160**; Amount 500, Cr/Dr C. Alt+S `Data Are Saved.`: OP_DETL 000 VN1 BL1 ITM_GWT 10, ITM_NWT 10, TOUCH 91.6, GL_FINE 9.16, AMT 500 C, CR_DAYS 30, ITM_TYPE G; OP_DATA OP_AMT 500 C, FINE_BAL 9.16 C. | [`V19-acop-grwt-typing-web.png`](../evidence/verify/V19-acop-grwt-typing-web.png), [`V19-acop-grwt-left-web.png`](../evidence/verify/V19-acop-grwt-left-web.png), [`V19-acop-filled-web.png`](../evidence/verify/V19-acop-filled-web.png), [`V19-acop-saved-web.png`](../evidence/verify/V19-acop-saved-web.png) |
| 6b Data Refresh > Account preview (never Apply): Cash/Bank and Sales not refused on the lab year | #570 (B269 half) | **PASS** for "not refused"; **REGRESSION (low) V19-02**: the Sales check lists 24 of 26 web-written sales as `differs` only because #558 renumbered the day-book row codes | Only `POST .../preview` requests sent (account, cash-bank, sales, contra, fine-jv, purchase-return, sales-return); no Apply / Repair pressed. **Cash/Bank**: `No records need adjustment.` 28 / 0 / 0 / 0 / 0 / 0, no refusal text. **Sales**: no older-build refusal; status 1 match / **24 differs** / 0 / 0 / 0 / 1 unverified, button `Apply Sales repair` offered (not pressed). The differences are `Day book: N missing, N extra, 0 changed` on every sale saved before round 12 (SL 00001-00024, 032 00001; plus the known `GST register ... NET_AMT` on SL 00001/3/5/7); only SL 00025 (saved today by 4a69233f) matches. V17 (22 Dec) saw Sales 18 match / 4 differs (NET_AMT only). Cause read: #558 changed `ROJMEL_ROW_TYPE` in `web/apps/api/src/modules/shared/rojmel.ts` (item 01->02, party 02->03, tax 04->05, card 12->17 ...) to the current source's codes (`Ac_Rojmel.cs:49-106`), with the comment "no report or refresh reads it", but the Sales check compares the day book by LEDR_KEY. ROJ_MEL_DATA SL 00024 keys `...01 / ...04 / ...12`, SL 00025 `...02 / ...03 / ...05`. Contra 7/0, Fine Jv 6/0, Sales Return 10 match / 5 unverified, Purchase Return 1 / 11 unverified (348 00001 `the tax account was request-typed (TAX_MAST has no TAX_AC)`). Lab-data note: these sales were written by earlier web builds of this lab, not by a desktop. | [`V19-dr-cashbank-web.png`](../evidence/verify/V19-dr-cashbank-web.png), [`V19-dr-sales-web.png`](../evidence/verify/V19-dr-sales-web.png) |
| 6c Approval Rtn with less weight than issued | #570 (ART-019, decided) | **PASS** | See 3a. Approval Rtn of TUR 00015 (6 g out), GrWt 4: Alt+S -> `GOLD ORNAMETNS (ORG) of Approval Isu 00015: 6.000 g went out and 4.000 g comes back. The other 2.000 g will no longer be offered for a return or appear in any report. Save the return?` (first POST answered 409 `approval-part-return`). **No**: nothing saved (APR_DETL TRR 00008 0 rows), cursor back on `GrWt line 1 = 4`. **Yes**: `Saved — Approval Return #8` (second POST 201); the issue line closes in full (TUR 00015 SR 1 ISU_REC Y), TRR row 4 g KR_NET_WT 4, MAIN_STOCK `I +` 4 g = desktop D7 Q25 (`TR_APR_ISU.cs:6412-6417`; the desktop asks nothing: recorded difference WP-FX18). | [`V19-ar-filled-web.png`](../evidence/verify/V19-ar-filled-web.png), [`V19-ar-ask-no-web.png`](../evidence/verify/V19-ar-ask-no-web.png), [`V19-ar-saved-no-web.png`](../evidence/verify/V19-ar-saved-no-web.png), [`V19-ar-ask-yes-web.png`](../evidence/verify/V19-ar-ask-yes-web.png), [`V19-ar-saved-yes-web.png`](../evidence/verify/V19-ar-saved-yes-web.png) |
| 6d U302 Purchase tag grid: Enter on KrCod of the last row | #570 | **PASS** | Purchase 041 (pur19.mjs) Ref V19P1, party 100233, item line ORG 2 pcs / 8 g, Touch 92, Rate 6000, L Rate 120. Tags row 1: ItCode ORG Enter -> TagNo ORG100056 > Counter (help, 001) > Design > Size > HuId > Pcs 1 > GrWt 5 > stone ItCode (blank) > LsWt > NetWt 5 > LType G > LbrRate > LbrAmt > OthAmt > PrCost > Mrp > Image N > KrCod; **Enter on KrCod -> `Tag ItCode row 2`** (V18: stayed on KrCod; = NextDm `TR_PURC.cs:10531-10549`). Row 2 ORG100057 GrWt 3, KrCod Enter -> `Tag ItCode row 3`. Alt+S `Saved — Voucher #26` (PR_DATA 041/00026 NET 45,120, TOT 46,474; BAR_DETL ORG100056 VCH_SRNO 85 5 g, ORG100057 VCH_SRNO 86 3 g; the started row 3 with no weight made no tag). | [`V19-pur-krcod-enter-1-web.png`](../evidence/verify/V19-pur-krcod-enter-1-web.png), [`V19-pur-krcod-enter-2-web.png`](../evidence/verify/V19-pur-krcod-enter-2-web.png), [`V19-pur-filled-web.png`](../evidence/verify/V19-pur-filled-web.png), [`V19-pur-saved-web.png`](../evidence/verify/V19-pur-saved-web.png) |
| 6e G212 Purchase tag photo follows the tag row (reopened bill) | #570 | **PASS** | 041/00026 Load (`Loaded #00026`): cursor in Tag row 1 -> panel `Tag image ORG100056 / 85`; row 2 -> `ORG100057 / 86`; row 1 again -> `ORG100056 / 85` (keyed TagNo + VCH_SRNO, NextDm `TR_PURC.cs:13951`). With row 2 current, Select + a PNG -> `POST /api/stock/tag-image 200`, picture shown; row 1 -> no picture; row 2 -> the picture again. | [`V19-pur-g212-row1-web.png`](../evidence/verify/V19-pur-g212-row1-web.png), [`V19-pur-g212-row2-web.png`](../evidence/verify/V19-pur-g212-row2-web.png), [`V19-pur-g212-uploaded-web.png`](../evidence/verify/V19-pur-g212-uploaded-web.png), [`V19-pur-g212-after-row1-web.png`](../evidence/verify/V19-pur-g212-after-row1-web.png), [`V19-pur-g212-after-row2-web.png`](../evidence/verify/V19-pur-g212-after-row2-web.png) |

### New findings

#### V19-01 [U] Order Cancel — the Employee box takes more than 3 characters; Save then answers with raw schema text
- Severity: low (nothing wrong is saved; the operator gets a technical message instead of being stopped at the 4th key)
- Scenario (exact): Order Cancel, pick order 00012 (V19 RAMESH), any valid row; Employee box type `V19E`; Alt+S.
- Desktop (expected): `tEmpCode.MaxLength = 3` (`TR_SL_ORD_ADJ.cs:1396`), column `SL_ORD_ADJ.EMP_CODE VARCHAR(3)` (`MS_UPDATE.cs:24162`): the 4th character cannot be typed; a 3-character code the master lacks is saved as typed (`:3568`, verified on the web: `V9Z` saved).
- Web (actual): the box shows `V19E`; Alt+S -> banner **`body/empCode must NOT have more than 3 characters`** (POST /api/order-cancel 400). #562 says error answers no longer use the server's internal words; this one still does. Not checked on the other screens with an employee box (Cash/Bank, Contra share the check per #566).
- Evidence: [`V19-oc-emp4-refused-web.png`](../evidence/verify/V19-oc-emp4-refused-web.png).
- Edition check: no edition branch on tEmpCode.
- Needed: Employee box limited to 3 characters as typed (maxLength 3), like the desktop; any server refusal shown in plain words.
- Fix hint: Order Cancel employee input (`web/apps/web/app/(app)/txn/order-cancel/...`, shared employee lookup), maxLength 3.
- How to verify: type `V19E` in Employee -> the box holds `V19`; save -> saved with EMP_CODE V19 (or the master's question, if any), no `body/...` text.
- Proposed row: `U3xx Order Cancel: Employee box accepts a 4th character and Save answers "body/empCode must NOT have more than 3 characters"; desktop MaxLength 3 (TR_SL_ORD_ADJ.cs:1396) — V19-01, low`.

#### V19-02 [B] Data Refresh > Account > Sales — every sale saved before #558 is listed as "differs" only for the day-book row codes; Apply Sales repair would rewrite them
- Severity: low (no money or stock changes: same accounts and amounts; but the check that guards the Sales repair now lists 24 of 26 sales, hiding real differences, and an Apply would rewrite 24 vouchers' ROJ_MEL_DATA)
- Scenario (exact): lab web company 01, 2026-27, Utilities > Data Refresh > Account, family `Sales`, Check vouchers (preview only).
- Desktop (expected): not a desktop comparison: the web's own check should report a sale saved by an earlier web build as `match` when its day-book rows have the same accounts and amounts. Source of the current codes: `Ac_Rojmel.cs:49-106` (item 02, party 03, credit 04, tax 05, TCS 06, cheque 16 ... UPI 24).
- Web (actual): `1 match / 24 differs / 1 unverified`; each `Day book: N missing, N extra, 0 changed` (SL 00001-00024, 032 00001); only SL 00025 (saved by 4a69233f) matches. ROJ_MEL_DATA SL 00024 LEDR_KEY codes `01 / 04 / 12` (SALES Cr 6,100, GST Cr 183, BANK Dr 2,000), SL 00025 `02 / 03 / 05`. #558 changed `ROJMEL_ROW_TYPE` in `web/apps/api/src/modules/shared/rojmel.ts` with the comment "The code only orders the rows of one voucher; no report or refresh reads it", but the Sales refresh compares rows by LEDR_KEY. On 22 Dec (V17, before #558) the same check gave 18 match / 4 differs (NET_AMT only). Contra / Fine Jv (also renumbered in money/journal day books) still match.
- Evidence: [`V19-dr-sales-web.png`](../evidence/verify/V19-dr-sales-web.png), [`V19-dr-cashbank-web.png`](../evidence/verify/V19-dr-cashbank-web.png); SQL `SELECT "VCH_NO","LEDR_KEY","AC_CODE","LD_CODE","DR_AMT","CR_AMT" FROM "ROJ_MEL_DATA" WHERE ... "CO_BOOK"='SL' AND "VCH_NO" IN ('00024','00025')`.
- Edition check: Data Refresh Account is in Lite; web-internal.
- Needed: the Sales check matches day-book rows by voucher + account + amount (or treats the old code set as equal, as B255 did for Purchase), so a sale whose rows differ only by the row code is `match`; or a one-off migration renumbers the stored keys. Either way the preview must not offer a repair for code-only differences.
- Fix hint: the Sales family of `accountRefresh*` (comparison key) or a migration on ROJ_MEL_DATA; adjust the comment in `rojmel.ts`.
- How to verify: the same preview shows SL 00001-00024 as match (except the known NET_AMT ones); no `Day book: N missing, N extra, 0 changed` lines.
- Plan check: B269 (older desktop build codes) is about desktop-written years; this is web data of earlier web builds. Related to B255 (Purchase old codes). New. Proposed row: `B3xx Data Refresh Account Sales: sales saved before #558 show "Day book: N missing, N extra" for the renumbered LEDR_KEY row codes only (rojmel.ts ROJMEL_ROW_TYPE); 24 of 26 lab sales listed, Apply would rewrite them — V19-02, low`.

LAB-SETUP note (owner rule, LAB.md line 47): none of the verdicts or findings above rests on a desktop print, a missing .rpt, the missing NextImage database or a lab setting; the desktop side of every item is source lines or the D7 / V17 / V18 answers. No desktop run in this lane (D8 holds it).

### Coverage
- Item 1 (#556): closed year 2024-25 ledger and balance bar PASS; book 348 switched on, purchase return with GST saved and read, PASS; loose piece sold / returned, delete refused (recorded WP-FX15) PASS.
- Item 2 (#564): per-right users BLOCKED (Lite tenant has no rights grid, D36); rights rows read; Tag Stock checks / Adjust question / double-click / column sort PASS.
- Item 3 (#565): B271, U299, U300, U301 PASS.
- Item 4 (#566): four refusals + typed tag via help + accepted typed AcCode / Ac Name / OrdAmt / employee / loose tag row, saved rows and reopen PASS; V19-01 low.
- Item 5 (#562): double save, two windows, lost answer, offline, ended login PASS.
- Item 6 (#570): B272, Data Refresh not refused (V19-02 regression low), part return question, U302, G212 PASS.
- Not done: per-right open/save checks (no Lite GUI); entry changed after a lost answer (server names the saved voucher) not run.

### Data created (web, company 01, 2026-27)
- Parties V19 RAMESH 100233, V19 SURESH 100234 (Party master).
- Purchase Rtn 348/00001 (V19 RAMESH, ORG 2 g, 11,577); Sales SL 00025 (loose ORG 1 g, 6,283); Sales Return SRT 00014 (of SL 00025); Approval Isu TUR 00015 (N 6 g); Approval Rtn TRR 00008 (4 g); Sales Order SOR 00012 (advance 2,000); Order Cancel ORC 00007 (100234, 1,000, loose row ORG 2 g); Cash Receipts RCT 00009 (111), 00010 (112), 00011 (222), 00012 (333 -> 334, narration `V19 WINDOW B`), 00013 (444); Party Opening 100233 (VN1 / BL1 G 10 g, 500 Cr); Purchase 041/00026 (V19P1, tags ORG100056 / ORG100057) with a tag photo on ORG100057 (VCH_SRNO 86).
- Book 348: switched **Cur In Use Yes** for item 1 and **back to No** at the end (BOOK_DATA CUR_USE N, `Data Are Saved.`).
- No user created. No Apply, Backup, Restore, Year Create, Company Reset, Balance TrFr or Data Import pressed. Tag Stock Adjust answered No.

## Lane D8 (desktop answers 39-42)

## D8: desktop answers for the Mac (#480 questions 39-42 + round-12 R1: Sales party F1, WITH_MOBILE_ENTRY, Sales Return fine on whole-bill / F1 / walked import, Sales Return items-given LType K labour back-calc)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, voucher dates 15/12/2023. Lane D8, 26 Dec 2026, one desktop lock 10:17-11:06.
Citations: `NextDm :n` = Lite build `unified/src/csharp_nextdm/DataCareNext/`; `auth :n` = `unified/src/csharp/DataCareNext/` (Jun 2026).
Screenshots `evidence\desktop\D8-*.png` (every shot taken only while DataCare was the foreground window; helper `lanes\D8\d.py` refuses
otherwise). SQL read-only via `lanes\D7\q.ps1` / `scripts\sql-desktop.ps1 Next23`. No UIA tree walk. No settings, COL_MAST or books changed.

### Short answers

| # | Question | Desktop measured | Source |
|---|---|---|---|
| 39 | New Sales bill: F1 on the party | **The mobile-entry bill list, not the party help.** F1 on Party Code (Gold Tax Invoice, new bill) **clears Party Code (00045) and name** and opens an **empty `DataCare HD Help`** (no rows, not even column headers). Esc closes it, focus back on an empty Party Code; Enter then opens the normal party help. | `TR_SALE.cs` NextDm :17190-17215, auth :17418: F1 in add mode → `SL_DATA ... WHERE (CO_BOOK = '033' OR BOOK_DATA.WITH_MOBILE_ENTRY = 'Y')`; book 033 has no SL_DATA and no book is Y → empty. Screens [`D8-q39-f1.png`](../evidence/desktop/D8-q39-f1.png), [`D8-q39-esc.png`](../evidence/desktop/D8-q39-esc.png) |
| 40 | Does BOOK_DATA.WITH_MOBILE_ENTRY change anything on Lite without the phone app? | **Only the Sales F1 list (and what a pick does).** Values: company 01 every book **N** (164 rows), one row `C61 C6 TEST` blank. In the Lite source the column is read only by `TR_SALE` / `TR_SALE_HM` F1 (above) and by Book Master load/save. A book set to Y makes its sale vouchers appear in the F1 list; picking one **copies that voucher into the new bill** and **on Save deletes that voucher's SL_DATA and SL_DETL only** (not its AC_DATA, MAIN_STOCK, TAX_DATA). Not switched (not harmless: changes what Save deletes). | `TR_SALE.cs` NextDm :17222-17272 (load), :15957-15960 (delete), auth :16133; `MS_BOOK.cs` :2525/:2655; read-only SQL |
| 41a | Whole-bill import, saved untouched | Sale: tag ORG00010 ITM_FINE **3**, KR_FINE **0**; loose N ITM_FINE **2**, KR_FINE **0**. Return SL_DETL_RTN ITM_TOUCH 0 / **ITM_FINE 0** (both rows); MAIN_STOCK `+` rows **ITM_FINE 0**; new BAR_DETL rows KR_FINE 0 / ITM_FINE 0. **Stock fine after the return stays 5 g low** (−28.172 → −33.172 → **−33.172**; net weight goes back −4 → −9 → −4) | import col 18 ← **SL_DETL.KR_FINE** unless `SSRegSrNo = "one customer's registration"` and ITM_TOUCH ≠ 0 (NextDm :16456-16470, auth :16581); save `ITM_FINE`/`KR_FINE` ← col 18 |
| 41b | Rows brought in by F1 on the ItCode cell | SL_DETL_RTN ITM_FINE **3** (tag) and **2** (N); MAIN_STOCK `+` fine 3 / 2; stock fine back to −33.172 (sale −5, return +5) | F1 help copies **SL_DETL.ITM_FINE** into col 18 (NextDm :3929, auth ~:3936; help query auth :3882) |
| 41c | As a), then Enter through every cell of each row | SL_DETL_RTN ITM_FINE **3** / **2**; MAIN_STOCK fine 3 / 2; stock fine back to −33.172 | the walk runs `CommPassTotal_Pr`: Touch+West = 0 → **Fine = NetWt + GhtWt** (NextDm :4836-4838, auth :4910) |
| 41 touch | ITM_TOUCH ≠ 0 | **Not possible on Lite**: Sales and Credit Note grids have no Touch/Fine column (COL_MAST, D4 Q4). Got ITM_FINE ≠ 0 / KR_FINE = 0 by: tag ORG00010 (BAR_DETL KR_FINE 0, the walk sets Fine = Net 3) and a loose N line (KR_FINE col 48 never filled). All ITM_TOUCH = 0 | `TR_SALE.cs` NextDm :10583-10587 (fine = net when touch 0) |
| 42a | Items given, NetWt 10, LType K, LbrRate 100, NetAmt 500 | Before NetAmt: LbrRate 100 → LbrAmt **1.00** (K = per kg: 10 × 100 / 1000). NetAmt `500` Enter → **LbrRate 0.00, LbrAmt 500.00** on screen. Saved SL_DETL: **LBR_RATE 0, LBR_AMT 500, NET_AMT 500** (TOT_AMT 0), LBR_TYPE K; SL_DATA NET 500 / TOT 500 / LBR_AMT 500 | NetAmt branch: LbrAmt = NetAmt − OthAmt − ItAmt (auth :7067); K: LbrRate = round(LbrAmt / (Net+Ght) / **1000**, LBR_ROF) = round(0.05, **0**) = 0 (auth :7129, NextDm :7051); CO_SET 01 `LBR_ROF = 0` |
| 42b | Re-enter another cell of the row and leave | **LbrAmt stays 500.00, but LbrRate jumps to 50000.00** (entered ItRate, Enter). Saved: **LBR_RATE 50000, LBR_AMT 500, NET_AMT 500** | LbrAmt ≠ shadow branch: K: LbrRate = LbrAmt / **GrWt** × **1000** (auth :7010, NextDm :6880-6906) |
| 42c | Same with labour rounding 2 decimals | **BLOCKED**: rounding is `CO_SET.LBR_ROF` (company setting, 0 for 00 and 01; `MS_OPNCOMP.cs:703`, `UT_SETTING.cs:5016`). By source with LBR_ROF 2: LbrRate = round(500/10/1000, 2) = **0.05**, LbrAmt 500 | not measured |
| R1 | Loose piece (TagNo N) sold and returned | Sale: SL_DETL TAG_NO N, VCH_SRNO 0, ITM_PCS 0 (Pcs left empty), KR_NET_WT 2, KR_FINE 0; MAIN_STOCK `- S` N 2 g fine 2, VCH_SRNO 0. Return (all 3 ways): SL_DETL_RTN TAG_NO N gets a **new VCH_SRNO** (e.g. 103121510262), MAIN_STOCK `+ I` with that VCH_SRNO, **and a BAR_DETL row with TAG_NO `N`** (CO_BOOK 346, 2 g; fine 0 for 41a, 2 for 41b/c). Net weight returns, fine only as in Q41 | measured (SQL) |
| R2 | Book 348 | skipped (as instructed; D7 Q38) | — |

### Possible web differences (desktop facts to compare; web not run in this lane)
- Q39: Sales F1 on Party Code (new bill) clears the party and opens the mobile-entry bill list (book 033 or WITH_MOBILE_ENTRY = Y), empty on a plain Lite company; it is **not** the party help (`TR_SALE.cs` auth :17418-17432). If the web opens a party help on F1, that differs.
- Q40: a pick from that list converts the voucher into the new bill and Save deletes only SL_DATA/SL_DETL of the source voucher (auth :16133) — its ledger/stock rows stay (desktop data hazard; record, do not copy blindly).
- Q41a: **whole-bill import takes KR_FINE (karigar fine), not ITM_FINE**, and saving without touching a row writes fine 0 to SL_DETL_RTN, MAIN_STOCK and the re-tag BAR_DETL → the item's stock fine stays reduced by the sold fine (5.000 g here) (auth :16581-16595, save :14055). F1-row import (41b) and a walked row (41c) give fine = ITM_FINE / NetWt. A web return that always uses ITM_FINE matches b/c but not a.
- Q41a side effect: the re-tag created by an untouched import has KR_FINE 0, so the **next** whole-bill return of that tag again brings fine 0 (measured chain: ORG00010 346/00003 KR_FINE 0).
- Q41: the Credit Note bill help still lists a bill that was already returned (00014 shown after 346/00003); by source a re-import is refused with `This Sales Bill Is All ready Import...In...<vch> You Cant Re Ipmport...Please Select Single Item In Receive Item...` (NextDm :16412) — not tried.
- Q41b: the F1 help offers rows of the bill not yet in a **saved** return; a row already picked into the unsaved grid is still listed (ORG00010 shown again, [`D8-b17.png`](../evidence/desktop/D8-b17.png)).
- Q42: LType K back-calculation is inconsistent in the desktop: NetAmt-typed path divides by 1000 (rate 0.00 at LBR_ROF 0; auth :7129), the LbrAmt-changed path multiplies by 1000 on **GrWt** (50000.00; auth :7010), forward path LbrAmt = (Net+Ght) × rate / 1000 (rounded 0). Saved LBR_RATE therefore depends on whether the operator re-enters a cell (0 vs 50000) while LBR_AMT stays 500.
- Q42: an items-given line with only labour saves SL_DETL TOT_AMT 0 while NET_AMT 500 (both vouchers); MAIN_STOCK `- O` 10 g fine 10; AC_DATA party **Dr** 500 / 00003 Cr 500 (key 10/11).
- Stock Report (Lite): the Item tab has **no Fine column** (Op/Pr/In/Ou/Sl/Cl Pcs and Wt only, [`D8-st2.png`](../evidence/desktop/D8-st2.png)); the item drill-down (double-click) showed an empty grid here ([`D8-st4.png`](../evidence/desktop/D8-st4.png), not traced). Fine figures above are MAIN_STOCK sums for IT_CODE ORG, which is what the report's fine fields read (`RP_STOCK.cs` DGV_VCH col 10 `ItmFine`, NextDm :3129).

### Q39: F1 on the party of a new Sales bill

Tran 1 > Sales > Gold Tax Invoice (help Estimate / Gold Tax Invoice, [`D8-s1.png`](../evidence/desktop/D8-s1.png)), Vch 00014 offered, Enter, date `15122023` Enter, Ref `D8Q39`
Enter → focus Party Code (`00045` preset, [`D8-s2.png`](../evidence/desktop/D8-s2.png)). **F1** → window `DataCare HD Help` opens with an **empty grid, no columns**; Party
Code and party name are **blank** ([`D8-q39-f1.png`](../evidence/desktop/D8-q39-f1.png)). Esc → help closed, focus on the empty Party Code ([`D8-q39-esc.png`](../evidence/desktop/D8-q39-esc.png)). Typing `000203`
Enter then works normally (C1 RAMESH, balance shown).

Source (NextDm `TR_SALE.cs` :17190-17215, auth :17418-17432): `else if (KeyCode == F1 && EntryMode == "A")` → `tAcCode.Text = ""; tAcName.Text = "";`
then the bill list `VchNo | VchDate | PartyName | VchDesc | RefBy | BillAmt | MBook` of `SL_DATA` in the year `WHERE (A.CO_BOOK = '033' OR
C.WITH_MOBILE_ENTRY = 'Y')` (registration one customer's registration: only the Y books). Lab data: book 033 `Mix Sales - 1` CUR_USE N with no SL_DATA, no book Y →
empty list. The typed-mobile search on the same box is off (`CO_SET_NEW.MOBILE_HELP = N`, KeyUp returns at NextDm :17042).

### Q40: WITH_MOBILE_ENTRY (read-only + source; not changed)

BOOK_DATA: `WITH_MOBILE_ENTRY` = N on all 164 rows except `C61 C6 TEST` (blank). 026 / 032 / 033 / 046 / 346 all N.
Every read of the column in the Lite source:
- `TR_SALE.cs` F1 list (Q39) and its twin in `TR_SALE_HM.cs` :12513/:12517 (HM sale, not a Lite menu here).
- `MS_BOOK.cs` :2525 (load into `tMobileEntry`) and :2655 (save).
- `MS_OPNCOMP` / `MS_UPDATE` / `MS_YEAR`: column creation (`ALTER TABLE BOOK_DATA ADD WITH_MOBILE_ENTRY VARCHAR(1) NOT NULL DEFAULT 'N'`) and book copies.
Effect of Y (source): vouchers of that book (and always 033) appear in the Sales F1 list; a pick runs `CLEAR_DATA()`, loads that voucher's
SL_DATA/SL_DETL into the new bill (`MoBook`/`MoVch`, NextDm :17222-17272), and Save executes `DELETE FROM SL_DATA ... CO_BOOK = MoBook AND VCH_NO = MoVch`
and the same for SL_DETL (NextDm :15957-15960, auth :16133). Nothing else (no phone/API call) depends on it. Because Y changes what Save deletes, it
was not switched on.

### Q41: Sales Return fine of a whole-bill import

Masters: party 000203 C1 RAMESH; item ORG; tag **ORG00010** (D2's test tag from Purchase 041/00009: BAR_DETL GWT/NWT 3, **ITM_FINE 0, KR_FINE 0**, LBR_RATE 100; in stock).
Each sale: Gold Tax Invoice 026, 15/12/2023, row 1 TagNo `ORG00010` Enter (NextImage .NET box → Continue, [`D8-a1.png`](../evidence/desktop/D8-a1.png); **LAB-SETUP (suspected)**: database
NextImage missing, known), Enter walk to the row end (ItRate left 0, LType G, LbrRate 100 from the tag → LbrAmt 300); row 2 ItCode `ORG`, Print Name `GOLD
ORNAMETNS`, GrWt `2`, LbrRate `100` → LbrAmt 200; Net 500, GST 15, Total 515 ([`D8-a5.png`](../evidence/desktop/D8-a5.png)). Saved → Print Menu → Exit.
Returns: Sales Return > **Credit Note (346)**, 15/12/2023, click Sale Bill, Enter → help `VchNo | VchDate | PartyName | Book | BillAmt` ([`D8-r3.png`](../evidence/desktop/D8-r3.png)), pick,
Enter → `All Sales Tag In This Voucher Import?` ([`D8-r5.png`](../evidence/desktop/D8-r5.png)).

| case | sale (SL_DETL: ITM_TOUCH / ITM_FINE / KR_FINE) | return | SL_DETL_RTN ITM_TOUCH / ITM_FINE | MAIN_STOCK sale `-` / return `+` fine | new BAR_DETL (346) ITM_FINE / KR_FINE | ORG stock fine before sale → after sale → after return |
|---|---|---|---|---|---|---|
| a) | 026/00014 `D8Q39`: ORG00010 0 / **3** / **0**; N 0 / **2** / **0** | 346/00003: Yes, saved untouched ([`D8-r6.png`](../evidence/desktop/D8-r6.png)) | 0 / **0**; 0 / **0** | 3 / **0**; 2 / **0** | ORG00010 0 / 0; N 0 / 0 | −28.172 → −33.172 → **−33.172** |
| c) | 026/00015 `D8Q41C`: ORG00010 (re-tag of a) 0 / 3 / 0; N 0 / 2 / 0 | 346/00004: Yes, then Enter through every cell of row 1 and row 2 ([`D8-c8.png`](../evidence/desktop/D8-c8.png), [`D8-c9.png`](../evidence/desktop/D8-c9.png)) | 0 / **3**; 0 / **2** | 3 / 3; 2 / 2 | ORG00010 3 / 3; N 2 / 2 | −33.172 → −38.172 → **−33.172** |
| b) | 026/00016 `D8Q41B`: ORG00010 (re-tag of c, **KR_FINE 3**) 0 / 3 / 3; N 0 / 2 / **0** | 346/00005: **No** to the box; click RecCode, **F1** → help `TagNo | ItName | ItmGwt | ItmNwt | Rate | LbrRate` ([`D8-b6.png`](../evidence/desktop/D8-b6.png)) → ORG00010; row 1 walked with Enter to reach row 2 (fine unchanged, = 3); row 2 **F1** → N ([`D8-b17.png`](../evidence/desktop/D8-b17.png), [`D8-b18.png`](../evidence/desktop/D8-b18.png)), saved without entering row 2 | 0 / **3**; 0 / **2** | 3 / 3; 2 / 2 | ORG00010 3 / 3; N 2 / 2 | −33.172 → −38.172 → **−33.172** |

Net weight of ORG: −4 → −9 → −4 in all three cases (weight always comes back; only the fine differs). Screen: the Credit Note lower grid has **no
Touch/Fine columns** (Lite COL_MAST), so the operator cannot see the fine 0 of case a). Totals on all three: Net 500, GST 15, Total/Os 515; SL_DATA
RTN_NET_AMT 500, TAX 15, RTN_TOT 515, ISU_NO = the bill; AC_DATA (346/00003): party Cr 300 + 200 / 00003 Dr, party Cr 15 / 00085 Dr.

Case b) note: the tag in b) has KR_FINE 3 (only ORG00010 had KR_FINE 0 in stock, and case c) re-tagged it with KR_FINE 3); the loose N row is the
KR_FINE-0 row of case b). F1 copies ITM_FINE, so KR_FINE does not matter on that path (NextDm :3929). Reaching row 2 needs an Enter walk of row 1 (a click
on the empty row 2 or Down does not move; F1 only works on an empty ItCode cell, `TEXT_PR.Text == ""`, NextDm :3874).

Source:
- Whole-bill import (NextDm `tIsuNo_KeyDown` :16397-16480, auth :16554-16595): col 16 Touch ← **KR_TOUCH**, col 17 West ← KR_WEST_PRC, col 18 Fine ←
  **KR_FINE**, except registration one customer's registration with ITM_TOUCH ≠ 0 (then ITM_*). Loose sale lines never fill KR_FINE (`TR_SALE.cs` col 48 only set on tag
  pick, NextDm :12465), so a loose line always imports fine 0.
- F1 row import (NextDm :3874-3929): col 16 ← ITM_TOUCH, col 18 ← **ITM_FINE**.
- Walk: `CommPassTotal_Pr` (NextDm :4792-4850, auth ~:4866-4925): NetWt ≠ shadow 45 or touch = 0 → **Fine = NetWt + GhtWt** (:4836-4838).
- Save: SL_DETL_RTN / MAIN_STOCK fine ← col 18; re-tag BAR_DETL `ITM_FINE` and `KR_FINE` ← col 18 (NextDm :13942/:13958, auth :14055).

### Q42: Sales Return, items given, LType K

Credit Note 346, 15/12/2023, party `000203` Enter → top (items given) grid; clicked ItCode, `ORG`, Enter to GrWt, `10` → stone grid → NetWt 10.000; ItRate
0, ItAmt 0; LType `K`, LbrRate `100` → **LbrAmt 1.00** ([`D8-k3.png`](../evidence/desktop/D8-k3.png)); Enter, Enter to NetAmt ([`D8-k4.png`](../evidence/desktop/D8-k4.png)).

a) **346/00006**: NetAmt `500` Enter → row: **LbrRate 0.00, LbrAmt 500.00**, Net 500, Received 500, Os 500 ([`D8-k5.png`](../evidence/desktop/D8-k5.png)). Saved (Print Menu → Exit).
   SL_DETL SR 1: TAG N, ORG, GWT/NWT 10, ITM_RATE 0, ITM_AMT 0, **LBR_TYPE K, LBR_RATE 0, LBR_AMT 500, OTH_AMT 0, TOT_AMT 0, NET_AMT 500**.
   SL_DATA NET_AMT 500, TAX_AMT 0, TOT_AMT 500, BILL_OS 500, LBR_AMT 500. MAIN_STOCK `- O` N ORG 10 / fine 10, LBR 500. AC_DATA party 000203 **Dr 500** / 00003 Cr 500.
b) **346/00007**: same keys up to NetAmt `500` Enter ([`D8-kb1.png`](../evidence/desktop/D8-kb1.png): LbrRate 0.00 / LbrAmt 500.00); clicked row 1 ItRate, Enter (leaves to ItAmt) →
   **LbrRate 50000.00, LbrAmt 500.00** ([`D8-kb2.png`](../evidence/desktop/D8-kb2.png)). Saved: **LBR_RATE 50000, LBR_AMT 500, NET_AMT 500**, TOT_AMT 0; SL_DATA 500 / 500.
c) **BLOCKED (company setting)**: labour rounding = `CO_SET.LBR_ROF` (00 and 01 = **0**; `ALL_ROF_REMOVE` N); changing it is a company setting. By source with 2:
   NetAmt path → LbrRate round(500 / 10 / 1000, 2) = **0.05**; re-entry path unaffected by rounding (no Round) → 50000.00.

Source (auth `TR_SALE_RTN.cs` CommPassTotal of the items-given grid, NextDm in brackets):
- NetAmt typed (col 24): `LbrAmt(21) = NetAmt − OthAmt(22) − ItAmt(17)` (auth :7067, NextDm :7027); shadow 45 set 0; `if LbrAmt ≠ 0 & LbrRate ≠ 0`:
  K → `LbrRate(20) = Round(LbrAmt / (NetWt(10) + GhtWt(12)) / 1000, MsLbrRof)` (auth :7129, NextDm :7051); P ÷ Pcs, N ÷ Net(+Ght), default ÷ GrWt.
- LbrAmt ≠ shadow (any later cell change): K → `LbrRate = LbrAmt / GrWt(8) * 1000` (auth :7010, NextDm :6904-6906), no rounding.
- Rate typed: K → `LbrAmt = Round((NetWt + GhtWt) * LbrRate / 1000, 0)` (NextDm :6860-6870).

### Data created (all D8, company 01, 2023-24, party 000203 C1 RAMESH, item ORG)

| Voucher | Content | State |
|---|---|---|
| Sales 026/00014 `D8Q39` | ORG00010 3 g + N 2 g, labour 300 + 200, total 515 | saved, kept |
| Credit Note 346/00003 | whole-bill import of 00014, untouched (Q41a) | saved, kept |
| Sales 026/00015 `D8Q41C` | ORG00010 + N 2 g, 515 | saved, kept |
| Credit Note 346/00004 | import of 00015, rows walked (Q41c) | saved, kept |
| Sales 026/00016 `D8Q41B` | ORG00010 + N 2 g, 515 | saved, kept |
| Credit Note 346/00005 | F1 rows of 00016 (Q41b) | saved, kept (an earlier attempt of 00005 was **Cancelled**, nothing written) |
| Credit Note 346/00006 | items given N ORG 10 g, K, NetAmt 500 (Q42a) | saved, kept |
| Credit Note 346/00007 | same + re-entered ItRate (Q42b) | saved, kept |

ORG00010 ends **in stock** (BAR_DETL 346/00005 row, VCH_SRNO 103122610511, fine 3, KR_FINE 3). BAR_DETL rows with TAG_NO `N` were created by each
return (346/00003-00005). Item ORG stock fine is 5.000 g lower than before this lane (case a); net weight −20 g from Q42 (two items-given lines of 10 g).
No master created.

### Lab incidents
- Credit Note c): an Enter on the empty row 3 RecCode opened the item help and the next Enter picked `999 GOLD`, which created a row with new tag
  `FNG00001`; removed with **Ctrl+D** → `This Row Record will Removed permantley ?` Yes → `Please Save This Voucher Then Effect....` OK ([`D8-c11.png`](../evidence/desktop/D8-c11.png),
  [`D8-c12.png`](../evidence/desktop/D8-c12.png), [`D8-c13.png`](../evidence/desktop/D8-c13.png)); the saved 346/00004 has only rows 1-2, no FNG tag in BAR_DETL. (Ctrl+D = remove row, NextDm :3835-3871.)
- Credit Note b), first try: Enter on RecCode `ORG` right after the F1 pick opened the item help and the following Enter replaced the item with `999 GOLD`
  ([`D8-b10.png`](../evidence/desktop/D8-b10.png)); voucher **Cancelled** (nothing in SL_DATA/MAIN_STOCK), redone starting the walk from the TagNo cell.
- Sales: an Enter on the empty row 2 ItCode opened the item help and the next Enter picked `999` ([`D8-a3.png`](../evidence/desktop/D8-a3.png)); corrected by typing ORG in the cell.
  Print Name kept `999 GOLD` until retyped.
- Twice a PowerShell window came to the foreground during my key scripts; the helper refused to send keys (`ABORT: foreground window is not DataCare`), no
  keystroke went elsewhere; resumed after DataCare was in front again ([`D8-b0.png`](../evidence/desktop/D8-b0.png)).
- NextImage `.NET Framework` box on every Sales tag pick: **LAB-SETUP (suspected)** — `Cannot open database "NextImage"` (database not installed on this lab).
- Stock Report item drill-down (double-click on GOLD ORNAMETNS) showed an empty grid ([`D8-st3.png`](../evidence/desktop/D8-st3.png), [`D8-st4.png`](../evidence/desktop/D8-st4.png)); not traced, open (no label).
- Desktop left on company 01 2023-24 main window, all my tabs closed with their own Exit ([`D8-x3.png`](../evidence/desktop/D8-x3.png)), lock released 11:06. No ribbon Exit / Lite Soft,
  no settings/COL_MAST/book change, no print.

## Lane R7 (real-data replay)

## REALDATA-R7: real-year replay on main 4a69233f (lane R7, 26 Dec 2026)

Aggregates only (counts, table/column names, book codes, row codes, anonymous voucher indexes). No party names, phones,
addresses, item text or customer amounts. Lab build `C:\Users\DELL\wt\lab-build\web` at main **4a69233f** (#558 Sales incl.
SAL-608 oracle listing, #561, #556, #564, #562, #565, #566, #570 older-build Data Refresh guards), untouched (`git status`
0 lines); `apps/api/dist` and `packages/core/dist` built 26 Dec 09:58 after the 09:50 commit (dist contains
`accountRefreshOlderBuild.js`). Desktop copies R24 (2024-25) and R25 (2025-26) via `replay_ro` (password by file, never
printed). Outputs under `C:\Users\DELL\datacare-lab\realdata\out\` only. No local patch of the oracle.
New read-only helpers (all in `realdata\scripts\`): `refusal-preview.mjs` (Account repair preview of each family inside a
transaction that is always rolled back; derives applyAvailable / refused / blockedReason exactly as `dataRepair.ts`
`previewRepair` does), `acct-compare.cjs`, `sales-delta.mjs` (per-table / per-column / per-voucher delta of one family),
`salroj.mjs` (sale day-book row-code tally), `rojall.cjs` and `rojxmatch.cjs` (content match of day-book rows,
equality only).

### Step 1: cluster 55497 for 4a69233f

- Same isolated PG16 cluster (`realdata\pg`, 127.0.0.1:55497), `pg_ctl start -w`.
- `prisma migrate deploy` (URLs from `scripts\pgenv.sh`, never printed): **2 pending applied**
  (`20261222170000_lite_purchase_books`, `20261222180000_cash_bank_menu_rights`), 81 total.
- `node scripts\setup-pg.cjs roles` + `verify`: `{ ok: true, rls: true }`; system identifier 7721372530541208104 (unchanged).
- Replay unpatched: `scripts\run-replay.sh R24 2024-2025 out\r24-r7`, `scripts\run-replay.sh R25 2025-2026 out\r25-r7`.
- Oracle change 1b13efe0..4a69233f (`integration/replay/lib.mjs`, +53): only the SAL-608 sale day-book listing
  (`SALE_DAY_BOOK_ROLES`, a `KNOWN_BUILD_DIFFERENCES` entry for SALES ROJ_MEL_DATA unpaired rows, and a field rule for
  SALES ROJ_MEL_DATA.LEDR_KEY). **Nothing for B269** (`git log -S B269 -- web/apps/api/integration`: no commit).

### Step 2: full R24 replay, 4a69233f vs R6 (1b13efe0)

685 vouchers, **678 replayed**, **197,093 fields compared (R6 214,352, -17,259)**, **3,119 differences (R6 3,087, +32)**.
Refusals **7** (same 7 case ids and reasons: 6 RATE CUT, 1 SALES order-advance-confirm). Context load identical (same per-table
row counts, 0 failed, 0 conflicts). Matched exactly **128/678** (same). No build errors. Missing-column set identical (105).
Unpaired rows 171 desktop / 67 web -> **694 / 590** (+523 each, all SALES ROJ_MEL_DATA).

| Family | Vouchers | Replayed | Refused | Matched exactly R6 -> R7 | Differences R6 -> R7 | Listed R6 -> R7 | Other R6 -> R7 | Clean excl. listed R6 -> R7 | Cases with identical difference list |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| CASH/BANK | 289 | 289 | 0 | 52 -> 52 | 510 -> 510 | 48 -> 48 | 462 -> 462 | 100 -> 100 | 289/289 |
| CONTRA | 37 | 37 | 0 | 36 -> 36 | 1 -> 1 | 0 -> 0 | 1 -> 1 | 36 -> 36 | 37/37 |
| FINE JV | 14 | 14 | 0 | 14 -> 14 | 0 -> 0 | 0 -> 0 | 0 -> 0 | 14 -> 14 | 14/14 |
| WH SALES | 15 | 15 | 0 | 2 -> 2 | 32 -> 32 | 28 -> 28 | 4 -> 4 | 11 -> 11 | 15/15 |
| SALES ORDER | 42 | 42 | 0 | 7 -> 7 | 36 -> 36 | 36 -> 36 | 0 -> 0 | 42 -> 42 | 42/42 |
| SALES | 189 | 188 | 1 | 0 -> 0 | 2,259 -> **2,291** | 2,226 -> **2,254** | 33 -> **37** | 180 -> **179** | **0/188** |
| PURCHASE | 74 | 74 | 0 | 0 -> 0 | 241 -> 241 | 240 -> 240 | 1 -> 1 | 50 -> 50 | 74/74 |
| RATE CUT | 25 | 19 | 6 | 17 -> 17 | 8 -> 8 | 8 -> 8 | 0 -> 0 | 19 -> 19 | 19/19 |
| **Total** | **685** | **678** | **7** | 128 -> **128** | 3,087 -> **3,119** | 2,586 -> **2,614** | 501 -> **505** | 452 -> **451** | **490/678** |

("Differences" = field-level differences; unpaired rows are counted separately below. "Cases with identical difference
list" = `fam-same.mjs`.) SALES fields compared 113,017 -> 95,758; every other family's fields compared identical.

#### SALES delta by table (R6 -> R7, `sales-delta.mjs`)

Only **ROJ_MEL_DATA** moved; AC_DATA, BILL_OS_DATA, MAIN_STOCK, SL_DATA, SL_DETL, SL_IDTL, SL_ORD_ADJ, SL_PR_DETL, TAX_DATA,
TEMP_BOOK_DATA identical (rows, unpaired, fields compared, every difference).

| ROJ_MEL_DATA (SALES) | R6 | R7 |
|---|--:|--:|
| desktop rows / web rows | 552 / 552 | 552 / 552 |
| unpaired desktop / web rows | 0 / 0 | **523 / 523** (160 vouchers) |
| fields compared | 18,216 | **957** |
| LEDR_KEY field differences (rows paired on content) | 0 | **28 listed** (28 vouchers, SAL-608 field rule) |
| row-unpaired groups | 0 | **159 listed** (SAL-608 `KNOWN_BUILD_DIFFERENCES`), **1 other** |
| AC_CODE / AC_NAME / LD_CODE / CR_AMT field differences | 0 | **1 / 1 / 1 / 1 other** (1 voucher) |

**How many day-book rows moved: all 552 of 552** sale day-book rows of the 188 replayed sales now carry a different LEDR_KEY
row code (523 unpaired + 28 paired with a LEDR_KEY difference + 1 paired by a colliding code). Content check (`rojall.cjs`,
greedy 1:1 match on AC_CODE, LD_CODE, DR_AMT, CR_AMT): **552/552 desktop rows have a web twin, 0 vouchers not fully matched,
0 other columns differ** on the paired rows (same result on R6). Code map desktop -> web: item line 01 -> 02 (244), party
02 -> 03 (57), credit party 03 -> 04 (1), tax 04 -> 05 (90), cheque 11 -> 16 (17), kasar 13 -> 18 (99), advance 14 -> 19
(22), old metal line 16 -> 21 (22). Every pair names the same role in `SALE_DAY_BOOK_ROLES`. Cause: #558 changed
`ROJMEL_ROW_TYPE` (`web/apps/api/src/modules/shared/rojmel.ts:49-66`) to the current source's codes; both desktop sources
write them (`unified/src/csharp_nextdm/DataCareNext/Ac_Rojmel.cs:49` 02 item, `:52` 03 party, `:54` 04 credit, `:56` 05
tax, `:58` 06 TCS, `:90` 16 cheque ... `:106` 24 UPI; identical lines in `unified/src/csharp/DataCareNext/Ac_Rojmel.cs`).
The R24 codes are **older-build data** (LAB-SETUP rule: cause = R24 written by an older desktop build; no money effect).

#### R25 full replay (3 vouchers)

3 vouchers, 3 replayed, **1,335** fields, **6 differences**, 0 refused, 0 matched exactly: identical to R6 (PURCHASE 1/1 and
WH SALES 2/2 identical difference lists; missing columns 20 -> 20). R25 has no sale.

### Step 3: the questions

#### 3.1 Vouchers that are worse than in R6

- **CASH/BANK, CONTRA, FINE JV, WH SALES, SALES ORDER, PURCHASE, RATE CUT (R24) and PURCHASE, WH SALES (R25): none** (identical
  difference lists).
- **SALES: 188/188 have a longer difference list** (+1 to +16 entries each: the renumbered day-book rows), but for **187** all of
  the new entries are listed by SAL-608 (other groups unchanged). **1 voucher, S35** (anonymous index, map
  `out\r7-sales-index-r24.json`, laptop only), was clean-excluding-listed in R6 and now has **5 other groups**:
  ROJ_MEL_DATA rows-unpaired 1 (desktop codes {01 line, 03, 13, 14} / web {02 line, 05, 18, 19}) + AC_CODE, AC_NAME, LD_CODE,
  CR_AMT on one paired row. Cause (oracle, not the web): the voucher holds the older-build **credit-party row 03** and **tax
  row 04**; the web writes credit party **04** and tax **05**. The row key pairs desktop 04 (tax) with web 04 (credit party),
  so 4 fields "differ", and the left-over desktop 03 (credit party) / web 05 (tax) are not the same role, so the SAL-608
  `pairs` test fails. Content check: desktop 03 = web 04, desktop 04 = web 05, 01 line = 02 line, 13 = 18, 14 = 19, all
  columns equal. Not a web difference; see R7-01.
- SALES matched exactly 0 in both runs, so no voucher went from "matched" to "differs".

#### 3.2 SAL-608 (sale day-book LEDR_KEY, #558): **listed** (except 1 voucher)

159 of 160 vouchers with unpaired day-book rows are listed as build difference "sale day-book row codes: older-build data
(...) source 02 / 03 / 05 / 16 / 18 / 21 (Ac_Rojmel.cs:49-106, SAL-608)", and all 28 paired LEDR_KEY differences are listed
"sale day-book LEDR_KEY renumbered, same role ...". 1 voucher (S35) is not, through the 03/04 code collision (R7-01).
Side effect: unpaired rows are not compared field by field, so 17,259 day-book fields left the oracle's comparison and the
listing tests only the rows' roles (R7-02).

#### 3.3 B269 (cash day-book code order + purchase tax row 1 TOT_AMT): **still NOT listed by the oracle**

`lib.mjs` 1b13efe0..4a69233f has no B269 change; #570 implemented only the Data Refresh half (`accountRefreshOlderBuild.ts`), and
the plan row on main 5c949865 says "the oracle listing is open". On 4a69233f: CASH/BANK ROJ_MEL_DATA.AC_CODE 231 / LD_CODE 231
in 189 vouchers, listed 0 / other 231 each; PURCHASE TAX_DATA.TOT_AMT 1 voucher, other 1. Same as R6.

#### 3.4 B270 (7 lines): **unchanged** (SL_DETL / MAIN_STOCK / RATE_CUT_ISU difference lists identical to R6).

### Step 4: Data Refresh > Account on the real years, read-only (never Apply)

`scripts\runacct.sh` (as-stored tenant `replay-oracle`, `acct-check.mjs` = `accountCheck` only) and `refusal-preview.mjs`
(each family's repair `preview` in a rolled-back transaction; applyAvailable / refused / blockedReason as `previewRepair`
derives them, `dataRepair.ts:312-360`). No apply call exists in either helper.

| Family | total | match R6 -> R7 | differs R6 -> R7 | unverified R6 -> R7 | Apply on 1b13efe0 -> **4a69233f** | note |
|---|--:|--:|--:|--:|---|---|
| cash-bank | 289 | 100 -> 100 | 189 -> 189 | 0 | yes -> **refused** | ROJ_MEL_DATA.AC_CODE 231, LD_CODE 231 (B269) unchanged; refusal counts the same 231 entries |
| sales | 189 | 0 -> 0 | 189 -> 189 | 0 | yes -> **refused** | AC_DATA columns unchanged (older-build legs); **new: ROJ_MEL_DATA onlyStored 555 / onlyExpected 555 in 189/189 vouchers + 4 changed columns in 1 voucher** (V19-02, §5) |
| contra | 37 | 37 | 0 | 0 | yes -> yes | same |
| fine-jv | 14 | 14 | 0 | 0 | yes -> yes | same |
| party-opening | 108 | 108 | 0 | 0 | yes -> yes | same |
| sales-order | 42 | 38 | 0 | 4 | yes -> yes | same |
| wholesale | 40 [R25 2] | 37 [2] | 0 | 3 [0] | yes -> yes | same |
| purchase | 51 [R25 1] | 0 [1] | 0 | 51 [0] | yes -> yes | same (R4-04) |
| sales-return / order-cancel | 1 / 1 | 0 | 0 | 1 / 1 | no -> no | same ("apply is not available until the family is verified") |
| purchase-return / wholesale-return | 0 / 0 | - | - | - | no -> no | no voucher |

R25: every family identical to R6; **no refusal** on R25 (cash-bank 0 / sales 0 vouchers; purchase 1 match, wholesale 2 match,
Apply available). R24 stock check (G47) and R25 stock check byte-identical to R6.

**Apply refusal (#570) on R24: yes, for exactly Cash/Bank and Sales.** `applyAvailable false, refused true`; the screen
(`AccountCheck.tsx`) shows `blockedReason` without the "Apply not available until verified:" prefix. Exact texts:

- Cash/Bank: `Not applied: an older version of the desktop program wrote this year's cash day book, with the party and the cash account of a cash entry the other way round (231 entries). The amounts do not depend on it. Applying would rewrite those entries, so Cash/Bank is only shown for this year and nothing is changed.`
- Sales: `Not applied: an older version of the desktop program wrote this year's sales and numbered their ledger lines differently (295 lines). Applying would give those lines new numbers without correcting any money, so Sales is only shown for this year and nothing is changed.`

(`accountRefreshOlderBuild.ts:43-44` / `:55-56`; counts from the tests at `:33-42` and `:52-54`.) The Sales test reads only
AC_DATA leg codes 03 / 04 / line 02; the day-book codes play no part in it (see R7-03).

Follow-up steps (preview, rolled back): book types R24 0 / R25 0; remarks R24 **196 inserts, 0 updates** (REMARK_DATA missing in
the older-build R24, as R6), R25 0. Identical to R6.

### Step 5: V19-02 on the real as-stored tenant

**Yes, it reproduces on real data.** The Sales check keys ROJ_MEL_DATA by LEDR_KEY (`ACCOUNT_REFRESH_TABLES`,
`web/apps/api/src/modules/utilities/accountRefresh.ts:94-98`; key match in `accountRefreshCompare.ts:112-150`), so the
desktop-written R24 day-book rows (older codes 01 / 02 / 03 / 04 / 11 / 13 / 14 / 16) and the rows the web derives now
(02 / 03 / 04 / 05 / 16 / 18 / 19 / 21) no longer meet:

| Sales check, ROJ_MEL_DATA | R6 (1b13efe0) | R7 (4a69233f) |
|---|--:|--:|
| vouchers with day-book "N missing, N extra" | 0 / 189 | **189 / 189** |
| rows only stored / only expected | 0 / 0 | **555 / 555** |
| vouchers with a changed day-book column | 0 | **1** (the 03/04 collision voucher = replay S35: CR_AMT, AC_CODE, AC_NAME, LD_CODE on code 04) |
| vouchers whose only difference is the day book | 0 | 0 (all 189 already differ on AC_DATA legs) |

Status counts stay 0 match / 189 differs, so the regression is hidden in the totals on R24, and the #570 refusal keeps
Apply away. On R24 the cause is older-build data (LAB-SETUP rule: R24 written by an older desktop build, cause
`Ac_Rojmel.cs:49-106` vs the data's codes); on a web-written year (the lab year in V19) it is the web's own earlier rows and
no refusal applies.

### Findings

#### R7-01 [B] Replay oracle — SAL-608 listing misses a sale holding both an older-build credit-party row 03 and tax row 04
- Severity: low (oracle/lab side; no web or money difference)
- Scenario: R24 full replay on 4a69233f; 1 SALES voucher (S35).
- Desktop data: ROJ_MEL_DATA codes {01 line, 03 credit party, 04 tax, 13 kasar, 14 advance} (older build; current source
  `unified/src/csharp_nextdm/DataCareNext/Ac_Rojmel.cs:54` writes credit party 04, `:56` tax 05).
- Web: {02 line, 04 credit party, 05 tax, 18, 19} (`web/apps/api/src/modules/shared/rojmel.ts:51-60`); all 5 rows equal the
  desktop rows on every column except LEDR_KEY.
- Oracle: the row key pairs desktop 04 (tax) with web 04 (credit party): AC_CODE / AC_NAME / LD_CODE / CR_AMT "other";
  the remaining desktop 03 / web 05 fail `sameRows` of the SAL-608 entry (`integration/replay/lib.mjs:1360-1372`).
  The as-stored Data Refresh check shows the same voucher with 4 changed day-book columns.
- Needed: the SAL-608 listing re-pairs a key-paired row whose two codes name different roles (desktop 04 tax vs web 04
  party.credit) before testing, so the voucher is listed like the other 159.
- Proposed plan row: `B273 Replay oracle: SAL-608 sale day-book listing mis-pairs older-build tax 04 with the web's credit-party 04 (1 R24 sale: 4 fields + 1 unpaired group "other"); re-pair by role before the listing test — REALDATA-R7 R7-01, low`.

#### R7-02 [G] Replay oracle — sale day-book rows listed by SAL-608 are no longer compared by value
- Severity: low (coverage loss in the oracle; today no hidden difference: content check 552/552 equal)
- Effect: SALES ROJ_MEL_DATA fields compared 18,216 -> 957; the `KNOWN_BUILD_DIFFERENCES` entry compares only the roles of the
  unpaired rows (`lib.mjs:1360-1372`, `keyRole`), so a wrong account or amount in a renumbered day-book row would be listed as
  a build difference. Same design as the B255 purchase entry (`lib.mjs:1344-1358`), whose comment argues that "the same money is compared on AC_DATA"; for SALES, AC_DATA itself carries the older-build leg differences (D10), so on R24 the day-book money is in practice verified only by this lab check.
- Needed: pair unpaired rows by role + line and compare the remaining columns (AC_CODE, LD_CODE, DR_AMT, CR_AMT, ...), listing
  only the LEDR_KEY difference.
- Proposed plan row: `B274 Replay oracle: SAL-608 (and B255) day-book listing checks only row roles; pair by role+line and compare the other columns so a money difference in a renumbered row stays "other" (R24: 17,259 day-book fields no longer compared) — REALDATA-R7 R7-02, low`.

#### R7-03 [B] Data Refresh > Account > Sales — V19-02 confirmed on real data (as-stored R24): every sale's day book shows "N missing, N extra" after #558
- Severity: low (no money: content equal; Apply refused on R24 by #570, but not on a year whose AC_DATA legs are new-shape
  and whose day book predates #558, e.g. web-written years: V19-02)
- Counts: 189/189 sales, 555 rows only stored / 555 only expected, 1 voucher with 4 changed columns (code collision); R6 0.
- Cause: web `accountRefresh.ts:94-98` keys ROJ_MEL_DATA by LEDR_KEY; #558 changed the codes (`rojmel.ts:49-66`, comment at
  `:44` "no report or refresh reads it" is no longer true). Desktop: the current source writes 02..24
  (`Ac_Rojmel.cs:49-106`, both sources); R24's 01..19 are older-build data (LAB-SETUP rule, cause named). The #570 Sales
  refusal test (`accountRefreshOlderBuild.ts:52-54`) looks only at AC_DATA leg codes.
- Needed: as V19-02 (compare the day book by role/account/amount, or treat the pre-#558 code set as equal); and the refusal
  text could also name the day-book renumbering when only that differs.
- Plan: add to the V19-02 row rather than a new one: `... real data R24 (REALDATA-R7): 189/189 sales, 555/555 day-book rows only stored / only expected, 1 voucher 4 changed columns (03/04 collision); hidden in totals (all 189 already differ on AC_DATA); Apply refused there by #570`.

Open rows that still reproduce (not re-filed): **B269** oracle half (231 cash rows / 189 vouchers + 1 purchase TOT_AMT, other);
Data Refresh half **PASS on real data** (Cash/Bank refused with 231 entries). **B270** unchanged (7 lines).

### Coverage
- R24 full replay: done (685 / 678 / 3,119 / 7 refused). R25 full replay: done (3 / 3 / 6 / 0), identical to R6.
- Regressions: none outside SALES; SALES 188/188 longer lists from the #558 renumbering, 187 fully listed, 1 not (R7-01).
- SAL-608 listed (159 unpaired groups + 28 field differences); B269 not listed; B270 unchanged.
- Data Refresh Account check per family both years: done read-only; refusal preview (rolled back): Cash/Bank and Sales refused
  on R24, nothing refused on R25. Follow-up previews identical to R6. No Apply.
- V19-02 on real data: reproduced (counts above).
- Not exercised by the real years: #556 closed years / linked returns / debit note book (R24/R25 have no purchase return or
  debit note voucher in the replay set), #561 / #562 / #564 / #565 / #566 (screen behaviour; replay posts through the API),
  #570 Approval part return (no approval family in the replay) and Party Opening NetWt (screen-only; party-opening check 108
  match unchanged).
- Not run: G59 (`--book` run), Balance TrFr / Year Create (never on real data).

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Lab build untouched (`git status` 0 lines); repo
`C:\Users\DELL\datacare-web` untouched (0 lines). No browser, no desktop GUI, no Apply. Read-only SQL only on R24 / R25
(replay_ro). Nothing written to 55470, tenant default, the desktop, `C:\DataCareNextS\SqlData\` or any repo. Outputs:
`realdata\out\r24-r7`, `r25-r7`, `r24-asstored7`, `r25-asstored7`, `out\r24-r7-split.json`, `out\r7-sales-index-r24.json`
(laptop only); logs `realdata\out-r24-r7.log`, `out-r25-r7.log`, `out-r7-migrate.log`, `out-r24-asstored7.log`,
`out-r25-asstored7.log`, `r24-asstored7-*`, `r25-asstored7-*` (acct / refusal / followup / stock).

## Lane X1 (repair on a copy)

## X1: Data Refresh > Account > Apply Sales repair on a copy of the lab web database (Win(2), 26 Dec 2026)

Asked by the Mac (V19-02 follow-up): prove that **Apply Sales repair** fixes only the day-book row keys (ROJ_MEL_DATA.LEDR_KEY)
of sales saved before #558 and changes nothing else. Build: lab build `C:\Users\DELL\wt\lab-build` main **4a69233f**
(`git status` clean before and after). All work on an isolated copy; the lab web database was only read.

### Verdict

- The repair rewrote **only ROJ_MEL_DATA.LEDR_KEY** in the day book: 90 rows of 24 sales, every other column of those 90 rows
  equal, row count 437 = 437. Ledger Report (all 48 accounts), Cash Bank totals, Sales Register, voucher tables
  (SL_DATA, SL_DETL, MAIN_STOCK, BILL_OS_DATA, BANK_RECONCILE ...) unchanged.
- Two side effects beyond row keys (both recorded below): (1) **TAX_DATA.NET_AMT of 4 discounted sales** (SL 00001/3/5/7)
  goes from after-discount to before-discount, which moves GSTR-3B 3.1(a) taxable +1,750 and GSTR-1 B2B +250 / B2CS +1,500
  (this is the B128 correction and matches the desktop `Ac_Tax.cs:92-94`, so it is right, but it is not "row keys only");
  (2) all 151 AC_DATA rows and 37 unchanged TAX_DATA rows of the 24 vouchers are deleted and re-inserted with new row_id,
  which **reorders same-date rows in the Cash Bank report** (running balance per line changes, totals equal) — X1-03.
- Sales check: before **1 match / 24 differs / 1 unverified**; after **25 match / 0 differs / 1 unverified**. 26 of 26 match is
  not reachable: SL 00022 stays `unverified` (credit-note/scheme/outstanding settlement not re-derived), untouched by the repair.
- **Undo** (History > Undo): every business table back exactly, including the old row_id values; Cash Bank order back;
  check back to 1 / 24 / 1. Re-apply gave the same result as the first apply.
- The apply could not be done by an operator as delivered: **Backup fails on the lab data** (X1-01: a 75 KB tag photo breaks
  the backup, so no backup checksum exists for the repair) and the typed confirmation is **shown in capitals but compared
  case-sensitively in lower case** (X1-02: Apply stays disabled with no message).

### Setup (copy, never the lab)

- `pg_dump` is not on this laptop (`datacare-lab\pgsql\bin` has only initdb/pg_ctl/postgres). Copy made instead with a
  logical, read-only copy: new PG16 cluster `lanes\X1\pg` on 127.0.0.1:55482 (initdb, scram, owner `datacare`, own random
  passwords in `secrets\x1-lab.env`, not printed); `prisma migrate deploy` from the lab build (81 migrations), `rls.sql`,
  `setup_roles.sql` (app_user); schema checked equal to the lab (migration-name md5 and md5 of all 6,189 column
  definitions identical); then `lanes\X1\x1db.cjs copy`: one `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` snapshot on
  55470, every public table copied as text (179 tables, 5,506 rows, 85 sequences set). `lanes\X1\verify.cjs`: every table's
  row count and md5 of all rows equal to the lab, only `_prisma_migrations` differs (its own timestamps).
- API: `apps/api/dist/server.js` from the lab build, `PORT=4020`, `APP_TENANT_ID=default`, `SEED_DEMO=0`, DATABASE_URL to
  55482 (script aborts if it is not 55482). Web: the lab build's `.next` copied without its 707 MB cache to ignored
  `apps/web/.next-x1`, rewrite origin set to `127.0.0.1:4020` in routes-manifest/required-server-files, `next start -p 4021`.
- Proof the driven API used the copy: the screen's preview rows `data-refresh-account` / `-sales` 05:45:56/57 UTC exist in
  `data_repair_run` on 55482 and not on 55470 (lab's newest is 05:16:32).
- Driver `lanes\X1\x1web.mjs` (Playwright, Chromium, 1366x768, one browser per run, closed after; login company 01 / admin;
  year 2026-2027). DB snapshots `lanes\X1\snap.cjs` (all tables, all rows) and diffs `diff-before-after.json`,
  `diff-before-undone.json`, `diff-after-reapplied.json`; report captures `reports-*.json`, `gst-*.json`.
- Copy-only preparation (needed because of X1-01): the tag photo of ORG100057 (Purchase 041/00026 row 2) deleted **on the copy**
  through the Purchase screen ([`X1-copy-photo-row2-web.png`](../evidence/X1/X1-copy-photo-row2-web.png), [`X1-copy-photo-deleted-web.png`](../evidence/X1/X1-copy-photo-deleted-web.png)), then Backup Data on the copy
  screen: `Backup Process Complete.`, file `Next26_261226_11.json`, checksum taken from the file's `checksum` field
  ([`X1-backup-done-web.png`](../evidence/X1/X1-backup-done-web.png)). Snapshot `before` taken after this, right before the apply.

### Run (copy web, operator path)

Utilities > Data Refresh > **Account** (Actions) > Voucher family **Sales** > **Check vouchers** ([`X1-sales-check-before-web.png`](../evidence/X1/X1-sales-check-before-web.png),
text `X1-sales-check-before.txt`): `1 / 24 / 0 / 0 / 0 / 1`; 032 00001 and SL 00001-00021, 00023, 00024 `differs` with
`Day book: N missing, N extra, 0 changed` (N = 1..7, total 90), SL 00001/3/5/7 also `GST register: 0 missing, 0 extra, 2 changed (NET_AMT)`;
SL 00022 `unverified`; SL 00025 match. Reason typed, `data-refresh-account-sales 01` typed, backup checksum, password,
**Apply Sales repair** -> `Account Refersh Process Complete. 188 posting row(s) repaired.` ([`X1-sales-apply1-done-web.png`](../evidence/X1/X1-sales-apply1-done-web.png));
188 = 90 day-book inserts + 90 deletes + 8 GST rows. History: `Account: sales  Applied  188  admin  Undo`. No browser dialog.

### Before / after (copy, company 01, 2026-27; sales = books SL + 032, 26 vouchers)

| Table (sales rows) | Before | After | Change |
|---|--:|--:|---|
| ROJ_MEL_DATA rows / Dr / Cr | 98 / 373,532.00 / 910,291.99 | 98 / same / same | 90 rows: LEDR_KEY only |
| AC_DATA rows / Dr / Cr | 163 / 1,481,639.00 / 1,481,638.99 | same | content equal; 151 rows re-inserted, new row_id |
| TAX_DATA rows / NET_AMT / TAX_AMT | 49 / 1,732,220.00 / 26,431.99 | 49 / **1,735,720.00** / 26,431.99 | 8 rows NET_AMT (+3,500 = 2 rows x 1,750); 37 re-inserted, new row_id |
| SL_DATA rows / TOT_AMT | 26 / 907,331.00 | same | none |
| SL_DETL rows / NET_AMT | 34 / 883,860.00 | same | none |
| MAIN_STOCK rows (sales) | 35 | 35 | none |
| Every other business table | | | none (whole-database diff) |
| audit_log / auth_session / data_repair_run | 725 / 134 / 51 | 729 / 135 / 54 | the run's own records (login, 2 previews, 1 applied) |

Day-book key changes (position 22-23 of LEDR_KEY, account: old -> new, rows): SALES 01->02 (32), GST 04->05 (23), DISCOUNT
15->20 (9), BANK 02->07 (6), BANK 19->24 (3), BANK 01->06 (1), ROUNDOFF 03->08 (2), CARD 02->07 (2), CARD A/C 02->07 (1),
ORDADV 04->09 (1), parties 02->03 (11: 100216 x3, 100228 x2, 100217, 100224, 100227, 100229, 100232). Example
`01012026-20270SL0000101 1` -> `...SL0000102 1`. These are the #558 codes (`rojmel.ts` ROJMEL_ROW_TYPE).

Reports (read through the copy web's own report API, same session):
- Ledger Report > Account Summary (48 accounts incl. SALES, GST, CASH, BANK, CARD, DISCOUNT, ROUNDOFF and every sale party):
  **identical** (Dr 4,265,133.98 / Cr 4,268,132.99; gold Dr 45.797 / Cr 61.426).
- Cash Bank (accounts from its help list: BANK, CARD, CASH, 00050), 01/04/2026-31/03/2027: totals **identical** (BANK Dr 120,500
  Cr 15,220 bal 105,280 Dr; CASH Dr 576,651 Cr 464,847 bal 111,804 Dr; CARD 24,720; 00050 11,577/11,577). Row order differs on
  22-12-2026 (X1-03).
- Sales Register: identical. Day Book / Rojmel: `edition-unavailable` in Lite (so LEDR_KEY is not visible in any Lite report).
- Gst Report (captured in the undone state = before, and after the re-apply): GSTR-3B 3.1(a) taxable **1,140,263.00 -> 1,142,013.00**,
  taxes unchanged (IGST 960, CGST/SGST 16,608.29); GSTR-1 B2B T1-00007 taxable 31,750 -> 32,000 (total 128,250 -> 128,500);
  B2CS 24-Gujarat 744,799 -> 746,299 (total 750,899 -> 752,399); B2CL, CDNR, CDNUR, EXP, AT, ATADJ, EXEMP, HSN, DOCS and the
  `/reports/gstr1` register unchanged.

### Undo and re-apply

History > `Undo the Account: sales repair of ...` > reason, `undo data-refresh-account-sales 01`, checksum, password >
**Undo this repair** -> `The Account: sales repair was undone. The earlier records are back.`; History `Undone 572`
([`X1-undo-filled-web.png`](../evidence/X1/X1-undo-filled-web.png), [`X1-undo-done-web.png`](../evidence/X1/X1-undo-done-web.png)). Diff `before` -> `undone`: **no business table differs at all** (AC_DATA and
TAX_DATA even get their old row_id back); only audit_log +10, auth_session +4, data_repair_run +6. Ledger, Cash Bank (order
included), Sales Register identical to before; Sales check back to 1 / 24 / 1. Re-apply: same message, diff `after` -> `reapplied`
only new row_id on the 151 AC_DATA and 45 TAX_DATA rows; reports identical to the first apply. The copy was left repaired, then removed.

### Findings

#### X1-01 [B] Backup Data — fails for the whole company as soon as one stored photo is larger than 57 bytes; destructive repairs then cannot run
- Severity: high (no company backup possible on the lab data since 26 Dec 10:49 IST; every Data Refresh / Data Repair apply and undo that asks for a backup checksum is blocked)
- Scenario (exact): copy of the lab web DB (identical to 55470, which holds one ENTITY_IMAGE row: TAG ORG100057 instance 86,
  image/png 75,853 bytes, saved 26 Dec 05:19 UTC by V19's G212 test on Purchase 041/00026). Utilities > Data Backup > Select > Backup.
- Desktop (expected): Data Backup writes the backup file and says `Backup Process Complete.` (UT_BKP BtnBkp_Click); pictures do not stop it.
- Web (actual): red message `The server could not finish this. Try again; report it if it happens again.`; `GET /api/backup` 500.
  Calling `backupCompany` on the copy gives `CompanyBackupValidationError: IMAGE_BYTES has invalid database bytea text`.
  Cause: `web/apps/api/src/modules/ops/backupSql.ts:44` selects bytea as `encode(col,'base64')`; PostgreSQL's base64 inserts a
  newline every 76 characters (checked: `position(E'\n' in encode("IMAGE_BYTES",'base64')) > 0` is true); `validBase64`
  (`backupManifest.ts:609-612`, regex `^[A-Za-z0-9+/]*={0,2}$` plus a round-trip compare) rejects it and `encodeBackupCell`
  (`backupManifest.ts:550-552`) throws. After deleting the photo (copy only) the same Backup works (`Backup Process Complete.`).
- Evidence: [`X1-backup-nodownload-web.png`](../evidence/X1/X1-backup-nodownload-web.png), [`X1-backup-done-web.png`](../evidence/X1/X1-backup-done-web.png) (after the photo was removed); lab 55470 read-only:
  `company_backup_run` has no row at all; `ENTITY_IMAGE` 1 row, 75,853 bytes.
- Edition check: Data Backup and tag photos are Lite (G212 #570).
- Needed: Backup must succeed with any stored picture (tag, party, design, member, order, repair images): either select bytea
  as `translate(encode(col,'base64'), E'\n', '')` (or read the raw bytes and base64 them in Node), so the archive holds one-line
  base64 that `validBase64` accepts and Restore decodes to the same bytes. Why: without a backup an owner has no safety copy, and
  no destructive repair (Data Refresh Account families, Data Repair) can be applied or undone.
- Fix hint: `backupSql.ts:44` (bytea select); add a backup + restore round-trip test with an image over 57 bytes.
- How to verify: store a tag photo of ~75 KB (Purchase tag row, image panel Select), Data Backup -> `Backup Process Complete.`,
  `company_backup_run` gets a row; Restore preview of that file shows no difference; the photo still opens after restore.
- Plan check: B-rows on backup and images (G212 tag photo, WP-02A backup v2) do not cover a bytea encode failure. New.
- Proposed plan row: `B-new | Data Backup returns 500 ("The server could not finish this") whenever ENTITY_IMAGE holds a picture over 57 bytes: encode(...,'base64') line-wraps at 76 chars (backupSql.ts:44) and validBase64 (backupManifest.ts:609) rejects it; blocks every backup and every destructive repair's checksum (X1-01, high)`.

#### X1-02 [U] Data Refresh > Account (and Undo) — the confirmation text is shown in capitals but must be typed in lower case; Apply stays disabled without a message
- Severity: medium (an operator who types what the screen shows can never apply or undo a repair)
- Scenario: Data Refresh > Account > Sales > Check vouchers; the screen reads `TYPE DATA-REFRESH-ACCOUNT-SALES 01 TO CONFIRM`;
  type `DATA-REFRESH-ACCOUNT-SALES 01`, a reason, the checksum, the password.
- Desktop (expected): no typed confirmation (MS_UPDATE asks a Yes/No box); web adaptation is the typed code.
- Web (actual): **Apply Sales repair stays disabled**, no message ([`X1-sales-apply-uppercase-disabled-web.png`](../evidence/X1/X1-sales-apply-uppercase-disabled-web.png)). The required value
  is `data-refresh-account-sales 01` (`confirmationFor`, `dataRepair.ts:215-216`, `${op.id} ${coCode}`), compared exactly
  (`AccountCheck.tsx` applyBlocked: `confirmation !== preview.requiresConfirmation`), but the `<code>` sits inside
  `.field label`, which `web/apps/web/app/globals.css:201-205` sets to `text-transform: uppercase` (computed style read:
  `uppercase/uppercase`). Same on the Undo panel (`TYPE UNDO DATA-REFRESH-ACCOUNT-SALES 01 TO CONFIRM`, required
  `undo data-refresh-account-sales 01`, `page.tsx` undo-confirmation) and very likely on Data Repair and Stock repair (same label class).
  Typing the lower-case text enables the button and the apply works.
- Evidence: [`X1-sales-apply-uppercase-disabled-web.png`](../evidence/X1/X1-sales-apply-uppercase-disabled-web.png), [`X1-sales-apply1-filled-web.png`](../evidence/X1/X1-sales-apply1-filled-web.png), [`X1-undo-filled-web.png`](../evidence/X1/X1-undo-filled-web.png).
- Edition check: Data Refresh Account is in Lite.
- Needed: what is shown must be what is accepted: keep the code's own case on screen (`text-transform: none` on the `<code>`) and/or
  compare case-insensitively (trimmed); when the typed text does not match, say so under the box. Why: the operator otherwise
  cannot repair or undo and gets no hint.
- Fix hint: `globals.css` (`.field label code { text-transform: none }`) or the compare in `AccountCheck.tsx` / `page.tsx` / `dataRepair.ts:476`.
- How to verify: the label shows `data-refresh-account-sales 01`; typing it (or the capital form, if case-insensitive) enables Apply.
- Plan check: no row on confirmation case. New. Proposed row: `U-new | Data Refresh/Data Repair typed confirmation is displayed upper-case by .field label text-transform but compared case-sensitively in lower case; Apply/Undo stay disabled with no hint (X1-02)`.

#### X1-03 [B] Data Refresh > Account > Sales apply — re-inserts unchanged AC_DATA rows with new row_id, so Cash Bank lists a repaired sale after an untouched sale of the same day
- Severity: low (totals and balances at the end are equal; the per-line running balance and order change)
- Scenario: copy, Apply Sales repair as above, then Reports > Cash Bank, BANK (and CASH), 01/04/2026-31/03/2027.
- Desktop (expected): the desktop Account Refresh rebuilds a whole family in voucher order, so rows of one date and book stay in
  voucher order (`RP_CASH_BANK.cs:3162` ORDER BY A.VCH_DATE, B.BOOK_NAME, then table order).
- Web (actual): before, 22-12-2026 lists SL 00021 (5,000 / 2,000) then SL 00022 (1,000 / 2,000); after, SL 00022 first, then SL 00021
  (running balance on those lines 94,505 -> 90,505 etc.; CASH: SL 00021 10,000 and SL 00022 3,000 swap). Cause: `applyFamilyTx`
  (`web/apps/api/src/modules/utilities/accountRefresh.ts:651-664`) deletes and re-inserts **all** AC_DATA / ROJ_MEL_DATA / TAX_DATA rows
  of each differing voucher even when only the day book differs, so its 151 AC_DATA rows get new row_id, and the Cash Bank query
  orders a date's rows by `min(d.row_id)` (`modules/reports/cashBankReport.ts:511`); SL 00022 (unverified) keeps its old row_id.
  Undo restores the old order.
- Evidence: `reports-before.json` vs `reports-after.json` (`lanes\X1\cmprep.cjs`), `diff-before-after.json` (AC_DATA 151 re-inserted, same content).
- Edition check: Lite (Data Refresh Account, Cash Bank).
- Needed: a repair rewrites only the tables (ideally only the rows) that differ, leaving equal rows and their row_id alone; or Cash Bank
  breaks ties by voucher number before row_id. Why: an operator comparing a printed Cash Bank before/after a repair sees lines move.
- Fix hint: `accountRefresh.ts` applyFamilyTx: skip a table whose `TableCheck` has no onlyStored/onlyExpected/changed.
- How to verify: repeat the copy run; AC_DATA row_id of the 24 sales unchanged; Cash Bank before/after identical line by line.
- Plan check: related to V19-02 (cause of the 24 differences), not covered. Proposed row: `B-new (low) | Account repair re-inserts unchanged AC_DATA/TAX_DATA rows (new row_id); Cash Bank then reorders same-date rows of repaired vs untouched vouchers (X1-03)`.

#### X1-04 [G] Data Refresh > Account > Sales — the repair also changes GST returns for older discounted sales; the screen does not say so (recorded, behaviour right)
- Severity: low (documentation / operator awareness; the new values are the correct ones)
- What: SL 00001/3/5/7 (bill discount 500/500/500/250) had TAX_DATA.NET_AMT stored after the discount (64,000 / 64,000 / 76,900 / 32,000)
  with DISC_AMT beside it; the repair writes the pre-discount NET_AMT (64,500 / 64,500 / 77,400 / 32,250), which is what the desktop
  writes (`Ac_Tax.cs:92-94` `A.NET_AMT, A.TAX_AMT/2, A.DISC_AMT`) and what B128 fixed for new sales. Effect: GSTR-3B 3.1(a) taxable
  +1,750, GSTR-1 B2B +250, B2CS +1,500, taxes unchanged (now taxable x 3% = tax). The check line says
  `GST register: 0 missing, 0 extra, 2 changed (NET_AMT)`, the intro says nothing about returns.
- Needed: no code change required for the values; owner awareness before running on real data: an Apply on a year with pre-B128 sales
  changes already-filed GST return figures. Suggest the GST line of the check names the money (`NET_AMT 64,000 -> 64,500`) and the
  handbook (data-refresh) states that the Sales repair corrects pre-B128 GST register values.
- Plan check: B128 (done) fixed the writer, not stored data; V19-02 proposed row covers the day-book keys only. Proposed row:
  `G-new (docs) | Data Refresh Sales repair also rewrites TAX_DATA.NET_AMT of sales saved before B128 (discount), moving GSTR-1/3B taxable; show old -> new in the check and note it in the handbook (X1-04)`.

#### Confirmed (V19-02): no other change
- 90 of 90 replaced day-book rows differ from their old row in LEDR_KEY only (all other 34 columns equal); 24 vouchers; SL 00022 and
  SL 00025 untouched. SL_DATA, SL_DETL, SL_IDTL, MAIN_STOCK, BILL_OS_DATA, BANK_RECONCILE (clearing dates), CO_SET, SRNO_MAST and
  all other tables: no row changed. Proposed text for V19-02's plan row: add "Apply verified on a copy (X1): only LEDR_KEY changes in
  the day book, plus the B128 NET_AMT correction on 4 discounted sales; undo exact".

### Coverage
- Copy built, verified equal to the lab (179/180 tables md5-equal; `_prisma_migrations` timestamps only). API/web proven on 55482.
- Sales check before / after / undone / after re-apply: 1-24-1 / 25-0-1 / 1-24-1 / 25-0-1. PASS (26/26 impossible: SL 00022 unverified).
- Whole-database diff before->after, before->undone, after->reapplied: PASS with X1-03/X1-04 as above.
- Ledger Report summary, Cash Bank totals, Sales Register: PASS (equal). Cash Bank line order: FAIL low (X1-03). GST report: changes (X1-04).
- Undo: PASS (exact, row_id included). Re-apply: PASS (same result).
- Operator path: Backup FAIL (X1-01, worked round on the copy only by deleting the photo through the Purchase screen);
  confirmation FAIL (X1-02, typed in lower case to continue).
- Not done: no desktop use (none needed: V19 has the desktop side); Ledger detail order not captured before (its query orders by
  ENTRY_TIME, `accountLedgerQueries.ts:366/435`, which the repair keeps, so no reorder expected there).
- Cleanup: see the end of the final report (cluster stopped and deleted, `.next-x1` removed, lab 4000/4001/55470 untouched).

### Cleanup (26 Dec, done)
- Copy API (4020) and web (4021) stopped; cluster 55482 stopped (`pg_ctl stop -m fast`) and `lanes\X1\pg` deleted; `.next-x1`
  removed; backup file and checksum removed. `git status` of the lab build: 0 lines. No headless browser left.
- Lab untouched and running: 4000 (pid 18904), 4001 (pid 16552, /login 200), 55470 (pid 22336), same pids as at start.
- Kept for the record: `lanes\X1\` scripts, snapshots (`snap-*.json`), diffs, report captures; `secrets\x1-lab.env` (passwords of the deleted cluster only).
