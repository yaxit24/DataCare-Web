# WP-R1 — **(Mac)** Ledger Report, Stock Report, Tag Stock

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-r1-mac-ledger-report-stock-report-tag-stock` (own worktree, from `origin/main`) |
| Port slot | 15 — `PARITY_TEST_PORT=55750`, `PARITY_API_PORT=55751`, `PARITY_WEB_PORT=55752`, `PARITY_TEST_PROJECT=wp-r1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `reports/account-ledger`, `stock-report`, `tag-stock` + their API modules |
| Closes | U07, G50, G51, G52, G55, G56, B111, U114, U115, U128, U129 |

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
|  [ ] U07 | **Report default dates.** Desktop: Ledger From = year opening, To = today (RP_LEDR.cs:4595); Purchase Rpt From = year opening (RP_ALL.cs:7175-7203); Stock, GST, HUID, Sales, Order, Approval already match. Web: Ledger opens blank (`useAccountLedger.ts:44`), Purchase Report today/today (`usePurchaseReport.ts:60`); Cash Bank has no dates (B02).                                                                   | verified 30 Nov                                                 | S                               | WP-R1 / WP-R2         |
|  [ ] G50 | Ledger Report                      | UI sends only view/acCode/from/to/withZero/fineType; desktop filters Type, Ac Group, Khata, Ref by, City, Area, State, Balance Type, Opening Balance, Half Month, Gold Col (API parses most) | M    | WP-R1 |
|  [ ] G51 | Ledger Report                      | Voucher zoom for all ~25 desktop voucher forms (only Fine Jv zooms); reuse the HUID zoomHandler                                                                                              | S–M  | WP-R1 |
|  [ ] G52 | Ledger Report                      | In Out / Ac Sale / Ac Purc; fine prints Gold/Silver; voucher-wise summaries; JmaUdr; OP_LDR ageing union (WP-20 study gaps 1–8)                                                              | M–L  | WP-R1 |
|  [ ] G55 | Stock Report                       | LC box; print content per dimension (D8); EMP ISU adjustment (verify)                                                                                                                        | S–M  | WP-R1 |
|  [ ] G56 | Tag Stock                          | Counter print (CntrTagSumRpt / CntrTagStkRpt); Zero Tag Id and Tag Less 2 Time checks                                                                                                        | M    | WP-R1 |
|  [ ] B111 | Ledger Report Detail and Voucher Summary omit the **opening balance row** and leave the opening out of the Dr/Cr footer totals (footer Cr ₹1,965.50 instead of ₹3,199.50; gold 0 instead of 8.370), although Closing includes it (`accountLedgerQueries.ts:374-420`). Desktop inserts an `Op Balance` row and adds the opening to the running Dr/Cr totals (RP_LEDR.cs:7023-7083, :7197-7231; Voucher Summary :7841-7900, :7994-8040). | Mac QA 1 Dec | S | WP-R1 |
|  [ ] U114 | Ledger Report "Closing Amt" tile shows a Dr balance as a negative number (-40,000.00) while the grid says 40,000.00 Dr; desktop labels Cr/Dr (RP_LEDR.cs:7038-7042). | Mac QA scenarios 1 Dec | S | WP-R1 |
|  [ ] U115 | Ledger Detail's Remark column joins every remark of the voucher, other parties' lines too; desktop shows the voucher's first remark (RP_LEDR.cs:6894, :7178-7181). | Mac QA 1 Dec | S | WP-R1 |
|  [ ] U128 | Tag Stock (Lite): shows a Location filter that is not available in Lite and leaks the code "scope-mismatch". | Mac QA 1 Dec | S | WP-R1 |
|  [ ] U129 | Stock Report opens without focus on From (desktop focuses the from-date). | Mac QA 1 Dec | S | WP-R1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55750'; $env:PARITY_API_PORT='55751'; $env:PARITY_WEB_PORT='55752'; $env:PARITY_TEST_PROJECT='wp-r1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55751"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-R1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-R1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-R1.md (this brief) first.
Work only in this worktree on branch agent/wp-r1-mac-ledger-report-stock-report-tag-stock; use port slot 15 (PARITY_TEST_PORT=55750, API 55751, web 55752).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
