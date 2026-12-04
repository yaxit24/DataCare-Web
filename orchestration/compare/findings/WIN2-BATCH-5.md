# Win(2) desktop-vs-web comparison, batch 5, lane C7 (Reports: Ledger, Stock, Tag Stock, Sales, Purchase, Approval, Order, Cash Bank, Gst, HuId): developer findings

Full detail behind the plan rows U234-U236 and G203-G204 of `orchestration/LITE-FINISH-PLAN.md`. Lab: 2 Dec 2026, Lite desktop (NextDm Jul 2025, company 01, year 2023-24, working-year date 02/12/2026) against web `main` builds 71d4c6ed and e55f7acf (year 2026-27); every claim re-checked on 2 Dec against the Jun 2026 desktop source `unified/src/csharp/DataCareNext/` (the running build `csharp_nextdm` was spot-checked and agrees on every cited point) and `origin/main` 74afeb57. Since the tested builds `origin/main` merged **#374 (WP-R2: RP_ALL Sales buttons, report PDF, session data type, Purchase Rpt panel, Alt mnemonics)** and **#382 (WP-R3: Cash Bank report rebuilt from RP_CASH_BANK, Gst Gstr 1 / 2 / 3 statutory prints)**; the account-ledger, tag-stock, stock-report and huid pages are unchanged. Findings were narrowed to what still differs. Parties: `C1 RAMESH` (desktop `000203`, web `100203`). Master-data and book-code differences that are not defects (web book names `SALES RETURNE`, `PRT`, `TUR`; web company `Demo Jeweller` against desktop `DATACARE SOFTECH`; different test vouchers on the two sides, so amounts were compared by structure and by same-content vouchers) are not reported. Reference specs: [`C7-ledger-report.md`](specs/C7-ledger-report.md), [`C7-sales-report.md`](specs/C7-sales-report.md), [`C7-order-making-summ.md`](specs/C7-order-making-summ.md), [`C7-tag-summ.md`](specs/C7-tag-summ.md), [`C7-cash-bank.md`](specs/C7-cash-bank.md).

Read-only lane: every report only reads, so "save" does not exist here; the nearest measure is the button-to-report time (table in Coverage).

## Index

| ID | Menu | Title | Severity | Owner WP |
|---|---|---|---|---|
| U234 | Reports > Ledr Report | Voucher Summary shows a Party Name column the desktop hides | Low | WP-R1 (follow-up) |
| U235 | Reports > Stock Report | InOut item picker has no All button | Low | WP-R1 (follow-up) |
| U236 | Reports > HuId Report | Pcs and its Total print as 1.000 / 3.000 | Low | WP-R2 (follow-up) |
| G203 | Reports > Ledr Report | Desktop opens on a ready Account Summary with a live Search; web opens empty | Medium | WP-R1 (follow-up) |
| G204 | Reports > Tag Stock | Counter detail print repeats an unlabelled sums line under each tag | Low | WP-R1 (follow-up) |

---

<a id="c7-01"></a>
### U234 (C7-01) Ledger Report, Voucher Summary: the web repeats a "Party Name" column that the desktop hides

**Severity / owner:** Low. WP-R1 (follow-up). Effort S.

**Where:** Reports > Ledr Report, `/reports/account-ledger`, `RP_LEDR.cs`.

**Scenario:** Desktop: Reports > Ledr Report, tick `Vch Summ` (top right), in the grid press Down twice and Enter on the row `C1 RAMESH` (or type the name in the search box first). Web: `/reports/account-ledger`, Report `Voucher Summary`, Account `C1 RAMESH`, From 01/04/2026, To 31/12/2026, Run.

