# Win(2) fix verification, round 4 + desktop answers + real data (21 Dec 2026)

Lab web built from `main` **acd11820** (contains #476 #481 #482 #483 #487 #488 #489 #490 #492; #491 not yet). Lanes:
V11 (web re-test of those merges at 1366x768), D1 (desktop answers asked by the Mac on issue #480, live Lite NextDm +
source), R3 (real 2024-25 / 2025-26 replay on acd11820, **aggregates only**). Earlier rounds:
[1](WIN2-VERIFY-1.md), [2](WIN2-VERIFY-2.md), [3](WIN2-VERIFY-3.md).

## Summary

- **V11: 28 PASS** (U249, U250, U252, B242 web, B243, U251, B245, B244, U100 x3, U253, U254 + B145 delete, U255-U261,
  B246 with fresh evidence); U02 partial (Sales 49 px while no book, U279); new low U280 (Tag Cancel first Update);
  B247 and B240 blocked by lab data (B247 re-test on a new F-type return book next round).
- **D1:** U100 data type C refusal never reachable on Lite; Lite MRP tag: hidden cells blanked, Wh Sales prices at MRP,
  Sales puts MRP in labour, and **the two desktop sources disagree on when MRP pricing applies** (decision for the
  fixing session); B243 Y path has no tag grid; U259: the Mac's reading is right.
- **R3 (R24):** 2,493 differences (was 2,959), 7 refusals (was 29); Rate Cut 17/19 (was 0), Sales Order 7/42 (was 4);
  the 15 linked URD sales replay with 0 old-gold / outstanding differences (B26 part 1), B29 ledger shape PASS, B241,
  B242, B245 PASS; G47 unchanged; new real items B252-B255 and harness items B256.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| U279 | Sales still scrolls at 1366x768 while no book is chosen | WP-A2 |
| U280 | Tag Cancel: the first Update after typing a real tag only resolves the tag | WP-T4 |
| B252 | Purchase kasar and cheque legs keyed 55/56 | WP-T1 |
| B253 | Sales KR_NET_WT defaults to the line net weight | WP-T3 |
| B254 | Sale with old metal >= bill total, kasar and cash paid back: web BILL_OS = -KASAR_AMT (desktop 0) and one extra day-book row 03 | WP-T3 |
| B255 | Purchase ledger/day-book numbering: newer desktop build (R25) follows the source (leg 09, day-book rows 13 and 20), the web follows the older R24 numbering | WP-T1 |
| B256 | Replay oracle: listed build-differences and the G59 command | WP-D2 |

## Lane V11 (web re-test)

## VERIFY-V11 (Win(2) fix verification round 4, lane V11; web main acd11820, company 01, year 2026-27, 1366x768)

Test data: party `V11 RAMESH` (web, Party master, saved `Data Are Saved.`). Drivers: `lanes\V11\`. Desktop behaviour from the round-2/3 findings (VERIFY-V6/V7/V9/V10, QA-Q1/Q2) and the source lines cited; desktop re-run only where stated.
PR #491 (B248, B249) is not in acd11820 (still open on GitHub): skipped.

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| U02 every voucher screen fits 1366x768 | #476 | PARTIAL (V11-01) | `lanes\V11\fit.mjs`, document 768/768 and no horizontal overflow on every screen. Work-area (`main.content`) scroll height / visible: Purchase Rtn 724/724, Sales Return 724, Wh Sales 724, Sales Order 724, Purchase 724, Tour 724, Tour Return 724, Company 724, Tag Opening / Stock Adjust / Tag Cancel 724 = no scroll (round 3: 1202 / 1766 / 1678 / 1353 / 1467 / 729 / 729 / 730). **Sales still scrolls: 773/724** (49 px; the Print file / HUID row and the top of the heading are out of view). | `V11-U02-sales-open-web.png`, `V11-U02-sales-scrolled-web.png`, `V11-U02-purchase-open-web.png` |
| U249 first focus | #481 | PASS | 1.5 s after load: Stock Adjust `stock-adjust-vch-no` = 00005 focused, Tag Cancel `tag-cancel-vch-no` = 00005 focused, Company `company-CO_NAME` (Name) focused. Caret at the end, not selected; desktop uses a plain `tVchNo.Focus()` / `CurActCtrl = tCoName` (TR_TAG_CAN.cs:4649, :4735, MS_COMPANY.cs:5752), which does not select either. | `V11-U249-sa-web.png`, `V11-U249-tc-web.png`, `V11-U249-co-web.png` |
| B246 CARD A/C card help + card legs | #492 | PASS | Migration `20261220140000_card_account` applied (AC_MAST CARD / `CARD A/C`). Sales, book SL, V11 RAMESH (100222), ORG 1 pc 2 g rate 6000 (12,000 + GST 360 = 12,360), Card ₹ 12360 + Enter: help opens with columns AcName / AcCode / GrName: `BANK A/C  BANK  BANK CURRENT A/C`, `CARD A/C  CARD  SUNDRY D/R - CARDS` (desktop lists BANK A/C and CARD A/C, Q1-01). ArrowDown + Enter: Card A/c = CARD, caption `CARD A/C`. Saved with Alt+S: `Saved — Voucher #14`. SQL: SL_DATA 00014 CARD_AC `CARD`, CARD_AMT 12,360; AC_DATA legs 01 party Dr 12,360, 07 SALES Cr 12,000, 09 GST Cr 360, **17 party Cr 12,360 (LD CARD), 18 CARD Dr 12,360** (Ac_Ledr.cs:120-122); nothing on BANK. | `V11-B246-help-web.png`, `V11-B246-picked-web.png` |
| U255 Sales card caption after save | #490 | PASS | Same sale: before save the caption `CARD A/C` sits beside the Card A/c box; right after `Saved — Voucher #14` the box is empty (placeholder) and no caption remains (`near` text only `Card A/c`); voucher box 00015, party WALKIN. | `V11-U255-web.png` |
| U253 Sales / Purchase bottom bar | #489 | PASS | Sales and Purchase (book 041) bottom bar: `Print`, `Save`, `Cancel`, `Delete`, `Exit` (P, C, D, x underlined). Sales Alt+S saved #14; Load 00014: Save reads `Update Invoice`; Alt+P opens the print window (same as clicking Print: a new window each time); Alt+C clears (vch 00015, party WALKIN, caption back to `Save`); Alt+X leaves the screen (Sales and Purchase). Header New / Delete / Exit buttons gone. Sales with book SL fits (724/724). | `V11-U253-sales-loaded-web.png`, `V11-U253-purchase-web.png` |
| U254 Sales Return Delete + SRNO_MAST | #489 | PASS | Sales Return bar: Print, Save, Cancel, Delete, Exit. Saved SRT 00010 (V11 RAMESH, orig book SL, Items Given tag ORG100019 5 g rate 6000 + labour 500 = 30,500; my own tag from Purchase 041/00021). Open 00010, Delete: confirm `Are You Sure To Delete This Voucher now?` (Yes), then `Delete Success.` (TR_SALE_RTN.cs:15074, :15103); `DELETE /api/sales-returns/00010` 200; SL_DATA SRT 00010 gone; **SRNO_MAST row of ORG100019 (TAG_SRNO 000038, VCH_SRNO 38) deleted**, as the desktop `DELETE FROM SRNO_MAST ... VCH_SRNO = MSG[M,29] AND TAG_NO = MSG[M,1]` (TR_SALE_RTN.cs:15084). Form then cleared (Vch No 00010 = next free number). | `V11-U254-filled-web.png`, `V11-U254-saved-web.png`, `V11-U254-opened-web.png`, `V11-U254-deleted-web.png` |
| B145 delete half (Sales Return) | #489 (#478) | PASS | Same as U254: the save leaves the tag's SRNO_MAST row untouched (000038 present after save, as the desktop), the GUI Delete removes it. Hallmark Purchase / Tag Split stay non-Lite (round 3). | as U254 |
| U256 Sales Return refund banner | #490 | PASS | SRT 00009: V11 RAMESH, orig book SL, Returned Items ORG 1 pc 2 g rate 6000 = 12,000, Cash Amt 12,000 (Outstanding 0). Save: banner `Return saved — Voucher #9` and the Print Menu (Original / Duplicate / Triplicate, Print, View, Exit); no `credited` / customer wording anywhere on the page. (Import of SL 00014 was refused `This Sales Bill Is All ready Import...In...00008 ...`: another lane's SRT 00008 of 19 Dec carries BILL_NO 00014 from an older SL 00014; lab data, not a fix issue, so the line was typed.) | `V11-U256-filled-web.png`, `V11-U256-web.png` |
| U100 Sales Return empty Save | #488 | PASS | Fresh Sales Return, Save: web message `Please Insert Item Value and try` (desktop first refusal TR_SALE_RTN.cs:12398-12405); no browser bubble (no field carries a validation message). | `V11-U100-sr-empty-web.png` |
| B243 Purchase without hallmark tax | #483 | PASS | CO_SET_NEW company 01 `PURC_WITH_HMTAX` = N. Purchase book 041 (PURCHASE): no Hallmark Amt / Hallmark GST % / Hallmark A/c box on the screen (header, items, tags, totals: Net, Disc, Tax, Tax Amt, Tcs, Rof, Total). Saved 041/00021 (V11P1, ORG 5 pcs 25 g touch 100 rate 6000, L Rate 100, tags ORG100019-23 of 5 g): PR_DATA HM_AMT 0, TAX_AMT 4,575, TOT_AMT 1,57,075. | `V11-ptag-filled-web.png` |
| B247 Purchase Rtn on a non-tax book | #492 | BLOCKED (lab data) | Migration `20261220150000_purchase_return_book_type` applied, but web BOOK_DATA PRT is still BOOK_TYPE **T** because PRT holds taxed returns: PR_DATA PRT 00001 (TAX 2,085.39, party 100206), 00007 (1,800, 100217), 00008 (1,830, V10's 100218); TAX_DATA has 6 PRT rows. As the migration intends, it stays T; I did not set F in Books (not allowed with taxed returns on it) and there is no other PURC RETURN book. The F-book behaviour (no tax proposed, 61,000 legs 01/11 only) cannot be shown on this company. Needs a lab without taxed PRT returns, or a second F return book. | SQL |
| U100 Wh Sales Save live | #488 | PASS | Fresh Wh Sales (book WHS, Voucher No 00009): Save is enabled; Save on the empty form shows `Please Insert Party and try` (TR_WH_SALE.cs:12854); the API answers 400 and nothing is saved. | `V11-U100-whs-empty-web.png` |
| U258 Wh Sales Enter after TagNo | #490 | PASS | Party 100222 + Enter lands in `TagNo Issue line 1`; typed ORG100020 (my tag) + Enter: row filled, focus `ItCode Issue line 1` = ORG (round 3: BODY); further Enters: Pcs (1), GrWt (5), OthWt, NetWt (5). Desktop moves to the next cell of the row (TR_WH_SALE.cs:10180-10300); ItName / HuId are not stops on the web Lite row. | `V11-U258-web.png` |
| B244 Wh Sales next number after save | #488 | PASS | Same voucher, ItRate 6000 (30,000 + labour 500): Save -> status `Saved voucher 00009`, Voucher No at once `00010`, button `Save` (round 3: kept 00007 / `Update`). Focus after the save is BODY (desktop prints right after CLEAR_DATA, TR_WH_SALE.cs:13481-13483; print-after-save is B147, #495 not in this build). | `V11-B244-whs-filled-web.png`, `V11-B244-whs-saved-web.png` |
| B245 Wh Sales legs MAIN_USER / DATA_TYPE, day-book names | #487 | PASS | WHS 00009 AC_DATA legs 01 (party Dr 30,000, IT_TYPE G, SIGN +), 02 (SALES Cr 30,000), 15 (party Dr 500 LBRINC), 16 (LBRINC Cr 500): every leg MAIN_USER `admin` (= RATE_CUT_DATA.MAIN_USER, the user, Ac_Ledr.cs:615-655 `A.MAIN_USER`), DATA_TYPE `A` (= BOOK_DETL.DATA_TYPE, `B.DATA_TYPE`). ROJ_MEL_DATA: 03 party `WSALE - V11 RAMESH` Dr 30,500, 04 SALES `WSALE - V11 RAMESH` Cr 30,000, 27 LBRINC `LBR - V11 RAMESH` Cr 500, IT_DESC '' (Ac_Rojmel.cs:221-311: `B.BOOK_SNAME + ' - ' + A.AC_NAME`, row 27 `'LBR' + ' - ' + A.AC_NAME`). Desktop Next23 book 034 rows have the same shape: MAIN_USER = user (ABC), DATA_TYPE A, Rojmel `WSALE - C2 MEHTA` / `WSALE - Q2 RAMESH` on 03/04. Real-data counts are the replay lane. | SQL |
| U257 Sales Order header Enter flow | #490 | PASS | Opens in Order number (00008); Enter -> Order date (21/12/2026); Enter -> Ref No box (`sales-header-billNo`, now in the header); typed V11SO, Enter -> Customer account; 100222 + Enter -> `Tag item 1`. Desktop Vch No > Vch Date > Ref No > Party Code > grid TagNo (TR_SALE_ORD.cs:10334-10341). Not saved. | `V11-U257-web.png` |
| U100 Sales Order no party | #488 | PASS | Fresh Sales Order, no party, Item code ORG, Gross 2, Rate 6000, Save: `Please Insert Party and try` (TR_SALE_ORD.cs:9040); no sales-order request sent (round 3: `Customer is required`). | `V11-U100-so-noparty-web.png` |
| B244 Approval Isu Cancel shows next number | #488 | PASS | `/txn/tour` opens with Vch No 00010; Cancel on the fresh screen keeps `00010` (round 3: empty). Saved V11 RAMESH, tag ORG100021: `Saved — Approval Issue #10`, box 00011; Cancel then still shows `00011`. Desktop CLEAR_DATA writes the next number (TR_APR_ISU.cs:5697-5768). | `V11-B244-ai-cancel-open-web.png`, `V11-B244-ai-cancel-web.png` |
| U259 Approval Rtn Enter flow | #490 | PASS (as the source, per the Mac note) | `/txn/tour-return` opens in Vch No 00005; Enter -> Vch Date; Enter -> **Isu No** (round 3: Party Code); Enter on the blank Isu No opens `Pending Approval Issues` (Vch No, Vch Date, Party Name, Issued, Adjusted, Balance, Year, Book); picking my 00010 fills **only Isu No** (= 00010, party still empty, focus back on Isu No); Enter there: confirm `All Item In This Voucher Import?` (Yes) -> Party Code 100222 / V11 RAMESH filled, status `Loaded 1 open line(s) from issue 00010`, line ORG100021 ORG 1 pc 5 / 5. Matches TR_APR_ISU.cs:7233-7242 and :7582-7628 as the Mac read them (the round-3 screenshot that showed the party right after the pick is superseded). Not saved. | `V11-U259-list-web.png`, `V11-U259-picked-web.png`, `V11-U259-web.png` |
| U261 Approval grid widths, Total Pcs | #490 | PASS | Approval Isu row: Tag 110 px, Item 90 px, Pcs 50, Gross / Net / Touch 76, Fine visible (round 3: Tag / Item ~20 px). Approval Rtn after the import: Orig Sr 56, Tag 110, Item 90, Pcs 50, Gross / Net Wt / Touch% 76, Fine column on screen; **Total Pcs 1** with the trailing empty line (which carries default Pcs 1) not counted (round 3: 2). | `V11-U261-isu-web.png`, `V11-U259-web.png` |
| U260 Purchase Rtn Enter on Voucher No | #490 | PASS | Opens in Voucher No 00009; Enter -> Voucher date; Enter -> Bill No (typed V11R1); Enter -> Supplier account; 100222 + Enter -> Tag of line 1 (round 3: stuck on `Load`). Desktop Vch No > Vch Date > Ref No > Party Code > TagNo (TR_KR_ISU.cs:5709-5762). Not saved. | `V11-U260-web.png` |
| U252 Tag Cancel stone-row confirm | #481 | PASS | Tag Cancel, ORG100022 picked, Add stone row (2 rows), row remove x: in-page box `This Row Record will Removed permantley ?` with Yes / No; No keeps the row (still 2); Yes removes it and shows the box `Record is Deleted....` with OK (TR_TAG_CAN.cs:1989-2018; desktop shots `V9-tagcancel-ctrld-desk.png`, `V-U13-tagcancel-stone-desk.png`). Then saved `Saved voucher 00005` (TGC 00005, ORG100022). | `V11-U252-added-web.png`, `V11-U252-confirm-web.png`, `V11-U252-web.png` |
| U250 (1) sale-linked purchase Delete text | #481 | PASS | Sales SL 00015 (V11 RAMESH, ORG 2 g 6000 = 12,360; Old Gold purchase OG 2 g touch 100 rate 5000 = 10,000 on book 043; cash 2,360) made the linked purchase 043/00006. Purchase, book 043, Voucher No 00006 + Enter: banner `Old gold taken on sale SL/00015 — edit it from that sale`, bar Delete **enabled**; Delete: no Are-You-Sure, message `You Cant Delete This Voucher Becouse Voucher Is Linkd With Sales And Vch No = 00015 Please Delete Then First ....` (`DELETE /api/purchases/00006` 400; PR_DATA 043/00006 still there). Desktop TR_PURC.cs:13852-13856 (LinkBook = BOOK_DATA.BOOK_NAME of the sale book). | `V11-U250-purchase-loaded-web.png`, `V11-U250-purchase-delete-web.png` |
| U250 (2) Tag Cancel typed tag without tag id | #481 | PASS (text) + V11-02 (low, nearby) | TGC 00005 re-opened with `Previous voucher`; TagNo line 2 typed `ORG100023X` (no lookup resolves it), Update: red message `ORG100023X  This TagNo Has No Tag Id Please Re Enter This Tag and Try...` (TR_TAG_CAN.cs:5000-5003), no request sent; the tag help list then opens over the screen (focus in Help search). Nearby: typing a real tag (ORG100023) over line 1 and clicking Update the first time only resolves the tag (image shows `ORG100023 / 42`) and saves nothing, with no message; the second click sends the PUT (intercepted, not written). See V11-02. | `V11-U250-tc-notagid-web.png`, `V11-U250-tc-realtag-web.png` |
| U251 Hz prints look | #483 | PASS | Ledger Report, 01/04/2026-31/12/2026, Vch Summ, party C1 RAMESH (100203, read only). Silver, `Silver Report Summery` No (JmUdFineSlHz) and Gold, `Hz Jama Udhar Gold Voucher Wise Summ Report` No / Yes: no voucher-number heading lines; dates `01/12/26` (dd/MM/yy); `Opening Balance 0.000 0.00` on both halves; each half ends with its totals line (Gold `13.000 13.000 407943`, Udr `40.000 40.000 586843`; Silver weights blank, `333843`) and its own `Closing Balance 0.000 407943` (Silver `0.000 333843.00`, 2 decimals); then `Net Fine Balance 0.000 Udhar`, `Closing Balance 5000.00 Jama`. Gold Yes (Party Name layout): `Oth / Cut` carries the cut rate on RATE CUT rows (6000.00 / 5000.00), no `Fine Jma ... Amount Jma ...` footer. Same layout as the desktop print `V9-G111-gold-yes-desk.png` / `V-G111-silver-hz-desk.png` (desktop also prints the company address line: the web company 01 has CO_ADD1-3 null, so this cannot be compared here). | `V11-U251-Silver-no.pdf`, `V11-U251-Gold-no.pdf`, `V11-U251-Gold-yes.pdf`, `V11-U251-Silver-no-web.png` |
| B242 Rate Cut day-book name | #482 (#487) | PASS (web side, by the shared writer) | The Rate Cut screen is not in the Lite web (`/txn/rate-cut`: `This screen is not part of the Lite edition.`), so no Rate Cut can be typed here. Rate Cut now posts through the same `buildWholesaleRojmel` as Wh Sales (plan row); on the Wh Sales voucher WHS 00009 the day book carries the desktop names `WSALE - V11 RAMESH` (rows 03/04) and `LBR - V11 RAMESH` (row 27) = `B.BOOK_SNAME + ' - ' + A.AC_NAME` (Ac_Rojmel.cs:223-237). The 19 real Rate Cuts are the replay lane. | `V11-B242-open-web.png`, SQL (B245 row) |
| B240 URD book with no account rows | #482 | BLOCKED (web data) | No book of that shape on the lab web company (every BOOK_DATA row of company 01 has a MAIN_BOOK; 043 GLURD is a configured PURCHASE book with account rows: its linked purchase 043/00006 above posted normally). Making one (Books master, blank transaction name, empty grid) would change company 01's book setup, which this lane may not do. Code is in the build (`purchaseBookPostsNothingTx`, api `modules/shared/bookPolicy.ts`, `modules/purchase/purchase.ts`). The real book-043 check is the replay lane. | - |
| B248, B249 | #491 | not in this build | PR #491 still open (not in acd11820): skipped. | - |

Test data left on the web (all V11 RAMESH 100222): Purchase 041/00021 (V11P1, tags ORG100019-23); Sales SL 00014 (card, CARD A/C) and SL 00015 (with Old Gold purchase 043/00006); Sales Return SRT 00009 (cash refund); SRT 00010 saved and deleted (ORG100019 back in stock, its SRNO_MAST row removed); Wh Sales WHS 00009 (ORG100020); Approval Isu TUR 00010 (ORG100021, not returned); Tag Cancel TGC 00005 (ORG100022). Not saved: Sales Order, Approval Rtn, Purchase Rtn (header flows only). Desktop: not touched, lock not taken (desktop behaviour from the round-2/3 findings, source lines and existing desktop shots).

Observation (not filed, outside these rows): tags made through the Purchase tag grid store `BAR_DETL.ITM_TOUCH` 0 with `ITM_FINE` = net (ORG100021/22: touch 0.000, fine 5.000, while the item line had touch 100), so Approval Isu / Tag Cancel show Touch 0 next to Fine 5. My driver did not type a touch in the tag rows; whether the desktop copies the line touch into each tag was not checked here.

### Findings

#### V11-01 [U] Sales: the Sales Invoice screen still scrolls 49 px at 1366x768 (rest of U02 after #476)
- Severity: low
- Scenario (exact, repeatable): web `/txn/sales` at 1366x768, nothing typed (no book chosen yet), read `main.content` scrollHeight / clientHeight; scroll to the end.
- Desktop (expected): every Lite voucher form fits the 1366x768 work area with no scroll (U02; TR_SALE designer is a fixed 1366-wide form, bottom bar always visible).
- Web (actual): `main.content` 773 / 724 on open: the heading top and the `Print file` / `HUID` / `Print file` row sit below the visible area (`V11-U02-sales-scrolled-web.png`). With book SL chosen it fits (724/724), and after a save the green `Saved — Voucher #14` panel adds another block below the fold (`V11-U255-web.png`). The other 11 voucher screens measured (Purchase Rtn, Sales Return, Wh Sales, Sales Order, Tag Opening, Purchase, Tour, Tour Return, Stock Adjust, Tag Cancel, Company) fit 724/724.
- Evidence: `V11-U02-sales-open-web.png`, `V11-U02-sales-scrolled-web.png`; driver `lanes\V11\fit.mjs`, `lanes\V11\u02s.mjs`.
- Edition check: Sales is a Lite menu; the U02 row covers all Lite voucher screens.
- Needed: the Sales screen fits 1366x768 in all its states (no book, book chosen, after save banner) with no work-area scroll; Why: the operator should never need the mouse wheel on the billing screen.
- Fix hint: `app/(app)/txn/sales/page.tsx` layout (the before-book state renders an extra row; the saved banner could replace the status line instead of adding a block).
- How to verify: `fit.mjs` reports `main.content 724/724` on `/txn/sales` on open, after choosing SL and right after a save.
- Plan check: U02 (ticked, #476) - this is its remaining screen; browser case `voucher-shell.chrome.fits-1366x768.*` apparently measures with a book chosen.

#### V11-02 [U] Tag Cancel: first Update click after typing a tag over a loaded line only resolves the tag; nothing saved, no message
- Severity: low
- Scenario (exact, repeatable): web Tag Cancel, `Previous voucher` (TGC 00005, line 1 ORG100022), click TagNo line 1, Ctrl+A, type `ORG100023` (an in-stock tag), Esc, click Update once; then click Update again.
- Desktop (expected): Save acts on the first click: the edit save either refuses a row whose tag id cell is 0 with ` <tag>  This TagNo Has No Tag Id Please Re Enter This Tag and Try...` (TR_TAG_CAN.cs:5000-5003) or saves; there is no silent first click.
- Web (actual): first click: the line resolves (tag image `ORG100023 / 42`), no PUT, no message, focus back on TagNo line 1 (selected); second click: `PUT /api/stock/tag-cancel/00005` is sent (I intercepted it, nothing written). The unresolvable case (`ORG100023X`) does show the desktop text on the first click.
- Evidence: `V11-U250-tc-realtag-web.png`, `V11-U250-tc-notagid-web.png`; driver `lanes\V11\tc4.mjs`, `tc3.mjs`.
- Edition check: Tag Cancel is a Lite menu (Other > Tag Cancel).
- Needed: one Update click both resolves the typed tag and continues the save (or shows the refusal), so the operator is not left thinking the voucher was updated; Why: a silent no-op on Update leaves the old tag cancelled and the new one in stock without the operator noticing.
- Fix hint: `components/TagCancelForm.tsx` save handler: await the pending tag lookup (blur) and then run the save instead of returning.
- How to verify: same steps: one Update click gives `Saved voucher 00005` (or the desktop refusal) and TAG_CAN rows show ORG100023.
- Plan check: U250 (ticked) covers only the unresolvable-tag text; U266 (typed tag loses focus / Sign empty, filed by final QA) is related but is about a new voucher, not the swallowed Update click.

## Lane D1 (desktop answers)

## D1: desktop answers for issue #480 (U100 data type C, Lite MRP tag, B243 HM tax tag grid, U259 re-check)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, dates typed as 15/12/2023. Source authority:
`unified/src/csharp/DataCareNext/` (Jun 2026). NextDm's own source is `unified/src/csharp_nextdm/DataCareNext/`; where its
line numbers or logic differ, both are given. Screenshots are in `evidence\desktop\`. SQL was read with
`scripts\sql-desktop.ps1 Next23 ...` (read-only).

**BLOCKED / cleanup still open (21 Dec 2026, about 05:50 IST).** The Windows session locked itself while I was cleaning up
(`LogonUI.exe` and `LockApp.exe` are running, and every screenshot is a plain blue screen), so the desktop GUI can't be
reached. The desktop lock is released. Two things are left on the desktop:
1. **Party `D1 PARTY` (000215)** still exists in AC_MAST. Its Party master tab (`Party 9`) is open with the box
   `Are You Sure To Delete This Record now?` (or the voucher wording) waiting for an answer. Nothing else references
   the party: OP_DATA 0, AC_DATA 0, APR_DETL 0, RATE_CUT_DATA 0, SL_DATA 0. After unlock: answer **Yes** (it deletes the
   party) or No, then close the tab with its own Exit.
2. **Tag Opening 000/00006, tag `ORG00011`** (ORG, 1 pc, 5.000 g, Mrp 25000) is still in BAR_DATA / BAR_DETL /
   MAIN_STOCK (1 row each). It can't be deleted on this lab desktop. The Tag Opening Delete writes DELETE_DATA, deletes
   the tag's SRNO_MAST row, and then runs `ExeQuteImg("DELETE FROM TAG_IMAGE_DATA ...")` against the missing
   `NextImage` database (NextDm `TR_TAG_OPBL.cs:11219-11221`). That throws `Unhandled exception ... Cannot open database
   "NextImage" requested by the login. The login failed. Login failed for user 'sa'.`, so the MAIN_STOCK / BAR_DATA /
   BAR_DETL deletes at `:11223-11227` never run. Result: one DELETE_DATA row (000/00006 `Opening Stock`), the SRNO_MAST
   row removed, and the tag still in stock (`D1-q2-tagop-delask.png`, `D1-q2-tagop-deleted.png`). This is a lab
   incident (the missing NextImage database, already known from C1/C8/Q1/Q3), not a web finding. The lead decides
   whether to leave the tag or remove it some other way. I did not work around it.

Everything else I created was deleted on the desktop and checked with SQL. I left Ledger Report 1, another lane's
tab, untouched. I never clicked the ribbon Exit or Lite Soft.

| Created | Deleted? |
|---|---|
| Party D1 PARTY 000215 | **no, see BLOCKED above** |
| Party Opening 000215, 100 Cr (OP_DATA + AC_DATA 000) | yes (0 rows) |
| Tag Opening 000/00006, tag ORG00011, Mrp 25000 | **no, NextImage incident** |
| Wh Sales 034/00003 (ORG00011) | yes (RATE_CUT_ISU / RATE_CUT_DATA / AC_DATA / MAIN_STOCK 0 rows) |
| Sales Gold Tax Invoice 026/00007 (ORG00011) | yes (`Delete Success.`, `D1-q2-sale-deleted.png`) |
| Approval Isu 018/00004 (ORG00011, D1 PARTY) | yes (APR_DETL 0 rows) |
| Approval Rtn | not saved (import answered No, form closed) |

### 1. U100: Party Opening, data type C refusal (TR_AC_OPBL.cs:2644 NextDm = :2652-2655 authority)

**Answer: no, the refusal can't be reached on the Lite desktop.** Lite does run with data type C, but the
refusal never checks for C. It fires only when the hidden `tDataType` box is empty, and the form fills that box with
`A` on every load.

Source path:
- Lite is `MsSoftType = 'L'` (`MS_OPNCOMP.cs:612`). At company open, `MsDataType = "C"`, and it is changed to `A` only
  for MsSoftType A/E (`MS_OPNCOMP.cs:1459-1463`; a few `SSRegSrNo` cases force C, `:1465-1476`). So a Lite company
  **runs with MsDataType C**.
- An operator can switch data type only with Ctrl+A/B/C in MDI_FORM, and only for MsSoftType A/E
  (`MDI_FORM.cs:12721-12745`). Lite has no way to change it.
- Party Opening load: for A/E the form shows `tDataType` with A/B. **Otherwise (Lite) `tDataType.Text = "A"` and the
  box stays hidden** (`TR_AC_OPBL.cs:2499-2520`, designer `Visible = false` at `:1509`). NextDm is the same at
  `:2493-2513`.
- Save refusal: `if (tDataType.Text == "") MsgBox("Please Select Data Type = A or Data Type = B and try You Cant Change in
  Data Type = C ....")` (`TR_AC_OPBL.cs:2652-2655`, NextDm `:2644`). Nothing in the form ever sets `tDataType.Text` to
  empty. Its only writers are `:2504/:2509/:2514/:2519`, so the condition is never true. The text mentions C, but
  C is never tested.
- MsDataType C does change one thing on Lite: the balance list at the bottom drops the DATA_TYPE filter
  (`:2301-2309`, `IIf(MsDataType == "C", "", "AND A.DATA_TYPE = ...")`). Rows are still saved as DATA_TYPE `A`
  (`:2714`, `tDataType.Text`).

Desktop (operator): Master > Party Opening shows no data type box (`D1-q1-opbl-open.png`). I created party D1 PARTY
000215 (group 20, `D1-q1-party-save.png` `Data Are Saved.`), typed party code 000215, Opening Amount 100 Cr, and clicked
Save. The answer was **`Data Are Saved.`**, with no refusal (`D1-q1-opbl-typed.png`, `D1-q1-opbl-save.png`). The list
then showed D1 PARTY 100.00 Cr (`D1-q1-opbl-after.png`). Rows: `OP_DATA` 000/00000 AC 000215 OP_AMT 100 OP_SIGN C
**DATA_TYPE A** MAIN_USER ABC, `AC_DATA` 000 000215 CR_AMT 100 DATA_TYPE A. Delete: `Are You Sure To Delete This Record
now?` Yes (`D1-q1-opbl-del.png`), then both rows were 0 (`D1-q1-opbl-deleted.png`).

So the web does not need to show this refusal for Lite. A Lite opening always saves DATA_TYPE A.

### 2. Lite MRP tag: Mrp / ORate / OFine in Wh Sales and Sales

**Answer: on Lite, Mrp, ORate and OFine are hidden columns in Wh Sales (Sales has only Mrp, also hidden). Picking an
MRP tag fills Mrp and prices the row at the MRP. When the Enter walk crosses the hidden cells, they are blanked
(`MSG_EnterCell`), so the voucher is saved with ITM_MRP 0 (and ITM_OTH_RATE / ITM_OTH_FINE 0), while the amount
stays at the MRP.** Wh Sales keeps the MRP in ITM_AMT. Sales keeps it in LBR_AMT.

The Lite item master has no MRP rate type. Its rate type combo is only Gram / 10Gm / Kg / Pcs Wise (`MS_ITEM.cs:2731-2734`,
RATE_TYPE G/1/K/P). So the MRP lives on the tag (`BAR_DETL.ITM_MRP`, Tag Opening column `Mrp`, visible: COL_MAST
TAG_DETL Mrp Y). Test tag: Tag Opening 000/00006, ORG, Counter 001, Pcs 1, Gr 5.000, **Mrp 25000**, tag `ORG00011`
(`D1-q2-tagop-item.png`, `D1-q2-tagop-mrp.png`, `D1-q2-tagop-save.png`). BAR_DETL: ITM_GWT 5, ITM_NWT 5, ITM_MRP 25000,
ITM_RATE 0, RATE_TYPE G.

COL_MAST (company 01) rows:

| BOOK_NAME | COL_NAME | YES_NO |
|---|---|---|
| WH_ISU | Mrp | **N** |
| WH_ISU | ORate | **N** |
| WH_ISU | OFine | **N** |
| WH_ISU | Lbr% / LbrRate | N |
| SALES | Mrp | **N** |
| SALES | Lbr% | N |
| SALES | LbrRate | Y |
| TAG_DETL / APR_DETL / TAG_CAN_DETL | Mrp | Y |

Source:
- Wh Sales grid: ORate col 38, OFine col 39, Mrp col 40 (`TR_WH_SALE.cs:8132-8162`). COL_MAST `WH_ISU` YES_NO N sets
  the width to 0 (`:8240-8248`).
- `MSG_EnterCell` (`TR_WH_SALE.cs:8424-8456`): on a 0-width cell, `mSG[row, col] = ""` unless the column is 5, 6 or 9,
  then it steps to the next column. **So every hidden cell the Enter walk crosses is blanked.** Sales does the same
  (`TR_SALE.cs:9214-9240`, exceptions 4, 6, 8). Sales has no ORate/OFine columns; Mrp is col 30 (`TR_SALE.cs:8939`).
- Tag pick fills col 40 = BAR_DETL.ITM_MRP (`TR_WH_SALE.cs:10729`). It is saved as `ITM_MRP = mSG[i, 40]`,
  `ITM_OTH_RATE = [38]`, `ITM_OTH_FINE = [39]` (`:13116-13124`).
- MRP pricing: **the two sources differ.** NextDm `TR_WH_SALE.cs:9823-9846` runs the branch "Mrp != 0 → LbrAmt = "",
  OthAmt = "", ItAmt = Mrp" when `SSRegSrNo != "one customer's registration"` **or** item type index 2, so on this Lite desktop every MRP row
  is priced at the MRP. The Jun 2026 authority `TR_WH_SALE.cs:9838-9864` runs it only when `SSRegSrNo == "one customer's registration"`
  or item type index 2. That means the Jun 2026 build would **not** price a normal Lite MRP row at the MRP. (The Mac's
  #495 follows NextDm `:9823`. Record that the authority reads the other way.)

Desktop, Wh Sales (book 034, party D1 PARTY, date 15/12/2023):
- On open, the grid shows TagNo, ItCode, ItName, HuId, Pcs, GrWt, OthWt, NetWt, Touch, West%, Fine, NetFine, ItRate,
  ItAmt, OthAmt, NetAmt. There is **no Mrp / ORate / OFine column** (`D1-q2-whs-open.png`).
- Typing `ORG00011` + Enter fills the row with ItRate 0.00, **ItAmt 25000.00, NetAmt 25000.00**, and Net Amt / Os Amt 25000
  (`D1-q2-whs-tag.png`). Mrp was in col 40 at that moment, because the MRP branch priced the row.
- Enter walk: GrWt goes to the stone grid and back, then ItRate, ItAmt, OthAmt, and then **NetAmt**. The cursor skipped
  the hidden 38/39/40 cells (`D1-q2-whs-itrate.png`, `D1-q2-whs-netamt.png`). After the walk, ItAmt and NetAmt are still
  25000 (`D1-q2-whs-rowdone.png`).
- Saved as 034/00003 (Print Menu answered Exit, `D1-q2-whs-save.png`). **RATE_CUT_ISU: TAG_NO ORG00011, ITM_RATE 0,
  ITM_AMT 25000, ITM_MRP 0, ITM_OTH_RATE 0, ITM_OTH_FINE 0, NET_AMT 25000, LBR_PRC/LBR_RATE/LBR_AMT/OTH_AMT 0.** Reloaded,
  the voucher shows ItAmt 25000 (`D1-q2-whs-loaded.png`). I deleted it (`Are You Sure To Delete This Voucher now?`
  Yes, `D1-q2-whs-delask.png`, `D1-q2-whs-deleted.png`). The ORate/OFine values on the tag were 0, so their blanking is
  shown only by the source path and the stored 0. The tag carried no other-rate value to prove it.

Desktop, Sales (Gold Tax Invoice 026, D1 PARTY, 15/12/2023):
- The grid has no Mrp column. The tag pick showed ItRate and ItAmt blank, **TotAmt 25000.00**, Net 25000, GST 3% 750,
  Total 25750 (`D1-q2-sale-tag2.png`). During the pick the NextImage .NET exception box appeared; I answered Continue
  (`D1-q2-sale-tag.png`, lab incident, known).
- After the Enter walk, **LbrAmt 25000.00, TotAmt 25000.00** (the MRP moved into the labour amount) (`D1-q2-sale-rowdone.png`).
- Saved as 026/00007, then deleted. **SL_DETL: ITM_RATE 0, ITM_AMT 0, LBR_RATE 0, LBR_AMT 25000, ITM_MRP 0, NET_AMT
  25000.** Save writes `LBR_AMT = mSG[i, 27]` and `ITM_MRP = mSG[i, 30]` (`TR_SALE.cs:15427-15435`); NextDm's MRP branch is
  at `TR_SALE.cs:11110-11125`. The NextImage box appeared again on reload; I answered Continue (`D1-q2-sale-loaded.png`,
  `D1-q2-sale-delask.png`, `D1-q2-sale-deleted.png`).

What this means for the web (no decision here): on Lite, an MRP tag line should be priced at the MRP (NextDm). The
stored line keeps the amount but carries ITM_MRP 0 and ORate/OFine 0. Those cells are hidden, not just left empty.

### 3. B243 note: PURC_WITH_HMTAX Y on a PURCHASE book: is there a tag grid? (source only, setting not changed)

**Answer: no.** With `MsPurcWithHmTax = 'Y'`, the Purchase menu opens `TR_PURC_HM` instead of `TR_PURC`
(`MDI_FORM.cs:7866-7890`; NextDm `:7773`). TR_PURC_HM has **no tag grid at all**. Its only grids are `MSG_PR`,
`MSG_PR_TOT`, `MSG_PR_IDTL` (stones: Sr, ItCode, ItName, Pcs, PcsWt, KrWt, KrLs%, Weight, ...) and `MSG2_TOTAL`
(`TR_PURC_HM.cs:1334, 1366, 1817, 2174`; stone headers `:3818-3839`). TR_PURC's separate tag grid `MSG` (Sr, ItCode,
**TagNo**, OrdNo, Counter, Design, ...) and `MSG_IDTL` (`TR_PURC.cs:1234, 1365, 8700-8750`) are not there. Inside
`MSG_PR`, the tag columns TagNo (3), TOthWt (40), TgNwt (41), TgTch (43), ... are given widths only when
`FormMainBook == "TAG PURCHASE"` (`TR_PURC_HM.cs:4699-4786`). On every other book, including **PURCHASE**, they are set to
0 width (`:4787-4796`, `mSG_PR[3] = 0; [40] = 0; [41] = 0; ...`). NextDm is the same (grids `:1332-2172`, `:4787`). So a
PURCHASE book in hallmark mode shows the hallmark item layout without any tag entry, which matches the Mac's #483 ("with
Y the hallmark layout hides the tag grid as TR_PURC_HM").

### 4. U259 re-check: Approval Rtn pending-list pick

**Answer: the Mac's reading is right, and lane Q2's "party filled at the pick" was wrong.** The pick fills only Isu No /
Year / Book. The party fills on the **next Enter** in Isu No, and it is already on screen when the
`All Item In This Voucher Import?` box appears.

Scenario: Approval Isu 018/00004 for D1 PARTY with tag ORG00011 (saved, `D1-q4-aisu-tag.png`, `D1-q4-aisu-save.png`).
Then Tran 2 > Approval Rtn: Vch No Enter, Date 15/12/2023 Enter, focus on **Isu No** (`D1-q4-artn-isuno.png`). Enter on
the blank Isu No opens `DataCare Help` VchNo / VchDate / PartyName / TagQty / Year / Book, with row 00004 15/12/2023
D1 PARTY 1 2023-2024 018 (`D1-q4-artn-list.png`).
- Enter on that row: **Isu No 00004, 2023-2024, 018 filled; Party Code and name EMPTY** (UIA read: `tAcCode ''`,
  `tAcName ''`), focus back on Isu No (`D1-q4-artn-picked.png`).
- Enter on Isu No: **Party Code 000215 / D1 PARTY filled**, and the box `All Item In This Voucher Import?` Yes/No shows
  with the party already visible (`D1-q4-artn-confirm.png`). I answered No (`D1-q4-artn-no.png`) and closed the form
  without saving.

Source: the pick sets only `tIsuNo`, `tIsuYrCd`, `tIsuDbCd` and focuses `tIsuNo` (`TR_APR_ISU.cs:7584-7594`).
`tIsuNo_KeyDown` (Enter) loads APR_DETL and sets `tAcCode` / `tAcName` (`:7614-7620`) **before** the MsgBox
`All Item In This Voucher Import?` (`:7621`). One nuance for the plan wording: the party fills **with/before** the
import box, not after it is confirmed. The web should show the party on that Enter, whatever the answer to the box.
I then deleted Approval Isu 018/00004 (`D1-q4-aisu-loaded.png`, `D1-q4-aisu-delask.png`, `D1-q4-aisu-deleted.png`).

### Lab incidents

- `NextImage` database missing (known): .NET box `Unhandled exception has occurred in your application. ... Cannot open
  database "NextImage" requested by the login. The login failed. Login failed for user 'sa'.` appeared on the Sales tag
  pick, on the Sales voucher reload, and on the Tag Opening Delete. On the Tag Opening Delete it aborts the delete half
  way (see BLOCKED). I answered Continue each time, never Quit.
- A Windows Update toast ("Your device will restart to update outside of active hours", Restart now / OK) covered the
  form buttons. I closed it with its ×, not Restart.
- The Windows session locked at about 05:50 IST during cleanup (see BLOCKED).

### Coverage

| Check | Result |
|---|---|
| Q1 Party Opening Lite: data type box hidden, save with no refusal, rows DATA_TYPE A, delete | pass (desktop + SQL + source) |
| Q2 Wh Sales MRP tag: columns hidden, priced at MRP, hidden cells blanked, stored ITM_MRP 0 | pass (desktop + SQL + source) |
| Q2 Sales MRP tag: Mrp hidden, MRP into LbrAmt, stored ITM_MRP 0 | pass (desktop + SQL) |
| Q3 TR_PURC_HM tag grid on PURCHASE book | source only (setting not changed, as instructed) |
| Q4 Approval Rtn pick vs Enter | pass (desktop + source) |
| Cleanup | partial: D1 PARTY and tag ORG00011 / Tag Opening 000/00006 left (BLOCKED above) |

## Real data R3 (aggregates only)

## REALDATA-R3: real-year replay on main acd11820 (lane R3, 21 Dec 2026)

Aggregates only (counts, match %, difference codes, table/column names, book codes). No party names, phones, addresses,
item text or party-linked amounts. Lab build `C:\Users\DELL\wt\lab-build\web` at main acd11820 (contains #479 B237-B239,
#482 B240/B241/B242, #487 B245), untouched (`git status` clean). Desktop copies R24 (2024-25) and R25 (2025-26) via `replay_ro`
(password by file, never printed). Replay output under `C:\Users\DELL\datacare-lab\realdata\out\` (outside every repo).

### Step 1: cluster 55497 migrated for acd11820

- Same isolated PG16 cluster (`realdata\pg`, 127.0.0.1:55497, native binaries, no Docker), started with `pg_ctl start -w`.
- `prisma migrate deploy` (from `web/packages/db`, URLs from `scripts\pgenv.sh`, never printed): 72 migrations found, 2 new applied:
  `20261220140000_card_account`, `20261220150000_purchase_return_book_type`.
- `node scripts\setup-pg.cjs roles` (`prisma/rls.sql` + `setup_roles.sql` re-applied, non-owner `app_user`) and `verify`:
  `{ ok: true, rls: true }` (app_user not superuser, no bypassrls; forced RLS on every `tenant_id` table); system identifier
  unchanged 7721372530541208104 (= `PARITY_TEST_SYSTEM_IDENTIFIER` in `run-replay.sh`).
- Replay unpatched from the lab build: `scripts\run-replay.sh R24 2024-2025 out\r24-r3` (no `--book`, no patches, 97 s wall).

### Step 2: full R24 replay, acd11820 vs round 3 (ad98fa0c)

685 vouchers (the 23 book-043 purchases are now their own cases: 16 replayed inside their sale, route `POST /sales (linkedOldPurchase)`,
7 by `POST /purchases`), **678 replayed**, 216,002 fields compared, **2,493 differences** (round 3: 669 / 640 / 197,852 / 2,959).
121 desktop rows without web counterpart (108 = book-043 purchases AC_DATA 56 / MAIN_STOCK 25 / ROJ_MEL_DATA 27; 13 = PURCHASE PR_IDTL
rows-unpaired in 6 vouchers), 18 extra web rows (PR_IDTL 13, SALES ORDER ROJ_MEL 4 = listed MADJ row, SALES ROJ_MEL 1), 69 table writes
missing on the web (= 23 x AC_DATA/MAIN_STOCK/ROJ_MEL_DATA of book 043). Context load 39,044 rows into 64 tables, 0 refused. Cases matched 319/678 (round 3: 299/640).

| Family | Vouchers | Replayed | Matched round 3 (ad98fa0c) | Matched now (acd11820) | Differed now | Could not replay now (was) |
|---|--:|--:|--:|--:|--:|--:|
| CASH/BANK | 289 | 289 | 241/289 | 241/289 (83.4%) | 48 | 0 (0) |
| CONTRA | 37 | 37 | 36/37 | 36/37 (97.3%) | 1 | 0 (0) |
| FINE JV | 14 | 14 | 14/14 | 14/14 (100%) | 0 | 0 (0) |
| WH SALES | 15 | 15 | 3/15 | 3/15 (20.0%) | 12 | 0 (0) |
| SALES ORDER | 42 | 42 | 4/42 | **7/42** (16.7%) | 35 | 0 (0) |
| SALES | 189 | **188** | 0/173 | 0/188 | 188 | **1** (16) |
| PURCHASE | 74 (was 58) | **74** | 1/51 | 1/74 | 73 | **0** (7) |
| RATE CUT | 25 | 19 | 0/19 | **17/19** (89.5%) | 2 | 6 (6) |

Refusals now 7 (was 29): RATE CUT 5 `WholesaleSaleValidationError` (fine kasar / item-detail rows are Wh Sales fields), RATE CUT 1
`RateCutValidationError` (no issued/received line, no settlement), SALES 1 409 `order-advance-confirm` (advance of another customer's order).
The 22 `BookPolicyValidationError book 043 account row 1 is missing` refusals are gone (B240). No build errors.

Every WH SALES and SALES ORDER difference that is left is an oracle-listed build-difference (see below); WH SALES 3/15 and
SALES ORDER 7/42 are therefore "100% excluding listed build-differences".

#### What #479 / #482 / #487 changed (grouped codes, vouchers, round 3 -> now; groups not listed: unchanged, 23 groups)

| Family | Table.Column | Kind | R3 | Now | Moved by |
|---|---|---|--:|--:|---|
| SALES | AC_DATA.* | rows-unpaired | 28 | 0 | #479 B237 (line Tax% Tot Amt sent) |
| SALES | SL_DATA NET_AMT / TAX_AMT / TOT_AMT / CGST_TAX / SGST_TAX | value | 28 each | 0 | B237 |
| SALES | SL_DETL NET_AMT / IT_TAX_AMT; TAX_DATA NET/TAX/TOT_AMT; BILL_OS_DATA.BILL_AMT; MAIN_STOCK.NET_AMT; ROJ_MEL CR_AMT / NET_AMT | value | 28 each | 0 | B237 |
| SALES | SL_DETL.TOT_AMT | value | 28 | 1 | B237 (1 left, see S11) |
| SALES | SL_DATA.BILL_OS | value | 29 | 1 | B237 (1 left, see S11) |
| SALES | ROJ_MEL_DATA.* | row-count | 21 | 1 | B237 (1 left, see S11) |
| SALES | ROJ_MEL_DATA.DR_AMT | value | 8 | 0 | B240 linked purchase replayed |
| SALES ORDER | SL_ORD_DETL.ORD_REC_AMT | value | 29 | 0 | #479 B238 (LATER_UPDATES entry removed) |
| SALES ORDER | SL_ORD_DETL.* | rows-unpaired | 1 | 0 | B238 |
| RATE CUT | ROJ_MEL_DATA.AC_NAME | value | 19 | 0 | #482 B242 / #487 B245 (Wh_Sales_Rojmel names) |
| RATE CUT | AC_DATA rows-unpaired; RATE_CUT_DATA CR_AMT / PR_NET_AMT / PR_BILL_OS / PR_TOT_AMT; ROJ_MEL CR_AMT / DR_AMT | value | 1 each | 0 | #482 B241 (typed settlement) |
| WH SALES | AC_DATA rows-unpaired; MAIN_STOCK ITM_AMT / NET_AMT; RATE_CUT_DATA SL_*; RATE_CUT_ISU ITM_AMT / NET_AMT; ROJ_MEL CR_AMT / row-count | value | 1 each | 0 | B241 (held fine sent) |
| WH SALES | AC_DATA.FINE_WT, MAIN_STOCK / RATE_CUT_ISU ITM_FINE, RATE_CUT_DATA SL_FINE / TOT_FINE_DR, ROJ_MEL ITM_FINE | within-tolerance | 5-6 | 0 | B241 (fine 2 dp held) |
| RATE CUT | ROJ_MEL_DATA IT_TYPE / SIGN / ITM_FINE / ITM_RATE | value | 0 | **2** | NEW from #487 (type-13 row money-only, desktop data older build), see R1 |
| PURCHASE | AC_DATA / MAIN_STOCK / ROJ_MEL_DATA | table-not-written-by-web | 0 | **23** | NEW: B240 (043 purchases now replayed, web writes PR_* only) |
| PURCHASE | TEMP_BOOK_DATA.BOOK_NAME | value | 0 | 23 | NEW cases (043 reopened retired book) |
| SALES | LEDR_KEY (build) 167->188, MAIN_STOCK.SR_NO (build) 173->188, MAIN_STOCK.ITM_LOT 173->188, SL_DATA.LBR_AMT (build) 166->181, SL_DATA.OTH_AMT 46->61, SL_DETL.RATE_WITH 172->185, TAG_GWT/TAG_NWT 124->125, TEMP_BOOK_DATA.BOOK_NAME 64->79 | | | | the 15 linked sales are replayed now (same columns as the other sales) |

Grouped list of the run: `out\r24-r3-groups.md`. Ledger shape (B29 tables): see the B29 section.

#### Every remaining difference group (R24 full run), desktop rule vs web line, ready to file

Desktop = `unified/src/csharp/DataCareNext/`, web = `web/apps/api/src/` unless noted. "Older build" = the R24 rows were written by an
earlier desktop build than the source; R24 facts are SQL counts on the copy (read-only).

| # | Family / table.column (kind) | Vouchers (rows) | Pattern desktop -> web | Desktop rule | Web | Verdict / proposed row |
|---|---|--:|---|---|---|---|
| S1 | SALES 79 / CASH/BANK 48 / PURCHASE 23: TEMP_BOOK_DATA.BOOK_NAME | 150 | name at save -> current name with `OLD`/`Old` added | `BOOK_NAME = FormName` at save (TR_SALE.cs:15181); books 007/009/012/014 (bank) and 026/027/043 renamed after the vouchers (R24 BOOK_DATA names now carry OLD; 007-014 still CUR_USE Y, so the rename was during the year: 15 bank vouchers saved after it match) | current BOOK_DATA name (sales.ts:532-545, :1786) | DATA (book renamed later), same rule. Harness row: oracle compare BOOK_NAME tolerant to a later rename, or list as build-difference. |
| S2 | SALES MAIN_STOCK.ITM_LOT 188 (266 rows); PURCHASE MAIN_STOCK.ITM_LOT 50 (77) | 238 | NULL -> '' | Sale_Stk copies the line `ITM_LOT` (Ac_Stock.cs:114), Purc_Stk `A.ITM_LOT` (:140); R24 SL_DETL / PR_DETL ITM_LOT = '' on 245/245 and 103/103 lines, yet MAIN_STOCK NULL on every R24 row up to 2024-08-01 ('' only from 2025-03-05): older build | line value '' | OLDER BUILD. Oracle row: extend `KNOWN_BUILD_DIFFERENCES` ITM_LOT entry (`integration/replay/lib.mjs:1308-1316`, today SALES ORDER + WH SALES only) to SALES and PURCHASE. |
| S3 | SALES SL_DETL.RATE_WITH | 185 (241 lines) | '' -> 'N' | new row col 21 = `MsSlAmtType` (TR_SALE.cs:9161), blank company value forced to 'N' (MS_OPNCOMP.cs:881-884), saved `RATE_WITH = mSG[,21]` (:15432); R24 CO_SET.SL_AMT_TYPE 'N', SL_DETL '' on 242/245 lines | `effectiveSaleRateWith` blank line -> company 'N' (`packages/core/src/saleAmount.ts:57-59`, sales.ts:1188) | OLDER BUILD (web = source). Oracle build-difference row. |
| S4 | SALES SL_DETL.TAG_GWT / TAG_NWT | 125 | 0 -> line Gr/Net Wt (142 untagged lines), 1 tagged line other value | untagged line: `TAG_GWT = mSG[,12]`, `TAG_NWT = mSG[,14]` (TR_SALE.cs:15413-15417); R24: 142 of 143 untagged lines hold 0 | sales.ts:1118-1155 (B231, comment already records the older build) | OLDER BUILD. Oracle build-difference row. |
| S5 | SALES SL_DATA.OTH_AMT | 61 | 0 -> line OTH_AMT total | `OTH_AMT = MSG_TOT[0,29]` (TR_SALE.cs:15224, next to LBR_AMT :15223); R24: header OTH_AMT 0 on 189/189 sales, 62 have line OTH_AMT <> 0 (same shape as the listed LBR_AMT build-difference: 182 headers 0) | sum of line OTH_AMT (sales.ts:1428) | OLDER BUILD. Oracle row: add to `buildDifferenceOf` next to LBR_AMT (lib.mjs:1438-1440). Side note: that LBR_AMT note cites TR_SALE.cs:15056; in this source the statement is at :15223 (15056 is the Save-button line). |
| S6 | SALES SL_DETL.TBL_CODE | 19 (22 lines) | NULL -> '001' | untagged line with blank counter -> '001' (TR_SALE.cs:15388-15394); R24: 22 untagged lines NULL | sales.ts:1260 | OLDER BUILD. Oracle build-difference row. |
| S7 | SALES SL_DETL.KR_NET_WT + MAIN_STOCK.KR_NWT (stock copies the line, Ac_Stock.cs:114) | 9 | small +/- | col 43 KrNwt = Gr Wt - KrOthWt (col 42) (TR_SALE.cs:8636, :10444, :16869); tag pick = tag KR_NET_WT + KR_GHT_WT (:12594). R24: 6 untagged lines KR_NET_WT <> ITM_NWT (4 of them = Gr Wt), 3 tagged lines (same Gr Wt as the tag) <> tag KR_NET_WT | default when the caller sends none = line NET wt (sales.ts:1204-1208); harness sends nothing for untagged lines and the tag value for tagged ones (`replay/lib.mjs:653-657`) | (a) WEB DEFAULT differs from source on untagged lines with Less Wt: proposed row "sales.ts:1208 default KR_NET_WT = Gr Wt - KrOthWt, not Net Wt" (4 lines); (b) 3 tagged lines: data typed differently from the tag; harness-only, low. |
| S8 | SALES SL_DETL.VCH_SRNO + MAIN_STOCK.VCH_SRNO; KR_FINE / KR_NAME (1 of them) | 3 | stored tag serial / karigar fine / name -> 0 / 0 / '' | saves the grid cells as they are (TR_SALE.cs:15443-15450): R24 has 3 UNTAGGED lines with VCH_SRNO <> 0 (one also KR_FINE / KR_NAME): residue of a tag picked then cleared | VCH_SRNO only from an issued tag (sales.ts:1143), KR_FINE from the tag (:1220), harness sends them for tagged lines only (lib.mjs:617, :664-665) | ADAPTATION (web drops stale tag cells on an untagged line). Low; record only. |
| S9 | SALES SL_DETL.LBR_TYPE | 1 | '' -> 'N' | new row col 25 = `MsLbrType` (TR_SALE.cs:9135), saved :15425; 1 untagged line with LBR_PRC 0 holds '' | `saleLineBasis` company type (sales.ts:1173) | OLDER BUILD / data. Low. |
| S10 | SALES SL_DETL.TOT_AMT | 1 (1 line) | 0 -> line total | `TOT_AMT = mSG[,35]` (TR_SALE.cs:15434); R24 has exactly 1 line with TOT_AMT 0 and NET_AMT <> 0 (tagged line, no Tax%) | computed (sales.ts:1195) | DATA anomaly (cell 35 blank at save); header totals of that voucher match. Record only. |
| S11 | SALES SL_DATA.BILL_OS + ROJ_MEL_DATA row-count (same voucher) | 1 | BILL_OS 0 -> negative (= minus KASAR_AMT exactly); web writes 1 extra day-book row (slot 03, CR, account 00045) | `BILL_OS = MSG2_TOTAL[15,3]` (TR_SALE.cs:15256; formula :19383 / :19388, kasar term `- MSG2_TOTAL[14,3]`) | `billOS = grand - paidNow - kasar - orderAdjust - creditNote + cashPaid` (sales.ts:1535-1537) | OPEN (1 voucher): voucher shape = old metal via SL_PR_DETL (not book 043) >= bill total, kasar > 0, cash paid back > 0. The web subtracts the kasar once more than the stored figure. Proposed row: trace TR_SALE.cs:19376-19388 with old metal > total + kasar + cash paid. |
| P1 | PURCHASE PR_IDTL.AC_CODE (7) + PR_IDTL rows-unpaired (6, 13 rows each side) | 13 = every R24 voucher with PR_IDTL | NULL -> party code | `PR_IDTL.AC_CODE = tAcCode.Text` (TR_PURC.cs:13221); R24 PR_IDTL AC_CODE NULL on 20/20 rows (last 2024-07-01): older build. The unpaired rows are the same rows (AC_CODE is in the pairing content) | purchaseStones.ts:31 | OLDER BUILD. Oracle build-difference row (value + unpaired). |
| P2 | PURCHASE AC_DATA.LEDR_KEY | 4 (8 legs) | book 036 kasar pair data 18/19 -> web 55/56 (2 vouchers); book 041 cheque pair data 12/13 -> web 55/56 (2 vouchers) | Purc_Ledr: kasar 24/25 (Ac_Ledr.cs:456, :458), cheque 18/19 (:444, :446), card 20/21 (:448, :450) | purchase.ts:1168-1171 passes only `{cashParty: 16, cash: 17}`; kasar / bank / card fall to the reserved band 55/56 | REAL (keys only; amounts and accounts match): web neither follows the data (18/19, 12/13) nor the source (24/25, 18/19). Proposed row: pass the Purc_Ledr kasar / cheque / card pairs. |
| P3 | PURCHASE book 043 AC_DATA / MAIN_STOCK / ROJ_MEL_DATA (table-not-written-by-web) | 23 (56 / 25 / 27 rows) | stored -> none | Purc_Ledr / Purc_Stk / Purc_Rojmel join BOOK_DETL `MAIN_BOOK IN ('PURCHASE',...)` and `SR_NO = n`; book 043 today: blank MAIN_BOOK, one row SR_NO 0, so the source writes only PR_* (B240) | B240 web writes PR_DATA / PR_DETL only | DATA (rows written while 043 was configured). PR_DATA 23/23 and PR_DETL 25/25 MATCH. See B26. |
| C1 | CONTRA CONTRA_DATA.CRDR_TYPE | 1 | '1' -> 'DR' | saves grid text (TR_CONTRA.cs:2779, :2831) | normalises (finance/contra.ts:461, :474) | known (round 1), low. |
| R1 | RATE CUT ROJ_MEL_DATA IT_TYPE / SIGN / ITM_FINE / ITM_RATE | 2 | 'G' / '-' / fine / rate -> 'A' / '' / 0 / 0 on day-book row 13 | Wh_Sales_Rojmel row 13 money-only `'A','',0...` (Ac_Rojmel.cs:247) | shared/rojmelWholesale.ts:246-252 (#487) | OLDER BUILD (see type-13 count). Oracle row: extend the WH SALES row-13 entry (lib.mjs:1323-1328) to RATE CUT and to ITM_FINE / ITM_RATE. |
| listed | SALES LEDR_KEY 188, SR_NO 188, LBR_AMT 181; SALES ORDER TAG_NO 33, MADJ rows 4, ITM_LOT 3; WH SALES TBL_CODE 12, ITM_LOT 12, ITM_SIZE 1, row-13 IT_TYPE/SIGN 1 | | | oracle `KNOWN_BUILD_DIFFERENCES` / `buildDifferenceOf` (lib.mjs:1270-1328, :1431-1448) | | expected, not defects |

If S2-S6, S9, P1 and R1 were listed as build-differences, the families would read (excluding listed build-differences): RATE CUT 19/19, WH SALES 15/15,
SALES ORDER 42/42, CASH/BANK 241/289 (the 48 left are S1 only), PURCHASE 47/74 (P2 4, P3 23), SALES: open per voucher only S7-S11 (14 vouchers) plus S1.
New real items from this run: **P2** (purchase kasar/cheque leg keys), **S7a** (KR_NET_WT default), **S11** (1 voucher BILL_OS / extra row 03); the rest are older build, data or harness.

### Step 3: specific checks

#### B29 (ledger / day-book shape), R24 full run

| Family | Table | Vouchers | Desktop rows | Web rows | Matching all fields (R3 ad98fa0c) | Matching now | Unpaired desktop / extra web (vouchers) |
|---|---|--:|--:|--:|--:|--:|--:|
| CASH/BANK | AC_DATA | 289 | 750 | 750 | 289 | 289 (100%) | 0 / 0 |
| CASH/BANK | ROJ_MEL_DATA | 289 | 518 | 518 | 289 | 289 (100%) | 0 / 0 |
| CONTRA | AC_DATA / ROJ_MEL_DATA | 37 | 74 / 74 | 74 / 74 | 37 / 37 | 37 / 37 (100%) | 0 / 0 |
| CONTRA | CONTRA_DATA | 37 | 74 | 74 | 36 | 36 (97.3%) | 0 / 0 (C1) |
| FINE JV | AC_DATA / CONTRA_DATA / ROJ_MEL_DATA | 14 | 28 each | 28 each | 14 | 14 (100%) | 0 / 0 |
| WH SALES | AC_DATA | 15 | 38 | 38 | 9 | **15 (100%)** | 0 / 0 (was 1 / 1) |
| WH SALES | ROJ_MEL_DATA | 15 | 32 | **32** (was 33) | 8 | **14 (93.3%)** | 0 / 0 (1 = listed row-13 build-difference) |
| SALES ORDER | AC_DATA | 39 | 81 | 81 | 39 | 39 (100%) | 0 / 0 |
| SALES ORDER | ROJ_MEL_DATA | 42 | 55 | 59 | 38 | 38 (90.5%) | 0 / 4 (listed MADJ row 05) |
| SALES | AC_DATA | 188 (was 173) | 1,013 | 1,013 | 0 | 0 (LEDR_KEY build-difference only; **188/188 excluding it**) | **0 / 0** (was 28 / 28) |
| SALES | ROJ_MEL_DATA | 188 | 552 | 553 | 144/173 | **187 (99.5%)** | 0 / 1 (S11) |
| RATE CUT | AC_DATA | 19 | 70 | 70 | 18 | **19 (100%)** | 0 / 0 (was 1 / 1) |
| RATE CUT | ROJ_MEL_DATA | 19 | 50 | 50 | 0 | **17 (89.5%)** | 0 / 0 (2 = R1 older build) |
| PURCHASE | AC_DATA | 74 (51 + 23 book 043) | 199 | 143 | 47/51 | 47 (51 non-043: 47 + P2 4) | 23 / 0 (P3) |
| PURCHASE | ROJ_MEL_DATA | 74 | 142 | 115 | 51/51 | 51 (all 51 non-043) | 23 / 0 (P3) |

Verdict B29: **PASS for the ledger shape on every family except the explained residue**: Sales 0 unpaired AC_DATA rows (28 -> 0), 1 extra day-book row (S11,
was 21-29), Wholesale 0 / 0 (was 1 / 1), Rate Cut AC_DATA 0 / 0; Sales Order 4 = listed MADJ; Contra 1 = CRDR_TYPE text. Plan-row premise (Sales 3 / 10
extra rows, Wholesale 2 / 1, Sales Order 4, Contra 1) is now: Sales 1 voucher / 1 row (S11), Wholesale 0, Sales Order 4 (listed), Contra 1 (text only).

#### G59: `run-replay.sh R24 2024-2025 out\r24-g59-r3 --book "RATE CUT,SALES ORDER,SALES"`

256 vouchers, 249 replayed, 128,551 fields, 2,368 differences (round 1: 3,005). SALES 0/188 (1 refused, order-advance 409), SALES ORDER 7/42 (was 4),
RATE CUT 17/19 (was 0/19; 6 refused, same 5 + 1 reasons). Groups identical to the full run for these families EXCEPT the 15 linked sales:
with `--book` not naming PURCHASE the harness does not send the linked URD purchase (by design, `replay-desktop.mjs:192-193` "its book must be under
replay (--book SALES,PURCHASE or none)"), so those 15 show SL_DATA.OLD_GL 15, OLD_GL_AMT 15, BILL_OS 16 (15 + S11), BILL_OS_DATA.REC_AMT 15,
ROJ_MEL_DATA.DR_AMT 7, row-count 9. Not a web difference. Plan-row note: G59's command must add PURCHASE (`--book "RATE CUT,SALES ORDER,SALES,PURCHASE"`)
or run without `--book`; the full run is the reference. Verdict G59: RUN DONE; Rate Cut 17/19 (2 = R1 older build), Sales Order 7/42 (35 = listed
build-differences only), Sales 0/188 (every voucher carries listed LEDR_KEY / SR_NO plus the S2-S6 older-build columns; real residue S7a, S11).

#### B241: the one Wholesale and one Rate Cut voucher (#482)

Rate Cut voucher (round 3: AC_DATA unpaired, RATE_CUT_DATA CR_AMT / PR_NET_AMT / PR_BILL_OS / PR_TOT_AMT, ROJ_MEL AC_NAME / CR_AMT / DR_AMT): now **no
difference at all** (matched exactly). Wholesale voucher (round 3: AC_DATA unpaired, MAIN_STOCK ITM_AMT / NET_AMT / ITM_FINE, RATE_CUT_DATA SL_*,
RATE_CUT_ISU ITM_FINE / ITM_AMT / NET_AMT, ROJ_MEL CR_AMT / extra row): now only MAIN_STOCK TBL_CODE and ITM_LOT, both listed build-differences.
Amount differences 0 on both. All six WH SALES within-tolerance fine groups are gone as well. Verdict B241: **PASS (0 amount differences)**.

#### B242: Rate Cut day-book names

RATE CUT ROJ_MEL_DATA.AC_NAME: 19 -> **0** vouchers (all 19 replayed rate cuts carry the desktop names; 50/50 day-book rows paired). Verdict B242: **PASS**.

#### B26 part 1 (linked URD purchases; unblocked by B240)

- All 23 book-043 purchases are now REPLAYED (16 inside their 15 sales via `POST /sales (linkedOldPurchase)`, 7 via `POST /purchases`); 0 refusals (was 22).
- The 15 linked sales: all REPLAYED. On them **SL_DATA.OLD_GL 0, OLD_GL_AMT 0, SL_DATA.BILL_OS 0, BILL_OS_DATA (BILL_AMT / REC_AMT) 0, ROJ_MEL_DATA 0,
  AC_DATA 0** differences (except the listed LEDR_KEY renumbering). What remains on them is only the shared sales columns: LEDR_KEY (build) 15,
  MAIN_STOCK.SR_NO (build) 15, ITM_LOT 15 (S2), LBR_AMT (build) 15, OTH_AMT 15 (S5), TEMP_BOOK_DATA.BOOK_NAME 15 (S1), RATE_WITH 13 (S3), TAG_GWT / TAG_NWT 1 (S4).
- The 23 book-043 purchases: PR_DATA 23/23 and PR_DETL 25/25 rows match; TEMP_BOOK_DATA.BOOK_NAME 23 (S1 rename). AC_DATA 56, MAIN_STOCK 25, ROJ_MEL_DATA 27
  stored rows are not written by the web (P3): the web follows B240 (Purc_Ledr / Purc_Stk / Purc_Rojmel select nothing on a book with blank MAIN_BOOK and only
  SR_NO 0), the copy's rows were written while 043 was configured.
- Verdict B26 part 1: **PASS for the sale side** (OLD_GL / OLD_GL_AMT / BILL_OS: 0 differences on 15/15 linked sales); purchase side PR_* match, ledger / stock /
  day-book of book 043 = data shape (B240 rule), no web defect. For the stored-ledger comparison the book's year-time configuration would be needed (not in the copy).

#### As-stored refresh check, Wholesale MAIN_USER / AC_NAME (B245, #487)

`scripts\runacct.sh R24 2024-2025 r24-asstored3` and `R25 2025-2026 r25-asstored3` (as-stored load, `fixdates.cjs`, `accountCheck` every family).
- R24 wholesale: **37 match / 3 differs** of 40 (round 3: 0 / 40). AC_DATA.MAIN_USER **0** legs (was 130), ROJ_MEL_DATA.AC_NAME **0** (was 66), IT_DESC 0 (was 3).
  The 3 left: ROJ_MEL_DATA.SIGN 3, IT_TYPE 3, ITM_FINE 2, ITM_RATE 2 = exactly the 3 type-13 rows below (older build).
- R25 wholesale: **2 / 2 match** (round 3: 2 differ, MAIN_USER 8 legs).
- Verdict: **PASS** (MAIN_USER / AC_NAME 0 in both years).

#### Type-13 ROJ_MEL_DATA rows with the fine and SIGN '-' (older desktop build marker)

Query (read-only): ROJ_MEL_DATA with LEDR_KEY slot 13 (`SUBSTRING(LEDR_KEY,22,2)='13'`, 23-char keys) joined to BOOK_DATA.MAIN_BOOK, grouped by book family, IT_TYPE, SIGN, fine <> 0.

| Year | Book family (Wh_Sales_Rojmel) | Type-13 rows | IT_TYPE / SIGN | Carry fine (ITM_FINE <> 0) | Vouchers | Dates |
|---|---|--:|---|--:|--:|---|
| R24 | RATE CUT (064) | 2 | 'G' / '-' | **2** | 2 | 2024-04 .. 2024-07 |
| R24 | WH SALES (034) | 1 | 'G' / '-' | 0 | 1 | 2024-04 |
| R24 | BUL WH SALE, TOUR SALES | 0 | | | | |
| R25 | any Wh_Sales_Rojmel book | 0 | | 0 | 0 | |

(Other books' slot 13 is a different routine: R24 SALES 100 rows 'A' / '' no fine; R25 PURCHASE 1 row 'A' / '' no fine.)
Answer for the Mac: **R24: 2 type-13 rows carry the fine with SIGN '-' (both Rate Cut), plus 1 Wholesale type-13 row with SIGN '-' and IT_TYPE 'G' but no fine;
every type-13 row on a Wh_Sales_Rojmel book in R24 has SIGN '-' (3/3). R25: 0.** These 3 are the only Rate Cut / Wholesale residue in both the replay and the as-stored check.

### Step 4: G47 stock check and account as-stored checks (acd11820)

#### G47 (stock check per area, as stored)
R24 and R25 summaries AND changed-column maps are **IDENTICAL to rounds 2 and 3** (diff of the per-area output: no change).
R24 (match / minor / differs / missing / orphan / unverified): sales 0/0/189/0/0/0 (267 rows key-only); sales-return 0/1/0; wholesale 0/15/0; sales-order 34/3/0;
purchase 1/50/0; tag-opening 0/0/93 (1,359 rows key-only); tag-cancel 0/1/0; item-opening 0/0/3 (71 rows); order-cancel, purchase-return, approval: no vouchers.
`minor` columns unchanged: MAIN_STOCK ITM_LOT (purchase 77, wholesale 13, sales-order 3, sales-return 1, tag-cancel 2), ITM_DISC (77 / 22 / 3 / 1 / 2), TBL_CODE (77 / 10 / 3, item-opening 1), ITM_SIZE (wholesale 1).
R25: wholesale 2/0/0 (match), purchase 1/0/0, tag-opening 3/0/0, rest no vouchers. Verdict G47: unchanged (as expected); wholesale / purchase / sales-order still no `differs` (#498 evidence holds).

#### Account as-stored check per family (`accountCheck`, R24; R25 in brackets)

| Family | total | match | differs | unverified (reason: count) | vs round 3 |
|---|--:|--:|--:|---|---|
| cash-bank | 289 | 289 | 0 | 0 | same |
| contra | 37 | 37 | 0 | 0 | same |
| fine-jv | 14 | 14 | 0 | 0 | same |
| sales-order | 42 | 38 | 0 | 4 (scheme settlement not re-derived, day-book account not stored: 4) | same |
| purchase | 51 [R25 1] | 45 [0] | 0 | 6 (Purc_GST requires BOOK_TYPE T: 2; older shape, unsupported ledger numbering: 4) [R25: older shape 1] | same (book 043's 23 vouchers are outside the family: blank MAIN_BOOK) |
| sales | 189 | 0 | 189 | 0 | same: AC_DATA keys onlyStored/onlyExpected (older-build leg numbering, e.g. stored tails 03/04 vs expected 08/09: 89-91 each), changed AC_DATA.CR_AMT 100, AC_CODE 100, LD_CODE 100, DR_AMT 83, LDR_NAME 83, PARTY_AC_CODE 17 |
| wholesale | 40 [2] | **37** [**2**] | **3** [0] | 0 | was 0/40 [0/2]; MAIN_USER 130 -> 0, AC_NAME 66 -> 0; 3 = type-13 rows |
| sales-return | 1 [0] | 0 | 0 | 1 (tax code is not configured: 0) | same |
| party opening | 108 [0] | 108 | 0 | 0 | same |
| purchase-return | 0 [0] | | | | same (no vouchers) |
| order-cancel | 1 [0] | 0 | 0 | 1 (older shape: missing or repeated serials) | same |
| wholesale-return | 0 [0] | | | | same |

#### R25 full replay (has data: 3 vouchers)
`scripts\run-replay.sh R25 2025-2026 out\r25-r3`: 3 vouchers, 3 replayed, 1,268 fields, 8 differences, context 4,039 rows / 36 tables, 0 refused, 0 matched exactly.
- WH SALES 2: MAIN_STOCK.ITM_DISC 2 (stored text '0.000000' vs '0': same value, text form of the loaded column; harness), TBL_CODE 1 and ITM_SIZE 1 (listed build-differences);
  plus column-missing-in-web RATE_CUT_DATA.RE_TRFR, RATE_CUT_ISU.FIX_WEST_PRC, RATE_CUT_REC.ITM_STYLE (R25 desktop columns the web schema does not have). No amount or ledger difference.
- PURCHASE 1: AC_DATA.LEDR_KEY 2 legs (stored 09 -> web 03; fine leg 29 -> 21), ROJ_MEL_DATA rows-unpaired (stored slots 13 and 20 -> web 08 and 14),
  MAIN_STOCK TBL_CODE '001' -> '' and ITM_DISC text form, and 16 PR_DATA / PR_DETL columns missing in the web (OTH_TAX_*, ZERO_RATED_AMT, RE_TRFR, BAG_TOT, GRAND_TOTAL,
  ITM_CGST/SGST/IGST_AMT, IT_TAX_AMT, RATE_WITH, TAXABL_RATE, TAX_CODE, TAX_FREE_AMT, TAX_RVRS, TAX_TYPE, ITM_REMARK).
  **Finding P4:** the R25 purchase (newer desktop build) is keyed exactly as the current source: Purc_Ledr line-net leg 09 (Ac_Ledr.cs:414), Purc_Rojmel party row 13
  (Ac_Rojmel.cs:156) and metal row 20; the web deliberately follows R24's older-build numbering (`modules/shared/purchaseRojmel.ts:5-15` "the data's numbering, not the
  source's", `modules/purchase/purchasePosting.ts:255-280`). So on a current desktop year the web's purchase keys differ (keys only; amounts and accounts pair). Open decision for
  the fixing session: source numbering (R25) vs R24 data numbering. (R24's own 4 "older shape" purchase unverified in the account check are the other side of the same thing.)

### Wrap-up
Cluster 55497 stopped (`pg_ctl stop -m fast`; status: no server running). Lab build untouched (`git status` 0 lines). Nothing written to 55470, the desktop, Next23 / NextMain or any repo.
Outputs: `realdata\out\r24-r3`, `r24-g59-r3`, `r24-asstored3`, `r25-asstored3`, `r25-r3`, `out\r24-r3-groups.md`, `out\r24-g59-r3-groups.md`; logs `realdata\out-*-r3.log`, `r24-asstored3-*`, `r25-asstored3-*`.
New helper: `realdata\scripts\patterns.cjs` (value-pair classes per group: numbers classed, no values printed).
