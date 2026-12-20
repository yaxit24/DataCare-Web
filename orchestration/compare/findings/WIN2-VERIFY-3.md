# Win(2) fix verification, round 3 (20 Dec 2026 night)

Lab web built from `main` **ad98fa0c** (round 2: [WIN2-VERIFY-2](WIN2-VERIFY-2.md) on 853daa9e). Method:
[lab/VERIFY.md](../lab/VERIFY.md). V10 re-tested the merges after round 2 on the web (desktop behaviour from the earlier
findings, source and read-only SQL; the desktop was not driven). R2 replayed the real 2024-25 / 2025-26 desktop years
read-only again on this build (**aggregates only**, no customer rows in this repository).

## Summary

| Lane | Scope | Result |
|---|---|---|
| V10 | #467 B232, #469 B233/B234/B236, #473/#478 B235/B145, #468 U247/U248, #466 U25, #470/#474 round-2 leftovers | 10 PASS, 1 PARTIAL (B145: no Delete on Sales Return), 8 still failing: B38 Wh Sales / Approval Isu, U100 x3, U249, U02 (before #476), U04 Sales/Purchase bar |
| R2 | B26 part 1, B42, G45, B29 full replay, G47 | full replay unchanged from round 2 (no regression, no gain); B26 still refused on book 043, desktop answer found (B240: the desktop saves with no legs); B42 has no real purchase returns; Party Opening 108/108; G47 unchanged |

**Note for the fixing session:** #470 and #474 did not reach the round-2 leftovers listed in U100 / B38 / U04: they are
unchanged on ad98fa0c (e.g. `lib/tourOrderForm.ts:371` still throws `Customer is required`). U02 must be re-measured on
a build with #476 (merged after this build) before anything is filed.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| B244 | Voucher number after save / New still wrong on two screens | WP-A2 |
| U253 | Sales and Purchase bottom bar is not Print / Save / Cancel / Delete / Exit | WP-A2 |
| U254 | Sales Return screen has no Delete | WP-T2 |
| B245 | Real data: Wholesale ledger rows differ in AC_DATA.MAIN_USER and ROJ_MEL_DATA.AC_NAME | WP-T4 |

## Lane V10

## VERIFY-V10 (Win(2) fix verification, lane V10; web main ad98fa0c, company 01, year 2026-27, 1366x768)

