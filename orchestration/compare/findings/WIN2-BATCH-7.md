# Win(2) desktop-vs-web comparison, batch 7, lane C1 re-run on Lite (Sales, Sales Order, Sales Return, Order Cancel, Estimate): developer findings

Full detail behind the plan rows B220-B223, U238-U240 and G205 of `orchestration/LITE-FINISH-PLAN.md`, and behind the sentences appended to B128, B210-B214, U201, U209, U210, U222, G201 and G202. Lab: 2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01, year 2023-24, working-year date typed 01/12/2023) with **real saves** (the missing `CREATE TABLE` tables were added, `LAB-SETUP-WIN2.md` section 3) against web `main` 74afeb57 (year 2026-27); every claim re-checked on 2 Dec against the Jun 2026 desktop source `unified/src/csharp/DataCareNext/` (the running build `csharp_nextdm` was spot-checked and agrees on the cited Sales Order and Sales tag lines) and `origin/main` f176e263. Since 74afeb57 `origin/main` changed none of the cited sales, sales order or sales return code. Since batch 3 PR #407 split the work packages: Sales Order rows are WP-T3B, Sales Return rows are WP-T2F, Sales stays WP-T3.

Vouchers compared (tester data): Sales desktop **026/00004** vs web **SL/00005** (scenario R1: party `C1 RAMESH`, one tagged line 2 g and one tag-less line 10 g of item `ORG` at 6000 + labour 450/g, bill discount 500, GST 3%, cash 79,207); Sales Order desktop **020/00002** vs web **SOR/00003** and Order Cancel **081/00002** vs **ORC/00002** (scenario R2: 1 pc 6 g at 6000 + labour 450/g = 38,700, advance 5,000 cash); Sales Return desktop **046/00003** vs web **SRT/00003** (scenario R3: return of bill R1, tag line as sold, tag-less line cut to 2 g, cash refund 25,800); Estimate desktop **032/00001** (walk-in, 10 g ORG, cash 64,500). Specs: `findings/specs/C1-estimate.md`, `findings/specs/C1-sales-return.md`.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B213 (C1-15) | Tran 1 > Sales | extends B213: PR_CODE and RATE_TYPE blank on every line, ITM_REMARK / TBL_CODE on a tagged line; KR_FINE of a tag-less line is 0 on the desktop too (correction) | Medium | WP-T3 |
| U238 (C1-16) | Tran 1 > Sales | A tag that is not in stock is accepted on Enter and refused only at Save | Medium | WP-T3 |
| B220 (C1-17) | Tran 1 > Sales Order | Advance not spread over the lines (ORD_REC_AMT) and party mobile not saved | Medium | WP-T3B |
| B221 (C1-18) | Tran 1 > Sales Order | SL_ORD_DETL PR_CODE, RATE_TYPE, KR_NET_WT, KR_FINE, RATE_FIX, LBR_TYPE not defaulted | Medium | WP-T3B |
| U239 (C1-19, narrowed) | Tran 1 > Sales Order | No Net / Tax / Total / Tot Adv / Panding totals panel while typing | Medium | WP-T3B |
| B214 (C1-20) | Tran 1 > Sales Return | extends B214: BAR_DATA / BAR_DETL for every returned line, not only a typed untagged item | High | WP-T2F |
| B222 (C1-21) | Tran 1 > Sales Return | SL_DETL_RTN: ENTRY_TYPE R and missing item / tag columns | Medium | WP-T2F |
| B223 (C1-22) | Tran 1 > Sales Return | Day-book rows: IT_TYPE O, SIGN +, extra party and GST rows | Medium | WP-T2F |
| U240 (spec Estimate) | Tran 1 > Sales | Walk-in party name: no `Creat New Addres ?` question | Low | WP-T3 |
| G205 (spec Estimate) | Tran 1 > Sales | `ESTMATE_TAX` and `ESTMATE_BANK_LOCK` settings are stored but ignored | Low | WP-T3 |

---

<a id="c1-15"></a>
### B213 (C1-15, extension) Sales: PR_CODE and RATE_TYPE are blank on every line, ITM_REMARK and TBL_CODE on a tagged line; KR_FINE of a tag-less line is 0 on the desktop too

**Severity / owner:** Medium (the product-wise sales graph groups on `SL_DETL.PR_CODE`, `graphReport.ts:382-388`; the item description and rate type read blank). WP-T3. Effort S. Extends B213 and corrects it.

**Where:** Tran 1 > Sales, book `Gold Tax Invoice` (026) / `SL Sales`, `TR_SALE.cs`, `modules/sales/sales.ts`.

**Scenario:** R1. Desktop: Tran 1 > Sales > `Gold Tax Invoice`; Vch No Enter x3, Party `000203` Enter; row 1 TagNo `ORG00001` Enter, Enter x4 to Pcs, Enter through GrWt 2.000, LsWt, NetWt, RtWith, ItRate `6000`, ItAmt, LType, LbrRate `450`; new row 2: ItCode `ORG`, Pcs `1`, GrWt `10`, ItRate `6000`, LbrRate `450`; Esc, Disc Amt `500`, Upi / Cash Amt `79207`, Vch Date `01122023`, Save. Web: `/txn/sales`, Party `100203` Enter, Discount `500`, Cash `79207`, tag box `ORG100001` Enter (Net Wt `2`, Rate `6000`, Making `450`), + Add line, item `ORG` Pcs 1 Gross 10 Net 10 Rate 6000 Making 450, Save.

