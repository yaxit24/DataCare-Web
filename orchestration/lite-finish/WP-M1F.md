# WP-M1F — **(Mac)** Follow-up of merged WP-M1: Party Opening locked code + clear after save + keyboard order, Address action bar, initial focus on Party Opening and Daily Rate

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m1f-mac-follow-up-of-merged-wp-m1-party-open` (own worktree, from `origin/main`) |
| Port slot | 28 — `PARITY_TEST_PORT=55880`, `PARITY_API_PORT=55881`, `PARITY_WEB_PORT=55882`, `PARITY_TEST_PROJECT=wp-m1f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `finance/partyOpening.ts`, `txn/ac-opbl`, `masters/addresses`, `txn/daily-rate` |
| Closes | B110, U109, U111, U104 (Party Opening, Daily Rate) |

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
|  [x] B110 | **Party Opening can copy one party's opening into another.** After an opening loads, Party Code stays editable; typing another code and saving creates an identical OP_DATA/OP_DETL/AC_DATA opening for that party, and the page keeps the saved opening loaded (`ac-opbl/page.tsx:300-335,395-405`). Desktop makes Party Code read-only once loaded (TR_AC_OPBL.cs:2622) and clears after "Data Are Saved." (:2830-2831). **High.** Done (WP-M1F): the code is a read-only box while an opening is loaded, and Save, Delete and Cancel clear the screen; see desktop-adaptations.md. | Mac QA 1 Dec | S | WP-M1 (follow-up) |
|  [x] U109 | Party Opening keyboard: the tab order goes Party Code → opening heads → bills (desktop enters the bill grid first, TR_AC_OPBL.cs:3016-3030); Enter on the last Cr/Dr adds a row but leaves focus on the old row (desktop moves to the new row's VchNo, :3111-3122). Done (WP-M1F): the grid sits under Party Code, Enter in the code enters it, Enter on a blank VchNo goes to Opening Amount, Enter on Amount reaches Cr/Dr (it skipped it), and the new row's VchNo takes the cursor. | Mac QA 1 Dec | S | WP-M1 (follow-up) |
|  [x] U111 | Address master at 1366×768: Print/Save/Cancel/Delete/Exit sit below the viewport inside an inner scroll area (y 802-834). Desktop keeps them in the bottom panel PnlBotam (MS_ADD_MAST.cs:2960-3018). Done (WP-M1F): the shared action bar, fixed to the bottom, with Alt+P/S/C/D/X; see desktop-adaptations.md. | Mac QA 1 Dec | S | WP-M1 (follow-up) |
|  [x] U104 | *(WP-S5, 20 Dec: DONE. First focus passes: Sales Order, Party Opening, Daily Rate `voucher-shell.chrome.first-focus.*`; Sales Return `sales-return.entry.date-today-and-focus`; Wh Sales `wholesale-sale.focus.voucher-no-on-open`.)* *(WP-S3: Sales Order still open, `txn/sales-order/page.tsx` is in PR #431; Sales Return was done in WP-T2.)* U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return *(done in WP-T2)*, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | *(WP-S4A: Sales Order opens in Order number (TR_SALE_ORD.cs:8361 `CurActCtrl = tVchNo`, :9986 Activated), Party Opening in Party Code, Daily Rate in Vch Date; cases `voucher-shell.chrome.first-focus.*`.)* Mac QA 1 Dec *(Win(2) verify round 2, 20 Dec, PR #458: every screen named here focuses its first field; Stock Adjust, Tag Cancel and Company still open with no focus, filed as U249.)* | S | WP-T2, WP-T3, WP-T4, WP-M1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55880'; $env:PARITY_API_PORT='55881'; $env:PARITY_WEB_PORT='55882'; $env:PARITY_TEST_PROJECT='wp-m1f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55881"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-M1F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-M1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M1F.md (this brief) first.
Work only in this worktree on branch agent/wp-m1f-mac-follow-up-of-merged-wp-m1-party-open; use port slot 28 (PARITY_TEST_PORT=55880, API 55881, web 55882).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
