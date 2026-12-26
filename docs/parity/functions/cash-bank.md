# Cash Bank

Desktop form `RP_CASH_BANK.cs` (`MDI_FORM.cs:8848`, key at `:14249`), menu Report; web screen `/reports/cash-book`, routes
`/reports/cash-book`. The ledger of one cash, bank, card or loan account for a period, with a running balance.

## Selection

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RCB-001 | From and To start on today | RP_CASH_BANK.cs:3101-3105 | `apps/api/src/modules/reports/cashBankReport.ts:336-354`; `apps/web/app/(app)/reports/cash-book/useCashBank.ts:110-115` | SAME | apps/web/test/features/modules/cashBankReport.mjs (entry.defaults, entry.start-state-inside-the-session-year) | - |
| RCB-002 | Account 00001 CASH ON HAND is read at once | RP_CASH_BANK.cs:3118-3120 | `apps/api/src/modules/reports/cashBankReport.ts:381-394` | SAME | apps/api/test/cashBankReport.db.test.ts (starts from the shop day and the CASH ON HAND account when the query names neither) | A company made on the web starts on its own cash account. |
| RCB-003 | Dates: Enter checks the date; Enter in To reads the report | RP_CASH_BANK.cs:4641-4671 | `apps/web/app/(app)/reports/cash-book/page.tsx:103-130` | SAME | apps/web/test/features/modules/cashBankReport.mjs (keyboard.enter-flow-and-mnemonics, refuse.invalid-date) | - |
| RCB-004 | From after To, or outside the year | RP_CASH_BANK.cs:3160-3162 | `apps/api/src/modules/reports/cashBankReport.ts:336-354` | DIFFERENT | - | Desktop shows an empty list for such dates (`RP_CASH_BANK.cs:3160-3162`). Web refuses with a message. ([audit](../web-change-audit.md), class D.) Recorded until then as: desktop-adaptations.md "Period": refused with a message; the desktop shows an empty list. |
| RCB-005 | Party Code: Enter reads the account; an unknown code opens the help of cash, bank, card and loan accounts | RP_CASH_BANK.cs:3613-3694 | `apps/web/app/(app)/reports/cash-book/page.tsx:131-160`; `apps/api/src/modules/reports/cashBankReport.ts:694-743` | SAME | apps/web/test/features/modules/cashBankReport.mjs (lookup.party-code-help, lookup.party-code-enter-reads-leave-does-not) | - |
| RCB-006 | Any other account code is accepted when typed | RP_CASH_BANK.cs:3655-3657 | `apps/api/src/modules/reports/cashBankReport.ts:359-379` | SAME | apps/api/test/cashBankReport.db.test.ts (answers the Party Code help with cash, bank and loan accounts, any exact code, and the low numbers) | - |
| RCB-007 | Book: narrows opening and lines; an unknown book opens the help | RP_CASH_BANK.cs:4685-4734 | `apps/web/app/(app)/reports/cash-book/page.tsx:161-192`; `apps/api/src/modules/reports/cashBankReport.ts:396-408` | SAME | apps/web/test/features/modules/cashBankReport.mjs (lookup.book-help); apps/api/test/cashBankReport.db.test.ts (narrows to one book, opening included) | Money. |
| RCB-008 | The report is read again when the form is shown again | RP_CASH_BANK.cs:3125-3132 | `apps/web/app/(app)/reports/cash-book/useCashBank.ts:80-115` | WEB-CHANGE | - | desktop-adaptations.md "Refill": the web has no window to return from. |
| RCB-009 | Cancel puts the start state back | RP_CASH_BANK.cs:3080-3123; RP_CASH_BANK.cs:3592-3595 | `apps/web/app/(app)/reports/cash-book/useCashBank.ts:115`; `apps/web/app/(app)/reports/cash-book/page.tsx:248-255` | SAME | apps/web/test/features/modules/cashBankReport.mjs (keyboard.enter-flow-and-mnemonics) | - |
| RCB-010 | Esc and Exit close the form | RP_CASH_BANK.cs:3395-3412; RP_CASH_BANK.cs:3438-3459 | `apps/web/app/(app)/reports/cash-book/page.tsx:35-60`; `apps/web/app/(app)/reports/cash-book/page.tsx:256-265` | SAME | apps/web/test/features/modules/cashBankReport.mjs (keyboard.enter-flow-and-mnemonics) | - |
| RCB-011 | View right | MDI_FORM.cs:8848 | `apps/api/src/routes/cashBankReport.ts:131-143` | SAME | apps/api/test/cashBankReport.routes.db.test.ts (refuses a user without the View right on every route) | - |

## Grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RCB-012 | Op Balance: credit less debit before From, only when not zero | RP_CASH_BANK.cs:3160; RP_CASH_BANK.cs:3219-3245 | `apps/api/src/modules/reports/cashBankReport.ts:457-473`; `apps/api/src/modules/reports/cashBankReport.ts:165-184` | SAME | apps/api/test/cashBankReport.db.test.ts (opens at the Op Balance of the entries before From and carries the running balance) | Money. |
| RCB-013 | Lines: one for each voucher and counter account of the period, both days included, by date and book | RP_CASH_BANK.cs:3162; RP_CASH_BANK.cs:3248-3313 | `apps/api/src/modules/reports/cashBankReport.ts:476-515`; `apps/api/src/modules/reports/cashBankReport.ts:185-188` | SAME | apps/api/test/cashBankReport.db.test.ts (lists the session year's movements only, and reads the opening across years); apps/web/test/features/modules/cashBankReport.mjs (grid.running-balance) | Money. |
| RCB-014 | Dr Amt and Cr Amt: the net of the line on its side | RP_CASH_BANK.cs:3162; RP_CASH_BANK.cs:3292-3293 | `apps/api/src/modules/reports/cashBankReport.ts:185-188` | SAME | apps/api/test/cashBankReport.test.ts (shows the Dr side once payments pass the receipts, adds paise exactly) | Money. |
| RCB-015 | Bal Amt without sign, with Cr or Dr | RP_CASH_BANK.cs:3296-3308 | `apps/api/src/modules/reports/cashBankReport.ts:146-164` | SAME | apps/api/test/cashBankReport.test.ts (starts with an Op Balance row and carries the running balance (Dr opening)) | Money. |
| RCB-016 | Party Name: the name on the bill for sales and purchases, else the counter account | RP_CASH_BANK.cs:3154-3159; RP_CASH_BANK.cs:3261-3290 | `apps/api/src/modules/reports/cashBankReport.ts:517-595` | SAME | apps/web/test/features/modules/cashBankReport.mjs (journey.receipt-appears-in-cash-bank); WIN2-BATCH-5.md:178-190 | - |
| RCB-017 | Columns Sr, Book, VchNo, Date, Party Name, Area, Dr Amt, Cr Amt, Bal Amt, CrDr | RP_CASH_BANK.cs:3179-3213 | `apps/web/app/(app)/reports/cash-book/CashBankGrid.tsx:22-93` | SAME | WIN2-BATCH-5.md:178-190; apps/web/test/features/modules/cashBankReport.mjs (grid.running-balance) | - |
| RCB-018 | Zero amounts are blank | RP_CASH_BANK.cs:3343-3394 | `apps/web/app/(app)/reports/cash-book/CashBankGrid.tsx:8-20` | SAME | apps/web/test/features/modules/cashBankReport.mjs (grid.running-balance) | - |
| RCB-019 | Total : of Dr, Cr and the balance; only with a line in the period | RP_CASH_BANK.cs:3315-3337 | `apps/api/src/modules/reports/cashBankReport.ts:189-194`; `apps/web/app/(app)/reports/cash-book/CashBankGrid.tsx:70-93` | SAME | apps/web/test/features/modules/cashBankReport.mjs (grid.opening-only-has-no-total); apps/api/test/cashBankReport.test.ts (adds no Total : row when the period has only an opening) | Money. When the last line has no party name the desktop writes the total over it (desktop-adaptations.md "Total row"). |
| RCB-020 | Double click opens the voucher; "You Have No Rights..." | RP_CASH_BANK.cs:3697-4132 | `apps/web/app/(app)/reports/cash-book/useCashBank.ts:140-154`; `apps/api/src/modules/reports/ledgerZoom.ts:20-110`; `apps/web/app/(app)/reports/cash-book/CashBankGrid.tsx:52-62` | SAME | apps/web/test/features/modules/cashBankReport.mjs (journey.receipt-appears-in-cash-bank) | The test opens a receipt; the other books use the table proven for the Ledger Report. |

## Print and Excel

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| RCB-021 | Print: "Cash and Bank Report From .. To", the lines of the ledger one by one with their text | RP_CASH_BANK.cs:3547-3586 | `apps/api/src/modules/reports/cashBankPrintData.ts:60-128`; `apps/api/src/modules/reports/cashBankOutput.ts:232-267`; `apps/web/app/(app)/reports/cash-book/useCashBank.ts:117-119` | SAME | apps/api/test/cashBankReport.db.test.ts (lists the session year's records one by one, by date and number, with the counter account's name); apps/web/test/features/modules/cashBankReport.mjs (output.print) | Money. |
| RCB-022 | Opening of the print: without the Book | RP_CASH_BANK.cs:3541-3544 | `apps/api/src/modules/reports/cashBankPrintData.ts:129-163` | SAME | apps/api/test/cashBankReport.db.test.ts (reads its opening without the Book box, which only narrows the records) | Money. With a book the print's opening differs from the grid's, on both sides. |
| RCB-023 | Opening Balance, Transaction Total, Closing Balance | RP_CASH_BANK.cs:3568-3583 | `apps/api/src/modules/reports/cashBankOutput.ts:156-230` | SAME | apps/api/test/cashBankReport.test.ts (stands a Cr closing balance in the Debit column) | Money. |
| RCB-024 | Amounts of the print with a letter Cr or Dr instead of a sign | RP_CASH_BANK.cs:3568-3583 | `apps/api/src/modules/reports/cashBankOutput.ts:232-267` | WEB-CHANGE | - | desktop-adaptations.md "Print" of Cash Bank. |
| RCB-025 | Print after a date was typed without Enter | RP_CASH_BANK.cs:3541-3564 | `apps/web/app/(app)/reports/cash-book/page.tsx:100` | SAME | apps/web/test/features/modules/cashBankReport.mjs (output.print-uses-the-date-boxes) | Money. |
| RCB-026 | Print asks no right | RP_CASH_BANK.cs:3461-3463 | `apps/api/src/routes/cashBankReport.ts:154-167` | SAME | apps/api/test/cashBankReport.routes.db.test.ts (prints the AcLedger document on the View right alone, as HTML or as a PDF) | - |
| RCB-027 | Excel: "You Have No Print Rights....." without the right | RP_CASH_BANK.cs:2389; RP_CASH_BANK.cs:2538-2542 | `apps/api/src/routes/cashBankReport.ts:173-186`; `apps/web/app/(app)/reports/cash-book/useCashBank.ts:122-133` | SAME | apps/web/test/features/modules/cashBankReport.mjs (rights.excel-needs-print-right) | - |
| RCB-028 | Excel: all columns with the hidden ones, date as MM/dd/yyyy | RP_CASH_BANK.cs:2505-2535 | `apps/api/src/modules/reports/cashBankOutput.ts:69-113` | SAME | apps/web/test/features/modules/cashBankReport.mjs (output.excel) | - |

Not reachable in Lite: 3 groups: the Scheme Ledger mode with its boxes, grids and pass book print, the button JmUdr (never shown), and the
data type conditions.
