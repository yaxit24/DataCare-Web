# WP-D3F — **(Mac)** Follow-up of merged WP-D3: finish the Data Refresh Stock check and Old Field for the voucher types Lite can produce; list the non-Lite builders as out of scope with their desktop lines

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-d3f-mac-follow-up-of-merged-wp-d3-finish-the` (own worktree, from `origin/main`) |
| Port slot | 37 — `PARITY_TEST_PORT=55970`, `PARITY_API_PORT=55971`, `PARITY_WEB_PORT=55972`, `PARITY_TEST_PROJECT=wp-d3f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/utilities/stockRefresh*`, `modules/utilities/oldField*`, the Data Refresh page |
| Closes | G109 |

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
|  [ ] G109 | *(Left (20 Dec, Windows lane): real-year replay and Stock Apply per area (D11), plus the owner question in part (4) (may web rows hold empty values? default no) before the Old Field data statements can be closed.)* Data Refresh | **To finish the Stock check (G47) and Old Field (G48):** (1) the 36 MAIN_STOCK builders and the one Sales branch the check lacks (Kr_Isu, Kr_Rec, Tag_Wt_Diff, Labour, OldSale, Loan x3, Consi x2, OutWord, InWord, EInvoice, Jdt, Dhrn x3, Tag_Split, Mlting, Tag_Counter_trfr, Fine_CUT, Mfg x7, Bill_to_Bill, Tour x2, Item_Lot, Item_Sl, Item_Pr, Fan x2; and the company-type-P sale, Ac_Stock.cs:104-110), and the 25 builders of LOT_DETL, DM_DATA and DM_KR_DATA (Ac_Stock.cs:622-895); (2) apply the 11 groups of corrections the desktop makes first (MS_UPDATE.cs:2695-2898) so a voucher cannot match here and change in the desktop; (3) an independent fixture per area (only Sales and Purchase are hand-derived and written through the real writers) and a replay of the real year, then Apply per area only when it shows no `differs` (D11); (4) Old Field: the 424 statements that touch data (186 book settings, 180 empty-value back-fills, 44 corrections, 14 starting rows) are not checked against the web's data: scan the data or prove the writers never produce the predicate (owner question: may web rows hold the empty values? default: no); (5) CLR_DATE (MS_UPDATE.cs:21551): expose `ledger-normalise` on this screen with undo, or prove the web writers never leave it empty. *(WP-D3F, PARTIAL: (1) the check reads every builder of a voucher type the Lite edition makes, taken from the `CurBookHelp` dispatch of the Lite menus (`MDI_FORM.cs`): 24 of the 74, and in each only the books a Lite menu opens (Wh Rtn, Vp Parcel, Tour, B2B and the other books are named as not checked: `OTHER_BOOKS`), with the company-type-P sale; the other 50 build voucher types Lite never makes and are listed as not checked with their desktop lines (DM_KR_DATA is filled by karigar builders only). (2) All 57 `UPDATE`s of the Stock button are sorted; the 21 that set a stock value are made in memory, within the session company, and the 6 whose result the line does not settle make the voucher `unverified`. (3) Every area has an independent fixture derived by hand from `Ac_Stock.cs` (UTC and Asia/Kolkata); the real-year replay and Apply per area are open: the replay needs the owner's desktop database on Windows (D11). (4) The 427 Old Field data statements (the 424 and the three repairs) are read against the company's data as counting queries and the preview lists what would change; none is run. (5) CLR_DATE: not true of every writer (Bill Wise Rec and an empty Multi-Party Receipt cell leave it empty), so the Data Refresh screen has a Clearing Dates action that gives each such line its voucher date as `MS_UPDATE.cs:21551` does, with undo (`oldFieldClearing.db.test.ts`). Open: the real-year replay and Stock Apply.)* *(Win(2) real data, 20 Dec, part (4) facts only: of 180 empty-value back-fill statements 170 find nothing in R24; 8 find 1,000 rows: CASH_DATA.MOB_ENTRY_SAVE NULL 670, SL_DETL.POINT_VAL NULL 245, SL_ORD_DATA.MOB_ENTRY_SAVE NULL 42, RATE_CUT_DATA.INT_OS_FINE NULL 40, MAIN_STOCK.ITM_SIZE, KR_DATA.PARTY_FINE, CO_MAST.ALTER_YEAR 1 each; R25: 4 statements, 27 rows.)* | M | WP-D3F (Mac) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55970'; $env:PARITY_API_PORT='55971'; $env:PARITY_WEB_PORT='55972'; $env:PARITY_TEST_PROJECT='wp-d3f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55971"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-D3F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-D3F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-D3F.md (this brief) first.
Work only in this worktree on branch agent/wp-d3f-mac-follow-up-of-merged-wp-d3-finish-the; use port slot 37 (PARITY_TEST_PORT=55970, API 55971, web 55972).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
