# Win(2) desktop-vs-web comparison, batch 10, C3 finish run and C7 report re-test on Lite (Claude testers)

Full detail behind the plan rows B224-B226, U244 and G206 of `orchestration/LITE-FINISH-PLAN.md`, the extension of U242 and the Lite re-check sentences on B109, B118 and G57. Lab: 2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01, year 2023-24, working-year date 02/12/2026) against web `main` 1b7f9b08 (year 2026-27). Every claim was re-checked against the Jun 2026 desktop source `unified/src/csharp/DataCareNext/` and, for the Gst prints and the Tag Summ prints, against the layouts in `extraction_output/rpt_xml/`; the web side against `origin/main`. Screenshots are in `compare/evidence/` (`C3/` and `C7/`).

**One caution for the Gst rows (B224, B225).** The Jun 2026 `Gstr_2.xml` / `Gstr_3.xml` formulas give exactly what the web prints (WP-R3 followed them, decision D13). The Win(2) NextDm screens differ. The developer must compare the NextDm `Report\Gstr_2.RPT` and `GSTR_3.RPT`, and the stored `TAX_SIGN` values on the desktop database, before changing the value or sign rule.


> **Lead check (2 Dec, on Win(2)) for B224 / B225.** The desktop here stores purchase tax rows with `TAX_SIGN '-'` (11 rows, `TRAN_TYPE P`) and sales with `'+'` (5, `S`), and prints Gstr from its own older report files: `Report\Gstr_1.rpt` (25 Nov 2019), `Gstr_2.rpt` (13 Apr 2024), `Gstr_3.rpt` (25 Nov 2019). The Jun 2026 `Gstr_2.xml` / `Gstr_3.xml` formulas, the D13 authority, give what the web prints. The screen differences therefore come from the older desktop report files; the fixing session decides against D13 whether anything changes.

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| B224 | Reports > Gst Report | Print Gstr 2 "Value Of Goods" repeats the bill total including tax | High | WP-R3 |
| B225 | Reports > Gst Report | Print Gstr 3 group order, signs and Balance Tax differ | High | WP-R3 |
| B226 | Reports > Gst Report | Gstr 1 / Gstr 2 State Code blank (STATE_MAST not seeded, case-sensitive join) | Medium | WP-R3 |
| U244 | Reports > Gst Report | Zero amounts print 0.00, the desktop prints "-" | Low | WP-R3 |
| G206 | Reports > Tag Stock | Summ print is the flat grid, the desktop prints the grouped tag summary | Medium | WP-R1 (follow-up) |
| U242 (extended) | Tran 2 > Fine Jv Entry | After an edit is saved the web stays on the voucher (C3-18) | Low | WP-V2G (follow-up) |

---

<a id="c7-12"></a>
### B224 (C7-12) Print Gstr 2: "Value Of Goods" shows the bill total including tax

**Severity / owner:** High (wrong GST money on the inward return). WP-R3. Effort M.

**Scenario:** Desktop: Reports > Gst Report, From 01/04/2023, To 02/12/2026, Section Type blank, click Gstr 2. Web: `/reports/gst-report`, From 01/04/2026, To 31/03/2027, click `Print Gstr 2` (HTML of the same print: `/api/reports/gst-report/print?doc=gstr2&fromDate=2026-04-01&toDate=2027-03-31&format=html`). Compare one bill: book 041 voucher 00001, C2 MEHTA, 562,000.00 + CGST 8,430.00 + SGST 8,430.00.

**Desktop (expected):** row `-00001 01/12/2023 C2 MEHTA | Value Of Goods 562000.00 | CGST 1.50 8430.00 | SGST 1.50 8430.00 | Total 578860.00 | State 24`; Grand Total 1468575.00 / 8280.00 / 17873.63 / 17873.63 / 1511602.00. Next23 `TAX_DATA` 041/00001: NET_AMT 562000, TOT_AMT 578860, TAX_AMT 8430. The desktop grid path also uses NET_AMT for the taxable column (`RP_GST.cs:3195, :2793`); Lite routes Gstr 2 to this print (`RP_GST.cs:3148-3181`).

