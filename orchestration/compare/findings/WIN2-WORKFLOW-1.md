# Win(2) cross-module workflow QA, part 1: chains 1-3 (21 Dec 2026)

Lane W1 ran WORKFLOW.md chains 1-3 (`orchestration/compare/lab/WORKFLOW.md`) identically on the live Lite desktop
(2023-24) and the lab web built from `main` **8a80ac6e** (2026-27), comparing the rows each step wrote by SQL on both
sides. Chains 4-6 follow in part 2.

## Summary

- **Chain 1, Stock in:** the books match (Daily Rate, Purchase 041 incl. GST, tags, Only Tag Entry, SRNO_MAST). Stock
  differs: an untagged purchase line is stocked on the web, not on the desktop (**B260, high**).
- **Chain 2, Approval round trip:** matches (Approval Isu, Rtn, sale from the approval, ISU_REC, APR_ISU); B249 rate
  fill PASS.
- **Chain 3, Order to sale:** the money matches (order advance, sale with order + URD + card + cash, return, receipt;
  BILL_OS, TAX_DATA, SL_ORD_ADJ, party balance equal). The URD old gold is stocked on the web only (B260); the one-line
  return needs a workaround (**B261**).
- **#515 next number after Save:** PASS on Purchase and Approval Isu.
- New rows: B260, B261, U283, U284, U285.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| B260 | Purchase / URD old-gold purchase: an untagged line goes into stock on the web; Lite defaults WthStk N | WP-T1 |
| B261 | Sales Return: no pick of one line from the original bill; a typed sold tag is returned at rate 0 | WP-T3 |
| U283 | Tag Print / Only Tag Entry label preview clips a 9-character tag number | WP-P1 |
| U284 | Only Tag Entry: Enter on an accepted Stock Item Code goes back to Voucher No | WP-M2 |
| U285 | Approval Isu: after a tag Enter the web walks the row; the desktop jumps to the next TagNo | WP-V3 |

## Lane W1

## WF-W1: cross-module workflow QA, chains 1-3 (lane W1)

