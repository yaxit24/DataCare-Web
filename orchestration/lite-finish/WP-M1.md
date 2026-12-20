# WP-M1 — Masters + Party Opening + Daily Rate

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-m1-masters-party-opening-daily-rate` (own worktree, from `origin/main`) |
| Port slot | 12 — `PARITY_TEST_PORT=55720`, `PARITY_API_PORT=55721`, `PARITY_WEB_PORT=55722`, `PARITY_TEST_PROJECT=wp-m1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/masters/*`, `finance/partyOpening.ts`, master pages, daily-rate page |
| Closes | B19, U12, U22, G31, G32, G33, G38, G39, B31, U104, U223, B227, B236, B246 |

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
|  [x] B19 | Stale code comment in autoItem.ts says TAX_FREE_ITEM / EMP_COM_PRC are missing (they are written).                                                                                                                                                                | modules/masters/autoItem.ts                                              | S    | WP-M1 |
|  [x] U12 | Daily Rate: no "You Have No Print Rights....." text (generic 403); no "Error Found: … Click Ok to Exit." on save failure.                                                                                                                                                                                                                                                                                                 | MS_RATE.cs:1839, :2024                                          | S                               | WP-M1                 |
|  [x] U22 | Party Opening has no Print button (desktop Print only checks rights and shows the no-rights message).                                                                                                                                                                                                                                                                                                                     | TR_AC_OPBL.cs:2631                                              | S                               | WP-M1                 |
|  [x] G31 | Party                                | Not a gap: City/Mobile checks are for named registrations only (MS_ACCT.cs:7668, :7680); the general mobile rule is ported.                                      | —            | —             |
|  [x] G32 | Employee                             | F1 account help can create a new account (Q13)                                                                                                                   | S            | WP-M1         |
|  [x] G33 | Group, Tax                           | N58: company setup seeds no tax/group help accounts (seeding, not the screens)                                                                                   | M            | WP-M1         |
|  [x] G38 | Item Opening                         | Record the "this year's book 000 only" read in desktop-adaptations.md                                                                                            | S            | WP-M1         |
|  [x] G39 | Party Opening (D15)                  | Location-wise contra opening (OpStk_Val, TR_AC_OPBL.cs:2246, :3314-3360): CONTRA_DATA book 017 JV + Contra_Ledr, run on every form load (:2246), with the confirmation when LOCT_MAST has >1 row. Done (WP-M1); see desktop-adaptations.md | M            | WP-M1         |
|  [x] B31 | *(WP-S1: Enter in Vch Date reads the day and sends TAB to Gold Rate, Enter in Gold Rate formats it 0.00 and goes to Silver Rate, and Enter in Silver Rate formats it, prices the grid and enters row 1 at Rate10gm; the F1 button is out of the tab sequence (BtnF1 TabIndex 1166); a UAE company walks Gold Purc, Silver Purc and the USD boxes in the designer's TabIndex order and the last one prices the grid (`lib/dailyRateKeys.ts`; MS_RATE.cs:2286-2368, :2397-2504). Tests: `dailyRateKeys.test.ts`, browser case `daily-rate.keyboard.enter-flow-date-gold-silver-grid`.)* **Daily Rate: Enter on Gold Rate does not move to Silver Rate.** It formats the value and keeps focus, so the silver rate is typed into the gold box (typing `76500` Enter `92000` left Gold = 76500.01, Silver empty). Desktop sends TAB on Enter from the date, gold, purchase and oz rates (MS_RATE.cs:2298, :2303-2310, :2466-2504) and focuses the grid after the silver rate (:2366). **Win(2) 1 Dec: still reproduces** (C5-11); the web F1 button also takes the first Enter stop after Vch Date. | business test 1 Dec Win(2) 2 Dec Lite re-check (web 1b7f9b08): still reproduces. Enter in Vch Date stops on the F1 button, and Enter in Gold Rate and in Silver Rate keeps focus; the desktop goes date to Gold to Silver to the first grid cell (MS_RATE.cs:2298, :2303-2310, :2366). The silver-to-grid step is new (C5-23, compare/findings/WIN2-BATCH-11.md#c5-23). | S | WP-M1 |
|  [x] U104 | *(WP-S5, 20 Dec: DONE. First focus passes: Sales Order, Party Opening, Daily Rate `voucher-shell.chrome.first-focus.*`; Sales Return `sales-return.entry.date-today-and-focus`; Wh Sales `wholesale-sale.focus.voucher-no-on-open`.)* *(WP-S3: Sales Order still open, `txn/sales-order/page.tsx` is in PR #431; Sales Return was done in WP-T2.)* U03 is ticked, but 5 screens still open with **no field focused** (1366×768 probe): Sales Return *(done in WP-T2)*, Sales Order, Wh Sales, Party Opening, Daily Rate (its page tries to focus the date, `daily-rate/page.tsx:159`, but nothing has focus after load). *(WP-T4: Wh Sales done, TR_WH_SALE.cs:12176.)* Desktop focuses Voucher No (Rate Master: the date, MS_RATE.cs:1749). Party Opening (Party Code, TR_AC_OPBL.cs:2248) and Daily Rate (Vch Date) done (WP-M1F), also when the sidebar link holds the focus; Sales Return and Sales Order remain. | *(WP-S4A: Sales Order opens in Order number (TR_SALE_ORD.cs:8361 `CurActCtrl = tVchNo`, :9986 Activated), Party Opening in Party Code, Daily Rate in Vch Date; cases `voucher-shell.chrome.first-focus.*`.)* Mac QA 1 Dec *(Win(2) verify round 2, 20 Dec, PR #458: every screen named here focuses its first field; Stock Adjust, Tag Cancel and Company still open with no focus, filed as U249.)* | S | WP-T2, WP-T3, WP-T4, WP-M1 |
|  [x] U223 | *(WP-M2G: the web's cells are narrower than the desktop's 1130 px so that all 17 columns and the Total row fit the 1088 px work area at 1366x768 without a sideways scroll; recorded in `desktop-adaptations.md`. Browser cases `item-opening.layout.*`.)* **Item Opening: the grid is wider than 1366 px; LbrAmt, OthAmt, NetAmt and their totals are off screen.** Desktop: 17 columns (Sr to NetAmt) fit and the Total row ends with the NetAmt total (`TR_ITM_OPBL.cs:694-783`). Web: the table is 1277 px wide in a 1088 px panel (`txn/item-opening/page.tsx:482`, 72 px number cells `:521`); LbrAmt is cut, OthAmt and NetAmt need a horizontal scroll. Use narrower cells (about 60 px) so all 16 columns and the Total row fit at 1366x768; scroll the focused cell into view. Verify: at 1366x768 with Gold chosen, `table.parentElement.scrollWidth <= clientWidth` and the NetAmt header and total are in the screenshot. Details: [WIN2-BATCH-4 #u223](compare/findings/WIN2-BATCH-4.md#u223) | C4-01 (Win(2) compare 2 Dec) | S | WP-M1 (follow-up) |
|  [x] B227 | *(WP-S1: the Daily Rate INSERT writes `OP_GL_RATE` 0 itself (`modules/masters/dailyRate.ts`), the value the desktop's default constraint gives every saved row because the screen's DataRow never names the column (MS_RATE.cs:1906-1926; the desktop capture holds it `float NOT NULL`, default 0). No migration: the web has one RATE_MAST writer besides the copy to the other locations (MS_RATE.cs:1945, `dailyRate.ts:247`), and that copy carries the source row's value, so a copied day reads 0 too; a day saved before this change keeps its NULL until it is saved again (no web reader). Test: `dailyRate.routes.db.test.ts` "saves one row per priced group with the desktop columns" reads the expected value from the desktop capture (`desktopDefaults('RATE_MAST')`), red `[null, null, null, null]` on the old writer, green now.)* **Daily Rate: saved RATE_MAST rows have `OP_GL_RATE` NULL; the desktop writes 0.** Desktop save (`MS_RATE.cs:2086`) does not name the column and the table default `((0))` fills it, so all 7 rows of a saved day read 0. Web writer `web/apps/api/src/modules/masters/dailyRate.ts:350-354` also leaves it out and migration `20261202100000_masters_desktop_column_defaults` covers only RATE_MAST.CASH_AMT, so all 7 rows read NULL. The web must give RATE_MAST.OP_GL_RATE the default 0 (migration plus backfill of existing NULLs) or write 0 in the INSERT. Verify: save a Daily Rate day on the web; `SELECT "OP_GL_RATE" FROM "RATE_MAST"` for that day returns 0 on every row. Low (no web reader today). Evidence: [WIN2-BATCH-11 #c5](compare/findings/WIN2-BATCH-11.md#c5)-22 (`C5F-dr-saved-msg-desk.png`, `C5F-dr-after-save-web.png`) | S | WP-M1 (follow-up) |
|  [x] B236 | *(Mac wp-k1: the dev demo seed (`demoSeed.ts`, moved out of `server.ts`) gives GOLD / SILVR UNIT_NAME GMS and sets it on boot where they are still blank; the feature fixture's two items carry GMS. Item master code unchanged: AddCboItem ORDER BY UNIT_NAME, index 0 (`MS_ITEM.cs:2861, :3631-3649`, `itemMaster.ts:308`). DB test `templateBackfill.db.test.ts` (units GMS, PCS; an older demo DB put right; an operator's KG item untouched); browser `item-master.b236.items-with-units-open-on-gms` (opens on GMS, untouched save writes GMS). The lab's one item saved with UNIT_NAME '' during B201 testing is lab data and still sorts first until it is given a unit.)* **Item master opens with Unit Name blank and saves `''` because three demo-seed items have no unit** (what B201 does not reach; code is right). Desktop preselects index 0 of the company's distinct units (`MS_ITEM.cs:2861, :3631-3649`), GMS on a company whose items all have units; web `itemMaster.ts:308` does the same, but the seed has ITEM_MAST rows with UNIT_NAME '' (1) and NULL (2) that sort first. Needed: seed those items with GMS (and backfill), or skip blank units when choosing the default. Verify: Master > Item opens with GMS; an untouched save writes UNIT_NAME GMS. Evidence: [WIN2-VERIFY-1 lane V3](compare/findings/WIN2-VERIFY-1.md) *(Win(2) verify round 3: PASS for the seed (all demo items GMS); Master Item still opens on a blank unit only because two lab-made items have none.)* | S | WP-M1 (follow-up) |
|  [ ] B246 | **Card account missing on the web company: the Sales card help lists only BANK A/C and the card leg posts to BANK** (final QA Q1-01): desktop help lists `BANK A/C` 00075 and `CARD A/C` 00040 (group 19 SUNDRY D/R - CARDS) and the card leg goes to 00040 (TR_SALE.cs:15036-15045); the web company 01 has 57 accounts (desktop 101) and no card account, so `SL_DATA.CARD_AC` = BANK. Needed: the company seed carries the installer card account (and any other missing installer accounts: compare the 101 vs 57), help shows the group column. | [WIN2-QA-1 Q1-01](compare/findings/WIN2-QA-1.md), `Q-sales-20-desk.png`, `Q-sales-20-web.png` | M | WP-M1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55720'; $env:PARITY_API_PORT='55721'; $env:PARITY_WEB_PORT='55722'; $env:PARITY_TEST_PROJECT='wp-m1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55721"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-M1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-M1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-M1.md (this brief) first.
Work only in this worktree on branch agent/wp-m1-masters-party-opening-daily-rate; use port slot 12 (PARITY_TEST_PORT=55720, API 55721, web 55722).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
