# Tax

Desktop form `MS_TAX.cs` (`MDI_FORM.cs:7577`), menu Master; web screen `/masters/taxes`, routes `/masters/tax-master`, table TAX_MAST: one row
SR_NO 0 per tax and one row per part. Field lengths and captions come from `DataCareNext.MS_TAX.resx`.

## Fields

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MTX-001 | A new entry: all boxes blank, one empty grid row | MS_TAX.cs:1590-1614; MS_TAX.cs:1094-1129 | `apps/web/app/(app)/masters/taxes/page.tsx:93-101`; `apps/web/app/(app)/masters/taxes/page.tsx:159-184` | SAME | apps/web/test/features/modules/taxMaster.mjs (entry.defaults) | - |
| MTX-002 | Tax Type (code), 2 characters; fixed while a tax is open | MS_TAX.cs:1607; MS_TAX.cs:1665 | `apps/web/app/(app)/masters/taxes/page.tsx:456-477` | SAME | apps/web/test/features/modules/taxMaster.mjs (field.every-field) | - |
| MTX-003 | Tax Desc, 40 characters; Enter on a blank one is refused | MS_TAX.cs:1742-1759 | `apps/web/app/(app)/masters/taxes/page.tsx:478-496` | SAME | apps/web/test/features/modules/taxMaster.mjs (required.refusals) | - |
| MTX-004 | Tax % and Add Tax %: 6 characters, 2 decimals | MS_TAX.cs:2004-2024; MS_TAX.cs:1627-1628 | `apps/web/app/(app)/masters/taxes/page.tsx:497-528` | SAME | apps/web/test/features/modules/taxMaster.mjs (formula.val-format-and-sr-no) | Tax. |
| MTX-005 | A tax saved with Tax % or Add Tax % left empty | MS_TAX.cs:1875-1876 | `apps/api/src/modules/masters/taxMaster.ts:284-285` | WEB-CHANGE | - | Tax. The desktop deletes the old rows, fails on the empty number and the tax is gone; the web saves 0 and keeps the tax. desktop-adaptations.md "Remaining voucher and report rules (WP-FX13)". |
| MTX-006 | Ac Code of the tax: accounts of group 12 and 00013; any existing code may be typed | MS_TAX.cs:2026-2063 | `apps/web/app/(app)/masters/taxes/page.tsx:530-566`; `apps/api/src/modules/masters/taxMaster.ts:337-370` | SAME | apps/api/test/taxMaster.db.test.ts (lists the header help of group 12 and 00013 by name, the component help of every account) | Money: the account the tax posts to. 00013 is `TDS` on a company made on the web (B405). |
| MTX-007 | Grid: Sr, Tax Type 5, Tax Name 50, Ac Code 8, Tax % 6 with 3 decimals | MS_TAX.cs:1098-1121; MS_TAX.cs:1149-1170 | `apps/web/app/(app)/masters/taxes/page.tsx:56-61`; `apps/web/app/(app)/masters/taxes/page.tsx:567-631` | SAME | apps/web/test/features/modules/taxMaster.mjs (children.components) | Tax. |
| MTX-008 | Ac Code of a grid row: help with all accounts | MS_TAX.cs:1246-1270 | `apps/web/app/(app)/masters/taxes/page.tsx:590-603`; `apps/api/src/modules/masters/taxMaster.ts:337-370` | SAME | apps/api/test/taxMaster.db.test.ts (lists the header help of group 12 and 00013 by name, the component help of every account) | Money. |
| MTX-009 | Grid keys: arrows move, Enter goes right, in the last row a new row comes, an empty Tax % goes to Save | MS_TAX.cs:1200-1308 | `apps/web/app/(app)/masters/taxes/page.tsx:390-432` | SAME | apps/web/test/features/modules/taxMaster.mjs (keyboard.desktop-keys) | - |
| MTX-010 | Capital letters, no apostrophe | MS_TAX.cs:1689-1702 | `apps/web/app/(app)/masters/taxes/page.tsx:103`; `apps/api/src/modules/masters/taxMaster.ts:92` | SAME | apps/api/test/taxMaster.db.test.ts (saves a new code as its header and the non-zero grid rows, upper-cased, with Val of the boxes) | - |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MTX-011 | Edit without the Edit right: "You Have No Rights....." | MS_TAX.cs:1845-1851 | `apps/web/app/(app)/masters/taxes/page.tsx:279-280`; `apps/api/src/modules/masters/taxMaster.ts:202-203` | SAME | apps/web/test/features/modules/taxMaster.mjs (rights.view-only) | - |
| MTX-012 | "Enter Tax Code.", "Enter Tax Name." | MS_TAX.cs:1852-1863 | `apps/web/app/(app)/masters/taxes/page.tsx:281-288`; `apps/api/src/modules/masters/taxMaster.ts:204-205` | SAME | apps/web/test/features/modules/taxMaster.mjs (required.refusals) | - |
| MTX-013 | Code used by another name; name used by another code | MS_TAX.cs:1720-1781 | `apps/web/app/(app)/masters/taxes/page.tsx:246-272`; `apps/api/src/modules/masters/taxMaster.ts:245-255` | SAME | apps/web/test/features/modules/taxMaster.mjs (required.refusals) | - |
| MTX-014 | An account that is not in the account master, typed and left with Tab | MS_TAX.cs:1877; MS_TAX.cs:1893 | `apps/api/src/modules/masters/taxMaster.ts:236` | SAME | apps/api/test/taxMaster.db.test.ts (stores an account that is not in the master as typed) | Money. Length limit: desktop-adaptations.md "Group master: account boxes". |
| MTX-015 | The rows written: SR_NO 0 with group N; the grid rows with a Tax % other than 0 keep their row number and take the Add Tax % | MS_TAX.cs:1864-1901 | `apps/api/src/modules/masters/taxMaster.ts:210-220`; `apps/api/src/modules/masters/taxMaster.ts:272-298` | SAME | apps/api/test/taxMaster.db.test.ts (skips a grid row at zero but keeps the next rows at their grid row, and writes the Add Tax % on each) | Tax. |
| MTX-016 | A tax changed by someone else since it was opened | MS_TAX.cs:1864 | `apps/api/src/modules/masters/taxMaster.ts:236-237`; `apps/api/src/modules/masters/taxMaster.ts:250` | WEB-CHANGE | - | The web refuses (409); on the desktop the last save wins. |
| MTX-017 | "Data Are Saved.", empty form, list read again | MS_TAX.cs:1902-1903 | `apps/web/app/(app)/masters/taxes/page.tsx:311-312` | SAME | apps/web/test/features/modules/taxMaster.mjs (create.footprint) | - |

