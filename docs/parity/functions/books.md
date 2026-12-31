# Books

Desktop form `MS_BOOK.cs` (`MDI_FORM.cs:7358-7365`), menu Company; web screen `/masters/books`, routes `/masters/books-master`.
A book's slots name the accounts its vouchers post to, so a wrong slot here changes every later ledger.

## Open and list

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BKS-001 | Opens empty in add mode: Yes, All, Inword, Free, cursor in Book Code | MS_BOOK.cs:2099-2137; MS_BOOK.cs:2434-2466 | `apps/web/app/(app)/masters/books/page.tsx:109-139` | SAME | apps/web/test/features/modules/books.mjs (entry.menu-opens, entry.defaults, entry.combo-options) | - |
| BKS-002 | Transaction Name list: the families the location has | MS_BOOK.cs:2119-2135 | `apps/web/app/(app)/masters/books/page.tsx:474-491` | SAME | apps/web/test/features/modules/books.mjs (entry.family-list-from-headers) | - |
| BKS-003 | List Code, Name, Trfr | MS_BOOK.cs:2383-2431 | `apps/web/app/(app)/masters/books/page.tsx:580-608` | SAME | apps/web/test/features/modules/books.mjs (entry.list-columns) | - |
| BKS-004 | Search by the start of name or code; Backspace in the list | MS_BOOK.cs:2855-2909; MS_BOOK.cs:2948-2951 | `apps/web/app/(app)/masters/books/page.tsx:141-149`; `apps/web/app/(app)/masters/books/page.tsx:359-362` | SAME | apps/web/test/features/modules/books.mjs (lookup.book-search) | - |
| BKS-005 | Enter or double-click on the list opens the book, cursor in Book Name | MS_BOOK.cs:2942-2947; MS_BOOK.cs:3055-3060 | `apps/web/app/(app)/masters/books/page.tsx:351-373`; `apps/web/app/(app)/masters/books/page.tsx:598` | SAME | apps/web/test/features/modules/books.mjs (lookup.dgv-reopen) | - |
| BKS-006 | Enter on a code a book has opens it | MS_BOOK.cs:3029-3053 | `apps/web/app/(app)/masters/books/page.tsx:460-466` | SAME | apps/web/test/features/modules/books.mjs (lookup.dgv-reopen) | - |
| BKS-007 | F1 goes to the search box, Esc closes | MS_BOOK.cs:3035-3038; MS_BOOK.cs:2938-2941; MS_BOOK.cs:2892-2895 | `apps/web/app/(app)/masters/books/page.tsx:316-333`; `apps/web/app/(app)/masters/books/page.tsx:352-355` | SAME | apps/web/test/features/modules/books.mjs (keys.f1-esc-ctrl-o) | - |
| BKS-008 | After opening: code and mobile entry read-only, Tran In / Out and Invoice Type closed | MS_BOOK.cs:2526; MS_BOOK.cs:2563-2566 | `apps/web/app/(app)/masters/books/page.tsx:385`; `apps/web/app/(app)/masters/books/page.tsx:494-501`; `apps/web/app/(app)/masters/books/page.tsx:522-525` | SAME | apps/web/test/features/modules/books.mjs (reopen.locks, edit.direction-locked) | - |
| BKS-009 | Ctrl+O opens Tran In / Out and Invoice Type of a saved book | MS_BOOK.cs:2896-2901 | `apps/api/src/modules/masters/booksMaster.ts:597-600`; `apps/web/app/(app)/masters/books/page.tsx:435` | SAME | apps/api/test/booksMaster.db.test.ts (BKS-009); apps/web/test/features/modules/books.mjs (edit.ctrl-o-opens-the-types) | Ctrl+O opens the two boxes of a saved book, and the save keeps what they hold. |