**Web (actual):** the same bill prints `Value Of Goods 5,78,860.00` and `Total 5,78,860.00`; the Value grand total (16,80,981.00) equals the Total column. `modules/reports/gstPrintFigures.ts:118-120`, `goodsOf`, gstr2 branch takes `totAmt`. That follows `Gstr_2.xml:262-266` (`@GrossVal = TOT_AMT` on '-' rows), which is why the Win(2) report file must be compared first (see the caution above).

**Needed:** Value Of Goods per bill = NET_AMT (also when DISC_AMT is 1,000), Total = TOT_AMT, Value grand total = sum of NET_AMT per bill. **Why:** GSTR-2 would overstate purchases by the tax (16,860 on this one bill).

**Fix hint:** `gstPrintFigures.ts` `goodsOf` (gstr2 branch).

**Verify:** Print Gstr 2: bill 041/00001 reads 562,000.00 / 8,430.00 / 8,430.00 / 5,78,860.00; the Value column total equals the sum of NET_AMT of the listed bills.

**Evidence:** [`C7-gst-gstr2-nosection-desk.png`](../evidence/C7/C7-gst-gstr2-nosection-desk.png), [`C7-rt-gst-print-gstr2-web.png`](../evidence/C7/C7-rt-gst-print-gstr2-web.png). SQL: `SELECT CO_BOOK,VCH_NO,TAX_TYPE,TAX_AMT,NET_AMT,TOT_AMT FROM TAX_DATA WHERE TRAN_TYPE='P'` on Next23 and on `"TAX_DATA"` in Postgres.

**Edition check:** no edition branch in the figures. **Plan check:** G57 (prints built) does not cover it; B128 is about the discount in the grids.

---

<a id="c7-13"></a>
### B225 (C7-13) Print Gstr 3: group order, signs and Balance Tax differ

**Severity / owner:** High (inward supplies print as negative figures and a negative balance). WP-R3. Effort M.

**Scenario:** as C7-12, button Gstr 3 on the desktop, `Print Gstr 3` on the web (`...print?doc=gstr3...&format=html`).

**Desktop (expected):** "FORM GSTR 3 / Monthly Return"; first "Detail Of Outward Supplies From GSTR - 1" (Sr 1 Intra State Consumers 64,500.00 / - / 960.00 / 960.00; Sr 2 Inter State Consumers 32,000.00 / 960.00), total 96,500.00 / 960.00 / 960.00 / 960.00; then "Detail Of Inward Supplies From GSTR - 2" (Sr 3 Intra 1,192,575.00 / 17873.63 / 17873.63; Sr 4 Inter 276,000.00 / 8280.00), total 1,468,575.00 / 8,280.00 / 17,873.63 / 17,873.63; "Payable Tax" blank; "Balance Tax" 1,372,075.00 / 7,320.00 / 16,913.63 / 16,913.63 (inward minus outward, all positive). Lite Gstr 3 is this print (`RP_GST.cs:3479-3485`).

**Web (actual):** "Detail Of Inward Supplies From GSTR - 2" first (Sr 1, 2), "Detail Of Outward Supplies From GSTR - 1" second (Sr 3, 4); inward figures negative (Intra -13,56,021.00 / -20,340.32 / -20,340.32, Inter -2,76,000.00 / -8,280.00, total -16,32,021.00); Balance Tax -13,43,521.00 / -7,320.00 / -16,492.82 / -16,492.82. `gstPrintFigures.ts:229-230` negates every row whose TAX_SIGN is not '+'; `:257-258` sorts the groups descending by sign. The Jun `GSTR_3.rpt` does the same (`Gstr_3.xml:199-205` group and sort by `@TaxInOutGroup` = TAX_SIGN descending, `:225-254` sign negation, `:299-303` caption by sign); the file has the same MD5 in `unified/reports` and in the installed `DataCareNextS` on the verifier's machine. So the Win(2) desktop either stores purchase TAX_SIGN differently or runs another report file.

