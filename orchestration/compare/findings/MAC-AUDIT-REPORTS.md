# Mac audit ahead of the final QA part 3: Reports and company utilities (21 Dec 2026)

Package `wp-a1` (branch `agent/wp-a1-mac-reports-utilities-audit`, base `origin/main` c9b749b7, merged again before the
push). A source audit of the Lite Report menus and the company / utility menus against the **NextDm** Lite source
(`/Users/yakshitsavaliya/DataCare-Web/extracted_code/NextDm/DataCareNext/*.cs`), the Crystal layouts
(`extraction_output/rpt_xml`), the Win(2) evidence in `orchestration/compare/` (C6, C7, specs) and, after it landed,
Win(2)'s own part 3 (`WIN2-QA-3.md` on PR #502). Seven read-only auditors split the menus (Ledger Report; Stock Report;
Tag Stock; the four RP_ALL captions; Cash Bank, Gst Report and HuId Report; Company, Year Create, Balance TrFr, Books,
User Create; Data Refresh, Data Backup, Data Import, Order Cancel, Daily Rate). Every entry below was checked in both
codes; desktop line numbers are NextDm unless marked "unified".

Scope note: the Gst Report menu opens **RP_GST.cs** in a non-UAE company (NextDm `MDI_FORM.cs:8858-8878`); RP_TAX.cs is
the UAE VAT form. Sales / Purchase / Cash-Bank voucher screens, masters and tag menus are out of scope (QA parts 1-2).