## Boxes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BKS-010 | Book Code 3, Book Name 50, Book Short 5, ReSet Book 5, Trfr Book 5, Mobile Entry 1 | MS_BOOK.cs:1519-1582; MS_BOOK.cs:1740-1770; MS_BOOK.cs:1840-1845; MS_BOOK.cs:2459 | `apps/web/app/(app)/masters/books/page.tsx:452-525` | SAME | apps/web/test/features/modules/books.mjs (invalid.field-limits, invalid.code-max-3) | - |
| BKS-011 | Vch Serice length | MS_BOOK.cs:1511 | `apps/web/app/(app)/masters/books/page.tsx:505`; `apps/api/src/modules/masters/booksMaster.ts:90` | SAME | apps/api/test/booksMaster.db.test.ts; apps/web/test/features/modules/books.mjs (invalid.field-limits) | Two letters. A longer series already saved stays until it is changed. |
| BKS-012 | Capitals in all boxes except Book Name; no apostrophe | MS_BOOK.cs:2793-2809 | `apps/web/app/(app)/masters/books/page.tsx:404`; `apps/web/app/(app)/masters/books/page.tsx:36` | SAME | apps/web/test/features/modules/books.mjs (invalid.keypress-filter) | - |
| BKS-013 | Enter goes from box to box; ReSet Book and Trfr Book go to Vch Serice | MS_BOOK.cs:2954-2962; MS_BOOK.cs:3017-3027; MS_BOOK.cs:3074-3103 | `apps/web/app/(app)/masters/books/page.tsx:375-384`; `apps/web/app/(app)/masters/books/page.tsx:435-436`; `apps/web/app/(app)/masters/books/page.tsx:502-525` | SAME | apps/web/test/features/modules/books.mjs (keys.form-flow, keys.vch-serice-empty-grid-stays) | - |
| BKS-014 | "Error Found : Please Enter Book Name First..." | MS_BOOK.cs:2911-2928 | `apps/web/app/(app)/masters/books/page.tsx:381-384` | SAME | apps/web/test/features/modules/books.mjs (invalid.name-enter-blank) | - |
| BKS-015 | "This Book Code already Exist in ..." | MS_BOOK.cs:2811-2831 | `apps/web/app/(app)/masters/books/page.tsx:217-224` | SAME | apps/web/test/features/modules/books.mjs (invalid.duplicate-code) | - |
| BKS-016 | "This Book Name already Exist in ..." | MS_BOOK.cs:2833-2853 | `apps/web/app/(app)/masters/books/page.tsx:225-233` | SAME | apps/web/test/features/modules/books.mjs (invalid.duplicate-name) | - |
| BKS-017 | Data Type box | MS_BOOK.cs:1757; MS_BOOK.cs:3105-3112 | `apps/web/app/(app)/masters/books/page.tsx:515-521` | WEB-CHANGE | - | Hidden in Lite on the desktop; shown on the web where the data types plan is on. Owner decision 2026-11-25, recorded in web/apps/web/test/features/modules/books.mjs, entry.lite-hidden-controls. |
| BKS-018 | Employee boxes | MS_BOOK.cs:1813-1832; MS_BOOK.cs:2113-2118 | `apps/web/app/(app)/masters/books/page.tsx:46-53` | SAME | apps/web/test/features/modules/books.mjs (entry.lite-hidden-controls) | Hidden in Lite on both. |

