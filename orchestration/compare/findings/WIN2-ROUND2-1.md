# Win(2) round 2, part 1: menus never walked (E1), changing stock vouchers (E2), changing sale and money vouchers (E3), stock entry time and B340 (LB), Win(3)'s desktop questions and one print per report (W1) (27 Dec 2026)

Follow-up of [WIN2-FINAL-RUN](WIN2-FINAL-RUN.md) (the final shop-day run P1-P8). This is round 2 of `PRACTICAL-TEST.md` section 6 so far: what the
shop days did not touch. Every lane walked the real screens of the live Lite desktop and the lab web side by side, and after each save read the
posted rows of both apps by SQL (read-only). Lab data only (Next23 is invented lab data, so voucher numbers and lab party names are shown). Asked,
numbered and ruled on issue #480. Earlier: [P1-P3 and B1-B3](WIN2-PRACTICAL-1.md), [P4-P5 and B4](WIN2-PRACTICAL-2.md),
[P6 and R8-R10](WIN2-PRACTICAL-3.md), [MK1, R11 and A2](WIN2-PRACTICAL-4.md), [P7 and R12](WIN2-PRACTICAL-5.md), [final run](WIN2-FINAL-RUN.md).

| Lane | What | Build tested |
|---|---|---|
| E1 | menus never walked: Stock Adjust, Tag Cancel, HuId Report, Product, AutoItem, Data Import (screen only), Address, Group; the `1,000` typing check | desktop NextDm Lite (lab build July 2025), company 01, 2023-24 (Next23), 31/12/2023; web `main` **86016661**, company 01, 2026-27, 31/12/2026 |
| E2 | changing a stock voucher: Purchase, Purchase Rtn, Tag Opening, Item Opening, Only Tag Entry, Approval Isu, Approval Rtn (party, date, weight, rate, tax, a line changed, added and removed in the middle, delete, entered again; all posted rows after **each** step); Ctrl+F5 / Ctrl+F6 look | desktop as E1, 01-02/01/2024; web `main` **4faae8b2** (Purchase, Purchase Rtn, Tag Opening up to step 6), then **e00107aa** (#639 + #641) |
| E3 | changing a sale or money voucher: Sales, Sales Return, Sales Order, Order Cancel, Wh Sales, Cash Received / Bank Received / Cash Payment / Bank Payment, Contra, Fine Jv, Party Opening; tenders exchanged, old gold added to and taken off a saved bill; the F1-list look after #641; the Approval Rtn whole-delete check | desktop as E1, 08-15/01/2024; web `main` **e00107aa** |
| LB | stock entry time (#624) on one new voucher of each of 11 kinds, and B340 (#625, Tag Opening stone typed by its Weight) | desktop as E1, 30/12/2023; web `main` **86016661** (contains #624 and #625) |
| W1 | Win(3)'s three desktop questions, one View print of each of ten Lite reports desktop against web, the B361 re-weigh, the E3 fix rechecks (B365, B366, B367, B369) | desktop as E1 with the SAP Crystal Reports runtime installed (desktop previews work); web `main` **e961c1ff** (questions and prints), then **3c050095** (#655: B361 and the rechecks) |

The results sheet (section 4 of `PRACTICAL-TEST.md`) gets an `R2 <commit>` result on every menu these lanes touched; earlier results stay. Nothing
was written to SQL Server by a query (read-only SELECTs); no desktop Data Refresh, Backup, Year Create or Balance TrFr; no desktop setting, book,
COL_MAST or PRINT_MAST changed; desktop deletes of tag vouchers were answered No (missing NextImage database, half-delete risk, LAB-SETUP).

## Summary

**No money, stock or tax fault is left open from these five lanes.** Three URGENT items were found (B361 and B365 stock / karigar weight, B366 money)
and all three are fixed on `main` and passed again on the desktop and the web (W1 on 3c050095). The other findings are fixed, written down as a web
change, or recorded as a desktop defect not to copy.

| Lane | Result | Rows (Mac rulings on #480) |
|---|---|---|
| E1 (86016661) | PASS on all eight menus for posting, refusal texts, edit and delete (Stock Adjust and Tag Cancel totals and DELETE_DATA equal; HuId Report columns and totals equal; Product, AutoItem, Address and Group rows equal); Data Import screen only, by rule | **B360** (Stock Adjust: a row after a tag row starts with `+` on the web, `-` on the desktop; stock), **U380** (voucher F1 list starts on the last row on the desktop; the K04 sentence corrected), U381, U384, U385, U386, U387: **fixed in #641**; U382, U383: WEB-CHANGE, written down; `1,000` typed in a number box: the web reads 1000 (#639), WEB-CHANGE |
| E2 (4faae8b2, e00107aa) | Purchase, Purchase Rtn, Item Opening, Approval Isu and Approval Rtn PASS after every change, delete and re-entry; Tag Opening and Only Tag Entry PASS but for B361; U386 closed on e00107aa; Ctrl+F5 / Ctrl+F6 open on the Lite desktop with no message | **B361 URGENT** (a saved tag weighed again kept its old KR_NET_WT / KR_NWT on the web; Purchase Rtn would send it back light) and **B364** (a tag number handed out twice): **fixed in #648**; B362 (desktop keeps a removed line's money on Purchase / Purchase Rtn): the web stays, named in the U320 line; B363 (Approval Rtn line removed: the web reopens the issue line): the web stays, WEB-CHANGE; Purchase Rtn stone tag OTH_AMT 1,500 / 0.5: build difference, PRT-038 stays; Ctrl+F5 / Ctrl+F6 left out in Lite for now (#644) |
| E3 (e00107aa) | Sales (all tenders, old gold added), Sales Return, Sales Order, Order Cancel, Wh Sales, the four Cash / Bank menus, Contra, Fine Jv and Party Opening PASS after every change, delete and re-entry; F1 list after #641 SAME; Approval Rtn whole-delete reopens the issue line on both | **B365 URGENT** (Wh Sales loose line weighed again kept its first KR_FINE / TAG_GWT / TAG_NWT), **B366 URGENT** (old gold typed 0 on a saved bill ignored on the web, Os -21,760), B367 (cash CLR_DATE after a date move), B369 (Sales Order line without item saved), U388 (wording): **fixed in #655**; B368 (desktop saves an unbalanced Contra / Fine Jv after Ctrl+D): the web refusal stays, WEB-CHANGE; B370 (Order Cancel SR_NO / INOUT_TYPE): recorded |
| LB (86016661) | **#624 PASS on all 11 kinds**: every new web MAIN_STOCK row holds the voucher's date and time of day, equal to its VCH_TIME, as the desktop; **B340 PASS** on both (stone typed by its Weight kept, corrected Weight kept) | the web stores milliseconds and the save moment, the desktop whole seconds and (on most kinds) the time the form opened: noted, no row; older web rows at 00:00 wait for Data Refresh (Stock) |
| W1 (e961c1ff, 3c050095) | Win(3)'s questions answered on the desktop: (a) a double-click in the Approval preview does nothing, (b) Lbr / Oth / BillAmt zero print `0.00`, only ItmAmt is blank, (c) Tab from HuId Tag No goes to the grid; ten report prints: Tag Stock and Gstr 3 SAME, the rest DIFF as listed; **B361, B365, B367, B369 PASS**; B366 PASS for money | **B371** (old gold typed 0: the web also clears OLD_GL), **G340** (Approval Rpt and Order Report bottom Print does nothing; the PDF is a generic export), **U389** (zero prints `0.00` not `-`), **U390** (Stock Item print column order), **U391** (Sales / Purchase print layout), **U392** (Cash Bank print title): the Mac takes them all; HuId desktop print counting a returned tag 2-4 times: desktop defect, not copied; B366 on a Sales Order: no T-type book in the lab, covered by the web's API and browser tests |

**Rulings (Mac, #480):**
- **E1:** B360 and U380 confirmed (`TR_TAG_CAN.cs:2835-2838`; `MS_HELP.cs:1239-1254`) and fixed first; U380 on every Lite list with HelpSelect 0, and the
  K04 sentence in `desktop-adaptations.md` is corrected. U381, U384, U386, U387 fixed as on the desktop; U385 the picture-panel buttons go where the
  desktop only shows the picture. All in **#641**. U382 (loose `N` rows in the stocked-tag help) and U383 (TagNo `N` on a reopened loose line):
  WEB-CHANGE, written down. `1,000`: the web keeps 1000 (#639), WEB-CHANGE.
- **E2:** B361 high: a saved tag whose weight changes on Tag Opening or Only Tag Entry works KrNwt and KrFine out again (`TR_TAG_OPBL.cs:10781-10789`,
  `:9187-9196`); B364: two live tags could get one number when two purchases were open at once, the second now gets the next free number. Both
  **fixed in #648**. B362: the web stays (a removed line must not keep its money); Purchase and Purchase Rtn go into the U320 line. B363: the web
  stays, WEB-CHANGE (the desktop's own delete reopens the issue line, `TR_APR_ISU.cs:6666`; only a Ctrl+D line is forgotten). Purchase Rtn stone tag
  1,500 / 0.5: build difference, PRT-038 stays. Ctrl+F5 / Ctrl+F6: left out in Lite for now (#644), asked of the owner.
- **E3:** B365 fixed (a row without a tag weighed again writes its new weight in KrFine, TagGwt, TagNwt and stock; a tag's row keeps the tag's);
  B366 as the desktop (a typed 0 takes the old gold off the bill, the purchase stays posted and linked, the reopen shows the 0; the web's own × now
  asks first); B367 fixed; B369 fixed; U388 plain words, and Party Opening asks before Ctrl+D removes a row. All in **#655** (3c0500957). B368: the
  web's refusal stays (WEB-CHANGE, written down). B370: recorded, the number only orders the rows.
- **W1:** the Mac takes B371, G340, U389, U390, U391 and U392. The HuId print that counts a returned tag 2 to 4 times is a desktop defect and is not
  copied. B366 on a Sales Order without a T book: covered by the web's own API and browser tests; no book is made on the desktop.
- **LB:** #624 and B340 (#625) PASS on both apps, nothing to change.

**Desktop print previews for the Mac (W1).** The Mac builds the web prints from these desktop Crystal previews (lab data only; the desktop shows the
lab company's own heading). First page and last page where the report runs longer:

| Report | Desktop preview | Web print of the same report |
|---|---|---|
| Sales Report (Sales Report, 16-22/12) | [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png), [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png) | [`W1-sr-print-web.png`](../evidence/round2/W1-sr-print-web.png), [`W1-sr-printfull-web.png`](../evidence/round2/W1-sr-printfull-web.png) |
| Purchase Rpt (Purc Report, 16-22/12) | [`W1-pr-print-desk.png`](../evidence/round2/W1-pr-print-desk.png), [`W1-pr-print-end-desk.png`](../evidence/round2/W1-pr-print-end-desk.png) | [`W1-pr-print-web.png`](../evidence/round2/W1-pr-print-web.png) |
| Order Report (Order Report, defaults) | [`W1-ord-print-desk.png`](../evidence/round2/W1-ord-print-desk.png), [`W1-ord-print-end-desk.png`](../evidence/round2/W1-ord-print-end-desk.png) | [`W1-ord-print-web.png`](../evidence/round2/W1-ord-print-web.png) |
| Approval Rpt (Approval Isu, Party Wise Approval Issue) | [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png), [`W1-a-isu-last-desk.png`](../evidence/round2/W1-a-isu-last-desk.png) | [`W1-apr-print-web.png`](../evidence/round2/W1-apr-print-web.png) |
| Approval Isu voucher print (AprBill) | [`W1-b-6view-desk.png`](../evidence/round2/W1-b-6view-desk.png) (018/00006, zero cells), [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png) (018/00007) | - |
| Ledger Report list (Ledr Report As On) | [`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png) (page 1), [`W1-led-last-desk.png`](../evidence/round2/W1-led-last-desk.png) (page 2), [`W1-led-last2-desk.png`](../evidence/round2/W1-led-last2-desk.png) (Grand Total) | [`W1-led-print-web.png`](../evidence/round2/W1-led-print-web.png), [`W1-led-print-p2-web.png`](../evidence/round2/W1-led-print-p2-web.png), [`W1-led-printfull-web.png`](../evidence/round2/W1-led-printfull-web.png) |
| Stock Report Item (Item Wise Stock) | [`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png) | [`W1-stk-print-web.png`](../evidence/round2/W1-stk-print-web.png), [`W1-stk-printfull-web.png`](../evidence/round2/W1-stk-printfull-web.png) |
| Tag Stock (Tag Wise Stock) | [`W1-tag-print-desk.png`](../evidence/round2/W1-tag-print-desk.png), [`W1-tag-print-end-desk.png`](../evidence/round2/W1-tag-print-end-desk.png) | [`W1-tag-print-web.png`](../evidence/round2/W1-tag-print-web.png), [`W1-tag-printfull-web.png`](../evidence/round2/W1-tag-printfull-web.png) |
| Cash Bank (CASH, 22/12) | [`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png) | [`W1-cb-print-web.png`](../evidence/round2/W1-cb-print-web.png) |
| Gst Report (Gstr 3, December) | [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png) | [`W1-gst3-print-web.png`](../evidence/round2/W1-gst3-print-web.png) |
| HuId Report (Tag Wise Huid) | [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png), [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png) | [`W1-huid-print-web.png`](../evidence/round2/W1-huid-print-web.png) |

The desktop report screens just before each print, with the filter used: Sales Report [`W1-sr-open-desk.png`](../evidence/round2/W1-sr-open-desk.png) and its credit-note question
[`W1-sr-ask-desk.png`](../evidence/round2/W1-sr-ask-desk.png), Purchase Rpt [`W1-pr-open-desk.png`](../evidence/round2/W1-pr-open-desk.png), Order Report [`W1-ord-open-desk.png`](../evidence/round2/W1-ord-open-desk.png), Approval Rpt [`W1-a-open-desk.png`](../evidence/round2/W1-a-open-desk.png), Ledger Report
[`W1-led-open-desk.png`](../evidence/round2/W1-led-open-desk.png), Stock Report [`W1-stk-open-desk.png`](../evidence/round2/W1-stk-open-desk.png) and its Item grid [`W1-stk-item-desk.png`](../evidence/round2/W1-stk-item-desk.png), Tag Stock [`W1-tag-open-desk.png`](../evidence/round2/W1-tag-open-desk.png) and its grid
[`W1-tag-stock-desk.png`](../evidence/round2/W1-tag-stock-desk.png), Cash Bank [`W1-cb-open-desk.png`](../evidence/round2/W1-cb-open-desk.png) and its grid [`W1-cb-grid-desk.png`](../evidence/round2/W1-cb-grid-desk.png), Gst Report [`W1-gst-open-desk.png`](../evidence/round2/W1-gst-open-desk.png), HuId Report
[`W1-huid-stock-desk.png`](../evidence/round2/W1-huid-stock-desk.png); the Approval Isu voucher before its Print View [`W1-b-7print-desk.png`](../evidence/round2/W1-b-7print-desk.png).

No Sales Register preview was taken: Sales Register is not in Lite (the browser suites list it under `beyond-lite.json`).

**Known open after these lanes:** B371, G340, U389-U392 (Mac, in work); B370 and the LB time notes (recorded). Closed in these lanes: B360, B361,
B364-B367, B369, U380, U381, U384-U388, B340 (PASS), #624 (PASS); written down as web changes: U382, U383, B362, B363, B368, `1,000`.

**Lab setup.** Desktop lab build July 2025; the SAP Crystal Reports runtime was installed on the lab laptop before W1, so every desktop preview of W1
worked (E1's Address and Group desktop prints were still LAB-SETUP, before the install); the `Cannot open database "NextImage"` box on tag picks
and reopens (LAB-SETUP, known), so desktop deletes of tag vouchers were answered No. Web dates are three years after the desktop's (the lab years);
lab-history rows from other lanes and older builds make report totals differ between the apps, so prints were compared to each app's own grid and on
the P-lane rows that exist on both.

Redactions in this document: one realistic customer name typed on an old lab cash bill of 17/12 (desktop 026/00017, web SL/00026, both from
another lane) is covered by a white box marked "(name hidden)" in the two pictures that showed it, [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png)
and [`W1-sr-printfull-web.png`](../evidence/round2/W1-sr-printfull-web.png); every other picture was read by OCR and shows lab names only. The lab
company's GST number is masked in the desktop Gstr 3 preview [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png). The company's phone number in the heading of the desktop Approval Isu voucher prints is masked
([`W1-b-6view-desk.png`](../evidence/round2/W1-b-6view-desk.png), [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png)); the other phone numbers shown are invented lab mobiles. Desktop pictures show the DataCare window only, cropped above the taskbar.


## Lane E1

## E1 — Round 2: menus nobody walked (Win(2), lane E1)

Build: web `main` **86016661** (`C:\Users\DELL\wt\lab-build`), desktop NextDm Jul 2025 Lite, company 01, 2023-24 (Next23).
Dates: desktop 31/12/2023, web 31/12/2026. Method: PRACTICAL-TEST.md section 2 on both apps, keyboard through the real screens,
rows read by SQL (read-only) after each change. Pictures: `C:\Users\DELL\datacare-lab\evidence\round2\`.
Lane numbers E1-nn; the lead assigns B360-B399 / U380-U419 / G340-G359.

### 1,000 check (Lead / Mac request, 27 Dec)

Typed `1,000` (with the comma) into a weight and an amount cell of a new Stock Adjust line (ORG, Sign `-`), left with Enter / Tab;
nothing saved on either app (desktop voucher cancelled, web page closed).

| Cell | Desktop (NextDm Jul 2025) | Web 86016661 |
|---|---|---|
| GrWt `1,000` | Enter: **1.000** (NetWt 1.000, Fine 1.000), cursor on to the stone grid, as `Conversion.Val` reads up to the comma ([`E1-comma-grwt-desk.png`](../evidence/round2/E1-comma-grwt-desk.png)) | Enter: stays in GrWt showing `1,000` (read as 0, the GrWt-above-0 rule); Tab: GrWt **0.000**, NetWt 0.000, Fine 0.000 ([`E1-comma-grwt-web.png`](../evidence/round2/E1-comma-grwt-web.png)) |
| Mrp `1,000` | **1.00** (total Mrp 1.000) ([`E1-comma-mrp-desk.png`](../evidence/round2/E1-comma-mrp-desk.png)) | **0.00** ([`E1-comma-mrp-web.png`](../evidence/round2/E1-comma-mrp-web.png)) |

Result: the desktop reads **1**, the web on this build reads **0** (it neither drops the comma to 1000 nor reads 1 as the desktop). B402 (#639)
is **not in this build**: 86016661 has no commit of #639 (`git log` of `wt/lab-build`, head 86016661 #628). To be re-checked on the build that
carries #639; note that "drops the comma" (1,000 -> 1000) would still differ from the desktop's 1.

### URGENT

None so far (no wrong money, stock or tax posting seen).

### Data created by E1

| App | What |
|---|---|
| Desktop | Tag Opening 000/00013 (31/12/2023, "E1 TAGS FOR ROUND 2"): ORG00047 10 g, ORG00048 5 g, ORG00049 8 g HuId E1HU01 |
| Web | Tag Opening TOP/00020 (31/12/2026, same narration): ORG100082 10 g, ORG100083 5 g, ORG100084 8 g HuId E1HU01 |
| Desktop | Stock Adjust 063/00005 "E1 STOCK ADJUST ONE": saved, re-saved, sign flipped, **deleted** (DELETE_DATA 3 rows) |
| Web | Stock Adjust SAJ/00008 "E1 STOCK ADJUST ONE": saved, sign flipped, **deleted** as F1USER (DELETE_DATA 3 rows) |
| Web (incident) | SAJ/00001 (not E1's, 02/12/2026) re-saved **unchanged** by mistake: F1 + Enter loads the first row on the web (see E1-01). Rows checked afterwards: one line ORG + 1.000, VCH_TIME / ENTRY_TIME kept (2026-12-02 05:39:08), nothing else moved |

---

### 1. Stock Adjust

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Stock Adjust | weight change shows in Stock Report and Tag Stock | measured; desktop View LAB-SETUP (0x800A5036) | R2-E1 86016661: PASS posting (BAR_CAN_DATA, BAR_CAN_DETL, MAIN_STOCK, DELETE_DATA equal after save, unchanged re-save, sign flip and delete; totals 2 / 13.500 / 13.290 on both; same refusal texts); DIFF E1-01, E1-02, E1-03, E1-04, E1-05 | R2-E1 86016661: PASS (edit = sign flip, delete on both, delete as F1USER type User on the web; web print captured; desktop TagCanBill View LAB-SETUP) | R2-E1 |

#### Walk (both apps)

Scenario, both apps: open Other > Stock Adjust; F1 on Vch No; Enter; date (31/12/2023 | 31/12/2026); Enter; row 1 TagNo blank Enter,
ItCode `ORG`, Counter blank Enter (counter help, MAIN STOCK 001), Design, Size, Sign blank Enter, Sign `X` Enter, Sign `+`, Pcs `1`,
GrWt `0` Enter, GrWt `2.5`, LsWt, NetWt, Touch `91.6`, West%, Fine, Mrp, KrCode; row 2 loose ORG Sign `-` GrWt `1`; row 3 the E1 10 g tag
(ORG00047 | ORG100082); row 4 the same tag again; then an unknown tag `E1XX`; Vch Desc `E1 STOCK ADJUST ONE`; Save.

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | Cursor in Vch No 00005 (read-only), date = PC date 26/12/2026, weekday box, grid Sr TagNo ItCode Counter Design Size Sign Pcs GrWt LsWt NetWt Touch West% Fine Mrp KrCode, stone grid below, picture box | Cursor in Vch No 00008, same grid columns in the same order; a BOOK select (one book) | SAME ([`E1-sa-open-desk.png`](../evidence/round2/E1-sa-open-desk.png), [`E1-sa-open-web.png`](../evidence/round2/E1-sa-open-web.png)) |
| F1 on Vch No | Help VchNo VchDate PartyName VchDesc User; **cursor on the last row** | same columns; **cursor on the first row** | DIFF E1-01 |
| F1 in TagNo / ItCode | nothing (no F1 handler in the grid) | opens the tag / item help | recorded web addition (U125), not a finding |
| Enter on blank ItCode | item help ItemName ItCode Group | same | SAME |
| Enter on blank Counter | counter help, MAIN STOCK 001 | same | SAME |
| Sign blank / `X` Enter | "Please Insert Item Sign + or - then Try", cursor stays in Sign | same text, cursor stays | SAME ([`E1-sa-signblank-desk.png`](../evidence/round2/E1-sa-signblank-desk.png), [`E1-sa-signblank-web.png`](../evidence/round2/E1-sa-signblank-web.png)) |
| GrWt `0` Enter | stays in GrWt, no message | same | SAME |
| GrWt Enter on a loose line | goes to the stone grid | goes on to LsWt | recorded (TCN-034 note) |
| Touch 91.6 on 2.5 g | Fine 2.290 | Fine 2.290 | SAME |
| Tag row | ORG00047 fills ORG 001 1 pc 10.000, Sign `-` | ORG100082 fills the same, Sign `-` | SAME |
| Row after the tag row | Sign `-` (copy of the row above) | Sign `+` | DIFF E1-02 |
| Total line | 2 / 13.500 / 0.000 / 13.500 / 13.290 / 0.000 | 2 / 13.500 / 0.000 / 13.500 / 13.290 / 0.00 | SAME (both add + and - lines) |
| Same tag again | "Duplicate Tag No", cursor stays in TagNo with the number | "Duplicate Tag No", cursor moves to ItCode of the row, number left in TagNo | DIFF E1-03 |
| Unknown tag `E1XX` | stocked-tag help, first rows TagNo `N` (loose stock) | stocked-tag help, tags only | DIFF E1-04 |
| Save | Print Menu (Original / Duplicate / Triplicate, View, Print, Exit), form cleared, next number | same Print Menu, "Saved voucher 00008", form cleared | SAME ([`E1-sa-saved-menu-desk.png`](../evidence/round2/E1-sa-saved-menu-desk.png), [`E1-sa-saved-menu-web.png`](../evidence/round2/E1-sa-saved-menu-web.png)) |
| Out-of-year date (31/12/2024 / 31/12/2027) Save | "You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date..." | same text, POST 400 | SAME ([`E1-sa-outyear-desk.png`](../evidence/round2/E1-sa-outyear-desk.png), [`E1-sa-outyear-web.png`](../evidence/round2/E1-sa-outyear-web.png)) |
| Ctrl+D on a row (new voucher) | "This Row Record will Removed permantley ?" Yes, then "Please Save This Voucher Then Effect...." | same two texts | SAME ([`E1-sa-ctrld-desk.png`](../evidence/round2/E1-sa-ctrld-desk.png), [`E1-sa-ctrld2-desk.png`](../evidence/round2/E1-sa-ctrld2-desk.png), [`E1-sa-ctrld-web.png`](../evidence/round2/E1-sa-ctrld-web.png)) |
| Esc right after that Ctrl+D | cursor to Employee (the desktop's total is not refreshed by Ctrl+D, so OldValTot <> NewValTot, `TR_TAG_CAN.cs:5368-5381`) | form closes | note only: both close an unchanged form; the desktop's stale total is the cause |
| Reopen | F1 + Enter loads the last voucher; loose lines show TagNo `N` | `<` / ArrowDown loads it; loose lines show TagNo blank | see E1-05 |
| Save unchanged | " N  This TagNo Has No Tag Id Please Re Enter This Tag and Try..." once per loose line, then saves; rows unchanged | saves silently ("Updated voucher"); rows unchanged | DIFF E1-05 |
| Edit: row 2 Sign `-` to `+`, Save | BAR_CAN_DETL / MAIN_STOCK row 2 ITM_SIGN `+` | same | SAME |
| Delete | "Are You Sure To Delete This Voucher now?" Yes, "Delete Success."; 0 register / stock rows; DELETE_DATA 3 rows (FINE_TYPE G, VCH_FINE_CR 2.5 / 1.0 / 10.0, VCH_DESC `ItCode/ORG TagNo/N` / `.../ORG00047`) | as F1USER: the same question, "Delete Success. Voucher 00008"; DELETE_DATA the same 3 rows (DELETE_USER F1USER) | SAME ([`E1-sa-delq-desk.png`](../evidence/round2/E1-sa-delq-desk.png), [`E1-sa-delok-desk.png`](../evidence/round2/E1-sa-delok-desk.png), [`E1-sa-del-user-deleted-web.png`](../evidence/round2/E1-sa-del-user-deleted-web.png)) |
| Print | TagCanBill View: "Error Found: Exception from HRESULT: 0x800A5036 Click Ok to Exit." (the program stays open) | Print link of an opened voucher: Stock Adjust, company, ORIGINAL, date, number, lines `N - GOLD ORNAMETNS` 1 / 2.500 and 0 / 1.000, `ORG100082 - GOLD ORNAMETNS` 1 / 10.000, Total 2 / 13.500, Vch Desc, signatures | desktop LAB-SETUP (suspected): `Report\TagCanBill.rpt` (2019) is present, the error is the COM Crystal runtime as the known 0x800A5023 / 0x800A501E; the rpt has no ITM_SIGN field, so neither print shows the sign ([`E1-sa-view-err-desk.png`](../evidence/round2/E1-sa-view-err-desk.png), [`E1-sa-print-web.png`](../evidence/round2/E1-sa-print-web.png)) |
| Follow it | MAIN_STOCK: ORG00047 count 0 after save, 1 after delete; ORG movement of book 063 -10.5 g before delete | web Tag Stock (ORG, to 31/12/2026): ORG100083 / ORG100084 listed, ORG100082 gone; Stock Report Item row GOLD ORNAMETNS shown | SAME by SQL and web screen ([`E1-sa-tagstk-web.png`](../evidence/round2/E1-sa-tagstk-web.png), [`E1-sa-stk-web.png`](../evidence/round2/E1-sa-stk-web.png)); desktop report screens in the Tag Cancel block |

Posted rows (save; `vcmp.py 063 00005 SAJ 00008`): BAR_CAN_DATA equal; BAR_CAN_DETL and MAIN_STOCK equal in item, tag, counter, sign,
pieces, weights, touch, fine, karigar figures. Differences that are not findings: VCH_TYPE `STKAD` / `STADJ` = the books' short names
(lab desktop book 063 is `STKAD`; its own unused book 163 and the installer, `MS_UPDATE.cs:23655`, use `STADJ` as the web);
MAIN_STOCK.TR_TYPE of a `+` line `P` on the desktop, `I` on the web = **lab build July 2025**: the March 2026 source writes
`CASE WHEN A.ITM_SIGN = '+' THEN 'I' ELSE 'O' END` (`Ac_Stock.cs:50`), the web follows it, stock is decided by ITM_SIGN on both;
BAR_CAN_DETL.DATA_TYPE `A` / blank and TBL_POSTING `N` / blank (column defaults of the lab schema; the source writes DATA_TYPE only for
TAG ADJ, `TR_TAG_CAN.cs:5176-5179`); LBR_TYPE of a loose line blank / `G` (LType hidden, LbrAmt 0 on both).

#### E1-01 [U] Stock Adjust (and every voucher F1 list with HelpSelect 0) — F1 + Enter opens the last voucher on the desktop, the first on the web
- Severity: medium (a trained operator presses F1, Enter to reopen the voucher just saved; on the web that opens the oldest one, and a
  following Update re-saves somebody else's voucher, as happened in this lab with SAJ/00001)
- Scenario: both apps, Stock Adjust, cursor in Vch No, F1, Enter.
- Desktop (expected): the help opens with the current cell on the **last** row (00004 with four vouchers; 00005 after E1 saved) and Enter
  loads that last voucher ([`E1-sa-f1vch-desk.png`](../evidence/round2/E1-sa-f1vch-desk.png), [`E1-sa-f1vch2-desk.png`](../evidence/round2/E1-sa-f1vch2-desk.png), [`E1-sa-reopen-desk.png`](../evidence/round2/E1-sa-reopen-desk.png)). Source: `BtnF1_Click` sets
  `HelpSelect = 0` (`TR_TAG_CAN.cs:5486`); MS_HELP then selects `Rows[RowCount - 1].Cells[0]` (`MS_HELP.cs:1239`, `:1254`, only
  `HelpSelect == 1` selects row 0, `:1243-1249`), and Enter takes that row.
- Web (actual): the list opens with the **first** row selected (00001) and Enter loads 00001 ("Loaded voucher 00001")
  ([`E1-sa-f1vch-web.png`](../evidence/round2/E1-sa-f1vch-web.png), [`E1-sa-f1vch2-web.png`](../evidence/round2/E1-sa-f1vch2-web.png), [`E1-sa-resave-web.png`](../evidence/round2/E1-sa-resave-web.png)).
- Evidence: pictures above; focus read after F1: desktop `VchNo Row 3` / `Row 4` = last row.
- Edition check: the voucher help of the form, no edition branch.
- Needed: a help called with HelpSelect 0 opens with the last row current (scrolled into view) so Enter takes the last row; HelpSelect 1
  keeps the first row. desktop-adaptations.md (lookup section, Tag Print paragraph) says that with HelpSelect 0 "Enter takes the current
  row ... still the first one" (read from the code, K04, desktop not run): this run on the real desktop shows Enter takes the last row,
  so that sentence should be corrected too.
- Fix hint: `web/apps/web/lib/msHelp.ts` / the help dialog: initial row index from the caller's HelpSelect (0 = last, 1 = first);
  the voucher lists of the TR_* forms pass 0.
- How to verify: Stock Adjust with vouchers 00001-00007 saved, F1 in Vch No, Enter: 00007 loads; Tag Cancel the same; an item help (HelpSelect 1) still starts on the first row.
- Plan check: not in the ledger (STA-002, TCN-005 cover columns only); related to the K04 sentence in desktop-adaptations.md.

#### E1-02 [B] Stock Adjust — the row after a tag row starts with `+` on the web, `-` on the desktop
- Severity: medium (stock: an operator who types a loose line after a tag line without looking at Sign adds stock that the desktop takes out)
- Scenario: both apps, Stock Adjust new voucher: row 1 loose ORG Sign `+` GrWt 2.5; row 2 loose ORG Sign `-` GrWt 1; row 3 an E1 tag
  (fills Sign `-`); look at row 4 Sign; on the web type ORG in row 4 ItCode and Enter to Sign.
- Desktop (expected): row 4 Sign `-` (copy of the row above when the row is added, `CommPassAdd`, `TR_TAG_CAN.cs:2835-2838`)
  ([`E1-sa-r3tag-desk.png`](../evidence/round2/E1-sa-r3tag-desk.png)).
- Web (actual): row 4 Sign `+` and stays `+` after ItCode is typed and the row is used; row 5 `+` too ([`E1-sa-dup-web.png`](../evidence/round2/E1-sa-dup-web.png),
  [`E1-sa-signafter-tag-web.png`](../evidence/round2/E1-sa-signafter-tag-web.png); VALS `Sign line 1=+, 2=-, 3=-, 4=+`). With row 1 `-` the web gives `-` (the spare row inherits an
  older row's sign, not the row above's).
- Edition check: Stock Adjust is Lite (MDI_FORM.cs:8523-8532); the copy is not edition-bound.
- Needed: a row put to use takes the Sign of the row directly above it at that moment (including a tag row's `-`), unless the operator
  typed a Sign in that row.
- Fix hint: `web/apps/web/lib/tagCancelVoucher.ts` `withPreviousRow` / spare-row creation: the spare row must not carry a sign of its own
  (the copy only fills an empty Sign, and the spare row is not empty).
- How to verify: the scenario above: row 4 shows `-` before and after ItCode; saved MAIN_STOCK row 4 ITM_SIGN `-`.
- Plan check: STA-013 says SAME (test "children.lines-copy-the-sign") but does not cover a tag row above; not filed elsewhere.

#### E1-03 [U] Stock Adjust / Tag Cancel — after "Duplicate Tag No" the web moves the cursor away from TagNo
- Severity: low
- Scenario: both apps, a tag already on row 3, type the same tag in row 4 TagNo, Enter, OK.
- Desktop (expected): "Duplicate Tag No"; cursor stays in TagNo of row 4 with the typed number selected for retyping ([`E1-sa-dup-desk.png`](../evidence/round2/E1-sa-dup-desk.png);
  `TR_TAG_CAN.cs:3927-3937`, the box is not left).
- Web (actual): "Duplicate Tag No" banner; cursor in ItCode of row 4, the number left in TagNo ([`E1-sa-dup-web.png`](../evidence/round2/E1-sa-dup-web.png)).
- Needed: cursor back in that TagNo with its text selected; nothing else filled.
- Fix hint: `web/apps/web/components/TagCancelForm.tsx:389-393` (focus after the duplicate refusal).
- How to verify: as above, after the message the next keys type into TagNo.
- Plan check: TCN-022 / STA-025 cover the text, not the cursor.

#### E1-04 [U] Stock Adjust / Tag Cancel — the stocked-tag help after an unknown tag
- Severity: low
- Scenario: both apps, TagNo `E1XX` Enter.
- Desktop (expected): help columns TagNo, DesignNo, ItName, ItCode, DesignNo (again), GrWt, NetWt (Mrp width 0); its first rows are loose
  stock with TagNo `N` (F1 GOLD RING 1.200, P1 GOLD CHAIN 5.000, ...), because the query only excludes `TAG_NO <> ''`
  (`TR_TAG_CAN.cs:3881`, widths `:3884-3893`) ([`E1-sa-unknowntag-desk.png`](../evidence/round2/E1-sa-unknowntag-desk.png)).
- Web (actual): columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp; tags only ([`E1-sa-unknowntag-web.png`](../evidence/round2/E1-sa-unknowntag-web.png),
  [`E1-sa-f1tag-web.png`](../evidence/round2/E1-sa-f1tag-web.png)).
- Needed: decision. The desktop's `N` rows are loose stock that a pick would turn into a "tag" line; the web's list is the useful one.
  Proposed: keep the web, write it in desktop-adaptations.md (lookup section) with the reason; Mrp shown is harmless.
- Plan check: TCN-019 says SAME without the `N` rows.

#### E1-05 [U] Stock Adjust — reopened loose lines: TagNo `N` and a warning per line on the desktop
- Severity: low (same rows saved)
- Scenario: both apps, reopen the saved voucher (desktop F1 Enter, web ArrowDown), Save / Update without a change.
- Desktop (expected): loose lines show TagNo `N`; Save shows " N  This TagNo Has No Tag Id Please Re Enter This Tag and Try..." once per
  loose line (OK each), then the Print Menu; rows unchanged. Source: `TR_TAG_CAN.cs:4998-5008` (EntryMode E, TagNo not blank and no
  VCH_SRNO: message without `return`) ([`E1-sa-reopen-desk.png`](../evidence/round2/E1-sa-reopen-desk.png), [`E1-sa-resave-desk.png`](../evidence/round2/E1-sa-resave-desk.png), [`E1-sa-resave-after-desk.png`](../evidence/round2/E1-sa-resave-after-desk.png)).
- Web (actual): TagNo blank, Update saves without a message, rows unchanged ([`E1-sa-reopen-web.png`](../evidence/round2/E1-sa-reopen-web.png)).
- Needed: decision; proposed WEB-CHANGE (the boxes say nothing an operator can act on and the save goes on), written in
  desktop-adaptations.md next to TCN-050.
- Plan check: TCN-050 covers a real tag typed again, not the `N` of a loose line.

#### Coverage notes, Stock Adjust
- Weekday box: the desktop keeps "Saturday" after the date is changed to 31/12/2023 (a Sunday) until the voucher is reopened; the web
  updates it. Desktop display quirk, no web change.
- Web Print on an opened voucher is a link straight to the bill; the Print Menu (Original / Duplicate / Triplicate) shows after Save, as on
  the desktop (TCN-078).
- Web Esc navigates back (`about:blank` in a fresh tab), i.e. the form closes as the desktop's Close.
- User login (step 12): web F1USER (type User) opened, loaded, printed and deleted the voucher; no refusal. Desktop User login not run
  (needs a restart, rule).
- Not run: lots (PURC_LOT / ITM_WITH_LOT_STK are N), employee help (web list seen: EmpName / Emp), lock date (no lock date allowed to be set).

---

### 2. Tag Cancel

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Tag Cancel | the tag cannot be sold; loose stock is right again | measured; desktop View LAB-SETUP (same TagCanBill.rpt as Stock Adjust) | R2-E1 86016661: PASS posting (BAR_CAN_DATA, BAR_CAN_DETL, MAIN_STOCK equal after save and after a weight edit; DELETE_DATA equal); DIFF E1-06, E1-07; E1-01, E1-03, E1-04 also here | R2-E1 86016661: PASS (edit GrWt 5 to 4.5 on both, delete on both, delete as F1USER on the web; web print captured) | R2-E1 |

#### Walk (both apps)

Scenario: Other > Tag Cancel; F1 on Vch No; date; row 1 the E1 5 g tag (ORG00048 | ORG100083); Vch Desc `E1 TAG CANCEL ONE`; Save; a new
voucher with the same tag; a blank voucher saved; reopen; GrWt 5 to 4.5; Save; Tag Stock; delete.

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | Vch No 00005, grid Sr TagNo ItCode Counter Design Size (narrow) Pcs GrWt LsWt NetWt Touch West% Fine LbrRate LbrAmt OthAmt Mrp KrCode | Vch No 00009, the same columns in the same order | SAME ([`E1-tc-open-desk.png`](../evidence/round2/E1-tc-open-desk.png), [`E1-tc-open-web.png`](../evidence/round2/E1-tc-open-web.png)) |
| F1 on Vch No | last row current (00004) | first row current | E1-01 ([`E1-tc-f1vch-desk.png`](../evidence/round2/E1-tc-f1vch-desk.png), [`E1-tc-f1vch-web.png`](../evidence/round2/E1-tc-f1vch-web.png)) |
| Enter on a blank TagNo | opens the stocked-tag help (loose `N` rows first); a pick of an `N` row fills a line TagNo `N` F1GLD 1.200 | goes to ItCode (a line without a tag) | DIFF E1-06 ([`E1-tc-r2-desk.png`](../evidence/round2/E1-tc-r2-desk.png), [`E1-tc-esc-help-desk.png`](../evidence/round2/E1-tc-esc-help-desk.png), [`E1-tc-blanktag-web.png`](../evidence/round2/E1-tc-blanktag-web.png)) |
| The 5 g tag | fills ORG 001 1 pc 5.000, LbrRate 0.00, cursor to the next TagNo | the same | SAME |
| Save | Print Menu, cleared, next number | Print Menu, "Saved voucher 00009" | SAME ([`E1-tc-saved-desk.png`](../evidence/round2/E1-tc-saved-desk.png), [`E1-tc-saved-web.png`](../evidence/round2/E1-tc-saved-web.png)) |
| The cancelled tag again | stocked-tag help (the tag is out) | the same help | SAME ([`E1-tc-again-desk.png`](../evidence/round2/E1-tc-again-desk.png), [`E1-tc-again-web.png`](../evidence/round2/E1-tc-again-web.png)) |
| Blank new voucher, Save | Print Menu opens, nothing written (no BAR_CAN_DATA row 00006) | Save is disabled | note: the web avoids an empty print choice; nothing saved on either ([`E1-tc-blanksave2-desk.png`](../evidence/round2/E1-tc-blanksave2-desk.png)) |
| Reopen, GrWt 5 to 4.5, Enter (stone grid on both), Save | GrWt, NetWt, Fine 4.5 in BAR_CAN_DETL and MAIN_STOCK, KR figures kept | the same | SAME ([`E1-tc-edit-desk.png`](../evidence/round2/E1-tc-edit-desk.png), [`E1-tc-edit-saved-web.png`](../evidence/round2/E1-tc-edit-saved-web.png)) |
| Tag Stock | Stock Tag (ORG, 01/04/2023-31/12/2023): ORG00047 and ORG00049 listed, ORG00048 not; Out Tag: TGCAN 00005 31/12/2023 ORG00048 4.500 | Stock Tag (ORG, to 31/12/2026): ORG100082 and ORG100084, ORG100083 not | SAME ([`E1-tagstk-stock-end-desk.png`](../evidence/round2/E1-tagstk-stock-end-desk.png), [`E1-tagstk-out-desk.png`](../evidence/round2/E1-tagstk-out-desk.png)) |
| Print | (TagCanBill View LAB-SETUP, as Stock Adjust) | Tag Cancel, ORIGINAL, 31/12/2026, 00009, `ORG100083 - GOLD ORNAMETNS` 1 / 4.500 / 4.500, Total, Vch Desc, signatures | web captured ([`E1-tc-print-web.png`](../evidence/round2/E1-tc-print-web.png)) |
| Delete | question, "Delete Success.", rows gone, DELETE_DATA 1 row | as F1USER the same question; rows gone, DELETE_DATA 1 row equal | SAME ([`E1-tc-delok-desk.png`](../evidence/round2/E1-tc-delok-desk.png), [`E1-tc-del-user-deleted-web.png`](../evidence/round2/E1-tc-del-user-deleted-web.png)) |

Rows (`jcmp.py`): after save and after the edit every column equal except the tag number and the lab-schema defaults DATA_TYPE `A` /
blank and TBL_POSTING `N` / blank (see Stock Adjust).

#### E1-06 [U] Tag Cancel — Enter on a blank TagNo: desktop opens the tag help, web opens a line without a tag
- Severity: low (a Tag Cancel voucher is about tags; on the web a blank Enter lets the operator type a loose item line that the desktop
  does not offer from the keyboard)
- Scenario: both apps, Tag Cancel new voucher, date, Enter in TagNo of row 1 with nothing typed.
- Desktop (expected): the stocked-tag help opens (TagNo, DesignNo, ItName, ItCode, DesignNo, GrWt, NetWt); Esc leaves the cursor in TagNo.
  Source `TR_TAG_CAN.cs:3866`: the lookup runs when `FormMainBook <> "STOCK ADJUST"` and the text is blank, finds nothing and opens the
  help (`:3873-3926`); only Stock Adjust passes a blank TagNo on to ItCode (STA-010) ([`E1-tc-r2-desk.png`](../evidence/round2/E1-tc-r2-desk.png)).
- Web (actual): the cursor goes to ItCode of row 1 ([`E1-tc-blanktag-web.png`](../evidence/round2/E1-tc-blanktag-web.png); walk log `Enter -> ItCode line 1`).
- Needed: on the Tag Cancel book a blank TagNo Enter opens the stocked-tag help, as an unknown tag does; Stock Adjust keeps going to ItCode.
- Fix hint: `web/apps/web/components/TagCancelForm.tsx:758-772` (blank TagNo Enter) by mode.
- How to verify: Tag Cancel, Enter on blank TagNo: the help opens; Stock Adjust: ItCode.
- Plan check: STA-010 is Stock Adjust only; TCN-025 covers the ItCode help, not how the cursor gets there.

#### E1-07 [U] Tag Cancel / Stock Adjust — the tag picture panel has Select, Camera and Delete buttons on the web
- Severity: low
- Scenario: web, Tag Cancel, open a saved voucher with a tag line (or pick a tag): the picture panel shows `Select`, `Camera`, `Delete`,
  `Reload image`; the button bar has a second `Delete` (the voucher's) ([`E1-tc-del-user-web.png`](../evidence/round2/E1-tc-del-user-web.png); buttons listed by the walk:
  `Select,Camera,Delete,Reload image,Print,Update,Cancel,Delete,Exit`).
- Desktop (expected): Tag Cancel shows only the picture (double click enlarges, `TR_TAG_CAN.cs:5505-5655`, `:5787-5803`); there is no
  button to replace or delete a tag's photo on this form ([`E1-tc-open-desk.png`](../evidence/round2/E1-tc-open-desk.png)); photos are taken on Tag Opening / Purchase.
- Needed: the picture panel of Tag Cancel and Stock Adjust shows the picture only (and the enlarge), no Select / Camera / Delete; two
  buttons named Delete on one screen also make a screen reader / `getByRole` ambiguous.
- Fix hint: `web/apps/web/components/TagCancelForm.tsx:1335-1348` (the shared image panel in read-only mode).
- How to verify: Tag Cancel with a tag line: only the picture; one Delete button.
- Plan check: TCN-043 says SAME for the photo; the extra buttons are not mentioned.

#### Coverage notes, Tag Cancel
- A line without a tag (loose) was not saved on either app (the desktop offers none from the keyboard; see E1-06).
- Stones of a tag: the E1 tags have none; not exercised (TCN-038, TCN-061 by the API tests).
- Desktop TagCanBill View not retried here (the same report and runtime as Stock Adjust, 0x800A5036).

---

### 3. HuId Report

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Report | HuId Report | HUID of pieces sold and in stock | measured; desktop print View works | R2-E1 86016661: PASS (In Tag 31/12: the three E1 tags, columns and totals 3 / 3 / 23 / 23 equal; Stock Tag With HuId: the E1HU01 tag only, 1 / 1 / 8 / 8; search, Tag No help, Cancel equal) | R2-E1 86016661: PASS (print "Tag Wise Huid Report As on Date", product / group heading, line, three totals on both; web as F1USER runs the report; Excel downloads `huid-in.xlsx`) | R2-E1 |

#### Walk (both apps)

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | cursor in From (today), To, HuId Search, Item Type Gold, HuId Type All, Product, Group, TagNo, AcCode, buttons In Tag, Out Tag, Stock Tag | the same boxes and defaults; the buttons stand Stock Tag, In Tag, Out Tag | SAME ([`E1-hu-open-desk.png`](../evidence/round2/E1-hu-open-desk.png), [`E1-hu-open-web.png`](../evidence/round2/E1-hu-open-web.png)); button order is layout only |
| Enter / Tab | From Enter To Enter HuId Search (Enter stays there); Tab: Item Type, Product, Group, TagNo, grid | From, To, Search (Enter stays); Tab: Item Type, Product, Group, Tag No, buttons, HuId Type, Ac Code | SAME order of the boxes (RHU-011) |
| In Tag 31/12 to 31/12 | OPSTK 00013, ORG00047 10 / ORG00048 5 / ORG00049 8 E1HU01; columns Vch Typ, Vch No, Vch Date, Tag No, It Code, Counter, Qty, Pcs, Grwt, Net Wt, Hu Id, Hu Wt, Hu Id2..4 with weights, Kr Name, It Remark, Tag Id; total 3 3 23 23 | TAGOP 00020, ORG100082 / 83 / 84 the same figures and E1HU01, the same columns, total 3 3 23.000 23.000 | SAME ([`E1-hu-in-desk.png`](../evidence/round2/E1-hu-in-desk.png), [`E1-hu-in-web.png`](../evidence/round2/E1-hu-in-web.png)); Vch Typ = the books' short names |
| HuId Type With HuId, Stock Tag | header Stk Date; the E1HU01 tag only, 1 1 8 8 | the same | SAME ([`E1-hu-stock-with-desk.png`](../evidence/round2/E1-hu-stock-with-desk.png), [`E1-hu-stock-with-web.png`](../evidence/round2/E1-hu-stock-with-web.png)) |
| Search | contains-match on HuId, then HuId2..4, as typed (`tSerchAll_TextChanged`, `RP_HUID.cs:1655-1693`); the filtered grid is bound raw: Co Code, Book, Book Name columns appear and the total row empties | E1HU01 finds the tag; the grid keeps its columns and total | note: the desktop's raw grid after a search is a display artefact of `DGV_CLEAR` + DataView; no web change proposed ([`E1-hu-search8-desk.png`](../evidence/round2/E1-hu-search8-desk.png)) |
| Unknown Tag No `E1XX` Enter | help TagNo, ItName, ItCode (loose `N` rows among them, by tag number) | the same columns, the same order (`FNG100001`, `N`..., `ORG...`) | SAME ([`E1-hu-taghelp-desk.png`](../evidence/round2/E1-hu-taghelp-desk.png), [`E1-hu-taghelp-web.png`](../evidence/round2/E1-hu-taghelp-web.png)) |
| Cancel | dates back to today, Tag No and grid empty, the search text stays | the same (search text stays) | SAME ([`E1-hu-cancel-desk.png`](../evidence/round2/E1-hu-cancel-desk.png)) |
| Print | Crystal View: DATACARE SOFTECH, address, "Tag Wise Huid Report As on Date 31/12/2023", ORNAMENTS / GOLD ORNAMENTS, ORG00049 1 8.000 8.000 E1HU01, group total, TOTAL, TOTAL | PDF: "Tag Wise Huid Report As on Date 31/12/2026", ORNAMENTS / GOLD ORNAMENTS, ORG100084 1 8.000 8.000 E1HU01, ORNAMENTS TOTAL, TOTAL | SAME content ([`E1-hu-print-desk.png`](../evidence/round2/E1-hu-print-desk.png), [`E1-hu-print-web.png`](../evidence/round2/E1-hu-print-web.png), `E1-hu-print-web.pdf`); zero HuWt prints `-` on the desktop and `0.000` on the web (recorded layout "HuId Report print") |
| Excel | not pressed (writes a file on the PC) | `huid-in.xlsx` downloaded (`E1-hu-excel-web.xlsx`) | web only |
| Out Tag | no E1 out movement left (the E1 Stock Adjust / Tag Cancel were deleted) | the same | not compared with E1 data |

Data note: desktop ORG00049 also carries HM_ID2 `8` (desktop Hu Id2 column shows 8). It is an E1 typing slip on Tag Opening: an `8` went
into the HuId2 box, and clearing that box with Ctrl+A / Delete without Enter did not reach the row, so it was saved. The web tag has
HM_ID2 blank. The HuId Type filter reads only the first number (RHU-004), so the lists above are not affected.

#### E1-08 [U] Tag Opening (seen while making the HuId tags) — Enter after the hallmark weight
- Severity: low (a second HUID on one tag)
- Scenario: both apps, Tag Opening, item ORG, in HuId type `E1HU01`, Enter, Enter.
- Desktop (expected): HuId Enter goes to the HuWt box under the grid; HuWt Enter (its text `0.000` is not blank) formats it and tabs to
  **HuId2**; HuId2 Enter with nothing typed goes back to the grid (`MSG.Col = 13`); with a number typed it goes on to HuWt2
  (`TR_TAG_OPBL.cs:12358-12379`, `:12479-12494`) ([`E1-top-ready-desk.png`](../evidence/round2/E1-top-ready-desk.png), walk log `nHmWt` then `tHmId2`).
- Web (actual): HuId Enter goes to HuWt, HuWt Enter goes back to Pcs; HuId2 is reached only with the mouse (walk log
  `Enter -> Tag HuWt`, `Enter -> Tag opening pcs row 1`).
- Needed: HuWt Enter goes to HuId2 when HuWt is not blank; HuId2 / HuId3 Enter blank returns to the grid as the desktop's `MSG.Col = 13`,
  with a number goes to its weight.
- Fix hint: the Tag Opening HuId panel key handling (`web/apps/web/app/(app)/txn/tag-opening/`).
- Plan check: for lane E2 (Tag Opening); not in the Tag Opening ledger rows I read (TOP HuId rows cover the boxes, not the Enter path).

---

### 4. Product

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | Product | the item list and tag numbers that depend on it | measured | R2-E1 86016661: PASS (Enter order, five refusal texts at the same moment, save, list, reopen by double click, PRODUCT_MAST row equal) | R2-E1 86016661: PASS (name edited; delete of a default / used product refused with the same text; delete of an unused product "Delete Success."; Print does nothing on both; Esc closes; AutoItem item E1GO made from it numbers tags E1G...) | R2-E1 |

#### Walk (both apps)

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | list Code / Name by code with SEARCH RECORD, Code and Name boxes, cursor in Code | the same | SAME ([`E1-pr-open-desk.png`](../evidence/round2/E1-pr-open-desk.png), [`E1-pr-open-web.png`](../evidence/round2/E1-pr-open-web.png)) |
| Enter on a blank Code | stays in Code, no message | the same | SAME |
| Code `E`, Enter, Name blank Enter | "Please Insert Product Name ..." | the same text | SAME ([`E1-pr-blankname-desk.png`](../evidence/round2/E1-pr-blankname-desk.png), [`E1-pr-blankname-web.png`](../evidence/round2/E1-pr-blankname-web.png)) |
| Name `ORNAMENTS` | "This Product Name already Exist in  'OR'  Product Code...Please Change Pr Name..." | the same text (one space less around 'OR', HTML collapses spaces) | SAME ([`E1-pr-dupname-desk.png`](../evidence/round2/E1-pr-dupname-desk.png), [`E1-pr-dupname-web.png`](../evidence/round2/E1-pr-dupname-web.png)) |
| Name `E1 PRODUCT ONE`, Enter, Save with the 1-letter code | "Please Insert Product Code 2 Digit..." | the same | SAME ([`E1-pr-2digit-desk.png`](../evidence/round2/E1-pr-2digit-desk.png), [`E1-pr-2digit-web.png`](../evidence/round2/E1-pr-2digit-web.png)) |
| Code `OR` Enter | "This Product Code already Exist in  'ORNAMENTS'  Product Name...Please Change Pr Code..." | the same | SAME ([`E1-pr-codeor-desk.png`](../evidence/round2/E1-pr-codeor-desk.png), [`E1-pr-codeor-web.png`](../evidence/round2/E1-pr-codeor-web.png)) |
| `e1` / `e1 product one` | capitals E1 / E1 PRODUCT ONE; Enter, Enter: "Data Are Saved.", empty form, E1 in the list | the same | SAME ([`E1-pr-saved-desk.png`](../evidence/round2/E1-pr-saved-desk.png), [`E1-pr-saved-web.png`](../evidence/round2/E1-pr-saved-web.png)) |
| Reopen (double click on E1), Name `E1 PRODUCT EDITED`, save | "Data Are Saved."; row E1 / E1 PRODUCT EDITED | the same | SAME ([`E1-pr-reopen-desk.png`](../evidence/round2/E1-pr-reopen-desk.png), [`E1-pr-reopen-web.png`](../evidence/round2/E1-pr-reopen-web.png)) |
| Delete OG | "Are You Sure To Delete This Record now?" Yes: "You Cant Delete Record This Product Use in Itme Master...." | the same question and text | SAME ([`E1-pr-delrefused-desk.png`](../evidence/round2/E1-pr-delrefused-desk.png), [`E1-pr-delrefused-web.png`](../evidence/round2/E1-pr-delrefused-web.png)) |
| New E9 `E1 PRODUCT DEL`, delete | "Delete Success.", gone from the list | the same | SAME ([`E1-pr-delok-desk.png`](../evidence/round2/E1-pr-delok-desk.png), [`E1-pr-delok-web.png`](../evidence/round2/E1-pr-delok-web.png)) |
| Delete E1 after AutoItem made E1GO | "You Cant Delete Record This Product Use in Itme Master...." | the same | SAME ([`E1-pr-del-used-desk.png`](../evidence/round2/E1-pr-del-used-desk.png), [`E1-pr-del-used-web.png`](../evidence/round2/E1-pr-del-used-web.png)) |
| Print | nothing | nothing | SAME (MPR-013) |
| Esc | closes the form | closes the form (dashboard) | SAME |

PRODUCT_MAST: E1 / E1 PRODUCT EDITED / DATA_TRFR N on both. MAIN_USER: desktop blank on the first save after the form opened and `ABC`
after the edit (`MainUser` is set only in `CLEAR_DATA`, `MS_PRODUCT.cs:2230`, which the form does not run before the first save; the
INSERT writes it, `:2657`), web `admin` both times. Desktop quirk; the web writing the user is MPR-007; no web change.

User login (step 12): not repeated for Product on the web (MPR-004 covers the edit right by the API tests); a Lite User has every master.

---

### 5. AutoItem

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | AutoItem | items it creates can be bought, tagged and sold | measured | R2-E1 86016661: PASS (group help, grid, Y/N refusal, MinStk, save; ITEM_MAST E1GO row equal column by column) | R2-E1 86016661: PASS (the new item is taken on Tag Opening on both: tag number E1G00001 / E1G100001, location 00 / 01; not saved) | R2-E1 |

#### Walk (both apps)

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | cursor in Group Code; grid Sr., Pr Code, Pr Name, MinStk, Y/N | the same | SAME ([`E1-ai-open-desk.png`](../evidence/round2/E1-ai-open-desk.png), [`E1-ai-open-web.png`](../evidence/round2/E1-ai-open-web.png)) |
| Enter on blank Group Code | help GrName, GrCode, Type, TradType, HsnCode, by name | the same columns and order | SAME ([`E1-ai-grhelp-desk.png`](../evidence/round2/E1-ai-grhelp-desk.png), [`E1-ai-grhelp-web.png`](../evidence/round2/E1-ai-grhelp-web.png)) |
| Type `GOLD ORN` in the help, Enter | GO / GOLD ORNAMENTS / G / GO, Hsn blank; grid E1 N, F5 N, OD N, OR Y, Q4 N, Z7 N; cursor in Y/N of row 1 | the same rows and Y/N, cursor in Y/N row 1 | SAME ([`E1-ai-grid-desk.png`](../evidence/round2/E1-ai-grid-desk.png), [`E1-ai-grid-web.png`](../evidence/round2/E1-ai-grid-web.png)) |
| Y/N `X` Enter | "Please Enter Y or N and Try Again...", cursor stays | the same | SAME ([`E1-ai-yn-desk.png`](../evidence/round2/E1-ai-yn-desk.png), [`E1-ai-yn-web.png`](../evidence/round2/E1-ai-yn-web.png)) |
| Left arrow from Y/N (with the X still selected) | goes to MinStk | the caret moves inside the box (left / right leave a box only from its end, recorded TCN-033 note) | recorded |
| MinStk 2, Y/N Y, Enter, Save | "Data Are Saved."; ITEM_MAST E1GO "E1 PRODUCT EDITED GO", G, G, PR E1, GR GO, TRAD GO, GMS, rate G, HSN one space, MIN_STK 2, STK_DISPLAY Y, SAFE MAIN, OTH_RATE_TYPE W, BULK_SALE Y | "Data Are Saved."; the same row (HSN blank) | SAME ([`E1-ai-saved-desk.png`](../evidence/round2/E1-ai-saved-desk.png), [`E1-ai-saved-web.png`](../evidence/round2/E1-ai-saved-web.png)); name = product name + group **code** on both |
| Esc | closes | closes | SAME |
| Follow it | Tag Opening item E1GO: tag E1G00001 proposed | E1G100001 proposed | SAME rule, numbers differ by location (00 / 01) |

Not run: Print / Delete (MAI-018 / MAI-019: right only, nothing happens); a typed group code (MAI-003, Hsn stays blank on both).

---

### 6. Data Import

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Data Import | an imported party and item can be used at once | screen only (rule: no import on the lab desktop) | R2-E1 86016661: PASS screen (menu hidden until Ctrl+O on both; Esc closes on both); import not run on the desktop by rule, on the web not repeated (M1 / B2 proved it, DIM-011) | - (no print; rights DIM-002 by tests) | - |

| Step | Desktop | Web | Result |
|---|---|---|---|
| Menu | Other shows no Data Import; Ctrl+O adds it under Order Cancel (`MDI_FORM.cs:12432-12436`, a display toggle, no setting) | the side menu shows Data Import only after Ctrl+O | SAME ([`E1-di-menu-desk.png`](../evidence/round2/E1-di-menu-desk.png), [`E1-di-menu-web.png`](../evidence/round2/E1-di-menu-web.png)) |
| Open | heading "Data Import"; 27 buttons of every old product (Rtl ..., Wh Soft, Wh Apr, Wh Sql, Chudi Sql, **Lite Soft**, Retail ..., Plus ...); the cursor on **Wh Soft** (an Enter here would start the Wh Soft import) | heading "Old Software Import", sub-heading "Data Import", one button Lite Soft with the text "Imports the old Lite software's accounts, items, party openings, tags and item openings into this company. It is meant for a new company: a company that already has vouchers, openings or tags is refused."; cursor on Lite Soft | recorded (DIM-003, DIM-005 D-IMP-1) ([`E1-di-open-desk.png`](../evidence/round2/E1-di-open-desk.png), [`E1-di-open-web.png`](../evidence/round2/E1-di-open-web.png)) |
| Esc | closes (`UT_IMPORT.cs:3422-3430`) | closes (dashboard) | SAME |
| Helps / refusals | none reachable without pressing an import button (each button starts its import; Lite Soft ends by closing the program, LAB.md) | - | not run by rule |

---

### 7. Address

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | Address | the address book entry and its labels | measured; desktop print LAB-SETUP | R2-E1 86016661: PASS (Enter order through 21 boxes, refusal texts for blank name, used name, used mobile, save, list, F1 help, reopen, edit, delete); DIFF E1-09 (State spelling) | R2-E1 86016661: PASS (edit mobile; delete "Delete Success." on both, as F1USER on the web; web print panel lists the address; desktop Print: .NET Crystal type-initializer exception, LAB-SETUP as MAD-026) | A2 R2-E1 |

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | next code 00005, cursor in Ac Name; tabs Company Detail / Other Detail / Family Detl under the boxes | next code 010007 (MAD-002), cursor in Ac Name; the tabs above the boxes | SAME (layout) ([`E1-ad-open-desk.png`](../evidence/round2/E1-ad-open-desk.png), [`E1-ad-open-web.png`](../evidence/round2/E1-ad-open-web.png)) |
| Enter on blank Ac Name | "Please Insert Party Name ..." | the same | SAME ([`E1-ad-blankname-desk.png`](../evidence/round2/E1-ad-blankname-desk.png), [`E1-ad-blankname-web.png`](../evidence/round2/E1-ad-blankname-web.png)) |
| `C5 ADDR ONE` | "This Ac Name already Exist in  '00001'  Ac Code... Please Change Account Name..." | the same text with 010001 | SAME ([`E1-ad-dupname-desk.png`](../evidence/round2/E1-ad-dupname-desk.png), [`E1-ad-dupname-web.png`](../evidence/round2/E1-ad-dupname-web.png)) |
| Mobile `9811100001` | "This Mobile No = C5 ADDR ONE  With this Account ....." | the same | SAME ([`E1-ad-dupmob-desk.png`](../evidence/round2/E1-ad-dupmob-desk.png), [`E1-ad-dupmob-web.png`](../evidence/round2/E1-ad-dupmob-web.png)) |
| Enter order | Name, Group, Mobile, Phone, Con Person, Address1-3, City, Pin, Area, Country, State, District, Email, Birth, Anv, L Birth, Save | the same | SAME |
| Typed values | capitals; Email `E1.Test@Example.COM` -> `e1.test@example.com`; Birth `31/02/1990` -> not saved (NULL) | the same | SAME |
| State typed `GUJARAT` | saved `Gujarat` (the list entry) | saved `GUJARAT` | DIFF E1-09 |
| Save | "Data Are Saved.", empty form, next code; **Anv Date 15/08/1995 stays on the empty form** (and after Cancel) | "Data Are Saved."; every box empty, Anv Date too | desktop quirk (its CLEAR_DATA empties only TextBoxes); the web must not copy it ([`E1-ad-cancel-desk.png`](../evidence/round2/E1-ad-cancel-desk.png)) |
| F1 | help AcName, AcCode, Group, Address, Phone, Mobile, by name | the same columns | SAME ([`E1-ad-f1-desk.png`](../evidence/round2/E1-ad-f1-desk.png), [`E1-ad-f1-web.png`](../evidence/round2/E1-ad-f1-web.png)) |
| Reopen (double click), Mobile 9999900002, Save | saved | saved | SAME |
| Print | "Unhandled exception ... The type initializer for 'CrystalDecisions.CrystalReports.Engine.ReportDocument' threw an exception." (Continue pressed) | print panel "Address Master": Code, Name, Address, City, Pin Code, Mobile No, Phone No; 010007 E1 ADDRESS ONE, E1 LINE ONE, E1 LINE TWO, E1 CITY, 380001, 9999900002, 22220001 | desktop LAB-SETUP (known MAD-026) ([`E1-ad-print-desk.png`](../evidence/round2/E1-ad-print-desk.png), [`E1-ad-print-web.png`](../evidence/round2/E1-ad-print-web.png)) |
| Delete | "Are You Sure To Delete This Account now?", "Delete Success." | the same (as F1USER) | SAME ([`E1-ad-delok-desk.png`](../evidence/round2/E1-ad-delok-desk.png), [`E1-ad-del-user-deleted-web.png`](../evidence/round2/E1-ad-del-user-deleted-web.png)) |

ADD_MAST rows equal except AC_STATE (E1-09), AN_DATE `1995-08-15` (date column) / `15/08/1995` (text column, schema), MAIN_USER ABC / admin.
Web note (recorded, not a finding): after a refusal banner the first key only removes the banner (desktop-adaptations.md, MasterBanner), so a
Ctrl+A right after the used-mobile banner does not select the box and the retyped number is appended; I corrected it by the edit.
Coverage note: the desktop's Delete also removes OP_DATA / AC_DATA book-000 rows of the **account** with the same code (`MS_ADD_MAST.cs:4536-4537`);
desktop address codes 00001-00005 equal account codes (00005 = SALES OLD GOLD A/C, no opening this year, so nothing was lost). On the web
address codes are 01xxxx and party codes 10xxxx, so the copied rule (MAD-021) cannot meet another account.

#### E1-09 [U] Address — State typed in capitals: the desktop keeps the state list's spelling
- Severity: low (address book text; the party master's state is what decides GST)
- Scenario: both apps, new address, State box: type `GUJARAT`, Enter, save.
- Desktop (expected): ADD_MAST.AC_STATE `Gujarat`: the State combo is filled from the used states and STATE_MAST (`MS_ADD_MAST.cs:3977-3986`)
  and the typed text is completed to the list entry, whose text is saved (`:4457`, `cboState.Text`).
- Web (actual): AC_STATE `GUJARAT` (typed, upper-cased).
- Needed: when the typed text matches a state of the list (case-insensitive), save the list's spelling, as the other combo boxes of the form.
- Fix hint: `web/apps/web/app/(app)/masters/addresses/page.tsx` State box (MAD-007).
- How to verify: type `GUJARAT`, save: AC_STATE `Gujarat`; a state not in the list stays as typed, upper-cased.
- Plan check: MAD-007 covers the list, not the saved spelling.

---

### 8. Group

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | Group | grouping in Stock Report and Item | measured; desktop print LAB-SETUP | R2-E1 86016661: PASS (Enter order, trade / sales / purchase helps, four refusal texts, save, GROUP_MAST row equal but the account codes of each company) | R2-E1 86016661: PASS (Hsn edited 7113 -> 7114 and the group's item E1E1G follows on both; delete of a used group refused before the question; unused group deleted, as F1USER on the web; web print panel; desktop Print LAB-SETUP as MGR-027) | A2 R2-E1 |

| Step | Desktop | Web | Result |
|---|---|---|---|
| Open | Gr Code cursor, Item Type Gold, list by code | the same | SAME ([`E1-gr-open-desk.png`](../evidence/round2/E1-gr-open-desk.png), [`E1-gr-open-web.png`](../evidence/round2/E1-gr-open-web.png)) |
| `GO` Enter | "This Group Code already Exist in  'GOLD ORNAMENTS'  Group Name... Please Change Group Code..." | the same | SAME ([`E1-gr-dupcode-desk.png`](../evidence/round2/E1-gr-dupcode-desk.png), [`E1-gr-dupcode-web.png`](../evidence/round2/E1-gr-dupcode-web.png)) |
| Blank name Enter | "Please Insert Group Name ..." | the same | SAME |
| `GOLD ORNAMENTS` | "This Group Name already Exist in  'GO'  Group Code... Please Change Group Name..." | the same | SAME |
| Trade type blank Enter | help TradName (GOLD ...), pick GO | help TradName / Code (Gold GO ...), pick GO | SAME (names as stored in each company) |
| Touches 91.6 / 92, Sales Ac and Purchase Ac blank Enter | help of group 25 / group 30 accounts; after a pick the cursor stays in the code box, the next Enter moves on | the same helps (web company's accounts); the pick moves on | SAME |
| Hsn 7113, Rate Tax 3, Enter, Enter | "Data Are Saved." | the same | SAME ([`E1-gr-saved-desk.png`](../evidence/round2/E1-gr-saved-desk.png), [`E1-gr-saved-web.png`](../evidence/round2/E1-gr-saved-web.png)) |
| Save without accounts | "Please Select Sales and Purchase Account And Try" | the same | SAME ([`E1-gr-noacc-desk.png`](../evidence/round2/E1-gr-noacc-desk.png), [`E1-gr-noacc-web.png`](../evidence/round2/E1-gr-noacc-web.png)) |
| AutoItem for E1G (help) | item E1E1G "E1 PRODUCT EDITED E1G", Hsn 7113 | the same | SAME |
| Edit Hsn to 7114 | GROUP_MAST and ITEM_MAST E1E1G 7114 | the same | SAME (MGR-020) |
| Delete E1G | "You Cant Delete Record This Group Code Use in Item Master...." before any question | the same, no question | SAME ([`E1-gr-delused-desk.png`](../evidence/round2/E1-gr-delused-desk.png), [`E1-gr-delused-web.png`](../evidence/round2/E1-gr-delused-web.png)) |
| Delete E9G (unused) | "Are You Sure To Delete This Group now?", "Delete Success." | the same (F1USER) | SAME ([`E1-gr-delok-desk.png`](../evidence/round2/E1-gr-delok-desk.png), [`E1-gr-del-user-deleted-web.png`](../evidence/round2/E1-gr-del-user-deleted-web.png)) |
| Print | the same Crystal type-initializer exception (Continue) | print panel Item Group Master with E1G E1 GROUP ONE Gold GO 91.60 92.00 ... 7114 3.00 | desktop LAB-SETUP (MGR-027); Type `Gold` vs `G` = U336 ([`E1-gr-print-desk.png`](../evidence/round2/E1-gr-print-desk.png), [`E1-gr-print-web.png`](../evidence/round2/E1-gr-print-web.png)) |

GROUP_MAST E1G: G, GO, 91.6, 92, 0, 0, Hsn 7114, tax 3, RATE_DISPLAY N on both; SALE_AC / PURC_AC 00003 / 00008 (desktop) and SALES / PURCHASE
(web company's account codes); GR_TOUCH stored 91.599999... on the desktop (float column).

---

### Data left at the end (E1)

| App | Left in place |
|---|---|
| Desktop | Tag Opening 000/00013 (ORG00047, ORG00048, ORG00049 HM_ID E1HU01 + HM_ID2 `8` slip); product E1 "E1 PRODUCT EDITED"; items E1GO, E1E1G; group E1G |
| Web | Tag Opening TOP/00020 (ORG100082, ORG100083, ORG100084 HM_ID E1HU01); product E1; items E1GO, E1E1G; group E1G |
| Both | Stock Adjust and Tag Cancel vouchers, address E1 ADDRESS ONE, product E9 and group E9G were deleted after the walk; nothing saved by the 1,000 check |

### Coverage
- Every menu: open, Enter order, every F1 / help the menu has, usual entry, refusals with texts, save, reopen, edit, delete, print, follow-up,
  web User login (F1USER) for the vouchers and masters with a delete; desktop User login not run (needs a restart, rule).
- Desktop prints: TagCanBill View 0x800A5036; Address / Group master prints .NET Crystal type initializer (LAB-SETUP, known); HuId Report
  print works.
- Not run: Data Import on the desktop (rule), Excel on the desktop (writes a file), lots in Stock Adjust (settings N), stones on Tag Cancel.


## Lane E2

## E2 — Round 2: changing a stock voucher (Win(2), lane E2)

Build: web `main` **4faae8b2** (`C:\Users\DELL\wt\lab-build`, head `4faae8b29 ... (U337-U340) (#637)`; #638/#639 not in), desktop NextDm
Jul 2025 Lite, company 01, 2023-24 (Next23). Dates: desktop 01/01/2024 -> 02/01/2024, web 01/01/2027 -> 02/01/2027 (Daily Rate saved
for 01-05/01 on both: 63,000/76,000 .. 65,000/78,000, `Data Are Saved.` each). Method: PRACTICAL-TEST.md section 2, keyboard through
both screens; after **each** save every posted row of both apps read by SQL (read-only) and compared column by column
(`lanes\E2\sc.py`: PR_DATA/PR_DETL, BAR_DATA/BAR_DETL/BAR_IDTL, MAIN_STOCK, AC_DATA, ROJ_MEL_DATA, TAX_DATA, BILL_OS_DATA; codes mapped
desktop -> web, keys/dates/users/LEDR_KEY/VCH_TYPE skipped; snapshots `lanes\E2\snaps\<menu>-s<n>-d.json` / `-w.json`).
Pictures: `C:\Users\DELL\datacare-lab\evidence\round2\E2-*-desk.png` / `-web.png`. Lane numbers E2-nn; the lead assigns B360-B399 /
U380-U419 / G340-G359.

### Ctrl+F5 / Ctrl+F6 look (Mac request, 27 Dec ~13:51, desktop main window, nothing saved)

| Key | Desktop (NextDm Jul 2025 Lite) | Picture |
|---|---|---|
| Ctrl+F5 | **opens** a tab `Bill Wise Rec 1`, form "Bill Wise Received" (Vch No 00001, Party Code, RecAc / Rac Ac Name / It Desc / Chq No / Amount / Kasar grid, RecCode item grid, BillNo / Book / BillAmt / RecAdj / RecAmt / KasarAmt / DiffAmt grid, buttons BPrint, Print, Save, Cancel, Delete, Exit); no message, not refused | [`E2-ctrlf5-desk.png`](../evidence/round2/E2-ctrlf5-desk.png) |
| Ctrl+F6 | **opens** a tab `Rate Cut 1`, form "Rate Cut and Fine issue / Receipt" (Vch No 00001, Item Type Gold, West%, Apr No, Ref No, Ac Code, tag grid, stone grid, receive grid, Tot Fine Cr/Dr, Ac Amt/Fine, Conv % 99.50, Payment/Received block, Wapp / HuId Prn); no message, not refused | [`E2-ctrlf6-desk.png`](../evidence/round2/E2-ctrlf6-desk.png) |

Both closed with their own Exit; nothing typed or saved; desktop back on the main window.

### URGENT

- **E2-02 (web, stock/karigar weight):** Tag Opening edit: a tag's Gross changed on a saved voucher (5 -> 6 g) keeps the old
  karigar net weight on the web: BAR_DETL.KR_NET_WT 5.000 / MAIN_STOCK.KR_NWT 5 (desktop 6 / 6). Purchase Rtn of that tag takes its
  NetWt from KR_NET_WT (`TR_KR_ISU.cs:3421-3423`), so the tag would go back to the supplier 1 g light. Seen on 4faae8b2 and again on
  e00107aa (web TOP/00021 ORG100088, desktop 000/00014 ORG00053).

Build note: steps up to and including Tag Opening step 6 ran on web **4faae8b2**; from the Tag Opening web delete (step 7) on, the web
is **e00107aa** (#639 + #641, swapped 27 Dec ~13:00).

Earlier note (kept): none on the web for Purchase / Purchase Rtn. One **desktop-side** money item (the web is right, see E2-01): desktop Purchase, a line removed with Ctrl+D
and the voucher saved at once keeps the removed line's money in the header, the party and the purchase account (041/00016:
supplier Cr 1,99,714 while its lines are 1,34,812 + GST 6,740.60 = 1,41,553; day book unbalanced). Web PR 041/00031 posts 1,41,553.
Not to be copied by the web.

### Data created by E2

| App | What |
|---|---|
| Both | Daily Rate 01/01 .. 05/01 (2024 desktop, 2027 web), gold 63,000 .. 65,000, silver 76,000 .. 78,000 |
| Desktop | Party 000225 `E2 SUPPLIER ONE`, 000226 `E2 SUPPLIER TWO` (group 05, mobiles 9000000921 / 922) |
| Web | Party 100242 `E2 SUPPLIER ONE`, 100243 `E2 SUPPLIER TWO` (same) |
| Desktop | Purchase 041/00016 (tags ORG00050, ORG00051), edited 7 times, **not deleted** (see Purchase, step 8) |
| Web | Purchase 041/00031 (tags ORG100085, ORG100086), edited 7 times, deleted, entered again as 041/00031 (same tag numbers) |
| Desktop | Purchase Rtn 048/00014 (re-entered; ORG00050/51 returned to E2 SUPPLIER ONE) |
| Web | Purchase Rtn PRT/00015 (re-entered, TAX FREE; ORG100085/86 returned) |
| Desktop | Tag Opening 000/00014 (ORG00052 10 g HuId E2HU01 LbrRate 600, ORG00054 7.5 g design 7.5, ORG00055 4 g; ORG00053 removed) |
| Web | Tag Opening TOP/00021 re-entered (ORG100087 10 g LbrRate 600, ORG100088 6 g, ORG100089 8 g) |
| Both | Item Opening Gold: 999 1 pc 6 g, OG 1 pc 3.5 g added (equal) |
| Desktop | Only Tag Entry 015/00007 (ORG00056 2 g LbrRate 450, ORG00058 1.2 g, ORG00059 0.5 g; loose ORG -3.7 g) |
| Web | Only Tag Entry TGN/00012 re-entered (ORG100090 2 g LbrRate 450, ORG100091 1.5 g stone, ORG100092 1.2 g design 1.2) |
| Desktop | Approval Isu 018/00011 (re-entered: ORG00052, loose ORG 3 g, ORG00056 to E2 SUPPLIER ONE); Approval Rtn 019/00010 (ORG00052 back) |
| Web | Approval Isu TUR/00020 (re-entered, same lines); Approval Rtn TRR/00013 (ORG100087 + loose 3 g back) |
| Desktop | RATE_MAST rows dated 26/12/2026 from my first Daily Rate run (date box not selected); 02-05/01/2024 saved later |

---

### 1. Purchase (Tran 1 > Purchase, book 041 Gold Purchase Tax on both)

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Purchase | stock in, tags made, supplier balance, input tax | measured | R2-E2 4faae8b2: PASS (new voucher equal on every posted table) | R2-E2 4faae8b2: PASS posting after each change: party, date, weight, rate, tax (GST 3% -> 5%), line changed + line added, middle line removed (same question text), all rows equal except the removal (desktop keeps the removed line's money = desktop defect E2-01, web right); web delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, DELETE_DATA 4 rows) and re-entry (number 00031 and tag numbers reused, rows identical to the first save); desktop delete answered No (LAB-SETUP risk, NextImage, step 8) | R2-E2 |

#### The voucher (both apps)

Party E2 SUPPLIER ONE, Ref `E2/INV/001`, Vch Desc `E2 PURCHASE EDIT TEST`; line 1 ORG WthStk N 2 pcs 15 g touch 92 rate 6,300 LRate 400
(G) = 86,940 + 6,000; line 2 ORG WthStk Y 1 pc 8 g / 92 / 6,300 / 300 = 46,368 + 2,400; line 3 ORG Y 1 pc 4 g / 92 / 6,300 / 200 =
23,184 + 800; tags ORG 001: tag 1 10 g, stone SN KrWt 0.5 Rate 3,000 = 1,500, LsWt 0.5 (NetWt 9.5); tag 2 5 g. Net 1,65,692, GST 3%
4,970.76, Total 1,70,663 on both ([`E2-pur-s0-ready-desk.png`](../evidence/round2/E2-pur-s0-ready-desk.png), [`E2-pur-s0-ready-web.png`](../evidence/round2/E2-pur-s0-ready-web.png)). Desktop 041/00016, web 041/00031.

#### Rows after each step (desktop 041/00016 vs web 041/00031)

| Step | Desktop | Web | Rows compared |
|---|---|---|---|
| 0 New voucher | Save -> Print Menu, next 00017 ([`E2-pur-s0-saved-desk.png`](../evidence/round2/E2-pur-s0-saved-desk.png)) | `Saved — Voucher #31` ([`E2-pur-s0-saved-web.png`](../evidence/round2/E2-pur-s0-saved-web.png)) | **equal**: PR_DATA 1, PR_DETL 3, BAR_DATA 1, BAR_DETL 2, BAR_IDTL 1, MAIN_STOCK 4, AC_DATA 3, ROJ_MEL 5, TAX_DATA 2, BILL_OS 0. Noise only: PR_DETL.URD_RATE_TYPE '' / 'F', BAR_DETL.SL_TYPE 'N' / '' (both seen before, no report effect). Tag 2 ITM_FINE / KR_FINE / KR_NET_WT desk 0 / web 5.000: my desktop keys left tag 2 at LType without walking the row to its end (the desktop works the tag fine only on the full walk); not a web fault |
| 1 Party -> E2 SUPPLIER TWO | Party Code 000226, Save, no question ([`E2-pur-s1-party-desk.png`](../evidence/round2/E2-pur-s1-party-desk.png)) | supplier 100243, `Update Purchase`, PUT 200 | **equal**: every AC_CODE (PR_DATA, PR_DETL, BAR_DETL, MAIN_STOCK, AC_DATA, ROJ_MEL, TAX_DATA) moved to the new party; supplier ONE has no row left on either |
| 2 Date -> 02/01 | 02/01/2024 (Tuesday), Save ([`E2-pur-s2-date-desk.png`](../evidence/round2/E2-pur-s2-date-desk.png)) | 02/01/2027 | **equal**; VCH_DATE moved in all 8 tables on both |
| 3 Weight line 2 8 -> 9 g | walk the row: Fine 8.280, ItAmt 52,164, **LAmt stays 2,400** (LRate not retyped), Net 1,71,488, GST 5,144.64, Total 1,76,633 ([`E2-pur-s3-weight-desk.png`](../evidence/round2/E2-pur-s3-weight-desk.png)) | same walk: Fine 8.28, Metal 52,164, L Amt 2,400, Tax 5,144.64 ([`E2-pur-s3-ready-web.png`](../evidence/round2/E2-pur-s3-ready-web.png)) | **equal** (both keep the labour amount; both MAIN_STOCK loose row 9 g / 8.28 fine) |
| 4 Rate line 2 6,300 -> 6,400 | ItAmt 52,992, Net 1,72,316, GST 5,169.48 ([`E2-pur-s4-rate-desk.png`](../evidence/round2/E2-pur-s4-rate-desk.png)) | Tax 5,169.48 | **equal** |
| 5 Tax GST 3% -> GST 5% | tax cell: typed name not found -> tax help (TaxName / TaxPrc), GST 5% picked: 8,615.80, Total 1,80,932 ([`E2-pur-s5-tax-desk.png`](../evidence/round2/E2-pur-s5-tax-desk.png), [`E2-pur-s5-tax2-desk.png`](../evidence/round2/E2-pur-s5-tax2-desk.png)) | Tax select `11 — GST 5% (5%)`: 8,615.80 | **equal**: PR_DATA.TAX_CODE 11, TAX_DATA SGST/CGST 2.5% 4,307.90 each, AC_DATA GST 8,615.80 |
| 6a Line 3 4 -> 5 g, line 4 added (ORG Y 1 pc 2 g / 92 / 6,300 / 250) | Net 1,90,204, GST 9,510.20, Total 1,99,714 ([`E2-pur-s6-l4-desk.png`](../evidence/round2/E2-pur-s6-l4-desk.png)); desktop line 4 ItName stays blank after `ORG` Enter (PR_DETL.IT_DESC '') | same totals ([`E2-pur-s6fix-ready-web.png`](../evidence/round2/E2-pur-s6fix-ready-web.png)); my script first picked item 999 from the help, corrected by a second edit | **equal** except new line: PR_DETL.CONSI_YRCD desk NULL / web '2026-2027', IT_DESC '' / 'GOLD ORNAMETNS' (no posting effect) |
| 6b Line 2 (middle) removed with Ctrl+D | `This Row Record will Removed permantley ?` Yes -> `Please Save This Voucher Then Effect....` ([`E2-pur-s6b-ask-desk.png`](../evidence/round2/E2-pur-s6b-ask-desk.png), [`E2-pur-s6b-removed-desk.png`](../evidence/round2/E2-pur-s6b-removed-desk.png)); row blanked, totals **not** changed; Save | same question (browser confirm), the row goes and the totals change at once: Net 1,34,812, GST 6,740.60 ([`E2-pur-s6b-after-ctrld-web.png`](../evidence/round2/E2-pur-s6b-after-ctrld-web.png)) | **differs** (desktop wrong, E2-01): PR_DATA NET 1,90,204 / 1,34,812, TAX 9,510.20 / 6,740.60, TOT 1,99,714 / 1,41,553; AC_DATA supplier Cr, purchase Dr, GST Dr; ROJ_MEL GST and party rows; TAX_DATA. Line rows (PR_DETL, MAIN_STOCK, ROJ_MEL lines) equal: 3 lines, 15 / 5 / 2 g. SR_NO: desktop keeps 1, 3, 4 (MAIN_STOCK.ISR_NO 3, 4), web renumbers 1, 2, 3 |
| 6c Reopen, save unchanged (desktop) | header still 1,90,204 / 1,99,714 although the grid totals show 1,27,512 + 7,300 ([`E2-pur-s6c-reopen-desk.png`](../evidence/round2/E2-pur-s6c-reopen-desk.png)) | — | desktop stays wrong after an unchanged re-save |
| 7 Delete | `Are You Sure To Delete This Voucher now?` ([`E2-pur-s7-delask-desk.png`](../evidence/round2/E2-pur-s7-delask-desk.png)) answered **No** | same question, Yes -> `Delete Success.`, form stays on 00031 ([`E2-pur-s7-deleted-web.png`](../evidence/round2/E2-pur-s7-deleted-web.png)) | web: every row of 041/00031 gone (PR, BAR, MAIN_STOCK, AC, ROJ_MEL, TAX, SRNO_MAST of both tags); DELETE_DATA 4 rows (SR 0 = 1,41,553 + one per line), as the desktop source writes (header + lines, `TR_PURC.cs:13449-13452`) |
| 8 Enter again | not run (no delete) | the same keys again: number **00031** and tags **ORG100085/86** reused | web re-entry **identical** to the web first save (all 10 tables), which was equal to the desktop first save |

Desktop delete not run on purpose: `BtnDelete_Click` deletes each tag's `TAG_IMAGE_DATA` row through the NextImage connection
(`ExeQuteImg`, NextDm `TR_PURC.cs:13461-13465`) **after** writing DELETE_DATA and removing SRNO_MAST and **before** MAIN_STOCK, AC_DATA,
BAR_DETL; this laptop has no NextImage database (sys.databases: Next21, Next23, NextMain, R24, R25), and D1 (21 Dec) saw Tag Opening's
same loop stop half-way (tag still in stock). Approval Isu 018/00004 (deleted 21/12) still has its APR_DATA / MAIN_STOCK rows too.
LAB-SETUP (suspected): the desktop delete cannot be measured on this install without leaving a half-deleted voucher.

#### Findings

##### E2-01 [B, desktop defect; record] Purchase: a line removed with Ctrl+D and saved at once keeps its money in the desktop header and postings; the web corrects at once
- Severity: high on the desktop (money), none on the web. Not a web change: the web is right.
- Scenario: Purchase 041 voucher above after step 6a; reopen (`<`), click line 2, Ctrl+D, Yes, OK, Save.
- Desktop: `This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....`; the grid row is blanked but Net /
  Tax / Total stay 1,90,204 / 9,510.20 / 1,99,714 and are saved so: AC_DATA 000226 Cr 1,99,714, 00008 Dr 1,90,204, 00085 Dr 9,510.20;
  ROJ_MEL lines Dr 92,940 + 29,780 + 12,092 = 1,34,812 (day book Dr 1,44,322.20 vs Cr 1,99,714). An unchanged re-save does not fix it.
  Source: the line-grid Ctrl+D clears the row and only shows the message (NextDm `TR_PURC.cs:6403-6432`; same in the Jun 2026 source
  `csharp/DataCareNext/TR_PURC.cs:6615`); totals are worked only when a line cell is walked.
- Web: same question; totals 1,34,812 + 6,740.60 = 1,41,553 at once; AC_DATA / ROJ_MEL / TAX_DATA balanced ([`E2-pur-s6b-after-ctrld-web.png`](../evidence/round2/E2-pur-s6b-after-ctrld-web.png),
  [`E2-pur-s6b-saved-web.png`](../evidence/round2/E2-pur-s6b-saved-web.png)).
- Evidence: [`E2-pur-s6b-ask-desk.png`](../evidence/round2/E2-pur-s6b-ask-desk.png), [`E2-pur-s6b-removed-desk.png`](../evidence/round2/E2-pur-s6b-removed-desk.png), [`E2-pur-s6b-save-desk.png`](../evidence/round2/E2-pur-s6b-save-desk.png), [`E2-pur-s6c-reopen-desk.png`](../evidence/round2/E2-pur-s6c-reopen-desk.png); snaps
  `pur-s6b-d.json` / `pur-s6b-w.json`.
- Decision already taken for the same desktop message on Sales Return (desktop-adaptations "Sales Return, a returned row that is
  removed (U320)": the web corrects at once). Proposed: add Purchase to that line; no code change. Proposed plan-row text: "Purchase
  Ctrl+D on a line: desktop keeps the removed line's money until a line is walked (TR_PURC.cs:6403-6432); web corrects at once
  (decided as U320); lab E2: desktop 041/00016 1,99,714 vs web 041/00031 1,41,553."

##### Notes (no finding)
- After a removal the desktop keeps the line numbers with a gap (PR_DETL.SR_NO 1, 3, 4; MAIN_STOCK.ISR_NO 3, 4); the web renumbers
  1, 2, 3. No report or posting effect seen.
- Web writes PR_DETL.URD_RATE_TYPE `F` (desktop blank) and, for a line added on an edit, CONSI_YRCD = year (desktop NULL).
- Desktop: typing `ORG` + Enter on a new line of a reopened voucher fills ItCode but leaves ItName blank (IT_DESC ''); the web fills the name.
- Desktop tax cell: Enter on a typed name not in TAX_MAST opens the tax help; the web has a select (recorded C10 layout).
- Labour amount is not worked again when only the weight changes (LRate passed with Enter): **same on both** (2,400 kept).

---

### 2. Purchase Rtn (Tran 1 > Purchase Rtn; desktop book 048 Purchase Return Gold (type F), web PRT Purchase Return (type T))

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Purchase Rtn | stock out, supplier balance, tax taken back | measured | R2-E2 4faae8b2: PASS (tag + loose + tag return; rows equal except the stone tag's OthAmt / OthWt: lab build July 2025 fills OTH_AMT 1,500 / ITM_OTH_WT 0.5, both sources and the web read KR_OTH_AMT / KR_OTH_WT = 0, PRT-038; see below) | R2-E2 4faae8b2: PASS after each change: party, date, weight, rate, tax (TAX FREE -> GST 3%), line added, middle line removed (same question; desktop `Record is Deleted....` and keeps the removed line's money = desktop defect, as E2-01), delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.` on both, all rows gone, DELETE_DATA one row per line on both) and re-entry (00014 / 00015 reused, rows as the first save) | R2-E2 |

#### The voucher (both apps)

E2 SUPPLIER ONE, Ref `E2/RTN/001`, `E2 PURCHASE RETURN EDIT TEST`, date 03/01; line 1 tag ORG00050 / ORG100085 (10 g, stone, LsWt 0.5) touch
blank, rate 6,300, LRate 400; line 2 loose ORG 1 pc 2 g touch 92 rate 6,300 LRate 300; line 3 tag ORG00051 / ORG100086 5 g touch 92 rate
6,300 LRate 400. Desktop 048/00014: 65,350 + 12,192 + 30,980 = **1,08,522**; web PRT/00015: 63,850 + 12,192 + 30,980 = **1,07,022**
([`E2-prt-s0-ready2-desk.png`](../evidence/round2/E2-prt-s0-ready2-desk.png), [`E2-prt-s0-ready-web.png`](../evidence/round2/E2-prt-s0-ready-web.png)). The web book PRT opens with GST 3% (tax book), set to TAX FREE by an edit
(PUT 200) before comparing, as F1 did; desktop 048 is a non-tax book.

#### Rows after each step (desktop 048/00014 vs web PRT/00015)

Constant difference in every step (one cause): line 1 PR_DETL / MAIN_STOCK / ROJ_MEL OTH_AMT 1,500 / 0, ITM_OTH_WT 0.5 / 0, so NET_AMT,
TOT_AMT, AC_DATA and the party's ROJ_MEL row 1,500 lower on the web. Noise: PR_DETL.APR_ISU / EMP_ISU 'N' / '', URD_RATE_TYPE 'F' / '',
DESIGN_IMG_ID, PR_DATA.RATE_UNFIX 'N' / ''.

| Step | Desktop | Web | Rows compared |
|---|---|---|---|
| 0 New | Print Menu; 1,08,522 | `Return saved — Voucher #15 · debited supplier ₹1,10,233` (GST 3% preset), TAX FREE edit -> ₹1,07,022 | equal but the constant |
| 1 Party -> SUPPLIER TWO | Save ([`E2-prt-s1-party-desk.png`](../evidence/round2/E2-prt-s1-party-desk.png)) | PUT 200 | equal but the constant; AC_CODE moved everywhere |
| 2 Date -> 04/01 | Save ([`E2-prt-s2-date-desk.png`](../evidence/round2/E2-prt-s2-date-desk.png)) | PUT 200 | equal but the constant |
| 3 Line 2 GrWt 2 -> 3 g (walk) | Fine 2.760, **ItAmt stays 11,592** (Rate passed with Enter), LAmt 900; total 1,08,822 ([`E2-prt-s3-weight-desk.png`](../evidence/round2/E2-prt-s3-weight-desk.png)) | same: ItAmt 11,592, LAmt 900; ₹1,07,322 | equal but the constant (both keep the metal amount) |
| 4 Line 3 Rate 6,300 -> 6,400 | ItAmt 29,440; 1,09,282 | ₹1,07,782 | equal but the constant |
| 5 Tax -> GST 3% | tax cell: typed text -> tax help, GST 3% picked: 3,278.46, total 1,12,560 ([`E2-prt-s5-taxhelp-desk.png`](../evidence/round2/E2-prt-s5-taxhelp-desk.png), [`E2-prt-s5-tax-desk.png`](../evidence/round2/E2-prt-s5-tax-desk.png)) | Tax `GST 3%`: 3,233.46, ₹1,11,015 | AC_DATA GST row on both (CR 3,278.46 / 3,233.46 = 3% of the constant); **TAX_DATA: desktop 0 rows, web 2 rows** (CGST/SGST 1,616.73): desktop 048 is a non-tax book (BOOK_TYPE F) and writes no TAX_DATA, web PRT is a T book = book data (F1 note), no finding |
| 6a Line 2 LRate 300 -> 350, line 4 added (ORG 1 pc 1 g / 92 / 6,300 / 250) | 1,15,478 + 3,464.34 = 1,18,942 ([`E2-prt-s6a-ready-desk.png`](../evidence/round2/E2-prt-s6a-ready-desk.png)). My first try typed the new line over tag row 3 (1 g, saved once, then put back to 5 g): the desktop accepted a 1 g return of a 5 g tag without a word | web step failed (no blank row 4 to click; script), so on the web 6b ran first and the line was added after it (6c) | compared at the end state (6c) |
| 6b Line 2 (middle) removed, Ctrl+D | `This Row Record will Removed permantley ?` Yes -> `Record is Deleted....` ([`E2-prt-s6b-ask-desk.png`](../evidence/round2/E2-prt-s6b-ask-desk.png), [`E2-prt-s6b-removed-desk.png`](../evidence/round2/E2-prt-s6b-removed-desk.png)); grid and header totals not changed; Save | same question, row gone, totals at once ([`E2-prt-s6b-after-ctrld-web.png`](../evidence/round2/E2-prt-s6b-after-ctrld-web.png)) | end state (after web 6c): lines equal (65,350 / 31,440 / 6,046 desk, web 1,500 less on line 1); **header differs**: desktop keeps NET 1,15,478 / TAX 3,464.34 / TOT 1,18,942 (removed line 12,642 still in), web 1,01,336 / 3,040.08 / 1,04,376; AC_DATA and the party / GST ROJ_MEL rows follow; SR_NO desk 1, 3, 4 / web 1, 2, 3 |
| 7 Delete | `Are You Sure To Delete This Voucher now?` Yes -> `Delete Success.`, form on 00014 ([`E2-prt-s7-ask-desk.png`](../evidence/round2/E2-prt-s7-ask-desk.png), [`E2-prt-s7-done-desk.png`](../evidence/round2/E2-prt-s7-done-desk.png)) | same question and `Delete Success.`, form on 00015 | every row gone on both (PR_DATA/DETL, MAIN_STOCK, AC_DATA, ROJ_MEL, TAX_DATA); DELETE_DATA 3 rows on both (one per line): desktop SR 1, 3, 4 with VCH_VAL 0, web SR 1, 2, 3 with the line amounts (63,850 / 31,440 / 6,046) |
| 8 Enter again | 00014 again, the same keys: 1,08,522 ([`E2-prt-s8-ready-desk.png`](../evidence/round2/E2-prt-s8-ready-desk.png)) | 00015 again: ₹1,07,022 | equal but the constant (same rows as step 0 on each app) |

#### Findings and notes

- **Stone tag OthAmt on a return (no finding, lab build July 2025):** the lab desktop fills the tag's OTH_AMT 1,500 and ITM_OTH_WT 0.5;
  both sources fill KR_OTH_AMT / KR_OTH_WT in the `PURC RETURN` branch (NextDm `TR_KR_ISU.cs:3420-3432`, Jun 2026 `csharp/.../TR_KR_ISU.cs:3428-3432`)
  and the function ledger records PRT-038 SAME; both apps' purchase wrote KR_OTH_AMT 0 for the tag (stone KrAmt not typed). Money on the
  return: desktop 1,08,522, web 1,07,022. For the Mac to confirm against both builds.
- **Desktop defect, as E2-01:** Purchase Rtn Ctrl+D (`TR_KR_ISU.cs:3262` `Record is Deleted....`) leaves the removed line's money in the header,
  the party and the purchase account when saved at once. Web right (U320 principle). Proposed: name Purchase Rtn in the same adaptation line.
- Desktop DELETE_DATA lines carry VCH_VAL 0 and keep the old SR_NO; web writes the line amounts and renumbered SR_NO (no report effect).
- Both keep ItAmt when only the weight changes and Rate is passed with Enter (desktop and web the same).

---

### 3. Tag Opening (Master > Tag Opening; desktop book 000 TAGOP, web TOP)

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | Tag Opening | the tag prints, shows in Tag Stock and sells with its own figures | measured | R2-E2 4faae8b2: PASS new voucher (3 tags, HuId, stone; BAR_DATA/DETL/IDTL, MAIN_STOCK equal); U386 still on 4faae8b2, **closed on e00107aa** (HuId > HuWt > HuId2 > Pcs on both) | R2-E2 4faae8b2: DIFF E2-02 (gross change keeps the old KR_NET_WT on the web; again on e00107aa); PASS date, labour rate, line changed + line added, middle tag removed (same question; desktop `Please Save This Voucher Then Effect....`), web delete `Delete Success.` + re-entry identical (e00107aa); desktop delete answered No (NextImage, LAB-SETUP, D1) | R2-E2 |

#### The voucher

Date 01/01, `E2 TAG OPENING EDIT TEST`; tag 1 ORG 001 HuId E2HU01 10 g LbrRate 500; tag 2 ORG 5 g, stone SN KrWt 0.3 Weight 0.3 Rate 3,000
= 900; tag 3 ORG 8 g. Total 3 tags 23 g, labour 11,500, other 900 on both. Desktop 000/00014 ORG00052-54, web TOP/00021 ORG100087-89
([`E2-top-s0-ready-desk.png`](../evidence/round2/E2-top-s0-ready-desk.png), [`E2-top-s0-ready-web.png`](../evidence/round2/E2-top-s0-ready-web.png)).

| Step | Desktop | Web | Rows compared (BAR_DATA, BAR_DETL, BAR_IDTL, MAIN_STOCK) |
|---|---|---|---|
| 0 New | Print Menu, next 00015 ([`E2-top-s0-saved-desk.png`](../evidence/round2/E2-top-s0-saved-desk.png)) | `Saved — voucher #21 · 3 tag(s)` | **equal**; noise BOOK_NAME OPSTK / TAG OPENING, SL_TYPE '' / 'N', BAR_DATA.OP_STK NULL / 'Y' (known, F1) |
| U386 | HuId Enter -> HuWt (`nHmWt`), Enter -> HuId2 (`tHmId2`), Enter blank -> Pcs ([`E2-top-u386-desk1-desk.png`](../evidence/round2/E2-top-u386-desk1-desk.png)) | 4faae8b2: HuId -> HuWt -> **Pcs** ([`E2-top-u386-web.png`](../evidence/round2/E2-top-u386-web.png)); e00107aa: HuId -> HuWt -> HuId2 -> Pcs | U386 still on 4faae8b2, **fixed on e00107aa** |
| 1 Date -> 02/01 | Save | PUT 200 | equal |
| 2 Tag 2 Gross 5 -> 6 (walk through its stone row) | LbrAmt 3,000; KR_NET_WT 6 ([`E2-top-s2-weight-desk.png`](../evidence/round2/E2-top-s2-weight-desk.png)) | LbrAmt 3,000 | **differs: E2-02** BAR_DETL.KR_NET_WT 6 / 5.000, MAIN_STOCK.KR_NWT 6 / 5 |
| 3 Tag 1 LbrRate 500 -> 600 | LbrAmt 6,000 | 6,000 | equal (except E2-02) |
| 5 Tag 3 Gross 8 -> 7.5, tag 4 added (ORG 4 g, 500) | ORG00055; Design `7.5` stuck on tag 3: I typed into Design by mistake and the desktop does not take a blanked cell back (as E1 saw for HuId2), so I typed the same on the web | ORG100090; same | equal except E2-02 (tag 3 KR_NET_WT 7.5 / 8.000) |
| 6 Tag 2 (middle) removed, Ctrl+D | `This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....` ([`E2-top-s6-ask-desk.png`](../evidence/round2/E2-top-s6-ask-desk.png), [`E2-top-s6-removed-desk.png`](../evidence/round2/E2-top-s6-removed-desk.png)); rows stay until Save; after Save BAR_DETL / MAIN_STOCK / BAR_IDTL of ORG00053 gone, SRNO_MAST keeps ORG00053 | same question; removed at once on screen, deleted with the save; SRNO_MAST keeps ORG100088 | equal except E2-02 and SR_NO (desk 1, 3, 4 / web 1, 2, 3). Web writes one DELETE_DATA row for the removed tag (AC_NAME tag, VAL gross/net); the lab desktop writes none: the Jun 2026 source writes it (`csharp/.../TR_TAG_OPBL.cs:7703`), NextDm July build not = build difference. Web focus after Ctrl+D is lost (document body; desktop stays in the grid) ([`E2-top-s6-after-ctrld-web.png`](../evidence/round2/E2-top-s6-after-ctrld-web.png)), low |
| 7 Delete | `Are You Sure To Delete This Voucher now?` answered No (LAB-SETUP: `BtnDelete_Click` deletes TAG_IMAGE_DATA through NextImage before the stock rows, NextDm `TR_TAG_OPBL.cs:11219-11229`; D1 half-delete) | e00107aa: same question, `Delete Success.`; BAR_DATA/DETL/IDTL, MAIN_STOCK gone; DELETE_DATA one row per tag (+ the step-6 row); SRNO_MAST rows of the deleted tags removed | desktop not run |
| 8 Enter again | not run | e00107aa: TOP/00021 again, tags ORG100087/88/89 again: rows **identical** to the first save. Note: ORG100088 was kept in SRNO_MAST by step 6 and is handed out again (SRNO_MAST now has it twice) | — |

#### Findings

##### E2-02 [B] Tag Opening: Gross changed on a saved tag keeps the old karigar net weight (KR_NET_WT / KR_NWT) on the web
- Severity: high (karigar weight; Purchase Rtn takes its NetWt from it).
- Scenario: Tag Opening voucher above, saved; reopen (web: Voucher No double-click, 00021, Load; desktop `<`); tag 2 Gross 5 -> 6,
  Enter through the row (web) / through its stone row and the rest of the row (desktop); Save / Update.
- Desktop: BAR_DETL ORG00053 KR_NET_WT **6**, MAIN_STOCK KR_NWT **6** (save writes `KR_NET_WT = mSG[,18]`, NextDm `TR_TAG_OPBL.cs:10781-10789`,
  the row's KrNwt worked from the new gross on leaving the cell). Same for tag 3 8 -> 7.5 (7.5).
- Web 4faae8b2 and e00107aa: KR_NET_WT **5.000** / KR_NWT **5** (tag 3: 8.000 / 8) while ITM_GWT/NWT are 6 / 7.5. The reopened row keeps
  its loaded `karigarNetWt`; only a new row works it (`web/apps/web/app/(app)/txn/tag-opening/tagOpeningWork.ts:120-137`, `editCell`
  re-derives KrFine only when karigarNetWt itself changes). Same family as P6-01 (Sales edit), not covered by it.
- Evidence: [`E2-top-s2-weight-desk.png`](../evidence/round2/E2-top-s2-weight-desk.png), [`E2-top-s3-ready-web.png`](../evidence/round2/E2-top-s3-ready-web.png); snaps `top-s2-d.json` / `top-s2-w.json`, `top-s5-*`.
- Needed: on an edit, a changed Gross (or stone weight) re-works KrNwt = Gross - stones' KrOthWt as for a new row, saved to BAR_DETL.KR_NET_WT
  and MAIN_STOCK.KR_NWT (and KrFine with it).
- Verify: reopen TOP voucher, tag Gross 5 -> 6, Update: KR_NET_WT 6.000, KR_NWT 6; a Purchase Rtn of the tag fills NetWt 6.
- Proposed plan row: "Tag Opening edit: a changed Gross keeps the old KR_NET_WT/KR_NWT (web 5 vs desktop 6 after 5 -> 6 g); rework
  KrNwt from the new gross as the desktop row walk does (TR_TAG_OPBL.cs:10781-10789); lab E2 TOP/00021 ORG100088."

##### Notes
- Desktop July build: KrWt typed alone leaves Weight 0 and ItAmt 0 (I typed Weight 0.3 too); web fills Weight from KrWt. Values saved equal.
- Web total line counts the prefilled next row's Pcs (4 for 3 tags) while the desktop shows 3 (look only; F1 saw the reverse on Purchase).

---

### 4. Item Opening (Master > Item Opening; book 000, VCH_NO G = Gold, on both) — web e00107aa

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | Item Opening | Stock Report opening and the item stock label on Sales | measured | R2-E2 e00107aa: PASS (3 items filled: ITM_OPBL and MAIN_STOCK equal, `Data Are Saved.` on both) | R2-E2 e00107aa: PASS after each change: weight (both keep Fine / ItmAmt and re-work LbrAmt), rate, a line changed, a middle line emptied (row not written on both); Delete asks `Are You Sure To Delete All Item Opening From This Record now?` on both (answered No: it removes every item's opening of the metal, other lanes' too). No date, party or tax on this screen; "enter again" = the first fill | R2-E2 |

Items used (mock items, no opening before): 999, ORGO, OG. Step 0: 999 1 pc 5 g touch 92 rate 6,000 LType G LRate 300 = 27,600 + 1,500;
ORGO 1 / 4 g / 92 / 6,000 = 22,080; OG 1 / 3 g / 92 / 6,000 = 16,560 ([`E2-iop-s0-ready-desk.png`](../evidence/round2/E2-iop-s0-ready-desk.png), [`E2-iop-s0-ready-web.png`](../evidence/round2/E2-iop-s0-ready-web.png)).

| Step | Desktop | Web | Rows (ITM_OPBL, MAIN_STOCK of 000/G, all items) |
|---|---|---|---|
| 0 Fill 3 items | `Data Are Saved.`, form back to Item Type | `Data Are Saved.` | equal (7 rows each; only Q4916/Q4Q4G SR_NO 1 / 11 = data) |
| 2 999 Gross 5 -> 6 (walk) | Fine stays 4.600, ItmAmt 27,600, LbrAmt 1,800, Net 29,400 ([`E2-iop-s2-weight-desk.png`](../evidence/round2/E2-iop-s2-weight-desk.png)) | the same | equal |
| 3 ORGO Rate -> 6,200 | ItmAmt 22,816 | 22,816 | equal |
| 5 OG Gross 3 -> 3.5 | Fine stays 2.760 | the same | equal |
| 6 ORGO emptied (Pcs 0, Gross 0) — the "remove" of this screen (no Ctrl+D here) | row not written (`MSG Pcs + GrWt = 0` skipped, `TR_ITM_OPBL.cs:1423`) | not written | equal (6 rows each) |
| 7 Delete | question above, No ([`E2-iop-s7-ask-desk.png`](../evidence/round2/E2-iop-s7-ask-desk.png)) | same text, No ([`E2-iop-s7-ask-web.png`](../evidence/round2/E2-iop-s7-ask-web.png)) | nothing deleted on either |

Data left: 999 (1 pc 6 g) and OG (1 pc 3.5 g) openings on both apps (equal).

---

### 5. Only Tag Entry (Other > Only Tag Entry; desktop book 015, web TGN; stock item ORG) — web e00107aa

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Only Tag Entry | loose stock goes down, tag stock goes up by the same weight | measured | R2-E2 e00107aa: PASS (3 tags 2 / 1.5 with stone 600 / 1 g, loose -4.5 g; BAR_DATA/DETL/IDTL, MAIN_STOCK equal; OP_STK Y and SL_TYPE N still on the web, known) | R2-E2 e00107aa: DIFF E2-02 (same as Tag Opening: changed Gross keeps the old KR_NET_WT; here also the loose stock-out row's KR_NWT, 3.5 vs 3.7); PASS date, labour, line changed + added, middle tag removed (loose row follows the tags on both: -3.7 g), web delete `Delete Success.` + re-entry identical; desktop delete answered No (NextImage, LAB-SETUP) | R2-E2 |

Desktop 015/00007 ORG00056-59, web TGN/00012 ORG100090-93; `E2 ONLY TAG ENTRY EDIT TEST`; stock item ORG (desktop label `Item Wt 6 / 6.000 / 4.500`).

| Step | Desktop | Web | Rows (BAR_DATA, BAR_DETL, BAR_IDTL, MAIN_STOCK) |
|---|---|---|---|
| 0 New: tags 2 g LbrRate 400; 1.5 g + stone SN KrWt / Weight 0.2 Rate 3,000 = 600; 1 g | Print Menu ([`E2-ote-s0-ready2-desk.png`](../evidence/round2/E2-ote-s0-ready2-desk.png)) | `Saved — voucher #12 · 3 tag(s)` ([`E2-ote-s0-ready-web.png`](../evidence/round2/E2-ote-s0-ready-web.png)) | equal; loose ORG -4.5 g on both |
| 1-5 Date 02/01; tag 2 Gross 1.5 -> 1.8; tag 1 LbrRate 400 -> 450; tag 3 Gross 1 -> 1.2 (Design `1.2` again stuck on the desktop, mirrored on the web); tag 4 ORG 0.5 g added | each saved ([`E2-ote-s2-weight-desk.png`](../evidence/round2/E2-ote-s2-weight-desk.png), [`E2-ote-s3-rate-desk.png`](../evidence/round2/E2-ote-s3-rate-desk.png), [`E2-ote-s5-ready-desk.png`](../evidence/round2/E2-ote-s5-ready-desk.png)); loose row -5.5 g | each saved (PUT 200); web rows read after step 5 only (my slip: steps 1-3 were not read one by one on the web) | after step 5: equal except **E2-02**: KR_NET_WT tag 2 1.8 / 1.500, tag 3 1.2 / 1.000; MAIN_STOCK KR_NWT the same and the loose row 5.5 / 5 |
| 6 Tag 2 removed (Ctrl+D) | same question, `Please Save This Voucher Then Effect....`; loose row -3.7 g after Save | same question; focus lost after the removal (as Tag Opening) | equal except E2-02 (tag 3 1.2 / 1.000, loose KR_NWT 3.7 / 3.5) and SR_NO (1, 3, 4 / 1, 2, 3) |
| 7 Delete | `Are You Sure To Delete This Voucher now?` -> No ([`E2-ote-s7-ask-desk.png`](../evidence/round2/E2-ote-s7-ask-desk.png)) | `Delete Success.`, all rows gone | desktop not run (LAB-SETUP, same code as Tag Opening) |
| 8 Enter again | not run | TGN/00012 again, ORG100090-92 again: identical to the first save | — |

E2-02 also applies here (the loose stock-out row's KR_NWT follows the tags' KrNwt sum: desktop 3.7, web 3.5).

---

### 6. Approval Isu (Tran 2 > Approval Isu; desktop 018, web TUR) — web e00107aa

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| ExtraTran | Approval Isu | tag leaves stock, shows in Approval Rpt and Tag Stock | measured | R2-E2 e00107aa: PASS (tag + loose + tag; APR_DATA/DETL, MAIN_STOCK equal) | R2-E2 e00107aa: PASS after party, date, loose weight, loose rate, tag added, middle (loose) line removed (same question; desktop `Please Save This Voucher Then Effect....`); delete `Are You Sure To Delete This Voucher now?` -> `Delete Success.` on both (all rows gone, DELETE_DATA one row per line, tags back to APR_ISU N); re-entry 00011 / 00020 reused, rows equal. Only difference: the added tag's KR_NET_WT / KR_FINE (1.2 / 1.000) = E2-02 carried from the tag | R2-E2 |

Tags aligned first (web LbrRate edits so both tags carry the same figures): ORG00052 / ORG100087 10 g HuId E2HU01 LbrRate 600;
ORG00056 / ORG100090 2 g LbrRate 450; ORG00058 / ORG100092 1.2 g design 1.2 LbrRate 400. Voucher: E2 SUPPLIER ONE, 03/01, tag 1,
loose ORG 3 g touch 92 ItRate 6,000 LbrRate 300 (18,000 + 900), tag 3; `E2 APPROVAL ISSUE EDIT TEST`. Tag ItRate 5,796 on both
(desktop: no Daily Rate for 03/01/2024 at that time, see note; web typed 5,796 to match). Total 87,552 + 7,800 on both
([`E2-ai-s0-ready-desk.png`](../evidence/round2/E2-ai-s0-ready-desk.png), [`E2-ai-s0-ready-web.png`](../evidence/round2/E2-ai-s0-ready-web.png)).

| Step | Desktop 018/00011 | Web TUR/00020 | Rows (APR_DATA, APR_DETL, APR_IDTL, MAIN_STOCK, AC_DATA none) |
|---|---|---|---|
| 0 New | Print Menu | `Saved — Approval Issue #20` + Print Menu | equal; noise ISU_LC_CODE 00/01, the loose line PR_CODE / IT_TYPE / RATE_TYPE blank on the desktop (picked from the loose-lot help) and filled on the web |
| 1 Party -> SUPPLIER TWO | saved | `Saved — Approval Issue #20` | equal |
| 2 Date -> 04/01 | saved | saved | equal |
| 3 Loose Gross 3 -> 4 | ItAmt 24,000, LbrAmt 1,200, KR_NET_WT 4 | same | equal (B271 does not reproduce) |
| 4 Loose ItRate 6,000 -> 6,100 | 24,400 (one wrong intermediate save by me: 6,100 typed into LbrRate, corrected before the snapshot) | 24,400 | equal |
| 6a Tag ORG00058 / ORG100092 added | row 4 | row 4 | equal except KR_NET_WT / KR_FINE 1.2 / 1.000 (APR_DETL and MAIN_STOCK): the web tag kept KR_NET_WT 1.000 after its Gross was changed to 1.2 on Only Tag Entry = **E2-02** carried into the approval |
| 6b Loose line removed (Ctrl+D) | `This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....` ([`E2-ai-s6b-ask-desk.png`](../evidence/round2/E2-ai-s6b-ask-desk.png), [`E2-ai-s6b-removed-desk.png`](../evidence/round2/E2-ai-s6b-removed-desk.png)) | same question; focus stays in the grid | equal except E2-02 and SR_NO (1, 3, 4 / 1, 2, 3) |
| 7 Delete | `Delete Success.` ([`E2-ai-s7-done-desk.png`](../evidence/round2/E2-ai-s7-done-desk.png)); DELETE_DATA 3 rows (SR 1, 3, 4, VAL 0); BAR_DETL.APR_ISU N | `Delete Success.`; DELETE_DATA 3 rows (SR 1, 2, 3, VAL 0) | all rows gone on both |
| 8 Enter again | 00011 again ([`E2-ai-s8-ready-desk.png`](../evidence/round2/E2-ai-s8-ready-desk.png)) | 00020 again | equal |

Desktop keys: Enter on a blank TagNo opens the stocked-tag/loose-lot help (loose lots as `N` rows by item and weight); the loose line
must be picked there (typing an item code over a picked lot is not taken); a tag typed over an existing tag row of a reopened voucher
opens the help instead of changing the row. Web: the loose line is typed in ItCode (recorded web layout).

Lab note (mine): my first desktop Daily Rate run saved only 01/01/2024 (the other four went to the PC date 26/12/2026 because the date
box was not selected); 02-05/01/2024 were saved properly at ~13:55. Desktop approval tag rates therefore came from the session rate
(57,960 / 10) instead of 03/01's 58,880 (`TR_APR_ISU.cs:5075-5090`: rate of the voucher date, else the session rate); the web used
03/01's rate (5,888) until I typed 5,796. Not a difference. Data left: desktop RATE_MAST rows dated 26/12/2026 (outside 2023-24) from that run.

---

### 7. Approval Rtn (Tran 2 > Approval Rtn; desktop 019, web TRR; returns of 018/00011 / TUR/00020) — web e00107aa

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| ExtraTran | Approval Rtn | tag is back and can be sold; part return asks first | measured | R2-E2 e00107aa: PASS (Isu No help, `All Item In This Voucher Import?` No, tag + loose line picked from the issue's lines; APR_DATA/DETL, MAIN_STOCK + rows equal) | R2-E2 e00107aa: PASS date, line added, middle line removed, delete (`Delete Success.`, rows gone on both) and re-entry; part return (3 -> 2.5 g): web asks first, desktop silent = decided (ART-019); DIFF E2-03 (record): a removed or deleted return line leaves the desktop issue line closed for good (the loose 3 g can no longer be returned), the web reopens it | R2-E2 |

Voucher: 04/01, Isu No 00011 / 00020 (help: VchNo, VchDate, PartyName, TagQty, Year, Book), import No, line 1 tag ORG00052 / ORG100087
(10 g, 5,796, LbrRate 600 = 63,960), line 2 the loose issue line (desktop: picked from the line help, it fills only the item and GrWt 0;
I typed 3 g / 92 / 6,000 / 300; web: the pick fills the issued figures 3 g / 92 / 6,000 / 300) = 18,900;
`E2 APPROVAL RETURN EDIT TEST` ([`E2-ar-s0-ready2-desk.png`](../evidence/round2/E2-ar-s0-ready2-desk.png), [`E2-ar-s0-ready-web.png`](../evidence/round2/E2-ar-s0-ready-web.png)). Desktop 019/00010, web TRR/00013.

| Step | Desktop | Web | Rows (APR_DATA, APR_DETL, MAIN_STOCK; issue lines' ISU_REC) |
|---|---|---|---|
| 0 New | Print Menu | `Saved — Approval Return #13` | equal (noise ISU_NO/ISU_DBCD/ISU_LC_CODE, ORNA_REC_DATE, loose PR_CODE/IT_TYPE/RATE_TYPE); issue lines 1, 2 closed (Y), 3 open on both |
| 2 Date -> 05/01 | saved | saved | equal |
| 3 Loose Gross 3 -> 2.5 (part return) | saved without a word: Fine 2.300, ItAmt 15,000 (Rate passed with Enter), LbrAmt 750 ([`E2-ar-s3-weight-desk.png`](../evidence/round2/E2-ar-s3-weight-desk.png)) | asks `GOLD ORNAMETNS (ORG) of Approval Isu 00020: 3.000 g went out and 2.500 g comes back. The other 0.500 g will no longer be offered for a return or appear in any report. Save the return?` ([`E2-ar-s3-saved-web.png`](../evidence/round2/E2-ar-s3-saved-web.png)); my script did not answer, so the web kept 3 g | decided difference (desktop-adaptations "Approval Rtn with less than went out (ART-019)"); not compared further (web row stayed 3 g in steps 3-4) |
| 4 Loose ItRate -> 6,100 + tag ORG00056 / ORG100090 added | desktop: my walk past the last row opened the line help and Enter took ORG00056 (the only open line) — kept as the "add"; one wrong intermediate save (6,100 in LbrRate) corrected | rate + tag added from the help (only ORG100090 offered) | equal except the loose line's weight (2.5 / 3 from step 3) |
| 6b Loose line removed (Ctrl+D) | `This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....` ([`E2-ar-s6b-ask-desk.png`](../evidence/round2/E2-ar-s6b-ask-desk.png)) | same question | lines equal (tags 1 and 3; SR_NO 1, 3 / 1, 2). **Issue line 2: desktop ISU_REC stays Y, web goes back to N** (E2-03) |
| 7 Delete | `Delete Success.` ([`E2-ar-s7-done-desk.png`](../evidence/round2/E2-ar-s7-done-desk.png)); DELETE_DATA SR 1, 3; issue lines 1 N, **2 Y**, 3 N | `Delete Success.`; DELETE_DATA SR 1, 2; issue lines 1 N, 2 N, 3 N | rows gone on both |
| 8 Enter again | 00010 again; the line help offers only ORG00052 and ORG00056: the loose line is gone ([`E2-ar-s8-help2-desk.png`](../evidence/round2/E2-ar-s8-help2-desk.png)), so the desktop re-entry holds the tag only | 00013 again with tag + loose (the loose line is offered again) | web re-entry equal to the desktop's first save (both lines) |

#### E2-03 [B, record: desktop leaves an approval issue line closed] Approval Rtn: a return line removed (Ctrl+D) or its return deleted keeps the issue line closed on the desktop; the web reopens it
- Severity: medium on the desktop (3 g stay out on approval for good: neither the return help nor, by the flag, the pending report offers
  them); the web keeps the issue line open again. Not to be copied by the web unless the Mac decides so.
- Scenario: Approval Isu 018/00011 (tag, loose 3 g, tag); Approval Rtn of tag + loose (lines 1, 2 closed: ISU_REC Y); reopen, Ctrl+D on the
  loose line, Yes, OK, Save; then delete the return.
- Desktop: APR_DETL 018/00011 SR 2 ISU_REC **Y** after the removal and after the delete (SR 1 and 3 back to N); a new return's line help
  shows only ORG00052 / ORG00056. Source: the line-grid Ctrl+D only clears the row (`TR_APR_ISU.cs:4359-4399`), the delete resets only the
  lines still on the return (`TR_APR_ISU.cs:6644-6700`, `UPDATE APR_DETL`), so a line removed before is never reopened.
- Web: TUR/00020 SR 2 ISU_REC **N** after the removal; the delete leaves 1 N, 2 N, 3 N; re-entry can return the loose line.
- Proposed plan row (record): "Approval Rtn: removing a return line (Ctrl+D) or deleting the return reopens the issue line on the web;
  the desktop leaves it closed for good (TR_APR_ISU.cs:4359-4399, 6644-6700). Keep the web (record as an adaptation) or copy: Mac decides."

#### Notes
- Desktop and web both list a tag already picked on line 1 again in the line help of line 2; the web shows a loose issue line with a
  blank TagNo, the desktop with `N`.
- Desktop Ctrl+F5 / Ctrl+F6 look: see the top of this file.

---

### Coverage (E2)

| Menu | New | Party | Date | Weight | Rate | Tax | Line changed | Line added | Middle line removed | Delete | Enter again | Desktop refusals / questions seen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Purchase | PASS | PASS | PASS | PASS | PASS | PASS (3% -> 5%) | PASS | PASS | desktop defect E2-01 (web right) | web PASS; desktop asked, answered No (LAB-SETUP NextImage) | web PASS (identical) | row removal question + `Please Save This Voucher Then Effect....`; delete question |
| Purchase Rtn | PASS (build difference OthAmt) | PASS | PASS | PASS | PASS | PASS (TAX FREE -> GST 3%; TAX_DATA only on web: book type) | PASS | PASS | desktop defect as E2-01 | PASS both | PASS both | `Record is Deleted....`; delete question; `Delete Success.` |
| Tag Opening | PASS | n/a | PASS | **E2-02** | PASS (labour) | n/a | PASS | PASS | PASS | web PASS; desktop No (LAB-SETUP) | web PASS | removal question + save-then-effect; U386 closed on e00107aa |
| Item Opening | PASS | n/a | n/a | PASS | PASS | n/a | PASS | (fill = add) | PASS (row emptied) | question only (deletes all items) | n/a | `Are You Sure To Delete All Item Opening From This Record now?` |
| Only Tag Entry | PASS | n/a | PASS | **E2-02** | PASS | n/a | PASS | PASS | PASS | web PASS; desktop No (LAB-SETUP) | web PASS | as Tag Opening |
| Approval Isu | PASS | PASS | PASS | PASS | PASS | n/a | PASS | PASS (E2-02 carried) | PASS | PASS both | PASS both | removal question + save-then-effect; delete question |
| Approval Rtn | PASS | n/a (issue's party) | PASS | part return: decided question (ART-019) | PASS | n/a | PASS | PASS | E2-03 (record) | PASS both | web PASS; desktop could not re-enter the loose line (E2-03) | `All Item In This Voucher Import?`; removal question; delete question |

Not done: prints of the changed vouchers (no print step in this lane's plan line; desktop View is LAB-SETUP for several layouts);
web Purchase/Purchase Rtn/Tag Opening steps 1-6 on 4faae8b2, the rest on e00107aa (see the build note at the top).


## Lane E3

## E3 — Round 2: changing a sale or money voucher (Win(2), lane E3)

Build: web `main` **e00107aa** (`C:\Users\DELL\wt\lab-build`, head `e00107aac ... (B360, U380-U387) (#641)`; #639 and #641 in), desktop NextDm
Jul 2025 Lite, company 01, 2023-24 (Next23). Dates: desktop 08/01/2024 .. 15/01/2024, web 08/01/2027 .. 15/01/2027. Method: PRACTICAL-TEST.md
section 2, keyboard through both screens; after **each** save every posted row of both apps read by SQL (read-only) and compared column by column
(`lanes\E3\sc.py`, from E2's: codes mapped desktop -> web through `lanes\E3\codemap.json`; keys, dates, users, LEDR_KEY, VCH_TYPE skipped; known
noise columns ISU_LC_CODE / ORD_LC_CODE (location 00 vs 01 = lab data), TAX_RVRS ('N' vs NULL), TBL_CODE (desktop NULL after an edit, known
F3 quirk) and the stock SR_NO left out; AC_DATA also compared per account). Snapshots `lanes\E3\snaps\<menu>-s<n>-d.json` / `-w.json`.
Pictures `C:\Users\DELL\datacare-lab\evidence\round2\E3-*-desk.png` / `-web.png`. Lane numbers E3-nn; the lead assigns B360-B399 / U380-U419 /
G340-G359.

### URGENT

- **E3-06 (web, stock/karigar weight):** Wh Sales: the gross weight of a saved loose line changed 4 -> 5 g keeps the old karigar fine and tag
  weights on the web: MAIN_STOCK.KR_FINE 4.000 and RATE_CUT_ISU.KR_FINE / TAG_GWT / TAG_NWT 4 (desktop 5 / 5 / 5); every other column (gross,
  net, fine 4.600, AC_DATA fine) moved on both. Same family as E2-02 (Tag Opening KR_NET_WT) and P6-01 (Sales, fixed). Web WHS/00024 vs desktop
  034/00010 (both later deleted and entered again).

### Daily Rates and masters (both apps)

- Daily Rate 08/01 .. 15/01 on both: gold 63,500 .. 67,000, silver 76,500 .. 80,000 (step 500 a day), `Data Are Saved.` each (desktop, keys
  [`E3-rate-0801-typed2-desk.png`](../evidence/round2/E3-rate-0801-typed2-desk.png); web POST /api/daily-rate 201 x8, [`E3-rate-0801-typed-web.png`](../evidence/round2/E3-rate-0801-typed-web.png)).
  Lab note (desktop quirk, not for the web): my first desktop try typed the date 08/01/2024 and the same gold 63,000 / silver 76,000 the form
  opened with; the grid rates stayed blank and Save still said `Data Are Saved.` but wrote **no** RATE_MAST row: the grid is worked again only
  when the gold or silver figure differs from the one loaded (`MS_RATE.cs:2338`, `OldGoldRate != nGoldRate`) and rows with rate 0 are skipped
  (`MS_RATE.cs:1903`). Retyped with a new figure, saved.
- Parties (group 20, mobile): desktop 000227 `E3 CUSTOMER ONE` (9000000931), 000228 `E3 CUSTOMER TWO` (9000000932); web 100244, 100245 (same).
  Item F1GLD (F1's loose gold item, labour 550/g) used read-only.

---

### 1. Sales (Gold Tax Invoice: desktop 026, web SL)

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Sales | stock out, all tenders, old gold, order advance, balance due, print | measured | R2-E3 e00107aa: PASS (3 loose lines, cash; SL_DATA, SL_DETL, AC_DATA per account, ROJ_MEL, TAX_DATA, BILL_OS, MAIN_STOCK equal) | R2-E3 e00107aa: PASS after party, date, weight, rate, tax (GST 3% -> 5%), line changed + line added (new line takes the new date's rate 5,888 on both), cash -> card (CARD A/C), card -> UPI (BANK), UPI -> cheque (UPI row Ctrl+D: same `This Row Record will Removed permantley ?` and `Please Save This Voucher Then Effect....` on both), cheque -> cash, old gold added on a saved bill (linked URD 043 equal, `Old Gold Purchase Print... ?` on both), delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, linked URD removed, DELETE_DATA 4 rows on both), re-entry (00040 / 00049 reused, rows equal); middle line Ctrl+D = B362 (desktop keeps the money, known); **DIFF E3-01** old gold taken off a saved bill | R2-E3 |

#### The voucher (both apps)

E3 CUSTOMER ONE, 08/01; F1GLD loose 1 pc 2 g, 1 pc 3 g, 1 pc 1 g, rate filled from the day (5,842 = 63,500 x 92 %), labour 550/g; Net 38,352, GST 3 %
1,150.56, Total 39,503, Upi/Cash 39,503, Os 0 on both ([`E3-sl-s0-ready-desk.png`](../evidence/round2/E3-sl-s0-ready-desk.png), [`E3-sl-s0-ready-web.png`](../evidence/round2/E3-sl-s0-ready-web.png)). Desktop 026/00040, web SL/00049.
Reopen: desktop F1 beside Vch No (list starts on the newest, 00040), then the known NextImage box (`Cannot open database "NextImage"`, Continue) on
every reopen even of a loose bill (LAB-SETUP, known); web F1 on Voucher No.

#### Rows after each step (desktop 026/00040 vs web SL/00049)

| Step | Desktop | Web | Rows compared |
|---|---|---|---|
| 0 New | Save -> Print Menu (Exit) | `Saved — Voucher #49`, Print Menu | **equal** (SL_DATA, SL_DETL 3, ROJ_MEL 4, TAX_DATA 2, BILL_OS 1, MAIN_STOCK 3; AC_DATA per account equal: the web writes one sales leg per line (12,784 / 19,176 / 6,392), the lab desktop one leg 38,352 = July 2025 build day-book layout, no finding) |
| 1 Party -> E3 CUSTOMER TWO | Party Code 000228, Save, no question ([`E3-sl-s1-party-desk.png`](../evidence/round2/E3-sl-s1-party-desk.png)) | 100245, PUT 200 | **equal**: every AC_CODE / PARTY moved (SL, SL_DETL, AC_DATA, TAX_DATA, BILL_OS, MAIN_STOCK) |
| 2 Date -> 09/01 | ([`E3-sl-s2-date-desk.png`](../evidence/round2/E3-sl-s2-date-desk.png)) | 09/01/2027 | **equal**; VCH_DATE moved in all 7 tables on both; line rates stay 5,842 on both |
| 3 Weight line 2 3 -> 3.5 g | walk to row 3: Net 41,548 ([`E3-sl-s3-ready-desk.png`](../evidence/round2/E3-sl-s3-ready-desk.png)) | same, Net 41,548, Os 3,291 | **equal** (cash kept 39,503, Os 3,291 on both; ROJ_MEL gets the party row on both) |
| 4 Rate line 2 5,842 -> 6,000 | Net 42,101 ([`E3-sl-s4-ready-desk.png`](../evidence/round2/E3-sl-s4-ready-desk.png)) | 42,101 | **equal** |
| 5 Tax GST 3% -> GST 5% | tax cell: typed name -> tax help (TaxName / TaxPrc), GST 5% picked: 2,105.05, Total 44,206 ([`E3-sl-s5-tax-desk.png`](../evidence/round2/E3-sl-s5-tax-desk.png), [`E3-sl-s5-tax2-desk.png`](../evidence/round2/E3-sl-s5-tax2-desk.png)) | Tax select `GST 5%` ([`E3-sl-s5-ready-web.png`](../evidence/round2/E3-sl-s5-ready-web.png)) | **equal**: TAX_CODE 11, TAX_DATA 2 x 1,052.525, AC_DATA GST 2,105.05 |
| 6a Line 3 1 -> 1.5 g, line 4 added (F1GLD 1 pc 2 g) | line 4 rate 5,888 (09/01's), Net 58,173, GST 2,908.65, Total 61,082 ([`E3-sl-s6a-ready-desk.png`](../evidence/round2/E3-sl-s6a-ready-desk.png)) | same ([`E3-sl-s6a-ready-web.png`](../evidence/round2/E3-sl-s6a-ready-web.png)) | **equal** (4 lines) |
| 6b Line 2 (middle) removed, Ctrl+D | `This Row Record will Removed permantley ?` Yes -> `Please Save This Voucher Then Effect....`; row blanked, totals kept ([`E3-sl-s6b-removed-desk.png`](../evidence/round2/E3-sl-s6b-removed-desk.png)) | same question, totals at once 35,248 / 1,762.40 / 37,010 ([`E3-sl-s6b-ctrld-web.png`](../evidence/round2/E3-sl-s6b-ctrld-web.png)) | lines equal (3 lines; desktop SR_NO 1, 3, 4 / web 1, 2, 3); **header differs = B362 (known)**: desktop keeps NET 58,173 / TAX 2,908.65 / TOT 61,082, AC_DATA party / sales / GST and TAX_DATA follow. Desktop then reopened, row 1 walked with Enter, saved: totals right (35,248 / 1,762.40 / 37,010), all tables equal again |
| 7 Cash -> card | Upi/Cash 0, Card 37,010, Enter on the card name cell -> help BANK A/C / CARD A/C, CARD picked ([`E3-sl-s7-cardhelp-desk.png`](../evidence/round2/E3-sl-s7-cardhelp-desk.png)) | Cash 0, Card 37,010, help -> CARD | **equal**: SL_DATA CARD_AMT / CARD_AC, AC_DATA party Cr / CARD Dr 37,010; CARD_DATA 0 rows on both |
| 8 Card -> UPI | Card 0 (CARD A/C kept in the cell on both), F1 on the Upi cell opens the UPI panel (`TR_SALE.cs:18320`), AcCode 00075, UpiType / Id blank, Amt 37,010 ([`E3-sl-s8-upi3-desk.png`](../evidence/round2/E3-sl-s8-upi3-desk.png)) | `+ UPI row`, BANK, 37,010 | **equal**: UPI_DATA 1 row, SL_DATA UPI_AMT 37,010, AC_DATA BANK Dr 37,010 |
| 9 UPI -> cheque | UPI panel Ctrl+D: `This Row Record will Removed permantley ?` Yes -> `Please Save This Voucher Then Effect....` ([`E3-sl-s9-upiask-desk.png`](../evidence/round2/E3-sl-s9-upiask-desk.png)); Cheque 37,010, help (BANK A/C only) | UPI row Ctrl+D: same question (browser confirm) and the same `Please Save This Voucher Then Effect....` as a banner; Cheque 37,010, help -> BANK | **equal**: UPI_DATA 0 rows, SL_DATA CHQ_AMT / CHQ_AC, AC_DATA BANK Dr 37,010 |
| 10 Cheque -> cash | Cheque 0, Upi/Cash 37,010 | same | **equal** (CASH Dr 37,010) |
| 11 Old gold added | Old Gold Amt 1 + Enter opens `Gold URD Purchase` 043 (date opens on today 26/12/2026, retyped 09/01/2024; party, Sl Bil No 00040 / 026 filled), OG 1 pc 4 g touch 85 rate 6,400 = fine 3.400, 21,760; Save -> `Old Gold Purchase Print... ?` No; back on the bill 21,760 ([`E3-sl-s11-og1-desk.png`](../evidence/round2/E3-sl-s11-og1-desk.png), [`E3-sl-s11-og4-desk.png`](../evidence/round2/E3-sl-s11-og4-desk.png), [`E3-sl-s11-ogsave-desk.png`](../evidence/round2/E3-sl-s11-ogsave-desk.png)); Cash 15,250 | Old Gold ₹ 1 + Enter -> linked purchase window (date = bill date), same line; Done; Cash 15,250; Save -> `Old Gold Purchase Print... ? (043/00012) Yes No` ([`E3-sl-s11-og-web.png`](../evidence/round2/E3-sl-s11-og-web.png)) | **equal**: sale rows; URD desktop 043/00008 / web 043/00012: PR_DATA, PR_DETL (URD_RATE_TYPE equal now), AC_DATA party Cr / old gold Dr 21,760, ROJ_MEL 1, no MAIN_STOCK on either (desktop untagged URD line WthStk N) |
| 12 Old gold taken off | Old Gold Amt typed 0 + Enter, Cash 37,010, Save: bill OLD_GL_AMT 0 (OLD_GL 4.0 kept), Os 0, **URD 043/00008 stays posted** (party Cr 21,760) ([`E3-sl-s12-og0-desk.png`](../evidence/round2/E3-sl-s12-og0-desk.png)) | typing 0 in Old Gold ₹ is ignored (row read-only, from the purchase): saved with OLD_GL_AMT 21,760, Os **-21,760**, BILL_OS REC 58,770 and a party ROJ_MEL Cr 21,760 ([`E3-sl-s12-ready-web.png`](../evidence/round2/E3-sl-s12-ready-web.png)). The web's own way, `Remove Old Gold purchase` (×) + Save, **deletes URD 043/00012** (PR_DATA, PR_DETL, AC_DATA gone; DELETE_DATA 2 rows) with no question ([`E3-sl-s12b-ogx-web.png`](../evidence/round2/E3-sl-s12b-ogx-web.png)) | **differs = E3-01** (below) |
| 13 Delete | `Are You Sure To Delete This Voucher now?` Yes -> `Delete Success.` ([`E3-sl-s13-delask-desk.png`](../evidence/round2/E3-sl-s13-delask-desk.png), [`E3-sl-s13-deleted-desk.png`](../evidence/round2/E3-sl-s13-deleted-desk.png)) | (old gold re-added first, 043/00012) same question -> DELETE 200, form clears on 00049 ([`E3-sl-s13-deleted-web.png`](../evidence/round2/E3-sl-s13-deleted-web.png)) | **equal**: every row of the bill gone on both (8 tables); the linked URD deleted with it on both (desktop although the bill's Old Gold Amt was 0); DELETE_DATA 4 rows (SR 0..3) on both, **none for the URD on either** |
| 14 Enter again | the same keys: number **00040** reused ([`E3-sl-s14-ready-desk.png`](../evidence/round2/E3-sl-s14-ready-desk.png)) | number **00049** reused | **equal** to each other and to step 0 |

Desktop refusals / questions seen: tax help on an unknown tax name; card / cheque account helps (2 / 1 accounts); row and UPI-row removal
questions; URD print question; delete question. All with the same texts on the web (browser confirms or banners).

#### Findings

##### E3-01 [B] Sales: old gold taken off a saved bill — the desktop zeroes the bill and keeps the URD purchase; the web keeps the bill's old gold, or deletes the purchase
- Severity: medium (party balance and bill outstanding depend on the path; no wrong figure inside one voucher).
- Scenario: Sales 026 / SL, E3 CUSTOMER TWO, bill 37,010 paid 15,250 cash + old gold 21,760 (linked URD 043: OG 1 pc 4 g, touch 85, 6,400).
  Reopen the saved bill and take the old gold off.
- Desktop (NextDm Jul 2025): Old Gold Amt cell typed 0 + Enter is accepted (case 9 does nothing for 0, `TR_SALE.cs:18757-18760`); Cash typed
  37,010; Save. SL_DATA OLD_GL_AMT 0 (OLD_GL 4.000 stays), BILL_OS 0 / REC 37,010. **URD 043/00008 is untouched** (PR_DATA, PR_DETL, AC_DATA
  party Cr 21,760 / 00010 Dr 21,760), still linked by SL_BILL_NO 00040: the party now has 21,760 on credit from the purchase. The URD can only be
  removed in Purchase or by deleting the bill (`TR_SALE.cs:16159-16176` deletes it with the bill even when the amount was 0, seen in step 13).
- Web: Old Gold ₹ typed 0 is silently ignored (stays 21,760, `apps/web/app/(app)/txn/sales/page.tsx` row read-only from the linked purchase);
  if the operator saves after changing Cash to 37,010 the bill is stored with OLD_GL_AMT 21,760, Os -21,760 (BILL_OS REC 58,770, extra party
  ROJ_MEL Cr 21,760) without a warning. The web's own button `Remove Old Gold purchase` (×) + Save deletes URD 043/00012 at once, no question
  (DELETE_DATA 2 rows), party credit 21,760 gone.
- End state for the same intent: desktop party AC_DATA Dr 37,010 / Cr 37,010 + URD Cr 21,760 (party owed 21,760, metal in the books); web (×)
  party Dr 37,010 / Cr 37,010, no URD (no metal bought).
- Evidence: [`E3-sl-s12-open-desk.png`](../evidence/round2/E3-sl-s12-open-desk.png), [`E3-sl-s12-og0-desk.png`](../evidence/round2/E3-sl-s12-og0-desk.png), [`E3-sl-s12-ready-desk.png`](../evidence/round2/E3-sl-s12-ready-desk.png), [`E3-sl-s12-ready-web.png`](../evidence/round2/E3-sl-s12-ready-web.png), [`E3-sl-s12-saved-web.png`](../evidence/round2/E3-sl-s12-saved-web.png),
  [`E3-sl-s12b-ogx-web.png`](../evidence/round2/E3-sl-s12b-ogx-web.png), [`E3-sl-s12b-saved-web.png`](../evidence/round2/E3-sl-s12b-saved-web.png); snaps `sl-s12-d.json` / `sl-s12-w.json`, `og-s12-d.json` / `og-s12-w.json`.
- Edition check: Gold Tax Invoice is a T book (Lite); the linked URD path is the T-book branch (`TR_SALE.cs:18760-18797`).
- Needed: decide (Mac / owner): either (a) as the desktop — a 0 in Old Gold ₹ is taken, the bill stores OLD_GL_AMT 0 and its Os is worked
  without it, the linked purchase stays (and is still deleted with the bill); or (b) keep the web's × but ask before deleting a stored purchase
  (e.g. the desktop delete question `Are You Sure To Delete This Voucher now?` naming 043/nnnnn) and record it in desktop-adaptations.md next to
  "Several linked old-gold purchases per sale (WP-T3G)". In both cases a typed 0 must not be silently ignored when the bill then saves with a
  negative Os. Why: the old gold either was or was not bought from the customer; the counter must see which, and the party balance must follow.
- Fix hint: `apps/web/app/(app)/txn/sales/page.tsx` (Old Gold ₹ row / Remove button), `apps/api/src/modules/sales/linkedOldPurchaseSale.ts`.
- How to verify: the scenario above; (a) after Save the URD stays, SL_DATA OLD_GL_AMT 0, BILL_OS REC 37,010; (b) × asks first, No keeps the URD.
- Plan check: desktop-adaptations "Several linked old-gold purchases per sale (WP-T3G)" and "Linked purchase in one transaction" cover adding
  and the delete with the bill, not taking one off a saved bill; SAL-165 / SAL-469 (owner decision 2B) record the linked dialog only; SAL-647
  (delete with the bill) is SAME and stays. Proposed plan-row text: "Sales: old gold taken off a saved bill — desktop accepts Old Gold Amt 0 and
  keeps the linked URD (party stays credited), web ignores a typed 0 (bill saved with Os -21,760) and its × deletes the URD without a question;
  lab E3 026/00040 + 043/00008 vs SL/00049 + 043/00012."

##### Notes (no finding)
- B362 still reproduces on 026/00040 (step 6b): desktop keeps the removed line's money until a line is walked; web corrects at once (U320).
- The desktop deletes the linked URD with the bill and writes DELETE_DATA only for the bill (4 rows); the web the same (DELETE_DATA for the URD
  only when it is removed by its own ×).
- Desktop keyboard: `%` in a typed tax name is the Alt key for the driver (lab tooling), not a desktop behaviour.
- Web: the totals panel shows `Upi / Cash Amt : 37010.00 / 0.00` with a UPI row; the desktop shows the UPI figure in the left cell. Same values.

---

### F1 list look after #641 (Mac request): F1 in Cash/Bank and Contra, then Enter

| App | Cash Received | Contra |
|---|---|---|
| Desktop | F1 in Vch No of a new voucher (00010): list window `DataCare HD Help` with VchNo, VchDate, PartyName, Address, VchDesc, User, RecAmt, KsrAmt, rows in number order, **cursor on the newest 00009** (F1 CUSTOMER ONE 5,000); Enter opens 00009, cursor in Vch Date (selected) ([`E3-f1-crc-list-desk.png`](../evidence/round2/E3-f1-crc-list-desk.png), [`E3-f1-crc-enter-desk.png`](../evidence/round2/E3-f1-crc-enter-desk.png)) | see Contra section |
| Web | F1 in Voucher No of a new voucher (00017): the same columns in the same order, number order, **selected the newest 00016** (F1 CUSTOMER ONE 5,000); Enter opens 00016, focus in Voucher date ([`E3-f1-crc-list-web.png`](../evidence/round2/E3-f1-crc-list-web.png), [`E3-f1-crc-enter-web.png`](../evidence/round2/E3-f1-crc-enter-web.png)) | F1 on new 00014: columns VchNo, VchDate, PartyName, VchDesc, User, CrAmt, DrAmt, one row per leg, selected the newest 00013 (CASH ON HAND leg); Enter opens 00013, focus in Voucher date ([`E3-f1-con-list-web.png`](../evidence/round2/E3-f1-con-list-web.png), [`E3-f1-con-enter-web.png`](../evidence/round2/E3-f1-con-enter-web.png)) |

Result: **SAME** for Cash Received (U381/U38x list fix of #641 holds). Contra desktop side below.

---

### 2. Cash and Bank (Cash Received 001 / RCT, Bank Received 005 / BKR, Cash Payment 002 / PAY, Bank Payment 010 / BKP)

#### Results-sheet lines

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Cash Received | party balance, cash book, Cash Bank | measured | R2-E3 e00107aa: PASS (one line, 5,000; CASH_DATA, AC_DATA, ROJ_MEL equal) | R2-E3 e00107aa: PASS after party, date, amount, line 1 typed over + line 2 added, last line removed, two lines added (Enter on Kasar of the last row = new row on both), middle line removed (`This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....` on both; removed at the save, SR_NO 1, 3 kept on both), delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, DELETE_DATA SR 1 and 3 on both), re-entry (00010 / 00017 reused); F1 list after #641 SAME; low **E3-02** (hidden CLR_DATE of a cash line after a date change) | R2-E3 |
| Transaction | Bank Received | party balance, bank book, Bank Recon, Cash Bank | measured | R2-E3 e00107aa: PASS (chq 111111, bank name, clearing = voucher date, 7,000) | R2-E3 e00107aa: PASS after party, date (clearing date stays as typed on both), amount + chq no, two lines added (chq 333333 / 444444), middle removed (same texts), delete (DELETE_DATA SR 1, 3 on both), re-entry (00009 / 00011 reused) | R2-E3 |
| Transaction | Cash Payment | party balance, cash book | measured | R2-E3 e00107aa: PASS (three lines 1,000 / 2,000 / 3,000) | R2-E3 e00107aa: PASS after party of line 1, date, amount of line 3, middle removed, delete (DELETE_DATA SR 1, 3 on both), re-entry (00008 / 00008 reused); E3-02 as Cash Received | R2-E3 |
| Transaction | Bank Payment | party balance, bank book, Bank Recon | measured | R2-E3 e00107aa: PASS (three lines with chq 555555 / 666666 / 777777) | R2-E3 e00107aa: PASS after party of line 1, date, amount of line 3, middle removed, delete (DELETE_DATA SR 1, 3), re-entry (00010 / 00014 reused) | R2-E3 |

#### Rows after each step (CASH_DATA, AC_DATA, ROJ_MEL_DATA, BILL_OS_DATA; BOOK_NAME `CASH REC` / `RECEIPT` etc. = book names, not compared)

| Menu (desk / web) | Step | Result |
|---|---|---|
| Cash Received 001/00010 / RCT/00017 | 0 new E3 CUSTOMER ONE 5,000 (10/01) | equal (desktop checked on its re-entry, identical keys) |
| | 1 party -> TWO | equal |
| | 2 date -> 11/01 | equal except **CASH_DATA.CLR_DATE**: desktop keeps 10/01, web 11/01 (E3-02) |
| | 3 amount 6,000 | equal |
| | 4 line 1 typed over (ONE 2,000) + line 2 (TWO 3,000) | equal (desktop: after a reopen a one-line voucher shows no row 2; clicking below row 1 left row 1 current and the typing replaced it, the same keys on the web) |
| | 5 line 2 (last) Ctrl+D | equal (desktop removes cash lines for real at the save; no kept money as in B362) |
| | 6 lines 2 and 3 added (TWO 3,000, ONE 4,000) | equal |
| | 7 line 2 (middle) Ctrl+D | equal (2 lines, SR_NO 1 and 3 on both; AC_DATA 4 legs, ROJ_MEL 2) ([`E3-crc-s7-removed-desk.png`](../evidence/round2/E3-crc-s7-removed-desk.png), [`E3-crc-s7-ctrld-web.png`](../evidence/round2/E3-crc-s7-ctrld-web.png)) |
| | 8 delete | equal (all rows gone; DELETE_DATA SR 1, 3 on both) ([`E3-crc-s8-ask-desk.png`](../evidence/round2/E3-crc-s8-ask-desk.png), [`E3-crc-s8-deleted-web.png`](../evidence/round2/E3-crc-s8-deleted-web.png)) |
| | 9 enter again | equal; number reused on both |
| Bank Received 005/00009 / BKR/00011 | 0 .. 7 as above with chq / clearing | equal at every step (CLR_DATE equal in value; the web stores it as a UTC timestamp) |
| Cash Payment 002/00008 / PAY/00008 | 0 new (3 lines), 1 party, 2 date, 3 amount, 4 middle removed, 5 delete, 6 re-entry | equal at every step (CLR_DATE as E3-02) |
| Bank Payment 010/00010 / BKP/00014 | same steps | equal at every step |

Desktop questions seen: row removal, delete; no refusal. Web: the same texts as browser dialogs. Desktop Enter order in Bank books: AcCode -> It
Desc -> Bank Name -> Chq Ac Name -> Chq No -> Clearing Dt -> Amount -> Charges -> Kasar (my first desktop keys typed the cheque number into Bank
Name, corrected before the save; BANK_NAME `111111` kept on both on purpose).

Web note: on `/txn/receipt` (Cash Received) with Mode switched to BANK the save is refused with the developer text `a bank receipt in book RCT
needs the bank account it is paid into` (POST 400); the Bank Received menu (`/txn/receipt?mode=BANK`, book BKR) works. Mode box = recorded web
change (CRC-002); the text is English developer wording (low, plan row U2xx/U228 style) — mentioned, not filed.

#### Findings

##### E3-02 [B, low] Cash Received / Cash Payment: after a date change the web moves the hidden clearing date of cash lines, the desktop keeps the first one
- Severity: low (hidden column in a cash book; no ledger or Cash Bank figure moved in the lab).
- Scenario: Cash Received 001 / RCT, one line E3 CUSTOMER ONE 5,000 on 10/01; reopen, Vch Date 11/01, Save. Same on Cash Payment (14/01 -> 15/01).
- Desktop: CASH_DATA.CLR_DATE stays 10/01/2024 (the hidden Clearing Dt cell of the row is filled when the row is made, `TR_CASH.cs:1781-1794`
  column hidden in a cash book; saved from the cell). Bank books: the typed clearing date stays on both apps (equal).
- Web: CLR_DATE becomes the new voucher date (11/01/2027) on cash books.
- Evidence: snaps `crc-s2-d.json` / `crc-s2-w.json`, `cpy-s2-d.json` / `cpy-s2-w.json`.
- Needed: keep the row's clearing date on a cash line as the desktop does, or record that the web writes the voucher date for cash books
  (hidden, never shown). Why: only a report that reads CLR_DATE for cash lines would see it.
- Plan check: CRC-029 (columns hidden in a cash book) does not say what is stored. Proposed plan-row text: "Cash book line CLR_DATE after a date
  change: desktop keeps the first date, web the new voucher date (lab E3 001/00010 vs RCT/00017)."

---

### 3. Contra (Contra Entry: desktop 017, web CON)

F1 look (desktop): F1 in Vch No of new 00012 -> list VchNo, VchDate, PartyName, VchDesc, User, CrAmt, DrAmt, one row per leg, cursor on the newest
00011 (CASH ON HAND leg); Enter opens 00011, cursor in Vch Date ([`E3-f1-con-list-desk.png`](../evidence/round2/E3-f1-con-list-desk.png), [`E3-f1-con-enter-desk.png`](../evidence/round2/E3-f1-con-enter-desk.png)). Web the same
([`E3-f1-con-list-web.png`](../evidence/round2/E3-f1-con-list-web.png), [`E3-f1-con-enter-web.png`](../evidence/round2/E3-f1-con-enter-web.png)). **SAME.**

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Contra Entry | cash and bank books, Cash Bank | measured | R2-E3 e00107aa: PASS (DR BANK 6,000 / CR CASH 6,000, narration; AC_DATA, ROJ_MEL, CONTRA_DATA equal) | R2-E3 e00107aa: PASS after date, both amounts, a third row added (row 3 takes CR on both, CON-021), F1 list after #641 SAME, delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, DELETE_DATA SR 1, 2 on both), re-entry (00012 / 00014 reused, CONTRA_DATA equal); middle row removed: **E3-03** (desktop saves an unbalanced voucher, web refuses with the desktop's own text; web right) | R2-E3 |

#### Rows after each step (desktop 017/00012 vs web CON/00014; AC_DATA, ROJ_MEL_DATA)

| Step | Desktop | Web | Result |
|---|---|---|---|
| 0 New 13/01: DR 00075 BANK 6,000 `E3 CASH TO BANK`, CR 00001 CASH 6,000 ([`E3-con-s0-ready-desk.png`](../evidence/round2/E3-con-s0-ready-desk.png)) | Save -> Print Menu | POST 201 | equal |
| 1 Date -> 14/01 | | | equal |
| 2 Amounts 6,500 / 6,500 | ([`E3-con-s2-desk.png`](../evidence/round2/E3-con-s2-desk.png)) | | equal |
| 3 Row 1 7,500, row 3 CR CASH 1,000 `E3 ROW THREE` | desktop row 3 side copies CR (TR_CONTRA.cs:1536-1543); typing `D` in the side cell does nothing (only row 1 is typed) ([`E3-con-s3-ready-desk.png`](../evidence/round2/E3-con-s3-ready-desk.png)) | row 3 CR (read-only) | equal (bank Dr in two legs 6,500 + 1,000 on both) |
| 4 Row 2 (middle, CR CASH 6,500) Ctrl+D, Save | `This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....`; totals stay **7,500 / 7,500** ([`E3-con-s4-removed-desk.png`](../evidence/round2/E3-con-s4-removed-desk.png)); Save **accepted** (Print Menu): AC_DATA CASH Cr 1,000 / BANK Dr 1,000 | same question and message; totals at once 7,500 / 1,000; Save **refused** `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....` (PUT 400) ([`E3-con-s4-ctrld-web.png`](../evidence/round2/E3-con-s4-ctrld-web.png), [`E3-con-s4-saved-web.png`](../evidence/round2/E3-con-s4-saved-web.png)) | **differs = E3-03**; after row 1 typed 1,000 the web saved and equals the desktop (1,000 / 1,000) |
| 5 Delete | `Are You Sure To Delete This Voucher now?` -> `Delete Success.`; DELETE_DATA SR 1 (00001), 2 (00075) | same; DELETE_DATA SR 1 CASH, 2 BANK | equal |
| 6 Enter again | 00012 reused ([`E3-con-s6-ready-desk.png`](../evidence/round2/E3-con-s6-ready-desk.png)) | 00014 reused | equal (AC_DATA, ROJ_MEL, CONTRA_DATA) |

#### Findings

##### E3-03 [B, desktop defect; record] Contra: a row removed with Ctrl+D leaves the desktop totals equal, so an unbalanced voucher is saved; the web refuses with the desktop text
- Severity: medium on the desktop (the voucher's row 1 shows 7,500 while 1,000 is posted); none on the web (web right).
- Scenario: Contra 017 / CON: DR BANK 7,500; CR CASH 6,500; CR CASH 1,000 saved; reopen (F1, Enter), click row 2, Ctrl+D, Yes, OK, Save.
- Desktop: totals label stays 7,500 / 7,500 (the Ctrl+D handler clears the row and shows `Please Save This Voucher Then Effect....` without
  working the totals, same as B362 / E2-01); the save check `...Cr Value and Dr Value is not same....` (`TR_CONTRA.cs:2692-2696`) reads those
  totals and passes; the writer posts one pair per CR row (`TR_CONTRA.cs:2760-2865`): CASH Cr 1,000 / BANK Dr 1,000. Row 1's 7,500 is lost
  silently.
- Web: totals 7,500 / 1,000 at once; Save refused with the same text (CON-050); after typing row 1 = 1,000 the save equals the desktop.
- Evidence: [`E3-con-s4-removed-desk.png`](../evidence/round2/E3-con-s4-removed-desk.png), [`E3-con-s4-save-desk.png`](../evidence/round2/E3-con-s4-save-desk.png), [`E3-con-s4-ctrld-web.png`](../evidence/round2/E3-con-s4-ctrld-web.png), [`E3-con-s4-saved-web.png`](../evidence/round2/E3-con-s4-saved-web.png); snaps `con-s4-d.json` / `con-s4-w.json`.
- Needed: nothing on the web. Proposed: add Contra to the desktop-adaptations line "Sales Return, a returned row that is removed (U320)"
  (web corrects at once). Proposed plan-row text: "Contra Ctrl+D on a row: desktop keeps the totals and saves an unbalanced voucher, posting
  only the remaining CR rows (TR_CONTRA.cs:2692, :2760); web refuses `...Cr Value and Dr Value is not same....` (decided as U320); lab E3
  017/00012 vs CON/00014."

---

### 4. Fine Jv (Fine Jv Entry: desktop 078, web FJV; Item Type Gold)

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| ExtraTran | Fine Jv Entry | fine balance of both parties; Ledger Report in fine | measured | R2-E3 e00107aa: PASS (DR E3 CUSTOMER ONE 2.000 / CR TWO 2.000, `E3 FJV GOLD`; AC_DATA FINE_WT / SIGN / IT_TYPE G, ROJ_MEL equal) | R2-E3 e00107aa: PASS after both parties swapped, date, fine 2.000 -> 2.500, row 3 added (CR, 0.500, row 1 3.000), delete (`Are You Sure To Delete This Voucher now?` -> desktop box / web banner `Delete Success.`, DELETE_DATA SR 1, 2 on both), re-entry (00009 / 00011 reused); middle row removed = **E3-03** (desktop saves 3.000 vs 0.500 and posts 0.500; web refuses `You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....`) | R2-E3 |

#### Rows after each step (desktop 078/00009 vs web FJV/00011; AC_DATA, ROJ_MEL_DATA)

| Step | Result |
|---|---|
| 0 New 13/01 ([`E3-fjv-s0-ready-desk.png`](../evidence/round2/E3-fjv-s0-ready-desk.png), [`E3-fjv-s0-ready-web.png`](../evidence/round2/E3-fjv-s0-ready-web.png)) | equal (2 legs, SIGN + / -, FINE_WT 2.000, IT_TYPE G) |
| 1 Row 1 party -> TWO, row 2 -> ONE ([`E3-fjv-s1-desk.png`](../evidence/round2/E3-fjv-s1-desk.png)) | equal (signs follow the rows on both) |
| 2 Date -> 14/01 | equal |
| 3 Fine 2.500 / 2.500 | equal |
| 4 Row 1 3.000, row 3 CR ONE 0.500 `E3 ROW THREE` ([`E3-fjv-s4-desk.png`](../evidence/round2/E3-fjv-s4-desk.png)) | equal (4 legs: 2.500 + 0.500 pairs on both) |
| 5 Row 2 (middle) Ctrl+D, Save | **differs = E3-03**: desktop totals stay 3.000 / 3.000, Save accepted, posts the 0.500 pair only, reopen shows row 1 **0.500** ([`E3-fjv-s5-removed-desk.png`](../evidence/round2/E3-fjv-s5-removed-desk.png), [`E3-fjv-s5-reopen-desk.png`](../evidence/round2/E3-fjv-s5-reopen-desk.png)); web totals 3.000 / 0.500, Save refused with the desktop text ([`E3-fjv-s5-ctrld-web.png`](../evidence/round2/E3-fjv-s5-ctrld-web.png), [`E3-fjv-s5-saved-web.png`](../evidence/round2/E3-fjv-s5-saved-web.png)); after row 1 = 0.500 the web saved = desktop |
| 6 Delete | equal (DELETE_DATA SR 1, 2) ([`E3-fjv-s6-deleted-web.png`](../evidence/round2/E3-fjv-s6-deleted-web.png)) |
| 7 Enter again | equal; numbers reused ([`E3-fjv-s7-ready-desk.png`](../evidence/round2/E3-fjv-s7-ready-desk.png)) |

E3-03 extends to Fine Jv (same handler pattern, desktop `TR_FINE_JV`; the reopened voucher silently shows 0.500 in row 1 where 3.000 was typed).

---

### 5. Party Opening (Master > Party Opening; desktop TR_AC_OPBL, web /txn/ac-opbl), E3 CUSTOMER ONE

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Master | Party Opening | the party's opening in Ledger and Balance, bill-wise opening | measured | R2-E3 e00107aa: PASS (bill rows 1 A 1,000 D, 2 A 2,000 D, 3 G GrWt 1 touch 100 = fine 1.000 D; OP_DATA 3,000 D / gold 1.000 D, OP_DETL 3 rows equal; the same Enter walk VchNo > VchDate > BillNo > Days > Item Name > ItType > GrWt .. Amount > Cr/Dr on both) | R2-E3 e00107aa: PASS after a row's date (31/03 -> 15/03), gross weight 1 -> 1.5 (NetWt and fine stay 1.000 on both), amount 1,000 -> 1,500, sign D -> C (OP_AMT 500 C), a row added (OP_AMT 0), a blank amount refused with the same text `Please Insert Gold fine or Silver fine or Net Amount and try...` on both, delete (`Are You Sure To Delete This Record now?` -> `Delete Success.`; DELETE_DATA one row on both), re-entry equal; middle row removal: desktop has no key (recorded WEB-CHANGE POP-027), web Ctrl+D removes it **without the removal question** the other web grids ask (note) | R2-E3 |

#### Rows after each step (OP_DATA, OP_DETL of 000227 / 100244)

| Step | Result |
|---|---|
| 0 New ([`E3-pop-s0-ready-desk.png`](../evidence/round2/E3-pop-s0-ready-desk.png)) | equal |
| 1 Row 2 date 15/03 ([`E3-pop-s1-desk.png`](../evidence/round2/E3-pop-s1-desk.png)) | equal (VchDate 2023-03-15 / 2026-03-15) |
| 2 Row 3 GrWt 1.5 | equal (GWT 1.5, NWT 1.0, fine 1.0 on both: the net weight is not worked again from a changed gross on either) |
| 3 Row 1 amount 1,500 | equal (OP_AMT 3,500 D) |
| 4 Row 2 Cr/Dr C | equal (OP_AMT 500 C) |
| 5a Row 4 A 500 D added | equal (OP_AMT 0 C, 4 rows) |
| 5 Row 2 amount blanked, Save | **same refusal** on both: `Please Insert Gold fine or Silver fine or Net Amount and try...` ([`E3-pop-s5-blank-desk.png`](../evidence/round2/E3-pop-s5-blank-desk.png), [`E3-pop-s5-saved-web.png`](../evidence/round2/E3-pop-s5-saved-web.png)); nothing saved |
| 5b Row 2 removed | desktop: no key (Ctrl+D does nothing, POP-027); web Ctrl+D: row gone, no question, saved OP_AMT 2,000 D (web only, recorded) |
| 6 Delete | equal texts; desktop DELETE_DATA 1 row (gold 1.000, amount 0 at that moment), web 1 row (gold 1.000, amount 2,000 at that moment) |
| 7 Enter again | equal |

Desktop messages met while walking (same on the web where tested): `Please insert ItmType  G = Gold S = Silver Or A = Amount and try`
([`E3-pop-itype-msg-desk.png`](../evidence/round2/E3-pop-itype-msg-desk.png)), `Please Enter C or D and Try Again...` ([`E3-pop-msg2-desk.png`](../evidence/round2/E3-pop-msg2-desk.png)).

**Lab incidents (mine, desktop Party Opening, no money moved):** (1) my first walk pressed Enter past the grid onto Save: a zero opening
row for E3 CUSTOMER ONE was saved, then a blank Enter in Party Code opened the account help and picked its first row 00070 ACCOUNTS FEES A/C;
later two saves while that account was loaded wrote **OP_DATA 00070 with all zero amounts** (sign C). Left as it is (zero, read-only rule; it
may also have existed before). (2) After the E3 opening went to 0 it left the balance list; my double click on list row 6 then opened **F1
CUSTOMER ONE** and Save re-saved its opening **unchanged** (OP_DATA 000222: 30,000 D, gold 4.000 D, checked after). Typing in the Party Code box
after a Save did not reach the box on this desktop; only a fresh form or the balance list loads a party (lab driver quirk).

---

### 6. Sales Return (Credit Note: desktop 346, web 346), return of the re-entered sale 026/00040 / SL/00049

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Sales Return | piece back in stock, refund or balance, tax taken back | measured | R2-E3 e00107aa: PASS (import of the 3-line bill: `All Sales Tag In This Voucher Import?` Yes on both; Net 38,352, GST 1,150.56, Total 39,503, Os 39,503; SL_DATA, SL_DETL_RTN 3, AC_DATA per account, ROJ_MEL, TAX_DATA 2, MAIN_STOCK + 3 equal) | R2-E3 e00107aa: PASS after weight of row 2 (3 -> 2.5 g; labour amount 1,650 kept on both, Net 35,431), rate of row 2 (6,000, Net 35,826), tax GST 3% -> 5% (1,791.30), date 15/01 -> 14/01, delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, all rows gone, DELETE_DATA 1 row SR 0 on both), re-entry (00014 / 00006 reused, rows equal); middle row Ctrl+D = U320 (decided, still reproduces with the details below); still F3-04 (loose line ITM_FINE / KR_FINE 0 desk / fine web) | R2-E3 |

#### Rows after each step (desktop 346/00014 vs web 346/00006)

| Step | Result |
|---|---|
| 0 Import ([`E3-srt-s0-ask2-desk.png`](../evidence/round2/E3-srt-s0-ask2-desk.png), [`E3-srt-s0-imported-desk.png`](../evidence/round2/E3-srt-s0-imported-desk.png), [`E3-srt-s0-saved-web.png`](../evidence/round2/E3-srt-s0-saved-web.png)) | equal except **F3-04 still** (SL_DETL_RTN.ITM_FINE and MAIN_STOCK ITM_FINE / KR_FINE: desktop 0, web 2.000 / 3.000 / 1.000) and SL_DATA flag columns the desktop fills `N` / `Y` / `W` (ACK_NO, CARD_ADJ, IRN_NO, MOB_ENTRY_SAVE, ORNA_ISU, RATE_UNFIX, RE_TRFR, WHOUT_COMM_BILL) where the web credit note leaves them blank (no posting or report effect seen; note) |
| 1 Row 2 GrWt 2.5 ([`E3-srt-s1-ready-desk.png`](../evidence/round2/E3-srt-s1-ready-desk.png)) | equal (Net 35,431, GST 1,062.93, Total 36,494) |
| 2 Row 2 rate 6,000 ([`E3-srt-s2-ready-desk.png`](../evidence/round2/E3-srt-s2-ready-desk.png)) | equal (35,826 / 1,074.78 / 36,901) |
| 3 Tax GST 5% (desktop: the typed name matched, no help) ([`E3-srt-s3-help-desk.png`](../evidence/round2/E3-srt-s3-help-desk.png)) | equal (1,791.30, Total 37,617) |
| 4 Row 2 Ctrl+D | U320 (decided): desktop `This Row Record will Removed permantley ?` -> `Please Save This Voucher Then Effect....`; saved: lines and the SALES legs follow (19,176) but the header stays 35,826 / 1,791.30 / 37,617 and the GST legs and TAX_DATA keep **1,791.30**, so the party is credited 20,967.30 instead of 20,134.80 ([`E3-srt-s4-removed-desk.png`](../evidence/round2/E3-srt-s4-removed-desk.png)); web 19,176 / 958.80 / 20,135 at once. After a walk of row 1 the desktop saved 20,134.80 = web |
| 5 Date 14/01 | equal (VCH_DATE moved in SL_DATA, AC_DATA, MAIN_STOCK) |
| 6 Delete | equal ([`E3-srt-s6-deleted-desk.png`](../evidence/round2/E3-srt-s6-deleted-desk.png), [`E3-srt-s6-deleted-web.png`](../evidence/round2/E3-srt-s6-deleted-web.png)) |
| 7 Enter again | equal (00014 / 00006 reused) |

Desktop notes: after the date Enter goes straight to Party Code (an extra Enter on the blank box opens the account help; its first row ACCOUNTS FEES
A/C was picked once by my keys and retyped before anything was saved). Sale Bill Enter on a typed number opens the bill help (VchNo, VchDate,
PartyName, Book, BillAmt) when it is not unique; the web has Orig Book + Orig Bill No + Import.

---

### 7. Sales Order (desktop 020, web SOR)

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Sales Order | Order Report, advance in the party ledger, SL_ORD_ADJ | measured | R2-E3 e00107aa: PASS (E3 CUSTOMER ONE, F1GLD 1 pc 5 g, RtFix N, rate 0 on both, advance Upi/Cash 5,000; SL_ORD_DATA, SL_ORD_DETL, SL_ORD_ADJ, AC_DATA, ROJ_MEL equal) | R2-E3 e00107aa: PASS after party (all legs and SL_ORD_ADJ moved), date, gross 5 -> 6 g, advance raised 5,000 -> 8,000, advance cash -> card (CARD A/C help on both; AC_DATA CARD Dr 8,000), delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, all rows gone incl. SL_ORD_ADJ, DELETE_DATA 1 row SR 0 on both), re-entry (00016 / 00017 reused). Not run: line added / middle line removed (my desktop keys stuck on the DelDate cell of a reopened order; cancelled, nothing saved). **E3-04** (web: a line without item code is saved) | R2-E3 |

#### Rows after each step (desktop 020/00016 vs web SOR/00017)

| Step | Result |
|---|---|
| 0 New 12/01 ([`E3-sor-s0-ready-desk.png`](../evidence/round2/E3-sor-s0-ready-desk.png), [`E3-sor-s0-ready-web.png`](../evidence/round2/E3-sor-s0-ready-web.png)) | equal after E3-04 was corrected on the web (my first web order line had no item, see E3-04; set to F1GLD by an Update); SL_ORD_DATA.CARD_ADJ `N` / blank (note) |
| 1 Party -> TWO | equal |
| 2 Date -> 13/01 | equal |
| 3 Gross 6 g ([`E3-sor-s3-desk.png`](../evidence/round2/E3-sor-s3-desk.png)) | equal (GWT / NWT / FINE / KR_NET_WT 6) |
| 4 Advance 8,000 cash | equal |
| 5 Advance cash -> card ([`E3-sor-s5-cardhelp-desk.png`](../evidence/round2/E3-sor-s5-cardhelp-desk.png), [`E3-sor-s5-ready-desk.png`](../evidence/round2/E3-sor-s5-ready-desk.png)) | equal (CARD_AC 00040 / CARD, AC_DATA party Cr / CARD Dr 8,000). Web text when the card account is missing: `Please Select Card Bank Account And Try Because Card Amt <> 0......` (my first try) |
| 7 Delete ([`E3-sor-s7-ask-desk.png`](../evidence/round2/E3-sor-s7-ask-desk.png), [`E3-sor-s7-deleted-web.png`](../evidence/round2/E3-sor-s7-deleted-web.png)) | equal |
| 8 Enter again ([`E3-sor-s8-ready-desk.png`](../evidence/round2/E3-sor-s8-ready-desk.png)) | equal |

Desktop note: on a reopened order the DelDate cell holds the cursor until a date is typed (on a new order a blank DelDate is passed); my typed
date went in garbled (`33/10/1202`) and the edit was cancelled — lab keying, not compared.

#### Findings

##### E3-04 [B, low-medium] Sales Order: Enter on a blank Item code moves on and the order is saved with a line that has no item
- Severity: low-medium (an order line without item: SL_ORD_DETL.IT_CODE, IT_TYPE, PR_CODE, RATE_TYPE blank; the delivery sale and Order Report
  then have no item for it).
- Scenario (web): Sales Order SOR, new, date 12/01/2027, party 100244, Enter to Tag item 1 (blank) -> Enter -> **Item code 1 left blank** ->
  Enter goes to Design item 1, ... Gross 5, advance 5,000, Save -> `Saved`, POST 201; SOR/00017 SL_ORD_DETL row 1 IT_CODE '' (snap
  `sor-s8-w.json` before the correction; [`E3-sor-s0-saved-web.png`](../evidence/round2/E3-sor-s0-saved-web.png)).
- Desktop: Enter on a blank or unknown ItCode looks the code up and opens the item help (`TR_SALE_ORD.cs:7764-7790`, ITEM_MAST ordered by
  name); the cursor does not leave ItCode without an item; and the save writes a row only when ItCode is filled or an amount is not 0
  (`TR_SALE_ORD.cs:9190`), so a blank-item 0-amount row is never stored.
- Needed: Enter on a blank Item code opens the item help as on the desktop (SOR-053 help exists), and the save drops (or refuses) a line with
  no item and no amount, as `:9190`. Why: an order without the ordered item cannot be delivered or reported.
- Fix hint: `apps/web/components/SalesOrderItemGrid.tsx` (ItCode Enter), `apps/api/src/modules/sales/salesOrder*.ts` (line filter).
- How to verify: the scenario above: Enter on blank Item code opens the help; saving such a line stores no SL_ORD_DETL row for it.
- Plan check: SOR-040 (TagNo blank Enter moves to ItCode) and SOR-053 (ItCode help) are SAME but do not cover a blank ItCode Enter.
  Proposed plan-row text: "Sales Order: blank Item code Enter moves on and the line saves with no item; desktop opens the item help
  (TR_SALE_ORD.cs:7764) and skips such rows at save (:9190)."

---

### 8. Order Cancel (desktop 081 ORDER CANCEL, web ORC), cancelling order 020/00016 / SOR/00017 (advance 5,000)

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Other | Order Cancel | the order closed in Order Report, advance paid back in cash, party ledger | measured | R2-E3 e00107aa: PASS (OrdNo help lists the open orders: PartyName, AcCode, VchNo, OrderDt, Amount, AdjAmt, Year, Book; pick fills OrdAmt / AdjAmt / PaidAmt 5,000 to CASH; AC_DATA, ROJ_MEL, SL_ORD_ADJ equal) | R2-E3 e00107aa: PASS after kasar 200 (paid 4,800; KASAR A/C Cr 200 on both), date 14/01 -> 15/01, delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, SL_ORD_ADJ / AC_DATA / ROJ_MEL rows gone; **no DELETE_DATA row on either**), re-entry (00010 / 00010 reused). Low note E3-05 (SL_ORD_ADJ SR_NO and INOUT_TYPE). Party, weight, rate, tax, lines: not applicable (one order per row; the screen takes them from the order) | R2-E3 |

| Step | Result |
|---|---|
| 0 New 14/01 ([`E3-ocn-s0-a-desk.png`](../evidence/round2/E3-ocn-s0-a-desk.png) help, [`E3-ocn-s0-b-desk.png`](../evidence/round2/E3-ocn-s0-b-desk.png), [`E3-ocn-s0-ready-web.png`](../evidence/round2/E3-ocn-s0-ready-web.png)) | equal except SL_ORD_ADJ.SR_NO desk 0 / web 1 and INOUT_TYPE desk I / web O (E3-05) |
| 1 Kasar 200 ([`E3-ocn-s1-desk.png`](../evidence/round2/E3-ocn-s1-desk.png), [`E3-ocn-s1-ready-web.png`](../evidence/round2/E3-ocn-s1-ready-web.png)) | equal (party Dr 4,800 + 200, CASH Cr 4,800, KASAR Cr 200) |
| 2 Date 15/01 | equal |
| 3 Delete ([`E3-ocn-s3-deleted-desk.png`](../evidence/round2/E3-ocn-s3-deleted-desk.png), [`E3-ocn-s3-deleted-web.png`](../evidence/round2/E3-ocn-s3-deleted-web.png)) | equal (no DELETE_DATA on either) |
| 4 Enter again ([`E3-ocn-s4-ready-desk.png`](../evidence/round2/E3-ocn-s4-ready-desk.png)) | equal (my first desktop re-entry was saved before walking the row: Print Menu came, nothing was written; walked and saved again) |

Web note: the button of a reopened voucher reads `Update #00010` (my driver looked for `Save`; no behaviour difference).

##### E3-05 [B, low] Order Cancel: SL_ORD_ADJ.SR_NO 1 and INOUT_TYPE O on the web, 0 and I on the desktop
- Desktop: the cancel row does not set SR_NO (`TR_SL_ORD_ADJ.cs:3534-3560`, Jun 2026 source the same) and writes INOUT_TYPE from the book
  (`:3541`, `FormBookInOut`); the lab 081 book has BOOK_DATA.BOOK_INOUT `I`.
- Web: SR_NO 1; the web ORC book has BOOK_INOUT `O`, so INOUT_TYPE `O`.
- No ledger, report or order-balance effect seen (Order Report reads ORD_* columns). Needed: decide whether the web seed of the Order Cancel book
  should be `I` like the desktop template, and SR_NO 0; or record. Proposed plan-row text: "Order Cancel SL_ORD_ADJ SR_NO 1 vs 0 and
  INOUT_TYPE O vs I (book seed); lab E3 081/00010 vs ORC/00010."

---

### 9. Wh Sales (desktop 034, web WHS), loose F1GLD line in fine

#### Results-sheet line

| Tab | Menu | Must show afterwards in | Desktop | Walk | Corrections, prints, rights | Days |
|---|---|---|---|---|---|---|
| Transaction | Wh Sales | party fine balance, stock out, Ledger in fine | measured | R2-E3 e00107aa: PASS (E3 CUSTOMER TWO, F1GLD GrWt 4 touch 92 = fine 3.680, Tot Fine Dr 3.680, rate 0; RATE_CUT_DATA, RATE_CUT_ISU, AC_DATA FINE_WT, ROJ_MEL, MAIN_STOCK equal) | R2-E3 e00107aa: PASS after touch 92 -> 91.6 (fine 4.580), party -> ONE, date 12/01 -> 13/01, delete (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`, all rows gone, DELETE_DATA 1 row SR 0 on both), re-entry (00010 / 00024 reused, equal); **URGENT E3-06** after the weight change (stale KR_FINE / TAG_GWT / TAG_NWT on the web). Not run: line added / middle line removed, tender change (time) | R2-E3 |

#### Rows after each step (desktop 034/00010 vs web WHS/00024; RATE_CUT_DATA, RATE_CUT_ISU, AC_DATA, ROJ_MEL_DATA, MAIN_STOCK)

| Step | Result |
|---|---|
| 0 New 12/01 ([`E3-whs-s0-b-desk.png`](../evidence/round2/E3-whs-s0-b-desk.png), [`E3-whs-s0-ready-web.png`](../evidence/round2/E3-whs-s0-ready-web.png)) | equal (desktop Pcs 0: my keys passed Pcs; the web the same) — after my web key slip was corrected: a blank Enter in Party opened the account help and the code typed into its search does not filter it, Enter picked the first row **100208 C2 PUNE** (another lane's party); corrected at once by an Update to 100245 ([`E3-whs-s1fix-web.png`](../evidence/round2/E3-whs-s1fix-web.png)); no other row of C2 PUNE touched |
| 1 GrWt 4 -> 5 ([`E3-whs-s1-desk.png`](../evidence/round2/E3-whs-s1-desk.png), [`E3-whs-s1-web.png`](../evidence/round2/E3-whs-s1-web.png)) | **differs = E3-06**: fine 4.600, AC_DATA, ROJ_MEL, MAIN_STOCK gross / net equal; RATE_CUT_ISU.KR_FINE / TAG_GWT / TAG_NWT and MAIN_STOCK.KR_FINE desk 5 / web 4 |
| 2 Touch 91.6 | fine 4.580 equal; E3-06 columns still 4 on the web |
| 3 Party -> ONE | equal (moved everywhere) |
| 4 Date -> 13/01 | equal |
| 5 Delete ([`E3-whs-s5-deleted-desk.png`](../evidence/round2/E3-whs-s5-deleted-desk.png), [`E3-whs-s5-deleted-web.png`](../evidence/round2/E3-whs-s5-deleted-web.png)) | equal |
| 6 Enter again ([`E3-whs-s6-ready-desk.png`](../evidence/round2/E3-whs-s6-ready-desk.png), [`E3-whs-s6-ready-web.png`](../evidence/round2/E3-whs-s6-ready-web.png)) | equal (all five tables) |

##### E3-06 [B] Wh Sales: a corrected gross weight leaves the old karigar fine and tag weights on the web (URGENT)
- Severity: high by the lab rule (stock / karigar weight columns wrong after a correction); party fine and ledger are right.
- Scenario: Wh Sales WHS / 034, E3 CUSTOMER TWO, loose F1GLD GrWt 4, touch 92, saved; reopen (web F1 + Enter; desktop F1 + Enter), GrWt 5,
  Enter through the row to TagNo of line 2, Save / Update.
- Desktop: RATE_CUT_ISU KR_FINE 5, TAG_GWT 5, TAG_NWT 5; MAIN_STOCK KR_FINE 5 (the row values are written again on every save,
  `TR_WH_SALE.cs` save of RATE_CUT_ISU / Ac_Stock from the grid).
- Web: RATE_CUT_ISU KR_FINE 4.000, TAG_GWT 4, TAG_NWT 4; MAIN_STOCK KR_FINE 4.000 (the values of the first save); stays so after later edits
  (touch, party, date). Snaps `whs-s1-d.json` / `whs-s1-w.json` .. `whs-s4-*`.
- Needed: on an edit, work KR_FINE (and TAG_GWT / TAG_NWT of a loose line) again from the row as the first save does, as P6-01 did for Sales
  and E2-02 asks for Tag Opening. Why: karigar and stock-fine figures of the line stay at the old weight.
- Fix hint: the Wh Sales edit path in `apps/api/src/modules/sales/wholesale*.ts` (row values kept from the stored row instead of the edited one).
- How to verify: the scenario: after the Update RATE_CUT_ISU.KR_FINE / TAG_GWT / TAG_NWT and MAIN_STOCK.KR_FINE are 5.
- Plan check: related to F3-01 (tag's TAG_GWT / TAG_NWT saved 0 at the first save) but differs: loose line, first save right, the edit does not
  refresh; E2-02 (Tag Opening) and P6-01 (Sales, closed) are the same pattern on other menus. Proposed plan-row text: "Wh Sales edit: gross
  weight changed, RATE_CUT_ISU KR_FINE / TAG_GWT / TAG_NWT and MAIN_STOCK KR_FINE keep the first save's value (lab E3 034/00010 5 vs WHS/00024 4)."

---

### Approval Rtn whole-delete check (lead / Mac request)

Fresh loose issue, a return of all of it, the return deleted, the issue line returned again. Loose line on purpose (no tag delete that the
missing NextImage database could half-finish).

| Step | Desktop (018 / 019) | Web (TUR / TRR) | Result |
|---|---|---|---|
| Issue | Approval Isu 018/00012, E3 CUSTOMER ONE, 15/01/2024: blank TagNo Enter opens the tag help; `F1GLD` typed in its search gave the loose lot (TagNo N), 1 pc 1.000 g, rate 6,164, labour 550; a second duplicate row raised `Duplicate Tag No` and was removed with Ctrl+D before the save ([`E3-apr-state-desk.png`](../evidence/round2/E3-apr-state-desk.png), [`E3-apr-isu-ready-desk.png`](../evidence/round2/E3-apr-isu-ready-desk.png)) | TUR/00021, 100244, 15/01/2027, ItCode F1GLD, GrWt 1 (rate 0 / labour 0: the web takes no lot rate here; not compared further) ([`E3-apr-isu-ready-web.png`](../evidence/round2/E3-apr-isu-ready-web.png)) | issue line APR_DETL.ISU_REC `N` on both |
| Return all | 019/00011: Isu No F1 help (VchNo, VchDate, PartyName, TagQty, Year, Book; newest current) -> 00012 -> Enter -> `All Item In This Voucher Import?` Yes; Save ([`E3-art-isuhelp-desk.png`](../evidence/round2/E3-art-isuhelp-desk.png), [`E3-art-imported-desk.png`](../evidence/round2/E3-art-imported-desk.png)) | TRR/00014: Isu No help (same columns, newest current) -> Enter in Isu No -> same question Yes, `Loaded 1 open line(s) from issue 00021`; Save | issue line ISU_REC `Y` on both |
| Delete the return | `Are You Sure To Delete This Voucher now?` -> `Delete Success.` ([`E3-art-deleted-desk.png`](../evidence/round2/E3-art-deleted-desk.png)) | same question, DELETE 200 ([`E3-art-del-deleted-web.png`](../evidence/round2/E3-art-del-deleted-web.png)) | **SAME**: issue line ISU_REC back to `N` on both (`TR_APR_ISU.cs:6666`), the return's MAIN_STOCK + row gone, the issue's - row stays |
| Return again | new return: the issue is listed again in the Isu No help; import Yes; saved as **019/00011** (number reused) ([`E3-art-again-help-desk.png`](../evidence/round2/E3-art-again-help-desk.png), [`E3-art-again-imported-desk.png`](../evidence/round2/E3-art-again-imported-desk.png)) | listed again; import Yes; saved as **TRR/00014** (reused) ([`E3-art-again-saved-web.png`](../evidence/round2/E3-art-again-saved-web.png)) | **SAME**: issue line ISU_REC `Y` again |

Result: the issue line opens again after a whole return is deleted and can be returned again, on both apps. No finding.

---

### Results summary per menu (R2-E3, e00107aa)

| Menu | New | Party | Date | Weight | Rate | Tax | Line changed / added | Middle line removed | Tender exchange / old gold | Delete | Enter again |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Sales | PASS | PASS | PASS | PASS | PASS | PASS | PASS | B362 (known) | PASS cash->card->UPI->cheque->cash; old gold add PASS; old gold off **E3-01** | PASS | PASS |
| Sales Return | PASS (F3-04 still) | n/a (bill's party) | PASS | PASS | PASS | PASS | n/a | U320 (decided) | n/a | PASS | PASS |
| Sales Order | PASS after E3-04 | PASS | PASS | PASS | n/a (RtFix N, rate 0 both) | n/a | not run | not run | advance raised PASS, cash->card PASS | PASS | PASS |
| Order Cancel | PASS (E3-05 low) | n/a | PASS | n/a | n/a | n/a | kasar PASS | n/a | n/a | PASS (no DELETE_DATA on either) | PASS |
| Wh Sales | PASS | PASS | PASS | **E3-06 URGENT** | touch PASS | n/a | not run | not run | not run | PASS | PASS |
| Cash Received | PASS | PASS | PASS (E3-02 low) | n/a | amount PASS | n/a | PASS | PASS | n/a | PASS | PASS |
| Bank Received | PASS | PASS | PASS | n/a | amount + chq PASS | n/a | PASS | PASS | n/a | PASS | PASS |
| Cash Payment | PASS | PASS | PASS (E3-02 low) | n/a | amount PASS | n/a | PASS | PASS | n/a | PASS | PASS |
| Bank Payment | PASS | PASS | PASS | n/a | amount PASS | n/a | PASS | PASS | n/a | PASS | PASS |
| Contra | PASS | n/a | PASS | n/a | amount PASS | n/a | PASS | **E3-03** (desktop defect, web right) | n/a | PASS | PASS |
| Fine Jv | PASS | PASS | PASS | fine PASS | n/a | n/a | PASS | **E3-03** (desktop defect, web right) | n/a | PASS | PASS |
| Party Opening | PASS | n/a | PASS | PASS | amount / sign PASS | n/a | PASS | desktop has no key (POP-027), blank refused SAME | n/a | PASS | PASS |
| F1 list after #641 | Cash Received SAME, Contra SAME |

### Data created by E3

| App | What |
|---|---|
| Both | Daily Rate 08/01 .. 15/01 (2024 desktop, 2027 web), gold 63,500 .. 67,000, silver 76,500 .. 80,000 |
| Desktop | Parties 000227 `E3 CUSTOMER ONE`, 000228 `E3 CUSTOMER TWO`; Sales 026/00040 (re-entered, 3 lines, cash 39,503); Credit Note 346/00014 (re-entered, import of 026/00040); Sales Order 020/00016 (re-entered, advance 5,000); Order Cancel 081/00010 (cancels 020/00016, cash 5,000); Wh Sales 034/00010 (re-entered, E3 CUSTOMER TWO 3.680 fine); Cash Received 001/00010 (5,000); Bank Received 005/00009 (7,000 chq 111111); Cash Payment 002/00008 (3 lines 6,000); Bank Payment 010/00010 (3 lines 7,500); Contra 017/00012 (6,000); Fine Jv 078/00009 (2.000); Party Opening of 000227 (3,000 Dr, gold 1.000 Dr); Approval Isu 018/00012 (loose F1GLD 1 g) and Approval Rtn 019/00011 (all returned). Deleted on the way (each re-entered): 026/00040 with URD 043/00008, 346/00014, 020/00016, 081/00010, 034/00010, 001/00010, 005/00009, 002/00008, 010/00010, 017/00012, 078/00009, opening of 000227, 019/00011 |
| Desktop (incidents) | OP_DATA 00070 ACCOUNTS FEES A/C zero row (see Party Opening); F1 CUSTOMER ONE opening re-saved unchanged |
| Web | Parties 100244, 100245; SL/00049 (re-entered); 346/00006; SOR/00017; ORC/00010; WHS/00024; RCT/00017; BKR/00011; PAY/00008; BKP/00014; CON/00014; FJV/00011; Party Opening of 100244; TUR/00021 and TRR/00014. Deleted on the way: SL/00049 with URD 043/00012 (also once removed by its ×), 346/00006, SOR/00017, ORC/00010, WHS/00024 (once saved for C2 PUNE by my key slip and corrected before), RCT/00017, BKR/00011, PAY/00008, BKP/00014, CON/00014, FJV/00011, opening of 100244, TRR/00014 |

### Coverage

Through both screens, keyboard first, every save read back by SQL on both apps (snapshots in `lanes\E3\snaps`). Desktop locks taken and
released per block (LANE=E3); desktop left on company 01 2023-24 main window, every form closed with its own Exit. Not run (time / keying):
Sales Order and Wh Sales line added / middle removed and Wh Sales tenders; prints (not in E3's list). No print, setting, book or COL_MAST
change; no Year Create / Balance TrFr / Data Refresh / Backup / Restore / Import on the desktop; no Apply / Backup / Restore on the web.
Lab-setup items met: NextImage box on every desktop Sales reopen (Continue), known. Driver quirks (not product behaviour): `%` in typed text is
the Alt key for the desktop driver; typing in a desktop box after some saves did not reach it until the form was opened again.


## Lane LB

## LB: stock entry time (#624) and B340 (#625) on the lab books (Win(2), lane LB, 27 Dec 2026)

Mac request: GitHub #480, 27 Dec 01:44 UTC. Desktop: NextDm Lite, company 01, 2023-24 (Next23), date **30/12/2023**. Web: http://127.0.0.1:4001 built from
main **86016661** (`git -C C:/Users/DELL/wt/lab-build log --oneline -1` = `86016661d Sales: rate multiplied as shown; approval import priced on a day
without rates (B341-B343) (#628)`; contains #624 a9eb911d4 and #625 7f42351fa), company 01, 2026-27, date **30/12/2026**. Every voucher typed and saved
through the screens (desktop keys / clicks with DataCare in front; web Playwright 1366x768, one browser, closed after each run). SQL read-only
(`lanes\LB\sqd.sh`, `sqlw.cjs`, `wvt.cjs` = every table with VCH_TIME for a voucher). Helpers in `lanes\LB\`.

### Result in one line

**#624 PASS on all 11 kinds:** every new web MAIN_STOCK row holds the voucher's date **and time of day**, the same value as the voucher's own
VCH_TIME, as the desktop does. **B340 (#625) PASS:** the web keeps a stone typed by its Weight (KR_WT 0.300, IT_AMT 900, OTH_AMT 900, BAR_IDTL row
present) and keeps a corrected Weight 0.400 (IT_AMT / OTH_AMT 1,200); the desktop does exactly the same.

### 1. Stock entry time, one new voucher of each kind (both apps)

| Kind | Desktop voucher | Desktop MAIN_STOCK.ENTRY_TIME | Desktop VCH_TIME (table) | Web voucher | Web MAIN_STOCK.ENTRY_TIME | Web VCH_TIME (table) | Same kind? |
|---|---|---|---|---|---|---|---|
| Tag Opening | 000/00012 TAGOP, 5 tags | 2023-12-30 09:35:00.000 | same (BAR_DATA, BAR_DETL) | TOP/00019 TAGOP, 6 tags | 2026-12-30 09:33:23.063 | same (BAR_DATA, BAR_DETL) | YES |
| Purchase (loose lot) | 041/00015 TGLPR | 2023-12-30 09:49:33.000 | same (PR_DATA) | 041/00030 GPT | 2026-12-30 09:41:56.152 | same (PR_DATA, PR_DETL) | YES |
| Sales | 026/00039 TGSL | 2023-12-30 09:53:21.000 | same (SL_DATA) | SL/00048 SL | 2026-12-30 09:42:42.137 | same (SL_DATA, SL_DETL, BILL_OS_DATA) | YES |
| Sales Return (Credit Note, bill imported) | 346/00013 CRNOT | 2023-12-30 09:56:53.000 | same (SL_DATA, SL_DETL_RTN, BAR_DATA) | 346/00005 CRNOT | 2026-12-30 09:43:06.864 | same (SL_DATA, SL_DETL_RTN, BAR_DATA, BAR_DETL) | YES |
| Purchase Rtn | 048/00013 GPRTN | 2023-12-30 09:57:28.000 | same (PR_DATA) | PRT/00014 PRT | 2026-12-30 09:44:12.945 | same (PR_DATA, PR_DETL) | YES |
| Wh Sales | 034/00009 WSALE | 2023-12-30 09:59:08.000 | same (RATE_CUT_DATA) | WHS/00023 WSALE | 2026-12-30 09:45:09.408 | same (RATE_CUT_DATA, RATE_CUT_ISU) | YES (the bare date of before #624 is gone) |
| Approval Isu | 018/00010 APISU | 2023-12-30 10:00:37.000 | same (APR_DATA) | TUR/00019 TUR | 2026-12-30 09:45:29.278 | same (APR_DATA, APR_DETL) | YES |
| Approval Rtn (issue imported) | 019/00009 APRTN | 2023-12-30 10:01:45.000 | same (APR_DATA) | TRR/00012 TRR | 2026-12-30 09:45:51.790 | same (APR_DATA, APR_DETL) | YES |
| Only Tag Entry | 015/00006 TGEN (loose out + tag in) | 2023-12-30 10:03:40.000 (both rows) | same (BAR_DATA) | TGN/00011 TGEN (loose out + tag in) | 2026-12-30 09:46:17.620 (both rows) | same (BAR_DATA, BAR_DETL) | YES |
| Tag Cancel | 016/00004 TGCAN (one row, tag out) | 2023-12-30 10:05:11.000 | same (BAR_CAN_DATA) | TGC/00008 TGCAN (one row, tag out) | 2026-12-30 09:47:00.161 | same (BAR_CAN_DATA, BAR_CAN_DETL) | YES |
| Stock Adjust (+1 pc 1 g loose) | 063/00004 STKAD | 2023-12-30 10:06:13.000 | same (BAR_CAN_DATA) | SAJ/00007 STADJ | 2026-12-30 09:48:34.972 | same (BAR_CAN_DATA, BAR_CAN_DETL) | YES |

Shape on both apps: **voucher date + time of day**, never midnight, and ENTRY_TIME = the voucher's VCH_TIME on every row of every kind. No kind was skipped
(the lab had stock for all of them: my own tags and loose lot).

Two small differences in the time value itself (no report or money effect seen; for the Mac to judge):
- **Fraction of a second:** the web stores milliseconds (`09:33:23.063`), the desktop whole seconds (`.000`, it writes `mVchDate.Text + " " + mTime.Text`).
  The column now is `timestamp(6)`.
- **Which moment:** the desktop writes the time shown in the voucher's Time box. That box is filled when the form opens or after the previous save,
  and Tag Opening, Purchase, Purchase Rtn, Wh Sales, Approval Isu / Rtn, Only Tag Entry, Tag Cancel and Stock Adjust store it unchanged. Example:
  Tag Opening opened 09:35:00, saved about 09:39, stored 09:35:00. Sales and Credit Note store the save moment (box 09:51:58, stored 09:53:21; box
  09:53:54, stored 09:56:53). The web stores the save moment on every kind. The order of the rows within a day stays the same.
- An edit keeps the time on both apps: the web Tag Opening TOP/00019 after Load + Update still has 09:33:23.063 (BAR_DATA, BAR_DETL, MAIN_STOCK), and the
  desktop 000/00012 after reopen + Save still has 09:35:00.

Older web rows: all ~350 web MAIN_STOCK rows saved before the deploy are still at 00:00:00 (19 voucher types). The migration expects this: Data Refresh
(Stock) writes the voucher's time into them. Not run here, because Data Refresh is on the no-touch list. Desktop older rows all have a time, except ITOBL
(Item Opening), which is a bare date by rule (`Itm_Opbl_Stk`).

Evidence (save screens): [`LB-top-saved-desk.png`](../evidence/final/LB-top-saved-desk.png), [`LB-top-saved-web.png`](../evidence/final/LB-top-saved-web.png), [`LB-pur-saved-desk.png`](../evidence/final/LB-pur-saved-desk.png), [`LB-pur-saved-web.png`](../evidence/final/LB-pur-saved-web.png), [`LB-sl-saved-desk.png`](../evidence/final/LB-sl-saved-desk.png),
[`LB-sale-save-only-web.png`](../evidence/final/LB-sale-save-only-web.png), [`LB-srt-import-desk.png`](../evidence/final/LB-srt-import-desk.png), [`LB-srt-saved-desk.png`](../evidence/final/LB-srt-saved-desk.png), [`LB-srt-import-saved-web.png`](../evidence/final/LB-srt-import-saved-web.png), [`LB-prt-saved-desk.png`](../evidence/final/LB-prt-saved-desk.png),
[`LB-prt-saved-web.png`](../evidence/final/LB-prt-saved-web.png), [`LB-wh-saved-desk.png`](../evidence/final/LB-wh-saved-desk.png), [`LB-wh-saved-web.png`](../evidence/final/LB-wh-saved-web.png), [`LB-ai-saved-desk.png`](../evidence/final/LB-ai-saved-desk.png), [`LB-ai-saved-web.png`](../evidence/final/LB-ai-saved-web.png), [`LB-ar-import-desk.png`](../evidence/final/LB-ar-import-desk.png),
[`LB-ar-saved-desk.png`](../evidence/final/LB-ar-saved-desk.png), [`LB-ar-saved-web.png`](../evidence/final/LB-ar-saved-web.png), [`LB-ote-saved-desk.png`](../evidence/final/LB-ote-saved-desk.png), [`LB-ote-saved-web.png`](../evidence/final/LB-ote-saved-web.png), [`LB-tc-saved-desk.png`](../evidence/final/LB-tc-saved-desk.png), [`LB-tc-saved-web.png`](../evidence/final/LB-tc-saved-web.png),
[`LB-sta-saved-desk.png`](../evidence/final/LB-sta-saved-desk.png), [`LB-sta-saved-web.png`](../evidence/final/LB-sta-saved-web.png).
SQL: desktop `SELECT CO_BOOK,VCH_NO,VCH_TYPE,TAG_NO,ITM_SIGN,ENTRY_TIME FROM MAIN_STOCK WHERE VCH_DATE='2023-12-30'` (16 rows, all with a time);
web `SELECT "CO_BOOK","VCH_NO","VCH_TYPE","ENTRY_TIME"::text FROM "MAIN_STOCK" WHERE tenant_id='default' AND "CO_CODE"='01' AND "VCH_DATE"='2026-12-30'`
(17 rows, all with a time); voucher times: `node lanes\LB\wvt.cjs TOP/00019 041/00030 ...`.

### 2. B340: Tag Opening stone typed only by its Weight

Scenario (both): Tag Opening, item F1GLD, row 1 Counter 001, GrWt 6.4, Enter opens the stone grid, ItCode `SN` Enter, Enter past Pcs / KrWt / KrLs%
(/ KrLsWt on the web), **Weight `0.3`** Enter, Con%, P/W, Rate `3000` Enter; four or five more plain 5 g tags; narration `LB ENTRY TIME AND B340 TAGS`;
Save. Then reopen, click the stone Weight, type `0.4`, Enter, Save.

| Step | Desktop 000/00012 tag ORG00041 | Web TOP/00019 tag ORG100075 |
|---|---|---|
| After Weight 0.3 Enter | KrWt 0.300, Weight 0.300, P/W W | KrWt 0.300 (filled from the Weight), Weight 0.3, P/W W (before #625 the Weight became blank) |
| After Rate 3000 Enter | ItAmt 900, tag OthAmt 900 | ItAmt 900.00, NetAmt 900.00, tag OthAmt 900.00 |
| Saved | BAR_IDTL SN KR_WT 0.3, IT_GWT 0.3, W, 3000, IT_AMT 900; BAR_DETL.OTH_AMT 900 | BAR_IDTL SN KR_WT 0.300, IT_GWT 0.300, W, 3000.00, IT_AMT 900.00; BAR_DETL.OTH_AMT 900.00 |
| Reopen | stone 0.300 / 900 shown | `Loaded #00019`: KrWt 0.3, Weight 0.3, Rate 3000, ItAmt 900, OthAmt 900 |
| Weight corrected to 0.4, Save | KrWt stays 0.300, Weight 0.400, ItAmt 1,200, OthAmt 1,200; saved IT_GWT 0.4, KR_WT 0.3, IT_AMT 1200, OTH_AMT 1200 | KrWt stays 0.3, Weight 0.4, ItAmt 1,200.00, OthAmt 1,200.00; saved IT_GWT 0.400, KR_WT 0.300, IT_AMT 1200.00, OTH_AMT 1200.00 (PUT 200) |

**PASS: same on both.** F1-01 / B340 is fixed on 86016661. A side note on the desktop, not for the web: after the 0.4 correction the desktop footer
total OthAmt still shows 900.00 until the voucher is reloaded, while the row shows 1,200 ([`LB-b340-edit-desk.png`](../evidence/final/LB-b340-edit-desk.png)). What it saves is right.
Evidence: [`LB-b340-top-stone-desk.png`](../evidence/final/LB-b340-top-stone-desk.png), [`LB-b340-top-ready-desk.png`](../evidence/final/LB-b340-top-ready-desk.png), [`LB-b340-reopen-desk.png`](../evidence/final/LB-b340-reopen-desk.png), [`LB-b340-edit-desk.png`](../evidence/final/LB-b340-edit-desk.png), [`LB-b340-editsave-desk.png`](../evidence/final/LB-b340-editsave-desk.png),
[`LB-b340-top-stone-web.png`](../evidence/final/LB-b340-top-stone-web.png), [`LB-top-ready-web.png`](../evidence/final/LB-top-ready-web.png), [`LB-b340-reopen-web.png`](../evidence/final/LB-b340-reopen-web.png), [`LB-b340-edit-web.png`](../evidence/final/LB-b340-edit-web.png), [`LB-b340-editsave-web.png`](../evidence/final/LB-b340-editsave-web.png).

### Other things seen (no new finding filed)

- **Wh Sales labour depends on the desktop Enter walk.** I saved the desktop Wh Sales right after the tag Enter, without walking the row. It then saved
  the tag's labour: RATE_CUT_ISU LBR_RATE 550, LBR_AMT 2,750, NET_AMT 2,750, and the party got `2750.00 Rec` ([`LB-wh-tag-desk.png`](../evidence/final/LB-wh-tag-desk.png)). The web saved
  LBR_RATE 0, LBR_AMT 0, NET_AMT 0 (fine 5.000 only). The plan explains this. B248 / B148: the Lite desktop hides LType / LbrRate / LbrAmt through
  COL_MAST WH_ISU, and `MSG_EnterCell` blanks them only when the Enter walk passes (NextDm TR_WH_SALE.cs:8423-8449). The web always blanks them, which
  is the decided behaviour. So the 2,750 is a desktop shortcut quirk, not a web gap. It shows that a desktop operator who saves straight after the tag
  pick charges the hidden labour.
- Purchase Rtn: web PRT/00014 debited the supplier 35,278 (GST 3 % from the web PRT book). The desktop book 048 is a non-tax book: 34,250. This is known
  lab data (F1, B247 context), not tested further.
- Daily rate on the two dates differs (desktop 5,888/g on 30/12/2023, web 5,796/g on 30/12/2026), so the Sales / Approval amounts differ by data only.
- Desktop message seen once, caused by my keying: Stock Adjust `Please Insert Item Sign + or - then Try` after a blank Sign Enter. pywinauto sent `+` as
  Shift. Typed `{+}` and it went on.
- LAB-SETUP (known): the desktop Sales tag pick raised `Cannot open database "NextImage" requested by the login` (Continue pressed). The desktop credit
  note tag cell opens the stock-tag help, not the sold tag, so the return was made with the Sale Bill `S` button (bill 026/00039), as the web Import.

### Data created (all dated 30/12, my own tags)

Desktop (Next23, 30/12/2023): Tag Opening 000/00012 (ORG00041 stone tag, ORG00042-00045); Purchase 041/00015 (F1 SUPPLIER ONE, loose F1GLD 4 pcs
30 g, 1,91,456); Sales 026/00039 (F1 CUSTOMER ONE, ORG00042, 33,156); Credit Note 346/00013 (bill 00039 imported); Purchase Rtn 048/00013 (ORG00043,
34,250); Wh Sales 034/00009 (F1 WHOLESALER ONE, ORG00044); Approval Isu 018/00010 / Approval Rtn 019/00009 (ORG00045); Only Tag Entry 015/00006 (ORG00046,
6 g); Tag Cancel 016/00004 (ORG00041); Stock Adjust 063/00004 (+1 pc 1 g F1GLD).
Web (tenant default, 01, 30/12/2026): Tag Opening TOP/00019 (ORG100075 stone, ORG100076-100080); Purchase 041/00030 (1,91,456); Sales SL/00048
(ORG100076, 32,682); Credit Note 346/00005; Purchase Rtn PRT/00014 (ORG100077, 35,278); Wh Sales WHS/00023 (ORG100078); Approval Isu TUR/00019 / Rtn
TRR/00012 (ORG100079); Only Tag Entry TGN/00011 (ORG100081); Tag Cancel TGC/00008 (ORG100075); Stock Adjust SAJ/00007. Web tag ORG100080 is unused, in
stock. The parties used are the finished F1 lane's parties (only the 30/12 date is touched).

### Coverage

Both apps, through the screens: Tag Opening (new, stone by Weight, reopen, Weight edit), Purchase, Sales, Credit Note (import), Purchase Rtn, Wh
Sales, Approval Isu, Approval Rtn (import), Only Tag Entry, Tag Cancel, Stock Adjust: saved, then MAIN_STOCK.ENTRY_TIME and the voucher VCH_TIME read.
Not done: prints of these vouchers (not asked); Data Refresh of the old midnight web rows (no-touch). The desktop was left on company 01 2023-24 main
window (Tran 1 ribbon), with every form closed and the lock released ([`LB-final-main-desk.png`](../evidence/final/LB-final-main-desk.png)).


## Lane W1

## W1: Win(3) desktop questions, Lite report prints, B361 re-weigh, E3 fix rechecks (Win(2), round 2, 27 Dec 2026)

Desktop: NextDm Lite (Jul 2025 build), company 01, 2023-24 (Next23). Web: http://127.0.0.1:4001, main **e961c1ff** for sections 1-2
(web prints), **3c050095** (#655, swapped 27 Dec ~19:30) for sections 3-4. Source `NextDm <FILE>.cs:<n>` = `unified/src/csharp_nextdm/DataCareNext/`.
Pictures `evidence\round2\W1-*-desk.png` / `-web.png` (desktop cropped above the taskbar; web PDFs rendered to PNG, the PDF and its text kept
beside them as `W1-<key>-print-web.pdf` / `.txt`). Helpers `lanes\W1\d2.py` (desktop, no UIA walks), `wprint.mjs` (web prints), `pdfshot.mjs`.
Desktop lock block 1 (LANE=W1, ~50 min: approval prints, the three questions, ten report Views), released; desktop left on company 01 2023-24 main
window, Reports ribbon, no tab open ([`W1-blk1-end-desk.png`](../evidence/round2/W1-blk1-end-desk.png)). No setting, COL_MAST, PRINT_MAST or book changed; View only, nothing printed.

### 1. Win(3)'s three desktop questions

| # | Question | Answer | Screenshot / source |
|---|---|---|---|
| a | Approval Report print with lines: double-click a party name, then a line, in the Crystal preview. Own view (drill-down tab) or nothing? | **Nothing.** Approval Rpt > Approval Isu (01/01/2010-26/12/2026, defaults) → preview `Party Wise Approval Issue From 01/01/2010 To 26/12/2026` (9 pages, 20 records). Double-click on the party `C1 RAMESH`, on the voucher heading `00001 01/12/2023 Approval Issue`, and on the line `ORG GOLD ORNAMETNS ORG00002`: no tab strip appears, no new window (window list unchanged: viewer + main), the page stays as it was. The viewer has no group tree either. | [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png), [`W1-a-dbl-party-desk.png`](../evidence/round2/W1-a-dbl-party-desk.png), [`W1-a-dbl-vch-desk.png`](../evidence/round2/W1-a-dbl-vch-desk.png), [`W1-a-dbl-line-desk.png`](../evidence/round2/W1-a-dbl-line-desk.png); report AprPan family via `RP_ALL.cs` NextDm :8240-8300 (`Cr.Action = -1`, no drill handler) |
| b | Approval Isu print with a zero Lbr Amt, Oth Amt or BillAmt: blank (like ItmAmt) or `0.00`? | **`0.00`.** (1) Approval Rpt > Approval Isu (the report with ItmAmt / Lbr Amt / Oth Amt / BillAmt): on a line, **ItmAmt zero = blank**, but **Lbr Amt, Oth Amt and BillAmt zero = `0.00`** (018/00005 and 00006: `0.00 0.00 0.00`; 00001: ItmAmt blank, Lbr 2362.00, Oth 100.00, Bill 2462.00). Voucher subtotal rows print ItmAmt `0.00` (not blank) and **no BillAmt subtotal at all** (blank cell); `Party Total :` likewise has no BillAmt. (2) The voucher print itself (Approval Isu > Print > View, `AprBill.rpt`): columns SNO, Item Name, Pcs., Gr Wt., Net Wt, Rate, Item Amt, Oth Amt, Net Amount (**no Lbr Amt column**); zero **Rate and Item Amt print `-`**, zero **Oth Amt and Net Amount print `0.00`** (018/00006: `- - 0.00 0.00`; 018/00007 lines 2-3 Oth `0.00`); totals row `0.00`. | [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png), [`W1-a-isu-last-desk.png`](../evidence/round2/W1-a-isu-last-desk.png); [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png) (018/00007), [`W1-b-6view-desk.png`](../evidence/round2/W1-b-6view-desk.png) (018/00006); `AprBill.xml` (LBR_AMT UseCount 0, OTH_AMT / ITM_AMT UseCount 2) |
| c | HuId Report: cursor in Tag No, Tab. Grid first or Stock Tag? | **The grid first.** Click in TagNo, Tab → focus `Data Panel` of the grid (empty grid) / `Header Panel` (after Stock Tag filled it; first row highlighted); a second Tab stays in the grid. Stock Tag is not reached. Source: `tTagNo` TabIndex 6, `DGV` TabIndex 7, `BtnStock` TabIndex 7 (tie, the grid wins on this build). | [`W1-c-tab1-desk.png`](../evidence/round2/W1-c-tab1-desk.png), [`W1-c-tab-filled-desk.png`](../evidence/round2/W1-c-tab-filled-desk.png); `RP_HUID.cs` NextDm :1088, :1120, :1217 |

### 2. One print (View) of each Lite report, desktop vs web

Desktop: each report opened from the Reports ribbon, the named button, then the form's Print / the report button itself → Crystal preview; first and
last page shot. Web (e961c1ff): same report, same filter shifted by three years, the screen's Print (or the PDF/Download button where the bottom
Print does nothing). Data differ by lab history (other lanes' vouchers, old-build rows), so totals are compared to each app's own grid and on the
P-lane rows that exist on both; the layout (title, columns, totals rows) is compared directly. Every desktop preview **worked** (no LAB-SETUP this round).

| Report (filter) | Desktop print | Web print | Title | Columns | Totals | Verdict |
|---|---|---|---|---|---|---|
| Ledger Report (list, all, as on today) | `Ledr Report As On 26/12/2026`, company + address, grouped by account group (`05 VEPARI` ...), Ac Name, Debit Rs, Credit Rs, G Dr Wt, G Cr Wt, Sl Dr Wt, Sl Cr Wt, `Group Total :`, `Grand Total :` 4603781.04 / 4572276.49 / 94.364 / 33.641 / 1.500 / 1.500 = its grid; zero = `-`; no "Hz report" question this time (P7 saw one) | PDF `Ledr Report As On 27/12/2026`, same grouping, same 7 columns, Group / Grand Total (5431342.20 / 5400839.34 / 99.511 / 63.426 / 1.500 / 1.500); zero = `0.00` / `0.000`; no address line | SAME | SAME | each = own grid | SAME layout; zero shown as `0.00` vs `-` (W1-01); first web block is a nameless group with 12,960 Dr = lab data (old-build sale SL/00007 of 2 Dec posted AC_CODE `CARD A/C`; the grid falls back to the code, the print shows nothing) | 
| Stock Report (Item, Gold, 01/04-today) | `Item Wise Stock From Date 01/04/2023 To 26/12/2026`; Op Pcs, Op Net, In Pcs, In Net, Out Pcs, Out Net, Cl. Pcs, Cl. Net, **Code, Item Name at the right**; main group `Gold` > item group, `Item Group Total`, `Main Group Total` 12 / 99.500, 128 / 899.973, 117 / 701.073, 23 / 298.400 (adds up) | PDF `Item Wise Stock From Date 01/04/2026 To 27/12/2026`; same 10 columns but **Code, Item Name first**; same groups and totals rows; 10 / 79.500, 172 / 1,356.418, 178 / 1,400.668, 4 / 35.250 (adds up) | SAME | order differs | adds up on both | column order differs (W1-02); zero `0`/`0.000` vs `-` (W1-01). Still reproduces **P7-02**: desktop grid Pr+In 124 / 878.573 vs its print In 128 / 899.973 (grid does not add up, print does) |
| Tag Stock (Stock Tag, Gold, 01/04-today) | `Tag Wise Stock As on Date 26/12/2026`; TagNo, Design, Size, Item Name, Tag Pcs, Item Pcs, Gross Wt, Net Wt; product > group, group sub-total, `<PRODUCT> TOTAL :`, `TOTAL :` 27 / 27 / 152.200 / 150.700 = grid | HTML `Tag Wise Stock As on Date 27/12/2026`, same 8 columns and grouping, `TOTAL :` 33 / 137.250 / 131.400 | SAME | SAME | each = own grid | **SAME** |
| Sales Report (16-22/12, Sales Report, credit notes No) | `Sales Report From 16/12/2023 To 22/12/2023`, per book (`026 Gold Tax Invoice`, `032 Estimate`), bill row (date, vch, party, Net Amt, Disc, Tax, Bill Tot) above its item rows (Tag No, Item, Pcs, GrossWt, Net Wt, Rate, L.Rate, LbrAmt, Net Amt) in **two-line headed columns**; stone sub-lines; total 573279 / 1277 / 16131 / 588134, 16 pcs 138.423 / 137.523, Lbr 40493 | HTML `Sales Report From 16/12/2026 To 22/12/2026`, one flat table: Date, Vch No, Party, Net Amt, Disc, Tax, Bill Tot, **Rof Amt**, Tag No, Item, Pcs, GrossWt, Net Wt, Rate, L.Rate, LbrAmt, Net Amt, **+ old-gold block columns**; book heading rows; `Total` 1105363 / 2414 / 29916.09 / 1094965, 40 pcs 233.923 / 232.673, Lbr 74637 | SAME | web wider (Rof, old gold) | P-lane bills equal (P7) | layout differs (flat vs two-line), no company heading on web (W1-03); amounts SAME per bill |
| Purchase Rpt (16-22/12, Purc Report) | `Purchase Report From 16/12/2023 To 22/12/2023`, per book (035, 041, 043, 048), bill row + item rows: Tag No, Item, Pcs, GrossWt, Net Wt, Rate, Tax / Labour, Net Amt; total 26 / 146.07 / 145.67 / 881745 / 21619 / 903364 (returns added) | PDF `Purchase Report From 16/12/2026 To 22/12/2026`, subtitle `Purc Report · PurcReport`, flat columns Date, Vch No, Party, Net Amt, Disc, Tax, Bill Tot, Rof Amt, Tag No, Item, Pcs, GrossWt, Net Wt, Rate, L.Rate, LbrAmt; `Total` + `Voucher totals: Vouchers 34 ...` | SAME | web wider | P-lane equal (P7) | layout differs as Sales (W1-03) |
| Approval Rpt (Approval Isu, defaults) | Crystal `Party Wise Approval Issue From 01/01/2010 To 26/12/2026`, company + address, Vch No, Date, Party_Name, Tag No, Pcs, Gr Wt, Net Wt, ItmAmt, Lbr Amt, Oth Amt, BillAmt; party heading, voucher heading, line, voucher subtotal, `Party Total :`; **one page per party, no grand total** | Bottom **Print does nothing** (button without action, `approval-report/page.tsx:311`); the **PDF** button gives a generic export: banner `DEMO JEWELLER / GOLD · SILVER · DIAMOND`, `Approval Report`, `TITLE Party Wise Approval Issue From ...`, columns BAND, VCH NO, DATE, PARTY_NAME, IT CODE, ITEM NAME, TAG NO, PCS, GR WT, NET WT, ITMAMT, LBR AMT, OTH AMT, BILLAMT, **PARTY CODE, BOOK, SR NO, STATUS**; zero ItmAmt printed `0.00` (desktop blank); a grand `Total (91 rows)` the desktop does not have | SAME text | web adds 5 | n/a (data) | **DIFF W1-04** (no desktop-like print) |
| Order Report (Order Report, defaults) | landscape `Order Report From 01/01/2010 To 26/12/2026`, two-line header (Ord No, Ord Date, Customer Name, Advance Amt, Del.Date / It.Code, Item Name, Design No, Size, Pcs, Net Wt, ItemRate, ItemAmt, LbrRate, Lbr Amt, Other Amt, Net Amt, Rt Booked); **LbrRate zero = blank, Lbr Amt / Other Amt zero = `0.00`**; `Total :` Pcs 16, Net Wt 1058.000 only | bottom Print does nothing (`order-report/page.tsx:274`); Download PDF `Order Report From 01/01/2010 To 27/12/2026` / `Order Report · OrdDetlRpt`, same 18 columns in one header row, an extra band row per order number; LbrRate zero `0.00`; `Total :` 18 / 81.000 only | SAME | SAME set | same style (pcs + wt only) | layout close; bottom Print inert on web (desktop RP_ALL Print, see W1-04); customer blank on web orders 00001-00003 = lab data (old-build rows saved SL_ORD_DATA.AC_NAME blank; the rpt prints that column on both) |
| Cash Bank (CASH, 22/12) | `Ledr Report From 22/12/2023 To 22/12/2023`, `CASH ON HAND`, Ac Name, Debit Rs, Credit Rs, Balance; `Opening Balance :` 83417.00, rows CPAY 00005 P1 SONI SUPPLIERS 4000 Cr, CREC 00008 P1 RAMESH 5000 Dr, JV 00008 BANK A/C 20000 Cr + narration `P7 CASH TO BANK`; `Transaction Total :` 88417 / 24000; `Closing Balance :` 64417.00 Dr = grid | PDF `Cash and Bank Report From 22/12/2026 To 22/12/2026`, `CASH ON HAND (CASH)`, Type, Vch No, Date, Ac Name, Debit Rs, Credit Rs, Balance, Cr/Dr; P-lane rows equal (P1 SONI 4,000 Cr, P1 RAMESH 5,000 Dr, BANK A/C 20,000 Cr + `P7 CASH TO BANK`); other lanes' rows extra | **differs** | similar | P-lane equal | title differs (W1-05); type codes PAY/RCT/CON vs CPAY/CREC/JV follow each app's VCH_TYPE |
| Gst Report (Gstr 3, December) | `FORM GSTR 3 / Monthly Return / YEAR : 2023 / MONTH : 12`, GST No, legal name, Outward (GSTR-1) and Inward (GSTR-2) section tables (Taxable, IGST, CGST, SGST), Payable / Balance Tax | PDF (download `GSTR_3-2026-12-01-2026-12-31.pdf`) same form, same sections and columns, Payable / Balance Tax | SAME | SAME | own data | **SAME** layout (GST No blank on web = company master) |
| HuId Report (Stock Tag, Gold, 01/04-today) | `Tag Wise Huid Report As on Date 26/12/2026`; TagNo, Pcs, Gr Wt, Net Wt, HuId, HuWt, HuId2, HuWt2, HuId3, HuWt3, HuId4, HuWt4; product > group; `TOTAL :` **41 / 227.700 / 224.700 while its own grid holds 27 / 152.2 / 150.7** (tags printed 2-4 times) | PDF `Tag Wise Huid Report As on Date 27/12/2026`, same 12 columns, same grouping, `TOTAL :` 33 / 137.250 / 131.400 = its grid | SAME | SAME | web = grid; desktop print ≠ grid | W1-06 (desktop rpt duplicates; record) |

### 3. B361 Tag Opening re-weigh (fixed in #648) — **PASS on both** (web 3c050095, includes #648)

Own tag on each app (a new voucher, so no other lane's tag was touched): Tag Opening, date 26/12 (2023 / 2026), It Type Gold, ORG, Counter 001,
Pcs 1, **GrWt 5**, stone grid left with Esc, LbrRate 500 → LbrAmt 2,500, Vch Desc `W1 B361 REWEIGH TEST`, Save. Then the voucher reopened
(desktop `<` button; web Voucher No + Load), **GrWt 5 → 6**, Esc from the stone grid, Enter along the row (LbrAmt 3,000), Save.

| | Desktop 000/00015 tag ORG00060 | Web TOP/00022 tag ORG100093 |
|---|---|---|
| After the first save | BAR_DETL GWT/NWT/KR_NET_WT 5/5/5, MAIN_STOCK KR_NWT 5 | BAR_DETL 5/5 (KR_NET_WT not read), MAIN_STOCK KR_NWT 5 |
| After 5 → 6 | **BAR_DETL.KR_NET_WT 6.0**, ITM_GWT/NWT 6, LBR_AMT 3000; **MAIN_STOCK.KR_NWT 6.0** | **BAR_DETL.KR_NET_WT 6.000**, ITM_GWT/NWT 6, LBR_AMT 3000.00; **MAIN_STOCK.KR_NWT 6** (PUT 200, `Saved — voucher #22 · 1 tag(s)`) |
| Pictures | [`W1-top-ready-desk.png`](../evidence/round2/W1-top-ready-desk.png), [`W1-top-saved-desk.png`](../evidence/round2/W1-top-saved-desk.png) (Print Menu, Exit), [`W1-top-reopen-desk.png`](../evidence/round2/W1-top-reopen-desk.png), [`W1-top-edit-ready-desk.png`](../evidence/round2/W1-top-edit-ready-desk.png), [`W1-top-edit-saved-desk.png`](../evidence/round2/W1-top-edit-saved-desk.png) | [`W1-b361-new-ready-web.png`](../evidence/round2/W1-b361-new-ready-web.png), [`W1-b361-new-saved-web.png`](../evidence/round2/W1-b361-new-saved-web.png), [`W1-b361-edit-open-web.png`](../evidence/round2/W1-b361-edit-open-web.png), [`W1-b361-edit-ready-web.png`](../evidence/round2/W1-b361-edit-ready-web.png), [`W1-b361-edit-saved-web.png`](../evidence/round2/W1-b361-edit-saved-web.png) |

Result: **B361 closed** (E2-02 no longer reproduces). Desktop lock block 2 (LANE=W1): Tag Opening + the Sales Order blank-item check (4.4), released;
desktop left on company 01 2023-24 main window, Tran 1 ribbon, no tab open ([`W1-so-exit-desk.png`](../evidence/round2/W1-so-exit-desk.png)).

### 4. E3 fix rechecks (new commit)

Web on **3c050095** (#655, `lanes\W1\swapped.txt`). Desktop reference: E3's measurements of today on this same desktop build (findings `E3.md`,
pictures and snaps named there) plus my own desktop check for 4.4. All web vouchers are W1's own (party W1 KAPADIA 100224).

| # | Recheck | Desktop (expected) | Web 3c050095 | Result |
|---|---|---|---|---|
| 4.1 | **Wh Sales**, a saved loose line weighed again 4 → 5 g (B365) | E3 034/00010: RATE_CUT_ISU KR_FINE 5, TAG_GWT 5, TAG_NWT 5; MAIN_STOCK KR_FINE 5 (`E3.md` §9 step 1) | WHS/00025, W1 KAPADIA, 27/12/2026, F1GLD GrWt 4 touch 92 (fine 3.680), Save (POST 201); F1 + Enter reopened 00025, GrWt 5, Enter to TagNo line 2, Update (PUT 200, `Updated voucher 00025`): fine 4.600; **RATE_CUT_ISU ITM_GWT/NWT 5, KR_FINE 5.000, TAG_GWT 5, TAG_NWT 5; MAIN_STOCK ITM_GWT/NWT 5, ITM_FINE 4.600, KR_FINE 5.000** ([`W1-e3r-whs-s0-ready-web.png`](../evidence/round2/W1-e3r-whs-s0-ready-web.png), [`W1-e3r-whs-s0-saved-web.png`](../evidence/round2/W1-e3r-whs-s0-saved-web.png), [`W1-e3r-whs-s1-ready-web.png`](../evidence/round2/W1-e3r-whs-s1-ready-web.png), [`W1-e3r-whs-s1-saved-web.png`](../evidence/round2/W1-e3r-whs-s1-saved-web.png)) | **PASS** (B365 closed) |
| 4.2a | **Tax invoice**, old gold typed **0** on a saved bill (B366) | E3 026/00040: Old Gold Amt 0 accepted; SL_DATA **OLD_GL_AMT 0, OLD_GL 4.000 stays**; BILL_OS follows; linked URD 043/00008 untouched (PR_DATA, PR_DETL, AC_DATA party Cr / old-gold Dr) and still linked by SL_BILL_NO; deleted only with the bill (`TR_SALE.cs:18757-18760`, `:16159-16176`) | SL/00050, Ref W1B366, W1 KAPADIA, loose ORG 1 pc 2 g × 6000 = 12,000 + GST 360 = 12,360, Old Gold ₹ → URD modal OG 1 g touch 80 × 6000 = 4,800 → Done, Cash 7,560, Os 0; Save (POST 201): SL_DATA OLD_GL 1, OLD_GL_AMT 4800, linked **043/00012** SL_BILL_NO 00050. Reopen (F1), Old Gold ₹ typed **0**, Enter (no question), Os 4,800, Save (PUT 200, `Saved — Voucher #50`): **SL_DATA OLD_GL_AMT 0, BILL_OS 4800, CASH 7560; 043/00012 stays** (PR_DATA 4,800, SL_BILL_NO 00050; AC_DATA party Cr 4,800 / OLDGOLD Dr 4,800); SL AC_DATA party Dr 12,360 / Cr 7,560. **Reopen shows** Old Gold ₹ empty, totals `Old Gold Amt : 0.00`, panel `Old Gold purchase… 0.00 0.000 g · 043/00012` ([`W1-b366-sl-ready-web.png`](../evidence/round2/W1-b366-sl-ready-web.png), [`W1-b366-sl-saved-web.png`](../evidence/round2/W1-b366-sl-saved-web.png), [`W1-b366-sl-open-web.png`](../evidence/round2/W1-b366-sl-open-web.png), [`W1-b366-sl-og0-web.png`](../evidence/round2/W1-b366-sl-og0-web.png), [`W1-b366-sl-reopen-open-web.png`](../evidence/round2/W1-b366-sl-reopen-open-web.png)) | **PASS** for the bill amount, the Os and the purchase (stays posted and linked); **DIFF W1-07**: web also sets **SL_DATA.OLD_GL 0** (desktop keeps the weight, E3: 4.000); the reopen shows an empty cell and `0.000 g` |
| 4.2b | **Sales Order**, old gold typed 0 (B366) | linked URD only on a **T** Sales Order book (`TR_SALE_ORD.cs:11127-11201`) | — | **NOT TESTABLE in this lab**: no T-type Sales Order book on either app (desktop BOOK_DATA 020 / 701-705 BOOK_TYPE F; web SOR BOOK_TYPE null); making one = a book change, not allowed here. The web route is covered only by `apps/api/test/salesOrderLinkedPurchase.db.test.ts` (B366) |
| 4.3 | **Cash Received** moved to another date (B367): cash line keeps its first CLR_DATE | E3 001/00010: CASH_DATA.CLR_DATE stays 10/01/2024 after the date change (`TR_CASH.cs:1781-1794`, `:3022-3028`) | RCT/00018, W1 KAPADIA 1,000, date 20/12/2026, Save (POST 201): CLR_DATE 20/12/2026; reopen (F1), date **21/12/2026**, Save (PUT 200): **VCH_DATE 21/12/2026, CLR_DATE 20/12/2026** (stored 2026-12-19T18:30Z / 2026-12-20T18:30Z = IST midnight) ([`W1-e3r-crc-s0-ready-web.png`](../evidence/round2/W1-e3r-crc-s0-ready-web.png), [`W1-e3r-crc-s0-saved-web.png`](../evidence/round2/W1-e3r-crc-s0-saved-web.png), [`W1-e3r-crc-s1-ready-web.png`](../evidence/round2/W1-e3r-crc-s1-ready-web.png), [`W1-e3r-crc-s1-saved-web.png`](../evidence/round2/W1-e3r-crc-s1-saved-web.png)) | **PASS** (B367 closed) |
| 4.4 | **Sales Order**, Enter on a blank Item code (B369): the item help opens | **Measured now**: desktop Sales Order (new, 020), click TagNo, Enter → ItCode, Enter on the blank ItCode → `DataCare HD Help` with ItemName / ItCode / Group, items by name (999 GOLD, C5F PROD C5F, C8 GOLD ORNAMENT, DIAMOND, ...); Esc closes it and the cursor stays in ItCode; form left with Exit, nothing saved ([`W1-so-itcode-desk.png`](../evidence/round2/W1-so-itcode-desk.png), [`W1-so-blank-enter-desk.png`](../evidence/round2/W1-so-blank-enter-desk.png), [`W1-so-after-esc-desk.png`](../evidence/round2/W1-so-after-esc-desk.png), [`W1-so-exit-desk.png`](../evidence/round2/W1-so-exit-desk.png); `TR_SALE_ORD.cs:7764-7790`) | SOR new, date 27/12/2026, party 100224, Enter to `Item code 1` blank, Enter → **item help** (ItemName, ItCode, Group; 999 GOLD first, name order); Esc → back in `Item code 1` (no request sent) ([`W1-b369-itcode-web.png`](../evidence/round2/W1-b369-itcode-web.png), [`W1-b369-after-enter-web.png`](../evidence/round2/W1-b369-after-enter-web.png), [`W1-b369-after-esc-web.png`](../evidence/round2/W1-b369-after-esc-web.png)) | **PASS** (B369 closed); same columns and order |

#### W1-07 [B, low] Sales (tax invoice): old gold typed 0 on a saved bill — the web also clears SL_DATA.OLD_GL (weight), the desktop keeps it
- Severity: low (no money: OLD_GL_AMT, Os, the linked purchase and the postings are right on the web; the old-gold weight column of the bill and the
  reopened screen differ).
- Scenario: as 4.2a: SL with a linked URD old gold 1 g (4,800), saved; reopen, Old Gold ₹ = 0, Enter, Save.
- Desktop (E3, same build): SL_DATA OLD_GL_AMT 0, **OLD_GL 4.000 stays** (E3 026/00040, `E3.md` §1 E3-01, snaps `sl-s12-d.json`): case 9 of the Old Gold
  cell does nothing for 0 (`TR_SALE.cs:18757-18760`), so the weight label keeps the linked purchase's weight and the save writes it.
- Web (3c050095): SL_DATA OLD_GL **0**, OLD_GL_AMT 0; the reopened bill shows Old Gold ₹ empty and `0.000 g` ([`W1-b366-sl-reopen-open-web.png`](../evidence/round2/W1-b366-sl-reopen-open-web.png)).
- Needed: keep OLD_GL (the linked purchase's weight) when only the amount is typed 0, as the desktop, or record it next to the B366 adaptation.
  Why: Sales Report / bill print columns that read OLD_GL would show the metal taken although the amount is 0, on the desktop; the web shows none.
- Fix hint: `apps/api/src/modules/sales/linkedOldPurchaseSale.ts` (B366 `oldMetalOff`), `apps/web/app/(app)/txn/sales/SaleSettlementPanel.tsx`.
- Verify: 4.2a again → SL_DATA OLD_GL 1 (web) / weight of 043/00012 kept.
- Plan check: B366 (#655) covers the amount and the purchase; the weight is not mentioned in `docs/parity/functions/sales.md` SAL-469 note.

### Findings (proposed rows; the lead numbers them)

#### W1-01 [U] Report prints — a zero amount or weight prints `0.00` / `0.000` on the web, `-` on the desktop
- Severity: low (look of printed reports)
- Desktop: Ledger list print (`Ledr`), Stock Report Item print, HuId print and the Approval voucher print show a zero Rate / Item Amt / amount / weight as
  `-` ([`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png), [`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png), [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png), [`W1-b-6view-desk.png`](../evidence/round2/W1-b-6view-desk.png)). Not every field: Lbr/Oth/Bill amounts on the
  approval report and the order report print `0.00` (question b), so the rule is per field (Crystal "show zero as" on that field).
- Web: the same cells print `0.00` / `0.000` / `0` ([`W1-led-print-web.png`](../evidence/round2/W1-led-print-web.png), [`W1-stk-print-web.png`](../evidence/round2/W1-stk-print-web.png), [`W1-huid-print-web.png`](../evidence/round2/W1-huid-print-web.png)).
- Needed: per report, the fields the desktop rpt shows as `-` when zero print `-` on the web (Ledger list: Debit/Credit/weights; Stock Item: all
  figures; HuId: HuWt..; Approval voucher: Rate, Item Amt). Verify: the three web prints above show `-` in those cells.
- Plan check: none found for zero display in report prints.

#### W1-02 [U] Stock Report Item print — Code and Item Name are the first columns on the web, the last on the desktop
- Severity: low. Desktop column order: Op Pcs, Op Net, In Pcs, In Net, Out Pcs, Out Net, Cl. Pcs, Cl. Net, Code, Item Name ([`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png));
  web: Code, Item Name, then the eight figures ([`W1-stk-print-web.png`](../evidence/round2/W1-stk-print-web.png)). Needed: desktop order. Verify: web Stock Report > Item > Print.

#### W1-03 [U] Sales Report / Purchase Rpt prints — flat one-line table on the web, two-line bill + item layout on the desktop
- Severity: low (amounts equal). Desktop prints each bill as a bold row (date, vch, party, Net Amt, Disc, Tax, Bill Tot) with its item rows beneath under
  a second header line (Tag No, Item, Pcs, GrossWt, Net Wt, Rate, L.Rate, LbrAmt, Net Amt), company name + address on top, grand total row
  ([`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png), [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png), [`W1-pr-print-desk.png`](../evidence/round2/W1-pr-print-desk.png), [`W1-pr-print-end-desk.png`](../evidence/round2/W1-pr-print-end-desk.png)). Web prints one wide table with every
  column side by side plus Rof Amt and old-gold columns, no company heading ([`W1-sr-print-web.png`](../evidence/round2/W1-sr-print-web.png), [`W1-pr-print-web.png`](../evidence/round2/W1-pr-print-web.png)).
- Needed: the desktop SalesRpt / PurcRpt layout (two header lines, bill row then item rows, company heading). Plan check: related to the report-layout
  rows (D8 family); not found for these two prints.

#### W1-04 [G] Approval Report (and Order Report) — the bottom Print does nothing, the PDF is a generic export, not the desktop report
- Severity: medium (the approval list is handed to the customer / checked daily)
- Desktop: Approval Isu / InOut / Panding each open the Crystal report directly (`Party Wise Approval Issue ...`, [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png)): party heading,
  voucher heading, lines, voucher subtotal, Party Total, one page per party; ItmAmt zero blank, BillAmt has no subtotal (question b).
- Web: bottom `Print` has no action (`web/apps/web/app/(app)/reports/approval-report/page.tsx:311`, also `order-report/page.tsx:274`); `PDF` gives a
  generic styled export with extra columns BAND, PARTY CODE, BOOK, SR NO, STATUS and a grand total ([`W1-apr-print-web.png`](../evidence/round2/W1-apr-print-web.png)).
- Needed: Print (and PDF) = the desktop AprIsu layout: columns Vch No, Date, Party_Name, Tag No, Pcs, Gr Wt, Net Wt, ItmAmt, Lbr Amt, Oth Amt, BillAmt;
  groups party > voucher; voucher subtotal and Party Total without BillAmt; ItmAmt blank when zero; no grand total; no BAND/STATUS columns.
- Verify: web Approval Rpt > Approval Isu > Print opens that document. Plan check: none found (D8 covers master lists only).

#### W1-05 [U] Cash Bank print — title `Cash and Bank Report From ...` on the web, `Ledr Report From ...` on the desktop
- Severity: low. Desktop [`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png) (`Ledr Report From 22/12/2023 To 22/12/2023`); web [`W1-cb-print-web.png`](../evidence/round2/W1-cb-print-web.png). Rows and balances equal for
  the P-lane vouchers. Needed: the desktop title text, or record as a decided wording.

#### W1-06 [record] HuId Report print — the desktop print lists a tag once per BAR_DETL row, so its totals exceed its own grid; the web prints the grid
- Desktop: grid 27 rows / 152.2 / 150.7 (= TAG_STOCK_PRINT 27 rows, SQL); print 41 records / 227.700 / 224.700 (ORG00002 printed 4 times)
  ([`W1-huid-stock-desk.png`](../evidence/round2/W1-huid-stock-desk.png), [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png), [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png)). Cause: `TagHuIdRpt.rpt` links TAG_STOCK_PRINT to BAR_DETL on
  CO_CODE + TAG_NO + ITM_GWT (`extraction_output/rpt_xml/TagHuIdRpt.xml` TableLinks), and a tag that came back (GSRTN / CRNOT) has several BAR_DETL rows
  of the same weight; `Stk_Insert` itself copies one row per grid line (`RP_HUID.cs` NextDm :2166-2185).
- Web: print totals = grid (33 / 137.250 / 131.400) ([`W1-huid-print-web.png`](../evidence/round2/W1-huid-print-web.png)). Proposed: record as a desktop report defect not to copy.

### Coverage
- Q a/b/c: answered on the desktop with pictures (above).
- Ten Lite report prints: desktop View worked for all ten (Crystal runtime); web print opened for all ten (Approval via PDF, Order via Download PDF,
  HuId via its Print = PDF download, Gstr 3 = PDF download).
- Not compared: totals across apps (different lab data), except the P-lane rows (P7 did those per bill).
- B361: both apps, own new tag, re-weighed and read by SQL (PASS). E3 rechecks: 4.1, 4.2a, 4.3, 4.4 on the web (new build) through the screens;
  desktop references from E3 (same build, today) and 4.4 measured again on the desktop; 4.2b not testable (no T Sales Order book).
- Lab notes: the web Stock Report raised `Please Check Voucher Date in Entry Because Entry Date > Curent Date... Book = Credit Note And VchNo =
  00006....` (desktop text, `RP_STOCK.cs` NextDm :3701; a web credit note dated after today = lab data). Desktop dates on Gst Report default to
  27/12/2026 while the main window shows 26/12/2026 (clock passed midnight in the app's own date; no effect). [`W1-b366-sl-err-web.png`](../evidence/round2/W1-b366-sl-err-web.png) is the dry run's
  stop, not an error. The covered rectangle in [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png) hides a realistic party name of another lane's bill.

### Data created by W1 (round 2)

| App | What |
|---|---|
| Desktop | Tag Opening 000/00015 tag ORG00060 (ORG 6 g after the re-weigh, LbrRate 500, `W1 B361 REWEIGH TEST`). Nothing else saved (Sales Order opened and left with Exit; approval vouchers and reports only viewed) |
| Web | Tag Opening TOP/00022 tag ORG100093 (6 g); Wh Sales WHS/00025 (W1 KAPADIA, F1GLD 5 g touch 92); Sales SL/00050 (Ref W1B366, old gold 0 after the edit) with linked URD 043/00012 (4,800); Cash Received RCT/00018 (W1 KAPADIA 1,000, 21/12/2026) |
