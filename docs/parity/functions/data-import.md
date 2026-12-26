# Data Import

Desktop form `UT_IMPORT.cs` (`MDI_FORM.cs:8513-8520`), menu Other, hidden until Ctrl+O; web screen `/utilities/data-import`,
routes `/utilities/data-import/lite`. Only the button Lite Soft belongs to Lite (decision D-IMP-1). It fills a company from the
old Lite software's `.mdb` file: accounts, items, party openings, tags and item openings.

## Open

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DIM-001 | The menu is hidden and comes on Ctrl+O | MDI_FORM.cs:11707-11710; MDI_FORM.cs:12432-12436 | `apps/web/app/(app)/utilities/data-import/page.tsx:95-115` | SAME | apps/web/test/features/modules/dataImport.mjs (entry.menu-hidden-until-ctrl-o) | desktop-adaptations.md "Data Import behind Ctrl+O (U276)". |
| DIM-002 | View right only; "You Have No Rights....." | UT_IMPORT.cs:3211-3240 | `apps/api/src/routes/dataImport.ts:1-105` | SAME | apps/web/test/features/modules/dataImport.mjs (rights.caption-view) | - |
| DIM-003 | Title Old Software Import, then Lite Software Import | UT_IMPORT.cs:8420 | `apps/web/app/(app)/utilities/data-import/page.tsx:53`; `apps/web/app/(app)/utilities/data-import/page.tsx:195-201` | SAME | apps/web/test/features/modules/dataImport.mjs (entry.menu-lite-soft-only) | - |
| DIM-004 | Lite Soft opens a file box for .mdb | UT_IMPORT.cs:8424-8430 | `apps/web/app/(app)/utilities/data-import/page.tsx:144-148`; `apps/web/app/(app)/utilities/data-import/page.tsx:203-218` | SAME | apps/web/test/features/modules/dataImport.mjs (field.choose-file-previews-steps, keyboard.enter-opens-file-esc-leaves) | - |
| DIM-005 | Buttons for other old products (Wh Soft, Retail Soft, Plus Soft and so on) | UT_IMPORT.cs:3457-3491; UT_IMPORT.cs:4507-4540; UT_IMPORT.cs:6818-6843; UT_IMPORT.cs:9167-9202 | `apps/web/app/(app)/utilities/data-import/page.tsx:197-227` | WEB-CHANGE | - | Decision D-IMP-1, docs/handbook/web/data-import.md: not in Lite's scope. |
| DIM-006 | Esc | UT_IMPORT.cs:3422-3430 | `apps/web/app/(app)/utilities/data-import/page.tsx:109-115` | SAME | apps/web/test/features/modules/dataImport.mjs (keyboard.enter-opens-file-esc-leaves) | - |

## Before the import

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DIM-007 | The question, then the file | UT_IMPORT.cs:8422-8430 | `apps/web/app/(app)/utilities/data-import/page.tsx:151`; `apps/web/app/(app)/utilities/data-import/page.tsx:230` | SAME | apps/web/test/features/modules/dataImport.mjs (create.clean-file-imports-at-once, cancel.no-writes-nothing) | The question first, then the file. A file that is clean is imported at once; one that would leave rows out says so before anything is written (docs/handbook/web/data-import.md, D-IMP-2). |
| DIM-008 | A company that already has data | UT_IMPORT.cs:8433-8437 | `apps/api/src/modules/utilities/dataImport.ts:263-296` | WEB-CHANGE | - | Decision D-IMP-2, docs/handbook/web/data-import.md: the desktop deletes its accounts, items, tags and openings; the web refuses. Money and stock. |
| DIM-009 | Rows that do not fit are named with a reason | UT_IMPORT.cs:8763-8764 | `apps/web/app/(app)/utilities/data-import/page.tsx:279-284`; `apps/api/src/modules/utilities/dataImportLite.ts:337-352` | WEB-CHANGE | - | Decision D-IMP-2, docs/handbook/web/data-import.md: the desktop stops in the middle. |
| DIM-010 | A file of another company | UT_IMPORT.cs:8696-8698 | `apps/api/src/modules/utilities/dataImportLite.ts:508-525` | WEB-CHANGE | - | docs/handbook/web/data-import.md, deliberate differences: the desktop empties the masters, the web refuses (apps/api/test/dataImportLite.test.ts). |
| DIM-011 | Reading a real old Lite file | UT_IMPORT.cs:8431-8432 | `apps/api/src/modules/utilities/dataImportSource.ts:1-414` | NOT-PROVEN | - | No old Lite .mdb was ever read by the web: the case source.real-lite-mdb is blocked until the owner gives one. All other proofs here use a table file. Money and stock. |

