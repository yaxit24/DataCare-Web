# WP-R3 — **(Mac)** Cash Bank report (rebuild from RP_CASH_BANK) + Gst prints

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-r3-mac-cash-bank-report-rebuild-from-rp-cas` (own worktree, from `origin/main`) |
| Port slot | 17 — `PARITY_TEST_PORT=55770`, `PARITY_API_PORT=55771`, `PARITY_WEB_PORT=55772`, `PARITY_TEST_PROJECT=wp-r3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | new `reports/cash-book` page + API; gst docs |
| Closes | B02, G57, B128 |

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
|  [x] B02 | *(WP-R3: RP_CASH_BANK's Cash Bank mode is now its own screen: dates, Party Code and Book with their helps, the Op Balance row, running balance and Total, Print (AcLedger, from the desktop's own print queries) and Excel; a From after To and a date outside the session year are refused, a recorded web adaptation. The web's CSV button and the old export.pdf address (an alias of Print) are additions the owner has not approved; see desktop-adaptations.md. The scheme modes belong to the Scheme Ledger menu, which is not Lite; the double-click into the voucher is not built, because the Cash/Bank, Contra, Fine JV and Sales screens do not open a voucher from an address.)* **Cash Bank** report is a placeholder: generic page, `/filters` 404, no date range, account, opening row or running balance, no scheme mode, no prints.                                                                                                           | probe; `reports2.ts:25-58`; desktop RP_CASH_BANK.cs:1648-4310            | L    | WP-R3 |
|  [x] G57 | Gst Report                         | Statutory prints Gstr 1 / Gstr 2 / Gstr 3 (renderGstr1Doc exists, unused here). Done (WP-R3): Print Gstr 1 / 2 / 3 on the Gst Report save the forms of Gstr_1.RPT, Gstr_2.RPT and GSTR_3.RPT for the whole company, as the Lite desktop prints them; a bill whose party has no master row stays out of the GSTIN sections. The three buttons are a web addition the owner has not approved; see desktop-adaptations.md                                                                                                               | M    | WP-R3 |
|  [ ] B128 | **Sales with a bill discount: GST returns contradict the bills.** TAX_DATA.NET_AMT is stored after the discount and DISC_AMT holds the discount again, so GSTR-1 B2CS and HSN disagree with the vouchers (B2CS 485,545 vs 487,045 taxable; HSN 629,789 / 18,893.68 vs 628,289 / 18,848.67). Desktop copies the pre-discount SL_DATA.NET_AMT and DISC_AMT into TAX_DATA (Ac_Tax.cs:92-96) and B2CS subtracts once (RP_GST.cs:2679-2683); after save it spreads header tax and discount to SL_DETL.IT_TAX_AMT / IT_DISC_AMT (TR_SALE.cs:16138-16158, :16168-16187) and HSN uses item amount − item discount (RP_GST.cs:2718-2720, :2945-2964). **High** (statutory returns). **Win(2) 1 Dec: still reproduces** (C1-01): web TAX_DATA SL/00001 = 64000 / 500 / 960 per row, IT_TAX_AMT not spread from the header tax (`salePosting.ts:215-216`). | Mac QA 1 Dec **Win(2) 2 Dec, Lite re-save (C1-01):** | S | WP-T3, WP-R3 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55770'; $env:PARITY_API_PORT='55771'; $env:PARITY_WEB_PORT='55772'; $env:PARITY_TEST_PROJECT='wp-r3'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55771"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-R3)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-R3 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-R3.md (this brief) first.
Work only in this worktree on branch agent/wp-r3-mac-cash-bank-report-rebuild-from-rp-cas; use port slot 17 (PARITY_TEST_PORT=55770, API 55771, web 55772).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
