# Purchase Rtn

Desktop form `TR_KR_ISU` opened with a book whose `MAIN_BOOK` is `PURC RETURN` (installer books 048 Gold, 049 Silver; 103 and 348 are not in use). Web screen `/txn/purchase-return`, routes `/purchase-returns` (create, read, edit, delete, print, entry-helps). The same desktop form also serves the karigar issue and metal issue books; those branches are outside Lite and are only counted at the end. All desktop lines are NextDm Lite lines. Web code comments cite the main source, whose line numbers are about 60 higher.

## Open and header

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-001 | Book chosen when the form opens; its type decides the tax row and the print | `TR_KR_ISU.cs:5563-5567` | `apps/web/app/(app)/txn/purchase-return/page.tsx:530-541`, `apps/web/app/(app)/txn/purchase-return/page.tsx:189-192` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1784-1846` | Web picks the book in a list of PURC RETURN books instead of a menu entry per book. |
| PRT-002 | Voucher date starts as today | `TR_KR_ISU.cs:4462` | `apps/web/app/(app)/txn/purchase-return/page.tsx:234-238` | NOT-PROVEN | - | - |
| PRT-003 | Weekday label beside the date | `TR_KR_ISU.cs:4464` | `apps/web/app/(app)/txn/purchase-return/page.tsx:581` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | - |
| PRT-004 | Time box (read only, stamped into VCH_TIME) | `TR_KR_ISU.cs:4463`, `TR_KR_ISU.cs:5056` | `apps/api/src/modules/purchase/purchaseReturn.ts:485-487` | NOT-PROVEN | - | Web stamps the server clock at save, not the time the form was cleared. |
| PRT-005 | Date Enter: year check, then next field | `TR_KR_ISU.cs:5687-5694` | `apps/web/app/(app)/txn/purchase-return/page.tsx:570-580` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:394-444` | - |
| PRT-006 | Voucher No Enter: opens a saved number, else goes to the date | `TR_KR_ISU.cs:5660-5662` | `apps/web/app/(app)/txn/purchase-return/page.tsx:546-550` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:394-444` | - |
| PRT-007 | Ref No box (20 characters), Enter to party | `TR_KR_ISU.cs:2614-2619` | `apps/web/app/(app)/txn/purchase-return/page.tsx:589-603` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:394-444` | Labelled Bill No on the web. |
| PRT-008 | Party Code: unknown or blank code opens the party help | `TR_KR_ISU.cs:5792-5830` | `apps/web/app/(app)/txn/purchase-return/page.tsx:607-627`, `apps/api/src/modules/masters/lookup.ts:194-238`, `apps/web/lib/lookupHelp.ts:23-34` | NOT-PROVEN | - | Same seven columns (name, code, group, area, address, city, mobile). |
| PRT-009 | Create a new account from the party help (opens Account Master, group 10) | `TR_KR_ISU.cs:5832-5850` | `apps/web/components/NewAccountDialog.tsx:20-60` | SAME | `apps/web/test/features/modules/formHelpCases.mjs` (help.new-account-from-every-form) | F1 in the help opens New Account with the form's group; the saved code and name come back to the box. Group 10. |
| PRT-010 | Party pick fills name, mobile, GST type | `TR_KR_ISU.cs:5851-5880` | `apps/web/app/(app)/txn/purchase-return/page.tsx:615-626`, `apps/api/src/modules/purchase/purchaseReturn.ts:612-613` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:694-738` | Mobile is taken from the master by the server at save. |
| PRT-011 | Party pick shows opening and closing balance (Amt, Gold, Silver labels) | `TR_KR_ISU.cs:5881-5908`, `TR_KR_ISU.cs:4653-4749` | `apps/web/components/PurchaseReturnHeader.tsx:82` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | - |
| PRT-012 | Party Enter ends on TagNo; walk-in 00050 goes to the name | `TR_KR_ISU.cs:5910-5918` | `apps/web/app/(app)/txn/purchase-return/page.tsx:615-622` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:394-444` | The test proves the TagNo path only. |
| PRT-013 | Party name can be typed only for 00050 | `TR_KR_ISU.cs:6582-6600` | `apps/web/app/(app)/txn/purchase-return/page.tsx:640` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | - |
| PRT-014 | Address panel for 00050 ("Creat New Addres ?": Add1-3, City, Mobile) | `TR_KR_ISU.cs:6600-6679`, `TR_KR_ISU.cs:5027-5031` | `apps/web/app/(app)/txn/purchase-return/page.tsx:647` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | The web shows the panel without the question. |
| PRT-015 | Employee box with help on Enter, blank included | `TR_KR_ISU.cs:5921-5954` | `apps/web/components/PurchaseVoucherHelps.tsx:49-74`, `apps/web/app/(app)/txn/purchase-return/page.tsx:713-720` | NOT-PROVEN | - | - |
| PRT-016 | Employee proposed from the user when EMP_AS_USER is Y | `TR_KR_ISU.cs:4522-4525` | `apps/web/components/PurchaseVoucherHelps.tsx:20-41`, `apps/api/src/modules/purchase/purchaseBookRules.ts:215-240` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1881-1953` | - |
| PRT-017 | Vch Desc box, Enter goes to Save | `TR_KR_ISU.cs:5958-5966` | `apps/web/components/PurchaseVoucherHelps.tsx:77-122` | NOT-PROVEN | - | - |
| PRT-018 | Vch Desc F1 list of earlier narrations | `TR_KR_ISU.cs:5970-5984` | `apps/web/components/PurchaseVoucherHelps.tsx:86-122` | WEB-CHANGE | `apps/web/test/features/modules/purchaseReturn.mjs:1881-1953` | Recorded in desktop-adaptations "Narration F1 list (U14)". In Lite the desktop F1 does nothing (only A and E editions). |
| PRT-019 | Bank Name box (50) stored in PR_DATA.BANK_NAME | `TR_KR_ISU.cs:2593-2605`, `TR_KR_ISU.cs:5026` | `apps/web/app/(app)/txn/purchase-return/page.tsx:725` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | - |
| PRT-020 | F1 on the date of an opened voucher sends a user request | `TR_KR_ISU.cs:5679-5685` | `apps/web/app/(app)/txn/purchase-return/page.tsx:200-213` | WEB-CHANGE | - | Recorded in desktop-adaptations "User request on F1 (U14)", decision D33: the web offers it only in Enterprise. |
| PRT-021 | Purc Bill boxes: year, book, number of the original | `TR_KR_ISU.cs:2798-2863` | `apps/web/app/(app)/txn/purchase-return/page.tsx:806` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import) | The help fills all three; the web also lets them be typed. |
| PRT-022 | Purc Bill help (F1 list of purchases: No, Date, Party, Gwt, Othwt, Nwt, Year, Book) | `TR_KR_ISU.cs:6772-6803` | `apps/api/src/modules/purchase/purchaseReturnHelps.ts:79`, `apps/web/components/PurchaseReturnHeader.tsx:21` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import) | - |
| PRT-023 | Purc Bill help lists only books with MAIN_BOOK PURCHASE | `TR_KR_ISU.cs:6779` | `apps/web/app/(app)/txn/purchase-return/page.tsx:72` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (Purc Bill help) | - |
| PRT-024 | Import question "All Item In This Voucher Import?" | `TR_KR_ISU.cs:6839` | `apps/web/app/(app)/txn/purchase-return/page.tsx:403` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1663-1698` | - |
| PRT-025 | Import takes the supplier before the question | `TR_KR_ISU.cs:6832-6837` | `apps/web/app/(app)/txn/purchase-return/page.tsx:399-403` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1663-1698` | - |
| PRT-026 | Import fills Ref No | `TR_KR_ISU.cs:6808-6909` | `apps/web/app/(app)/txn/purchase-return/page.tsx:404` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import) | - |
| PRT-027 | Purc Bill unknown number opens the help | `TR_KR_ISU.cs:6826-6830` | `apps/web/app/(app)/txn/purchase-return/page.tsx:390` | NOT-PROVEN | - | An unknown number opens the help; no test presses it. |
| PRT-258 | After the import question, Yes or No, the cursor is in the party code (V15-02) | `TR_KR_ISU.cs:6909`, `TR_KR_ISU.cs:6914` | `apps/web/app/(app)/txn/purchase-return/page.tsx:388-416` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import-focus) | - |
| PRT-028 | Item stock label "Itm Stock :" for the item on the row | `TR_KR_ISU.cs:6957-6986`, `TR_KR_ISU.cs:3569` | `apps/api/src/modules/purchase/purchaseReturnHelps.ts:118` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | - |
| PRT-029 | Tag image of the current row | `TR_KR_ISU.cs:6684-6760` | `apps/web/app/(app)/txn/purchase-return/page.tsx:514` | NOT-PROVEN | - | The picture follows the tag serial, or DESIGN_IMG_ID; no test loads an image. |
| PRT-030 | Double click on the image shows it full size | `TR_KR_ISU.cs:5760-5775` | `apps/web/app/(app)/txn/purchase-return/page.tsx:870-878` | NOT-PROVEN | - | - |

## Grids

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-031 | Sr column (row number) | `TR_KR_ISU.cs:2952-2954` | `apps/api/src/modules/purchase/purchaseReturn.ts:501` | NOT-PROVEN | - | No Sr cell on the web row; SR_NO is written by position. |
| PRT-032 | TagNo cell (15) | `TR_KR_ISU.cs:2955-2957`, `TR_KR_ISU.cs:3722-3724` | `apps/web/app/(app)/txn/purchase-return/page.tsx:791-798` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:683-759` | - |
| PRT-033 | TagNo help list (in-stock tags: TagNo, ItName, ItCode, DesignNo, GrWt, NetWt, Mrp) | `TR_KR_ISU.cs:3322-3336` | `apps/web/lib/lookupHelp.ts:119-130`, `apps/api/src/modules/masters/lookup.ts:380-443` | NOT-PROVEN | - | Same columns, Design placed second on the web. |
| PRT-034 | TagNo help leaves out tags issued to an employee (EMP_ISU Y) | `TR_KR_ISU.cs:3318-3322` | `apps/api/src/modules/masters/lookup.ts:417-420` | NOT-PROVEN | - | - |
| PRT-035 | Tag with two serials: second help picks the serial | `TR_KR_ISU.cs:3369-3397` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798`, `apps/api/src/modules/masters/lookup.ts:397-443` | NOT-PROVEN | - | The web list shows each serial as its own row. |
| PRT-036 | "Duplicate Tag No" when the tag is on another row | `TR_KR_ISU.cs:3357-3366` | `apps/web/components/PurchaseReturnGrid.tsx:36` | NOT-PROVEN | - | Told when the tag is entered; no test. |
| PRT-037 | Tag pick: item, counter, design, bag, pieces, gross | `TR_KR_ISU.cs:3405-3413` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:683-759` | The test reads the counter, stock and tag; the others are the same assignments. |
| PRT-038 | Tag pick: Oth, Net, Touch, West %, Fine, Oth Amt from the karigar columns | `TR_KR_ISU.cs:3420-3432` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:683-759` | - |
| PRT-039 | Tag pick: L Type, L Rate, L Amt | `TR_KR_ISU.cs:3429-3431` | `apps/web/lib/purchaseReturnForm.ts:315-322`, `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/web/test/purchaseReturnForm.test.ts:242-403` | L Rate falls back to LBR_RATE when KR_LBR_RATE is 0, as seen on the Lite desktop (B232). |
| PRT-040 | Tag pick: ItAmt from KR_COST or ITM_MRP (when the tag has an MRP) or ITM_AMT | `TR_KR_ISU.cs:3433-3446` | `apps/web/lib/purchaseReturnForm.ts:340` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-040 to 043) | - |
| PRT-041 | Tag pick: ghat weight | `TR_KR_ISU.cs:3417` | `apps/web/lib/purchaseReturnForm.ts:362` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-040 to 043) | - |
| PRT-042 | Tag pick: rate type and item type of the tag | `TR_KR_ISU.cs:3462-3463` | `apps/web/lib/purchaseReturnForm.ts:333` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-040 to 043) | - |
| PRT-043 | Tag pick: design image id | `TR_KR_ISU.cs:3465`, `TR_KR_ISU.cs:5156` | `apps/web/lib/purchaseReturnForm.ts:356` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-040 to 043) | - |
| PRT-044 | Tag Enter goes to a new row when SL_ROW_CHANGE is Y | `TR_KR_ISU.cs:3470-3482` | `apps/web/components/PurchaseReturnGrid.tsx:129` | NOT-PROVEN | - | CO_SET.SL_ROW_CHANGE is read by entry-helps; no test sets it. No Lite menu opens the Setting forms. |
| PRT-045 | ItCode cell (5), help for an unknown code | `TR_KR_ISU.cs:3502-3533` | `apps/web/app/(app)/txn/purchase-return/page.tsx:783-790`, `apps/web/lib/lookupHelp.ts:64-71` | NOT-PROVEN | - | Same columns: name, code, group. |
| PRT-046 | ItName cell (50), can be changed on the row | `TR_KR_ISU.cs:2961-2963`, `TR_KR_ISU.cs:3726-3729` | `apps/web/lib/purchaseReturnForm.ts:141`, `apps/api/src/modules/purchase/purchaseReturn.ts:536-540` | NOT-PROVEN | - | Item Desc in the extra columns on the web; blank takes the master name. |
| PRT-047 | Counter cell (3) | `TR_KR_ISU.cs:2964-2966` | `apps/web/lib/purchaseReturnForm.ts:140`, `apps/api/src/modules/purchase/purchaseReturn.ts:547-549` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:746-783` | In the extra columns. |
| PRT-048 | Design cell (15) | `TR_KR_ISU.cs:2967-2969` | `apps/web/lib/purchaseReturnForm.ts:141`, `apps/api/src/modules/purchase/purchaseReturn.ts:550` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:418-449` | In the extra columns. |
| PRT-049 | BagWt cell | `TR_KR_ISU.cs:2970-2972` | `apps/web/lib/purchaseReturnForm.ts:144`, `apps/api/src/modules/purchase/purchaseReturn.ts:555` | NOT-PROVEN | - | Hidden in the installer column setup on the desktop. |
| PRT-050 | Pcs cell (whole number) | `TR_KR_ISU.cs:2973-2975`, `TR_KR_ISU.cs:3816-3818` | `apps/web/lib/purchaseReturnForm.ts:174` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-050, 143) | - |
| PRT-051 | GrWt cell (3 decimals) | `TR_KR_ISU.cs:2976-2978`, `TR_KR_ISU.cs:3771-3782` | `apps/web/lib/purchaseReturnForm.ts:88` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-052 | GrWt 0 keeps the cursor in the cell unless the rate type is P | `TR_KR_ISU.cs:3603-3609` | `apps/web/components/PurchaseReturnGrid.tsx:175` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs` (keyboard.enter-walk) | - |
| PRT-053 | OthWt cell | `TR_KR_ISU.cs:2979-2981` | `apps/web/lib/purchaseReturnForm.ts:144`, `apps/api/src/modules/purchase/purchaseReturn.ts:556` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:683-759` | Less Wt in the extra columns. |
| PRT-054 | NetWt cell | `TR_KR_ISU.cs:2982-2984` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:348-403` | - |
| PRT-055 | GhtWt cell | `TR_KR_ISU.cs:2985-2987` | `apps/web/lib/purchaseReturnForm.ts:145`, `apps/api/src/modules/purchase/purchaseReturn.ts:559` | NOT-PROVEN | - | Hidden in the installer column setup. |
| PRT-056 | Touch cell (2 decimals) | `TR_KR_ISU.cs:2988-2990` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:348-403` | - |
| PRT-057 | West% cell | `TR_KR_ISU.cs:2991-2993` | `apps/web/lib/purchaseReturnForm.ts:126` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs` (keyboard.enter-walk) | - |
| PRT-058 | Fine cell, can be typed | `TR_KR_ISU.cs:2994-2996`, `TR_KR_ISU.cs:3784-3786` | `apps/web/lib/purchaseReturnForm.ts:145`, `apps/web/app/(app)/txn/purchase-return/page.tsx:798` | SAME | `apps/web/test/purchaseReturnForm.test.ts:163-163` | Shown in the row as text; typed in the extra column Fine Wt. |
| PRT-059 | Rate cell | `TR_KR_ISU.cs:3097-3120` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:468-482` | - |
| PRT-060 | ItAmt cell, can be typed | `TR_KR_ISU.cs:3097-3120`, `TR_KR_ISU.cs:3764` | `apps/web/lib/purchaseReturnForm.ts:129` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-061 | L Type cell (1 letter) | `TR_KR_ISU.cs:3740-3742` | `apps/web/lib/purchaseReturnForm.ts:156`, `apps/web/lib/purchaseReturnForm.ts:511-511` | SAME | `apps/web/test/purchaseReturnForm.test.ts:266-282` | In the extra columns. |
| PRT-062 | L Rate cell | `TR_KR_ISU.cs:3097-3120` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:488-517` | Making/g on the web. |
| PRT-063 | L Amt cell, can be typed | `TR_KR_ISU.cs:3097-3120` | `apps/web/lib/purchaseReturnForm.ts:156`, `apps/api/src/modules/purchase/purchaseReturn.ts:368-368` | SAME | `apps/web/test/purchaseReturnForm.test.ts:285-380` | In the extra columns. |
| PRT-064 | OthAmt cell | `TR_KR_ISU.cs:3097-3120` | `apps/web/lib/purchaseReturnForm.ts:156`, `apps/api/src/modules/purchase/purchaseReturn.ts:518` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | In the extra columns. |
| PRT-065 | NetAmt cell, can be typed | `TR_KR_ISU.cs:3767`, `TR_KR_ISU.cs:4002-4048` | `apps/web/lib/purchaseReturnForm.ts:134` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-066 | Item, name and amounts shown in the grid order of the desktop | `TR_KR_ISU.cs:2952-3120` | `apps/web/lib/purchaseReturnForm.ts:109` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs` (keyboard.enter-walk) | - |
| PRT-067 | Column setup (hide or rename a column per book) | `TR_KR_ISU.cs:3154-3181` | `apps/api/src/modules/purchase/purchaseReturnHelps.ts:37` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs` (keyboard.enter-walk) | - |
| PRT-068 | Total row under the grid (Pcs, weights, Fine, amounts) | `TR_KR_ISU.cs:4078-4127`, `TR_KR_ISU.cs:3189-3203` | `apps/web/lib/purchaseReturnForm.ts:557` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-069 | Enter walks the cells and adds a row at the end | `TR_KR_ISU.cs:3610-3644` | `apps/web/app/(app)/txn/purchase-return/page.tsx:131-141`, `apps/web/components/GridKeyboard.tsx:258-319` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1420-1505` | - |
| PRT-070 | Arrow keys move between cells | `TR_KR_ISU.cs:3268-3303` | `apps/web/components/GridKeyboard.tsx:258-303` | NOT-PROVEN | - | - |
| PRT-071 | Ctrl+D asks "This Row Record will Removed permantley ?" | `TR_KR_ISU.cs:3248-3262` | `apps/web/components/PurchaseReturnGrid.tsx:34` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.keys) | - |
| PRT-072 | Esc: grid to totals, totals to employee, else close | `TR_KR_ISU.cs:5341-5367` | `apps/web/app/(app)/txn/purchase-return/page.tsx:504` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.keys) | - |
| PRT-073 | Delete button (x) and "+ Add line" per row | `TR_KR_ISU.cs:3220-3262` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798-798` | NOT-PROVEN | - | Web extra; no effect on data. |

