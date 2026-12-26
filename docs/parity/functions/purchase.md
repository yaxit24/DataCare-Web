# Purchase

Desktop form `TR_PURC` opened with a book whose `MAIN_BOOK` is `PURCHASE` (installer books 035 to 039 plain, 041 to 044 tax and URD; 040, 045 and 100 are not in use). Web screen `/txn/purchase`, routes `/purchases` (create, read, edit, delete, print, entry-helps, next-tag-no). Desktop lines are from the NextDm source; the same form also serves Karigar Receipt, Old Item Sales and Purchase Quotation, whose branches are only counted at the end. "More fields" means the web's folded boxes under each item line, and "standard Lite layout" means the installer's column setup.

## Open and header

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-001 | Menu rights: refuses to open without a Purchase right | `MDI_FORM.cs:7772-7796` | `apps/api/src/modules/rbac/routePolicy.ts:363-371` | NOT-PROVEN | `apps/web/test/features/modules/purchaseInvoice.mjs:1880-1913` | The web case proves a clerk is refused the menu, but the message "You Have No Rights....." was not matched on the menu itself. |
| PUR-002 | Book help lists only PURCHASE family books of the company | `DC_Main.cs:1477` | `apps/web/app/(app)/txn/purchase/page.tsx:606-619` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:556-576` | - |
| PUR-003 | Choosing another family's book is refused by the server | `MDI_FORM.cs:7772-7796` | `apps/api/src/modules/purchase/purchase.ts:2215-2217` | SAME | `apps/api/test/purchaseResiduals.wp28.routes.db.test.ts:503` | - |
| PUR-004 | New voucher opens in Add mode with today's date | `TR_PURC.cs:11511-11727` | `apps/web/app/(app)/txn/purchase/page.tsx:230-257` | NOT-PROVEN | - | Same in code; the opened case checks only the next number. |
| PUR-005 | Vch No box is read-only until the operator enters it to search | `TR_PURC.cs:4181-4185` | `apps/web/app/(app)/txn/purchase/page.tsx:596` | SAME | `apps/web/test/features/modules/purchaseTagOrder.mjs` `desk.one-number-stones-party-and-no-upi` | One box, locked until a double click. |
| PUR-006 | Date box | `TR_PURC.cs:4200-4210` | `apps/web/components/VoucherChrome.tsx:213-223` | NOT-PROVEN | - | Same in code; no Purchase case types a date and saves it. |
| PUR-007 | Weekday shown beside the date | `TR_PURC.cs:4191` | `apps/web/components/VoucherChrome.tsx:203-212` | NOT-PROVEN | - | The web shows it in the Date caption; no Purchase case reads it. |
| PUR-008 | Voucher time shown beside the date | `TR_PURC.cs:4200` | `apps/web/app/(app)/txn/purchase/page.tsx:753` | NOT-PROVEN | - | The stored time of a reopened bill shows beside the date; no Purchase case reads it. |
| PUR-009 | Ref No (supplier bill number) saved | `TR_PURC.cs:4566-4574` | `apps/web/app/(app)/txn/purchase/page.tsx:606-660` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:590` | - |
| PUR-010 | Ref No limited to 20 characters | `TR_PURC.cs:4566-4574` | `apps/web/app/(app)/txn/purchase/page.tsx:606-660` | NOT-PROVEN | - | No length limit was seen in the box; a longer value was not tried. |
| PUR-011 | Party Code: Enter looks up the exact typed code | `TR_PURC.cs:14202-14230` | `apps/web/app/(app)/txn/purchase/page.tsx:633-660` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:578-615` | - |
| PUR-012 | Party Code: blank or unknown opens the account help | `TR_PURC.cs:14202-14260` | `apps/web/app/(app)/txn/purchase/page.tsx:633-660` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:617-656` | - |
| PUR-013 | Party Code: Enter goes to the ItCode of line 1 | `TR_PURC.cs:14375-14381` | `apps/web/app/(app)/txn/purchase/page.tsx:640-656` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:676-705` | - |
| PUR-014 | Party Code: create a new account from the box | `TR_PURC.cs:14255-14267` | `apps/web/components/NewAccountDialog.tsx:20-60` | SAME | `apps/web/test/features/modules/formHelpCases.mjs` (help.new-account-from-every-form) | F1 in the help opens New Account with the form's group; the saved code and name come back to the box. Group 05, and 20 on the URD books 043 and 044. |
| PUR-015 | Party Code: double-click shows the supplier's details with an Update button | `TR_PURC.cs:16389-16407` | `apps/web/app/(app)/txn/purchase/page.tsx:908` | SAME | `apps/web/test/features/modules/purchaseTagOrder.mjs` `desk.one-number-stones-party-and-no-upi` | A double click in the supplier box shows Update, which opens the supplier's account in a new tab. |
| PUR-016 | Party GST type sets local or inter-state tax | `TR_PURC.cs:14295` | `apps/web/app/(app)/txn/purchase/page.tsx:656-658` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1172-1203` | - |
| PUR-017 | Party opening balances (amount, gold, silver) shown on picking | `TR_PURC.cs:14319-14362` | `apps/web/components/PurchasePanels.tsx:130` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:86` | - |
| PUR-018 | Closing balances shown live with the bill | `TR_PURC.cs:15149-15242` | `apps/web/components/PurchasePanels.tsx:165` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:86` | - |
| PUR-019 | Party Name locked, editable only for cash party 00050 | `TR_PURC.cs:15273-15277` | `apps/web/app/(app)/txn/purchase/page.tsx:854` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:37` | - |
| PUR-020 | Typed party name saved on the bill | `TR_PURC.cs:12571` | `apps/api/src/modules/purchase/purchase.ts:991` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:142` | - |
| PUR-021 | Cash purchase default party 00050 on a new bill | `TR_PURC.cs:11590-11596` | `apps/web/app/(app)/txn/purchase/page.tsx:413` | NOT-PROVEN | - | Only with CASH_PURC_AC Y; the installer value is N. Every company now has the account (seedCompany.ts, migration 20261222150000). |
| PUR-022 | Books 037 and 038 always start with party 00050 | `TR_PURC.cs:11597-11604` | `apps/web/app/(app)/txn/purchase/page.tsx:413` | NOT-PROVEN | - | Read in code; the browser company has no book 037 or 038 in use. Every company now has the account (seedCompany.ts, migration 20261222150000). |
| PUR-023 | Address question for a party without an address | `TR_PURC.cs:15267-15310` | `apps/web/app/(app)/txn/purchase/page.tsx:860` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:37` | The desktop asks on every Enter in the name box, whether or not the party has an address. |
| PUR-024 | Address, city and mobile saved on the bill | `TR_PURC.cs:12616-12621` | `apps/api/src/modules/purchase/purchase.ts:1091-1098` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1127` | - |
| PUR-025 | Employee help with F1 and Enter | `TR_PURC.cs:14384-14427` | `apps/web/app/(app)/txn/purchase/page.tsx:670-677` | NOT-PROVEN | `apps/api/test/purchaseWpT1.routes.db.test.ts:361` | The save of the employee is tested; the help list columns were not. |
| PUR-026 | Employee proposed from the user when that setting is on | `TR_PURC.cs:11697-11701` | `apps/web/app/(app)/txn/purchase/page.tsx:282-286` | NOT-PROVEN | `apps/api/test/purchaseWpT1.routes.db.test.ts:392` | The case switches the setting on for Purchase Rtn, not for Purchase. |
| PUR-027 | Narration saved | `TR_PURC.cs:12645` | `apps/web/app/(app)/txn/purchase/page.tsx:678` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2745-2826` | - |
| PUR-028 | Narration F1 help | `TR_PURC.cs:14428-14451` | `apps/web/components/PurchaseVoucherHelps.tsx:80-148` | WEB-CHANGE | `apps/web/test/features/modules/purchaseUiLeftovers.mjs:63-113` | The desktop opens it only in Enterprise. The web keeps it for all (desktop-adaptations, narration F1). |
| PUR-029 | Credit days saved | `TR_PURC.cs:12646` | `apps/api/src/modules/purchase/purchase.ts:1099` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1127` | - |
| PUR-030 | Bank Name on the bill | `TR_PURC.cs:5034` | `apps/web/app/(app)/txn/purchase/page.tsx:825-828` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1127` | - |
| PUR-031 | Sl Bil No and book filled from a help of sales bills | `TR_PURC.cs:16349-16384` | `apps/web/app/(app)/txn/purchase/page.tsx:845-855` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:1592-1695` | Decision 2B: linked purchases are made from the sale and are read-only here, so a typed link is refused. |
| PUR-032 | F1 on the date of an opened bill (user request) | `TR_PURC.cs:14024-14054` | `apps/web/app/(app)/txn/purchase/page.tsx:396-409` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2745-2826` | Lite shows no request on either side (D33). |
| PUR-033 | WhatsApp or e-mail tick box | `TR_PURC.cs:11492` | `apps/web/components/VoucherList.tsx:31-230` | WEB-CHANGE | - | The desktop box needs its own messaging setup. The web gives a WhatsApp link in the recent list. |
| PUR-034 | UPPER CASE typing in every text box | `TR_PURC.cs:12358-12369` | `apps/web/components/PurchasePanels.tsx:200` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:37` | - |
| PUR-035 | Apostrophe refused in every text box | `TR_PURC.cs:12358-12369` | `apps/web/components/PurchasePanels.tsx:200` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:37` | - |
| PUR-036 | Inter-state chosen by hand | `TR_PURC.cs:14295` | `apps/web/app/(app)/txn/purchase/page.tsx:772-784` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:1172-1203` | Web extra under More header fields. A choice that disagrees with the supplier is refused. |
| PUR-037 | URD (no GST) chosen by hand | `TR_PURC.cs:12622-12642` | `apps/web/app/(app)/txn/purchase/page.tsx:785-794` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:1205-1232` | Web extra; the desktop uses its URD book instead. |
| PUR-038 | Purchase, tax and round-off account boxes | `TR_PURC.cs:12652-12657` | `apps/web/app/(app)/txn/purchase/page.tsx:856-867` | WEB-CHANGE | - | Web extra under More header fields; blank uses the book's own accounts. |

## Grids

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-039 | Item cell: Enter accepts an exact code | `TR_PURC.cs:6565-6602` | `apps/web/components/PurchaseEntryForm.tsx:647-653` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1783-1814` | - |
| PUR-040 | Item cell: a wrong code opens the item help | `TR_PURC.cs:6569-6595` | `apps/web/components/PurchaseEntryForm.tsx:647-653` | NOT-PROVEN | `apps/web/test/features/modules/purchaseInvoice.mjs:1858-1878` | The case shows an unknown code is refused at save, not that Enter opens the list. |
| PUR-041 | Item help shows only the metal of the book (gold book, gold items) | `TR_PURC.cs:6565-6571` | `apps/web/components/PurchaseEntryForm.tsx:244` | NOT-PROVEN | - | The help and the type-ahead list the metal of the book; no Purchase case opens them on a one-metal book. |
| PUR-042 | Diamond, stone, rhodium, hallmark and other items (type O) can be bought | `TR_PURC.cs:6565-6602` | `apps/api/src/modules/purchase/purchase.ts:655` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:142` | - |
| PUR-043 | Item name shown in the grid and editable | `TR_PURC.cs:6596-6599` | `apps/web/components/PurchaseEntryForm.tsx:425` | SAME | `apps/web/test/purchaseGridLine.test.ts:53` | - |
| PUR-044 | Item name saved on the line | `TR_PURC.cs:12700` | `apps/api/src/modules/purchase/purchase.ts:661` | SAME | `apps/web/test/purchaseGridLine.test.ts:53` | The name is copied into the cell and saved with the line. |
| PUR-045 | Item product code saved on the line | `TR_PURC.cs:6601` | `apps/web/lib/purchaseGridLine.ts:267` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:359` | - |
| PUR-046 | Item default touch loaded | `TR_PURC.cs:6611-6620` | `apps/web/lib/purchaseGridLine.ts:273` | SAME | `apps/web/test/purchaseGridLine.test.ts:53` | - |
| PUR-047 | Item default west % loaded | `TR_PURC.cs:6621-6630` | `apps/web/lib/purchaseGridLine.ts:274` | SAME | `apps/web/test/purchaseGridLine.test.ts:53` | - |
| PUR-048 | Item rate type loaded (per piece, 10 gram, kilo) | `TR_PURC.cs:6602` | `apps/web/lib/purchaseGridLine.ts:268` | SAME | `apps/web/test/purchaseGridLine.test.ts:61` | - |
| PUR-049 | Per-piece item makes L Type P | `TR_PURC.cs:6634-6637` | `apps/web/lib/purchaseGridLine.ts:276` | SAME | `apps/web/test/purchaseGridLine.test.ts:61` | - |
| PUR-050 | Item stock shown under the grid | `TR_PURC.cs:6757-6781` | `apps/web/components/PurchaseEntryForm.tsx:541` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-051 | WthStk cell, new row N | `TR_PURC.cs:6316-6349` | `apps/web/components/PurchaseEntryForm.tsx:667-675` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:3082-3123` | - |
| PUR-052 | Pcs cell format, whole number | `TR_PURC.cs:6811-6830` | `apps/web/components/PurchaseEntryForm.tsx:676` | NOT-PROVEN | - | The web box accepts decimals; no case tries them. |
| PUR-053 | Pcs on a new row | `TR_PURC.cs:6316-6349` | `apps/web/lib/purchaseGridLine.ts:139` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:169` | - |
| PUR-054 | Gross cell: zero refused on Enter unless per piece | `TR_PURC.cs:6692-6696` | `apps/web/components/PurchaseEntryForm.tsx:310` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-055 | Gross cell: Enter opens the stone grid | `TR_PURC.cs:6698-6708` | `apps/web/app/(app)/txn/purchase/page.tsx:986`; `apps/web/components/PurchaseEntryForm.tsx:229` | SAME | `apps/web/test/features/modules/purchaseTagOrder.mjs` `desk.one-number-stones-party-and-no-upi` | Enter in GrWt goes to the line's stones; Enter on an empty ItCode there comes back. |
| PUR-056 | Oth Wt cell | `TR_PURC.cs:6050-6100` | `apps/web/components/PurchaseEntryForm.tsx:678` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:707-776` | - |
| PUR-057 | Net Wt cell | `TR_PURC.cs:7061-7077` | `apps/web/components/PurchaseEntryForm.tsx:679` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:707-776` | - |
| PUR-058 | Touch cell | `TR_PURC.cs:7101-7109` | `apps/web/components/PurchaseEntryForm.tsx:680` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:658-674` | - |
| PUR-059 | West % cell | `TR_PURC.cs:7110-7118` | `apps/web/components/PurchaseEntryForm.tsx:681` | NOT-PROVEN | `packages/core/test/purchaseAmount.test.ts:32` | The core rule is tested; the cell on Purchase is not. |
| PUR-060 | Rate cell | `TR_PURC.cs:7158-7167` | `apps/web/components/PurchaseEntryForm.tsx:682` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1401-1458` | - |
| PUR-061 | Rate cell F1 brings the day's rate | `TR_PURC.cs:6438-6470` | `apps/web/components/PurchaseEntryForm.tsx:286` | NOT-PROVEN | `apps/api/test/purchaseDesktopFigures.db.test.ts:359` | The rate is tested; no case presses F1. |
| PUR-062 | L Type cell, company default | `TR_PURC.cs:6316-6349` | `apps/web/components/PurchaseEntryForm.tsx:683-691` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:707-776` | - |
| PUR-063 | L Rate cell | `TR_PURC.cs:7220-7238` | `apps/web/components/PurchaseEntryForm.tsx:692` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:707-776` | - |
| PUR-064 | L Amt cell typed directly | `TR_PURC.cs:7220-7257` | `apps/web/components/PurchaseEntryForm.tsx:693-700` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:658` | - |
| PUR-065 | Oth Amt cell | `TR_PURC.cs:7317` | `apps/web/components/PurchaseEntryForm.tsx:701` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:634` | - |
| PUR-066 | TotAmt cell on the line | `TR_PURC.cs:7317` | `apps/web/components/PurchaseEntryForm.tsx:490` | SAME | `packages/core/test/purchaseGrid.test.ts:151` | - |
| PUR-067 | TaxPrc cell on the line | `TR_PURC.cs:7322-7371` | `apps/web/components/PurchaseEntryForm.tsx:491` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2948` | - |
| PUR-068 | NetAmt cell on the line | `TR_PURC.cs:7322-7325` | `apps/web/components/PurchaseEntryForm.tsx:712` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:658-674` | - |
| PUR-069 | Fine shown on the line | `TR_PURC.cs:7127-7130` | `apps/web/components/PurchaseEntryForm.tsx:711` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:658-674` | - |
| PUR-070 | NetFine column | `TR_PURC.cs:7131-7138` | `apps/web/components/PurchaseEntryForm.tsx:141-173` | NOT-PROVEN | - | Hidden in the standard Lite layout; no web cell was found. |
| PUR-071 | Fine cell locked by ITM_FINE_LOCK, full grid | `TR_PURC.cs:6958-6961` | `apps/web/components/PurchaseEntryForm.tsx:702-710` | NOT-PROVEN | - | The lock exists in the full grid; no Purchase case switches it on. |
| PUR-072 | Fine cell locked by ITM_FINE_LOCK, compact view | `TR_PURC.cs:6958-6961` | `apps/web/components/PurchaseEntryForm.tsx:488` | NOT-PROVEN | - | One Fine Wt cell is left and the lock covers it in both views. |
| PUR-073 | Column setup (hide, rename columns) applied to the item grid | `TR_PURC.cs:6266-6290` | `apps/web/components/PurchaseEntryForm.tsx:255` | NOT-PROVEN | - | Hidden and renamed columns follow COL_MAST PURC_AC; WthStk always shows (desktop-adaptations). |
| PUR-074 | Counter, Design, BagWt, Mrp, commission and other hidden columns | `TR_PURC.cs:6266-6290` | `apps/web/components/PurchaseEntryForm.tsx:141-173` | WEB-CHANGE | - | Hidden in the standard Lite layout; the web keeps them under "more fields". |
| PUR-075 | LotNo F1 makes a new lot number | `TR_PURC.cs:6472-6475` | `apps/web/components/PurchaseEntryForm.tsx:308-329`; `apps/api/src/modules/purchase/purchaseLotNumber.ts:28-71` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` `PUR-075`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.line-f1-lots-touch-and-pswt) | LotNo shows only with `CO_SET_NEW.PURC_LOT` on, as on the desktop; Lite has no Setting form, so only a company that brings the setting has it. On a saved bill the cell is locked and F1 does nothing. |
| PUR-076 | ItmLot F1 makes a new item lot | `TR_PURC.cs:6476-6479` | `apps/web/components/PurchaseEntryForm.tsx:308-329`; `apps/api/src/modules/purchase/purchaseLotNumber.ts:28-71` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` `PUR-076`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.line-f1-lots-touch-and-pswt) | ItmLot shows only with `CO_SET_NEW.ITM_WITH_LOT_STK` on, as on the desktop; Lite has no Setting form, so only a company that brings the setting has it. On a saved bill the cell is locked and F1 does nothing. |
| PUR-077 | LotNo and ItmLot locked when editing | `TR_PURC.cs:6870-6884` | `apps/web/components/PurchaseEntryForm.tsx:499` | NOT-PROVEN | - | Read in code; no case tries the two cells on a saved bill. |
| PUR-078 | F1 on touch, west or labour rate saves the party's touch | `TR_PURC.cs:6481-6518` | `apps/web/components/PurchaseEntryForm.tsx:329-346` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` `PUR-078`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.line-f1-lots-touch-and-pswt) | Saved on F1 only. The web used to save it on every bill with TOUCH_AUTO_SAVE on; `TR_PURC` never reads that setting. |
| PUR-079 | Enter on the last cell adds a line | `TR_PURC.cs:6725-6746` | `apps/web/components/GridKeyboard.tsx:29-72` | NOT-PROVEN | - | The key handler does it; the Purchase cases use the + Add line button. |
| PUR-080 | Ctrl+D asks before removing a line | `TR_PURC.cs:6396-6432` | `apps/web/app/(app)/txn/purchase/page.tsx:181` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:125` | - |
| PUR-081 | Rate type entry message for old gold books | `TR_PURC.cs:6711-6715` | `apps/web/components/PurchaseEntryForm.tsx:70` | NOT-PROVEN | - | On books 037, 038, 043 and 044; no case types a wrong letter. |
| PUR-082 | Tag cell on the item line | `TR_PURC.cs:8895-8898` | `apps/web/components/PurchaseEntryForm.tsx:508-519`; `apps/web/components/PurchaseTagGrid.tsx:315` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs` (lookup.blank-codes); `apps/web/test/features/modules/purchaseLineTag.mjs:6-33` | Tags are given in the tag grid only. A bill the web saved earlier with a tag on its item line keeps it and shows it, read-only, beside the item's name. |
| PUR-083 | Stone grid: item help | `TR_PURC.cs:5459-5560` | `apps/web/components/PurchasePanels.tsx:97` | NOT-PROVEN | - | The rows have the item help; no Purchase case opens it. |
| PUR-084 | Stone grid: rate and conversion % filled from the item | `TR_PURC.cs:5560-5640` | `apps/web/components/PurchasePanels.tsx:103` | NOT-PROVEN | - | Read in code; no case picks a stone item with a rate. |
| PUR-085 | Stone grid: PcsWt column | `TR_PURC.cs:5317-5443` | `apps/web/components/PurchasePanels.tsx:24` | SAME | `packages/core/test/purchaseGrid.test.ts:211` | - |
| PUR-086 | Stone grid: item name column | `TR_PURC.cs:5317-5443` | `apps/web/components/PurchasePanels.tsx:16`; `apps/web/components/PurchaseTagStones.tsx:23` | SAME | `apps/web/test/features/modules/purchaseTagOrder.mjs` `desk.one-number-stones-party-and-no-upi`; `apps/api/test/purchaseWpT1g.routes.db.test.ts` `PUR-086` | The name is shown, not stored, as on the desktop. |
| PUR-087 | Stone grid: amounts worked out | `TR_PURC.cs:5866-5960` | `packages/core/src/stoneGrid.ts:29` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:125` | - |
| PUR-088 | Stone grid: totals carried to the item line | `TR_PURC.cs:5960-5998` | `apps/web/lib/purchaseGridLine.ts:298` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:125` | - |
| PUR-089 | Stone grid: Ctrl+D asks before removing | `TR_PURC.cs:5488-5513` | `apps/web/components/PurchasePanels.tsx:109` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-090 | Tag grid opens with Esc from the item line | `TR_PURC.cs:6357-6395` | `apps/web/app/(app)/txn/purchase/page.tsx:110-130` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2950-3080` | - |
| PUR-091 | Tag grid: item copied from the row above | `TR_PURC.cs:8727-8795` | `apps/web/components/PurchaseTagGrid.tsx:54-81` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2950-3080` | - |
| PUR-092 | Tag grid: new tag number after ItCode | `TR_PURC.cs:10813-10925` | `apps/web/components/PurchaseTagGrid.tsx:227-248` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2950-3080` | - |
| PUR-093 | Tag grid: TagNo cell is read-only | `TR_PURC.cs:8895-8898` | `apps/web/components/PurchaseTagGrid.tsx:322` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-094 | Tag grid: Counter code | `TR_PURC.cs:10305-10329` | `apps/web/components/PurchaseTagGrid.tsx:310-319` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2950-3080` | - |
| PUR-095 | Tag grid: Design with F1 help | `TR_PURC.cs:9918-9990` | `apps/web/components/PurchaseTagGrid.tsx:535-630` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs` (desk.tag-stones-design-and-karigar-help) | F1 opens the design help. |
| PUR-096 | Tag grid: Size | `TR_PURC.cs:8400-8677` | `apps/web/components/PurchaseTagGrid.tsx:183-190` | NOT-PROVEN | - | No opened case saves a size. |
| PUR-097 | Tag grid: one HuId | `TR_PURC.cs:8400-8677` | `apps/web/components/PurchaseTagGrid.tsx:183-190` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-098 | Tag grid: HuId 2 to 4 with their weights | `TR_PURC.cs:15867-16040` | `apps/web/components/PurchaseTagHuIds.tsx:114-161` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | The seven boxes stand under the grid for the row the cursor was last on; a HuId without its weight is held with the desktop's words. |
| PUR-099 | Tag grid: Pcs starts at 1 | `TR_PURC.cs:8727-8795` | `apps/web/components/PurchaseTagGrid.tsx:54-81` | NOT-PROVEN | - | Same in code; no opened case checks it. |
| PUR-100 | Tag grid: gross weight zero refused unless per piece | `TR_PURC.cs:10338-10343` | `apps/web/components/PurchaseTagGrid.tsx:298` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-101 | Tag grid: item bag weight and labour rate filled from the item | `TR_PURC.cs:10215-10265` | `apps/web/components/PurchaseTagGrid.tsx:209-225` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` | The labour rate and LType P come from the item. Lite hides BagWt, so its weight has no cell on the desktop either. |
| PUR-102 | Tag grid: LCode picks labour from the Labour Master | `TR_PURC.cs:10408-10477` | `apps/web/components/PurchaseTagGrid.tsx:535-630` | SAME | `apps/web/test/purchaseTagGrid.test.ts`; `apps/api/test/purchaseWpT1g.routes.db.test.ts` (PUR-102) | LCode is hidden in the Lite template (COL_MAST TAG_DETL); a company that shows it gets rate, type and west %. |
| PUR-103 | Tag grid: labour cells locked when LCode is set | `TR_PURC.cs:8926-8937` | `apps/web/components/PurchaseTagGrid.tsx:535-630` | SAME | `apps/web/test/purchaseTagGrid.test.ts` | The cells close while LCode is set. LCode is hidden in the Lite template. |
| PUR-104 | Tag grid: PrCost | `TR_PURC.cs:8400-8677` | `apps/web/components/PurchaseTagGrid.tsx:353` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts:335-376` | - |
| PUR-105 | Tag grid: Mrp | `TR_PURC.cs:8400-8677` | `apps/web/components/PurchaseTagGrid.tsx:354` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts:335-376` | - |
| PUR-106 | Tag grid: Image Y opens the camera | `TR_PURC.cs:10515-10530` | `apps/web/components/PurchaseTagGrid.tsx:468`; `apps/web/components/EntityImagePanel.tsx:101`; `apps/web/app/(app)/txn/purchase/page.tsx:1381` | SAME | `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | A photo belongs to a saved tag, so on a tag that is not saved yet the web says to save the voucher first. |
| PUR-107 | Tag grid: KrCod with F1 help | `TR_PURC.cs:9996-10014` | `apps/web/components/PurchaseTagGrid.tsx:535-630` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs` (desk.tag-stones-design-and-karigar-help) | - |
| PUR-108 | Tag grid: KrCod filled from the party's short name | `TR_PURC.cs:14296-14299` | `apps/web/app/(app)/txn/purchase/page.tsx:442` | NOT-PROVEN | - | - |
| PUR-109 | Tag grid: item locked in edit | `TR_PURC.cs:10181-10191` | `apps/web/components/PurchaseTagGrid.tsx:505-528` | SAME | `apps/web/test/purchaseTagGrid.test.ts` | A stored tag gets its item back with the desktop message, unless the first two letters are the same, as on the desktop. |
| PUR-110 | Tag grid: Ctrl+D asks and deletes the stored tag | `TR_PURC.cs:9861-9908` | `apps/web/components/PurchaseTagGrid.tsx:252-257` | WEB-CHANGE | `apps/api/test/purchaseWpT1g.routes.db.test.ts:378` | The web removes the row on screen and deletes the tag when the bill is saved (desktop-adaptations, tag grid G200). |
| PUR-111 | Tag grid: F1 on order number brings karigar orders | `TR_PURC.cs:10016-10060` | `apps/api/src/modules/purchase/purchaseTagOrders.ts:8-43`; `apps/web/components/PurchaseTagHuIds.tsx:76-92` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | OrdNo shows where the company switched the column on (COL_MAST TAG_DETL); the Lite template hides it. |
| PUR-112 | Tag grid: Enter on KrCod adds a row | `TR_PURC.cs:10531-10560` | `apps/web/components/PurchaseTagGrid.tsx:418-424` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs` (wp-t1g.tag-grid-several-tags) | The cursor goes to ItCode of the new row (U302). |
| PUR-113 | Tag grid: stone rows for a tag | `TR_PURC.cs:7557-7975` | `apps/web/components/PurchaseTagStones.tsx:120-215` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs` (desk.tag-stones-design-and-karigar-help) | Enter on GrWt goes to the stones of the tag; their con weight fills LsWt and their amount OthAmt. |
| PUR-114 | Tag photo take, select, zoom and delete | `TR_PURC.cs:15369-15619` | `apps/web/app/(app)/txn/purchase/page.tsx:1312-1318`, `apps/web/components/PurchaseTagGrid.tsx:209-221` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs` (wp-t1g.tag-grid-several-tags), `apps/web/test/purchaseTagGrid.test.ts` | G212: the panel follows the tag row of the cursor, by TagNo and VCH_SRNO. A new tag is photographed after the save, when it has its VCH_SRNO (desktop-adaptations, tag grid G200). |

## Calculation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-115 | Bag total is bag weight times pieces | `TR_PURC.cs:7049-7056` | `packages/core/src/purchaseGrid.ts:204` | SAME | `packages/core/test/purchaseGrid.test.ts:116` | - |
| PUR-116 | Gross weight from pieces times PsWt | `TR_PURC.cs:7057-7060` | `packages/core/src/purchaseGrid.ts:210-210` | SAME | `packages/core/test/purchaseGrid.test.ts` `PsWt works GrWt out from the pieces`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.line-f1-lots-touch-and-pswt) | PsWt is a hidden column in the standard layout; it shows where the company switched it on, and it is not stored, as on the desktop. |
| PUR-117 | Net weight is gross less other, bag and loss | `TR_PURC.cs:7061-7077` | `apps/web/components/PurchaseEntryForm.tsx:277-280` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:707-776` | - |
| PUR-118 | Fine is net weight times touch | `TR_PURC.cs:7127-7130` | `apps/web/components/PurchaseEntryForm.tsx:472-485` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:658-674` | - |
| PUR-119 | Touch and west both blank gives fine equal to net plus ghat | `TR_PURC.cs:7127-7130` | `apps/web/components/PurchaseEntryForm.tsx:472-485` | NOT-PROVEN | - | No opened case enters a line with both blank. |
| PUR-120 | Typed fine after a later weight or touch change | `TR_PURC.cs:7078-7130` | `packages/core/src/purchaseGrid.ts:226` | SAME | `packages/core/test/purchaseGrid.test.ts:80` | - |
| PUR-121 | Ghat weight from ghat % | `TR_PURC.cs:7091-7100` | `packages/core/src/purchaseGrid.ts:220` | SAME | `packages/core/test/purchaseGrid.test.ts:126` | - |
| PUR-122 | Less touch % lowers the fine | `TR_PURC.cs:7119-7126` | `apps/web/components/PurchaseEntryForm.tsx:472-485` | NOT-PROVEN | - | The web applies it by the old gold rule; no case for a new purchase line was opened. |
| PUR-123 | Other rate turns other amount into fine | `TR_PURC.cs:7139-7157` | `packages/core/src/purchaseGrid.ts:245` | SAME | `packages/core/test/purchaseGrid.test.ts:140` | - |
| PUR-124 | Rate from conversion rate and % | `TR_PURC.cs:7158-7165` | `packages/core/src/purchaseGrid.ts:248` | SAME | `packages/core/test/purchaseGrid.test.ts:126` | - |
| PUR-125 | Item amount by gross, net or fine (PR_AMT_TYPE) | `TR_PURC.cs:7167-7192` | `packages/core/src/purchaseAmount.ts:74-101` | SAME | `packages/core/test/purchaseAmount.test.ts:75-85` | - |
| PUR-126 | Item amount by rate type P, 1, K | `TR_PURC.cs:7175-7189` | `packages/core/src/purchaseAmount.ts:104-109` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1009-1079` | - |
| PUR-127 | Item amount rounded to whole rupees | `TR_PURC.cs:7172-7192` | `packages/core/src/purchaseAmount.ts:104-109` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:906-1007` | - |
| PUR-128 | Typed item amount after a later rate or weight change | `TR_PURC.cs:7172-7192` | `packages/core/src/purchaseGrid.ts:253` | SAME | `packages/core/test/purchaseGrid.test.ts:89` | - |
| PUR-129 | Typed item amount with no rate fills the rate | `TR_PURC.cs:7193-7211` | `packages/core/src/purchaseGrid.ts:267` | SAME | `packages/core/test/purchaseGrid.test.ts:95` | - |
| PUR-130 | Labour amount by L Type G, N, K, P | `TR_PURC.cs:7220-7238` | `packages/core/src/purchaseAmount.ts:112-153` | SAME | `packages/core/test/purchaseAmount.test.ts:87-160` | - |
| PUR-131 | Labour amount when only the weight changes later | `TR_PURC.cs:7220-7238` | `packages/core/src/purchaseGrid.ts:288` | SAME | `packages/core/test/purchaseGrid.test.ts:109` | - |
| PUR-132 | Typed labour amount after a later L Rate change | `TR_PURC.cs:7220-7238` | `apps/web/components/PurchaseEntryForm.tsx:272-275` | NOT-PROVEN | - | Both work it out again; no case types an amount first. |
| PUR-133 | Labour rate worked back from the amount (LBR_RATE_GEN Y) | `TR_PURC.cs:7239-7257` | `apps/api/src/modules/purchase/purchase.ts:590-603` | NOT-PROVEN | - | The web does it at save only. No Purchase case turns the setting on. |
| PUR-134 | Old purchase touch worked back (OLD_PURC_TOUCH Y) | `TR_PURC.cs:7212-7219` | `packages/core/src/purchaseGrid.ts:273` | SAME | `packages/core/test/purchaseGrid.test.ts:171` | - |
| PUR-135 | Typed line total works the rate back | `TR_PURC.cs:7258-7316` | `packages/core/src/purchaseGrid.ts:313` | SAME | `packages/core/test/purchaseGrid.test.ts:151` | - |
| PUR-136 | Commission % gives a commission amount | `TR_PURC.cs:7318-7321` | `packages/core/src/purchaseGrid.ts:340` | SAME | `packages/core/test/purchaseGrid.test.ts:160` | - |
| PUR-137 | Commission included in the bill net | `TR_PURC.cs:7322-7325` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:17` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:169` | - |
| PUR-138 | Line tax % works the amount back | `TR_PURC.cs:7326-7371` | `packages/core/src/purchaseGrid.ts:344` | SAME | `packages/core/test/purchaseGrid.test.ts:166` | - |
| PUR-139 | Rate type N on old gold books | `TR_PURC.cs:7376-7390` | `packages/core/src/purchaseAmount.ts:160-191` | SAME | `packages/core/test/purchaseAmount.test.ts:87-100` | - |
| PUR-140 | Mrp sets the line total | `TR_PURC.cs:7391-7395` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:17` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:169` | - |
| PUR-141 | Tag net weight | `TR_PURC.cs:9359-9450` | `apps/web/components/PurchaseTagGrid.tsx:83-87` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2950-3080` | - |
| PUR-142 | Tag labour amount by type | `TR_PURC.cs:9600-9787` | `apps/web/components/PurchaseTagGrid.tsx:89-98` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2950-3080` | - |
| PUR-143 | Tag fine from touch and west | `TR_PURC.cs:9450-9600` | `apps/api/src/modules/purchase/purchaseTagGrid.ts:244` | WEB-CHANGE | `apps/api/test/purchaseWpT1g.routes.db.test.ts:219-312` | The touch and west cells are hidden in Lite, so the fine equals the net weight, as the Lite screen gives (G200). |
| PUR-144 | Tag HuWt boxes added into LsWt with F1 | `TR_PURC.cs:9992-9995` | `apps/web/components/PurchaseTagHuIds.tsx:93-96` | SAME | `apps/web/test/purchaseTagGrid.test.ts`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | The sum goes into GrWt (column 11), as on the desktop. |

## Totals and settlement

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-145 | Net Amt is the sum of line nets | `TR_PURC.cs:15063` | `apps/web/components/PurchaseEntryForm.tsx:513-534` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-146 | Lines whose other amount was turned into fine leave the net | `TR_PURC.cs:7541-7544` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:31` | SAME | `packages/core/test/purchaseGrid.test.ts:241` | - |
| PUR-147 | Disc Amt typed | `TR_PURC.cs:15063-15073` | `apps/web/components/PurchaseEntryForm.tsx:704` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1234-1278` | - |
| PUR-148 | Disc % works out the discount on labour | `TR_PURC.cs:15064-15067` | `packages/core/src/purchaseBill.ts:66` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:142` | - |
| PUR-149 | Tax row picked by code, with rate | `TR_PURC.cs:14786-14830` | `apps/web/components/PurchaseVoucherHelps.tsx:206-237` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:840-869` | - |
| PUR-150 | Tax 10 at 3% proposed on a tax book | `TR_PURC.cs:11631-11672` | `apps/web/app/(app)/txn/purchase/page.tsx:266-280` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:556-576` | No opened case checks that a non-tax book proposes none. |
| PUR-151 | Tax Amt on net less discount | `TR_PURC.cs:15071` | `apps/web/components/PurchaseEntryForm.tsx:523-535` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:906-1007` | - |
| PUR-152 | Tax held when a discount is typed afterwards | `TR_PURC.cs:15068-15073` | `apps/web/app/(app)/txn/purchase/page.tsx:723-734` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:568` | - |
| PUR-153 | Tax Amt typed by hand | `TR_PURC.cs:14636-14652` | `apps/web/components/PurchaseEntryForm.tsx:722` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:86` | - |
| PUR-154 | TCS code picked from a help | `TR_PURC.cs:14830-14900` | `apps/web/app/(app)/txn/purchase/page.tsx:1058` | NOT-PROVEN | - | A list of code 20 that fills the rate; no case picks from it. |
| PUR-155 | TCS Amt on net plus tax, whole rupee | `TR_PURC.cs:15072` | `apps/web/components/PurchaseEntryForm.tsx:536-537` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:287-331` | - |
| PUR-156 | TCS Amt typed by hand | `TR_PURC.cs:14636-14652` | `apps/web/components/PurchaseEntryForm.tsx:731` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-157 | Round-off typed in row 4 | `TR_PURC.cs:15085` | `apps/web/components/PurchaseEntryForm.tsx:748` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:777` | - |
| PUR-158 | TDS row instead of round-off (PR_TDS_TAX Y): amount worked out | `TR_PURC.cs:15074-15080` | `packages/core/src/purchaseBill.ts:76` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:291` | - |
| PUR-159 | TDS taken off the bill total and the outstanding | `TR_PURC.cs:15081` | `packages/core/src/purchaseBill.ts:82` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:291` | - |
| PUR-160 | TDS code proposed for a party that has TDS | `TR_PURC.cs:14302-14318` | `apps/web/app/(app)/txn/purchase/page.tsx:440` | NOT-PROVEN | - | Only with PR_TDS_TAX Y. |
| PUR-161 | Total Amt rounding | `TR_PURC.cs:15085` | `apps/web/components/PurchaseEntryForm.tsx:539` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:287-331` | - |
| PUR-162 | Cheque amount | `TR_PURC.cs:14695-14748` | `apps/web/components/TenderPanel.tsx:61-64` | NOT-PROVEN | - | No opened case saves a cheque amount from this screen. |
| PUR-163 | Cheque bank help filtered to bank groups | `TR_PURC.cs:14748-14784` | `apps/web/app/(app)/txn/purchase/page.tsx:1191` | NOT-PROVEN | - | The help lists groups 02, 22, 03 and 23; no case opens it. |
| PUR-164 | Card amount | `TR_PURC.cs:14695-14748` | `apps/web/components/TenderPanel.tsx:65-68` | NOT-PROVEN | - | The card legs were read in code; no opened case saves a card amount from this screen. |
| PUR-165 | Card account separate from the bank account | `TR_PURC.cs:14748-14784` | `apps/web/app/(app)/txn/purchase/page.tsx:1195` | NOT-PROVEN | - | A box of its own beside the bank, with groups 19, 22 and 23; no case opens it. |
| PUR-166 | Cash amount | `TR_PURC.cs:14695-14748` | `apps/web/components/TenderPanel.tsx:57-60` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:778-838` | - |
| PUR-167 | Cash party 00050 is paid in full in cash by itself | `TR_PURC.cs:15087-15090` | `packages/core/src/purchaseBill.ts:104` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:37` | - |
| PUR-168 | Kasar amount | `TR_PURC.cs:14695-14748` | `apps/web/components/TenderPanel.tsx:73-76` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:778-838` | - |
| PUR-169 | Os Amt after all payments | `TR_PURC.cs:15091` | `apps/web/components/TenderPanel.tsx:25-27` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:778-838` | - |
| PUR-170 | Cheque and card locked on non-tax books (ESTMATE_BANK_LOCK Y) | `TR_PURC.cs:14639-14645` | `apps/web/app/(app)/txn/purchase/page.tsx:1197` | NOT-PROVEN | - | Only with ESTMATE_BANK_LOCK Y. |
| PUR-171 | UPI amount | `TR_PURC.cs:14461-14564` | `apps/web/components/TenderPanel.tsx:13`; `apps/api/src/modules/purchase/purchase.ts:430` | SAME | `apps/web/test/features/modules/purchaseTagOrder.mjs` `desk.one-number-stones-party-and-no-upi`; `apps/api/test/purchaseWpT1g.routes.db.test.ts` `PUR-171` | No UPI amount on the screen, and the server refuses one. |
| PUR-172 | Bank and cash account boxes | `TR_PURC.cs:14748-14784` | `apps/web/components/TenderPanel.tsx:79-96` | WEB-CHANGE | - | One bank box serves cheque and UPI (B252). A cash account other than the book's is refused. |
| PUR-173 | Grid total row (pieces, weights, fine, amounts) | `TR_PURC.cs:7501-7553` | `apps/web/components/PurchaseEntryForm.tsx:515` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |
| PUR-174 | Tag grid total row | `TR_PURC.cs:8677-8727` | `apps/web/components/PurchaseTagGrid.tsx:426` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:173` | - |

## Validation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-175 | Employee is compulsory when EMP_CODE_MANDATORY is on | `TR_PURC.cs:12402-12407` | `apps/api/src/modules/shared/saveGuards.ts:44-47` | NOT-PROVEN | `apps/api/test/purchaseWpT1.routes.db.test.ts:424` | Same message in the shared guard; the opened case is for Purchase Rtn. |
| PUR-176 | Cheque amount without a bank account | `TR_PURC.cs:12408-12413` | `apps/api/src/modules/shared/saveGuards.ts:51-65` | NOT-PROVEN | - | Same message; no Purchase case opened. |
| PUR-177 | Card amount without a card account | `TR_PURC.cs:12414-12419` | `apps/api/src/modules/shared/saveGuards.ts:51-65` | SAME | `apps/api/test/saveGuards.routes.db.test.ts` `Purchase (G02)` | The desktop's refusal and text; the bank account no longer stands in. |
| PUR-178 | Company type B refuses a new bill | `TR_PURC.cs:12420-12425` | `apps/api/src/modules/shared/saveGuards.ts:67-74` | NOT-PROVEN | - | Same message; no Purchase case opened. |
| PUR-179 | Date outside the year | `TR_PURC.cs:12427-12432` | `apps/api/src/modules/shared/saveGuards.ts:76-90` | NOT-PROVEN | - | Same message; no Purchase case opened. |
| PUR-180 | Lock date refuses saving | `TR_PURC.cs:12433-12438` | `apps/api/src/modules/purchase/purchase.ts:2263-2271` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:992-1053` | - |
| PUR-181 | Edit right missing | `TR_PURC.cs:12439-12444` | `apps/api/src/modules/shared/saveGuards.ts:97-105` | NOT-PROVEN | - | Same message in the shared guard; no Purchase case opened. |
| PUR-182 | Party missing | `TR_PURC.cs:12445-12451` | `apps/api/src/modules/purchase/purchase.ts:482` | NOT-PROVEN | - | "Please Insert Party and try" on both, with one capital letter different. |
| PUR-183 | Voucher number missing | `TR_PURC.cs:12452-12457` | `apps/api/src/modules/purchase/purchase.ts:1451-1493` | WEB-CHANGE | - | The web numbers a new bill itself at save, so the box may be empty (B122, #515). |
| PUR-184 | Counter compulsory on tag rows (COUNTER_STK Y) | `TR_PURC.cs:12460-12478` | `apps/api/src/modules/purchase/purchase.ts:487` | NOT-PROVEN | - | Only with COUNTER_STK Y; no Purchase case sets it. |
| PUR-185 | Counter not needed on item lines (COUNTER_STK Y) | `TR_PURC.cs:12460-12478` | `apps/api/src/modules/purchase/purchase.ts:487` | NOT-PROVEN | - | Only with COUNTER_STK Y; no Purchase case sets it. |
| PUR-186 | Nothing entered at all | `TR_PURC.cs:12498-12503` | `apps/api/src/modules/purchase/purchase.ts:483-545` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1757-1781` | - |
| PUR-187 | A line with an amount but no weight and no rate | `TR_PURC.cs:12683` | `apps/web/lib/purchaseGridLine.ts:368` | SAME | `apps/web/test/purchaseGridLine.test.ts:82` | An amount alone is saved. A row with figures and no item is refused with a message. |
| PUR-188 | Voucher number already used | `TR_PURC.cs:12505-12518` | `apps/api/src/modules/purchase/purchase.ts:1451-1493` | WEB-CHANGE | - | The web gives the number at save, so "Current Voucher No has been changd" is not needed (#515). |
| PUR-189 | Tag already sold when saving an edit | `TR_PURC.cs:12397-12527` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:167` | WEB-CHANGE | `apps/api/test/purchaseDesktopFigures.db.test.ts` | Stock. Measured by Windows: the desktop saves a new weight on a sold tag, and the difference stays as phantom stock. The web keeps number, item, pieces and weights of a sold tag (desktop-adaptations). |
| PUR-190 | Item without a purchase account on an Other Purchase book | `Ac_Ledr.cs:410` | `apps/api/src/modules/purchase/purchase.ts:722-726` | WEB-CHANGE | - | The web refuses to post without the account; the desktop leaves the ledger short. |
| PUR-191 | Licence expiry refuses new bills | `TR_PURC.cs:12397-12401` | `apps/api/src/modules/shared/saveGuards.ts:22-33` | WEB-CHANGE | - | Licence checks are left out of the web on purpose (desktop-adaptations, Licence and registration). |
| PUR-192 | Unknown item refused | `TR_PURC.cs:6569-6595` | `apps/api/src/modules/purchase/purchase.ts:718-721` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1858-1878` | - |
| PUR-193 | Two saves at once or a stale screen | `TR_PURC.cs:12505-12518` | `apps/api/src/modules/purchase/purchase.ts:2219` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:1954-1987` | Web extra (G170): the second save of an old copy is refused. |

## Save writes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-194 | PR_DATA: net, discount, tax, total, outstanding | `TR_PURC.cs:12581-12612` | `apps/api/src/modules/purchase/purchase.ts:1076-1078` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-195 | PR_DATA: address, bank, cheque, credit days | `TR_PURC.cs:12613-12646` | `apps/api/src/modules/purchase/purchase.ts:1091-1099` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1127` | - |
| PUR-196 | PR_DATA: CGST, SGST, IGST split | `TR_PURC.cs:12622-12642` | `apps/api/src/modules/purchase/purchase.ts:606-615` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1172-1203` | - |
| PUR-197 | PR_DATA: PARTY_FINE when some lines have no amount | `TR_PURC.cs:12579` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:43` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:169` | - |
| PUR-198 | PR_DATA: PARTY_FINE when all lines are unpriced | `TR_PURC.cs:12579` | `apps/api/src/modules/purchase/purchase.ts:1071-1073` | NOT-PROVEN | - | Same rule in code; no opened case reads the header figure. |
| PUR-199 | PR_DATA: TDS code, % and amount | `TR_PURC.cs:12590-12597` | `apps/api/src/modules/purchase/purchase.ts:1112-1114` | NOT-PROVEN | `apps/api/test/purchase.lifecycle.db.test.ts:1127` | The columns are written; the case does not set PR_TDS_TAX, and the total rule differs (see Totals). |
| PUR-200 | PR_DATA: item type G or S | `TR_PURC.cs:12572` | `apps/api/src/modules/purchase/purchase.ts:1059` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1492` | - |
| PUR-201 | PR_DETL: weights, touch, rate, amounts | `TR_PURC.cs:12678-12745` | `apps/api/src/modules/purchase/purchase.ts:777-847` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-202 | PR_DETL: rate type | `TR_PURC.cs:12742` | `apps/api/src/modules/purchase/purchase.ts:872` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1009-1079` | - |
| PUR-203 | PR_DETL: WITH_STOCK | `TR_PURC.cs:12746-12765` | `apps/api/src/modules/purchase/purchase.ts:855-857` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:3082-3123` | - |
| PUR-204 | PR_IDTL stone rows | `TR_PURC.cs:12802-12845` | `apps/api/src/modules/purchase/purchase.ts:909-919` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1191` | - |
| PUR-205 | BAR_DATA header for tags | `TR_PURC.cs:12894-12925` | `apps/api/src/modules/purchase/purchaseBookRules.ts:123-174` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:306` | - |
| PUR-206 | BAR_DETL one row per tag | `TR_PURC.cs:12929-13058` | `apps/api/src/modules/purchase/purchaseTagGrid.ts:246-325` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-207 | BAR_DETL order link and employee | `TR_PURC.cs:12929-13058` | `apps/api/src/modules/purchase/purchaseTagGrid.ts:348-353` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | `BAR_DETL.EMP_CODE` added by migration 20261226130030. An opened tag keeps its employee; the EmpCod cell itself is hidden in the Lite layout and not drawn. |
| PUR-291 | BAR_DETL.RATE_TYPE of a tag is the item's G, 1, K or P | `TR_PURC.cs:10208`, `TR_PURC.cs:13010`, `TR_PURC_HM.cs:8264` | `apps/api/src/modules/purchase/purchase.ts:881-889` | SAME | `apps/api/test/purchaseTagRateType.db.test.ts` | Tags saved before 22 Dec 2026 hold P or A; migration 20261222140000 corrects the certain ones (desktop-adaptations, Purchase Rtn screen). |
| PUR-208 | BAR_IDTL stones of a tag | `TR_PURC.cs:13060-13143` | `apps/api/src/modules/purchase/purchaseTagStones.ts:1-60` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` (PUR-208); `apps/web/test/features/modules/purchaseDesktopEntry.mjs` (desk.tag-stones-design-and-karigar-help) | - |
| PUR-209 | SRNO_MAST tag serials | `TR_PURC.cs:13052-13055` | `apps/api/src/modules/purchase/purchase.ts:1377-1378` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts:449-512` | - |
| PUR-210 | ITM_LOT_DETL lot rows | `TR_PURC.cs:13145-13214` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:79` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:225` | - |
| PUR-211 | LOT_DETL lot rows | `Ac_Stock.cs:609-611` | `apps/api/src/modules/purchase/purchase.ts:1382-1393` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1292` | - |
| PUR-212 | DM_DATA diamond stock | `Ac_Stock.cs:753-757` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:114` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` (PUR-208, PUR-212); `apps/api/test/purchaseDesktopFigures.db.test.ts` | Stock. The stones of a tag write their DM_DATA rows too. |
| PUR-213 | Approval marked received (APR_DETL) | `TR_PURC.cs:13216-13217` | `apps/api/src/modules/purchase/purchaseTagOrders.ts:43-71` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | Book 051 only, as on the desktop. |
| PUR-214 | Order marked as tagged (SL_ORD_DETL) | `TR_PURC.cs:13218-13219` | `apps/api/src/modules/purchase/purchaseTagOrders.ts:43-71` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts`; `apps/web/test/features/modules/purchaseTagOrder.mjs` (desk.tag-order-and-huids) | - |
| PUR-215 | Stock: loose line weights and fine | `Ac_Stock.cs:131` | `apps/api/src/modules/purchase/purchase.ts:1236-1257` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-216 | Stock: loose line with blank pieces | `Ac_Stock.cs:131` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:60` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:169` | - |
| PUR-217 | Stock: loose line counter, design and ghat % | `Ac_Stock.cs:131` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:63` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:265` | - |
| PUR-218 | Stock: cost of a per-piece loose line | `Ac_Stock.cs:131` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:71` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:265` | - |
| PUR-219 | Stock: fine-cut weight taken off | `Ac_Stock.cs:131` | `apps/api/src/modules/purchase/purchaseDesktopRows.ts:67` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:265` | - |
| PUR-220 | Stock: one row per tag | `Ac_Stock.cs:133` | `apps/api/src/modules/purchase/purchaseTagGrid.ts:328-373` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-221 | Stock: only lines with WthStk Y | `Ac_Stock.cs:131` | `apps/api/src/modules/purchase/purchaseBookRules.ts:76-84` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:3082-3123` | - |
| PUR-222 | Ledger: supplier credit | `Ac_Ledr.cs:377` | `apps/api/src/modules/purchase/purchasePosting.ts:27-164` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-223 | Ledger: purchase account by book | `Ac_Ledr.cs:414` | `apps/api/src/modules/purchase/purchasePosting.ts:482-500` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-224 | Ledger: purchase account per line on Other Purchase | `Ac_Ledr.cs:410` | `apps/api/src/modules/purchase/purchasePosting.ts:490-500` | NOT-PROVEN | `apps/api/test/purchaseTwoGroupLegs.routes.db.test.ts:165` | Only the titles of the two-group cases were read, not their checks. |
| PUR-225 | Ledger: labour to its own account (PURC_WITH_LBR N) | `Ac_Ledr.cs:419-421` | `apps/api/src/modules/purchase/purchasePosting.ts:486-489` | NOT-PROVEN | - | Code read on both sides; no opened Purchase case sets it to N. |
| PUR-226 | Ledger: GST debit | `Ac_Ledr.cs:431` | `apps/api/src/modules/purchase/purchasePosting.ts:284-310` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-227 | Ledger: TCS | `Ac_Ledr.cs:434` | `apps/api/src/modules/purchase/purchase.ts:641-646` | NOT-PROVEN | `apps/api/test/purchase.lifecycle.db.test.ts:287-331` | The amounts are proven, the ledger leg is not. The web refuses a TCS code that has no account. |
| PUR-228 | Ledger: TDS off the supplier | `Ac_Ledr.cs:436-438` | `apps/api/src/modules/purchase/purchasePosting.ts:578` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:291` | - |
| PUR-229 | Ledger: cash and kasar | `Ac_Ledr.cs:452-458` | `apps/api/src/modules/purchase/purchasePosting.ts:320-385` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:778-838` | - |
| PUR-230 | Ledger: cheque and card | `Ac_Ledr.cs:444-450` | `apps/api/src/modules/purchase/purchasePosting.ts:320-385` | NOT-PROVEN | - | Code read on both sides; no opened case checks these legs for Purchase. |
| PUR-231 | Ledger: negative kasar or payment | `Ac_Ledr.cs:444-458` | `apps/api/src/modules/purchase/purchasePosting.ts:385` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:309` | - |
| PUR-232 | Ledger: typed round-off | `Ac_Ledr.cs:460` | `apps/api/src/modules/purchase/purchasePosting.ts:301-304` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:777` | - |
| PUR-233 | Ledger: bill discount | `Ac_Ledr.cs:462-464` | `apps/api/src/modules/purchase/purchasePosting.ts:466-477` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:612` | - |
| PUR-234 | Ledger: metal owed, gold and silver | `Ac_Ledr.cs:466-468` | `apps/api/src/modules/purchase/purchasePosting.ts:200-261` | NOT-PROVEN | - | Code read on both sides; no opened ledger case has an unpriced line. |
| PUR-235 | Ledger: bill number on the rows | `Ac_Ledr.cs:377` | `apps/api/src/modules/purchase/purchasePosting.ts:612-618` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:590` | - |
| PUR-236 | Day book (ROJ_MEL_DATA) rows | `Ac_Rojmel.cs:115-177` | `apps/api/src/modules/shared/purchaseRojmel.ts:84-256` | SAME | `WIN2-WORKFLOW-1` chain 1 | - |
| PUR-237 | Day book: TDS row | `Ac_Rojmel.cs:140` | `apps/api/src/modules/shared/purchaseRojmel.ts:155` | NOT-PROVEN | - | Written on the web although the ledger has no TDS, so the two books disagree when TDS is used. |
| PUR-238 | GST register: taxed bill on a tax book | `Ac_Tax.cs:122-126` | `apps/api/src/modules/purchase/purchasePosting.ts:620-644` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:210` | - |
| PUR-239 | GST register: zero-tax bill on a tax book | `Ac_Tax.cs:122-126` | `apps/api/src/modules/purchase/purchasePosting.ts:658` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:197` | The ledger row held only for a code with child rows: code 00 has none, so it writes no rows on either side. |
| PUR-240 | GST register: bill total on row 1 when there is an other amount | `Ac_Tax.cs:122` | `apps/api/src/modules/purchase/purchasePosting.ts:646` | WEB-CHANGE | `apps/api/test/purchaseDesktopFigures.db.test.ts:197` | B280: both rows hold the bill's total, as the July 2025 build writes and as real data has it. The March 2026 source takes the other amount off row 1 only |
| PUR-241 | Hidden voucher number (TEMP_BOOK_DATA) | `TR_PURC.cs:11715-11724` | `apps/api/src/modules/purchase/purchase.ts:1273-1279` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:532` | - |
| PUR-242 | Narration copied to the voucher remarks (REMARK_DATA) | `TR_PURC.cs:13280`, `Ac_Tax.cs:722` | `apps/api/src/modules/shared/voucherRemark.ts:15` | SAME | `apps/api/test/purchaseDesktopFigures.db.test.ts:225` | - |
| PUR-243 | Change log of edited fields | `TR_PURC.cs:13320-13350` | `apps/api/src/modules/purchase/purchase.ts:1282-1299` | WEB-CHANGE | `apps/api/test/purchase.lifecycle.db.test.ts:1355` | The desktop logs only in Enterprise. The web logs always, for the edit report. |
| PUR-244 | All tables in one transaction | `TR_PURC.cs:12557-13279` | `apps/api/src/modules/purchase/purchase.ts:1451-1493` | NOT-PROVEN | `apps/api/test/purchase.lifecycle.db.test.ts:1634` | The case proves which tables are written, not that a failed save leaves nothing behind. |

## Edit and delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-245 | Open a saved bill and show its item line | `TR_PURC.cs:11732-12329` | `apps/web/app/(app)/txn/purchase/page.tsx:300-381` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1280-1301` | - |
| PUR-246 | Save an unchanged bill changes nothing | `TR_PURC.cs:12678-13279` | `apps/api/src/modules/purchase/purchase.ts:2202-2330` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1303-1399` | - |
| PUR-247 | Change the rate and save | `TR_PURC.cs:12678-13279` | `apps/api/src/modules/purchase/purchase.ts:2202-2330` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1401-1458` | - |
| PUR-248 | Edit keeps voucher number, hidden number and time | `TR_PURC.cs:12658-12668` | `apps/api/src/modules/purchase/purchase.ts:2311-2316` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:532` | - |
| PUR-249 | Tagged item code locked in edit | `TR_PURC.cs:10181-10191` | `apps/api/src/modules/purchase/purchase.ts:2249-2260` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:961` | - |
| PUR-250 | New bill after Cancel or Save starts with an empty footer | `TR_PURC.cs:11511-11727` | `apps/web/app/(app)/txn/purchase/page.tsx:368` | SAME | `apps/web/test/features/modules/purchaseDesktopEntry.mjs:37` | - |
| PUR-251 | Delete: question and done message | `TR_PURC.cs:13450-13488` | `apps/web/app/(app)/txn/purchase/page.tsx:411-434` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2745-2826` | - |
| PUR-252 | Delete: lock date | `TR_PURC.cs:13424-13428` | `apps/api/src/modules/purchase/purchase.ts:2370-2372` | NOT-PROVEN | - | Same rule in code; the opened lock cases are for edit. |
| PUR-253 | Delete: rights | `TR_PURC.cs:13429-13433` | `apps/api/src/modules/shared/saveGuards.ts:266-300` | NOT-PROVEN | - | The voucher flag or the user's Delete right is read; no Purchase case opened. |
| PUR-254 | Delete: refused when a tag is sold | `TR_PURC.cs:13436-13441` | `apps/api/src/modules/purchase/purchase.ts:1834-1892` | SAME | `apps/api/test/purchaseWpT1.routes.db.test.ts:338` | - |
| PUR-255 | Delete: refused when linked to a sale | `TR_PURC.cs:13443-13448` | `apps/api/src/modules/purchase/purchase.ts:2373-2375` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1501-1591` | - |
| PUR-292 | A purchase with a Purchase Return: delete, or an edit that takes the returned goods off | `TR_PURC.cs:13415-13460` | `apps/api/src/modules/shared/linkedReturns.ts:1-10` | WEB-CHANGE | `apps/api/test/wholeDay2Corrections.routes.db.test.ts` (purchase 1) | desktop-adaptations.md "Linked returns (WP-FX15)". Stock. A returned tag was refused already (PUR-254); the web refuses for loose goods too and names the return. |
| PUR-256 | F1 in HuId 4 unlocks a linked bill for delete | `TR_PURC.cs:16022-16027` | `apps/api/src/modules/purchase/purchase.ts:2373-2375` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:1501-1591` | Decision 2B: a linked purchase is changed only from its sale. |
| PUR-257 | Delete: books and stock reversed | `TR_PURC.cs:13467-13487` | `apps/api/src/modules/purchase/purchase.ts:2384-2398` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1460-1499` | - |
| PUR-258 | Delete: DELETE_DATA log | `TR_PURC.cs:13452-13455` | `apps/api/src/modules/purchase/purchase.ts:2399-2417` | SAME | `apps/api/test/purchase.lifecycle.db.test.ts:1054` | - |
| PUR-259 | Delete: tag serials removed | `TR_PURC.cs:13460-13466` | `apps/api/src/modules/purchase/purchase.ts:2384` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts:449-512` | - |
| PUR-260 | Delete: tag photos removed | `TR_PURC.cs:13463-13464` | `apps/api/src/modules/images/tagImages.ts:10-40` | SAME | `apps/api/test/purchaseWpT1g.routes.db.test.ts` (B235) | ENTITY_IMAGE, where the web keeps the photo, and TAG_IMAGE_DATA lose the row of each deleted tag; Tag Opening does the same. |
| PUR-261 | Unsaved tag delete blocks Cancel and Exit | `TR_PURC.cs:13688-13694` | `apps/web/app/(app)/txn/purchase/page.tsx:578-581` | WEB-CHANGE | - | The web deletes nothing until Save, so there is nothing to protect (G200). |

## Numbering, rights and navigation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-262 | Next number shown and used | `TR_PURC.cs:11702-11714` | `apps/web/app/(app)/txn/purchase/page.tsx:384-385` | SAME | `apps/web/test/features/modules/purchaseUiLeftovers.mjs:24-62` | - |
| PUR-263 | Vch No: Enter opens a bill, Up and Down step | `TR_PURC.cs:13981-14014` | `apps/web/components/VoucherNumberKeys.tsx:62-103` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2014-2080` | - |
| PUR-264 | "Last Record..." after the last bill | `TR_PURC.cs:14088-14096` | `apps/web/components/VoucherNumberKeys.tsx:81-88` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2014-2080` | - |
| PUR-265 | Buttons "<" and ">" | `TR_PURC.cs:14059-14117` | `apps/web/components/ContraStepButtons.tsx:18-73` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs` (keyboard.vch-no-keys) | Two buttons beside the number box; they do what Down and Up do. |
| PUR-266 | F1 button: list of saved bills | `TR_PURC.cs:13786-13814` | `apps/web/components/VoucherHelp.tsx:80-123`; `apps/api/src/modules/vouchers/voucherHelp.ts:47-85` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs` (keyboard.vch-no-keys); `apps/api/test/purchaseWpT1g.routes.db.test.ts` | The help window lists every bill of the book with the desktop columns and its search box, the newest current. |
| PUR-267 | Alt+S saves | `TR_PURC.cs:4300-4330` | `apps/web/app/(app)/txn/purchase/page.tsx:564-585` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:2229-2255` | - |
| PUR-268 | Cancel clears the form | `TR_PURC.cs:13685-13701` | `apps/web/app/(app)/txn/purchase/page.tsx:579` | NOT-PROVEN | - | It clears the entry grids in code. What it leaves behind is the footer row under Edit and delete. |
| PUR-269 | Exit | `TR_PURC.cs:12335-12345` | `apps/web/app/(app)/txn/purchase/page.tsx:581` | NOT-PROVEN | - | The web goes back one page; no case clicks it. |
| PUR-270 | Esc goes from tags to the totals | `TR_PURC.cs:13494-13526` | `apps/web/app/(app)/txn/purchase/page.tsx:707-716` | NOT-PROVEN | - | Both go to the discount cell; the opened case stops at the tag grid. |
| PUR-271 | Esc on the totals goes to Employee | `TR_PURC.cs:13527-13532` | `apps/web/app/(app)/txn/purchase/page.tsx:110-130` | NOT-PROVEN | - | No case presses Esc on the totals. |
| PUR-272 | Esc on an untouched form closes it | `TR_PURC.cs:13533-13535` | `apps/web/app/(app)/txn/purchase/page.tsx:581` | NOT-PROVEN | - | No case tries it. |
| PUR-273 | Hold on a double click on Save | `TR_PURC.cs:12426` | `apps/web/app/(app)/txn/purchase/page.tsx:453-466` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1989-2012` | - |
| PUR-274 | Bill opened from a ledger or report line | `TR_PURC.cs:13705-13783` | `apps/web/app/(app)/txn/purchase/page.tsx:288-293` | NOT-PROVEN | - | The web opens it from the page address; no case opened. |

## Print and share

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| PUR-275 | Bill prints by itself after Save | `TR_PURC.cs:13368-13369` | `apps/web/app/(app)/txn/purchase/page.tsx:541-545` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:871-904` | - |
| PUR-276 | Print right needed | `TR_PURC.cs:13545-13549` | `apps/web/app/(app)/txn/purchase/page.tsx:436-442` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1915-1952` | - |
| PUR-277 | Print Menu with copies after Save | `TR_PURC.cs:13550-13554` | `apps/web/app/(app)/txn/purchase/page.tsx:949-955` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs:1724-1755` | - |
| PUR-278 | Print Menu for a reopened bill | `TR_PURC.cs:13550-13554` | `apps/web/app/(app)/txn/purchase/page.tsx:582-584` | SAME | `apps/web/test/features/modules/purchaseInvoice.mjs` (print.copies) | Print on a reopened bill opens the Print Menu. |
| PUR-279 | Tax book prints the GST bill, others the plain bill | `TR_PURC.cs:13638-13645` | `apps/api/src/modules/purchase/purchasePrint.ts:57-59` | SAME | `apps/api/test/purchasePrint.routes.db.test.ts:137-148` | - |
| PUR-280 | GST bill: copy names Original, Duplicate, Triplicate | `TR_PURC.cs:13656-13674` | `apps/api/src/modules/purchase/purchasePrint.ts:84-88` | SAME | `apps/api/test/purchasePrint.test.ts:80-108` | - |
| PUR-281 | GST bill: item, tax and total figures | `TR_PURC.cs:13638-13641` | `apps/api/src/modules/purchase/purchasePrint.ts:193-249` | NOT-PROVEN | `apps/api/test/purchasePrint.test.ts:80-108` | The cases check captions, product name and cash, not every amount. |
| PUR-282 | Plain bill: touch, west, fine and total figures | `TR_PURC.cs:13642-13645` | `apps/api/src/modules/purchase/purchasePrint.ts:254-327` | SAME | `apps/api/test/purchasePrint.test.ts:110-126` | - |
| PUR-283 | Plain bill: opening balances | `TR_PURC.cs:13612-13618` | `apps/api/src/modules/purchase/purchasePrint.ts:91-129` | SAME | `apps/api/test/purchasePrint.routes.db.test.ts:149-157` | - |
| PUR-284 | Plain bill: closing amount when sent straight to the printer | `TR_PURC.cs:13613`, `TR_PURC.cs:13658` | `apps/api/src/modules/purchase/purchasePrint.ts:91-129` | WEB-CHANGE | WIN2 D4; `apps/api/test/purchasePrint.routes.db.test.ts:149-158` | The desktop prints 0.00 because InVoiceType replaces ClAmt; the web prints the real closing balance (desktop-adaptations, Purchase Invoice print). |
| PUR-285 | Plain bill: minus or Dr/Cr sign on balances | `DC_Main.cs:1451-1466`, `TR_PURC.cs:13612-13619` | `apps/api/src/modules/purchase/purchasePrint.ts:91-129` | SAME | WIN2 D4; `apps/api/test/purchasePrint.routes.db.test.ts` | Signed Sum(CR - DR), Cr above zero and Dr otherwise: a debit balance prints "-500.00 Dr" (measured by Windows). |
| PUR-286 | Silver balances to 2 decimals unless the setting asks for 3 | `TR_PURC.cs:13618-13619` | `apps/api/src/modules/purchase/purchasePrint.ts:261-262` | SAME | `apps/api/test/purchasePrint.test.ts` `PUR-286` | - |
| PUR-287 | View on screen with zoom | `TR_PURC.cs:13675-13681` | `apps/web/app/(app)/txn/purchase/page.tsx:969-978` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:871-904` | The web shows the bill inside the page (B122). |
| PUR-288 | Print question for old gold made from a sale | `TR_PURC.cs:13283-13318` | `apps/web/app/(app)/txn/purchase/page.tsx:555-562` | NOT-PROVEN | - | The linked window belongs to the Sales screen; its print question was not traced here. |
| PUR-289 | Print from the recent list | `TR_PURC.cs:13786-13814` | `apps/web/components/VoucherList.tsx:189-204` | WEB-CHANGE | `apps/web/test/features/modules/purchaseInvoice.mjs:1915-1952` | Web extra beside each bill in the recent list. |
| PUR-290 | WhatsApp or e-mail of the bill | `TR_PURC.cs:13556-13598` | `apps/web/components/VoucherList.tsx:205-217` | WEB-CHANGE | - | The desktop path needs its messaging setup or the report type switch. The web opens a WhatsApp message with the bill's details. |
| PUR-293 | Tag grid of a purchase opened from a sale or an order | `TR_PURC.cs:8890-8899` | `apps/web/components/LinkedOldPurchaseModal.tsx:1` | DIFFERENT | - | The desktop opens the whole purchase form there, so a tag can be given to an old gold line. The web window has the item lines without the tag grid. Package C10. |

## Unreachable in Lite

About 71 branches were skipped: 1 Purchase Quotation (PR QUOT) branch, 13 Karigar Receipt and 20 Old Item Sales branches of the same form, 23 comparisons with single customer serial numbers, and 14 tests on the edition letter that lead to Enterprise, Standard or other editions (branch update panel, bill image, change log, tag barcode extras). Settings TRAD_FINE and TAG_RPT have no Lite screen that writes them, so only their default was read.

## Not done

- `TR_PURC_HM` (the hallmark purchase form used when `PURC_WITH_HMTAX` is Y) is a separate form and was not compared.
- No test was run and no screen was opened; verdicts come from reading both sources and the named tests.
