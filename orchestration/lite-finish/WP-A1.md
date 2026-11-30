# WP-A1 — Hygiene: Lite menu Purchase Rpt route; Lite-edition test tenant + a Lite browser pass and probe; adaptations doc consolidation; stale catalog texts; flaky/portable test fixes

Wave 0 — foundations (run first, 3 sessions, ~2 hours). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-a1-hygiene-lite-menu-purchase-rpt-route-lit` (own worktree, from `origin/main`) |
| Port slot | 1 — `PARITY_TEST_PORT=55610`, `PARITY_API_PORT=55611`, `PARITY_WEB_PORT=55612`, `PARITY_TEST_PROJECT=wp-a1` |
| Depends on | none ([`ORDER.md`](ORDER.md)) |
| Files you own | `lib/liteMenus.ts`, test fixtures/harness, docs |
| Closes | B01, U01, U23, U24, X04, X05 |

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
|  [ ] B01 | Lite menu **Purchase Rpt** opens the generic report page `/reports/purchase-register`, which calls a non-existent `/api/reports/purchase-register/filters` (404). The finished RP_ALL screen is `/reports/purchase-report`.                                       | probe; `lib/liteMenus.ts`; `app/(app)/reports/[report]/page.tsx:234`     | S    | WP-A1 |
|  [ ] U01 | Browser suite and demos run as edition **All**: the operator sees ~247 menus (Accounts, Customers, Metal Rates, Designs, Diamonds, …) instead of the 49 Lite menus. Seed/run a **Lite** tenant for demos and for a Lite browser pass.                                                                                                                                                                                     | probe screenshots; `lib/editionNav.ts`, `lib/liteMenus.ts`      | S                               | WP-A1                 |
|  [ ] U23 | Test portability: `tag-print.keyboard.combo-set` presses End on a select, which macOS Chromium ignores; passes on Linux/Windows. Make the case platform-neutral.                                                                                                                                                                                                                                                          | rerun log                                                       | S                               | WP-A1                 |
|  [ ] U24 | Load-sensitive browser cases: Sales Report download (open); `company-open.journey.open-then-dashboard` navigation timeout (failed on main after #328 and on #331, passed on re-run). Fixed in #329: Purchase Return print cases picked a Recent-vouchers row by text, which resolved to voucher 00001's Print link once 13+ returns existed (after the Purchase Report module); they now select the row whose Vch cell equals the number.                                                                                                          | full-web log; CI #329                                           | S                               | WP-A1                 |
|  [ ] X04 | Consolidate every deliberate difference into `desktop-adaptations.md` (today it lists only Wh interest and Company reset; others are scattered in study notes)                                                          | S    | WP-A1 |
|  [ ] X05 | Update `menu-catalog.jsonl` gap texts that are stale (Year Create, User Create, Purchase, Sales Order, Wh Sales, Stock Report, Tag Stock, HuId, Approval Isu)                                                           | S    | WP-A1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55610'; $env:PARITY_API_PORT='55611'; $env:PARITY_WEB_PORT='55612'; $env:PARITY_TEST_PROJECT='wp-a1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55611"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-A1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-A1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-A1.md (this brief) first.
Work only in this worktree on branch agent/wp-a1-hygiene-lite-menu-purchase-rpt-route-lit; use port slot 1 (PARITY_TEST_PORT=55610, API 55611, web 55612).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
