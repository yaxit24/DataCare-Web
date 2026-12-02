# WP-T4F — **(Mac)** Follow-up of merged WP-T4: Tour Sale link regression, approval book 018 and quotation book 434 rules, the leftover date default

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t4f-mac-follow-up-of-merged-wp-t4-tour-sale` (own worktree, from `origin/main`) |
| Port slot | 33 — `PARITY_TEST_PORT=55930`, `PARITY_API_PORT=55931`, `PARITY_WEB_PORT=55932`, `PARITY_TEST_PROJECT=wp-t4f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/rateCut.ts` (links condition), `modules/sales/wholesaleLinks.ts`, `modules/sales/rateCutBookingDrawDown.ts` (the employee-issue exemption), `routes/wholesaleSaleLinks.ts` (quotation import); for U221, the Wh Sales screen files WP-T4 owned: `components/WholesaleVoucherForm.tsx`, `components/useWholesalePartyNav.ts`, `test/features/modules/wholesaleSale*.mjs`; and the walk-in flag in `modules/masters/lookup.ts` with `walkInParty.ts` (additive; no other open pull request has these files) |
| Closes | B129, U221 |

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
|  [ ] B129 | WP-T4 follow-up (#360 merged with the review open): **Tour Sale now runs the Wh Sales approval/order link updates** — `rateCut.ts:1997-1999` sets `links` for every non-bullion workflow including bookGuard 'tour-sale' (`tourSale.ts:19,27`); limit it to 'wholesale-sale'. Also: the approval import changes approval rows for any APR ISU book (desktop only book 018, TR_WH_SALE.cs:13343, :13573) and the quotation import lists any book (desktop 434, :17436-17441); `rateCut.ts:2001` still defaults the date with `new Date()`. Rows B05, G11, G13 are partly done (see the review on #360). | Mac QA 1 Dec | S | WP-T4 (follow-up) |
|  [ ] U221 | **Wh Sales: Enter on Party goes to Party Name, which has no Enter handler** (dead end). The desktop goes from Party to grid cell 1 and enters the name box only for the walk-in `00045` (`TR_WH_SALE.cs:14683-14703`; web `WholesaleVoucherForm.tsx:994-999`). From source only (desktop Wh Sales not run yet). Verify: Party 100206 Enter → TagNo, Issue line 1. Medium. | Win(2) compare 1 Dec (C2-08) | S | WP-T4 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55930'; $env:PARITY_API_PORT='55931'; $env:PARITY_WEB_PORT='55932'; $env:PARITY_TEST_PROJECT='wp-t4f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55931"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T4F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T4F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T4F.md (this brief) first.
Work only in this worktree on branch agent/wp-t4f-mac-follow-up-of-merged-wp-t4-tour-sale; use port slot 33 (PARITY_TEST_PORT=55930, API 55931, web 55932).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
