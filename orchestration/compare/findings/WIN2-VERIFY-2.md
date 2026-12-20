# Win(2) fix verification, round 2 (20 Dec 2026)

Lab: desktop DataCareNext Lite (NextDm Jul 2025, mock data, `Next23`) vs the web built from `main` **853daa9e**
(round 1 was on 10ac2c35, [WIN2-VERIFY-1](WIN2-VERIFY-1.md)). Method: [lab/VERIFY.md](../lab/VERIFY.md), operator
re-test at 1366x768 through both screens; screenshots in [evidence/verify/](../evidence/verify/). Real-data part:
read-only copies of the owner's 2024-25 and 2025-26 desktop years replayed through the replay oracle into an isolated
PostgreSQL; **aggregates only** (no customer rows anywhere in this repository). Brief: the Windows wave-3 brief
([WINDOWS-WAVE3.md](../../WINDOWS-WAVE3.md)).

## Summary

| Lane | Scope | Result |
|---|---|---|
| V6 | #445 G111/G52, #459 G110, #449 U209/B113/U25, #456, #460, #461, #463 G116, U225 | 8 PASS, 2 PARTIAL (G111/G52 print look, U225) |
| V7 | #452 U13/U31/U100/B38, #458 U02/U04/U08/U102/U104, #457 G48, G205 | 4 PASS, 5 PARTIAL, 2 BLOCKED (G48: Lite refuses a new company on both apps; G205: needs a settings change) |
| V9 | follow-ups: hallmark GST %, B38 after save, U13 Tag Cancel texts, G111 Gold | 6 PASS, 4 PARTIAL; hallmark Y path BLOCKED (settings change) |
| R1 | real data: B29, G59, G47, G109, G207-G209, B26 part 1 | B29/G59 DIFFERS with causes found (mostly replay-harness gaps), G47 3 areas without `differs`, G207-G209 selection PASS, B26 BLOCKED (book 043), B42/G45 wait for a build with #471 |

No regressions found. Desktop confirmations asked by the Mac (WINDOWS-WAVE3 item 3): **U225 yes** (the `N` row is
the ordinary tag query, listed first), **G111 yes** (rows with no item kept), **G114** only the returned lines,
**B44** one-sided 11/13 on TRAD_FINE N, **B144** yes all five fields copied; G205 and G207-G209 written-output
checks stay blocked (settings change / no carried rows in the next real year). Each answer is appended to its plan row.

## New plan rows

| ID | Gap | Size / WP |
|---|---|---|
| U249 | Stock Adjust, Tag Cancel and Company open with no field focused | WP-A2 |
| U250 | Two desktop refusal texts cannot be reached on the web screen | WP-T1 |
| U251 | Ledger Report Gold/Silver Hz prints (JmUdFineSlHz and the Gold pair): look differences | WP-R1 |
| B237 | Replay oracle: the sales builder sends only `taxPct` on a line with its own Tax% | WP-D2 |
| B238 | Replay oracle: stale `LATER_UPDATES` entry zeroes `SL_ORD_DETL.ORD_REC_AMT` | WP-D2 |
| B239 | Replay loader writes date columns into the web's varchar date columns as an ISO timestamp | WP-D3 |
| B240 | Replay/web: a book with no account rows refuses linked URD purchases | WP-T3 |
| B241 | Real data: one Wholesale voucher ITM_AMT +20 and one Rate Cut -7 on the web | WP-D2 |
| B242 | Real data: all 19 replayed Rate Cuts differ in `ROJ_MEL_DATA.AC_NAME` text | WP-D2 |
| U252 | Tag Cancel stone row removal skips the desktop confirm and notice | WP-T4 |
| B243 | Lite Purchase shows Hallmark Amt / Hallmark GST % although the company runs without hallmark tax | WP-T1 |

Existing open rows got the round-2 evidence appended: U225, U100, B38, U02, U04, U25, B29, G59, G47, G109, B26; the
ticked rows got the confirmation or re-test note (they stay ticked; anything left is a new row above).

## Lane V6

## VERIFY-V6 (Win(2) fix verification, lane V6; web main 853daa9e, company 01, year 2026-27, 1366x768)