## Calculation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-074 | Net = Gross - Oth when Gross changes | `TR_KR_ISU.cs:3864-3867` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-075 | Net = Gross - Oth when Oth is typed | `TR_KR_ISU.cs:3869-3871` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-076 | Fine = (Net + Ghat) x (Touch + West) / 100, 3 decimals | `TR_KR_ISU.cs:3889-3914` | `packages/core/src/finePolicy.ts:80-90`, `apps/api/src/modules/purchase/purchaseReturn.ts:368` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:348-403` | - |
| PRT-077 | Fine = Net + Ghat when Touch and West are both 0 | `TR_KR_ISU.cs:3917-3919` | `packages/core/src/finePolicy.ts:80-90` | NOT-PROVEN | - | - |
| PRT-078 | Fine again when Net, Touch or West is changed on a picked tag | `TR_KR_ISU.cs:3889-3914` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-078, 094) | - |
| PRT-079 | ItAmt = Fine x Rate, whole rupee, half to even | `TR_KR_ISU.cs:3956-3958` | `apps/api/src/modules/purchase/purchaseReturn.ts:368-368`, `packages/core/src/purchaseReturnAmount.ts:13-23` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:468-482` | - |
| PRT-080 | ItAmt = Pcs x Rate for rate type P | `TR_KR_ISU.cs:3945-3949` | `packages/core/src/purchaseReturnRow.ts:72` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-080 to 082) | - |
| PRT-081 | ItAmt = Fine x Rate / 10 for rate type 1 | `TR_KR_ISU.cs:3950-3952` | `packages/core/src/purchaseReturnRow.ts:72` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-080 to 082) | - |
| PRT-082 | ItAmt = Fine x Rate / 1000 for rate type K (silver per kg) | `TR_KR_ISU.cs:3953-3955` | `packages/core/src/purchaseReturnRow.ts:72` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-080 to 082) | - |
| PRT-083 | ItAmt is worked out again only when the Rate changes | `TR_KR_ISU.cs:3943-3960` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-083, 094) | - |
| PRT-084 | Typed ItAmt gives Rate back (ITM_RATE_ROF) | `TR_KR_ISU.cs:3982-4000` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `packages/core/test/purchaseReturnRow.test.ts` | Worked back when the cell is typed (desktop-adaptations "Purchase Rtn screen"). |
| PRT-085 | Typed NetAmt with labour: L Amt = Net - Oth - ItAmt | `TR_KR_ISU.cs:4004-4009` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.row-figures) | - |
| PRT-086 | Typed NetAmt with LBR_RATE_GEN Y: L Rate from L Amt | `TR_KR_ISU.cs:4011-4026` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `packages/core/test/purchaseReturnRow.test.ts` | - |
| PRT-087 | Typed NetAmt without labour: ItAmt and Rate from Net | `TR_KR_ISU.cs:4030-4048` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `packages/core/test/purchaseReturnRow.test.ts` | - |
| PRT-088 | Labour type N: (Net + Ghat) x L Rate, whole rupee | `TR_KR_ISU.cs:3969-3971` | `apps/web/lib/purchaseReturnForm.ts:561-573`, `apps/api/src/modules/purchase/purchaseReturn.ts:368` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:746-764` | - |
| PRT-089 | Labour type G: Gross x L Rate, whole rupee | `TR_KR_ISU.cs:3975-3977` | `apps/web/lib/purchaseReturnForm.ts:573-573`, `apps/api/src/modules/purchase/purchaseReturn.ts:368` | SAME | `apps/web/test/purchaseReturnForm.test.ts:285-380` | - |
| PRT-090 | Labour type K: (Net + Ghat) x L Rate / 1000 | `TR_KR_ISU.cs:3972-3974` | `apps/web/lib/purchaseReturnForm.ts:573-573`, `apps/api/src/modules/purchase/purchaseReturn.ts:368` | NOT-PROVEN | - | - |
| PRT-091 | Labour type P: Pcs x L Rate | `TR_KR_ISU.cs:3966-3968` | `apps/web/lib/purchaseReturnForm.ts:573-573`, `apps/api/src/modules/purchase/purchaseReturn.ts:368` | NOT-PROVEN | - | - |
| PRT-092 | Blank L Type with a rate charges on Gross | `TR_KR_ISU.cs:3975-3977` | `packages/core/src/purchaseReturnRow.ts:101` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-092, 105, 169) | - |
| PRT-093 | LBR_WITH_GHT has no effect on this form | `TR_KR_ISU.cs:3969-3974` | `packages/core/src/purchaseReturnRow.ts:101` | SAME | `packages/core/test/purchaseReturnRow.test.ts` | - |
| PRT-094 | Labour again when Gross, Net or Pcs is changed on a picked tag | `TR_KR_ISU.cs:3962-3977` | `packages/core/src/purchaseReturnRow.ts:133` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-083, 094) | - |
| PRT-095 | Row amount = L Amt + Oth Amt + ItAmt | `TR_KR_ISU.cs:4071` | `apps/api/src/modules/purchase/purchaseReturn.ts:368`, `apps/web/lib/purchaseReturnForm.ts:573` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-096 | Import copies the original line's L Type, L Rate and L Amt | `TR_KR_ISU.cs:6887-6889` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import) | - |
| PRT-097 | Import copies Oth Amt | `TR_KR_ISU.cs:6890` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (import) | - |
| PRT-098 | Import copies Rate and ItAmt | `TR_KR_ISU.cs:6891-6892` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (import) | The figures are copied; then only the row the cursor is on (the first) is calculated, as on the desktop. |
| PRT-099 | Import copies the rate type and item type | `TR_KR_ISU.cs:6897-6898` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (import) | - |
| PRT-100 | Import copies Fine | `TR_KR_ISU.cs:6886` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (import) | As above: the first row is calculated, the others keep the copied fine. |
| PRT-101 | Import: Oth = Gross - Net, Bag Wt copied | `TR_KR_ISU.cs:6863-6871` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (import) | - |
| PRT-102 | Import copies item, tag, serial, counter, pieces, gross, net, ghat, touch, west | `TR_KR_ISU.cs:6851-6885`, `TR_KR_ISU.cs:6899` | `apps/web/lib/purchaseReturnForm.ts:414-468` | SAME | `apps/web/test/purchaseReturnForm.test.ts:208-240` | - |
| PRT-103 | Import takes only lines with net above 0 | `TR_KR_ISU.cs:6849` | `apps/web/lib/purchaseReturnForm.ts:423` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (import) | - |
| PRT-259 | Import fills the item name from the item master (V15-03) | `TR_KR_ISU.cs:6820`, `TR_KR_ISU.cs:6853` | `apps/api/src/modules/purchase/purchaseReopen.ts:56-70`, `apps/web/lib/purchaseReturnForm.ts:435` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import-item-name) | - |
| PRT-104 | Import of two or more lines: are rows 2 and on calculated? | `TR_KR_ISU.cs:6900`, `TR_KR_ISU.cs:3850-3913` | `apps/web/lib/purchaseReturnForm.ts:534-574` | WEB-CHANGE | WIN2 D4; `apps/web/test/purchaseReturnForm.test.ts` (PRT-104), `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.purc-bill-import-two-lines) | The desktop saves NET_AMT 0 on every imported line after the first (measured 048/00004); the web calculates every line (desktop-adaptations, Purchase Rtn screen). |
| PRT-105 | Rate decimals of the typed rate (2) | `TR_KR_ISU.cs:3827-3834` | `apps/web/lib/purchaseReturnForm.ts:97` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-092, 105, 169) | - |
| PRT-257 | A hidden cell is blanked when the cursor passes it | `TR_KR_ISU.cs:3673-3700` | `apps/web/lib/purchaseReturnForm.ts:1-400` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (walkHiddenReturnCells) | Money. Corrected: only the hidden GhtWt is blanked by the walk; BagWt stands after NetAmt, where the cursor does not pass, and a tag with a purity keeps its fine. |

## Totals and settlement

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-106 | Net Amt = sum of rows, whole rupee | `TR_KR_ISU.cs:6451` | `packages/core/src/calc.ts:292-303`, `apps/web/app/(app)/txn/purchase-return/page.tsx:218-230` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:468-482` | - |
| PRT-107 | Net Amt row shown in the totals panel | `TR_KR_ISU.cs:5991-6010` | `apps/web/components/PurchaseReturnTotals.tsx:131` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | - |
| PRT-108 | Discount amount typed | `TR_KR_ISU.cs:6174-6184` | `apps/web/app/(app)/txn/purchase-return/page.tsx:703-703`, `apps/api/src/modules/purchase/purchaseReturn.ts:598` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-223` | - |
| PRT-109 | Discount % of labour (typed %) | `TR_KR_ISU.cs:6452-6454` | `apps/web/lib/purchaseReturnForm.ts:577` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | - |
| PRT-110 | Tax row: help on a code not found (name, %) | `TR_KR_ISU.cs:6319-6352` | `apps/web/app/(app)/txn/purchase-return/page.tsx:703-703` | WEB-CHANGE | - | Recorded in desktop-adaptations "Tax row (B113)": a select over the same TAX_MAST rows. |
| PRT-111 | Tax % is read only | `TR_KR_ISU.cs:6165-6167` | `apps/web/app/(app)/txn/purchase-return/page.tsx:703-703` | WEB-CHANGE | - | Recorded in desktop-adaptations "Tax % follows the tax code (B113)". |
| PRT-112 | Tax code 10 proposed on a T book | `TR_KR_ISU.cs:4505-4519` | `apps/web/app/(app)/txn/purchase-return/page.tsx:175-192`, `apps/web/components/PurchaseVoucherHelps.tsx:182-189` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1663-1698` | - |
| PRT-113 | No tax proposed on a book that is not T | `TR_KR_ISU.cs:4505` | `apps/web/app/(app)/txn/purchase-return/page.tsx:175-192` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1704-1754` | - |
| PRT-114 | Blank tax row on a book that is not T becomes TAX FREE, code 00 | `TR_KR_ISU.cs:6366-6373` | `apps/web/app/(app)/txn/purchase-return/page.tsx:703-703` | NOT-PROVEN | - | - |
| PRT-115 | Tax Amt = (Net - Disc) x % / 100, TAX_ROF decimals | `TR_KR_ISU.cs:6456` | `apps/api/src/modules/purchase/purchaseReturn.ts:422` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-115) | - |
| PRT-116 | Tax Amt cell can be typed | `TR_KR_ISU.cs:6174-6184`, `TR_KR_ISU.cs:6456` | `apps/web/app/(app)/txn/purchase-return/page.tsx:703-703` | NOT-PROVEN | - | On the desktop the typed value is replaced by BILL_TOTAL at once, so nothing is lost. |
| PRT-117 | Round-off row (typed) | `TR_KR_ISU.cs:5014`, `TR_KR_ISU.cs:6174-6184` | `apps/api/src/modules/purchase/purchaseReturn.ts:426` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-117, 184, 195) | - |
| PRT-118 | Total Amt = Net - Disc + Tax, whole rupee | `TR_KR_ISU.cs:6457` | `packages/core/src/calc.ts:307-313`, `apps/api/src/modules/purchase/purchaseReturn.ts:607` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:488-517` | - |
| PRT-119 | Cheque amount | `TR_KR_ISU.cs:5018` | `apps/web/components/TenderPanel.tsx:61-64`, `apps/api/src/modules/purchase/purchaseReturn.ts:630` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-223` | - |
| PRT-120 | Cheque number (10 characters) | `TR_KR_ISU.cs:5025`, `TR_KR_ISU.cs:6155-6171` | `apps/web/components/PurchaseReturnTotals.tsx:163` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | - |
| PRT-121 | Cheque bank help: groups 02, 22, 03, 23 (name, code, group) | `TR_KR_ISU.cs:6283-6297` | `apps/api/src/modules/purchase/purchaseReturnHelps.ts:68` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | A select over the same accounts. |
| PRT-122 | Card amount | `TR_KR_ISU.cs:5019` | `apps/web/components/TenderPanel.tsx:65-68`, `apps/api/src/modules/purchase/purchaseReturn.ts:631` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-223` | - |
| PRT-123 | Card account of its own | `TR_KR_ISU.cs:5023`, `TR_KR_ISU.cs:6289-6305` | `apps/web/components/PurchaseReturnTotals.tsx:165` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts` | - |
| PRT-124 | Cash amount | `TR_KR_ISU.cs:5020` | `apps/web/components/TenderPanel.tsx:57-60`, `apps/api/src/modules/purchase/purchaseReturn.ts:629` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-223` | - |
| PRT-125 | Kasar amount | `TR_KR_ISU.cs:5021` | `apps/web/components/TenderPanel.tsx:73-76`, `apps/api/src/modules/purchase/purchaseReturn.ts:632` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-223` | - |
| PRT-126 | Os Amt = Total - Cheque - Card - Cash - Kasar | `TR_KR_ISU.cs:6458` | `apps/web/components/TenderPanel.tsx:24-26`, `apps/api/src/modules/purchase/purchaseReturn.ts:633` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-164` | - |
| PRT-127 | All totals blank when Net is 0 | `TR_KR_ISU.cs:6460-6465` | `packages/core/src/calc.ts:292-326` | NOT-PROVEN | - | - |
| PRT-128 | UPI amount box | `TR_KR_ISU.cs:5991-6102` | `apps/web/components/PurchaseReturnTotals.tsx:61` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs` (refusal.no-upi) | - |
| PRT-129 | Cash A/c box | `TR_KR_ISU.cs:5991-6102` | `apps/web/components/PurchaseReturnTotals.tsx:61` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | No Cash A/c box. |
| PRT-130 | Enter order in the totals (cheque, card, cash, kasar, employee) | `TR_KR_ISU.cs:6381-6418` | `apps/web/components/TenderPanel.tsx:55-97` | NOT-PROVEN | - | Web order is cash, cheque, card, UPI, kasar. |
| PRT-131 | Closing balance labels follow the bill | `TR_KR_ISU.cs:6467-6557` | `apps/web/components/PurchaseReturnHeader.tsx:111` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | - |

## Validation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-132 | Licence expired: "You Cant Save New Entry Because Your lIcence Has been Expired..." | `TR_KR_ISU.cs:4896-4899` | `apps/api/src/modules/shared/saveGuards.ts:22-33` | WEB-CHANGE | - | Recorded in desktop-adaptations "Licence and registration" and plan decision D5; the return writer has no licence check. |
| PRT-133 | Employee mandatory: "Please Select Employee Code and Try......" | `TR_KR_ISU.cs:4901-4905` | `apps/api/src/modules/purchase/purchaseReturn.ts:310-314`, `apps/api/src/modules/shared/saveGuards.ts:23` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:424-444` | - |
| PRT-134 | Company type B refused on a new voucher | `TR_KR_ISU.cs:4907-4911` | `apps/api/src/modules/purchase/purchaseReturn.ts:310-314`, `apps/api/src/modules/shared/saveGuards.ts:26` | SAME | `apps/api/test/saveGuards.routes.db.test.ts:249-258` | - |
| PRT-135 | Voucher date outside the year | `TR_KR_ISU.cs:4914-4918` | `apps/api/src/modules/purchase/purchaseReturn.ts:310-314`, `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:259-263` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:587-594` | - |
| PRT-136 | Date on or before the lock date is refused | `TR_KR_ISU.cs:4920-4924` | `apps/api/src/modules/posting/posting.ts:480-499`, `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:264-267` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:557-585` | - |
| PRT-137 | Lock date message "You Cant Save and Delete This Voucher Becouse Lock Date is = ..." | `TR_KR_ISU.cs:4922` | `apps/api/src/modules/posting/posting.ts:374-385` | NOT-PROVEN | - | - |
| PRT-138 | Blank party: "Please Insert Party and try" | `TR_KR_ISU.cs:4932-4937` | `apps/api/src/modules/purchase/purchaseReturn.ts:291` | NOT-PROVEN | - | - |
| PRT-139 | Blank voucher number: "Please Insert VchNo and try" | `TR_KR_ISU.cs:4939-4943` | `apps/api/src/modules/purchase/purchaseReturn.ts:315` | NOT-PROVEN | - | Cannot happen on the web; the server numbers the voucher. |
| PRT-140 | Negative loose stock with NEGATIVE_STK_SALE N | `TR_KR_ISU.cs:3859-3862` | `apps/api/src/modules/purchase/purchaseReturn.ts:348-355`, `apps/api/src/modules/purchase/purchaseBookRules.ts:180-210` | WEB-CHANGE | `apps/api/test/purchaseWpT1.routes.db.test.ts:457-472` | LITE-FINISH-PLAN row B15 (closed): the same text and rule, but the save is refused; the desktop only warns at the cell and still saves. |
| PRT-141 | Save with an empty grid | `TR_KR_ISU.cs:4978`, `TR_KR_ISU.cs:5090` | `apps/api/src/modules/purchase/purchaseReturn.ts:292` | WEB-CHANGE | - | desktop-adaptations "Purchase Rtn screen". |
| PRT-142 | Row without item code is skipped | `TR_KR_ISU.cs:5090` | `apps/web/app/(app)/txn/purchase-return/page.tsx:457` | NOT-PROVEN | - | - |
| PRT-143 | Row kept when Net + NetAmt is not 0 | `TR_KR_ISU.cs:5090` | `apps/web/lib/purchaseReturnForm.ts:530` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.party-labels) | The web also names a row it leaves out. |
| PRT-144 | Return against an original: supplier must match | `TR_KR_ISU.cs:4932-4943` | `apps/api/src/modules/purchase/purchaseReturn.ts:178` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-144, 145) | The supplier is no longer compared. |
| PRT-145 | Return against an original: every tag must be on that purchase | `TR_KR_ISU.cs:3312-3400` | `apps/api/src/modules/purchase/purchaseReturn.ts:178` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-144, 145) | Tags are taken from live stock. |
| PRT-146 | Cheque or card amount without its account | `TR_KR_ISU.cs:4896-4943` | `apps/api/src/modules/purchase/purchaseReturn.ts:478-481` | WEB-CHANGE | - | desktop-adaptations "Purchase Rtn screen". |
| PRT-147 | Item group without a purchase account | `Ac_Ledr.cs:518-528` | `apps/api/src/modules/purchase/purchaseReturn.ts:400-404` | WEB-CHANGE | - | desktop-adaptations "Purchase Rtn screen". |
| PRT-148 | Inter-state choice must match the supplier's GST type | `TR_KR_ISU.cs:5032-5047` | `apps/web/app/(app)/txn/purchase-return/page.tsx:707` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs` (create.interstate-igst) | Read only, from the supplier. |

