# Data Refresh

## Milestone state

Company → Data Refresh remains **PARTIAL**. PR-1 exposes the six operator-visible `MS_UPDATE` actions in desktop tab order and implements Approval Adj as a complete writer; Account adds check-and-repair for the Contra, Fine Jv, Cash/Bank, Purchase and Sales families and a check for Purchase Return and Sales Return (below). WP-D3 adds a **partial Stock check by area** (MAIN_STOCK, twelve areas, 13 of the desktop's 74 builders; it names what it does not check and writes nothing), the statement-by-statement **Old Field sorting** (424 of its statements are reported as not checked against the data), and **undo of an applied run** (Account families, Approval Adj and Field Update); every text the operator reads on the Data Refresh and Data Backup screens is plain wording (U103). Desktop-match coverage remains 0% because no case has run on the original Windows desktop.

The web deliberately uses preview-first, audited, idempotent execution. A preview of a repair writes no business row, but it appends a `data_repair_run` audit row, so it is not literally read-only. The two pure checks (Stock, Old Field) have nothing to apply, so their preview records nothing: they are read over `GET /utilities/data-refresh/checks/:id`, which is not an audited mutation either, and leave every row of the tenant as it was. Apply re-derives the candidate set under the repair lock and writes the business changes plus the applied audit record in one transaction.

## Operator surface

The screen shows exactly these actions:

1. Account
2. Stock
3. Field Update
4. Approval Adj
5. Image Data
6. Old Field

This order follows the controls' desktop declaration and tab order (`MS_UPDATE.cs:1371-1504,1606-1615`). After an asynchronous preview, focus moves to the preview heading without adding that heading to the native tab order; after a successful apply removes the preview panel, focus returns to the operation that started it. The screen never prints a source file, a line number, a table name or a builder name: those stay in the API payload (`desktopSource`) and in this handbook, and `dataRefreshPage.test.ts` guards it. Ctrl+O reveals eleven vendor controls and conditionally Scheme Data on the desktop (`MS_UPDATE.cs:2275-2301`); none is exposed on the web. Mfg Refresh is edition/setting controlled (`MS_UPDATE.cs:2178-2183`) and is also absent.

Account and Stock locally check `UserPrint` and answer `You Have No Print Rights.....` (`MS_UPDATE.cs:2334-2342,2671-2679`). Approval Adj and Image Data do not contain that local check (`MS_UPDATE.cs:8809-9038`). The owner chose one consistent Data Refresh Print boundary for all six web actions. The screen therefore reads `USER_SET.SUB_MENU = 'Data Refresh'` (`MS_UPDATE.cs:2042-2050`): the six actions run through `GET /utilities/data-refresh/operations`, `POST /utilities/data-refresh/:id/preview`, `POST /utilities/data-refresh/:id/apply` and `GET /utilities/data-refresh/runs`, which need the caption's View and Print rights and answer `You Have No Print Rights.....` without them. These routes run the same registered repairs as the advanced Data Repair console, narrowed to the six; the advanced console (`/utilities/data-repair/*`) stays administrator-only (G225).

## Operation classifications

### Account: preview-only

The preview identifies the independently safe prefix of the desktop action:

- blank `BOOK_DATA.DATA_TYPE` and `BOOK_DETL.DATA_TYPE` values;
- `CASH_DATA.CLR_DATE IS NULL` where a voucher date exists;
- the scoped `BANK_RECONCILE` replacement derived from ledger rows in account groups 02, 22 and 23.

The Account preview hash binds one complete, deterministically ordered candidate query rather than aggregate counts: scoped book and voucher business keys, physical row identities, stored values, expected values, and both the current and expected `BANK_RECONCILE` replacement sides. Display samples remain bounded summaries. A database regression replaces one book candidate with another while preserving every diff count and displayed sample, then proves the Account hash changes and the old applicable prefix hash is rejected as stale.

The desktop then calls `AcRefresh()` and a long `Ac_Ledr`, `Ac_Rojmel` and `Ac_Tax` builder sequence (`MS_UPDATE.cs:2334-2669`). That complete graph is not proved. The full Account operation therefore refuses Apply. The separately named advanced `ledger-normalise` repair remains available; it is not presented as full Account parity.

### Account: check and repair per voucher family (owner decision 2026-11-27)

The desktop's Account button deletes the year's `AC_DATA`, `ROJ_MEL_DATA`, `TAX_DATA` and derived tables and re-posts every voucher (`MS_UPDATE.cs:2334-2398` btnAc_Click, `:2401-2669` AcRefresh). The owner decided on 27 Nov 2026 that the web does **not** copy that wipe-and-rebuild. Account is instead _check and repair_, one voucher family at a time:

1. **Check.** For every voucher of the family in scope, the web re-derives what its `AC_DATA`, `ROJ_MEL_DATA` and `TAX_DATA` rows should be from the voucher's own stored rows, using the same pure builders the family's writer posts with, and materialises them exactly as the posting layer would insert them (`materializeVoucherRowsTx`: DATA_TYPE, provenance, ledger enrichment, measured column defaults). Nothing is written. Each expected value is cast to its column type through the same parameter path as an INSERT, then compared with the stored row by key (`LEDR_KEY` for `AC_DATA` and `ROJ_MEL_DATA`, `SR_NO` for `TAX_DATA`), only on the columns the writer sets; `row_id`, timestamps, `CLR_DATE` and the audit columns (`ADD_USER`, `USER_UPDATE`, `USER_DELETE`, `OLD_VCH_NO`, `NEW_VCH_NO`) are not compared.
2. **Preview.** Each voucher gets a status: `match`, `differs`, `missing` (no posting rows at all), `locked`, `orphan` or `unverified` (the builders cannot re-derive it, e.g. a contra whose rows do not pair into a balanced ledger). A differing voucher lists its rows only stored, only expected, and changed columns with both values. The screen shows the counts by status and a paged list (`GET /utilities/data-refresh/account/:family/vouchers`). The preview hash binds every voucher's key, stored-rows hash, expected-rows hash, status and version token, so any save between preview and apply makes the apply stale.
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
| Cash/Bank | `data-refresh-account-cash-bank` | `cashBankPostInput` (Cash_Ledr / Bank_Ledr `Ac_Ledr.cs:565-610`, Cash_Rojmel / Bank_Rojmel `Ac_Rojmel.cs:179-219`)     | yes   | yes                   |
| Purchase  | `data-refresh-account-purchase`  | `purchasePostInput` (Purc_Ledr `Ac_Ledr.cs:377-476`, Purc_Rojmel `Ac_Rojmel.cs:115-177`, Purc_GST `Ac_Tax.cs:111-132`) | yes   | yes (G46)             |
| Sales     | `data-refresh-account-sales`     | `salePostInput` (Sales_Ledr `Ac_Ledr.cs:61-172`, Sales_Rojmel `Ac_Rojmel.cs:61-113`, Sales_GST `Ac_Tax.cs:92-98`)      | yes   | yes (G46, D10)        |
| Purchase Return | `data-refresh-account-purchase-return` | the return writer's `buildPurchaseReturnLedger`, `buildExpenseLegs`, `receiptLegs`, `buildPurchaseReturnRojmel`, `gstTaxRows` (desktop: Purc_Rtn_Ledr `Ac_Ledr.cs:481-564`, Purc_Rtn_Rojmel `Ac_Rojmel.cs:763-796`, Purc_Rtn_GST `Ac_Tax.cs:229-250`) | yes | **no — preview only** |
| Sales Return | `data-refresh-account-sales-return` | the return writer's `buildSaleReturnLedger`, `buildSaleReturnRojmel`, `saleReturnGstRows` (`saleReturnPosting.ts`, `saleReturnTax.ts`), which post the desktop's SaleReturn_Ledr `Ac_Ledr.cs:1321-1396`, SaleReturn_RojMel `Ac_Rojmel.cs:584-613` and Sales_Rtn_GST `Ac_Tax.cs:191-195` (WP-T2G: B43, B223, G202) | yes | **no — preview only** |
| Order Cancel | `data-refresh-account-order-cancel` | `orderCancelPostings` (Order_Adj_Ledr `Ac_Ledr.cs:928-937`, Order_Adj_Rojmel `Ac_Rojmel.cs:392-400`) | yes | **no — preview only** |
| Sales Order | `data-refresh-account-sales-order` | `orderPostingRowsTx` (Order_Ledr `Ac_Ledr.cs:28-58`, Order_Rojmel `Ac_Rojmel.cs:9-26`) | yes | **no — preview only** |
| Wholesale | `data-refresh-account-wholesale` | `buildRateCutLedger`, `rateCutRojmelRows` (Wh_Sales_Ledr `Ac_Ledr.cs:613-779`, Wh_Sales_Rojmel `Ac_Rojmel.cs:221-311`) | yes | **no — preview only** |
| Wh Sales Return | `data-refresh-account-wholesale-return` | built in the check from Wh_Sales_Rtn_Ledr `Ac_Ledr.cs:780-839` and Wh_Sales_Rtn_Rojmel `Ac_Rojmel.cs:312-335` (the writer differs, B44) | yes | **no - preview only** |

Purchase and Sales Apply were enabled on 1 Dec 2026 (plan item G46) on the evidence of the real-year replay of 28 Nov
2026 below: Purchase showed no `differs`; Sales posts the same money on all 189 vouchers and differs only in the older
desktop build's leg numbering, which owner decision D10 says a repair rewrites to the current source's keys. A Sales
Apply over that year therefore rewrites the ledger keys of every sale it lists as `differs`; the money, day book and GST
register stay the same. The replaced rows stay on the run record.

**Bank clearing across a re-key.** A leg's `CLR_DATE` and its `BANK_RECONCILE` row (keyed by the whole `LEDR_KEY`)
follow the leg, not only the key, in the Purchase, Sales, Purchase Return and Sales Return families: the apply reads
the voucher's cleared and reconciled legs before it replaces the rows and gives each one's clearing to the new leg with
the same account, debit and credit, moving the `BANK_RECONCILE` row to the new key (`restoreSaleClearingTx`,
`saleBankClearing.ts`, the routine the sale edit uses). A cleared or reconciled leg that has no such successor makes
the voucher `unverified` ("a repair would drop its clearing"), so it is never repaired. The other families carry
clearing by key and warn in the preview when a cleared or reconciled leg's key would disappear. The run record keeps
the cleared legs as they were (`clearing`), for an undo.

**Apply over a copy of the real year, 1 Dec 2026** (`web/apps/api/integration/replay-check/apply-check.mjs` on the replay tenant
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
`TAX_AC`, a custom hallmark charge account) are read from the stored leg, and refused without it.

#### Order Cancel, Sales Order, Wholesale, Wh Sales Return (WP-D2, preview only)

Order Cancel, Sales Order and Wholesale read the voucher's stored rows and pass them to the builder
the writer posts with (Order Cancel's writer was changed only to call the extracted builder; its DB
suite is unchanged and green). Wh Sales Return is derived statement by statement from the desktop
routines instead, because the web writer posts differently (plan B42). Every day-book statement of
the four families, and every Order_Ledr leg, keeps only vouchers dated on or after the year's
opening date (`VCH_DATE >= MOp_dt`, YEAR_MAST.OP_DATE); a year without one is unverified.
All four stay preview only (D11) until `account-check.mjs` runs them over the real year with no
`differs`; that run needs the desktop database (SETUP-WINDOWS.md §5) and has not been made yet.
Fixture suites: `accountRefreshOrderCancel`, `accountRefreshSalesOrder`, `accountRefreshWholesale`
(`*.db.test.ts` and `*Tz.db.test.ts`, the API in UTC and Asia/Kolkata).

- **Order Cancel** reads `SL_ORD_ADJ` (`ORDER CANCEL` books). The desktop posts kasar to the literal
  `00042` and leaves out the day-book refund row when `PAID_AC` is `00001`; the web uses slots 2 and
  1 of the cancel book; a refund to either account is unverified when slot 1 is not `00001`.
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
  that is not a tax-register book). No `differs`.
