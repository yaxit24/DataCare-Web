# Win(2) desktop-vs-web comparison, batch 12, C8 data parity: one shop day on both apps (Claude tester)

Lite desktop NextDm (Jul 2025, window `01 - DATACARE SOFTECH - 2023-2024 - ABC - L`) against web `main` 1b7f9b08, 2 Dec 2026; each finding re-read against the desktop source and `origin/main` e304cd4b. One shop day was typed through the real screens of both apps (two parties, one item, one tag, ten vouchers), then every voucher's rows and the day's reports were read side by side. Desktop date 01/12/2023, web date 02/12/2026 (same day; the web stores it as `2026-12-01T18:30:00`). Six differences were reported; five are accepted here (B228-B231 new, the rest extend existing rows) and one part is not confirmed (C8-04 KR columns).

## The day

Setup: party `C8 KUMAR` (Gujarat, GSTIN 24AAAPK1234C1Z5, Local) desktop `000209` / web `100210`; party `C8 SHAH` (Maharashtra, Inter state) desktop `000210` / web `100211`; item `C8GLD` (OR / FGL, HSN 7113, GMS, Per Gram Wise, labour 450); one tag (design D8, size 8, 1 pc, Gr 10, Net 10, labour 450 G) desktop `ORG00006`, web `ORG100002`.

| # | Voucher | Desktop book/no | Web book/no | Numbers |
|---|---|---|---|---|
| 1 | Sales, tag, rate 6,000, labour 450/g, GST 3%, cash | 026/00005 | SL/00006 | Net 64,500, tax 1,935, total 66,435 on both |
| 2 | Sales, untagged 5 g, discount 250, cash 20,000 + card 12,960 | 026/00006 | SL/00007 | Net 32,250, disc 250, tax 960, total 32,960 on both |
| 3 | Purchase from C8 SHAH, ref C8P1, 100 g, touch 92, rate 6,000, labour 100/g, IGST | 041/00007 | 041/00008 | Net 562,000, IGST 16,860, total 578,860 on both |
| 4 | Purchase Return to C8 SHAH, 10 g, touch 92, rate 6,000 | 048/00003 | PRT/00004 | 55,200 on both |
| 5 | Sales Return of sale 1 (whole bill import) | 046/00004 | SRT/00004 | desktop 64,500 untaxed; web 66,435 with GST 1,935 (B211) |
| 6 | Approval Isu then Approval Rtn of the tag to C8 KUMAR | 018/00002, 019/00002 | TUR/00004, TRR/00003 | 1 tag, 10 g, fine 10 on both; amount 81,043 desktop, 4,500 web |
| 7 | Cash Received 10,000 from C8 KUMAR | 001/00004 | RCT/00004 | 10,000 on both |
| 8 | Bank Payment 5,000 to C8 SHAH | 010/00003 | BKP/00003 | 5,000 on both |
| 9 | Contra cash to bank 5,000 | 017/00003 | CON/00002 | desktop posts Dr BANK / Cr CASH; web no AC_DATA rows (C3-15) |
| 10 | Fine Jv: C8 KUMAR Dr 2.500, C8 SHAH Cr 2.500 | 078/00002 | FJV/00003 | 2.500 on both |

## Reconciliation

