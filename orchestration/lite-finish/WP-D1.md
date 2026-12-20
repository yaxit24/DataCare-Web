# WP-D1 — **(Windows)** Data Refresh Account: enable Apply for Purchase and Sales; new families purchase-return, sales-return (recipes 1–2)

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-d1-windows-data-refresh-account-enable-appl` (own worktree, from `origin/main`) |
| Port slot | 18 — `PARITY_TEST_PORT=55780`, `PARITY_API_PORT=55781`, `PARITY_WEB_PORT=55782`, `PARITY_TEST_PROJECT=wp-d1` |
| Depends on | WP-T1 and WP-T2 merged ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/utilities/accountRefresh.ts` registry + new `*Refresh.ts` |
| Closes | G45 (part), G46 |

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
|  [x] G46 | Data Refresh | Apply for Purchase (replay clean) and Sales (money identical; keys rewritten per D10) *(WP-D1; real-year replay rerun 1 Dec on Windows: Purchase 45 match, 6 unverified, 0 differ; Sales 189 differ in keys only, `sales-money.mjs` 189 same money; apply over a copy of that year: Sales 189 re-keyed then 189 match, ledger totals and 1,020 legs unchanged, 0 cleared legs, 476 BANK_RECONCILE rows none dangling; Purchase nothing to apply. Bank clearing follows a re-keyed leg, `restoreSaleClearingTx`)* | S    | WP-D1        |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55780'; $env:PARITY_API_PORT='55781'; $env:PARITY_WEB_PORT='55782'; $env:PARITY_TEST_PROJECT='wp-d1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55781"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-D1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-D1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-D1.md (this brief) first.
Work only in this worktree on branch agent/wp-d1-windows-data-refresh-account-enable-appl; use port slot 18 (PARITY_TEST_PORT=55780, API 55781, web 55782).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