Test data: party `V10 RAMESH` (100218). Web: Purchase 041/00016 (ref V10P1, ORG 2 pcs 15.5 g, tag grid ORG100011 10 g / ORG100012 5.5 g), Purchase Rtn voucher #8 (ref V10R1, tag ORG100011). Drivers: `lanes\V10\`.

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| B233 PRINT_MAST backfill | #469 | PASS | `PRINT_MAST` company 01 now has 9 rows (QR QrPrint10, RATE CUT, SALES x4, TAG BarPrint10 Y / BarSatoPrint N, WH SALES); desktop Next23 company 01 has the same TAG / SALES / QR rows (7, no RATE CUT / WH SALES). BarPrint10 is the selected TAG file (PRINT_SET_A Y) as on the desktop. | SQL |
| B234 COL_MAST seed | #469 | PASS | Web company 01 has 371 `COL_MAST` rows in 29 books; `TAG_CAN_DETL` YES_NO flags equal the desktop's company 01 rows (BagWt, Color, Ght%, GhtWt, Lbr%, LotNo = N; Counter, Design, Fine, LbrAmt, LbrRate, LType, Mrp, OthAmt, PrCost, Size, Touch, West% = Y; the web has one more hidden row LCode N). Row counts per book differ from the lab desktop (508 rows, 21 books: its company was set up by hand; web copies the installer template). | SQL |
| B236 demo items with a unit | #469 | PASS (seed) with a lab-data note | `ITEM_MAST` company 01: GOLD / SILVR and all demo items now GMS, HM PCS. Master > Item still opens with Unit Name blank (`item-unit` empty) because two lab-made items (F5C5F from lane C5F, ORV3G from lane V3, both saved with a blank unit before the fix) sort first, exactly the caveat of the plan row; I did not edit other lanes' items. Desktop units: GMS 16, PCS 1, none blank. | `V10-B236-web.png` |
| B232 Purchase Rtn tag labour | #467 | PASS | Purchase 041/00016 made tags ORG100011/12 (BAR_DETL LBR_RATE 100, KR_LBR_RATE 0). Purchase Rtn, V10 RAMESH, Bill No V10R1, tag ORG100011 picked from the list: Making/g shows 100 without typing, Rate typed 6000; saved (`Return saved - Voucher #8`): PR_DETL LBR_TYPE G, LBR_RATE 100, LBR_AMT 1000, ITM_AMT 60,000, TOT_AMT 61,000. | `V10-B232-web.png`, `V10-B232-saved-web.png` |
| B235 Purchase tag grid SRNO_MAST | #473 | PASS | Same purchase 041/00016: `SRNO_MAST` got one row per tag (TAG_SRNO 000025/000026, VCH_SRNO 25/26, TAG_NO ORG100011/12, IT_CODE ORG, LC_CODE 01), equal to the tag's BAR_DETL.VCH_SRNO; the counter row (blank TAG_NO) is kept. Desktop rows: TAG_SRNO 6-digit, VCH_SRNO = the tag row's serial, TAG_NO, IT_CODE (6 rows, none blank). Web VCH_SRNO is the web's integer serial, not the desktop 12-digit code (web serial format, not new). | `V10-B235-purchase-saved-web.png` |
| U247 Sales card / cheque account help | #468 | PASS | Sales, book SL, V10 RAMESH, Card amount 10000 + Enter: focus in Card A/c with the help list open (`Code / Name`, BANK / BANK A/C); same for Cheque amount 10000. A blank amount + Enter lands in Card A/c with no help (refusal text unchanged). Nothing saved. | `V10-U247-Card-web.png`, `V10-U247-Cheq-web.png` |
| U248 Sales Order TagNo first | #468 | PASS | Sales Order opens with Order number focused (00007); V10 RAMESH + Enter lands in `Tag item 1`; grid heads TagNo, ItCode, Design, Size, Remark, Pcs, GrWt, LsWt (desktop order). F1 lists tags (TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp); Enter on ORG000001 fills ORG, D1, 8 (size), Pcs 1, Gr 5.25, Ls 0.25. Focus stays in the TagNo cell after the pick. Not saved. | `V10-U248-web.png`, `V10-U248-help-web.png`, `V10-U248-picked-web.png` |
| U25 Hallmark Sale bill discount | #466 | PASS | Hallmark Sale, book SL, V10 RAMESH, ORG 1 pc 10 g touch 100 rate 6000, Discount 100, cash 61,697; saved (Voucher #13): `SL_DATA.DISC_AMT` 100, `SL_DETL.IT_DISC_AMT` 0, `DISC_AMT` 0 (no spread, as TR_SALE_HM). | `V10-U25-filled-web.png`, `V10-U25-saved-web.png` |
| B38 Purchase voucher number | #470 | PASS | Purchase, book 041 chosen: Voucher No holds `00017` as its value and has focus; after Save (`Saved - Voucher #17`) it holds `00018`. (With no book chosen the box is empty; the desktop opens Purchase from a book, so the book is always known.) | `V10-B38-purchase-open-web.png`, `V10-B38-purchase-saved-web.png` |
| B38 Wh Sales next number right after save | #470 | FAIL (V10-01) | Saved WHS 00007 (V10 RAMESH, ORG 1 pc 2 g, 6,000): box keeps `00007` right after and 3 s later, button reads `Update`; Cancel then shows 00008. Same as round 2 (V9-02). | `V10-B38-whs-saved-web.png`, `V10-B38-whs-aftercancel-web.png` |
| B38 Approval Isu New | #470 | FAIL (V10-02) | `/txn/tour` (Approval Isu): saved #8 (party V10 RAMESH, tag ORG100013) and the box then shows 00009 (PASS after save). Cancel (the bar's New) leaves Vch No empty `""` with focus on the button; reopening shows 00009 again. Same as V9-03. | `V10-B38-ai-afternew-web.png` |
| U100 Sales Order | #470 / #474 | FAIL (V10-03) | Empty party, item ORG 1 pc 2 g rate 6000, Save: message `Customer is required`, no request sent; desktop `Please Insert Party and try` (TR_SALE_ORD.cs:9040). | `V10-U100-so-noparty-web.png` |
| U100 Wh Sales Save | #470 / #474 | FAIL (V10-04) | Empty form: Save is greyed (disabled); typing `1` in Party (list open, nothing picked) keeps it disabled; only a picked party enables it, so the desktop text `Please Insert Party and try` (TR_WH_SALE.cs:12854) cannot show. | `V10-U100-whs-save-web.png` |
| U100 Sales Return empty Save | #470 / #474 | FAIL (V10-05) | Empty form, Save: the browser's own bubble `Please select an item in the list.` on Orig Book (required select); desktop first refusal `Please Insert Item Value and try` (TR_SALE_RTN.cs:12398-12405). No web message at all. | `V10-U100-sr-empty-web.png` |
| U249 first focus Stock Adjust / Tag Cancel / Company | none (row U249 open in PR #477) | FAIL (still open) | 2.5 s after load `document.activeElement` is BODY on `/txn/stock-adjust`, `/txn/tag-cancel`, `/masters/companies`; desktop puts the cursor in Vch No (TR_TAG_CAN.cs:4649, :4735). Other screens: Purchase Rtn Voucher No, Sales Return Vch No, Wh Sales Voucher No, Sales Order Order number, Tag Opening Voucher No, Purchase / Sales Voucher No, Tour / Tour Return Vch No. | `V10-U249-sa-web.png`, `V10-U249-tc-web.png`, `V10-U249-co-web.png` |
| U02 vertical scroll at 1366x768 | #470 (#476 not deployed here) | FAIL on ad98fa0c; #476 BLOCKED | Work area scroll height / visible 724 px: Purchase Rtn 1202, Sales Return 1766, Wh Sales 1678, Sales Order 1353, Purchase 1467, Sales 2168, Tour 729, Tour Return 729, Company 730 (5-6 px over). Tag Opening: no work-area scroll (grid scrolls in its own box) = PASS. No horizontal overflow on any. PR #476 `desktop form layout, every voucher screen fits 1366x768 (U02)` is MERGED (main 16a5e402, 20 Dec 15:18 UTC) after the lab build ad98fa0c, so it is not on the screen I tested; re-run `lanes\V10\fit.mjs` after the lab web is rebuilt. | `V10-U02-sales-scrolled-web.png`, `V10-U02-sr-scrolled-web.png` |
| U04 Sales / Purchase action bar | #470 | FAIL (V10-06) | Bottom bar: Sales `Save Invoice`, `Exit`; Purchase only `Save Purchase` (Exit sits in the header block, New / Load there too, Delete only in a lower image panel). Tour, Tour Return, Company, Year Create-style screens now have Print, Save, Cancel, Delete, Exit with Alt keys (PASS). Desktop bar on Sales / Purchase is Print, Save, Cancel, Delete, Exit (TR_SALE.cs:4877-4936). | `V10-U04-sales-web.png`, `V10-U04-purchase-web.png`, `V10-U04-tour-web.png`, `V10-U04-company-web.png` |
| B145 SRNO_MAST on Hallmark Purchase, Sales Return, Tag Split | #478 | PARTIAL / BLOCKED | Sales Return: saved #7 with Items Given tag ORG100014 (SRT, orig book SL, no bill): the tag's SRNO_MAST row (000028) is untouched by the save (desktop writes nothing at save either; its delete removes the rows, TR_SALE_RTN.cs:14959). The web Sales Return screen has no Delete button (bar: Save, Cancel, Exit, even after Open of 00007), so the delete half cannot be tested through the GUI. Hallmark Purchase (TAG PURCHASE, Enterprise only) and Tag Split (Advance) are not Lite screens: BLOCKED. | `V10-B145-sr-saved-web.png`, `V10-B145-sr-opened-web.png` |
| PR #474 other U100 texts | #474 | not re-tested | Only the round-2 leftovers named above were checked (the rest are API refusals for screens/branches I could not reach as a Lite operator). | - |

Test data left on the web: V10 RAMESH (100218); Purchase 041/00016, 00017, 00018 (tags ORG100011-14); Purchase Rtn #8 (ORG100011); Hallmark Sale / Sales #13 (SL); Sales Return SRT #7 (ORG100014 given); Wh Sales WHS 00007; Approval Isu #7 (ORG100012) and #8 (ORG100013). Desktop: not touched, lock not taken (every check was web-side; desktop behaviour taken from the round-1/2 findings and source lines cited).

### Findings

#### V10-01 [U] Wh Sales: after Save the screen still holds the saved voucher; next number only after Cancel
- Severity: low
- Scenario: web `/txn/wholesale-sale`, book WHS, party V10 RAMESH (100218), issue ORG 1 pc gross 2 net 2 touch 100 rate 6000, Save.
- Desktop (expected): after Save the form clears and Voucher No shows the next number as a value (`TR_WH_SALE.cs:13467-13482`, `:12151-12176`).
- Web (actual): Voucher No keeps 00007, button `Update`, 3 s later unchanged; Cancel gives 00008 (the WP-S4B text says "after New" for Wh Sales).
- Evidence: `V10-B38-whs-saved-web.png`, `V10-B38-whs-aftercancel-web.png`.
- Needed: after a successful save reset like Sales / Purchase Rtn: next number in the box, button `Save`, focus Voucher No.
- Fix hint: post-save handler of the wholesale-sale form.
- How to verify: save a Wh Sales voucher; the box shows the next number and the button reads `Save` with no Cancel.
- Plan check: same as V9-02 (round 2), plan row B38 notes it as "after New".

#### V10-02 [U] Approval Isu: New (Cancel) clears Vch No to empty
- Severity: low
- Scenario: `/txn/tour` (Approval Isu), save a voucher (box then 00009), press Cancel (bar), read Vch No.
- Desktop (expected): CLEAR_DATA shows the next number (TR_TOUR / tVchNo, same family as `TR_CONTRA.cs:2396-2404`).
- Web (actual): Vch No empty after Cancel; a reload shows 00009.
- Evidence: `V10-B38-ai-afternew-web.png`.
- Needed: after Cancel / New write the next number into the box (same `useSaleNextNumber` used on open).
- How to verify: Cancel on a saved Approval Isu screen: box shows the next number.
- Plan check: V9-03 (round 2), still open.

#### V10-03 [U] Sales Order: empty party says `Customer is required`
- Severity: low
- Scenario: `/txn/sales-order`, no party, one item row (ORG 1 pc 2 g rate 6000), Save.
- Desktop (expected): `Please Insert Party and try` (`TR_SALE_ORD.cs:9040`).
- Web (actual): `Customer is required` (client guard `lib/tourOrderForm.ts:371`), no request sent; API text `salesOrder.ts:761` unreachable.
- Evidence: `V10-U100-so-noparty-web.png`.
- Needed: show the desktop text (change the guard text or drop the client check).
- How to verify: same steps: message reads `Please Insert Party and try`.
- Plan check: V7 U100 leftover; PR #470 / #474 did not change it.

#### V10-04 [U] Wh Sales: Save is disabled until a party is picked, so the desktop refusal never shows
- Severity: low
- Scenario: `/txn/wholesale-sale`, empty form, look at Save; type `1` in Party (list opens) without picking.
- Desktop (expected): Save live; refusal box `Please Insert Party and try` (`TR_WH_SALE.cs:12854`).
- Web (actual): Save greyed in both states (`WholesaleVoucherForm.tsx:549 canSave`).
- Evidence: `V10-U100-whs-save-web.png`.
- Needed: keep Save enabled and show the desktop text from the API (`rateCut.ts:1878`).
- How to verify: empty form, press Save / Alt+S: message `Please Insert Party and try`, focus back to Party.
- Plan check: V7 U100 leftover, unchanged.

#### V10-05 [U] Sales Return: empty Save shows the browser bubble, not `Please Insert Item Value and try`
- Severity: low
- Scenario: `/txn/sale-return`, empty form, Save.
- Desktop (expected): `Please Insert Item Value and try` first (`TR_SALE_RTN.cs:12398-12405`).
- Web (actual): native bubble `Please select an item in the list.` on the required Orig Book select; no web text.
- Evidence: `V10-U100-sr-empty-web.png`.
- Needed: Orig Book not a required control; run the web refusal first. Note: also a return without an original bill saved (#7) once Orig Book = SL was chosen with no Orig Bill No.
- How to verify: empty Save shows the desktop text.
- Plan check: V7 U100 leftover, unchanged.

#### V10-06 [U] Sales and Purchase bottom bar is not Print / Save / Cancel / Delete / Exit
- Severity: low
- Scenario: `/txn/sales` (book SL) and `/txn/purchase` (book 041) at 1366x768, look at the bottom bar and press Alt+C / Alt+D / Alt+P.
- Desktop (expected): bar Print, Save, Cancel, Delete, Exit with Alt mnemonics (`TR_SALE.cs:4877-4936`, same on TR_PURC).
- Web (actual): Sales bar `Save Invoice`, `Exit`; Purchase bar `Save Purchase` only (Exit, New and Load in the header block, Delete in a lower panel). Other U04 screens (Tour, Tour Return, Company) are right.
- Evidence: `V10-U04-sales-web.png`, `V10-U04-purchase-web.png`.
- Needed: the shared `ActionBar` on both with the five buttons and Alt keys (Save keeps `Save Invoice` / `Save Purchase` caption only if the plan keeps it as recorded).
- How to verify: both screens show five buttons at the bottom; Alt+C clears, Alt+D asks to delete.
- Plan check: U04 / U102 note that Sales and Purchase "keep the shell bar's caption"; the missing Print / Cancel / Delete is not covered.

#### V10-07 [B/U] Sales Return screen has no Delete button (blocks B145 delete check)
- Severity: medium (a saved return cannot be deleted from the screen; its SRNO_MAST cleanup never runs from the GUI)
- Scenario: `/txn/sale-return`, Open voucher 00007, look for Delete.
- Desktop (expected): bar has Delete (TR_SALE_RTN.cs, delete clears SRNO_MAST per issued row, :14959).
- Web (actual): bar Save, Cancel, Exit only; no Delete before or after Open.
- Evidence: `V10-B145-sr-opened-web.png`.
- Needed: Delete on the Sales Return screen (bar) calling the existing delete API.
- How to verify: open a saved return, Delete: voucher gone, SRNO_MAST rows of the issued tags removed as the desktop does.
- Plan check: not seen in the plan; may be an existing G row for Sales Return delete (lead to check).

## Real data R2 (aggregates only)

## REALDATA-R2: real-year replay on main ad98fa0c (lane R2, 20 Dec 2026)

Aggregates only. Lab build `C:\Users\DELL\wt\lab-build\web` at main ad98fa0c (contains #465, #471; untouched). Isolated PG16 cluster on
127.0.0.1:55497 (`realdata\pg`): same cluster as round 2, the 3 new migrations applied with `prisma migrate deploy`, `rls.sql` + roles
re-applied (verify: non-owner app_user, forced RLS true, same system identifier). Desktop copies R24 (2024-25) and R25 (2025-26) via `replay_ro`.
Helper scripts (new): `realdata\scripts\runacct.sh`, `acct-check.mjs` (copy of replay-check/account-check.mjs with the year from env).
Outputs under `realdata\out\r24-r2`, `r24-asstored2`, `r25-asstored2`. Cluster stopped at the end.

### Step 4 first (full R24 replay, unpatched, ad98fa0c)

Command: `scripts\run-replay.sh R24 2024-2025 out\r24-r2` (no `--book`, no patches; 75 s wall).
669 vouchers (16 linked URD purchases now travel with their sale), 640 replayed, 197,852 fields compared, 2,959 differences,
context load 39,044 rows into 64 tables, 0 refused.

| Family | Vouchers | Replayed | Matched round 2 (853daa9e) | Matched now (ad98fa0c) | Differed now | Could not replay now (was) |
|---|--:|--:|--:|--:|--:|--:|
| SALES | 189 | 173 | 0/188 | 0/173 | 173 | 16 (1) |
| PURCHASE | 58 | 51 | 1/51 | 1/51 | 50 | 7 (23) |
| CASH/BANK | 289 | 289 | 241/289 | 241/289 | 48 | 0 |
| CONTRA | 37 | 37 | 36/37 | 36/37 | 1 | 0 |
| WH SALES | 15 | 15 | 3/15 | 3/15 | 12 | 0 |
| SALES ORDER | 42 | 42 | 4/42 | 4/42 | 38 | 0 |
| FINE JV | 14 | 14 | 14/14 | 14/14 | 0 | 0 |
| RATE CUT | 25 | 19 | 0/19 | 0/19 | 19 | 6 |

What moved: only the linked-purchase effect. Nothing else changed in any family (same match counts; same grouped codes). Cases matched 299 of 640.
Grouped codes (family.table.column: vouchers; "build" = oracle's own listed build-difference) are in `out\r24-r2-groups.md`; headline groups unchanged
from round 2: SALES MAIN_STOCK.SR_NO 173 (build), MAIN_STOCK.ITM_LOT 173, SL_DETL.RATE_WITH 172, AC_DATA.LEDR_KEY 167 (build), SL_DATA.LBR_AMT 166 (build),
SL_DETL.TAG_GWT/TAG_NWT 124, TEMP_BOOK_DATA.BOOK_NAME 64 (sales) + 48 (cash/bank), SL_DATA.OTH_AMT 46, SL_DATA.BILL_OS 29, the 28-voucher
line-Tax% group (B237: SL_DATA/SL_DETL/TAX_DATA/BILL_OS_DATA/ROJ_MEL amounts and 28 AC_DATA rows-unpaired), SL_ORD_DETL.ORD_REC_AMT 29 (B238),
RATE CUT ROJ_MEL_DATA.AC_NAME 19 (B242), WH SALES / RATE CUT amount groups of 1 voucher each (B241), CONTRA CONTRA_DATA.CRDR_TYPE 1.
Refusals (all 29 same reasons as round 2): 15 SALES + 7 PURCHASE `BookPolicyValidationError book 043 account row 1 is missing`; 5 RATE CUT
`WholesaleSaleValidationError`; 1 RATE CUT `RateCutValidationError`; 1 SALES `order-advance-confirm` 409. No build errors.
Verdict step 4: DIFFERS (same as round 2), no regression, no improvement in any match count.

### B26 part 1 (linked URD purchases with replayed sales), uses the run above

- Confirmed: with #465 in the build, 16 linked book-043 purchases are sent with their 15 sales (one sale has 2). All 15 linked sales and the 7 remaining
  043 purchases are REFUSED, 400 `book 043 account row 1 is missing` (`modules/shared/bookPolicy.ts:165` / `:199`, `resolveBookAccountTx`). Not refuted.
- R24 book 043: `BOOK_DATA` CUR_USE N, MAIN_BOOK blank, MAIN_USER blank; `BOOK_DETL` exactly one row SR_NO 0, blank AC_CODE/AC_NAME/MAIN_BOOK. The replay's
  "reopen retired books" step reopens 043 (CUR_USE) but there is nothing to reopen in BOOK_DETL. Other purchase books (041, 042, 044) have SR_NO 1..5 rows with account codes.
  The 23 purchase vouchers stored on 043 carry legs 01 (23 CR), 03 (23 DR), 16/17 (5 each); none has a blank AC_CODE: they were posted when the book was configured.
- Desktop answer (Ac_Ledr.cs, `Purc_Ledr` :374-479): every ledger statement is `INSERT ... SELECT ... FROM PR_DATA A LEFT JOIN BOOK_DETL B ON CO_CODE/LC_CODE/CO_BOOK
  WHERE B.MAIN_BOOK IN ('PURCHASE','CON PUR','TAG PURCHASE') [or ('PURCHASE','TAG PURCHASE')] AND B.BOOK_INOUT = 'I' AND B.SR_NO = n` (n = 1 for party leg 01 / purchase leg,
  2-5 for the other account rows; 10 statements use SR_NO 1, 2 use 2, 3 use 3, 3 use 4, 2 use 5), and takes the leg's LD_CODE from `B.AC_CODE`. On a book with only a blank SR_NO 0 row
  and blank MAIN_BOOK, every statement selects zero rows: the desktop posts NO ledger leg and raises NO error (silent). So the desktop does not post a purchase on such
  a book; the web's refusal is the same outcome made visible. The 23 stored 043 vouchers can only be reproduced by a replay that first restores 043's year-time configuration
  (MAIN_BOOK PURCHASE, rows 1..5), which the copy does not hold: not synthesised (would be invented data).
- OLD_GL / OLD_GL_AMT / BILL_OS on the replayed sales: OLD_GL 0 vouchers, OLD_GL_AMT 0, BILL_OS_DATA.REC_AMT 0 differences on the 173 replayed sales (the 15 whose old gold is the linked purchase are exactly the refused ones,
  so they have no verdict). SL_DATA.BILL_OS differs on 29 (28 = B237 line-Tax% harness gap, 1 other), ROJ_MEL_DATA.DR_AMT on 8 (extra slot-02 row).
- Verdict B26 part 1: BLOCKED (unchanged), now with the desktop answer for B240: Purc_Ledr posts nothing on a book without BOOK_DETL rows 1..5 / MAIN_BOOK PURCHASE; web refuses. Proposed
  row text for B240: accept as an adaptation (refusal, no silent skip) and have the replay restore 043's account rows from the voucher's own AC_DATA only if the owner wants these 23 vouchers replayed.

### B42 + G45 (Purchase Return family and Party Opening refresh family, #471)

Method: the oracle has no Purchase Return builder (FAMILIES in `replay/lib.mjs:42-54` lists 8), so the check is the as-stored one: `replay-desktop.mjs --book CONTRA` loads every desktop row
except the CONTRA vouchers as stored, `scripts\fixdates.cjs` (B239 loader date clean-up), then `accountCheck()` (`modules/utilities/accountRefresh.ts`) for every family (script `runacct.sh`, copy of `replay-check/account-check.mjs`).
Facts on the desktop copies: R24 and R25 hold ZERO purchase-return vouchers: `PR_DATA` rows on outward books (BOOK_INOUT 'O') 0 and `AC_DATA` rows on any PURC RETURN book 0, in both years
(books 048, 049, 103, 348 exist, empty). Sales-return books: R24 4 AC_DATA rows (1 voucher, book 046), R25 0.

| Family | Year | total | match | differs | missing | orphan | unverified |
|---|---|--:|--:|--:|--:|--:|--:|
| purchase-return (B42) | R24 | 0 | 0 | 0 | 0 | 0 | 0 |
| purchase-return | R25 | 0 | 0 | 0 | 0 | 0 | 0 |
| party-opening (#471) | R24 (OP_DATA 108 rows, one book) | 108 | **108** | 0 | 0 | 0 | 0 |
| party-opening | R25 (OP_DATA 0) | 0 | - | - | - | - | - |
| sales-return | R24 | 1 | 0 | 0 | 0 | 0 | 1 (reason: tax code not configured: 0) |
| wholesale-return | R24, R25 | 0 | - | - | - | - | - |

Other families, same run (R24, as stored; for the fixing session): cash-bank 289/289 match, contra 37/37, fine-jv 14/14, sales-order 38 match + 4 unverified (scheme settlement day-book account not stored),
purchase 45 match + 6 unverified (2 "Purc_GST requires BOOK_TYPE T", 4 "older shape: unsupported ledger numbering"), order-cancel 1 unverified (older shape), **sales 0/189 differs**
(AC_DATA onlyStored/onlyExpected keys: older-build leg numbering, e.g. stored tails 02/03/04/17-23 vs expected 07-09/15-16/23-32; changed columns AC_DATA.CR_AMT 100, AC_CODE 100, LD_CODE 100, DR_AMT 83, LDR_NAME 83, PARTY_AC_CODE 17),
**wholesale 0/40 differs** (AC_DATA.MAIN_USER 130 legs, ROJ_MEL_DATA.AC_NAME 66, IT_DESC 3, SIGN 1, IT_TYPE 1). R25: wholesale 2 vouchers differ (AC_DATA.MAIN_USER 8 legs), purchase 1 unverified, all else empty.
(Desktop MAIN_USER is stored on every wholesale leg; the web check derives it blank/different: source reading not done in this lane; file as a plan row if wanted: web `accountRefreshWholesale` family vs desktop Rate-cut/Wh Ledr MAIN_USER column.)

No difference to attribute for purchase return / party opening (nothing to differ). Desktop rule vs web file:line therefore not applicable for these two: Purc_Rtn_Ledr (Ac_Ledr.cs:481-564) is ported in `purchaseReturnPosting.ts` and registered at `accountRefresh.ts:805-822`; Party Opening AcOp_Ledr (Ac_Ledr.cs:9-26) at `accountRefresh.ts:824-838` (`partyOpeningRefresh.ts`).
Evidence on G45 part 1 (facts, decision belongs to the fixing session): for purchase return there is NO real-year evidence at all (0 vouchers in both years), so a "no differs on real data" condition cannot be shown from this owner's data; only the hand-derived DB suites exist.
For party opening there is real evidence: 108/108 match in R24, i.e. no differs, a candidate for non-preview if the fixing session accepts one year / one book; R25 empty.
Verdicts: B42 replay part BLOCKED (no real purchase returns; code not contradicted); G45 part 1 purchase-return: no evidence; G45 part 3 party-opening: PASS on R24 (108/108), R25 empty.

### G47 stock check, R24 and R25 as stored (ad98fa0c)

Method as round 2 (as-stored load, `fixdates.cjs` STK_DATE normalisation, `stock-check.mjs` over all areas). Result: IDENTICAL to round 2 in every area and both years, summaries and changed-column maps.
R24 (match/minor/differs/missing/orphan/unverified): sales 0/0/189/0/0/0; sales-return 0/1/0/0/0/0; wholesale 0/15/0/0/0/0; sales-order 34/3/0/0/0/0; purchase 1/50/0/0/0/0; tag-opening 0/0/93/0/0/0;
tag-cancel 0/1/0/0/0/0; item-opening 0/0/3/0/0/0; order-cancel, purchase-return, approval no vouchers. R25: wholesale 2/0/0 (match), purchase 1/0/0, tag-opening 3/0/0, rest no vouchers.
So the #478 SRNO_MAST / tag changes did not move the stock check on real data. Verdict G47 unchanged: no `differs` in wholesale, purchase, sales-order, sales-return, tag-cancel (thin for the last two); `differs` in sales (189/189 SR_NO 1,2 vs 3,4, Ac_Stock.cs:114,116), tag-opening (93/93 R24, ISR_NO), item-opening (3/3 R24).

### Wrap-up
Cluster 55497 stopped. Nothing under datacare-web or the lab build modified. R25 full replay not run (0 vouchers to replay, only 11 AC_DATA rows).
