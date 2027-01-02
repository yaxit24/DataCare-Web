# Data Refresh

## Left out of the web (owner decision, 2 Jan 2027)

"Data Refresh leaves the web app. Data Backup stays. On a complete web app no shop needs it: a voucher saves whole or not
at all, and our updates mend old rows themselves." Company > Data Refresh is not in the Lite menu (48 of the desktop's 49
Lite menus; `editionNavLite.test.ts` names the one left out), not in the users' rights table, and no route of it or of the
advanced Data Repair console answers a shop's session, its administrator's included: an old address is the usual "not
found" (`dataRefreshLeftOut.test.ts`). Its checks and repairs stay in the code, for us, as a command on the server:

```bash
node dist/data-refresh.js check --tenant <shop> --company <co> [--location <lc>] [--year <yyyy-yyyy>] [--area <id>]
node dist/data-refresh.js apply --tenant <shop> --company <co> --area <id> --user <login> --reason "<why>" [--backup <checksum>] [--yes]
node dist/data-refresh.js runs  --tenant <shop> --company <co>
node dist/data-refresh.js undo  --tenant <shop> --company <co> --run <id> --user <login> --reason "<why>" [--backup <checksum>] [--yes]
node dist/data-refresh.js list
```

It calls the same preview, apply and undo the screen called (`web/apps/api/src/modules/utilities/dataRefreshCommand.ts`),
so a run is recorded in `data_repair_run` as before and an apply asks the same authority: a reason, the login's own
password (from `DATACARE_OPERATOR_PASSWORD`, never on the command line), a backup checksum of the last 24 hours and, for a
repair that rewrites postings, `--yes` in place of the typed confirmation. `check` without `--area` previews every
operation of the former screen and exits 2 when one finds something. DEPLOY.md section 10 shows it run in the container.

**Why no shop needs it: each action and the writer that makes it unnecessary.**

