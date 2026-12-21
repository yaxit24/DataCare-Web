# Win(2) cross-module workflow QA, part 2: chains 4-6 (21 Dec 2026)

Lane W2 ran chains 4-6 of [WORKFLOW.md](../lab/WORKFLOW.md) identically on the live Lite desktop (2023-24) and the lab
web built from `main` **8a80ac6e** (2026-27), comparing the rows each step wrote by SQL on both sides; chain 5 corrected
the vouchers left by part 1 ([WIN2-WORKFLOW-1](WIN2-WORKFLOW-1.md)).

## Summary

- **Chain 4, Wholesale / fine:** matches (Wh Sales fine sale with rate cut, Fine Jv, Cash Received; every row equal, the
  party ledger ends equal in money and fine).
- **Chain 5, Corrections:** a sale with a return deletes alike; a purchase whose tag was sold is refused with the same
  text; a receipt edit matches. **A Sales Order already adjusted in a sale is deleted on the desktop and refused on the
  web (B262, high)**; B263 and U286 low.
- **Chain 6, Day end:** rows match (Contra, Stock Adjust, Tag Cancel, ROJ_MEL for the day); the web contra posts no
  ledger rows because the demo company's Contra book is Inward (known, C3-15).
- New rows: B262, B263, U286. Still open: B260. Re-checked PASS: U264, U266, Q3-05, B219.

## New plan rows

| ID | Gap | WP |
|---|---|---|
| B262 | Sales Order delete: the Lite desktop deletes an order already adjusted in a sale; the web refuses | WP-T3 |
| B263 | Sale delete writes 2 DELETE_DATA rows for the linked URD purchase; the desktop writes none | WP-T3 |
| U286 | Purchase delete of a voucher whose tag was sold: the web asks Yes/No first, the desktop refuses at once | WP-T1 |

## Lane W2

## WF-W2: cross-module workflow QA, chains 4-6 (lane W2)

