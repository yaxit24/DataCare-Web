# WIN2-Z5: 00003 SALES GOLD / 00008 PURCHASE GOLD in the reports (Mac's order, 31 Dec)

Lane Z5, Win(2), LIGHT (source only, no browser, no server). Branch `agent/win-z5` from origin/main d9404d051 (O7 #701).

Companies compared:
- **New**: made after O7. Gold groups and gold book slots link 00003 (AC_GR 25, AC_MAIN_GR 3) and 00008 (AC_GR 30,
  AC_MAIN_GR 4); a gold sale posts Cr 00003, a gold purchase Dr 00008, as the desktop does (D7 section 5: Sales 026/00041
  Cr 00003, Purchase 041/00017 Dr 00008). SALES A/C and PURCHASE A/C still exist and are empty for gold.
- **Older**: made on the web before O7. Postings stay on SALES / PURCHASE (web codes, AC_GR 25 / 30). Migration
  `20261231174860_gold_accounts` added 00003 / 00008 with no rows.

Found on the way: `seedCompany.ts` writes SALES, PURCHASE, GST, ROUNDOFF, KASAR, OG, OS, OLDGOLD ... with **no
AC_MAIN_GR** (only CASH, CASH PURCHASE, the gold pair and HMEXP get one); no migration fills it, and Data Refresh A1
leaves NULL alone (WP-24 decision). Every reader that takes the main group from the account's AC_GROUP row first
(`shared/partyAccounts.ts`: ledger, Balance TrFr, Year-End Close) still sees SALES as main group 3; the one reader that
took AC_MAST.AC_MAIN_GR alone (Profit and Loss) did not. That is B375.

Lite menus (`web/apps/web/lib/liteMenus.ts`): Ledger Report, Gst Report, Balance TrFr, Group are Lite. Day Book, Balance
Sheet, Profit and Loss, Trial Balance and Year-End Close are not Lite menus (Standard); compared anyway on Mac's order.

## Table

| Report | Company | Desktop | Web | Verdict |
|---|---|---|---|---|
| Ledger Report, one account | New | Rows of AC_DATA of the account; a sale shows on 00003 (D7 5) | `accountLedgerQueries.ts` reads AC_DATA of the account; 00003 has the sale's Cr | SAME |
| Ledger Report, one account | Older | (desktop has no SALES A/C company) the account posted to holds the rows | SALES holds the rows; 00003 opens with nothing (no row, zero opening) | SAME |
| Ledger Report, summary / list | New | `RP_LEDR.cs:6422` HAVING drops zero accounts (With Zero off); list built from AC_DATA | Summary from AC_DATA grouped by account, zero filter as `:6422` (`accountLedgerQueries.ts:128-130`); empty SALES not listed | SAME |
| Ledger Report, summary / list | Older | same | Empty 00003 / 00008 have no AC_DATA row, so no line; SALES / PURCHASE listed with their totals; no double count (each posting on one account) | SAME |
| Ledger, new-year opening | Both | Only AC_MAIN_GR < '3' carried (`BtmSchm.cs:2768-2786`), trading accounts start at 0 | `accountLedgerShared.ts:369-381` keeps earlier years only for `partyAccountCodesSql` (group-first main group): SALES (group 25 -> 3) and 00003 (3) both start the year at 0 | SAME |
| Day Book | Both | `RP_DAY_WORK.cs:1469` lists AC_DATA lines with AC_NAME per voucher | `reports.ts dayBook` lists AC_DATA lines; account is whatever was posted (00003 new, SALES older); no master-driven rows, so no empty gold row | SAME |
| Trial Balance (not Lite) | Both | `Ac_Final.cs:147-182` RptData 'T', HAVING <> 0 | `accounting.ts trialBalance` from AC_DATA only; no empty rows | SAME |
| Balance Sheet (not Lite) | Both | `Ac_Final.cs` RptData 'B' (`AC_MAIN_GR < '3'`) + trading/P&L result; `RP_BALANCE.cs:2241-2266` group totals by AC_GROUP.AC_MAIN_GR | `reports.ts balanceSheet` totals all AC_DATA Dr/Cr + closing stock; no per-account split, so the account code plays no part; totals equal for both companies | SAME (for the gold accounts) |
| Profit and Loss (not Lite) | New | `Ac_Final.cs:147-182` RptData 'P': `B.AC_MAIN_GR >= '3'`, HAVING <> 0. 00003 (3) income, 00008 (4) expense, empty SALES not shown | 00003 / 00008 listed (main group 3 / 4 set by seed); empty SALES not shown (HAVING) | SAME |
| Profit and Loss (not Lite) | Older | A trading account always carries its group's main group (installer chart; `BtmSchm.cs:2733` copies AC_GROUP.AC_MAIN_GR into AC_MAST) so the sales account is listed | **Before fix:** SALES / PURCHASE have NULL AC_MAIN_GR, `coalesce(m.AC_MAIN_GR,'') >= '3'` drops them: no sales and no purchase in P&L, net profit wrong (also ROUNDOFF, KASAR, OG/OS ... on every web company). **After fix:** listed with main group 3 / 4; empty 00003 / 00008 not shown | **FAULT B375, fixed** |
| Balance TrFr (Lite year carry) | Both | Carries AC_MAIN_GR < '3' only (`BtmSchm.cs:2768-2786`) | `carryPartiesTx` uses `isPartySql` (group-first): SALES, PURCHASE, 00003, 00008 all main group 3 / 4, not carried | SAME |
| Year-End Close (not Lite, web-only menu) | Both | No such menu; Balance TrFr leaves trading accounts out and they start at 0 (desktop-adaptations "Year change") | `yearEnd.ts computeClosingsTx` writes an opening for every non-party account with a balance, so SALES (older) or 00003 / 00008 (new) are carried into the next year as openings rather than closed to P&L. Treated alike (no double count; empty 00003 / 00008 give no row via `acOpeningHeads`). The readers hide them (B126 ledger rule), but the rows are written | **DIFFERENCE G345** (pre-existing WP-23 design, not gold-specific; not changed) |
| GST Report | New | `RP_GST.cs:1721-1726` reads TAX_DATA by book / party / TRAN_TYPE; no sales-ledger code | `gstReportQueries.ts` by MAIN_BOOK (`OUTWARD_BOOKS`, `PURCHASE_BOOKS`) and TAX_DATA / SL_DATA; taxable value not taken from 00003 | SAME |
| GST Report | Older | same | same, SALES plays no part | SAME |
| GST Report, Party help | Both | `RP_GST.cs:1847-1855` lists AC_MAST (all accounts) | lists accounts incl. 00003 / 00008, as the desktop lists its 00003 / 00008 | SAME |
| Item Group master, Sales Ac / Purchase Ac | New | `MS_GROUP.cs:2204-2208` group 25 without 00099; `:2242-2246` group 30. Gold groups = 00003 / 00008 (D7 5) | `groupMaster.ts:398-411` same filters; gold groups seeded with 00003 / 00008 | SAME |
| Item Group master, Sales Ac / Purchase Ac | Older | (installer: no SALES A/C in the help, 00099 left out) | Help lists SALES A/C and PURCHASE A/C beside 00003 / 00008; groups keep SALES / PURCHASE until the operator changes them | Documented adaptation (O7 table, desktop-adaptations.md) |

Hardcoded `'SALES'` / `'PURCHASE'` in report code (`cashBankReport.ts`, `gstReportQueries.ts`, `gstPrintData.ts`,
`graphReport.ts`, `ledgerFineSources.ts`, `ledgerSummSql.ts`, `ledgerZoom.ts`, `reports*.ts`, `rojmelReport.ts`,
`userAuditReports.ts`) are all MAIN_BOOK / BOOK_NAME values, not account codes, so none misses 00003 / 00008.
`ledgerInOutSql.ts:76` filters by group (`NOT IN ('25','30')`), which holds 00003 / 00008 and SALES / PURCHASE alike.

## B375: Profit and Loss drops the web's own trading accounts (SALES A/C, PURCHASE A/C ...)

- Where: `web/apps/api/src/modules/reports/reports.ts profitAndLoss` selected `coalesce(m."AC_MAIN_GR",'') >= '3'`
  on AC_MAST alone. Web-seeded SALES / PURCHASE (and ROUNDOFF, KASAR, OG, OS, OLDGOLD, LBRINC ...) carry NULL
  AC_MAIN_GR (`seedCompany.ts` SYSTEM_ACCOUNTS has no column for them), so an older company's sales and purchases were
  missing from P&L, while a new company's same sale on 00003 (main group 3) showed. Balance TrFr / ledger already read
  the group's main group first, so P&L and the carry disagreed on these accounts (neither carried nor in P&L).
- Desktop: every account has its group's main group (installer chart; `BtmSchm.cs:2733` copies
  AC_GROUP.AC_MAIN_GR into AC_MAST; `RP_BALANCE.cs:2241-2266` totals the same screen by AC_GROUP.AC_MAIN_GR), and
  `Ac_Final.cs:147-182` then selects `AC_MAIN_GR >= '3'`.