**Desktop (expected):** SL_DETL 026/00004 line 1 (tag `ORG00001`): `PR_CODE OR, RATE_TYPE G, IT_TYPE G, ITM_REMARK GOLD ORNAMETNS, TBL_CODE 001, EMP_CODE 001, LBR_TYPE G, KR_NET_WT 2, KR_FINE 2`. Line 2 (tag-less, `TAG_NO N`): `PR_CODE OR, RATE_TYPE G, IT_TYPE G, TBL_CODE 001, EMP_CODE 001, LBR_TYPE G, KR_NET_WT 10`, **`KR_FINE 0` and `ITM_REMARK` empty**. Source: the item pick copies PR_CODE (grid col 61), IT_TYPE (59), TAG_TYPE (60) and RATE_TYPE (58) from ITEM_MAST (`TR_SALE.cs:12828-12833`); the save writes KR_FINE (col 48), RATE_TYPE, PR_CODE, ITM_REMARK (col 75) (`:15443-15449`) and TBL_CODE from the counter cell or `001` (`:15393`, `:15399`). KR_FINE (col 48) is assigned only from a scanned tag or a loaded bill (`:12132`, `:12597`, `:14557`, `:17585`), never computed, so a typed tag-less line keeps 0; ITM_REMARK is the Print Name box, which a tag pick fills and a typed item code leaves empty ([`C1-sales-rows-desk.png`](../evidence/C1/C1-sales-rows-desk.png)). Same in NextDm.

**Web (actual):** SL/00005 both lines have no `PR_CODE` and no `RATE_TYPE`; line 1 has no `ITM_REMARK`, no `TBL_CODE`, no `EMP_CODE` (G108); `LBR_TYPE N` (B120); KR_FINE 2 on line 1 and 0 on line 2, as the desktop. `sales.ts:1260-1262` writes `c.in.rateType ?? ''`, `c.in.prCode ?? ''`, `c.in.remark ?? ''`; `:1289` writes TBL_CODE `''` for a tag line; ITEM_MAST is read only for IT_TYPE (`sales.ts:751`); `sales/page.tsx:743` sends `prCode` only when the operator typed it.

**Needed:** when the line is saved take PR_CODE, RATE_TYPE and IT_TYPE from ITEM_MAST of the line's item (OR / G / G for ORG); for a tagged line take ITM_REMARK (item name) and TBL_CODE from the tag; for a tag-less line leave ITM_REMARK as typed. **Do not change KR_FINE for a tag-less line.** **Why:** the product-wise sales graph and the reports group on PR_CODE; the printed description and the rate type read blank.

**Fix hint:** `modules/sales/sales.ts:1257-1289` (default from ITEM_MAST and BAR_DETL when the payload has none).

**Verify:** repeat R1: SL_DETL line 1 `PR_CODE OR, RATE_TYPE G, ITM_REMARK GOLD ORNAMETNS, TBL_CODE 001`; line 2 `PR_CODE OR, RATE_TYPE G`, KR_FINE 0, ITM_REMARK empty.

**Evidence:** C1-15; desktop [`C1-sales-rows-desk.png`](../evidence/C1/C1-sales-rows-desk.png), [`C1-sales-saved-desk.png`](../evidence/C1/C1-sales-saved-desk.png); web [`C1-sales-rows-web.png`](../evidence/C1/C1-sales-rows-web.png), [`C1-sales-saved-web.png`](../evidence/C1/C1-sales-saved-web.png). SQL `lanes\C1\dumpd.ps1 026 00004 SL_DETL`, `node lanes\C1\dumpw.cjs SL 00005 SL_DETL`.

**Edition check:** the item pick and the save have no `MsSoftType` or registration condition; rows written by the Lite exe.

**Related rows:** B213 (this correction), G108 (EMP_CODE), B120 (LBR_TYPE), B27 (SR_NO), B128 (IT_TAX_AMT, IT_DISC_AMT).

---

<a id="c1-16"></a>
### U238 (C1-16) Sales tag cell: a tag that is not in stock is accepted on Enter and refused only at Save; the desktop opens the list of tags in stock

**Severity / owner:** Medium (the operator learns at Save, after typing the whole bill). WP-T3. Effort S.

**Where:** Tran 1 > Sales, TagNo cell, `TR_SALE.cs`, `txn/sales/page.tsx`.

**Scenario:** Desktop: Sales, party `000203`, TagNo `ORG00003` (issued on approval book 015, not in stock) Enter. Web: Sales, party `100203`, tag box `ORG000003` (issued on Approval Isu TUR/00002, not returned) Enter, complete the bill, Save.

**Desktop (expected):** the `DataCare Help` list opens at once with the tags in stock (TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp; rows ORG00001 2.000 / 2.000 and ORG00002 D1 5.250 / 5.000); Enter on a row fills the line; a tag that is not in stock cannot be placed in the row; a tag already on the bill says `Duplicate Tag No` at once. Source: the stock lookup returns no row, so `Rshlp.Rows.Count == 0` opens `MS_HELP` with the list (`TR_SALE.cs:12369-12399`; the Mrp column and the design variants by `MsDesignHelp` / `MsCoStockMerge`). Same in NextDm.

**Web (actual):** Enter loads the row (item ORG, 1 pc, gross 2, touch 91.6) as if the tag were available; the bill goes on; Save answers HTTP 400 `tag not available for issue: ORG000003` (`modules/stock/stock.ts:38`), shown at the top of the page, off the item row (U100). The row fill is `applySaleTagPick` (`sales/page.tsx:1152`).

