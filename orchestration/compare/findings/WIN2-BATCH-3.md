# Win(2) desktop-vs-web comparison, batch 3, lane C1 (Sales, Sales Return, Sales Order, Order Cancel): developer findings

Full detail behind the plan rows B210-B214, U222, G201, G202 of `orchestration/LITE-FINISH-PLAN.md`. Lab: 1-2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01, year 2023-24, working-year date 01/12/2023) against web `main` 71d4c6ed; every claim re-checked on 2 Dec against the Jun 2026 desktop source and `origin/main` 32f63b92 (no cited web code changed in between). Parties: `C1 RAMESH` (desktop `000203`, web `100203`, Gujarat, local) and `C1 PUNE` (desktop `000204`, web `100204`, Maharashtra, inter-state); item `ORG` (GOLD ORNAMETNS). Desktop vouchers written by the Lite build: Sales Return 046/00001, 046/00002, Sales Order 020/00001 (header rows only), Order Cancel 081/00001. Desktop Sales 026/00001-2 were written by the old 2020 Pro build (the Lite desktop could not save a Sales: missing table UPI_DATA, a lab-setup issue, not a web finding), so findings that rest only on those rows say so.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B210 | Tran > Sales Order | Always adds 3% GST; desktop book is tax-free unless type T | High | WP-T3 |
| B211 | Tran > Sales Return | Always reverses 3% GST; desktop book is tax-free unless type T | High | WP-T2 |
| B212 | Tran > Sales Order, Order Cancel | Customer name not filled and saved blank | Medium | WP-T3 |
| B213 | Tran > Sales | SL_DETL PR_CODE, RATE_TYPE, ITM_REMARK, KR_FINE blank on a tag-less line | Medium | WP-T3 |
| B214 | Tran > Sales Return | Returned item typed without a tag: no new tag, no BAR rows | High | WP-T2 |
| U222 | Tran > Sales Order | Enter order and columns differ from the desktop grid | Medium | WP-T3 |
| G201 | Sales / Sales Return books | No Estimate and no Credit Note book in a new company | Medium | WP-T3 |
| G202 | Tran > Sales Return | No "items given" grid, no Payment / Received (exchange) | High | WP-T2 |

---

<a id="b210"></a>
### B210 — Sales Order always adds 3% GST; the desktop Sales Order book is tax-free unless the book type is 'T'

**Severity / owner:** High (order total, advance balance and the printed order are wrong by 3%). WP-T3. Effort S-M.

**Where:** Tran 1 > Sales Order, `/txn/sales-order`, `TR_SALE_ORD.cs`.

**Scenario:** customer `C1 RAMESH`, item `ORG`, 1 pc, gross 6, net 6, rate 6000, labour 450/g (labour amount 2,700), advance 5,000 cash. Desktop: Tran 1 > Sales Order (opens at once, no book list), Vch Date `01/12/2023`, Enter, Enter, Party `000203` Enter, TagNo Enter, ItCode `ORG` Enter, Design Enter, Size Enter, Remark Enter, Pcs `1`, GrWt `6`, stone grid Enter, LsWt Enter, NetWt Enter, RtFix Enter, ItRate `6000`, ItAmt Enter, LType Enter, LbrRate `450`, LbrAmt Enter, OthAmt Enter, DelDate `10122023` Enter, Esc, Enter on the Tax row, click the Upi / Cash Amt cell, `5000` Enter, Save. Web: `/txn/sales-order`, Customer `100203` Enter, row ORG, 1, 6, 6, rate 6000, labour rate 450, Advance 5000, Save Sales Order.

**Desktop (expected):** the Sales Order opens with a default tax row only when the book type is T (`TR_SALE_ORD.cs:8462-8477`: `FormBookType == "T"`, company tax code `MsTaxCode`; the extra `SSRegSrNo == "one customer's registration"` term is a client-specific branch). The Lite "Sales Order" book 020 has `BOOK_DATA.BOOK_TYPE 'F'`, so the Tax row stays blank and a blank Enter fills `TAX FREE`, rate `0.00`, code `00` (`:11054-11059`; saved as `TAX_CODE` at `:9120`). The operator can still pick a tax from the help list in that cell (`:10985-11044`). Screen after Enter on the Tax row: `Tax Amt: TAX FREE 0.00 0.00`, `Net Amt 38700.00`, `Total Amt 38700.00`, `Tot Adv Amt 5000.00`, `Panding Amt 33700.00` ([`l-so-adv-desk.png`](../evidence/C1/l-so-adv-desk.png)). Saved `SL_ORD_DATA` 020/00001 (Lite build): `NET_AMT 38700, TAX_CODE 00, TOT_AMT 38700, ADV_AMT 5000, CASH_AMT 5000`, no TAX_PRC/TAX_AMT.

