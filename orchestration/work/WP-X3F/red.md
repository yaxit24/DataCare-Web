# WP-X3F red report: MAIN_STOCK.ENTRY_TIME from the voucher time (B131)

What was run, in what order, and what failed, for the tests this work package added or changed
(orchestration/roles/tests.md). Pull request #400.

- **Round 1 (the first commit, 25c74cdf).** The tests were written before the code and failed on the base: 28 cases
  with `ENTRY_TIME` NULL. That session did not keep its logs, so its red was rebuilt in round 2 (section 3) by running
  the same tests against `main`'s posting layer: `git show origin/main:web/apps/api/src/modules/posting/posting.ts`
  was written over the file, the tests run, and the file put back from the working copy (`diff -q` checked it). The
  working tree was otherwise unchanged. Those failures are real, but they are not the first run of the tests.
- **Round 2 (the review of #400).** The behaviour was already in place from round 1, so the new tests could not be red
  on the branch. Each was run red against the code it guards instead: the route suite and the rewritten service suite
  against `main`'s posting layer, and U5-U7 against the round 1 helper. U5-U7 cover a refactor: the voucher-time choice
  moved out of posting.ts so that the file shrinks. Section 2 shows those failures.
- Every database run used the isolated database through the machine queue:
  `PARITY_TEST_PROJECT=wp-x3f PARITY_TEST_PORT=55960 ~/dc-qa/testslot.sh node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run --reporter=verbose <files>`
  (from `web/`), with the API process in UTC (`*.db.test.ts`) and in Asia/Kolkata (`*Tz.db.test.ts`), on a frozen clock
  of 00:53:45.678 on 1 December 2026 in India (still 30 November in UTC). Vouchers are dated 28 November.

## 1. Tests

| Id     | File                                                                                                                                   | Covers                                                                                                                                                                                                                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U1-U4  | `web/apps/api/test/stockEntryTime.test.ts`                                                                                             | `withStockEntryTime`: copy the voucher time, keep a writer's value, fall back to the row date, never mutate                                                                                                                                                                                         |
| U5-U7  | same                                                                                                                                   | `voucherTimeOf` (the first valid VCH_TIME in write order) and `withStockEntryTimes` (only MAIN_STOCK rows, input unchanged, the Item Lot date rule)                                                                                                                                                 |
| R1-R11 | `web/apps/api/test/support/stockEntryTimeRoutesSuite.ts` via `stockEntryTimeRoutes.db.test.ts` and `stockEntryTimeRoutesTz.db.test.ts` | Over HTTP, per Lite stock writer: create, Stock check, reopen and unchanged save (whole voucher write set), a new voucher date, delete. Sales (line and old gold), hallmark sale, Purchase, Sales Return, Purchase Rtn, Tag Opening, Approval Isu, Approval Rtn, Tag Cancel, Stock Adjust, Wh Sales |
| R12    | same                                                                                                                                   | a sale with no date is dated today in India, and so are its stock rows                                                                                                                                                                                                                              |
| R13    | same                                                                                                                                   | a web sale is a match in every cell of the Stock check                                                                                                                                                                                                                                              |
| R14    | same                                                                                                                                   | the stock rows of another company, location, year and tenant are untouched (sentinels)                                                                                                                                                                                                              |
| S1-S7  | `web/apps/api/test/support/stockEntryTimeSuite.ts` via `stockEntryTime.db.test.ts` and `stockEntryTimeTz.db.test.ts`                   | the writers outside the Lite menus: Karigar Issue, Stock In, Fine In/Out, Item Lot, Fine Sale, Counter Trfr, Tag Wt Change                                                                                                                                                                          |
| W1-W4  | `web/apps/api/test/support/stockRefreshWritersSuite.ts` (changed)                                                                      | the Stock check of a web sale is `match`; of a web purchase, `minor` only in ITM_LOT and ITM_DISC (U25)                                                                                                                                                                                             |

## 2. Round 2, live

| Test                                                                         | Run against                                                                                | Result                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| U5-U7                                                                        | the round 1 helper (`git show 25c74cdf:web/apps/api/src/modules/shared/stockEntryTime.ts`) | 3 of 7 failed: `TypeError: voucherTimeOf is not a function`, `TypeError: withStockEntryTimes is not a function` (twice) |
| R1 Sales, UTC and IST                                                        | `main`'s posting.ts                                                                        | `expected [ null, null ] to deeply equal [ '2026-11-28', '2026-11-28' ]`                                                |
| R2 hallmark sale, R3 Purchase, R4 Sales Return, R5 Purchase Rtn, UTC and IST | same                                                                                       | `expected [ null ] to deeply equal [ '2026-11-28' ]`                                                                    |
| R12, UTC and IST                                                             | same                                                                                       | `expected [ null ] to deeply equal [ '2026-12-01' ]`                                                                    |
| R13, UTC and IST                                                             | same                                                                                       | `expected { status: 'minor', …(1) } to deeply equal { status: 'match', entryTime: [] }`                                 |
| R6-R11 and R14, UTC and IST                                                  | same                                                                                       | **passed**: see below                                                                                                   |
| S1-S7, UTC and IST                                                           | same                                                                                       | 14 of 14 failed: `expected [ { entry: 'NULL', …(1) } ] to deeply equal [ { entry: '2026-11-28', …(1) } ]`               |

R6-R11 pass on `main` because those writers already set ENTRY_TIME themselves, so the web already does the right thing
(tests.md rule 4). Their stamps are Tag Opening `stamp` (`stockVoucherLifecycle.ts:714`), Approval `row.VCH_TIME`
(`approvalRows.ts:503`), Tag Cancel and Stock Adjust `ctx.vchTime` (`tagCancelRows.ts:954`) and Wh Sales `ctx.vchDate`
(`rateCut.ts:1616`). They are kept as the per-writer proof the review asked for. R14 is a sentinel and must pass on any
code. The route suite's first run after the fix passed 14 of 14 in UTC. Its only earlier failure was a test error, not
a red: `value too long for type character varying(24)`, because the sentinel tenant id had 28 characters. The id was
shortened.

## 3. Round 1, against `main`'s posting layer (rebuilt)

| Test                                           | Result                                                                                                                                                                                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W1 sale and sale with old gold, UTC and IST    | `expected [ [ '00001', 'minor', 1, …(1) ], …(1) ] to deeply equal [ [ '00001', 'match', 1, [] ], …(1) ]`                                                                                                                            |
| W2 cash, discount, unfixed rate, UTC and IST   | `expected [ Array(2) ] to deeply equal [ [ 'match', [] ], [ 'match', [] ] ]`                                                                                                                                                        |
| W3 a changed stock row, UTC and IST            | `expected [ '3/1 ITM_FINE value', …(1) ] to deeply equal [ '3/1 ITM_FINE value' ]` (the ENTRY_TIME cell is there too)                                                                                                               |
| W4 purchase, UTC and IST                       | `changed` holds `{"col":"ENTRY_TIME","stored":null,"expected":"2026-06-10","kind":"entry-time"}` beside ITM_LOT and ITM_DISC                                                                                                        |
| the blank WITH_STOCK purchase (unchanged test) | passes: it is about B130, not ENTRY_TIME                                                                                                                                                                                            |
| U1-U4                                          | red in round 1 against a skeleton `withStockEntryTime` that returned the row unchanged: 2 of 4 failed (`expected undefined to be 2026-11-28T00:00:00.000Z` and the copy case). Taken from the round 1 session; its log was not kept |

## 4. Broken variants (mutation)

- `withStockEntryTime` without its VCH_DATE fallback (`voucherTime ?? null`): the Item Lot and Fine Sale cases failed,
  2 of 11 (round 1). The helper was put back and the run went green again.
- The posting hook removed (`main`'s posting.ts): every case of the writers this change stamps failed, as section 2
  shows.

## 5. Not covered here, and why

- **Sales Order and Order Cancel** are not in the route suite. Their writers set ENTRY_TIME themselves:
  `salesOrderStock.ts:53` uses `row.VCH_TIME` and `orderCancelTags.ts:325` uses `ctx.voucherTime`. For the Sales Order,
  `orderBookInout.db.test.ts` already compares the web's stock rows, ENTRY_TIME included, with the desktop's Order_Stk
  SQL (`A."VCH_TIME"::date AS "ENTRY_TIME"`). No test of this package asserts the Order Cancel stock ENTRY_TIME.
- **Item Opening** (the Lite screen) writes the day before the year opens, as Itm_Opbl_Stk does (`Ac_Stock.cs:15`,
  `itemOpening.ts:451`). `itemOpening.db.test.ts` asserts it.
- **Only Tag Entry** (TAG GEN) uses the Tag Opening writer, which R6 covers on its OPSTK book. It has no case of its
  own.
