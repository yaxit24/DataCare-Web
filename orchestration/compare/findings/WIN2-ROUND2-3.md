# Win(2) round 2, part 3: web report prints on #671 and #673 beside the desktop previews (W5, W6) (28 Dec 2026)

Follow-up of [WIN2-ROUND2-2](WIN2-ROUND2-2.md) (E6, W2, W2b, W3, W4). The Mac built the W2 / W2b rows (#671: U395, U397, U399b-U403, U406)
and then the three rows W5 proposed (#673: U407-U409). W5 printed every report menu again on `main` **2efb2320** (#671); W6 looked at the
three prints #673 changed on `main` **0db5fc326**. Both lanes are web only: the lab desktop is down on its demo licence check since 27 Dec
(see part 2); it was not started, TRY_DATE and the clock were not touched. Desktop pictures are W1's (part 1) and two older P4 previews.
Lab data only (lane-prefixed invented names, the lab placeholder mobile `98000001..`).

| Lane | What | Build tested |
|---|---|---|
| W5 | every report print of the Lite menus through each screen's own Print, the Mac's three checks (two pages or more, decimals and commas, Cash Bank) and the W2 / W2b rows | web `main` **2efb2320** (#671) |
| W6 | the three prints #673 changed: HuId company line (U407), Approval voucher address lines (U408), Gstr 3 heading (U409) | web `main` **0db5fc326** (#673) |

## Summary

**No money, stock or tax fault; no open print difference left on a print that has a desktop picture.** W5: the three special checks PASS;
every W2 / W2b row (U394, U395, U397, U398b, U399b, U400-U403, U406, G341) is fixed on 2efb2320; three new low rows W5-01..03, which the Mac
numbered U407-U409 and built in #673. W6: U407, U408 and U409 **PASS** on 0db5fc326.

Still open, needing the desktop (it is down): the prints without a desktop picture (Stock Group, Product, Counter and Safe; Tag Summ Yes / No;
Ledger with gold and silver) and the desktop questions listed in `PRACTICAL-TEST.md` section 4, "Prints still without a desktop picture".

Redactions: in [`W5-sr-print-web.png`](../evidence/round2/W5-sr-print-web.png) and [`W5-srl-p2-print-web.png`](../evidence/round2/W5-srl-p2-print-web.png) one realistic customer name (another lane's old lab bill 00026) is covered
by a white box marked "(name hidden)"; the PDF and text copies of those two prints are not published. Every other published picture was
checked against the text of its print: lane-prefixed lab names only, no GST number, no registration code, no real phone number. Only PNG
pictures are published (no PDF, text or JSON). The two P4 desktop pictures are cropped above the taskbar.

## Lane W5

## W5 — Round 2: web report prints on main 2efb2320 (#671) vs the desktop print pictures

Lane W5, 28 Dec 2026. **Web only**: the lab desktop is down (licence check); it was not started, TRY_DATE and the clock were not touched,
no desktop SQL was run. Desktop pictures are the existing ones (`evidence\round2\W1-*-desk.png`, July 2025 NextDm Lite, 26-27 Dec; older
`evidence\practical\P4-aprpt-inout-desk.png`, [`P4-aprpt-pend-desk.png`](../evidence/practical/P4-aprpt-pend-desk.png), [`P7-ledr-print2-desk.png`](../evidence/practical/P7-ledr-print2-desk.png)). Web http://127.0.0.1:4001 = main
**2efb2320** (served from `C:\Users\DELL\wt\lab-build`, where the source lines below were read). Filters as W1/W2/W2b, moved three years; extra
long periods for the two-page check (Sales Report 01/04-28/12/2026, Ledger account CASH 01/04-28/12/2026, Cash Bank CASH 01/04-28/12/2026).
Each print opened with the screen's own Print button; PDFs rendered to PNG in Chromium's PDF viewer at 100 %. Data differ by lab history, so
figures are not compared; title, headings, page number, columns, grouping, number format (decimals, commas, zero), colour, rules, page breaks,
totals are.
Driver: `lanes\W5\wprint.mjs` (W2b's, plus keys `leda:<ac>:<from>:<to>:<Y|N>`, `stkg/stkp/stkc/stks`, `tagsy/tagsn`, `srl`, `cbl`, `apri`, `aprp`;
answers the screen's questions), `lanes\W5\pdfshot.mjs` (optional `zoom=` fragment), `lanes\W5\fmt.py` (lists a report's field number formats from
`extraction_output/rpt_formats.json`). Nothing saved, no setting changed, one browser at a time, 1366x768; no browser left running.

### The three special checks (Mac's decisions from the file alone)

| # | Check | Verdict | Evidence |
|---|---|---|---|
| 1 | Two pages or more: heading (company, title, column heading) and page number on every page; one grand total, only on the last page | **PASS** on all 11 multi-page prints: Ledger list (2 p.), Ledger account CASH (3), Cash Bank long (3), HuId (2), Tag Stock (2), Sales Report week (2) and long (3), Purchase (2), Order (2), Approval Isu (13), Approval InOut (13). Page number at the right of the title line on each page (1..n). Grand Total / Transaction Total / Closing Balance / `TOTAL :` / sales total row once, on the last page only. Approval Isu: no grand total (as desktop), one `Party Total :` per page | [`W5-led-print-web.png`](../evidence/round2/W5-led-print-web.png), [`W5-led-print-p2-web.png`](../evidence/round2/W5-led-print-p2-web.png), [`W5-led-print-p2end-web.png`](../evidence/round2/W5-led-print-p2end-web.png) vs [`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png), [`W1-led-last2-desk.png`](../evidence/round2/W1-led-last2-desk.png); [`W5-sr-p2-print-web.png`](../evidence/round2/W5-sr-p2-print-web.png), [`W5-srl-p3-print-web.png`](../evidence/round2/W5-srl-p3-print-web.png) vs [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png); [`W5-huid-p2-print-web.png`](../evidence/round2/W5-huid-p2-print-web.png) vs [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png); [`W5-cbl-p3-print-web.png`](../evidence/round2/W5-cbl-p3-print-web.png); [`W5-ledaN2-p3-print-web.png`](../evidence/round2/W5-ledaN2-p3-print-web.png); [`W5-tag-pdf-p2-web.png`](../evidence/round2/W5-tag-pdf-p2-web.png); [`W5-ord-p2-print-web.png`](../evidence/round2/W5-ord-p2-print-web.png); [`W5-apr-p13-print-web.png`](../evidence/round2/W5-apr-p13-print-web.png); [`W5-apri-p13-print-web.png`](../evidence/round2/W5-apri-p13-print-web.png) |
| 2 | Figures: decimals and thousands commas as on the desktop pictures | **PASS** on every print with a picture. Sales/Purchase: Disc `0`/`500`, Tax zero blank, line LbrAmt zero blank, Pcs zero blank, stone weight `0.50`, totals integers (`1117363 2414 30276 1107325`). Ledger list: no commas, Sl Dr/Cr Wt `0.50`/`1.00` on lines, `1.500` in totals. Stock/HuId/Tag Stock: no commas, 3-decimal weights. AprBill: line Oth Amt `1,200.00`, Rate/Item Amt/Net and totals without comma (`141459.00`, `1200.00`). **`{@TagOth}` on AprInOut / AprPan: no comma** (`1500.00`, `2400.00`, `5700.00`, `1200.00`), as [`P4-aprpt-inout-desk.png`](../evidence/practical/P4-aprpt-inout-desk.png) / [`P4-aprpt-pend-desk.png`](../evidence/practical/P4-aprpt-pend-desk.png) (`1200.00`). Gstr 3: taxable `1,898,213.00` (groups of three), tax of a line without comma (`1447.50`, `28430.89`), totals and Balance Tax with comma (`29,878.39`, `2,876,501.00`), as [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png) | [`W5-sr-print-web.png`](../evidence/round2/W5-sr-print-web.png), [`W5-pr-p2-print-web.png`](../evidence/round2/W5-pr-p2-print-web.png), [`W5-led-print-web.png`](../evidence/round2/W5-led-print-web.png), [`W5-stk-print-web.png`](../evidence/round2/W5-stk-print-web.png), [`W5-av16-print-web.png`](../evidence/round2/W5-av16-print-web.png), [`W5-apri-p13-print-web.png`](../evidence/round2/W5-apri-p13-print-web.png), [`W5-aprp-print-web.png`](../evidence/round2/W5-aprp-print-web.png), [`W5-gst3-print-web.png`](../evidence/round2/W5-gst3-print-web.png) |
| 3 | Cash Bank print names the account alone and has no thousands commas | **PASS**: band `CASH ON HAND` (no code), four navy headings Ac Name / Debit Rs / Credit Rs / Balance, navy Opening / Closing, regular `Transaction Total :`, no grid, `228460.00` / `218210.00 Dr` without commas — same as [`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png). Title `Cash and Bank Report From ..` = both sources (U392 closed) | [`W5-cb-print-web.png`](../evidence/round2/W5-cb-print-web.png) vs [`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png) |

### Per print

| Print | Desktop picture | Web picture(s) | Result |
|---|---|---|---|
| Ledger list (AcSummLdr) | [`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png), [`W1-led-last-desk.png`](../evidence/round2/W1-led-last-desk.png), [`W1-led-last2-desk.png`](../evidence/round2/W1-led-last2-desk.png) | [`W5-led-print-web.png`](../evidence/round2/W5-led-print-web.png), [`W5-led-print-p2-web.png`](../evidence/round2/W5-led-print-p2-web.png), [`W5-led-print-p2end-web.png`](../evidence/round2/W5-led-print-p2end-web.png) | **no difference** (address line empty and the nameless first group = lab data; long name smaller = U399 adaptation) |
| Ledger account, answer No (AcLedger) | [`P7-ledr-print2-desk.png`](../evidence/practical/P7-ledr-print2-desk.png) (P1 RAMESH 22/12/2023) | [`W5-ledaN-print-web.png`](../evidence/round2/W5-ledaN-print-web.png) (P1 RAMESH 22/12/2026), [`W5-ledaN2-print-web.png`](../evidence/round2/W5-ledaN2-print-web.png), [`W5-ledaN2-p3-print-web.png`](../evidence/round2/W5-ledaN2-p3-print-web.png) (CASH, 3 pages) | **no difference**. Opening of 0: `0.00` under both Debit and Credit — the file does the same (`AcLedger.xml:603`, `:615`: Field20 suppressed only if `{@AcOpAmt} < 0`, Field6 only if `> 0`) |
| Ledger account, answer Yes (Ledger With Gold and Silver) | none | [`W5-ledaY-print-web.png`](../evidence/round2/W5-ledaY-print-web.png) | not compared (no desktop picture; not drawn from a file, adaptation "List prints"). Observation for the Mac only: the voucher row (bold) shows Bal.Amt `5000.00 Cr`, the line under it the running `38799.80 Dr` |
| Cash Bank (AcLedger) | [`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png) | [`W5-cb-print-web.png`](../evidence/round2/W5-cb-print-web.png), [`W5-cbl-print-web.png`](../evidence/round2/W5-cbl-print-web.png), [`W5-cbl-p3-print-web.png`](../evidence/round2/W5-cbl-p3-print-web.png) | **no difference** |
| Stock Item (ItemStkRpt) | [`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png) | [`W5-stk-print-web.png`](../evidence/round2/W5-stk-print-web.png) | **no difference** (red total rules, rule under `Gold`, low Out Pcs placement, `-` zeros, `0`/`0.000` in a group total — all as the desktop) |
| Stock Group / Product / Counter / Safe | none (only grids: `finalqa\Q-stock-*-desk.png`) | [`W5-stkg-print-web.png`](../evidence/round2/W5-stkg-print-web.png), [`W5-stkp-print-web.png`](../evidence/round2/W5-stkp-print-web.png), [`W5-stkc-print-web.png`](../evidence/round2/W5-stkc-print-web.png), [`W5-stks-print-web.png`](../evidence/round2/W5-stks-print-web.png) | not compared (no desktop print picture). Single page each, heading and page number present, one total. Counter Out Gwt `6082.345` = lab data (web 032/00001 999 GOLD gross 6000 / net 450) |
| Tag Stock, Stock Tag print (TagStkRpt) | [`W1-tag-print-desk.png`](../evidence/round2/W1-tag-print-desk.png), [`W1-tag-print-end-desk.png`](../evidence/round2/W1-tag-print-end-desk.png) | [`W5-tag-print-web.png`](../evidence/round2/W5-tag-print-web.png) (screen), [`W5-tag-pdf-p1-web.png`](../evidence/round2/W5-tag-pdf-p1-web.png), [`W5-tag-pdf-p2-web.png`](../evidence/round2/W5-tag-pdf-p2-web.png) (printed) | **no difference** beyond U404 (decided: Tag Pcs not summed, `unified/reports` file) |
| Tag Stock, Summ (Yes / No) | none (`finalqa\Q-tag-summ-yes-after-desk.png` shows no print) | [`W5-tagsy-print-web.png`](../evidence/round2/W5-tagsy-print-web.png), [`W5-tagsn-print-web.png`](../evidence/round2/W5-tagsn-print-web.png) | not compared (no desktop picture; a web table by the adaptation "List prints") |
| HuId (TagHuIdRpt) | [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png), [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png) | [`W5-huid-print-web.png`](../evidence/round2/W5-huid-print-web.png), [`W5-huid-p1end-print-web.png`](../evidence/round2/W5-huid-p1end-print-web.png), [`W5-huid-p2-print-web.png`](../evidence/round2/W5-huid-p2-print-web.png) | **1 difference** (W5-01, low) |
| Gstr 3 (Gstr_3) | [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png) | [`W5-gst3-print-web.png`](../evidence/round2/W5-gst3-print-web.png) | **1 difference** (W5-03, low) |
| Sales Report (SaleReport) | [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png), [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png) | [`W5-sr-print-web.png`](../evidence/round2/W5-sr-print-web.png), [`W5-sr-p2-print-web.png`](../evidence/round2/W5-sr-p2-print-web.png), [`W5-srl-print-web.png`](../evidence/round2/W5-srl-print-web.png), [`W5-srl-p2-print-web.png`](../evidence/round2/W5-srl-p2-print-web.png), [`W5-srl-p3-print-web.png`](../evidence/round2/W5-srl-p3-print-web.png) | **no difference** (`Lbr Amt` label = U396 closed; long name smaller = U399) |
| Purchase Rpt (PurcReport) | [`W1-pr-print-desk.png`](../evidence/round2/W1-pr-print-desk.png), [`W1-pr-print-end-desk.png`](../evidence/round2/W1-pr-print-end-desk.png) | [`W5-pr-print-web.png`](../evidence/round2/W5-pr-print-web.png), [`W5-pr-p2-print-web.png`](../evidence/round2/W5-pr-p2-print-web.png) | **no difference** to the repository file (layout = U398 closed) |
| Order Report (OrdDetlRpt) | [`W1-ord-print-desk.png`](../evidence/round2/W1-ord-print-desk.png), [`W1-ord-print-end-desk.png`](../evidence/round2/W1-ord-print-end-desk.png) | [`W5-ord-print-web.png`](../evidence/round2/W5-ord-print-web.png), [`W5-ord-p2-print-web.png`](../evidence/round2/W5-ord-p2-print-web.png) | **no difference**. The desktop's double rule above `Total :` is its last order (00016) having no line: the order's own rule (Line5) plus the report footer rule (Line3, `OrdDetlRpt.xml:926`); the web draws Line3 once, as the file |
| Approval Isu (AprPartyWise) | [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png), [`W1-a-isu-last-desk.png`](../evidence/round2/W1-a-isu-last-desk.png) | [`W5-apr-print-web.png`](../evidence/round2/W5-apr-print-web.png), [`W5-apr-p13-print-web.png`](../evidence/round2/W5-apr-p13-print-web.png) | **no difference** (one party a page, 13 pages) |
| Approval InOut (AprInOut) | [`P4-aprpt-inout-desk.png`](../evidence/practical/P4-aprpt-inout-desk.png) | [`W5-apri-print-web.png`](../evidence/round2/W5-apri-print-web.png), [`W5-apri-p13-print-web.png`](../evidence/round2/W5-apri-p13-print-web.png) | **no difference** |
| Approval Panding (AprPan) | [`P4-aprpt-pend-desk.png`](../evidence/practical/P4-aprpt-pend-desk.png) | [`W5-aprp-print-web.png`](../evidence/round2/W5-aprp-print-web.png) | no difference to the source/file. Two things the lab picture shows otherwise, both lab build / lab rpt, **no web change**: title `Approval In Out Report From ..` on the picture vs `Panding Approval Report From ..` on the web = `RP_ALL.cs:8347`, `:8357`; the web prints a voucher heading (navy `00002` + rule) under the party, which `unified/reports` AprPan has (`AprPan.xml:699-736`, Section15 `{APR_DETL.VCH_NO}` Navy + Line6, not suppressed) and the lab's 2019 AprPan.RPT lacks (as U398/U404) |
| Approval voucher TUR/00016 (AprBill) | [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png) (018/00007) | [`W5-av16-open-web.png`](../evidence/round2/W5-av16-open-web.png), [`W5-av16-print-web.png`](../evidence/round2/W5-av16-print-web.png) | **three lines, no stone row, line 1 Oth Amt `1,200.00`, totals 4 / 25.700 / 24.800 / 141459.00 / 1200.00 / 148604.00 = as before**; frame, ruled cells, grey heading band, fixed body, bold lines, footer order now as the desktop. **1 difference** (W5-02, low) |

### New differences (proposed plan rows; the lead numbers them)

| Item | Desktop picture | Web picture | Difference |
|---|---|---|---|
| W5-01 HuId print company address line | [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png), [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png): `505, SHIVALIK ... AHMEDABAD Ph-` (phone empty, `Ph-` still printed) | [`W5-huid-print-web.png`](../evidence/round2/W5-huid-print-web.png): no address line at all (web CO_MAST address and phone empty) | `TagHuIdRpt.xml:321` `@CoAdd` = `CO_ADD1+" "+CO_ADD2+" "+CO_ADD3+" "+CO_CITY+" Ph-"+CO_PHONE` always prints ` Ph-`; web `web/apps/api/src/modules/reports/huidPrint.ts:127-128` joins only non-empty parts and adds ` Ph-` only when a phone exists. Tag Stock does it right (`tagStockPrint.ts:194`, [`W5-tag-pdf-p1-web.png`](../evidence/round2/W5-tag-pdf-p1-web.png) prints `Ph-`). So with an address and no phone the web HuId print drops the desktop's trailing `Ph-`, and with nothing it drops the line |
| W5-02 Approval voucher (AprBill) party address lines | [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png): under `P1 RAMESH` two lines `,` and `,` (party without address) | [`W5-av16-print-web.png`](../evidence/round2/W5-av16-print-web.png): two empty lines | `AprBill.xml:438` `@AcAdd1` = `AC_ADD1 + ' , ' + AC_ADD2`, `:440` `@AcAdd2` = `AC_ADD3 + ' , ' + AC_CITY`: the comma prints even when a part is empty. Web `web/apps/api/src/modules/tour/approvalBill.ts:29` `joined()` drops empty parts. The web party (100235) has all four fields empty |
| W5-03 Gstr 3 heading `Total Taxable Value` | [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png): bold, same size as `Total IGST` / `Total CGST` | [`W5-gst3-print-web.png`](../evidence/round2/W5-gst3-print-web.png): printed in visibly smaller letters in both tables | The text box is 1680 twips (`Gstr_3.xml:801` Text11, 10 pt bold, designed in Arial Narrow); the web shrinks a text that does not fit. The U399 adaptation names only "a name too long for its box"; a column heading is not a name. Low, look only |

Proposed plan-row text:
- **W5-01** (U, low): "HuId print: the company address line is TagHuIdRpt's `@CoAdd` as it stands — `CO_ADD1 CO_ADD2 CO_ADD3 CO_CITY Ph-<phone>`, ` Ph-` printed also when the phone (or the whole address) is empty, as Tag Stock already does (`huidPrint.ts:128` → the `tagStockPrint.ts:194` rule). Verify: HuId > Stock Tag > Print with a company that has an address and no phone → `<address> Ph-` under the company name."
- **W5-02** (U, low): "Approval voucher print (AprBill): the two party address lines are `@AcAdd1` = `AC_ADD1 , AC_ADD2` and `@AcAdd2` = `AC_ADD3 , AC_CITY` with the ` , ` printed even when a part is empty (`AprBill.xml:438`, `:440`); the web drops empty parts (`approvalBill.ts:29`). Verify: print TUR/00016 (P1 RAMESH, no address) → two lines `,` under the party name, as [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png)." (If the Mac prefers the web's cleaner lines, record it under U399 / desktop-adaptations instead.)
- **W5-03** (U, low): "Gstr 3 print: the column heading `Total Taxable Value` at its file size (10 pt bold) like the other headings — or add 'a heading too wide for its box prints smaller' to the U399 adaptation line. Verify: Gst Report > Gstr 3, both table headings same size."

Not reported as differences: subpixel colour fringes on the thin page-number digits in the PNGs (the files say Black, e.g. `Gstr_3.xml:366`); one console `404 (Not Found)` during the run (no screen effect seen).

### Fixed since W2 / W2b (checked on 2efb2320)

| Earlier item (plan row) | Now |
|---|---|
| W2-01 Tag No `N` printed on Sales/Purchase (U394) | **fixed**: tag-less lines blank on Sales ([`W5-sr-print-web.png`](../evidence/round2/W5-sr-print-web.png)) and Purchase Return ([`W5-pr-p2-print-web.png`](../evidence/round2/W5-pr-p2-print-web.png)); Approval keeps `N` as its desktop |
| W2-02 grid number format on Sales/Purchase prints (U395) | **fixed**: Disc integer, Tax / LbrAmt / Pcs zero blank, stone weight `0.50`, grand totals integers |
| W2-05 page number in the page corner (U397) | **fixed**: right end of the title line on every RP_ALL print and page |
| W2-06 Order: navy Pcs, rule above `Total :` (U398b) | **fixed**: Pcs black; one rule above `Total :` = the file (the desktop's second rule was its empty last order) |
| W2-08 Approval Rpt: no new page per party (G341) | **fixed**: Approval Isu and InOut one party a page (13 pages); Panding has no page break in its file (`AprPan.xml` Area3 NewPageBefore False) and runs on, correctly |
| W2b-01 AprBill STONE row (U399b) | **fixed**: three lines, no stone row, line 1 Oth Amt `1,200.00`, totals as before |
| W2b-02 company/address/title only on page 1 (U400) | **fixed** on Ledger list, Ledger account, Cash Bank, HuId, Tag Stock (all measured on 2-3 page prints) |
| W2b-03 page number: corner / missing on Cash Bank and Gstr 3 (U397) | **fixed**: title line on Ledger list, Ledger account, Cash Bank, Stock, HuId, Tag Stock, Gstr 3, AprBill |
| W2b-04 colours and rules (U401) | **fixed**: Ledger list navy headings, maroon group heading / Group Total, navy Grand Total, grey account rules, indented accounts; Stock red total rules and rule under `Gold`; HuId rules under product/group, none between tags; Tag Stock maroon product + rule, navy group, navy footer, maroon product total |
| W2b-05 Cash Bank / Gstr 3 layout (U402) | **fixed**: Cash Bank as AcLedger (see check 3); Gstr 3 YEAR/MONTH and GST No block ruled, section totals outside the grid |
| W2b-06 AprBill frame and footer (U403) | **fixed**: ruled ORIGINAL / date / no cells, party in the frame, boxed column grid with grey heading, fixed body height, bold lines, Vch Desc framed, `For :` above, signatures on one line |
| W2b-08 Ledger list silver weights (U406) | **fixed**: `0.50` / `1.00` on lines, `1.500` in totals |
| Tag Stock TagNo indent (W2b-04 low) | **fixed**: indented under the group |

Still as decided (no change expected, still seen): W2-03 / U396 `Lbr Amt` label on the Sales and Purchase total; W2-04 / U398 Purchase layout; W2-07 / U399 long names printed smaller; W2b-07 / U404 Tag Stock Tag Pcs not summed.

### Picture privacy

[`W5-sr-print-web.png`](../evidence/round2/W5-sr-print-web.png) and [`W5-srl-p2-print-web.png`](../evidence/round2/W5-srl-p2-print-web.png) showed one realistic party name (another lane's bill 00026, the one W2/W2b covered): **covered**.
Files that still contain that name — **do not publish**: `W5-sr-print-web.pdf`, `W5-sr-print-web.txt`, `W5-srl-print-web.pdf`, `W5-srl-print-web.txt`.
All other W5 files hold only lane-prefixed invented names (and the lab's placeholder mobile number of P1 RAMESH, as on the desktop pictures).

### Coverage
- Printed on 2efb2320 through each screen's Print: Ledger list; Ledger account (No: AcLedger; Yes: with gold and silver); Cash Bank (day and
  long); Stock Item, Group, Product, Counter, Safe; Tag Stock print, Summ Yes and No; HuId; Gstr 3; Sales Report (week, long); Purchase Rpt;
  Order Report; Approval Isu, InOut, Panding; Approval voucher TUR/00016.
- Not compared (no desktop print picture): Stock Group/Product/Counter/Safe, Tag Summ, Ledger With Gold and Silver.
- Not tested: a print of two pages or more for Stock and Gstr 3 (one page with lab data); Purchase long period (the week already gives 2 pages).
- Desktop: none (down); every desktop statement is from the existing pictures and the files/source named.

## Lane W6

## W6 — Round 2: U407-U409 web prints on main 0db5fc326 (#673) vs the desktop pictures

Lane W6, 28 Dec 2026. **Web only**: the lab desktop is down (licence check); it was not started, TRY_DATE and the clock were not touched,
no desktop SQL was run. Desktop pictures are the existing W1 ones (`evidence\round2\W1-*-desk.png`). Web http://127.0.0.1:4001 = main
**0db5fc326** (`C:\Users\DELL\wt\lab-build` HEAD, #673 "HuId and Approval address lines, Gstr 3 heading at full size (U407-U409)").
Driver: `lanes\W6\wprint.mjs huid av16 gst` (W5's driver, prefix W6), PDFs rendered with `lanes\W6\pdfshot.mjs` at 100 %. Same filters as W5:
HuId > Stock Tag 01/04-28/12/2026; Approval voucher TUR/00016 (txn/tour, Print); Gst Report > Gstr 3 01/12-31/12/2026. Nothing saved, no
setting changed, one headless browser, closed after the run (no browser left running).

| Plan row | Check | Desktop picture | Web picture | Verdict |
|---|---|---|---|---|
| U407 (W5-01) HuId print company address line | `<address> Ph-<phone>`, ` Ph-` also when the phone is empty | [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png) (`505, SHIVALIK ... AHMEDABAD Ph-`) | [`W6-huid-print-web.png`](../evidence/round2/W6-huid-print-web.png) | **PASS**: the line under the company name now prints `Ph-` on every page (web company has no address and no phone, so the line is just ` Ph-`; before #673 there was no line). Rest of the print unchanged from W5 (2 pages, heading and page number on both, one grand total `34 143.250 137.400` on the last page) |
| U408 (W5-02) Approval voucher TUR/00016 address lines | party lines ` , ` when the party has no address; company line too | [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png) (party `,` / `,`; company `<add1>` / `<add2> , <add3>` / `<city> Mo : <mobile> Ph :`) | [`W6-av16-print-web.png`](../evidence/round2/W6-av16-print-web.png) | **PASS**: under `P1 RAMESH` two lines `,` and `,`, then `Mo : 9800000101`, as the desktop. Company block: empty first line, `,`, `Mo :  Ph :` — the desktop's three lines with the web company's empty address. Lines, totals (4 / 25.700 / 24.800 / 141459.00 / 1200.00 / 148604.00), frame and footer as W5 |
| U409 (W5-03) Gstr 3 `Total Taxable Value` heading | full size in both tables | [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png) | [`W6-gst3-print-web.png`](../evidence/round2/W6-gst3-print-web.png) | **PASS**: in both tables (Outward GSTR-1 and Inward GSTR-2) the heading has the same letter height as `Total IGST` / `Total CGST` / `Total SGST`, set in a narrow face so it fits its box, as on the desktop picture (W5 showed it shrunk to a smaller size). Figures as W5 (taxable with groups of three, line tax without comma, totals with comma) |

No new differences. Not reported: one console `404 (Not Found)` during the run (as W5, no screen effect).

### Picture privacy
W6 pictures hold only the lab company name `Demo Jeweller`, lane-prefixed invented names/tags and the lab placeholder mobile of P1 RAMESH
(also on the desktop pictures). No realistic personal names, no GST number, no registration code. Publishable: [`W6-huid-print-web.png`](../evidence/round2/W6-huid-print-web.png),
[`W6-av16-print-web.png`](../evidence/round2/W6-av16-print-web.png), [`W6-gst3-print-web.png`](../evidence/round2/W6-gst3-print-web.png). Not to publish (format): the `.pdf`, `.txt`, `.html` files of this lane.