**Web (actual):** the form opens with `Tax %` = `3` (`blankOrderHeader()` in `web/apps/web/lib/tourOrderForm.ts:326`; the free box is `app/(app)/txn/sales-order/page.tsx:598-605`, [`s7-ready-web.png`](../evidence/C1/s7-ready-web.png)). SOR/00001: `NET_AMT 38700, TAX_PRC 3, TAX_AMT 1161, TOT_AMT 39861`, `TAX_CODE` blank (`api/src/modules/sales/salesOrder.ts:1022, :1050`). The customer is quoted 39,861. The web seed gives the Sales Order book no `BOOK_TYPE` (`seedCompany.ts` SOR entry), and the page never reads it, while Sales does (`sales/page.tsx:418`).

**Needed:** replace the Tax % box by a tax picker (TAX_MAST names, like Sales after WP-X1F) whose default comes from the book type: F or blank: `TAX FREE`, 0, code `00`, TAX_AMT 0, total = net; T: the company default tax row (`MsTaxCode`). Save TAX_CODE. **Why:** the customer is quoted and advanced against 39,861 where the desktop says 38,700.

**Fix hint:** `sales-order/page.tsx` (tax picker, read `BOOK_TYPE` of the chosen book as `sales/page.tsx:284, :418` does), `lib/tourOrderForm.ts:326` (default blank), `salesOrder.ts:1022-1050`; keep Tour Order unchanged if it shares `blankOrderHeader`.

**Verify:** company whose Sales Order book is type F: the scenario gives web total 38,700.00 and `SELECT "TAX_CODE","TAX_PRC","TAX_AMT","NET_AMT","TOT_AMT","ADV_AMT" FROM "SL_ORD_DATA" WHERE "CO_BOOK"='SOR' AND "VCH_NO"='<n>'` = `00`, 0, 0, 38700, 38700, 5000. Same order in a T book: the company tax (3%) is preset as a named tax.

**Evidence:** C1-05; desktop [`l-so-grid-desk.png`](../evidence/C1/l-so-grid-desk.png), [`l-so-adv-desk.png`](../evidence/C1/l-so-adv-desk.png); web [`s7-ready-web.png`](../evidence/C1/s7-ready-web.png). SQL `lanes\C1\dumpd.ps1 020 00001 SL_ORD_DATA,SL_ORD_DETL,SL_ORD_ADJ`; `node lanes\C1\dumpw.cjs SOR 00001`; `SELECT "CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_TYPE" FROM "BOOK_DATA"` (desktop 020 F, web SOR null).

**Edition check:** Lite book 020 is enabled (`CUR_USE 'Y'`); the rule has no `MsSoftType` condition. Rows are from the Lite desktop.

**Related rows:** B211 (same rule for Sales Return), G201 (T/M books), `desktop-adaptations.md` (Sales blank-tax rule), G07 (Sales Order other gaps, not tax).

---

<a id="b211"></a>
### B211 — Sales Return always reverses 3% GST; the desktop Sales Return book is tax-free unless the book type is 'T'

**Severity / owner:** High (GST register and party ledger differ by 3% on every return in the plain return book). WP-T2. Effort S-M.

**Where:** Tran 1 > Sales Return, `/txn/sale-return`, `TR_SALE_RTN.cs`.

**Scenario:** return of bill 026/00001 (10 g ORG, 3% GST on the sale), cut to 2 g, cash refund. Desktop: Tran 1 > Sales Return > book list > "Sales Return", Sale Bill `00001` (year 2023-2024, book 026) Enter, answer Yes to `All Sales Tag In This Voucher Import?`, change GrWt to `2`, Enter through the row, cash 16,500, Save. Web: `/txn/sale-return`, Orig Bill No `00001`, Import, gross/net 2.

**Desktop (expected):** the GST row (tax code `10`) is preset only when `FormBookType == "T"` (`TR_SALE_RTN.cs:10017-10030`). Lite book 046 "Sales Return" is type F (book 346 "Credit Note" is T), so after importing the taxed bill the panel shows `Net Amt 64500.00, Sale Tax 0.00, Total Amt 64500.00, Os Amt 64500.00` ([`l-sr-bill2-desk.png`](../evidence/C1/l-sr-bill2-desk.png)). Saved 046/00001-2: `SL_DATA RTN_NET_AMT 16500, RTN_TOT_AMT 16500, RTN_CASH_AMT 16500`, no `TAX_DATA` row, `AC_DATA` 4 rows (party Cr, return account Dr, cash Dr/Cr), no GST leg.