| Check | Desktop | Web | Result |
|---|---|---|---|
| Sales 1 SL_DATA, AC_DATA (5 legs), ROJ_MEL, TAX_DATA, BILL_OS | 64,500 / 1,935 / 66,435 | same | equal |
| Sales 2 SL_DATA, AC_DATA (9 legs) | 32,250 / 250 / 960 / 32,960, card 12,960 | same amounts | equal; `CARD_AC` differs (C8-02) |
| Sales 2 TAX_DATA NET_AMT | 32,250 | 32,000 | known B128 |
| Purchase PR_DATA, AC_DATA, ROJ_MEL, TAX_DATA | 562,000 / 16,860 / 578,860 | same | equal |
| Purchase MAIN_STOCK | 0 rows | 1 row, +100 g, fine 92 | C8-01 |
| Purchase Return PR_DATA, AC_DATA, ROJ_MEL | 55,200 | same | equal |
| Purchase Return MAIN_STOCK KR_*, PR_DETL item columns | KR 10 / 92 / 9.2 | 0 | C8-05 |
| Sales Return net / tax / total | 64,500 / 0 / 64,500 | 64,500 / 1,935 / 66,435 | known B211 |
| Approval Isu/Rtn tag, pcs, gross, net, fine | 1 tag, 10 g, 10 | same | equal |
| Approval ITM_RATE / ITM_AMT / NET_AMT | 7,654.30 / 76,543 / 81,043 | 0 / 0 / 4,500 | C8-04 |
| Cash Received, Bank Payment, Fine Jv | CASH_DATA, AC_DATA, ROJ_MEL, fine rows | same | equal |
| Contra CONTRA_DATA, ROJ_MEL | 2 rows 5,000 | same | equal; AC_DATA known C3-15 |
| Ledr Report C8 KUMAR (amount / fine) | Cr 74,500.00 / Dr gold 2.500 | Cr 76,435.00 / Dr gold 2.500 | 1,935 = 3% of 64,500 = B211; fine equal |
| Ledr Report C8 SHAH | Cr 5,18,660.00 / Cr gold 2.500 | same | equal |
| Cash Bank, cash rows of the day | Dr 96,435, Cr 5,000 (contra) | Dr 96,435, no contra row | 5,000 = C3-15 |
| Stock Report C8GLD (Pr / In / Ou / Sl / Cl) | 10.000 / 20.000 / 20.000 / 15.000 / -5.000 | 110.000 / 20.000 / 20.000 / 15.000 / 95.000 | C8-01 |
| Item fine of C8GLD (MAIN_STOCK, signed) | -4.2 | +87.8 | C8-01 (92) |
| Tag Stock `ORG00006` / `ORG100002` | 1 pc, 10.000, last movement GSRTN 00004 | 1 pc, 10.000, last movement TAGOP 00003 | tag equal; text known B214 |
| Gstr 1 B2B C8 KUMAR | 64,500 + 32,000 taxable | 64,500 + 31,750 | 250 = B128 |
| Gstr 1 HSN 7113 | taxable 96,500.00 (from the two B2B rows) | 96,750.00 | 250 / 3.75 = B128 |
| Gstr 1 CDNR | no row | C8 KUMAR 66,435 | B211 |
| Day book / Rojmel report | not in the Lite desktop menu | "not part of the Lite edition" | n/a on both |

### C8-01 Purchase, plain line: the desktop adds no stock for the preset With Stock N, the web always writes a stock row (extends B130)