Desktop: NextDm Lite, company 01, 2023-24, dates typed 21/12/2023. Web: `main` 8a80ac6e, company 01, location 01,
2026-27, date 21/12/2026, 1366x768. Test data: party `W2 SONI` (desktop 000216, web 100225, group 20 Sundry Debtors,
mobile 9800000302), item ORG (untagged), account FINE KASAR (desktop 00098 `FINE KASAR`, web `FINEKSR` `FINE KASAR A/C`).
Screenshots `evidence\workflow\WF-<chain>-<n>-desk.png` / `-web.png`. Party: [`WF-4-0-party-typed-desk.png`](../evidence/workflow/WF-4-0-party-typed-desk.png),
[`WF-4-0-party-saved-desk.png`](../evidence/workflow/WF-4-0-party-saved-desk.png) (`Data Are Saved.`), [`WF-4-0-party-web.png`](../evidence/workflow/WF-4-0-party-web.png) (`Data Are Saved.`).
Lab note: the only other desktop tab was `Ledger Report 1` (another lane's), untouched all along. Menu items were
clicked on their visible labels read from a screenshot (the UIA name search times out while that Ledger grid is open,
as W1 noted).


| Chain | Verdict | Findings |
|---|---|---|
| 4 Wholesale / fine | MATCHES (rate cut 25,729, fine 9.200 / 4.000 / 2.000, party 729.00 Dr and 3.200 g Dr on both) | none |
| 5 Corrections | 1 high, 2 low | W2-01, W2-02, W2-03 |
| 6 Day end | rows MATCH; cash/bank books differ by the contra (recorded C3-15); W1 ledger off by W2-01 | none new |

### Chain 4: Wholesale / fine

#### Steps
1. Wh Sales (desktop Tran 1 > Wh Sales, book 034; web `/txn/wholesale-sale`, book WHS). Vch No Enter, Date
   21/12/2023 (desktop: the masked box needs Home, Shift+End, Backspace before typing), Item Type Gold, West% blank,
   Ref No `W2WH1`, Ac Code W2 SONI; issue line (no tag): ItCode ORG, Pcs 1, GrWt 10, Touch 92 -> NetWt 10, Fine 9.200,
   ItRate blank (a fine sale). Rate cut: Ac Fine Cr `4`, Conv % 99.50 (default on both), Convrt Rate `6400` -> 1gm Rate
   6432.16 and Ac Amt Dr **25,729.00** on both (4 x 6400 / 99.5 x 100, rounded); Tot Fine Dr 9.200, Tot Fine Cr 4.000,
   Os Fine 5.200; Net Amt Received 25,729. Save. Desktop 034/00003 (Print Menu, Exit -> 00004); web WHS/00013
   (`Saved voucher 00013`). [`WF-4-1-open-desk.png`](../evidence/workflow/WF-4-1-open-desk.png), [`WF-4-1f-desk.png`](../evidence/workflow/WF-4-1f-desk.png), [`WF-4-1g-desk.png`](../evidence/workflow/WF-4-1g-desk.png), [`WF-4-1h-desk.png`](../evidence/workflow/WF-4-1h-desk.png),
   [`WF-4-1-open-web.png`](../evidence/workflow/WF-4-1-open-web.png), [`WF-4-1-web.png`](../evidence/workflow/WF-4-1-web.png), [`WF-4-1b-web.png`](../evidence/workflow/WF-4-1b-web.png), [`WF-4-2-web.png`](../evidence/workflow/WF-4-2-web.png).
   My web script missed the Ref No box (its label is not `Ref No`), so web BILL_NO is blank: my slip, not a finding.
   Desktop item stock label showed `P = 0 G = -15.50 N = -15.50` for ORG untagged (negative loose stock, lab data).
2. Fine Jv (desktop Tran 2 > Fine Jv Entry, book 078; web `/txn/fine-jv`, FJV), Gold: row 1 DR FINE KASAR, It Desc
   `W2 FINE KASAR`, DrFine 2.000; row 2 CR W2 SONI, `W2 FINE RECD`, CrFine 2.000. Save. Desktop 078/00004, web FJV/00006
   (`Posted — Fine JV #6`). [`WF-4-3-desk.png`](../evidence/workflow/WF-4-3-desk.png), [`WF-4-4-desk.png`](../evidence/workflow/WF-4-4-desk.png), [`WF-4-3-web.png`](../evidence/workflow/WF-4-3-web.png), [`WF-4-4-web.png`](../evidence/workflow/WF-4-4-web.png).
   Enter walk equal: AcCode > Ac Name > It Desc > CrFine > DrFine, next row AcCode with CR preset (U264 holds).
3. Cash Received (desktop 001, web RCT, multi-line grid): W2 SONI, remark `W2 WH RECD`, Amount 25,729. Save. Desktop
   001/00006, web RCT/00007 (`Saved — Voucher #7 · total ₹25,729`). [`WF-4-5a-desk.png`](../evidence/workflow/WF-4-5a-desk.png), [`WF-4-5-desk.png`](../evidence/workflow/WF-4-5-desk.png),
   [`WF-4-6-desk.png`](../evidence/workflow/WF-4-6-desk.png), [`WF-4-5-2-web.png`](../evidence/workflow/WF-4-5-2-web.png), [`WF-4-5-3-web.png`](../evidence/workflow/WF-4-5-3-web.png), [`WF-4-5-4-web.png`](../evidence/workflow/WF-4-5-4-web.png).

#### Delta table (rows written by the chain)

| Row | Desktop | Web | Same? |
|---|---|---|---|
| RATE_CUT_DATA | DR_AMT 25729, CR_FINE 4, RATE_PAR G, FINE_RATE 6432.16, CONV_RATE 6400, CONV_PRC 99.5, SL_FINE 9.2, TOT_FINE_DR 9.2, TOT_FINE_CR 4, SL_NET_AMT = SL_TOT_AMT = SL_BILL_OS 25729, EMP_CODE 001, BILL_NO W2WH1 | same, BILL_NO blank (my script) | yes |
| RATE_CUT_ISU | ORG TAG_NO N, 1 / 10 / 10, touch 92, fine 9.2, KR_NET_WT 10, KR_FINE 10, VCH_TYPE WSALE, PR_CODE OR | same | yes |
| AC_DATA Wh Sales | party Dr 25729 SIGN + FINE_WT 4 FINE_RATE 6432.16 (key 01); sales Cr 25729 (02, desktop 00003 SALES GOLD A/C, web SALES); party SIGN - FINE_WT 9.2 (23) | same keys and values | yes |
| ROJ_MEL_DATA Wh Sales | 03 party Dr 25729 fine 4 rate 6432.16; 04 sales Cr 25729; 05 line ORG 1/10/10/92/9.2 SIGN - | same | yes |
| MAIN_STOCK | ORG N, TR S, `-` 1 pc 10 / 10, fine 9.2, KR_FINE 10, EMP 001 | same (ENTRY_TIME date only, B131 class) | yes |
| CONTRA_DATA Fine Jv | SR 1 W2 SONI CR 2 (LD 00098), SR 2 FINE KASAR DR 2 LDR_TYPE 1 | same order and values | yes |
| AC_DATA Fine Jv | 103 party SIGN + FINE_WT 2; 204 FINE KASAR SIGN - 2 | same | yes |
| ROJ_MEL_DATA Fine Jv | 01 party + 2, 02 FINE KASAR - 2 | same | yes |
| CASH_DATA / AC_DATA receipt | REC_AMT 25729; party Cr 25729 (101), cash Dr 25729 (102) | same | yes |
| ROJ_MEL_DATA receipt | AC_CODE party, LD_CODE cash | AC_CODE cash, LD_CODE party | recorded (Q3 lab note 4, `cashBankLegs.ts:366-368`) |
| Party W2 SONI total | Dr 25729 / Cr 25729 = **0.00**; fine Dr 9.2 / Cr 6 = **3.200 Dr** (4 legs) | same, 4 legs | yes |

#### Verdict chain 4
Books, fine and stock MATCH. The rate-cut arithmetic (Conv % 99.50, Convrt Rate 6400 -> 6432.16 -> 25,729) is equal.
Party ledger screens: see chain 6 Reports (chain 6 does not touch W2 SONI).

### Chain 5: Corrections

W1's vouchers used (see `WF-W1.md` "Vouchers left"). Order of the deletes on both apps: the order (while its sale
exists), then the sale (which has a return), then the purchase (whose tag was sold). Then one edit of my own receipt.

