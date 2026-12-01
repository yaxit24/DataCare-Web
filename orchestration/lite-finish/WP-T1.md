# WP-T1 — Purchase + Purchase Rtn writers/screens

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t1-purchase-purchase-rtn-writers-screens` (own worktree, from `origin/main`) |
| Port slot | 4 — `PARITY_TEST_PORT=55640`, `PARITY_API_PORT=55641`, `PARITY_WEB_PORT=55642`, `PARITY_TEST_PROJECT=wp-t1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/purchase/*`, `txn/purchase*`, `txn/purchase-return` |
| Closes | B06, B07, B15, G01, G03, G05, U13 (purchase), U14 (purchase), B23, B24, B30, U25, B39, B101, U105, G100, B113, B122 |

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
|  [ ] B06 | **TAG PURCHASE never writes BAR_DATA** (desktop rewrites on save, deletes on voucher delete).                                                                                                                                                                     | TR_PURC.cs:13297-13310, :13893                                           | M    | WP-T1 |
|  [ ] B07 | Purchase **WITH_STOCK** written null; desktop defaults blank to 'Y' (or 'N' when MSG[1,3] set).                                                                                                                                                                   | TR_PURC.cs:13149-13168; purchase.ts:864                                  | S    | WP-T1 |
|  [ ] B15 | Purchase Rtn: loose-item negative stock allowed when MsNegativeStkSale='N'.                                                                                                                                                                                       | TR_KR_ISU.cs:3917                                                        | S–M  | WP-T1 |
|  [ ] G01 | Purchase            | Employee code field, prefill from user (MsEmpAsUser), mandatory check                                                                                                                                                   | S–M  | WP-T1         |
|  [ ] G03 | Purchase            | OLD ITEM SALES: "save without party fine?" prompt; HM-form refusal                                                                                                                                                      | S    | WP-T1         |
|  [ ] G05 | Purchase Rtn        | Employee code prefill/help/mandatory; year and type-B refusals (year and type-B refusals done in WP-X1; the employee field and its mandatory check remain)                                                                                                                                                          | S    | WP-T1 / WP-X1 |
|  [ ] U13 | Desktop message texts missing in several places: Tag Cancel edit refusal "This TagNo Has No Tag Id…" and stone-row "Record is Deleted....", Purchase delete wording, Party Opening Data Type C refusal.                                                                                                                                                                                                                   | TR_TAG_CAN.cs:5002, :2014; TR_PURC.cs:13849; TR_AC_OPBL.cs:2652 | S                               | lanes                 |
|  [ ] U14 | F1 keys missing: narration help and edit-mode "user request" (Purchase, Purchase Rtn, Sales Order), date F1 → UT_USER_REQUEST (Tag Opening), voucher-number keys (Sales Return, Hallmark Sale), design-column F1 (Sales Order), West % F1 (Wh Sales; done in WP-T4 with Touch and Lbr Rate, TR_WH_SALE.cs:10345-10382).                                                                                                                                                                     | audits                                                          | S each                          | lanes                 |
|  [ ] B23 | **Old-gold (URD) purchases in desktop books 043/044 are refused**: the desktop recognises these books by number and leaves `MAIN_BOOK` blank; the web purchase writer requires a `PURCHASE`/`TAG PURCHASE` main book, so all 23 such vouchers of the real year cannot be opened, edited or re-posted ("book 043 is not a configured book family"). | replay 30 Nov; TR_SALE.cs:18766-18803 (books 043/044) | S–M | WP-T1 |
|  [ ] B24 | **Purchases on non-tax-invoice books write GST-register rows**: books 035/036 are `BOOK_TYPE 'F'`; desktop Purc_GST writes TAX_DATA only for `BOOK_TYPE 'T'` (Ac_Tax.cs:111-132); the web wrote TAX_DATA for them (2 vouchers, 4 rows). | replay 30 Nov | S | WP-T1 |
|  [ ] B30 | **Purchase stone/component rows (PR_IDTL) differ** on 13 vouchers (rows matched by key do not line up; `AC_CODE` differs on 7). | replay 30 Nov | M | WP-T1 |
|  [ ] U25 | **Columns the web fills that the real 2024-25 data leaves empty**: SL_DETL `ITM_CGST_AMT`/`ITM_SGST_AMT` (TR_SALE never writes them), line `TAX_PRC` (0 on the desktop, 3 on the web, 93 sale and 9 purchase lines), `RATE_WITH` ('' vs 'N'), SL_DATA `LBR_AMT`/`OTH_AMT`, SL_DETL `TBL_CODE`, SL_ORD_DETL `TAG_NO`, MAIN_STOCK `ITM_LOT` (NULL vs '') and, on a purchase, `ITM_DISC` (NULL vs '0'; the Stock check reports both as `minor`). Check each against the current desktop source: align when the source writes something else, otherwise record as a web addition in `desktop-adaptations.md`. | replay 30 Nov | S | WP-T3 (sales), WP-T1 (purchase) |
|  [ ] B39 | **Purchase tag lookup offers tags already sold and of other items**, and a pick overwrites the line's item, Net and Touch (999 → RNG, Net 5, Touch 92 from sold tag RNG000001). Restrict the purchase tag help to what the desktop's TR_PURC tag help lists. | business test 1 Dec | S | WP-T1 |
|  [ ] B101 | **Purchase Return on a non-tax book charges GST and writes GST-register rows** (PRT, BOOK_TYPE blank): 3% defaulted, supplier debited ₹6,065 instead of ₹5,888, GSTINPUT credited, CGST/SGST TAX_DATA rows, the note shows in GSTR-2 CDNR. Desktop loads tax only when the book type is 'T' (TR_KR_ISU.cs:4563-4577), stores TAX_PRC 0 on the return detail (:5204-5207), and every `Purc_Rtn_GST` insert is guarded by BOOK_TYPE = 'T' (Ac_Tax.cs:229-246). Return-side twin of B24. **High.** | Mac QA 1 Dec | S | WP-T1 |
|  [ ] U105 | Purchase Rtn at 1366×768: the Bill No input is painted over the original-purchase **Import** button, which cannot be clicked (hit-test returns the input). Desktop keeps the Purc Bill field and its F1 help button separate (TR_KR_ISU.cs:4479-4484, :6843-6876). | Mac QA 1 Dec | S | WP-T1 |
|  [ ] G100 | Purchase Rtn | Importing an original purchase skips the desktop's Yes/No confirmation before it fills the grid. | S | WP-T1 |
|  [ ] B113 | **Other screens still resolve tax by rate** (spec review of #347): Sale Return (`sale-return/page.tsx:240,:392` → `salesReturn.ts:308-312`), Hallmark Sale (`hallmark-sale/page.tsx:71,:153` → `/sales`), Purchase and Purchase Return (`purchase.ts:570`, `purchaseReturn.ts:306` when the Tax Code box is blank). With two tax masters at one rate they are still refused (B100). Send the tax code like Sales does after WP-X1F (shared `SaleTaxField`). | Mac QA 1 Dec | S | WP-T2, WP-T5, WP-T1 |
|  [ ] B122 | **After Save, Sales and Purchase keep the saved bill loaded in edit mode** — no clear, no next voucher number, no print; the next keystrokes edit the saved bill. Desktop: CLEAR_DATA then BtnPrint_Click (TR_SALE.cs:16263-16264; TR_PURC.cs:13777-13778). **High.** | Mac QA 1 Dec | S | WP-T3, WP-T1 |

Shared items: `U13`: only the messages of your screens. `U14`: only the F1 keys of your screens.

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55640'; $env:PARITY_API_PORT='55641'; $env:PARITY_WEB_PORT='55642'; $env:PARITY_TEST_PROJECT='wp-t1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55641"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T1.md (this brief) first.
Work only in this worktree on branch agent/wp-t1-purchase-purchase-rtn-writers-screens; use port slot 4 (PARITY_TEST_PORT=55640, API 55641, web 55642).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
