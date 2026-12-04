# Win(2) desktop-vs-web comparison, batch 11, C5 masters finish run on Lite (Claude tester)

Lite desktop NextDm (Jul 2025) against web build 1b7f9b08, 2 Dec 2026. The run re-checked the C5 masters rows (B31, B200, B201, U206, U207) and found two new differences in Daily Rate. Data were created through the screens on both apps (Party, Address, Product, Group, Item, AutoItem, Employee, Tax, Daily Rate day 02/12/2026, Party Opening row).

## Index

- [C5-22](#c5-22) Daily Rate: RATE_MAST.OP_GL_RATE NULL on the web (B227)
- [C5-23](#c5-23) Daily Rate: Enter in Silver Rate does not enter the grid (extends B31)
- [Re-checks](#re-checks)
- [Lab note](#lab-note)
- [Not covered](#not-covered)

### C5-22 Daily Rate saves NULL in RATE_MAST.OP_GL_RATE where the desktop saves 0

- Scenario: Daily Rate on both apps, date 02/12/2026, gold 76543 Enter, silver 92345 Enter, Save (message `Data Are Saved.`), then read RATE_MAST for that day.
- Desktop: 7 rows (SR_NO 1-7), every row `OP_GL_RATE = 0` from the column default; the insert (`MS_RATE.cs:2086`) does not name the column.
- Web: the same 7 rows with `OP_GL_RATE` NULL. Writer `web/apps/api/src/modules/masters/dailyRate.ts:350-354` omits it; the B200 migration covers only CASH_AMT.
- Needed: default 0 on the column plus a backfill, or write 0 in the INSERT, so a saved day reads like the desktop's (desktop-side SUM or `<> 0` reads of RATE_MAST would otherwise see NULL).
- How to verify: save a day on the web; `SELECT "OP_GL_RATE" FROM "RATE_MAST"` for that day returns 0 on all rows.
- Evidence: [`C5F-dr-saved-msg-desk.png`](../evidence/C5/C5F-dr-saved-msg-desk.png), [`C5F-dr-after-save-web.png`](../evidence/C5/C5F-dr-after-save-web.png), [`C5F-dr-grid-desk.png`](../evidence/C5/C5F-dr-grid-desk.png), [`C5F-dr-silverenter-web.png`](../evidence/C5/C5F-dr-silverenter-web.png).

### C5-23 Daily Rate: Enter in the Silver Rate box does not move into the grid

- Scenario: open Daily Rate; Enter; type 76543, Enter; type 92345, Enter; Enter three more times.
- Desktop: date Enter goes to Gold, gold Enter to Silver, silver Enter to the first grid cell (Rate10gm, 70420.00), then cell to cell (`MS_RATE.cs:2298`, `:2303-2310`, `:2366`).
- Web: date Enter stops on the F1 button; gold Enter and silver Enter format the value (76543.00, 92345.00) and keep focus; the grid is reachable only with Tab or the mouse (`daily-rate/page.tsx:204-210`).
- Needed: Enter order date, Gold, Silver, first grid cell, then cell to cell; the F1 button is not a stop. Extends B31.
- How to verify: type date Enter 76543 Enter 92345 Enter; focus is in row 1 Rate10gm and the grid shows 70420.00 / 76543.00 / 70420.00 / 821.00 / 821.00 / 923.00 / 739.00.
- Evidence: [`C5F-dr-dateenter-desk.png`](../evidence/C5/C5F-dr-dateenter-desk.png), [`C5F-dr-silverenter2-desk.png`](../evidence/C5/C5F-dr-silverenter2-desk.png), [`C5F-dr-grid-desk.png`](../evidence/C5/C5F-dr-grid-desk.png), [`C5F-dr-open-web.png`](../evidence/C5/C5F-dr-open-web.png), [`C5F-dr-gold-enter-web.png`](../evidence/C5/C5F-dr-gold-enter-web.png), [`C5F-dr-silverenter-web.png`](../evidence/C5/C5F-dr-silverenter-web.png).

## Re-checks

| Row | Result | Evidence |
|---|---|---|
| B31 | still reproduces (see C5-23) | [`C5F-dr-dateenter-desk.png`](../evidence/C5/C5F-dr-dateenter-desk.png), [`C5F-dr-gold-enter-web.png`](../evidence/C5/C5F-dr-gold-enter-web.png) |
| B200 | fixed for Party, Address, Product, Group, Item, AutoItem, Employee and the Tax header; Daily Rate OP_GL_RATE left (C5-22) | [`C5F-group-saved-web.png`](../evidence/C5/C5F-group-saved-web.png), [`C5F-autoitem-saved-web.png`](../evidence/C5/C5F-autoitem-saved-web.png) |
| B201 | still reproduces (UNIT_NAME blank on web, GMS on desktop; web company data) | [`C5F-item-filled-web.png`](../evidence/C5/C5F-item-filled-web.png), [`C5F-item-filled-desk.png`](../evidence/C5/C5F-item-filled-desk.png) |
| U206 | fixed | [`C5F-dr-silverenter-web.png`](../evidence/C5/C5F-dr-silverenter-web.png), [`C5F-dr-grid-desk.png`](../evidence/C5/C5F-dr-grid-desk.png) |
| U207 | fixed | [`C5F-popen-row-web.png`](../evidence/C5/C5F-popen-row-web.png), [`C5F-popen-after-save-desk.png`](../evidence/C5/C5F-popen-after-save-desk.png) |

## Lab note

Desktop Tax screen: typing `%` into the SEARCH RECORD box raises an unhandled exception (`Error in Like operator: the string pattern 'CGSTC5F CGST 1%1%' is invalid.`). The filter is built from the raw text (`MS_TAX.cs:1793`). This is a desktop-side bug; the web is not affected and no web row is needed. Screenshot [`C5F-tax-before-save-desk.png`](../evidence/C5/C5F-tax-before-save-desk.png).

## Not covered

Daily Rate F1 date help, delete and print; Product duplicate code and delete; Party Opening desktop ledger report (lock held by another lane); row-2 pre-fill on a clean party; the desktop pop-up seen when Enter is pressed in an empty Cr/Dr cell (text unread, not reproduced); desktop Tax detail rows could not be saved (C5-18).
