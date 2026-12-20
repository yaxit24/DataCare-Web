# WP-A2 — Shared transaction shell for 1366×768: compact header band, grid gets the space, one bottom action bar (Print, Save, Cancel, Delete, Exit + Alt mnemonics), compact F-key strip, initial focus on the first field, one typed date control

Wave 0 — foundations (run first, 3 sessions, ~2 hours). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-a2-shared-transaction-shell-for-1366-768-co` (own worktree, from `origin/main`) |
| Port slot | 2 — `PARITY_TEST_PORT=55620`, `PARITY_API_PORT=55621`, `PARITY_WEB_PORT=55622`, `PARITY_TEST_PROJECT=wp-a2` |
| Depends on | none ([`ORDER.md`](ORDER.md)) |
| Files you own | `components/` shell/layout pieces, `FormKeys.tsx`, CSS |
| Closes | U02 (shared part), U03, U04, U05, U08, U09, U249 |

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
|  [x] U02 | *(WP-L1, 20 Dec: done. The big voucher screens are laid out as the desktop forms (`desk-form` in `globals.css`, from each form's InitializeComponent geometry: captions beside 22 px boxes, the grids at the desktop's place and height with their own scroll, the totals list beside the footer panels; DOM and Enter order unchanged). Sales, Purchase, Sales Return, Wh Sales, Sales Order, Purchase Return, Hallmark Sale, Tour, Tour Return and Company now have no work-area scroll at 1366x768 (cases `voucher-shell.chrome.fits-1366x768.*`, all screens of the list now asserted; `wholesale-sale.u02.desk-layout-1366`, `shared-lookup.list.over-the-grid-box`); adaptations in desktop-adaptations.md "Desktop form layout of the voucher screens".)* *(WP-S5, 20 Dec: Tag Opening now fits 1366x768 with the tag grid scrolling in its own box (`voucher-shell.chrome.fits-1366x768.tag-opening`); Year Create and Tag Print fit. The item grids of Sales, Purchase, Sales Order, Sales Return and Purchase Return scroll in their own box (`lib/itemsBox.ts`, cases `voucher-shell.grid-box.*`), but the work area still scrolls because of the panels around the grid: measured before the change, scroll over the window was Sales 1339 px, Purchase 1067, Sales Return 1042, Wh Sales 952, Sales Order 515, Purchase Return 508, Tour and Tour Return 44 (still over after a 58 px grid cut, the bar's totals row grew), Company over. Closing them needs a one-form layout (party, tax, totals beside the grid), a layout rewrite; open.)* *(WP-S3: left open, no screen measured. The screens still over the edge are Sales Order (PR #431), Approval Isu / Rtn (PR #430), Purchase (PR #435), Sales (PR #437), Tag Cancel / Stock Adjust (PR #433), whose files are in open PRs; re-measure all screens in the browser after those merge.)* *(WP-S1 sweep: left open. Per-screen overflow at 1366x768 needs each screen measured in a browser against the shell; WP-S1 changed no layout, so it stays with the lanes that own the screens.)* **Transaction screens do not fit 1366×768.** *(Shared part done in WP-A2: compact header, bottom bar, one-row F-key strip; Sales shows 0 controls past the edge. Per-screen overflow stays with each lane.)* Sales and Purchase: a 3-row F-key button bar (~130 px) plus header push the items grid to the bottom; the operator sees ~1 item row. Controls past the right edge on Sales Order (22), Wh Sales (17), Approval Rtn (11), Approval Isu (9), Purchase (9), Party Opening (7), Tag Cancel (7), Stock Adjust (5), Item Opening (2), Sales, Tag Opening, Only Tag Entry (1 each). | *(WP-S4A: measured at 1366x768: Contra, Fine JV, Item Opening, Order Cancel, Receipt, Payment, Stock Adjust, Tag Cancel, Party Opening and Daily Rate have no vertical scroll (cases `voucher-shell.chrome.fits-1366x768.*`). Still scrolling and open: Sales Order, Purchase Return, Sales Return, Wh Sales, Tag Opening, Tour, Tour Return, Sales, Purchase (long item grids).)* probe.json; screenshots 38, 40, 41, 43, 07, 08 *(Win(2) verify round 2, 20 Dec, PR #458: no page-level horizontal overflow on any Lite screen at 1366x768 and the action bar stays in view; still scrolling vertically: Purchase Rtn, Sales Return, Wh Sales, Sales Order, Tag Opening, Purchase, Sales, Tour, Tour Return.)* | M (shared shell) + S per screen | WP-A2, then each lane |
|  [x] U03 | **No initial focus.** *(WP-A2: GlobalFormKeys focuses the editable Voucher No box, or a field marked `data-initial-focus`, on every screen.)* Every desktop voucher form puts the cursor in **Voucher No** on load (`CurActCtrl = tVchNo`, e.g. TR_SALE.cs:13989, TR_PURC.cs:11891, TR_CASH.cs:2601; `_Activated` re-focuses it, TR_CASH.cs:3402) and in the date when a voucher is opened from a list. No web voucher screen sets focus.                                                                                                         | verified 30 Nov                                                 | S shared + S per screen         | WP-A2                 |
|  [x] U04 | *(WP-S5, 20 Dec: DONE. Year Create ("Create Year" + Print, Cancel, Exit), Company (New / Edit lead, Print, Save, Cancel, Delete, Exit), Tour, Tour Return (Print, Save, Cancel, Delete, Exit; Cancel replaces "New"), Tag Print and Hallmark Sale draw the shared `ActionBar`: cases `voucher-shell.chrome.one-bar-typed-date.{year-create,company,tour,tour-return,tag-print,hallmark-sale}`.)* *(WP-S3: left open; the screens with their own bars (Sales Order, Approval) are in open PRs #430, #431; Sales Return merged in #426 and is not yet swept.)* *(WP-S1 sweep: left open. The shared bar and Alt mnemonics are done; Year Create, Company and the screens with their own bars are separate rows (U245, U246, U102) in other packages, so the one-bar goal is not closable here.)* **Action bar.** *(Shared part done in WP-A2: VoucherChrome bar at the bottom with Alt+P/S/C/D/X via `data-mnemonic`; screens with their own bars adopt it in their lane.)* The desktop bar is Print, Save, Cancel, Delete, Exit with Alt mnemonics `&Print &Save &Cancel &Delete E&xit` on every voucher form (TR_SALE.cs:4877-4936). Web `VoucherChrome.tsx:154-199` has the order but no access keys; screens with their own bars (Sales Order, Sales Return, Wholesale, Payment, Approval) differ in order and position. One bar, Alt+P/S/C/D/X, everywhere.                      | *(WP-S4A, 20 Dec: every Lite transaction screen with its own bar now draws the one shared `ActionBar` (Print, Save, Cancel, Delete, Exit; Alt+P/S/C/D/X; TR_CONTRA.cs:1155-1208, TR_SALE_ORD.cs:2862-2915, TR_ITM_OPBL.cs:617-670, TR_SALE.cs:4883-4936): Contra, Fine JV, Item Opening, Order Cancel, Sales Order, Receipt, Payment, Purchase Return, Sales Return, Wh Sales, Stock Adjust, Tag Cancel, Tag Opening, Party Opening, Daily Rate; the other Lite screens already used VoucherChrome. Browser cases `voucher-shell.chrome.one-bar-typed-date.*`. Open: Year Create and Company (U245/U246), Tour and Tour Return, Tag Print.)* verified 30 Nov Win(2) 2 Dec Lite re-check: Year Create (U245) and Company (U246) are two more screens with their own bar that lack Cancel / Exit. *(Win(2) verify round 2, 20 Dec, PR #458: one shared Print/Save/Cancel/Delete/Exit bar on the 15 screens named; Sales and Purchase bars still lack Cancel/Delete/Print, Tour/Tour Return keep their own bar, Tag Print has none.)* | M shared                        | WP-A2                 |
|  [x] U05 | *(WP-A2: title above the header band, action bar at the bottom.)* Sales/Purchase: the screen title sits between header fields (below VCH NO row), Save sits above the form.                                                                                                                                                                                                                                                                                                                 | screenshots 38, 41                                              | S                               | WP-A2                 |
|  [x] U08 | *(WP-S5, 20 Dec: DONE for the Lite menus. The Cash/Bank clearing-date boxes (one-party and grid) are the typed `DesktopDateInput` with SetDate on Enter and Enter on to Amount: `cash-bank.win2.bank-clearing-date-typed-box`; Hallmark Sale has the Vch Date box mVchDate (TR_SALE_HM.cs:3333-3340): `voucher-shell.hallmark-sale.vch-date-box`. Native pickers remain only on screens outside the 49 Lite menus.)* *(WP-S3: left open. The Lite screens still on a native date picker are Fine JV, Contra and Order Cancel; moving them to `DesktopDateInput` rewrites their date Enter flow and the many `fill(iso)` calls of `fineJv.mjs`, `contraEntry.mjs` and `orderCancel.mjs` (the last is in PR #431). Hallmark Sale has no Vch Date box at all.)* *(WP-S1 sweep: left open. VoucherChrome uses the typed date; the screens with their own date fields (Party master and others) belong to the lanes that edit those files, so the sweep stays open.)* Date entry is mixed: *(Shared part done in WP-A2: VoucherChrome uses the typed DesktopDateInput; screens with their own date fields switch in their lane.)* native date pickers (dd/mm/yyyy) on vouchers, typed DD/MM/YY on Party. Use one typed date control with the desktop's Enter flow.                                                                                                                                                                                                                                                                     | *(WP-S4A: the typed `DesktopDateInput` replaces the native date picker on Contra, Fine JV, Order Cancel, Sales Order, Receipt, Payment, Purchase Return, Wh Sales, Stock Adjust, Tag Cancel, Tag Opening, Daily Rate and the VchDate cell of the Party Opening bill grid; it also takes a pasted ISO date. Still native: the Cash/Bank clearing-date boxes and non-Lite screens.)* screenshots 10, 41 *(Win(2) verify round 2, 20 Dec, PR #458: PASS, typed date box on Contra, Fine JV, Order Cancel and 10 more, 15122026 and 15/12/2026 both accepted; only the Bank clearing date is still native, as this row says.)* | M shared                        | WP-A2                 |
|  [x] U09 | *(WP-A2: one compact strip.)* The global F-key bar duplicates the desktop's MDI shortcuts as large buttons on every transaction screen. Keep the keys, show them compactly (status-bar strip or a "?" overlay).                                                                                                                                                                                                                                         | screenshots 38, 41                                              | S                               | WP-A2                 |
|  [ ] U249 | **Stock Adjust, Tag Cancel and Company open with no field focused** (rest of U104 after PR #458): `document.activeElement` is BODY after 4 s; the desktop puts the cursor in Vch No (TR_TAG_CAN.cs:4649, :4735). `TagCancelForm.tsx` focuses only on later actions (:425, :594, :695). Needed: Voucher No focused and selected on open. | [WIN2-VERIFY-2 V7-01](compare/findings/WIN2-VERIFY-2.md) | S | WP-A2 |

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