Desktop: NextDm Lite, company 01, 2023-24, dates typed 21/12/2023. Web: `main` 8a80ac6e, company 01, location 01,
2026-27, date 21/12/2026, 1366x768. Test data: party `W1 KAPADIA` (desktop 000215, web 100224), item ORG, Daily Rate
gold 64,000 / silver 76,000 on both. Screenshots `evidence\workflow\WF-<chain>-<n>-desk.png` / `-web.png`.
Lab note: the desk.lock lapsed during a usage pause (between steps, no form open); resumed clean ([`WF-0-resume-desk.png`](../evidence/workflow/WF-0-resume-desk.png):
only another lane's Ledger Report 1 tab open, untouched).

### Chain 1: Stock in

#### Steps
1. Daily Rate 21/12, gold 64000, silver 76000, Save: both `Data Are Saved.`; RATE_MAST equal per group (916 / GO 58,880
   t92, FGL 64,000, C5x 676 tax-rate 696, FSL 760, SL 608; web also has lab group V3G 696). [`WF-1-1-desk.png`](../evidence/workflow/WF-1-1-desk.png),
   [`WF-1-1-web.png`](../evidence/workflow/WF-1-1-web.png), [`WF-1-2-desk.png`](../evidence/workflow/WF-1-2-desk.png), [`WF-1-2-web.png`](../evidence/workflow/WF-1-2-web.png). MATCHES.
2. Purchase, book 041 Gold Purchase Tax, Ref W1P1, party W1 KAPADIA. Item line 1: ORG Pcs 2 GrWt 12 Touch 92 Rate 6000
   LType G LRate 120; line 2 (untagged lot): ORG Pcs 3 GrWt 9 Touch 92 Rate 6000 LRate 120, WthStk **Y typed on the
   desktop** (the cell defaults to N, [`WF-1-3i-desk.png`](../evidence/workflow/WF-1-3i-desk.png); the web has no WthStk cell in the grid and saves blank as Y);
   then Esc to the tag grid: tag 1 ORG HuId W1HM01 GrWt 7 LbrRate 120, tag 2 ORG GrWt 5 (LbrRate copied). Alt+S.
   Desktop 041/00010 (Print Menu, Exit -> Vch No 00011), web 041/00022 (`Saved — Voucher #22`, Voucher No 00023).
   [`WF-1-3-desk.png`](../evidence/workflow/WF-1-3-desk.png) (book help), [`WF-1-3-web.png`](../evidence/workflow/WF-1-3-web.png) (open), [`WF-1-4-desk.png`](../evidence/workflow/WF-1-4-desk.png), [`WF-1-4-web.png`](../evidence/workflow/WF-1-4-web.png), [`WF-1-5-desk.png`](../evidence/workflow/WF-1-5-desk.png),
   [`WF-1-5b-desk.png`](../evidence/workflow/WF-1-5b-desk.png), [`WF-1-5-web.png`](../evidence/workflow/WF-1-5-web.png).
3. Only Tag Entry: Vch No, Date, It Type Gold, Stock Itm Code ORG, tag rows ORG Pcs 1 GrWt 4 LbrRate 120 and ORG Pcs 2
   GrWt 5 LbrRate 120, Alt+S, Print Menu. Desktop 015/00002 (tags ORG00014/15), web TGN/00002 (ORG100034/35).
   [`WF-1-6a-desk.png`](../evidence/workflow/WF-1-6a-desk.png), [`WF-1-6c-desk.png`](../evidence/workflow/WF-1-6c-desk.png), [`WF-1-6-web.png`](../evidence/workflow/WF-1-6-web.png), [`WF-1-6e-web.png`](../evidence/workflow/WF-1-6e-web.png), [`WF-1-7-desk.png`](../evidence/workflow/WF-1-7-desk.png), [`WF-1-7-web.png`](../evidence/workflow/WF-1-7-web.png).
4. Tag Print preview of the two new tags: desktop Print Menu > View (BarPrint10, [`WF-1-8-desk.png`](../evidence/workflow/WF-1-8-desk.png)); web Tag Print,
   TagNo ORG100034 / ORG100035, Alt+P ([`WF-1-8b-web.png`](../evidence/workflow/WF-1-8b-web.png), [`WF-1-8-web.png`](../evidence/workflow/WF-1-8-web.png)).
5. Reports (Tag Stock, Stock Report): run once for all three chains at the end (section "Reports").

#### Delta table (rows written by the chain)

| Row | Desktop | Web | Same? |
|---|---|---|---|
| PR_DATA | NET 118440, TAX 3553.20, ROF 0, TOT 121993, BILL_OS 121993, LBR 2520 | same | yes |
| PR_DETL | line 1 2/12/11.04/66240/1440/67680 WITH_STOCK N; line 2 3/9/8.28/49680/1080/50760 Y | same | yes |
| BAR_DETL purchase tags | 7 g fine 7 LBR 840 HM_ID W1HM01 TBL 001; 5 g fine 5 LBR 600 | same (ORG100032/33) | yes |
| MAIN_STOCK purchase | N + 3 pcs 9 g fine 8.28 LBR 1080 (SR 1 ISR 2); tags + 7 / 5 (SR 2, ISR 1/2) TR_TYPE P | same | yes |
| AC_DATA | party Cr 121993 (01), purchase Dr 118440 (09), GST Dr 3553.20 (12) | same legs and keys (accounts PURCHASE / GSTINPUT = 00008 / 00085) | yes |
| ROJ_MEL_DATA | 01/1, 01/2 lines 67680, 50760; GST 03; party 08 | lines same; GST 06; party 13 | keys differ: B255 decided source numbering (installed desktop = older build), listed, not a finding |
| SRNO_MAST | one row per tag (4) | one row per tag (4) | yes |
| Only Tag Entry MAIN_STOCK | N - 3 pcs 9/9 fine **9** TR O; tags + 4 (LBR 480), + 2 pcs 5 (LBR 600), TR I, VCH_TYPE TGEN | same, fine 9 on the out row | yes |
| Labels | 2 labels: tag, G., N., LP: 120, barcode, GO | same fields | layout: see W1-02 |

Note (desktop behaviour, recorded): the Only Tag Entry stock-out row takes fine = net (9.000) although the lot came in
at 8.280 fine, so ORG untagged fine drifts by 0.720 on both apps alike.

#### Verdict chain 1
Books and stock MATCH (every row above). #515 check: web Purchase showed the next number 00023 immediately after
Save (read 300 ms and 1.5 s after the save response); desktop 00011 after the Print Menu Exit. 2 differences:
W1-01 (WthStk default, high), W1-02 (label tag number clipped, low), W1-03 (Only Tag Entry Enter on Stock Item Code,
medium).

### Chain 2: Approval round trip

#### Steps
1. Approval Isu, party W1 KAPADIA, TagNo ORG00012 (web ORG100032, 7 g, HuId W1HM01) Enter, TagNo ORG00013 (web
   ORG100033, 5 g) Enter, Alt+S. Desktop 018/00004 (Print Menu, Exit -> Vch No 00005); web TUR/00012.
   [`WF-2-1-desk.png`](../evidence/workflow/WF-2-1-desk.png), [`WF-2-2a-desk.png`](../evidence/workflow/WF-2-2a-desk.png), [`WF-2-2-desk.png`](../evidence/workflow/WF-2-2-desk.png), [`WF-2-2-web.png`](../evidence/workflow/WF-2-2-web.png), [`WF-2-3-desk.png`](../evidence/workflow/WF-2-3-desk.png), [`WF-2-3b-desk.png`](../evidence/workflow/WF-2-3b-desk.png).
   Desktop: after a tag Enter the cursor goes straight to the next row's TagNo; web: ItCode, Pcs, GrWt, NetWt, Touch,
   then the next TagNo (5 extra Enters per tag). Web grid shows only Tag/Item/Pcs/Gross/Net/Touch/Fine; ItRate, ItAmt,
   LbrAmt, NetAmt are behind "All columns" (desktop shows them; covered by Q2-08 / grid layout rows, not re-filed).
   #515 re-check: a separate web issue of ORG100034 (TUR/00013) showed Vch No 00014 at once after Save (300 ms and
   1.5 s; [`WF-2-515a-web.png`](../evidence/workflow/WF-2-515a-web.png), [`WF-2-515b-web.png`](../evidence/workflow/WF-2-515b-web.png)), then deleted on the web (`Are You Sure To Delete This Voucher
   now?` -> `Delete Success.`, [`WF-2-515c-web.png`](../evidence/workflow/WF-2-515c-web.png); APR_DETL 0 rows). The first save's read was lost in my script
   output; reopening showed 00013.
