# Gst Report

Desktop form `RP_GST.cs` (`MDI_FORM.cs:8858-8878`), menu Report; web screen `/reports/gst-report`, routes `/reports/gst-report`.
In Lite the form hides its grid, the Csv button and the Location box, and its three buttons Gstr 1, Gstr 2 and Gstr 3 print the forms
`Gstr_1.RPT`, `Gstr_2.RPT` and `GSTR_3.RPT` (`RP_GST.cs:1649-1656`, `:2594`, `:3420`). The web offers these prints as Print Gstr 1, 2 and 3 and
keeps the grids of the larger editions under the plain names. All rows of the prints concern tax.

## Selection

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RGS-001 | From is the opening date of the year, To is today | RP_GST.cs:1659-1660 | `apps/web/app/(app)/reports/gst-report/useGstReport.ts:76-82` | SAME | apps/web/test/features/modules/gstReport.mjs (entry.navigation-defaults) | - |
| RGS-002 | Dates: Enter checks the date and goes on; after To comes Section Type, then Book, Party Code, Gstr 1 | RP_GST.cs:2972-3002; RP_GST.cs:1932-1940; RP_GST.cs:1782-1888 | `apps/web/app/(app)/reports/gst-report/page.tsx:85-166` | SAME | apps/web/test/features/modules/gstReport.mjs (keyboard.enter-order-section-first, invalid.setdate-messages-and-focus) | - |
| RGS-003 | Dates outside the year, or From after To | RP_GST.cs:1721 | `apps/api/src/modules/reports/gstPrintRequest.ts:63-70`; `apps/web/app/(app)/reports/gst-report/useGstReport.ts:62-63` | WEB-CHANGE | - | desktop-adaptations.md "Gst Report statutory prints", Request keys: refused with a message; the desktop prints an empty or shortened form. |
| RGS-004 | Section Type list: blank and eleven sections | RP_GST.cs:1605-1619 | `apps/web/app/(app)/reports/gst-report/page.tsx:20-33` | SAME | apps/web/test/features/modules/gstReport.mjs (entry.section-list) | - |
| RGS-005 | Book: Enter on an unknown code opens the book help | RP_GST.cs:1782-1822 | `apps/web/app/(app)/reports/gst-report/page.tsx:130-140` | SAME | apps/web/test/features/modules/gstReport.mjs (lookup.book-enter-help-cancel-stale-scope) | - |
| RGS-006 | Party Code: Enter on an unknown code opens the account help | RP_GST.cs:1830-1886 | `apps/web/app/(app)/reports/gst-report/page.tsx:141-166` | SAME | apps/web/test/features/modules/gstReport.mjs (lookup.party-enter-help-cancel-stale-scope) | - |
| RGS-007 | The names of the chosen book and party beside their codes | RP_GST.cs:1809; RP_GST.cs:1814; RP_GST.cs:1873; RP_GST.cs:1878 | `apps/web/app/(app)/reports/gst-report/page.tsx:130-166` | NOT-PROVEN | - | The picker is expected to show the name; no test or Windows note says so. |
| RGS-008 | Cancel clears the boxes and puts the dates and the blank section back | RP_GST.cs:1765-1768; RP_GST.cs:1626-1662 | - | MISSING | - | No Cancel button on the web: the operator empties the boxes by hand. |
| RGS-009 | Esc and Exit close the form | RP_GST.cs:1664-1667; RP_GST.cs:1693-1700 | `apps/web/app/(app)/reports/gst-report/page.tsx:67-77`; `apps/web/app/(app)/reports/gst-report/page.tsx:227-229` | SAME | apps/web/test/features/modules/gstReport.mjs (keyboard.complete-workflow-1366x768) | - |
| RGS-010 | Rows: company and year, dates included, only books of type T | RP_GST.cs:1721-1723 | `apps/api/src/modules/reports/gstPrintData.ts:166-187` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (prints every outward bill of the session year in Gstr 1 and nothing of another scope) | Tax. |
| RGS-011 | Book and Party narrow each print | RP_GST.cs:1728-1735; RP_GST.cs:1967-1974; RP_GST.cs:2124-2131 | `apps/api/src/modules/reports/gstPrintData.ts:150-157` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (narrows to the Book and Party boxes of the screen) | Tax. |
| RGS-012 | No location is asked: the prints read the whole company | RP_GST.cs:1643-1648; RP_GST.cs:1724 | `apps/api/src/modules/reports/gstPrintData.ts:132-187` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (prints the bills of every location of the company, as the Lite desktop does) | - |
| RGS-013 | The buttons Gstr 1, Gstr 2, Gstr 3 print | RP_GST.cs:2585-2598; RP_GST.cs:3087-3092; RP_GST.cs:3418-3424 | `apps/web/app/(app)/reports/gst-report/page.tsx:169-204` | DIFFERENT | - | On the web they fill a grid, and Gstr 1 and 2 ask "Please Select Section Type And Try..." when the section is blank. The prints are the buttons Print Gstr 1, 2, 3. desktop-adaptations.md records it as an addition the owner has not approved. |
| RGS-014 | Grids, Csv Fil, Gsrt1 Csv | RP_GST.cs:1649-1655 | `apps/web/app/(app)/reports/gst-report/page.tsx:206-226` | WEB-CHANGE | - | desktop-adaptations.md "Gst Report statutory prints": hidden in Lite, kept on the web on purpose. |
| RGS-015 | No right is tested on the prints | RP_GST.cs:1446; RP_GST.cs:1703-1763 | `apps/api/src/routes/gstReport.ts:143-160` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (leaves the View right as the only gate and refuses what is not valid) | - |
| RGS-016 | Print: preview window | RP_GST.cs:1750; RP_GST.cs:2092; RP_GST.cs:2139 | `apps/web/app/(app)/reports/gst-report/useGstReport.ts:160-179` | WEB-CHANGE | - | The web saves a PDF, as everywhere (desktop-adaptations.md, Gst Report statutory prints). |