**Needed:** on Enter in the Tag box check the tag is in stock (net of issues and sales); if not, open the same list of available tags and keep the cursor in the cell. **Why:** a trained operator scans or types tags fast and must hear about a tag that cannot be sold before the bill is full.

**Fix hint:** `sales/page.tsx` tag picker and the tag-stock lookup the list already uses; the API message exists.

**Verify:** type a tag that is issued on approval: the list opens and the row stays empty; pick a tag in stock: the row fills.

**Evidence:** C1-16; desktop [`C1-sales-taghelp-desk.png`](../evidence/C1/C1-sales-taghelp-desk.png); web [`C1-sales-tagrefused-web.png`](../evidence/C1/C1-sales-tagrefused-web.png).

**Edition check:** the Sales tag cell is the same in every book; no edition branch at the cited lines.

**Related rows:** U225 (Approval Isu TagNo help), B35 / B36 (tag scan price and labour), U100 (refusal below the fold).

---

<a id="c1-17"></a>
### B220 (C1-17) Sales Order: the advance is not spread over the item lines (ORD_REC_AMT) and the party mobile is not saved

**Severity / owner:** Medium (the Order Tracking report reads the received advance per line; the order print and SMS use the mobile). WP-T3B. Effort S.

**Where:** Tran 1 > Sales Order, `/txn/sales-order`, `TR_SALE_ORD.cs`, `modules/sales/salesOrder.ts`.

**Scenario:** R2, Sales Order part. Desktop: Tran 1 > Sales Order (opens at once), Vch Date `01122023`, Party `000203` Enter (name fills), TagNo Enter, ItCode `ORG` Enter, Design, Size, Remark Enter, Pcs `1`, GrWt `6`, stone grid Enter, LsWt, NetWt, RtFix Enter, ItRate `6000`, ItAmt, LType, LbrRate `450`, LbrAmt, OthAmt, DelDate `10122023`, TotAmt (38,700.00), Esc, Enter on the Tax row, Upi / Cash Amt `5000`, Save. Web: `/txn/sales-order`, Customer `100203` Enter, item `ORG`, Pcs 1, Gross 6, Net 6, Rate 6000, Labour rate 450, Advance 5000, Save Sales Order.

**Desktop (expected):** after the header and lines are saved the desktop selects `NET_AMT` of every SL_ORD_DETL line and, when the header NET_AMT and ADV_AMT are both non-zero, sets `ORD_REC_AMT = ROUND(line NET_AMT x header ADV_AMT / header NET_AMT, 2)` for each line with a non-zero NET_AMT, else 0 (`TR_SALE_ORD.cs:9570-9593`; the literal 0 at `:9306` is only the first insert). SL_ORD_DETL 020/00002: `ORD_REC_AMT 5000`. The header takes `MOBILE = tMobile.Text` (`:9161`), which the party pick fills from `AC_MAST.AC_MOBILE` (`:10510`): SL_ORD_DATA 020/00002 `MOBILE 9800000011`. Same in NextDm.

**Web (actual):** SOR/00003 SL_ORD_DETL `ORD_REC_AMT 0` (`salesOrder.ts:1178` writes the literal 0 and nothing spreads the advance); SL_ORD_DATA has no `MOBILE` (`:1076` saves `input.mobile`, which only the optional "Order details" box feeds, `lib/tourOrderForm.ts:236`, never the party).

**Needed:** after saving an order with an advance set each line's `ORD_REC_AMT = round(line NET_AMT x ADV_AMT / header NET_AMT, 2)` (one line: the whole advance; lines 38,700 and 12,900 with advance 5,000: 3,750.00 and 1,250.00; no advance: 0) and copy the party mobile into SL_ORD_DATA.MOBILE. **Why:** the Order Tracking report (`RP_ORD_TRACK.cs`, web `reports/orderTagReports.ts:554`) shows the advance received per item; today every web line shows 0 received.

**Fix hint:** `salesOrder.ts:1178` and the header builder near `:1076`.

**Verify:** R2: SOR SL_ORD_DETL `ORD_REC_AMT 5000`, SL_ORD_DATA `MOBILE` = the party's mobile; two-line order: 3,750.00 and 1,250.00.

**Evidence:** C1-17; SQL `lanes\C1\dumpd.ps1 020 00002 SL_ORD_DATA,SL_ORD_DETL`, `node lanes\C1\dumpw.cjs SOR 00003 SL_ORD_DATA,SL_ORD_DETL`; desktop [`C1-so-adv-desk.png`](../evidence/C1/C1-so-adv-desk.png), [`C1-so-saved-desk.png`](../evidence/C1/C1-so-saved-desk.png); web [`C1-so-ready-web.png`](../evidence/C1/C1-so-ready-web.png), [`C1-so-saved-web.png`](../evidence/C1/C1-so-saved-web.png).

**Edition check:** no registration or `MsSoftType` condition at the cited lines; Lite book 020.

**Related rows:** B212 (customer name), B210 (tax), U222 (Enter order), G45 (Data Refresh builders for Sales Order, do not list ORD_REC_AMT).

---

<a id="c1-18"></a>
### B221 (C1-18) Sales Order: SL_ORD_DETL PR_CODE, RATE_TYPE, KR_NET_WT, KR_FINE, RATE_FIX and LBR_TYPE are not defaulted

**Severity / owner:** Medium (product-wise order reports, the fine weight of the order and rate cut against an order read blank). WP-T3B. Effort S-M.

**Where:** Tran 1 > Sales Order, `TR_SALE_ORD.cs`, `modules/sales/salesOrder.ts`, `txn/sales-order/page.tsx`.