2. Approval Rtn: Vch No Enter, Date Enter (both apps now land in Isu No; Q2-05 now fixed), Enter on blank Isu No opens
   the pending list (W1 KAPADIA 2 tags), pick, Enter: `All Item In This Voucher Import?` answered No, party filled,
   TagNo ORG00013 / ORG100033 Enter, Alt+S. Desktop 019/00004, web TRR/00005 (`Saved — Approval Return #5`).
   Web stops once in `Orig Sr line 1` between Party Code and TagNo (desktop: Party -> TagNo). [`WF-2-4b-desk.png`](../evidence/workflow/WF-2-4b-desk.png),
   [`WF-2-4d-desk.png`](../evidence/workflow/WF-2-4d-desk.png), [`WF-2-4-desk.png`](../evidence/workflow/WF-2-4-desk.png), [`WF-2-4b-web.png`](../evidence/workflow/WF-2-4b-web.png), [`WF-2-4-web.png`](../evidence/workflow/WF-2-4-web.png), [`WF-2-5-desk.png`](../evidence/workflow/WF-2-5-desk.png), [`WF-2-5-web.png`](../evidence/workflow/WF-2-5-web.png).
3. Sale of the other tag from the approval (the Lite desktop offers it: Sales `Apr No` box + `A` button): Sales book
   Gold Tax Invoice / SL, Ref W1S1, party, Apr No help -> 00004 / 00012, Enter, `All Approval Tag In This Voucher
   Import?` Yes, line ORG00012 / ORG100032 rate 5888 amount 41,216 labour 840, Net 42,056, GST 1,261.68, Total
   43,318, left on credit, Alt+S. Desktop 026/00007, web SL/00017 (`Saved — Voucher #17`). [`WF-2-6d-desk.png`](../evidence/workflow/WF-2-6d-desk.png),
   [`WF-2-6e-desk.png`](../evidence/workflow/WF-2-6e-desk.png), [`WF-2-6-desk.png`](../evidence/workflow/WF-2-6-desk.png), [`WF-2-6-web.png`](../evidence/workflow/WF-2-6-web.png), [`WF-2-7-desk.png`](../evidence/workflow/WF-2-7-desk.png), [`WF-2-7-web.png`](../evidence/workflow/WF-2-7-web.png).
4. Approval Rpt / Tag Stock: see "Reports".

#### Delta table

| Row | Desktop | Web | Same? |
|---|---|---|---|
| APR_DETL issue | 2 lines rate 5888, amt 41216 / 29440, lbr 840 / 600, net 42056 / 30040, HM_ID W1HM01 on line 1 | same (B249 rate fill now PASS) | yes |
| APR_DETL return | ORG..13 5888 / 29440 / 600 / 30040 | same | yes |
| ISU_REC after sale | issue lines Y, Y; return line N | same | yes |
| BAR_DETL.APR_ISU | sold tag Y, returned tag N | same | yes |
| MAIN_STOCK issue / return | O - 7, O - 5; I + 5 | same | yes |
| SL_DATA | NET 42056 TAX 1261.68 ROF 0 TOT 43318 BILL_OS 43318 | same | yes |
| SL_DETL | tag, 5888, 41216, 840, 42056, ISU_NO 00004 / 018 / SR 1, HM_ID | same (TUR/00012) | yes |
| MAIN_STOCK sale | SR 1 `S -`; SR **7** `S +` (VCH_TYPE TGSL) | SR 3 `S -`; SR **5** `I +` | installed-build difference: source `Ac_Stock.cs:120` writes SR 5, `'I','+'` for the approval line; the installed NextDm wrote 7 / `S` (same class as the TR_TYPE `P` trace in WIN2-VERIFY-5; D13: web follows source). Not filed. |
| AC_DATA sale | party Dr 43318 (01), sales Cr 42056 one row (08), GST Cr 1261.68 (09) | party 01, GST 09, sales per line key `107` | sales leg per line = recorded D10 difference |

