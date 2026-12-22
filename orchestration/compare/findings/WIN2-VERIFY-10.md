# Win(2) fix verification, round 9 + desktop answers 14-23 (22 Dec 2026)

Lab web built from `main` **08fb1a4c** (contains #538 #540 #542 #546 since round 8's ef898c6f). Lanes: V16 (whole
vouchers on the web at 1366x768: screen, saved rows, ledger, stock, print view) and D5 (the Mac's desktop questions on
issue #480, live Lite NextDm + source). Earlier rounds: [7](WIN2-VERIFY-8.md), [8](WIN2-VERIFY-9.md).

## Summary

- **V16:** Sales (#540), Sales Order (#542), Purchase / Purchase Return / Cash-Bank (#546) **PASS** on screen, rows,
  ledger and stock; U293 and U294 (V15-02 / V15-03) PASS. Sales Return (#538) PASS except the MRP decision (B267).
  New: B267, G210 (medium), U295, U296, U297 (low). Not filed (need a decision): the bill print has no UPI line;
  "Taxable Value" where the rpt says "Net Amount :"; order print puts stone pieces under Size.
- **D5 (desktop):** an order number is reused after a delete (MAX+1) and the sale's kept `-` row then counts against
  the new order (the web reuse matches); F1 in the Purchase party help creates a party; a sold tag's weight edit on the
  purchase is accepted (phantom stock); cash party 00045 keeps the full bill in Cash with the card on top (B268); Lite
  returns write no TAX_DATA so Gstr 3 shows neither; Sales Reg counts the bill once per item line (fact only, the web
  keeps once per bill by decision); master prints blocked (no .rpt on the install); labels: BarPrint10 prints skipped
  blanks first, BarPrint13 interleaves by SR_NO, many stones do not grow the label.

## Decisions recorded on #480 for D4 (round 8) answers

So nobody files these again:

| Ledger ID | Desktop behaviour (D4) | Decision |
|---|---|---|
| SRT-131 | Sales Return MRP tag saves ITM_MRP 0, LBR_AMT = MRP | **copied** (web to follow, B267) |
| PRT-104 | Purchase Rtn import drops the money of every line after the first (`CommPassTotal(R)` ignores R) | **desktop defect**, not copied: the web computes every line |
| SOR-121 | Sales Order LType K: LbrRate becomes 0 after LbrAmt (divides by 1000 twice) | **desktop defect**, not copied: the web keeps the rate |
| PUR-284 | Purchase bill Print (not View) prints closing balance 0.00 | **desktop defect**, not copied: the web prints the real balance |

## New plan rows

- [ ] B267 | **Sales Return: a given line with an MRP saves ITM_MRP = MRP and LBR_AMT 0; the decision is to copy the desktop (ITM_MRP 0, LBR_AMT = MRP)** (V16-03, SRT-131 decision on #480): desktop D4 Q3 measured return 046/00007 ITM_MRP 0, LBR_AMT 25000, NET_AMT 25000 (`TR_SALE_RTN.cs:7029-7060`, :9073, :14967); web SRT/00012 saves ITM_MRP 25000, LBR_AMT 0 (`saleReturnIssued.ts:189`, still ASK-WIN). 
- [ ] B268 | **Sales, cash party 00045 with card or cheque: the web takes the card off Cash; the desktop keeps Cash at the full bill and posts the card on top** (D5 Q17): desktop 026/00010 total 6180, card 1000: CASH_AMT 6180, CARD_AMT 1000, BILL_OS -1000; legs card 00040 Dr 1000 / 00045 Cr 1000 and cash 00001 Dr 6180 / 00045 Cr 6180 (`TR_SALE.cs:19379-19383`, NextDm :19142-19150: Total - old metal - order - kasar - UPI, card and cheque not subtracted); web cash 4283 after card 2000 (V16 SL/00023). 
- [ ] G210 | **Purchase cash party: web company has no 00050 CASH PURCHASE A/C and the code recognises only the literal '00050', so the cash-party purchase rules never apply** (V16-04): desktop chart has 00050; web `purchase.ts:605`, `purchasePrint.ts:207`, `purchase/page.tsx:412`; seed or map the counterpart and recognise it like `isWalkInAccount`. 
- [ ] U295 | **Sales print: the cash party (WALKIN) bill shows Ledger Opening / Closing Bal; the desktop suppresses them for the cash party** (V16-02): `saleSettlement.ts:39` checks only '00045' instead of `isWalkInAccount`; desktop suppression in SalesBillA4Gst `@OpAmtCrDr` for 00045 (D5 Q22). 
- [ ] U296 | **Sales reopen: stone rows show an empty ItName; the desktop fills it from ITEM_MAST** (V16-01): `TR_SALE.cs:14670`. 
- [ ] U297 | **Bank Payment / Receipt single line: on reopen the Clearing date shows blank although CLR_DATE is stored** (V16-05): desktop shows it (`TR_CASH.cs:2821`); a web resave keeps the stored date. 

## Lane V16 (web whole vouchers)

## VERIFY-V16 (Win(2) whole-voucher verification, round 9, lane V16; web main 08fb1a4c, company 01, location 01, year 2026-27, 1366x768)

Scope: whole vouchers per family as the Mac asked (screen, saved rows, AC_DATA legs + Ledger report, MAIN_STOCK / tags, print),
for #538 Sales Return, #540 Sales (+ Purchase, the closed #539 content merged in #540), #542 Sales Order, #546 Cash/Bank +
Purchase (+ V15-02 / V15-03). Desktop side from the findings on file (D2, D3, D4, VERIFY-V14/V15, WF-W1/W2) and the source
(`unified/src/csharp/DataCareNext/`, Jun 2026; NextDm line numbers where said); desktop re-runs stated per row.
Test data: party `V16 RAMESH` (web 100229, Party master `Data Are Saved.`), tags from Only Tag Entry TGN 00006:
ORG100045 (ORG 5 g, LType G, LbrRate 100), ORG100046 (ORG 4 g, Mrp 25000, no labour), ORG100047 (ORG 3 g, LbrRate 150).
Drivers: `lanes\V16\` (`sl16.mjs`, `sl16b.mjs`, `sl16edit.mjs`, `sr16.mjs`, `sredit.mjs`, `pr.mjs`, `del.mjs`, `vq.cjs` =
read-only row dump). No row created through API/SQL; SQL only to read.

| ID | Fixing PR | Verdict | What was checked (steps, values, rows) | Evidence |
|---|---|---|---|---|
| Sales (SL) rich bill: tag + stone + loose line, Disc %, cash / card / UPI | #540 (a8b9bafe) | PASS (rows, ledger, stock); 2 low screen/print notes (V16-01, V16-02) | Sales SL (sl16.mjs) V16 RAMESH, Ref V16S1. L1 TagNo `ORG100045` Enter: Item ORG, Pcs 1, Gross 5, Making/g 100 from the tag; Enter walk Item > Print Name > Design > Size > HuId > Pcs > Gross > **Stone ItCode** (D4 Q1 order) `SN` Enter (ItName STONE) > Pcs 2 > Weight 0.5 > Con% 0.2 > P/W > Rate 1000 > ItAmt **500** > NetAmt 500 > next stone > Net Wt: row Ls Wt **0.100** (= 0.5 x 0.2), Net Wt **4.9**, Oth Amt **500** (TR_SALE.cs:8556-8640: col 19 = Weight x Con%, col 13 = sum, col 14 = Gr - Ls, col 29 = stone NetAmt); Rate 6000 -> Tot 30,400 (4.9 x 6000 + 5 x 100 + 500). L2 blank Tag Enter > Item ORG, Gross 2, Rate 6000 (no RATE_MAST row for 22/12/2026 or the bill date: the day rate stays blank, as SAL-092's source when no rate exists), Making/g 120 -> 12,240. Settlement fields: **Disc % 10 -> Discount 74** (= labour total 740 x 10 %, TR_SALE.cs:19193-19196), Tax 3% 1,276.98 (on 42,566), Total 43,843; Cash 10,000, Card 5,000 + Card A/c BANK, UPI row BANK 2,000 (the UPI ₹ box alone is refused: `a UPI amount needs its UPI rows (account and amount)`), Balance Due 26,843. Save `Saved — Voucher #21`. SL_DATA DISC_PRC 10, DISC_AMT 74, TAX 1,276.98, TOT 43,843, CASH 10,000, CARD 5,000, UPI_AMT 2,000, BILL_OS 26,843, LBR_AMT 740, OTH_AMT 500. SL_DETL SR1 TAG ORG100045 GWT 5 / OTH_WT 0.100 / NWT 4.900, LBR G 100 / 500, OTH 500, ITM_AMT 29,400, NET 30,400, IT_DISC_AMT 52.76; SR2 TAG N 2 g, 120 / 240, NET 12,240, IT_DISC_AMT 21.24. SL_IDTL SR1/ISR1 SN 2 pcs, 0.500, CON 0.2, CON_WT 0.100, RATE 1000, AMT 500. AC_DATA (same keys as desktop 026/00008 and 026/00004, ITM_TYPE A book = per-line `07` legs, Ac_Ledr.cs:90): 01 party Dr 43,917 (= total + discount, desktop 01 = 412 + 100), 07 SALES Cr 30,400 + 12,240, 09 GST Cr 1,276.98, 17/18 card, 25/26 cash, 33/34 discount Cr party / Dr DISCOUNT 74, 36/37 UPI 2,000. MAIN_STOCK two `-` rows (tag ORG100045 4.900 net; loose 2.000). BILL_OS_DATA 43,843 / rec 17,000. TAX_DATA SGST/CGST 638.49 with DISC_AMT 74. **Edit-save** (sl16edit.mjs): reopens with every figure and the stone row, Disc % 10; Disc % -> 5 gives Discount **37**, Tax 1,278.09, Total 43,881; Description `V16 EDIT`; `Saved — Voucher #21` (PUT 200): SL_DATA DISC_AMT 37 / TOT 43,881, legs 01 Dr 43,918, 33/34 37, **REMARK_DATA `V16 EDIT`** written (none before, as Ac_Tax.cs:743-751 writes only a non-empty description). **Print** (Print, popup SalesBillA4Gst): `ORG100045 - GOLD ORNAMETNS`, 5.000 / 4.900 / 6,000 / 29,400 / Other Charg 1,000 / 30,400, stone sub-line STONE 2 / 0.500 / 1,000 / 500, `N - GOLD ORNAMETNS` (the report's @ItemName prints TAG_NO 'N' too), Discount -74, CGST/SGST 638.49, Grand Total 43,843, Cash 10,000, Card 5,000, Bill Outstanding 26,843, Ledger Opening 0.00 Dr / Closing 26,843.00 Dr. | [`V16-slprobe-web.png`](../evidence/verify/V16-slprobe-web.png), [`V16-sl1-filled-web.png`](../evidence/verify/V16-sl1-filled-web.png), [`V16-sl1-saved-web.png`](../evidence/verify/V16-sl1-saved-web.png), [`V16-sl1-edit-web.png`](../evidence/verify/V16-sl1-edit-web.png), [`V16-sl1-edit-saved-web.png`](../evidence/verify/V16-sl1-edit-saved-web.png), [`V16-sl1-print-web.png`](../evidence/verify/V16-sl1-print-web.png), desktop [`D4-s2-before-save.png`](../evidence/desktop/D4-s2-before-save.png) |
| Sales: credit note, cheque, card (party V16 RAMESH) | #540 | PASS | Sales SL (sl16b.mjs) Ref V16S2, TagNo `ORG100047` (3 g, Making/g 150 from the tag), Rate 6000 -> 18,450, Tax 553.50, Total 19,004. `+ Credit note`, F1 in Credit Note No: help `PartyName AcCode VchNo OrderDt CrntAmt AdjAmt` = `V16 RAMESH 100229 00012 22/12/2026 5400 0` (only this party's open return, SAL-146), pick -> amount **5400** filled (SAL-147). Card 2,000 (BANK), Cheque 1,000 (Cheque Bank A/c BANK), Cash 3,000: Balance Due **7,604**. `Saved — Voucher #22`. SL_DATA CASH 3,000, CARD 2,000, CHQ 1,000, CRNT_ADJ_AMT 5,400, BILL_OS 7,604; **CRNT_DATA** CRNT_NO 00012, CRNT_LC 01, CRNT_YRCD 2026-2027, CRNT_DBCD SRT, CRNT_AC_CODE 100229, 5,400 (SAL-148 key); BILL_OS_DATA 19,004 / rec 11,400; AC_DATA 01 party Dr 19,004, 07 SALES Cr 18,450, 09 GST 553.50, 15/16 cheque 1,000, 17/18 card 2,000, 25/26 cash 3,000 (no credit-note leg: return and sale are the same party). | [`V16-sl2-crnhelp-web.png`](../evidence/verify/V16-sl2-crnhelp-web.png), [`V16-sl2-filled-web.png`](../evidence/verify/V16-sl2-filled-web.png), [`V16-sl2-saved-web.png`](../evidence/verify/V16-sl2-saved-web.png) |
| Sales: cash party (web WALKIN = desktop 00045) with card; delete | #540 | PASS (recorded adaptation); print: V16-02 | Sales SL Ref V16S3, party `WALKIN`, loose ORG 1 g / 6000 / Making 100 = 6,100, Tax 183, Total 6,283: **Cash fills 6,283 by itself** (SAL-507, TR_SALE.cs BILL_TOTAL cash party); Card 2,000 + BANK -> **Cash 4,283** (web change WP-FX4: card comes off the cash party's cash; recorded in desktop-adaptations.md, not a difference), Balance Due 0. `Saved — Voucher #23`. SL_DATA CASH 4,283 / CARD 2,000, **no BILL_OS_DATA row** (SAL-578), AC_DATA 01 WALKIN Dr 6,283, 07 6,100, 09 183, 17/18 2,000, 25/26 4,283. Print: Cash Amount 4,283, Card 2,000, Bill Outstanding 0.00, but `Ledger Opening Bal : 0.00 Dr` / `Closing 0.00 Dr` printed (V16-02). **Delete** (Load 00023, Delete): `Are You Sure To Delete This Voucher now?` Yes, `Delete Success.`; SL_DATA / SL_DETL / AC_DATA / MAIN_STOCK 0 rows, DELETE_DATA header (6,283) + line (ItCode / ORG TagNo / N, fine 1.000). | [`V16-sl3-filled-web.png`](../evidence/verify/V16-sl3-filled-web.png), [`V16-sl3-saved-web.png`](../evidence/verify/V16-sl3-saved-web.png), [`V16-sl3-print-web.png`](../evidence/verify/V16-sl3-print-web.png), [`V16-sl3-dela-web.png`](../evidence/verify/V16-sl3-dela-web.png), [`V16-sl3-del-web.png`](../evidence/verify/V16-sl3-del-web.png) |
| Sales Return: F1 bill picker of a sale with stones, received stones, narration, exchange with an MRP tag | #538 (ce28d09f) | PASS for picker / stones / narration / ledger / stock; **FAIL for the MRP-as-labour decision (V16-03)** | Sales Return SRT (sr16.mjs) Vch 00012, party 100229, Orig Book `SL — Sales`, Orig Bill No 00021, Item row 1 **F1**: help `TagNo ItName ItmGwt ItmNwt Rate LbrRate` with the two lines of SL/00021 (ORG100045 5.000 / 4.900 / 6000 / 100, N 2.000 / 2.000 / 6000 / 120); pick ORG100045 -> received row ORG / ORG100045 / GOLD ORNAMETNS, 5.000 / Oth 0.100 / 4.900, Rate 6000, ItAmt 29,400, LType G, LRate 100, LAmt 500, OthAmt 500, Tot / Net 30,400, **its stone row SN STONE 2 / 0.5 / 0.2 / 1000 / 500 in the received stone grid** (SRT-059). Top grid (Items Given) TagNo `ORG100046` Enter: ORG, GOLD ORNAMETNS, 1, 4 / 4; Enter walk ItCode > ItName > Design > Size > HmId > GrWt > stone ItCode > NetWt > ItRate > ItAmt > LType > LbrRate > **LbrAmt (blank)** > OthAmt > row 2; total row NetAmt 25,000. Narration `V16 RTN NARR`. Footer Net Amt 5,400 (payment), Ac Cr 30,400 / Ac Dr 25,000, balance 26,881 Dr -> 21,481 Dr. Alt+S `Return saved — Voucher #12`. SL_DATA SRT/00012 NET 25,000, RTN_NET 30,400, RTN_TOT 5,400, RTN_BILL_OS 5,400, ISU_NO 00021 / SL / 2026-2027, **VCH_DESC `V16 RTN NARR` + REMARK_DATA** row. SL_DETL_RTN ORG100045 as the sale line (LBR G 100 / 500, OTH 500, NET 30,400, TAG_LBR 100 / 500, TAG_OTH 500). **BAR_IDTL** SN 2 / 0.500 / 0.2 / 0.100 / 1000 / 500 for ORG100045 (received stones go to BAR_IDTL as TR_SALE_RTN.cs:13167; given stones to SL_IDTL :12987). AC_DATA 01/02+SR party Cr / SALES Dr 30,400, 10/11 party Dr / SALES Cr 25,000 (B43 keys). MAIN_STOCK ORG100046 `-` 4.000 (TR_TYPE O, NET 25,000), ORG100045 `+` 5.000 / 4.900 (I). **Given MRP line: SL_DETL ITM_MRP 25000, LBR_RATE 0, LBR_AMT 0, NET 25,000** - desktop (D4 Q3, 046/00007): ITM_MRP 0, LBR_AMT 25000, NET 25000 -> V16-03. **Edit-save** (sredit.mjs): reopens both grids, LType G, amounts and the received stone (with ItName STONE); narration -> `V16 RTN EDIT`, `Return saved — Voucher #12` (PUT 200): rows unchanged, REMARK_DATA replaced. **Print** (Print > Print Menu Original/Duplicate/Triplicate > View): `Issue Item 1 ORG100046 - GOLD ORNAMETNS 1 4.000 4.000 Lbr Rate 0.00 Lbr Amt 0.00 Oth 0.00 Net 25,000.00`, `Received Item 2 ORG100045 ... 100.00 500.00 500.00 30,400.00`, `Vch Desc : V16 RTN NARR`, Amt Bal 26,881.00 Dr, Os Bal 21,481.00 Dr, Total 30,400 / 25,000, Bill Oustanding 5,400. Not deleted (its note is used by SL/00022). | [`V16-srt-f1-web.png`](../evidence/verify/V16-srt-f1-web.png), [`V16-srt-given-tag-web.png`](../evidence/verify/V16-srt-given-tag-web.png), [`V16-srt-filled-web.png`](../evidence/verify/V16-srt-filled-web.png), [`V16-srt-saved-web.png`](../evidence/verify/V16-srt-saved-web.png), [`V16-srt-edit-web.png`](../evidence/verify/V16-srt-edit-web.png), [`V16-srt-print-menu-web.png`](../evidence/verify/V16-srt-print-menu-web.png), [`V16-srt-print-web.png`](../evidence/verify/V16-srt-print-web.png), desktop [`D4-s7-srt-tag.png`](../evidence/desktop/D4-s7-srt-tag.png), [`D4-s7-srt-rowend.png`](../evidence/desktop/D4-s7-srt-rowend.png) |
| Sales Order: stones, tag line, advance cash + card, edit-save, print, delete of an order holding a tag | #542 (08fb1a4c) | PASS | Sales Order SOR (so16.mjs) Ref V16O1, V16 RAMESH. L1 ItCode ORG, Pcs 1, GrWt 3, Enter -> **stone grid ItCode** `SN` Pcs 2 / Weight 0.5 / Con% 0.2 / Rate 1000 -> ItAmt 500 -> back on the item: **LsWt 0.100, NetWt 2.900, OthAmt 500** (stones reach the item row), ItRate 6000 -> ItAmt 17,400, LType G, LbrRate 100 -> LbrAmt 300 (gross 3 x 100), TotAmt 18,200. L2 Tag `ORG100045` Enter: ORG, 1 / 5 / **Less 0.1 / Net 4.9 and its stone row SN 2 / 0.5 / 0.2 / 1000 / 500 brought from the tag**, LType G, LbrRate 100, LbrAmt 500, Oth 500, Tot 1,000. Upi / Cash Amt 2,000, Order details Card 1,000 + Card A/c BANK. Alt+S `Sales order #10 saved — total ₹19,200`. SL_ORD_DATA NET / TOT 19,200, ADV 3,000, CASH 2,000, CARD 1,000; SL_ORD_DETL SR1 TAG N 3 / 0.100 / 2.900, 6000 / 17,400, G 100 / 300, OTH 500, NET 18,200, RATE_FIX Y, **ORD_REC_AMT 2,843.75**; SR2 ORG100045 VCH_SRNO 70, NET 1,000, **ORD_REC_AMT 156.25** (advance spread by NET, B220); SL_ORD_IDTL both stones (CON_WT 0.100, KR_CON_WT 0.100); SL_ORD_ADJ `+` 3,000; AC_DATA 01/02 party Cr / CASH Dr 2,000 (`CASH - V16 RAMESH`), 05/06 party Cr / BANK Dr 1,000 (`CARD - V16 RAMESH`); no MAIN_STOCK. **Print** (Load order, Print: popup OrderBill): ORIGINAL, Vch No 00010, both lines with STONE sub-lines (2 / 0.5), Net Amount 19,200, Cash 2,000, Card 1,000, Total Advance 3,000, Rupees NINETEEN THOUSAND TWO HUNDRED, Ledger Opening Bal `-34485 Dr`, Closing `-31485 Dr` (debit printed negative with Dr as the desktop passes SUM(CR-DR), D4 Q8 / PUR-285). **Edit-save** (soedit.mjs): reloads both lines and stones; Ref -> V16O1E, Upi / Cash 2,000 -> 2,500: `Sales order #10 updated — total ₹19,200` (PUT 200): ADV 3,500, ORD_REC_AMT 3,317.71 / 182.29, ADJ 3,500, legs 2,500 / 1,000. **Delete** (Load, Delete): `Are You Sure To Delete This Voucher now?` Yes, **`Delete Success.`** (DELETE 200) although line 2 holds tag ORG100045 (not reserved, the default): SL_ORD_DATA / DETL / IDTL / ADJ / AC_DATA 0 rows, DELETE_DATA `Cash/Bank/Card/Ogl/Osl-2500/0/1000/0/0 OG :0 OS :0`. SOR-121 (K labour) not re-run: recorded decision (web keeps the rate). | [`V16-so-open-web.png`](../evidence/verify/V16-so-open-web.png), [`V16-so1-filled-web.png`](../evidence/verify/V16-so1-filled-web.png), [`V16-so1-saved-web.png`](../evidence/verify/V16-so1-saved-web.png), [`V16-so1-print-web.png`](../evidence/verify/V16-so1-print-web.png), [`V16-so1-edit-loaded-web.png`](../evidence/verify/V16-so1-edit-loaded-web.png), [`V16-so1-edit-saved-web.png`](../evidence/verify/V16-so1-edit-saved-web.png), [`V16-so1-dela-web.png`](../evidence/verify/V16-so1-dela-web.png), [`V16-so1-del-web.png`](../evidence/verify/V16-so1-del-web.png) |
| Purchase (PR, ITM_TYPE A): stone in the line, type O item, Disc %, cash + cheque, GST register, edit-save, print, delete | #540 (the #539 content, a8b9bafe) | PASS (rows, ledger, stock, register); cash party: **BLOCKED / V16-04** | Purchase PR (pur16.mjs) Ref V16P1, V16 RAMESH. L1 ORG: ItName GOLD ORNAMETNS, **WthStk N by default** (B260) -> typed Y, Pcs 1, Gross 10, Enter -> Oth Wt -> Net Wt (the stone grid sits under the lines with a line selector: PUR-055 recorded WEB-CHANGE), Touch 92, Rate 6000, L Rate 120 -> L Amt 1,200. Stones for item line `1 — ORG`: ItCode SN, Pcs 2, Weight 0.5, Con% 0.2, Rate 1000 -> ItAmt 500, ConWt 0.1, ItType O -> **line Oth Wt 0.1, Net 9.9, Fine 9.108, Oth Amt 500**, Metal Amt 54,648 (fine x rate), Tot 56,348. L2 **SN (type O)** STONE, 5 pcs, 1 g, Rate 500 -> 500 (PUR-042: type O can be bought). Net 56,848; **Disc % 10 -> 120.00** (labour total 1,200, TR_PURC BILL_TOTAL); Tax 1,705.44 = 3 % of 56,848: the desktop works the tax out only when the net changes (`if (OldNetAmt != Net)`, TR_PURC.cs BILL_TOTAL), so a Disc % typed after the lines leaves the tax on the full net - the web does the same; Total 58,433. Cash 5,000, Cheque 2,000: Alt+S first refused `Please Select Bank Account And Try Because Chq Rec Amt <> 0......`, Bank A/c (cheque/upi) BANK, `Saved — Voucher #1`. PR_DATA DISC_PRC 10 / DISC 120, TAX 1,705.44, TOT 58,433, CASH 5,000, CHQ 2,000, BILL_OS 51,433, BANK_AC BANK. PR_DETL SR1 ORG 10 / OTH 0.100 / 9.900, touch 92, fine 9.108, 6000 / 54,648, G 120 / 1,200, OTH 500, NET 56,348, WITH_STOCK Y; SR2 SN IT_TYPE O, 5 / 1.000, 500, WITH_STOCK N. **PR_IDTL** SN 2 / 0.500 / 0.2 / CON_WT 0.100 / 1000 / 500. AC_DATA 01 party Cr 58,553 (total + discount), `08` per line PURCHASE Dr 56,348 / **OTHPURC Dr 500** (type O line), 12 GSTINPUT Dr 1,705.44, 27/28 party Dr / DISCOUNT Cr 120, 18/19 BANK 2,000, 22/23 CASH 5,000. MAIN_STOCK one `+` row (ORG 10 / 9.900 / fine 9.108; the N line stays out). **TAX_DATA** (GST register) SGST + CGST 852.72 each, DISC_AMT 120, row 1 TOT 57,933 (other amount left out, Ac_Tax.cs:122, as #539 says) / row 2 58,433. **Edit-save** (puredit.mjs): reopens Disc % 10 / 120; Disc % 5 -> **60.00**, tax stays 1,705.44 (net unchanged, as the desktop), Narration `V16 PUR EDIT`: `Saved — Voucher #1` (PUT 200): DISC 60, TOT 58,493, BILL_OS 51,493, REMARK_DATA `V16 PUR EDIT`, legs 27/28 60. **Print** (PurcBillA4Gst document of the screen): `Invoice No : -00001 / Ref No : V16P1` (@RefNo = BOOK_SR_NAME + "-" + VCH_NO; the web PR book has no BOOK_SR_NAME), lines GOLD ORNAMETNS 1 / 10.000 / 9.900 / 6,000 / 54,648 / Taxable 56,348 and STONE 5 / 1.000 / 500 / 500, line Other Charg blank and total Other Charg 1,700 (the report suppresses the line value by @LbrPrint 'N', purchasePrint.ts:37-38), Discount -120, CGST/SGST 852.72, Grand Total 58,433, Cash 5,000, Chq 2,000, Bill Outstanding 51,433. **Delete**: `Are You Sure To Delete This Voucher now?` Yes, `Delete Success.`: PR_DATA / DETL / IDTL / AC_DATA / MAIN_STOCK / its REMARK_DATA gone, DELETE_DATA header (Dr 7,000 / Cr 58,493) + 2 lines (fine 9.108 G, 1.000 O). **Cash party**: not testable - web company 01 has no account 00050 (nor 00045; the sale cash party is WALKIN) and the purchase code knows only the literal `00050` -> V16-04. | [`V16-pur1-grid-web.png`](../evidence/verify/V16-pur1-grid-web.png), [`V16-pur1-filled-web.png`](../evidence/verify/V16-pur1-filled-web.png), [`V16-pur1-saved-web.png`](../evidence/verify/V16-pur1-saved-web.png), [`V16-pur1-edit-web.png`](../evidence/verify/V16-pur1-edit-web.png), [`V16-pur1-print-web.png`](../evidence/verify/V16-pur1-print-web.png), [`V16-pur1-dela-web.png`](../evidence/verify/V16-pur1-dela-web.png), [`V16-pur1-del-web.png`](../evidence/verify/V16-pur1-del-web.png) |
| Purchase tag RATE_TYPE (#546) + Purchase Return import: V15-02 cursor, V15-03 ItName, PRT-104 | #546 (31037e39) | PASS | Purchase 041 (pur041.mjs) Ref V16P2: two ORG lines 1 / 3 g and 1 / 2 g, WthStk Y, 92 / 6000 / G 120 (16,920 + 11,280), and in the Tags grid ItCode ORG -> TagNo **ORG100048** auto, Counter 001, Pcs 1, GrWt 3: `Saved — Voucher #25` (NET 28,200, tax 846, total 29,046). **BAR_DETL ORG100048 RATE_TYPE `G`** (= ITEM_MAST ORG RATE_TYPE G; the web wrote P before #546). MAIN_STOCK: two loose `+` rows (3 g, 2 g) and the tag row `+` 3 g (SR 2), as Purc_Stk (Ac_Stock.cs:134-145: PR_DETL WITH_STOCK Y rows + BAR_DETL rows). Purchase Return PRT (prt.mjs): Orig year 2026-2027, book 041, voucher 00025, Enter, `All Item In This Voucher Import?` Yes -> **focus `Supplier account = 100229`** (V15-02 closed; TR_KR_ISU.cs:6909/:6914), rows show **ItName `GOLD ORNAMETNS`** (V15-03 closed), row 1 NetAmt 16,920 and **row 2 NetAmt 11,280** (PRT-104 recorded web change: every imported line is priced; desktop D4 Q5 dropped line 2's money). `Return saved — Voucher #10 · debited supplier ₹29,046`: PR_DETL both lines IT_DESC GOLD ORNAMETNS, PR_DATA NET 28,200 / TAX 846 (code 10), AC_DATA PURCHASE-side party Dr 29,046 / Cr 28,200 + 846, MAIN_STOCK two `-` rows (3 g, 2 g). The tag line of the purchase is not offered by the import (PR_DETL lines only). | [`V16-pur2-filled-web.png`](../evidence/verify/V16-pur2-filled-web.png), [`V16-pur2-saved-web.png`](../evidence/verify/V16-pur2-saved-web.png), [`V16-prt-imported-web.png`](../evidence/verify/V16-prt-imported-web.png), [`V16-prt-saved-web.png`](../evidence/verify/V16-prt-saved-web.png) |
| Cash / Bank (#546): payee, kasar only, cash limit blank/0, delete, print | #546 | PASS; 1 low screen finding (V16-05) | **Payee** Bank Payment single line (BKP 00006): Party 100229, Narration, Bank Name BANK -> Enter -> **Chq Ac Name = V16 RAMESH** filled, Chq No 111111, Clearing date 22/12/2026, Amount 1000: CASH_DATA CHQ_PRINT_NAME V16 RAMESH; AC_DATA party Dr / BANK Cr 1,000 (CHQ_NO 111111). Multi-line (bpm.mjs, BKP 00007): row 1 V16 RAMESH -> `Row chq ac name = V16 RAMESH`, row 2 V16 SURESH -> `V16 SURESH` (the box follows the row's party, TR_CASH.cs:2297-2300; saved per row from grid col 11, :3046): `Saved — Voucher #7 · total ₹1,500`, CHQ_PRINT_NAME V16 RAMESH / V16 SURESH. **Kasar only** (crk.mjs) Cash Received: Enter on an empty Amount stays on Amount (desktop the same, TR_CASH.cs:2305-2310), Kasar box 5, Alt+S `Saved — Voucher #8` (RCT 00008 REC 0, KASAR 5; AC_DATA party Cr 5 / KASAR Dr 5; TR_CASH.cs:3014). **Cash limit**: CO_SET.CASH_LIMIT 0 on both apps; Cash Received 250,000 saved without a refusal (`Saved — Voucher #9`; the web read blank as 200,000 before), then **deleted** (`Are You Sure To Delete This Voucher now?`, `Delete Success.`; CASH_DATA / AC_DATA 0 rows, DELETE_DATA 1). **Print Voucher** BKP 00006 > Print Menu Original/Duplicate/Triplicate > View: BANK PAYMENT ORIGINAL, Chq No 111111, Party V16 RAMESH, Amt Bal 34,485.00 Dr, Rs 1,000.00, ONE THOUSAND, Net Due Amount 35,485.00 Dr, Vch Desc V16 BP ONE. Reopened BKP 00006 shows **Clearing date `__/__/____`** although CASH_DATA.CLR_DATE is 22/12/2026 (V16-05); a resave keeps the stored date. Company type B refusal not tested (company setting). | [`V16-bp6-printa-web.png`](../evidence/verify/V16-bp6-printa-web.png), [`V16-bp6-print-menu-web.png`](../evidence/verify/V16-bp6-print-menu-web.png), [`V16-bp6-print-web.png`](../evidence/verify/V16-bp6-print-web.png), [`V16-bpm-open-web.png`](../evidence/verify/V16-bpm-open-web.png), [`V16-bpm-filled-web.png`](../evidence/verify/V16-bpm-filled-web.png), [`V16-bpm-saved-web.png`](../evidence/verify/V16-bpm-saved-web.png), [`V16-cr-kasar-filled-web.png`](../evidence/verify/V16-cr-kasar-filled-web.png), [`V16-cr-kasar-saved-web.png`](../evidence/verify/V16-cr-kasar-saved-web.png), [`V16-cr-limit-saved-web.png`](../evidence/verify/V16-cr-limit-saved-web.png), [`V16-cr-limit-dela-web.png`](../evidence/verify/V16-cr-limit-dela-web.png) |
| Ledger report (all V16 vouchers) | - | PASS | Account Ledger 01/04/2026-31/03/2027, summary row `V16 RAMESH 36,480.00` Dr, drill: SALES 00021 party Dr 43,918 then BANK 5,000 / CASH 10,000 / DISCOUNT 37 / BANK (UPI) 2,000 Cr (remark V16 EDIT), SALES RETURNE 00012 SALES A/C Cr 30,400 / Dr 25,000 (remark V16 RTN EDIT), SALES 00022 Dr 19,004, BANK 1,000 + 2,000, CASH 3,000 Cr, PURCHASE 00025 Cr 29,046, PURC RETURN 00010 Dr 29,046, BANK PAY 00006 Dr 1,000, RECEIPT 00008 KASAR 5 Cr, BANK PAY 00007 Dr 1,000; Total Cr 82,488 / Dr 1,18,968, closing **36,480.00 Dr** = SUM(AC_DATA) of the party. Deleted vouchers (SL 00023, SOR 00010, PR 00001, RCT 00009) are absent. | [`V16-ledger-drill-web.png`](../evidence/verify/V16-ledger-drill-web.png) |

##### V16-01 [U] Sales — a reopened bill shows the stone rows without their item name
- Severity: low (screen only; SL_IDTL keeps IT_CODE, the print shows STONE)
- Scenario: Sales SL/00021 (V16 RAMESH, tag ORG100045 with stone SN 2 / 0.5 / Con 0.2 / Rate 1000) saved; Voucher No 00021, Load.
- Desktop (expected): the reopen reads `SELECT A.*,B.IT_NAME FROM SL_IDTL AS A LEFT JOIN ITEM_MAST AS B ...` (`TR_SALE.cs:14670`) and fills the stone grid's ItName with ITEM_MAST.IT_NAME (`STONE`), as on entry.
- Web (actual): `Stone ItCode 1 = SN; Stone ItName 1 = ''` after Load (sl16edit.mjs), while entry showed `STONE`. The Sales Return reopen of the same stone (BAR_IDTL) shows ItName STONE, so it is the sale reopen path (`apps/api/src/modules/sales/saleResiduals.ts:507-560` per SAL-628, or the web mapping of the returned stone rows).
- Evidence: [`V16-sl1-edit-web.png`](../evidence/verify/V16-sl1-edit-web.png) (stone grid after Load), [`V16-sl1-filled-web.png`](../evidence/verify/V16-sl1-filled-web.png) (entry).
- Edition check: no edition branch in the stone grid reload.
- Needed: the reopened stone rows show the item name from ITEM_MAST. Why: the operator checks the stones before editing a bill.
- Fix hint: add IT_NAME (join ITEM_MAST) to the sale's SL_IDTL reopen rows, or look it up when the grid is filled.
- How to verify: the scenario; Stone ItName 1 = STONE after Load.
- Plan check: SAL-628 (reopen stones) is marked SAME but does not check the name; SAL-104 columns; new.
- Proposed plan row: `U2xx Sales: reopened bill's stone rows have no ItName (desktop TR_SALE.cs:14670 joins ITEM_MAST.IT_NAME) — V16-01, low`.

##### V16-02 [U] Sales print — the web cash party WALKIN gets Ledger Opening / Closing Bal lines; the desktop hides them for its cash party
- Severity: low (print only)
- Scenario: Sales SL, party `WALKIN` (the web's cash party, desktop 00045), loose ORG 1 g / 6000 / 100, Card 2,000 (BANK), Cash fills 4,283, Save (SL/00023), Print.
- Desktop (expected): SalesBillA4Gst suppresses `Ledger Opening Bal :` / `Ledger Closing Bal :` when `SL_DATA.AC_CODE = '00045'` (report file; B132 note "not for 00045"), and @Cashamt for 00045 is the bill less advance, old metal and kasar (`SalesBillA4Gst.xml:677-681`).
- Web (actual): the print shows `Ledger Opening Bal : 0.00 Dr`, `Ledger Closing Bal : 0.00 Dr` for WALKIN. `apps/api/src/modules/documents/saleSettlement.ts:39` keys the cash-party rules on the literal `'00045'` (`COUNTER_PARTY`), while the sale writer and screens treat both `00045` and `WALKIN` as the cash party (`apps/api/src/modules/masters/walkInParty.ts:9`, `sales.ts:1980`). (The printed Cash 4,283 + Card 2,000 is the recorded WP-FX4 adaptation and is consistent.)
- Evidence: [`V16-sl3-print-web.png`](../evidence/verify/V16-sl3-print-web.png); SL_DATA SL/00023 AC_CODE WALKIN (since deleted).
- Edition check: Lite sale book SL with SalesBillA4Gst.
- Needed: the print treats the web's walk-in account (isWalkInAccount) as the desktop's 00045: no Ledger Opening / Closing Bal lines. Why: a counter bill should not print a ledger balance for the shared cash account.
- Fix hint: use `isWalkInAccount` in `saleSettlement.ts` instead of `'00045'`.
- How to verify: the scenario; the bill has no Ledger Opening / Closing Bal lines.
- Plan check: B132 built the 00045 rule; it does not cover WALKIN. New.
- Proposed plan row: `B2xx Sales print: cash-party rules (no ledger balances, @Cashamt) keyed on '00045' only; the web cash party is WALKIN (saleSettlement.ts:39) — V16-02, low`.

##### V16-03 [B] Sales Return — an MRP tag given in the exchange still saves ITM_MRP and no labour; the Mac's decision is to copy the desktop's MRP-as-labour (not in this build)
- Severity: medium (same NET money and ledger; the saved line differs: ITM_MRP vs LBR_AMT, which reports and a later edit read differently)
- Scenario: tag ORG100046 (Only Tag Entry: ORG 4 g, Mrp 25000, no labour) in stock. Sales Return SRT, party V16 RAMESH, top grid (Items Given) TagNo `ORG100046` Enter, Enter through the row to the next TagNo; received row = F1 import of SL/00021 line ORG100045; Save (SRT/00012).
- Desktop (expected, measured D4 Q3 on 046/00007, tag ORG00016 Mrp 25000): screen LbrAmt **25000.00**, Net 25000; SL_DETL **ITM_MRP 0, LBR_RATE 0, LBR_AMT 25000, NET_AMT 25000** (LBR_TYPE G). CommPassTotal: Mrp != 0 -> NetAmt = Mrp, ItRate / ItAmt / LbrRate / OthAmt blanked, LbrAmt = NetAmt - OthAmt - ItAmt (`TR_SALE_RTN.cs:7029-7060`, NextDm :6958); the walk blanks hidden col 23 Mrp, saved as ITM_MRP 0 (`:14967`). Evidence [`D4-s7-srt-tag.png`](../evidence/desktop/D4-s7-srt-tag.png), [`D4-s7-srt-rowend.png`](../evidence/desktop/D4-s7-srt-rowend.png). The Mac decided to copy this (task brief).
- Web (actual): row LbrRate / **LbrAmt blank**, total NetAmt 25,000; SL_DETL SRT/00012 SR 1 **ITM_MRP 25000.00, LBR_RATE 0, LBR_AMT 0**, NET_AMT 25000; reopen and print show Lbr Amt 0.00 / Net 25,000. `apps/web/lib/saleReturnIssued.ts:189-211` (`issuedLinePreview`: `if (mrp !== 0) return { metal: 0, labour: 0, ... net: mrp }`); the ledger row SRT-131 is still `ASK-WIN` on 08fb1a4c and on origin/main e6616d56.
- Evidence: [`V16-srt-given-tag-web.png`](../evidence/verify/V16-srt-given-tag-web.png), [`V16-srt-filled-web.png`](../evidence/verify/V16-srt-filled-web.png), [`V16-srt-print-web.png`](../evidence/verify/V16-srt-print-web.png); SQL `SELECT "ITM_MRP","LBR_RATE","LBR_AMT","NET_AMT" FROM "SL_DETL" WHERE ... "CO_BOOK"='SRT' AND "VCH_NO"='00012'` -> 25000 / 0 / 0 / 25000.
- Edition check: Lite Sales Return (046 on the desktop, SRT on the web); no edition branch in CommPassTotal.
- Needed: as decided: a given (top-grid) line with an MRP saves ITM_MRP 0, LBR_RATE 0, LBR_AMT = MRP - OthAmt - ItAmt (25000), NET_AMT 25000, and the row shows LbrAmt 25000.00; the return print shows Lbr Amt 25,000. Why: the saved line must read as the desktop's (labour reports, Data Refresh replay, a later edit).
- Fix hint: `saleReturnIssued.ts issuedLinePreview` and the writer's issued-line mapping (`apps/api/src/modules/sales/salesReturn.ts`): move the MRP into labour and blank the MRP when the row is walked / saved.
- How to verify: the scenario; SL_DETL ITM_MRP 0, LBR_AMT 25000, NET 25000; screen LbrAmt 25000.00.
- Plan check: SRT-131 (ledger ASK-WIN; answered by D4 Q3); #538 did not change it. Not a regression.
- Proposed plan row: `B2xx Sales Return: given MRP line saves ITM_MRP and LBR_AMT 0; copy the desktop (ITM_MRP 0, LBR_AMT = MRP, D4 Q3) as decided — SRT-131, V16-03, medium`.

##### V16-04 [G] Purchase — the cash purchase party (desktop 00050) does not exist in a web company, and the purchase code knows only the literal 00050
- Severity: medium (a counter purchase, paid in cash by itself with the seller's typed name, cannot be made on a web-provisioned company)
- Scenario: web company 01 (web-provisioned, `seedCompany.ts`): look for the cash purchase party in AC_MAST; try the purchase cash-party flow of #540 (TR_PURC.cs:15087-15090, :15273-15277).
- Desktop (expected): installer chart has `00050 CASH PURCHASE A/C` (Next23 AC_MAST: `00045 CASH SALES A/C`, `00050 CASH PURCHASE A/C`); a bill on 00050 is paid in cash by itself (`TR_PURC.cs` BILL_TOTAL: `if (tAcCode.Text == "00050") Cash = Net - Disc + Tax - Kasar`) and keeps the typed seller name.
- Web (actual): `SELECT ... FROM "AC_MAST" WHERE "AC_CODE" IN ('00050','00045')` -> 0 rows in company 01 (the sales cash party is `WALKIN`, mapped from 00045 by `walkInParty.ts:9` and `dataImportLite.ts:135`; nothing maps 00050). The purchase writer, screen and print test the literal `'00050'` (`apps/api/src/modules/purchase/purchase.ts:252, :511, :605`, `purchasePrint.ts:207`, `apps/web/app/(app)/txn/purchase/page.tsx:412`), so the #540 cash-party rules can never apply here.
- Evidence: SQL above (web 0 rows, desktop 2 rows); no screenshot possible (no account to pick).
- Edition check: the Lite installer chart holds 00050; CASH_PURC_AC / books 037-038 are Lite purchase settings.
- Needed: a web company has a cash purchase account (seeded like WALKIN, e.g. `CASHPUR` / name `CASH PURCHASE A/C`, mapped from 00050 by the Lite import) and the purchase code recognises it as 00050 (an `isCashPurchaseAccount` like `isWalkInAccount`). Why: counter purchases of old gold from walk-in sellers.
- Fix hint: `seedCompany.ts SYSTEM_ACCOUNTS`, `dataImportLite.ts INSTALLER_ACCOUNTS`, and one helper used by `purchase.ts`, `purchasePrint.ts`, `purchase/page.tsx`.
- How to verify: Purchase on that account: Cash fills with the bill, Outstanding 0, AC_NAME = typed name, print @Cashamt = TOT - KASAR.
- Plan check: no row on 00050 / cash purchase in LITE-FINISH-PLAN; #540's PUR rows assume 00050 exists. New.
- Proposed plan row: `G2xx Purchase cash party: no 00050 counterpart in web companies; seed/map one and recognise it in purchase/print (as WALKIN for 00045) — V16-04, medium`.

##### V16-05 [U] Bank Payment (single line) — a reopened voucher shows an empty Clearing date
- Severity: low (screen; a resave keeps the stored date)
- Scenario: Bank Payment (txn/payment?mode=BANK, single line), Party 100229, Narration, Bank Name BANK, Chq No 111111, Clearing date left 22/12/2026, Amount 1000, Save (BKP 00006). Previous voucher -> 00006.
- Desktop (expected): the reopen fills grid col 4 with CASH_DATA.CLR_DATE (`TR_CASH.cs:2821`), so the cheque's clearing date is shown.
- Web (actual): `Clearing date = __/__/____` after reopen ([`V16-bp6-printa-web.png`](../evidence/verify/V16-bp6-printa-web.png)), CASH_DATA.CLR_DATE = 22/12/2026; Alt+S keeps it (PUT 200). The multi-line path maps `clrDate` (`lib/cashBankEntry.ts:296 linesFromVoucher`); the single-party entry's load does not show it.
- Evidence: [`V16-bp6-printa-web.png`](../evidence/verify/V16-bp6-printa-web.png), [`V16-bp6-resavea-web.png`](../evidence/verify/V16-bp6-resavea-web.png); SQL CASH_DATA BKP/00006 CLR_DATE 2026-12-22.
- Edition check: Lite BANK PAY book; no edition branch.
- Needed: a reopened single-line bank voucher shows its CLR_DATE. Why: the operator checks the cheque's clearing date (bank reconciliation).
- Fix hint: fill the single entry's clrDate from the loaded row (same mapping as `linesFromVoucher`).
- How to verify: the scenario; Clearing date 22/12/2026 after reopen.
- Plan check: U117 / U241 / U08 cover the layout, default and typing, not the reopen. New.
- Proposed plan row: `U2xx Bank Rec/Pay single line: reopened voucher shows blank Clearing date (desktop TR_CASH.cs:2821) — V16-05, low`.

#### Observations (not filed)
- Sale print: the UPI 2,000 of SL/00021 is not printed (Cash 10,000 + Card 5,000 printed; Bill Outstanding 26,843). SalesBillA4Gst has `SL_DATA.UPI_AMT` with UseCount 0 (no UPI object), and NextDm saves UPI into CASH_AMT (D4 Q2), so on the desktop the UPI is inside the printed Cash. On the web, with a separate UPI grid, the printed tenders do not add up to the bill. Worth a decision (print a UPI line, or add UPI to the printed Cash).
- Sale print labels: web `Taxable Value 42,640.00` / `Discount -74.00`; the report file's labels are `Net Amount :` and `Discount Amt :` (`SalesBillA4Gst.xml:2093, :2168`). Wording only.
- Sales Order print: the stone sub-line puts the stone pieces under `Size` and the weight under `Gr Wt.`; balances print `-34485 Dr` without decimals. Not compared with a desktop printout (Crystal prints are blocked on this laptop, D4 Q2/Q7).
- Purchase: the web Purchase stone grid is not in the Enter walk (PUR-055 recorded WEB-CHANGE). The PR book's line-level Other Charg is blank by the report's @LbrPrint 'N' (copied).
- The web Bank Payment has a single-line form where Enter on Kasar reaches the Save button and the next Enter saves (multi-line is a checkbox). A probe of mine pressed Enter through it: **lab incident** - BKP 00007 was saved on party V15 RAMESH (another lane's party, 500) by mistake and deleted at once with Delete (`Delete Success.`, DELETE_DATA row left, V15 balance unchanged in the end); the number 00007 was then reused by my multi-line voucher.
- Purchase 041/00025: the operator typed WthStk Y on line 1 and also tagged 3 g in the Tags grid: MAIN_STOCK holds both the loose 3 g and the tag 3 g. This matches Purc_Stk (PR_DETL WITH_STOCK Y rows plus BAR_DETL rows), so it is operator data, not a difference.
- No RATE_MAST row exists for 22/12/2026 (last 21/12): the untagged Sales line got no day rate, which is the desktop rule when the date has no rate (SAL-092).

#### Data created (web, company 01, 2026-27)
Parties V16 RAMESH 100229, V16 SURESH 100230. Only Tag Entry TGN 00006: ORG100045 (returned, in stock), ORG100046 (Mrp 25000, given in SRT/00012, out of stock), ORG100047 (sold in SL/00022). Sales SL/00021 (V16S1, edited, Disc 5 %), SL/00022 (V16S2, credit note 00012), SL/00023 (V16S3 WALKIN, **deleted**). Sales Return SRT/00012 (exchange, edited). Sales Order SOR/00010 (V16O1 -> V16O1E, **deleted**). Purchase PR/00001 (V16P1, edited, **deleted**), 041/00025 (V16P2, tag ORG100048 in stock). Purchase Return PRT/00010 (import of 041/00025). Bank Payment BKP/00006 (V16 RAMESH 1,000), BKP/00007 (multi-line V16 RAMESH 1,000 + V16 SURESH 500), Cash Received RCT/00008 (kasar 5), RCT/00009 (250,000, **deleted**); BKP/00007 on V15 RAMESH (lab incident, **deleted**). Desktop: nothing (lock not taken).

#### Coverage
| Family | Checks done | Not done / why |
|---|---|---|
| Sales Return #538 | F1 bill picker, received stones (BAR_IDTL), given MRP tag, narration + REMARK_DATA, ledger keys, stock, edit-save, print | delete (its note is used by SL/00022); defaulter / cash-limit refusals (company settings); SRT-132 touch (blocked on the desktop, D4 Q4) |
| Sales #540 | tag + stone + loose, Disc % (labour base), cash / card / UPI / cheque, credit note help + key, cash party WALKIN, BILL_OS, TAX_DATA, REMARK_DATA on edit, delete, print, ledger report | PAN / Net-0 refusals, item-type book limit (no G/S-only sale book used), DM_DATA (no diamond-posting stone item) |
| Sales Order #542 | stones to the row, tag with stones, advance cash + card spread, edit-save, print, delete with a tag | SOR-121 (decision), Order Cancel, flagged-order paths (B264 done by V15) |
| Purchase #540 | type O line, stone grid, Disc %, cheque bank refusal text, cash, TAX_DATA, edit, print, delete | cash party 00050 (V16-04), TDS (company setting), Tcs typed |
| #546 | tag RATE_TYPE, PRT import cursor / ItName / line 2 money, payee (single + multi), kasar only, cash limit 0, delete, Print Voucher | company type B refusal (company setting), Ctrl+D row blank, day-book cash row (Rojmel report not opened) |
Desktop lock never taken: every desktop value above is from D2/D3/D4/V14/V15/WF findings or the source line cited.

## Lane D5 (desktop answers)

## D5: desktop answers for the Mac (#480: order number after delete, PUR-014/015, PUR-189, MRP, cash party 00045, Gstr 3, Sales Reg, master prints, SO Lbr%, bill balances, WHS-197, labels)

Desktop: NextDm Lite (`HDD_MAST.REF_NO = 'L'`), company 01, 2023-24, voucher dates typed 15/12/2023. Lane D5, 22 Dec 2026.
Source authority: `unified/src/csharp/DataCareNext/` (Jun 2026); NextDm line numbers as "NextDm :n". Screenshots:
`evidence\desktop\D5-*.png`. SQL read-only via `scripts\sql-desktop.ps1 Next23`. Helper `lanes\D5\d.py` (copy of D4's).
No UIA tree walk. Desktop lock: 18:16-18:31 (A, Q17), 18:34-18:46 (Q14, Q15), 18:49-18:59 (Q18, Q19, Q22), 19:01-19:11 (Q20, L); released after each.

### Short answers

| # | Question | Answer | Measured / source |
|---|---|---|---|
| A | Order number after a delete | **Reused**: after deleting 020/00005 the next order is again **00005**. The sale's kept `-` row (026/00009, ORD_NO 00005, 1000) **counts against the new order**: the new 00005 (advance 500) **disappears from the Sales pending-order help** (500 − 1000 < 0) | measured: SL_ORD_ADJ after the new order = `020/00005 + 500` and `026/00009 - 1000`, both ORD_NO 00005 / ORD_DBCD 020; help shows only Q1 RAMESH 00003 ([`D5-a22.png`](../evidence/desktop/D5-a22.png); before: [`D5-a12.png`](../evidence/desktop/D5-a12.png)). Number: `MAX(VCH_NO)+1` (`TR_SALE_ORD.cs:8496`, same NextDm). Help: `HAVING SUM(CASE WHEN B.ORD_SIGN='+' THEN ORD_AMT ELSE -ORD_AMT END) > 0` (`TR_SALE.cs:7299`, NextDm :7229) |
| 17 | Cash party 00045, part on card | **Cash keeps the full bill amount** (6180), card 1000 is extra; Os **-1000.00**, header `1000.00 : Cr Amt`. AC_DATA: 00045 Dr 6180 / 00003 Cr 6000 / 00085 Cr 180; **card 00040 Dr 1000 / 00045 Cr 1000**; **cash 00001 Dr 6180 / 00045 Cr 6180** | measured, Sales 026/00010 ([`D5-b4.png`](../evidence/desktop/D5-b4.png), [`D5-b7.png`](../evidence/desktop/D5-b7.png)), SL_DATA CASH_AMT 6180, CARD_AMT 1000, BILL_OS -1000. Cash formula for 00045 = Total − OldGold − OldSilver − Ord − Kasar − Upi (no Card/Cheque) (`TR_SALE.cs:19379-19383`, NextDm :19142-19150) |
| 14 | PUR-014/015: create / see a party from Purchase Party Code | **Create: yes, by F1 in the party help.** Enter on an empty/unknown Party Code opens the help `AcName | AcCode | Group | Area | Address | City | Mobile`; **F1** opens **Party Master** as a new tab (next code 000217, Ac Group **05** preset); Save → `Data Are Saved.` → OK → the Party Master tab closes and Purchase gets **Party Code 000217 / D5 SUPP**, cursor on Party Code. **Double-click** Party Code toggles a panel `Add 1 / Add 2 / Add 3 / City / Gst No / Mobile` + photo box + `Update` button; on Lite it is **empty** even for a party with a mobile (C1 RAMESH 9800000011) | measured [`D5-p2.png`](../evidence/desktop/D5-p2.png) (help, no F1 hint shown), [`D5-p3.png`](../evidence/desktop/D5-p3.png) (Party Master), [`D5-p4.png`](../evidence/desktop/D5-p4.png), [`D5-p5.png`](../evidence/desktop/D5-p5.png), [`D5-p6.png`](../evidence/desktop/D5-p6.png), [`D5-p7.png`](../evidence/desktop/D5-p7.png). Source: `TR_PURC.cs:14619` (NextDm :14202-14290): help, then `if (MsCreat)` → `MsGrCode = "05"` ("20" for 043/044, "10" for Karigar Receipt / Old Item Sales) and `new MS_ACCT().Show()`; F1 in the help sets MsCreat (`MS_HELP.cs:2252`). The U-fields of the panel are filled only `if MsSoftType == "E"` (NextDm :14270-14280); double-click only toggles visibility (`:16816`, NextDm :16399-16409) |
| 15 | PUR-189: weight of a sold purchased tag edited on the purchase | **Accepted, no message.** Purchase re-saves with the new weight; the sale keeps the old one. **Tag Stock (Stock Tag)** does **not** list the tag (count-based); **All Tag** shows TGSL 5.000 and TGLPR 6.000. Item stock keeps **+1.000 g** of ORG | measured: Purchase 041/00011 (D5 SUPP, tag ORG00017 5 g) → Sales 026/00011 sells ORG00017 → Purchase reload, tag GrWt 5 → 6 (NetWt follows), Save → Print Menu ([`D5-p19.png`](../evidence/desktop/D5-p19.png), [`D5-p20.png`](../evidence/desktop/D5-p20.png)). MAIN_STOCK: `041/00011 TGLPR + 6/6`, `026/00011 TGSL - 5/5`; BAR_DETL 6/6/fine 6; SL_DETL 5/5. Tag Stock 01/04/2023-31/03/2024: Stock Tag empty for ORG00017 ([`D5-r5.png`](../evidence/desktop/D5-r5.png), full list [`D5-r3.png`](../evidence/desktop/D5-r3.png)), All Tag 2 rows ([`D5-r4.png`](../evidence/desktop/D5-r4.png)). Only Delete checks for a sold tag (`TR_PURC.cs:13849`, NextDm :13436-13442 `You Cant Delete This Voucher Because  Tag Use in Sales Transection....`); Save has no such check. Stock Tag `HAVING SUM(± VCH_SRNO) > 0` (`RP_TAG.cs:4161-4187`, NextDm :4111-4137) |
| 16 | MRP: typed Mrp on a row with weight, rate, labour | **BLOCKED (data/setting)**: no Lite sales book shows the Mrp column (COL_MAST `SALES` / `Mrp` = N for company 01 and 00; Gold Tax Invoice and Estimate both use it). **From source: yes, the row is priced from the Mrp**: TotAmt = Mrp − LDiscAmt (LDiscAmt = Mrp × LDisc% only if LDisc% ≠ 0), NetAmt = TotAmt / (100 + Tax%) × 100 when the row Tax% ≠ 0 (else TotAmt); **ItRate, ItAmt (metal amount), LbrRate, LbrAmt and OthAmt are all blanked** (''), and nothing else of the line is recomputed | `TR_SALE.cs` CommPassTotal, NextDm :11109-11165 (`if Val(col 30) != 0`: :11124 col 32, :11128/:11133 col 35, :11142 col 37, :11146-11162 cols 22, 23, 27, 26, 29 = ""), authority `TR_SALE.cs:11249`/`:11264`. Column default width 900 (NextDm :8867), hidden only by COL_MAST. Compare D4 Q3: Sales **Return** instead puts the MRP into LbrAmt |
| 18 | Gstr 3: tax sale + tax sales return + purchase return in one month | **Neither return appears.** Gstr 3 (Reports > Gst Report > Gstr 3, Crystal `GSTR_3.RPT`, View works) for 01/01/2024-31/01/2024 shows only `Detail Of Outward Supplies From GSTR - 1`: `1  Intra State Consumers  18,000.00  -  270.00  270.00`, Payable Tax the same. The Lite Credit Note (346) saved **tax 0, RTN_NET_AMT 0** and wrote **no TAX_DATA**; the Lite Purchase Rtn books (048/049) are type F and never write TAX_DATA. By the report's formulas a return that had TAX_DATA would stand: sales return (TAX_SIGN `-`) under **`Detail Of Inward Supplies From GSTR - 2`** with **negative** values; purchase return (TAX_SIGN `+`) under **Outward / GSTR - 1** with **positive** values | measured: Sales 026/00012 (15/01/2024, 18000 + 540), Credit Note 346/00001 (20/01/2024, ORG 1 g × 6000: Sale Tax `GST 3% 3.00` but amount 0.00, Total 6000, [`D5-g6.png`](../evidence/desktop/D5-g6.png)..[`D5-g8.png`](../evidence/desktop/D5-g8.png)), Gstr 3 [`D5-g11.png`](../evidence/desktop/D5-g11.png). SQL: TAX_DATA 2024-01 = only 026/00012 CGST/SGST 270/270 on 18000; SL_DATA 346/00001 NET 6000, RTN_NET 0, TAX 0. Source: Credit Note tax only on the Payment side (`TR_SALE_RTN.cs` NextDm :16256-16300, blanked when the return exceeds the receive side); `Ac_Tax.Sales_Rtn_GST` needs `BOOK_TYPE='T' AND RTN_NET_AMT<>0`, sign `'-'` (NextDm `Ac_Tax.cs:179-200`); `Purc_Rtn_GST` needs `BOOK_TYPE='T'`, sign `'+'` (:229-250); report formulas `@TaxTypeName`, `@CGST`/`@SGST`/`@GrossVal` (`Gstr_3.xml` L207-330, groups L199-200). Note: the form's other path (`BtnGst3Zoom`, grid 3.1/4) filters `VCH_DATE >= From AND <= From` (one day only) (`RP_GST.cs` NextDm :3480, :3642) |
| 19 | Sales Reg: one bill with two items on a day | **The bill's amounts are counted once per item line in DATE TOTAL and GRAND TOTAL** (by report file; live View fails). For 026/00012 (2 lines 1 g + 2 g, NET 18000, CGST 270, SGST 270, TOT 18540, BILL_OS 18540): bill line shows 18000 / 270 / 270 / 18540 / Os 18540 once; **DATE TOTAL and GRAND TOTAL: NET 36000, CGST 540, SGST 540, TOT 37080, BILL_OS 37080**, NetWt 3.000 (correct) | Reports > Sales Report, 15/01/2024-15/01/2024, Sales Reg → box `Sales Return (Creditnote) Report` (Yes/No) → No → unhandled `Exception from HRESULT: 0x800A5036` at `RP_ALL.BtnSalesReg_Click` ([`D5-h2.png`](../evidence/desktop/D5-h2.png)..[`D5-h4.png`](../evidence/desktop/D5-h4.png)). `SalesSumm.rpt`: SL_DATA left-joined to SL_DETL and SL_IDTL (`SalesSumm.xml` L12-85), groups VCH_DATE / @VchNo / @SrNo (L565-568); header fields in the VchNo group header (L998-1213); totals are plain `Sum ({SL_DATA.NET_AMT}, {SL_DATA.VCH_DATE}, "daily")` etc. (L1313-1478) and `Sum ({SL_DATA.TOT_AMT})` (L1503-1668), i.e. over every detail record. With stones (SL_IDTL rows) the multiplication grows further |
| 20 | Master prints (Party, Group, Tax, Employee, Address) | **BLOCKED: no layout exists on this install.** Print in each master raises `The type initializer for 'CrystalDecisions.CrystalReports.Engine.ReportDocument' threw an exception.` (no Print Menu first), and the report files these buttons load — **AcMast.rpt, GroupMast.rpt, TaxMast.rpt, EmpMast.rpt, PartyMast.rpt** (Address) — are **not shipped** in `C:\DataCareNextS\Report` (252 files), not in `C:\DataCareNextS-2020\Report`, and not in `extraction_output\rpt_xml`. Only the record filters are known: Group `{GROUP_MAST.CO_CODE}=co`, Tax `{TAX_MAST.CO_CODE}=co`, Employee `{EMP_MAST.CO_CODE}=co`, Address `{ADD_MAST.CO_CODE}=co AND {ADD_MAST.LC_CODE}=lc`, Party: no formula set (whole AC_MAST as the report defines). Columns, order, headings: unknown | [`D5-m1.png`](../evidence/desktop/D5-m1.png) (Party), [`D5-m3.png`](../evidence/desktop/D5-m3.png) (Group = Item Group Master), [`D5-m-tax-print.png`](../evidence/desktop/D5-m-tax-print.png), [`D5-m-emp-print3.png`](../evidence/desktop/D5-m-emp-print3.png), [`D5-m-addr-print.png`](../evidence/desktop/D5-m-addr-print.png). Print → `UT_REPORT` → `ReportDc.Load(DirectoryPath + "\\Report\\" + RptName + ".rpt")` (`UT_REPORT.cs` NextDm :254); RptName/RptFormula: `MS_ACCT.cs:6697`, `MS_GROUP.cs:1818-1819`, `MS_TAX.cs:1966-1967`, `MS_EMP.cs:1593-1594`, `MS_ADD_MAST.cs:3683-3684`. Employee Master also refuses to let focus leave an empty name: `This Employee Name already Exist in  '005'  Employee Code...Please Change Employee Name...` (lab row 005 has a blank name) |
| 21 | Sales Order: hidden Lbr% walked after a tag pick | **BLOCKED (data)** live (no tag has LBR_PRC ≠ 0; Lbr% not enterable on Lite). **Source: yes — with ItRate ≠ 0 both LbrRate and LbrAmt become 0** (unlike Sales, where LbrAmt stays): the walk ItAmt → LType blanks hidden Lbr% (col 20); the next CommPassTotal sees Lbr% ≠ shadow col 86 with ItRate ≠ 0 → LbrRate = ItRate × 0 / 100 = 0; LbrRate ≠ shadow col 84 → LbrAmt recomputed from LbrRate per LType = 0; TotAmt drops by the labour. With ItRate 0 nothing is recomputed (tag labour kept, LBR_PRC saves 0) | COL_MAST `SALE_ORDER` `Lbr%` N (company 01); my SO walk crossed it (ItAmt x 866-938 → LType x 939, `D5-a5`). Source `TR_SALE_ORD.cs`: pick fills col 20 from BAR_DETL.LBR_PRC but not shadow 86 (:7615); `MSG_EnterCell` blanks zero-width cells (:5593-5605); Lbr% branch :6803-6814; LbrAmt from LbrRate :6818-6870 (G: NetWt × rate, K: (Net+Ght) × rate/1000, else Gr/Pcs). Same lines in NextDm |
| 22 | PUR-285 bill balances on Sales / Sales Return bills | **View fails** on the Sales bill (026/00012, C1 RAMESH 50422 Dr: `Error Found: Exception from HRESULT: 0x800A5023 Click Ok to Exit.`, [`D5-g2.png`](../evidence/desktop/D5-g2.png)). From source + rpt: **`-500.00` followed by `Dr` in its own field** (leading minus, Crystal default; no Abs, no number format in the file), **same on Sales and Sales Return** bills (and Purchase, D4 Q8); for party 00045 both balance lines are suppressed | Both forms pass `OpAmt = Format(CustOpAmt,"0.00")` / `ClAmt = …` (`TR_SALE.cs` NextDm :16319-16320, `TR_SALE_RTN.cs` NextDm :15082-15083); CustOpAmt = MsAcAmtOpBal = SUM(CR−DR) so a debit is negative. `SalesBillA4Gst.xml`, `SalesRtnA4Gst.xml`, `SalesRtnA4.xml`: `@OpAmt`/`@ClAmt` numeric, `@OpAmtCrDr` = `if {@OpAmt} > 0 then 'Cr' else 'Dr'`; Field20 `{@OpAmt}` right-aligned, no NumberFormat, suppressed when AC_CODE = '00045'. "(500.00)" would need a field format that is not there; not proven on paper |
| 23 | WHS-197: loose item with stone roll-up, LessWt and HmFine | **BLOCKED (data/setting)**: Lite Wh Sales hides LessWt and HmFine (COL_MAST `WH_ISU` `LessWt` N, `HmFine` N, company 01), so neither can be typed. **Source: the line step wins**: the stone roll-up (detail step) sets Fine = (Net+Ght) × (Touch+West)/100 − (LessWt + HmFine) and changes NetWt, but the next CommPassTotal (any Enter on GrWt/LsWt/NetWt/Touch/West%/… after the stone grid) sees NetWt ≠ shadow col 71 and recomputes **Fine = (Net+Ght) × (Touch+West)/100 − LessWt + HmFine**; ITM_FINE saves col 26 | `TR_WH_SALE.cs`: detail step :7856/:7862 (`- (24 + 25)`); line step :9373/:9384 (`- 24 + 25`), guarded by `NetWt+GhtWt != col71+col73` (:9356); cell-change → CommPassTotal :8640-8735 (cols 16/46 call `CommPassTotal_Idtl(1)` then `CommPassTotal()`); save `ITM_FINE = col 26` (:13109). Not measured |
| L | Labels: Lable Skip order; many stones | **BarPrint13 not selectable** without the `Set` setting (the Print file list offers only blank / BarPrint10 / BarSatoPrint; typing the name is cut to `BARPR`). Measured with **BarPrint10**: Lable Skip 2 + 4 tags → **both blank labels first**, then the tags in TagNo order (ORG00005, ORG00007, ORG00010, Q4G00002) ([`D5-t11.png`](../evidence/desktop/D5-t11.png)). **BarPrint13 by file: blanks fall between tags by SR_NO** (sort SR_NO, then TAG_NO): the 4 tags of this test would print blank, ORG00007, Q4G00002, blank, ORG00005, ORG00010. **Many stones: no growth** — BarPrint13 has no stone table, a fixed 630-twip detail section and every field CanGrow False; stones show only as `L.` + (GWT − NWT) | TAG_PRINT_DATA after Print (SQL): SR 1 '' / ORG00007 / Q4G00002, SR 2 '' / ORG00005 / ORG00010: skip rows are inserted with SR_NO 1..N (`UT_TAG_PRINT.cs` NextDm :5125-5132), tags keep their BAR_DETL SR_NO (:5139). Sorts: `BarPrint10.xml` L333 TAG_NO only; `BarPrint13.xml` L200-203 SR_NO, TAG_NO; BarPrint13 tables L33-155 (TAG_PRINT_DATA, ITEM_MAST, CO_MAST), detail Section3 Height 630 (L289), @LessWt `'L.'+totext(GWT-NWT,3)`; it also carries a fixed text `SUVARN LAXMI JEW` (L380) |

### A: order number after a delete

Scenario (lock 18:16-18:27):
1. Tran 1 > Sales Order: Vch No offered **00005** ([`D5-a1.png`](../evidence/desktop/D5-a1.png)), date 15/12/2023, Ref `D5OA`, party 000203 C1 RAMESH, ORG 1 pc
   2.000 g, RtFix N, ItRate 6000, LType G, LbrRate 100, DelDate 20/12/2023 → ItAmt 12000, LbrAmt 200, Total 12200; Upi / Cash
   Amt 1000 → Tot Adv 1000, Panding 11200 ([`D5-a7.png`](../evidence/desktop/D5-a7.png)). Save → Print Menu → Exit. SL_ORD_DATA 00005 NET 12200 ADV 1000;
   SL_ORD_ADJ `020/00005 + 1000`.
2. Sales (Gold Tax Invoice 026) Vch 00009, 15/12/2023, Ref `D5SA`, 000203, loose ORG 2.000 g × 6000 = 12000, GST 360, Total
   12360; Ord No cell `00005` Enter → `DataCare HD Help` (C1 RAMESH 00005 1000.00 / 0.00 and Q1 RAMESH 00003, [`D5-a12.png`](../evidence/desktop/D5-a12.png)) →
   Enter, Enter → Ord Amt 1000, Crnt / Ord Amt 1000, Os 11360 ([`D5-a14.png`](../evidence/desktop/D5-a14.png)). Saved. SL_ORD_ADJ `026/00009 - 1000` ORD_NO 00005.
3. Sales Order: `<` loads 00005 ([`D5-a16.png`](../evidence/desktop/D5-a16.png)) → Delete → `Are You Sure To Delete This Voucher now?` ([`D5-a17.png`](../evidence/desktop/D5-a17.png)) → Yes →
   `Delete Success.` ([`D5-a18.png`](../evidence/desktop/D5-a18.png)). No refusal although the order was adjusted. SL_ORD_ADJ left: only `026/00009 - 1000`
   (ORD_NO 00005). The screen then offers **Vch No 00005** again ([`D5-a19.png`](../evidence/desktop/D5-a19.png)).
4. New order 00005: Ref `D5OB`, 000203, ORG 1 g × 6000 + labour 100 = 6100, advance 500 ([`D5-a20.png`](../evidence/desktop/D5-a20.png)). Saved.
   SL_ORD_ADJ: `020/00005 + 500` and the old `026/00009 - 1000`, same ORD_NO/ORD_DBCD/ORD_YRCD.
5. New Sales (00010), party 000203, Ord No `00005` Enter → help lists **only Q1 RAMESH 00003**; the new 00005 is missing
   ([`D5-a22.png`](../evidence/desktop/D5-a22.png)). Cancelled.

So on the desktop the old sale's `-1000` is attributed to the new order with the same number: its balance is 500 − 1000 =
−500 and it is no longer offered for adjustment. (If it were listed, its AdjAmount column would read 1000.00 — the help
sums every `-` row joined on CO_CODE/ORD_LC/ORD_YRCD/ORD_DBCD/ORD_NO, no date or party link.) Delete itself only removes
the order book's own SL_ORD_ADJ rows (`TR_SALE_ORD.cs` NextDm :9731).

### Q17: cash party 00045 with a card part

Sales 026, Vch 00010, 15/12/2023, Ref `D5CASH`, party left at **00045**, name typed `D5 WALKIN` → box `Creat New Addres ?`
([`D5-b2.png`](../evidence/desktop/D5-b2.png)) → No. Loose ORG 1.000 g × 6000 = 6000, GST 3% 180, Total 6180; `Upi / Cash Amt` filled itself with **6180.00**
([`D5-b3.png`](../evidence/desktop/D5-b3.png)). Card Amt `1000` Enter → help `AcName | AcCode | GrName` (BANK A/C 00075, CARD A/C 00040, [`D5-b5.png`](../evidence/desktop/D5-b5.png)) → CARD A/C.
Screen: Card 1000.00, Upi / Cash **still 6180.00**, Os **-1000.00**, `1000.00 : Cr Amt` ([`D5-b7.png`](../evidence/desktop/D5-b7.png)). Save → Print Menu
(no warning) → Exit.

Saved SL_DATA 026/00010: TOT_AMT 6180, **CASH_AMT 6180, CARD_AMT 1000**, CHQ_AMT 0, **BILL_OS -1000**. AC_DATA (by LEDR_KEY):

| key | AC_CODE | LD_CODE | Dr | Cr |
|---|---|---|---|---|
| 001 | 00045 | 00003 | 6180 | 0 |
| 008 | 00003 (sales) | 00045 | 0 | 6000 |
| 009 | 00085 (GST) | 00045 | 0 | 180 |
| 017 | 00045 | 00040 | 0 | 1000 |
| 018 | 00040 (card) | 00045 | 1000 | 0 |
| 025 | 00045 | 00001 | 0 | 6180 |
| 026 | 00001 (cash) | 00045 | 6180 | 0 |

So cash book gets the full 6180 and the cash-party ledger ends 1000 Cr. Source: for 00045 CommPassTotal sets row 12 (Upi /
Cash) = Total − row 9 − row 10 − row 8 − row 14 − row 12 col 1 (`TR_SALE.cs:19379-19383`, NextDm :19142-19150); Cheque (row 6)
and Card (row 7) are not subtracted, while Os (row 15) subtracts them. The operator has to lower the cash cell by hand.

### Q14: PUR-014/015, party from the Purchase Party Code (lock 18:34-18:46)

Tran 1 > Purchase > help `Gold Purchase Tax` (041), Vch 00011, 15/12/2023, Ref `D5P1`, Enter on the empty Party Code →
`DataCare Help` with columns AcName, AcCode, Group, Area, Address, City, Mobile ([`D5-p2.png`](../evidence/desktop/D5-p2.png); no hint text about F1 on the
screen). **F1** → a **Party Master** tab opens next to `Purchase 1` with Ac Code `000217`, Ac Group `05`, State Gujarat,
`Local`, cursor in Ac Name ([`D5-p3.png`](../evidence/desktop/D5-p3.png)). Typed `D5 SUPP`, clicked Save → `Data Are Saved.` ([`D5-p4.png`](../evidence/desktop/D5-p4.png)) → OK: the Party
Master tab closed by itself and Purchase shows Party Code **000217 D5 SUPP** ([`D5-p5.png`](../evidence/desktop/D5-p5.png)). The party was not in the help
list before (codes 00070, 00047, ... sorted by name).

Double-click on Party Code → a panel opens over the item grid with `Add 1 :`, `Add 2 :`, `Add 3 :`, `City :`, `Gst No :`,
`Mobile :`, a photo box and an `Update` button, all values empty ([`D5-p6.png`](../evidence/desktop/D5-p6.png)); double-click again hides it. Same with
000203 C1 RAMESH typed and Enter: the panel stays empty ([`D5-p7.png`](../evidence/desktop/D5-p7.png)), because the panel fields are filled only from the
help pick and only for MsSoftType E. So on Lite the operator cannot see the supplier's details from the Party Code box;
the double-click shows an empty edit panel.

### Q15: PUR-189, edit the weight of a purchased tag after its sale

1. Purchase 041/00011 (D5 SUPP), item row ORG, WthStk N, 1 pc, 5.000 g, touch 100, rate 6000 (30000, GST 900, total
   30900); Esc → tag grid: ORG → TagNo **ORG00017**, Counter 001, Pcs 1, GrWt 5 ([`D5-p13.png`](../evidence/desktop/D5-p13.png), [`D5-p15.png`](../evidence/desktop/D5-p15.png); the walk put
   ORG00018 on an empty row 2, which was not saved). Saved. BAR_DETL ORG00017 5/5; MAIN_STOCK `041/00011 TGLPR + 5`.
2. Sales 026/00011, Ref `D5S2`, 000203, TagNo `ORG00017` → NextImage .NET box → Continue ([`D5-s1.png`](../evidence/desktop/D5-s1.png)), ItRate 6000 →
   30000, total 30900 ([`D5-s3.png`](../evidence/desktop/D5-s3.png)). Saved. MAIN_STOCK `026/00011 TGSL - 5`.
3. Purchase: `<` loads 00011 ([`D5-p17.png`](../evidence/desktop/D5-p17.png)), clicked the tag row GrWt, `6` Enter → NetWt 6.000, totals 6.000
   ([`D5-p19.png`](../evidence/desktop/D5-p19.png)); Esc, Esc, Save → **Print Menu at once, no message** ([`D5-p20.png`](../evidence/desktop/D5-p20.png)).
4. Rows after: BAR_DETL ORG00017 GWT 6 / NWT 6 / FINE 6; MAIN_STOCK `041/00011 TGLPR + 6 / 6` (ITM_FINE 0 on the rewritten
   row) and `026/00011 TGSL - 5 / 5`; SL_DETL 5/5. The item row of the purchase stayed 5 g (only the tag row was edited).
5. Reports > Tag Stock, 01/04/2023-31/03/2024, It Type Gold, Tag Wise: **Stock Tag** without filter lists 11 tags, no
   ORG00017 ([`D5-r3.png`](../evidence/desktop/D5-r3.png)); with TagNo ORG00017: Stock Tag empty ([`D5-r5.png`](../evidence/desktop/D5-r5.png)), **All Tag**: `TGSL 00011 15/12/2023 ORG00017
   ORG 001 1 1 5.000 5.000` and `TGLPR 00011 ... 6.000 6.000`, total 2 / 2 / 11.000 / 11.000 ([`D5-r4.png`](../evidence/desktop/D5-r4.png)).
   So the tag is "out" (count +1 −1 = 0) while the item weight keeps 1.000 g of phantom stock (MAIN_STOCK ORG +6 −5).

### Q16: MRP (blocked live, source answer)

COL_MAST company 01 `SALES` `Mrp` = N (D3 listing; company 00 the same), and both Lite sales books (026 Gold Tax Invoice,
032 Estimate) are MAIN_BOOK SALES, so no Lite sales screen shows Mrp without a column-setting change (not done). By
source (NextDm `TR_SALE.cs` CommPassTotal :11109-11165), when Mrp (col 30) ≠ 0 on the line: LDiscAmt (32) = round(Mrp ×
LDisc% / 100) if LDisc% ≠ 0; TotAmt (35) = Mrp − LDiscAmt (else Mrp); if the row Tax% (36) ≠ 0, NetAmt (37) = round(TotAmt /
(Tax% + 100) × 100) (tax-inclusive MRP); then **ItRate (22) = "", ItAmt (23) = "", LbrAmt (27) = "", LbrRate (26) = "",
OthAmt (29) = ""** and the routine jumps to its end. So the row takes its price from the Mrp and rate, metal amount and
labour become blank (0 when saved). Worked example (row Tax% 0): 2 g, rate 6000, LbrRate 100, Mrp 15000 → TotAmt 15000,
NetAmt 15000, ItRate/ItAmt/LbrRate/LbrAmt blank. A tag pick can also bring a hidden Mrp (BAR_DETL.ITM_MRP into col 30), which
takes the same path.

### Q18: Gstr 3 (lock 18:49-18:59)

1. Sales 026/00012, 15/01/2024, Ref `D5GA`, 000203, two loose lines ORG 1.000 g × 6000 and ORG 2.000 g × 6000: Net 18000,
   GST 3% 540, Total 18540 ([`D5-g1.png`](../evidence/desktop/D5-g1.png)). Saved; the Print Menu View gave `Error Found: Exception from HRESULT: 0x800A5023`
   ([`D5-g2.png`](../evidence/desktop/D5-g2.png)). TAX_DATA: CGST 270 and SGST 270 on 18000, TAX_SIGN `+`.
2. Sales Return menu → book help `Credit Note` / `Sales Return` ([`D5-g4.png`](../evidence/desktop/D5-g4.png)) → Credit Note (346), Vch 00001, 20/01/2024,
   000203, top grid ORG 1 pc 1.000 g, ItRate 6000 → ItAmt 6000 ([`D5-g6.png`](../evidence/desktop/D5-g6.png), the row Enter walk ends in an ItemName help of
   the second grid; Esc). Totals: Net Amt 6000.00 in the **Received** column, `Sale Tax  GST 3%  3.00` with amount 0.00, Total
   6000, Ac Dr Amt 6000, Os 6000 ([`D5-g7.png`](../evidence/desktop/D5-g7.png), [`D5-g8.png`](../evidence/desktop/D5-g8.png)). Saved. SL_DATA 346/00001 NET 6000, **RTN_NET_AMT 0, TAX_AMT 0**,
   TOT 6000, TAX_CODE 10; **no TAX_DATA row**; AC_DATA: 000203 Dr 6000 / 00003 Cr 6000 (as written; the party is debited).
3. Purchase return: not created. Lite Purchase Rtn books 048/049 are BOOK_TYPE F; `Purc_Rtn_GST` writes TAX_DATA only for
   BOOK_TYPE T, and none of the four lab 048 returns has a TAX_DATA row (SQL group-by of TAX_DATA: only 026 and 041).
4. Reports > Gst Report, From 01/01/2024 To 31/01/2024 → `Gstr 3` → Crystal preview (works): `FORM GSTR 3 / Monthly Return /
   YEAR : 2024 / MONTH : 1`, GST No, Legal name `DATACARE SOFTECH`, `Detail Of Outward Supplies From GSTR - 1`: `Sr No 1
   Intra State Consumers 18,000.00 - 270.00 270.00`, total and `Payable Tax : 18,000.00 - 270.00 270.00`, `Balance Tax :`
   empty ([`D5-g11.png`](../evidence/desktop/D5-g11.png)). No inward block, no return.

Where a return would stand if it had tax rows (report file `Gstr_3.xml`): groups `@TaxInOutGroup` (= TAX_SIGN) then
`@PartyType` (Intra/Inter State Consumers / Registered Taxpayer); `@TaxTypeName` = `'+'` → `Detail Of Outward Supplies From
GSTR - 1`, else `Detail Of Inward Supplies From GSTR - 2`; `@GrossVal`/`@CGST`/`@SGST`/`@IGST` = +amount for `+`, −amount
for `-`. Sales return rows are written with `'-'` (Ac_Tax NextDm :189) → Inward block, negative; purchase return rows with
`'+'` (:245) → Outward block, positive (added to sales).

### Q19: Sales Reg (report file; live report fails)

Sales Report 15/01/2024 to 15/01/2024 (only bill that day: 026/00012, 2 item lines) → Sales Reg → `Sales Return
(Creditnote) Report` Yes/No (No = sales) → `Exception from HRESULT: 0x800A5036` in `RP_ALL.BtnSalesReg_Click` (Crystal OCX,
same family as the bill errors). `SalesSumm.rpt` (NextDm `RP_ALL.cs:7654-7700` picks it; filter `SL_DATA.NET_AMT <> 0` and
the date range): records = SL_DATA ⟕ SL_DETL ⟕ SL_IDTL, so the bill gives 2 records; the bill line (VchNo group header) prints
Vch, date, party, city, mobile, PAN, GSTIN, NET_AMT, CGST_TAX, SGST_TAX, TOT_AMT, @CSH_AMT, @Crd_amt, @Advance, OLD_GL_AMT,
OLD_SL_AMT, KASAR_AMT, BILL_OS once; item lines (SrNo group header) IT_NAME and ITM_NWT. DATE TOTAL / GRAND TOTAL are
`Sum(field)` over records: NET 36,000.00, CGST 540.00, SGST 540.00, TOT 37,080.00, Cash/Card/Advance/Old 0, Os 37,080.00, Net
Wt 3.000. Fact only, by the file; not seen on screen.

### Q20: master prints (blocked)

Each master's Print raises the .NET Crystal error at once (no Print Menu): `Unhandled exception … The type initializer for
'CrystalDecisions.CrystalReports.Engine.ReportDocument' threw an exception.` → Continue. Screens: Party Master [`D5-m1.png`](../evidence/desktop/D5-m1.png),
Item Group Master [`D5-m3.png`](../evidence/desktop/D5-m3.png) (the Lite `Group` menu is the item group master), Tax Master [`D5-m-tax-print.png`](../evidence/desktop/D5-m-tax-print.png), Employee
Master [`D5-m-emp-print3.png`](../evidence/desktop/D5-m-emp-print3.png), Address Master [`D5-m-addr-print.png`](../evidence/desktop/D5-m-addr-print.png). Even with a working engine the View could not open:
the five report files (AcMast, GroupMast, TaxMast, EmpMast, PartyMast `.rpt`) are not in the installed Report folder, the 2020
build, or the extracted rpt XML. So columns, order, headings and left-out rows cannot be given from this lab; only the
selection formulas in the table are known. The web's master prints have no desktop layout to copy from this laptop.

### Q21 / Q23 / L / Q22: see the table (source and report-file answers, live parts as listed).

### Data created (all D5, lab company 01, 2023-24)

| Item | State |
|---|---|
| Sales Order 020/00005 (D5OA, 12200, adv 1000) | created, adjusted, **deleted** (DELETE_DATA row) |
| Sales 026/00009 (D5SA, ORG 2 g, Ord No 00005 adj 1000) | saved, **kept** (its `-1000` SL_ORD_ADJ row now nets the new 00005) |
| Sales Order 020/00005 (D5OB, 6100, adv 500) — number reused | saved, kept |
| Sales 026/00010 (D5CASH, party 00045 "D5 WALKIN", 6180, card 1000) | saved, kept |
| Party 000217 D5 SUPP (group 05) | created from Purchase F1 |
| Purchase 041/00011 (D5P1, D5 SUPP, tag ORG00017) | saved; tag weight later edited 5 → 6 |
| Sales 026/00011 (D5S2, ORG00017, 30900) | saved, kept (ORG00017 sold) |
| Sales 026/00012 (D5GA, 15/01/2024, 2 lines, 18540) | saved, kept |
| Credit Note 346/00001 (20/01/2024, ORG 1 g, 6000, no tax) | saved, kept |
| TAG_PRINT_DATA | overwritten by my Tag Print (table is a print buffer) |
None of the kept vouchers were deleted (time); all are deletable from their screens except the edited purchase (Delete is
refused while ORG00017 is sold).

### Lab incidents
- Unexpected boxes (recorded, answered): `Creat New Addres ?` on typing a name for party 00045 (No); `This Employee Name
  already Exist in  '005'  Employee Code...Please Change Employee Name...` whenever the empty Employee Name loses focus
  (lab row 005 has a blank name) — I typed `D5 TEMP` to leave, then Exit without Save (EMP_MAST unchanged, SQL).
- Crystal: bill View 0x800A5023; Sales Reg 0x800A5036; all five master prints `ReportDocument` type initializer; Gstr 3 and
  label (BarPrint10) previews work.
- NextImage .NET box on the Sales tag pick (Continue).
- An Esc in the Tag Print grid closed the whole Tag Print form (no prompt).
- Alt+F4 was sent once to close the Gstr 3 Crystal preview window (it closed only the preview).
- No ribbon Exit / Lite Soft; no settings changed; no other lane's tab open; each form closed with its own Exit.

### Possible web differences (for the Mac; desktop facts above, web not run in this lane)
- A: the web reuses the number like the desktop; check the web pending-order help nets every `-` SL_ORD_ADJ row by
  ORD_NO/ORD_DBCD/ORD_YRCD (desktop `TR_SALE.cs:7299` HAVING > 0), so a reused number inherits the old sale's adjustment
  (`web/apps/api/src/modules/sales/orderAdvanceAdjust.ts:50-93` writes the key; the help query was not read).
- Q17: desktop keeps cash = full total for 00045 when a card/cheque part is typed and posts both (cash 6180 + card 1000, party
  1000 Cr). `web/apps/api/src/modules/sales/sales.ts:1569-1580` only adjusts 00045 cash for linked old metal.
- Q15: desktop accepts a weight edit on a sold purchased tag and leaves MAIN_STOCK +6/−5 (1 g phantom item stock).
- Q18: Lite returns never reach GST reports (Credit Note tax 0 / RTN_NET 0; 048 is type F).
- Q19: desktop Sales Reg multiplies header amounts by the number of item (and stone) lines.
- Q21: Sales Order differs from Sales: blanked Lbr% zeroes LbrAmt too (Sales keeps LbrAmt, D4 Q10).
- L: BarPrint10 puts skipped labels first; BarPrint13 interleaves by SR_NO.

### Coverage
| Check | Result |
|---|---|
| A order number reuse + kept `-` row | measured (screen + SQL) |
| 14 Party Code create / details | measured |
| 15 sold tag weight edit + Tag Stock | measured |
| 16 MRP pricing | blocked (COL_MAST Mrp N); source |
| 17 cash party with card | measured (screen + SQL) |
| 18 Gstr 3 | measured (sale, credit note, report); purchase return by source + SQL |
| 19 Sales Reg totals | report crashes (0x800A5036); report-file answer |
| 20 master prints | all five crash (ReportDocument); report files not shipped → layout unknown |
| 21 SO hidden Lbr% | blocked (no Lbr% data); source |
| 22 balance format | View crashes; source + rpt |
| 23 WHS-197 ITM_FINE | blocked (LessWt/HmFine hidden); source |
| L labels | BarPrint10 measured; BarPrint13 not selectable; rpt answer |