**Desktop (expected):** the voucher-summary grid `DGV_VCH` shows Sr, Book, VchNo, Date, Cr Amt, Dr Amt, Bal Amt, CrDr, Cr Gold, Dr Gold, Bal Gold, CrDr, Cr Silver, Dr Silver, Bal Silver, CrDr and Remark. "Party Name" is added and then hidden: `RP_LEDR.cs:7759-7760` (`Columns.Add("", "Party Name")`, `Columns[5].Visible = false`; the gold columns' visibility is switched at `:7819-7830`). Seen for C1 RAMESH: five rows (Sales Ret 00001 Cr 16,500.00 / Dr 16,500.00 ... Order Ca.. 00001 Dr 5,000.00, Bal 17,500.00 Cr), total row 1,18,320.00 / 1,00,820.00 / 17,500.00 Cr. Ledger Detail keeps the column visible (`:6932`, width 200, the counter account).

**Web (actual):** the table shows Sr, Book, Vch No, Date, **Party Name** (C1 RAMESH on every row), Cr Amt, Dr Amt, ... `reports/account-ledger/AccountLedgerGrid.tsx:16-34` routes both Detail and Voucher Summary to one `DetailGrid`, which always renders `<th>Party Name</th>` (`:127`) and `r.party` (`:167`). On main since e55f7acf unchanged.

**Needed:** do not render the Party Name column when `result.view === 'voucher-summary'` (and keep it out of that view's CSV / Excel / PDF if they list it); keep it in Ledger Detail. **Why:** operators read the same columns as on the desktop; the repeated name uses about a quarter of the 1366 px width.

**Fix hint:** `AccountLedgerGrid.tsx` `DetailGrid` (pass a `showParty` flag from `AccountLedgerGrid`).

**Verify:** run Voucher Summary for any party: the header row reads Sr, Book, Vch No, Date, Cr Amt, Dr Amt, Bal Amt, Cr/Dr, gold, silver, Remark with no Party Name; Ledger Detail still has Party Name.

**Evidence:** C7-01; desktop [`C7-ledger-vchsumm-c1ramesh-desk.png`](../evidence/C7/C7-ledger-vchsumm-c1ramesh-desk.png) (also [`C7-ledger-vchsumm-desk.png`](../evidence/C7/C7-ledger-vchsumm-desk.png), [`C7-ledger-vchsumm2-desk.png`](../evidence/C7/C7-ledger-vchsumm2-desk.png)); web [`C7-ledger-voucher-summary-c1ramesh-web.png`](../evidence/C7/C7-ledger-voucher-summary-c1ramesh-web.png), [`C7-r2-ledger-voucher-summary-c1ramesh-web.png`](../evidence/C7/C7-r2-ledger-voucher-summary-c1ramesh-web.png).

**Edition check:** no `MsSoftType` or registration branch around `:7759` (`DGV_VCH_FILL` builds the columns unconditionally); Lite only hides `BtnTimeWise` (`RP_LEDR.cs:4587-4590`).

**Related rows:** B111 (Op Balance row, done), U114, U115 (done), G50 (selectors, done), G110 / G111 (open).

---

<a id="c7-02"></a>
### G203 (C7-02) Ledger Report: the desktop opens on a ready Account Summary with a live Search; the web opens empty and needs Run

**Severity / owner:** Medium (every ledger look-up costs extra steps). WP-R1 (follow-up). Effort M.

**Where:** Reports > Ledr Report, `/reports/account-ledger`, `RP_LEDR.cs`.

**Scenario:** Desktop: Reports > Ledr Report (type nothing); type `C1 R` in the first box, Down, Enter. Web: open `/reports/account-ledger`.

**Desktop (expected):** the form opens on the Account Summary of every account: grid SrNo, Party Name, Mobile, DrAmt, CrAmt, DrGold, CrGold, DrSilver, CrSilver, a blank row, a `Total :` row and a second raw-number totals strip (1584912.25 / 1584412 / 5.5 / 14.297 / 0 / 0). `AcSumm()` runs from `RP_LEDR_Activated` whenever the form is on the summary (`RP_LEDR.cs:6381-6401`, query `:6403-6436`, rows dated up to the system date, or those before the year opening with `Opning Balance`). Focus is in `tSearch` (TabIndex 1159, "SEARCH RECORD"), which filters the grid while typing (`tSearch_TextChanged`, `:5682-5778`: `C1 R` leaves only C1 RAMESH, the totals strip stays global); `tSerchAll` ("Ac Or Mobile") also searches. Down moves into the grid (`RP_LEDR_KeyDown`, `:6076-6093`), Enter (`DGV_KeyDown`, `:8216`) opens the Ledger Detail of the row with From = year opening and To = system date (`:4595-4596`). No From / To boxes on the summary. Typing, Down, Enter = 3 keys.

**Web (actual):** the page opens with Report = Account Summary, empty Account, From / To (U07 done), the selector row (G50 done) and a Run button; nothing shows until Run. `reports/account-ledger/useAccountLedger.ts:173-178` loads only the defaults on mount; `run()` is called by the Run button and Enter in a selector (`page.tsx:119, :213, :234`); there is no search box and `document.activeElement` is BODY. A party can only be reached by choosing Ledger Detail and typing the account (about 10 keys). After Run the summary equals the desktop's figures by structure (15 accounts, zero-balance C1 PUNE hidden on both).

**Needed:** run the Account Summary once when the defaults are in (dates ignored for the summary, through today, as `desktop-adaptations.md` "Summary window" already says); add a Search box first in tab order that narrows the rows by name or mobile (starts with, case-insensitive) as typed, the totals unchanged; Down / Enter from it opens that account's Ledger Detail (From = year opening, To = today). **Why:** the counter operator opens a party's ledger in 3 key presses.

**Fix hint:** `account-ledger/page.tsx` + `useAccountLedger.ts` (run on `defaultsState === 'ready'`; `search` state filtering `result.rows`; Enter on a row calls the existing `openVoucherDetail` / account opener).

**Verify:** open the screen: summary shown without Run; type `C1 R`: one row; Down, Enter: detail of C1 RAMESH with the year's From and today's To and the same rows as the desktop (Book, Vch No, Date, counter account, Cr, Dr, Bal).

**Evidence:** C7-02; desktop [`C7-ledger-open-desk.png`](../evidence/C7/C7-ledger-open-desk.png), [`C7-ledger-search-desk.png`](../evidence/C7/C7-ledger-search-desk.png), [`C7-ledger-detail-desk.png`](../evidence/C7/C7-ledger-detail-desk.png); web [`C7-ledger-open-web.png`](../evidence/C7/C7-ledger-open-web.png), [`C7-r2-ledger-open-web.png`](../evidence/C7/C7-r2-ledger-open-web.png), [`C7-ledger-summary-all-web.png`](../evidence/C7/C7-ledger-summary-all-web.png). Summary cross-check: both grids equal `SELECT AC_CODE, SUM(CR_AMT-DR_AMT) ... FROM AC_DATA GROUP BY AC_CODE` on their own database.

**Edition check:** `BtnTimeWise` hidden for L / B (`RP_LEDR.cs:4587-4590`); the auto-run, `tSearch` and the filters are unconditional.

**Related rows:** U07, G50 (done), G51, G110, G111.

---

<a id="c7-08"></a>
### U235 (C7-08) Stock Report, InOut: the item picker has no "All" button

**Severity / owner:** Low. WP-R1 (follow-up). Effort S.

**Where:** Reports > Stock Report, `/reports/stock-report`, `RP_STOCK.cs`.

**Scenario:** Desktop: Stock Report (Item Type Gold), click `InOut` (bottom bar, Alt+I). Web: `/reports/stock-report`, Item Type Gold, `InOut`.

**Desktop (expected):** a panel at the bottom right of the grid area (`PnlIt`) with grid `DGV_ITM` (Ok check box, Sr, Itm Name, It Code; here 999 GOLD, GOLD ORNAMETNS ORG, OLD GOLD OG) and three buttons **All**, **Ok**, **Cancel** (`btnAll.Text = "All"`, `RP_STOCK.cs:2182`, TabIndex 1159). All ticks every row (`BtnAll_Click`, `:6061-6071`); Ok with nothing ticked says `Item Selection Not Done...` (`btnOk_Click`, `:5924-5942`), else the Crystal "Stock Ledger Report From dd/MM/yyyy To dd/MM/yyyy" opens (`ItemLedger.RPT`, `:5943-5973`); Cancel clears the ticks and closes the panel (`btnItCancel_Click`, `:6001`).

**Web (actual):** `reports/stock-report/ItemPicker.tsx:11-42` has Ok and Cancel only; no All, so ticking every item takes one click per item. The Ok text `Item Selection Not Done...` is already the desktop's; Ok with one item opens the item-ledger PDF in a new tab (`/api/reports/stock-report/item-ledger.pdf`; headless Chromium showed a blank tab, PDF not inspected).

**Needed:** an All button beside Ok and Cancel that ticks every row (a second press may leave them ticked, as the desktop does). **Why:** the stock ledger of all gold items is the usual use of the picker.

**Fix hint:** `ItemPicker.tsx` (a button that sets `ticked` to all item codes).

**Verify:** Stock Report, InOut, All: every check box ticked; Ok opens the item ledger for all items.

**Evidence:** C7-08; desktop [`C7-stock3-inout-after-desk.png`](../evidence/C7/C7-stock3-inout-after-desk.png); web [`C7-stock-inout-web-web.png`](../evidence/C7/C7-stock-inout-web-web.png), [`C7-r2-stock-inout-none-web.png`](../evidence/C7/C7-r2-stock-inout-none-web.png).

**Edition check:** `btnAll` / `btnOk` are in the unconditional `PnlIt` panel built in `InitializeComponent`; the InOut button (`BtnDelete_Click`, `RP_STOCK.cs:1977, :5855`) has no `MsSoftType` or registration test.

**Related rows:** G55, G112 (print content, not the picker).

---

<a id="c7-10"></a>
### U236 (C7-10) HuId Report: Pcs and its Total print as `1.000` / `3.000`; the desktop grid shows whole numbers

**Severity / owner:** Low. WP-R2 (follow-up; HuId print is G61 there). Effort S.

**Where:** Reports > HuId Report, `/reports/huid`, `RP_HUID.cs`.

**Scenario:** Desktop: HuId Report, Date 01/04/2023 to 31/03/2024, `Stock Tag`. Web: `/reports/huid`, `In Tag` or `Stock Tag` with dates that include the tags.

**Desktop (expected):** the DevExpress `GridView1` shows stored values without padding: Qty `1`, Pcs `1`, Grwt `5.25`, Net Wt `5`, Hu Wt `0`; the footer boxes `2 | 2 | 7.25 | 7 | 0 | 0 | 0 | 0`. Qty, Pcs, Grwt and Net Wt sum with format `{0}` (`RP_HUID.cs:2068-2078`).

**Web (actual):** Pcs `1.000`, Grwt `5.250`, Net Wt `0.000`, Total row `3 | 3.000 | 10.250 | 0.000 | ...`. `reports/huid/HuidGrid.tsx:19-27` prints each value as the server returns it (the comment says "weights at the database's own scale"), so the three-decimal Pcs column reads like a weight. Qty is an integer already. (Net Wt 0.000 on the web is the tag data, a tag made before B33, not the report.)

**Needed:** Pcs and Qty as whole numbers in the grid and the Total row; weights may keep the stored three-decimal scale (web-wide weight format D19; record as an adaptation if the owner wants the desktop's padding-free numbers). **Why:** a piece count of 3.000 reads like a weight.

**Fix hint:** `HuidGrid.tsx` `cellText` (format the `pcs` key and the total of `pcs` as an integer).

**Verify:** HuId Report, In Tag with three tags: Pcs reads 1, 1, 1 and the Total row 3.

**Evidence:** C7-10; desktop [`C7-huid-stocktag-year-desk.png`](../evidence/C7/C7-huid-stocktag-year-desk.png); web [`C7-r2-huid-stock-tag-web.png`](../evidence/C7/C7-r2-huid-stock-tag-web.png), [`C7-r2-huid-in-tag-web.png`](../evidence/C7/C7-r2-huid-in-tag-web.png).

**Edition check:** `RP_HUID.cs` has no edition branch around the grid columns.

**Related rows:** G61 (HuId print content), D19.

---

<a id="c7-11"></a>
### G204 (C7-11) Tag Stock, Counter print (detail): the web adds an unlabelled sums line under each tag

**Severity / owner:** Low. WP-R1 (follow-up). Effort S.

**Where:** Reports > Tag Stock > Counter, `/reports/tag-stock`, `RP_TAG.cs` `BtnDelete_Click`.

**Scenario:** Desktop: Tag Stock, From 01/04/2023, To 31/03/2024, `Stock Tag`, then `Counter`, answer **No** to `'Yes' Then Counter Wise Summ Report?` (repeat with Yes). Web: `/reports/tag-stock`, `Stock Tag`, `Counter`, OK in the browser confirm (summary) or Cancel (detail).

**Desktop (expected):** Crystal preview: company header, `Counter Wise Tag Stock As on Date 31/03/2024` (the O path, `RP_TAG.cs:3335`), then `MAIN STOCK` / `ORNAMENTS`. Yes (`CntrTagSumRpt`): Tag Pcs 2, Item Pcs 2, Gross 7.250, Net 7.000 on the product line and `TOTAL :`. No (`CntrTagStkRpt`): the tag lines `ORG00001 | | | GOLD ORNAMETNS | 1 | 1 | 2.000 | 2.000` and `ORG00002 | D1 | 8 | GOLD ORNAMETNS | 1 | 1 | 5.250 | 5.000`, `ORNAMENTS TOTAL : 2 | 2 | 7.250 | 7.000`, one unlabelled counter line with the same sums, `TOTAL :`. No line follows an individual tag line. Data comes from the last mode (`Stk_Insert`, `TAG_STOCK_PRINT`, `RP_TAG.cs:3254-3330`).

**Web (actual):** the Counter button works with the exact question text and groups (WP-R1 #378, G56 done). In the detail print each tag line is followed by an extra unlabelled line repeating Item Pcs and Gross / Net (`ORG000001 ... 5.250 / 0.000`, then `1 | 5.250 | 0.000`), because `modules/reports/tagStockCounterPrint.ts:213` prints the template's Section10 "item sums, unlabelled, in both prints". In `extraction_output/rpt_xml/CntrTagStkRpt.xml` the groups are TBL_CODE, PR_CODE, IT_CODE, TAG_NO (`:228-232`) and Section10 is the first (innermost) group footer (`:738`), most likely the TagNo footer; the desktop output hides it. The browser confirm with OK / Cancel instead of Yes / No buttons is the recorded adaptation pattern, and the text is exact.

**Not part of this row (recorded decisions, tester's wording rejected):** the title `As on Date 02/12/2026 To 02/12/2026` (From and To) is the desktop's other print path (`:3319`, `MsCrystalRptType = "N"`, `ShowReportPreview`), which every web print follows because the web has no `CRYSTAL_RPT` setting (`desktop-adaptations.md`); the missing company address line (Section2) is recorded as left out on the Tag Stock prints.

**Needed:** find why the desktop hides Section10 in the detail print (a suppress formula on the section or its fields in `CntrTagStkRpt.xml`) and drop the line in the web detail print, keeping the product, counter and report totals. **Why:** the counter sheet goes to the counter staff; an unexplained sums line under each tag reads as a data error.

**Fix hint:** `tagStockCounterPrint.ts` (the Section10 branch at `:213` for the detail print).

**Verify:** Counter, Cancel (detail) with two tags of one item: tag lines, `ORNAMENTS TOTAL :`, one unlabelled counter line, `TOTAL :`, as the desktop; Counter, OK (summary) unchanged.

**Evidence:** C7-11; desktop [`C7-tag3-counter-no-viewer-desk.png`](../evidence/C7/C7-tag3-counter-no-viewer-desk.png), [`C7-tag3-counter-yes-viewer-desk.png`](../evidence/C7/C7-tag3-counter-yes-viewer-desk.png); web [`C7-r2-tag-counter-dismiss-popup-web.png`](../evidence/C7/C7-r2-tag-counter-dismiss-popup-web.png) (Cancel = detail), [`C7-r2-tag-counter-accept-popup-web.png`](../evidence/C7/C7-r2-tag-counter-accept-popup-web.png) (OK = summary).

**Edition check:** `BtnDelete_Click` has no edition branch; `MsCrystalRptType` selects only the title formula and path.

**Related rows:** G56 (done), G112.

---

## Still reproduces (duplicates of existing rows, C7 re-checked on `origin/main` 74afeb57)

None of C7-01..11 is a plain duplicate. Related open rows seen again unchanged: G110, G111 (Ledger prints and zoom of other families), G112 (Stock Report print content per dimension), G61 (Approval printed decimals, HuId print), G51 (ledger zoom, partly done), B128 (GST returns and the bill discount), B210 (Sales Order 3% GST: Order Advance 39,861.00 against the desktop's 38,700.00), B212 (web orders saved with a blank customer name, so Customer Name is empty on Order Report, Order Adjust and Order Wise Bill). Closed since the tested builds and visible in old screenshots: U126, U127, G53, U106 (#374), B02 and G57 (#382).

## Rejected

- **C7-03 (Gstr 1 / Gstr 2 refuse a blank Section Type; Gstr 3 shows the 3B layout):** the Lite desktop routes Gstr 1 / 2 / 3 to the Crystal prints (`RP_GST.cs:1704-1710, :2646-2650, :3148-3181, :3479-3485`). #382 (WP-R3, G57) added Print Gstr 1 / 2 / 3 on the web (`gst-report/page.tsx:38-41, :172-182`, `routes/gstReport.ts:125-165`) that need no Section Type; the grid buttons keep their grids on purpose (WP-19) and `desktop-adaptations.md` records the extra buttons as awaiting the owner's approval. Owner decision, not a bug.
- **C7-04 (Tag Stock Summ shows the Stock Tag list, no question) and C7-05 (Apr Pending does not ask `Report With Other Detail Item Name...`):** both questions exist on the web since WP-R1 (#378) and were present on e55f7acf (`tag-stock/page.tsx:123-127`, `useTagStock.ts:107-118`) as browser confirms. The tester's runner auto-accepted the dialogs (`lanes/C7/lib.mjs:18`): Summ's print opened in a popup (the screenshot shows the unchanged main page) and Apr Pending's extra It1..It5 columns are the Yes answer. The content of the Summ print was not compared (web: product / item stock view, `routes/tagStock.ts:211-214`; desktop `TagStkSummRpt`: tag lines grouped by group and item); re-test with the popup captured.
- **C7-06 (Cust Name box missing on Sales Report and Purchase Rpt):** the desktop box is inert there. `tCustName` is read only by the order branch (`RP_ALL.cs:8401, :8467, :8533, :9759, :10961, :11871, :12629`) and its own Enter check (`:9685`); no Sales or Purchase button uses it. The web has it on Order Report (`order-report/page.tsx:222`).
- **C7-07 (button order differs):** the web order is the source TabIndex order (`RP_STOCK.cs:2385-2541`, `RP_TAG.cs:2503-2643`, `RP_HUID.cs:1120, :1176`); only the on-screen position differs. `tag Wt Change` prints the Tag Weight Change report of a voucher that is CONTAINED on the web.
- **C7-09 (Making Summ repeats the Making Panding table, no question):** the web asks `Only Design Summery Report..` in an in-page Yes / No dialog (`order-report/page.tsx:344-367`) and has the OrdDesignSumm layout (`orderLayouts.ts:224-250`; built by L6 #264). The tester's screenshot shows the question with the previous result still below it. The result content after Yes / No was not compared.

## Coverage

Run 2 Dec 2026: first pass 09:40-12:21 (web 71d4c6ed), resume 13:11-15:10 (web e55f7acf). Desktop NextDm Jul 2025 Lite on `Next23` (2023-24), web Lite year 2026-27. The two companies hold different vouchers, so amounts were compared by structure, by same-content vouchers (C1 RAMESH sales, 041 purchases, order 00001, tag ORG*) and against the source. Every desktop report is a Crystal preview or a grid; none writes data. Scripts: `lanes/C7/drv.py` (desktop driver) and `lanes/C7/*.mjs` (Playwright; the helper accepts browser dialogs automatically, see rejected C7-04, 05, 09).

| | Desktop | Web |
|---|---|---|
| Open a report screen | click returns in 1.7-2.7 s; tab visible after 4.2-8.2 s (Ledger 5.1, Stock 5.9, Tag 6.1, Sales 5.0-6.6, Purchase 5.1-6.6, Approval 6.8, Order 4.9-7.8, Cash Bank 4.2-6.8, Gst 8.2, HuId 4.6; the poll costs 1-3 s) | 0.02-0.14 s to DOM, 0.63-0.85 s to network idle for all ten routes (3 runs each) |
| Report button to result | Crystal preview 4.8-5.9 s (Approval, Order, Sales, Purchase); Tag Counter 8.2-9.1 s (first Crystal start in a form) | 0.1-0.3 s real (0.8-0.95 s with the script's fixed wait) |
| Save | not applicable | not applicable |

**Ledger Report.** Desktop opens on Account Summary with focus in the search box and the date boxes hidden; web opens empty without focus (G203). From / To default to the year opening and today (U07 done); selectors Type, Ac Group, Khata, Ref by, City, Area, State, With Zero Balance, Opning Balance, Vch Summ present (G50 done). Detail and Voucher Summary for C1 RAMESH agree with `AC_DATA` on both apps; Op Balance row present in the code (B111; the range used has opening 0.00). Print: desktop Crystal `Ledr Report As On`, web opens a new page. Open: U234, G203, G110, G111.

**Stock Report.** Field set and the column set of every tab (SrNo, Item Name, OpPcs, OpWt, PrPcs, PrWt, InPcs, InWt, OuPcs, OuWt, SlPcs, SlWt, ClPcs, ClWt on Group, Counter, Product, Item, Design, Size, Safe, Trading) agree; focus in From (U129 done); `Total :` row present on both (desktop adds an empty row before it, cosmetic). InOut message identical, ledger as PDF on the web (adaptation); All button missing (U235). Numbers not compared (different vouchers). Print and Excel on the desktop not run; G112 open.

**Tag Stock.** Stock Tag, In Tag, Out Tag, Mrp Tag, All Tag rows agree with the tag tables; Counter has the exact question and groups (G56 done; G204 the extra line); Location box gone (U128 done); focus on From. Summ and Apr Pending questions exist (rejected C7-04, 05). The web also has a Checks button (Zero Tag Id, Tag Less 2 Time); the desktop shows check boxes `chkZeroId` and `chkDoubelTag` (`RP_TAG.cs:2827, :2837`), not exercised on the desktop (no faulty tags).

**Sales Report.** Sales Report, Sales Reg, Item Wise, Group Sales ask `Sales Return (Creditnote) Report` (Yes / No, default No) on both; item filters and the Enter flow (blank Enter in Pr Code goes to City, `RP_ALL.cs:7431-7510`) agree. Report content on the desktop matches the sales vouchers. Employ Sales: desktop opens `Salesman Wise Report` with no question (`RP_ALL.cs:9135-9208`, no `NET_AMT <> 0` filter, so returns with 0.00 appear). Sale With Order: desktop asks `Only Item Sales With Order` and then the unhandled exception box (lab incident 1). Since #374 all 13 buttons run (G53 done).

**Purchase Rpt.** Purc Report, Purc Reg, Item Wise, Party Purc open on the desktop; Purc Report groups by book with the same structure on the web; vouchers 041/00001 C2 MEHTA 562,000.00 + tax 16,860.00 = 578,860.00 and 041/00003 C2 PUNE 276,000.00 / 8,280.00 / 284,280.00 identical on both; purchase returns are added to the footer and register totals on both. Purchase Bill: unhandled exception box on the desktop (lab incident 1). Web had one dropdown instead of the five buttons (U106, fixed by #374); the web has extra modes Group Purc and Party Summ.

**Approval Rpt.** Approval Isu, Approval InOut, Approval Panding exist on both; headings `Party Wise Approval Issue From 01/01/2010 To 02/12/2026` and `Approval In Out Report From ...`; defaults From 01/01/2010, To today; filters Lc Code, Book, Pr Code, Gr Code, Party Code, Cust Name, City, Area, Item Type; pending list excludes the returned tag. The web printed Lbr Amt, Oth Amt, BillAmt as 0.00 because the web approval save stored 0 (C4 findings on Approval Isu). Console: `/api/me` and `/api/auth/refresh` return 401 on the first load of a fresh browser (not an app defect).

**Order Report.** Order Report, Order Advance, Order Adjust, Making Panding read the same fields; order 00001 content is identical (1 pc ORG GOLD ORNAMETNS 6.000, rate 6,000.00, item amount 36,000.00, labour 450.00 / 2,700.00, Net Amt 38,700.00, advance 5,000.00; Order Adjust 5,000.00, pending 0.00 after the cancel). Making Summ question exists (rejected C7-09). Seen again: B210, B212, U126 / U127 (fixed by #374). The running NextDm names the fifth button `&Bill Wise Adjust` (`csharp_nextdm/.../RP_ALL.cs:5240`); the Jun 2026 source (authority) has `Order Wise Bill` (`RP_ALL.cs:5334`) plus `Bill Wise Adjust` (`btnbillwiseordadj`, `:5256`) and the web follows it. The web's Bill Wise Adjust returned no rows for the test data, the web's Order Wise Bill lists `ORC 00001 ... 5,000.00` plus an extra `SOR 00001 0.00 0.00` line (book codes differ by company seed).

**Cash Bank.** Tested while the page was the placeholder of B02 (no account, book or date boxes, both cash and bank lines mixed, ISO dates, bare amounts, no print). **Since #382 (WP-R3) main has the rebuild** (`reports/cash-book/`, `cashBankReport.ts`): boxes, helps, Op Balance, running balance, Total, Print (AcLedger), Excel; CSV and the `export.pdf` alias are additions awaiting the owner's approval, and the double-click into the voucher is not built (`desktop-adaptations.md` "Cash Bank report"). The desktop was run for CASH ON HAND ([`C7-cashbank-year-cash-desk.png`](../evidence/C7/C7-cashbank-year-cash-desk.png)) and BANK A/C `00075` ([`C7-cash2-bank-desk.png`](../evidence/C7/C7-cash2-bank-desk.png): 4 rows, Dr 10,000.00, Cr 900.00, Bal 9,100.00 Dr); worked examples in `specs/C7-cash-bank.md`. The Book help (F1 in Book) opened no list on the desktop ([`C7-cash2-bookhelp-desk.png`](../evidence/C7/C7-cash2-bookhelp-desk.png)); Print and Excel not run (lab incident 2). Not re-tested on a main build: recommended.

**Gst Report.** Desktop Gstr 1 / 2 / 3 forms opened and were read in the first pass (Gstr 1 `FORM GSTR 1 ... YEAR : 2023 / MONTH : 12`, rows `T1-00001 ... 65920.00 GJ`, `T1-00002 ... 32960.00 MH`, Grand Total 96000.00 / 960.00 / 960.00 / 960.00 / 98880.00; Gstr 2 four rows, Grand Total 1468575.00 / 8280.00 / 17873.63 / 17873.63 / 1511602.00; Gstr 3 monthly return). Rejected C7-03 (fixed / recorded by #382). CSV / Excel buttons checked on the web only ([`C7-gst-csv-fil-web.png`](../evidence/C7/C7-gst-csv-fil-web.png)). Enter flow on the web: From, To, Book, Party, Section Type (not compared key by key). B128 open (discount in GST).

**HuId Report.** In Tag / Out Tag / Stock Tag, filters (Date, Item Type, Product, Group, HuId Type, TagNo, AcCode, HuId Search) and the column set agree; In Tag on the web lists the 3 tag movements (not cross-checked against `TAG_DATA`). U236 open. Not tested: HuId capture and HUID zoom (need HUID data on both apps); Print / Excel on the desktop.

**Lab incidents (not web defects).** (1) Desktop Crystal exceptions on this laptop: `Exception from HRESULT: 0x800A5036.` on Sales Reg, Item Wise, Group Sales; the `Unhandled exception has occurred in your application` box on Sale With Order and Purchase Bill (Continue pressed each time). (2) Cash Bank scenario: an Esc closed the form and the next click (Print) landed on lane C1's open `Estimate` (Sales 2) form and opened its Print Menu; nothing pressed in it, nothing printed or saved, popup gone by 14:48; scripts now close only the tabs they opened. (3) Not automated: reading desktop grids (done by screenshot and SQL), second page of long Crystal previews, PDF output of the web item ledger in headless Chromium, Excel / CSV / PDF downloads, print rights (the lab user has all rights).
