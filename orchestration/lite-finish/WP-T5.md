# WP-T5 — Hallmark Sale (D14, high priority)

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-t5-hallmark-sale-d14-high-priority` (own worktree, from `origin/main`) |
| Port slot | 8 — `PARITY_TEST_PORT=55680`, `PARITY_API_PORT=55681`, `PARITY_WEB_PORT=55682`, `PARITY_TEST_PROJECT=wp-t5` |
| Depends on | WP-T3 merged first (both touch `modules/sales/sales.ts`); WP-A2 and WP-X1 merged ([`ORDER.md`](ORDER.md)) |
| Files you own | `txn/hallmark-sale`, `modules/sales/` hallmark-only files (coordinate `sales.ts` changes with WP-T3) |
| Closes | B17, G15, G16, G17, B113, U32 |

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
|  [x] B17 | Hallmark Sale: cheque/card have no bank/card account picker, so the API refuses those vouchers.                                                                                                                                                                   *(WP-T5: Cheque, Card and Scheme carry their accounts from the help of their desktop groups (TR_SALE_HM.cs:13306-13338, `GET /sales/settlement-accounts`); the Scheme amount now posts legs 19/20 and comes off BILL_OS, Ac_Ledr.cs:124-128, TR_SALE_HM.cs:13966; a reopened bill shows the stored accounts' names, :10475-10495.)* | sales.ts:1016                                                            | S    | WP-T5 |
|  [x] G15 | Hallmark Sale (D14) *(WP-T5: a T book opens the linked Gold / Silver URD purchase (both driven on the screen: create, edit, delete), other books the in-bill grid; on a T book the Old Gold figure also counts stored in-bill rows, so Os = BILL_OS; the create carries the Idempotency-Key. Web-only behaviours (one transaction, one combined T-book figure) are recorded in desktop-adaptations.md.)* | Linked Gold/Silver URD purchase from old gold                                                                                                                                                                           | M    | WP-T5         |
|  [x] G16 | Hallmark Sale       *(WP-T5: TR_SALE_HM has no credit-note grid and stores CRNT_ADJ_AMT = 0, TR_SALE_HM.cs:11091, so none is offered (desktop-adaptations.md); the order grid goes through the 3B order-advance confirmation; Scheme is posted and settled; an emptied UPI or order grid clears UPI_DATA / SL_ORD_ADJ, :11439-11493, :11544-11575; a hallmark save stores no credit note.)* | Totals rows: Order Amt, Old Silver, Scheme, Cash Paid, Kasar, Os; UPI and credit-note grids; approval import                                                                                                            | M    | WP-T5         |
|  [x] G17 | Hallmark Sale       *(WP-T5: HuId Print is unchecked on New and load, TR_SALE_HM.cs:10228; the Recent Print link checks the print right, :11837-11841; a PRINT_MAST file without a web template prints the standard invoice, a recorded D8 adaptation.)* | Print choice (RtlHuidPrint / cboPrintfile), print-rights gate                                                                                                                                                           | S    | WP-T5         |
|  [x] B113 | *(WP-T2G: Sale Return done, the screen sends the tax code from the shared `SaleTaxField`.)* **Other screens still resolve tax by rate** (spec review of #347): Sale Return (`sale-return/page.tsx:240,:392` → `salesReturn.ts:308-312`), Hallmark Sale (`hallmark-sale/page.tsx:71,:153` → `/sales`), Purchase and Purchase Return (`purchase.ts:570`, `purchaseReturn.ts:306` when the Tax Code box is blank). With two tax masters at one rate they are still refused (B100). Send the tax code like Sales does after WP-X1F (shared `SaleTaxField`). *(WP-T5: Hallmark Sale done — the bill tax by its code, and the hallmark charge with its own Hm Tax code and rate (HM_TAX_CODE / HM_TAX_PRC, leg 12 to that code's TAX_AC, GST rows 10/20/30; TR_SALE_HM.cs:13484-13525, :11082-11084; Ac_Ledr.cs:101; Ac_Tax.cs:98-102), Hm Amt derived from the lines (:13833). Sale Return and Purchase remain with WP-T2 and WP-T1.)* *(WP-T3G, Mac: the last screen resolving by rate was the sale's linked old-gold purchase (the URD purchase opened from the Sales Old Gold row): its tax row is now the shared TaxCodeField and the request carries `taxCode`. Purchase / Purchase Rtn send the code since WP-T1F, Sale Return since WP-T2G, Hallmark Sale since WP-T5. Browser `sales-invoice.linked-old.inter-state-party`.)* | Mac QA 1 Dec *(Win(2) verify round 2, 20 Dec, PR #449: PASS: sale with a linked old-gold purchase on tax T5 saves with no multiple-configurations refusal.)* | S | WP-T2, WP-T5, WP-T1 |
|  [x] U32 | *(Done in WP-S3: `HallmarkSettlement.tsx` walks the totals with Enter in the desktop order through `lib/hallmarkTotalsWalk.ts`: Cheque, a non-zero amount enters its Bank A/c then Chq No, Card (a non-zero amount enters Card A/c), a non-zero Order, Old Gold or Old Silver amount enters its grid (the T-book URD Purchase form is not opened from the walk), Scheme (account when non-zero), Cash (F2 reaches the UPI panel), Cash Paid, Kasar, then Employee (tEmpCode), Bank Name (own box) and Narration before Save, copied from :13594-13600, :12913, :14018, :12950; the header now saves EMP_CODE and VCH_DESC (default employee as on Sales). Tests: `hallmarkTotalsWalk.test.ts`, browser case `hallmark-sale.keyboard.totals-enter-walk`.)* **Hallmark Sale totals grid has no Enter walk.** The desktop walks MSG2_TOTAL with Enter: an amount moves on, a non-zero Cheque or Card amount enters the row's account cell and opens its help, F2 on Cash opens the UPI panel, a non-zero Order Amt enters the order grid, and Kasar ends at the employee (TR_SALE_HM.cs:13560-13716, :13264-13273). The web shows the rows as separate boxes (WP-T5) and Enter follows the page order. | WP-T5 browser matrix (hallmark-sale.keyboard.pending) | S | WP-T5 (follow-up) |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55680'; $env:PARITY_API_PORT='55681'; $env:PARITY_WEB_PORT='55682'; $env:PARITY_TEST_PROJECT='wp-t5'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55681"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-T5)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-T5 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-T5.md (this brief) first.
Work only in this worktree on branch agent/wp-t5-hallmark-sale-d14-high-priority; use port slot 8 (PARITY_TEST_PORT=55680, API 55681, web 55682).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