- Sales: all 189 vouchers post the same money as the builder (the same account, contra account, debit and credit
  on every leg) and their day book and GST register match. Every one is still `differs` because the older desktop
  build that saved that year keyed its ledger legs differently (party 01, revenue 03, tax 04, cash 19/20, …); the
  owner chose the current source's keys, which a repair would write.
- The run found two web-wide gaps, now fixed: every Sales_Ledr / Purc_Ledr leg copies the header's `HD_VCH_NO`
  and `MAIN_USER` (the web wrote `'00000'` and null), and a retired book (`CUR_USE` N) keeps its vouchers, which
  the check now rebuilds as the desktop does.

#### Purchase Return and Sales Return (check only)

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
stored line nets, so an exchange, a taxed interstate return and a taxed return on book 099 or 199 are checked (the
099/199 and IGST exclusions of `Ac_Tax.cs:183-187` belong to the UAE branch). A discount is now only an older web
return (the desktop return has none) and stays unverified, as does a GST register on a book that is not a tax-invoice
book. The paragraph below describes the Purchase Return family and the Sales Return check before WP-T2G.

What the stored rows cannot settle is **unverified** and never repaired: the desktop's own leg keys or any other
layout than the writer's positional keys 51-99 (so a desktop-saved return is reported, not re-posted into the web
layout); an exchange sale on the return voucher (amounts on both sides, or `SL_DETL` lines); `RATE_UNFIX` 'Y';
hallmark, TCS, TDS or a typed round-off; for Purchase Return a book whose `ITM_TYPE` is not 'A' (Purc_Rtn_Ledr posts slot 1 there, `Ac_Ledr.cs:522-527`, the web writer the group accounts); a bill discount (Purc_Rtn_GST and Sales_Rtn_GST write the GST register
before discount with their own discount row, `Ac_Tax.cs:233-244` and `:187-199`, the web writers after it; B42, B43,
B128); for Sales Return a taxed interstate return (its IGST row takes `TOT_AMT` from the sale side, `:183`) or a taxed
return on book 099/199 (excluded from some rows only, `:183-199`); a tax amount on a book that is not a tax-invoice book (Purc_Rtn_GST and
Sales_Rtn_GST post only for `BOOK_TYPE` 'T', `Ac_Tax.cs:229-246` and `:183-201`); a tax master without `TAX_AC` (the
writer then took the request's account); negative tenders, an outstanding that disagrees with the tender, a missing
bank account; stored totals that disagree with the lines; and a changed group account, book short name, item metal
or name, which shows as an account or layout difference on a row both sides share.

These checks compare each return with what the **web return writer** posts; a `match` there is not a desktop match. Apply stays off: the web return writers do not post the desktop's layout (plan items B42 and B43: leg keys, per-line
pairs, `HD_VCH_NO` / `MAIN_USER` on the legs, and for Sales Return the GST register on a non-tax book), and no
real-year replay has checked these families (D11).

