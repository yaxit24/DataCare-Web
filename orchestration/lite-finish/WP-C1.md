# WP-C1 — Company, Year Create, Balance TrFr, Books, User Create

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-c1-company-year-create-balance-trfr-books-u` (own worktree, from `origin/main`) |
| Port slot | 14 — `PARITY_TEST_PORT=55740`, `PARITY_API_PORT=55741`, `PARITY_WEB_PORT=55742`, `PARITY_TEST_PROJECT=wp-c1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | their modules/pages |
| Closes | B11, U19, G40–G44, B21, U273, U274, U275, U277, U278, U282, U288, U292 |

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
|  [x] G41 | Year Create  | *(WP-S1: all ten Lite readers were checked against their desktop formulas and each has a test. Ledger Report: the desktop reads one year's database, so a party keeps its history and an income or expense account counts the session year only (`accountLedgerNewYear.db.test.ts`). Stock Report: one year's MAIN_STOCK plus the carried openings (RP_STOCK.cs:4284; `stockReportNewYear.db.test.ts` 'keeps another company, location and year out'). Tag Stock (`tagStock.db.test.ts` year rollover and 'another … year … never appear'). Sales Report (RP_ALL.cs:7597 `SL_DATA.CO_YEAR = MCo_year`; `rpAllSales.db.test.ts`), Purchase Rpt (:7957 `PR_DATA.CO_YEAR`; `purchaseReport.db.test.ts`). Approval Rpt: the desktop formula has no CO_YEAR (RP_ALL.cs:8152) and the web keeps the session-year filter on purpose (D4; `rpAllApproval.db.test.ts` year-scope). Order Report: the desktop formula has no CO_YEAR either (RP_ALL.cs:8380, :8446, :8512, :9738, :10940) and an open order of an earlier year is a carried row that keeps its year (WP-23 Q1), so the web follows the date window alone; pinned by `rpAllOrder.db.test.ts` 'order-report.scope.date-window-only' so nobody adds a year predicate. Open difference, an owner design question (WP-23 Q1): the screen's default window is the desktop's 01/01/2010 to today (RP_ALL.cs:7177, :7203), so in the one-database web it lists every year's orders, closed ones too, where a desktop year database holds the year's orders and the open ones carried into it. Cash Bank (RP_CASH_BANK; `cashBankReport.db.test.ts`), Gst Report (RP_GST; `gstReport.db.test.ts` scope), HuId Report (RP_HUID.cs:2199; `huidReport.db.test.ts` 'prior-year-tag-never-appears', and a tag of another CO_YEAR dated inside the window is kept out of the in, out and stock views). The desktop's Delete bug is recorded as not ported in `desktop-adaptations.md` ('Year Create Delete'). The Balance TrFr button note below stays an owner note, not work: confirm that the 8 buttons outside Lite scope are not wanted.)* Equivalent by design (web keeps all years, readers filter CO_YEAR); spot-check every Lite reader for a CO_YEAR filter in wave 4; record the desktop's Delete bug (MS_YEAR.cs:970-990) as not ported Win(2) 2 Dec: the Lite desktop Balance TrFr shows 15 buttons; the web has the 5 a Lite company needs; Bill Os, Bill Orna Isu and Item Lot are G207-G209, the other 8 are out of Lite scope (open owner note). | S–M  | WP-C1        |
|  [x] G42 | Balance TrFr | *(WP-S1: the Item Stock carry no longer reads the stored ITEM_MAST.AVG_TOUCH, which no web screen writes (it was 0, so every item carried touch 0 and fine 0). `modules/ops/balanceTransferAverage.ts` computes what `DC_Main.AvgTouch` leaves in the column, which BtnItmStk runs just before the carry (BtmSchm.cs:2931, DC_Main.cs:1694-2045), per the company's branch: Amount Wise (PROFIT_RPT_TYPE 'A') none, FINE_STK_TYPE 'G' the group MELTING_PRC (:2011-2045), 'N' closing fine x 100 / net (:1849-1869), otherwise the purchases' KR_FINE x 100 / KR_NWT (:1871-1904), 2 places half away from zero; the closing year is still not written. Tests: `balanceTransfer.db.test.ts` (G42 block), `balanceTransferAverage.test.ts`, `balanceTransferChain.routes.db.test.ts` seeding, all six balanceTransfer files 97 tests green; `item.rule.touch-is-recomputed-average` unblocked.)* ITEM_MAST.AVG_* recompute before carry (verify next-year average touch); WP-23 Q4/Q6 | M    | WP-C1        |
|  [ ] G43 | *(Left (20 Dec, owner): needs the owner's database to read BOOK_IDTL baselines of the older families.)* Books        | *(WP-S1: left open. It needs the owner's database to read the BOOK_IDTL baselines of the older families; nothing in the repo or the desktop source holds them, and inventing them would not be the desktop way.)* BOOK_IDTL baselines for older families (needs the owner's database). Blank CUR_USE moved to B21. | M    | WP-C1        |
|  [x] G44 | User Create  | Menu Update (Q02); Data Reset Pwd (dormant)                                                                                                                                                                                                     | S    | WP-C1        |
|  [x] B21 | **Blank CUR_USE treated as active**: desktop books are in use only when `CUR_USE = 'Y'` (DC_Main.cs:1495-1503); web uses `coalesce(nullif(CUR_USE,''),'Y') <> 'N'` (`auth/businessScope.ts:279,297`, `sales.ts`). Affects imported/legacy books.                  | verified 30 Nov                                                          | S    | WP-C1 |
|  [x] U273 | **Company opens the current company in view; the desktop opens a blank new company** (final QA Q6B-01): desktop add mode, next code 02, defaults Retail / Gold, cursor in Co Name, search grid loads an existing one; web company 01 in view mode (`masters/companies/page.tsx:84`). Lite cannot add a company, so the open decision for the fixing session is: match, or record the view-first open in desktop-adaptations. **Done (WP-u6), match chosen:** Company opens and Cancel clears to CLEAR_DATA (NextDm MS_COMPANY.cs:5627-5628, :5633-5700, :6641-6650): add mode, next Co Code, blank boxes, Report Hader Company, Retail, Gold, cursor in Co Name; a list row opens a company in view and Edit unlocks it (U04 bar, recorded in desktop-adaptations.md). Tests: browser `company-master` focus/cancel cases and the company helpers (Exit, Lock, Reset) opening 01 from the list. | [WIN2-QA-3 Q6B-01](compare/findings/WIN2-QA-3.md) *(Win(2) round 7: PARTIAL: opens blank, code 02, focus in Co Name; after Cancel the cursor is lost, filed U292.)* *(Win(2) round 8: PASS with U292.)* | S | WP-C1 |
|  [x] U274 | *(PR #504, 21 Dec: Books Enter in Vch Serice with no slot rows stays in the box (MS_BOOK.cs:2974-2983); books case.)* **Books: Enter in Vch Serice with no slot rows loops with Trfr Book** (final QA Q6B-02): the desktop grid always has one blank row and Enter goes to row 1 AcCode (MS_BOOK.cs:2974-2983); the web grid has no row, Enter goes Vch Serice > Trfr Book > Vch Serice forever; Trfr Book overlaps the Vch Serice box. | [WIN2-QA-3 Q6B-02](compare/findings/WIN2-QA-3.md), `Q-books-walk-web.png` *(Win(2) round 5: PARTIAL: Enter stays fixed; the box overlaps remain, filed U282.)* | S | WP-C1 |
|  [x] U275 | **Balance TrFr with no later year: web disables every button, desktop keeps them live** (final QA Q6B-03): desktop shows `There Are Not Found New Year Please Creat New Year And Try....` (BtmSchm.cs:2142) and leaves the buttons live (Yes would update AC_MAST against a missing year); web disables them (`balance-transfer/page.tsx:114`), explained only in a code comment. Needed: record it in desktop-adaptations.md; caption `Ac Balence` (desktop) vs `Ac Balance`. **Done (WP-u6):** buttons stay live with no later year, focus on `Ac Balence` (BtmSchm.cs:1334), the desktop message shown (:2033-2066); a Yes repeats the message and sends nothing (recorded in desktop-adaptations.md). Tests: browser `balance-transfer` invalid.no-next-year-message and config.new-year-created-after-load. | [WIN2-QA-3 Q6B-03](compare/findings/WIN2-QA-3.md) *(Win(2) round 7: PASS on open (no button pressed, lab rule).)* | S | WP-C1 |
|  [x] U277 | *(PR #504, 21 Dec: Data Backup has E&xit and Esc closes the form (UT_BKP.cs:1126-1135); data-backup case.)* **Data Backup has no Exit on the web** (final QA Q6B-05): desktop bar Print, Save, Cancel, Delete, Exit (UT_BKP.cs:1126-1135); web `backup/page.tsx` has Select, Backup, Cancel and Restore only. | [WIN2-QA-3 Q6B-05](compare/findings/WIN2-QA-3.md) *(Win(2) round 5: PASS: Exit and Esc close Data Backup.)* | S | WP-C1 |
|  [x] U278 | **User Create: web adds Data types A / B / All + Default data type** (final QA Q6B-06): not on the desktop form (MS_USER.cs :780-1298); web `admin/users/page.tsx:312`, `components/DataTypeControls.tsx`. Confirm as the recorded per-user data-type design and list it in desktop-adaptations.md if missing. **Done (WP-u6), coordinator decision 21 Dec:** edition L shows no data-type controls on User Create; other editions keep them (recorded in desktop-adaptations.md). Tests: browser `users` edition.lite-no-data-types. | [WIN2-QA-3 Q6B-06](compare/findings/WIN2-QA-3.md) *(Win(2) round 7: PASS.)* | S | WP-C1 |
|  [x] U282 | *(WP-U8, 21 Dec, PR #516: done. Books laid out per the MS_BOOK Designer (NextDm MS_BOOK.cs:1419-1853): record list left (DGV 404), captions beside their boxes at the Designer widths (tBkName 301), ReSet Book / Trfr Book / With Mobile Entry on one line, Vch Serice under ReSet Book, slot grid under them; DOM and Enter order (U274) unchanged. Case `books.layout.u282-no-overlap-1366`: no overlap between any box, caption, the slot grid and the list; Book Name 301 px; Save in the window.)* **Books: boxes still overlap at 1366x768** (V12-02, rest of U274): Trfr Book over Vch Serice 7 px, Book Short over Book Name 72 px (a long name is cut), Item Type over Transaction Name 63 px (`masters/books/page.tsx`). Taken by the Mac on #480. | [WIN2-VERIFY-5 V12-02](compare/findings/WIN2-VERIFY-5.md) *(Win(2) round 6: PASS: no box overlaps on the blank form or a loaded book; the record list grows the page, filed U288.)* | S | WP-C1 |
|  [ ] U288 | **Books: the record list grows the page to 1746/724; the desktop list is a fixed box that scrolls inside** (V13-02). | [WIN2-VERIFY-7 V13-02](compare/findings/WIN2-VERIFY-7.md) *(Win(2) round 7: PASS: the list scrolls inside its box.)* | S | WP-C1 |
|  [ ] U292 | **Company: after Cancel the cursor is not in Co Name** (V14-01, rest of U273): desktop Cancel ends on Co Name (MS_COMPANY.cs:5633-5704); web `masters/companies/page.tsx:360-365` sets no focus. | [WIN2-VERIFY-8 V14-01](compare/findings/WIN2-VERIFY-8.md) *(Win(2) round 8: PASS: Cancel (click or Alt+C) leaves the cursor in Co Name.)* | S | WP-C1 |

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