#### Steps
1. Delete the Sales Order that a sale adjusted. Desktop Sales Order, `<` -> 020/00004 (W1 KAPADIA, ORG 4 g, advance
   10,000; [`WF-5-1c-desk.png`](../evidence/workflow/WF-5-1c-desk.png)), Delete: `Are You Sure To Delete This Voucher now?` ([`WF-5-1d-desk.png`](../evidence/workflow/WF-5-1d-desk.png)) Yes ->
   `Delete Success.` ([`WF-5-1-desk.png`](../evidence/workflow/WF-5-1-desk.png)). Web Sales Order SOR, Voucher 00009, Load order ([`WF-5-1a-web.png`](../evidence/workflow/WF-5-1a-web.png)), Delete:
   browser confirm `Delete Sales Order #00009? This reverses its advance and removes the order.` -> refused, banner
   `sales order cannot be edited — it has already been issued, tagged, delivered, or adjusted` ([`WF-5-1-web.png`](../evidence/workflow/WF-5-1-web.png)),
   `DELETE /api/sales-orders/00009` 400. -> **W2-01**.
2. Delete the sale that has a return. Desktop Sales, book Gold Tax Invoice, `<` -> 026/00008 (the known NextImage box
   on load, answered Continue, [`WF-5-2c-desk.png`](../evidence/workflow/WF-5-2c-desk.png); [`WF-5-2d-desk.png`](../evidence/workflow/WF-5-2d-desk.png)), Delete: `Are You Sure To Delete This Voucher
   now?` ([`WF-5-2e-desk.png`](../evidence/workflow/WF-5-2e-desk.png)) Yes -> `Delete Success.` ([`WF-5-2-desk.png`](../evidence/workflow/WF-5-2-desk.png)). Web Sales, book SL, Voucher 00018, Load
   ([`WF-5-2a-web.png`](../evidence/workflow/WF-5-2a-web.png)), Delete: `Are You Sure To Delete This Voucher now?` -> alert `Delete Success.` ([`WF-5-2-web.png`](../evidence/workflow/WF-5-2-web.png)).
   Neither app refuses (desktop source `TR_SALE.cs:16299-16390` has no return check).
3. Delete the purchase whose tag was sold. Desktop Purchase, book Gold Purchase Tax, `<` -> 041/00010
   ([`WF-5-3b-desk.png`](../evidence/workflow/WF-5-3b-desk.png)), Delete: at once `You Cant Delete This Voucher Because  Tag Use in Sales Transection....`
   ([`WF-5-3-desk.png`](../evidence/workflow/WF-5-3-desk.png), no Yes/No first). Web Purchase 041, Voucher 00022, Load ([`WF-5-3a-web.png`](../evidence/workflow/WF-5-3a-web.png)), Delete: first
   `Are You Sure To Delete This Voucher now?`, Yes, then banner `You Cant Delete This Voucher Because Tag Use in Sales
   Transection....` ([`WF-5-3-web.png`](../evidence/workflow/WF-5-3-web.png)), `DELETE /api/purchases/00022` 400. Same refusal; the order of the two boxes
   differs (W2-03, low).
4. Edit: my Cash Received (desktop 001/00006 via `<`, web RCT/00007 via Previous voucher), Amount 25,729 -> 25,000,
   Save. Desktop [`WF-5-4a-desk.png`](../evidence/workflow/WF-5-4a-desk.png), [`WF-5-4b-desk.png`](../evidence/workflow/WF-5-4b-desk.png), [`WF-5-4-desk.png`](../evidence/workflow/WF-5-4-desk.png) (Print Menu, Exit -> 00007); web
   [`WF-5-4-5-web.png`](../evidence/workflow/WF-5-4-5-web.png) (reloaded voucher), [`WF-5-4b-web.png`](../evidence/workflow/WF-5-4b-web.png), [`WF-5-4-web.png`](../evidence/workflow/WF-5-4-web.png) (`Saved — Voucher #7`, PUT 200). Both:
   CASH_DATA REC_AMT 25000, AC_DATA party Cr 25000 / cash Dr 25000 (same keys 101/102). W2 SONI now 729.00 Dr, fine
   3.200 Dr on both. Web note: the multi-line receipt reopens in the one-party layout (Multi-line unticked); the edit
   works there.

#### Delta table (what each app leaves behind, SQL after the deletes)