## Save writes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-149 | PR_DATA key, party, date, hidden number, user | `TR_KR_ISU.cs:4996-5007`, `TR_KR_ISU.cs:5066` | `apps/api/src/modules/purchase/purchaseReturn.ts:586-610` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:348-363` | - |
| PRT-150 | PR_DATA.BILL_NO = Ref No as typed | `TR_KR_ISU.cs:5004` | `apps/api/src/modules/purchase/purchaseReturn.ts:588` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:746-770` | - |
| PRT-151 | PR_DATA.BILL_NO when Ref No is blank | `TR_KR_ISU.cs:5004` | `apps/api/src/modules/purchase/purchaseReturn.ts:588` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-014, 019, 120, 151) | - |
| PRT-152 | PR_DATA NET, DISC, TAX, TOT amounts | `TR_KR_ISU.cs:5008-5015` | `apps/api/src/modules/purchase/purchaseReturn.ts:596-607` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-153 | PR_DATA.DISC_PRC | `TR_KR_ISU.cs:5009` | `apps/api/src/modules/purchase/purchaseReturn.ts:597` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.totals) | - |
| PRT-154 | PR_DATA.TAX_CODE, TAX_PRC | `TR_KR_ISU.cs:5011-5012` | `apps/api/src/modules/purchase/purchaseReturn.ts:599-601` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:474-492` | - |
| PRT-155 | PR_DATA.LBR_AMT, OTH_AMT | `TR_KR_ISU.cs:5016-5017` | `apps/api/src/modules/purchase/purchaseReturn.ts:626-628` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-164` | - |
| PRT-156 | PR_DATA CHQ, CARD, CASH, KASAR amounts and BILL_OS | `TR_KR_ISU.cs:5018-5022` | `apps/api/src/modules/purchase/purchaseReturn.ts:629-633` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-223` | - |
| PRT-157 | PR_DATA.CARD_AC, BANK_AC | `TR_KR_ISU.cs:5023-5024` | `apps/api/src/modules/purchase/purchaseReturn.ts:634-635` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-164` | - |
| PRT-158 | PR_DATA IGST full; SGST and CGST half each, not rounded | `TR_KR_ISU.cs:5033-5052` | `packages/core/src/calc.ts:243-259`, `apps/api/src/modules/purchase/purchaseReturn.ts:603-605` | SAME | `apps/api/test/purchaseReturnWp29.routes.db.test.ts:234-250` | - |
| PRT-159 | PR_DATA.AC_GST_TYPE | `TR_KR_ISU.cs:5032` | `apps/api/src/modules/purchase/purchaseReturn.ts:600` | NOT-PROVEN | - | - |
| PRT-160 | PR_DATA.EMP_CODE, VCH_DESC | `TR_KR_ISU.cs:5054-5055` | `apps/api/src/modules/purchase/purchaseReturn.ts:611-614` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:436-441` | - |
| PRT-161 | PR_DATA.VCH_TIME | `TR_KR_ISU.cs:5056` | `apps/api/src/modules/purchase/purchaseReturn.ts:610` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:522-554` | - |
| PRT-162 | PR_DATA.MOBILE | `TR_KR_ISU.cs:5031` | `apps/api/src/modules/purchase/purchaseReturn.ts:612-613` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:736-737` | - |
| PRT-163 | PR_DATA original bill: SL_BILL_LC, YRCD, DBCD, NO | `TR_KR_ISU.cs:5069-5074` | `apps/api/src/modules/purchase/purchaseReturn.ts:589-592` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:418-428` | Without an original the desktop stores the location code, the web null. |
| PRT-164 | PR_DATA.DATA_TRFR, RE_TRFR, USER_UPDATE, USER_DELETE | `TR_KR_ISU.cs:5057-5068` | `apps/api/src/modules/purchase/purchaseReturn.ts:586-621` | NOT-PROVEN | - | Not named by the return writer. |
| PRT-165 | TEMP_BOOK_DATA hidden number row | `TR_KR_ISU.cs:4980-4992` | `apps/api/src/modules/purchase/purchaseReturn.ts:809-815` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:522-554` | - |
| PRT-166 | PR_DETL weights, touch, west, fine | `TR_KR_ISU.cs:5118-5128` | `apps/api/src/modules/purchase/purchaseReturn.ts:507-512` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:348-403` | - |
| PRT-167 | PR_DETL rate and amounts (ITM_AMT, LBR_AMT, OTH_AMT, NET_AMT, TOT_AMT) | `TR_KR_ISU.cs:5140-5149` | `apps/api/src/modules/purchase/purchaseReturn.ts:515-519` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:683-759` | - |
| PRT-168 | PR_DETL.TAX_PRC 0 | `TR_KR_ISU.cs:5148` | `apps/api/src/modules/purchase/purchaseReturn.ts:521` | SAME | `apps/api/test/purchaseReturnWp29.routes.db.test.ts:310-327` | - |
| PRT-169 | PR_DETL.LBR_PRC and ITM_MRP are always 0 | `TR_KR_ISU.cs:5139`, `TR_KR_ISU.cs:5146` | `apps/api/src/modules/purchase/purchaseReturn.ts:561` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-092, 105, 169) | - |
| PRT-170 | PR_DETL ENTRY_TYPE P, INOUT_TYPE, IT_DESC, IT_TYPE, RATE_TYPE, WITH_STOCK Y | `TR_KR_ISU.cs:5100-5103`, `TR_KR_ISU.cs:5129`, `TR_KR_ISU.cs:5151-5154` | `apps/api/src/modules/purchase/purchaseReturn.ts:495-498`, `apps/api/src/modules/purchase/purchaseReturn.ts:536-579` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:694-713` | - |
| PRT-171 | PR_DETL.TAG_NO N for a loose row | `TR_KR_ISU.cs:5107-5113` | `apps/api/src/modules/purchase/purchaseReturn.ts:505` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:389-392` | - |
| PRT-172 | PR_DETL.VCH_SRNO of the tag | `TR_KR_ISU.cs:5150` | `apps/api/src/modules/purchase/purchaseReturn.ts:506` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:374-388` | - |
| PRT-173 | PR_DETL.TBL_CODE, DESIGN_NO | `TR_KR_ISU.cs:5116-5117` | `apps/api/src/modules/purchase/purchaseReturn.ts:547-550` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:746-765` | - |
| PRT-174 | AC_DATA 01 party Dr TOT_AMT | `Ac_Ledr.cs:481-517` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:177-182` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-175 | AC_DATA SR+10 group PURC_AC Cr line NET_AMT (A book) | `Ac_Ledr.cs:518-519` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:183-195` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-176 | AC_DATA 11 book account Cr NET_AMT (G or S book, PURC_WITH_LBR Y) | `Ac_Ledr.cs:522` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:196-198` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:270-278` | - |
| PRT-177 | AC_DATA 12 and 13 metal and labour split (PURC_WITH_LBR N) | `Ac_Ledr.cs:527-530` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:199-204` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:280-286` | - |
| PRT-178 | AC_DATA 14 tax account Cr TAX_AMT | `Ac_Ledr.cs:532-533` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:205-206` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-179 | AC_DATA 15 TCS | `Ac_Ledr.cs:534-535` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:207-208` | NOT-PROVEN | - | This form never sets a TCS amount, on either side. |
| PRT-180 | AC_DATA 16 and 17 cheque pair | `Ac_Ledr.cs:536-539` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:222` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-181 | AC_DATA 18 and 19 card pair | `Ac_Ledr.cs:540-543` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:223` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-182 | AC_DATA 20 and 21 cash pair | `Ac_Ledr.cs:544-547` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:224` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-183 | AC_DATA 22 and 23 kasar pair | `Ac_Ledr.cs:548-551` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:225` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-184 | AC_DATA 24 round-off | `Ac_Ledr.cs:552-553` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:226-234`, `apps/api/src/modules/purchase/purchaseReturn.ts:606` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-117, 184, 195) | - |
| PRT-185 | AC_DATA SR+26 fine leg for a row with fine and no amount | `Ac_Ledr.cs:556-557` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:235-249` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:160-207` | - |
| PRT-186 | AC_DATA SR+27 mirror leg with TRAD_FINE Y | `Ac_Ledr.cs:558-561` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:250-258` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:294-307` | - |
| PRT-187 | Discount is not posted to the ledger (voucher short by the discount) | `Ac_Ledr.cs:481-561` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:270-281` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:208-211` | - |
| PRT-188 | ROJ_MEL_DATA 01 item rows | `Ac_Rojmel.cs:765-773` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:322-349` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-223` | - |
| PRT-189 | ROJ_MEL_DATA 02 labour row (PURC_WITH_LBR N) | `Ac_Rojmel.cs:774` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:369-370` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:287-291` | - |
| PRT-190 | ROJ_MEL_DATA 03 tax | `Ac_Rojmel.cs:777-778` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:372` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-223` | - |
| PRT-191 | ROJ_MEL_DATA 05 outstanding | `Ac_Rojmel.cs:781-782` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:374` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-223` | - |
| PRT-192 | ROJ_MEL_DATA 06 and 07 cheque and card | `Ac_Rojmel.cs:783-786` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:375-376` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-223` | - |
| PRT-193 | ROJ_MEL_DATA 08 kasar with name KSR - party | `Ac_Rojmel.cs:787-788` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:378` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-228` | - |
| PRT-194 | ROJ_MEL_DATA 09 discount | `Ac_Rojmel.cs:789-790` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:379` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-223` | - |
| PRT-195 | ROJ_MEL_DATA 10 round-off | `Ac_Rojmel.cs:791-792` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:380-389` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-117, 184, 195) | - |
| PRT-196 | ROJ_MEL_DATA 11 metal rows | `Ac_Rojmel.cs:793-794` | `apps/api/src/modules/purchase/purchaseReturnPosting.ts:390-410` | SAME | `apps/api/test/purchaseReturnLedger.db.test.ts:213-233` | - |
| PRT-197 | TAX_DATA only on a T book, SGST and CGST or IGST rows, sign + | `Ac_Tax.cs:240-247` | `apps/api/src/modules/purchase/purchaseReturn.ts:672-701`, `apps/api/src/modules/shared/taxDataRows.ts:39-64` | SAME | `apps/api/test/taxDataComponents.routes.db.test.ts:227-264` | - |
| PRT-198 | TAX_DATA rows when the tax is 0 on a T book | `Ac_Tax.cs:242-246` | `apps/api/src/modules/purchase/purchaseReturn.ts:692` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-198) | Written for a code that has component rows (TAX_MAST SR_NO 1 to 3); TAX FREE 00 has none and gets no row on either side. |
| PRT-199 | MAIN_STOCK row per line, sign -, KR columns | `Ac_Stock.cs:316-323` | `apps/api/src/modules/purchase/purchaseReturn.ts:702-750` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:714-735` | - |
| PRT-200 | DM_DATA row for items with other-detail posting Y | `Ac_Stock.cs:747-750` | `apps/api/src/modules/purchase/purchaseReturn.ts:752-788` | NOT-PROVEN | - | - |
| PRT-201 | DM_DATA.TBL_CODE from PR_DETL | `Ac_Stock.cs:747-750` | `apps/api/src/modules/purchase/purchaseReturn.ts:784` | NOT-PROVEN | - | Copies PR_DETL.TBL_CODE. |
| PRT-202 | REMARK_DATA row with the Vch Desc | `TR_KR_ISU.cs:5235`, `Ac_Tax.cs:534-760` | `apps/api/src/modules/purchase/purchaseReturn.ts:793` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-202) | - |
| PRT-203 | Message for the party after save (text prepared) | `TR_KR_ISU.cs:5170-5178` | `apps/web/app/(app)/txn/purchase-return/page.tsx:472-492` | NOT-PROVEN | - | The text is prepared but no send routine is called from Save in Lite, so nothing is sent on either side. |
| PRT-204 | Form clears and prints after save | `TR_KR_ISU.cs:5242-5251` | `apps/web/app/(app)/txn/purchase-return/page.tsx:475-492` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1044-1077` | Print shows in the page (desktop-adaptations "After the save (B122)"). |