**Web (actual):** `taxRatePct` starts at `'3'` (`sale-return/page.tsx:240`) and an import sets it from the bill (`:307`; `salesReturn.ts:784` `Number(hdr[0].TAX_PRC ?? 3)`). SRT/00001: `TAX_PRC 3, TAX_AMT 387, TOT_AMT 13287`, 2 `TAX_DATA` rows, an `AC_DATA` GST leg (5 rows). Web SRT book has `BOOK_TYPE` null.

**Needed:** the Sales Return tax follows the book type like Sales: F or blank: no tax row, tax 0, no TAX_DATA, no GST leg; T (Credit Note): preset company GST code 10 as a named tax from the list. **Why:** a return from a plain book reverses GST the desktop never reverses; the GST return and the customer ledger differ by 3%.

**Fix hint:** `sale-return/page.tsx` (book type from `BookSelect`, default tax, do not copy the bill's rate into an F book), `salesReturn.ts:308-312, :784`; with B113 (send the tax code).

**Verify:** book 046 (type F): return 2 g at 450/g: web total 900 + net, `SELECT count(*) FROM "TAX_DATA" WHERE "CO_BOOK"='SRT' AND "VCH_NO"='<n>'` = 0, no GST `AC_DATA` leg; the same return in a type T book: GST 3% row and leg.

**Evidence:** C1-05; desktop [`l-sr-bill2-desk.png`](../evidence/C1/l-sr-bill2-desk.png), [`l-sr-esc-desk.png`](../evidence/C1/l-sr-esc-desk.png); web [`s6-ready-web.png`](../evidence/C1/s6-ready-web.png). SQL `lanes\C1\dumpd.ps1 046 00001`; `node lanes\C1\dumpw.cjs SRT 00001`.

**Edition check:** books 046 and 346 are enabled in the Lite company; no `MsSoftType` condition at the cited lines (other `MsSoftType` terms in this file, `:2929, :3595, :5226, :10092, :13380`, are for types A/E and do not touch the tax row).

**Related rows:** B210, B113, G201 (Credit Note book not seeded), B04, B22.

---

<a id="b212"></a>
### B212 — Sales Order: the customer name is not filled from the party and is saved blank

**Severity / owner:** Medium (the order list, the Order Cancel list and the prints show orders without a customer name). WP-T3. Effort S.

**Where:** Tran 1 > Sales Order (`TR_SALE_ORD.cs`), Other > Order Cancel (`TR_SL_ORD_ADJ.cs`).

**Scenario:** the scenario of B210, then Order Cancel. Desktop: Other > Order Cancel, date `02122023`, Enter (OrdNo), Enter opens the pending-order list, Enter picks 00001. Web: `/txn/order-cancel`, "Pending orders (F1)", pick SOR 00001.

**Desktop (expected):** after the party code Enter the name `C1 RAMESH` shows beside the code ([`l-so-grid2-desk.png`](../evidence/C1/l-so-grid2-desk.png)); `SL_ORD_DATA.AC_NAME = tAcName.Text` (`TR_SALE_ORD.cs:9118`) = `C1 RAMESH`; the cancel row copies it (`TR_SL_ORD_ADJ.cs:3545`, `AC_NAME = mSG[i,3]`), and the Order Cancel grid column Ac Name shows `C1 RAMESH` ([`l-oc-picked2-desk.png`](../evidence/C1/l-oc-picked2-desk.png)).

**Web (actual):** the Customer Name box stays empty after the code ([`s7-ready-web.png`](../evidence/C1/s7-ready-web.png)): the `PartyPicker` at `sales-order/page.tsx:581-589` fills the name only when a row is picked from its list (`onPick`), and it does not pass `resolveTypedCode`, so a typed code plus Enter never resolves. `salesOrder.ts:1020` saves `input.acName ?? null`: SOR/00001 has no AC_NAME; ORC/00001 `SL_ORD_ADJ.AC_NAME` blank, the grid Ac Name cell is empty ([`s8-picked-web.png`](../evidence/C1/s8-picked-web.png); `orderCancel.ts:536` copies `row.order.acName`).

**Needed:** Enter on a valid customer code fills the name from AC_MAST and saves it in SL_ORD_DATA.AC_NAME; when the payload name is blank, the writer defaults it from AC_MAST. An unknown code opens the party help (same rule as B203). **Why:** the order list and cancel list are unreadable without names.

**Fix hint:** `sales-order/page.tsx` customer picker: `resolveTypedCode`; `salesOrder.ts` default AC_NAME from AC_MAST. Orders already saved with a blank name can be read with a join on AC_MAST in the Order Cancel pending list.

**Verify:** new order for `100203`: name shows `C1 RAMESH`; `SELECT "AC_NAME" FROM "SL_ORD_DATA" WHERE "CO_BOOK"='SOR' AND "VCH_NO"='<n>'` = `C1 RAMESH`; Order Cancel F1 list and grid show it and `SELECT "AC_NAME" FROM "SL_ORD_ADJ"` is filled.

**Evidence:** C1-07 and C1-11; web [`s7-ready-web.png`](../evidence/C1/s7-ready-web.png), [`s8-picked-web.png`](../evidence/C1/s8-picked-web.png), [`s8-saved-web.png`](../evidence/C1/s8-saved-web.png); desktop [`l-so-grid2-desk.png`](../evidence/C1/l-so-grid2-desk.png), [`l-oc-picked2-desk.png`](../evidence/C1/l-oc-picked2-desk.png), [`l-oc-pend2-desk.png`](../evidence/C1/l-oc-pend2-desk.png). SQL `node lanes\C1\dumpw.cjs SOR 00001`, `qw 'SELECT "CO_BOOK","AC_NAME" FROM "SL_ORD_ADJ"'`.

**Edition check:** shared Sales Order / Order Cancel code, no edition branch.

**Other Order Cancel differences found (no row):** Order Cancel amounts, signs, AC_DATA and ROJ_MEL_DATA rows match (SL_ORD_ADJ `ORD_SIGN -`, `ORD_AMT 5000`, `PAID_AMT 5000`, AC_DATA 2 rows, ROJ_MEL_DATA 1 row). `PaiidAc` shows `CASH` (web account code) where the desktop shows `00001`, and the ledger leg keys differ (`...ORC00001 101/102` vs `...08100001 001/002`): web code space and D10, not defects. `SL_ORD_ADJ.SR_NO` is 1 on the web, 0 on the desktop (`TR_SL_ORD_ADJ.cs:3526-3540` does not set it): cosmetic. `VCH_TYPE` / `INOUT_TYPE` differences are G201.

**Related rows:** B203 (party unknown code), B127, U16 (done).

---

<a id="b213"></a>
### B213 — Sales: SL_DETL PR_CODE, RATE_TYPE, ITM_REMARK and KR_FINE stay blank on a tag-less line

**Severity / owner:** Medium (the product-wise sales graph groups on `SL_DETL.PR_CODE`, `graphReport.ts:382-388`; item description and fine columns read blank). WP-T3. Effort S.

**Where:** Tran 1 > Sales, `/txn/sales`, `TR_SALE.cs` and `sales.ts`.

**Scenario:** the sale of one tag-less line of `ORG` (10 g, rate 6000, labour 450/g, discount 500, 3% GST) of C1-01 (Sales B128 scenario); then dump the SL_DETL row.

**Desktop (expected):** picking the item fills the grid cells PR_CODE (col 61), IT_TYPE (59), TAG_TYPE (60) and RATE_TYPE (58) from ITEM_MAST (`TR_SALE.cs:12830-12833`); ITM_REMARK (col 75) is the Print Name box filled with the item name; save writes `KR_FINE`, `RATE_TYPE`, `PR_CODE`, `ITM_REMARK` from those cells (`:15443-15449`). Desktop 026/00001 (written by the old 2020 Pro build): `PR_CODE OR, RATE_TYPE G, ITM_REMARK GOLD ORNAMETNS, KR_FINE 10, KR_NET_WT 10, TBL_CODE 001, LBR_TYPE G`. The PR_CODE, RATE_TYPE and ITM_REMARK assignments are unconditional in the source; **KR_FINE for a tag-less line: confirm on the Lite desktop** (col 48 is computed on leaving the touch/weight cells).

**Web (actual):** SL/00001 SL_DETL has no `PR_CODE`, `RATE_TYPE`, `ITM_REMARK`; `KR_FINE` is copied only from the tag instance. `sales.ts:1257-1262` writes `c.in.prCode ?? ''`, `c.in.rateType ?? ''`, `c.in.remark ?? ''` and `KR_FINE: c.in.karigarFine != null ? ... : tagStock?.KR_FINE`. The Sales page keeps these as optional "full grid" columns (`sales/page.tsx` `prCode`, `rateType`), not filled when the item is picked. (EMP_CODE blank is G108, no default employee, not repeated here.)

**Needed:** when the item is picked (or on save when the payload has none) take PR_CODE, RATE_TYPE, IT_TYPE/TAG_TYPE from ITEM_MAST and ITM_REMARK from the item name (Print Name); KR_FINE of a tag-less line as the desktop grid computes it. **Why:** product-wise reports and graphs, and the printed item description.

**Fix hint:** `sales.ts:1257-1262` default from ITEM_MAST when the payload has none; `sales/page.tsx` item pick sets the same fields.

**Verify:** sale of a tag-less ORG line: `SELECT "PR_CODE","RATE_TYPE","ITM_REMARK","KR_FINE" FROM "SL_DETL" WHERE "CO_BOOK"='SL' AND "VCH_NO"='<n>'` = `OR`, `G`, `GOLD ORNAMETNS`, desktop value.

**Evidence:** C1-12; SQL `lanes\C1\dumpd.ps1 026 00001` vs `node lanes\C1\dumpw.cjs SL 00001 SL_DETL`.

**Edition check:** the item-pick block applies to every Lite sale; the Pro-build row is only the data source for the expected values, the source lines above back the first three columns.

**Related rows:** G108 (employee), U25, B27, B25 (other SL_DETL columns).

---

<a id="b214"></a>
### B214 — Sales Return: a returned item typed without a tag becomes a new tag on the desktop; the web keeps it as `N` and writes no BAR rows

**Severity / owner:** High (the returned piece is not in Tag Stock, so it cannot be sold or scanned by tag again). WP-T2. Effort M.

**Where:** Tran 1 > Sales Return, `/txn/sale-return`, `TR_SALE_RTN.cs`, `salesReturn.ts`.

**Scenario:** Desktop: Sales Return book "Sales Return", party `000203`, "Receive Item" grid: RecCode `ORG` Enter, TagNo left blank, Counter 001, Pcs 1, GrWt 2, Rate 6000, LRate 450, cash 6450 (the C1-13 voucher). Web: `/txn/sale-return`, Party `100203`, item `ORG`, Pcs 1, Gross 2, Net 2, Rate 6000, Making 450, Cash 13,287 (includes the 3% GST of B211), Save Return.

**Desktop (expected):** a new row has `mSG_PR[row,57] = "A"` (`TR_SALE_RTN.cs:3788`); on leaving the item cell with a blank tag on the last row `NewTagNo` runs (`:4596-4604`; numbering `:4666+`, from BAR_DETL TAG_SRNO by PR_CODE and TAG_TYPE, or SRNO_MAST, or `RepitTagNo` when `MsTagRpt = 'Y'`): tag `ORG00001`. Imported lines keep col 57 = `E` (`:10436`) and no tag is made. Saved (046/00002, Lite build): `SL_DETL_RTN TAG_NO ORG00001, TAG_SRNO 1, VCH_SRNO 103120202181, TAG_TYPE G`; `MAIN_STOCK TAG_NO ORG00001, VCH_SRNO 103120202181, TR_TYPE I, ITM_SIGN +`; `BAR_DATA` 1 row, `BAR_DETL` 1 row (`TAG_NO ORG00001, ENTRY_TYPE P, ITM_GWT 2, ITM_NWT 2, KR_FINE 2, TAG_SRNO 1, PR_CODE OR, RATE_TYPE G`), written in the save block around `:13057` and `:13140`. For the imported tag-less line (046/00001) the BAR_DETL row has `TAG_NO N` and `VCH_SRNO 103120201011`.

**Web (actual):** SRT/00002: `SL_DETL_RTN.TAG_NO N`, `MAIN_STOCK.TAG_NO N`, `BAR_DATA` 0 rows, `BAR_DETL` 0 rows (also SRT/00001). `salesReturn.ts:432` and `:611` write `str(line.in.tagNo) || 'N'`; there is no tag generation (only `TAG_SRNO` passthrough, `:471`).

**Needed:** a typed return line without a tag gets a generated tag (same numbering as `NewTagNo`), a BAR_DATA and BAR_DETL row and the tagged MAIN_STOCK row with VCH_SRNO; imported lines stay as they are. **Why:** the shop sells the returned piece again by tag; Tag Stock must list it.

**Fix hint:** `salesReturn.ts` line builder; reuse the tag-number generator of Tag Opening / Only Tag Entry (B124 notes its prefix rule). Counter code rule B16 is the same code path.

**Verify:** the scenario: `SELECT "TAG_NO","ENTRY_TYPE","ITM_GWT","KR_FINE" FROM "BAR_DETL" WHERE "CO_BOOK"='SRT' AND "VCH_NO"='<n>'` = 1 row with the new tag; `SELECT count(*) FROM "BAR_DATA"` for the voucher = 1; Tag Stock report lists it at 2.000 g.

**Evidence:** C1-14, C1-13; SQL `lanes\C1\dumpd.ps1 046 00002 BAR_DATA,BAR_DETL`, `node lanes\C1\dumpw.cjs SRT 00002 BAR_DATA,BAR_DETL,MAIN_STOCK`; desktop [`l-x13-desk.png`](../evidence/C1/l-x13-desk.png), [`l-x17-desk.png`](../evidence/C1/l-x17-desk.png).

**Edition check:** no edition condition at the cited lines; rows are from the Lite desktop.

**Related rows:** B16, B04, B124, G202.

---

<a id="u222"></a>
### U222 — Sales Order item row: Enter order and columns differ from the desktop grid

**Severity / owner:** Medium (an operator trained on the desktop types the rate into the RtFix cell or never reaches the delivery date). WP-T3. Effort M.

**Where:** Tran 1 > Sales Order, `/txn/sales-order`, `TR_SALE_ORD.cs`.

**Scenario:** new order, party selected, first item row, press Enter after every value, both apps.

**Desktop (expected):** TagNo, ItCode (typing `ORG` Enter is accepted without opening the list; a blank Enter opens the list), Design, Size, then the Remark box under the grid (`tItRemark`), Pcs, GrWt, the stone grid (blank Enter returns), LsWt, NetWt (filled), RtFix (`N`), ItRate, ItAmt, LType (`G`), LbrRate, LbrAmt, OthAmt, DelDate (a 10-character date is required: `case 26`, `TR_SALE_ORD.cs:7900`, Enter stays in the cell while it is blank or short, no message; `TEXT_ENTRY_KeyUp` `:12005` inserts the `/`), TotAmt, next row. Esc goes to the totals panel: first stop the Tax row, then Upi / Cash Amt (the advance), Cheque, Card, Old Gold, Old Silver, Scheme, Tot Adv Amt ([`l-so-grid-desk.png`](../evidence/C1/l-so-grid-desk.png), [`l-so-deldate2-desk.png`](../evidence/C1/l-so-deldate2-desk.png)).

**Web (actual):** row cells Item, Design (+Choose), Pcs, Gross, Net, Touch, Rate, Labour rate, Net Amt, Remark; no LsWt, RtFix, LType, LbrAmt, OthAmt or line delivery date in the row (they sit in the collapsed "Item 1 specifications and components" and "Order details", where Delivery Date, Function Date and Line Delivery Date are optional). Advance is a header box typed before the items ([`s7-ready-web.png`](../evidence/C1/s7-ready-web.png), [`so2-details-web.png`](../evidence/C1/so2-details-web.png)).

**Needed:** the same cell order for the short row, the line delivery date required before the row is left (same silent refusal), the advance entered in the totals area after Esc. **Why:** speed and mistakes of an operator trained on the desktop.

**Fix hint:** `sales-order/page.tsx` row cells and totals area; same pattern as U209 for Sales.

**Verify:** with the same keys the cursor visits the same field after each Enter; a blank delivery date keeps the cursor in the cell.

**Evidence:** C1-08; desktop [`l-so-grid-desk.png`](../evidence/C1/l-so-grid-desk.png), [`l-so-deldate2-desk.png`](../evidence/C1/l-so-deldate2-desk.png); web [`s7-ready-web.png`](../evidence/C1/s7-ready-web.png), [`so2-details-web.png`](../evidence/C1/so2-details-web.png).

**Edition check:** the Lite Sales Order is `TR_SALE_ORD` with these columns for every user; no `MsSoftType` branch at the cited lines.

**Related rows:** U209 (Sales), U104 (Sales Order opens with no focus), B210 (tax row), G07.

---

<a id="g201"></a>
### G201 — New companies get no Estimate (032, type M) and no Credit Note (346, type T) book

**Severity / owner:** Medium (an Estimate bill without GST and a taxed Credit Note cannot be entered; with B211, returns of taxed bills have no tax book). WP-T3 (same seed file as G104). Effort S.

**Where:** `api/src/modules/ops/seedCompany.ts`, the Sales and Sales Return book lists.

**Scenario:** Desktop: Tran 1 > Sales: "DataCare HD Help" lists `Estimate, Gold Tax Invoice` ([`l-sales-open-desk.png`](../evidence/C1/l-sales-open-desk.png)); Tran 1 > Sales Return lists `Credit Note, Sales Return` ([`l-sr-help2-desk.png`](../evidence/C1/l-sr-help2-desk.png)); Sales Order and Order Cancel open without a list. Web: read the book boxes of `/txn/sales` and `/txn/sale-return`; `SELECT "CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_INOUT","BOOK_TYPE" FROM "BOOK_DATA"`.

**Desktop (expected):** enabled sales-family books of the Lite company (Next23): 026 Gold Tax Invoice (TGSL, T), 032 Estimate (MIXSL, M), 046 Sales Return (GSRTN, F), 346 Credit Note (CRNOT, T), 020 Sales Order (SLORD, F), 081 Order Cancel (ODCAN, in/out `I`, F). Source facts: only book 346 is created by code (`MS_UPDATE.cs:23668`: `'346','Credit Note','CRNOT','I','T','A','CR','SALES RETURNE','Y'`). The other names and flags are in the shipped Lite template database and appear in no source file, so they are data, not source. Vouchers take the book short name: `VCH_TYPE = FormBookSname`, `INOUT_TYPE = FormBookInOut` (`TR_SL_ORD_ADJ.cs:3540-3541`; `TR_SALE_RTN.cs:13264`).

**Web (actual):** `BOOK_DATA` has `SL Sales (T)`, `SRT Sales Return (null)`, `SOR Sales Order (null)`, `ORC Order Cancel (SADJ, 'O', null)` and no Estimate or Credit Note (`seedCompany.ts:239-300, :377-390`). Rows therefore read `VCH_TYPE` SL / SRT / SOR / SADJ where the desktop template writes TGSL / GSRTN / SLORD / ODCAN, and `SL_ORD_ADJ.INOUT_TYPE 'O'` where desktop book 081 has `'I'`. The web Sales and Sales Return pages already have a `BookSelect`, so the book choice itself exists once more than one book is seeded.

**Needed:** seed Estimate (M) and Credit Note (T, CRNOT, in, `CUR_USE 'Y'`) for every new company; Sales Return in a T book presets GST (B211), Estimate writes no GST register row (`Ac_Tax.cs:92-98`). **Decision for the lead:** also copy the Lite template short names and Order Cancel `INOUT 'I'`? The web chose `SADJ` and `'O'` on purpose (refund account in slot 1, `seedCompany.ts:377-390`), and the template values cannot be derived from the source. **Why:** Estimate bills and credit notes are daily work in a Lite jewellery shop; reports and exports that filter on VCH_TYPE / INOUT_TYPE read different codes.

**Fix hint:** `seedCompany.ts` book table, next to the 043/044 books of G104.

**Verify:** new company, open Sales: both books listed; a bill in each saves (Estimate has no TAX_DATA); Sales Return in the Credit Note book presets GST 3%, in the plain book it does not.

**Evidence:** C1-06, C1-11; desktop [`l-sales-open-desk.png`](../evidence/C1/l-sales-open-desk.png), [`l-sr-help2-desk.png`](../evidence/C1/l-sr-help2-desk.png); SQL results above.

**Edition check:** Estimate (032) and Credit Note (346) have `CUR_USE 'Y'` in the Lite company (data); the Credit Note insert is in `MS_UPDATE.cs` without an edition condition.

**Related rows:** G104 (URD books), B211, B210, D10.

---

<a id="g202"></a>
### G202 — Sales Return: no "items given" grid and no Payment / Received settlement (exchange)

**Severity / owner:** High (an exchange, old piece back and new piece out with the difference in cash, is the commonest return in a jewellery shop). WP-T2. Effort L.

**Where:** Tran 1 > Sales Return, `/txn/sale-return`, `TR_SALE_RTN.cs` (`MSG`, `MSG_PR`, `MSG2_TOTAL`), `salesReturn.ts` `createSaleReturn`.

**Scenario:** Desktop: Tran 1 > Sales Return > "Sales Return" (Down, Enter), Vch Date `01/12/2023`, Party `000203` Enter. Top grid ("TagNo ItCode ItName Design Size HmId Pcs GrWt OthWt NetWt ItRate ItAmt LType LbrRate LbrAmt OthAmt"): Enter, `ORG` Enter, Enter x4, Pcs `1`, GrWt `4`, stone grid Enter, OthWt Enter, NetWt Enter, ItRate Enter, ItAmt `6000`, LType Enter, LbrAmt `450` (the tester typed the amounts one cell off, so the stored rate is 1,500 and labour rate 112; amounts 6,000 and 450 are what the screen showed). Esc goes to the second grid "Receive Item": RecCode `ORG` Enter, Enter, Enter, Counter help Enter (001), Enter x4, Pcs `1`, GrWt `2`, stone Enter, Enter x4, click Rate, `6000` Enter, Enter x3, LRate `450` Enter (LAmt 900.00). Totals panel: `Net Amt Payment 6450.00`, `Total Amt 6450.00`, `Ac Cr Amt 12900.00`, `Ac Dr Amt 6450.00`; click Cash Amt, `6450` Enter, Save. Web: `/txn/sale-return` has only "Returned Items".

**Desktop (expected):** saved book 046 voucher 00002 (Lite build; [`l-x17-desk.png`](../evidence/C1/l-x17-desk.png), [`l-x13-desk.png`](../evidence/C1/l-x13-desk.png)): `SL_DATA NET_AMT 6450, RTN_NET_AMT 12900, RTN_TOT_AMT 6450, RTN_CASH_AMT 6450`; `SL_DETL` 1 row for the item handed out (`ENTRY_TYPE C, INOUT_TYPE I, IT_CODE ORG, ITM_GWT 4, NET_AMT 6450`), `SL_DETL_RTN` 1 row for the item taken back (`ENTRY_TYPE P, ITM_GWT 2, NET_AMT 12900`); `MAIN_STOCK` 2 rows (`SR_NO 1, TR_TYPE O, ITM_SIGN -` for the new item, `SR_NO 2, TR_TYPE I, ITM_SIGN +` for the returned one); `AC_DATA` 6 rows: party Cr 12900 / return account Dr 12900 (keys `...460000201 1`, `...202 1`), party Dr 6450 / return account Cr 6450 (`...210 1`, `...211 1`), party Dr 6450 / cash Cr 6450 (`...224`, `...225`); `ROJ_MEL_DATA` 2 rows (return 12900 Dr sign `-`, issue 6450 Cr sign `-`). Source: the top grid is saved to SL_DETL (`TR_SALE_RTN.cs:12960`), returned lines to SL_DETL_RTN (`:13030`), header RTN_* columns `:12707-12809`. Print Menu opens 1.03 s after Save.

**Web (actual):** `sale-return/page.tsx` ([`sr2-open-web.png`](../evidence/C1/sr2-open-web.png)) has "Returned Items", Tax %, Discount, Inter-state and a "Settlement - refund to the customer now (blank = full credit note)" block (cash, cheque, card, UPI, kasar). No grid for items given in the same voucher and no Payment / Received split, so an exchange needs two vouchers (a return and a sale) and the desktop's single netted settlement and its six ledger legs cannot be produced.

**Needed:** a second grid "Items given" with the desktop columns (Tag, Item, Design, Size, Pcs, Gross, Ls Wt, Net Wt, Rate, Amount, L Type, Making, Oth Amt), saved to SL_DETL with ENTRY_TYPE C and a stock-out row, and a settlement block showing `Payment` (shop pays) or `Received` (customer pays) as the net of the two grids, with the ledger legs listed above. **Why:** without it the daily exchange cannot be entered in one voucher and the party ledger legs differ.

**Fix hint:** reuse the Sales item grid component for the issued lines and the Sales settlement helper for the net; extend `createSaleReturn` with the SL_DETL / MAIN_STOCK out rows and the RTN_* header columns (B04).

**Verify:** the scenario: web Net Payment 6,450; SL_DETL 1 row (ENTRY_TYPE C), SL_DETL_RTN 1, MAIN_STOCK 2, AC_DATA 6, ROJ_MEL_DATA 2, RTN_NET_AMT 12900, RTN_TOT_AMT 6450.

**Evidence:** C1-13; desktop [`l-x13-desk.png`](../evidence/C1/l-x13-desk.png), [`l-x17-desk.png`](../evidence/C1/l-x17-desk.png), [`l-x20-desk.png`](../evidence/C1/l-x20-desk.png); web [`sr2-open-web.png`](../evidence/C1/sr2-open-web.png). SQL `lanes\C1\dumpd.ps1 046 00002 SL_DATA,SL_DETL,SL_DETL_RTN,AC_DATA,ROJ_MEL_DATA,TAX_DATA,MAIN_STOCK,BAR_DATA,BAR_DETL`.

**Edition check:** the top grid, the second grid and the Payment / Received columns are on the Lite Sales Return screen for every user; no `MsSoftType` condition on the grids (the `MsSoftType` terms in the file are for types A/E and lie elsewhere). Rows are from the Lite desktop.

**Related rows:** B04, B22, G10, U14, B214 (tag for returned items), B211.

---

## Still reproduces (duplicates of existing rows, C1 re-checked on `origin/main` 32f63b92)

- **B128** (C1-01): web TAX_DATA SL/00001 `NET_AMT 64000, DISC_AMT 500` (desktop 64500 / 500, `Ac_Tax.cs:92-96`), `SL_DETL.IT_TAX_AMT 1935` against header tax 1,920. The tester's cite `Ac_Tax.cs:77-82` is the UAE branch; use `:92-96`.
- **U209** (C1-02): item row Enter order and missing L Type, Lbr Amt, Tot Amt, stone grid, derived Net Wt.
- **U210** (C1-03): card/cheque bank account has no help after the amount (B17 is the Hallmark twin).
- **B203, U201** (C1-04): Party keeps WALKIN unselected so typing appends; an unknown code on Enter opens nothing.
- **U20, U104, B03, B40** (C1-10): no Print Menu after a Sales Return save; no focus on open; credit-note print has no lines; return date handling. The date input limited to the working year is a recorded adaptation.
- Also seen: B122, B38, U119, B120, B27, U25, D10 (ledger leg keys).

## Rejected

- **C1-09:** the import message texts match and the web recomputes labour at once when the weight changes, where the desktop recomputes only after the labour rate is retyped. The tester filed it as "not a defect". Optional note in `desktop-adaptations.md`.

_Lab note (2 Dec 02:55): the 21 missing NextDm tables (incl. `UPI_DATA`) are now created ([`../LAB-SETUP-WIN2.md`](../LAB-SETUP-WIN2.md) §3), so Lite desktop Sales / Sales Order saves work; the rows marked "confirm on Lite desktop" are re-checked in the next C1 round._