- Fix: P&L takes the main group from the account's AC_GROUP row when it has one, else its own (the
  `shared/partyAccounts.ts` rule), for the filter, the `mainGroup` column and the order.
- Test: `web/apps/api/test/finalReports.db.test.ts` "places SALES / PURCHASE by their group and leaves the empty gold
  accounts out (B375)": older company (SALES / PURCHASE NULL main group, groups 25 / 30 present) must list SALES 1000
  income and PURCHASE 400 expense with no 00003 / 00008 row; new company must list 00003 / 00008 with no SALES row.
  Fails on the old code (first expectation gets `[]`). **DB test, not run here** (LIGHT lane; run by the heavy lane with
  `RUN_DB_INTEGRITY_TESTS=1`).

## G345: Year-End Close carries trading accounts (SALES / 00003 / 00008) as next-year openings

- Desktop: no Year-End Close; Balance TrFr carries main group < '3' only, trading accounts start at 0.
- Web: `yearEnd.ts computeClosingsTx` (`NOT isPartySql`) writes ACOP openings for every non-party account with a
  balance, including the sales and purchase accounts of either company. Readers hide them for the new year (B126 rule in
  the ledger), so screens show 0, but the rows exist. This is the WP-23 design (architect, 22 Nov), not a gold-account
  issue, and the menu is not in Lite; recorded, not changed.
- Mended (owner's decision 31 Dec, "mend it"; lane G345, branch `agent/win-g345-year-end`): `carryOpeningsTx` now runs
  only the Balance TrFr party carry (main group < '3' by the group's row first, `shared/partyAccounts.ts`); a close
  takes away the openings an older run wrote for the accounts it no longer carries and nothing else; the preview lists
  the same accounts. Tests: `web/apps/api/test/yearEndCarry.db.test.ts` (G345 cases), `yearChange.db.test.ts`,
  `balanceTransferReaders.db.test.ts`. Adaptation: desktop-adaptations.md "Year change (WP-P9)".

## Not run

- `pnpm typecheck`: the worktree has no `node_modules` (not installed on this lane); the change is SQL text in a template
  string plus one constant. To run by the heavy lane with the DB test above.