- Scenario: Purchase, book `Gold Purchase Tax` (041), party C8 SHAH, ref `C8P1`, item `C8GLD`, Enter through With Stock, Pcs 1, Gr 100, Net 100, touch 92, rate 6,000, L Rate 100, Save. Web: `/txn/purchase`, book 041, same values, Making/g 100.
- Desktop: the WthStk cell is preset `N` (`TR_PURC.cs:6508-6517`, every edition except registration one customer's registration; the column is visible, `:6267-6269`; it is hidden only in book OLD ITEM SALES; not a Lite or company setting). PR_DETL 041/00007 `WITH_STOCK N`; `Ac_Stock.Purc_Stk` (`Ac_Stock.cs:140`) copies only `WITH_STOCK = 'Y'` lines, so there is no MAIN_STOCK row. Stock Report C8GLD closes at -5.000 g, item fine -4.2.
- Web: PR_DETL 041/00008 `WITH_STOCK` null (`purchase.ts:866`), MAIN_STOCK 1 row +100 g, fine 92 (`purchase.ts:1214-1215`). Closing +95.000 g, fine +87.8. There is no With Stock cell.
- Needed: add the With Stock cell (default N), save it, and write the MAIN_STOCK row only for `Y`; a blank cell is `Y`, an untouched preset is `N`. Tagged lines keep their stock rows (G200). The lead should confirm with the owner that a plain web purchase then adds no stock by default.
- How to verify: repeat; MAIN_STOCK of the voucher has 0 rows, PR_DETL.WITH_STOCK is `N` on both, Stock Report Item C8GLD shows PrWt unchanged by the purchase; typing `Y` gives the row on both.
- Evidence: [`c8-p1-b-desk.png`](../evidence/C8/c8-p1-b-desk.png), [`c8-p1-c-desk.png`](../evidence/C8/c8-p1-c-desk.png), [`c8-p1-saved-desk.png`](../evidence/C8/c8-p1-saved-desk.png), [`c8-stk-item-desk.png`](../evidence/C8/c8-stk-item-desk.png), [`p1-filled-web.png`](../evidence/C2/p1-filled-web.png), [`p1-saved-web.png`](../evidence/C2/p1-saved-web.png), [`C8-rep-stock-item-web.png`](../evidence/C8/C8-rep-stock-item-web.png).

### C8-02 Sales: Card A/C is free text and an account code that is not in AC_MAST is posted (B228, extends U210)

- Scenario: Sales 026 / web `/txn/sales`, party C8 KUMAR, one untagged line, Discount 250, Card 12,960, Cash 20,000; desktop picks `CARD A/C` from the help after the card amount, web types `CARD A/C` in the Card A/c box of "Desktop settlement".
- Desktop: SL_DATA `CARD_AC 00040`; AC_DATA and ROJ_MEL_DATA legs on `00040` (exists in AC_MAST). Help lists BANK A/C 00075, CARD A/C 00040 (`TR_SALE.cs:15040-15045`, save `:15259`).
- Web: SL_DATA `CARD_AC = 'CARD A/C'`; AC_DATA and ROJ_MEL_DATA rows with `AC_CODE = 'CARD A/C'`; no such AC_MAST row. `sales/page.tsx:997` is a plain box, `sales.ts:1615-1616` only checks non-empty, `sales.ts:1455` stores it as typed. `xyz` would also be accepted.
- Needed: the box becomes a picker (U210) and Save refuses a card (and cheque bank) account that is not an AC_MAST code.
- How to verify: type `xyz` and Save: refused; pick `CARD A/C`: AC_DATA, ROJ_MEL_DATA, SL_DATA carry the picked code and the ledger report lists the amount.
- Evidence: [`c8-s2-cardhelp-desk.png`](../evidence/C8/c8-s2-cardhelp-desk.png), [`c8-s2-saved-desk.png`](../evidence/C8/c8-s2-saved-desk.png), [`s2-ready-top-web.png`](../evidence/C8/s2-ready-top-web.png), [`s2-saved-web.png`](../evidence/C1/s2-saved-web.png).

### C8-03 Sales and Sales Return of a tag: Design and Size are not carried (B229, extends B222)

- Scenario: tag `C8GLD` design D8 size 8; sell it (tag scan), then Sales Return of that bill by import.
- Desktop: SL_DETL 026/00005 and MAIN_STOCK TGSL `DESIGN_NO D8, ITM_SIZE 8` (pick `TR_SALE.cs:12514-12516`, save `:15402, :15404`, `Ac_Stock.cs:106`); SL_DETL_RTN 046/00004 and MAIN_STOCK GSRTN the same (`TR_SALE_RTN.cs:14342, :14350`).
- Web: the same four rows blank (`lib/lineRecalc.ts:397-402` copies net, gross, touch, rate only; `sales.ts:1171, :1173` write `''`; import `sale-return/page.tsx:342-350` maps neither; `salesReturn.ts:449-450` null).
- Needed: copy `DESIGN_NO`, `ITM_SIZE` from the tag on the pick and import them with the bill line; write them to SL_DETL, SL_DETL_RTN, MAIN_STOCK.
- How to verify: repeat; the four rows carry D8 and 8; Stock Report Design and Size tabs list the sold tag.
- Evidence: [`c8-s1-row-desk.png`](../evidence/C8/c8-s1-row-desk.png), [`s1-ready-items-web.png`](../evidence/C8/s1-ready-items-web.png), [`c8-sr-imported-desk.png`](../evidence/C8/c8-sr-imported-desk.png), [`sr-imported-web.png`](../evidence/C8/sr-imported-web.png).

### C8-04 Approval Isu: the tag pick does not take the day rate (extends B35 and B215)

- Scenario: tag `C8GLD` (10 g, labour 450 G, Mrp 0) in stock, day rate saved; Approval Isu to C8 KUMAR, TagNo, Save; Approval Rtn imports the issue.
- Desktop: with a tag Mrp of 0 and work type not R the pick reads `RATE_MAST.GR_RATE` of the item group on the voucher date and sets Rate = GR_RATE/10 for G (`TR_APR_ISU.cs:5071-5105`): ItRate 7,654.30, ItAmt 76,543.00, LbrAmt 4,500, APR_DETL NET_AMT 81,043; MAIN_STOCK APISU `ITM_RATE 7654.3, ITM_AMT 76543`.
- Web: ItRate 0, ItAmt 0, NetAmt 4,500 (TUR/00004, TRR/00003); no day-rate read in the approval module or form.
- Needed: share the Sales day-rate rule (B35) with Approval Isu so the row, APR_DETL, MAIN_STOCK and the Approval Rpt amount equal the desktop's.
- How to verify: repeat with the same tag; ITM_RATE 7654.3, ITM_AMT 76543, NET_AMT 81043 on both.
- Not confirmed: the lab saw KR_NET_WT and KR_FINE 0 on the desktop and 10 on the web. The source copies these two columns from the tag's BAR_DETL row (`TR_APR_ISU.cs:4859-4862, :5120-5124`) and both tags hold 10 / 10, so the web value matches the source; the desktop 0 is unexplained and needs a Lite re-run before any row is filed.
- Evidence: [`c8-ai-a-desk.png`](../evidence/C8/c8-ai-a-desk.png), [`c8-ar-loaded-desk.png`](../evidence/C8/c8-ar-loaded-desk.png), [`ai-ready-web.png`](../evidence/C8/ai-ready-web.png), [`ar-loaded-web.png`](../evidence/C8/ar-loaded-web.png).

### C8-05 Purchase Return of a typed line: stock-out KR_* and PR_DETL item columns (B230, extends B218)

- Scenario: Purchase Return Gold (048) / web `/txn/purchase-return`, party C8 SHAH, no tag, C8GLD 1 pc 10 g, touch 92, rate 6,000, Save.
- Desktop (`TR_KR_ISU.cs`): MAIN_STOCK `ISR_NO 1, KR_NWT 10, KR_TOUCH 92, KR_FINE 9.2` (`Ac_Stock.cs:325-331`); PR_DETL `ENTRY_TYPE P` (`:5160`), `IT_DESC C8 GOLD ORNAMENT` (`:5187`), `IT_TYPE G`, `RATE_TYPE G` (`:5209-5210`), `WITH_STOCK Y` (`:5212`); PR_DATA `MOBILE` (`:5089`).
- Web: MAIN_STOCK PRT/00004 `ISR_NO 0, KR_NWT 0, KR_TOUCH 0, KR_FINE 0`; PR_DETL `ENTRY_TYPE R` (`purchaseReturn.ts:434`), IT_DESC, IT_TYPE, RATE_TYPE blank, WITH_STOCK null (`:468-474`); MOBILE blank. Money rows equal.
- Needed: write the KR_* and ISR_NO of the stock-out row as above, default the item columns from ITEM_MAST, `ENTRY_TYPE P`, `WITH_STOCK Y`, party mobile.
- How to verify: repeat; PR_DETL and MAIN_STOCK equal the desktop's on these columns.
- Evidence: [`c8-pr-d-desk.png`](../evidence/C8/c8-pr-d-desk.png), [`c8-pr-saved-desk.png`](../evidence/C8/c8-pr-saved-desk.png), [`c8pr-filled-web.png`](../evidence/C8/c8pr-filled-web.png), [`c8pr-saved-web.png`](../evidence/C8/c8pr-saved-web.png).

### C8-06 Sales: TAG_GWT and TAG_NWT of an untagged line are 0 on the web (B231)

- Scenario: sale 2 (untagged C8GLD, 5 g).
- Desktop: SL_DETL 026/00006 `TAG_GWT 5, TAG_NWT 5`; a blank tag cell copies gross and net (`TR_SALE.cs:15409-15417`).
- Web: SL/00007 `TAG_GWT 0, TAG_NWT 0` (`sales.ts:1146-1153`; its comment describes a customer database with 0 on 142 of 143 untagged lines, which the source and the Lite row contradict).
- Needed: copy gross and net into the two columns for a line without a tag.
- How to verify: sell an untagged 5 g line; SL_DETL TAG_GWT 5, TAG_NWT 5.
- Not filed: ITM_CGST_AMT, ITM_SGST_AMT and TAX_PRC (web 483.75 / 483.75 / 3, desktop 0 / 0 / 0). The web writes the CGST and SGST halves on purpose for the e-invoice reports (`sales.ts:1129-1130`); no money effect.
- Evidence: [`c8-s2-ready-desk.png`](../evidence/C8/c8-s2-ready-desk.png), [`s2-ready-top-web.png`](../evidence/C8/s2-ready-top-web.png).

## Known rows seen

B211 (return taxed on the web; the whole 1,935 of the KUMAR ledger difference), B222 / B223 / B43 (SL_DETL_RTN columns, return day-book rows), B214 (no BAR_DETL row from the return), B120 (LBR_TYPE G / N), B213 (PR_CODE, RATE_TYPE, ITM_REMARK, TBL_CODE), B27 (MAIN_STOCK SR_NO), B128 (TAX_DATA NET_AMT 32,250 / 32,000, IT_TAX_AMT, IT_DISC_AMT, Gstr 1 250), B35 (tag scan priced 0 on Sales), B115 (Approval Rtn takes no party), G108 (EMP_CODE), C3-15 / B108 (Contra books inward, no AC_DATA), B124 (tag number prefix), B226, C7-03, U201.

## Not covered

Edit and delete of any voucher; print of any voucher; the desktop Gstr 1 HSN and B2CS sections (derived from the two B2B rows); Approval Rpt and Sales Report screens; the purchase With Stock `Y` path on the desktop (source only); the Ref No on the web purchase return; the cheque Bank A/C box; the desktop KR_* of Approval Isu (C8-04, unexplained); the company has no state, so the GST type came from the party type on both apps.
