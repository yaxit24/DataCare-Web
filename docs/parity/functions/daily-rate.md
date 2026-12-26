# Daily Rate

Desktop form `MS_RATE.cs` (`MDI_FORM.cs:8471-8478`), menu Other, also Ctrl+F1 (`MDI_FORM.cs:14222-14247`); web screen
`/txn/daily-rate`, routes `/daily-rate`. The rates saved here are the ones every sale, purchase and order line takes for the day.

## Open

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRT-001 | Opens on today, cursor in Vch Date | MS_RATE.cs:1716-1726; MS_RATE.cs:1741-1749 | `apps/web/app/(app)/txn/daily-rate/page.tsx:86`; `apps/web/app/(app)/txn/daily-rate/page.tsx:116-121` | SAME | apps/web/test/features/modules/dailyRate.mjs (entry.initial-focus-vch-date) | - |
| DRT-002 | Ctrl+F1 from any screen; "You Have No Rights....." without the View right | MDI_FORM.cs:14222-14236 | `apps/web/app/(app)/txn/daily-rate/page.tsx:152-163`; `apps/api/src/routes/dailyRate.ts:120-122` | SAME | apps/web/test/features/modules/dailyRate.mjs (entry.shortcut-rights, scope.no-rights-user) | - |
| DRT-003 | Opens by itself after login when today has no rate, and closes after Save | MS_OPNCOMP.cs:1371-1382; MDI_FORM.cs:11350-11360; MS_RATE.cs:2008-2012 | `apps/web/components/DailyRateFirst.tsx:9-37` | SAME | apps/web/test/features/modules/dailyRate.mjs (entry.opens-first-without-todays-rate) | Once per opened company. A user who may not open Daily Rate stays on the main window; the desktop opens the form for him too. |
| DRT-004 | Grid: groups with a touch, by type then name | MS_RATE.cs:1781-1828 | `apps/api/src/modules/masters/dailyRate.ts:100-260` | SAME | apps/api/test/dailyRate.routes.db.test.ts (opens a new day with the GROUP_MAST groups that have a touch); apps/web/test/features/modules/dailyRate.mjs (entry.rate-master-grid) | - |
| DRT-005 | Columns Sr, GrCode, GrName, Touch, Tax%, Rate10gm, TaxRate, PrTouch, PrRate | MS_RATE.cs:1364-1406 | `apps/web/app/(app)/txn/daily-rate/page.tsx:428-441` | SAME | apps/web/test/features/modules/dailyRate.mjs (entry.rate-master-grid, display.every-figure-reads-two-decimals) | - |
| DRT-006 | A saved day shows its rates, employee and the saved grid | MS_RATE.cs:1752-1780; MS_RATE.cs:1802-1824 | `apps/web/app/(app)/txn/daily-rate/page.tsx:123-164` | SAME | apps/web/test/features/modules/dailyRate.mjs (edit.unchanged-save, reopen.imported-projection) | - |
| DRT-007 | Touch and Tax% of a saved day come from the group master, not from the day | MS_RATE.cs:1791-1801 | `apps/api/src/modules/masters/dailyRate.ts:100-260` | SAME | apps/api/test/dailyRate.routes.db.test.ts (opens a new day; saves one row per priced group) | Money. |
| DRT-008 | F1 list of saved days: date, user, gold rate, silver rate, newest first | MS_RATE.cs:2370-2395 | `apps/web/app/(app)/txn/daily-rate/page.tsx:291-297`; `apps/web/app/(app)/txn/daily-rate/page.tsx:390-426` | SAME | apps/web/test/features/modules/dailyRate.mjs (reopen.f1-list); apps/api/test/dailyRate.routes.db.test.ts (lists the saved days) | The web lists them in the page with an Open button; no type-to-find. |