**Needed:** first run `SELECT DISTINCT TAX_SIGN, TRAN_TYPE FROM TAX_DATA` on the Win(2) desktop and compare its `Report\GSTR_3.RPT`. Then print Outward first and Inward second, both groups positive, Balance Tax = inward total minus outward total (desktop 1,468,575.00 - 96,500.00 = 1,372,075.00), Payable Tax blank. The web test company also has sales returns (S, '-') and purchase returns (P, '+') that the desktop company lacks; check how `GSTR_3.RPT` (`@TaxInOutGroup`) treats them before fixing. The web also shows a `Inter State Registered Taxpayer` line that the desktop data does not have, so figures are not row-for-row comparable.

**Fix hint:** `assembleReturn` in `modules/reports/gstPrintFigures.ts`.

**Verify:** with only normal sales and purchases the Gstr 3 print shows Outward then Inward, all positive, Balance Tax = inward - outward.

**Evidence:** [`C7-gst-gstr3-desk.png`](../evidence/C7/C7-gst-gstr3-desk.png), [`C7-rt-gst-print-gstr3-web.png`](../evidence/C7/C7-rt-gst-print-gstr3-web.png). **Plan check:** G57 does not cover it.

---

<a id="c7-14"></a>
### B226 (C7-14) Gstr 1 / Gstr 2 prints: State Code column is empty on every row

**Severity / owner:** Medium (place of supply blank). WP-R3. Effort M.

**Scenario:** as C7-12; Gstr 1 and Gstr 2 on both apps.

**Desktop (expected):** Gstr 1 State Code `GJ` (C1 RAMESH) and `MH` (C1 PUNE); Gstr 2 `24` (C2 MEHTA) and `27` (C2 PUNE). Query `RP_GST.cs:2665, :3195, :3217` (`LEFT JOIN STATE_MAST ... ON B.AC_STATE = C.STATE_NAME`), layout field `STATE_MAST.STATE_CODE` (`Gstr_2.xml:1322`). Desktop `STATE_MAST` is filled (AC_STATE `Gujarat`, `Maharashtra`) and SQL Server compares without case.

**Web (actual):** State Code empty on all rows of both prints. Postgres `STATE_MAST` has no rows for the tenant; the parties hold `GUJARAT` / `MAHARASHTRA`. `gstPrintData.ts:176-179` (and the grids, `gstReportQueries.ts:119-121`) join on exact `STATE_NAME`. Nothing seeds STATE_MAST for a new company (only readers: `masters/lookup.ts:74`, `partyMaster.ts:1085`, `companyIdentity.ts:88`); the desktop year-create does not copy it either (`MS_YEAR.cs:1504-1595`, noted in `ops/desktopTemplateMasters.ts:71`), the desktop table is filled at company set-up, so a new web company would print blank unless seeded.

**Needed:** every web company has the state list (code, short name, name) so State Code prints, and the join ignores case. **Why:** place of supply and the inter/intra check use the state code.

**Fix hint:** company create / tenant seed for STATE_MAST; case-insensitive join in `gstPrintData.ts` and `gstReportQueries.ts`.

**Verify:** on a fresh company Gstr 1 shows GJ for C1 RAMESH and MH for C1 PUNE; Gstr 2 shows 24 and 27.

**Evidence:** [`C7-gst-gstr1-nosection-desk.png`](../evidence/C7/C7-gst-gstr1-nosection-desk.png), [`C7-gst-gstr2-nosection-desk.png`](../evidence/C7/C7-gst-gstr2-nosection-desk.png), [`C7-rt-gst-print-gstr1-web.png`](../evidence/C7/C7-rt-gst-print-gstr1-web.png), [`C7-rt-gst-print-gstr2-web.png`](../evidence/C7/C7-rt-gst-print-gstr2-web.png). **Plan check:** no row mentions STATE_MAST.

---

<a id="c7-15"></a>
### U244 (C7-15) Gst prints: zero amounts print as 0.00 on the web, as "-" on the desktop

**Severity / owner:** Low. WP-R3. Effort S.

**Scenario:** as C7-12, Gstr 1 (inter-state bill of C1 PUNE), Gstr 2 and Gstr 3.

**Desktop (expected):** zero rates and amounts print `-` (`C1 PUNE ... 3.00 960.00 - - - - 32960.00`; Gstr 2 `-` in the IGST cells; Gstr 3 `-` in zero IGST / CGST / SGST cells). The `-` is a Crystal number format; the extracted layouts do not record it, so the evidence is the desktop screens.

