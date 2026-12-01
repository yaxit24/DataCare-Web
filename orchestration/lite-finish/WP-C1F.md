# WP-C1F — **(Mac)** Follow-up of merged WP-C1: new-year stock and P&L start, Lock Date box focus, Year Create defaults

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-c1f-mac-follow-up-of-merged-wp-c1-new-year-s` (own worktree, from `origin/main`) |
| Port slot | 32 — `PARITY_TEST_PORT=55920`, `PARITY_API_PORT=55921`, `PARITY_WEB_PORT=55922`, `PARITY_TEST_PROJECT=wp-c1f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/company/balanceTransfer*`, `reports/stockReport/sql.ts` (opening rows only), `masters/year-create`, `masters/companies` lock box |
| Closes | B125, B126, U123, U124 |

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
|  [ ] B125 | **New year after Balance TrFr: Stock Report is empty** — it reads only the session year's stock rows (`reports/stockReport/sql.ts:99`) and the carried item openings are not posted to stock, while Tag Stock still shows the open tags. Desktop posts the openings to stock (Ac_Stock.cs:11-17), so the new year opens with them. **High.** | Mac QA 1 Dec | S | WP-C1F |
|  [ ] B126 | New year: Account Summary still shows last year's income/expense accounts (SALES A/C 6,72,871 Cr, PURCHASE A/C 2,48,073 Dr). Desktop carries only balance-sheet accounts (BtmSchm.cs:2768-2785) and the new year starts them at zero (MS_YEAR.cs:1403-1406). | Mac QA 1 Dec | S | WP-C1F |
|  [ ] U123 | Lock Date box: after Enter focus leaves the box and a rejected date stays; desktop clears to the blank mask and keeps focus (DC_Main.cs:1640-1678). | Mac QA 1 Dec | S | WP-C1F |
|  [ ] U124 | Year Create opens with year and dates blank and the Start Month box visible; desktop fills the next year and 01/04–31/03 and hides the month box (MS_YEAR.cs:883, :917-919, :1035-1047). (verify) Book lists sort by code; desktop by name (DC_Main.cs:1495-1503). | Mac QA 1 Dec | S | WP-C1F |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55920'; $env:PARITY_API_PORT='55921'; $env:PARITY_WEB_PORT='55922'; $env:PARITY_TEST_PROJECT='wp-c1f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55921"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-C1F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-C1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-C1F.md (this brief) first.
Work only in this worktree on branch agent/wp-c1f-mac-follow-up-of-merged-wp-c1-new-year-s; use port slot 32 (PARITY_TEST_PORT=55920, API 55921, web 55922).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
