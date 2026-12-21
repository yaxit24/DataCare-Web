# WP-D3 — **(Mac)** Data Refresh Stock check (preview), Old Field classification, undo of a run

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-d3-mac-data-refresh-stock-check-preview-old` (own worktree, from `origin/main`) |
| Port slot | 20 — `PARITY_TEST_PORT=55800`, `PARITY_API_PORT=55801`, `PARITY_WEB_PORT=55802`, `PARITY_TEST_PROJECT=wp-d3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/utilities/stockRefresh*`, `dataRefreshOps.ts`. **Amendment, for the main agent to approve or send back at merge (PR #368):** the undo and the read-only checks cannot live in those two files, so WP-D3 also touched `utilities/dataRepair.ts` (the framework: `recordPreview`, the undo rule, the scoped history), `dataRefreshUndo.ts`, `dataRefreshOldField.ts` and `dataRefreshFieldUpdate.ts` (new or only Data Refresh's own), `routes/dataRepair.ts` and `routes/dataRefreshContract.ts`, `rbac/routePolicy.ts` (it shrank) with the new `rbac/routePolicyDataRefresh.ts`, the migration `20261201130000_data_repair_undo` with `schema.prisma` and the migration manifest, the Data Refresh page and `StockCheck.tsx`, the Account panel and Data Backup wording (U103). No file of another work package (WP-D1 owns `accountRefresh.ts`) was changed. |
| Closes | G47 (open), G48 (open), U103, B239 |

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
|  [ ] G47 | *(Left (20 Dec, Windows lane): Apply stays off per area until the real-year replay shows no `differs` (D11); needs the owner's desktop database; remaining check items are in G109.)* Data Refresh | Stock side (~75 Ac_Stock builders): check first, apply later. *(WP-D3, PARTIAL: the check reads 13 of the desktop's 74 builders (32 statements, 12 areas), read-only and writing nothing, in `stockRefresh.ts`. Every result names what it does not check: the other 36 MAIN_STOCK builders, the 25 builders of lot and design-movement records, one branch of Sales, and the 11 groups of corrections the desktop makes to the source rows first; it never reports a clean refresh. The rest is G109.)* *(WP-D5, PARTIAL: the check covers every builder a Lite company reaches (WP-D3F, G109). Apply is built: one operation per area (`stockRefreshApply.ts`) rebuilds, in one recorded transaction, only the vouchers that differ: the desktop's line corrections first (MS_UPDATE.cs:2695-2896), then the area's MAIN_STOCK, DM_DATA and LOT_DETL rows with the desktop INSERT's columns, as btnStock_Click (MS_UPDATE.cs:2671-3047) leaves them; unverified vouchers and orphans never change; a locked period or a cross-voucher serial dependency (:2771-2785) refuses; undo kept. `stockRefreshApply.db.test.ts` UTC and IST. Open: Apply is OFF for every area until the real-year replay shows no `differs` (D11; owner's desktop database on Windows). The purchase part of the check for multi-tag lines belongs to WP-T1G.)* *(Win(2) real data, 20 Dec, stock check as stored (after normalising STK_DATE, B239): no differs in wholesale (R24 15 vouchers, R25 2), purchase (R24 51/77 rows, R25 1), sales-order (37), sales-return (1), tag-cancel (1): only empty-value defaults (ITM_LOT NULL vs '', ITM_DISC NULL vs 0, TBL_CODE '' vs 001, ITM_SIZE NULL vs ''); thin evidence for sales-return and tag-cancel. Sales 189/189 differ (R24 SR_NO 1/2 vs source 3/4, Ac_Stock.cs:114,116), tag-opening 93/93 and item-opening 3/3 differ on ISR_NO/SR_NO in R24 but match in R25 (older build in R24). Candidates for STOCK_REFRESH_VERIFIED: wholesale, purchase, sales-order; decision for the fixing session.)* *(Win(2) real data round 3, ad98fa0c: stock check identical to round 2 in every area of R24 and R25 (no differs: wholesale, purchase, sales-order; thin: sales-return, tag-cancel; differs: sales 189/189, tag-opening 93/93, item-opening 3/3 on R24).)* *(Win(2) 21 Dec, agent/win-g47-stock-verified: Apply switched ON for wholesale, purchase and sales-order (STOCK_REFRESH_VERIFIED, stockRefreshApply.ts; test stockRefreshVerified.test.ts) on the real-year evidence of WIN2-VERIFY-2 R1 and WIN2-VERIFY-3 R2 (no differs in 2024-25 and 2025-26, only empty-value minor defaults); still preview-only: sales, tag-opening, item-opening (differs on 2024-25), sales-return, tag-cancel (one real voucher each), order-cancel, purchase-return, approval (none). Row stays open for those areas.)* *(Win(2) real data round 4: stock check identical to rounds 2-3 in R24 and R25; wholesale, purchase, sales-order still without differs (evidence for #498).)* *(Win(2) real data R4: wholesale, purchase, sales-order still without differs on bcf80d8f.)* | L    | WP-D3        |
|  [x] G48 | Data Refresh | *(WP-H1 #461, 20 Dec: :19646 implemented — the HMEXP role account (00096 HALLMARK EXP A/C) by provisioning and migration 20261220100000_hallmark_exp_account, and the purchase hallmark leg debits it (Ac_Ledr.cs:440); with it all 424 data statements carry a verdict, oldFieldVerdicts.test.ts.)* Old Field classification; undo of an applied run. *(WP-D3, PARTIAL: all 1,768 Old Field statements are sorted by their verb and table, and the 424 that touch data or add starting rows are reported as not checked against the web's data (the claim that none is needed was withdrawn). 2 are Field Update's own statements, which the web applies and can undo; 1 (CLR_DATE) the web has only in the administrator's Data Repair console. Undo is built for the Account families, Approval Adj and Field Update, in the session's own location and year, refused when anything changed since. The 424 are G109.)* *(WP-D5, PARTIAL: undo: the desktop has none (MS_UPDATE.cs:2334-3047, :9412-32332), recorded in desktop-adaptations.md (Data Refresh: Stock repair); the web's undo now also covers Stock repair runs (stock, stone and lot rows and the corrected line values). Open: the per-statement verdict of the 424 (not needed because ..., or implemented). A scan of a freshly provisioned web company (seedCompany) shows 69 `b-book`, 8 `b-fix`, 13 `seed-master` and 6 `b-null` statements would still change its rows, and the web reads most of the columns they set (BOOK_TBL_NAME, MENU_NAME, RATE_DISPLAY, ESTMATE_TAX, ...), so no class can be waved through: each needs the web reader of its column checked, and the `seed-master` TDS 25 row collides with web TCS 20 (desktopTemplateMasters.ts). Settled so far: 3 statements name a column or table the web lacks (:22506 GHAT_AMT, :23819 LBR_DATA.ORDER_FINE, :24744 SL_ORD): not needed; :23431 is invalid T-SQL: changes nothing on the desktop either; :26201, :27677 (Field Update) and :21551 (Clearing Dates) implemented.)* *(WP-D6, PARTIAL: 423 of the 424 data statements (and the three repairs) have a verdict with its evidence in `orchestration/work/WP-D3/old-field-statements.jsonl` (`verdict`, `basis`, `evidence`), checked by `oldFieldVerdicts.test.ts` and, against a freshly provisioned company, `oldFieldFresh.db.test.ts`: 289 implemented (174 book, group and account statements run by provisioning on the rows it creates, `oldFieldProvision.ts`; 105 empty-value fills the insert path already writes, `insertRowTx` DESKTOP_COLUMN_DEFAULTS; 7 book slots named by role account; TDS 25 and ALTER_YEAR seeded; the WH RTN template), 123 not needed (each with the web writer, schema default, superseded statement, role account or reader that makes it so; LAST_VISIT and PF A/C deliberately left, see the evidence) and 11 that change nothing on the desktop either (:23431 invalid, :16988 and 8 manufacturing seeds gated to named registration serials, :18731 NULL to NULL). Fresh-company fixes copied from the desktop: books' BOOK_TBL_NAME/DETL, MENU_NAME, RESET_BOOK, TRFR_BOOK; GROUP_MAST RATE_DISPLAY; BAL_GR IT_TYPE/AVG_AMT; CO_MAST ALTER_YEAR; AC_MAST VISIT_TRAN/MAIN_AC_CODE/DEFAULTER_AC; TCS 20 group 'G' and TDS 25 'TDS 0.1%' group 'D' (the TDS/TCS clash: the desktop's TDS help reads code 25, TR_SALE.cs:18563, TR_PURC.cs:14302, and never looks a tax up by rate); Labour book slot 1 SALES (:23741). Left: :19646 00096 HALLMARK EXP A/C: the desktop debits a purchase's hallmark charge to it (Ac_Ledr.cs:440), the web debits HMCHRG, the hallmark income account (purchasePosting.ts:396); needs the account, a migration for existing companies and the purchase default moved, a ledger-leg change.)* *(Win(2) verify round 2, 20 Dec, PR #457: BLOCKED on the lab: Lite refuses a new company on both apps (You Cant Creat New Company For DataCare Next Lite Version, MS_COMPANY.cs:6056), and company 01 predates the fix (labour slot 1 LBRINC, TCS 20 in group N, 52 books); TDS 25 in group D is present. Needs a company provisioned outside the Company screen.)* | M    | WP-D3        |
|  [x] U103 | Data Refresh and Data Backup show developer text to operators ("MS_UPDATE.cs:2338, :2675", "unproved full AcRefresh ledger rebuild", "builder graph", "classification-pending milestone item", "integrity-checked JSON company archive"). Use plain operator wording. *(WP-D3: every text of Data Refresh, its Account and Stock panels and Data Backup is plain; the desktop evidence stays in the API payload, never on the screen; a unit test guards it.)* | Mac QA 1 Dec | S | WP-D3 |
|  [ ] B239 | *(PR #479, 20 Dec: harness fix merged, invented-fixture tests in replayDesktop.test.ts; real-year replay re-run pending (Windows lane).)* **Replay loader writes date columns into the web's varchar date columns as an ISO timestamp** (`STK_DATE` as `YYYY-MM-DDT00:00:00.000Z`), so every voucher with stock rows shows `differs` in the stock check until normalised; write `YYYY-MM-DD` as the app does. | [WIN2-VERIFY-2 R1](compare/findings/WIN2-VERIFY-2.md) | S | WP-D3 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55800'; $env:PARITY_API_PORT='55801'; $env:PARITY_WEB_PORT='55802'; $env:PARITY_TEST_PROJECT='wp-d3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55801"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-D3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-D3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-D3.md (this brief) first.
Work only in this worktree on branch agent/wp-d3-mac-data-refresh-stock-check-preview-old; use port slot 20 (PARITY_TEST_PORT=55800, API 55801, web 55802).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