#### Verdict chain 2
Books, stock and approval state MATCH. #515: PASS on Approval Isu. Keyboard differences only (W1-04 low: tag Enter
walks the row instead of jumping to the next TagNo; Orig Sr stop on the return).

### Chain 3: Order to sale

#### Steps
1. Sales Order (020 / SOR), Ref W1O1, party W1 KAPADIA, ORG Pcs 1 GrWt 4 RtFix N ItRate 5888 LbrRate 120 (total
   24,032, TAX FREE), Upi/Cash advance 10,000, Alt+S. Desktop 020/00004, web SOR/00009 (`Sales order #9 saved —
   total ₹24,032`). Web Enter path Order date -> Ref No -> Customer -> Tag now matches (Q1-04 fixed).
   [`WF-3-1-desk.png`](../evidence/workflow/WF-3-1-desk.png), [`WF-3-1-web.png`](../evidence/workflow/WF-3-1-web.png), [`WF-3-2-desk.png`](../evidence/workflow/WF-3-2-desk.png), [`WF-3-2-web.png`](../evidence/workflow/WF-3-2-web.png).
2. Sale against the order, book Gold Tax Invoice / SL, Ref W1S2: tags ORG00014 (4 g) and ORG00015 (2 pcs 5 g)
   (web ORG100034/35) at 5888 + labour 120/g = 24,032 + 30,040, GST 1,622.16, Total 55,694; Ord No 00004 / 00009
   from the pending-orders help, Order Amt 10,000; Old Gold: desktop types 9600 in `Old Gold Amt` (T book) which opens
   the Gold URD Purchase (043) form: OG 1 pc 2 g touch 75 fine 1.5 rate 6400 RTyp F = 9,600, Save (`Old Gold
   Purchase Print... ?` No); web `Old Gold purchase…` button, same line, Done; Card 5,000 on BANK A/C (desktop help
   lists BANK A/C and CARD A/C; BANK picked on both), Upi/Cash 2,000; Os / Balance Due 29,094; Alt+S. Desktop 026/00008
   + URD 043/00003, web SL/00018 + URD 043/00007. [`WF-3-3b-desk.png`](../evidence/workflow/WF-3-3b-desk.png), [`WF-3-3j-desk.png`](../evidence/workflow/WF-3-3j-desk.png), [`WF-3-3k-desk.png`](../evidence/workflow/WF-3-3k-desk.png),
   [`WF-3-4b-desk.png`](../evidence/workflow/WF-3-4b-desk.png), [`WF-3-4f-desk.png`](../evidence/workflow/WF-3-4f-desk.png), [`WF-3-4g-desk.png`](../evidence/workflow/WF-3-4g-desk.png), [`WF-3-4-desk.png`](../evidence/workflow/WF-3-4-desk.png), [`WF-3-5-desk.png`](../evidence/workflow/WF-3-5-desk.png), [`WF-3-3a-web.png`](../evidence/workflow/WF-3-3a-web.png),
   [`WF-3-3b-web.png`](../evidence/workflow/WF-3-3b-web.png), [`WF-3-3c-web.png`](../evidence/workflow/WF-3-3c-web.png), [`WF-3-4-web.png`](../evidence/workflow/WF-3-4-web.png), [`WF-3-5-web.png`](../evidence/workflow/WF-3-5-web.png).
   Lab incident: each tag Enter on the desktop Sales raised the known `Cannot open database "NextImage"` box
   ([`WF-3-3a-desk.png`](../evidence/workflow/WF-3-3a-desk.png)), answered Continue. Desktop operator slips I made and corrected (not findings): a typo in the
   in-sale exchange grid (removed with Ctrl+D, `Record Is Deleted....`), a mistyped URD date (masked box needs the
   year deleted before typing).
