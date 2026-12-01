# WP-M1 — Masters + Party Opening + Daily Rate

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m1-masters-party-opening-daily-rate` (own worktree, from `origin/main`) |
| Port slot | 12 — `PARITY_TEST_PORT=55720`, `PARITY_API_PORT=55721`, `PARITY_WEB_PORT=55722`, `PARITY_TEST_PROJECT=wp-m1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/masters/*`, `finance/partyOpening.ts`, master pages, daily-rate page |
| Closes | B19, U12, U22, G31, G32, G33, G38, G39, B31, B110, U109, U111, U104 |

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
|  [x] B19 | Stale code comment in autoItem.ts says TAX_FREE_ITEM / EMP_COM_PRC are missing (they are written).                                                                                                                                                                | modules/masters/autoItem.ts                                              | S    | WP-M1 |
|  [x] U12 | Daily Rate: no "You Have No Print Rights....." text (generic 403); no "Error Found: … Click Ok to Exit." on save failure.                                                                                                                                                                                                                                                                                                 | MS_RATE.cs:1839, :2024                                          | S                               | WP-M1                 |
|  [x] U22 | Party Opening has no Print button (desktop Print only checks rights and shows the no-rights message).                                                                                                                                                                                                                                                                                                                     | TR_AC_OPBL.cs:2631                                              | S                               | WP-M1                 |
|  [x] G31 | Party                                | Not a gap: City/Mobile checks are for named registrations only (MS_ACCT.cs:7668, :7680); the general mobile rule is ported.                                      | —            | —             |
|  [x] G32 | Employee                             | F1 account help can create a new account (Q13)                                                                                                                   | S            | WP-M1         |
|  [x] G33 | Group, Tax                           | N58: company setup seeds no tax/group help accounts (seeding, not the screens)                                                                                   | M            | WP-M1         |
|  [x] G38 | Item Opening                         | Record the "this year's book 000 only" read in desktop-adaptations.md                                                                                            | S            | WP-M1         |
|  [x] G39 | Party Opening (D15)                  | Location-wise contra opening (OpStk_Val, TR_AC_OPBL.cs:2246, :3314-3360): CONTRA_DATA book 017 JV + Contra_Ledr, run on every form load (:2246), with the confirmation when LOCT_MAST has >1 row. Done (WP-M1); see desktop-adaptations.md | M            | WP-M1         |
|  [ ] B31 | **Daily Rate: Enter on Gold Rate does not move to Silver Rate.** It formats the value and keeps focus, so the silver rate is typed into the gold box (typing `76500` Enter `92000` left Gold = 76500.01, Silver empty). Desktop sends TAB on Enter from the date, gold, purchase and oz rates (MS_RATE.cs:2298, :2303-2310, :2466-2504) and focuses the grid after the silver rate (:2366). | business test 1 Dec | S | WP-M1 |
|  [ ] B110 | **Party Opening can copy one party's opening into another.** After an opening loads, Party Code stays editable; typing another code and saving creates an identical OP_DATA/OP_DETL/AC_DATA opening for that party, and the page keeps the saved opening loaded (`ac-opbl/page.tsx:300-335,395-405`). Desktop makes Party Code read-only once loaded (TR_AC_OPBL.cs:2622) and clears after "Data Are Saved." (:2830-2831). **High.** | Mac QA 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U109 | Party Opening keyboard: the tab order goes Party Code → opening heads → bills (desktop enters the bill grid first, TR_AC_OPBL.cs:3016-3030); Enter on the last Cr/Dr adds a row but leaves focus on the old row (desktop moves to the new row's VchNo, :3111-3122). | Mac QA 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U111 | Address master at 1366×768: Print/Save/Cancel/Delete/Exit sit below the viewport inside an inner scroll area (y 802-834). Desktop keeps them in the bottom panel PnlBotam (MS_ADD_MAST.cs:2960-3018). | Mac QA 1 Dec | S | WP-M1 (follow-up) |
|  [ ] U104 | U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). | Mac QA 1 Dec | S | WP-T2, WP-T3, WP-T4, WP-M1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55720'; $env:PARITY_API_PORT='55721'; $env:PARITY_WEB_PORT='55722'; $env:PARITY_TEST_PROJECT='wp-m1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55721"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-M1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-M1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M1.md (this brief) first.
Work only in this worktree on branch agent/wp-m1-masters-party-opening-daily-rate; use port slot 12 (PARITY_TEST_PORT=55720, API 55721, web 55722).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
