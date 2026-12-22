# HuId Report

Desktop form `RP_HUID.cs` (`MDI_FORM.cs:8939`), menu Report; web screen `/reports/huid`, routes `/reports/huid`. The tags with their hallmark
numbers: in stock on a day, entered in a period, or gone in a period.

## Selection

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RHU-001 | From and To start on today | RP_HUID.cs:1620-1621 | `apps/web/app/(app)/reports/huid/page.tsx:113-118`; `apps/web/app/(app)/reports/huid/useHuidReport.ts:28-36` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (entry.cancel-keeps-combos-and-full-lists) | - |
| RHU-002 | Item Type starts on Gold, or Silver when the company's metal is not Gold; seven types, no blank | RP_HUID.cs:1555-1569 | `apps/api/src/routes/huidReport.ts:277-296`; `apps/web/app/(app)/reports/huid/page.tsx:233-248` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (entry.default-item-type-silver-when-not-gold) | - |
| RHU-003 | Product and Group lists, by name and by code | RP_HUID.cs:1574-1619 | `apps/web/app/(app)/reports/huid/page.tsx:92-111`; `apps/web/app/(app)/reports/huid/page.tsx:249-282` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.product-ring; huid-report.filter.group-link) | - |
| RHU-004 | HuId Type: All, With HuId, Whout HuId; only the first number counts | RP_HUID.cs:1570-1573; RP_HUID.cs:1762-1769; RP_HUID.cs:1840-1847 | `apps/api/src/modules/reports/huidTagReport.ts:304-308`; `apps/web/app/(app)/reports/huid/page.tsx:306-321` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.hallmark-with-first-slot; huid-report.filter.hallmark-slot-two-to-four-counts-as-without) | - |
| RHU-005 | Tag No: the exact tag; unknown opens the help | RP_HUID.cs:2224-2250; RP_HUID.cs:1782-1785 | `apps/web/app/(app)/reports/huid/page.tsx:283-289`; `apps/api/src/modules/reports/huidTagReport.ts:309` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.tag-no-exact) | - |
| RHU-006 | Tag help: every tag of the location with item name and code, and a search box | RP_HUID.cs:2235-2244 | `apps/web/app/(app)/reports/huid/page.tsx:33`; `apps/web/components/CodeHelp.tsx:16` | SAME | apps/web/test/features/modules/huidReportOutput.mjs (huid-report.lookup.tag-no-missing-opens-help) | - |
| RHU-007 | Ac Code: the party of the tag; Enter and help | RP_HUID.cs:2684-2731; RP_HUID.cs:1786-1789; RP_HUID.cs:1825; RP_HUID.cs:1868 | `apps/web/app/(app)/reports/huid/page.tsx:322-329`; `apps/api/src/modules/reports/huidTagReport.ts:381`; `apps/api/src/modules/reports/huidTagReport.ts:414`; `apps/api/src/modules/reports/huidTagReport.ts:448` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (keys.tab-order-huid-type-ac-code-last) | - |
| RHU-008 | Ac Code help: name, code, group, area, address, city, mobile of all parties | RP_HUID.cs:2697-2707 | `apps/web/app/(app)/reports/huid/page.tsx:34`; `apps/web/components/CodeHelp.tsx:16` | SAME | apps/web/test/features/modules/huidReportOutput.mjs (huid-report.lookup.account-missing-opens-help) | - |
| RHU-009 | Dates: Enter checks the date; wrong dates are refused | RP_HUID.cs:2640-2671 | `apps/web/app/(app)/reports/huid/page.tsx:121-131` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (invalid.blank-or-bad-date) | - |
| RHU-010 | Cancel sets the dates to today and empties Tag No, Ac Code and the grid | RP_HUID.cs:1626-1653; RP_HUID.cs:1742-1746 | `apps/web/app/(app)/reports/huid/useHuidReport.ts:234-245` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (entry.cancel-keeps-combos-and-full-lists) | - |
| RHU-011 | Alt letters S, I, O, P, E, C, X; Esc closes | RP_HUID.cs:1709-1741 | `apps/web/app/(app)/reports/huid/page.tsx:132-178` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (keys.tab-order-huid-type-ac-code-last) | - |
| RHU-012 | View right | MDI_FORM.cs:8939 | `apps/api/src/routes/huidReport.ts:299-306` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.rights.view-refused-without-view-right) | - |

