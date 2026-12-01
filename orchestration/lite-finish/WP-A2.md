# WP-A2 — Shared transaction shell for 1366×768: compact header band, grid gets the space, one bottom action bar (Print, Save, Cancel, Delete, Exit + Alt mnemonics), compact F-key strip, initial focus on the first field, one typed date control

Wave 0 — foundations (run first, 3 sessions, ~2 hours). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-a2-shared-transaction-shell-for-1366-768-co` (own worktree, from `origin/main`) |
| Port slot | 2 — `PARITY_TEST_PORT=55620`, `PARITY_API_PORT=55621`, `PARITY_WEB_PORT=55622`, `PARITY_TEST_PROJECT=wp-a2` |
| Depends on | none ([`ORDER.md`](ORDER.md)) |
| Files you own | `components/` shell/layout pieces, `FormKeys.tsx`, CSS |
| Closes | U02 (shared part), U03, U04, U05, U08, U09, U100, U101, B121 |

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
|  [ ] U02 | **Transaction screens do not fit 1366×768.** *(Shared part done in WP-A2: compact header, bottom bar, one-row F-key strip; Sales shows 0 controls past the edge. Per-screen overflow stays with each lane.)* Sales and Purchase: a 3-row F-key button bar (~130 px) plus header push the items grid to the bottom; the operator sees ~1 item row. Controls past the right edge on Sales Order (22), Wh Sales (17), Approval Rtn (11), Approval Isu (9), Purchase (9), Party Opening (7), Tag Cancel (7), Stock Adjust (5), Item Opening (2), Sales, Tag Opening, Only Tag Entry (1 each). | probe.json; screenshots 38, 40, 41, 43, 07, 08                  | M (shared shell) + S per screen | WP-A2, then each lane |
|  [x] U03 | **No initial focus.** *(WP-A2: GlobalFormKeys focuses the editable Voucher No box, or a field marked `data-initial-focus`, on every screen.)* Every desktop voucher form puts the cursor in **Voucher No** on load (`CurActCtrl = tVchNo`, e.g. TR_SALE.cs:13989, TR_PURC.cs:11891, TR_CASH.cs:2601; `_Activated` re-focuses it, TR_CASH.cs:3402) and in the date when a voucher is opened from a list. No web voucher screen sets focus.                                                                                                         | verified 30 Nov                                                 | S shared + S per screen         | WP-A2                 |
|  [ ] U04 | **Action bar.** *(Shared part done in WP-A2: VoucherChrome bar at the bottom with Alt+P/S/C/D/X via `data-mnemonic`; screens with their own bars adopt it in their lane.)* The desktop bar is Print, Save, Cancel, Delete, Exit with Alt mnemonics `&Print &Save &Cancel &Delete E&xit` on every voucher form (TR_SALE.cs:4877-4936). Web `VoucherChrome.tsx:154-199` has the order but no access keys; screens with their own bars (Sales Order, Sales Return, Wholesale, Payment, Approval) differ in order and position. One bar, Alt+P/S/C/D/X, everywhere.                      | verified 30 Nov                                                 | M shared                        | WP-A2                 |
|  [x] U05 | *(WP-A2: title above the header band, action bar at the bottom.)* Sales/Purchase: the screen title sits between header fields (below VCH NO row), Save sits above the form.                                                                                                                                                                                                                                                                                                                 | screenshots 38, 41                                              | S                               | WP-A2                 |
|  [ ] U08 | Date entry is mixed: *(Shared part done in WP-A2: VoucherChrome uses the typed DesktopDateInput; screens with their own date fields switch in their lane.)* native date pickers (dd/mm/yyyy) on vouchers, typed DD/MM/YY on Party. Use one typed date control with the desktop's Enter flow.                                                                                                                                                                                                                                                                     | screenshots 10, 41                                              | M shared                        | WP-A2                 |
|  [x] U09 | *(WP-A2: one compact strip.)* The global F-key bar duplicates the desktop's MDI shortcuts as large buttons on every transaction screen. Keep the keys, show them compactly (status-bar strip or a "?" overlay).                                                                                                                                                                                                                                         | screenshots 38, 41                                              | S                               | WP-A2                 |
|  [ ] U100 | Save refusals appear below the fold: Sales ("at least one line item is required"), Sales Return and others render the message under the items grid, off screen at 1366×768, with nothing at the top where the operator is. Desktop shows a MsgBox in front of the form. Show it in the shared shell (and use the desktop texts). | Mac QA 1 Dec | S | WP-A2 (follow-up) |
|  [ ] U101 | The compact F-key strip (WP-A2) overflows to the right and is clipped ("Ctrl+F5 Bill-") on Sales, Books and others at 1512 px; more at 1366. | Mac QA 1 Dec | S | WP-A2 (follow-up) |
|  [ ] B121 | **Enter on the shared voucher Date box does nothing**, so keyboard entry stops at the date on Sales, Purchase and the other screens using the shell: `VoucherChrome.tsx:108` renders DesktopDateInput without `onAdvance` (DesktopDateInput.tsx:51, :135). Desktop moves on from the date (TR_SALE.cs:17136-17160). **High.** | Mac QA 1 Dec | S | WP-A2 (follow-up) |

Shared items: `U02`: only your screens' overflow, after WP-A2.

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55620'; $env:PARITY_API_PORT='55621'; $env:PARITY_WEB_PORT='55622'; $env:PARITY_TEST_PROJECT='wp-a2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55621"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-A2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-A2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-A2.md (this brief) first.
Work only in this worktree on branch agent/wp-a2-shared-transaction-shell-for-1366-768-co; use port slot 2 (PARITY_TEST_PORT=55620, API 55621, web 55622).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