## Edit and delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-205 | Reopen shows every stored field | `TR_KR_ISU.cs:4554-4836` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:107` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-205, 207) | - |
| PRT-206 | Save of a reopened voucher without changes keeps the rows | `TR_KR_ISU.cs:4975-5227` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:235-289` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:418-460` | Proven for a line of labour type N and a loose line. |
| PRT-207 | Save of a reopened line of labour type G or K | `TR_KR_ISU.cs:5140-5142` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:107` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-205, 207) | - |
| PRT-208 | Edit of L Rate on a reopened type G line | `TR_KR_ISU.cs:3962-3977` | `packages/core/src/purchaseReturnRow.ts:101` | SAME | `apps/web/test/purchaseReturnForm.test.ts` (PRT-205, 207) | - |
| PRT-209 | Edit rewrites ledger, day book, tax, stock and diamond rows under the same number | `TR_KR_ISU.cs:5179-5227` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:269-288` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:462-520` | - |
| PRT-210 | Edit keeps number, hidden number, creator and time of day | `TR_KR_ISU.cs:4597-4640`, `TR_KR_ISU.cs:5056`, `TR_KR_ISU.cs:5066` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:279-286` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:522-554` | - |
| PRT-211 | Edit to another date moves every row | `TR_KR_ISU.cs:5003`, `TR_KR_ISU.cs:5097` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:255-267` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:522-554` | - |
| PRT-212 | Edit of a voucher whose stored date is locked | `TR_KR_ISU.cs:4920-4924` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:264-267` | WEB-CHANGE | - | desktop-adaptations "Purchase Rtn screen". |
| PRT-213 | Dropping a tag row on edit puts the tag back in stock | `TR_KR_ISU.cs:5213-5226` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:269-278` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:635-664` | - |
| PRT-214 | Two users on one voucher | `TR_KR_ISU.cs:4975-4977` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:247-253` | SAME | `apps/api/test/purchaseReturnWp29.routes.db.test.ts:347-378` | Web refuses a stale save; on the desktop the last save wins. |
| PRT-215 | Delete question and "Delete Success." | `TR_KR_ISU.cs:5313`, `TR_KR_ISU.cs:5330` | `apps/web/app/(app)/txn/purchase-return/page.tsx:353-374` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1933-1953` | - |
| PRT-216 | Delete refused on a locked date | `TR_KR_ISU.cs:5305-5307` | `apps/api/src/modules/posting/posting.ts:832-844` | NOT-PROVEN | - | - |
| PRT-217 | Delete removes PR, AC, day book, tax, stock, diamond and hidden number rows | `TR_KR_ISU.cs:5317-5329` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:333-375` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:666-708` | - |
| PRT-218 | Delete puts the tag back in stock | `TR_KR_ISU.cs:5319` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:325`, `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:375` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:709` | - |
| PRT-219 | DELETE_DATA: one row for each voucher line | `TR_KR_ISU.cs:5315` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:326` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-219, 220) | - |
| PRT-220 | DELETE_DATA party, amount, fine, weight, time and description | `TR_KR_ISU.cs:5315` | `apps/api/src/modules/purchase/purchaseReturnLifecycle.ts:326` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-219, 220) | - |
| PRT-221 | Delete button on the action bar | `TR_KR_ISU.cs:2316-2370` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798`, `apps/web/components/ActionBar.tsx:79-91` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1104-1144` | Web shows Delete only when a voucher is open. |

## Numbering, rights and navigation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-222 | Next number = highest in the book and year + 1, five digits | `TR_KR_ISU.cs:4527-4538` | `apps/web/lib/useSaleNextNumber.ts:40-93`, `apps/api/src/modules/purchase/purchaseReturn.ts:315` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:609-652` | - |
| PRT-223 | Number taken meanwhile: "Current Voucher No has been changd New Voucher No is" | `TR_KR_ISU.cs:4949-4960` | `apps/web/app/(app)/txn/purchase-return/page.tsx:483` | NOT-PROVEN | - | The desktop text is shown after the save; no test takes the number meanwhile. |
| PRT-224 | Hidden number = highest in TEMP_BOOK_DATA + 1 | `TR_KR_ISU.cs:4539-4547`, `TR_KR_ISU.cs:4963-4971` | `apps/api/src/modules/purchase/purchaseReturn.ts:317-322` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:363` | - |
| PRT-225 | Double click on Voucher No unlocks it to type an own number | `TR_KR_ISU.cs:5629-5631` | `apps/web/app/(app)/txn/purchase-return/page.tsx:542-553` | WEB-CHANGE | - | desktop-adaptations "Purchase Rtn screen". |
| PRT-226 | F1 on Voucher No or the F1 button: list of saved vouchers | `TR_KR_ISU.cs:5598-5624`, `TR_KR_ISU.cs:5648-5650` | `apps/web/app/(app)/txn/purchase-return/page.tsx:856-869`, `apps/web/components/VoucherList.tsx:155-200` | WEB-CHANGE | - | The Recent vouchers panel stands for this list; WIN2-QA-1 (QA-Q2, Purchase Rtn) calls it a recorded adaptation. |
| PRT-227 | List columns Ref No, Vch Desc, User, Gross weight | `TR_KR_ISU.cs:5601-5610` | `apps/web/components/VoucherHelp.tsx:80-123`; `apps/api/src/modules/vouchers/voucherHelp.ts:47-85` | SAME | `apps/api/test/salesOrderLineAmounts.db.test.ts` (SOR-252: every layout reads its table) | The help window with the desktop columns. The party name comes from AC_MAST, as in the desktop query. |
| PRT-228 | "<" button: previous voucher (skips up to 10 gaps) | `TR_KR_ISU.cs:5699-5724` | `apps/web/app/(app)/txn/purchase-return/page.tsx:551` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.keys) | - |
| PRT-229 | ">" button and "Last Record..." | `TR_KR_ISU.cs:5728-5756` | `apps/web/app/(app)/txn/purchase-return/page.tsx:551` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.keys) | - |
| PRT-230 | Up and Down keys on Voucher No step through vouchers | `TR_KR_ISU.cs:5652-5658` | `apps/web/app/(app)/txn/purchase-return/page.tsx:343` | NOT-PROVEN | - | The buttons send the same keys. |
| PRT-231 | Double click on the book name shows the hidden number | `TR_KR_ISU.cs:5986-5988` | `apps/web/app/(app)/txn/purchase-return/page.tsx:525` | SAME | `apps/web/test/features/modules/purchaseReturnForm.mjs` (form.keys) | - |
| PRT-232 | Open from a report (zoom) | `TR_KR_ISU.cs:5568-5576` | `apps/web/app/(app)/txn/purchase-return/page.tsx:264-264` | NOT-PROVEN | - | - |
| PRT-233 | Save after a zoom closes the form without printing | `TR_KR_ISU.cs:5236-5240` | `apps/web/app/(app)/txn/purchase-return/page.tsx:480` | NOT-PROVEN | - | - |
| PRT-234 | Edit right | `TR_KR_ISU.cs:4926-4930` | `apps/api/src/routes/purchaseReturn.ts:61-62` | SAME | `apps/api/test/purchaseReturnEdit.routes.db.test.ts:596-597` | - |
| PRT-235 | Edit right given for one voucher (USER_UPDATE Y) | `TR_KR_ISU.cs:4926` | `apps/api/src/routes/purchaseReturn.ts:61-62` | WEB-CHANGE | - | desktop-adaptations "Purchase Rtn screen". |
| PRT-236 | Delete right | `TR_KR_ISU.cs:5309-5311` | `apps/api/src/routes/purchaseReturn.ts:141-142` | NOT-PROVEN | - | - |
| PRT-237 | View and print rights | `TR_KR_ISU.cs:4173-4180`, `TR_KR_ISU.cs:5376-5379` | `apps/api/src/routes/purchaseReturn.ts:91-98`, `apps/web/app/(app)/txn/purchase-return/page.tsx:418-421` | SAME | `apps/api/test/purchaseReturnWp29.routes.db.test.ts:291-308` | - |
| PRT-238 | Cancel clears the form | `TR_KR_ISU.cs:5551-5559` | `apps/web/app/(app)/txn/purchase-return/page.tsx:234-262`, `apps/web/app/(app)/txn/purchase-return/page.tsx:798` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1104-1113` | - |
| PRT-239 | Exit | `TR_KR_ISU.cs:2316-2370` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798` | NOT-PROVEN | - | - |
| PRT-240 | Alt keys for Print, Save, Cancel, Delete, Exit | `TR_KR_ISU.cs:2316-2370` | `apps/web/components/ActionBar.tsx:41-98` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1389-1417` | Alt+S is the one tested. |