Severity: **high** = wrong money / stock / numbers or a blocked flow; **medium** = visible layout, caption, key or
missing function; **low** = cosmetic. Status: **fixed** (in this PR, with the commit's row), **open** (plan row filed),
**Win2 Uxxx** (the same difference Win(2) filed in part 3; ticking left to the coordinator).

## Fixed in this PR

| Row | Menu | Desktop (expected) | Web before | Severity | Tests |
|---|---|---|---|---|---|
| B155 | Tag Stock | Out, All and Apr join BAR_DETL on CO/LC/TAG_NO/VCH_SRNO (+IT_CODE for All/Apr), no year (`RP_TAG.cs:4020`, `:4228`, `:4166`, `:4177`), in a year database holding the carried copy (`BtmSchm.cs:2301`) | the join added `a.CO_YEAR = c.CO_YEAR` (`modules/reports/tagStock.ts:455-460`, `:525-530`): a carried tag sold or issued on approval this year was missing | high | `tagStock.db.test.ts` (year rollover: Out/All AY5 once, Apr AY1) |
| B156 | Data Import, Data Refresh > Stock, Item Opening | `Itm_Opbl_Stk` writes SR_NO = line, ISR_NO 1 (type A) / 2 (type B) (`Ac_Stock.cs:15`, `:17`; the unified copy swaps them) | Data Import wrote SR_NO 1 / ISR_NO = line (`dataImportWrite.ts:132-133`); the Stock check spec expected the same (`stockRefreshSpecs.ts:242`, `:251`); Item Opening always ISR_NO 1 (`itemOpening.ts:412-417`) | high | `itemOpening.db.test.ts`, `dataImport.db.test.ts`, `stockRefreshLite(Tz).db.test.ts` (lines 2 / 3) |
| U136 | Tag Stock | It Type opens on Gold for a gold company, else Silver (`RP_TAG.cs:3584-3591`); Cancel = CLEAR_DATA blanks only the form's TextBoxes (`:3668-3692`, controls `:3027-3066`) | It Type blank (`useTagStock.ts:29`; evidence `C7-r2-tag-summ-web.png` vs `C7-tag-summ-desk.png`), Cancel reset every selector | high (default totals) | `tagStock.routes.db.test.ts` (defaults by metal), `tag-stock.entry.defaults-and-captions`, `tag-stock.keyboard.escape-arrows-enter-alt-cancel` |
| U137 | Company | Esc closes the form (`MS_COMPANY_KeyDown` `:6313-6316`, KeyPreview `:5251`); captions Co Code, Co Name, Address1..3, Phone No(2), Mobile No(2), Report Hader, Co Type, Gst No, Cst No, Pan No, Bank Name, Branch Name, Bank AcNo, **IFSC CODE** over BANK_RTGS_NO (`:4182-4921`, `:4687`) | no Esc path (`masters/companies/page.tsx`), "RTGS No", "Bank Area", "Name" ... | medium | `company-master.keys.escape-leaves-and-captions`, label updates in `companyMaster*.mjs` |
| U138 | Purchase Rpt | masked dd/MM/yyyy + SetDate on Enter (`RP_ALL.cs:7442-7470`; U08); blank Pr Code Enter goes to City (`:7436-7439`); no From > To check | native `type="date"` (`purchase-report/page.tsx:143-160`), Enter to Gr Code, web-made "From date is after To date..." (`usePurchaseReport.ts:32-33`) | medium | `purchase-report.invalid.reversed-date-and-empty-result`, `keyboard.complete-selector-run-flow`, `actions.cancel-and-exit` |
| U139 | Order Report | From/To Enter runs SetDate (`RP_ALL.cs:7442-7470`) | refused anything but a full date with "Enter a valid date in dd/MM/yyyy format..." (`order-report/page.tsx:42`, `:86-97`) | medium | `order-report` date refusal case (`05` + Enter completes, focus To) |
| U140 | HuId Report | CLEAR_DATA keeps Item Type, Product, Group, HuId and the search (`RP_HUID.cs:1626-1647`, `:1306-1327`); Product / Group list every row (`:1574`, `:1597`) | Cancel reset Item Type to literal G and blanked the combos (`useHuidReport.ts:233-244`); lists capped at 50 (`huid/page.tsx:93-98`) | medium | `huid-report.entry.cancel-keeps-combos-and-full-lists` |
| U141 | Gst Report | TabIndex Section Type 2, Book 3, Party Code 4, Gstr 1 6, dates 1178/1179 (`RP_GST.cs:1238`, `:1178`, `:1212`, `:1349`, `:1357`, `:1365`): To Date Enter wraps to Section Type; caption "Party Code" (`:1228`) | To Date went to Book, Section Type last with no Enter (`gst-report/page.tsx:104-106`); "Party" | medium | `gst-report.keyboard.enter-order-section-first` |
| U142 | Ledger Report | drill-down row Bal is signed Cr - Dr (`RP_LEDR.cs:7036`, `:7131`; `C7-ledger-detail-desk.png` "-66,420.00 Dr"); only the Total row is absolute (`:7210`) | `Math.abs` on every row (`AccountLedgerGrid.tsx:191`, `:197`, `:203`) | low | `account-ledger.drill.op-balance-row` |
| U143 | Ledger Report | ticking With Zero Balance / Opning Balance runs AcSumm() (`RP_LEDR.cs:8184-8187`, `:9460-9463`) | needed Run | medium | `account-ledger.config.with-zero` |
| U144 | Data Import | no source references on the screen (U103 rule) | "Desktop" column with `UT_IMPORT.cs:...` (`data-import/page.tsx:232`, `:243`) | low | `data-import` preview case |
| Win2 U277 | Data Backup | E&xit on the bar (`UT_BKP.cs:678`, `BtnExit_Click` `:1126-1135`); Esc closes (`UT_BKP_KeyDown` `:1162-1168`) | no Exit; Esc = Cancel (`backup/page.tsx`) | low | `data-backup.keys.exit-and-escape-close` |
| Win2 U274 | Books | Enter in Vch Serice enters the grid only when MSG.Rows > 1 (`MS_BOOK.cs:3017-3027`) | with no slot rows it jumped to Trfr Book and back | low | `books.keys.vch-serice-empty-grid-stays` |

## Open: filed as plan rows

### Ledger Report (RP_LEDR)

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| G117 | Summary Print fills LEDR_AC_DATA and prints **AcSummLdr** "Ledr Report As On <To>" grouped by AC_GROUP (`RP_LEDR.cs:6117-6214`, `AcSummLdr.xml`); drill-down Print answered No prints **AcLedger** with Opening / Transaction Total / Closing (`:6316-6380`, `C7-ledger-print-after-no-desk.png`) | both open a generic table with raw keys (`useAccountLedger.ts:292-318` → `routes/accountLedger.ts:267-272` → `reportPdf.ts:225`) | high | large: two layouts; the AcLedger half can reuse `cashBankPrintData.ts` / `cashBankOutput.ts` |
| B149 | drill From = AC_MAST.LAST_DATE when after the year opening (`RP_LEDR.cs:6691-6724`) | keeps the typed From (`useAccountLedger.ts:232-238`) | medium | contained |
| G118 | Bill / BillNo column when CO_SET.LEDR_BILL_COL = Y (`:6916-6925`, `:7738-7745`, lookup `:6891`, `:7102-7109`) | `billNo: null`, no column (`accountLedgerQueries.ts`) | medium | contained |
| G119 | drill-down "&Main" prints MainAcSumm over accounts sharing MAIN_AC_CODE, refusal "Thair is no Main Account code Set..." (`:6650`, `:11648-11722`) | Cancel only | medium | large: layout not in `rpt_xml` |
| U145 | lows: silver N2 unless MsSilverWt3Digit (`:5252`, `:5420-5424`); filter order Search, Ac Or Mobile, Type, City, Area, State, Ac Group, Khata, Ref by; Cancel keeps Khata / Ref by / Type / Opning / Vch Summ (`:4601-4650`, PnlAcSumm `:2648-2665`); drill header Ref By / address / mobile (`:6660-6690`); captions SrNo, DrAmt, CrAmt, ..., VchNo, CrDr, Print "Ledr" in a drill (`:5717-5770`, `:6900-6960`); Excel columns (`:3297-3980`); "You Have No Print Rights....." as a message (`:6101`); Opning Balance has no HAVING (`:6408-6415`); Up/Down from any control (`:6076-6093`) | `AccountLedgerGrid.tsx:96-97`, `page.tsx:364-433`, `useAccountLedger.ts:260-276`, `page.tsx:478-480`, `routes/accountLedger.ts:71-137`, `accountLedgerQueries.ts:118`, `page.tsx:89-99` | low | contained each |

Checked, not a difference: the detail GROUP BY without CO_YEAR (auditor's "likely" cross-year merge) cannot merge web rows: `AC_DATA.LEDR_KEY` is unique per tenant (`packages/db/prisma/schema.prisma:45`).

### Stock Report (RP_STOCK)

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| G120 | InOut prints **ItemLedger.RPT** (`RP_STOCK.cs:5943-5973`, `ItemLedger.xml`): Isu/Rec Gross and Net, running Balance Gross (reset 0) and Net (from opening), `Opening Balance :` (suppressed when zero), `Closing Balance :` sums, report footer | flat table Item, Date, Book, VchNo, Party, TagNo, Pcs, NetWt, Sign (`stockReport/index.ts:576-622`) | high | contained-to-medium |
| U146 | Safe and Counter are drop-downs (SAFE_NAME of ITEM_MAST; TABLE_MAST names, filter by code) (`RP_STOCK.cs:3654-3694`, `:4313-4316`) | typed boxes; Counter must be the code (`page.tsx:28-37`, `:298-305`; `sql.ts:139`) | medium | contained |
| U147 | Alt mnemonics &Group, &Product, &Item, &Design, &Safe, &Counter, T&rading, &Size, &InOut, &Cancel, E&xit | none (`page.tsx:86` returns on Alt) | medium | contained (`useReportMnemonics`) |
| U148 | Print / Excel always enabled; Print with no run = ItemStkRpt "Item Wise Stock From Date" (`RP_STOCK.cs:4012-4034`) | disabled until a run (`page.tsx:334`, `:337`) | medium | contained |
| U149 | Design box knows MAIN_STOCK designs (`RP_STOCK.cs:6167-6199`) | DESIGN_MAST lookup (`masters/lookup.ts:76`) | medium | contained |
| U150 | lows: Excel writes every column incl. hidden (`:3247-3297`); Cancel keeps Stock Type / Gross / Safe / Counter and focuses search (`:3709-3751`); blank row before Total, zero cells blank, search disabled in a drill (`:4996-5000`, `:5062-5112`, `:2819`); captions "Item"/"Advance Search", one "Date" label, bar Print / Excel / Cancel / InOut / Exit, no title line; G/I/P keys from any control (`:3942-4001`) | `index.ts:300-330`, `page.tsx:118-147`, `useStockReport.ts:179-197`, `StockGrids.tsx`, `page.tsx:94-100`, `:209-237`, `:365-367` | low | contained each |
| B150 | MAIN_STOCK rows whose item has no ITEM_MAST row are dropped (`B.STK_DISPLAY <> 'N'` is false on NULL) | counted (`sql.ts:127` COALESCE 'Y') | low | data check on imported companies |

### Tag Stock (RP_TAG)

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| G121 | Tag Wise Print = **TagStkRpt**: PR > GR > IT > TAG groups, product / group headers, Tag Pcs / Item Pcs / Gross / Net, `<PR_NAME> TOTAL :`, `TOTAL :` (`RP_TAG.cs:8648-8651`, `TagStkRpt.xml:252-262`) | flat 24-column grid print (`tagStockPrint.ts:66-105`) | medium | contained (reuse `tagStockSummPrint.ts`) |
| G122 | Tag Summ Print and Summ = **TagItmSumm** grouped by @ItType with Code / Name / Tag Pcs / Item Pcs / Gross Wt / Net Wt (`:8532-8565`, `:8709-8745`) | flat summary grid; Summ hidden in Tag Summ (`page.tsx:361-365`) | medium | contained |
| U151 | Tag Summ grid ItCode (90) + Name (250) (`:8311-8346`; Product Stk ItCode = PR_CODE `:8180`) | one "Item"/"Product" column (`tagStockColumns.ts:70-71`) | medium | contained |
| U152 | Enter in TagNo checks BAR_DETL; found runs All, not found / blank opens the tag help (`:10700`) | any text runs All, blank does nothing (`page.tsx:315-320`) | medium | contained |
| B151 | Tag Summ "Stock" counts tags in stock now (no date) and ignores Size (`:8042`, `:7965-8038`) | as of To with Size (`tagStock.ts:705-728`) | medium | owner question: copy the desktop quirk or record it |
| U153 | lows: buttons In, Out, Stock, Mrp, Apr Pending, All; bar tag Wt Change, Summ, Print, Counter, Excel, Cancel, Exit; `&Print` (Alt+P), `&All Tag` (no L); captions "Date", "Tag Search", "PrCode", "ItCode", "Book No"; "tag Wt Change" print (`:10188-10241`, no Lite writer: record or build); stale `desktop-adaptations.md:1525` (Section10 no longer printed, G204) | `page.tsx:40-46`, `:161-176`, `:223-459` | low | contained |

Also: Book No Enter on an existing code clears the box on the desktop (`RP_TAG.cs:9731`), a likely desktop bug: owner question, not copied. Spec correction: `C7-tag-summ.md` §1 From = today (`RP_TAG.cs:3655-3662`), as the web.

### Sales Report, Purchase Rpt, Approval Rpt, Order Report (RP_ALL)

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| U154 | Order panel has 6 buttons: Order Report, Order Advance, Order Adjust, **&Bill Wise Adjust** (btnOrdWithBill → OrdAdjBillWise, `RP_ALL.cs:5240`, `:9659-9723`), Making Panding, Making Summ (`:5152-5318`); confirmed on the Lite desktop `C7-order-open-desk.png` | 7 buttons: "&Order Wise Bill " plus an extra "Bill Wise Adjust" that runs BillWiseOrderAdjust from the Jun-2026 source (`order-report/page.tsx:21-27`, `orderLayouts.ts:252-260`) | medium | WIN2-BATCH-5 and WIN2-QA-3 took unified as the authority ("not a finding"); the brief says NextDm wins and the Lite screen shows 6. Architect decision, then a contained change (caption, drop the button, rework the `bill-wise` cases of `orderReportRp.mjs`) |
| U155 | report grids print the group label in the first data column (`C7-rt-ord-summ-no-viewer-desk.png`) | a "Band" column with `voucher`/`line`/`sub` and labels (`OrderReportGrid.tsx:77`, `SalesReportGrid.tsx:82`, `ApprovalReportGrid.tsx:83`; Purchase `PurchaseReportGrid.tsx:64`) | medium | Win2 U269 is the Order Adjust case of the same thing |
| U156 | City, Area, Employ combos list every value (`RP_ALL.cs:6998-7055`) | `?limit=50` (`sales-report/page.tsx:90`, `approval-report/page.tsx:130`, `:133`, `order-report/page.tsx:129`, `:132`) | medium | contained (report options endpoint) |
| U157 | lows: Gr Code blank Enter opens the group help (`:9188-9210`) on Sales / Purchase; Order Pr Code / Gr Code enabled, Book Enter to Pr Code (`:6645-6650`); Item Type Enter to the bottom bar (TabIndex `:4225-4302`, Win(2) to confirm); Select Book untick keeps the books (`:11287-11296`, owner); Purchase Item Type first item blank (`:7097`), City / Area editable | `sales-report/page.tsx:247-254`, `order-report/page.tsx:192-211`, `purchase-report/types.ts:25` | low | contained each |

Win2 U272 (no name beside a typed code on Sales / Approval / Order) and Win2 U270 (`-` for zero on four prints) are the same screens: not re-filed.

### Cash Bank, Gst Report (RP_GST), HuId Report

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| U158 | Gstr 1 / 2 print `@VchNo = BOOK_SR_NAME & "-" & VCH_NO` (`Gstr_1.xml:311`); template books carry a series (425 Sales Invoice `IS`, 026 `T1`); desktop shows `T1-00001` (`C7-gst-gstr1-nosection-desk.png`) | the web-seeded tax book SL has no BOOK_SR_NAME, so `-00001` (`ops/seedCompany.ts:264-272`; `C7-rt-gst-print-gstr1-web.png`) | medium | likely; confirm with `SELECT "BOOK_SR_NAME" FROM "BOOK_DATA" WHERE "CO_BOOK"='SL'` |
| U159 | lows: Cash Bank Excel writes 13 columns incl. hidden CoBook / AcCode / MainBook, a spacer row, MM/dd/yyyy (`RP_CASH_BANK.cs:2357-2785`); Book help pick does not refill (`:4708-4733`); CrDr centred (`:3212`); HuId tab order From, To, Search, Item Type, Product, Group, TagNo, buttons, HuId Type and Ac Code last | `cashBankOutput.ts:25-65`, `cash-book/page.tsx:177-179`, `CashBankGrid.tsx:73`, `huid/page.tsx:274-305` | low | contained each |

Data checks for the lead, not filed (not verified in both codes): the web Gstr 1 capture shows Value 63,500 + CGST 960 + SGST 960 against Total 65,920 where the desktop row reads 64,000 (`Ac_Tax.cs:92-96`, B128 writer area); HuId Stock compares `BAR_DETL.STK_DATE` as text (`huidTagReport.ts:444`) while imported rows keep the desktop text (`dataImportWrite.ts:80`).

### Company, Year Create, Balance TrFr, Books, User Create

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| U160 | Year Create on an existing year rewrites OP_DATE / CL_DATE (Edit right, "You Have No Rights....."), then "Year Is Already Exist...Now ReOpen Sofware..." (`MS_YEAR.cs:897-915`, `:1146-1150`, `:1170-1201`, `:1391-1395`) | refuses before any write (`masters/year.ts:129-137`) | medium | owner decision: moving CL_DATE can strand vouchers; copy or record |
| U161 | lows: Company search box "SEARCH RECORD", CO_NAME prefix (`MS_COMPANY.cs:6786-6796`); "With Old Company Master" beside Co Code, blank first item (`:4163`, `:5701`); Year Create label "Create New Year" (`MS_YEAR.cs:700`); Balance TrFr button "Ac Balence" (`BtmSchm.cs:1334`) | `companies/page.tsx:400-413`, `:469-490`; `year-create/page.tsx:215-242`; `balance-transfer/page.tsx:41` | low | contained each |

The Company open / Cancel state (desktop add mode, `MS_COMPANY.cs:5700-5704`, `:5633`) is **Win2 U273**; Balance TrFr live buttons **Win2 U275**; User Create data types **Win2 U278**.

### Data Refresh, Data Backup, Data Import, Order Cancel

| Row | Desktop (expected) | Web (actual) | Severity | Note |
|---|---|---|---|---|
| B152 | Lite `btnStock_Click` has no KR_FINE update into RATE_CUT_ISU / SL_DETL (`MS_UPDATE.cs:2657`; the two statements exist only in unified `:2726`, `:2728`) | marked applied, `tagKarigarFine` (`stockRefreshCorrections.ts:67-68`, `:188-201`) | medium | contained |
| B153 | Stock check tag corrections: `UPDATE BAR_DETL SET TAG_NO='N' WHERE TAG_NO='Y'` unconditional and the VbImport TAG_SRNO rules (NextDm `btnStock_Click`) | blank TAG_NO → 'N' gated on MsRendomTag (unified) (`stockRefreshCorrections.ts:58`, `:236-241`) | low | contained |
| B154 | Approval Adj resets and re-marks with no year filter on the sources, BAR_DETL.APR_ISU joined on CO / TAG / VCH_SRNO (`MS_UPDATE.cs:8242-8270`) | session-year filters and `i.CO_YEAR = b.CO_YEAR` (`dataRefreshOps.ts:117-123`, `:137-200`): carried tags never checked | medium | likely; contained |
| G123 | Order Cancel tag grid is editable: TagNo help (`TAG_SALE='N' AND TAG_STK_LESS='Y'`), "Duplicate Tag No", Ctrl+D row remove, save writes only remaining rows (`TR_SL_ORD_ADJ.cs:1838-1853`, `:1955`, `:1995`, `:3610-3652`) | read-only table (`OrderCancelOrderHelp.tsx:148-180`) | medium | large |
| U162 | lows: Data Refresh Esc closes and has Exit (`MS_UPDATE.cs:2279-2305`); layout Approval Adj alone on top, Account + Stock, separator, three stacked (`C6-refresh-open-desk.png`); Backup checks the Print right before the path (`UT_BKP.cs:1203-1212`) | `utilities/data-refresh/page.tsx`, `backup/page.tsx` | low | contained; spec correction: `C6-data-refresh.md` tab order is Account 1153, Stock 1154, Field Update 1155, Approval Adj 1161, Image Data 1162, Old Field 1169 (`MS_UPDATE.cs:1377-1612`) |

Data Import hidden until Ctrl+O is **Win2 U276** (NextDm `MDI_FORM.cs:11707-11710`, Ctrl+O `:12432-12437`).

## Coordinator decisions (21 Dec, desktop-parity rule; recorded in the rows, not implemented here)

- U154: follow the Lite NextDm source and the Lite screenshot (6 Order Report buttons).
- B151: copy the desktop Tag Summ quirk.
- U160: copy the desktop (Year Create on an existing year rewrites its dates, with the desktop's own texts).
- U278: Lite has no data-type controls in User Create: hide them for edition L.

Renumbered: the two fixed bug rows are B155 (Tag Stock carried tags) and B156 (Item Opening key); B147 / B148 belong
to PR #495.

## Win(2) part 3 rows (PR #502) and this PR

| Row | Status here | Note |
|---|---|---|
| U269 | open | Order Adjust columns; same root as U155 (Band column) |
| U270 | open | `-` for zero on Purc Reg, Order Advance, Sales Item Wise, Approval InOut prints |
| U271 | open | captions: DevExpress splits the alias at a lower-to-upper change (`VchTyp` → `Vch Typ`); about 12 browser modules read these headers, so the change needs one sweep |
| U272 | open | name beside a typed code on Sales / Approval / Order |
| U273 | open | Company opens in add mode (`MS_COMPANY.cs:5700-5704`); most company cases open on 01 in view, so it needs the U04 New/Edit adaptation revisited |
| U274 | **fixed** | see above |
| U275 | open | Balance TrFr buttons live with the desktop message when no later year (`BtmSchm.cs:2729`) |
| U276 | open | sidebar Data Import hidden until Ctrl+O (verified in NextDm, lines above) |
| U277 | **fixed** | see above |
| U278 | open | User Create data types: record the adaptation or hide for Lite (owner / architect) |

## Matches (coverage)

Ledger: summary / detail / voucher-summary queries, opening row, totals, searches, Esc / F1, question texts, In Out
relabel. Stock Report: defaults and future-date message, 8 dimensions, lot grouping, drill-down, zoom texts, picker,
print templates, rights texts (U235 present). Tag Stock: per-mode queries and ORDER BY, filters, Day columns, Apr
questions, grid columns and footers, Counter and Summ prints (G204, G206, U128 present). RP_ALL: Sales 13 buttons,
filters, prompts, titles; Purchase 7 buttons, filters, titles; Approval handlers; Order filters and titles. Cash Bank:
defaults, queries, grid, AcLedger print, messages (G113 present). Gst: 12 sections, Gstr 1 selections, filters, print
formulas (B224-B226, U244 present). HuId: queries, grid, print, search order (U236 present). Company: Lite refusal and
every message, combos, Ctrl+O / Ctrl+R, print columns (U246 present). Year Create defaults and keys (U245). Balance
TrFr messages and queries (Q2 / Q3 recorded). Books and User Create messages. Data Refresh completion texts, Approval
Adj consumers, Field Update / Old Field statement sets. Backup texts and file name. Import texts and openings.