Coverage limitation: enumeration follows **current** BOOK_DATA membership. A book moved out of
these families (or out of inward direction) is not covered; a clean summary is not proof that such
books were checked. Source/posting book-name disagreement inside enumerated books is refused.
There are no save-time configuration snapshots: complete deletion of postings can erase evidence
of historical settings or request-only overrides. Expected rows use current configuration for the
supported subset, so a Purchase or Sales voucher whose postings are all gone is re-posted with today's
settings; the preview lists it as `missing`, separately from `differs`, for review before Apply. No stock,
tag, lot or sale source is changed by checking.

The expected postings are derived from the stored `CONTRA_DATA` rows as they are, the way the desktop's builders read them, not re-gridded through the form. `REMARK_DATA` (rebuilt by the desktop's `Vch_Remark`, `MS_UPDATE.cs:2370-2373`) is not part of this check. The classification preview above stays on the Account button; the family checks are picked on the Account preview's "Account check and repair" panel. Purchase reads the persisted purchase header and details.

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

### Stock: partial check by area (WP-D3, G47 open)

The desktop's Stock button (`MS_UPDATE.cs:2671-3047`) first CORRECTS fields of the source rows with 56 `UPDATE` statements (:2695-2898; the preview still lists the tags with a missing fine weight, :2671-2705), then `StockRefresh()` (:2852-3047) deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA for the company and location and rebuilds them through **74 `Ac_Stock` builders** (25 for lot and design-movement records, 49 for MAIN_STOCK). The web does not copy the wipe. **The check is partial: it reads 13 of the 74 builders and none of the corrections. It compares per area, writes nothing, and says what it leaves out on every result** (`stockRefresh.ts`, `stockRefreshSpecs.ts`, `stockRefreshCoverage.ts`):