| Item | Desktop | Web | Same? |
|---|---|---|---|
| Order 020/00004 / SOR/00009 | gone: SL_ORD_DATA/DETL, AC_DATA 2, ROJ_MEL 1, SL_ORD_ADJ `+` 10000 deleted; DELETE_DATA 1 row (SLORD, VCH_VAL_CR 10000) | kept (refused): all rows as before, SL_ORD_ADJ `+` 10000 | **no** -> W2-01 |
| Sale 026/00008 / SL/00018 | SL_DATA, SL_DETL, AC_DATA 7, ROJ_MEL 6, MAIN_STOCK 2, TAX_DATA 2, BILL_OS 1, SL_ORD_ADJ `-` 10000 all gone; DELETE_DATA 3 rows (header Dr 55694 Cr 16600; lines 24032, 30040) | same rows gone (AC_DATA 8 = D10 per-line sales legs); DELETE_DATA the same 3 rows | yes |
| Linked URD 043/00003 / 043/00007 | PR_DATA, PR_DETL, AC_DATA 2, ROJ_MEL 1 gone; **no DELETE_DATA row** | gone (and its MAIN_STOCK row, B260); **2 DELETE_DATA rows** (GLURD, VCH_VAL_CR 9600) | DELETE_DATA differs -> W2-02 |
| Return 046/00006 / SRT/00010 (of the deleted sale) | stays: SL_DATA ISU_NO 00008 / ISU_DBCD 026 (orphan), AC_DATA party Cr 24032 / sales Dr, MAIN_STOCK ORG00014 `+` 4 g | stays the same way (ISU_NO 00018 / SL) | yes (both leave the orphan return) |
| Tags after | ORG00012 0 (sold on 026/00007), ORG00013 1 pc 5 g, **ORG00014 2 pcs 8 g** (the sale's `-` gone, purchase-tag `+` and return `+` remain), ORG00015 2 pcs 5 g (back in stock) | ORG100032 0, ORG100033 1/5, **ORG100034 2/8**, ORG100035 2/5 | yes (both double-count the returned tag) |
| BILL_OS of W1 KAPADIA | 026/00007 43318 only | SL/00017 43318 only | yes |
| Purchase 041/00010 / 041/00022 | refused, all rows kept | refused, all rows kept | yes |
| W1 KAPADIA balance | Dr 43318 / Cr 151087 = **107,769 Cr** (4 legs) | Dr 43318 / Cr 161087 = **117,769 Cr** (5 legs) | **no**: 10,000 = the order advance (W2-01) |
| Receipt edit | REC_AMT 25000, legs 25000 | same | yes |

#### Verdict chain 5
Sale delete and purchase refusal MATCH (same rows left behind, same orphan return and double-counted tag on both).
The order delete DIFFERS: the Lite desktop deletes an adjusted order, the web refuses (W2-01, party balance 10,000
apart). The URD purchase deleted with the sale leaves DELETE_DATA rows only on the web (W2-02, low). Purchase refusal
comes after the Yes/No on the web, before it on the desktop (W2-03, low).

### Chain 6: Day end

#### Steps
1. Contra (desktop Tran 1 > Contra Entry, book 017; web `/txn/contra`, CON): row 1 DR BANK A/C (desktop 00075, web
   BANK), It Desc `W2 CASH TO BANK`, Enter over CrAmt, DrAmt 20,000; row 2 CR CASH ON HAND (00001 / CASH), CrAmt 20,000.
   Save. Desktop 017/00005 ([`WF-6-0-desk.png`](../evidence/workflow/WF-6-0-desk.png), [`WF-6-1-desk.png`](../evidence/workflow/WF-6-1-desk.png), [`WF-6-2-desk.png`](../evidence/workflow/WF-6-2-desk.png)), web CON/00006 (`Contra posted —
   Voucher #6`, [`WF-6-1a-web.png`](../evidence/workflow/WF-6-1a-web.png), [`WF-6-1b-web.png`](../evidence/workflow/WF-6-1b-web.png), [`WF-6-1-web.png`](../evidence/workflow/WF-6-1-web.png), [`WF-6-2-web.png`](../evidence/workflow/WF-6-2-web.png)). Enter walk equal (Q3-05
   fixed: both stop on the CrAmt cell of a DR row). Lab incident: a Windows Update toast ("Your device will restart to
   update outside of active hours", buttons Restart now / OK) covered the desktop Save/Exit buttons
   ([`WF-6-1-desk.png`](../evidence/workflow/WF-6-1-desk.png)); saved with Alt+S and dismissed the toast with its own X, never Restart now ([`WF-6-2c-desk.png`](../evidence/workflow/WF-6-2c-desk.png)).
2. Stock Adjust of a broken piece (desktop Other > Stock Adjust, book 063; web `/txn/stock-adjust`, SAJ): TagNo
   ORG00013 / ORG100033 (W1's approval-returned tag, 1 pc 5 g) Enter: row fills ItCode ORG, Counter 001, Sign `-`,
   1 / 5.000 / 5.000, Fine 5.000, cursor to row 2 TagNo on both (U266 holds). Save. Desktop 063/00003
   ([`WF-6-3b-desk.png`](../evidence/workflow/WF-6-3b-desk.png), [`WF-6-3a-desk.png`](../evidence/workflow/WF-6-3a-desk.png), [`WF-6-3-desk.png`](../evidence/workflow/WF-6-3-desk.png)), web SAJ/00006 (`Saved voucher 00006`, [`WF-6-3a-web.png`](../evidence/workflow/WF-6-3a-web.png),
   [`WF-6-3-web.png`](../evidence/workflow/WF-6-3-web.png)).
3. Tag Cancel (desktop Other > Tag Cancel, 016; web `/txn/tag-cancel`, TGC): TagNo ORG00015 / ORG100035 (back in stock
   after the chain 5 sale delete, 2 pcs 5 g, labour 120 / 600) Enter, Save. Desktop 016/00003 ([`WF-6-4a-desk.png`](../evidence/workflow/WF-6-4a-desk.png),
   [`WF-6-4-desk.png`](../evidence/workflow/WF-6-4-desk.png)), web TGC/00007 (`Saved voucher 00007`, [`WF-6-4a-web.png`](../evidence/workflow/WF-6-4a-web.png), [`WF-6-4-web.png`](../evidence/workflow/WF-6-4-web.png)).
4. Reports (own desktop tabs Cash Bank 33, Ledger Report 34, Stock Report 35, each closed with Exit; the other lane's
   Ledger Report 1 untouched):
   - Cash Bank, CASH ON HAND, 21/12 to 21/12: desktop [`WF-6-5a-desk.png`](../evidence/workflow/WF-6-5a-desk.png) (opens with the system date 21/12/2026, typed
     21/12/2023), [`WF-6-5-desk.png`](../evidence/workflow/WF-6-5-desk.png); web [`WF-6-5-web.png`](../evidence/workflow/WF-6-5-web.png). BANK A/C: [`WF-6-6-desk.png`](../evidence/workflow/WF-6-6-desk.png), [`WF-6-6-web.png`](../evidence/workflow/WF-6-6-web.png).
   - Ledger Report: W2 SONI summary row ([`WF-6-7b-desk.png`](../evidence/workflow/WF-6-7b-desk.png): Dr 729.00, DrGold 3.200) and detail ([`WF-6-7-desk.png`](../evidence/workflow/WF-6-7-desk.png)),
     web Ledger Detail 100225 ([`WF-6-L-party-w2-web.png`](../evidence/workflow/WF-6-L-party-w2-web.png)); W1 KAPADIA ([`WF-6-8-desk.png`](../evidence/workflow/WF-6-8-desk.png), [`WF-6-L-party-w1-web.png`](../evidence/workflow/WF-6-L-party-w1-web.png));
     sales account 21/12 ([`WF-6-9-desk.png`](../evidence/workflow/WF-6-9-desk.png), [`WF-6-L-sales-web.png`](../evidence/workflow/WF-6-L-sales-web.png)); web cash and bank ledgers [`WF-6-L-cash-web.png`](../evidence/workflow/WF-6-L-cash-web.png),
     [`WF-6-L-bank-web.png`](../evidence/workflow/WF-6-L-bank-web.png).
   - Stock Report, Item, ORG, 21/12 to 21/12: [`WF-6-10-desk.png`](../evidence/workflow/WF-6-10-desk.png), [`WF-6-10-web.png`](../evidence/workflow/WF-6-10-web.png) (same columns OpPcs ... ClWt).
   - Day book: the Lite menus of both apps have no Rojmel / day-book screen (desktop Reports ribbon, web
     `lib/liteMenus.ts:41-50`); ROJ_MEL_DATA of the day compared by SQL.

#### Delta table

| Row / report | Desktop | Web | Same? |
|---|---|---|---|
| CONTRA_DATA | SR 1 CASH CR 20000 (LD 00075), SR 2 BANK DR 20000 LDR_TYPE 1, INOUT_TYPE O | same rows, INOUT_TYPE I | follows the book's direction |
| AC_DATA contra | cash Cr 20000 (101), bank Dr 20000 (202) | **none** (web book CON is BOOK_INOUT `I`) | recorded: C3-15, `desktop-adaptations.md` "Ledger legs follow the book's direction" (book 017 is `O` on the desktop); not re-filed |
| ROJ_MEL_DATA contra | 01 cash Cr 20000, 02 bank Dr 20000 | same | yes |
| Stock Adjust MAIN_STOCK / BAR_CAN_DETL | ORG00013 TR O `-` 1 / 5 / 5 fine 5, TBL 001, LBR 120 / 600, VCH_TYPE STKAD | same, VCH_TYPE **STADJ** | values yes; VCH_TYPE is the book's BOOK_SNAME (desktop book 063 `STKAD`, web seed SAJ `STADJ`): web seed data, not code |
| Tag Cancel MAIN_STOCK / BAR_CAN_DETL | ORG00015 TR O `-` 2 / 5 / 5 fine 5, LBR 600, TGCAN, INOUT O, ENTRY_TYPE T | same | yes |
| AC_DATA / ROJ_MEL of the two stock vouchers | none | none | yes |
| BAR_CAN_DATA | one header each | same | yes |
| VCH_SRNO of the tags | 100312000015 / 17 | 53 / 55 | serial format (web per-tag serial), seen before, not filed |
| Cash Bank CASH, day | Op 37,920 Cr; receipts W1 5,062 and W2 25,000 Dr; Contra 20,000 Cr; close 27,858 Cr | Op 1,11,703 Dr; ... W1 5,062, W2 25,000, **W1 order 10,000 still there**, **no contra row**; close 1,43,125 Dr | delta of my chain: desktop +25,000 -20,000; web +25,000 only (contra recorded C3-15); W1 order row = W2-01 |
| Cash Bank BANK, day | Op 27,060 Dr + Contra 20,000 Dr = 47,060 Dr | Op 32,105 Dr, no movement | contra recorded (C3-15) |
| Ledger W2 SONI | 4 rows: Wh Sales Dr 25,729 / Cr Gold 4.000; Wh Sales Dr Gold 9.200; Fine Jv Cr Gold 2.000; Cash Rec Cr 25,000; total 729.00 Dr, 3.200 Dr gold | the same 4 rows, balances (-25,729.00 Dr, 4.000 Cr, -5.200 Dr, -3.200 Dr, -729.00 Dr) and totals 729.00 Dr / 3.200 Dr | yes (book column shows each app's book name: `Wh Sales` / `WH SALES`, `Cash Rec...` / `RECEIPT`) |
| Ledger W1 KAPADIA | 107,769 Cr (Purchase, Sale 00007, Return, Cash Rec) | 117,769 Cr (+ SALES ORDER 00009 10,000 Cr) | **no** (W2-01) |
| Ledger SALES, day | Wh Sales W2 SONI 25,729 Cr among the day's rows | same row WH SALES 00013 W2 SONI 25,729 Cr | yes for my rows |
| Stock Report ORG, day | 8 / 25 op; In 5 / 18; Ou 8 / 31; Sl 2 / 17; Cl 9 / 23 | other lanes' rows on 21/12/2026 too (In 10 / 37.5, Ou 14 / 61, Sl 11 / 53) | absolute totals not comparable (different data); my rows (Wh Sales S 1/10, Stock Adjust O 1/5, Tag Cancel O 2/5, deleted sale gone) are equal in MAIN_STOCK |
| Day book (ROJ_MEL_DATA of the chain's books on the day) | 001 2 rows Cr 30062; 017 2 rows 20000/20000; 026 3; 034 3 (25729); 041 4; 046 2; 078 2 | RCT, CON, SL, WHS, 041, SRT, FJV the same counts and sums, **plus SOR 1 row Cr 10000** | yes except W2-01 |

#### Verdict chain 6
Contra, Stock Adjust, Tag Cancel rows MATCH (stock and day book). The cash and bank books differ by the contra
because the web demo company's Contra book is Inward (recorded C3-15, not re-filed). Party, sales and stock reports
match for the chain's rows; the W1 KAPADIA ledger and the cash book still carry the order that the desktop deleted
(W2-01).

### Findings

#### W2-01 [B] Sales Order delete — the Lite desktop deletes an order already adjusted in a sale; the web refuses it (and says "cannot be edited")
- Severity: high (books differ after the same operator action: the desktop removes the 10,000 advance from the party
  and the cash book, the web keeps it; the operator cannot do on the web what the desktop allows)
- Scenario (exact, repeatable): W1's chain 3 data: Sales Order with an untagged line (ORG 1 pc 4 g, rate 5888, labour
  120/g, total 24,032) and cash advance 10,000 (desktop 020/00004, web SOR/00009), then a sale that adjusted the
  advance through Ord No (desktop 026/00008, web SL/00018; SL_ORD_ADJ `-` 10,000). Open Sales Order, load that order
  (desktop `<`, web Voucher 00009 + Load order), press Delete, answer Yes.
- Desktop (expected): `Are You Sure To Delete This Voucher now?` (Yes/No) -> Yes -> `Delete Success.`
  ([`WF-5-1c-desk.png`](../evidence/workflow/WF-5-1c-desk.png), [`WF-5-1d-desk.png`](../evidence/workflow/WF-5-1d-desk.png), [`WF-5-1-desk.png`](../evidence/workflow/WF-5-1-desk.png)). Rows: SL_ORD_DATA, SL_ORD_DETL, AC_DATA (party Cr / cash
  Dr 10,000), ROJ_MEL_DATA and the order's own SL_ORD_ADJ `+` row are deleted; DELETE_DATA gets one row (SLORD,
  VCH_VAL_CR 10000). The sale's SL_ORD_ADJ `-` row is left (it went with the sale delete later). Source
  `unified/src/csharp/DataCareNext/TR_SALE_ORD.cs:9654-9695`: the only delete refusal is for a **tagged** line
  (col 70 `Y`) whose tag is in SL_DETL (`You Cant Delete This Order Because  This Tag ... Sales With  Book = ...`,
  :9690); an untagged order adjusted by a sale is not checked; then the confirm (:9696) and the deletes (:9700-9745).
  Same in NextDm (`csharp_nextdm/.../TR_SALE_ORD.cs`, same text at :9690).
- Web (actual): browser confirm `Delete Sales Order #00009? This reverses its advance and removes the order.`, then
  banner `sales order cannot be edited — it has already been issued, tagged, delivered, or adjusted`, `DELETE
  /api/sales-orders/00009` 400 ([`WF-5-1a-web.png`](../evidence/workflow/WF-5-1a-web.png), [`WF-5-1-web.png`](../evidence/workflow/WF-5-1-web.png)); every row stays. Code:
  `web/apps/api/src/modules/sales/salesOrder.ts:1943` calls `assertOrderUnconsumedTx` (:1639-1670), which blocks on any
  SL_ORD_ADJ row with ORD_SIGN `<> '+'` (the sale's adjustment) and on TAG_SALE / TAG_GEN / DESIGN_ISU; the confirm text
  is `web/apps/web/app/(app)/txn/sales-order/page.tsx:451`.
- Evidence: the screenshots above; SQL after the step: desktop `SELECT COUNT(*) FROM SL_ORD_DATA WHERE CO_BOOK='020'
  AND VCH_NO='00004'` = 0, DELETE_DATA 1 row; web SL_ORD_DATA SOR/00009 = 1, SL_ORD_ADJ `+` 10000 kept. W1 KAPADIA:
  desktop Dr 43,318 / Cr 151,087 = 107,769 Cr ([`WF-6-8-desk.png`](../evidence/workflow/WF-6-8-desk.png)), web 117,769 Cr ([`WF-6-L-party-w1-web.png`](../evidence/workflow/WF-6-L-party-w1-web.png)); cash book
  day: the web still lists `Sales Order 00009 W1 KAPADIA 10,000.00` ([`WF-6-5-web.png`](../evidence/workflow/WF-6-5-web.png)), the desktop does not
  ([`WF-6-5-desk.png`](../evidence/workflow/WF-6-5-desk.png)).
- Edition check: Sales Order is a Lite Tran 1 menu; `BtnDelete_Click` has no edition branch.
- Needed: Delete on a Sales Order follows the desktop: refuse only when a tagged line's tag was sold (the desktop text
  with tag, book, voucher and Sr No), otherwise ask `Are You Sure To Delete This Voucher now?` and delete the order's
  rows (SL_ORD_DATA / DETL / IDTL, AC_DATA, ROJ_MEL_DATA, the order's own SL_ORD_ADJ rows, UPI_DATA, SL_PR_DETL, the
  linked PR rows) and write the DELETE_DATA row, leaving the adjusting sale untouched. If the owner prefers the web's
  stricter guard (it avoids an orphan `-` adjustment on the sale), record it in `desktop-adaptations.md` and at least
  word the refusal for a delete (it now says "cannot be edited"). Why: the advance and the cash book must move the same
  way on both apps when an operator removes a wrong order.
- Fix hint: `salesOrder.ts` delete path (`deleteSalesOrder`, :1943): do not call the edit guard
  `assertOrderUnconsumedTx` on delete, keep `orderTags.assertOrderTagsNotSoldTx`; confirm text in
  `sales-order/page.tsx:451`.
- How to verify: the same chain (order with cash advance, sale adjusting it, untagged line), delete the order: `Are You
  Sure To Delete This Voucher now?`, Yes, `Delete Success.`; SL_ORD_DATA 0 rows, AC_DATA of the order 0 rows, DELETE_DATA
  1 row; party ledger loses the 10,000 Cr; a tagged order whose tag was sold still refuses with the desktop text.
- Plan check: not covered by B212 / B220 (Order Cancel), U263 (Order Cancel help), Q1 Sales Order rows or any open
  row on `origin/main` LITE-FINISH-PLAN.md; `desktop-adaptations.md` has no order-delete entry. New.

#### W2-02 [B] Sales delete — the linked URD old-gold purchase is deleted with the sale; the web also writes two DELETE_DATA rows for it, the desktop none
- Severity: low (audit rows only; books and stock equal)
- Scenario: W1's sale with old gold (desktop 026/00008 + URD 043/00003, web SL/00018 + 043/00007), Sales, load the
  bill, Delete, Yes.
- Desktop (expected): DELETE_DATA gets the sale's 3 rows (header Dr 55694 Cr 16600; lines 24032, 30040) and **no** row
  for 043/00003, whose PR_DATA, PR_DETL, PR_IDTL, MAIN_STOCK, AC_DATA, ROJ_MEL_DATA and TEMP_BOOK_DATA are just
  deleted. Source `TR_SALE.cs:16345-16364` (loop over `PR_DATA WHERE SL_BILL_NO = ...`: DELETE statements only; the
  DELETE_DATA inserts at :16320-16322 cover the sale book only).
- Web (actual): the same sale rows and the URD rows are removed, and DELETE_DATA also gets 2 rows for 043/00007
  (VCH_TYPE GLURD, BOOK_NAME Gold URD Purchase, VCH_VAL_CR 9600, SR_NO 0 and 1). Code: the linked-purchase delete in
  `web/apps/api/src/modules/purchase/linkedSale.ts` / `purchase.ts:2400-2420` (the standalone purchase delete's
  DELETE_DATA insert reused for the linked one).
- Evidence: [`WF-5-2-desk.png`](../evidence/workflow/WF-5-2-desk.png), [`WF-5-2-web.png`](../evidence/workflow/WF-5-2-web.png); SQL `SELECT CO_BOOK,VCH_NO,SR_NO,VCH_TYPE,VCH_VAL_CR FROM DELETE_DATA
  WHERE CO_BOOK='043' AND VCH_NO='00003'` (desktop 0 rows) vs web `043`/`00007` (2 rows).
- Edition check: Lite Sales with Old Gold Amt (T book) creates the 043 entry; no edition branch in the delete.
- Needed: when a sale is deleted, its linked URD purchase is removed without DELETE_DATA rows of its own (only the
  sale's rows), as the desktop. Why: the deleted-voucher list (DELETE_DATA) would show a URD purchase deletion the
  operator never made on the desktop; small audit difference.
- How to verify: delete a sale with old gold: DELETE_DATA rows only for the sale book.
- Plan check: B26 (URD link replay) and B260 (URD stock) do not cover the delete audit rows. New.

#### W2-03 [U] Purchase delete of a voucher whose tag was used — the web asks Yes/No first and refuses after; the desktop refuses at once
- Severity: low (same result, one needless question)
- Scenario: Purchase, book 041 Gold Purchase Tax, load W1's 041/00010 / 041/00022 (tag ORG00012 / ORG100032 sold),
  Delete.
- Desktop (expected): straight `You Cant Delete This Voucher Because  Tag Use in Sales Transection....` (OK only), no
  Yes/No ([`WF-5-3-desk.png`](../evidence/workflow/WF-5-3-desk.png)). Source `TR_PURC.cs:13845-13850`: the MAIN_STOCK `ITM_SIGN = '-'` check of the voucher's
  tags runs before the confirm at :13859.
- Web (actual): `Are You Sure To Delete This Voucher now?` first; after Yes the same refusal text in the banner
  ([`WF-5-3a-web.png`](../evidence/workflow/WF-5-3a-web.png), [`WF-5-3-web.png`](../evidence/workflow/WF-5-3-web.png)), `DELETE /api/purchases/00022` 400. The check lives only in the API
  (`purchase.ts:2382`, `assertPurchaseTagsUnconsumedTx` :1843-1885).
- Needed: check the voucher's tags before the confirm (e.g. a read of "tags used" with the loaded voucher, or a
  pre-check call) and show the refusal without the Yes/No. Why: the operator answers a question for a delete that
  cannot happen.
- How to verify: the same voucher, Delete: the refusal shows at once, no Yes/No.
- Plan check: no plan row on the purchase delete order of messages. New.

### Coverage

- Known rows re-checked: U264 (Fine Jv Ac Name stop, Contra CrAmt then DrAmt) PASS; U266 (Stock Adjust / Tag Cancel
  typed tag: Sign `-`, next row) PASS; Q3-05 (Contra CrAmt stop) now equal; B219 / C2-15 (Wh Sales Employee 001 and Conv %
  99.50 saved) PASS; B260 still open (W1-01: the deleted sale's URD 043/00007 had a MAIN_STOCK row on the web only);
  C3-15 Contra book direction: recorded, reproduces (no AC_DATA on the web, cash and bank books differ); B131 class
  ENTRY_TIME on web MAIN_STOCK (date only) seen again.
- Reports run on both screens: Cash Bank (cash, bank), Ledger Report (W2 SONI summary + detail, W1 KAPADIA, sales
  account), Stock Report (Item, ORG). Web cash and bank ledgers only on the web (desktop cash/bank shown by Cash Bank).
  Not run: Tag Stock, Gst Report, Sales/Purchase reports, Order Report (W1 covered them; my chains add no GST or order).
- Not compared: prints (Print Menu answered Exit on every desktop save); desktop Wh Sales / Fine Jv print.
- Lab notes: desktop dates were typed with Home, Shift+End, Backspace then digits (typing over the date does nothing).
  The NextImage box appeared once (loading Sales 026/00008), answered Continue. Windows Update toast once (see chain 6).
  The desktop Cash Bank form has its own Delete button (not touched).

### Vouchers left / deleted

| App | Created (kept) | Deleted |
|---|---|---|
| Desktop (2023-24, 21/12/2023) | party W2 SONI 000216; Wh Sales 034/00003; Fine Jv 078/00004; Cash Received 001/00006 (edited to 25,000); Contra 017/00005; Stock Adjust 063/00003 (W1's tag ORG00013); Tag Cancel 016/00003 (W1's tag ORG00015) | W1's Sales Order 020/00004; W1's Sales 026/00008 with its URD 043/00003. Refused, kept: W1's Purchase 041/00010 |
| Web (2026-27, 21/12/2026) | party W2 SONI 100225; Wh Sales WHS/00013; Fine Jv FJV/00006; Receipt RCT/00007 (edited to 25,000); Contra CON/00006; Stock Adjust SAJ/00006 (ORG100033); Tag Cancel TGC/00007 (ORG100035) | W1's Sales SL/00018 with its URD 043/00007. Refused, kept: W1's Sales Order SOR/00009 (W2-01), Purchase 041/00022 |

Left behind on both by the sale delete: W1's Sales Return (desktop 046/00006, web SRT/00010) still points to the
deleted bill, and its tag (ORG00014 / ORG100034) counts 2 pcs 8 g in stock.