## Print and share

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PRT-241 | Print button prints the open voucher | `TR_KR_ISU.cs:5372-5491` | `apps/web/app/(app)/txn/purchase-return/page.tsx:798`, `apps/web/app/(app)/txn/purchase-return/page.tsx:416-430` | SAME | `apps/api/test/purchaseReturnWp29.routes.db.test.ts:263-290` | - |
| PRT-242 | Print right message "You Have No Print Rights....." | `TR_KR_ISU.cs:5376-5379` | `apps/web/app/(app)/txn/purchase-return/page.tsx:416-421` | NOT-PROVEN | - | - |
| PRT-243 | Print options window (preview or printer, copies) | `TR_KR_ISU.cs:5385-5388` | `apps/web/app/(app)/txn/purchase-return/page.tsx:846-855` | WEB-CHANGE | - | Recorded in desktop-adaptations "After the save (B122)": the browser print replaces the local printer choice. |
| PRT-244 | Layout by book type: T prints the GST bill, others PrRtnBill | `TR_KR_ISU.cs:5446-5454` | `apps/api/src/routes/purchaseReturn.ts:113-139` | SAME | `apps/web/test/features/modules/purchaseReturn.mjs:1147-1208` | - |
| PRT-245 | PrRtnBill columns, tax, total, received, kasar, outstanding | `TR_KR_ISU.cs:5453` | `apps/api/src/modules/documents/purchaseReturnBill.ts:145-221` | SAME | `apps/api/test/purchaseReturnBill.test.ts:46-62` | - |
| PRT-246 | PrRtnBill opening and closing money, gold and silver | `TR_KR_ISU.cs:5457-5462` | `apps/api/src/modules/documents/purchaseReturnBill.ts:38-75` | SAME | `apps/api/test/purchaseReturnBill.test.ts:56-62` | - |
| PRT-247 | Silver balance decimals 0.00 unless SILVER_THREE_DIGIT is Y | `TR_KR_ISU.cs:5461-5462` | `apps/api/src/modules/documents/purchaseReturnBill.ts:150` | SAME | `apps/api/test/purchaseReturnBill.test.ts` (PRT-247) | - |
| PRT-248 | GST bill: item, HSN, pieces, weights, rate, taxable, tax | `TR_KR_ISU.cs:5448` | `apps/api/src/modules/documents/docChrome.ts:263-314` | SAME | `apps/api/test/purchaseReturnWp29.routes.db.test.ts:234-261` | - |
| PRT-249 | GST bill: payments (cash, card, cheque with bank and number), kasar, Bill Outstanding | `TR_KR_ISU.cs:5448` | `apps/api/src/modules/documents/docChrome.ts:322` | SAME | `apps/api/test/purchaseReturnBill.test.ts` (PRT-249, 250, 252) | - |
| PRT-250 | GST bill: Vch Desc | `TR_KR_ISU.cs:5448` | `apps/api/src/modules/documents/docChrome.ts:322` | SAME | `apps/api/test/purchaseReturnBill.test.ts` (PRT-249, 250, 252) | - |
| PRT-251 | GST bill: opening and closing balances | `TR_KR_ISU.cs:5457-5462` | `apps/api/src/modules/documents/docChrome.ts:355-398` | NOT-PROVEN | - | The layout hides them (OsPrint is the constant N). |
| PRT-252 | GST bill: Amount and Other Charges columns | `TR_KR_ISU.cs:5448` | `apps/api/src/modules/documents/docChrome.ts:322` | SAME | `apps/api/test/purchaseReturnBill.test.ts` (PRT-249, 250, 252) | - |
| PRT-253 | GST bill: value printed as Net Amount | `TR_KR_ISU.cs:5448` | `apps/api/src/modules/documents/docChrome.ts:378` | NOT-PROVEN | - | Same figure, labelled Taxable Value. |
| PRT-254 | Copies: Original, Duplicate, Triplicate captions | `TR_KR_ISU.cs:5463-5481` | `apps/api/src/routes/purchaseReturn.ts:101` | SAME | `apps/api/test/purchaseReturnFigures.routes.db.test.ts` (PRT-254) | - |
| PRT-255 | Duplicate mark on a second print (DUP_PRINT) | `TR_KR_ISU.cs:5381-5383` | `apps/api/src/modules/purchase/purchaseReturnHelps.ts:61` | NOT-PROVEN | - | DUP_PRINT ticks Duplicate in the print menu; no test sets it. No Lite menu opens the Setting forms. |
| PRT-256 | Print through UT_REPORT when CRYSTAL_RPT is N | `TR_KR_ISU.cs:5390-5421` | `apps/api/src/routes/purchaseReturn.ts:97-139` | NOT-PROVEN | - | Same layouts through another viewer. |

## Unreachable in Lite

About 60 branches were skipped: the karigar issue and metal issue book branches of the same form (their columns 16-22, KR_ISU ledger, day book and stock routines, consignment and melting writes, KrIsuBill prints), the UAE ledger, tax and print branches, comparisons with single customer serial numbers, the Enterprise branch box, and the A and E edition helps. The WhatsApp report routines (5494-5548) and the hidden WhatsApp check box are never called from Save in Lite.
