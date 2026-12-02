# WP-R1 red report: Ledger Report, Stock Report, Tag Stock

What was run, in what order, and what failed, for the tests this work package added (orchestration/roles/tests.md).
Read this first: the record is honest about what is live and what was rebuilt afterwards.

- **Round 3 (the merge with main's WP-C1F, pull request 370).** The merged tree was run before any test was changed;
  the failing runs in section 5 are the live ones.
- **Round 2 (the review of pull request 378).** Every new or changed test was written and run before its production
  change. The failing runs below are the live ones (their logs were kept).
- **Round 1 (the first implementation).** The tests were written before the code too, but that session did not keep
  the failing output. The record below was rebuilt afterwards by running the pull request's tests against the base
  commit's behaviour modules (`git checkout e344fae1 -- <the six modules>`, the six new modules moved aside, both put
  back from the commit after the run; the working tree was clean again). Those failures are real, but they are not the
  first run of the tests.
- **Browser cases.** A case that passes on the first run proves nothing, so the two browser cases that came with a
  production change in round 2 were run against the previous UI build (section 4). The round 1 browser cases have no
  red run of their own; they were checked by mutation instead (an `openingRow` that is always null failed three unit
  tests; a Counter print without its grand total failed one).

## 1. Commands

From `web/`, on the isolated database (`PARITY_TEST_PORT=55750`, `PARITY_TEST_PROJECT=wp-r1`):

```
pnpm --filter @datacare/core exec vitest run test/money.test.ts
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run \
  test/accountLedgerScreen.db.test.ts test/accountLedgerReport.db.test.ts test/accountLedgerReport.test.ts \
  test/ledgerZoom.test.ts test/tagStockChecks.db.test.ts test/tagStockCounterPrint.test.ts test/routePolicy.test.ts
PARITY_API_PORT=55751 PARITY_WEB_PORT=55752 FEATURE_E2E_MODULES=<module> FEATURE_E2E_CASES=<ids> \
  node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
```

## 2. Round 2, live (before the fix)