3. Sales Return of one line (ORG00014 / ORG100034, 24,032, Sales Return book 046 / SRT, no tax, left on account):
   desktop Sale Bill help -> 00008, `All Sales Tag In This Voucher Import?` No, F1 in Receive RecCode lists the bill's
   unreturned tags, pick ORG00014 (rate 5888, labour 120 carried) -> Ac Cr 24,032; Alt+S 046/00006. Web: see W1-05;
   done with Import + × on the second line, SRT/00010 (`Return saved — Voucher #10`). [`WF-3-6g-desk.png`](../evidence/workflow/WF-3-6g-desk.png),
   [`WF-3-6m-desk.png`](../evidence/workflow/WF-3-6m-desk.png), [`WF-3-6-desk.png`](../evidence/workflow/WF-3-6-desk.png), [`WF-3-7-desk.png`](../evidence/workflow/WF-3-7-desk.png), [`WF-3-6-web.png`](../evidence/workflow/WF-3-6-web.png) (typed tag, rate 0), [`WF-3-6b-web.png`](../evidence/workflow/WF-3-6b-web.png)
   (F1 = item master), [`WF-3-6c-web.png`](../evidence/workflow/WF-3-6c-web.png), [`WF-3-7-web.png`](../evidence/workflow/WF-3-7-web.png).
   Desktop note: Ctrl+D on an imported return row answers `Please Save This Voucher Then Effect....` ([`WF-3-6j-desk.png`](../evidence/workflow/WF-3-6j-desk.png)).