## Gstr 1

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RGS-017 | Rows: tax rows of type S; a blank section, ATADJ, EXEMP, HSN and DOCS print all, headed "Gstr 1 Total Entry" | RP_GST.cs:1961; RP_GST.cs:2068-2077 | `apps/api/src/modules/reports/gstPrintData.ts:98-100`; `apps/api/src/modules/reports/gstPrintData.ts:145-158` | SAME | apps/api/test/gstStatutoryPrint.test.ts (names each section as the desktop does and treats the rest as the total entry) | Tax. |
| RGS-018 | B2B: party with GST number; books SALES, LABOUR WORK, SERVICE INC, E INVOICE | RP_GST.cs:1975-1989 | `apps/api/src/modules/reports/gstPrintData.ts:60-64` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (narrows Gstr 1 to the section on the screen and names it as the desktop does) | Tax. |
| RGS-019 | B2CL: no GST number and bill total from 250000 | RP_GST.cs:1990-2002 | `apps/api/src/modules/reports/gstPrintData.ts:65-71` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (narrows Gstr 1 to the section on the screen and names it as the desktop does) | Tax. |
| RGS-020 | B2CS: no GST number and bill total below 250000 | RP_GST.cs:2003-2015 | `apps/api/src/modules/reports/gstPrintData.ts:72-77` | SAME | apps/api/test/gstStatutoryPrint.test.ts (adds the record selection of the section, its books bound as parameters) | Tax. |
| RGS-021 | CDNR: return books, party with GST number | RP_GST.cs:2016-2028 | `apps/api/src/modules/reports/gstPrintData.ts:78-82` | SAME | apps/api/test/gstStatutoryPrint.test.ts (adds the record selection of the section, its books bound as parameters) | Tax. Purchase returns never print here: they are not type S. |
| RGS-022 | Heading of CDNR | RP_GST.cs:2016-2026 | `apps/api/src/modules/reports/gstPrintData.ts:80` | WEB-CHANGE | - | desktop-adaptations.md "Headings": the desktop's second branch says "Summary For B2CS(7)", a slip. |
| RGS-023 | CDNUR: the same without GST number, heading "Summary For CDNR(9B)" | RP_GST.cs:2029-2041 | `apps/api/src/modules/reports/gstPrintData.ts:83-87` | SAME | apps/api/test/gstStatutoryPrint.test.ts (names each section as the desktop does and treats the rest as the total entry) | Tax. |
| RGS-024 | EXP: book EXPORT; AT: book ORD ADJUST | RP_GST.cs:2042-2067 | `apps/api/src/modules/reports/gstPrintData.ts:88-97` | SAME | apps/api/test/gstStatutoryPrint.test.ts (names each section as the desktop does and treats the rest as the total entry) | Tax. |
| RGS-025 | A party without a master record is left out of the GST number sections | RP_GST.cs:1988; RP_GST.cs:2001; RP_GST.cs:2014 | `apps/api/src/modules/reports/gstPrintData.ts:37-41` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (leaves a bill whose party has no master row out of the GSTIN sections, as the desktop does) | Tax. |
| RGS-026 | Heading "YEAR : y / MONTH : m": year of From, month of To | RP_GST.cs:2081 | `apps/api/src/modules/reports/gstPrintHtml.ts:22-36`; `apps/api/src/modules/reports/gstPrintHtml.ts:74-99` | SAME | apps/api/test/gstStatutoryPrint.test.ts (titles the print as RP_GST does) | - |
| RGS-027 | One line per bill and tax rate, by date, then book and number | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintFigures.ts:113-143` | SAME | apps/api/test/gstStatutoryPrint.test.ts (negates a sales return (TAX_SIGN -) and lists it by date before the later sale) | Tax. Groups read from `Gstr_1.xml`. |
| RGS-028 | Value Of Goods: net amount less bill discount; returns negative | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintFigures.ts:122-126` | SAME | apps/api/test/gstStatutoryPrint.test.ts (prints Gstr 1 with its form text, section heading, columns, lines and grand total) | Tax. |
| RGS-029 | IGST, CGST, SGST rate and amount; Total: bill total | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintFigures.ts:145-180` | SAME | apps/api/test/gstStatutoryPrint.test.ts (prints a CGST + SGST bill as one line with the first record's rates and the group sums) | Tax. |
| RGS-030 | Invoice number with the book prefix, date, party name typed in the bill or of the master, short state name | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintFigures.ts:162-179`; `apps/api/src/modules/reports/gstPrintData.ts:165-182` | SAME | apps/api/test/gstStateCodeJoin.db.test.ts (prints the short name in Gstr 1 and the code in Gstr 2) | - |
| RGS-031 | Grand Total: taxes of all rows, value and total once per line | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintFigures.ts:145-161`; `apps/api/src/modules/reports/gstPrintHtml.ts:128-139` | SAME | apps/api/test/gstStatutoryPrint.test.ts (prints a bill with two tax slabs as two lines, and the totals add each group's first record) | Tax. A bill with two rates counts its bill total twice, as on the desktop. |
| RGS-032 | Zero rate and amount print "-" | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintHtml.ts:101-105` | SAME | WIN2-BATCH-10.md row U244; apps/api/test/gstStatutoryPrint.test.ts (Gstr 1 shows C1 PUNE with - in the CGST and SGST cells) | - |
| RGS-033 | GST number of the shop and of the party on the form | RP_GST.cs:2087-2092 | `apps/api/src/modules/reports/gstPrintHtml.ts:84`; `apps/api/src/modules/reports/gstPrintHtml.ts:133` | WEB-CHANGE | - | desktop-adaptations.md "GST numbers": the desktop layout has the captions without the values. |

