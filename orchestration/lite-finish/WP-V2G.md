# WP-V2G — **(Mac)** Contra / Fine Jv follow-ups from the Win(2) desktop comparison: grid by Enter, `<` `>` voucher buttons, Fine Jv Time and Day, no red total on an empty form (PR #391)

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v2g-mac-contra-fine-jv-follow-ups-from-the-w` (own worktree, from `origin/main`) |
| Port slot | 35 — `PARITY_TEST_PORT=55950`, `PARITY_API_PORT=55951`, `PARITY_WEB_PORT=55952`, `PARITY_TEST_PROJECT=wp-v2g` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/contra*` (with `contraEntryClock.ts`), `fineJv*`, `routes/contra.ts`, `routes/fineJv.ts`, their pages, `components/ContraClock.tsx`, `components/ContraStepButtons.tsx`, `lib/contraKeys.ts`, `web/apps/web/test/features/modules/contraEntry*.mjs`, `contraClockChecks.mjs` and `fineJv*.mjs` with their case files; the two route lines of `modules/rbac/routePolicy.ts` and the route count of `routePolicy.test.ts` (merge hot spots) |
| Closes | U212, U214, U216, U217 |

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
|  [x] U212 | **Contra: the grid cannot be reached with Enter.** Desktop: Enter in the date goes straight to grid row 1 (`TR_CONTRA.cs:3247-3281`). Web: Enter walks Day, Time, Employee and stops on the row-1 Dr/Cr `<select>`, which ignores Enter (`contra/page.tsx:319, :323, :395`), so Tab or the mouse is needed. Contra twin of U108; found on web 35e1b188, re-check after #365 (WP-V2F) and #369 (WP-A2F): on `main` the row-1 Dr/Cr select still has no Enter handling. Verify: Vch No, Enter, date, Enter, account, … fills a voucher with Enter only; Esc lands in Employee. Medium. | Win(2) compare 1 Dec (C3-05) Win(2) 2 Dec Lite re-check: fixed on 1b7f9b08 (WP-V2G): Enter in the date lands on Dr/Cr row 1, Enter there goes to Account, Esc lands in Employee, Day and Time are no tab stops (C3L-contra-walk-web.png); the Fine Jv leftovers are U252. | S | WP-V2F |
|  [ ] U214 | **`<` / `>` voucher buttons missing on Cash Received/Payment, Bank Received/Payment, Contra and Fine Jv.** Desktop (`TR_CASH.cs:3516-3550`, `TR_CONTRA.cs:3317`) steps to the previous/next voucher and shows the `Last Record...` message; the web has only Up/Down, while Sales has ◀ ▶ in `VoucherChrome.tsx:79-84` as recorded (desktop-adaptations.md:68). Verify: ▶ on the last voucher goes to the new number, again shows `Last Record...`. Low. **Contra and Fine Jv done (WP-V2G): `<` and `>` at the left of the action bar, `components/ContraStepButtons.tsx`, which presses Down and Up in the Vch No box; Cash/Bank is still open (WP-V1F) and may copy or generalize that component for its Voucher No box.** | Win(2) compare 1 Dec (C3-08) Win(2) 2 Dec Lite re-check: fixed on Contra and Fine Jv (WP-V2G, > on the last voucher shows Last Record...); still reproduces on Cash Received, Cash Payment, Bank Received and Bank Payment (the action bar has Save Receipt and Recent vouchers only). | S | WP-V1F (Cash/Bank), WP-V2F (Contra, Fine Jv) |
|  [x] U216 | **Fine Jv header has no Time and Day boxes.** Desktop saves VCH_TIME = date + `mTime` and shows the weekday (`TR_CONTRA.cs:2369, :2801`); web has neither (`fine-jv/page.tsx:265-305`). Verify: header shows time and weekday, weekday follows the date. Low. **Done (WP-V2G): the boxes are on Fine Jv; the Time is the clock the server issues (`GET /fine-jv/clock`) and the voucher stores it as VCH_TIME and ENTRY_TIME (the review of PR 391 asked that the clock shown is the clock stored); Contra's Time works the same (`GET /contra/clock`).** | Win(2) compare 1 Dec (C3-11) Win(2) 2 Dec Lite re-check: fixed on 1b7f9b08 (WP-V2G): web Fine Jv shows Time and Day and has CrFine and DrFine columns; the header still carries Book, Year and Location boxes (recorded web header) and the Voucher No placeholder is U251. | S | WP-V2F |
|  [x] U217 | **Contra shows a red `Dr must equal Cr` on an empty form and after a save** (`equal` needs a total above 0, `contra/page.tsx:82, :494-495`). Verify: fresh Contra and the screen after a save show no red text. Low. | Win(2) compare 1 Dec (C3-12): contra1-saved-web.png Win(2) 2 Dec Lite re-check: fixed on 1b7f9b08 (WP-V2G): the fresh and the just-saved Contra show Dr 0 and Cr 0 in blue-grey, no red chip (C3L-contra-open-web.png, C3L-contra-saved-web.png). | S | WP-V2F |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55950'; $env:PARITY_API_PORT='55951'; $env:PARITY_WEB_PORT='55952'; $env:PARITY_TEST_PROJECT='wp-v2g'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55951"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V2G)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V2G of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V2G.md (this brief) first.
Work only in this worktree on branch agent/wp-v2g-mac-contra-fine-jv-follow-ups-from-the-w; use port slot 35 (PARITY_TEST_PORT=55950, API 55951, web 55952).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
