# WP-X3 — **(Mac)** Business time zone: one "now" for voucher dates, VCH_TIME and ENTRY_TIME in the company's zone (Asia/Kolkata), adopted by every writer

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-x3-mac-business-time-zone-one-now-for-vouch` (own worktree, from `origin/main`) |
| Port slot | 25 — `PARITY_TEST_PORT=55850`, `PARITY_API_PORT=55851`, `PARITY_WEB_PORT=55852`, `PARITY_TEST_PROJECT=wp-x3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/vouchers/lifecycle.ts`, a shared clock helper, writer call sites |
| Closes | B37, B41 |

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
|  [x] B37 | **Dates and times mix UTC and local time** (see also B40, B41). Sale saved 00:53 IST on 1 Dec: SL_DETL.VCH_TIME and AC_DATA.ENTRY_TIME = 2026-11-30 19:23 (UTC). `voucherTimestamp` (api modules/vouchers/lifecycle.ts:69-88) takes the day from `toISOString()` (UTC) and rebuilds it as local time, which is written shifted again — a return with no date was stored as 29 Nov (B40). Desktop stores local wall-clock time (Now). Production servers run in UTC, so use the company's business time zone (Asia/Kolkata) for every "now", voucher time and entry time. **High.** | business test 1 Dec | M | WP-X3 |
|  [x] B41 | **A typed voucher date is saved one day early when the API runs east of UTC.** Sales Order dated 01/12/2026 was stored as VCH_DATE 2026-11-30 (header and AC_DATA). `orderDate('2026-12-01')` is local midnight; `voucherTimestamp` (lifecycle.ts:70) takes the day from `toISOString()` = 30 Nov 18:30 UTC. Every writer that passes a local-midnight Date through `voucherTimestamp` is affected; the new Windows machine runs in IST, so local runs and tests there will see it. Same root cause as B37. **High.** | business test 1 Dec | S | WP-X3 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55850'; $env:PARITY_API_PORT='55851'; $env:PARITY_WEB_PORT='55852'; $env:PARITY_TEST_PROJECT='wp-x3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55851"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-X3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-X3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-X3.md (this brief) first.
Work only in this worktree on branch agent/wp-x3-mac-business-time-zone-one-now-for-vouch; use port slot 25 (PARITY_TEST_PORT=55850, API 55851, web 55852).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