**Scenario:** R2, Sales Order part (see B220).

**Desktop (expected):** SL_ORD_DETL 020/00002: `PR_CODE OR, RATE_TYPE G, IT_TYPE G, KR_NET_WT 6, KR_FINE 6, LBR_TYPE G, RATE_FIX N, ITM_FINE 6, TAG_NO N`. The item pick copies PR_CODE (grid col 51), RATE_TYPE (48) and IT_TYPE (49) from ITEM_MAST (`TR_SALE_ORD.cs:7683-7687`, `:7796-7799`); the row computes KR_NET_WT = GrWt - LsWt (`:5162`, `:6332`, `:6478`) and KR_FINE = KR_NET_WT, or (KR_NET_WT + col 34) x (KrTouch + KrWest) / 100 when a karigar touch is typed (`:6500-6504`); RATE_FIX is `Y` when a fixed rate is typed else `N` (`:9237-9245`); LBR_TYPE is the line L Type (col 21); the save writes them (`:9231-9261`). Same in NextDm.

**Web (actual):** SOR/00003 SL_ORD_DETL has `IT_TYPE G, ITM_FINE 6, LBR_RATE 450, LBR_AMT 2700, ITM_AMT 36000, TOT_AMT 38700` but no `PR_CODE`, `RATE_TYPE`, `KR_NET_WT`, `KR_FINE`, `RATE_FIX`, `LBR_TYPE`. The writer does save them (`salesOrder.ts:1124-1145`) but only from optional cells that nothing fills (`lib/tourOrderForm.ts:149-174` blank defaults, `sales-order/page.tsx` has no item-master read).

**Needed:** default the columns as the desktop does on item pick and on leaving the weight cells; LBR_TYPE from the company labour type (as B120). **Not part of this row:** `ORD_DEL_DATE`: the web saves a typed line delivery date (`salesOrder.ts:1130`, the cell is in "Item 1 specifications", the lab left it empty); the desktop's mandatory 10-character date is U222. **Why:** order reports, rate cut against an order (D3) and the delivery list read these columns.

**Fix hint:** `salesOrder.ts` line builder next to `:1124-1145`, and the item pick in `sales-order/page.tsx`.

**Verify:** R2: SOR SL_ORD_DETL `PR_CODE OR, RATE_TYPE G, KR_NET_WT 6, KR_FINE 6, LBR_TYPE G, RATE_FIX N`.

**Evidence:** C1-18; SQL as in B220; desktop [`C1-so-row-desk.png`](../evidence/C1/C1-so-row-desk.png) (grid with `DelDate 10/12/2023`, `TotAmt 38700.00`); web [`C1-so-ready-web.png`](../evidence/C1/C1-so-ready-web.png).

**Edition check:** Lite book 020; no edition branch.

**Related rows:** B212 (name), U222 (Enter order, delivery date), U25 (lists only SL_ORD_DETL.TAG_NO), B120 (labour type).

---

<a id="c1-19"></a>
### U239 (C1-19, narrowed) Sales Order: no Net / Tax / Total / Tot Adv / Panding totals panel while typing

**Severity / owner:** Medium (the operator tells the customer the order value and the balance before saving). WP-T3B. Effort M.

**Where:** Tran 1 > Sales Order, `/txn/sales-order`, `TR_SALE_ORD.cs`.

**Scenario:** R2: customer `100203`, item `ORG`, Pcs 1, Gross 6, Net 6, Rate 6000, Labour rate 450, Advance 5000; look at the page before Save.

**Desktop (expected):** the totals panel under the grid lists Net Amt, Tax, Total Amt, Upi / Cash Amt, Cheque Amt, Card Amt, Old Gold Amt, Old Silver Amt, Scheme Amt, **Tot Adv Amt** and **Panding Amt** (`TR_SALE_ORD.cs:10716-10728`; Panding = Total - Scheme - advance rows, `:11371`). For the scenario: Net Amt 38,700.00, `TAX FREE 0.00`, Total Amt 38,700.00, Upi / Cash 5,000.00, Tot Adv Amt 5,000.00, Panding Amt 33,700.00 ([`C1-so-adv-desk.png`](../evidence/C1/C1-so-adv-desk.png)).

**Web (actual):** the grid footer shows one cell `Order total (pre-tax)` (`sales-order/page.tsx:766-769`); there is no tax, total, advance or pending figure anywhere on the page (no `Panding` or balance text in `sales-order/page.tsx`); the advance is a header box and the tender rows sit in the collapsed "Order details". After Save the banner quotes the total with tax (`Sales order #3 saved - total 39,861`, B210).

**Needed:** show the same panel while typing (Net, Tax, Total, advance, Panding = Total - advance); the tender rows may stay in "Order details". **Why:** the customer is quoted the order value and the balance across the counter.

**Verify:** R2: Total 38,700.00 and Panding 33,700.00 visible before Save (Tax FREE once B210 is done).

**Evidence:** C1-19; desktop [`C1-so-adv-desk.png`](../evidence/C1/C1-so-adv-desk.png); web [`C1-so-ready-web.png`](../evidence/C1/C1-so-ready-web.png).

**Verifier note (not part of the row):** the tester also wrote that the line `Net Amt` and the order total leave out the labour (36,000 instead of 38,700). [`C1-so-ready-web.png`](../evidence/C1/C1-so-ready-web.png) was taken with the cursor still in the Labour rate cell, and the web recalculates the line (metal + labour + other) only when the cell is left (`lib/salesOrderForm.ts:260-355`), so that figure is the pre-commit state. Not confirmed; the tester should re-check after Tab out of the labour cell.