## Accounts grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BKS-019 | Transaction Name loads the family's lines; a new book takes In or Out from the first | MS_BOOK.cs:2964-3015 | `apps/web/app/(app)/masters/books/page.tsx:189-204` | SAME | apps/web/test/features/modules/books.mjs (lookup.family-rebuilds-slots); apps/api/test/booksMaster.db.test.ts (T04) | Money. |
| BKS-020 | The grid is loaded on Enter in Transaction Name | MS_BOOK.cs:2968 | `apps/web/app/(app)/masters/books/page.tsx:479-482` | WEB-CHANGE | - | The web loads the grid as soon as another transaction is chosen, so the rows on the screen always belong to it (desktop-adaptations.md, WP-FX11). |
| BKS-021 | Enter in Transaction Name on a saved book puts the family's account back on the last line | MS_BOOK.cs:3001-3005 | `apps/api/src/modules/masters/booksMaster.ts:382-472` | WEB-CHANGE | - | orchestration/work/WP-21/cases.md, children.family-enter-last-slot: the web keeps the saved account. Money: on the desktop a save then posts that line to another account. |
| BKS-022 | Saved accounts shown over the family's lines | MS_BOOK.cs:2539-2561 | `apps/api/src/modules/masters/booksMaster.ts:382-472` | SAME | apps/api/test/booksMaster.db.test.ts (T05/T08 reopen shows the template by slot identity) | The web goes by line number, the desktop by order. |
| BKS-023 | AcCode Enter: finds the account and its name | MS_BOOK.cs:2310-2340 | `apps/web/components/BookSlotGrid.tsx:1-120` | SAME | apps/web/test/features/modules/books.mjs (lookup.slot-account-exact, lookup.slot-account-any-class) | - |
| BKS-024 | Unknown code opens the account list (name, code, group, group name) | MS_BOOK.cs:2316-2338 | `apps/web/components/BookSlotGrid.tsx:1-120` | SAME | apps/web/test/features/modules/books.mjs (lookup.slot-account-help, keys.account-enter-unknown) | - |
| BKS-025 | Arrow keys, Enter from line to line, Save after the last | MS_BOOK.cs:2264-2371 | `apps/web/components/BookSlotGrid.tsx:1-120` | SAME | apps/web/test/features/modules/books.mjs (keys.grid-navigation) | - |
| BKS-026 | Account Desc can be typed and is not saved | MS_BOOK.cs:2216-2235; MS_BOOK.cs:2668-2690 | `apps/web/components/BookSlotGrid.tsx:1-120` | SAME | apps/web/test/features/modules/books.mjs (field.slot-description-editable) | - |
| BKS-027 | A line without an account may be saved | MS_BOOK.cs:2668-2692 | `apps/api/src/modules/masters/booksMaster.ts:566-688` | SAME | apps/web/test/features/modules/books.mjs (invalid.blank-slot-account-allowed, journey.blank-slot-voucher-refused) | Money: the voucher then refuses on the web. |
| BKS-028 | An account code the company does not have | MS_BOOK.cs:2316-2340; MS_BOOK.cs:2677 | `apps/api/src/modules/masters/booksMaster.ts:562-684` | WEB-CHANGE | - | The desktop saves an unknown code when the cell is left with an arrow key, and later vouchers post to no account; the web refuses the save (desktop-adaptations.md, WP-FX11). |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BKS-029 | "You Have No Rights....." without the Edit right on a saved book | MS_BOOK.cs:2601-2605 | `apps/web/app/(app)/masters/books/page.tsx:241` | SAME | apps/web/test/features/modules/books.mjs (invalid.no-edit-right, edit.edit-right-only-in-edit-mode) | - |
| BKS-030 | A new book without the Add right | MS_BOOK.cs:2601 | `apps/api/src/modules/masters/booksMaster.ts:182-302` | SAME | apps/api/test/booksMaster.db.test.ts:1127; apps/web/test/features/modules/books.mjs (edit.edit-right-only-in-edit-mode) | The row was wrong: the web has no Add right; a user who may open Books saves a new one. |
| BKS-031 | Codes 218, 888, 999 are reserved | MS_BOOK.cs:2606-2611 | `apps/web/app/(app)/masters/books/page.tsx:243` | SAME | apps/api/test/booksMaster.db.test.ts (T06 refuses the reserved codes); apps/web/test/features/modules/books.mjs (invalid.reserved-code-api) | - |
| BKS-032 | "Please Insert Book Short Name" | MS_BOOK.cs:2612-2618 | `apps/web/app/(app)/masters/books/page.tsx:244` | SAME | apps/web/test/features/modules/books.mjs (invalid.blank-short) | - |
| BKS-033 | "Error Found : Please Enter Book Detail First..." | MS_BOOK.cs:2620-2624 | `apps/web/app/(app)/masters/books/page.tsx:245` | SAME | apps/web/test/features/modules/books.mjs (invalid.blank-code-or-name) | - |
| BKS-034 | Book row and one row per line, first letter of each list, data type A when empty | MS_BOOK.cs:2625-2692 | `apps/api/src/modules/masters/booksMaster.ts:598-698` | SAME | apps/api/test/booksMaster.db.test.ts (T07 the ITEM SALES footprint; T02 stores the first letter) | Money. |
| BKS-035 | A saved book keeps its user | MS_BOOK.cs:2527; MS_BOOK.cs:2656 | `apps/api/src/modules/masters/booksMaster.ts:598-698` | SAME | apps/api/test/booksMaster.db.test.ts (T08/T09 an unchanged save keeps every column) | - |
| BKS-036 | Another Transaction Name on a book that has vouchers | MS_BOOK.cs:2639 | `apps/api/src/modules/masters/booksMaster.ts:566-608` | WEB-CHANGE | - | orchestration/work/WP-21/cases.md D4: the web refuses. Money. |
| BKS-037 | "Data Are Saved." and an empty form | MS_BOOK.cs:2694-2699 | `apps/web/app/(app)/masters/books/page.tsx:262-263` | SAME | apps/web/test/features/modules/books.mjs (create.new-code-enter, reopen.mode-after-save) | - |
| BKS-038 | Another user changed the book in between | MS_BOOK.cs:2625-2628 | `apps/api/src/modules/masters/booksMaster.ts:551-553` | WEB-CHANGE | - | The desktop overwrites, the web refuses the second save (desktop-adaptations.md, WP-FX11). |
| BKS-039 | Later vouchers post to the accounts of the lines | MS_BOOK.cs:2668-2690 | `apps/api/src/modules/masters/booksMaster.ts:667-698` | SAME | apps/web/test/features/modules/books.mjs (journey.sales-slots, journey.purchase-slots, journey.cashbank-slots, journey.contra-slots, journey.sales-edit-slot-then-repost) | Money. |
| BKS-040 | A book with Cur In Use No is not offered in vouchers | MS_BOOK.cs:2638 | `apps/api/src/modules/masters/booksMaster.ts:598-658` | SAME | apps/web/test/features/modules/books.mjs (history.cur-use-no-hides-book) | - |