## What is written

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DIM-012 | Accounts above 00100 with address, tax and date fields | UT_IMPORT.cs:8694-8778 | `apps/api/src/modules/utilities/dataImportLite.ts:180-262` | SAME | apps/api/test/dataImportLite.test.ts (imports the company accounts above 00100 with the desktop column rules); apps/api/test/dataImport.db.test.ts (writes every step in one transaction) | - |
| DIM-013 | An address line that holds an apostrophe | UT_IMPORT.cs:8722-8754 | `apps/api/src/modules/utilities/dataImportLite.ts:205-217` | WEB-CHANGE | - | docs/handbook/web/data-import.md, deliberate differences: the desktop empties the line, the web keeps it. |
| DIM-014 | Next account number follows the last imported one | UT_IMPORT.cs:8765-8770 | `apps/api/src/modules/utilities/dataImport.ts:589-593` | SAME | apps/api/test/dataImport.db.test.ts (writes every step in one transaction) | - |
| DIM-015 | The company is marked as imported, so tag serials come from the last four digits | UT_IMPORT.cs:8779-8780 | `apps/api/src/modules/utilities/dataImport.ts:594-597` | SAME | apps/api/test/dataImport.db.test.ts (writes every step in one transaction) | Stock. |
| DIM-016 | Products, groups, counters, items | UT_IMPORT.cs:4241-4328 | `apps/api/src/modules/utilities/dataImportLite.ts:282-384` | SAME | apps/api/test/dataImportLite.test.ts (copies products, groups, tables and items) | - |
| DIM-017 | Accounts 00001 to 00100 of the old file | UT_IMPORT.cs:8697; UT_IMPORT.cs:4330-4333 | `apps/api/src/modules/utilities/dataImportLite.ts:266-280`; `apps/api/src/modules/utilities/dataImportLite.ts:437-449` | DIFFERENT | - | Desktop keeps accounts 00001 to 00100 under their own codes (`UT_IMPORT.cs:8697`, `:4330-4333`). Web puts them on web codes of the same use, because a web company has other program accounts. The code list and every ledger show another code than before. ([audit](../web-change-audit.md), class D.) Recorded until then as: docs/handbook/web/data-import.md, deliberate differences: put on the web account of the same use. A balance without one is listed and must be accepted. Money. |
| DIM-018 | Two old accounts that land on one web account | UT_IMPORT.cs:4349-4352 | `apps/api/src/modules/utilities/dataImportLite.ts:472-505` | DIFFERENT | - | Follows from DIM-017: two old accounts land on one web account and their openings are added up, so they cannot be told apart any more (`UT_IMPORT.cs:4349-4352`). ([audit](../web-change-audit.md), class D.) Recorded until then as: docs/handbook/web/data-import.md, deliberate differences: the desktop writes two opening rows, the web adds them up. Same balance. Money. |
| DIM-019 | Party openings: money, gold and silver up to the closing date | UT_IMPORT.cs:4330-4361 | `apps/api/src/modules/utilities/dataImportLite.ts:388-505` | SAME | apps/api/test/dataImportLite.test.ts (sums each account up to the closing date, signs C for a positive head and D otherwise); apps/web/test/features/modules/dataImport.mjs (formula.openings-and-item-fine) | Money and metal. |
| DIM-020 | Tags still in stock, one voucher for each item, book 000, the day before the year | UT_IMPORT.cs:8447-8692 | `apps/api/src/modules/utilities/dataImportLiteTags.ts:39-212` | SAME | apps/api/test/dataImportLite.test.ts (numbers one voucher per item); apps/api/test/dataImport.db.test.ts (writes every step in one transaction) | Stock. |
| DIM-021 | Stone lines of the tags | UT_IMPORT.cs:8498-8502; UT_IMPORT.cs:8609-8677 | `apps/api/src/modules/utilities/dataImportLiteTags.ts:213-264` | SAME | apps/api/test/dataImportLite.test.ts (numbers one voucher per item in IT_TYPE, IT_CODE order and copies the latest detail of each tag) | Stock. |
| DIM-022 | Loose stock of each item; fine = net x average touch / 100 | UT_IMPORT.cs:3887-3960 | `apps/api/src/modules/utilities/dataImportLite.ts:529-659` | SAME | apps/api/test/dataImportLite.test.ts (writes the signed loose-stock balance per item) | Stock and metal. |
| DIM-023 | Opening date of the year becomes today | UT_IMPORT.cs:8439-8440 | `apps/api/src/modules/utilities/dataImport.ts:576-583`; `apps/web/app/(app)/utilities/data-import/page.tsx:267-270` | SAME | apps/api/test/dataImport.db.test.ts (writes every step in one transaction) | - |
| DIM-024 | Edition mark and trial date | UT_IMPORT.cs:8438; UT_IMPORT.cs:8441 | `apps/api/src/modules/utilities/dataImport.ts:33-36` | WEB-CHANGE | - | Decision D-IMP-4; desktop-adaptations.md, Licence and registration: no PC licence. |
| DIM-025 | Stock rows and ledger rows of the openings | Ac_Stock.cs:11-26; Ac_Ledr.cs:9-28 | `apps/api/src/modules/utilities/dataImportWrite.ts:69-180`; `apps/api/src/modules/utilities/dataImportWrite.ts:211-256` | WEB-CHANGE | - | docs/handbook/web/data-import.md, deliberate differences: the desktop needs Data Refresh after the import, the web writes them at once. Money and stock. |

