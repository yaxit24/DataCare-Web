# WP-C1 — Company, Year Create, Balance TrFr, Books, User Create

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-c1-company-year-create-balance-trfr-books-u` (own worktree, from `origin/main`) |
| Port slot | 14 — `PARITY_TEST_PORT=55740`, `PARITY_API_PORT=55741`, `PARITY_WEB_PORT=55742`, `PARITY_TEST_PROJECT=wp-c1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | their modules/pages |
| Closes | B11, U19, G40–G44, B21 |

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
|  [x] B11 | Lock Date cannot be set anywhere on the web (desktop: Company form double-click → CO_SET.LOCK_DATE). Period locking therefore cannot be used.                                                                                                                     | MS_COMPANY.cs:7253-7277; settingsCatalog.ts:655                          | S    | WP-C1 |
|  [x] U19 | Year Create: after creating a year the session stays in the old year (Q11).                                                                                                                                                                                                                                                                                                                                               | MS_YEAR.cs:1361-1397                                            | S                               | WP-C1                 |
|  [x] G40 | Company      | Lock Date (B11). (The data-type names panel is inert in Lite — not a gap.)                                                                                                                                                                      | S    | WP-C1        |
|  [ ] G41 | Year Create  | Equivalent by design (web keeps all years, readers filter CO_YEAR); spot-check every Lite reader for a CO_YEAR filter in wave 4; record the desktop's Delete bug (MS_YEAR.cs:970-990) as not ported Win(2) 2 Dec: the Lite desktop Balance TrFr shows 15 buttons; the web has the 5 a Lite company needs; Bill Os, Bill Orna Isu and Item Lot are G207-G209, the other 8 are out of Lite scope (open owner note). | S–M  | WP-C1        |
|  [ ] G42 | Balance TrFr | ITEM_MAST.AVG_* recompute before carry (verify next-year average touch); WP-23 Q4/Q6                                                                                                                                                            | M    | WP-C1        |
|  [ ] G43 | Books        | BOOK_IDTL baselines for older families (needs the owner's database). Blank CUR_USE moved to B21.                                                                                                                                                | M    | WP-C1        |
|  [x] G44 | User Create  | Menu Update (Q02); Data Reset Pwd (dormant)                                                                                                                                                                                                     | S    | WP-C1        |
|  [x] B21 | **Blank CUR_USE treated as active**: desktop books are in use only when `CUR_USE = 'Y'` (DC_Main.cs:1495-1503); web uses `coalesce(nullif(CUR_USE,''),'Y') <> 'N'` (`auth/businessScope.ts:279,297`, `sales.ts`). Affects imported/legacy books.                  | verified 30 Nov                                                          | S    | WP-C1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55740'; $env:PARITY_API_PORT='55741'; $env:PARITY_WEB_PORT='55742'; $env:PARITY_TEST_PROJECT='wp-c1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55741"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-C1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-C1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-C1.md (this brief) first.
Work only in this worktree on branch agent/wp-c1-company-year-create-balance-trfr-books-u; use port slot 14 (PARITY_TEST_PORT=55740, API 55741, web 55742).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