| Test                                                                                        | File                               | Failing line                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sumRounded` sums in decimal, so a float just under a midpoint does not round the wrong way | `packages/core/test/money.test.ts` | `TypeError: sumRounded is not a function` (3 of 7 tests)                                                                                                                                                              |
| Zero Tag Id lists the year rows ... (the overlapping row is listed twice)                   | `tagStockChecks.db.test.ts`        | `expected [ [ 'OVER01', +0 ], [ 'S1', 5 ], …(1) ] to deeply equal [ [ 'OVER01', +0 ], …(3) ]`                                                                                                                         |
| a row that fits only one arm of the Zero Tag Id union is listed once                        | `tagStockChecks.db.test.ts`        | `expected [ 1, 1, 1 ] to deeply equal [ 1, 1, 2 ]`                                                                                                                                                                    |
| Zero Tag Id follows the Product selector                                                    | `tagStockChecks.db.test.ts`        | `expected [ { lcCode: '01', …(22) }, …(2) ] to have a length of 4 but got 3`                                                                                                                                          |
| the checks route has a strict query                                                         | `tagStockChecks.db.test.ts`        | `expected 409 to be 400` (a stray `lcCode` reached the handler)                                                                                                                                                       |
| Counter, summary keeps the item sums, no product total                                      | `tagStockChecks.db.test.ts`        | `AssertionError: Target cannot be null or undefined.` (no `item-total` rows)                                                                                                                                          |
| Counter model: tags in TagNo order                                                          | `tagStockCounterPrint.test.ts`     | `expected [ 'T2', 'T1' ] to deeply equal [ 'T1', 'T2' ]`                                                                                                                                                              |
| Counter model: exact decimal totals (1.0002 + 0.0353)                                       | `tagStockCounterPrint.test.ts`     | `expected 1.035 to be 1.036`                                                                                                                                                                                          |
| Counter detail print: TagNo order, unlabelled counter total                                 | `tagStockCounterPrint.test.ts`     | `expected [ 'T3', 'T2', 'T1', 'T4' ] to deeply equal [ 'T3', 'T1', 'T2', 'T4' ]`                                                                                                                                      |
| Counter summary print: item sums, no product total                                          | `tagStockCounterPrint.test.ts`     | `expected [] to deeply equal [ [ '', '1', '5.000', '4.500' ], …(2) ]`                                                                                                                                                 |
| Voucher Summary keeps a voucher number used in two years apart                              | `accountLedgerScreen.db.test.ts`   | `expected [ [ '00099', 30, 'note of 2026' ] ] to deeply equal [ …(2) ]`                                                                                                                                               |
| Voucher Summary separates one voucher number by ENTRY_TIME                                  | `accountLedgerScreen.db.test.ts`   | `expected [ [ '00098', 11 ] ] to deeply equal [ [ '00098', 5 ], [ '00098', 6 ] ]`                                                                                                                                     |
| the summary reads every leg up to today and ignores From and To                             | `accountLedgerScreen.db.test.ts`   | `expected 41 to be 24`                                                                                                                                                                                                |
| Opning Balance ignores a typed From                                                         | `accountLedgerScreen.db.test.ts`   | `expected 24 to be 11`                                                                                                                                                                                                |
| the defaults route has an empty query schema                                                | `accountLedgerScreen.db.test.ts`   | the stray-field assertion failed before the schema existed (first run: `expected 200 to be 400`; the test was then rewritten to the compiler's real behaviour, which removes unknown fields instead of refusing them) |

A first run of `accountLedgerScreen.db.test.ts` failed in `beforeAll` (`value too long for type character varying(15)`,
a login name longer than `USER_SET.USER_NAME`). That is a test error, not a red; the name was shortened and the file
run again, which is the run above.

## 3. Round 1, against the base commit (rebuilt)

| Test                                                                                                              | File                             | Failing line                                                                                   |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------- |
| detail opens with an Op Balance row and the footer counts the opening (B111)                                      | `accountLedgerScreen.db.test.ts` | `expected [ Array(3) ] to have a length of 4 but got 3`                                        |
| the Mac QA footer case: opening Cr 1,234.00 / gold 8.370 in the totals (B111)                                     | `accountLedgerScreen.db.test.ts` | `expected [ { srNo: 1, book: 'SL', …(19) } ] to have a length of 2 but got 1`                  |
| no Op Balance row when nothing precedes From; the CSV carries it (B111)                                           | `accountLedgerScreen.db.test.ts` | `expected 'srNo,bookName,vchNo,date,party,crAmt,…' to contain 'Op Balance'`                    |
| a voucher shows its first remark by SR_NO (U115)                                                                  | `accountLedgerScreen.db.test.ts` | `detail: expected 'other year note\nfirst note\nsecond n…' to be 'first note'`                 |
| voucher-summary shows its first remark (Scenario D, U115)                                                         | `accountLedgerReport.db.test.ts` | `expected 'first note\nsecond note' to be 'first note'`                                        |
| defaults: From the year opening, To today (U07)                                                                   | `accountLedgerScreen.db.test.ts` | `TypeError: accountLedgerDefaults is not a function`                                           |
| the defaults route answers From and the shop day (U07)                                                            | `accountLedgerScreen.db.test.ts` | `expected 404 to be 200` (`account-not-found: defaults`, the `:acCode` alias caught it)        |
| defaults follow the company: metal S, LDR_SUMM (U07, G50)                                                         | `accountLedgerScreen.db.test.ts` | `expected undefined to be 'S'`                                                                 |
| the summary reads up to today; Opning Balance reads before the opening (G50)                                      | `accountLedgerScreen.db.test.ts` | `expected 41 to be 24`; `expected 41 to be 11`                                                 |
| zoom opens the screen of the row book and needs the target View right (G51)                                       | `accountLedgerScreen.db.test.ts` | `expected 404 to be 403`                                                                       |
| Op Balance row helpers: Dr money, each family on its own side, absent when zero, seeds the running balance (B111) | `accountLedgerReport.test.ts`    | `TypeError: openingRow is not a function` (4 tests)                                            |
| the ledger zoom table (G51)                                                                                       | `ledgerZoom.test.ts`             | `Cannot find module '../src/modules/reports/ledgerZoom.js'`                                    |
| Counter print model and documents (G56)                                                                           | `tagStockCounterPrint.test.ts`   | `Cannot find module '../src/modules/reports/tagStockCounterPrint.js'`                          |
| Counter detail and summary over HTTP (G56)                                                                        | `tagStockChecks.db.test.ts`      | `expected '<!doctype html>…' to contain 'data-template="CntrTagStkRpt"'` (and `CntrTagSumRpt`) |
| Zero Tag Id, Tag Less 2 Time and the checks route (G56)                                                           | `tagStockChecks.db.test.ts`      | `{"error":"not-found"}: expected 404 to be 200`                                                |
| the route universe holds the three new routes (G56, U07, G51)                                                     | `routePolicy.test.ts`            | `expected [ …(866) ] to have a length of 869 but got 866`                                      |

Not red by design: the U128 (no Location box) and U129 (cursor in From) cases are browser cases, and the 1366x768 layout
cases check an existing property of the new action row.

## 4. Round 2 browser cases against the previous UI (commit 0fe1d3d9)

The web was built from the UI files of the commit before the review (`useAccountLedger.ts`, the Ledger `page.tsx`,
`useTagStock.ts`) into a separate `NEXT_DIST_DIR`, and the two new cases were run against that build. The files were put
back from HEAD afterwards.

| Case                                                                                                              | Module run       | Failing line                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account-ledger.entry.defaults-failure-retry` (the refused defaults load shows an alert and Retry, Run stays off) | `account-ledger` | `locator.waitFor: Timeout 30000ms exceeded.` (no alert ever appeared: the old screen swallowed the 503 and left Run on)                                                          |
| `tag-stock.check.stale-answer` (an older check answer never replaces a newer selection)                           | `tag-stock`      | `the Tag Less 2 Time grid is still shown: VchTyp,VchNo,VchDate,TagNo,ItCode,Counter,Design,Size,Qty,Pcs,...` (the late Zero Tag Id answer had replaced the Tag Less 2 Time grid) |