4. Cash Received 5,062 (the bill's remaining balance 29,094 - 24,032) from W1 KAPADIA: desktop 001/00005, web RCT/00006
   (`Saved — Voucher #6 · total ₹5,062`). [`WF-3-8b-desk.png`](../evidence/workflow/WF-3-8b-desk.png), [`WF-3-8c-desk.png`](../evidence/workflow/WF-3-8c-desk.png), [`WF-3-9-desk.png`](../evidence/workflow/WF-3-9-desk.png), [`WF-3-8-2-web.png`](../evidence/workflow/WF-3-8-2-web.png),
   [`WF-3-8-3-web.png`](../evidence/workflow/WF-3-8-3-web.png), [`WF-3-8-4-web.png`](../evidence/workflow/WF-3-8-4-web.png).

#### Delta table

| Row | Desktop | Web | Same? |
|---|---|---|---|
| SL_ORD_DATA / DETL | NET 24032, CASH 10000; line 4 g 5888 23552 lbr 480, ORD_REC_AMT 10000 | same | yes |
| AC_DATA order | party Cr 10000 (01), cash Dr 10000 (02) | same | yes |
| SL_DATA sale | NET 54072 TAX 1622.16 TOT 55694 CARD 5000 (bank) CASH 2000 OLD_GL 9600 BILL_OS 29094 | same | yes |
| AC_DATA sale | party Dr 55694; sales Cr 54072 (one row); GST 1622.16; card 17/18 5000; cash 25/26 2000 | same keys; sales per line (24032 + 30040) | D10 recorded |
| SL_ORD_ADJ | 020 + 10000; 026 - 10000 | SOR + / SL - 10000 | yes |
| BILL_OS_DATA | 026/00007 43318 rec 0; 026/00008 55694 rec 26600 | same | yes |
| URD PR_DATA / AC_DATA | 043/00003 NET 9600, party Cr 9600, purchase Dr 9600 on **00010** (PURCHASE OLD GOLD) | 043/00007 same amounts, Dr on **PURCHASE** | both use BOOK_DETL slot 1 of book 043 (desktop 00010, web company PURCHASE): web company book data, not code; note for the seed |
| URD PR_DETL / MAIN_STOCK | WITH_STOCK **N**, no MAIN_STOCK row | WITH_STOCK **Y**, MAIN_STOCK OG + 2 g fine 1.5 | **no** -> W1-01 |
| TAX_DATA | sale 00007 / 00008 and purchase CGST = SGST rows equal | same | yes |
| Return | SL_DATA 046 zeros, ISU_NO 00008; AC_DATA party Cr 24032, sales Dr 24032; MAIN_STOCK ORG..14 I + 4 g | same | yes |
| Cash receipt | party Cr 5062, cash Dr 5062 (keys 01/02 + SR) | same | yes |
| Party balance (all W1 rows) | Dr 99012 / Cr 177687 = **78,675 Cr**, 9 legs | same, 9 legs; Ledger Report summary row W1 KAPADIA 78,675.00 ([`WF-R-7-web.png`](../evidence/workflow/WF-R-7-web.png)) | yes |

#### Verdict chain 3
Money, outstanding, tax and order adjustment MATCH. Stock differs on the URD old gold (W1-01). The one-line return
needs a workaround on the web and a typed sold tag returns at rate 0 (W1-05).

### Reports (all three chains, desktop 21/12/2023, web 21/12/2026)

| Report | Desktop | Web | Same? |
|---|---|---|---|
| Tag Stock In Tag | GPT/TGLPR 00010 ORG..12 7 g, ..13 5 g; TGEN 00002 ..14 4 g, ..15 2 pcs 5 g; return ..14 4 g ([`WF-R-1-desk.png`](../evidence/workflow/WF-R-1-desk.png)) | the same five rows for my tags among other lanes' rows of that date ([`WF-R-1-web.png`](../evidence/workflow/WF-R-1-web.png)) | yes |
| Tag Stock Out Tag | APISU ..12, ..13; TGSL 00007 ..12; 00008 ..14, ..15 ([`WF-R-2-desk.png`](../evidence/workflow/WF-R-2-desk.png)) | TUR 00012 ..32, ..33; SL 00017 ..32; SL 00018 ..34, ..35 ([`WF-R-2-web.png`](../evidence/workflow/WF-R-2-web.png)) | yes |
| Tag Stock Apr Pending | `Report With Other Detail Item Name...` No: empty ([`WF-R-3-desk.png`](../evidence/workflow/WF-R-3-desk.png), [`WF-R-4-desk.png`](../evidence/workflow/WF-R-4-desk.png)) | same question (confirm), no W1 tag pending | yes |
| Order Report > Order Adjust, party | 00004 21/12/2023 W1 KAPADIA adv 10000 adjust 10000 pending 0 ([`WF-R-5-desk.png`](../evidence/workflow/WF-R-5-desk.png)) | same figures; number, date and name in the first column ([`WF-R-5-web.png`](../evidence/workflow/WF-R-5-web.png)) | figures yes; layout still open: **U269** |
| Ledger Report, party | not opened: the only Ledger Report tab on the desktop belongs to another lane (left untouched); balance read by SQL = 78,675 Cr | summary row 78,675.00 | yes (SQL) |
| Stock Report, Gst Report, Approval Rpt, Cash Bank | not run (time); their source rows (MAIN_STOCK, TAX_DATA, APR_DETL, AC_DATA cash legs) compared above | | rows equal |

### Findings

#### W1-01 [B] Purchase (and URD old-gold purchase from Sales) — an untagged line goes into stock on the web; the Lite desktop defaults WthStk N and keeps it out
- Severity: high (stock differs: the web adds loose stock the desktop never adds)
- Scenario (exact, repeatable): Purchase, book 041 Gold Purchase Tax, party W1 KAPADIA, item line ORG Pcs 3 GrWt 9
  Touch 92 Rate 6000 LRate 120 with no tag rows, nothing typed in WthStk; and Sales (T book) > Old Gold Amt 9600 ->
  Gold URD Purchase 043 line OG Pcs 1 GrWt 2 Touch 75 Rate 6400, nothing typed in WthStk, Save.
- Desktop (expected): every new purchase row shows WthStk **N** ([`WF-1-3i-desk.png`](../evidence/workflow/WF-1-3i-desk.png) row 2, [`WF-3-4f-desk.png`](../evidence/workflow/WF-3-4f-desk.png)); saved
  as N, so Purc_Stk writes no MAIN_STOCK row for the line. Seen: 043/00003 `PR_DETL.WITH_STOCK N`, MAIN_STOCK 0 rows.
  (On 041 I typed Y on the lot line so the chain could go on; the C2 spec's voucher 041/00005 shows the N default
  saving no stock.) Source: `TR_PURC.cs:6508-6517` (CommPassAdd_Pr: when the WthStk column is visible the new row gets
  `"N"`, `"Y"` only for registration one customer's registration), saved as typed `:13149-13155`; `Ac_Stock.cs:140` moves only `'Y'`.
- Web (actual): the purchase grid has no WthStk cell (only under "Item row n, more fields", blank) and the URD modal
  has none; a blank cell is saved as **Y** and stocked: 043/00007 `PR_DETL.WITH_STOCK Y`, MAIN_STOCK OG `+` 2 g fine
  1.5; on 041/00022 the untagged line also went to Y. Code: `web/apps/api/src/modules/purchase/purchaseBookRules.ts:66-69`
  (`purchaseWithStock`: blank -> 'Y'), default `withStock: ''` in `web/apps/web/components/PurchaseEntryForm.tsx:108`.
- Evidence: [`WF-1-3i-desk.png`](../evidence/workflow/WF-1-3i-desk.png), [`WF-1-4-web.png`](../evidence/workflow/WF-1-4-web.png), [`WF-3-4f-desk.png`](../evidence/workflow/WF-3-4f-desk.png), [`WF-3-3c-web.png`](../evidence/workflow/WF-3-3c-web.png); SQL `SELECT WITH_STOCK FROM
  PR_DETL WHERE CO_BOOK='043' AND VCH_NO='00003'` (N) vs web 043/00007 (Y); MAIN_STOCK 0 vs 1 row.
- Edition check: Lite shows the WthStk column (its COL_MAST makes `mSG_PR[7] > 0`), so the `"N"` default branch runs;
  one customer's registration is another registration.
- Needed: a new purchase line (041 and the linked 043 URD entry) starts with With Stock `N`, shown in the grid where
  the desktop shows it (after ItName); `N` writes no MAIN_STOCK row; the operator types Y to stock a loose lot. Why:
  otherwise every loose line and every old-gold exchange silently adds stock (Stock Report, Data Refresh G47 checks).
- Fix hint: default `withStock: 'N'` for new lines in `PurchaseEntryForm.tsx` / `LinkedOldPurchaseModal.tsx` and show
  the cell; keep `purchaseWithStock` blank -> Y only for API callers that send nothing (B07 wording) or align it too.
- How to verify: the same URD old gold: PR_DETL WITH_STOCK N, no MAIN_STOCK row; type Y on a loose 041 line: one
  `N`-tag MAIN_STOCK `+` row.
- Plan check: B07 / B130 `[x]` cover the blank-cell save (blank = Y) but not the new-row default N of the visible
  column; G200 notes are about tag rows. New.

#### W1-02 [U] Tag Print / Only Tag Entry label preview — a 9-character tag number is cut off on the web label
- Severity: low (look; the barcode itself is complete)
- Scenario: Tag Print, TagNo ORG100034 Enter, ORG100035 Enter, Alt+P (file BarPrint10).
- Desktop (expected): label shows the full tag number, G./N. weights, `LP: 120`, company, barcode, group `GO`
  ([`WF-1-8-desk.png`](../evidence/workflow/WF-1-8-desk.png), Print Menu > View after Only Tag Entry; location 00 numbers have 8 characters).
- Web (actual): the label box shows `ORG10003` with the last digit clipped ([`WF-1-8-web.png`](../evidence/workflow/WF-1-8-web.png)); location 01 numbers
  have 9 characters. Code: `web/apps/api/src/modules/stock/tagLabelLayouts.ts` (BarPrint10 text box width).
- Needed: the tag number text fits (or shrinks) for 9-10 character numbers. Why: the counter staff read the tag
  number on the label.
- How to verify: print ORG100034: the label reads `ORG100034` in full.
- Plan check: related to G29 (physical printer acceptance of the label files, open) but differs: this is visible in
  the on-screen preview. Desktop with a 9-character number not seen (lab desktop is location 00).

#### W1-03 [U] Only Tag Entry — Enter on Stock Item Code goes back to Voucher No; the desktop goes to the grid ItCode
- Severity: medium (the operator must click into the grid on every Only Tag Entry voucher)
- Scenario: Other > Only Tag Entry: Enter (Vch No), Enter (Date), Enter (It Type), type `ORG` in Stock Item Code, Enter.
- Desktop (expected): the item is accepted (`GOLD ORNAMETNS`, Item Wt 13 / 46.500 / 46.000) and the cursor goes to
  grid row 1 ItCode ([`WF-1-6b-desk.png`](../evidence/workflow/WF-1-6b-desk.png)). Source `TR_TAG_OPBL.cs:12375-12435` (tItCode_KeyDown).
- Web (actual): the code is accepted (`GOLD ORNAMETNS · Pcs 14 …`) but focus moves to `Voucher No`; further Enter
  walks Date, Item Type, Stock Item Code, Voucher No in a loop ([`WF-1-6u-web.png`](../evidence/workflow/WF-1-6u-web.png)). Code:
  `web/apps/web/app/(app)/txn/tag-opening/page.tsx:1046-1056` (LookupPicker for Stock Item Code has no advance to the
  grid).
- Needed: Enter on an accepted Stock Item Code focuses `Item code row 1`. Why: keyboard operator speed.
- How to verify: the same keys: focus in `Item code row 1`.
- Plan check: U265 `[x]` fixed the Date -> It Type -> ItCode path for Tag Opening; the TAG GEN Stock Item Code step is
  not covered.

#### W1-04 [U] Approval Isu — after a tag Enter the web walks the row (ItCode, Pcs, GrWt, NetWt, Touch); the desktop jumps to the next TagNo
- Severity: low
- Scenario: Approval Isu, party, TagNo ORG100032 Enter, then Enter until the next TagNo.
- Desktop: the row fills and the cursor is in row 2 TagNo at once ([`WF-2-2a-desk.png`](../evidence/workflow/WF-2-2a-desk.png)).
- Web: 5 more Enters (ItCode line 1, Pcs, GrWt, NetWt, Touch) before `TagNo line 2` (script log; [`WF-2-2-web.png`](../evidence/workflow/WF-2-2-web.png)).
  Approval Rtn also stops once in `Orig Sr line 1` between Party Code and TagNo.
- Needed: after a tag pick, focus the next line's TagNo (Rtn: Party -> TagNo). Why: two tags cost 10 extra keys.
- Plan check: U226 `[x]` (header order) does not cover the in-row jump.

#### W1-05 [B] Sales Return — no single-tag picker from the bill; a typed sold tag is returned at rate 0
- Severity: medium (workflow needs a workaround; a zero-value return is easy to save by mistake)
- Scenario: Sales Return book SRT, party W1 KAPADIA, Orig Book SL, Orig Bill 00018 (2 tag lines); return only ORG100034.
- Desktop (expected): Sale Bill 00008 chosen, import No; F1 in the Receive grid RecCode lists the bill's not yet
  returned tags (TagNo, ItName, ItmGwt, ItmNwt, Rate, LbrRate: ORG00014 4.000 5888 120 / ORG00015) and the pick fills
  the line with the sale's rate and labour: Ac Cr 24,032 ([`WF-3-6m-desk.png`](../evidence/workflow/WF-3-6m-desk.png), [`WF-3-6-desk.png`](../evidence/workflow/WF-3-6-desk.png)). Source
  `TR_SALE_RTN.cs:3876-3882` (F1, col 1, Sale Bill set, blank cell).
- Web (actual): F1 in the returned Item cell opens the item master help ([`WF-3-6b-web.png`](../evidence/workflow/WF-3-6b-web.png)); typing ORG100034 in the
  Tag cell fills weights but Rate 0 and Making blank, Amount 0 ([`WF-3-6-web.png`](../evidence/workflow/WF-3-6-web.png)), so Save would credit 0 while the tag
  comes back to stock. The only way to the desktop's figures is Import (both lines) then × on the other line
  ([`WF-3-6c-web.png`](../evidence/workflow/WF-3-6c-web.png)); `Import remaining` also brings every unreturned line. Code:
  `web/apps/web/app/(app)/txn/sale-return/page.tsx:424-440` (importBill), `:800-820` (buttons).
- Needed: F1 (or Enter on a blank Item/Tag cell) with Orig Bill set opens the list of the bill's unreturned lines and
  fills one line with its sale rate, labour and amounts; a typed tag of that bill fills the same way. Why: money (a
  return at rate 0 or a wrong credit) and speed.
- How to verify: Orig Bill 00018, F1 in Item, pick ORG100034: Rate 5888, Making 120, Amount 24,032; save credits 24,032.
- Plan check: C1 spec item 7 recorded Import / Import remaining as the adaptation for the Yes/No import box; the
  single-line F1 picker and the typed-tag rate are not covered. New.

### Coverage

- #515 next voucher number after web Save: Purchase 041 -> `00023` read 300 ms and 1.5 s after the 201 (PASS);
  Approval Isu TUR -> `00014` at once (PASS; extra voucher TUR/00013 deleted afterwards). Also immediate on Only Tag
  Entry (00003), Sales Return (Vch No 00011 shown), Cash Received (00007). Desktop: next number after the Print Menu
  Exit on every form.
- Known rows re-checked: B249 (approval rate fill) PASS; Q2-05 (Approval Rtn Date -> Isu No) now fixed; Q1-04 (Sales
  Order date Enter, Ref No) now fixed; Q1-01 (web CARD A/C) now present; U269 still reproduces; B255 purchase day-book
  numbering and D10 sales legs are recorded differences.
- Installed-build notes (not filed, D13): sale-from-approval MAIN_STOCK second row desktop SR 7 `S +`, source and web
  SR 5 `I +` (`Ac_Stock.cs:120`); Only Tag Entry stock-out fine = net on both.
- Not compared on screen: desktop Ledger Report (other lane's tab), Stock / Gst / Approval / Cash Bank report screens;
  prints other than labels and the Order Adjust report.
- Lab notes: desktop menu clicks by element name time out while the other lane's Ledger Report grid is open (UIA tree
  scan); I clicked the visible sidebar label `Order Report` from a screenshot once. No unexpected pop-ups except the
  known NextImage box.

### Vouchers left (kept for chain 5 corrections; nothing deleted on the desktop)

| App | Vouchers |
|---|---|
| Desktop (2023-24, 21/12/2023) | party W1 KAPADIA 000215; Daily Rate 21/12/2023; Purchase 041/00010 (tags ORG00012, ORG00013); Only Tag Entry 015/00002 (ORG00014, ORG00015); Approval Isu 018/00004; Approval Rtn 019/00004; Sales 026/00007 (from approval); Sales Order 020/00004; Sales 026/00008 + URD 043/00003; Sales Return 046/00006; Cash Received 001/00005 |
| Web (2026-27, 21/12/2026) | party W1 KAPADIA 100224; Daily Rate 21/12/2026; Purchase 041/00022 (ORG100032/33); Only Tag Entry TGN/00002 (ORG100034/35); Approval Isu TUR/00012; Approval Rtn TRR/00005; Sales SL/00017; Sales Order SOR/00009; Sales SL/00018 + URD 043/00007; Sales Return SRT/00010; Receipt RCT/00006. Deleted: TUR/00013 (#515 check). |