**Edition check:** shared Sales Order screen.

**Related rows:** B210 (tax), U222 (Enter order), G07 (other Sales Order gaps).

---

<a id="c1-20"></a>
### B214 (C1-20, extension) Sales Return: BAR_DATA and BAR_DETL rows for every returned line, the sold tag included; the web writes none

**Severity / owner:** High (the returned piece and the tag-less line never enter the tag table; Tag Stock and tag history differ). WP-T2F. Effort M. Extends B214 (named only an item typed without a tag).

**Where:** Tran 1 > Sales Return, `TR_SALE_RTN.cs`, `modules/sales/salesReturn.ts`.

**Scenario:** R3. Desktop: Tran 1 > Sales Return, book list: Down, Enter = `Sales Return` (046); Vch Date `01122023`, Party `000203` Enter, TagNo cell `00004` Enter (Sale Bill list), pick bill 00004, Enter, `All Sales Tag In This Voucher Import?` Yes (both lines import), GrWt of row 2 `2`, LAmt `900`, Cash Amt (Payment column) `25800`, Save. Web: `/txn/sale-return`, Party `100203`, Orig Bill No `00005` (book SL), Import, Gross and Net of row 2 `2`, Cash Amt `26574`, Save Return.

**Desktop (expected):** 046/00003: `BAR_DATA` 1 row (CO_BOOK 046, VCH_NO 00003); `BAR_DETL` 2 rows `ENTRY_TYPE P, INOUT_TYPE I, VCH_TYPE GSRTN`: row 1 `TAG_NO ORG00001, ITM_GWT 2, ITM_NWT 2, ITM_FINE 2, KR_FINE 2, LBR_RATE 450, LBR_TYPE G, LBR_AMT 900, RATE_TYPE G, IT_TYPE G, TAG_TYPE G, PR_CODE OR, TBL_CODE 001, VCH_SRNO 103120117281`; row 2 `TAG_NO N`, same values, `VCH_SRNO ...282`. SL_DETL_RTN and MAIN_STOCK carry the same new `VCH_SRNO` per row (MAIN_STOCK `TR_TYPE I, ITM_SIGN +, KR_FINE 2`). Source: BAR_DATA row `TR_SALE_RTN.cs:13057-13069` (saved `:13125-13132`), BAR_DETL `:13055`, `:13150-13152`, once per Receive-grid row (loop `:13895-13901`; condition: pcs + weight + amount non-zero and the TagNo cell non-empty, `N` counts), `ENTRY_TYPE 'P'` `:13952`, `TAG_NO 'N'` for a row without a tag `:13979`; a typed item without a tag gets `NewTagNo` first (`:4596-4604`, B214).

