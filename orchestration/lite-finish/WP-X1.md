# WP-X1 — Shared save guards + per-voucher USER_UPDATE/DELETE override, adopted by every writer

Wave 0 — foundations (run first, 3 sessions, ~2 hours). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-x1-shared-save-guards-per-voucher-user-upda` (own worktree, from `origin/main`) |
| Port slot | 3 — `PARITY_TEST_PORT=55630`, `PARITY_API_PORT=55631`, `PARITY_WEB_PORT=55632`, `PARITY_TEST_PROJECT=wp-x1` |
| Depends on | none ([`ORDER.md`](ORDER.md)) |
| Files you own | new `modules/shared/saveGuards.ts`, writer call sites (one line each) |
| Closes | X01, X02, G02, G05 (refusals), G07 (refusals), G09, G22, G35 (refusals), B100 |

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
|  [x] X01 | One shared "save guards" module for the desktop refusals repeated across forms: voucher date in the current year, company type B (Q12), employee code mandatory, cheque/card needs bank, current voucher number changed | S–M  | WP-X1 |
|  [x] X02 | Per-voucher USER_UPDATE/USER_DELETE override everywhere (G22)                                                                                                                                                           | M    | WP-X1 |
|  [x] G02 | Purchase            | Save refusals: date outside year, company type B (Q12), cheque/card without bank                                                                                                                                        | S    | WP-X1         |
|  [ ] G05 | Purchase Rtn        | Employee code prefill/help/mandatory; year and type-B refusals (year and type-B refusals done in WP-X1; the employee field and its mandatory check remain)                                                                                                                                                          | S    | WP-T1 / WP-X1 |
|  [ ] G07 | Sales Order         | Employee field + mandatory; cash received limit; type B; last-year confirm (Q14) (employee-mandatory, type-B and after-closing refusals done in WP-X1; cash limit and the Q14 confirmation remain)                                                                                                                                        | S    | WP-T3         |
|  [x] G09 | Sales               | Year-range refusal (sales.ts never calls assertFiscalDateTx); type B                                                                                                                                                    | S    | WP-X1         |
|  [x] G22 | Cash/Bank, Contra, stock, approval | Per-voucher USER_UPDATE / USER_DELETE override (only sales honour it)                                                                                                                | M    | WP-X1 |
|  [ ] G35 | Tag Opening / Only Tag Entry         | Save refusals: invalid VchNo, company type B, employee mandatory (VchNo, type-B and after-closing refusals done in WP-X1; the employee check waits for G34's field, and the web still refuses a date before the year opening, which TR_TAG_OPBL.cs:10767 allows)                                                                                                 | S            | WP-M2 / WP-X1 |
|  [ ] B100 | **A second tax master at the same rate stops all billing.** Creating any tax at 3% (Tax master, an ordinary operator action) makes every 3% sale refuse with "tax rate maps to multiple configurations: 3": the Sales page sends only the percentage and `taxPolicy.ts:136-145` resolves TAX_MAST by rate. Desktop takes the tax by code — the company/book tax code `MsTaxCode` (TR_SALE.cs:14170), item/party tax by TAX_NAME (:18664-18732). Send and resolve the tax **code**. **High.** | Mac QA 1 Dec | S | WP-X1 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55630'; $env:PARITY_API_PORT='55631'; $env:PARITY_WEB_PORT='55632'; $env:PARITY_TEST_PROJECT='wp-x1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55631"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-X1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-X1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-X1.md (this brief) first.
Work only in this worktree on branch agent/wp-x1-shared-save-guards-per-voucher-user-upda; use port slot 3 (PARITY_TEST_PORT=55630, API 55631, web 55632).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