Test data: party `V6 RAMESH` (100216, mobile 9800000061). Web sales SL/00009 (2 lines, discount 500), SL/00010, SL/00011 (two linked old-gold purchases 043/00004 + 043/00005, tax T5); purchases 041/00013 (hallmark 100, rate fixed), 041/00014 (hallmark 100, Rate Unfixed); Contra CON/00004 and a Receipt RCT/00005 (V6 RAMESH, 100). Drivers: `lanes\V6\`. Desktop side: documented findings, the Next23 rows read with `sql-desktop.ps1`, and the desktop source; the two confirmations that needed a live desktop are in "Desktop confirmations" below.

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| G111 | #445 | PARTIAL (low; rows, columns, questions match; three look differences, finding V6-02) | Web: Ledger Report, Ledger Detail C1 RAMESH (100203), tick Vch Summ, Run, open row, Gold / Silver / Print. Questions are the desktop texts: `Hz Jama Udhar Gold Voucher Wise Summ Report`, `Silver Report Summery`, `Hz Repor With Gold and Silver....`; each answers a PDF (200): gold-summ Yes = JmUdFineHzSummVch layout, No = Hz layout, silver-summ Yes/No, with-wt (AcWithWtSumm). Silver Hz (No) keeps the money rows that have no item (CASH ON HAND, SALES A/C...). | `V-G111-vchsumm-web.png`, `V-G111-Silver-no-web.png`, `V-G111-Silver-yes-web.png`, `V-G111-Gold-yes-web.png`, `V-G111-Gold-no-web.png`, `V-G111-Print-yes-web.png`, PDFs `V-G111-*.pdf` |
| G52 | #445 | PARTIAL (same as G111) | closes with G111; same checks (Gold / Silver voucher-wise summaries and the Print Hz question exist and answer PDFs). In Out / Ac Purc prints belong to PR #441 and were not part of this lane's rows. | as G111 |
| G110 | #459 | PASS (Contra and Wh Rtn not reachable, see note) | Ledger Detail, dblclick a row, check the URL and the loaded voucher number/party/amount: CASH REC (RCT/00001, C3 RAMESH 1,000) opens `/txn/receipt?vchNo=00001&coBook=RCT`; CASH PAY (PAY/00001, C3 SURESH 400); BANK REC (`/txn/receipt?mode=BANK&vchNo=00001&coBook=BKR`); BANK PAY (`/txn/payment?mode=BANK&vchNo=00003&coBook=BKP`, C8 SHAH); SALES ORDER (`/txn/sales-order?vchNo=00001&coBook=SOR`, customer 100203, 1 line, advance 5,000); ORDER CANCEL (`/txn/order-cancel?vchNo=00001&coBook=ORC`, ord 00001, 5,000, paid ac CASH); WH SALES (`/txn/wholesale-sale?vchNo=00001&coBook=WHS`, banner "Loaded voucher 00001"); FINE JV (`/txn/fine-jv?vch=00001&book=FJV`); and the earlier families still open: SALES, SALES RETURNE, PURCHASE (book 041), PURC RETURN. Cursor goes to the voucher date on every Cash/Bank, Order Cancel, Wh Sales screen. Contra: the lab web company's Contra book CON is `BOOK_INOUT = 'I'`, and the web (like Ac_Ledr.cs:842-844) posts no AC_DATA for an inward Contra book, so no Contra row exists on any ledger (checked after saving Contra CON/00004); Wh Rtn: `/txn/wholesale-sale-return` answers "This screen is not part of the Lite edition" on the web. Note: Sales Order zoom leaves the focus on BODY, not on the date (the Order Cancel and cash screens put it on the date, TR_SL_ORD_ADJ.cs:3863-3871); minor. | `V-G110-rct-web.png`, `V-G110-pay-web.png`, `V-G110-bkr-web.png`, `V-G110-bkp-web.png`, `V-G110-orc-web.png`, `V-G110-sor-web.png`, `V-G110-whs-web.png`, `V-G110-fjv-web.png`, `V-G110-sl-web.png`, `V-G110-srt-web.png`, `V-G110-pur-web.png`, `V-G110-prt-web.png` |
| U209 | #449 | PASS | Sales, book SL, party V6 RAMESH. Enter walk of a tag-less line (typed ORG, gross 2, rate 6000, making 450, Tax% 3): Tag > Item > Print Name > Design > Size > HuId > Pcs > Gross > (stone sub-grid, blank ItCode Enter returns) > Net Wt > Rate > LType > Making/g > LbrAmt > Oth Amt > Tot Amt > Tax% > Net Amt > next row's Tag; this is the desktop order of `TR_SALE.cs` (Ls Wt off the Enter path, :8243-8251; Net Amt Enter starts the next row :13138) and the desktop grid of `C1-sales-rows-desk.png` (columns ... LType, LbrRate, LbrAmt, OthAmt, TotAmt, Tax%, NetAmt). Tax% 3 on Tot 12,900: Net 12,524 (= round(12900/103x100)), LbrAmt 524, Making/g 262 (:11614, :11683-11690). Saved SL/00009 SL_DETL: row 1 TOT_AMT 12900, TAX_PRC 3.0000, NET_AMT 12524; row 2 (no tax) TOT 19350, TAX_PRC 0, NET 19350; ITM_CGST/SGST/IGST_AMT 0, RATE_WITH N. Desktop rows 026/00001..00006 (Next23): TOT_AMT = NET_AMT, TAX_PRC 0, CGST/SGST 0. | `V-U209-grid-web.png`, `V-U209-saved-web.png` |
| B113 | #449 | PASS | Sales SL, V6 RAMESH, sale 4 g ORG at 6,000; Old Gold purchase dialog, Tax code `T5 - C5 LITE GST 2%` (lab tax masters C5 / F5 / T5 are three codes at 2%, the B100 situation); two linked purchases saved with no "maps to multiple configurations" refusal: PR_DATA 043/00004 TOT 9,180 TAX_AMT 180, 043/00005 TOT 7,344 TAX_AMT 144 (2 %). | `V-U25-old1-web.png`, `V-U25-old2-web.png`, `V-U25-saved-web.png` |
| U25 (Sales part: several linked old-gold purchases) | #449 | PASS | Same sale SL/00011: Old Gold purchase dialog, Done, `+ Another Old Gold purchase`, second purchase. Saved: two PR_DATA rows 043/00004 and 043/00005 both SL_BILL_DBCD SL / SL_BILL_NO 00011; SL_DATA OLD_GL_AMT 7,344 and OLD_GL 2 = the LAST purchase, BILL_OS 17,376 = 24,720 - 7,344 (TR_PURC.cs:13283-13312; TR_SALE.cs:15064-15065, :19150). Row shows the last amount (7,344). The desktop DB has no sale with this shape (its 026/00003 links five purchases with OLD_GL_AMT 0), so the comparison is with the source lines. | `V-U25-saved-web.png` |
| B38 / PR #456 (next voucher number never overwrites typed number) | #456 | PASS | For each screen the neighbour/next-number request was held 2.5 s by the browser, the number typed at once (`00077`), and read 5 s later: Receipt (RCT), Payment (PAY), Contra (CON), Fine Jv (FJV) and Sales (SL, after choosing the book) all kept `00077`. After a save (Receipt RCT/00005, V6 RAMESH 100) the post-save neighbour read was held 3 s while `00088` was typed: still `00088`. Sales opens with no configured book ("Select configured book..."), the next number (00012) appears once SL is chosen. | `V-B38-txn-receipt-web.png`, `V-B38-txn-payment-web.png`, `V-B38-txn-contra-web.png`, `V-B38-txn-fine-jv-web.png`, `V-B38-sales-race-web.png`, `V-B38-receipt-after-save-web.png` |
| U25 ITM_DISC | #460 | PASS | Web sale SL/00009 with header Discount 500 over two lines: MAIN_STOCK ITM_DISC '0' on both rows (the line's own DISC_AMT, 0), SL_DETL IT_DISC_AMT 196.46 + 303.54 = 500 (spread after the stock row). Desktop sales with a header discount (Next23 026/00001, 00003, 00004, 00006): MAIN_STOCK ITM_DISC 0 and SL_DETL IT_DISC_AMT 0 / 83.33 + 416.67 / 250 = the same shape. A sale with a typed line discount (ITM_DISC = line DISC_AMT) was not run: no desktop row has one (all LDISC 0). | SQL only; `V-U209-saved-web.png` |
| G48 (hallmark charge to HALLMARK EXP A/C) | #461 | PASS | Purchase 041/00013 (V6 RAMESH, ORG 10 g at 6,000, Hallmark Amt 100, rate fixed): AC_DATA legs Cr 100216 56,856; Dr PURCHASE 55,200; Dr GSTINPUT 1,656; **Dr HMEXP 100 (LD 100216)** and Cr 100216 100. HMEXP is the web's code of the account `HALLMARK EXP A/C` (AC_GR 46), which the desktop calls 00096 (Next23 AC_MAST 00096 `HALLMARK EXP A/C` 46/6); Ac_Ledr.cs:440 debits `'00096',A.AC_CODE,0,HM_AMT`. No HMCHRG (income) leg. The desktop has no hallmark purchase voucher to compare (no PR_DATA row with HM_AMT); compared with the source line. | `V-G48-fixed-saved-web.png` |
| G116 | #463 | PASS | Purchase 041/00014, same values with Rate Unfixed ticked (More header fields): PR_DATA RATE_UNFIX 'Y', HM_AMT 100; AC_DATA has only Cr supplier 56,856, Dr PURCHASE 55,200, Dr GSTINPUT 1,656: **no HMEXP leg and no matching supplier leg** (Ac_Ledr.cs:440 `AND A.RATE_UNFIX <> 'Y'`). TOT_AMT stays 56,956 (the charge sits inside the total, :388). | `V-G116-unfix-saved-web.png` |
| U209 re-test | #449 | PASS | see U209 | |
| U225 | #452 / #430 (partial) | PARTIAL | Approval Isu (`/txn/tour`, book TUR): Enter on an empty TagNo opens the help (blank Enter works); columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp (the desktop has DesignNoL and no Mrp); rows start with ORG000001 and there is **no first `N` row**, although web MAIN_STOCK SRT/00005 holds the desktop shape of an untagged piece (TAG_NO `N`, VCH_SRNO 14, sign `+`, with BAR_DETL SRT/00005 `N` ORG 5.000, EMP_ISU N). See the finding. | `V-U225-web.png` |

### Findings

#### V6-01 [U] Approval Isu - TagNo help still has no `N` untagged row (U225)
- Severity: medium
- Scenario (exact, repeatable): web `/txn/tour` (Approval Isu, book TUR), click `TagNo line 1`, press Enter on the empty cell.
- Desktop (expected): the help lists, ahead of the tags, one row `N` per untagged piece in stock: TagNo `N`, ItName GOLD ORNAMETNS, ItCode ORG, GrWt/NetWt of the piece (`C4-ai-taghelp-desk.png`: `N | | GOLD ORNAMETNS | ORG | | 2.000 | 2.000`). It is not a literal: it is the normal query `Select A.TAG_NO ... From (MAIN_STOCK A LEFT JOIN BAR_DETL C ON CO_CODE, TAG_NO, VCH_SRNO) LEFT JOIN ITEM_MAST ... WHERE C.EMP_ISU <> 'Y' GROUP BY ... HAVING SUM(CASE WHEN ITM_SIGN='+' THEN A.VCH_SRNO ELSE -A.VCH_SRNO END) > 0 ORDER BY A.TAG_NO` (TR_APR_ISU.cs:4949-4953, same in TR_TAG_CAN.cs:3877-3881). Any MAIN_STOCK row whose TAG_NO is `N` and whose VCH_SRNO is not 0 qualifies, and `N` sorts before `O...`. Rows behind it on the desktop (Next23): MAIN_STOCK 046/00001 SR 2 TAG_NO `N` VCH_SRNO 103120201011 ORG `+` 1 pc 2/2 and 046/00003 SR 2 TAG_NO `N` VCH_SRNO 103120117282 ORG `+` 1 pc 2/2 (the two Sales Return books restocking an untagged sold piece), with BAR_DETL 046/00001 and 046/00003 TAG_NO `N`, the same VCH_SRNO, ORG 1 pc 2/2, EMP_ISU `N`. (Stock Adjust tag-less lines have VCH_SRNO 0 and do not appear.)
- Web (actual): blank Enter opens the help (done since WP-V3F), columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp; first row ORG000001, then ORG00005 ... V7TAG1; no `N` row. The web already holds the same shape: MAIN_STOCK SRT/00005 TAG_NO `N`, VCH_SRNO 14, ITM_SIGN `+`, ORG 5.000, and BAR_DETL SRT/00005 `N`, VCH_SRNO 14, ORG, EMP_ISU `N`, so the list query (`lookup.ts` `lookupAvailableTags`, `barTagAvailableSql`) does not return a tag named `N`.
- Evidence: `V-U225-web.png`; desktop `C4-ai-taghelp-desk.png` and `V-U225-desk.png` (this run); SQL above.
- Needed: list every BAR_DETL/MAIN_STOCK group with TAG_NO `N` and a positive signed VCH_SRNO balance like any other tag (TagNo `N`, item, weights from its BAR_DETL row); picking it fills a tag-less line (the grid already turns `N` into a tag-less line, `ApprovalGrid.tsx:147`). Add DesignNoL, drop Mrp if the desktop has no such column (desktop columns: TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt).
- How to verify the fix: with a Sales Return of an untagged piece saved (here SRT/00005), Approval Isu, Enter on empty TagNo: first row `N`, ORG, 5.000 / 5.000; pick it, the line is tag-less; pick again on a second line: `Duplicate Tag No`.

#### V6-02 [U] Ledger Report Silver Hz print (JmUdFineSlHz) - three look differences from the desktop print (G111)
- Severity: low
- Scenario (exact, repeatable): Ledger Report, Ledger Detail of a party with sales, tick Vch Summ, Run, open the party, Silver, answer **No** to `Silver Report Summery`. Desktop: C1 RAMESH 000203, dates 01/04/2023 to 02/12/2026; web: C1 RAMESH 100203, 01/04/2026 to 31/12/2026.
- Desktop (expected): Crystal viewer `Ledr With Silver Fine Report As On 02/12/2026`: party line `000203 C1 RAMESH`; Jma half and Udr half, rows flat in voucher order with **no voucher-number heading lines** (the VCH_NO group header prints nothing between rows), dates as `dd/MM/yy` (`01/12/23`), `Opening Balance 0.000 0.00` with its figures on the opening line, then `Closing Balance`, `Net Fine Balance 0.000 Udhar`, `Closing Balance 17500.00 Jama` (`V-G111-silver-hz-desk.png`). Source: `RP_LEDR.cs:8847-8860` (No selects `JmUdFineSlHz.RPT`), layout `extraction_output/rpt_xml/JmUdFineSlHz.xml`.
- Web (actual): same rows including the money rows that have no item (see confirmation), same two halves and closing lines, but a bold voucher-number line (`00001`, `00002`, `00002`) above each voucher in the Jma half, dates as `dd/MM/yyyy`, and `Opening Balance` printed without its figures (`V-G111-Silver-no.pdf`).
- Evidence: `V-G111-silver-hz-desk.png`, `V-G111-Silver-no-web.png`, `V-G111-Silver-no.pdf`.
- Needed: do not print the voucher-number heading in Silver Hz (the group header of the second group prints nothing on the desktop), use `dd/MM/yy`, print the opening line figures. The summary layouts Yes (JmUdFineSlSum) and the Gold pair were not compared with a desktop print in this lane (one desktop lock, one comparison).
- How to verify: same scenario on both; the printed pages should show the same row text per line.

### Desktop confirmations

#### G111 - does the desktop Silver Hz print keep rows with no item? ANSWER: YES, they are kept.
- Desktop run (lock V6, 20 Dec ~18:40): Reports > Ledr Report, tick Vch Summ, account 000203 (C1 RAMESH), Silver; the box `Silver Report Summery` (Yes / No / Close, `V-G111-silver-question-desk.png`); **No** prints `JmUdFineSlHz` (RP_LEDR.cs:8847-8860: Yes = JmUdFineSlSum, else JmUdFineSlHz). Viewer `V-G111-silver-hz-desk.png`: 20 rows (`Total:20`, `20 of 20`) - every one is a money row with no item: TGSL/GSRT/ODCA/SLUR rows named CASH ON HAND, SALES GOLD A/C, PURCHASE OLD GOLD A/C, CARD A/C, KASAR JAVK A/C, DISCOUNT A/C, Jma side 228,827.00, Udr side 211,327.00, Closing Balance 17,500.00 Jama.
- Rows behind it: `SELECT ... FROM FINE_DATA` on Next23 right after the print: 20 rows, all ISR_NO 1 (the account's own AC_DATA legs), all with IT_CODE empty, DATA_TYPE A (e.g. 046/00001 LD 00001 Dr 16500; 026/00001 LD 00003 Dr 66420 / LD 00040 Cr 10000 / LD 00001 Cr 55900 / LD 00057 Cr 20); a left join to ITEM_MAST finds no IT_TYPE for any of the 20 (`COUNT = 20`).
- Evidence in the report definition: `extraction_output/rpt_xml/JmUdFineSlHz.xml:260` and `:1183` `{ITEM_MAST.IT_TYPE} <> 'G'` in the record selection, with ITEM_MAST left-outer-joined (`JoinType="LeftOuter"`, lines 14-46 and 937-969) and the FINE_DATA source `RP_LEDR.cs:8659-8870`. So the Crystal engine evaluates the NULL IT_TYPE as "not G" and keeps the row: the web's assumption (Crystal null default, PR #445 note) is correct. A row of an item of type G is the only thing the selection removes.
- Conclusion: web behaviour confirmed (money rows with no item are kept); no change needed for that rule.

#### U225 - does the desktop Approval Isu TagNo help show the first `N` (untagged) row? ANSWER: YES, as the first row(s).
- Desktop run (same lock): Tran 2 > Approval Isu, date 01/12/2023, party 000203, Enter on the empty TagNo cell: `DataCare Help` (`V-U225-desk.png`) with columns TagNo, DesignNo, ItName, ItCode, DesignNoL, GrWt, NetWt and rows: `N | | GOLD ORNAMETNS | ORG | | 2.000 | 2.000` **twice** (first two rows), then ORG00001 2.000/2.000, ORG00002 D1 5.250/5.000, ORG00005 5.500/5.500, ORG00006 D8 C8 GOLD ORNAMENT 10.000/10.000. (The earlier finding screenshot `C4-ai-taghelp-desk.png` showed one `N` row; a second untagged return has been saved since.)
- Rows behind it (Next23, read-only): MAIN_STOCK 046/00001 SR 2 TAG_NO `N` VCH_SRNO 103120201011 IT_CODE ORG ITM_SIGN `+` ITM_PCS 1 ITM_GWT 2 ITM_NWT 2; MAIN_STOCK 046/00003 SR 2 TAG_NO `N` VCH_SRNO 103120117282 ORG `+` 1 pc 2/2; BAR_DETL 046/00001 and 046/00003 TAG_NO `N`, the same two VCH_SRNO, ORG 1 pc 2/2, EMP_ISU `N`, DESIGN_NO empty. All other TAG_NO `N` MAIN_STOCK rows (stock adjust, opening, purchase, sales) have VCH_SRNO 0 and so sum to 0 in the help's `HAVING SUM(CASE WHEN A.ITM_SIGN='+' THEN A.VCH_SRNO ELSE -A.VCH_SRNO END) > 0` (TR_APR_ISU.cs:4949-4953; `ORDER BY A.TAG_NO` puts `N` first). The two `N` rows are the Sales Return books restocking an untagged sold piece (they write a serial number in VCH_SRNO and a BAR_DETL `N` row).
- Conclusion: the `N` row is not a literal, it is the ordinary tag query over MAIN_STOCK/BAR_DETL; web fix per V6-01.

### Desktop state

Found: tabs Purchase 1, Balance TrFr 137, Company 138, Address 139, Product 140, Group 141, **Purchase 142 (empty)**, Cash Received 143, Address 144 (others' lab-accident tabs, not touched). I closed Purchase 142 with its tab x (`V6-purchase142-after-x2.png`; no dialog, nothing saved; a first x click at the wrong spot did nothing). I opened Approval Isu 147 and Ledger Report 148 and closed both with their Exit / Back buttons (nothing saved). Left: Purchase 1, Balance TrFr 137, Company 138, Address 139, Product 140, Group 141, Cash Received 143, Address 144. Lock V6 held about 9 minutes and released. The desktop table FINE_DATA now holds the 20 staged rows of my print (the desktop does the same on every print and clears it at the next one).

### Notes (not verdict rows)
- Purchase 041/00013 and 041/00014 were saved with `Hallmark GST %` 3 on the plain Purchase page (More header fields): PR_DATA HM_TAX_AMT stayed 0 and HM_TAX_CODE null, so no hallmark GST leg (Ac_Ledr.cs:442, leg 17) was posted in either voucher. Only the charge leg (:440) was verified. If the desktop Purchase screen computes HM_TAX_AMT from a Hm Tax code (TR_PURC_HM), the plain page's `Hallmark GST %` box looks unwired; not filed (outside the rows given).
- Contra could not be zoomed from a ledger: the lab web Contra book CON is inward (BOOK_INOUT I), which posts no AC_DATA (contraLedger.ts, Ac_Ledr.cs:842-844). Run the PR's own browser case `contra.zoom.ledger-opens-contra` for an outward book.

## Lane V7

## VERIFY-V7: PR #452 (U13, U31, U100, B38), PR #458 (U02, U04, U08, U102, U104), PR #457 (G48) and desktop confirmations

Date 20 Dec 2026. Web `main` 853daa9e (served from `C:\Users\DELL\wt\lab-build`), 1366x768, Chromium, one browser at a time. Scripts: `lanes\V7\*.mjs` (`sweep.mjs` per-screen focus / overflow / bar / date report, `vfit.mjs` vertical fit, `empty.mjs` empty-save messages, `date.mjs` typed dates, `dev.mjs` + `heads.mjs` developer wording, `co2.mjs` company create, `tag2.mjs`/`tag3.mjs` Tag Opening save). Desktop: two short locked sessions (Sales Order, Wh Sales; lock released, desktop back on its previous Address 144 tab; other lanes' tabs untouched). Screenshots in `evidence\verify\` (`V-<ID>-web.png`, `V-<ID>-desk.png`, sweeps `V7-sweep-*-web.png`).

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| U13 | #452 | PARTIAL | The three texts are on main and equal the desktop strings character for character: Purchase delete `You Cant Delete This Voucher Becouse Voucher Is Linkd With <book> And Vch No = <bill>  Please Delete Then First ....` (`linkedSale.ts:80` vs TR_PURC.cs:13852-13856), Tag Cancel ` <tag>  This TagNo Has No Tag Id Please Re Enter This Tag and Try...` (`tagCancel.ts:833` vs TR_TAG_CAN.cs:5002), stone row `Record is Deleted....` (`TagCancelForm.tsx:1202` vs :2014). GUI: loaded URD purchase 043/00002 (linked to sale SL/00004, rows `PR_DATA.SL_BILL_NO='00004'`): the screen says `Old gold taken on sale SL/00004 - edit it from that sale` and its Delete button is **disabled**, so the refusal text cannot be seen by an operator (desktop lets you press Delete and shows the box). Tag Cancel no-tag-id and stone-row texts not driven through the GUI (need a tag typed without its id / a tag with stones; not built). | `V-U13-purchase-delete-web.png`, `V7-U13-purchase-loaded-web.png` |
| U31 | #452 | PASS | Read every Lite transaction and master screen (`dev.mjs`, `heads.mjs`, headings, legends, summaries, buttons, aria/title/placeholder): no form names (TR_/MSG_), no column counts, no "desktop fields", no "Full grid". Captions now: Sales "Posting accounts and flags", "Item row 1, more fields", Tag Opening "Tag row 1, more fields", "Stones / components - tag row 1", Purchase "More header fields", "All columns". Only remaining developer-ish text: the shell's help button label "Desktop keyboard shortcuts" (aria) and the Data Refresh descriptions ("rows the desktop would rebuild", administrator screen). | `V7-sweep-txn_sales-web.png`, `V7-sweep-txn_tag-opening-web.png` |
| U100 | #452 | PARTIAL | Empty-form Save on each screen vs desktop (desktop Sales Order and Wh Sales with date in year, party blank: `Please Insert Party and try`). Purchase Rtn: web `Please Insert Party and try` (matches TR_KR_ISU.cs:4992). **Sales Order: web says `Customer is required`** (client guard `lib/tourOrderForm.ts:371`, before the API text `salesOrder.ts:761`); desktop TR_SALE_ORD.cs:9040 `Please Insert Party and try`. **Wh Sales: Save is disabled until a party is typed** (`WholesaleVoucherForm.tsx:549 canSave`), so `rateCut.ts:1878` text cannot be reached; desktop button is live and shows the box. Sales Return: empty Save shows the browser's own bubble `Please select an item in the list.` on the required Orig Book select, not the desktop `Please Insert Item Value and try` (TR_SALE_RTN.cs:12398-12405). Order Cancel, Approval Isu/Rtn: Save disabled when empty. | `V-U100-salesorder-desk.png`, `V-U100-whsales-desk.png`, `V7-empty-txn_sales-order-web.png`, `V7-empty-txn_purchase-return-web.png`, `V7-empty-txn_sale-return-web.png` |
| B38 | #452 | PARTIAL | Next number shown as the box's value on open (read from the input value, compared with DB max+1): Purchase Rtn 00007 (PRT max 00006), Sales Return 00006 (SRT 00005), Wh Sales 00005 (WHS 00004), Approval Isu 00006 (TUR 00005), Approval Rtn 00004 (TRR 00003), Sales Order 00006 (SOR 00005), Tag Opening 00008 (TOP 00007), Order Cancel 00004; also Contra 00004, Fine JV 00005, Receipt/Payment. After save: Tag Opening saved tag V7TAG1 as voucher 00008 (`Saved - voucher #8 - 1 tag(s)`, box stays on the saved 00008, "Loaded #00008"), Cancel then shows 00009 (next). After-save not exercised on Purchase Rtn, Sales Return, Wh Sales, Approval, Order Cancel, Sales Order (each needs its own source document/party). **Purchase still empty**: Voucher No value `''`, grey placeholder `00001` (as the row says, waits for PR #446). | `V-B38-tagopening-saved-web.png`, `V-B38-tagopening-afternew-web.png`, `V7-sweep-txn_*-web.png` |
| U02 | #458 | PARTIAL | `web.mjs`-style overflow: `scrollWidth` = 1366 on all 41 Lite screens swept (no page-level horizontal overflow); no control past the right edge outside a scrolling grid; the action bar is inside the viewport on every screen (bottom 768). Wide item grids sit in their own horizontal scroller (Sales Order, Sales Return, Wh Sales, Tour, Tag Opening, Purchase, Sales, Order Cancel, Stock Adjust, Tag Cancel, Party Opening, Tag Print). Vertical fit (`vfit.mjs`, work area 724 px): fits with no scroll on Contra, Fine JV, Item Opening, Order Cancel, Receipt, Payment, Stock Adjust, Tag Cancel, Party Opening, Daily Rate; still scrolls (content height / 724): Purchase Rtn 1202, Sales Return 1766, Wh Sales 1678, Sales Order 1371, Tag Opening 960, Purchase 1795, Sales 2174, Tour / Tour Return 770 (the row itself lists these as open). | `V7-sweep-*-web.png` |
| U04 | #458 | PARTIAL | One shared bar (Print, Save, Cancel, Delete, Exit with underlined P/S/C/D/X) and nothing else saving: Contra, Fine JV, Item Opening, Order Cancel, Sales Order, Receipt, Payment, Purchase Rtn, Sales Return, Wh Sales, Stock Adjust, Tag Cancel, Tag Opening, Party Opening, Daily Rate, Year Create (Print, Cancel, Exit), masters. Print / Delete appear only where the screen has them (Purchase Rtn, Sales Order, Sales Return, Order Cancel: Save, Cancel, Exit; Delete lives in the header of Purchase Rtn). Left: Sales (`Save Invoice`, `Exit`; Load/New/Print file in the header) and Purchase (`Save Purchase`; Load/New/Exit/Delete in the header) have no Cancel/Delete/Print in the bar; Tour / Tour Return keep their own bar (arrows, Exel, Print, Save, New, Delete, Exit, no Cancel); Tag Print has no bar (buttons in the page). Tour and Tag Print are listed open in the row. | `V7-sweep-txn_tour-web.png`, `V7-sweep-txn_tag-print-web.png` |
| U08 | #458 | PASS | Contra, Fine JV, Order Cancel, Sales Order, Receipt, Payment, Purchase Rtn, Sales Return, Wh Sales, Stock Adjust, Tag Cancel, Tag Opening, Daily Rate: 0 `input[type=date]`, one typed `__/__/____` box; typing `15122026` and `15/12/2026` both give `15/12/2026`. Enter from the date moves on (Contra to Dr/Cr row 1, Fine JV to metal, Order Cancel to OrdNo row 1, Receipt/Payment to Party). Observation: Enter in Sales Order "Order date" and Tag Opening "Date" leaves focus in the same box. Still native (row says so): Bank Received / Bank Payment clearing-date box (1 `type=date`). | `V-U08-contra-web.png`, `V-U08-fine-jv-web.png`, `V-U08-order-cancel-web.png` |
| U102 | #458 | PASS | Count of Save-type buttons per screen = 1 on every screen swept: Contra, Fine JV, Order Cancel, Sales Order, Receipt, Payment, Purchase Rtn, Sales Return, Item Opening, Wh Sales all show `Save`; Sales `Save Invoice` and Purchase `Save Purchase` are single (row: kept captions). No `Save Receipt/Payment/Contra/Fine JV/Order Cancel/Return/Sales Order`, no `Load Opening Stock`. | `V7-sweep-txn_contra-web.png` |
| U104 | #458 | PASS (+ new finding V7-01) | First focus on open: Sales Order `Order number`, Wh Sales Voucher No, Party Opening Party Code, Daily Rate Vch Date, Sales Return Vch No, Purchase Rtn Voucher No, Order Cancel Vch No, Contra, Fine JV, Receipt, Payment, Tag Opening Voucher No, Tour/Tour Return Vch No, Purchase/Sales Voucher No. **Stock Adjust and Tag Cancel open with the focus on `BODY`** (still after 4 s); Company master also BODY. | `V7-sweep-txn_stock-adjust-web.png`, `V7-sweep-txn_tag-cancel-web.png` |
| G48 | #457 (+#461) | BLOCKED | The Company screen (New, code auto `02`, name `V7 TEST CO`, dates 01/04/2026-31/03/2027, "With Old Company Master: Default masters", Save) is refused on Lite: `You Cant Creat New Company For DataCare Next Lite Version` (POST /company-identity 400; `companyIdentity.ts:98`), the same box as the desktop (MS_COMPANY.cs:6056). Year Create / Company Reset are forbidden, so no fresh company can be made through a Lite screen. Nothing was created. Existing company 01 (made before the fix, "existing companies keep LBRINC") reads: `TAX_MAST` 25 `TDS 0.1%` group D (desktop: 25 `TDS 0.1%` group D, TAX_AC 00013), TCS 20 `TCS 0.1%` group N (desktop 20 `TCS 0.075%` group G), `BOOK_DETL` Labour book `LBR` slot 1 `LBRINC` (desktop labour books 088/388 slot 1 = account 00003 SALES GOLD A/C; the fix gives SALES only to new companies), 52 books (desktop Next23: 165). To prove G48: a throwaway tenant provisioned by the server (not reachable from this GUI), then read `BOOK_DETL` LBR slot 1 = SALES role account, `TAX_MAST` 25 group D and 20 group G, `CO_MAST.ALTER_YEAR='N'`. | `V7-G48-saved-web.png` |
| G205 | (WP-T3F) | BLOCKED | `CO_SET_NEW.ESTMATE_TAX` and `ESTMATE_BANK_LOCK` are `N` on both the desktop (Next23, companies 00 and 01) and the web (company 01). Setting `Y` means changing company settings (web Settings screen / desktop Company settings), not allowed in this lab; the web code reads them (TR_SALE.cs:14168, :18187) but nothing here can switch them. | none |