## End

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DIM-026 | "Process Are Complete...." and the program closes | UT_IMPORT.cs:8443-8444 | `apps/web/app/(app)/utilities/data-import/page.tsx:173-179` | SAME | apps/web/test/features/modules/dataImport.mjs (create.write-set) | The web signs the user out. |
| DIM-027 | No on the question | UT_IMPORT.cs:8422; UT_IMPORT.cs:8443-8444 | `apps/web/app/(app)/utilities/data-import/page.tsx:151` | WEB-CHANGE | apps/web/test/features/modules/dataImport.mjs (cancel.no-writes-nothing) | desktop-adaptations.md "Masters and tools (C3)": No stays on the screen without a message; the desktop says "Process Are Complete...." although nothing ran. |
| DIM-028 | An import that fails half way | UT_IMPORT.cs:8433-8441 | `apps/api/src/modules/utilities/dataImport.ts:538-635` | WEB-CHANGE | - | Decision D-IMP-2, docs/handbook/web/data-import.md: the web writes all or nothing (apps/web/test/features/modules/dataImport.mjs rollback.fault-in-tag-step). |
| DIM-029 | An imported tag can be sold | UT_IMPORT.cs:8447-8692 | `apps/api/src/modules/utilities/dataImportLiteTags.ts:39-289` | SAME | apps/web/test/features/modules/dataImport.mjs (journey.imported-tag-sold, output.tag-stock-and-party-balance) | Stock. |

Not reachable in Lite: 1 branch, Estimate Reset in the same form (`:3330-3372`, `:6415-6432`), another caption that no Lite menu opens.
