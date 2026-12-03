# WP-V1F — **(Mac)** Follow-up of merged WP-V1: bank charges slot, cheque payee cleared, focus after save, bank-mode cheque fields

Wave 1 — screens and writers (8–10 sessions in parallel). Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `agent/wp-v1f-mac-follow-up-of-merged-wp-v1-bank-charg` (own worktree, from `origin/main`) |
| Port slot | 30 — `PARITY_TEST_PORT=55900`, `PARITY_API_PORT=55901`, `PARITY_WEB_PORT=55902`, `PARITY_TEST_PROJECT=wp-v1f` |
| Depends on | WP-A2 and WP-X1 merged (adopt the shared shell and save guards) ([`ORDER.md`](ORDER.md)) |
| Files you own | `modules/finance/cashBank*`, `PaymentForm.tsx`, bank book seed |
| Closes | B117, B118, U116, U117, U122, B204, U202, U203, U204, U211, U213, U215, U218 |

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
|  [x] B117 | Bank Received with Charges is refused "bank-charges account is not configured: book BKR slot 3 is missing": the BKR/BKP books WP-V1 seeds have slots 1-2 only; desktop Bank_Ledr posts charges to slot 3 (Ac_Ledr.cs:585-610, the `C.SR_NO = 3` leg). Seed slot 3 (verify the desktop template's charges account). Done (WP-V1F): the provisioned BKR / BKP books carry slot 3 = BANKCHRG, "BANK CHARGES A/C" (the installer's 00048, BOOK_IDTL SR_NO 3), so a Charges cell posts legs 05/06 and 11/12; a company provisioned before gets the account and the slot from the migration `20261202090000_bank_charges_slot` at deployment (and from Provision Company, for a company restored from an older backup). | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [x] B118 | Bank Payment single-line: after a cheque save, Chq Ac Name, Bank Name and PAN stay filled and the next party pick fills the payee only when empty, so the next cheque carries the old payee. Desktop clears every box after save (TR_CASH.cs:2609-2619) and always sets the payee on a BANK PAY party pick (:2297-2300). Done (WP-V1F): a BANK PAY pick of the last row always sets Chq Ac Name (`payeeAfterPick`), a voucher read back included, and every save, an edit included, clears the screen as CLEAR_DATA does (every box of the one-party entry, the date back to today, Employee blank). The multi-line grid's payee rule is not changed. | Mac QA 1 Dec Win(2) 2 Dec Lite re-check: fixed on 1b7f9b08; picking 100202 gives Chq Ac Name C3 SURESH and picking 100201 afterwards changes it to C3 RAMESH, and the screen clears after a save, as the Lite desktop does (C3F-bankpay-pick1-web.png, C3F-bankpay-pick2-web.png, C3F-bankpay-pick2-desk.png, C3L-bankpay-saved-web.png, C3L-bankpay-saved-desk.png); the desktop step "next cheque after a save" rests on the earlier screens. | S | WP-V1 (follow-up) |
|  [x] U116 | Cash/Bank: focus is lost after Save; desktop writes the next number into Voucher No and focuses it (TR_CASH.cs:2674-2683, :2738). Done (WP-V1F): the next number is Voucher No's value (not a placeholder) after every save (an edit included), Delete and New, the cursor goes back to it with the number selected, and Enter on the next number moves on to the date. | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [x] U117 | Single-line Bank Received/Payment in BANK mode has no Chq No, Clearing Date or Charges, and a BANK-mode voucher reopens as CHEQUE; the desktop bank layout always has these columns (TR_CASH.cs:1754-1772). Done (WP-V1F): one party in BANK mode has Cheque No, Clearing Date, Charges, Chq Ac Name and Bank Name (CHEQUE keeps its three boxes; card and UPI keep their own); a BANK REC / BANK PAY voucher reopens as BANK, not CHEQUE. | Mac QA 1 Dec | S | WP-V1 (follow-up) |
|  [x] U122 | Cash/Bank delete refused by the lock date shows "PeriodLockValidationError" instead of the desktop text (`PaymentForm.tsx:238`; TR_CASH.cs:3207-3209), and delete asks for confirmation before the lock check (desktop checks the lock first, TR_SALE.cs:16306-16316, TR_CASH.cs:3207-3216). Done (WP-V1F): Delete, from the form and from the Recent vouchers, checks the Lock Date, then the delete right (the voucher read carries the lock, also for a legacy PAY_DATA payment, and the voucher's own USER_DELETE), and shows the desktop text before it asks; a refusal the server gives later shows `message`, not the error class; the question is the desktop's "Are You Sure To Delete This Voucher now?". | Mac QA 1 Dec | S | WP-V1F |
|  [x] B204 | **Bank Received/Payment: Bank Name and Chq Ac Name are not saved in BANK mode.** The desktop always shows both boxes on BANK REC/PAY books, fills the payee when a party is picked on BANK PAY, and saves them (`TR_CASH.cs:2629-2642, :2297-2300, :3046-3047, :3699-3750`); the web shows and sends them only in CHEQUE mode (`PaymentForm.tsx:319-323, :451`). DB: web BKR/BKP CHQ_PRINT_NAME = '' and BANK_NAME = ''; desktop 005 `C3 RAMESH`/`HDFC`, 010 `C3 SURESH`. New aspect of U117. Verify: Bank Payment to C3 SURESH in BANK mode saves CHQ_PRINT_NAME = `C3 SURESH` and the typed bank name. Medium (cheque/bank register data lost). Done (WP-V1F #377 and round 2): the bank layout of one party and of the grid has the Bank Name and Chq Ac Name boxes in BANK mode, a BANK PAY pick names the payee, and both are saved (CHQ_PRINT_NAME, BANK_NAME), held in capitals without apostrophes (U211). Cases `entry.bank-single-line-cells`, `win2.typed-text-and-bank-names`; `cashBankTypedText.routes.db.test.ts`. | Win(2) compare 1 Dec (C3-07): SQL both sides | S | WP-V1F |
|  [x] U202 | **Cash/Bank: the book balance label is missing.** Desktop shows the closing balance of the book's slot-1 account top right as `1000.00 : Dr Balance` / `: Cr Balance`, `: Balance` when zero, refreshed on open and after each save (`TR_CASH.cs` CLEAR_DATA, :2717-2722). `PaymentForm.tsx` shows only the party balance. All four Cash/Bank menus. Verify: empty cash book, Cash Received 1,000.00 gives `1,000.00 : Dr Balance`; then Cash Payment 400.00 gives `600.00 : Dr Balance`. Low–medium. Done (WP-V1F round 2): `GET /receipts|payments/entry-state` reads the book's slot 1 account and sums its AC_DATA before now (Cr positive, data type of the session); the label top right reads `1000.00 : Dr Balance` as the desktop writes it (`0.00`, no thousands separator: the row's `1,000.00` is the amount typed), refreshed on open, on a book change and after every save, update and delete. Case `win2.book-balance-label`; `cashBankEntryState.routes.db.test.ts`. | Win(2) compare 1 Dec (C3-01) | S | WP-V1 (follow-up) |
|  [x] U203 | **Cash Received: Enter order differs from the desktop.** Desktop grid: AcCode, It Desc (remark under the grid), Amount, Kasar, next row; Ac Name is never a stop; Employee only after Esc (`TR_CASH.cs:2073-2340, :3229-3248, :3757-3797`). Web single-line: Voucher No, Date, **Employee**, Party, **Party Name**, Amount, Narration, **PAN**, Kasar; multi-line: Party, Name, Amount, Kasar, Remark. A trained operator types the amount into the remark. Verify: the desktop key sequence gives the same focus path on the web. Medium. (U108 is the same rule for Fine Jv.) Done (WP-V1F round 2): one party walks Party, Remark, [Bank Name, Chq Ac Name, Cheque No, Clearing Date,] Amount, [Charges,] Kasar and then Save; the grid walks Party, Remark, [the Bank Name and Chq Ac Name boxes, Chq No, Clearing Dt,] Amount, [Charges,] Kasar and the next row. Name is read-only and out of the walk; Employee (under the entry) and PAN are reached by mouse, Tab or Esc; Esc goes to Employee once something is entered and closes a screen with nothing entered. Cases `win2.enter-order-cash-one-party`, `win2.enter-order-bank-one-party`, `win2.enter-order-cash-grid`, `win2.enter-order-bank-grid`, `win2.escape-closes-an-empty-form`. | Win(2) compare 1 Dec (C3-03): focus logs | S–M | WP-V1 (follow-up) |
|  [x] U204 | **Cash/Bank header has no Time and Day boxes.** Desktop `mTime` (saved into VCH_TIME) and `mDay` (weekday of the voucher date) sit beside Vch Date (`TR_CASH.cs:1282-1283, :1365-1374`). Still reproduces B38 (next number only a placeholder) and U116 (focus after save). Verify: the header shows time and weekday; changing the date changes the day. Low. Done (WP-V1F round 2): read-only Time and Day boxes sit beside the date and take no cursor; Time is the server's clock, issued with the entry state, and a create stores it as VCH_TIME (`vchTime`), so the voucher holds the clock the header showed; a reopened voucher shows its saved clock; Day follows the date box. Case `win2.header-time-and-day`; `cashBankEntryState.routes.db.test.ts`. | Win(2) compare 1 Dec (C3-04) | S | WP-V1 (follow-up) |
|  [x] U211 | **Cash/Bank: remark text is not upper-cased and the apostrophe is kept.** The desktop form (KeyPreview) upper-cases every key and drops `'` (`TR_CASH.cs:1095, :1719, :2862-2875`), so CASH_DATA / AC_DATA / ROJ_MEL_DATA.IT_DESC read `C3 RAMESHS RCT TWO A`; the web stores `c3 ramesh's rct two a` (`PaymentForm.tsx:312`), also on BKR/BKP. Also the Chq Ac Name and Bank Name boxes. Cash/Bank twin of U107. Verify: type `c3 ramesh's rct`; box and saved IT_DESC read `C3 RAMESHS RCT`. Low. Done (WP-V1F round 2): Narration, the grid Remark, Chq Ac Name and Bank Name hold capitals without apostrophes as they are typed, and the writer applies the same rule to IT_DESC (CASH_DATA, AC_DATA, ROJ_MEL_DATA, REMARK_DATA), CHQ_PRINT_NAME and BANK_NAME. Cases `win2.typed-text-and-bank-names`; `cashBankTypedText.routes.db.test.ts`. | Win(2) compare 1 Dec (C3-02): SQL both sides | S | WP-V1F |
|  [x] U213 | **Cash/Bank delete: desktop texts missing.** Desktop: lock date, rights, then `Are You Sure To Delete This Voucher now?` and `Delete Success.` (`TR_CASH.cs:3207-3225`); web asks `Delete Receipt/Payment #00001?` and shows nothing after (`PaymentForm.tsx:230-236`). Contra already uses the desktop texts. Fix with U122's ordering. Verify: deleting a Cash Payment shows both desktop texts. Low. Done (WP-V1F round 2): after the lock date and right checks (U122) and the question `Are You Sure To Delete This Voucher now?`, a delete that went through says `Delete Success.` before the form clears (the Recent vouchers' own Delete keeps its inline `Deleted #n`). Case `win2.delete-success-text`. | Win(2) compare 1 Dec (C3-06) | S | WP-V1F |
|  [x] U215 | **Cash/Bank: Enter on a zero Amount moves on.** Desktop keeps the focus in a 0 Amount cell (`TR_CASH.cs:2305-2310`); web moves on and Save then fails with 400 `amount must be positive` (`cashBank.ts:549`). Contra's `amountKey` already copies the desktop. Verify: Amount 0, Enter: the focus stays. Low. Done (WP-V1F round 2): Enter on an Amount of 0, blank or text that reads 0 keeps the cursor in the cell, in one party and in the grid. Case `win2.zero-amount-enter-stays`; `cashBankWin2.test.ts`. | Win(2) compare 1 Dec (C3-10) | S | WP-V1F |
|  [x] U218 | **Cash/Bank: after an update the voucher stays loaded.** Desktop clears to the next number after an update as after a new save (`TR_CASH.cs:3092-3103`); web keeps `Update #00001` loaded (`PaymentForm.tsx:301, :353`). New aspect of U116 (the in-page print is the recorded G101 adaptation). Verify: after updating a Cash Payment the form is blank with the next number in Voucher No, focused. Low. Done (WP-V1F #377: every save, an update included, runs the clear and writes the next number into Voucher No); round 2 pins the Win(2) scenario, a Cash Payment 400 updated to 450 (case `win2.update-clears-cash-payment`). | Win(2) compare 1 Dec (C3-13) | S | WP-V1F |

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='55900'; $env:PARITY_API_PORT='55901'; $env:PARITY_WEB_PORT='55902'; $env:PARITY_TEST_PROJECT='wp-v1f'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:55901"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> (WP-V1F)` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing WP-V1F of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/WP-V1F.md (this brief) first.
Work only in this worktree on branch agent/wp-v1f-mac-follow-up-of-merged-wp-v1-bank-charg; use port slot 30 (PARITY_TEST_PORT=55900, API 55901, web 55902).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