## Bar

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| BKS-041 | Print: rights question, prints nothing | MS_BOOK.cs:2570-2577 | `apps/web/app/(app)/masters/books/page.tsx:290-294` | SAME | apps/web/test/features/modules/books.mjs (output.print-no-right, output.print-with-right) | - |
| BKS-042 | Export CSV button | MS_BOOK.cs:1605-1676 | `apps/web/app/(app)/masters/books/page.tsx:295-315`; `apps/web/app/(app)/masters/books/page.tsx:561-563` | WEB-CHANGE | - | orchestration/work/WP-21/cases.md D7: web addition. |
| BKS-043 | Cancel | MS_BOOK.cs:2774-2777 | `apps/web/app/(app)/masters/books/page.tsx:552-554` | SAME | apps/web/test/features/modules/books.mjs (cancel.clears) | - |
| BKS-044 | Delete without the right | MS_BOOK.cs:2739-2743 | `apps/web/app/(app)/masters/books/page.tsx:273` | SAME | apps/web/test/features/modules/books.mjs (delete.no-right) | - |
| BKS-045 | "Please Select Product For Delete." | MS_BOOK.cs:2744-2748 | `apps/web/app/(app)/masters/books/page.tsx:275` | SAME | apps/web/test/features/modules/books.mjs (delete.blank-code) | - |
| BKS-046 | Not deleted when accounts or stock use it: "You Cant Delete Record This Book Code Use in ..." | MS_BOOK.cs:2749-2761 | `apps/api/src/modules/masters/booksMaster.ts:698-728` | SAME | apps/web/test/features/modules/books.mjs (delete.refused-account-voucher, delete.refused-stock-voucher) | Money and stock. The web asks "Are You Sure ..." before this message, the desktop after. |
| BKS-047 | "Are You Sure To Delete This Book now?", book and lines deleted, "Delete Success." | MS_BOOK.cs:2762-2771 | `apps/web/app/(app)/masters/books/page.tsx:276-283`; `apps/api/src/modules/masters/booksMaster.ts:708-723` | SAME | apps/web/test/features/modules/books.mjs (delete.unused, delete.atomic) | - |
| BKS-048 | Exit and the Alt letters | MS_BOOK.cs:2779-2782; MS_BOOK.cs:1623-1676 | `apps/web/app/(app)/masters/books/page.tsx:334-346`; `apps/web/app/(app)/masters/books/page.tsx:558-560` | SAME | apps/web/test/features/modules/books.mjs (keys.alt-mnemonics) | - |
| BKS-049 | The books of a new company are those of the installer | MS_UPDATE.cs:27493 | `apps/api/src/modules/ops/seedLitePurchaseBooks.ts:1-30` | WEB-CHANGE | apps/api/test/litePurchaseBooks.db.test.ts; apps/api/test/goldAccounts.db.test.ts | desktop-adaptations.md "Purchase books of the Lite template (WP-FX15)". 035 to 039, 049 and 348 Debit Note as installed; 348 also has accounts, so setting Cur In Use to Yes is enough. Slot 1 of the gold books is the installer's 00003 / 00008 (O7, desktop-adaptations.md "Sales Gold and Purchase Gold accounts"); 049 keeps the installer's 00011. |

Not reachable in Lite: 3 branches, "Reset All Book to A" (`:3105-3126`), the Data Type double-click (editions A and E) and the
employee boxes (edition E, `:3128-3165`).
