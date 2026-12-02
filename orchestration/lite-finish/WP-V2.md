# WP-V2 — Contra, Fine Jv, Order Cancel

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v2-contra-fine-jv-order-cancel` (own worktree, from `origin/main`) |
| Port slot | 10 — `PARITY_TEST_PORT=55700`, `PARITY_API_PORT=55701`, `PARITY_WEB_PORT=55702`, `PARITY_TEST_PROJECT=wp-v2` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/contra*`, `fineJv*`, `sales/orderCancel*`, their pages |
| Closes | U10, U16, G23, G24, B29, G101, U242, U243 |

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
|  [x] U10 | Account balance label (desktop LOpAmt) missing on Contra, Fine Jv (fine balance), Order Cancel; Cash/Bank shows it only in single-party mode and not as of the voucher date.                                                                                                                                                                                                                                              | TR_CONTRA.cs:1975-1990; TR_SL_ORD_ADJ.cs:2674                   | S each                          | WP-V2                 |
|  [x] U16 | Order Cancel F1 voucher list should show party, description, user, OrdAmt, PaidAmt like the desktop.                                                                                                                                                                                                                                                                                                                      | BtnF1_Click                                                     | S                               | WP-V2                 |
|  [x] G23 | Contra, Fine Jv                    | RE_TRFR data-transfer flag                                                                                                                                                           | S    | WP-V2 |
|  [x] G24 | Fine Jv                            | Reopen of a both-sides row 1: desktop shows Sum CrFine and Sum DrFine separately (TR_CONTRA.cs:2467, :2500-2513); web shows the net on one side (`fineJv.ts:612-621`). Display only. | S    | WP-V2 |
|  [ ] B29 | **Ledger/day-book row shape differs on a few vouchers**: Sales 3 vouchers (3 AC_DATA rows missing + 3 extra) and 10 extra ROJ_MEL_DATA rows; Wholesale 2 AC_DATA missing + 2 extra, 1 extra day-book row; Sales Order 4 extra day-book rows; Contra 1 voucher `CRDR_TYPE`. Compare each with its desktop builder. *(WP-V2: the Contra voucher could not be examined without the real year; hypothesis: a stored blank or odd CRDR_TYPE that the replay's side() normalises to DR. Still open for the Contra part. WP-T4: the wholesale part could not be examined either, without the real year on this machine; the builders follow Ac_Ledr.cs:613-687 and Ac_Rojmel.cs:221-286 condition by condition.)* | replay 30 Nov | M | WP-T3 / WP-T4 / WP-V2 |
|  [ ] G101 | Cash/Bank, Fine Jv | Save does not start the print: desktop clears and calls BtnPrint_Click after every save (TR_CASH.cs:3098-3104; TR_CONTRA.cs:2897-2903), then applies print rights and print/preview settings. Contra already does. *(Cash/Bank done in WP-V1: the save shows the voucher print in the page; Fine Jv remains with WP-V2F.)* Win(2) 2 Dec Lite re-check: Fine Jv still shows no voucher print after a save (C3L-finejv-saved-web.png), Contra does; the Lite desktop opens the print box (C3L-finejv-saved-desk.png). | S | WP-V1, WP-V2 (follow-up) |
|  [ ] U242 | **Contra / Fine Jv: after Save the screen is not cleared like the desktop: Voucher No is a grey 00001, the date stays, focus is not in Voucher No.** Desktop `CLEAR_DATA` after a save: Vch Date back to the software date, Time now, `tVchNo` the next number as a value, Vch No focused, then the print box (`TR_CONTRA.cs:2349-2418`, `BtnPrint_Click` `:2902`). Web Contra: `resetFormKeepResult` keeps `vchDate` (`contra/page.tsx:228-262`), Voucher No is `placeholder="00001"` (`:294`, should read the next number), Employee takes focus; Fine Jv: after a new save only rows, command key and clock are reset (`fine-jv/page.tsx:285-291`), date stays, `placeholder="00001"` (`:314`) even though FJV 00001-00003 exist, focus stays in the grid. The operator cannot see the next number and the next entry starts on the old date. After every save, Delete and Cancel: Voucher No holds the next number as its value (selected, focused), date is today, grid blank; reuse the Cash/Bank `numberAfterSave` / `writeNumber` logic (`PaymentForm.tsx:30, :130`). The Fine Jv print is G101, the placeholder B38. Verify: save a Contra and a Fine Jv; Voucher No reads the next number with focus, date is today. Evidence: [WIN2-BATCH-9 #c3](compare/findings/WIN2-BATCH-9.md#c3)-16 (`C3L-contra-saved-desk.png`, `C3L-finejv-saved-desk.png`, `C3L-contra-saved-web.png`, `C3L-finejv-saved-web.png`) | Win(2) compare 2 Dec (C3-16) Win(2) 2 Dec Lite re-check: the update path also stays on the voucher: after editing Fine Jv 00003 and saving, the Lite desktop cleared to Vch No 00003 (next number), blank DR row, : Amt and opened the Original / Duplicate / Triplicate box (C3F-finejv-edit-saved-desk.png, TR_CONTRA.cs:2884-2902), the web kept Update #00003 with the rows and the banner Updated - Fine JV #3 (C3F-finejv-edit-saved-web.png, fine-jv/page.tsx:259-268 resets only when no voucher is loaded); apply the same reset to the update branch, as U218 did for Cash/Bank. | S | WP-V2G (follow-up) |
|  [ ] U243 | **Fine Jv: Enter after the last Fine cell of a row stops on the read-only Cr/Dr of the next row, and Esc does not reach Employee.** Desktop: after DrFine of a row the cursor goes to AcCode of the next row (`TR_CONTRA.cs:2032-2075`); Esc with a touched entry leaves the cell and focuses Employee, an untouched form closes (`:2974-2994`). Web: when the next row already exists `fine-jv/page.tsx:137` focuses `Cr/Dr row i+2`, a read-only input (`:472-478`), so one more Enter is needed; the form has no Esc handler (Contra has one, `contra/page.tsx:272-279`). Residue of U108. Send Enter to AcCode of the next row (skip the read-only Cr/Dr as Contra's `amountKey` does) and add the Esc handler (`formKey`) to `fine-jv/page.tsx`; `lib/contraKeys.ts` `fineEnter`. Verify: with the desktop keys of the Fine Jv walk (`10122026`, Enter, Enter, 100201, ... 5.500 ...) the voucher fills without Tab or mouse and Esc ends in Employee. Evidence: [WIN2-BATCH-9 #c3](compare/findings/WIN2-BATCH-9.md#c3)-17 (`C3L-finejv-item-desk.png`, `C3L-finejv-esc-desk.png`, `C3L-finejv-walk-web.png`, `C3L-finejv-esc-web.png`) | Win(2) compare 2 Dec (C3-17) | S | WP-V2G (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55700'; $env:PARITY_API_PORT='55701'; $env:PARITY_WEB_PORT='55702'; $env:PARITY_TEST_PROJECT='wp-v2'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55701"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V2)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V2 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V2.md (this brief) first.
Work only in this worktree on branch agent/wp-v2-contra-fine-jv-order-cancel; use port slot 10 (PARITY_TEST_PORT=55700, API 55701, web 55702).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
