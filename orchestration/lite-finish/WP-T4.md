# WP-T4 — Wh Sales

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t4-wh-sales` (own worktree, from `origin/main`) |
| Port slot | 7 — `PARITY_TEST_PORT=55670`, `PARITY_API_PORT=55671`, `PARITY_WEB_PORT=55672`, `PARITY_TEST_PROJECT=wp-t4` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/sales/wholesale*`, `txn/wholesale-sale` |
| Closes | B05, G11, G12, G13, U14 (Wh), B28, B29, U104, U252, B245, B248, U258, U266, B251, U280 |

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
|  [x] B05 | **Wh Sales never sets SL_ORD_DETL.TAG_SALE**: an order filled through Wh Sales never shows delivered.                                                                                                                                                             | TR_WH_SALE.cs:13341,:13571                                               | M    | WP-T4 |
|  [x] G11 | Wh Sales            | Import approval-issued tags (IsuNo, F1 AprTag, "All Approval Tag … Import?", APR_DETL/BAR_DETL updates)                                                                                                                 | M    | WP-T4         |
|  [x] G12 | Wh Sales            | Order-reserved tags F1 list                                                                                                                                                                                             | S–M  | WP-T4         |
|  [x] G13 | Wh Sales            | Import from Wh Quotation (BtnQtion)                                                                                                                                                                                     | M    | WP-T4         |
|  [x] U14 | *(WP-S5, 20 Dec: DONE. Hallmark Sale Vch Date box exists and Enter in Voucher No goes to it, Enter in it to the party code (`voucher-shell.hallmark-sale.vch-date-box`); Purchase narration F1 case `purchase-invoice.u14.narration-f1-list` (TR_PURC.cs:14845-14870).)* *(Left (20 Dec): (1) Hallmark Sale has no Vch Date box in the web (`txn/hallmark-sale/page.tsx` keeps `vchDate` state, :76, but renders no input) while the desktop has `mVchDate` (TR_SALE_HM.cs:3333-3340, TabIndex 1), so the Enter-to-date step of its voucher-number keys has nowhere to go (same gap as U08). (2) Purchase narration F1 list: shared `NarrationField` is used on Purchase (`purchase/page.tsx:664`) but only Purchase Rtn has an F1 browser case (`purchaseReturn.mjs:1582`); add the case for Purchase (TR_PURC.cs:14845-14870). Purchase date F1 user request is tested (`purchaseInvoice.mjs:2617`).)* *(WP-S3: Hallmark Sale voucher-number keys done, tVchNo_KeyDown TR_SALE_HM.cs:12330-12352: Enter opens, Up / Down step, F1 lists; browser case `hallmark-sale.keyboard.voucher-number-keys`. Tag Opening date F1 (TR_TAG_OPBL.cs:11926) opens UT_USER_REQUEST, an Enterprise form the Lite edition does not have (`userRequestOffered`, lib/userRequestGate.ts), so it is not built. Left open: Purchase / Purchase Rtn narration help (PR #435) and the Hallmark Sale has no Vch Date box to send the cursor to after Enter.)* F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return *(done in WP-T2)*, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382). *(Sales Order done in WP-T3: voucher-number F1 / Up / Down, date F1 user request; narration F1 is A/E-only on the desktop, TR_SALE_ORD.cs:10594, recorded in desktop-adaptations.md.)* | audits                                                          | S each                          | lanes                 |
|  [x] B28 | *(WP-T4: both are desktop build differences recorded in the replay oracle, `integration/replay/lib.mjs` KNOWN_BUILD_DIFFERENCES: the data rounded loose-line fine to 2 decimals up to July 2024 while the source formats "0.000", TR_WH_SALE.cs:9373-9388; the loose-line counter is the line's own typed cell, TR_WH_SALE.cs:11258-11281, Ac_Stock.cs:153, which the data filled with '001'. The web follows the current source, D10.)* **Wholesale fine weight differs by ≤ 0.01 g** on 5 of 15 real vouchers (AC_DATA.FINE_WT, RATE_CUT_DATA.SL_FINE/TOT_FINE_DR, RATE_CUT_ISU.ITM_FINE, MAIN_STOCK.ITM_FINE, ROJ_MEL_DATA.ITM_FINE) — a rounding-step difference in fine; and `MAIN_STOCK.TBL_CODE` (counter) is empty on 12. | replay 30 Nov | S–M | WP-T4 |
|  [ ] B29 | *(Left (20 Dec, Windows lane): needs the real 2024-25 year to list the exact vouchers (Sales 3 AC_DATA + 10 ROJ_MEL_DATA, Wholesale 2, Sales Order 4 day-book rows, Contra 1 CRDR_TYPE) and diff them with Ac_Ledr.cs:613-687 / Ac_Rojmel.cs:221-286; no code can be changed without that evidence.)* **Ledger/day-book row shape differs on a few vouchers**: Sales 3 vouchers (3 AC_DATA rows missing + 3 extra) and 10 extra ROJ_MEL_DATA rows; Wholesale 2 AC_DATA missing + 2 extra, 1 extra day-book row; Sales Order 4 extra day-book rows; Contra 1 voucher `CRDR_TYPE`. Compare each with its desktop builder. *(WP-V2: the Contra voucher could not be examined without the real year; hypothesis: a stored blank or odd CRDR_TYPE that the replay's side() normalises to DR. Still open for the Contra part. WP-T4: the wholesale part could not be examined either, without the real year on this machine; the builders follow Ac_Ledr.cs:613-687 and Ac_Rojmel.cs:221-286 condition by condition.)* | replay 30 Nov *(Win(2) real data R24, 20 Dec, aggregates in WIN2-VERIFY-2 R1: causes known. Sales: 28 vouchers / 84 unpaired AC_DATA + 29 extra ROJ_MEL rows are exactly the lines with their own Tax%: the replay builder (replay/lib.mjs:535) sends only taxPct, the web backs tax out of the typed total while the desktop stored net = metal+labour, total = net+tax (TR_SALE.cs:15436-15438); sending totAmt/netAmt clears them (filed B237). Wholesale: 1 voucher ITM_AMT +20 (B241). Sales Order: 4 extra slot-05 MADJ rows the source writes (Ac_Rojmel.cs:19) but the data lacks. Contra: confirmed, voucher 017/00011 stores CRDR_TYPE as the text 1 (desktop saves the grid text, TR_CONTRA.cs:2779; web normalises to DR, contra.ts:461/474); money legs 37/37.)* *(Win(2) real data round 3, ad98fa0c: full R24 replay 669 vouchers / 640 replayed / 2,959 differences; per family unchanged from round 2 (CASH/BANK 241/289, CONTRA 36/37, FINE JV 14/14, WH SALES 3/15, SALES ORDER 4/42, SALES 0/173, PURCHASE 1/51, RATE CUT 0/19); same difference groups (B237, B238, B241, B242).)* *(Win(2) real data round 4: PASS on the ledger shape: Sales unpaired AC_DATA 28 -> 0, day book 187/188 (the one left filed B254); Wholesale AC_DATA 15/15, day book 14/15 (listed build difference); Rate Cut AC_DATA 19/19, day book 17/19 (older-build type-13 rows); Sales Order 4 extra = listed MADJ; Contra 1 CRDR_TYPE text. Full R24: 685 vouchers / 678 replayed / 2,493 differences (was 2,959), 7 refusals (was 29).)* | M | WP-T3 / WP-T4 / WP-V2 |
|  [x] U104 | *(WP-S5, 20 Dec: DONE. First focus passes: Sales Order, Party Opening, Daily Rate `voucher-shell.chrome.first-focus.*`; Sales Return `sales-return.entry.date-today-and-focus`; Wh Sales `wholesale-sale.focus.voucher-no-on-open`.)* *(WP-S3: Sales Order still open, `txn/sales-order/page.tsx` is in PR #431; Sales Return was done in WP-T2.)* U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return *(done in WP-T2)*, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | *(WP-S4A: Sales Order opens in Order number (TR_SALE_ORD.cs:8361 `CurActCtrl = tVchNo`, :9986 Activated), Party Opening in Party Code, Daily Rate in Vch Date; cases `voucher-shell.chrome.first-focus.*`.)* Mac QA 1 Dec *(Win(2) verify round 2, 20 Dec, PR #458: every screen named here focuses its first field; Stock Adjust, Tag Cancel and Company still open with no focus, filed as U249.)* | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [x] U252 | *(PR #481, 20 Dec: stone-row removal asks "This Row Record will Removed permantley ?" (Yes/No in-page dialog) and then shows "Record is Deleted...." (TR_TAG_CAN.cs:1989-2018); tag-cancel stone-row case.)* **Tag Cancel stone row removal skips the desktop confirm and notice** (rest of U13): the desktop asks `This Row Record will Removed permantley ?` and then shows the modal `Record is Deleted....`; the web removes the row at once with a green status line. | [WIN2-VERIFY-2 V9-05](compare/findings/WIN2-VERIFY-2.md) | S | WP-T4 |
|  [ ] B245 | **Real data: Wholesale ledger rows differ in AC_DATA.MAIN_USER and ROJ_MEL_DATA.AC_NAME** (as-stored refresh check, R24: 0/40 wholesale vouchers match; MAIN_USER on 130 legs, AC_NAME on 66, a few IT_DESC / SIGN / IT_TYPE cells; R25: 2 vouchers, MAIN_USER on 8 legs). Not traced to a source line yet: compare Wh_Sales_Ledr / Wh_Sales_Rojmel (Ac_Ledr.cs, Ac_Rojmel.cs) MAIN_USER and AC_NAME rules with the web wholesale writer. | [WIN2-VERIFY-3 R2](compare/findings/WIN2-VERIFY-3.md) *(Win(2) real data round 4: PASS: as-stored Wholesale MAIN_USER 130 -> 0 legs, AC_NAME 66 -> 0; R24 wholesale 37/40 match (the 3 left are the older-build type-13 rows), R25 2/2. Type-13 rows with fine and SIGN '-': R24 2 (Rate Cut, 2 vouchers; plus 1 Wholesale type-13 SIGN '-' with no fine), R25 0.)* | S | WP-T4 |
|  [x] B248 | **Wh Sales charges the tag labour; the Lite desktop does not** (final QA Q2-02): desktop Lite grid has no LType / LbrRate / LbrAmt cells (Enter ItRate > ItAmt > OthAmt > NetAmt) and saves RATE_CUT_DATA `SL_LBR_AMT` 0, bill 30,360; web takes LType G / LbrRate 100 / LbrAmt 550 from the tag, saves `SL_LBR_AMT` 550, `SL_NET_AMT` 30,910. High: wrong bill and party balance. Open decision for the fixing session if the owner wants labour on Wh Sales. **Fixed (wp-q2):** the desktop hides the cells through COL_MAST `WH_ISU` (LType/LbrRate/LbrAmt `YES_NO` N in the installer company, `MSG_CLEAR` TR_WH_SALE.cs:8228-8245 of NextDm) and `MSG_EnterCell` blanks each hidden cell the Enter path walks (:8423-8449), so no labour; the web leaves the hidden cells out of the Wh Sales / Rate Cut / Wh Quotation grid, blanks them on a picked tag, and the API blanks them on save (`wholesaleHiddenCells.ts`); a company showing the cells keeps the tag labour. Tests: `wholesaleHiddenLabour.routes.db.test.ts` (30,360 / SL_LBR_AMT 0 / no legs 15-16; shown: 550 / 30,910), browser `wholesale-sale.b248.lite-column-setup-no-tag-labour` at 1366x768. Adaptation recorded. | [WIN2-QA-1 Q2-02](compare/findings/WIN2-QA-1.md), `Q-whsales-3-desk.png`, `Q-whsales-3-web.png` | S | WP-T4 |
|  [x] U258 | **Wh Sales: Enter on a TagNo leaves nothing focused** (final QA Q2-04): the row fills but `document.activeElement` is BODY and further Enters do nothing; the desktop moves to the next cell of the row (ItCode, ItName, HuId, Pcs...). Done (WP-Q3): the tag pick re-renders the row, so the focus moves to the next cell of the row after that render (`WholesaleVoucherForm.tsx`, TR_WH_SALE.cs:10180-10300); browser `wholesale-sale.keyboard.tag-enter-moves-on`. | [WIN2-QA-1 Q2-04](compare/findings/WIN2-QA-1.md), `Q-whsales-7-desk.png`, `Q-whsales-6-web.png` | S | WP-T4 |
|  [ ] U266 | **Stock Adjust / Tag Cancel: after a typed tag the focus is lost and Sign stays empty** (final QA Q4-04; first focus fixed later by #481): desktop fills the row, defaults Sign `-` and moves to the next row's TagNo; web leaves Sign blank (save then refuses `Please Insert Item Sign + or - then Try`) and nothing is focused. | [WIN2-QA-2 Q4-04](compare/findings/WIN2-QA-2.md), `Q-stockadj-3-desk.png`, `Q-stockadj-3-web.png` | S | WP-T4 |
|  [ ] B251 | **Stock Adjust tag-less line saves no counter** (final QA Q4-05, C4-12 still reproduces): desktop fills Counter 001 on the item pick and saves MAIN_STOCK TBL_CODE `001`; web saves `''`, so the line drops out of counter stock reports. | [WIN2-QA-2 Q4-05](compare/findings/WIN2-QA-2.md), `Q-stockadj-5-desk.png`, `Q-stockadj-8-web.png` | S | WP-T4 |
|  [ ] U280 | **Tag Cancel: the first Update after typing a real tag only resolves the tag** (V11-02, next to U250): on a loaded voucher, nothing is saved and no message shows; the second click saves. Taken by the Mac on #480. | [WIN2-VERIFY-4 V11-02](compare/findings/WIN2-VERIFY-4.md) | S | WP-T4 |

Shared items: `U14`: only the F1 keys of your screens.

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55670'; $env:PARITY_API_PORT='55671'; $env:PARITY_WEB_PORT='55672'; $env:PARITY_TEST_PROJECT='wp-t4'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55671"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T4)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T4 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T4.md (this brief) first.
Work only in this worktree on branch agent/wp-t4-wh-sales; use port slot 7 (PARITY_TEST_PORT=55670, API 55671, web 55672).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