**Web (actual):** `0.00` in those cells (Gstr 1 row -00002 `0.00 0.00 0.00 0.00`; Gstr 2 and Gstr 3 `0.00`). `gstPrintHtml.ts:99, :148-154` call `money()` (`documents/docChrome.ts:13`). Indian digit grouping against the desktop's plain numbers is the web-wide adaptation and not part of this row.

**Needed:** print `-` for a zero rate or amount in the bill rows and the Gstr 3 summary lines; check the Grand Total row on the desktop screen before applying it there.

**Fix hint:** `gstPrintHtml.ts` (a zero-aware formatter for these cells).

**Verify:** the Gstr 1 inter-state bill shows `-` in the CGST / SGST rate and amount cells.

**Evidence:** [`C7-gst-gstr2-nosection-desk.png`](../evidence/C7/C7-gst-gstr2-nosection-desk.png), [`C7-gst-gstr3-desk.png`](../evidence/C7/C7-gst-gstr3-desk.png), [`C7-rt-gst-print-gstr1-web.png`](../evidence/C7/C7-rt-gst-print-gstr1-web.png), [`C7-rt-gst-print-gstr3-web.png`](../evidence/C7/C7-rt-gst-print-gstr3-web.png). **Plan check:** not in any row.

---

<a id="c7-16"></a>
### G206 (C7-16) Tag Stock, Summ: the web print is a flat product table, the desktop prints the grouped tag summary

**Severity / owner:** Medium. WP-R1 (follow-up). Effort M.

**Scenario:** Desktop: Reports > Tag Stock, From 01/04/2023, To 31/03/2024, All Tag, Summ, answer Yes (then again No). Web: `/reports/tag-stock`, Stock Tag, Summ, OK (then Cancel) in the browser confirm `Product Wise Group Report` (popup `/api/reports/tag-stock/print?tab=stock&view=tag...`).

**Desktop (expected):** `DATACARE SOFTECH`, company address, "Tag Wise Stock Summary As on Date 31/03/2024". Yes (`TagStkSummRpt`, groups PR_CODE > GR_CODE > IT_CODE > TAG_NO, `TagStkSummRpt.xml:194-204`): columns TagNo, Design, Size, Item Name, Tag Pcs, Item Pcs, Gross Wt, Net Wt; group `ORNAMENTS` > sub-group `GOLD ORNAMENTS` > item line `ORG GOLD ORNAMETNS 11 11 51.25 50.500`, sub-group subtotal, `ORNAMENTS TOTAL :`, `TOTAL :` 11 / 11 / 51.250 / 50.500. No (`TagStkItemSumRpt`, groups IT_TYPE > IT_NAME > TAG_NO, `TagStkItemSumRpt.xml:222-230`): group `Gold` > item line, `Gold TOTAL :`, `TOTAL :`. Source `RP_TAG.cs:8755-8850` (`Stk_Insert()` then the two `MsgBox("Product Wise Group Report")` branches `:8836, :8845`). `BtnSumm` is visible in Lite.

**Web (actual):** the question exists (`tag-stock/page.tsx:123-126`, so C7-04 as filed is rejected). The print is the grid of the product / item view: heading `Demo Jeweller`, "Tag Wise Stock Summary As on Date 02/12/2026 To 02/12/2026" (From and To are the recorded N-path adaptation), columns Product, Qty, Pcs, Grwt, NetWt, one line `ORNAMENTS 3 3 12.750 7.500` and a total; No prints the Item / Qty / Pcs / Grwt / NetWt table. No Tag Pcs / Item Pcs split, no item or group subtotals (`routes/tagStock.ts:205-250` re-runs the report as view `product` / `item`; `tagStockPrint.ts:21-60` prints its columns and uses the template names as labels only).

**Needed:** Yes prints the product > group > item hierarchy with Item Name, Tag Pcs, Item Pcs, Gross Wt, Net Wt per item, sub-group and product totals and a grand total; No prints the item-type > item layout, both "As on Date <To date>" (with the recorded From to To adaptation). **Why:** the shop owner's daily tag count by group.

**Fix hint:** `tagStockPrint.ts` summary layouts; the route builds them from the tag rows, not from the grid.