## Delete, list and print

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MTX-018 | Delete: the right, a chosen tax, the question; all rows of the tax go; use in bills is not asked | MS_TAX.cs:1935-1955 | `apps/web/app/(app)/masters/taxes/page.tsx:320-337`; `apps/api/src/modules/masters/taxMaster.ts:307-329` | WEB-CHANGE | apps/web/test/features/modules/taxMaster.mjs (delete.lifecycle); apps/api/test/taxMaster.db.test.ts (deletes a code with every row, refuses a blank code, and leaves another tenant alone); apps/api/test/mastersInUse.routes.db.test.ts (a tax with bills deleted: the Gst return keeps the bills at their rate (B332)) | Tax. The delete is the same. After it the desktop leaves the bills of that tax out of its Gst return without a word (`D.SR_NO = 0`, RP_GST.cs:2610); the web keeps them at the rate of their own rows. Fixed (B332): they stood there with half the rate. |
| MTX-019 | List Code and Name by code; the search finds names that start with the text | MS_TAX.cs:1543-1587; MS_TAX.cs:1608; MS_TAX.cs:1783-1804 | `apps/api/src/modules/masters/taxMaster.ts:119-133`; `apps/web/app/(app)/masters/taxes/page.tsx:186-189`; `apps/web/app/(app)/masters/taxes/page.tsx:650-686` | SAME | apps/api/test/taxMaster.db.test.ts (lists the header rows of the company by code, with the rights) | - |
| MTX-020 | Double click or Enter in the list opens the tax with its rows | MS_TAX.cs:1616-1668; MS_TAX.cs:1973-2002 | `apps/web/app/(app)/masters/taxes/page.tsx:191-239`; `apps/web/app/(app)/masters/taxes/page.tsx:366-388` | SAME | apps/web/test/features/modules/taxMaster.mjs (reopen.unchanged-save) | - |
| MTX-021 | Print asks the Print right | MS_TAX.cs:1961-1965 | `apps/web/app/(app)/masters/taxes/page.tsx:341`; `apps/api/src/routes/taxMaster.ts:62-76` | SAME | apps/web/test/features/modules/taxMaster.mjs (rights.view-only) | - |
| MTX-022 | Print: the sheet TaxMast, all rows of the company | MS_TAX.cs:1966-1969 | `apps/web/app/(app)/masters/taxes/page.tsx:339-348`; `apps/web/components/MasterPrintPanel.tsx`; `packages/core/src/masterPrints.ts:86-98`; `apps/api/src/modules/masters/taxMaster.ts:362-395` | WEB-CHANGE | `orchestration/compare/findings/WIN2-PRACTICAL-4.md` A2 | The desktop does not ship the layout `TaxMast.rpt`, so its Print fails there and there is nothing to copy; the web prints its own list. desktop-adaptations.md "Printed lists of the masters (A2)". |
| MTX-023 | Esc closes, Alt letters of the five buttons | MS_TAX.cs:1806-1814 | `apps/web/app/(app)/masters/taxes/page.tsx:358-364`; `apps/web/app/(app)/masters/taxes/page.tsx:633-649` | SAME | apps/web/test/features/modules/taxMaster.mjs (keyboard.desktop-keys, keyboard.alt-letters, keyboard.esc-with-focus-on-the-page) | - |

Not reachable in Lite: 1 group: the InPut Tax account and the renaming of two accounts, for one registration.
