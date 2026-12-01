# WP-A2F — **(Mac)** Follow-up of merged WP-A2: Enter on the shared voucher Date box advances, save refusals shown at the top, F-key strip fits

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-a2f-mac-follow-up-of-merged-wp-a2-enter-on-t` (own worktree, from `origin/main`) |
| Port slot | 29 — `PARITY_TEST_PORT=55890`, `PARITY_API_PORT=55891`, `PARITY_WEB_PORT=55892`, `PARITY_TEST_PROJECT=wp-a2f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `components/VoucherChrome.tsx`, `DesktopDateInput.tsx`, the shell message area, `FormKeys.tsx` strip |
| Closes | B121, U100, U101 |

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
|  [x] B121 | *(WP-A2F: Enter in the shared header follows each desktop form: Date → Ref No → the party on Sales, Purchase, both quotations, Consi Purc and the four repair forms (TR_SALE.cs:17136-17160, :19450-19457; TR_PURC.cs:14441-14473; TR_REP_REC.cs:5242-5266, :6165-6172); Date → the tag entry on Physical Stock and Stone/Dm-Cf (TR_PHYSTK.cs:4379-4390); Employe → Bank → Vch Desc → Save focused (TR_REP_REC.cs:5496-5543); never onto the action bar. Browser cases for all eleven VoucherChrome screens (voucher-shell module). Screens with their own date box, Hallmark Purchase included, take the shared box in their lanes (U08).)* **Enter on the shared voucher Date box does nothing**, so keyboard entry stops at the date on Sales, Purchase and the other screens using the shell: `VoucherChrome.tsx:108` renders DesktopDateInput without `onAdvance` (DesktopDateInput.tsx:51, :135). Desktop moves on from the date (TR_SALE.cs:17136-17160). **High.** | Mac QA 1 Dec | S | WP-A2 (follow-up) |
|  [ ] U100 | *(WP-A2F: after a save the shell pins the screen's refusal box to the top of the work area on every screen, visual only (no MsgBox modality, no focus move, desktop-adaptations.md); Sales and Purchase refuse an empty bill with the desktop texts "Please Insert Party and try", "Please Insert Item Value Nat Amount  = 0 and try" and "Please Insert Party Entry And Try....." (TR_SALE.cs:15076-15094, TR_PURC.cs:12845-12851, :12897-12904). Open: the other writers' wording. Sales Return refuses a blank party with "customer account (acCode) is required" though TR_SALE_RTN has no party refusal and says "Please Insert Item Value and try" (TR_SALE_RTN.cs:12405), WP-T2; Sales Order says "Customer is required" where TR_SALE_ORD.cs:9040 says "Please Insert Party and try", WP-T3; Tag Opening's "tag opening requires at least one tag line", WP-M2.)* Save refusals appear below the fold: Sales ("at least one line item is required"), Sales Return and others render the message under the items grid, off screen at 1366×768, with nothing at the top where the operator is. Desktop shows a MsgBox in front of the form. Show it in the shared shell (and use the desktop texts). | Mac QA 1 Dec | S | WP-A2 (follow-up) |
|  [x] U101 | *(WP-A2F: the strip keeps one row fitted to the width on every Lite screen that shows it, at 1366 and 1512 px; what does not fit is under More, and all 18 accelerators the desktop binds stay reachable, MDI_FORM.cs:12458-12530.)* The compact F-key strip (WP-A2) overflows to the right and is clipped ("Ctrl+F5 Bill-") on Sales, Books and others at 1512 px; more at 1366. | Mac QA 1 Dec | S | WP-A2 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55890'; $env:PARITY_API_PORT='55891'; $env:PARITY_WEB_PORT='55892'; $env:PARITY_TEST_PROJECT='wp-a2f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55891"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-A2F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-A2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-A2F.md (this brief) first.
Work only in this worktree on branch agent/wp-a2f-mac-follow-up-of-merged-wp-a2-enter-on-t; use port slot 29 (PARITY_TEST_PORT=55890, API 55891, web 55892).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
