# WP-X2F — **(Mac)** Follow-up of merged WP-X2: HelpDialog on every help (Address, Tag Print, LookupPicker F1), help on blank Enter in mandatory pickers, focus moves on in optional ones, Left/Right restores all rows

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-x2f-mac-follow-up-of-merged-wp-x2-helpdialog` (own worktree, from `origin/main`) |
| Port slot | 31 — `PARITY_TEST_PORT=55910`, `PARITY_API_PORT=55911`, `PARITY_WEB_PORT=55912`, `PARITY_TEST_PROJECT=wp-x2f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `components/LookupPicker.tsx`, `components/HelpDialog.tsx`, `lib/msHelp.ts`, `masters/addresses`, `txn/tag-print` help, call sites' `required` flags; round 2 (U200, U201) adds `lib/lookupEnter.ts`, `lib/selectOnFocus.ts` and `components/KeyboardNav.tsx` (the listener's mount) |
| Closes | B127, U125, B203, U200, U201 |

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
|  [x] B127 | **B32 partial (merged in #354):** only Item Pr/Gr Code are `required`; other mandatory pickers (Purchase party `purchase/page.tsx:440`, Purchase item `PurchaseEntryForm.tsx:563`, Sales/Receipt/Sales Order party) move on from a blank code instead of opening help (desktop TR_PURC.cs:14625-14630, MS_ITEM.cs:3081-3101); LookupPicker's blank-Enter branch (~268-274) does not move focus, so optional cells outside a form keep the cursor; no case for the Purchase tag cell. | Mac QA 1 Dec | S | WP-X2F |
|  [x] U125 | **X06/U27 partial (merged in #354):** HelpDialog is used only on Party master; Address master (`addresses/page.tsx:613`) and Tag Print (`tag-print/page.tsx:996-1020`) keep the inline single-column help, and LookupPicker F1 (~100 call sites) still opens the type-ahead list; Left/Right clears the text but leaves the grid filtered (desktop clearing the text restores all rows, MS_HELP.cs:2164, :2172, :1354, :1717-1720). | Mac QA 1 Dec | M | WP-X2F |
|  [x] B203 | **Sales party: an unknown code on Enter gives no message and no help.** Desktop opens the MS_HELP account list (all accounts by name, `TR_SALE.cs:17713`; handlers :17337, :17382, :17415, :17732); the web accepts and moves on silently (`sales/page.tsx:287`). New aspect of B127 (blank Enter only). Verify: type `ZZZ` Enter in Party; the help list opens. Medium. | Win(2) compare 1 Dec (C1-04) | S | WP-X2 (follow-up) |
|  [x] U200 | **Item opens with the Pr Code list already dropped down**, covering Gr Code to Unit Name. Desktop: cursor in Pr Code, nothing open until Enter/F1 (`MS_ITEM.cs:3081-3116`). Fix: LookupPicker opens on F1 or typing, not on the initial focus. Verify: open Master > Item; no list until F1 or a letter. Low. | Win(2) compare 1 Dec (C5-02): item-open-web screenshot | S | WP-X2 (follow-up) |
|  [x] U201 | **A focused value is not selected, so typing appends.** The desktop selects all on focus (`MS_PRODUCT.cs` SelectAll; `TR_SALE.cs` party SelectAll). Product: open Z5 `C5 TESTS PROD`, type `x`: desktop `X`, web `C5 TESTS PRODX`. Sales: Party keeps WALKIN unselected and typing appends. Likely every master and voucher code box. Verify: open a product and type one character, the name becomes that character; same in Sales Party. Medium. | Win(2) compare 1 Dec (C5-03, C1-04) | S | WP-X2 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

**Round 2 (lead dispatch, 2 Dec): B203, U200, U201.** U201's finding is "every master and voucher code box" and its fix hint
names "the input/LookupPicker primitives and the form Enter-advance helper"
([`../compare/findings/WIN2-BATCH-1-2.md`](../compare/findings/WIN2-BATCH-1-2.md) §U201), so the work package owns the
shared place where every screen's box takes the focus: one document listener, `lib/selectOnFocus.ts`, mounted by
`components/KeyboardNav.tsx` (the shell's Enter-advance component). The lead's dispatch named the Product master and
Sales party as the verify steps. B203 was already ticked by #376; round 2 only re-verifies it with a keyboard-only run
(`lookup-focus` module). New feature module `lookup-focus` (`test/features/modules/lookupFocus*.mjs`) holds the round-2
browser cases so that the oversized modules do not grow (engineering-standards §9). Per-screen validation of the shared
listener is in the pull request (Item, Product, Sales at 1366×768, plus every module that types into a box it did not
click: sales invoice, settings effects, contra, purchase return, tag opening, the browser smoke and the Tag Cancel
journey).

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55910'; $env:PARITY_API_PORT='55911'; $env:PARITY_WEB_PORT='55912'; $env:PARITY_TEST_PROJECT='wp-x2f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55911"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-X2F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-X2F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-X2F.md (this brief) first.
Work only in this worktree on branch agent/wp-x2f-mac-follow-up-of-merged-wp-x2-helpdialog; use port slot 31 (PARITY_TEST_PORT=55910, API 55911, web 55912).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