### Findings

#### V7-01 [U] Stock Adjust / Tag Cancel (and Company) open with no field focused
- Severity: low
- Scenario: web `/txn/stock-adjust`, `/txn/tag-cancel` (direct URL or sidebar), wait 4 s: `document.activeElement` is `BODY`. Contrast Sales Order, Wh Sales, Contra etc. (U104 fixed those).
- Desktop (expected): Tag Cancel / Stock Adjust (TR_TAG_CAN.cs:4649, :4735) put the cursor in Vch No (`tVchNo`).
- Web (actual): no focus; first Tab starts at the top bar. `components/TagCancelForm.tsx` focuses only on later actions (:425, :594, :695).
- Needed: focus Voucher No on open, as on the other transaction screens. Why: a trained operator types the voucher number straight away.
- How to verify: open both screens; the Voucher No box is focused and selected.
- Plan check: related to U104 (which names only Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate).

#### V7-02 [B/U] Sales Order, Wh Sales, Sales Return refuse an empty party/bill with other text or not at all (rest of U100)
- Severity: medium
- Scenario: web Sales Order: open, press Save with nothing entered. Wh Sales: open, Save is greyed until a party is typed. Sales Return: Save with defaults.
- Desktop (expected): Sales Order and Wh Sales: Save always live; after the lock-date and rights checks the first refusal is the box `Please Insert Party and try` with focus returned to Party (TR_SALE_ORD.cs:9040, TR_WH_SALE.cs:12854; screens `V-U100-salesorder-desk.png`, `V-U100-whsales-desk.png`). Sales Return: `Please Insert Item Value and try` first (TR_SALE_RTN.cs:12398-12405). Purchase Rtn matches already.
- Web (actual): Sales Order `Customer is required` from `apps/web/lib/tourOrderForm.ts:371` (client check runs before `salesOrder.ts:761`); Wh Sales Save disabled by `canSave` (`WholesaleVoucherForm.tsx:549`); Sales Return: browser validation bubble on Orig Book.
- Needed: Sales Order: replace the client message with the desktop text (or drop the client check so the API text shows). Wh Sales (and Order Cancel, Approval): leave Save enabled and show the desktop box. Sales Return: do not make Orig Book a required control; show `Please Insert Item Value and try`.
- How to verify: each screen empty, Save: the shell message equals the desktop text above.