## Rates

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRT-009 | Gold Rate 10gm and Silver Rate 1Kg, Enter goes on | MS_RATE.cs:2303-2327 | `apps/web/app/(app)/txn/daily-rate/page.tsx:217-233` | SAME | apps/web/test/features/modules/dailyRate.mjs (keyboard.enter-flow-date-gold-silver-grid) | - |
| DRT-010 | Length of the rate boxes | MS_RATE.cs:1148; MS_RATE.cs:1165 | `apps/web/app/(app)/txn/daily-rate/page.tsx:306` | SAME | apps/web/test/features/modules/dailyRate.mjs (field.rate-length) | Six characters. |
| DRT-011 | Enter on the silver rate prices gold: touch x rate / 100, silver: touch x rate / 10000, whole rupees | MS_RATE.cs:2338-2357 | `packages/core/src/dailyRate.ts:41-90` | SAME | packages/core/test/dailyRate.test.ts; apps/web/test/features/modules/dailyRate.mjs (formula.enter-on-silver-recomputes) | Money. |
| DRT-012 | With Tax%: TaxRate is the price with tax, Rate10gm = TaxRate / (100 + tax) x 100, whole rupees | MS_RATE.cs:2342-2356 | `packages/core/src/dailyRate.ts:41-90` | SAME | packages/core/test/dailyRate.test.ts | Money and tax. |
| DRT-013 | PrRate from the purchase touch | MS_RATE.cs:2346; MS_RATE.cs:2357 | `packages/core/src/dailyRate.ts:41-90` | SAME | packages/core/test/dailyRate.test.ts | Money. |
| DRT-014 | Only a metal whose rate differs from the saved one is priced again | MS_RATE.cs:2338; MS_RATE.cs:2349 | `packages/core/src/dailyRate.ts:47-90` | SAME | packages/core/test/dailyRate.test.ts | - |
| DRT-015 | A second Enter on the silver rate after a price was changed by hand | MS_RATE.cs:2338; MS_RATE.cs:2349; MS_RATE.cs:1762 | `apps/web/app/(app)/txn/daily-rate/page.tsx:199-208` | WEB-CHANGE | - | Money: the desktop prices all rows again and the hand-typed price is lost without a word; the web keeps it (desktop-adaptations.md, WP-FX11). |
| DRT-016 | A rate typed back to the saved value after another one | MS_RATE.cs:2338; MS_RATE.cs:2349 | `apps/web/app/(app)/txn/daily-rate/page.tsx:199-208` | WEB-CHANGE | - | Money: the desktop leaves the prices of the wrong rate in the grid, the web prices again (desktop-adaptations.md, WP-FX11). |
| DRT-017 | Purchase and USD rate boxes | MS_RATE.cs:1705-1715; MS_RATE.cs:2397-2506 | `apps/web/app/(app)/txn/daily-rate/page.tsx:364-368` | SAME | packages/core/test/dailyRate.test.ts | Hidden for an Indian company on both. |
| DRT-018 | Every price can be typed over; PrTouch cannot | MS_RATE.cs:1508-1530 | `apps/web/app/(app)/txn/daily-rate/page.tsx:444-510` | SAME | apps/web/test/features/modules/dailyRate.mjs (field.net-rate-route) | Money. |
| DRT-019 | Arrow keys, Enter goes down the Rate10gm column, Save after the last | MS_RATE.cs:2197-2276 | `apps/web/app/(app)/txn/daily-rate/page.tsx:452-492` | SAME | apps/web/test/features/modules/dailyRate.mjs (keyboard.grid-and-escape) | - |
| DRT-020 | Esc in the grid goes to Save, Esc outside closes | MS_RATE.cs:2145-2164 | `apps/web/app/(app)/txn/daily-rate/page.tsx:79-85`; `apps/web/app/(app)/txn/daily-rate/page.tsx:465-470` | SAME | apps/web/test/features/modules/dailyRate.mjs (keyboard.grid-and-escape) | - |
| DRT-021 | Employee box | MS_RATE.cs:1199-1218; MS_RATE.cs:1771-1778 | `apps/web/app/(app)/txn/daily-rate/page.tsx:365-385` | DIFFERENT | - | Desktop shows a blank name for an unknown code and saves it (`MS_RATE.cs:1771-1778`); the web refuses the save. No loss could be named. ([audit](../web-change-audit.md), class D.) Recorded until then as: The web looks the employee up and refuses an unknown code (desktop-adaptations.md, WP-FX11). |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRT-022 | "You Have No Rights....." without the Edit right on a saved day | MS_RATE.cs:1886-1890 | `apps/api/src/routes/dailyRate.ts:126-141` | SAME | apps/api/test/dailyRate.routes.db.test.ts (needs edit rights only for an existing day) | - |
| DRT-023 | A new day without the Add right | MS_RATE.cs:1886 | `apps/api/src/routes/dailyRate.ts:124-125` | SAME | apps/api/test/dailyRate.routes.db.test.ts:349 | The row was wrong: the web has no Add right; a user who may open Daily Rate saves a new day. |
| DRT-024 | One row per group with a touch and a price, with the day's rates | MS_RATE.cs:1899-1929 | `apps/api/src/modules/masters/dailyRate.ts:285-400` | SAME | apps/api/test/dailyRate.routes.db.test.ts (saves one row per priced group with the desktop columns); apps/web/test/features/modules/dailyRate.mjs (create.desktop-rows) | Money. |
| DRT-025 | Groups without a price are left out; a day with none left is emptied | MS_RATE.cs:1904; MS_RATE.cs:1894 | `apps/api/src/modules/masters/dailyRate.ts:285-400` | SAME | apps/web/test/features/modules/dailyRate.mjs (edit.unpriced-group-skipped, refusal.zero-touch-or-rate) | - |
| DRT-026 | Price put on the item group when saved at location 00 | MS_RATE.cs:1930-1933 | `apps/api/src/modules/masters/dailyRate.ts:285-400` | SAME | apps/api/test/dailyRate.routes.db.test.ts (sets GROUP_MAST.GR_RATE when the rate is saved at location 00) | Money: the group card is used where no day rate is found. |
| DRT-027 | Creator kept on a saved day | MS_RATE.cs:1772; MS_RATE.cs:1926 | `apps/api/src/modules/masters/dailyRate.ts:285-400` | SAME | apps/api/test/dailyRate.routes.db.test.ts (keeps the creator on a re-save) | - |
| DRT-028 | Negative rate | MS_RATE.cs:1904-1923 | `apps/api/src/modules/masters/dailyRate.ts:70-78` | DIFFERENT | - | Desktop saves any rate that is not 0 (`MS_RATE.cs:1903`); the web refuses a negative one. A slip of the finger, seen at the next bill; no silent loss could be named. ([audit](../web-change-audit.md), class D.) Recorded until then as: Money: the desktop saves a negative rate, the web refuses it (desktop-adaptations.md, WP-FX11). |
| DRT-029 | Todays rates on the main window (up to 7 groups with Rate Display) | MS_RATE.cs:1950-1996 | `apps/web/app/(app)/txn/daily-rate/page.tsx:318`; `apps/api/src/routes/dailyRate.ts:115-118` | SAME | apps/web/test/features/modules/dailyRate.mjs (labels.refresh-today, labels.shrink-clears-surplus) | - |
| DRT-030 | Later lines take the new rate | MS_RATE.cs:2001-2006 | `apps/api/src/routes/dailyRate.ts:101-113` | SAME | apps/web/test/features/modules/dailyRate.mjs (downstream.rate-lookup-own-location) | Money. |
| DRT-031 | "Data Are Saved." and an empty form on today | MS_RATE.cs:2007-2017 | `apps/web/app/(app)/txn/daily-rate/page.tsx:180-194`; `apps/web/app/(app)/txn/daily-rate/page.tsx:263-266` | SAME | apps/web/test/features/modules/dailyRate.mjs (save.clears-the-form) | - |
| DRT-032 | "Error Found: ... Click Ok to Exit." | MS_RATE.cs:2024 | `apps/web/app/(app)/txn/daily-rate/page.tsx:64-71` | SAME | apps/web/test/features/modules/dailyRate.mjs (save.error-found) | - |