**Verify:** Summ + Yes with three tags of one item shows one item line with Tag Pcs = Item Pcs = 3; totals equal the Stock Tag footer.

**Evidence:** desktop [`C7-tag-summ-yes-desk.png`](../evidence/C7/C7-tag-summ-yes-desk.png), [`C7-rt-tag-summ-yes-viewer-desk.png`](../evidence/C7/C7-rt-tag-summ-yes-viewer-desk.png), [`C7-rt-tag-summ-no-viewer-desk.png`](../evidence/C7/C7-rt-tag-summ-no-viewer-desk.png); web [`C7-rt-tag-summ-yes-popup0-web.png`](../evidence/C7/C7-rt-tag-summ-yes-popup0-web.png), [`C7-rt-tag-summ-no-popup0-web.png`](../evidence/C7/C7-rt-tag-summ-no-popup0-web.png), [`C7-rt-tag-summ-yes-before-web.png`](../evidence/C7/C7-rt-tag-summ-yes-before-web.png). **Plan check:** related to G204 (counter print); Summ content is in no row.

---

<a id="c3-18"></a>
### U242 extended (C3-18) Fine Jv Entry: after an edit is saved the web stays on the voucher

**Severity / owner:** Low. WP-V2G (follow-up), the same row as the after-save reset. No new row.

**Scenario:** desktop Tran 2 > Fine Jv Entry, Vch No, F1, Enter on voucher 00002 (Gold, DR `000201` 5.500, CR `000202` 5.500); click the DrFine cell of row 1, type `6.000` Enter; click the CrFine cell of row 2, type `6.000` Enter; Esc; click Save. Web `/txn/fine-jv`: Voucher No `00003` Enter (same content, 5.500), `Fine row 1` `6.000`, `Fine row 2` `6.000`, Alt+S.

**Desktop (expected):** the form is cleared to the next Vch No (`00003`), today's date and time, one blank DR row, `: Amt`, and the print box (Original / Duplicate / Triplicate, View / Print / Exit) opens. After the AC_DATA and ROJ_MEL rewrite the update path runs `CLEAR_DATA(); BtnPrint_Click(...)` unless the form was opened from another form (`TR_CONTRA.cs:2884-2902`). Rows rewritten: CONTRA_DATA 078/00002 CR_FINE 6 / DR_FINE 6; AC_DATA `103 ... FINE_WT 6 +`, `204 ... FINE_WT 6 -`.

**Web (actual):** banner `Updated - Fine JV #3`, the voucher stays loaded (Voucher No `00003`, button `Update #00003`, focus in `Fine row 2`), no print. `fine-jv/page.tsx:259-263` reloads the voucher after the PUT; the reset block `:264-268` runs only `if (!loadedVch)`. Rows written are identical to the desktop's (PUT `/api/fine-jv/00003` 200 in 80 ms).