#### V7-03 [U] Sale-linked purchase: refusal text unreachable (rest of U13)
- Severity: low
- Desktop: Delete on a linked purchase shows `You Cant Delete This Voucher Becouse Voucher Is Linkd With <book> And Vch No = <n>  Please Delete Then First ....` (TR_PURC.cs:13852-13856).
- Web: the banner `Old gold taken on sale SL/00004 - edit it from that sale` and Delete disabled (screen `V-U13-purchase-delete-web.png`); the API text exists but the operator never sees it.
- Needed: either enable Delete and show the desktop text, or record the disabled Delete as an adaptation.

### Desktop confirmations

**G114, GST (T book) credit note print SalesRtnA4Gst: only the returned lines.** The desktop stages both grids into RATE_CUT_ISU_REC (TR_SALE_RTN.cs:15194-15196) and prints SalesRtnA4Gst.RPT when `FormBookType == "T"`, else SalesRtnA4.RPT (:15198-15205). The two reports read different tables (from `extraction_output\rpt_xml`): SalesRtnA4 = SL_DATA, **RATE_CUT_ISU_REC**, CO_MAST, ITEM_MAST, BOOK_DATA, AC_MAST, LBR_ISU_IDTL (issue and received lines); SalesRtnA4Gst = SL_DATA, **SL_DETL_RTN**, CO_MAST, ITEM_MAST, BOOK_DATA, AC_MAST, SL_IDTL, ITEM_MAST_IDTL: it never touches SL_DETL (issue lines) or RATE_CUT_ISU_REC, so the T-book credit note lists only the lines taken back, the issue lines are not printed. Rows: Next23 has no T-book (346 `Credit Note`) return (0 rows in SL_DATA 346); the only exchange return is 046/00002 (non-T, one SL_DETL row). No desktop screenshot: it needs a new 346 voucher saved and printed; not done (source and report table links are conclusive; the web copy, G114 row, matches this).

**B44, Wh Sales Return ledger with CO_SET.TRAD_FINE N vs Y.** Next23 `CO_SET.TRAD_FINE` is `N` (companies 00 and 01); the desktop has no Wh Sales Return book (WH SALES books 034, 711-715 only; RETURN books are sales/purchase returns) and no Wh Sales Return rows, so no rows to read and no new voucher saved. Source `Ac_Ledr.Wh_Sales_Rtn_Ledr` (Ac_Ledr.cs:780-830, called from TR_WH_SALE_RTN.cs:7754): always written: 01 party credit (DR_AMT+SL_ITM_AMT+SL_TAX_AMT, IT_TYPE header, `+`, FINE_WT CR_FINE), 02 slot debit, 04/05 silver, 07/08, 09/10, 15-22, and **11 party fine leg** (AC party, FINE_WT SL_FINE, `+`) and 13 (silver). Only when `MsTradFine == "Y"`: 03, 06 (fine slot legs of 01/04), **12 and 14** (the slot-side `-` leg of 11/13). So on N the fine leg is one-sided: only 11/13 (party `+`), no 12/14; on Y it is two-sided 11+12 and 13+14, with 03/06 added. This company is N, so a Lite company gets 11/13 alone, as WP-W1 built.

**B144, Wh Sales approval import copies KR_TOUCH, KR_WEST_PRC, KR_FINE, BAG_WT, LBR_PRC: yes.** After the question `All Approval Tag In This Voucher Import?` (TR_WH_SALE.cs:16622, Yes) the loop over the APR_DETL rows (query :16576) writes grid columns: BAG_WT into col 11 (:16757), LBR_PRC col 33 (:16836), KR_TOUCH col 50 (:16868), KR_WEST_PRC col 51 (:16872), KR_FINE col 52 (:16876). Desktop data: Next23 APR_DETL rows in approval books 018 and 019 (vch 00001, tag ORG00002) hold KR_FINE 5, others 0; `RATE_CUT_ISU` has one row (a Wh Sales 034 line), none linked to an approval, so there is no saved imported line to read back. Screen: the Apr No box opened an empty `DataCare Help` list (no pending approvals for the typed key), `evidence\desktop\V7-wh-apr1.png`; the import itself was not driven on the desktop (nothing saved, form exited without saving).

**G205: BLOCKED** (see table): both settings are `N` on both apps and cannot be switched without changing company settings.

### Coverage notes
- Desktop here is on 02/12/2026 while the year is 2023-24: every desktop save first shows `You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...` (captured, `evidence\desktop\V7-so-save-empty.png`); to reach the party box the date was typed (click Vch No, Enter, `15/12/2023`).
- Web test data written: Tag Opening voucher 00008 (tag `V7TAG1`, item 999 GOLD, 5 g) on the web. Nothing else created; company `V7` was refused by the app, so none exists.
- Sweep screens: purchase, purchase-return, sale-return, wholesale-sale, tour, tour-return, order-cancel, sales-order, tag-opening (+TAG GEN), sales, contra, fine-jv, item-opening, receipt, payment (cash and bank), stock-adjust, tag-cancel, ac-opbl, daily-rate, tag-print, masters party/items/addresses/products/groups/auto-item/employees/taxes/companies/books/year-create.

## Lane V9

## VERIFY-V9 (Win(2) fix verification, lane V9; web main 853daa9e, company 01, year 2026-27, 1366x768)