**Web (actual):** SRT/00003 `BAR_DATA` 0 rows, `BAR_DETL` 0 rows; `SL_DETL_RTN.VCH_SRNO 7` on the tag line (the sold tag's old serial, `resolveReturnedTagIdentities`, `salesReturn.ts:163-220`, `:435`), none on the `N` line; MAIN_STOCK `VCH_SRNO 7` / none (`:604-605`); `KR_FINE 2` on both. `salesReturn.ts` only reads BAR_DETL (`:230`, `:244`) and never writes it.

**Needed:** for every returned line write one BAR_DETL row (`ENTRY_TYPE P`, the fields above, a new VCH_SRNO per row, the tag number or `N`) and one BAR_DATA header row, and give SL_DETL_RTN and MAIN_STOCK the same VCH_SRNO; a typed item without a tag also gets a generated tag number (B214). **Why:** tag history and Tag Stock read BAR_DETL; without the row the returned piece is not traceable and the next sale scan cannot find it by its new serial.

**Fix hint:** `salesReturn.ts` line builder (`:429-492`, `:604`) and a BAR writer shared with Tag Opening (B124 prefix rule).

**Verify:** R3: web BAR_DATA 1 row, BAR_DETL 2 rows (`ORG1...` and `N`), the same VCH_SRNO on SL_DETL_RTN, MAIN_STOCK and BAR_DETL.

**Evidence:** C1-20; SQL `dumpd.ps1 046 00003 SL_DETL_RTN,MAIN_STOCK,BAR_DATA,BAR_DETL`, `dumpw.cjs SRT 00003 ...`; desktop [`C1-sr-imported-desk.png`](../evidence/C1/C1-sr-imported-desk.png), [`C1-sr-saved-desk.png`](../evidence/C1/C1-sr-saved-desk.png); web [`C1-sr-imported-web.png`](../evidence/C1/C1-sr-imported-web.png), [`C1-sr-saved-web.png`](../evidence/C1/C1-sr-saved-web.png).

**Edition check:** the Receive-grid save is the Lite Sales Return path; no `MsSoftType` branch around the BAR_DETL loop.

**Related rows:** B214, B16, B04, B27 (SR_NO), B222.

---

<a id="c1-21"></a>
### B222 (C1-21) Sales Return: SL_DETL_RTN has ENTRY_TYPE `R` and no PR_CODE, RATE_TYPE, TAG_TYPE, ITM_REMARK, TAG_LBR_RATE / AMT, TBL_CODE, TOT_AMT

**Severity / owner:** Medium (the return print, the Sales Report return variant and the product-wise return graph read these columns). WP-T2F. Effort M.

**Where:** Tran 1 > Sales Return, `TR_SALE_RTN.cs`, `modules/sales/salesReturn.ts`, `txn/sale-return/page.tsx`.

**Scenario:** R3 (see B214).

**Desktop (expected):** SL_DETL_RTN 046/00003 both rows: `VCH_TYPE GSRTN, INOUT_TYPE I, ENTRY_TYPE P, TBL_CODE 001, LBR_TYPE G, LBR_RATE 450, LBR_AMT 900, TAG_LBR_RATE 450, TAG_LBR_AMT 900, TOT_AMT 12900, NET_AMT 12900, RATE_TYPE G, IT_TYPE G, TAG_TYPE G, PR_CODE OR, ITM_REMARK GOLD ORNAMETNS, ITM_FINE 2, RATE_WITH N`. Source: `ENTRY_TYPE 'P'` `TR_SALE_RTN.cs:14299`, ITM_REMARK `:14319`, TAG_LBR_RATE / AMT `:14446-14450`, TOT_AMT `:14466`, RATE_TYPE `:14501`, PR_CODE `:14505`, TAG_TYPE `:14509`.

**Web (actual):** SRT/00003: `VCH_TYPE SRT, INOUT_TYPE I, ENTRY_TYPE R, LBR_TYPE N, LBR_RATE 450, LBR_AMT 900, NET_AMT 12900, TAX_PRC 3, RTN_IT_TAX_AMT 387` and none of `TBL_CODE, TAG_LBR_RATE, TAG_LBR_AMT, TOT_AMT, RATE_TYPE, TAG_TYPE, PR_CODE, ITM_REMARK`. `salesReturn.ts:429-492` writes `ENTRY_TYPE 'R'` and takes the other columns from `line.in.*`; the Import fills only item, tag, pcs, gross, net, touch, rate and making (`sale-return/page.tsx:340-352`), so they stay NULL. IT_TYPE is probably blank too (the day-book rows show IT_TYPE `O`, B223); the tester's web dump does not list it: to confirm.

**Needed:** write the desktop's values: `ENTRY_TYPE 'P'`, PR_CODE / RATE_TYPE / IT_TYPE / TAG_TYPE from ITEM_MAST or the tag, the tag's labour in TAG_LBR_RATE / TAG_LBR_AMT, TBL_CODE from the counter, ITM_REMARK (item name), `TOT_AMT = NET_AMT` in a book without tax (B211), LBR_TYPE from the line (B120). Carry them with the Import. **Why:** the reports and the reprint read these columns.

**Fix hint:** `salesReturn.ts:429-492` and the Import mapping in `sale-return/page.tsx:340-352`.

**Verify:** R3: each SL_DETL_RTN row has the values above.

**Evidence:** C1-21; SQL as in B214; desktop [`C1-sr-saved-desk.png`](../evidence/C1/C1-sr-saved-desk.png); web [`C1-sr-saved-web.png`](../evidence/C1/C1-sr-saved-web.png).

**Edition check:** Lite Sales Return book 046.

**Related rows:** B04 (RTN_* header only), B211, B43, B214, B223.

---

<a id="c1-22"></a>
### B223 (C1-22) Sales Return: the day-book rows have IT_TYPE `O`, SIGN `+` and extra party and GST rows; the desktop writes item rows with the item's IT_TYPE and SIGN `-`

**Severity / owner:** Medium (the Rojmel report's gold in / out columns read IT_TYPE and SIGN). WP-T2F. Effort S-M.

**Where:** Tran 1 > Sales Return, `Ac_Rojmel.cs`, `TR_SALE_RTN.cs`, `modules/sales/salesReturn.ts`.

**Scenario:** R3 (see B214).

**Desktop (expected):** ROJ_MEL_DATA 046/00003: 2 rows, one per returned line: `AC_CODE 00003, LD_CODE 000203, DR_AMT 12900, IT_TYPE G, SIGN -, ITM_PCS 1, ITM_GWT 2, ITM_NWT 2, ITM_RATE 6000, ITM_AMT 12000, LBR_RATE 450, LBR_AMT 900, NET_AMT 12900, IT_DESC GOLD ORNAMETNS, IT_CODE ORG`; no party and no cash row. Source: `SaleReturn_RojMel` (`Ac_Rojmel.cs:584-615`, called at `TR_SALE_RTN.cs:13423`): in a book that is not type T one row per SL_DETL_RTN line (key `02`, `AC_CODE` = the group's SALE_AC, `DR_AMT = NET_AMT`, `IT_TYPE` of the item, `SIGN '-'`; `:590`), the items given from SL_DETL as key `04` (`:594`, G202), a party row only when RTN_BILL_OS is non-zero (`:586`), cheque / card / kasar rows only when RTN_CHQ_AMT / RTN_CARD_AMT / RTN_KASAR_AMT is non-zero (`:596-606`), a GST row only when TAX_AMT is non-zero (`:608`); a cash refund writes none. A type T book uses another shape (party row key `02` `'RTN - name'`, `:588`; not compared in the lab).

**Web (actual):** SRT/00003: 4 rows: two item rows `DR_AMT 12900, IT_TYPE O, SIGN +` (no labour columns), a party row `CR_AMT 26574, AC_CODE 100203, LD_CODE SALES, IT_TYPE A` and a GST row `DR_AMT 774`. `salesReturn.ts:640-679` calls `buildSaleRojmel(..., false)`, which writes SIGN `+`, takes IT_TYPE from `line.in.itType` (blank after the Import, so `O`) and writes the party and tax rows unconditionally.

**Needed:** after B43 (per-line ledger pairs) and B222 (IT_TYPE) rebuild the day-book rows from `SaleReturn_RojMel` per book type: one row per returned line, IT_TYPE of the item, SIGN `-` on the Dr row, with LBR_RATE and LBR_AMT, and a party / tender / GST row only under the desktop's conditions. **Why:** a return shows with the wrong metal direction and extra money rows in the Rojmel.

**Fix hint:** `salesReturn.ts` Rojmel builder (`:640-679`; the `buildReturnLedger` / `payoutLegs` family named in B43).

**Verify:** R3: web ROJ_MEL_DATA 2 rows, `IT_TYPE G`, `SIGN -`.

**Evidence:** C1-22; SQL `dumpd.ps1 046 00003 ROJ_MEL_DATA`, `dumpw.cjs SRT 00003 ROJ_MEL_DATA`; desktop [`C1-sr-saved-desk.png`](../evidence/C1/C1-sr-saved-desk.png); web [`C1-sr-saved-web.png`](../evidence/C1/C1-sr-saved-web.png).

**Edition check:** Lite Sales Return book 046.

**Related rows:** B43 (AC_DATA layout), B211 (GST), B222, G202 (items given).

---

<a id="spec-estimate"></a>
### U240 (spec C1-estimate) Sales walk-in party: Enter in the Party Name box does not ask `Creat New Addres ?`

**Severity / owner:** Low. WP-T3. Effort S. From `findings/specs/C1-estimate.md` section 3, checked in source; the tester saw the box on the Estimate, it runs in every sales book.

**Where:** Tran 1 > Sales, Party Name box, `TR_SALE.cs`, `txn/sales/page.tsx`.

**Scenario:** Desktop: Tran 1 > Sales > `Estimate` (or any book), party `00045` (default) Enter, type a free name `C1 WALKIN`, Enter. Web: `/txn/sales`, party `WALKIN`, type a name in Party Name, Enter.

**Desktop (expected):** a message box `Creat New Addres ?` (Yes / No, No default; [`C1-estimate-newaddress-desk.png`](../evidence/C1/C1-estimate-newaddress-desk.png)). Yes shows the inline address panel `PanelAdd` and puts the cursor in its first line; No goes to the first TagNo cell. Source: `tAcName_KeyDown` Enter branch (`TR_SALE.cs:19534-19596`, the question `:19584`, panel `:19586`); the name box is editable only for the free-name accounts `00045`, `00040`, `00100` (`:19474-19480`) and Enter on the party goes to it only for those (`:17835-17840`).

**Web (actual):** no such question (no match in `web/`); the name is a plain box (`sales/page.tsx:899`).

**Needed:** add the question after the name Enter for the three free-name accounts; Yes opens the address entry, No continues to the grid. **Why:** same keyboard flow for a walk-in bill.

**Verify:** walk-in party, type a name, Enter: the question appears; No moves to the first item row.

**Evidence:** spec C1-estimate; desktop [`C1-estimate-newaddress-desk.png`](../evidence/C1/C1-estimate-newaddress-desk.png).

**Edition check:** no edition condition at the cited lines.

**Related rows:** U118 (Enter after Party), U221 (the Wh Sales twin, done).

---

### G205 (spec C1-estimate) The company settings `ESTMATE_TAX` and `ESTMATE_BANK_LOCK` are stored but Sales ignores them

**Severity / owner:** Low (not visible with the defaults `N`). WP-T3, with G201. Effort S. Source-only: not seen in the lab.

**Where:** Tran 1 > Sales, Estimate book (type M), `TR_SALE.cs`, `txn/sales/page.tsx`, `modules/sales/`.

**Desktop (expected):** with `MsTaxWithEstmate = 'Y'` (setting `ESTMATE_TAX`, "Estmate With Tax") the GST row is preset in a book that is not type T as in a tax invoice (`TR_SALE.cs:14168`); with `MsEstmateBankLock = 'Y'` (`ESTMATE_BANK_LOCK`, "Estmate Then Bank Rec Lock") the card and cheque rows are read-only in a book that is not type T (`:18187`).

**Web (actual):** both keys exist in the settings catalog and the company clone (`settingsCatalog.ts:868-881`, `companySettings.ts:22`, `:63`) but no Sales code reads them (no match in `sales/page.tsx`, `lib/`, `modules/sales/`).

**Needed:** read both settings in the Sales screen and apply the two rules for books that are not type T. **Why:** a shop that runs estimates with tax or locks bank receipts in estimates gets the desktop behaviour.

**Verify:** `ESTMATE_TAX = Y`: a new Estimate bill opens with the GST row; `ESTMATE_BANK_LOCK = Y`: Card and Cheque cannot be typed in the Estimate.

**Evidence:** `findings/specs/C1-estimate.md` section 7; `unified/src/csharp_nextdm/DataCareNext/MS_OPNCOMP.cs` loads both settings.

**Related rows:** G201 (Estimate book not seeded).

---

## Re-check of C1-01 to C1-14 on the Lite desktop (web 74afeb57)

| Finding | Plan row | Result | Evidence |
|---|---|---|---|
| C1-01 Sales bill discount, TAX_DATA / IT_TAX_AMT | B128 | still reproduces: desktop 026/00004 TAX_DATA NET_AMT 77,400 / DISC 500, web SL/00005 76,900 / 500; IT_TAX_AMT 384.50 / 1,922.50 vs 387 / 1,935; IT_DISC_AMT 83.33 / 416.67 vs NULL. The Pro-build caveat is gone (rows by the Lite exe). | [`C1-sales-saved-desk.png`](../evidence/C1/C1-sales-saved-desk.png), [`C1-sales-saved-web.png`](../evidence/C1/C1-sales-saved-web.png) |
| C1-02 Sales Enter order | U209 | still reproduces (web grid has Touch% and Fine, desktop has LType, LbrAmt, TotAmt, Tax%, NetAmt and the stone grid after GrWt) | [`C1-sales-rows-desk.png`](../evidence/C1/C1-sales-rows-desk.png), [`C1-sales-rows-web.png`](../evidence/C1/C1-sales-rows-web.png) |
| C1-03 Card bank account help | U210 | still reproduces (Card 1000, Enter goes to UPI, no help) | none |
| C1-04 Party box | B203 (done), U201, U118 | partly fixed: unknown code opens the list; typing still appends to `WALKIN`; Enter on a party goes to Apr No | [`C1-sales-unknownparty-web.png`](../evidence/C1/C1-sales-unknownparty-web.png) |
| C1-05 Order / Return tax | B210, B211 | still reproduces on real saves (SO 38,700 vs 39,861 with TAX_CODE blank; SR 25,800 vs 26,574 with 2 TAX_DATA rows) | [`C1-so-adv-desk.png`](../evidence/C1/C1-so-adv-desk.png), [`C1-so-saved-web.png`](../evidence/C1/C1-so-saved-web.png), [`C1-sr-open-web.png`](../evidence/C1/C1-sr-open-web.png) |
| C1-06 Books | G201 | still reproduces; a real Estimate 032/00001 saved (MIXSL, O, no tax); web posting already handles type M | [`C1-sales-booklist-desk.png`](../evidence/C1/C1-sales-booklist-desk.png), [`C1-sr-booklist-desk.png`](../evidence/C1/C1-sr-booklist-desk.png), [`C1-estimate-saved-desk.png`](../evidence/C1/C1-estimate-saved-desk.png) |
| C1-07 Customer name | B212 | still reproduces, also SL_ORD_ADJ, AC_DATA LDR_NAME `CASH -`, ROJ_MEL AC_NAME and the Order Cancel list | [`C1-so-party-desk.png`](../evidence/C1/C1-so-party-desk.png), [`C1-oc-list-web.png`](../evidence/C1/C1-oc-list-web.png) |
| C1-08 Sales Order Enter order | U222 | still reproduces; typed DelDate `10122023` saved as 2023-12-10 | [`C1-so-row-desk.png`](../evidence/C1/C1-so-row-desk.png), [`C1-so-open-web.png`](../evidence/C1/C1-so-open-web.png) |
| C1-09 Return labour / import | rejected | stays rejected; web has `Import` + `Import remaining` buttons where the desktop asks `All Sales Tag In This Voucher Import?` (`TR_SALE_RTN.cs:16554`), same outcome: record in `desktop-adaptations.md` | [`C1-sr-importq-desk.png`](../evidence/C1/C1-sr-importq-desk.png), [`C1-sr-edited-desk.png`](../evidence/C1/C1-sr-edited-desk.png) |
| C1-10 Return open / print | U20 (done), U104, B03, B40 | partly fixed: cursor in Vch No on open, Print Menu after Save; print layout and out-of-year message not re-run | [`C1-sr-saved-web.png`](../evidence/C1/C1-sr-saved-web.png) |
| C1-11 Order Cancel | B212, G201 | amounts, sides, ledger legs and SL_ORD_ADJ equal (081/00002 vs ORC/00002); blank Ac Name (B212), VCH_TYPE / INOUT_TYPE (G201 decision), PAID_AC code space | [`C1-oc-list-desk.png`](../evidence/C1/C1-oc-list-desk.png), [`C1-oc-saved-web.png`](../evidence/C1/C1-oc-saved-web.png) |
| C1-12 SL_DETL columns | B213 | corrected by C1-15: KR_FINE and ITM_REMARK of a tag-less line are 0 / empty on the desktop too | [`C1-sales-rows-desk.png`](../evidence/C1/C1-sales-rows-desk.png) |
| C1-13 Return exchange | G202 | still reproduces (one "Returned Items" grid, no items-given grid, no Payment / Received panel) | [`C1-sr-imported-desk.png`](../evidence/C1/C1-sr-imported-desk.png) |
| C1-14 Untagged return item | B214 | not re-run; widened by C1-20 to every returned line | [`C1-sr-saved-desk.png`](../evidence/C1/C1-sr-saved-desk.png) |

## Rejected

- **C1-09:** unchanged: the labour amount stays when the weight is edited on the desktop and the web recalculates at once, the import message texts match; not a defect. New note: the two web import buttons replace the desktop's Yes / No question (adaptation to record).
- **C1-19, the "Net Amt leaves out the labour" part:** not confirmed (the screenshot was taken before the Labour cell was left; the web adds labour on leaving the cell, `lib/salesOrderForm.ts:260-355`). Only the missing totals panel is filed (U239).
- **C1-18, ORD_DEL_DATE:** not a defect (the web saves a typed line delivery date, `salesOrder.ts:1130`); the mandatory entry is U222.

_Lab notes (not web findings): the item-image database `NextImage` is missing on `.\SQLEXPRESS`, so every tag or item pick on the desktop pauses about 30 s with an unhandled-exception box (Continue pressed); desktop View print answers `Error Found: Exception from HRESULT: 0x800A5023`; two tabs (`Purchase 1`, `Sales 2`) were left open by another session and were not touched._
