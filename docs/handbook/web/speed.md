# Speed with a full year of data

A busy shop's year: 30,000 tags, 20,000 sales, 2,000 purchases, 3,000 orders, 15,000 receipts and payments, 2,000 parties.
Measured on 27 Dec 2026 on an 8 GB Mac that ran the database, the server and the browser together.

| What | Result |
| --- | --- |
| Answers over 5 seconds, server errors | none in 1,148 answers over 51 Lite pages |
| Save of a sale, purchase, receipt or tag | 0.1 to 0.2 seconds |
| Entry screens and masters | every answer within 0.12 seconds |
| Slowest reports for the whole year | Tag Stock 2.3 s, Order Report 1.3 s, Sales Report 1.0 s, GST print 1.2 s |
| Slowest file | Tag Stock to Excel 2.7 s |

## Long reports draw the rows in view

From 400 rows on, a report grid keeps only the rows in view and some around them in the page
(`web/apps/web/components/WindowedRows.tsx`, `web/apps/web/lib/rowWindow.ts`). Every row is still reached by scrolling, the
totals are the server's, and Print, PDF, Excel and CSV carry all rows. Shorter reports are drawn whole.

| Whole year on the screen | All rows drawn | Rows in view | Next key before | Next key now |
| --- | --- | --- | --- | --- |
| Sales Report | 6.9 s | 1.2 s | 1.5 s | 0.01 s |
| HuId Report | 4.8 s | 0.5 s | 0.04 s | 0.01 s |
| Tag Stock | 3.9 s | 2.2 s | 0.11 s | 0.02 s |
| Order Report | 2.0 s | 1.3 s | 0.11 s | 0.01 s |

The browser's own search (Ctrl+F) finds only drawn rows in such a list; the report's filters search all of them. A new
report grid that can grow long uses `WindowedRows` for its rows.

## Run it

From `web/`, after building the API and the web:

```bash
FEATURE_E2E_EDITION=L node scripts/parity-test-env.mjs -- node apps/web/test/full-year.real-stack.mjs
```

It saves one voucher of each kind through the API, copies them in the database over the year, opens every Lite page, asks
every report again for the whole year, times the reports on the screen, their PDFs and the saves, and scrolls through the whole Tag
Stock list to prove that no row is missing. It fails on a server error, an answer over 5 seconds, a refused PDF, or a PDF of more than 1 MB over 60 seconds. `FULL_YEAR_SCALE=0.01`
makes a small year; `FULL_YEAR_SKIP_PAGES=1` times only the reports on the screen. At the end it loses the
year and restores it twice ([data-backup.md](data-backup.md), "Recovery drill"). It is too long for a
pull request: the workflow `weekly-long-tests.yml` runs it every Sunday with the restore drill. Start that workflow by hand
before a release and after a change to a report or to a list that grows with the year.

## The reports against each other

Before the year is lost, the same run compares the reports with each other (`web/apps/web/test/full-year-agreement.mjs`), for
each month and the year: the Sales and Purchase Reports with the ledger and the Gst Report, Cash Bank with the ledgers of cash
and bank, the Stock Report with Tag Stock and the loose goods, the Order Report with the advances in the ledger, and the
balances with the openings of the next year. It reads them as a user does and adds the printed rows itself, in whole paisa and
milligrams. Where two reports cover different things, the log names the difference and its amount; there is no tolerance. Every
`MISMATCH` line gives both figures and the month, and any of them fails the run. The vouchers that only this part needs
(returns, GST bills, wholesale, estimates, orders used and cancelled) are in `full-year-vouchers.mjs`.

## The GST reports of a closed year (B436)

A shop files its March return in April, when the next year exists. From then on a bill keeps the Gst Type it was saved with
(B334). The bill heads (`SL_DATA`, `PR_DATA`) have no index on the voucher, so looking a bill up once for every line grows with
the square of the year. `gstReportQueries.ts` and `gstPrintData.ts` read the heads once, and
`web/apps/api/test/gstClosedYear.db.test.ts` counts the reads in the database's plan.

The API's connections run without PostgreSQL's compiler (`-c jit=off`, `web/packages/db/src/client.ts`): 72 questions of the
screens over a busy shop's whole year took 55.4 s with it and 42.4 s without (run 53123158153, 1 January 2027).

**Choosing the hosting:** the app switches JIT off with the startup parameter `options` (`web/packages/db/src/client.ts`). A
connection pooler such as PgBouncer refuses that parameter unless it is told to ignore it; then JIT is switched off on the
role instead (`ALTER ROLE ... SET jit = off`).

## The sizes PostgreSQL works with (B437)

PostgreSQL plans a report by the sizes it has counted. Right after a restore or an import it has counted nothing of the new
rows. It counts by itself after about a minute (34 s in the mock shop); until then a report can take a slow plan. So Restore
Data, the Lite import and Data Refresh have the tables counted at once. Only the tables' owner may do it: `ANALYZE` as
`app_user` is skipped with a warning and no error. `refreshStatistics.ts` therefore calls the owner's function
`datacare_refresh_statistics()` (migration `20270101130000`). Data Refresh says "tables counted" only when some were.

**Phase B, many shops on one server:** the function counts the tables of every shop in the database. Then it must not run at
every click of Data Refresh: at most once in ten minutes, or only after a restore or an import.

## A year on paper

Chromium's print of one long table grows much faster than its length: 5,000 rows take a second, 20,000 up to 39 seconds, and
40,000 fail. The PDF maker therefore cuts a table of more than 1,000 rows into tables of 1,000 with the same heading and column
widths (`web/apps/api/src/modules/reports/longTables.ts`). Where two meet, the heading is printed once more. A document over
2 MB is made one at a time, within two minutes; a report over 60,000 rows is refused and Excel is the export.

Measured by the weekly long test on 28 December 2026 (run 52315491784). GitHub's machines differ by up to 40 per cent.

| Whole year as PDF | Pages | Time |
| --- | --- | --- |
| Sales Report | 681 | 13 s |
| GST print, Gstr 1 | 608 | 14 s |
| HuId Report | 411 | 8 s |
| Order Report | 232 | 3 s |
| Purchase Report | 69 | 2 s |

A page drawn from a Crystal file has no clipped, transformed or absolutely placed text: each would be a layer of its own, and
Chromium walks every layer for every sheet (the Sales Report took 115 s with them, `crystalPage.ts`).

Prints are served per shop in turn (`FairGate`, `web/apps/api/src/modules/reports/render.ts`): a shop may take every
free place of the server (two at once, eight waiting), and a shop that asks while another shop's prints wait has the
next free place. A shop whose queue is full is answered "busy, try again". `PDF_RENDER_PER_SHOP_CONCURRENT` (1-2) and
`PDF_RENDER_PER_SHOP_QUEUED` (0-8) lower one shop's share; unset, it is the server's.

Tag Stock prints from the browser.

## Excel files (U495)

`web/apps/api/src/modules/reports/xlsxFile.ts` writes every Excel export, without a package. The package before it made the
whole file in one go on the server's only thread: with 30,000 tags nobody else was served for three seconds. Now the rows are
written in blocks, compressed outside that thread and dropped, and the server answers others in between: 0.7 s for such a file,
and a small question during it waits 10 ms (laptop, 1 January 2027). The files say the same as before, cell for cell
(`web/apps/api/test/fixtures/xlsx`, recorded from the old writer for every kind of export).

Excel refuses a whole file when one cell holds more than 32,767 letters, so the writer cuts a longer text there. Only the Excel
file is cut; the voucher keeps its text.