## Gstr 2

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RGS-034 | Rows: tax rows of type P, all sections | RP_GST.cs:1721-1735 | `apps/api/src/modules/reports/gstPrintData.ts:146-149` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (prints the purchases in Gstr 2 under the supplier's bill number, goods the taxable value) | Tax. |
| RGS-035 | Invoice number: supplier's bill number, else book and number; book 220 always book and number | RP_GST.cs:1744-1750 | `apps/api/src/modules/reports/gstPrintFigures.ts:163-166` | SAME | apps/api/test/gstStatutoryPrint.test.ts (falls back to the book prefix and number when there is no bill number or the book is 220) | - |
| RGS-036 | Value Of Goods is the taxable value | RP_GST.cs:1744-1750 | `apps/api/src/modules/reports/gstPrintFigures.ts:122-125` | SAME | WIN2-BATCH-10.md row B224; apps/api/test/gstStatutoryPrint.test.ts (Gstr 2 prints the taxable value in Value Of Goods and the bill total in Total) | Tax. The later layout file prints the bill total; the web follows the installed report. |
| RGS-037 | Taxes, total, returns negative, GST number, state code | RP_GST.cs:1744-1750 | `apps/api/src/modules/reports/gstPrintFigures.ts:113-190` | SAME | apps/api/test/gstStatutoryPrint.test.ts (negates a purchase return (TAX_SIGN +), the other way round from Gstr 1) | Tax. |

## Gstr 3

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RGS-038 | Rows: tax rows of both types; the Section Type box is not read | RP_GST.cs:2107-2140 | `apps/api/src/modules/reports/gstPrintData.ts:145-158` | SAME | apps/api/test/gstStatutoryPrint.db.test.ts (prints Gstr 3 outward first with positive figures and Balance Tax as inward minus outward) | Tax. |
| RGS-039 | Outward supplies, then inward; a line for each party class with taxable value and taxes; totals of each set | RP_GST.cs:2136-2139 | `apps/api/src/modules/reports/gstPrintFigures.ts:222-276` | SAME | WIN2-BATCH-10.md row B225; apps/api/test/gstStatutoryPrint.test.ts (prints the outward set first, then the inward set, every figure positive, numbered through) | Tax. |
| RGS-040 | A sales return counts with the inward, a purchase return with the outward supplies | RP_GST.cs:2136-2139 | `apps/api/src/modules/reports/gstPrintFigures.ts:255-276` | ASK-WIN | - | Tax. Source: the layout groups by `TAX_SIGN`; the installed report is older than the layout file and no return was in the Windows data. To settle: on the desktop save one sale and one sales return with tax in a month, run Gst Report, Gstr 3 for that month and read in which set the return stands and with what sign. |
| RGS-041 | Payable Tax and Balance Tax | RP_GST.cs:2136-2139 | `apps/api/src/modules/reports/gstPrintFigures.ts:277-287`; `apps/api/src/modules/reports/gstPrintHtml.ts:167-184` | SAME | WIN2-BATCH-10.md row B225; apps/api/test/gstStatutoryPrint.test.ts (Gstr 3 leaves Payable Tax blank and prints Balance Tax 1,372,075.00 / 7,320.00 / 16,913.63) | Tax. |

Not reachable in Lite: 5 groups: the grids of the eleven sections with their totals (`:2154-2970`, `:3093-3410`, `:3425-3757`), the Csv
files, the Location box, the UAE forms, and the second viewer branches of the prints.
