# WP-C1F — **(Mac)** Follow-up of merged WP-C1: new-year stock and P&L start, Lock Date box focus, Year Create defaults

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-c1f-mac-follow-up-of-merged-wp-c1-new-year-s` (own worktree, from `origin/main`) |
| Port slot | 32 — `PARITY_TEST_PORT=55920`, `PARITY_API_PORT=55921`, `PARITY_WEB_PORT=55922`, `PARITY_TEST_PROJECT=wp-c1f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/company/balanceTransfer*`, `reports/stockReport/sql.ts` (opening rows only), `masters/year-create`, `masters/companies` lock box |
| Closes | B125, B126, U123, U124, U245, U246, G207, G208, G209 |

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
|  [x] B125 | **New year after Balance TrFr: Stock Report is empty** — it reads only the session year's stock rows (`reports/stockReport/sql.ts:99`) and the carried item openings are not posted to stock, while Tag Stock still shows the open tags. Desktop posts the openings to stock (Ac_Stock.cs:11-17), so the new year opens with them. **High.** Done (WP-C1F): the Stock Report builds the year's opening rows from the carried ITM_OPBL rows and the tags still in stock (`shared/carriedStock.ts`, `reports/stockReport/sql.ts`), and the Item Stock carry of the next year reads the same rows, so a third year opens right too. The InOut item ledger and its PDF (`stockReport/index.ts` `itemLedger`) read the same rows, so an item that is in the new year only through the carry is listed with it as its opening. | Mac QA 1 Dec | S | WP-C1F |
|  [x] B126 | New year: Account Summary still shows last year's income/expense accounts (SALES A/C 6,72,871 Cr, PURCHASE A/C 2,48,073 Dr). Desktop carries only balance-sheet accounts (BtmSchm.cs:2768-2785) and the new year starts them at zero (MS_YEAR.cs:1403-1406). Done (WP-C1F, after the review of PR #370; the dispatcher let this package touch the ledger files): the Account Ledger is a cross-year reader, so `acDataScope` (`reports/accountLedgerShared.ts`) now counts of an account with AC_MAIN_GR >= '3' (the main group from its AC_GROUP row when it has one, `shared/partyAccounts.ts`, the set Balance TrFr carries) only the session year's rows, plus rows of no year; a party keeps its history. One predicate covers the Summary, the Detail and Voucher Summary openings, the Ageing and the opening and closing of the JmaUdr / Gold / Silver prints; the party set is read once and hashed (a 400,000-row `AC_DATA` Summary takes about 0.3 s). | Mac QA 1 Dec | S | WP-C1F |
|  [x] U123 | Lock Date box: after Enter focus leaves the box and a rejected date stays; desktop clears to the blank mask and keeps focus (DC_Main.cs:1640-1678). Done (WP-C1F): the Companies page uses the shell's desktop date box (`DesktopDateInput`, DC_Main.SetDate); the box is read-only, not disabled, while the date is being saved, so a second date cannot be typed over the answer and the focus stays. | Mac QA 1 Dec | S | WP-C1F |
|  [x] U124 | Year Create opens with year and dates blank and the Start Month box visible; desktop fills the next year and 01/04–31/03 and hides the month box (MS_YEAR.cs:883, :917-919, :1035-1047). Done (WP-C1F): the form opens with the financial year that contains today (`MS_YEAR.cs:993-1055`), the values worked out by the server (`GET /years/defaults`: the shop's day in the business time zone, and `CO_MAST.ALTER_YEAR` for the Start Month box even when the company has no year row yet); a year of that code and start month shows its stored dates (DISPLAY_DATA). (verify) Book lists sort by code; desktop by name (DC_Main.cs:1495-1503). Verified by WP-C1F: every voucher menu opens `CurBookHelp`, `ORDER BY BOOK_NAME` (MDI_FORM.cs:7868-8361); the web orders by name only when the screen sends `family`, and by CO_BOOK for the unfiltered `/context/books` the Cash/Bank screens use (`auth/businessScope.ts` `listScopeBooks`, a shared file). **Left open:** `ORDER BY "BOOK_NAME", "CO_BOOK"` there (WP-V1F / owner of that file). | Mac QA 1 Dec | S | WP-C1F |
|  [x] U245 | **Year Create has no Cancel and no Exit button.** Desktop bar: Print, Save, Cancel, Delete, Exit; Cancel recomputes the opening defaults (`MS_YEAR.cs:993-1055`), Exit closes the form (`BtnExit_Click` :922; Esc :951-957). Web: only Print at the top and a "Create Year" button in the form; the only way out is Esc (`web/apps/web/app/(app)/masters/year-create/page.tsx:173-176`). Add the shared bottom bar of U04 with Cancel (restore the defaults after the operator typed another year) and Exit (same as Esc); Delete stays out (recorded, `desktop-adaptations.md` "Year Create Delete"). Verify: type 2030-2031, Cancel restores 2026-2027 / 01/04/2026 / 31/03/2027; Exit leaves the page. Evidence: [WIN2-BATCH-13 #c6](compare/findings/WIN2-BATCH-13.md#c6)-02 (`C6-year-open-desk.png`, `C6-year-open-web.png`) Done (WP-C1G): the shell's bottom bar under the form holds Cancel and Exit with Alt+C and Alt+X (`data-mnemonic`, U04); Cancel works the opening values out again (`GET /years/defaults`, then DISPLAY_DATA for that code), forgets the dates the operator typed and puts the focus on the year code; Exit leaves the page as Esc does, without a question. Print stays above and Save is Create Year in the form, so the tab order runs Create Year, Cancel, Exit, the desktop's Save, Cancel, Exit. Browser cases `year-create.bar.cancel-restores-defaults`, `year-create.bar.exit-leaves` (1366x768). | S | WP-C1F |
|  [x] U246 | **Company has no Exit button.** Desktop bar: Print, Save, Cancel, Delete, Exit (`MS_COMPANY.cs:5991` `BtnExit_Click`). Web: New, Edit, Save, Cancel, Delete, Print, no Exit (`web/apps/web/app/(app)/masters/companies/page.tsx`, Cancel at :330); the operator has to use the sidebar or Esc. Add Exit (Alt+X, as the shared bar does) that closes the page. Verify: Exit leaves the page and does not ask to save a clean form. Evidence: [WIN2-BATCH-13 #c6](compare/findings/WIN2-BATCH-13.md#c6)-02 (`C6-company-open-desk.png`, `C6-company-open-web.png`) Done (WP-C1G): E&xit is the last button of the Company bar, after Print; it leaves the page (`router.back()`, as the other screens' Exit) and asks nothing, with a clean form or an edited one, as `BtnExit_Click` (`MS_COMPANY.cs:5991-5994`) and `MS_COMPANY_Closed` (:6972-6982) do; the shell's Alt+X presses it (`data-mnemonic`). Browser case `company-master.bar.exit-leaves` (1366x768). Not changed: Esc on this page (the desktop closes on Esc, `MS_COMPANY.cs:6463`; the web page has no Esc handler). | S | WP-C1F |
|  [x] G207 | Balance TrFr | **Bill Os Trfr is missing.** Desktop `btnBillOs_Click` (`BtmSchm.cs:4651`): deletes the next year's carried `BILL_OS_DATA` (`CO_YEAR <> next`) and copies every bill with `BILL_AMT - (REC_AMT + KASAR_AMT) > 0` (grouped by `BILL_LC / YRCD / DBCD / NO`). Lite Sales writes one `BILL_OS_DATA` row per named customer (`sales.ts:1990-1992`), the web's bill-wise outstanding reads the session year only (`reports.ts:228-232, 440`), Sales Return reads the bill (`salesReturn.ts:792`). First prove whether last year's open credit bills are visible in the new year (one database, readers filter `CO_YEAR`); if not, add the carry (idempotent, outstanding only) beside Ac Balance. Evidence: [WIN2-BATCH-13 #c6](compare/findings/WIN2-BATCH-13.md#c6)-01 (`C6-baltr-afterok-desk.png`, `C6-baltr-open-web.png`) Done (WP-C1G), proved, no copy: the desktop's copied rows keep their own year and are read by the bill receipt's open-bill list, which has no year filter (`TR_BILL_TO.cs:5102`); RP_OS bill-wise filters the session year (`RP_OS.cs:5484`); no Lite menu reads `BILL_OS_DATA`. In the one database last year's bill rows stay with their year and the web's open-bill list (`listOpenBills`) reads every year, so a copy would list each bill twice. The Bill Os Trfr button follows Approval (TabIndex 1160, `BtmSchm.cs:1576`), asks nothing (`:4651-4671`), runs the desktop selection for the closing year (`openBills`, `:4765`), writes nothing and answers "Process Are Complete...." (`:4849`) with the open count (`POST /balance-transfer/bill-os`). Recorded in `desktop-adaptations.md` "Balance TrFr: open items in one database". Tests: `balanceTransferOpenItems.db.test.ts`, browser `balance-transfer.bill-os.count-and-write-nothing`. | M | WP-C1F |
|  [x] G208 | Balance TrFr | **Bill Orna Isu is missing (only for a company whose setting `OS_BILL_ORNA_ISU` is `N`).** Desktop `BtnBillOrnaIsu_Click` (`BtmSchm.cs:4987`): deletes the carried `SL_DATA` / `SL_DETL` of the next year and copies the sales bills still `ORNA_ISU = 'N'` (ornament not yet delivered) with their lines; the button shows only when `MsOsBillOrnaIsu = 'N'` (:2081-2084; a blank setting means Y, `MS_OPNCOMP.cs:1144`). The web Sales stores the flag (`sales.ts:1482`, `saleRead.ts:163`). Show the button only for such a company and carry the open bills, or prove the readers span years. Evidence: [WIN2-BATCH-13 #c6](compare/findings/WIN2-BATCH-13.md#c6)-01 (`C6-baltr-afterok-desk.png`) Done (WP-C1G), proved, no copy. Correction to this row: the desktop shows the button for every company, not only for OS_BILL_ORNA_ISU 'N': the designer never hides it (`BtmSchm.cs:1664-1672`, `:1903`) and Load only sets it visible for 'N' (`:2081-2084`), as the lab's picture shows. The bills keep their year and ORNA_ISU flag in the one database and a copy of SL_DATA would count each sale twice; no Lite menu reads the flag (the bill receipt `TR_BILL_TO` does). The Bill Orna Isu button follows Bill Os Trfr (TabIndex 1163), asks nothing, counts the bills the desktop would carry (`pendingOrnamentBills`, `:4991`), writes nothing and shows the caption "Orna Isu Panding" (`:4995`; the desktop shows no message box) (`POST /balance-transfer/bill-orna-isu`). Recorded in `desktop-adaptations.md` "Balance TrFr: open items in one database". Tests: `balanceTransferOpenItems.db.test.ts`, browser `balance-transfer.bill-orna-isu.count-and-write-nothing`. | S | WP-C1F |
|  [ ] G209 | Balance TrFr | **Item Lot Trfr is missing.** Desktop `btnLotTrfr_Click` (`BtmSchm.cs:5415`): deletes the next year's carried `LOT_DETL` (`CO_YEAR <> next`) and copies the lot rows still open. Lite Purchase, Sales, Stock Adjust and Tag Cancel write `LOT_DETL` (`purchase.ts`, `sales.ts`, `stockAdjustLots.ts`, `tagCancelRows.ts`); `lotRegister.ts` reads it. Check whether a lot opened last year is visible in the new year; if not, add the carry. Evidence: [WIN2-BATCH-13 #c6](compare/findings/WIN2-BATCH-13.md#c6)-01 (`C6-baltr-afterok-desk.png`) | S | WP-C1F |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55920'; $env:PARITY_API_PORT='55921'; $env:PARITY_WEB_PORT='55922'; $env:PARITY_TEST_PROJECT='wp-c1f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55921"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-C1F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-C1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-C1F.md (this brief) first.
Work only in this worktree on branch agent/wp-c1f-mac-follow-up-of-merged-wp-c1-new-year-s; use port slot 32 (PARITY_TEST_PORT=55920, API 55921, web 55922).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
