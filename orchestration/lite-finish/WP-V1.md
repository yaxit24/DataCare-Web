# WP-V1 — Cash/Bank vouchers

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v1-cash-bank-vouchers` (own worktree, from `origin/main`) |
| Port slot | 9 — `PARITY_TEST_PORT=55690`, `PARITY_API_PORT=55691`, `PARITY_WEB_PORT=55692`, `PARITY_TEST_PROJECT=wp-v1` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/cashBank*`, `PaymentForm.tsx` |
| Closes | B08, B09, G20, G21, U11, B38, G60, B104, B105, B106, B107, G101, G102, U241, U262, U297 |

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
|  [x] B08 | Payment screen banner says "Payment edit is not available — delete and re-enter" while it does send `PUT /payments/:vchNo`.                                                                                                                                       | PaymentForm.tsx:~507                                                     | S    | WP-V1 |
|  [x] B09 | Multi-line Cash/Bank vouchers cannot be edited (save disabled, no `PUT …/multi`).                                                                                                                                                                                 | PaymentForm.tsx:~540                                                     | M    | WP-V1 |
|  [x] G20 | Bank Received / Payment            | Per-row Chq No, Clearing Dt, Charges, Kasar, Remark in the grid (API already supports them)                                                                                          | M    | WP-V1 |
|  [x] G21 | Cash/Bank                          | Saved-voucher cheque print (ChqPrint<book>) after reopening                                                                                                                          | S    | WP-V1 |
|  [x] U11 | Print copy labels (CUSTOMER COPY / ACCOUNT COPY) cannot be chosen in the UI although the API accepts `copy`.                                                                                                                                                                                                                                                                                                              | TR_CASH.cs:3283-3300                                            | S                               | WP-V1                 |
|  [x] B38 | *(WP-S5, 20 Dec: DONE. Purchase Voucher No now holds the next number as its value on open and after a save (`useSaleNextNumber`, table PR_DATA; Enter/Load on it is the new entry): browser `purchase-invoice.b38.next-voucher-number`. Contra `contra.b38.next-voucher-number` and Fine Jv `fine-jv.b38.next-voucher-number` check the value on open and after a save (TR_CONTRA.cs:2396-2404). Screens outside the 49 Lite menus keep their placeholder.)* *(Left (20 Dec): Purchase only. `txn/purchase/page.tsx:555-566` Voucher No box holds `voucherLookup` (starts '', set only on load, :226, :305) with `placeholder="00001"`, so it shows no next number on open or after a save; no `next-voucher` case in `purchaseInvoice.mjs`. Desktop TR_PURC shows the next number as the value (compare tVchNo CLEAR_DATA). Contra (`contra/page.tsx:144`) and Fine JV (`fine-jv/page.tsx:212`) write `nextNo` into the box (`numberBox.write`); add/confirm a browser case for those two when Purchase is fixed. Other screens with a static `placeholder="00001"` Voucher No still to check against their desktop form: purchase-hm, hallmark-sale, consi-purchase, purchase-quotation, sales-quotation, item-lot, repair-*, StockInoutForm (not all are Lite menus).)* **Voucher No shows a fixed placeholder, not the next number.** Cash/Bank (`PaymentForm.tsx:281` `placeholder="00001"`) still shows 00001 after receipt 00001 is saved and after reload; Sales shows `auto` and `00001` in two boxes. Desktop shows the book's next number on load and after each save. Check every voucher form. *(WP-T3: Sales done: Voucher No shows the next number on open and right after a save, without New, TR_SALE.cs:14197-14208, :16263-16264.)* *(WP-T3F, Mac: Sales re-checked after #372. The number is now Voucher No's value, not only its grey placeholder, on open, right after a save and after New (tVchNo.Text, TR_SALE.cs:14197-14208); Enter or Load on that number is the new entry. Browser `sales-invoice.wp-t3.next-voucher-number`. Sales done; Contra / Fine Jv stay with U251.)* *(WP-S4B: Purchase Rtn, Sales Return, Wh Sales, Approval Isu / Rtn, Order Cancel, Sales Order and Tag Opening / Only Tag show the book's next number as Voucher No's value on open and (Wh Sales, Tag Opening: after New) after each save; Tag Cancel / Stock Adjust already did; browser `b38.next-voucher-number` cases. Open: Purchase (waits for PR #446), Contra and Fine Jv (U251).)* | business test 1 Dec Win(2) 2 Dec Lite re-check: Cash/Bank fixed (next number as a value after every save and edit); Contra and Fine Jv still show the grey placeholder 00001 (contra/page.tsx:294, fine-jv/page.tsx:314), also on Fine Jv before any save; see U251. *(Win(2) verify round 2, 20 Dec: on open the box holds DB max+1 on Purchase Rtn, Sales Return, Wh Sales, Approval Isu, Approval Rtn, Sales Order, Tag Opening and Order Cancel (and Contra, Fine JV, Receipt, Payment). After save the next number shows on Sales Order, Order Cancel, Purchase Rtn, Sales Return, Approval Isu and Tag Opening. Still open: Purchase opens with an empty box and a grey 00001 placeholder; Wh Sales keeps the saved number with the button reading Update and shows the next number only after Cancel (the desktop shows it right after save); Approval Isu New leaves Vch No empty. Detail WIN2-VERIFY-2 lanes V7 and V9 (V9-02, V9-03).)* *(Win(2) verify round 3, #470: Purchase PASS (00017 on open, 00018 after save); Wh Sales after save and Approval Isu Cancel still wrong, filed B244.)* | S | WP-V1 (Cash/Bank done), WP-T3 (Sales) |
|  [x] G60 | Cash Received / Payment (single-line) | No narration box in single-line mode (only multi-line rows have Remark). Desktop TR_CASH always carries the row description CASH_DATA.IT_DESC (kept even in DELETE_DATA, TR_CASH.cs:3217); receipts saved in single mode have none. | S | WP-V1 |
|  [x] B104 | **Cash Received multi-line: New keeps the loaded rows** (parties, amounts, kasar, remarks) and leaves Save enabled, so one click posts the old voucher again under a new number (`PaymentForm.tsx:90-132,519-540`). Desktop `CLEAR_DATA` clears every control and recreates a blank grid (TR_CASH.cs:2605-2673). **High.** | Mac QA 1 Dec | S | WP-V1 |
|  [x] B105 | Cash/Bank: line remarks are saved in CASH_DATA.IT_DESC but **no REMARK_DATA row** is written, so Ledger Detail shows a blank remark. Desktop calls `Ac_Tax.Vch_Remark(...,3)` after every Cash/Bank save (TR_CASH.cs:3071-3091; Ac_Tax.cs:686-694). | Mac QA 1 Dec | S | WP-V1 |
|  [x] B106 | **Bank Received / Bank Payment post to whatever bank the operator picks**, not the book's settlement account: the menus keep the generic RCT/PAY books (slot 1 = CASH) and the picked bank (100205) goes into CASH_DATA.REC_AC_CODE and every settlement leg (`cashBank.ts:394-398,460-488`). Desktop opens a configured BANK REC / BANK PAY book (MDI_FORM.cs:8052-8099) and Bank_Ledr always takes the settlement account from BOOK_DETL slot 1 (Ac_Ledr.cs:585-610); TR_CASH never writes REC_AC_CODE (TR_CASH.cs:3016-3062). **High.** | Mac QA 1 Dec | M | WP-V1 |
|  [x] B107 | Cash Received F1 collapses a multi-line voucher to one row with an understated total (₹1,000 for ₹1,500), and F1 is unavailable after a voucher is loaded in multi-line mode (`PaymentForm.tsx:573-584`). Desktop help lists every CASH_DATA line with party, address, description, user, amount, kasar (TR_CASH.cs:3406-3434). | Mac QA 1 Dec | S | WP-V1 |
|  [x] G101 | Cash/Bank, Fine Jv | Save does not start the print: desktop clears and calls BtnPrint_Click after every save (TR_CASH.cs:3098-3104; TR_CONTRA.cs:2897-2903), then applies print rights and print/preview settings. Contra already does. *(Cash/Bank done in WP-V1: the save shows the voucher print in the page; Fine Jv done in WP-S1: the save shows the saved voucher's FineJvBill in the page, a new voucher and an edit alike, and a user without the print right reads "You Have No Print Rights....." with the voucher saved; Contra and Fine Jv share `useVoucherPrint` (`components/VoucherPrintPanel.tsx`); browser cases `fine-jv.print.after-save` and `fine-jv.print.after-save-without-print-right`, `contra.print.after-save` still green.)* Win(2) 2 Dec Lite re-check: Fine Jv still shows no voucher print after a save (C3L-finejv-saved-web.png), Contra does; the Lite desktop opens the print box (C3L-finejv-saved-desk.png). | S | WP-V1, WP-V2 (follow-up) |
|  [x] G102 | Cash/Bank | CASH_DATA has no RE_TRFR column and the writer sets only DATA_TRFR (`cashBank.ts:468-496`); desktop writes RE_TRFR 'Y' when a transferred voucher is reopened and saved, else 'N' (TR_CASH.cs:3051-3058). (G23 covers Contra/Fine Jv.) | S | WP-V1 |
|  [x] U241 | **Bank Received / Payment: the Enter order and the Clearing Date default differ from the desktop bank grid.** Desktop: AcCode, It Desc (the box under the grid), Bank Name, Chq Ac Name, Chq No, Clearing Dt (shows the voucher date, selected), Amount, Charges, Kasar, next row; Ac Name is skipped and Employee is reached only with Esc (`TR_CASH.cs:3757-3781` `tItDesc_KeyDown`, `:3729-3750` `tbankName_KeyDown`, `:3699-3712` `tChqPrintName_KeyDown`, columns `:1754-1772`, Clearing Dt = `mVchDate` `:1866`); a Bank Payment fills Chq Ac Name with the party name on the pick (`:2297-2300`). Web (`PaymentForm.tsx`, box order in the JSX): Employee, Party, Party Name, Cheque No, Clearing Date (empty on open, `clrDate` starts `''` `:75`; the save still posts the voucher date), Amount, Charges, Narration, Chq Ac Name, Bank Name, PAN, Kasar; the grid takes Party, Name, Amount, Kasar, Remark. A trained operator types the bank and payee names into the wrong boxes, and the stored cheque details are the legal record. In BANK mode (single party and grid) make Enter go after the party to Narration, Bank Name, Chq Ac Name, Cheque No, Clearing Date, Amount, Charges, Kasar; show the voucher date in Clearing Date on open and follow a change of the voucher date until typed over; skip Employee (Esc reaches it) and the read-only Name; PAN is not a tab stop (the desktop only refuses over the cash limit). Same rule as U203. Verify: with the desktop keys `08122026`, party, remark, HDFC, payee, 123456, Enter (date shown 08/12/2026), 2000, 15, 5 the focus path is as listed and CASH_DATA has BANK_NAME HDFC, CHQ_PRINT_NAME, CHQ_NO 123456, BANK_CHARGES 15, KASAR_AMT 5. Evidence: [WIN2-BATCH-9 #c3](compare/findings/WIN2-BATCH-9.md#c3)-14 (`C3L-bankrec-s2-desk.png`, `C3L-bankrec-s5-desk.png`, `C3L-bankrec-esc-desk.png`, `C3L-bankrec-walk-web.png`, `C3L-bankpay-walk-web.png`) Done (WP-V2H: in BANK mode, single party and grid, Enter runs AcCode, Narration, Bank Name, Chq Ac Name, Cheque No, Clearing Dt, Amount, Charges, Kasar; Clearing Dt shows the voucher date, follows a change of it until typed over, and reappears after every clear (`followVoucherDate`, `blankLine`); PAN is not a tab stop; an untouched default date does not count as typed text for Esc; cases `win2.enter-order-bank-one-party`, `win2.enter-order-bank-grid`, `win2.bank-clearing-date-default-and-follow`, `win2.bank-grid-clearing-date-follows-the-voucher-date`). | Win(2) compare 2 Dec (C3-14) | S | WP-V1F |
|  [x] U262 | *(PR #503, 21 Dec: multi-line Cash/Bank grid shows the last-picked party's balance under the grid, e.g. '7785.00 : Cr Amt' (TR_CASH.cs:2275-2289, :2786-2804); cash-bank cases.)* **Cash/Bank multi-line grid never shows the picked party's balance** (final QA Q3-01, Cash Received, Cash Payment, Bank Received, Bank Payment): desktop label under the grid shows `7785.00 : Cr Amt` / `3610.00 : Dr Amt` / `: Amt` after each pick, as of the voucher date; the web grid shows nothing (the one-party form does show a balance banner, so the data exists). | [WIN2-QA-2 Q3-01](compare/findings/WIN2-QA-2.md), `Q-cashrec-8-desk.png`, `Q-cashrec-4-web.png` *(Win(2) round 5: PASS: grid balance label per picked party.)* | S | WP-V1 |
|  [ ] U297 | **Bank Payment / Receipt single line: on reopen the Clearing date shows blank although CLR_DATE is stored** (V16-05): desktop shows it (`TR_CASH.cs:2821`); a web resave keeps the stored date. | [WIN2-VERIFY-10 V16-05](compare/findings/WIN2-VERIFY-10.md) *(Win(2) round 11: PASS: single-line Bank Payment and Receipt reopen with the stored Clearing date.)* | S | WP-V1 |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55690'; $env:PARITY_API_PORT='55691'; $env:PARITY_WEB_PORT='55692'; $env:PARITY_TEST_PROJECT='wp-v1'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55691"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V1)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V1 of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V1.md (this brief) first.
Work only in this worktree on branch agent/wp-v1-cash-bank-vouchers; use port slot 9 (PARITY_TEST_PORT=55690, API 55691, web 55692).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