## Bar

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DRT-033 | Print: Daily Rate Report of the day; "You Have No Print Rights....." | MS_RATE.cs:1834-1865 | `apps/web/app/(app)/txn/daily-rate/page.tsx:538-542`; `apps/api/src/modules/masters/dailyRate.ts:470-548` | SAME | apps/web/test/features/modules/dailyRate.mjs (print.rate-report, print.no-print-rights) | - |
| DRT-034 | Print of a day without rates | MS_RATE.cs:1837-1865 | `apps/api/src/modules/masters/dailyRate.ts:445-486`; `apps/web/app/(app)/txn/daily-rate/page.tsx:538-542` | SAME | apps/api/test/dailyRate.routes.db.test.ts | The report with its heading and no row. |
| DRT-035 | Cancel | MS_RATE.cs:2116-2119; MS_RATE.cs:1728-1750 | `apps/web/app/(app)/txn/daily-rate/page.tsx:543-547` | SAME | apps/web/test/features/modules/dailyRate.mjs (cancel.no-reversal) | Empty until the date is left. |
| DRT-036 | Delete: "Are You Sure To Delete This Day Rate?" | MS_RATE.cs:2095-2109 | `apps/web/app/(app)/txn/daily-rate/page.tsx:274-289`; `apps/api/src/routes/dailyRate.ts:159-168` | SAME | apps/web/test/features/modules/dailyRate.mjs (delete.day); apps/api/test/dailyRate.routes.db.test.ts (deletes only this location's day) | Money. The web's button is grey for a day that is not saved. |
| DRT-037 | After Delete | MS_RATE.cs:2107 | `apps/web/app/(app)/txn/daily-rate/page.tsx:274-291` | SAME | apps/web/test/features/modules/dailyRate.mjs (delete.day) | Empty form on today, no message. |
| DRT-038 | Exit | MS_RATE.cs:2111-2114 | `apps/web/app/(app)/txn/daily-rate/page.tsx:549` | SAME | `apps/web/test/features/modules/smallScreenRows.mjs` (rows.exit-closes) | - |

Not reachable in Lite: 2 branches, the copy to all locations (one licence, `:1937-1949`) and the scheme app transfer
(`:1997-2000`, `:2048-2093`).