1. Each `INSERT INTO MAIN_STOCK ... SELECT` of the Lite families is a declarative statement in `stockRefreshSpecs.ts`: 32 statements, the desktop's 49-column SELECT list copied verbatim. `stockRefreshSpecs.test.ts` re-reads `Ac_Stock.cs` and proves every statement (table, books, in/out, every expression) is the desktop's, at the line it cites; only the documented dialect slots differ (T-SQL `IIF`/`FORMAT`/`SUBSTRING`, a blank book data type reads as `A`, a missing number is the desktop's default 0).
2. The check runs each statement as a read-only SELECT over the stored source rows of the session's company, location and year, casts every value to the MAIN_STOCK column type, and compares the built rows with the stored rows by voucher and by row key (`SR_NO/ISR_NO`).
3. Each voucher gets a status: `match` (every cell is the desktop's), `minor` (the same figures, but a cell is empty where the desktop writes 0 or blank, or the entry time differs: the desktop would rewrite the row), `differs` (rows changed, missing or extra, with both values), `missing` (lines but no stock rows), `orphan` (stock rows without any line; never deleted) or `unverified`. The screen shows the counts per area and, on request, the vouchers that need attention a page at a time (`GET /utilities/data-refresh/stock/:area/vouchers`). The preview's counts promise only what a rebuild would do: the rows of the differing and missing vouchers.

| Area | Desktop builders (`Ac_Stock.cs`) | Source tables |
|---|---|---|
| Sales | `Sale_Stk` SR_NO 3-8 (:114-130) | SL_DETL, SL_PR_DETL |
| Sales Return | `SaleReturn_Stk` (:246-248) | SL_DETL, SL_DETL_RTN |
| Wholesale | `Wh_Sale_Stk` (:154-172) | RATE_CUT_ISU, RATE_CUT_REC |
| Wholesale Return | `Wh_Sale_Rtn_Stk` (:184-186) | RATE_CUT_REC |
| Sales Order | `Order_Stk` (:93-95) | SL_PR_DETL, SL_ORD_DETL |
| Order Cancel | `Ord_Adj_Stk` (:617-619) | BAR_CAN_DETL, BAR_DETL |
| Purchase | `Purc_Stk` (:141-143) | PR_DETL, BAR_DETL |
| Purchase Return | `Purc_Rtn_Stk` (:332) | PR_DETL |
| Approval | `Apr_Isu_Stk`, `Apr_Rtn_Stk` (:69, :82) | APR_DETL |
| Tag Opening | `Tag_Opbl_Stk` (:29-33) | BAR_DETL |
| Tag Cancel and Stock Adjust | `Tag_Can_Stk` (:55-57) | BAR_CAN_DETL |
| Item Opening | `Itm_Opbl_Stk` (:16-18) | ITM_OPBL |

What the desktop branches on, and what the check does:

- `CO_SET.STOCK_RPT_TYPE` (`MsStockRptView`, :112-113): `NEW` takes a sale's weights from the tag (`TAG_GWT`, `TAG_NWT`), anything else the line's; the installed default is `OLD` (`Ac_Image.cs:7333`).
- `CO_SET_NEW.SL_TAG_WT_DIFF = 'Y'` (`MsSlAndTagWtDiff`, :125): the tag-weight difference rows (Sales SR_NO 7 and 8, Wholesale 5 and 6). `CO_SET_NEW.OLD_GOLD_TYPE = 'G'` (`MsOldGoldType`, :146-153): an old-metal wholesale line posts its gross weight as net.
- Never guess: a company of type P (`Ac_Stock.cs:104`) is not checked for Sales (the web has no such sale), and a year with no opening date is not checked for Sales Order, Approval and Item Opening (they read `MOp_dt`); their vouchers are listed `unverified` with the reason. The vendor-registration branches (`SSRegSrNo`) take the general branch.
- Comparison: every one of the 49 desktop columns, `ENTRY_TIME` included, with no tolerance that hides a difference. Equal means the same figure or text (text compares without trailing spaces; `ITM_DISC`, a text column holding a sum, compares as a number). An empty cell against 0 or blank is `minor`, never a match, because a desktop rebuild would fill it (the web writers leave such cells empty: plan U25). A different or blank `ENTRY_TIME` is `minor` (`MAIN_STOCK.ENTRY_TIME` is a date column in the web, a deviation from the desktop's datetime, so the voucher's date is what is compared; plan B131).
- The date-window mode (`CUR_DAY_POSTING = 'Y'`, :2852-2862) is not used: the check always covers the whole year.

Proof: the stock rows of a sale saved through `createSale` (plain, with old gold, cash, discount, unfixed rate) are the desktop's in every cell, `ENTRY_TIME` included, so each is a `match`; a purchase saved with `WITH_STOCK = 'Y'` is the desktop's but for `ITM_LOT` and `ITM_DISC` (`stockRefreshWriters.db.test.ts`, API process in UTC and in Asia/Kolkata on a fixed clock). The expected rows of the Sales and Purchase cases of `stockRefresh.db.test.ts` are derived by hand from `Ac_Stock.cs`; the other ten areas' cases only prove each area's statements run and the status logic holds, so independent fixtures per area are still to do. **Findings** the check made about the web writers (plan): a purchase line saved with a blank With Stock cell stores NULL where the desktop writes `Y` (`TR_PURC.cs:13151-13167`), so the web posts a stock row the desktop builder would not (B130); on a purchase the web leaves `ITM_LOT` and `ITM_DISC` empty (U25). The web writers left `ENTRY_TIME` empty until the posting layer gave every stock row its voucher's time, as the builders copy `A.VCH_TIME` (B131, `web/apps/api/src/modules/shared/stockEntryTime.ts`).

**Not checked, stated on every result and proved complete against the desktop source** (`stockRefreshCoverage.test.ts` reads `MS_UPDATE.cs` and `Ac_Stock.cs`; an omitted builder or correction fails it):

- 36 of the 49 MAIN_STOCK builders: Karigar issue and receipt, Tag weight change, Labour, Old item sales, Loan x3, Consignment x2, Stock out and in, E-invoice, Job work, Dhiran x3, Tag split, Melting, Counter transfer, Fine purchase and sale, Manufacturing x7, Bill-to-bill, Tour x2, lot-tracked items (`Item_Lot_Stk`, :36-47), Item sales and purchase, and the two Fan builders.
- The one INSERT of a checked builder it leaves out: the company-type-P sale (`Ac_Stock.cs:104-110`; the web has no such sale).
- The 25 builders that fill `LOT_DETL`, `DM_DATA` and `DM_KR_DATA` (`Ac_Stock.cs:622-895`).
- The 56 corrections the desktop makes to the source rows before it rebuilds, in 11 groups (fine weight of tags, tag serial and number, karigar weight and fine, data type of tags, blank values and flags, tag serial of rows that have none, approval flags, tag weights of sale lines, table code of sale lines, steps for single registered customers, size and design number after the rebuild). The check reads the rows as stored, so a voucher can match here and still change in the desktop.

Apply (plan G109) follows only after every one of these is covered, each area's fixtures are independent of the check, and a replay of the real year shows no `differs` (D11); the replay needs the owner's database, which this session did not have.

### Field Update: implemented (two repairs)

Of the 520 writes in `btnFildUpdate_Click` (`MS_UPDATE.cs:3958-8807`), two repair web data: `AC_MAST.AC_MAIN_GR` re-aligned to its `AC_GROUP` (`MS_UPDATE.cs:7214`) and a blank `AC_MAST.DEFAULTER_AC` set to `N` (`MS_UPDATE.cs:8608`). The preview reports the row count and up to 20 account codes; Apply runs both in one transaction with an audit row, scoped to the tenant and company, and a second run changes nothing. When nothing differs the screen says "No records need adjustment." The other statements are anomaly queries that must return no rows on web data (tested) or desktop migration-loader work; see `orchestration/work/WP-24/field-update.md`.

### Old Field: sorted, not checked against the data (WP-D3, G48 open)

`btnFildUpdate2_Click` (`MS_UPDATE.cs:9412-32332`) is the desktop's upgrade script for an old database: 1,768 statements run one after another with no preview, transaction or row count, ending in "Old Field Is Update ok....Please Re open Software" (:16362). D-REF-3 requires each statement to be classified before anything is built. `orchestration/work/WP-D3/old-field-statements.jsonl` lists every one with its line and class; `classify-old-field.py` regenerates it, and `dataRefreshOldField.test.ts` pins the totals below to it. The sorting is **by the statement's own verb and table**. It does not say the web needs none of these repairs, and the screen does not say so.

| Class | Statements | Meaning | Checked against the web? |
|---|---|---|---|
| `structure` | 866 | `ALTER TABLE`, `CREATE TABLE`, indexes: the web's migrations own the structure | Not a data repair |
| `read` | 9 | `SELECT`s that drive the statements around them | Not a data repair |
| `seed` | 466 | Inserts and changes of the desktop's own catalogue, menu, rights, print, column and book rows | The web has its own seeds; the two lists were not compared |
| `seed-master` | 14 | Starting accounts, items, products and taxes the desktop adds to an old database | **Not checked** |
| `b-book` | 186 | `UPDATE` of a book's metadata | **Not checked** |
| `b-null` | 180 | `UPDATE t SET c = default WHERE c IS NULL`: the back-fill after the desktop added column `c` | **Not checked** (the web writers leave such cells empty on purpose: plan U25, so the predicate occurs) |
| `b-fix` | 44 | Other corrections of rows an older version wrote | **Not checked** |
| `a-done` | 2 | The same statement as Field Update's: `AC_MAIN_GR` (:26201 = :7214) and `DEFAULTER_AC` (:27677 = :8608). The web applies both on this screen and can undo them | Proved: `dataRefreshOldField.test.ts` compares the SQL text with the cited line and checks the registry |
| `a-admin` | 1 | `CASH_DATA.CLR_DATE` default (:21551). The web has it only as `ledger-normalise` in the administrator's Data Repair console (`MS_UPDATE.cs:2334-2350`), not on this screen | Proved the same way |

The screen reports this and changes nothing, and records nothing. The 424 statements that are `Not checked` (the `seed-master`, `b-book`, `b-null` and `b-fix` rows) are the remaining work (plan G109): scan the web's data or prove the writers never produce the predicate; five of them name a column the web does not have. Until then Old Field makes no claim that the web needs none of them.

### Undo of an applied run (WP-D3, G48)

The desktop has no undo. The web's repairs keep the rows they replaced (`data_repair_run.before_rows`), so an applied Account repair, Approval Adj or Field Update run can be put back from the History list (`POST /utilities/data-refresh/runs/:runId/undo`, Print right; strict request schema, 400 `invalid-request` with field paths, 403/404/409/422 for refusals):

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

Field Update is classified statement by statement (WP-24) and Old Field is sorted statement by statement (WP-D3); 424 of its statements are not yet checked against the data. Account check-and-repair is extended family by family (WP-D1: Purchase Return and Sales Return check only; WP-D2: order cancel, sales order, wholesale and wholesale return). Stock is checked partially and not applied (above, plan G47 and G109). No current record claims FULL, accepted, verified desktop parity, or a non-zero desktop match.
