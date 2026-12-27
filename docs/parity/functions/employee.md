# Employee

Desktop form `MS_EMP.cs` (`MDI_FORM.cs:7567`), menu Master; web screen `/masters/employees`, routes `/masters/employee-master`, table EMP_MAST.
Field lengths and captions come from `DataCareNext.MS_EMP.resx`.

## Fields

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MEM-001 | A new entry: next code filled in, cursor in Employee Name | MS_EMP.cs:1241-1272; MS_EMP.cs:1145-1148 | `apps/web/app/(app)/masters/employees/page.tsx:86-95`; `apps/web/app/(app)/masters/employees/page.tsx:130-166` | SAME | apps/web/test/features/modules/employeeMaster.mjs (entry.defaults) | - |
| MEM-002 | Employee Code, 3 characters: 001, or the highest code + 1 with three digits; fixed while open | MS_EMP.cs:1257-1269; MS_EMP.cs:1296 | `apps/api/src/modules/masters/employeeMaster.ts:101-105`; `apps/web/app/(app)/masters/employees/page.tsx:385-405` | SAME | apps/api/test/employeeMaster.test.ts (numbers a company without employees '001' and otherwise the highest code + 1 as three digits) | - |
| MEM-003 | Next code when a code is not a number | MS_EMP.cs:1260-1267 | `apps/api/src/modules/masters/employeeMaster.ts:101-105` | WEB-CHANGE | - | The web skips such codes. The desktop adds 1 to the last code in text order and stops with an error, or offers a code in use. Pinned by {tu} (skips a code that is not a number, where the desktop would offer a code already used). |
| MEM-004 | Employee Name, 40 characters; Enter on a blank one is refused | MS_EMP.cs:1372-1389 | `apps/web/app/(app)/masters/employees/page.tsx:406-425` | SAME | apps/web/test/features/modules/employeeMaster.mjs (required.refusals); apps/api/test/mastersInUse.routes.db.test.ts (a product, a group and an employee renamed) | - |
| MEM-005 | Account Code: accounts of groups 09, 10 and 45 without 00020; any existing code may be typed | MS_EMP.cs:1631-1679 | `apps/web/app/(app)/masters/employees/page.tsx:439-481`; `apps/api/src/modules/masters/employeeMaster.ts:330-359` | SAME | apps/api/test/employeeMaster.db.test.ts (lists the account help of groups 09, 10 and 45 without 00020, and takes a typed code of any group) | Money: the account of the salary. |
| MEM-006 | F1 in the account help makes a new account of group 10 | MS_EMP.cs:1656-1663; MS_EMP.cs:1179-1190 | `apps/web/app/(app)/masters/employees/page.tsx:483-498`; `apps/web/components/NewAccountDialog.tsx:20-130` | SAME | apps/web/test/features/modules/employeeMaster.mjs (lookup.create-account-from-help); desktop-adaptations.md "Employee account create" | - |
| MEM-007 | User Name: blank and the login names of company 01 | MS_EMP.cs:1152-1177 | `apps/api/src/modules/masters/employeeMaster.ts:143-153`; `apps/web/app/(app)/masters/employees/page.tsx:500-515` | SAME | apps/api/test/employeeMaster.db.test.ts (opens a new company with the installer employee '001' SELF, the next code '002', the company-01 login names and the admin's rights) | - |
| MEM-008 | Amount and Day Hour: 10 characters, 2 decimals | MS_EMP.cs:1681-1690; MS_EMP.cs:1714-1723; MS_EMP.cs:1291-1292 | `apps/web/app/(app)/masters/employees/page.tsx:517-548` | SAME | apps/web/test/features/modules/employeeMaster.mjs (formula.val-and-next-code) | Money. |
| MEM-009 | Capital letters, no apostrophe | MS_EMP.cs:1319-1332 | `apps/api/src/modules/masters/employeeMaster.ts:87` | SAME | apps/api/test/employeeMaster.db.test.ts (saves a new employee upper-cased, with Val of the boxes, 'ABC' for a blank user and the operator as creator) | - |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MEM-010 | Edit without the Edit right: "You Have No Rights....." | MS_EMP.cs:1480-1486 | `apps/web/app/(app)/masters/employees/page.tsx:246-247`; `apps/api/src/modules/masters/employeeMaster.ts:205-206` | SAME | apps/web/test/features/modules/employeeMaster.mjs (rights.view-only) | - |
| MEM-011 | "Enter Employee Detail" only when code and name are both blank; a blank name is saved | MS_EMP.cs:1487-1492 | `apps/web/app/(app)/masters/employees/page.tsx:248-251`; `apps/api/src/modules/masters/employeeMaster.ts:208-209` | SAME | apps/web/test/features/modules/employeeMaster.mjs (required.blank-name-saved) | - |
| MEM-012 | A name saved without a code | MS_EMP.cs:1487-1500 | `apps/api/src/modules/masters/employeeMaster.ts:210` | SAME | apps/api/test/employeeMaster.db.test.ts (MEM-012) | Saved with a blank code; the list opens it again. |
| MEM-013 | Code used by another name; name used by another code | MS_EMP.cs:1350-1411 | `apps/web/app/(app)/masters/employees/page.tsx:213-242`; `apps/api/src/modules/masters/employeeMaster.ts:238-247` | SAME | apps/api/test/employeeMaster.test.ts (words the duplicate code and name refusals as the desktop does) | - |
| MEM-014 | An account that is not in the account master, typed and left with Tab | MS_EMP.cs:1502 | `apps/api/src/modules/masters/employeeMaster.ts:218` | SAME | apps/api/test/employeeMaster.db.test.ts (stores an account that is not in the master as typed) | Length limit: desktop-adaptations.md "Group master: account boxes". |
| MEM-015 | The row written, user ABC when blank, the first user kept | MS_EMP.cs:1493-1516 | `apps/api/src/modules/masters/employeeMaster.ts:267-291` | SAME | apps/api/test/employeeMaster.db.test.ts (write set: create, reopen, unchanged save, edit, delete and a sentinel leave exactly the desktop rows (MS_EMP.cs:1462-1584)) | - |
| MEM-016 | An edit keeps the employee type, TDS and PF | MS_EMP.cs:1493-1515 | `apps/api/src/modules/masters/employeeMaster.ts:285-289` | WEB-CHANGE | - | The desktop's new row leaves these columns out, so an edit clears them. No Lite screen fills them. Pinned by {ta} (updates an opened employee in place, keeping its creator, type, TDS and PF). |
| MEM-017 | An employee changed by someone else since it was opened | MS_EMP.cs:1493 | `apps/api/src/modules/masters/employeeMaster.ts:221-222` | WEB-CHANGE | - | The web refuses (409); on the desktop the last save wins. |
| MEM-018 | "Data Are Saved.", empty form, list by name | MS_EMP.cs:1517-1521 | `apps/web/app/(app)/masters/employees/page.tsx:271-275` | SAME | apps/web/test/features/modules/employeeMaster.mjs (create.footprint) | - |

## Delete, list and print

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MEM-019 | Delete: the right, a chosen employee, the question, 001 refused as default; use in bills is not asked | MS_EMP.cs:1560-1577 | `apps/web/app/(app)/masters/employees/page.tsx:278-295`; `apps/api/src/modules/masters/employeeMaster.ts:299-323` | SAME | apps/web/test/features/modules/employeeMaster.mjs (delete.lifecycle); apps/api/test/employeeMaster.db.test.ts (refuses to delete the default employee '001' or a blank code, deletes another and lists by code); apps/api/test/mastersInUse.routes.db.test.ts (an employee with bills is deleted without a word; the bills keep the code and can be saved) | - |
| MEM-020 | After a delete the list goes by code | MS_EMP.cs:1579-1581 | `apps/web/app/(app)/masters/employees/page.tsx:130-134`; `apps/api/src/modules/masters/employeeMaster.ts:128-139` | SAME | apps/api/test/employeeMaster.db.test.ts (refuses to delete the default employee '001' or a blank code, deletes another and lists by code) | - |
| MEM-021 | List Code and Name; the search finds names that start with the text | MS_EMP.cs:1197-1239; MS_EMP.cs:1413-1434 | `apps/web/app/(app)/masters/employees/page.tsx:168-171`; `apps/web/app/(app)/masters/employees/page.tsx:579-617` | SAME | apps/web/test/features/modules/employeeMaster.mjs (entry.defaults); apps/api/test/employeeMaster.db.test.ts (numbers the next employee from the highest code and lists by name, or by code) | - |
| MEM-022 | Double click or Enter in the list opens the employee; arrows go to the list | MS_EMP.cs:1436-1452; MS_EMP.cs:1600-1629 | `apps/web/app/(app)/masters/employees/page.tsx:177-211`; `apps/web/app/(app)/masters/employees/page.tsx:320-358` | SAME | apps/web/test/features/modules/employeeMaster.mjs (keyboard.desktop-keys) | - |
| MEM-023 | Print asks the Print right | MS_EMP.cs:1588-1592 | `apps/web/app/(app)/masters/employees/page.tsx:299`; `apps/api/src/routes/employeeMaster.ts:67-81` | SAME | apps/web/test/features/modules/employeeMaster.mjs (rights.view-only) | - |
| MEM-024 | Print: the sheet EmpMast, all employees of the company | MS_EMP.cs:1593-1597 | `apps/web/app/(app)/masters/employees/page.tsx:297-306`; `apps/web/components/MasterPrintPanel.tsx`; `packages/core/src/masterPrints.ts:74-85`; `apps/api/src/modules/masters/employeeMaster.ts:355-385` | WEB-CHANGE | `orchestration/compare/findings/WIN2-PRACTICAL-4.md` A2 | The desktop does not ship the layout `EmpMast.rpt`, so its Print fails there and there is nothing to copy; the web prints its own list. desktop-adaptations.md "Printed lists of the masters (A2)". |

Not reachable in Lite: none.