## The three lists

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RHU-013 | Stock Tag: tags whose movements up to today are above zero (sum of the tag serial numbers by sign) | RP_HUID.cs:1836; RP_HUID.cs:1872-1873 | `apps/api/src/modules/reports/huidTagReport.ts:441-480` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.total.stock-rule-sum; huid-report.total.stock-rule-sold-and-returned) | Stock. |
| RHU-014 | Stock Tag: tags brought from an earlier year | RP_HUID.cs:1836-1839 | `apps/api/src/modules/reports/huidTagReport.ts:446` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.scope.prior-year-tag-in-stock-is-carried) | Stock. In and Out keep the year (RP_HUID.cs:1761, :1799). |
| RHU-015 | Stock Tag asks the stock date up to To; From counts for nothing | RP_HUID.cs:1838 | `apps/api/src/modules/reports/huidTagReport.ts:445` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.stock-to-date-only) | Stock. |
| RHU-016 | In Tag: tags entered from From to To, both included | RP_HUID.cs:1761 | `apps/api/src/modules/reports/huidTagReport.ts:372-396` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.in-date-window) | Stock. |
| RHU-017 | Out Tag: minus movements from From to To, with the hallmark numbers of the tag | RP_HUID.cs:1797-1800 | `apps/api/src/modules/reports/huidTagReport.ts:404-433` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.out-date-window; huid-report.total.out-window-sums) | Stock. |
| RHU-018 | Tag "N" and blank company rows stay out; own location and year | RP_HUID.cs:1761; RP_HUID.cs:1799; RP_HUID.cs:1838 | `apps/api/src/modules/reports/huidTagReport.ts:296-311` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.tag-n-excluded; huid-report.scope.other-location-never-appears) | - |
| RHU-019 | Order by tag number | RP_HUID.cs:1790; RP_HUID.cs:1829; RP_HUID.cs:1873 | `apps/api/src/modules/reports/huidTagReport.ts:395`; `apps/api/src/modules/reports/huidTagReport.ts:432`; `apps/api/src/modules/reports/huidTagReport.ts:479` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.order.tag-no-ascending) | - |
| RHU-020 | The run turns empty hallmark fields (NULL) into blanks in the tag file | RP_HUID.cs:1754-1757 | `apps/api/src/modules/reports/huidTagReport.ts:304-308` | WEB-CHANGE | - | The web reads NULL as blank and writes nothing ({td}, huid-report.write.view-leaves-bar-detl-unchanged). |

## Grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RHU-021 | Columns VchTyp, VchNo, StkDate or VchDate, TagNo, ItCode, Counter, Qty, Pcs, Grwt, NetWt, HuId 1 to 4 with weights, KrName, ItRemark, TagId | RP_HUID.cs:1761; RP_HUID.cs:1797; RP_HUID.cs:1836; RP_HUID.cs:2038-2048 | `apps/api/src/modules/reports/huidTagReport.ts:485-534`; `apps/web/app/(app)/reports/huid/HuidGrid.tsx:46-101` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (output.headers-desktop-aliases) | Out Tag leaves KrName empty. |
| RHU-022 | Pcs and Qty whole, weights as stored; Total of Qty, Pcs, Grwt, NetWt, HuWt 1 to 4 | RP_HUID.cs:2068-2099 | `apps/api/src/modules/reports/huidTagReport.ts:541-554`; `apps/web/app/(app)/reports/huid/HuidGrid.tsx:31-36` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (output.pcs-qty-whole-numbers, total.weights-rounding-to-precision); apps/api/test/huidReport.db.test.ts (huid-report.total.in-window-sums) | Metal. |
| RHU-023 | Search box: HuId, then HuId2, 3, 4; the first column with a hit | RP_HUID.cs:1655-1693 | `apps/api/src/modules/reports/huidTagReport.ts:189-203`; `apps/web/app/(app)/reports/huid/useHuidReport.ts:171-181` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.search-first-column-set; huid-report.filter.search-second-column-match) | - |
| RHU-024 | Click on a column head sorts the list; a column can be dragged, filtered and grouped | RP_HUID.cs:2019-2120 | `apps/web/app/(app)/reports/huid/HuidGrid.tsx:58`; `packages/core/src/gridSort.ts:1` | WEB-CHANGE | apps/web/test/features/modules/huidReportFilters.mjs (huid-report.grid.click-on-a-heading-sorts) | desktop-adaptations.md "Sort by a column heading": the click sorts and Excel follows; columns are not dragged, filtered or grouped. |
| RHU-025 | Double click opens the voucher; not when companies share stock | RP_HUID.cs:2252-2639 | `apps/web/app/(app)/reports/huid/page.tsx:53-72`; `apps/api/src/modules/reports/voucherZoom.ts:18-50` | SAME | apps/web/test/features/modules/huidReportJourney.mjs (huid-report.drill.target-form-per-main-book); apps/web/test/features/modules/huidReportResiduals.mjs (drill.disabled-when-stock-merge-y) | - |
| RHU-026 | Double click on a Sales Order, Purchase Return, Wh Sales, Karigar, Tag Weight Change or Labour Work row | RP_HUID.cs:2318-2376; RP_HUID.cs:2404-2438 | `apps/api/src/modules/reports/voucherZoom.ts:60` | SAME | apps/api/test/tagStock.routes.db.test.ts (the zoom opens Wh Sales, Sales Order and Purchase Rtn) | Tag Weight Change and Labour Work are not in the Lite menu and have no web screen. |

## Print and Excel

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RHU-027 | Print: "Tag Wise Huid Report As on Date" To; by product and group, tag, pcs, gross, net, HuId and weights, three totals | RP_HUID.cs:2166-2222 | `apps/api/src/routes/huidReport.ts:95-182`; `apps/api/src/routes/huidReport.ts:358-370` | SAME | apps/web/test/features/modules/huidReport.mjs (huid-report.output.print-formula-totals) | Metal. Layout: desktop-adaptations.md "HuId Report print". |
| RHU-028 | Print leaves out tags with a voucher date after To | RP_HUID.cs:2219 | `apps/api/src/routes/huidReport.ts:95-99`; `apps/api/src/routes/huidReport.ts:118-119` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.stock-to-date-only) | - |
| RHU-029 | Print prints the lines of the grid, also after a search | RP_HUID.cs:2166-2188 | `apps/web/app/(app)/reports/huid/useHuidReport.ts:195-224`; `apps/api/src/modules/reports/huidTagReport.ts:571` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.filter.search-first-column-set) | - |
| RHU-030 | Print asks no right | RP_HUID.cs:2189-2222 | `apps/api/src/routes/huidReport.ts:243-275` | DIFFERENT | - | Desktop (`RP_HUID.cs:2187-2196`) asks no right for this print. Web asks the Print right, so a user without it who prints today is stopped. A rights rule the desktop does not have needs the owner. The ledger called this an owner decision; no record of one was found. ([audit](../web-change-audit.md), class D.) Recorded until then as: The web refuses the print too without the Print right: owner decision, pinned by apps/api/test/huidReport.db.test.ts (huid-report.rights.print-refused-without-print-right); desktop-adaptations.md "RP_ALL reports", HuId Report print. |
| RHU-031 | Excel: "You Have No Print Rights....." without the right | RP_HUID.cs:1356-1367 | `apps/api/src/routes/huidReport.ts:243-275`; `apps/web/app/(app)/reports/huid/useHuidReport.ts:201-205` | SAME | apps/api/test/huidReport.db.test.ts (huid-report.rights.print-refused-without-print-right) | - |
| RHU-032 | Excel holds the grid | RP_HUID.cs:1364-1366 | `apps/api/src/routes/huidReport.ts:328-343`; `apps/api/src/modules/reports/huidTagReport.ts:485-534` | SAME | apps/web/test/features/modules/huidReportResiduals.mjs (output.headers-desktop-aliases) | - |

Not reachable in Lite: 3 groups: the shared stock of companies in the lists, StkDate hidden for two registrations, and the data type conditions.
Delete is a button without an action on the desktop; the web leaves it out.