| Desktop action | What it puts right | Why the web needs it in no shop |
| --- | --- | --- |
| Account | AC_DATA, ROJ_MEL_DATA, TAX_DATA of every voucher | Every Lite writer posts them in the voucher's own transaction through the builders the check re-derives with (`posting.ts` `materializeVoucherRowsTx`); writer-saved fixtures of every family check clean (`accountRefresh*.db.test.ts`). |
| Stock | MAIN_STOCK, DM_DATA, LOT_DETL | The writers write the stock rows with the voucher; the web's Stock apply was never switched on (`STOCK_REFRESH_VERIFIED` is empty). |
| Field Update | AC_MAST.AC_MAIN_GR from its group; a blank DEFAULTER_AC | The Party writer copies the group's main group (`partyMaster.ts`) and saves the defaulter flag as Y or N; no Lite menu edits account groups; every reader takes a blank flag as N. |
| Approval Adj | APR_DETL.ISU_REC, BAR_DETL.APR_ISU | Approval Return, Sales and Wh Sales set and clear both in their own save and delete (`approvalVoucher.ts`, `approvalSaleReferences.ts`, `sales.ts`, `wholesaleLinks.ts`). |
| Image Data | nothing (a side database's structure) | A no-op on the web. |
| Old Field | the upgrade of an old desktop database | Nothing to apply; provisioning runs the statements a new company needs (`oldFieldProvision.ts`). |
| Clearing Dates (Account's step) | CASH_DATA.CLR_DATE | The cash and bank writers fill it (`oldFieldScan.db.test.ts`). |
| Book Types (Account's step) | BOOK_DATA / BOOK_DETL.DATA_TYPE | The Books master and the seeds write A. |
| Remarks (Account's step) | REMARK_DATA | Every Lite writer writes it; Wh Sales and Order Cancel, which leave it to Data Refresh on the desktop, write it since 2 Jan 2027 (desktop-adaptations.md, "Screens that leave nothing for Data Refresh"). |
| SrNo Mast Update (Ctrl+O) | SRNO_MAST rows of tags | Purchase, Tag Opening and Sales Return write them; Data Import does since 2 Jan 2027. |
| A Stock Set (Ctrl+O) | BAR_DETL.DATA_TYPE of tags in stock | The posting layer stamps the book's data type on every tag row (`web/apps/api/src/modules/posting/dataType.ts`). |

The proof runs in CI: at the end of the whole day (`wholeDay1Retail`, `wholeDay2Corrections`, `wholeDay3NewYear`, both
years) every check of the command finds nothing (`expectNothingToRefresh`); a finding names a screen to mend. Rows saved
before 2 Jan 2027 by the old Wh Sales and Order Cancel (no remark row) are put right once by `apply --area
data-refresh-remarks` at the practice app's next update; no migration.

The sections below describe the operations as the screen had them; they run the same way through the command.

## Milestone state

Company → Data Refresh remains **PARTIAL**. PR-1 exposes the six operator-visible `MS_UPDATE` actions in desktop tab order and implements Approval Adj as a complete writer; Account adds check-and-repair for the Contra, Fine Jv, Cash/Bank, Purchase, Sales, Sales Order, Wholesale, Party Opening, Purchase Return, Sales Return and Order Cancel families and a check for Wh Sales Return (below). WP-D3 adds a Stock check by area, the statement-by-statement **Old Field sorting** and **undo of an applied run** (Account families, Approval Adj and Field Update); every text the operator reads on the Data Refresh and Data Backup screens is plain wording (U103). WP-D3F finishes the **Stock check for every voucher type the Lite edition makes** (MAIN_STOCK, DM_DATA and LOT_DETL, twelve areas, 27 of the desktop's 74 builders, after the corrections the desktop makes first; the 47 builders of other voucher types are named as not checked; it writes nothing and Apply waits for a real-year replay, D11) and checks **Old Field's 427 data statements against the data**. Desktop-match coverage remains 0% because no case has run on the original Windows desktop.

The web deliberately uses preview-first, audited, idempotent execution. A preview of a repair writes no business row, but it appends a `data_repair_run` audit row, so it is not literally read-only. The two pure checks (Stock, Old Field) have nothing to apply, so their preview records nothing: they are read over `GET /utilities/data-refresh/checks/:id`, which is not an audited mutation either, and leave every row of the tenant as it was. Apply re-derives the candidate set under the repair lock and writes the business changes plus the applied audit record in one transaction.

## Operator surface

The screen shows exactly these actions:

1. Account
2. Stock
3. Field Update
4. Approval Adj
5. Image Data
6. Old Field

This order follows the controls' desktop declaration and tab order (`MS_UPDATE.cs:1371-1504,1606-1615`). After an asynchronous preview, focus moves to the preview heading without adding that heading to the native tab order; after a successful apply removes the preview panel, focus returns to the operation that started it. The screen never prints a source file, a line number, a table name or a builder name: those stay in the API payload (`desktopSource`) and in this handbook, and `dataRefreshPage.test.ts` guards it. Ctrl+O reveals eleven vendor controls and conditionally Scheme Data on the desktop (`MS_UPDATE.cs:2275-2301`). On the web Ctrl+O shows two of them, SrNo Mast Update (`:31913-31942`) and A Stock Set (`:32489-32518`), which only fill in what is missing (DRF-042, DRF-044); the others are on the Data Repair page or left out (desktop-adaptations.md). Mfg Refresh is edition/setting controlled (`MS_UPDATE.cs:2178-2183`) and is also absent.

Account and Stock locally check `UserPrint` and answer `You Have No Print Rights.....` (`MS_UPDATE.cs:2334-2342,2671-2679`). Approval Adj and Image Data do not contain that local check (`MS_UPDATE.cs:8809-9038`). The owner chose one consistent Data Refresh Print boundary for all six web actions; the two behind Ctrl+O are under it too. The screen therefore reads `USER_SET.SUB_MENU = 'Data Refresh'` (`MS_UPDATE.cs:2042-2050`): the six actions run through `GET /utilities/data-refresh/operations`, `POST /utilities/data-refresh/:id/preview`, `POST /utilities/data-refresh/:id/apply` and `GET /utilities/data-refresh/runs`, which need the caption's View and Print rights and answer `You Have No Print Rights.....` without them. These routes run the same registered repairs as the advanced Data Repair console, narrowed to the six; the advanced console (`/utilities/data-repair/*`) stays administrator-only (G225).

## Operation classifications

### Account: the first step

The button itself changes nothing; the family repairs below, and the buttons Clearing Dates, Book Types and Remarks, do its
work step by step, each with an undo. Book Types gives books and book accounts without a data type the type A
(`MS_UPDATE.cs:2347-2348`). Remarks writes the REMARK_DATA row of a voucher again where it is missing or differs from the
voucher (`MS_UPDATE.cs:2354-2379`, `Ac_Tax.cs:534-760`), for the tables of the Lite menus: the header text of SL_DATA,
SL_ORD_DATA, PR_DATA, RATE_CUT_DATA and APR_DATA, the line text of CASH_DATA, CONTRA_DATA and SL_ORD_ADJ. It deletes no remark
(`accountFollowUps.ts`).

The preview identifies the independently safe prefix of the desktop action:

- blank `BOOK_DATA.DATA_TYPE` and `BOOK_DETL.DATA_TYPE` values;
- `CASH_DATA.CLR_DATE IS NULL` where a voucher date exists;
- the scoped `BANK_RECONCILE` replacement derived from ledger rows in account groups 02, 22 and 23.

The Account preview hash binds one complete, deterministically ordered candidate query rather than aggregate counts: scoped book and voucher business keys, physical row identities, stored values, expected values, and both the current and expected `BANK_RECONCILE` replacement sides. Display samples remain bounded summaries. A database regression replaces one book candidate with another while preserving every diff count and displayed sample, then proves the Account hash changes and the old applicable prefix hash is rejected as stale.

The desktop then calls `AcRefresh()` and a long `Ac_Ledr`, `Ac_Rojmel` and `Ac_Tax` builder sequence (`MS_UPDATE.cs:2334-2669`). That complete graph is not proved. The full Account operation therefore refuses Apply. The separately named advanced `ledger-normalise` repair remains available; it is not presented as full Account parity.

A voucher whose repair would change its GST rows shows the old and the new taxable amount and tax on its row, and the screen says that the repair changes the GST register and so the GST returns of those dates (X1-04).

### Account: check and repair per voucher family (owner decision 2026-11-27)

The desktop's Account button deletes the year's `AC_DATA`, `ROJ_MEL_DATA`, `TAX_DATA` and derived tables and re-posts every voucher (`MS_UPDATE.cs:2334-2398` btnAc_Click, `:2401-2669` AcRefresh). The owner decided on 27 Nov 2026 that the web does **not** copy that wipe-and-rebuild. Account is instead _check and repair_, one voucher family at a time:

1. **Check.** For every voucher of the family in scope, the web re-derives what its `AC_DATA`, `ROJ_MEL_DATA` and `TAX_DATA` rows should be from the voucher's own stored rows, using the same pure builders the family's writer posts with, and materialises them exactly as the posting layer would insert them (`materializeVoucherRowsTx`: DATA_TYPE, provenance, ledger enrichment, measured column defaults). Nothing is written. Each expected value is cast to its column type through the same parameter path as an INSERT, then compared with the stored row by key (`LEDR_KEY` for `AC_DATA` and `ROJ_MEL_DATA`, `SR_NO` for `TAX_DATA`), only on the columns the writer sets; `row_id`, timestamps, `CLR_DATE` and the audit columns (`ADD_USER`, `USER_UPDATE`, `USER_DELETE`, `OLD_VCH_NO`, `NEW_VCH_NO`) are not compared.
2. **Preview.** Each voucher gets a status: `match`, `differs`, `missing` (no posting rows at all), `locked`, `orphan` or `unverified` (the builders cannot re-derive it, e.g. a contra whose rows do not pair into a balanced ledger). A differing voucher lists its rows only stored, only expected, and changed columns with both values. A `missing` voucher carries a warning: its postings were lost, or its save on the desktop broke off after the voucher's own rows (B297); the stored data cannot tell which. The desktop posts every stored voucher again (`MS_UPDATE.cs:2354-2562`), and so does Apply. The screen shows the counts by status and a paged list (`GET /utilities/data-refresh/account/:family/vouchers`). The preview hash binds every voucher's key, stored-rows hash, expected-rows hash, status and version token, so any save between preview and apply makes the apply stale.
3. **Apply.** Through the shared repair framework, risk `danger` (typed confirmation, reason, password, backup under 24 hours). Under a company-level advisory lock, for each `differs`/`missing` voucher: take the writer's lock and the header rows `FOR UPDATE`, re-derive and refuse with `stale-preview` if anything moved, check the period is open, keep the voucher's current rows, delete its rows in the three tables and insert the materialised rows. One transaction; any failure rolls every voucher back. The replaced rows are stored in `data_repair_run.before_rows` (per voucher and table) so the repair is audited and can be undone. A second preview is clean; the same hash replays the earlier run; a stale hash is refused.

Defaults chosen with the decision:

- scope is the session's company, location and year;
- a voucher in a locked period (`CO_SET.LOCK_DATE`) is listed as `locked` and never changed;
- posting rows of a family book with no voucher are listed as `orphan` and never deleted;
- books `888` and `000` are never touched;
- `AC_DATA.CLR_DATE` (and the audit columns above) are carried over by key onto the replacing row, as the desktop restores `CLR_DATE` by `LEDR_KEY` after its rebuild (`MS_UPDATE.cs:2379-2396`); `BANK_RECONCILE` is not touched.

Families and their state (`ACCOUNT_REFRESH_VERIFIED` in `web/apps/api/src/modules/utilities/accountRefresh.ts`): a family's apply is enabled only once every write-set fixture of it, saved through the normal writer, previews clean (`accountRefresh.db.test.ts`) and, for families whose books also hold desktop-shaped rows, a replay of real desktop vouchers (`pnpm oracle:replay`) checks with no `differs`; any other family previews and shows "apply not available until verified".

| Family    | Operation                        | Builders re-used                                                                                                       | Check | Apply                 |
| --------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----- | --------------------- |
| Contra    | `data-refresh-account-contra`    | `contraPostInput` (Contra_Ledr `Ac_Ledr.cs:840-848`, Contra_Rojmel `Ac_Rojmel.cs:336-340`)                             | yes   | yes                   |
| Fine Jv   | `data-refresh-account-fine-jv`   | `fineJvPostInput` (Contra_Ledr `Ac_Ledr.cs:846-848`, Contra_Rojmel `Ac_Rojmel.cs:342-344`)                             | yes   | yes                   |
| Cash/Bank | `data-refresh-account-cash-bank` | `cashBankPostInput` (Cash_Ledr / Bank_Ledr `Ac_Ledr.cs:565-610`, Cash_Rojmel / Bank_Rojmel `Ac_Rojmel.cs:179-219`)     | yes   | yes, but not on an older-build year (B269) |
| Purchase  | `data-refresh-account-purchase`  | `purchasePostInput` (Purc_Ledr `Ac_Ledr.cs:377-476`, Purc_Rojmel `Ac_Rojmel.cs:115-177`, Purc_GST `Ac_Tax.cs:111-132`) | yes   | yes (G46)             |
| Sales     | `data-refresh-account-sales`     | `salePostInput` (Sales_Ledr `Ac_Ledr.cs:61-172`, Sales_Rojmel `Ac_Rojmel.cs:61-113`, Sales_GST `Ac_Tax.cs:92-98`)      | yes   | yes (G46), but not on an older-build year (B269) |
| Purchase Return | `data-refresh-account-purchase-return` | the return writer's `buildPurchaseReturnLedger`, `buildPurchaseReturnDayBook` (`purchaseReturnPosting.ts`) and `gstTaxRows`, which post the desktop's Purc_Rtn_Ledr `Ac_Ledr.cs:481-564`, Purc_Rtn_Rojmel `Ac_Rojmel.cs:763-796` and Purc_Rtn_GST `Ac_Tax.cs:229-250` (B42) | yes | yes (R10, 27 Dec 2026) |
| Party Opening | `data-refresh-account-party-opening` | `checkPartyOpeningsTx` (`partyOpeningRefresh.ts`) with the writer's `openingLegs`: AcOp_Ledr `Ac_Ledr.cs:9-26` from OP_DATA (AcRefresh `MS_UPDATE.cs:2452`), one unit per party and data type (G45); `applyPartyOpeningsTx` posts the wrong ones again | yes | yes |
| Sales Return | `data-refresh-account-sales-return` | the return writer's `buildSaleReturnLedger`, `buildSaleReturnRojmel`, `saleReturnGstRows` (`saleReturnPosting.ts`, `saleReturnTax.ts`), which post the desktop's SaleReturn_Ledr `Ac_Ledr.cs:1321-1396`, SaleReturn_RojMel `Ac_Rojmel.cs:584-613` and Sales_Rtn_GST `Ac_Tax.cs:191-195` (WP-T2G: B43, B223, G202) | yes | yes (R10, 27 Dec 2026) |
| Order Cancel | `data-refresh-account-order-cancel` | `orderCancelPostings` (Order_Adj_Ledr `Ac_Ledr.cs:928-937`, Order_Adj_Rojmel `Ac_Rojmel.cs:392-400`) | yes | yes (R10, 27 Dec 2026) |
| Sales Order | `data-refresh-account-sales-order` | `orderPostingRowsTx` (Order_Ledr `Ac_Ledr.cs:28-58`, Order_Rojmel `Ac_Rojmel.cs:9-26`) | yes | yes |
| Wholesale | `data-refresh-account-wholesale` | `buildRateCutLedger`, `rateCutRojmelRows` (Wh_Sales_Ledr `Ac_Ledr.cs:613-779`, Wh_Sales_Rojmel `Ac_Rojmel.cs:221-311`) | yes | yes |
| Wh Sales Return | `data-refresh-account-wholesale-return` | built in the check from Wh_Sales_Rtn_Ledr `Ac_Ledr.cs:780-839` and Wh_Sales_Rtn_Rojmel `Ac_Rojmel.cs:312-335` (the writer differs, B44) | yes | **no - preview only** |

Purchase and Sales Apply were enabled on 1 Dec 2026 (plan item G46) on the evidence of the real-year replay of 28 Nov
2026 below: Purchase showed no `differs`; Sales posts the same money on all 189 vouchers and differs only in the older
desktop build's leg numbering. Owner decision D10 let a repair rewrite those keys; **B269 replaces it**, see the next
paragraph.

**Years an older desktop build wrote (B269).** Cash/Bank is refused on a year with a cash day-book row whose `AC_CODE` and
`LD_CODE` are the other way round (row 01 of a CASH REC book, row 04 of a CASH PAY book, read against the party of its
`CASH_DATA` line), and Sales on a year with a sale leg numbered 02 (line), 03 or 04 (book), which the current source writes
as 07, 08 and 09. The preview lists the differences as before, returns `refused: true` with the reason in `blockedReason`,
and `applyRepair` answers `refused-for-this-data` before anything is written. The tests are in
`web/apps/api/src/modules/utilities/accountRefreshOlderBuild.ts`; no row of the current source or of the web matches them.

**Bank clearing across a re-key.** A leg's `CLR_DATE` and its `BANK_RECONCILE` row (keyed by the whole `LEDR_KEY`)
follow the leg, not only the key, in the Purchase, Sales, Purchase Return and Sales Return families: the apply reads
the voucher's cleared and reconciled legs before it replaces the rows and gives each one's clearing to the new leg with
the same account, debit and credit, moving the `BANK_RECONCILE` row to the new key (`restoreSaleClearingTx`,
`saleBankClearing.ts`, the routine the sale edit uses). A cleared or reconciled leg that has no such successor makes
the voucher `unverified` ("a repair would drop its clearing"), so it is never repaired. The other families carry
clearing by key and warn in the preview when a cleared or reconciled leg's key would disappear. The run record keeps
the cleared legs as they were (`clearing`), for an undo.

**Apply over a copy of the real year, 1 Dec 2026, before B269** (now refused for Sales on that year; `web/apps/api/integration/replay-check/apply-check.mjs` on the replay tenant
in the throw-away parity database; aggregates only): Purchase 45 match, 6 unverified, nothing to apply. Sales 189
`differs` before; the apply replaced 648 and updated 183 AC_DATA rows; afterwards 189 match, 0 differs. The sales
books' ledger kept 1,020 legs with the same debit and credit totals; the year has no cleared sale leg, and its 476
`BANK_RECONCILE` rows had none on a dead key before or after.

Purchase checks inward `PURCHASE`, `TAG PURCHASE` and `CON PUR` stored `PR_DATA`/`PR_DETL`
through the same pure posting builder as the writer. Purchase Return, Other Purchase,
quotations and B2B/UAE are outside this family.

Purchase reports **unverified**, with no repair target, for incompatible/ambiguous source identities,
serials or amounts; missing masters; tax split or taxable-book incompatibility; linked/partial sale
references outside CON PUR; exact legacy leg 99 or nonzero ROF with lost typed-leg evidence;
unrecorded UPI/outstanding residuals, negative tenders, missing bank/card accounts or incomplete
positional HM/payment legs; unrecoverable day-book labour-rate histories; and observable book,
group, labour, tax/TCS, hallmark or TDS configuration drift. Complete HM debit/credit evidence can
recover a custom charge account; likewise a tax master without `TAX_AC` (the writer then took the request's account) is read from the stored tax leg 06, and without that leg the voucher is unverified, never rebuilt with a fallback account. An account mismatch is conservatively unverified because the
stored rows cannot distinguish an old setting from tampering. TCS uses its saved amount.

Sales checks `SALES` books from the stored `SL_DATA`, `SL_DETL`, `SL_PR_DETL`, `UPI_DATA` and
`SL_ORD_ADJ` rows through `salePostInput`, the builder the sale save posts through. Quotations, Sales Return, Wholesale and
Tour sales are outside this family. Sales reports **unverified**, with no repair target, for a header
or detail shape the builder cannot read (serials, nonfinite amounts, header net or bill total that
disagree with the stored details under the rounding policy, inconsistent tax splits); credit-note,
scheme or outstanding-adjustment settlements; UPI or order-advance rows that disagree with the
header; missing bank/card accounts; and observable item, group, tax rate, customer GST type, card
commission or hallmark-tax drift. Accounts the save takes from the request (a tax code without
`TAX_AC`, a custom hallmark charge account) are read from the stored leg, and refused without it. A save without a
configured account takes the company's own one of the pair (GST or 00085, HMCHRG or 00097, OLDGOLD or 00010; C13).

#### Order Cancel, Sales Order, Wholesale, Wh Sales Return (WP-D2)

Order Cancel, Sales Order and Wholesale read the voucher's stored rows and pass them to the builder
the writer posts with (Order Cancel's writer was changed only to call the extracted builder; its DB
suite is unchanged and green). Wh Sales Return is derived statement by statement from the desktop
routines instead, because the web writer posts differently (plan B42). Every day-book statement of
the four families, and every Order_Ledr leg, keeps only vouchers dated on or after the year's
opening date (`VCH_DATE >= MOp_dt`, YEAR_MAST.OP_DATE); a year without one is unverified.
Sales Order and Wholesale apply since WP-FX11: the as-stored checks of 20 and 21 December 2026 over the real years
found 38 of 42 orders matching and 4 unverified (a scheme settlement), and 37 of 40 and 2 of 2 wholesale vouchers matching
with 3 unverified, none `differs`. The 3 hold the day-book row 13 of an older desktop build (SIGN '-', metal type and fine,
where `Ac_Rojmel.cs:247` writes a money row now); the check names them and a repair leaves them as they are. Order Cancel
applies since 27 December 2026 (6 of 6 desktop vouchers match). Wh Sales Return stays check only (D11): the desktop company
has no `WH RTN` book, so no voucher of it exists to compare.
A voucher dated before the year opens is `unverified`: the desktop's rebuild deletes its postings and does not select it again.
Fixture suites: `accountRefreshOrderCancel`, `accountRefreshSalesOrder`, `accountRefreshWholesale`
(`*.db.test.ts` and `*Tz.db.test.ts`, the API in UTC and Asia/Kolkata).

- **Order Cancel** reads `SL_ORD_ADJ` (`ORDER CANCEL` books). The desktop posts kasar to the literal
  `00042` and leaves out the day-book refund row when `PAID_AC` is `00001`; the web uses slots 2 and
  1 of the cancel book, and those two accounts themselves when the book has no slot at all, as the
  desktop's own book 081 has none (B289; the save does the same). `SR_NO` 0 is the desktop's normal value. A refund to either account is unverified when slot 1 is not `00001`.
  `SL_ORD_ADJ` does not store the kasar account, so a voucher with kasar is
  unverified when slot 2 is unusable or its stored kasar legs name another account. Rows that
  disagree on date, time, hidden number or user, and a refund without `PAID_AC`, are unverified.
- **Sales Order** reads `SL_ORD_DATA`, `SL_PR_DETL` and `UPI_DATA` on `SALES ORDER` and
  `TOUR ORDER` books, the rate-cut leg 11 one-sided as on the desktop (D16). A scheme amount (its
  day-book account is the MEMB ADJUST book's slot 1 at save time, desktop literal `00079`), UPI rows
  that disagree with `UPI_AMT`, a cheque without bank, and old metal whose group has no purchase
  account are unverified.
- **Wholesale** covers `WH SALES`, `RATE CUT`, `BUL WH SALE` and `TOUR SALES` from the
  `RATE_CUT_DATA` header (every ledger leg is a function of it and the book slots) and the stored
  `RATE_CUT_ISU` / `RATE_CUT_REC` lines for the day book. A voucher carrying legs the web does not
  build (silver fine on gold, interest fine, bullion tax, silver amounts, TDS:
  `Ac_Ledr.cs:633-765`) is unverified, as is one whose stored legs name other accounts than the
  book's slots today (a changed slot, an account the request typed, or a damaged row), and one
  on a book whose direction is not `O` (every Wh_Sales_Ledr insert requires it). The web writes no
  `TAX_DATA` for these books, so none is expected; the desktop's `Bul_Sales_GST` stays unchecked.
- **Wh Sales Return** reads `RATE_CUT_DATA` and `RATE_CUT_REC` on `WH RTN` books (kept apart from
  Wholesale by the book filter) and builds the rows of Wh_Sales_Rtn_Ledr (`Ac_Ledr.cs:780-839`) and
  Wh_Sales_Rtn_Rojmel (`Ac_Rojmel.cs:312-335`) itself, slot by slot with the `WH RTN` / `I` join of
  each BOOK_DETL row. A return the web writer saved reports `differs` until B42 is fixed (WP-T4F); a
  return in the desktop's layout reports `match` (fixture in `accountRefreshWholesaleSuite.ts`). A
  header with `SL_TAX_AMT` is unverified (leg 01 adds it, leg 02 does not). The desktop rebuilds no
  GST for it (`MS_UPDATE.cs:2626-2628`).

Replay oracle (G59): `replay-desktop.mjs` now rebuilds Rate Cut vouchers (`rateCutRequest`, the Wh
Sales body on `/rate-cut`) and replays a same-year sales order before the sale that adjusts it
(`orderDependencies`, from the sale's `SL_ORD_ADJ` rows, by year, location, book and number). Not
yet run over the real year (G59 stays open).

Real desktop replay, 28 Nov 2026 (the owner's 2024-25 year, loaded as stored, aggregate results only):

- Purchase: 45 of 51 vouchers match exactly; 6 are unverified by design (4 older ledger numbering, 2 on a book
  that is not a tax-register book; such a voucher is checked since B292). No `differs`.
- Sales: all 189 vouchers post the same money as the builder (the same account, contra account, debit and credit
  on every leg) and their day book and GST register match. Every one is still `differs` because the older desktop
  build that saved that year keyed its ledger legs differently (party 01, revenue 03, tax 04, cash 19/20, …); the
  owner chose the current source's keys, which a repair would write.
- The run found two web-wide gaps, now fixed: every Sales_Ledr / Purc_Ledr leg copies the header's `HD_VCH_NO`
  and `MAIN_USER` (the web wrote `'00000'` and null), and a retired book (`CUR_USE` N) keeps its vouchers, which
  the check now rebuilds as the desktop does.

#### Party Opening (G45)

AcRefresh re-posts every party's opening with AcOp_Ledr from OP_DATA (`MS_UPDATE.cs:2452`, `Ac_Ledr.cs:9-26`): legs
`01`/`02` for OP_AMT with OP_SIGN 'C'/'D', `03`/`04` gold and `05`/`06` silver (IT_TYPE G/S, SIGN '+'/'-', FINE_WT),
keyed CO+LC+YEAR+'000'+'00000'+AC_CODE+DATA_TYPE+type, LD_CODE '00000', BOOK_NAME 'TR_AC_OPBL', dated the day before
the year opens. Every party's opening is book '000' voucher '00000', so this family does not use the voucher match:
it takes one unit per OP_DATA party and data type (shown as `000/<party>/<type>`), builds the legs with the Party
Opening writer's own `openingLegs` (a head whose sign is neither C nor D posts nothing, as the desktop filters), and
compares them with the party's book-'000' AC_DATA legs. A carried opening (DATA_TRFR 'Y') whose legs all carry
'BAL TRFR' (the web's carried-opening marker, `carriedOpening.ts`) is compared under that name.
When the shop changed it (POP-043), the carried legs stand and the 'OPBL CORR' legs are checked against OP_DATA less the
carried legs. Unverified: two OP_DATA
rows for one party and type, a row outside '000'/'00000' or without DATA_TYPE, a carried row with an amount and no legs
(one of nothing needs none, B295), a year with
no opening date. 'TR_AC_OPBL' legs with no OP_DATA row are orphans; the Year-End Close's 'BAL TRFR' legs of non-party
accounts are not this family's. The desktop applies AcOp_Ledr on every refresh. The web posts again only the openings that differ or
have no legs (WP-FX11, after 108 of 108 real openings matched): the party's book-'000' legs are replaced by the ones its
OP_DATA row gives, a clearing mark stays, orphans and unverified openings are left, an opening in a locked period is listed as
locked, and the undo puts the earlier legs back. Fixture suite: `accountRefreshPartyOpening(.db|Tz.db).test.ts`.

#### Purchase Return and Sales Return

**Apply since 27 December 2026 (D11).** The as-stored check of a desktop year with every kind of return left none
unverified: 6 of 7 purchase returns and 10 of 16 sales returns match, and every amount and account is equal. A repair of the
others does what the desktop's own Account button does: it writes the party name into the return line's day-book row, which
the 2025 build left blank (`Ac_Rojmel.cs:590`), and gives one 2020 purchase return the present leg numbers
(`Ac_Ledr.cs:520-529`).

Both families check the vouchers of their own books only: `PURC RETURN` books with `BOOK_INOUT` 'O' in `PR_DATA`
(the inward purchase books stay with Purchase) and `SALES RETURNE` books with `BOOK_INOUT` 'I' in `SL_DATA` (the
`SALES` books stay with Sales). From the stored header and lines they rebuild what the web return writer posts, with
the writer's own builders, and compare. The totals are recomputed with `billTotals` and the return rounding policy
from the stored line nets, discount and tax rate, and must equal the stored header; the Sales Return reads the
return-side amounts from the `RTN_*` columns when the header has them (the desktop's columns, plan item B04) and from
the sale columns when it was saved before B04.

**Sales Return since WP-T2G.** The writer posts SaleReturn_Ledr's pairs (`01`/`02` + `STR(SR_NO)` per line taken back,
`10`/`11` per item given, `12`/`13` tax, `14`-`29` tenders), SaleReturn_RojMel's rows per book type and Sales_Rtn_GST
only on a `BOOK_TYPE` 'T' book (B43, B223), and an exchange (items given in `SL_DETL`, G202) is one voucher. The check
re-derives the settlement with `saleReturnSettlement` (BILL_TOTAL, `TR_SALE_RTN.cs:16381-16429`) from both grids'
stored line nets (serials may have gaps, B291; `TAX_CODE` '0' without tax is no code, B290), so an exchange, a taxed interstate return and a taxed return on book 099 or 199 are checked (the
099/199 and IGST exclusions of `Ac_Tax.cs:183-187` belong to the UAE branch). A discount is now only an older web
return (the desktop return has none) and stays unverified, as does a GST register on a book that is not a tax-invoice
book.

**Purchase Return since B42.** The writer posts Purc_Rtn_Ledr's legs (party `01` Dr `TOT_AMT`; on an `ITM_TYPE` 'A' book
one `STR(SR_NO)+'10'` leg per line to its group's `PURC_AC`, on any other book slot 1 as `11`, or `12` and `13` with slot
4 when `PURC_WITH_LBR` is 'N'; tax `14`; cheque, card, cash and kasar pairs `16`-`23`; round-off `24`; fine legs
`STR(SR_NO)+'26'`, and `'27'` with `TRAD_FINE` 'Y'), each with the header's (or line's) `HD_VCH_NO` and `MAIN_USER`, and
Purc_Rtn_Rojmel's rows `01`-`11`. No leg carries `DISC_AMT`, so a discounted return is short by the discount, as on the
desktop. The check feeds the same builders the stored rows, so a non-'A' book and a discounted return are now checked,
and a return saved in the older web layout (legs 51, 52, ...) reports `differs`. Still unverified: `RATE_UNFIX` 'Y'
(the UAE legs 02-09 and 25), hallmark, TCS and TDS amounts, a card amount without `CARD_AC`, header labour/other totals
the lines do not give, and the drift cases below.

The paragraph below describes the Purchase Return and Sales Return checks before B42 and WP-T2G.

What the stored rows cannot settle is **unverified** and never repaired: the desktop's own leg keys or any other
layout than the writer's positional keys 51-99 (so a desktop-saved return is reported, not re-posted into the web
layout); an exchange sale on the return voucher (amounts on both sides, or `SL_DETL` lines); `RATE_UNFIX` 'Y';
hallmark, TCS, TDS or a typed round-off; for Purchase Return a book whose `ITM_TYPE` is not 'A' (Purc_Rtn_Ledr posts slot 1 there, `Ac_Ledr.cs:522-527`, the web writer the group accounts); a bill discount (Purc_Rtn_GST and Sales_Rtn_GST write the GST register
before discount with their own discount row, `Ac_Tax.cs:233-244` and `:187-199`, the web writers after it; B42, B43,
B128); for Sales Return a taxed interstate return (its IGST row takes `TOT_AMT` from the sale side, `:183`) or a taxed
return on book 099/199 (excluded from some rows only, `:183-199`); a GST register on a book that is not a tax-invoice book (Purc_Rtn_GST and
Sales_Rtn_GST post only for `BOOK_TYPE` 'T', `Ac_Tax.cs:229-246` and `:183-201`; the tax leg and its day-book row are
posted on every book, so a taxed voucher there without a register is checked, Purchase too: B292); a tax master without `TAX_AC` (the
writer then took the request's account); negative tenders, an outstanding that disagrees with the tender, a missing
bank account; stored totals that disagree with the lines; and a changed group account, book short name, item metal
or name, which shows as an account or layout difference on a row both sides share.

These checks compare each return with what the **web return writer** posts; at that time a `match` was not a desktop match. B42 and B43 gave the writers the desktop's layout since.

Coverage limitation: enumeration follows **current** BOOK_DATA membership. A book moved out of
these families (or out of inward direction) is not covered; a clean summary is not proof that such
books were checked. Source/posting book-name disagreement inside enumerated books is refused.
There are no save-time configuration snapshots: complete deletion of postings can erase evidence
of historical settings or request-only overrides. Expected rows use current configuration for the
supported subset, so a Purchase or Sales voucher whose postings are all gone is re-posted with today's
settings; the preview lists it as `missing`, separately from `differs`, for review before Apply. No stock,
tag, lot or sale source is changed by checking.

The expected postings are derived from the stored `CONTRA_DATA` rows as they are, the way the desktop's builders read them, not re-gridded through the form. `REMARK_DATA` (rebuilt by the desktop's `Vch_Remark`, `MS_UPDATE.cs:2370-2373`) has its own button, Remarks. The classification preview above stays on the Account button; the family checks are picked on the Account preview's "Account check and repair" panel. Purchase reads the persisted purchase header and details.

#### Cash/Bank

One family covers every TR_CASH book: `CASH REC`, `CASH PAY`, `BANK REC`, `BANK PAY` and the web's generic `RECEIPT` / `PAYMENT` books. The desktop rebuilds them from `CASH_DATA` alone (`MS_UPDATE.cs:2470-2476`), Cash_Ledr / Cash_Rojmel for the cash books and Bank_Ledr / Bank_Rojmel for the bank books, joining `BOOK_DETL` slot 1 (cash or bank), slot 2 (kasar) and slot 3 (bank charges). The web passes the stored `CASH_DATA` rows (amount, kasar, charges, narration, cheque number, clearing date, serial) unchanged to `cashBankPostInput`, the same builder `writeCashVoucherTx` posts with; the settlement account is `REC_AC_CODE` when the writer kept it, else slot 1. The card / UPI detail rows (`CARD_DATA`, `UPI_DATA`) carry no posting, so the `cashBankCardUpi` flag does not change the check; vouchers saved with it on still check clean after it is turned off.

What `CASH_DATA` does not record is never guessed:

- A generic book takes every mode. A voucher settled to slot 1 is cash; card / UPI rows or bank charges prove bank; a voucher naming another account may be either, so the check accepts it if its postings equal the bank posting (as the voucher reopens) or the cash one, and otherwise lists it `unverified`.
- A kasar account the API named instead of slot 2 is offered the same way, read from the voucher's own kasar legs. A kasar account that is also the voucher's party, settlement or charges account cannot be told apart from those legs: `unverified` ("kasar account cannot be told apart").
- Book settings are read at check time, but a voucher is never re-posted into settings it was not saved with. The settlement and charges accounts, short name and MAIN_BOOK the voucher actually posted with are read from its own legs (by their `LEDR_KEY` tails); when they are not today's, the voucher is `unverified` with "book configuration changed since save (…)", whether or not its postings are otherwise intact. A kept `REC_AC_CODE` that is now the book's slot 1 proves the same (the writer keeps it only when it is not slot 1).
- Rows another screen wrote into a receipt book (Bill to Bill, Batch Receipt: no `ENTRY_TYPE 'C'` or hidden number), rows that disagree on the voucher identity, repeated serials, a bank row without a clearing date and charges in a cash book are `unverified`.
- Payments the web kept in `PAY_DATA` before payments moved to `CASH_DATA` are listed `unverified`, not as orphans.

Which rows qualify for repair: every voucher whose `CASH_DATA` rows carry `ENTRY_TYPE 'C'` and a hidden number. That includes desktop-shaped rows (blank `REC_AC_CODE`, settled to slot 1) and receipts and payments the web saved with older writer code (between commits `ca32023f` and `f43e0a1f`). If such an older voucher's postings differ from today's builder, the apply re-posts it into today's shape with the same accounts (settlement, kasar and charges as the voucher posted them); the replaced rows stay in the run record.

Apply is enabled. Every write-set fixture checks clean (`accountRefreshCashBank.db.test.ts`, `accountRefreshCashBankTz.db.test.ts` under Asia/Kolkata), and on 28 Nov 2026 the check ran over the real desktop year twice: once over the 289 cash and bank vouchers replayed through the web writers (289 match), and once over the same 289 vouchers loaded exactly as the desktop stored them (289 match). The second run first showed 40 vouchers differing only in leading or trailing spaces of `IT_DESC` / `AC_NAME`, which the desktop keeps and the web trims; text that differs only in those spaces is now compared equal for every family, so such a voucher is not rewritten.

Bank reconciliation writes only `AC_DATA.CLR_DATE` (`bankRecon.ts`), which the check ignores and the apply carries by `LEDR_KEY`, including a cleared mark removed (NULL). A bank leg's ledger date is the row's clearing date, so a changed `CASH_DATA.CLR_DATE` re-dates the leg and changes its key-stable row only; a cleared leg whose key the voucher no longer posts is warned about in the preview and in the run record. `BANK_RECONCILE` is not touched.

### Stock: check of every Lite voucher type (WP-D3, WP-D3F; G47, G109)

The desktop's Stock button (`MS_UPDATE.cs:2671-3047`) first CORRECTS fields of the voucher lines with 51 `UPDATE` statements (:2695-2898), then `StockRefresh()` (:2852-3047) deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA for the company and location and rebuilds them through **74 `Ac_Stock` builders** (25 for lot and stone records, 49 for MAIN_STOCK); six more `UPDATE`s touch the rebuilt stock rows (:2826, :2829, :2830, :2840, :2841, :3047). The web does not copy the wipe. **The check reads every builder of a voucher type the Lite edition makes, makes the desktop's corrections first, compares per area, writes nothing, and names on every result what it does not check** (`stockRefresh.ts`, `stockRefreshSpecs.ts`, `stockRefreshDerivedSpecs.ts`, `stockRefreshCorrections.ts`, `stockRefreshCoverage.ts`, `stockRefreshLite.ts`; the cell comparison is `stockRefreshCells.ts`, the operator's wording `stockRefreshWords.ts` and the registered operation `stockRefreshOperation.ts`):

1. **The Lite voucher types**, from the desktop's own dispatch: each Lite menu that writes stock opens its form through `CurBookHelp(<MAIN_BOOK>)` (`MDI_FORM.cs`), which offers exactly the books of that `MAIN_BOOK` (`DC_Main.cs:1489-1500`): OPSTK (`MDI_FORM.cs:7700`), PURCHASE (:7865), PURC RETURN (:7893), SALES (:7918), SALES RETURNE (:7966), SALES ORDER (:7992), WH SALES (:8040), APR ISU (:8300), APR RTN (:8312), TAG GEN (:8574), TAG CANCEL (:8585), STOCK ADJUST (:8616), ORDER CANCEL (:8628), and the Item Opening lines, which take no book (:7690). Data Import (Lite Soft) and Balance TrFr write the same Item Opening rows and tags of book `000`. `stockRefreshCoverage.test.ts` proves each line, and that each menu is one of the 49 Lite menus.
2. **The builders.** 27 of the 74 read a voucher type of the twelve areas and are checked: the 13 MAIN_STOCK builders of WP-D3, the company-type-P branch of `Sale_Stk` (`Ac_Stock.cs:104-110`, a type a web company can be given), and 14 lot and stone builders (`PrKr_Lot` :625, `TagGen_Lot` :639, `StkAdj_Lot` :645; `Dm_Itm_Opbl_Detl` :737, `Dm_Tag_Detl` :743, `Dm_PrRtn_Detl` :777, `Dm_Purc_Detl` :783-785, `Dm_Sale_Detl` :801, `Dm_Sale_Return_Detl` :807-809, `Dm_Tag_Cancel_Detl` :827, `Dm_Wh_Tour_Sale_Detl` :860, `Dm_Wh_Rtn_Sale_Detl` :866, `Dm_Vp_Sale_Sale_Detl` :872, `Dm_Apr_Trfr_Detl` :890-892). The other **47 build voucher types the Lite edition does not make** and are listed as not checked, with their desktop lines in the payload (`stockCoverage().notLite`): karigar issue and receipt, tag weight change, labour, old item sales, loans, dhiran, consignment, stock in and out, e-invoice, job work, tag split, melting, counter transfer, fine purchase and sale, manufacturing, bill-to-bill, tour issue and return, lot-tracked items, item sales and purchase, the fan builders, and the stone and lot builders of those (DM_KR_DATA is filled by karigar builders only). The one statement of a checked builder left out is `PrKr_Lot` :627 (karigar receipt lots). The test proves both directions from `Ac_Stock.cs`: every INSERT of a checked builder is a statement of the check or that one, and no builder listed as not checked reads a Lite book, a book of a stock area or a Lite table.
3. **The statements** (51: 34 MAIN_STOCK, 3 LOT_DETL, 14 DM_DATA) carry the desktop's SELECT list verbatim in the order of the statement's own INSERT column list; `stockRefreshSpecs.test.ts` re-reads `Ac_Stock.cs` and proves the target table and its columns, the source table, books, in/out, the extra conditions of the lot and stone statements and every expression, except the documented dialect slots (T-SQL `IIF`/`FORMAT`/`SUBSTRING`, a blank book data type of a stock row reads as `A`, a missing number is the desktop's default 0, a column the desktop leaves unqualified is qualified with the one joined table that has it, which the test checks against the schema).
4. **The corrections the desktop makes first** (`CORRECTIONS`, all 57 `UPDATE`s of the button, proved complete): 21 are made by the check to the lines it reads, never in the database: the fine weight of a tag with a touch and no fine and of its return lines (:2695, :2697), a blank tag number (:2705), the karigar weights of a tag (:2715, :2721), the karigar fine of a sale or wholesale line from its tag (:2726, :2728), a blank tag data type (:2746), blank or short tag numbers of approval and tag cancel lines (:2749, :2751, :2752), the serial of a line whose stock row has serial 0 (:2781-2783, :2785), the tag weights of a sale line in stock view New (:2809, :2811), a blank table code of a sale line (:2896), and after the rebuild a NULL size and design number (:2829, :2830) and a blank table code of a stock row (:3047). Where the desktop's result is not set by the line itself it is not guessed: a tag that shares its tag and serial with another tag row, two tags with another karigar fine, a tag serial of 0 the desktop renumbers (:2760, :2761, :2898), a generated tag lot whose product or item type it refills (:2765), and approvals while tagged tour returns exist (:2797, :2801) make the voucher `unverified` with the reason (plain words) and the desktop lines (`desktop`, payload only). The others change no stock row (tag serial text, issue flags), touch only rows of non-Lite voucher types (labour, karigar, tour issue and return), run only in the Advance and Enterprise editions (the data-type corrections :2732-2742, :2826) or for one customer's registration (:2817, :2840, :2841, :2883), or are never executed (:2892). A cross-company effect of the desktop text is not ported: the corrections read only the session's tenant and company.
5. The check runs each statement as a read-only SELECT over the lines as corrected, casts every value to the column type of its table, and compares the built rows with the stored MAIN_STOCK, DM_DATA and LOT_DETL rows of the area's books by voucher and by row key (`SR_NO/ISR_NO`; `DM_DATA MAIN_SRNO/SR_NO/ISR_NO`; `LOT_DETL SR_NO`), only on the columns the desktop's INSERT writes. A stored lot or stone row of a book with no builder for it is a row the desktop would delete and not build again: it is listed as extra.
6. Each voucher gets a status: `match`, `minor` (the same figures, but a cell is empty where the desktop writes 0, blank or its default for a blank (`001`, `N`, `A`), or the entry time differs: the desktop would rewrite the row), `differs` (rows changed, missing or extra, with both values and the table), `missing`, `orphan` (never deleted) or `unverified`. The screen shows the counts per area and, on request, the vouchers that need attention a page at a time (`GET /utilities/data-refresh/stock/:area/vouchers`), naming stock, stone and lot rows.

| Area | Desktop builders (`Ac_Stock.cs`) | Source tables |
|---|---|---|
| Sales | `Sale_Stk` (:107-130), `Dm_Sale_Detl` (:801) | SL_DETL, SL_PR_DETL, SL_IDTL |
| Sales Return | `SaleReturn_Stk` (:246-248), `Dm_Sale_Return_Detl` (:807-809) | SL_DETL, SL_DETL_RTN, SL_IDTL, BAR_IDTL |
| Wholesale | `Wh_Sale_Stk` (:154-172), `Dm_Wh_Tour_Sale_Detl` (:860), `Dm_Vp_Sale_Sale_Detl` (:872) | RATE_CUT_ISU, RATE_CUT_REC, SL_IDTL |
| Wholesale Return | `Wh_Sale_Rtn_Stk` (:184-186), `Dm_Wh_Rtn_Sale_Detl` (:866) | RATE_CUT_REC, SL_IDTL |
| Sales Order | `Order_Stk` (:93-95) | SL_PR_DETL, SL_ORD_DETL |
| Order Cancel | `Ord_Adj_Stk` (:617-619) | BAR_CAN_DETL, BAR_DETL |
| Purchase | `Purc_Stk` (:141-143), `Dm_Purc_Detl` (:783-785), `PrKr_Lot` (:625) | PR_DETL, BAR_DETL, BAR_IDTL |
| Purchase Return | `Purc_Rtn_Stk` (:332), `Dm_PrRtn_Detl` (:777) | PR_DETL |
| Approval | `Apr_Isu_Stk`, `Apr_Rtn_Stk` (:69, :82), `Dm_Apr_Trfr_Detl` (:890-892) | APR_DETL, APR_IDTL |
| Tag Opening | `Tag_Opbl_Stk` (:29-33), `Dm_Tag_Detl` (:743), `TagGen_Lot` (:639) | BAR_DETL, BAR_IDTL |
| Tag Cancel and Stock Adjust | `Tag_Can_Stk` (:55-57), `Dm_Tag_Cancel_Detl` (:827), `StkAdj_Lot` (:645) | BAR_CAN_DETL, BAR_CAN_IDTL |
| Item Opening | `Itm_Opbl_Stk` (:16-18), `Dm_Itm_Opbl_Detl` (:737) | ITM_OPBL |

What the desktop branches on, and what the check does:

- `CO_SET.STOCK_RPT_TYPE` (`MsStockRptView`, :112-113): `NEW` takes a sale's weights from the tag (`TAG_GWT`, `TAG_NWT`), anything else the line's; the installed default is `OLD` (`Ac_Image.cs:7333`).
- `CO_SET_NEW.SL_TAG_WT_DIFF = 'Y'` (`MsSlAndTagWtDiff`, :125): the tag-weight difference rows. `CO_SET_NEW.OLD_GOLD_TYPE = 'G'` (`MsOldGoldType`, :146-153): an old-metal wholesale line posts its gross weight as net.
- `CO_MAST.CO_TYPE = 'P'` (`MCo_Type`, :104): a sale posts its line out as the item's account item with no tag, and its old metal with no cost (:107, :109), and none of the general rows.
- The random-tag setting (`MsRendomTag`): the web has none, which the desktop reads as `N` (`MS_OPNCOMP.cs:1288-1290`), so the blank-tag correction (:2705) runs.
- Never guess: a year with no opening date is not checked for Sales Order, Approval and Item Opening (they read `MOp_dt`). An Item Opening line carried from the previous year by Balance TrFr (`ITM_OPBL.CARRIED_FROM`) is left out, because the web keeps no stock or stone rows for it (adaptation "New-year opening stock"); a voucher of carried lines only is `unverified`. Book `000` holds Item Opening's rows next to tags: its `ITM OPBL` stock rows and `ITOBL` stone rows belong to Item Opening, never to Tag Opening. The vendor-registration branches (`SSRegSrNo`) take the general branch.
- Comparison: no tolerance that hides a difference; text compares without trailing spaces; `ITM_DISC` (a text column holding a sum) compares as a number; a different or blank `ENTRY_TIME` is `minor` (plan B131).
- The date-window mode (`CUR_DAY_POSTING = 'Y'`, :2852-2862) is not used: the check always covers the whole year.

Proof: the hand-derived cases of `stockRefreshLite.db.test.ts` (UTC and Asia/Kolkata) build every stone and lot statement and every correction the check makes or marks from source rows, against rows derived by hand from `Ac_Stock.cs` and `MS_UPDATE.cs`; the Sales and Purchase cases of `stockRefresh.db.test.ts` hand-derive their MAIN_STOCK rows (with the company-type-P branch). The stock rows of a sale saved through `createSale` (plain, cash, unfixed rate) are the desktop's in every cell, `ENTRY_TIME` included, so each is a `match`; a sale with old gold and a purchase saved with `WITH_STOCK = 'Y'` differ only in the blank a desktop Stock Refresh fills: the table code of a row written without one, which a refresh makes `001` (:3047). A sale with a header discount `differs` in `ITM_DISC`, as a desktop-saved one does (U25): the desktop save posts the stock (`TR_SALE.cs:16127`) before it spreads the discount into `SL_DETL.IT_DISC_AMT` (:16166-16193), so the saved row holds the line's own `DISC_AMT`, while the refresh's Sale_Stk stores `IT_DISC_AMT + DISC_AMT` (`Ac_Stock.cs:114`); the apply writes the refresh's figure (`stockRefreshWriters.db.test.ts`, API process in UTC and in Asia/Kolkata on a fixed clock). Each of the other ten areas has its own fixture (`web/apps/api/test/support/stockRefreshAreasSuite.ts`, run by the same two files): source lines with a distinct value in every column, and every MAIN_STOCK row of every statement of the area (28 rows from the 24 statements, all 49 columns) written out by hand from its `Ac_Stock.cs` line, with the date filters of the advances and approvals, a tag number the desktop shortens to `N` (:2752), the old-gold net of a wholesale receipt and the tag-weight difference rows. **Findings** the check made about the web writers (plan): a purchase line saved with a blank With Stock cell stores NULL where the desktop writes `Y` (`TR_PURC.cs:13151-13167`), so the web posts a stock row the desktop builder would not (B130); on a purchase the web left `ITM_LOT` and `ITM_DISC` empty (U25; both now written as Purc_Stk writes them, `ITM_DISC` 0 at `Ac_Stock.cs:140`). The web writers left `ENTRY_TIME` empty until the posting layer gave every stock row its voucher's time, as the builders copy `A.VCH_TIME` (B131, `web/apps/api/src/modules/shared/stockEntryTime.ts`).

### Stock: repair one area at a time (WP-D5, G47)

`stockRefreshApply.ts` registers one operation per area (`data-refresh-stock-<area>`), shown under the check as **Stock repair by area**; it previews the area's check and, when its apply is on, rebuilds in the framework's one transaction (advisory lock, preview hash, reason, typed confirmation, password, backup of the last 24 hours; risk `danger`) only the vouchers listed `differs`, `missing` or `minor`, exactly as the desktop's Stock button leaves them:

1. **The corrections first** (`MS_UPDATE.cs:2695-2896`): the 21 corrections the check makes in memory (`applied` in `stockRefreshCorrections.ts`, columns from `correctedColumnsOf`) are written to the rebuilt vouchers' own source lines, from the same corrected sub-select the built rows come from, all of them before any stock row is touched, because :2771-2785 read the stored stock rows.
2. **The rows**: the voucher's stored MAIN_STOCK, DM_DATA and LOT_DETL rows of the area are deleted and the builders' rows inserted with exactly the columns of the desktop's INSERT; a column the INSERT leaves out (`GRID_SCROLL`, `ITM_COLOR`, `OTH_FINE`) takes the table default, as after a desktop refresh.

Never changed: `match` and `unverified` vouchers and `orphan` rows (the desktop's wipe drops orphans; the web lists them). A voucher in a locked period refuses the whole apply (`period-locked`). When a stock row to be replaced is an out row with serial 0 that a line of a voucher outside the rebuild takes its serial from (:2771-2785), the desktop's result cannot be reproduced one area at a time and the whole apply is refused (`depends-on-other-vouchers`), never guessed. DM_KR_DATA is filled only by karigar builders, which no Lite voucher reaches, so there is nothing to rebuild there. The run is recorded with the replaced rows and line values, and can be undone (below).

**Apply is off for every area** (`STOCK_REFRESH_VERIFIED` is empty): D11 allows an area's apply only after its fixtures check clean (they do: `stockRefreshAreasSuite`, `stockRefreshLiteSuite`, `stockRefreshApplySuite`) **and** a replay of the real year shows no `differs`; the replay needs the owner's desktop database on the Windows machine. Until then each area previews and says so. `stockRefreshApply.db.test.ts` (UTC and Asia/Kolkata) switches Sales and Tag Opening on to prove the apply: a sale with a wrong weight, a missing row and an extra row ends with exactly the `Sale_Stk` rows written out by hand (`Ac_Stock.cs:114`, :116, MS_UPDATE.cs:3047), a matching sale, an orphan row and another tenant's rows untouched, the run recorded, and a second preview clean; a sale line with a blank table code gets `001` (:2896); a tag with a touch and no fine gets its fine (:2695) and its opening stock row the `Tag_Opbl_Stk` row (:29); a locked period changes nothing; an undo puts back the exact rows and line, once, and is refused after the rebuilt row was edited.

### Field Update: implemented (two repairs)

Of the 520 writes in `btnFildUpdate_Click` (`MS_UPDATE.cs:3958-8807`), two repair web data: `AC_MAST.AC_MAIN_GR` re-aligned to its `AC_GROUP` (`MS_UPDATE.cs:7214`) and a blank `AC_MAST.DEFAULTER_AC` set to `N` (`MS_UPDATE.cs:8608`). The preview reports the row count and up to 20 account codes; Apply runs both in one transaction with an audit row, scoped to the tenant and company, and a second run changes nothing. When nothing differs the screen says "No records need adjustment." The other statements are anomaly queries that must return no rows on web data (tested) or desktop migration-loader work; see `orchestration/work/WP-24/field-update.md`.

### Old Field: checked against the data (WP-D3, WP-D3F; G48, G109)

`btnFildUpdate2_Click` (`MS_UPDATE.cs:9412-32332`) is the desktop's upgrade script for an old database: 1,768 statements run one after another with no preview, transaction or row count, ending in "Old Field Is Update ok....Please Re open Software" (:16362). WP-D3 sorted every one by its verb and table (`orchestration/work/WP-D3/old-field-statements.jsonl`, `classify-old-field.py`, pinned by `dataRefreshOldField.test.ts`):

| Class | Statements | Meaning | Checked against the web? |
|---|---|---|---|
| `structure` | 866 | `ALTER TABLE`, `CREATE TABLE`, indexes: the web's migrations own the structure | Not a data repair |
| `read` | 9 | `SELECT`s that drive the statements around them | Not a data repair |
| `seed` | 466 | Inserts and changes of the desktop's own catalogue, menu, rights, print, column and book rows | The web has its own seeds; the two lists were not compared |
| `seed-master` | 14 | Starting accounts, items, products and taxes the desktop adds to an old database | **Scanned**: is the row missing in the company |
| `b-book` | 186 | `UPDATE` of a book's metadata | **Scanned** |
| `b-null` | 180 | `UPDATE t SET c = default WHERE c IS NULL`: the back-fill after the desktop added column `c` | **Scanned** (owner question: may web rows hold the empty values? default no, so a row found is a finding) |
| `b-fix` | 44 | Other corrections of rows an older version wrote | **Scanned** |
| `a-done` | 2 | The same statement as Field Update's: `AC_MAIN_GR` (:26201 = :7214) and `DEFAULTER_AC` (:27677 = :8608), which the web applies on this screen and can undo | **Scanned**, and repaired by Field Update |
| `a-admin` | 1 | `CASH_DATA.CLR_DATE` default (:21551) | **Scanned**; the Lite writers never leave it empty (below) |

**The scan** (`oldFieldScan.ts`, `oldFieldStatements.ts`, `oldFieldOperation.ts`): the 427 statements that change or add business rows are kept as the desktop runs them (the values it splices in named `{CO}`, `{LC}`, `{YEAR}`, `{OPENING}`; `oldFieldScan.test.ts` proves each is the text at its line and the list is exactly those classes). A small parser reads each T-SQL statement; nothing is spliced: identifiers must be columns of the web table, literals are quoted again and the spliced values are bound. Each statement then counts, read-only, the rows of the session's tenant and company it would change: an `UPDATE` the rows its `WHERE` selects whose `SET` values they do not already hold; an `UPDATE ... FROM` the rows that have such a partner row; an `INSERT` of a starting row 1 when the company has no row of its key. Text compares as SQL Server compares it, without trailing blanks, and a text compared with a number compares as a number. Outcomes: rows to change, nothing to change, a table or column the web does not have (nothing to change there), a statement SQL Server refuses as well (:23431 lacks a comma, so it changes nothing on the desktop either), a starting row of another fixed company, or not read (never: `oldFieldScan.db.test.ts` reads all 427 against the schema, each under its own savepoint). The screen lists the records that would change, in plain words (for example "Wholesale lines: 3 row(s), empty values the desktop fills in"); nothing is changed and nothing is recorded. The scan covers the session's company only; the desktop's statements mostly have no company filter, a reach the web never has.

**Clearing date** (:21551, `UPDATE CASH_DATA SET CLR_DATE = VCH_DATE WHERE CLR_DATE Is NULL`): the Lite Cash Received, Cash Payment, Bank Received and Bank Payment screens write the voucher date for an empty clearing cell, as the desktop does (`TR_CASH.cs:3022-3029`; `cashBank.ts`), so they never leave it empty; `oldFieldScan.db.test.ts` saves cash and bank receipts and payments, single and multi-line, without a clearing date and finds none empty. Rows another screen or an import left empty are counted by the scan and named on the screen; an administrator fills them with `ledger-normalise` in Data Repair.

**Verdicts and a new company (WP-D6, G48).** Each of the 424 data statements and the three repairs carries a verdict in `old-field-statements.jsonl` (`verdict`, `basis`, `evidence`): *implemented* (by which web code), *not-needed* (the web writer, schema default, later statement, role account or reader that makes it so) or *desktop-noop* (SQL Server refuses it, it is gated to named registration serials or manufacturing types, or it sets NULL where NULL is); `oldFieldVerdicts.test.ts` fails on a statement without one and checks what each verdict claims of the source. A web company is not upgraded from an older version, so provisioning runs the 174 statements implemented by provisioning once, in the desktop's order, on the books, item groups, balance groups and accounts it has just created (`oldFieldProvision.ts`, rows above the row-id marks taken before the pass; an operator's rows and a company provisioned again are never touched). With TDS 25, CO_MAST.ALTER_YEAR and the Labour book's slot 1 also seeded as the desktop holds them, `oldFieldFresh.db.test.ts` shows a freshly provisioned company gives no statement anything to change except where its verdict says why (a superseded or gated statement, a slot or account the web names by role, the Last Visit placeholder and PF account left out on purpose, and :19646 left open: the purchase hallmark-expense account).

### Undo of an applied run (WP-D3, G48)

The desktop has no undo (`btnStock_Click`, `btnAc_Click` and `btnFildUpdate2_Click` write and report only; `MS_UPDATE.cs:2334-3047`, :9412-32332). The web's repairs keep the rows they replaced (`data_repair_run.before_rows`), so an applied Account repair, Stock repair (WP-D5: the voucher's stock, stone and lot rows and the corrected line values), Approval Adj or Field Update run can be put back from the History list (`POST /utilities/data-refresh/runs/:runId/undo`, Print right; strict request schema, 400 `invalid-request` with field paths, 403/404/409/422 for refusals):

- **Exactly**: a voucher's ledger, day-book and GST rows are deleted and the replaced rows inserted with their original row ids; Approval Adj's `ISU_REC` and `APR_ISU` flags and Field Update's `AC_MAIN_GR` and `DEFAULTER_AC` are set back, a value that was NULL as NULL.
- **Within the session's own company, location and year**: the run is looked up by all three, so a run of another location or year is "not found", as one of another tenant is, and the History offers Undo only for runs of the session's scope.
- **No enabled apply is irreversible**: an operation with an undo adapter that changes rows but leaves nothing for it is refused and rolled back (`not-reversible`), and `dataRefreshUndoCoverage.test.ts` fails when an operation of the screen that can change a row has no adapter.
- **Refused as a whole when anything changed since**: the apply fingerprints the rows it wrote in its own transaction (`after_marks`); an undo restores a voucher only if its rows still carry that fingerprint, so a voucher saved, edited or reconciled afterwards is never overwritten, and an Approval flag changed afterwards stops the undo. Nothing is half-undone.
- **Same authority as the apply**: an Account undo needs the reason, the typed confirmation (`undo <the apply's confirmation>`), the operator's password and a backup of the last 24 hours; Approval Adj, which needs none to apply, needs none to undo. The period lock is checked.
- **Append-only**: the undo is a new run (state `undone`, `undoes_run_id`); the applied run is never edited, a run is undone once (unique index), and the immutability trigger now protects `undone` runs too (migration `20261201130000_data_repair_undo`).
- **Applying again**: the number of undone runs of the operation is part of the preview hash, so after an undo the same repair previews with a new hash and applies normally; a replay of the undone apply is refused as stale.
- Image Data writes no row, so it has nothing to undo.

### Approval Adj: implemented

For the selected tenant, company, location and year, Approval Adj sets each `APR_DETL` `BOOK_NAME='APR ISU'` row's final `ISU_REC` to `Y` exactly when a matching consumed row exists, otherwise `N`. The consumed sources are:

- `APR_DETL`, `BOOK_NAME='APR RTN'`;
- `SL_DETL`, `BOOK_NAME='SALES'`;
- `RATE_CUT_ISU`, `BOOK_NAME='WH SALES'`;
- `RATE_CUT_ISU`, `BOOK_NAME='RATE CUT'`.

Every source requires non-empty `ISU_NO`. Matching is source `ISU_YRCD/ISU_DBCD/ISU_NO/ISU_SRNO` to issue `CO_YEAR/CO_BOOK/VCH_NO/OLD_SRNO`, as in `MS_UPDATE.cs:8815-8817`. The three text identities use right-trimmed equality to preserve SQL Server varchar trailing-space behavior without accepting leading-space changes; the numeric serial remains an exact comparison.

The operation then sets `BAR_DETL.APR_ISU='Y'` only for a tag/serial matching an unconsumed APR ISU row; every other in-scope tag becomes `N` (`MS_UPDATE.cs:8818-8820`). Unlike the desktop's final cross-location-weak update, the web includes tenant, company, location and year containment. Apply writes only `APR_DETL.ISU_REC` and `BAR_DETL.APR_ISU` and returns `Approval Refersh Process Complete.` (`MS_UPDATE.cs:8821`).

The database fixture covers five issue rows consumed by APR RTN, SALES, WH SALES, RATE CUT, and no source; trailing-padded year, book and voucher references for all four valid source families; a leading-space distractor; opposite starting flags; invalid book, blank reference, wrong location, wrong year, wrong company, and second-tenant sentinels; complete row snapshots; audit; clean second preview; replay deduplication; and rollback when a fault is injected between the APR and BAR updates.

### Image Data: verified no-op (D-REF-3 class b)

Every statement of the desktop handler is schema work in a side database: it creates NextImage when its file is missing, creates `TAG_IMAGE_DATA` (key CO_CODE, LC_CODE, TAG_NO, VCH_SRNO, IMAGE_TYPE) and adds the `MOB_IMAGE`, `IMG_IMPORT` and `CONV_IMAGE` columns, then defaults the two flags to `N` (`MS_UPDATE.cs:8825-9038`). It copies no image bytes and touches no business row. The web keeps tag image metadata in the committed, tenant-scoped `TAG_IMAGE_DATA` and the bytes in `ENTITY_IMAGE`; its schema belongs to the migrations and runtime DDL is forbidden. The preview verifies that the committed table has the key columns the desktop creates and reports no row change ("No records need adjustment", the desktop's own outcome on a current database). Apply is accepted and audited and writes nothing.

## Compatibility and remaining work

`/utilities/data-repair` remains the advanced operation/history console. Preview-only operations publish neutral authority metadata: no confirmation, reason, reauthentication or backup requirement. Both consoles independently gate Apply and authority inputs on `applyAvailable`, and direct API calls are refused with `code: preview-only` before a transaction starts.

Field Update is classified statement by statement (WP-24); Old Field is sorted statement by statement (WP-D3) and its 427 data statements are checked against the data (WP-D3F). Account check-and-repair is extended family by family (WP-D1: Purchase Return and Sales Return; WP-D2 and WP-FX11: sales order, wholesale and party opening apply, order cancel and wholesale return check only). Stock is checked for every Lite voucher type and not applied (above, plan G47 and G109; Apply waits for a real-year replay, D11). No current record claims FULL, accepted, verified desktop parity, or a non-zero desktop match.