Both pass on the fixed UI in the final runs: `account-ledger` 31 of 31 and `tag-stock` 30 of 30.

## 5. Round 3, the merge with WP-C1F (pull request 370)

Main's WP-C1F added tests that read the Ledger summary with a typed To date. This pull request's summary reads every
leg through today and ignores the From and To boxes, as the desktop does (`RP_LEDR.cs:6417`, `:6426`, finding 3 of the
review), so those tests failed on the merged tree. They were run unchanged first, then adapted without touching a
production file.

| Test                                                                                                  | File                              | Failing line                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| an income account opens the new year at zero and counts the new vouchers from zero                    | `accountLedgerNewYear.db.test.ts` | `expected [ [ 'CASHAC', 400, +0 ], …(3) ] to deeply equal [ [ 'CASHAC', 400, +0 ], …(4) ]` (PARTYP 600 instead of 900, SALESA missing: the vouchers of 1 May 2027 are later than today) |
| three years: the second carry starts the third year at zero as well, with no leak from year one       | `accountLedgerNewYear.db.test.ts` | `expected [ [ 'CASHAC', 400, +0 ], …(3) ] to deeply equal [ [ 'CASHAC', 400, +0 ], …(3) ]` (PARTYP 600 instead of 900)                                                                  |
| a row with no year still counts (legacy rows are not dropped)                                         | `accountLedgerNewYear.db.test.ts` | `expected undefined to deeply equal [ 'SALESA', +0, 12 ]`                                                                                                                               |
| `balance-transfer.identity.ledger-summary-income-accounts-start-at-zero`                              | `balanceTransferNextYear.mjs`     | party row `3799.5` instead of `3499.25` (the Dr 300.25 leg is dated the closing day, which is after today)                                                                              |
| Voucher Summary keeps a voucher number used in two years apart, each with its own first remark (U115) | `accountLedgerScreen.db.test.ts`  | `expected [ [ '00099', 20, 'note of 2026' ] ] to deeply equal [ …(2) ]` (this package's seed account had no main group, so WP-C1F's year rule left out its other-year leg)              |
| `account-ledger.drill.voucher-summary-two-years`                                                      | `accountLedgerScreenCases.mjs`    | `1 !== 2` (same cause, in the browser seed)                                                                                                                                             |

The fixes, all in tests: the two seeds of this package make their accounts parties (`AC_MAIN_GR` 1, `BtmSchm.cs:2768-2786`);
`accountLedgerNewYear.db.test.ts` runs its summary reports with only the Date clock set after the file's last voucher;
the Balance TrFr case moves the legs dated after today to today (the carry still counts them, they are before the closing
date). After that, `accountLedgerNewYear.db.test.ts` (7 of 7), the `balance-transfer` module (30 of 30) and the
`account-ledger` module (31 of 31) pass.

## 6. Blocked

None of the new cases is blocked. The three `stock-report` cases that run as blocked are declared in
`stockReportNotRun.mjs`, which this work package does not touch.
