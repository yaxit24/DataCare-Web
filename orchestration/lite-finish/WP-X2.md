# WP-X2 — Shared lookup and help: LookupPicker blank Enter, width, MS_HELP behaviour; sidebar active state; party balance banner

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-x2-shared-lookup-and-help-lookuppicker-blan` (own worktree, from `origin/main`) |
| Port slot | 24 — `PARITY_TEST_PORT=55840`, `PARITY_API_PORT=55841`, `PARITY_WEB_PORT=55842`, `PARITY_TEST_PROJECT=wp-x2` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `components/LookupPicker.tsx`, `lib/lookupEnter.ts`, a shared help component, sidebar/nav, the balance banner |
| Closes | B32, U26, U27, U28, U30, X06, U112, U113 |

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
|  [x] B32 | **Shared LookupPicker: Enter on a blank code picks the first row of a list the operator never saw.** Item master Pr Code → DM DIAMOND; Purchase blank Tag cell → tag RNG000001 (see B39). Desktop opens the MS_HELP dialog when the typed code is not found, blank included, and fills only on a pick (e.g. MS_ITEM.cs:3081-3110). Blank Enter must move on (optional cells) or open the help (mandatory cells), never pick. | business test 1 Dec | M | WP-X2 |
|  [x] U26 | Sidebar highlights two menus at once (Cash Received and Bank Received on `/txn/receipt?mode=BANK`): the active match ignores the query string. | business test 1 Dec | S | WP-X2 |
|  [x] U27 | F1/Enter help on Party (and other masters) opens as an inline table below the form, scrolling the page, instead of a dialog over the field (MS_HELP). | business test 1 Dec | S | WP-X2 |
|  [x] U28 | LookupPicker dropdown is as narrow as its code box (66 px on Item Pr Code): names wrap one word per line. Desktop help is a wide dialog with per-call column widths (ColWidth). | business test 1 Dec | S | WP-X2 |
|  [x] U30 | Party balance banner shows `₹0 Dr` for a party whose ledger balance is 0.20 Cr after a rounded sale: small balances are rounded away and the side is wrong. | business test 1 Dec | S | WP-X2 |
|  [x] X06 | One shared F1/Enter help with the desktop MS_HELP behaviour, used by every screen: a dialog over the field; search in the **current** column (Left/Right switch column and clear the text); with the default HELP_SERCH 'S' columns ending L/M keep the values that start with the text (`LIKE x%`, MS_HELP.cs:1778; `%x%` only in mode 'M', :1887, and after one registration's F1, :1672-1720), W a weight range (+0.3), others numeric `>=` (:1745-1815, :2162-2180). Today each screen has its own help and Party's group help searches only the code column, so "SUNDRY DEB" finds nothing. Includes B32, U27, U28. | M | WP-X2 |
|  [ ] U112 | Shared initial focus: `GlobalFormKeys.tsx:46` takes focus only when it is free; after a sidebar click the nav link holds it, so `data-initial-focus` is skipped and screens add their own mount focus (Daily Rate, Party Opening in #349). Treat focus on a nav link as free; then U104's other screens need only `data-initial-focus`. | Mac QA 1 Dec | S | WP-X2 |
|  [ ] U113 | LookupPicker opens its list on F1 even when read-only (`LookupPicker.tsx:214-218`); screens swap in a plain input to lock a code (PartyCodeBox, #349). F1 must do nothing on a read-only picker. | Mac QA 1 Dec | S | WP-X2 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55840'; $env:PARITY_API_PORT='55841'; $env:PARITY_WEB_PORT='55842'; $env:PARITY_TEST_PROJECT='wp-x2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55841"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-X2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-X2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-X2.md (this brief) first.
Work only in this worktree on branch agent/wp-x2-shared-lookup-and-help-lookuppicker-blan; use port slot 24 (PARITY_TEST_PORT=55840, API 55841, web 55842).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
