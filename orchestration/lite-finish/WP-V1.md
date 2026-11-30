# WP-V1 — Cash/Bank vouchers

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v1-cash-bank-vouchers` (own worktree, from `origin/main`) |
| Port slot | 9 — `PARITY_TEST_PORT=55690`, `PARITY_API_PORT=55691`, `PARITY_WEB_PORT=55692`, `PARITY_TEST_PROJECT=wp-v1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/cashBank*`, `PaymentForm.tsx` |
| Closes | B08, B09, G20, G21, U11, B38, G60 |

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
|  [ ] B08 | Payment screen banner says "Payment edit is not available — delete and re-enter" while it does send `PUT /payments/:vchNo`.                                                                                                                                       | PaymentForm.tsx:~507                                                     | S    | WP-V1 |
|  [ ] B09 | Multi-line Cash/Bank vouchers cannot be edited (save disabled, no `PUT …/multi`).                                                                                                                                                                                 | PaymentForm.tsx:~540                                                     | M    | WP-V1 |
|  [ ] G20 | Bank Received / Payment            | Per-row Chq No, Clearing Dt, Charges, Kasar, Remark in the grid (API already supports them)                                                                                          | M    | WP-V1 |
|  [ ] G21 | Cash/Bank                          | Saved-voucher cheque print (ChqPrint<book>) after reopening                                                                                                                          | S    | WP-V1 |
|  [ ] U11 | Print copy labels (CUSTOMER COPY / ACCOUNT COPY) cannot be chosen in the UI although the API accepts `copy`.                                                                                                                                                                                                                                                                                                              | TR_CASH.cs:3283-3300                                            | S                               | WP-V1                 |
|  [ ] B38 | **Voucher No shows a fixed placeholder, not the next number.** Cash/Bank (`PaymentForm.tsx:281` `placeholder="00001"`) still shows 00001 after receipt 00001 is saved and after reload; Sales shows `auto` and `00001` in two boxes. Desktop shows the book's next number on load and after each save. Check every voucher form. | business test 1 Dec | S | WP-V1, WP-T3 (each lane its screen) |
|  [ ] G60 | Cash Received / Payment (single-line) | No narration box in single-line mode (only multi-line rows have Remark). Desktop TR_CASH always carries the row description CASH_DATA.IT_DESC (kept even in DELETE_DATA, TR_CASH.cs:3217); receipts saved in single mode have none. | S | WP-V1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55690'; $env:PARITY_API_PORT='55691'; $env:PARITY_WEB_PORT='55692'; $env:PARITY_TEST_PROJECT='wp-v1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55691"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V1.md (this brief) first.
Work only in this worktree on branch agent/wp-v1-cash-bank-vouchers; use port slot 9 (PARITY_TEST_PORT=55690, API 55691, web 55692).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