Test data: party `V9 RAMESH` (100217, mobile 9800000091). Web: Purchase 041/00015 (ORG 10 g, 6,000, Hallmark Amt 100, Hallmark GST % 3), Purchase Rtn PRT/00007 (of 041/00015), Sales SL/00012, Sales Return SRT/00006 (of SL/00012), Sales Order SOR/00006, Order Cancel ORC/00004 (of SOR 00006), Wh Sales WHS/00005 and 00006, Tag Opening V9TAG1 (#9), V9TAG2 (#10), V9TAG3 (#11), Approval Isu TUR/00006 (V9TAG1), Tag Cancel TGC/00003 (V9TAG2). Drivers: `lanes\V9\`. Desktop: lock V9 held three times (Gold prints about 10 min; Purchase screen 3 min; Tag Cancel 5 min), all released; tabs I opened (Ledger Report 149, Purchase 150, Tag Cancel) closed with Exit, nothing saved on the desktop. Left on the desktop as found: Purchase 1, Balance TrFr 137, Company 138, Address 139, Product 140, Group 141, Cash Received 143, Address 144 (other lanes').

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| G48 / G116 Hallmark GST % (round 2) | #461 / WP-H2 | PASS for the Lite setup (desktop Purchase has no hallmark fields; web stays at HM_TAX_AMT 0); BLOCKED for the Y path; one low finding V9-01 | The desktop's Purchase menu opens `TR_PURC` when `PURC_WITH_HMTAX` is N, `TR_PURC_HM` only when Y (`MDI_FORM.cs:7866-7890`). Next23 `CO_SET_NEW.PURC_WITH_HMTAX` = `N` (and so is the web's: `CO_SET_NEW` company 01 = N, `PURC_WITH_HMTAX N`, `SALES_WITH_HMTAX N`). The desktop Lite Purchase screen (Gold Purchase, `TR_PURC`) has no Hallmark Amt / Hallmark GST % box at all and `TR_PURC.cs` has no `HM_AMT`/`HM_TAX_*` write (only `HM_ID*`); `PR_DATA.HM_AMT` and `HM_TAX_AMT` are 0 in all 12 desktop purchase rows. `HM_TAX_CODE/PRC/AMT` are written only by the Hm Tax screen `TR_PURC_HM.cs:7853-7856`, and leg 17 (`Ac_Ledr.cs:442`) reads `PR_DATA.HM_TAX_AMT`. So no desktop purchase with a hallmark charge and GST % can be saved on this laptop without changing the company setting (not allowed). Web: saved 041/00015 with Hallmark Amt 100 and Hallmark GST % 3: PR_DATA HM_AMT 100, HM_TAX_CODE null, HM_TAX_PRC 0, HM_TAX_AMT 0, TAX_AMT 1,800 (bill GST only); AC_DATA legs 01 Cr 100217 61,800, 03 Dr PURCHASE 60,000, 06 Dr GSTINPUT 1,800, 54 Dr HMEXP 100, 55 Cr 100217 100; no hallmark GST leg. Source: web `purchase.ts:627-628` (`hmTaxApplies = behavior.purchaseWithHallmarkTax`, else 0), the same gate as the desktop's `MsPurcWithHmTax`. The Y path (Dr tax account HM_TAX_AMT, `Ac_Ledr.cs:442`, TAX_MAST code) is covered by the PR's DB tests but could not be driven here. | `V-G48-purchase-screen-desk.png`, `V-G48-v9-saved-web.png`, `V9-pur1-filled-web.png` |
| B38 after save: Sales Order | #452 / WP-S4B | PASS | Opened at 00006 (SOR max 00005); typed V9 RAMESH, 1 line ORG 2 g, saved (`Sales order #6 saved - total 12,200`); box then shows 00007. | `V-B38-so-saved-web.png` |
| B38 after save: Order Cancel | WP-S4B | PASS | Opened at 00004; OrdNo from the pending list (order 00006, V9 RAMESH, adj 100); saved (`Posted - Order Cancel #4`); box shows 00005. | `V-B38-oc-saved-web.png`, `V-B38-oc-filled-web.png` |
| B38 after save: Purchase Rtn | WP-S4B | PASS | Opened at 00007; book 041, original 00015, import (confirm `All Item In This Voucher Import?` Yes); saved (`Return saved - Voucher #7 ... debited supplier 61,800`); box shows 00008. | `V-B38-prt-saved-web.png` |
| B38 after save: Sales Return | WP-S4B | PASS | Opened at 00006; V9 RAMESH, original book SL no 00012, import; saved (`Return saved - Voucher #6 ... credited 12,200 to customer`); box shows 00007. | `V-B38-sr-saved-web.png` |
| B38 after save: Approval Isu | WP-S4B | PASS after save; low finding V9-03 for New | Opened at 00006; party 100217, tag V9TAG1; saved (`Saved - Approval Issue #6`); box shows 00007 and stays so. | `V-B38-ai-saved-web.png`, `V-B38-ai-afternew-web.png` |
| B38 after save: Wh Sales | WP-S4B | PARTIAL (finding V9-02) | Saved WHS 00005 and 00006 (V9 RAMESH, issue ORG 2 g / 1 g at 6,000). Right after save, and 3 s later, the box still holds the saved number (00005, 00006), the button reads `Update` (screen is the saved voucher); Cancel (New) then shows 00007. The plan row says Wh Sales shows the next number "after New" (WP-S4B); the desktop shows it right after the save. | `V-B38-whs-saved-web.png`, `V-B38-whs-aftercancel-web.png` |
| U13 Tag Cancel texts | #452 / WP-M2 | PARTIAL (findings V9-04, V9-05) | (a) No-tag-id text: reloaded TGC/00003 (V9TAG2), replaced the tag by typing `ORG100009` without picking from the list, Save: the operator sees `Row 1: resolve tag ORG100009 before saving` (`TagCancelForm.tsx:611`), not the desktop text ` <tag>  This TagNo Has No Tag Id Please Re Enter This Tag and Try...` (`TR_TAG_CAN.cs:5002`, web API text `tagCancel.ts:833` unreachable from the screen). (b) Stone-row text: picked V9TAG3, Add stone row, removed it: green status line `Record is Deleted....` at the top of the page, no confirm; desktop asks first `This Row Record will Removed permantley ?` (Yes / No / Close) and then a modal `Record is Deleted....` (OK / Close) (`TR_TAG_CAN.cs:1989-2014`). | `V-U13-tagcancel-notagid-web.png`, `V-U13-tagcancel-stone-web.png`, `V-U13-tagcancel-stone-desk.png`, `V9-tagcancel-ctrld-desk.png` |
| G111 / G52 Gold | #445 | PARTIAL (low; same look differences as V6-02, finding V9-06) | Desktop (Reports > Ledr Report, Vch Summ ticked, 000203 C1 RAMESH, Gold): box `Hz Jama Udhar Gold Voucher Wise Summ Report` (Yes / No / Close, same text as the web); **No** = item layout (`Item Name`, Touch, West), `Total:29`, 17 Jma rows (13.000 / 13.000 / 306,527), 12 Udr rows (26.000 / 26.000 / 359,677), Closing Balance 17,500.00 Jama; **Yes** = Party Name layout, same 29 rows, the rate-cut rows carry the cut rate in `Oth / Cut` (6,000.00, 5,000.00, 1,500.00). Web (Ledger Report, Vch Summ, 100203, Gold): same box text; No = item layout, Yes = Party Name layout, both PDFs 200 (`gold-summ ... hz=N/Y`); rows include the money rows with no item (CASH ON HAND, SALES A/C ...), two halves, total line per half, `Closing Balance 5000.00 Jama`. The two companies hold different vouchers for C1 RAMESH (web has the other lanes' 2026 vouchers), so row counts and totals are not comparable; structure, columns, ordering and closing lines are. | `V9-G111-gold-question-desk.png`, `V9-G111-gold-hz-desk.png`, `V9-G111-gold-yes-desk.png`, `V9-G111-vchsumm-desk.png`, `V9-G111-Gold-no-web.png`, `V9-G111-Gold-yes-web.png`, `V9-G111-Gold-no.pdf`, `V9-G111-Gold-yes.pdf` |

### Findings

#### V9-01 [B] Purchase: Hallmark Amt / Hallmark GST % boxes and the HMEXP legs exist on the web when the company setting Purchase With Hm Tax is N; the Lite desktop has none
- Severity: low (a setting-N company can post a hallmark charge that the desktop cannot enter)
- Scenario: web Purchase, book 041, party V9 RAMESH (100217), line ORG 1 pc 10 g touch 100 rate 6,000, More header fields: Hallmark Amt 100, Hallmark GST % 3, Save (voucher 041/00015). Desktop: Tran 1 > Purchase > Gold Purchase (book help, Enter).
- Desktop (expected): the screen `Purchase 150` (`V-G48-purchase-screen-desk.png`) has Vch No, Vch Date, Ref No, Party Code, Item Wt, Sl Bil No, the item grid, the tag grid, the stone grid, HuWt/HuId2-4, Employee, Bank Name, CrDys, Vch Desc and the totals Net, Disc, Tax, Tcs, Rof, Total, Cheque, Card, Cash, Kasar, Os; no Hallmark Amt or Hallmark GST %. `MDI_FORM.cs:7866-7890` opens `TR_PURC_HM` (which has the Hm Tax rows, `TR_PURC_HM.cs:7853-7856`) only when `MsPurcWithHmTax = 'Y'`; here `CO_SET_NEW.PURC_WITH_HMTAX = N`, so a purchase saves HM_AMT 0, HM_TAX_AMT 0 and no HMEXP / hallmark-GST legs (`Ac_Ledr.cs:440, :442` select `HM_AMT <> 0` / `HM_TAX_AMT <> 0`).
- Web (actual): `txn/purchase/page.tsx:875-882` always shows Hallmark Amt and Hallmark GST %; with the setting N the API keeps `HM_AMT` 100 and posts Dr HMEXP 100 / Cr supplier 100 (legs 54/55) but forces the GST part to 0 (`purchase.ts:627-628`): HM_AMT 100, HM_TAX_AMT 0, TOT_AMT 61,900 (60,000 + GST 1,800 + 100). The Hallmark GST % typed is silently ignored.
- Evidence: `V-G48-purchase-screen-desk.png`, `V-G48-v9-saved-web.png`; web SQL: `PR_DATA` 00015 HM_AMT 100, HM_TAX_AMT 0; `AC_DATA` keys 01, 03, 06, 54, 55.
- Edition check: Lite menu `Purchase` runs TR_PURC when PURC_WITH_HMTAX is N (the lab company's value); Y is a company setting, not an edition.
- Needed: with `purchaseWithHallmarkTax` false, hide Hallmark Amt and Hallmark GST % on the Purchase screen (the Hallmark Purchase screen `purchase-hm` keeps them), or at least do not post the HMEXP legs; with Y keep the present legs.
- Fix hint: `txn/purchase/page.tsx` (read the company behaviour flag the API already uses) and `purchase.ts` hallmark block.
- How to verify: setting N: Purchase has no Hallmark boxes, a saved purchase has HM_AMT 0 and no leg 54/55; setting Y (tester with permission to change the setting): Hallmark Amt 100 + GST % 3 gives HM_TAX_AMT 3, Dr tax account 3 and Dr HMEXP 100 (desktop `TR_PURC_HM`).
- Plan check: related to G48 / G116 (legs for Y) but differs in the N gating; not covered.
- Not verified: the Y path against the desktop (needs the setting changed or a Y company; BLOCKED here).

#### V9-02 [U] Wh Sales: after Save the screen stays on the saved voucher; the next number appears only after Cancel (New)
- Severity: low
- Scenario: web Wh Sales (`txn/wholesale-sale`), book WHS, V9 RAMESH, issue ORG 1 pc 2 g net 2 touch 100 rate 6,000, Save; read Voucher No right away and 3 s later; press Cancel.
- Desktop (expected): after Save `CLEAR_DATA()` runs, Voucher No is the next number as a value (`TR_WH_SALE.cs:13467-13482` calls CLEAR_DATA then the print; `:12151-12176` sets `tVchNo.Text = max + 1` and focuses it).
- Web (actual): Voucher No keeps `00005` (and `00006` on the second save), the primary button changes to `Update` (screen holds the saved voucher), Cancel then shows `00007`. The plan row B38 says Wh Sales shows it "after New".
- Evidence: `V-B38-whs-saved-web.png`, `V-B38-whs-aftercancel-web.png`.
- Needed: after a successful save clear the screen like the desktop and show the next number (WHS 00006), focus Voucher No; keep the saved voucher reachable by Load.
- Fix hint: the wholesale-sale page's post-save handler (same pattern as Sales, Purchase Rtn, Sales Return, which already reset).
- How to verify: save a Wh Sales voucher; the box shows the next number with the button `Save`, no Cancel needed.
- Plan check: B38 row (WP-S4B) describes this as the intended behaviour; differs from the desktop.

#### V9-03 [U] Approval Isu: New leaves Voucher No empty
- Severity: low
- Scenario: web Approval Isu (`txn/tour`), book TUR; press New (also after loading a saved voucher and pressing New).
- Desktop (expected): a cleared screen shows the next number in Vch No (CLEAR_DATA pattern as above).
- Web (actual): Vch No is empty after New (open and after-save show the number correctly: 00007 after the save).
- Evidence: `V-B38-ai-afternew-web.png`.
- Needed: New shows the book's next number.
- How to verify: open Approval Isu, load 00006, New: box shows 00007.
- Plan check: B38 (WP-S4B says Approval Isu / Rtn show the number "on open and after each save"); the New path is not covered.

#### V9-04 [U] Tag Cancel: a tag typed but not picked is refused with a different text than the desktop's
- Severity: low
- Scenario: web Tag Cancel, Previous voucher (TGC/00003, tag V9TAG2); replace TagNo line 1 by typing `ORG100009` (no list pick), Save.
- Desktop (expected): the edit save refuses a row whose cell 40 (tag id) is 0 with the MsgBox ` ORG100009  This TagNo Has No Tag Id Please Re Enter This Tag and Try...` and puts the cursor on that row (`TR_TAG_CAN.cs:4995-5002`).
- Web (actual): the page stops first with `Row 1: resolve tag ORG100009 before saving` (`components/TagCancelForm.tsx:611`); the API text of `stock/tagCancel.ts:833` is the desktop string but cannot be reached from the screen.
- Evidence: `V-U13-tagcancel-notagid-web.png`. The desktop box itself was not provoked on the desktop (its Enter lookup normally fills the tag id); text taken from the source.
- Needed: show the desktop text (` <tag>  This TagNo Has No Tag Id Please Re Enter This Tag and Try...`) for this refusal, or document the client text as an adaptation.
- Plan check: U13 (Tag Cancel part) says the texts are on main; this is the same unreachable-API-text gap as V7-03.

#### V9-05 [U] Tag Cancel: removing a stone row has no confirmation and shows a status line, not the desktop's two boxes
- Severity: low
- Scenario: web Tag Cancel, pick V9TAG3, Add stone row, press the row's remove button. Desktop: Other > Tag Cancel, F1 tag ORG00001, click the stone grid row 1, Ctrl+D.
- Desktop (expected): first the confirm `This Row Record will Removed permantley ?` (Yes / No / Close); on Yes the modal `Record is Deleted....` (OK / Close) (`TR_TAG_CAN.cs:1989-2018`). Screens `V9-tagcancel-ctrld-desk.png` (confirm) and `V-U13-tagcancel-stone-desk.png` (modal).
- Web (actual): the row is removed at once (no browser confirm raised: dialog log empty), the text `Record is Deleted....` appears as a green status line at the top (`TagCancelForm.tsx:1202`).
- Evidence: `V-U13-tagcancel-stone-web.png`, `V-U13-tagcancel-stone-desk.png`.
- Needed: ask `This Row Record will Removed permantley ?` before removing a stone row (No keeps it), then show `Record is Deleted....` as a message the operator acknowledges (or keep the status line as a recorded adaptation).
- Plan check: U13 covers only the text.

#### V9-06 [U] Ledger Report Gold voucher-wise print: same look differences as V6-02, plus Oth / Cut blank and an extra footer line
- Severity: low
- Scenario: desktop and web Ledger Report, Vch Summ ticked, account C1 RAMESH (desktop 000203, web 100203), Gold, answer No and Yes.
- Desktop (expected): `Ledr With Gold Fine Report As On <date>`, party line `000203 C1 RAMESH`, flat rows in voucher order with no voucher-number heading, dates `dd/MM/yy`, `Opening Balance 0.000 0.00` with figures, one total line per half (`13.000 13.000 306527`), `Closing Balance`, `Net Fine Balance 0.000 Udhar`, `Closing Balance 17500.00 Jama`; company address under the name; **Yes** (Party Name layout) prints the cut rate in `Oth / Cut` (6,000.00 / 5,000.00 / 1,500.00) on the rate-cut rows. Source `RP_LEDR.cs:8625` (box), `Gold_Summ` :8437-8658.
- Web (actual): same box text, layouts and halves; bold voucher-number heading line above each voucher in the Jma half, dates `dd/MM/yyyy`, `Opening Balance` with no figures, total line carries an extra `0.000` (`13.000 13.000 0.000 407943.00`), an extra line `Fine Jma 0.000 Udr 0.000 Amount Jma 407943.00 Udr 586843.00` before the closing lines, and `Oth / Cut` is blank on the rate-cut rows in the Party Name layout (the cut rate is not printed).
- Evidence: `V9-G111-gold-hz-desk.png`, `V9-G111-gold-yes-desk.png`, `V9-G111-Gold-no.pdf`, `V9-G111-Gold-yes.pdf` (text read with pdftotext; the PDF was not rendered to an image here).
- Needed: as V6-02 for the Gold templates (`JmUdFineHz`, `JmUdFineHzSummVch`): no voucher heading lines, `dd/MM/yy`, opening figures, and print the rate in Oth / Cut; drop the extra footer line unless the template has it.
- How to verify: print both answers for the same account on both apps; layout lines match.
- Plan check: related to V6-02 / G111 (done for the questions and rows), differs in the Gold-only items (Oth / Cut, extra footer).

### Notes
- Desktop answers used for G111/G52 Gold: `No` first (Hz item layout) and `Yes` (Party Name layout), exactly as V6 did for Silver.
- Web Gold uses the web's own C1 RAMESH vouchers; desktop closing 17,500.00 Jama and web 5,000.00 Jama differ only because the books hold different vouchers (checked: the web screen shows Closing Amt 5,000.00 Cr, equal to its PDF).
- Tag Opening vouchers made on the web by this lane: #9 (V9TAG1), #10 (V9TAG2), #11 (V9TAG3). V9TAG1 is out on Approval Isu TUR/00006, V9TAG2 cancelled by TGC/00003, V9TAG3 still in stock.

## Real data R1 (aggregates only)

## REALDATA-R1: real-year replay findings (lane R1, 20 Dec 2026)

Aggregates only. Desktop copies: R24 (2024-2025, company 01, location 00) and R25 (2025-2026). Lab build 853daa9e
(`C:\Users\DELL\wt\lab-build\web`, untouched). Replay output stays in `C:\Users\DELL\datacare-lab\realdata\out\`.

### Step 1: setup and pipeline proof

- Isolated PostgreSQL 16 (native binaries) on 127.0.0.1:55497, cluster `realdata\pg`; db `datacare`; migrations applied
  with `prisma migrate deploy`; `rls.sql` and `setup_roles.sql` applied (non-owner `app_user`, no superuser, no bypassrls,
  forced RLS on every `tenant_id` table: verified true). Helper scripts: `realdata\scripts\` (setup-pg.cjs, run-replay.sh,
  q.cjs, agg.cjs, groups.cjs, rows.cjs, slotdiff.cjs).
- Desktop side: SQL Server TCP 127.0.0.1:51707, login `replay_ro`, password by file. R24: company `01`, location `00`,
  `CO_YEAR` = `2024-2025`. R25: companies `01` and `02`, year `2025-2026` (only 11 AC_DATA rows for company 01).
- Command (all families): `ORACLE_MSSQL_HOST=127.0.0.1 ORACLE_MSSQL_PORT=51707 ORACLE_MSSQL_DATABASE=R24
  ORACLE_MSSQL_USER=replay_ro ORACLE_MSSQL_PASSWORD_FILE=<file> ORACLE_YEAR=2024-2025 ORACLE_COMPANY=01
  ORACLE_LOCATION=00 ORACLE_OUT_DIR=...\realdata\out\r24-full node apps/api/integration/replay-desktop.mjs [--limit 5]`.
- `--limit 5`: 40 vouchers replayed (8 families x 5), 10,906 fields compared, 111 differences. Pipeline works.
- Full R24 (lab build as is): 685 vouchers, 655 replayed, 209,471 fields compared, 3,215 differences, 103 desktop rows
  without a web counterpart, 137 extra web rows, 0 tables missing. Context load 36,937 rows into 64 tables, 0 refused.
  Wall time under 1 minute per full run.

| Family | Vouchers | Replayed | Matched | Differed | Could not replay |
|---|--:|--:|--:|--:|--:|
| SALES | 189 | 188 | 0 | 188 | 1 |
| PURCHASE | 74 | 51 | 1 | 50 | 23 |
| CASH/BANK | 289 | 289 | 241 | 48 | 0 |
| CONTRA | 37 | 37 | 36 | 1 | 0 |
| WH SALES | 15 | 15 | 3 | 12 | 0 |
| SALES ORDER | 42 | 42 | 4 | 38 | 0 |
| FINE JV | 14 | 14 | 14 | 0 | 0 |
| RATE CUT | 25 | 19 | 0 | 19 | 6 |

"Differed" counts the oracle's own `build-difference` groups (desktop data vs source, listed in REPORT.md "expected, not
defects") together with real ones; the group tables below mark them.

### Second run: lab build + harness fixes (not committed anywhere)

PR #465 (replay sends linked URD purchases) is MERGED on origin/main (651502b5, 20 Dec 12:22 UTC) but is NOT in the lab
build 853daa9e. To see its effect without rebuilding, a copy of `integration/` from origin/main was placed in
`realdata\scripts\patched\apps\api\integration` (dist and node_modules are junctions to the lab build, so the API code
tested is still 853daa9e), plus ONE local harness patch of mine: the sales builder (`replay/lib.mjs`, line of
`taxPct: nz(l.TAX_PRC)`) also sends `totAmt: TOT_AMT, netAmt: NET_AMT` on a line with its own Tax%. Output `out\r24-patched`.
Result: 669 vouchers (16 linked URD purchases now travel with their sale), 640 replayed, 199,952 fields, 2,399 differences.
SALES 189 / 173 replayed / 16 could not replay; PURCHASE 58 / 51 / 7; others unchanged.

### B29: ledger / day-book row shape (Sales, Wholesale, Sales Order, Contra)

Command: the full R24 replay above (lab build) and the patched run; tables `AC_DATA`, `ROJ_MEL_DATA`, `CONTRA_DATA`.
Per family, desktop rows vs what the web wrote for the same vouchers (lab build as is; "matching" = no field difference
and no unpaired row; the oracle's pairing key for AC_DATA includes the amounts, and Sales AC_DATA `LEDR_KEY` is a listed
build-difference (renumbered, same role), so Sales AC_DATA is 0% "matching" on that column alone):

| Family | Table | Vouchers | Desktop rows | Web rows | Vouchers matching all fields | Vouchers with desktop rows unpaired | Vouchers with extra web rows |
|---|---|--:|--:|--:|--:|--:|--:|
| CASH/BANK | AC_DATA | 289 | 750 | 750 | 289 (100.0%) | 0 | 0 |
| CASH/BANK | ROJ_MEL_DATA | 289 | 518 | 518 | 289 (100.0%) | 0 | 0 |
| CONTRA | AC_DATA | 37 | 74 | 74 | 37 (100.0%) | 0 | 0 |
| CONTRA | CONTRA_DATA | 37 | 74 | 74 | 36 (97.3%) | 0 | 0 |
| CONTRA | ROJ_MEL_DATA | 37 | 74 | 74 | 37 (100.0%) | 0 | 0 |
| FINE JV | AC_DATA | 14 | 28 | 28 | 14 (100.0%) | 0 | 0 |
| FINE JV | CONTRA_DATA | 14 | 28 | 28 | 14 (100.0%) | 0 | 0 |
| FINE JV | ROJ_MEL_DATA | 14 | 28 | 28 | 14 (100.0%) | 0 | 0 |
| PURCHASE | AC_DATA | 51 | 143 | 143 | 47 (92.2%) | 0 | 0 |
| PURCHASE | ROJ_MEL_DATA | 51 | 115 | 115 | 51 (100.0%) | 0 | 0 |
| RATE CUT | AC_DATA | 19 | 70 | 70 | 18 (94.7%) | 1 | 1 |
| RATE CUT | ROJ_MEL_DATA | 19 | 50 | 50 | 0 (0.0%) | 0 | 0 |
| SALES ORDER | AC_DATA | 39 | 81 | 81 | 39 (100.0%) | 0 | 0 |
| SALES ORDER | ROJ_MEL_DATA | 42 | 55 | 59 | 38 (90.5%) | 0 | 4 |
| SALES | AC_DATA | 188 | 1013 | 1013 | 0 (0.0%) | 28 | 28 |
| SALES | ROJ_MEL_DATA | 188 | 552 | 581 | 144 (76.6%) | 0 | 29 |
| WH SALES | AC_DATA | 15 | 38 | 38 | 9 (60.0%) | 1 | 1 |
| WH SALES | ROJ_MEL_DATA | 15 | 32 | 33 | 8 (53.3%) | 0 | 1 |

Same, patched run (linked URD + line Tot Amt sent):

| Family | Table | Vouchers | Desktop rows | Web rows | Vouchers matching all fields | Vouchers with desktop rows unpaired | Vouchers with extra web rows |
|---|---|--:|--:|--:|--:|--:|--:|
| CASH/BANK | AC_DATA | 289 | 750 | 750 | 289 (100.0%) | 0 | 0 |
| CASH/BANK | ROJ_MEL_DATA | 289 | 518 | 518 | 289 (100.0%) | 0 | 0 |
| CONTRA | AC_DATA | 37 | 74 | 74 | 37 (100.0%) | 0 | 0 |
| CONTRA | CONTRA_DATA | 37 | 74 | 74 | 36 (97.3%) | 0 | 0 |
| CONTRA | ROJ_MEL_DATA | 37 | 74 | 74 | 37 (100.0%) | 0 | 0 |
| FINE JV | AC_DATA | 14 | 28 | 28 | 14 (100.0%) | 0 | 0 |
| FINE JV | CONTRA_DATA | 14 | 28 | 28 | 14 (100.0%) | 0 | 0 |
| FINE JV | ROJ_MEL_DATA | 14 | 28 | 28 | 14 (100.0%) | 0 | 0 |
| PURCHASE | AC_DATA | 51 | 143 | 143 | 47 (92.2%) | 0 | 0 |
| PURCHASE | ROJ_MEL_DATA | 51 | 115 | 115 | 51 (100.0%) | 0 | 0 |
| RATE CUT | AC_DATA | 19 | 70 | 70 | 18 (94.7%) | 1 | 1 |
| RATE CUT | ROJ_MEL_DATA | 19 | 50 | 50 | 0 (0.0%) | 0 | 0 |
| SALES ORDER | AC_DATA | 39 | 81 | 81 | 39 (100.0%) | 0 | 0 |
| SALES ORDER | ROJ_MEL_DATA | 42 | 55 | 59 | 38 (90.5%) | 0 | 4 |
| SALES | AC_DATA | 173 | 926 | 926 | 0 (0.0%) | 0 | 0 |
| SALES | ROJ_MEL_DATA | 173 | 491 | 492 | 172 (99.4%) | 0 | 1 |
| WH SALES | AC_DATA | 15 | 38 | 38 | 9 (60.0%) | 1 | 1 |
| WH SALES | ROJ_MEL_DATA | 15 | 32 | 33 | 8 (53.3%) | 0 | 1 |

#### B29 verdict: DIFFERS, but the plan row's premise is stale; the real causes are now identified

Numbers in the plan row (Sales 3 vouchers / 10 extra day-book rows; Wholesale 2 / 1; Sales Order 4; Contra 1) were from the
30 Nov run; on the lab build 853daa9e the real year gives:

1. **Sales (28 vouchers with 3 unpaired AC_DATA rows each = 84 desktop rows missing + 84 web rows extra; 29 vouchers with
   one extra web ROJ_MEL_DATA row, 21 of slot 03 CR and 8 of slot 02 DR).** Cause found, not a ledger-builder defect:
   the 28 vouchers are exactly the vouchers with a line whose own Tax% (`SL_DETL.TAX_PRC` > 0): 37 such lines in the Sales
   books of R24 (books 026: 4, 027: 32, 030: 1), 36 of them differ. On those lines the desktop stored `NET_AMT` = metal +
   labour (tax-exclusive) and `TOT_AMT` = net + tax (tax-inclusive, grid cells 35/37, `TR_SALE.cs:15436-15438`, CommPassTotal
   `:11548/:11570/:11614`). The replay builder sends only `taxPct` (`replay/lib.mjs:535` / `:633` in main), no `totAmt`/`netAmt`,
   so the web (`sales.ts:1244`, U209 path: `saleLineTaxNet` reversal) treats the metal+labour figure as tax-inclusive and
   backs the tax out (line net falls to net divided by (1 + Tax%), header `TAX_AMT`/`NET_AMT`/`TOT_AMT`/CGST/SGST, `BILL_OS_DATA.BILL_AMT`,
   `TAX_DATA`, party and tax `AC_DATA` amounts, `ROJ_MEL_DATA` bill rows all shift). With the harness sending `totAmt`/`netAmt`
   on a Tax% line (patched run) ALL of these vanish: Sales AC_DATA unpaired 28 -> 0, ROJ_MEL extra 29 -> 1, SL_DATA TAX/NET/TOT/
   CGST/SGST/BILL_OS 28 -> 0 (BILL_OS 44 -> 1), BILL_OS_DATA.BILL_AMT 28 -> 0, TAX_DATA 28 -> 0. So this is a REPLAY
   HARNESS gap (new row proposal below), the web writers agree with the desktop once the typed Tot Amt is supplied.
   The 8 slot-02 DR extra day-book rows and `OLD_GL`/`OLD_GL_AMT`/`BILL_OS_DATA.REC_AMT`/`ROJ_MEL_DATA.DR_AMT` differences on 15 sales
   are the linked URD purchase (B26 part 1, see below), they also vanish once #465 sends it.
   Remaining after both: 1 Sales voucher with `SL_DATA.BILL_OS` differing and 1 extra ROJ_MEL_DATA row (not analysed further).
2. **Wholesale (WH SALES, 15 vouchers):** AC_DATA 38 desktop = 38 web rows; 9/15 vouchers match all fields; 1 voucher has 2
   desktop AC_DATA rows unpaired and 2 extra web rows, plus 1 extra web ROJ_MEL_DATA row (slot 03 DR); the same voucher carries
   `ITM_AMT`/`NET_AMT`/`TOT_AMT`/`BILL_OS` +20 on the web. Desktop `ITM_AMT` = 2dp `ITM_FINE` x `ITM_RATE` (the rate has 2
   decimals); the web's amount equals the unrounded fine x the rate rounded to a whole number (measured on the one voucher; hypothesis,
   not source-proven). The other wholesale differences (`ITM_FINE` 2dp vs 3dp, `TBL_CODE`, `ITM_LOT`, `ITM_SIZE`,
   one `IT_TYPE`/`SIGN` on the purchase bill-outstanding day-book row 13) are the oracle's own listed build-differences.
   Wholesale is NOT a ledger-shape problem, it is one rate/amount rounding case.
3. **Sales Order (42 vouchers):** ROJ_MEL_DATA 55 desktop vs 59 web rows: 4 vouchers with an extra web day-book row of slot 05 DR
   = the scheme-adjustment row `MADJ` that the desktop source writes whenever `SCHM_AMT <> 0` (`Ac_Rojmel.cs:19`) but the real
   data does not have: listed by the oracle as a known build-difference (source vs data), so not a web defect. AC_DATA 81 = 81,
   39/39 match. A separate real difference: `SL_ORD_DETL.ORD_REC_AMT` desktop 0 vs web = the advance, in 29 vouchers (see G59).
4. **Contra (37 vouchers, 74 CONTRA_DATA rows):** 36 match; 1 voucher differs in `CRDR_TYPE`: R24 holds 102 Contra rows
   in the year with `CRDR_TYPE` DR 50, CR 51 and ONE row with the text `1` (voucher 017/00011 line 2, a DR-side money row:
   `DR_AMT` non-zero). The desktop saves the grid cell text as typed (`TR_CONTRA.cs:2779`, `:2831`: `dataRow2["CRDR_TYPE"] =
   mSG[i,1]`), the web normalises anything that is not `CR` to `DR` (`finance/contra.ts:461,474`, `contraRefresh.ts:103`; the
   replay's side normalisation does the same). Money legs, AC_DATA and ROJ_MEL_DATA match 37/37; only the stored text differs.
   Hypothesis in the plan row CONFIRMED. R25 CONTRA_DATA: no such row.

Match % per family (vouchers with every compared table identical, lab build): CASH/BANK 241/289 (the 48 differ only in
`TEMP_BOOK_DATA.BOOK_NAME` "OLD " prefix of the reopened retired book), CONTRA 36/37, FINE JV 14/14, WH SALES 3/15, SALES
ORDER 4/42, SALES 0/188 (known `build-difference` columns on every voucher), RATE CUT 0/19. Ledger tables alone (AC_DATA +
ROJ_MEL_DATA together): see the table above.

New plan row proposals from B29:
- **B2xx replay harness:** `replay/lib.mjs` sales builder must send `totAmt`/`netAmt` (`SL_DETL.TOT_AMT`/`NET_AMT`) for a line
  with `TAX_PRC` > 0 (U209 in `sales.ts`), otherwise 28 of 189 real sales replay with shifted tax. (My local patch on one line.)
- **B2xx wholesale amount:** one real voucher (WH SALES 034/00001) where web `ITM_AMT` = +20: check rate rounding in the Wh Sales builder (`wholesale*.ts`) against `TR_WH_SALE.cs:10692`.
- **G2xx Contra CRDR_TYPE (low):** web normalises a stored `1`; only matters if Data Refresh / reports compare the text. Money identical.

### G59: `--book "RATE CUT,SALES ORDER,SALES"` over the real R24 year

Command: `run-replay.sh R24 2024-2025 out\r24-g59 --book "RATE CUT,SALES ORDER,SALES"` (lab build, 33 s).
256 vouchers, 249 replayed, 126,257 fields, 3,005 differences.

| Family | Vouchers | Replayed | Matched | Differed | Build error / refused |
|---|--:|--:|--:|--:|--:|
| SALES | 189 | 188 | 0 | 188 | 1 |
| SALES ORDER | 42 | 42 | 4 | 38 | 0 |
| RATE CUT | 25 | 19 | 0 | 19 | 6 |

No BUILD_FAILED; 7 REFUSED by the web: SALES 1 (409 `order-advance-confirm`: the sale takes an advance of an order that
belongs to another customer; the desktop allows it, the web asks a confirmation the replay does not send), RATE CUT 5 (400
`WholesaleSaleValidationError`: fine kasar / item-detail rows are Wh Sales fields: the Rate Cut posted to `/rate-cut` carries
rows the page refuses) and RATE CUT 1 (400 `RateCutValidationError`: no issued/received line and no money/fine settlement).
The 2 "sales refused for a missing order" of the plan row no longer occur: `orderDependencies` works (order books replay first).

Grouped differences (family / table / column / vouchers; "build" = the oracle's own listed build-difference):

| Family | Table | Column | Kind | Vouchers | Build-diff |
|---|---|---|---|--:|---|
| SALES | MAIN_STOCK | SR_NO | build-difference | 188 | yes |
| SALES | MAIN_STOCK | ITM_LOT | value | 188 |  |
| SALES | SL_DETL | RATE_WITH | value | 185 |  |
| SALES | AC_DATA | LEDR_KEY | build-difference | 182 | yes |
| SALES | SL_DATA | LBR_AMT | build-difference | 181 | yes |
| SALES | SL_DETL | TAG_GWT | value | 125 |  |
| SALES | SL_DETL | TAG_NWT | value | 125 |  |
| SALES | TEMP_BOOK_DATA | BOOK_NAME | value | 79 |  |
| SALES | SL_DATA | OTH_AMT | value | 61 |  |
| SALES | SL_DATA | BILL_OS | value | 44 |  |
| SALES ORDER | SL_ORD_DETL | TAG_NO | value | 33 | yes |
| SALES | ROJ_MEL_DATA | * | row-count | 29 |  |
| SALES ORDER | SL_ORD_DETL | ORD_REC_AMT | value | 29 |  |
| SALES | AC_DATA | * | rows-unpaired | 28 |  |
| SALES | BILL_OS_DATA | BILL_AMT | value | 28 |  |
| SALES | MAIN_STOCK | NET_AMT | value | 28 |  |
| SALES | ROJ_MEL_DATA | CR_AMT | value | 28 |  |
| SALES | ROJ_MEL_DATA | NET_AMT | value | 28 |  |
| SALES | SL_DATA | NET_AMT | value | 28 |  |
| SALES | SL_DATA | TAX_AMT | value | 28 |  |
| SALES | SL_DATA | TOT_AMT | value | 28 |  |
| SALES | SL_DATA | CGST_TAX | value | 28 |  |
| SALES | SL_DATA | SGST_TAX | value | 28 |  |
| SALES | SL_DETL | TOT_AMT | value | 28 |  |
| SALES | SL_DETL | NET_AMT | value | 28 |  |
| SALES | SL_DETL | IT_TAX_AMT | value | 28 |  |
| SALES | TAX_DATA | NET_AMT | value | 28 |  |
| SALES | TAX_DATA | TAX_AMT | value | 28 |  |
| SALES | TAX_DATA | TOT_AMT | value | 28 |  |
| RATE CUT | ROJ_MEL_DATA | AC_NAME | value | 19 |  |
| SALES | SL_DETL | TBL_CODE | value | 19 |  |
| SALES | BILL_OS_DATA | REC_AMT | value | 15 |  |
| SALES | ROJ_MEL_DATA | DR_AMT | value | 15 |  |
| SALES | SL_DATA | OLD_GL_AMT | value | 15 |  |
| SALES | SL_DATA | OLD_GL | value | 15 |  |
| SALES | MAIN_STOCK | KR_NWT | value | 9 |  |
| SALES | SL_DETL | KR_NET_WT | value | 9 |  |
| SALES ORDER | ROJ_MEL_DATA | * | row-count (known rows) | 4 | yes |
| SALES ORDER | MAIN_STOCK | ITM_LOT | value | 3 | yes |
| SALES | MAIN_STOCK | VCH_SRNO | value | 3 |  |
| SALES | SL_DETL | VCH_SRNO | value | 3 |  |
| RATE CUT | AC_DATA | * | rows-unpaired | 1 |  |
| SALES | MAIN_STOCK | KR_FINE | value | 1 |  |
| RATE CUT | RATE_CUT_DATA | CR_AMT | value | 1 |  |
| RATE CUT | RATE_CUT_DATA | PR_NET_AMT | value | 1 |  |
| RATE CUT | RATE_CUT_DATA | PR_BILL_OS | value | 1 |  |
| RATE CUT | RATE_CUT_DATA | PR_TOT_AMT | value | 1 |  |
| RATE CUT | ROJ_MEL_DATA | CR_AMT | value | 1 |  |
| RATE CUT | ROJ_MEL_DATA | DR_AMT | value | 1 |  |
| SALES | SL_DETL | KR_FINE | value | 1 |  |
| SALES | SL_DETL | KR_NAME | value | 1 |  |
| SALES | SL_DETL | LBR_TYPE | value | 1 |  |
| SALES ORDER | SL_ORD_DETL | * | rows-unpaired | 1 |  |

Tallies: SALES v189/replayed 188/matched 0/differed 188/could-not 1; SALES ORDER v42/replayed 42/matched 4/differed 38/could-not 0; RATE CUT v25/replayed 19/matched 0/differed 19/could-not 6
Totals: {"cases":249,"casesMatched":4,"tablesCompared":1808,"tablesDesktopOnly":0,"tablesWebOnly":0,"rowsMissing":88,"rowsExtra":121,"fieldsCompared":126257,"fieldsExcluded":6100,"fieldDifferences":3005}

Reading of the codes (what is real, what is harness):
- SALES `SL_DATA/SL_DETL/TAX_DATA/BILL_OS_DATA/ROJ_MEL/AC_DATA` amount groups with 28 vouchers: harness gap (line Tax% Tot Amt not sent), see B29 and the patched run; gone there.
- SALES `OLD_GL`, `OLD_GL_AMT`, `BILL_OS_DATA.REC_AMT`, `ROJ_MEL.DR_AMT`, `SL_DATA.OTH_AMT` (15): linked URD purchase (B26), gone only where the purchase can be posted (see B26).
- SALES ORDER `SL_ORD_DETL.ORD_REC_AMT` (29 vouchers, desktop side 0, web side = advance): STALE HARNESS NORMALISATION.
  `replay/lib.mjs:1056` (`LATER_UPDATES`) forces the desktop value to 0 ("the order save writes 0, TR_SALE_ORD.cs:9306; the
  roll-up rewrites it, BtmSchm.cs:3210-3212"), but the web has since implemented the post-save spread (B220, `TR_SALE_ORD.cs:9568-9593`,
  `salesOrderLineDefaults.ts:100-123`) and the REAL desktop rows hold the spread value (R24 `SL_ORD_DETL`: 31 of 38 lines have
  `ORD_REC_AMT` <> 0; header `SL_ORD_DATA.ADV_AMT` <> 0 on 41 of 42 orders; sampled order: line value = the header advance).
  So the web matches the desktop; the 29 differences are produced by the entry in `LATER_UPDATES`. Proposed row: remove that entry (or compare the spread).
- RATE CUT `ROJ_MEL_DATA.AC_NAME` (19): day-book account name text differs on every replayed rate cut (desktop longer text than web, see report: 25 vs 18 chars) - real, all 19.
- RATE CUT 1 voucher: `RATE_CUT_DATA` PR_* / CR_AMT and ROJ_MEL amounts -7, plus 1 AC_DATA pair unpaired (rate rounding, like the wholesale +20).
- SALES `MAIN_STOCK.ITM_LOT` / `SL_DETL.RATE_WITH` / `TAG_GWT` / `TAG_NWT` / `TBL_CODE` / `KR_NWT`/`KR_NET_WT` (9) / `VCH_SRNO` (3) / `TEMP_BOOK_DATA.BOOK_NAME`: value differences listed as "value", not marked build: default-value gaps (web writes '' / 'N' / the line weight where the desktop leaves NULL / '' / 0), 79 BOOK_NAME rows are the oracle's "Old" book rename. Not analysed per source line here.

Verdict G59: RUN DONE; DIFFERS. Sales 0/188 and Rate Cut 0/19 exact matches (every voucher carries at least the default-value columns above); Sales Order 4/42.
After removing the harness gaps (patched run, SALES) the only SALES value groups left are the default-value columns and 16 vouchers that cannot be replayed (B26).

### B26 part 1 (replay oracle linked URD purchases): PR #465 merged, lab build is older; BLOCKED by real book config

- #465 (651502b5) is merged on origin/main but is NOT in the lab build 853daa9e; the patched run uses #465's `integration/` files over the lab build's API (`out\r24-patched`).
- Effect: 16 linked book-043 purchases now go with their sale (15 sales, one of them with 2 purchases). All 16 sales (15 `BookPolicyValidationError` 400
  "book 043 account row 1 is missing", 1 more is the order-advance 409 above) and the 7 other 043 purchases are REFUSED by the web:
  R24 book 043 ("Gold URD Purchase Old") has `CUR_USE` = N, `MAIN_BOOK` = '' (blank) and its `BOOK_DETL` holds ONE row `SR_NO` 0 with a blank `AC_CODE`
  (no account row 1..). The desktop wrote those purchases while the book was configured; the year-end copy lost the configuration.
  So the matched/differs verdict for the 15 linked sales cannot be reached on this copy without synthesising 043's account rows (not done: that would be invented data).
- What is proven: with the harness fixes the 173 other sales have no OLD_GL/OLD_GL_AMT/BILL_OS/tax difference (OLD_GL group 15 -> 0, SL_DATA.OLD_GL_AMT 15 -> 0).
- Verdict B26 part 1: BLOCKED (book 043 has no account rows on the copy). Possible plan row: replay should derive 043's book rows from the voucher's own AC_DATA, or `urdLinks()` should post through a book that has account rows.

### B42 / G45: waiting on #465 / Purc_Rtn_Ledr port
#465 is merged, but the Purc_Rtn_Ledr port (B42) is not on origin/main (plan row B42 still open "Left (20 Dec)"), and the lab build is 853daa9e. Skipped: waiting on the Purc_Rtn_Ledr port. R24 has 0 purchase returns anyway per G45's own note (check not re-run).

### G47 + G109: Data Refresh Stock check over the real years (as-stored desktop rows)

Method: `replay-desktop.mjs --book CONTRA` loads every desktop row except the Contra vouchers into the replay tenant AS STORED
(R24: 36,937 rows into 64 tables; R25: 4,035 rows into 36 tables), then `realdata\scripts\stock-check.mjs` calls
`stockCheck()` (`modules/utilities/stockRefresh.ts:758`, the Data Refresh Stock check) for every area and reads all pages
(aggregates only). `oldfield-scan.mjs` calls `scanOldFieldTx` (`oldFieldScan.ts:644`). Both on the lab build 853daa9e.
Loader artifact removed first: the replay loader writes the desktop `date` columns into the web's varchar columns as
`YYYY-MM-DDT00:00:00.000Z` while the web writers store `YYYY-MM-DD`; before the clean-up (`scripts\fixdates.cjs`, a SQL update inside the
isolated replay tenant) EVERY voucher with a stock row showed `differs` on `STK_DATE` (106 changed cells in R24, all same calendar day). That
is a harness difference, not a web defect (proposal: loader converts `date` to `YYYY-MM-DD` for varchar targets, `replay/web.mjs`).

Result per area (vouchers: match / minor / differs / missing / orphan / unverified):

| Area | R24 2024-25 | R25 2025-26 |
|---|---|---|
| sales | 0 / 0 / **189** / 0 / 0 / 0 | no vouchers |
| sales-return | 0 / 1 / 0 / 0 / 0 / 0 | no vouchers |
| wholesale | 0 / 15 / 0 / 0 / 0 / 0 | **2 / 0 / 0** (all match) |
| sales-order | 34 / 3 / 0 / 0 / 0 / 0 | no vouchers |
| order-cancel | no vouchers | no vouchers |
| purchase | 1 / 50 / 0 / 0 / 0 / 0 | **1 / 0 / 0** (all match) |
| purchase-return | no vouchers | no vouchers |
| approval | no vouchers | no vouchers |
| tag-opening | 0 / 0 / **93** / 0 / 0 / 0 | **3 / 0 / 0** (all match) |
| tag-cancel | 0 / 1 / 0 / 0 / 0 / 0 | no vouchers |
| item-opening | 0 / 0 / **3** / 0 / 0 / 0 | no vouchers |

`minor` = the only differing cells are empty-value defaults (stored NULL or '' vs the builder's value). Column pattern of the R24 `minor` vouchers
(MAIN_STOCK rows 1,856 in the year): `ITM_LOT` stored NULL, builder '' (purchase 77 rows, wholesale 13, sales-order 3, sales-return 1, tag-cancel 2);
`ITM_DISC` stored NULL, builder '0' (purchase 77, wholesale 22, sales-order 3, sales-return 1, tag-cancel 2: the column does not exist in the R24
desktop MAIN_STOCK at all, it exists in R25); `TBL_CODE` stored '', builder '001' (purchase 77, wholesale 10, sales-order 3, item-opening 1);
`ITM_SIZE` stored NULL, builder '' (wholesale 1).
`differs` in R24: **sales 189 vouchers (267 stock rows)**: every stock row's key differs, not a column: stored `SR_NO/ISR_NO` 1/x, 2/x vs the builder's 3/x, 4/x
(126 vouchers 1/1 -> 3/1, 31 two-row, 20 with 1/1,2/1 -> 3/1,4/1 ...): the oracle's own listed build-difference "sale stock section SR_NO: data 1/2,
source 3/4" (`Ac_Stock.cs:114,116`): the R24 year was written by an older desktop build; `tag-opening 93 vouchers (1,359 rows)`: stored `ISR_NO` 3 vs builder 1
for the opening/generated tags (`stockRefreshSpecs.ts:255-275`, `Ac_Stock.cs:29-33`; 25+24+6 vouchers shaped 1/3 -> 1/1, 26 shaped 0/2,1/1 -> 0/3,1/2);
`item-opening 3 vouchers` (71 of 72 rows keyed 10/1 vs 1/10, i.e. SR_NO and ISR_NO swapped). In R25 (newer desktop build) the same builders reproduce the stored rows exactly.

**Verdict G47 / G109 (per D11, no `differs`):**
- Areas with NO `differs` and vouchers to prove it: **wholesale** (R24 15 vouchers 0 differs, 22 rows, minor only; R25 2/2 match), **purchase** (R24 51 vouchers /77 rows, 0 differs, 1 exact + 50 minor; R25 1/1 match),
  **sales-order** (R24 37: 34 match + 3 minor), **sales-return** (R24 1 minor; R25 0 vouchers), **tag-cancel** (R24 1 minor). Evidence is small for sales-return (1) and tag-cancel (1).
  Their only differences are the empty-value defaults above (the web builders would write '' / '0' / '001' where the older desktop build left NULL / ''): not a
  Stock-value difference, but an Apply on these areas would rewrite the NULLs to the builder's values (decide per G109 part 4).
- Areas with `differs`: sales (189/189, key renumbering SR_NO 1,2 -> 3,4), tag-opening (93/93 in R24; 3/3 match in R25), item-opening (3/3 in R24).
- Areas with no vouchers in either year (no evidence): order-cancel, purchase-return, approval.
- Not checked by this build: everything the check names as not covered (it never reports a clean refresh).
Verdict: NOT PASS for sales/tag-opening/item-opening; CANDIDATES for STOCK_REFRESH_VERIFIED: wholesale, purchase, sales-order (plus sales-return and tag-cancel on a single voucher each). Deciding left to the lead.

#### G109 part (4), facts only: rows holding empty values (Old Field data statements, 427, read as counting queries on the as-stored year)

R24: statements by class / result (rows the statement would change): b-null (180 empty-value back-fills): 170 clean, **8 change 1,000 rows**, 2 absent
(table or column missing in the web); b-book (186 book settings): 104 clean, 81 change 260 rows, 1 invalid; b-fix (44 corrections): 39 clean, 4 change
103 rows, 1 absent; seed-master (14): 7 change 7 rows, 7 clean; a-done 1 change 1 row.
The 8 b-null statements that find rows in R24: `CASH_DATA.MOB_ENTRY_SAVE` NULL (2 statements, 335 rows each = 670 rows; lines MS_UPDATE.cs:27492, :28053),
`SL_DETL.POINT_VAL` NULL (245 rows, :25677), `SL_ORD_DATA.MOB_ENTRY_SAVE` NULL (42, :27488), `RATE_CUT_DATA.INT_OS_FINE` NULL (40, :26453),
`MAIN_STOCK.ITM_SIZE` NULL (1, :22452), `KR_DATA.PARTY_FINE` NULL (1, :23347), `CO_MAST.ALTER_YEAR` NULL (1, :24219).
R25: b-null 174 clean, 4 change 27 rows (ITEM_MAST 12, GROUP_MAST 12, CO_MAST 1, RATE_CUT_DATA 2); b-book 4 rows; b-fix 11 rows; seed-master 6.
So real desktop rows DO hold the empty values for these columns (they are desktop-written rows; the lab web DB was not read, so "web rows" are not counted).
Stock columns on the desktop MAIN_STOCK: R24 (1,856 rows): `ITM_LOT` NULL 1,847 / '' 9; `TBL_CODE` '' 232 (NULL 0); `ITM_SIZE` NULL 1 / '' 1,406; `ITM_DISC` column absent.
R25 (12 rows): `ITM_LOT` '' 12; `TBL_CODE` '' 0 / NULL 0; `ITM_SIZE` '' 11; `ITM_DISC` present, 0 NULL.

### G207 / G208 / G209: Balance TrFr Bill Os / Bill Orna Isu / Item Lot (R24 -> R25, read-only)

Method: SQL counting queries on R24 and R25 (read-only login), and the web's own selections
(`balanceTransferSelect.ts`: `openBills` :187, `pendingOrnamentBills` :242, `openLots` :290) run on the as-stored R24 replay tenant
(`scripts\bt-select.mjs`, closing date 2025-03-31, data type C). Desktop rules: `BtmSchm.cs:4651/4765` (bills), `:4987-4995` (orna), `:5415-5443` (lots).

**What R25 holds: nothing carried.** R25 (2025-2026, company 01): `BILL_OS_DATA` 0 rows, `SL_DATA` 0, `SL_DETL` 0, `LOT_DETL` 0
(R25 has only 12 `MAIN_STOCK` rows, 11 `AC_DATA` rows, 3 vouchers). So the owner's R24 -> R25 Balance TrFr did not run these three buttons (or R25
was not produced from R24 by them): there is no carried output to compare. What can be compared is the selection each side would carry from R24:

| Button | Desktop selection on R24 (SQL of the source) | Web selection on the R24 tenant | Match |
|---|---|---|---|
| G207 Bill Os | 264 open bills (BILL_AMT - (REC+KASAR) > 0, grouped as the source), 265 rows; open balance total 12,399,452; by `BILL_YRCD`: 2021-22 23 bills / 1,606,910, 2022-23 8 / 655,018, 2023-24 176 / 8,222,648, 2024-25 57 / 1,914,876 | `openBills`: 264 bills, balance 12,399,452, identical per year | MATCH |
| G208 Bill Orna Isu | `SL_DATA.ORNA_ISU = 'N'`: 0 bills (R24 sales: 190 rows, all `ORNA_ISU` = 'W') | `pendingOrnamentBills`: 0 bills, 0 lines | MATCH (0 = no evidence either way) |
| G209 Item Lot | `LOT_DETL` has 0 rows in R24, so no lot has pieces left | `openLots`: 0 lots | MATCH (0 = no evidence either way) |

Further facts: R24 itself holds the earlier carry (the Next23 -> R24 press): `BILL_OS_DATA` rows of years 2021-22, 2022-23, 2023-24 (23 + 8 + 177 rows = 207 distinct bills),
all keeping their own `CO_YEAR` and `BILL_YRCD`, and ALL 207 are open by the desktop rule over the carried rows alone (0 not open); no R24-year row refers to an older bill
(`CO_YEAR` 2024-25 with `BILL_YRCD` older: 0 rows). This supports "carried rows keep their own year, only open bills are carried". R24's own year has 157 rows / 57 open bills.
`ORNA_ISU = 'W'` is a third value the desktop writes (`TR_SALE.cs:15329`, beside 'N'/'Y' at :15320/:15324); neither the desktop carry nor the web selection treats 'W' as pending.

Rule differences found (all already recorded as adaptations in the plan rows): (1) the desktop Bill Os / Orna / Lot buttons WRITE into the next year's database
(copy of the open bills' rows with their year, copy of `SL_DATA`/`SL_DETL` 'N' bills, and for lots NEW `LOTOP` rows in book '000' dated one day before the new year, `BtmSchm.cs:5432`),
the web only counts (one database); (2) the web filters `CO_YEAR <= closing year`, the desktop reads the closing year's database that holds the same rows: equal on R24.
No selection difference on real data. Verdict: G207 PASS (selection identical, 264/12,399,452), G208 PASS-by-0 (nothing to carry), G209 PASS-by-0; the carry output itself could not be compared (R25 empty).

### Wrap-up
Replay cluster 55497 stopped after the last run. Nothing under `datacare-web` or the lab build was modified (the patched harness copy is under `realdata\scripts\patched`; its `dist` and `node_modules` are junctions to the lab build).
Not done: B26 part 1 verdict (blocked by book 043 account rows), B42, G45 (waiting on the Purc_Rtn_Ledr port), and a rerun on a build newer than 853daa9e (#465 and later fixes are not in it).
