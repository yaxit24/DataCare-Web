# WP-X1F — **(Mac)** Follow-up of merged WP-X1: resolve the transaction tax by code, not rate

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-x1f-mac-follow-up-of-merged-wp-x1-resolve-th` (own worktree, from `origin/main`) |
| Port slot | 26 — `PARITY_TEST_PORT=55860`, `PARITY_API_PORT=55861`, `PARITY_WEB_PORT=55862`, `PARITY_TEST_PROJECT=wp-x1f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/shared/taxPolicy.ts`, the callers that pass the tax, Sales page tax field |
| Closes | B100 |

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
|  [x] B100 | **A second tax master at the same rate stops all billing.** *(WP-X1F: the Sales page sends the code: its Tax list offers the TAX_MAST header rows and a new bill opens with the default from `GET /sales/taxes`. Sales Order and Sales Return still send only the rate, and Purchase / Purchase Rtn do when their Tax Code box is blank.)* Creating any tax at 3% (Tax master, an ordinary operator action) makes every 3% sale refuse with "tax rate maps to multiple configurations: 3": the Sales page sends only the percentage and `taxPolicy.ts:136-145` resolves TAX_MAST by rate. Desktop takes the tax by code — the company/book tax code `MsTaxCode` (TR_SALE.cs:14170), item/party tax by TAX_NAME (:18664-18732). Send and resolve the tax **code**. **High.** | Mac QA 1 Dec | S | WP-X1 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55860'; $env:PARITY_API_PORT='55861'; $env:PARITY_WEB_PORT='55862'; $env:PARITY_TEST_PROJECT='wp-x1f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55861"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-X1F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-X1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-X1F.md (this brief) first.
Work only in this worktree on branch agent/wp-x1f-mac-follow-up-of-merged-wp-x1-resolve-th; use port slot 26 (PARITY_TEST_PORT=55860, API 55861, web 55862).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