**Needed:** after a successful Fine Jv update reset the form as after a new save (next number as the Voucher No value, today's date, blank grid, Voucher No focused); the print itself is the recorded G101 adaptation. Same as U218 for Cash/Bank.

**Verify:** edit a saved Fine Jv and save; the form returns to the next number, focused.

**Evidence:** [`C3F-finejv-edit-saved-desk.png`](../evidence/C3/C3F-finejv-edit-saved-desk.png), [`C3F-finejv-edit-saved-web.png`](../evidence/C3/C3F-finejv-edit-saved-web.png), [`C3F-finejv-edit-loaded-desk.png`](../evidence/C3/C3F-finejv-edit-loaded-desk.png), [`C3F-finejv-edit-typed-web.png`](../evidence/C3/C3F-finejv-edit-typed-web.png).

---

## Re-test outcomes of C7-04, C7-05, C7-09 (dialogs now answered)

- **C7-04 Tag Stock Summ: not a bug as filed.** The web asks `Product Wise Group Report` (`tag-stock/page.tsx:123-126`) and Yes / No print different templates; the print content is the real gap (G206). [`C7-rt-tag-summ-yes-popup0-web.png`](../evidence/C7/C7-rt-tag-summ-yes-popup0-web.png), [`C7-rt-tag-summ-no-popup0-web.png`](../evidence/C7/C7-rt-tag-summ-no-popup0-web.png).
- **C7-05 Tag Stock Apr Pending: not a bug.** `useTagStock.ts:114` asks `Report With Other Detail Item Name...`; Yes shows the It1..It5 / HM_ID columns, No hides them ([`C7-rt-tag-apr-yes-after-web.png`](../evidence/C7/C7-rt-tag-apr-yes-after-web.png), [`C7-rt-tag-apr-no-after-web.png`](../evidence/C7/C7-rt-tag-apr-no-after-web.png)). The desktop shows the same box and an empty grid on both answers because no tag is on approval there ([`C7-rt-apr-yes-after-desk.png`](../evidence/C7/C7-rt-apr-yes-after-desk.png), [`C7-rt-apr-no-after-desk.png`](../evidence/C7/C7-rt-apr-no-after-desk.png)); Yes against No with data was not compared.
- **C7-09 Order Report Making Summ: not a bug.** `order-report/page.tsx:345` shows `Only Design Summery Report..` in the page; Yes gives group N Pcs 3 Net Wt 18.000 and Total, No adds the three order lines, equal in structure to the desktop ([`C7-rt-order-summ-yes-result-web.png`](../evidence/C7/C7-rt-order-summ-yes-result-web.png), [`C7-rt-order-summ-no-result-web.png`](../evidence/C7/C7-rt-order-summ-no-result-web.png), [`C7-rt-ord-summ-yes-viewer-desk.png`](../evidence/C7/C7-rt-ord-summ-yes-viewer-desk.png), [`C7-rt-ord-summ-no-viewer-desk.png`](../evidence/C7/C7-rt-ord-summ-no-viewer-desk.png)). Only the blank Customer differs (B212).

## Fixed rows (Lite re-check sentences added to the plan)

- **B109 Fine Jv F1 total: fixed.** `modules/vouchers/list.ts:78-82, :120-130, :175` sums CR_FINE / DR_FINE for a Fine Jv book; the F1 list shows CrFine and DrFine per account like the desktop help (`TR_CONTRA.cs:3135-3156`), plus a Load button column ([`C3L-finejv-f1-desk.png`](../evidence/C3/C3L-finejv-f1-desk.png), [`C3F-finejv-f1-web.png`](../evidence/C3/C3F-finejv-f1-web.png)).
- **B118 Bank Payment stale payee: fixed.** `lib/cashBankEntry.ts:31` `payeeAfterPick`, `PaymentForm.tsx:493`; a second party pick changes Chq Ac Name ([`C3F-bankpay-pick1-web.png`](../evidence/C3/C3F-bankpay-pick1-web.png), [`C3F-bankpay-pick2-web.png`](../evidence/C3/C3F-bankpay-pick2-web.png)) and the screen clears after a save ([`C3L-bankpay-saved-web.png`](../evidence/C3/C3L-bankpay-saved-web.png)). Desktop: [`C3F-bankpay-pick2-desk.png`](../evidence/C3/C3F-bankpay-pick2-desk.png), [`C3L-bankpay-saved-desk.png`](../evidence/C3/C3L-bankpay-saved-desk.png).
- **G57 Gst prints:** stays done; the new differences are B224, B225, B226, U244.

## Rejected

None of the new findings is rejected. Rejected earlier by the re-test: C7-04, C7-05, C7-09 as filed (see above).

## Not covered

- Crystal print layouts of the Cash / Bank / Contra / Fine Jv vouchers (`CashBankBill.rpt`, `ContraBill.rpt`, `FineJvBill.rpt`): the desktop print failed in this lab and the files are compressed; only the selection was read from source.
- Win(2) NextDm `Report\*.RPT` hashes and `TAX_DATA.TAX_SIGN` values on the desktop (needed for B224 and B225).
- Apr Pending Yes against No with data (no tag out on approval on the desktop).
- Ledger Account Summary stopping at today with future-dated vouchers (lab artefact, cause not found).
- Cosmetic differences in the ledger (kasar leg names, `Dr` on negative balance, Fine Jv order on the same date), not filed.
- Page number and Crystal page header on the Gst prints (recorded as not reproduced).
