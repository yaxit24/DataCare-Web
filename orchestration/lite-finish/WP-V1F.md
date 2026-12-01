# WP-V1F — **(Mac)** Follow-up of merged WP-V1: bank charges slot, cheque payee cleared, focus after save, bank-mode cheque fields

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v1f-mac-follow-up-of-merged-wp-v1-bank-charg` (own worktree, from `origin/main`) |
| Port slot | 30 — `PARITY_TEST_PORT=55900`, `PARITY_API_PORT=55901`, `PARITY_WEB_PORT=55902`, `PARITY_TEST_PROJECT=wp-v1f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/cashBank*`, `PaymentForm.tsx`, bank book seed |
| Closes | B117, B118, U116, U117, U122 |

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
|  [ ] B117 | Bank Received with Charges is refused "bank-charges account is not configured: book BKR slot 3 is missing": the BKR/BKP books WP-V1 seeds have slots 1-2 only; desktop Bank_Ledr posts charges to slot 3 (Ac_Ledr.cs:585-610, the `C.SR_NO = 3` leg). Seed slot 3 (verify the desktop template's charges account). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [ ] B118 | Bank Payment single-line: after a cheque save, Chq Ac Name, Bank Name and PAN stay filled and the next party pick fills the payee only when empty, so the next cheque carries the old payee. Desktop clears every box after save (TR_CASH.cs:2609-2619) and always sets the payee on a BANK PAY party pick (:2297-2300). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [ ] U116 | Cash/Bank: focus is lost after Save; desktop writes the next number into Voucher No and focuses it (TR_CASH.cs:2674-2683, :2738). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [ ] U117 | Single-line Bank Received/Payment in BANK mode has no Chq No, Clearing Date or Charges, and a BANK-mode voucher reopens as CHEQUE; the desktop bank layout always has these columns (TR_CASH.cs:1754-1772). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [ ] U122 | Cash/Bank delete refused by the lock date shows "PeriodLockValidationError" instead of the desktop text (`PaymentForm.tsx:238`; TR_CASH.cs:3207-3209), and delete asks for confirmation before the lock check (desktop checks the lock first, TR_SALE.cs:16306-16316, TR_CASH.cs:3207-3216). | Mac QA 1 Dec | S | WP-V1F |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55900'; $env:PARITY_API_PORT='55901'; $env:PARITY_WEB_PORT='55902'; $env:PARITY_TEST_PROJECT='wp-v1f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55901"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V1F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V1F.md (this brief) first.
Work only in this worktree on branch agent/wp-v1f-mac-follow-up-of-merged-wp-v1-bank-charg; use port slot 30 (PARITY_TEST_PORT=55900, API 55901, web 55902).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
