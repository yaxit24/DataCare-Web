# WP-D2 — **(Windows)** Data Refresh Account: order-cancel, sales-order, wholesale (+ rate cut, tour sales), wholesale-return (recipes 3–6)

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-d2-windows-data-refresh-account-order-cance` (own worktree, from `origin/main`) |
| Port slot | 19 — `PARITY_TEST_PORT=55790`, `PARITY_API_PORT=55791`, `PARITY_WEB_PORT=55792`, `PARITY_TEST_PROJECT=wp-d2` |
| Depends on | WP-T3, WP-T4 and WP-V2 merged ([`ORDER.md`](ORDER.md)) |
| Files you own | new `*Refresh.ts` per family |
| Closes | G45 (rest), G59, B237, B238, B241, B242, B256, B259 |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

| ID | Item | Evidence | Size | Lane |
|---|---|---|---|---|
|  [ ] G45 | *(Left (20 Dec): (1) return checks stay preview-only until B42 (open) and a replay shows no `differs`; B43 is done. (2) real-year replay of the WP-D2 families (G59, Windows lane). (3) Party Opening Account family not built: nothing in the refresh code posts or checks AcOp_Ledr legs (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26; per party and data type, book '000' voucher '00000'); code can be done on the Mac.)* Data Refresh | *(WP-D2: Order Cancel, Sales Order (+ Tour Order, rate-cut leg 11 one-sided per D16), Wholesale (Wh Sales, Rate Cut, bullion Wh sale, Tour Sales) and Wh Sales Return each have a shared builder, a check and a DB suite in UTC and Asia/Kolkata, preview only; the real-year replay is not run yet: no desktop database on the Windows machine, so Apply stays off per D11. Order adjust (the sale side) is part of the Sales family.)* Account families still missing: Sales Return, Purchase Return, Sales Order + order adjust, Schm/Schm_Adj, Oth_Purc, Labour, Tag_Split, Stk_InOut, OldSale, Approval, Wholesale, Order Cancel (each: shared builder + check + DB suite + replay) *(WP-D1: Purchase Return and Sales Return check only — preview, no Apply, B42/B43; real year 1 Dec: 0 purchase returns, 1 sales return unverified, 0 differ. The rest are WP-D2 and later.)* *WP-S2 (2 Dec), left open; what remains, checked against AcRefresh (MS_UPDATE.cs:2401-2669): (1) the return checks stay preview-only until their writers post Purc_Rtn_Ledr / SaleReturn_Ledr's layout (B42 is open PR #362, WP-T1; B43 is done in WP-T2G) and a replay shows no `differs` (D11); (2) the WP-D2 families' real-year replay (G59) has not run; (3) **Party Opening, a Lite menu, has no Account family**: AcRefresh re-posts its opening legs with AcOp_Ledr from OP_DATA (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26; 'ACOP' legs 01-06, OP_SIGN 'C'), which the web writer posts (`finance/partyOpening.ts`); it needs its own package: the Account framework matches vouchers by book and number, and every party's opening is book '000', voucher '00000' (TR_AC_OPBL.cs:2694-2722), so the family has to check per party and data type (PR #401, which changed that writer, merged on 2 Dec); (4) Schm/Schm_Adj, Oth_Purc, Labour, Tag_Split, Stk_InOut and OldSale belong to no Lite menu (Stock Adjust is TR_TAG_CAN and posts no ledger, MDI_FORM.cs:8616-8624); "Approval" has no Account builder at all (approvals post no ledger), so it drops from the list.* *(wp-r2, Mac, 20 Dec: (3) **Party Opening family code done, replay pending (Windows).** `partyOpeningRefresh.ts` checks one unit per OP_DATA party and data type against AcOp_Ledr's legs 01-06 (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26) built with the writer's `openingLegs` (no leg for a sign other than C/D; carried 'BAL TRFR' legs checked under that name); registered as `data-refresh-account-party-opening`, preview only with no apply path (D11), `accountRefreshPartyOpening(.db|Tz.db).test.ts` seed wrong amounts, fine, signs, accounts, dates, lost and extra legs, stale OP_DATA, duplicates and orphans. (1) Purchase Return: the writer now posts Purc_Rtn_Ledr's layout (B42, same PR), so the check feeds the desktop builders the stored rows; Apply still waits for the replay. Still open: (1)/(2)/(3) the real-year replay of the return, WP-D2 and Party Opening families (G59, needs the owner's desktop database on Windows), then Apply per family under D11; the Year-End Close's carried non-party '000' legs are not covered by any family.)* *(Win(2) real data round 3, ad98fa0c with #471: Party Opening refresh check 108/108 match on R24 (0 differs, R25 has no OP_DATA); purchase return cannot be shown on real data (0 vouchers in both years), so part (1) rests on the DB suites; as-stored on R24: cash-bank 289/289, contra 37/37, fine-jv 14/14, sales-order 38 + 4 unverified, purchase 45 + 6 unverified, sales 0/189 (older-build leg numbering), wholesale 0/40 (filed B245), sales-return 1 unverified (tax code 0).)* | L    | WP-D1, WP-D2 |
|  [ ] G59 | *(Left (20 Dec, Windows lane): run `replay-desktop.mjs --book "RATE CUT,SALES ORDER,SALES"` over the real year (needs the desktop database); builders exist (`rateCutRequest`, `orderDependencies`).)* Replay oracle | *(WP-D2: built, not yet proved: `rateCutRequest` posts the Wh Sales body to `/rate-cut`; `orderDependencies` (by ORD_YRCD, ORD_LC, ORD_DBCD, ORD_NO, any number width) makes `replayOrder` replay a same-year order, and its book up to it, before the sale that adjusts it; unit tests in `replayDesktop.test.ts`. Open until `replay-desktop.mjs --book "RATE CUT,SALES ORDER,SALES"` runs over the real year: the run on 2 Dec was killed twice by machine restarts.)* Add a Rate Cut request builder to `web/apps/api/integration/replay/` (25 real vouchers are not replayable) and order Sales Order before the sales that adjust them (2 sales refused for a missing order) *(Win(2) real data R24, 20 Dec: run done, DIFFERS: SALES 189 vouchers/188 replayed/0 matched, SALES ORDER 42/42/4, RATE CUT 25/19/0; 7 refusals (1 order-advance 409, 5 WholesaleSaleValidationError, 1 RateCutValidationError), no build errors. ORD_REC_AMT differs on 29 vouchers only because LATER_UPDATES (lib.mjs:1056) zeroes the desktop value (B238); all 19 Rate Cuts differ in ROJ_MEL_DATA.AC_NAME (B242). Grouped codes in WIN2-VERIFY-2 R1.)* *(Win(2) real data round 4: 2,368 differences (round 2: 3,005); Sales Order 7/42, Rate Cut 17/19, Sales 0/188 (listed build differences); the row's --book list leaves out PURCHASE so the linked URD purchases are not sent: add PURCHASE or drop --book (filed B256).)* *(Win(2) real data R4: PASS: the row's command now sends the 16 linked URD purchases inside their 15 sales; OLD_GL / BILL_OS 0 differences. R24 2,615 differences of which 2,487 listed build differences, 128 other.)* | M | WP-D2 |
|  [ ] B237 | *(PR #479, 20 Dec: harness fix merged, invented-fixture tests in replayDesktop.test.ts; real-year replay re-run pending (Windows lane).)* **Replay oracle: the sales builder sends only `taxPct` on a line with its own Tax%** (`replay/lib.mjs:535`), so the web backs tax out of the total while the desktop row holds net = metal+labour, total = net+tax (TR_SALE.cs:15436-15438). On R24 this alone causes 28 vouchers / 84 unpaired AC_DATA, 28 tax/BILL_OS/TAX_DATA and 29 ROJ_MEL differences; sending `totAmt`/`netAmt` clears them (local patched run). Harness gap, not a ledger defect. | [WIN2-VERIFY-2 R1](compare/findings/WIN2-VERIFY-2.md) | S | WP-D2 |
|  [ ] B238 | *(PR #479, 20 Dec: harness fix merged, invented-fixture tests in replayDesktop.test.ts; real-year replay re-run pending (Windows lane).)* **Replay oracle: stale `LATER_UPDATES` entry zeroes `SL_ORD_DETL.ORD_REC_AMT`** (`replay/lib.mjs:1056`): real desktop rows hold the advance spread (31 of 38 lines non-zero), equal to what the web writes (B220), so 29 Sales Order vouchers differ only because of the harness. Remove the entry. | [WIN2-VERIFY-2 R1](compare/findings/WIN2-VERIFY-2.md) | S | WP-D2 |
|  [ ] B241 | **Real data: one Wholesale voucher ITM_AMT +20 and one Rate Cut -7 on the web**, likely the rate rounded to a whole number; cause not tied to a source line yet (R24 replay, aggregates only). | [WIN2-VERIFY-2 R1](compare/findings/WIN2-VERIFY-2.md) *(Win(2) real data round 4: PASS: 0 amount differences on both vouchers (Rate Cut exact, Wholesale only listed TBL_CODE / ITM_LOT).)* | S | WP-D2 |
|  [x] B242 | *(WP-R4, Mac, 20 Dec: DONE. Rate Cut posts its day book through Wh_Sales_Rojmel (`MAIN_BOOK IN ('WH SALES','RATE CUT','BUL WH SALE','TOUR SALES')`), whose AC_NAME is `B.BOOK_SNAME + ' - ' + A.AC_NAME` (RATE_CUT_DATA's stored name) on rows 01-04 and 13, `'KSR - ' + E.AC_NAME` (master) on 07/08, `'KSR - ' + A.AC_NAME` on 26 and '' on the cheque row 22 (Ac_Rojmel.cs:223-237, :247, :265, :273); the web's nine-type rate-cut builder wrote the bare party name (18 vs 25 characters). `buildRateCutRojmel` (shared/rojmel.ts) now names each row so, also on Data Refresh (wholesaleRefresh.ts). Tests: `rojmel.test.ts` B242, `rateCutSettlement.db.test.ts` B242. Real-year re-check (19 Rate Cuts, ROJ_MEL_DATA.AC_NAME) is the Windows lane.)* *(B245, wp-r5: the nine-type builder is removed; Rate Cut now posts through the source-shaped `buildWholesaleRojmel` like Wh Sales, which writes the same names; its name cases moved to `wholesaleResiduals.test.ts` B245, `rateCutSettlement.db.test.ts` B242 still holds.)* **Real data: all 19 replayed Rate Cuts differ in `ROJ_MEL_DATA.AC_NAME` text** (R24); compare the desktop Rate Cut Rojmel name rule with the web's day-book writer. | [WIN2-VERIFY-2 R1](compare/findings/WIN2-VERIFY-2.md) *(Win(2) real data round 4: PASS: Rate Cut AC_NAME differences 19 -> 0.)* | S | WP-D2 |
|  [ ] B256 | **Replay oracle: listed build-differences and the G59 command** (real data R24): add oracle build-difference rows for older-build/data columns (ITM_LOT on sales/purchase, RATE_WITH, TAG_GWT/TAG_NWT, header OTH_AMT, TBL_CODE, LBR_TYPE, PR_IDTL.AC_CODE, the type-13 row, BOOK_NAME of books renamed OLD); G59's `--book` list must include PURCHASE (or drop `--book`) so linked URD purchases are sent; the oracle's LBR_AMT note cites TR_SALE.cs:15056 but the statement is at :15223. | [WIN2-VERIFY-4 R3](compare/findings/WIN2-VERIFY-4.md) *(Win(2) real data R4: PARTIAL: listed now ITM_LOT, RATE_WITH, TAG_GWT/NWT, OTH_AMT, TBL_CODE, LBR_TYPE, PR_IDTL.AC_CODE, type-13 rows, BOOK_NAME of books renamed once; left: books renamed twice and paired purchase day-book renumbering, filed B259.)* | S | WP-D2 |
|  [ ] B259 | **Replay oracle: BOOK_NAME of books renamed with OLD twice, and paired purchase day-book renumbering, not listed** (real data R4-01, rest of B256): `integration/replay/lib.mjs:1550 renamedOld` (R24 books 026, 043: 77 vouchers); `fieldBuildDifferenceOf` (:1556-1572) ignores PURCHASE ROJ_MEL_DATA.LEDR_KEY 08->13, 11->16, 14->20 on paired rows (22 vouchers). | [WIN2-VERIFY-6 R4-01](compare/findings/WIN2-VERIFY-6.md) | S | WP-D2 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55790'; $env:PARITY_API_PORT='55791'; $env:PARITY_WEB_PORT='55792'; $env:PARITY_TEST_PROJECT='wp-d2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55791"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-D2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-D2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-D2.md (this brief) first.
Work only in this worktree on branch agent/wp-d2-windows-data-refresh-account-order-cance; use port slot 19 (PARITY_TEST_PORT=55790, API 55791, web 55792).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
