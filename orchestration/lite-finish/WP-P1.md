# WP-P1 — **(Windows)** Print content parity (D8): purchase/sales-return/order/Wh variants, master prints, Tag Print labels

Wave 3 — prints, restore, share (3 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-p1-windows-print-content-parity-d8-purchase` (own worktree, from `origin/main`) |
| Port slot | 21 — `PARITY_TEST_PORT=55810`, `PARITY_API_PORT=55811`, `PARITY_WEB_PORT=55812`, `PARITY_TEST_PROJECT=wp-p1` |
| Depends on | WP-T1, WP-T2, WP-T3 and WP-T4 merged ([`ORDER.md`](ORDER.md)) |
| Files you own | (see scope) |
| Closes | G04, G08, G10, G14, G29, G30, B116, G106 |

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
|  [ ] G04 | Purchase            | Print variants: PurcBillA4, PurcBillA4Gst, OldItmSaleVch, KrRecVch; duplicate print                                                                                                                                     | M    | WP-P1         |
|  [ ] G08 | Sales Order         | Order print: old-item (SL_PR_DETL) section                                                                                                                                                                              | S    | WP-P1         |
|  [ ] G10 | Sales Return        | Print variants SalesRtnA4Gst / SalesRtnA4 (after B03)                                                                                                                                                                   | M    | WP-P1         |
|  [ ] G14 | Wh Sales            | Print file choice: `PrintVchSet()` fills `cboPrintfile` from PRINT_MAST on load and prints that layout (TR_WH_SALE.cs:11929-11990, :13751-13805); web prints a fixed HTML. Reuse `salePrintChoice.ts`. Duplicate print. | S–M  | WP-P1         |
|  [ ] G29 | Tag Print                          | Crystal label positions/fonts; physical printer acceptance (K03)                                                                                                                     | M    | WP-P1 |
|  [ ] G30 | Party, Address, Employee, Tax, Group | Master prints (AcMast, PartyMast, EmpMast, TaxMast, GroupMast) as web layouts from the desktop report queries (D8)                                               | M (all five) | WP-P1         |
|  [ ] B116 | Sales invoice PDF: the HSN tax summary prints the taxable value **before** the bill discount (90,000) while tax and TAX_DATA use 89,000. Desktop taxes net minus discount (TR_SALE.cs:19202). | Mac QA scenarios 1 Dec | S | WP-P1 |
|  [ ] G106 | Sales print | (verify) The bill shows neither the customer's opening/closing balance (desktop passes OpAmt/ClAmt, TR_SALE.cs:16503-16507) nor the settlement lines (cash, card, order advance, kasar, balance due). The SalesBillHzGST.RPT layout is not in the repository; confirm the lines from the report fields. | S | WP-P1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55810'; $env:PARITY_API_PORT='55811'; $env:PARITY_WEB_PORT='55812'; $env:PARITY_TEST_PROJECT='wp-p1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55811"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-P1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-P1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-P1.md (this brief) first.
Work only in this worktree on branch agent/wp-p1-windows-print-content-parity-d8-purchase; use port slot 21 (PARITY_TEST_PORT=55810, API 55811, web 55812).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
