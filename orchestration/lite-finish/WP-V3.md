# WP-V3 — Approval Isu + Rtn

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v3-approval-isu-rtn` (own worktree, from `origin/main`) |
| Port slot | 11 — `PARITY_TEST_PORT=55710`, `PARITY_API_PORT=55711`, `PARITY_WEB_PORT=55712`, `PARITY_TEST_PROJECT=wp-v3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/approval*`, `ApprovalVoucherForm.tsx`, `ApprovalGrid.tsx` |
| Closes | U06, U15, G25, G26, G27, G28, B115 |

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
|  [ ] U06 | Approval Isu/Rtn header: Book box overlaps the date, inline labels ("LOCATION") break the label-above pattern.                                                                                                                                                                                                                                                                                                            | screenshot 07                                                   | S                               | WP-V3                 |
|  [ ] U15 | Approval Isu/Rtn: no voucher navigation (F1 list, Up/Down, First/Last) and no approval list API.                                                                                                                                                                                                                                                                                                                          | TR_APR_ISU.cs:6906, :7188                                       | S–M                             | WP-V3                 |
|  [ ] G25 | Approval Isu/Rtn                   | Image capture panel (save/capture/delete with messages)                                                                                                                              | M    | WP-V3 |
|  [ ] G26 | Approval Isu                       | Excel export (btnExel)                                                                                                                                                               | S    | WP-V3 |
|  [ ] G27 | Approval Rtn                       | Pending-issue picker with Issued / Adjusted / Balance                                                                                                                                | M    | WP-V3 |
|  [ ] G28 | Approval Rtn                       | Tag-scan return across a party's issues; "All Item In This Voucher Import?" Yes/No                                                                                                   | M–L  | WP-V3 |
|  [ ] B115 | Approval Rtn: "Load lines" does not take the party from the issue; Save is refused "Please Insert Party and try" until it is typed (`ApprovalVoucherForm.tsx:158-184`). Desktop sets the party from APR_DETL.AC_CODE (TR_APR_ISU.cs:7622-7628). | Mac QA scenarios 1 Dec | S | WP-V3 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55710'; $env:PARITY_API_PORT='55711'; $env:PARITY_WEB_PORT='55712'; $env:PARITY_TEST_PROJECT='wp-v3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55711"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V3.md (this brief) first.
Work only in this worktree on branch agent/wp-v3-approval-isu-rtn; use port slot 11 (PARITY_TEST_PORT=55710, API 55711, web 55712).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
