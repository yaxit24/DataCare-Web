# WP-R3 — **(Mac)** Cash Bank report (rebuild from RP_CASH_BANK) + Gst prints

Wave 2 — reports and Data Refresh (6 sessions). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-r3-mac-cash-bank-report-rebuild-from-rp-cas` (own worktree, from `origin/main`) |
| Port slot | 17 — `PARITY_TEST_PORT=55770`, `PARITY_API_PORT=55771`, `PARITY_WEB_PORT=55772`, `PARITY_TEST_PROJECT=wp-r3` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | new `reports/cash-book` page + API; gst docs |
| Closes | B02, G57, B128, B224, B225, B226, U244 |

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
|  [x] G57 | Gst Report                         | Statutory prints Gstr 1 / Gstr 2 / Gstr 3 (renderGstr1Doc exists, unused here). Done (WP-R3): Print Gstr 1 / 2 / 3 on the Gst Report save the forms of Gstr_1.RPT, Gstr_2.RPT and GSTR_3.RPT for the whole company, as the Lite desktop prints them; a bill whose party has no master row stays out of the GSTIN sections. The three buttons are a web addition the owner has not approved; see desktop-adaptations.md Win(2) 2 Dec Lite re-check: the three Print Gstr buttons work and download Gstr_1, Gstr_2 and GSTR_3 PDFs with a blank Section Type; new differences from the Lite desktop prints are rows B224 (Gstr 2 Value Of Goods), B225 (Gstr 3 order and signs), B226 (State Code blank) and U244 (zero shown as 0.00); the row stays ticked. | M    | WP-R3 |
|  [ ] B128 | **Sales with a bill discount: GST returns contradict the bills.** TAX_DATA.NET_AMT is stored after the discount and DISC_AMT holds the discount again, so GSTR-1 B2CS and HSN disagree with the vouchers (B2CS 485,545 vs 487,045 taxable; HSN 629,789 / 18,893.68 vs 628,289 / 18,848.67). Desktop copies the pre-discount SL_DATA.NET_AMT and DISC_AMT into TAX_DATA (Ac_Tax.cs:92-96) and B2CS subtracts once (RP_GST.cs:2679-2683); after save it spreads header tax and discount to SL_DETL.IT_TAX_AMT / IT_DISC_AMT (TR_SALE.cs:16138-16158, :16168-16187) and HSN uses item amount − item discount (RP_GST.cs:2718-2720, :2945-2964). **High** (statutory returns). **Win(2) 1 Dec: still reproduces** (C1-01): web TAX_DATA SL/00001 = 64000 / 500 / 960 per row, IT_TAX_AMT not spread from the header tax (`salePosting.ts:215-216`). | Mac QA 1 Dec **Win(2) 2 Dec, Lite re-save (C1-01):** | S | WP-T3, WP-R3 |
|  [ ] B224 | **Gst Report, Print Gstr 2: "Value Of Goods" repeats the bill total including tax; the Lite desktop prints the taxable value.** Desktop (Win(2) Lite NextDm): bill 041/00001, C2 MEHTA, prints Value Of Goods 562000.00, CGST 1.50 8430.00, SGST 1.50 8430.00, Total 578860.00, Grand Total 1468575.00 / 1511602.00 (`C7-gst-gstr2-nosection-desk.png`); stored NET_AMT 562000, TOT_AMT 578860. Web: `Value Of Goods 5,78,860.00` and `Total 5,78,860.00` for the same bill, Value grand total equal to the Total column (`gstPrintFigures.ts:118-120`, `goodsOf` takes `totAmt` for gstr2, a transcription of `Gstr_2.xml:262-266` `@GrossVal = TOT_AMT`). The Jun 2026 layout therefore agrees with the web and the Win(2) desktop does not: first compare the Win(2) NextDm `Report\Gstr_2.RPT` with `unified/reports/Gstr_2.rpt`; if it differs, make Value Of Goods = NET_AMT (taxable value, signed as now) and the Value grand total the sum of those, Total stays TOT_AMT. Why: GSTR-2 would otherwise overstate inward purchases by the tax (16,860 on this one bill). Verify: Print Gstr 2: bill 041/00001 reads 562,000.00 / 8,430.00 / 8,430.00 / 5,78,860.00 and the Value column total equals the sum of NET_AMT of the listed bills. Evidence: [WIN2-BATCH-10 #c7](compare/findings/WIN2-BATCH-10.md#c7)-12 (`C7-gst-gstr2-nosection-desk.png`, `C7-rt-gst-print-gstr2-web.png`) **Win(2) lead check 2 Dec:** the desktop on Win(2) stores purchases in TAX_DATA with TAX_SIGN '-' (11 rows, TRAN_TYPE P) and sales '+' (5, S), and prints from its own older report files (Report\Gstr_1.rpt 25 Nov 2019, Gstr_2.rpt 13 Apr 2024, Gstr_3.rpt 25 Nov 2019), while the Jun 2026 Gstr_2.xml / Gstr_3.xml formulas (the D13 authority) give what the web prints. The screen difference therefore comes from the older desktop report files; the fixing session decides against D13 whether anything changes. | M | WP-R3 |
|  [ ] B225 | **Gst Report, Print Gstr 3: inward and outward groups come in the opposite order and inward figures print negative; the Lite desktop prints Outward first and all figures positive, Balance Tax = inward minus outward.** Desktop: "Detail Of Outward Supplies From GSTR - 1" (Sr 1 Intra State Consumers 64,500.00 / - / 960.00 / 960.00, Sr 2 Inter 32,000.00 / 960.00), total 96,500.00; then "Detail Of Inward Supplies From GSTR - 2" (Sr 3, 4, total 1,468,575.00 / 8,280.00 / 17,873.63 / 17,873.63); Payable Tax blank; Balance Tax 1,372,075.00 / 7,320.00 / 16,913.63 / 16,913.63 (`C7-gst-gstr3-desk.png`). Web: Inward first, every inward figure negated (-16,32,021.00, -8,280.00, -20,340.32), Balance Tax -13,43,521.00 (`C7-rt-gst-print-gstr3-web.png`; `gstPrintFigures.ts:229-230` negates every row whose TAX_SIGN is not '+', `:257-258` sorts the groups descending by sign). The Jun `GSTR_3.rpt` (same file here in `unified/reports` and `C:\DataCareNextS`) gives exactly the web's order and signs (`Gstr_3.xml:199-205, :225-254, :299-303`), so first run `SELECT DISTINCT TAX_SIGN, TRAN_TYPE FROM TAX_DATA` on the Win(2) desktop and compare its `Report\GSTR_3.RPT`: the desktop's purchases may be stored with a different sign. Then make the web print Outward first, both groups positive, Balance Tax = inward total minus outward total, and decide where sales returns (S, '-') and purchase returns (P, '+') go (the desktop test company has none). Verify: with only normal sales and purchases the print shows Outward then Inward, all positive, Balance Tax = inward - outward. Evidence: [WIN2-BATCH-10 #c7](compare/findings/WIN2-BATCH-10.md#c7)-13 (`C7-gst-gstr3-desk.png`, `C7-rt-gst-print-gstr3-web.png`) **Win(2) lead check 2 Dec:** the desktop on Win(2) stores purchases in TAX_DATA with TAX_SIGN '-' (11 rows, TRAN_TYPE P) and sales '+' (5, S), and prints from its own older report files (Report\Gstr_1.rpt 25 Nov 2019, Gstr_2.rpt 13 Apr 2024, Gstr_3.rpt 25 Nov 2019), while the Jun 2026 Gstr_2.xml / Gstr_3.xml formulas (the D13 authority) give what the web prints. The screen difference therefore comes from the older desktop report files; the fixing session decides against D13 whether anything changes. | M | WP-R3 |
|  [ ] B226 | **Gst Report, Gstr 1 / Gstr 2 prints (and grids): State Code is blank on every row; the desktop prints GJ / MH (Gstr 1) and 24 / 27 (Gstr 2).** Desktop joins `STATE_MAST` on `AC_STATE = STATE_NAME` (`RP_GST.cs:2665, :3195, :3217`), SQL Server compares without case, and the desktop `STATE_MAST` is filled at company set-up (`C7-gst-gstr1-nosection-desk.png`, `C7-gst-gstr2-nosection-desk.png`). Web: State Code empty in both prints (`C7-rt-gst-print-gstr1-web.png`, `C7-rt-gst-print-gstr2-web.png`); Postgres `STATE_MAST` has no rows for the company and the parties hold `GUJARAT` / `MAHARASHTRA` in capitals, while the join is an exact `s."STATE_NAME"=m."AC_STATE"` (`gstPrintData.ts:176-179`, grids `gstReportQueries.ts:119-121`); no code seeds the table for a new company and year-create does not copy it (`desktopTemplateMasters.ts:71`). Seed STATE_MAST (code, short name, name) for every company as the desktop set-up does, and compare the state names without case in the three joins. Why: place of supply and the inter/intra check use the state code. Verify: Gstr 1 shows GJ for C1 RAMESH and MH for C1 PUNE, Gstr 2 shows 24 and 27, on a company created fresh. Evidence: [WIN2-BATCH-10 #c7](compare/findings/WIN2-BATCH-10.md#c7)-14 (`C7-gst-gstr1-nosection-desk.png`, `C7-gst-gstr2-nosection-desk.png`, `C7-rt-gst-print-gstr1-web.png`, `C7-rt-gst-print-gstr2-web.png`) | M | WP-R3 |
|  [ ] U244 | **Gst prints: a zero rate or amount prints `0.00` on the web, `-` on the Lite desktop.** Desktop Gstr 1 inter-state bill (`C1 PUNE ... 3.00 960.00 - - - - 32960.00`), Gstr 2 (`-` in IGST / CGST / SGST cells) and Gstr 3 (`-` in the zero cells) (`C7-gst-gstr2-nosection-desk.png`, `C7-gst-gstr3-desk.png`). Web: `0.00` in the same cells (`gstPrintHtml.ts:99, :148-154` use `money()`; Indian digit grouping is the web-wide adaptation and not part of this row). The `-` is a Crystal number format that the extracted layouts do not record, so the evidence is the desktop screens. Print `-` for a zero rate or amount in the bill rows and the Gstr 3 summary lines (not in the Grand Total row if the desktop prints a number there, check the screen). Verify: the Gstr 1 inter-state bill shows `-` in the CGST / SGST rate and amount cells. Evidence: [WIN2-BATCH-10 #c7](compare/findings/WIN2-BATCH-10.md#c7)-15 (`C7-gst-gstr2-nosection-desk.png`, `C7-gst-gstr3-desk.png`, `C7-rt-gst-print-gstr1-web.png`, `C7-rt-gst-print-gstr3-web.png`) | S | WP-R3 |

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
