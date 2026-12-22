# Stock Adjust

Desktop form `TR_TAG_CAN.cs` on a `STOCK ADJUST` book (`MDI_FORM.cs:8523-8532`); web screen `/txn/stock-adjust`
(`TagCancelForm` in its Stock Adjust mode), routes `/stock/stock-adjust`. Each line adds to stock (`+`) or takes from it
(`-`), with or without a tag. The form is the one of [tag-cancel.md](tag-cancel.md); a difference written there as a shared
one is repeated here in short, because the user meets it in this menu too.

## Open and header

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| STA-001 | Menu asks for a book of the kind STOCK ADJUST, one book opens directly | MDI_FORM.cs:8523-8532 | `apps/web/components/TagCancelForm.tsx:1103-1106`; `apps/api/src/modules/stock/tagCancel.ts:175-226` | SAME | apps/web/test/features/modules/stockAdjust.mjs (entry.stock-adjust-book-and-grid); apps/api/test/stockAdjust.routes.db.test.ts (keeps the menu to its own right and refuses another menu's book) | - |
| STA-002 | Cursor in Vch No, read-only box, next number, Enter to the date, F1 list, arrows | TR_TAG_CAN.cs:4711-4735; TR_TAG_CAN.cs:5475-5499; TR_TAG_CAN.cs:5662-5783 | `apps/web/components/TagCancelForm.tsx:1108-1183`; `apps/api/src/modules/stock/tagCancel.ts:1194` | SAME | apps/web/test/features/modules/stockAdjust.mjs (entry.first-focus-vch-no, reopen.vch-no-box-is-read-only) | - |
| STA-003 | Date, employee and description boxes, Enter order | TR_TAG_CAN.cs:5696-5722; TR_TAG_CAN.cs:5879-5927 | `apps/web/components/TagCancelForm.tsx:1174-1219` | SAME | apps/web/test/features/modules/stockAdjust.mjs (keyboard.enter-walk-and-alt-s) | - |
| STA-004 | F1 in the date of a saved voucher asks for an edit permission | TR_TAG_CAN.cs:5703-5710 | `apps/web/components/TagCancelForm.tsx:1176-1183` | WEB-CHANGE | - | desktop-adaptations.md "User request on F1 (U14)" and D33. |
| STA-005 | Employee filled with the logged-in user's employee when EMP_AS_USER is Y | TR_TAG_CAN.cs:4706-4710 | `apps/web/components/TagCancelForm.tsx:293-297` | MISSING | - | Installer value N. |
| STA-006 | Old web vouchers of the first Stock Adjust keep their numbers reserved | TR_TAG_CAN.cs:4711-4722 | `apps/api/src/modules/stock/tagCancel.ts:578-600`; `apps/api/src/modules/stock/tagCancel.ts:1192-1194` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (reserves legacy MAIN_STOCK voucher keys); apps/web/test/features/modules/stockAdjust.mjs (migration.legacy-main-stock-number-reservation) | - |

## Grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| STA-007 | Columns as Tag Cancel without LbrRate, LbrAmt and OthAmt, with Sign after Size | TR_TAG_CAN.cs:2514-2566 | `apps/web/components/TagCancelForm.tsx:147-167` | SAME | apps/web/test/features/modules/stockAdjust.mjs (entry.stock-adjust-book-and-grid) | - |
| STA-008 | TagLot shows with PURC_LOT, ItmLot with ITM_WITH_LOT_STK | TR_TAG_CAN.cs:2516-2539 | `apps/web/components/TagCancelForm.tsx:155-162`; `apps/web/lib/tagCancelVoucher.ts:205-216` | SAME | apps/web/test/features/modules/stockAdjust.mjs (settings.purchase-lot-tag-lot) | Both N in the installer. |
| STA-009 | Column setup hides or renames a column | TR_TAG_CAN.cs:2710-2727 | `apps/web/components/TagCancelForm.tsx:237-249` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (U230); apps/web/test/features/modules/stockAdjust.mjs (u230.company-column-setup-drives-the-grid) | - |
| STA-010 | Enter on a blank TagNo goes on to a line without a tag | TR_TAG_CAN.cs:3866-3868 | `apps/web/components/TagCancelForm.tsx:758-772` | SAME | apps/web/test/features/modules/stockAdjust.mjs (keyboard.enter-walk-and-alt-s) | - |
| STA-011 | A tag in stock fills the row and writes Sign "-" | TR_TAG_CAN.cs:3971-4035 | `apps/web/components/TagCancelForm.tsx:386-419`; `apps/web/lib/tagCancelVoucher.ts:445-468` | SAME | apps/web/test/features/modules/stockAdjust.mjs (u266.typed-tag-fills-sign-and-moves-on) | - |
| STA-012 | The cursor goes to the next row after a tag | TR_TAG_CAN.cs:4077-4085 | `apps/web/components/TagCancelForm.tsx:410-413` | SAME | apps/web/test/features/modules/stockAdjust.mjs (u266.typed-tag-fills-sign-and-moves-on) | - |
| STA-013 | A new row starts with the sign of the row above | TR_TAG_CAN.cs:2835-2838 | `apps/web/lib/tagCancelVoucher.ts:315-342` | SAME | apps/web/test/features/modules/stockAdjust.mjs (children.lines-copy-the-sign); apps/web/test/tagCancelVoucher.test.ts (starts a row with the row above's sign) | - |
| STA-014 | "Please Insert Item Sign + or - then Try" on Enter in Sign | TR_TAG_CAN.cs:4258-4264 | `apps/web/components/TagCancelForm.tsx:990-1011` | SAME | apps/web/test/features/modules/stockAdjust.mjs (required.sign-refusals) | - |
| STA-015 | Save with an empty Sign | TR_TAG_CAN.cs:5138-5141; Ac_Stock.cs:54 | `apps/api/src/modules/stock/tagCancelRows.ts:717-723` | DIFFERENT | - | Stock: the desktop checks the sign only on Enter; a line whose sign was skipped with the mouse is saved with a blank sign and counted as going out. The web refuses the save with the sign message. Not in desktop-adaptations.md. |
| STA-016 | ItCode help, unknown Counter help, counter of the main stock on a line without a tag | TR_TAG_CAN.cs:4191-4257 | `apps/web/components/TagCancelForm.tsx:834-886`; `apps/web/components/TagCancelForm.tsx:481-510` | SAME | apps/web/test/features/modules/stockAdjust.mjs (u231.blank-itcode-opens-item-help-and-counter-help, b251.tagless-line-counter-from-help-is-saved) | - |
| STA-017 | TagLot help: lots with weight left, every year | TR_TAG_CAN.cs:4089-4138 | `apps/web/components/TagCancelForm.tsx:965-988`; `apps/api/src/modules/stock/stockAdjustLots.ts:60-100` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (lists the TagLot help from LOT_DETL); apps/web/test/features/modules/stockAdjust.mjs (settings.purchase-lot-help-lists-every-lot) | - |
| STA-018 | ItmLot help: loose lots with weight left | TR_TAG_CAN.cs:4140-4189 | `apps/web/components/TagCancelForm.tsx:965-988`; `apps/api/src/modules/stock/stockAdjustLots.ts:60-100` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (lists the TagLot help from LOT_DETL and the ItmLot help from loose MAIN_STOCK) | - |
| STA-019 | A lot fills item, pieces, gross, net and less weight | TR_TAG_CAN.cs:4113-4137 | `apps/web/lib/tagCancelVoucher.ts:610-633` | SAME | apps/web/test/tagCancelVoucher.test.ts (fills a loose row from the chosen lot) | - |
| STA-020 | A lot chosen on a row that holds a tag | TR_TAG_CAN.cs:4113-4137 | `apps/web/lib/tagCancelVoucher.ts:621-632` | DIFFERENT | - | Stock: the desktop puts the lot's item and weights over the tag's; the web keeps the tag's and only adds the lot number. PURC_LOT or ITM_WITH_LOT_STK must be on. |
| STA-021 | Lots cannot be changed on a saved voucher | TR_TAG_CAN.cs:2972-2987 | `apps/web/components/TagCancelForm.tsx:965-988`; `apps/api/src/modules/stock/tagCancelRows.ts:725-739` | DIFFERENT | - | The desktop makes TagLot and ItmLot read-only after reopening; the web lets them be changed and moves the lot stock with it. |
| STA-022 | Net, fine, karigar figures and item amount | TR_TAG_CAN.cs:3335-3612 | apps/web/lib/tagCancelVoucher.ts:589-594; packages/core/src/tagCancelLine.ts:214-317 | SAME | apps/web/test/features/modules/stockAdjust.mjs (formula.loose-net-and-fine); packages/core/test/tagCancelLine.test.ts (tagCancelRecompute) | Metal. |
| STA-023 | LbrAmt and OthAmt are hidden but still worked out and saved | TR_TAG_CAN.cs:3616-3652; TR_TAG_CAN.cs:5160-5163 | `apps/api/src/modules/stock/tagCancelRows.ts:624`; `apps/api/src/modules/stock/tagCancelRows.ts:761-781` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (runs the whole lifecycle) | - |
| STA-024 | A tag number twice in stock opens a short list | TR_TAG_CAN.cs:3939-3970 | `apps/web/components/TagCancelForm.tsx:452-453` | DIFFERENT | - | The web shows a message to pick from the list with F1. |
| STA-025 | "Duplicate Tag No" | TR_TAG_CAN.cs:3927-3937 | `apps/web/components/TagCancelForm.tsx:389-393`; `apps/api/src/modules/stock/tagCancel.ts:685-694` | SAME | apps/api/test/tagCancelLifecycle.db.test.ts (V5: refuses the same tag number twice) | - |
| STA-026 | Enter in GrWt must be above 0 and then goes to the stone grid | TR_TAG_CAN.cs:4265-4279 | apps/web/components/GridKeyboard.tsx:64-72 | DIFFERENT | - | The web accepts 0 and goes to LsWt. |
| STA-027 | Ctrl+D asks and removes the row | TR_TAG_CAN.cs:3719-3761 | `apps/web/components/TagCancelForm.tsx:347-357` | SAME | apps/web/test/features/modules/tagCancel.mjs (edit.add-a-tag); apps/api/test/tagCancelLifecycle.db.test.ts (V2) | - |
| STA-028 | Stone grid column setup (book TAG_IDTL) | TR_TAG_CAN.cs:1929-1945 | `apps/web/components/TagCancelForm.tsx:173-185` | MISSING | - | The web always shows the same eleven stone columns. |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| STA-029 | Company type B, year, lock date, right and tag id refusals | TR_TAG_CAN.cs:4957-5024 | `apps/api/src/modules/stock/tagCancel.ts:655-675`; `apps/api/src/modules/stock/tagCancel.ts:829-835` | SAME | apps/web/test/features/modules/stockAdjust.mjs (wpm2.no-tag-id-refusal); apps/api/test/tagCancelLifecycle.db.test.ts (V9); apps/api/test/tagCancel.routes.db.test.ts (type B company) | - |
| STA-030 | Licence expiry refusal | TR_TAG_CAN.cs:4957-4961 | - | WEB-CHANGE | - | desktop-adaptations.md, Licence and registration. |
| STA-031 | Editing a voucher whose saved date is locked, after moving the date | TR_TAG_CAN.cs:4974-4979 | `apps/api/src/modules/stock/tagCancel.ts:722-725` | DIFFERENT | - | Stock: the web refuses, the desktop checks the date on the screen only. |
| STA-032 | Register rows with the typed sign, TagLot and ItmLot | TR_TAG_CAN.cs:5099-5189 | `apps/api/src/modules/stock/tagCancelRows.ts:820-878` | SAME | apps/web/test/features/modules/stockAdjust.mjs (create.signed-register-and-stock); WIN2-QA-2.md row "Stock Adjust" | - |
| STA-033 | MAIN_STOCK: "+" goes in (type I), "-" goes out (type O) | TR_TAG_CAN.cs:5269-5271; Ac_Stock.cs:48-55 | `apps/api/src/modules/stock/tagCancelRows.ts:925-1004` | SAME | apps/web/test/features/modules/stockAdjust.mjs (branch.plus-tag-adds-stock, create.signed-register-and-stock); WIN2-QA-2.md row "Stock Adjust" | Stock. |
| STA-034 | LOT_DETL: one row per line with a TagLot, with the line's sign | TR_TAG_CAN.cs:5273-5275; Ac_Stock.cs:629-632 | `apps/api/src/modules/stock/tagCancelRows.ts:1012-1046` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (runs the whole lifecycle: ... the tag lot) | Stock. |
| STA-035 | No DM_DATA rows from this menu | TR_TAG_CAN.cs:5272; Ac_Stock.cs:797-800 | `apps/api/src/modules/stock/tagCancelRows.ts:1058` | SAME | apps/api/test/tagCancelRows.test.ts (posts DM_DATA ... in cancel mode only) | Stones of an adjusted tag stay in the diamond stock on both. |
| STA-036 | A "+" line on a tag adds stock and its deletion gives nothing back | TR_TAG_CAN.cs:5269-5275; TR_TAG_CAN.cs:5350-5358 | `apps/api/src/modules/stock/tagCancel.ts:503-513`; `apps/api/src/modules/stock/tagCancel.ts:836-857` | SAME | apps/api/test/stockAdjust.routes.db.test.ts (a + tag line adds the tag's stock) | - |
| STA-037 | A tag line with no pieces, weight or amount; an opened voucher emptied and saved | TR_TAG_CAN.cs:5053; TR_TAG_CAN.cs:5108 | `apps/api/src/modules/stock/tagCancel.ts:682-683`; `apps/api/src/modules/stock/tagCancel.ts:936-941` | DIFFERENT | - | Stock: skipped or deleted silently on the desktop, refused on the web. See tag-cancel.md. |
| STA-038 | Employee code not in the master | TR_TAG_CAN.cs:5080 | `apps/api/src/modules/stock/tagCancel.ts:273-286` | DIFFERENT | - | Saved as typed on the desktop, refused on the web. |
| STA-039 | Edit flips a sign or changes a line and rewrites the stock | TR_TAG_CAN.cs:5050-5052; TR_TAG_CAN.cs:5269-5275 | `apps/api/src/modules/stock/tagCancel.ts:751-760` | SAME | apps/web/test/features/modules/stockAdjust.mjs (edit.flip-a-sign) | - |
| STA-040 | After the save the form is clear and the print choice opens | TR_TAG_CAN.cs:5304-5307 | `apps/web/components/TagCancelForm.tsx:704-723` | SAME | apps/web/test/features/modules/stockAdjust.mjs (u229.save-clears-to-next-voucher-and-opens-print-menu) | - |

## Delete, keys, print

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| STA-041 | Delete question, log rows, register, stock and lot rows removed | TR_TAG_CAN.cs:5331-5361 | `apps/web/components/TagCancelForm.tsx:731-748`; `apps/api/src/modules/stock/tagCancel.ts:1256-1307` | SAME | apps/web/test/features/modules/stockAdjust.mjs (delete.question-and-reversal) | - |
| STA-042 | Lock date and right are checked before the question | TR_TAG_CAN.cs:5338-5345 | `apps/web/components/TagCancelForm.tsx:731-748` | DIFFERENT | - | The web asks first and refuses afterwards. |
| STA-043 | Rights: view, new, edit, delete, print, one right for Stock Adjust | TR_TAG_CAN.cs:4405-4412 | `apps/api/src/routes/txn.ts:5133-5149` | SAME | apps/web/test/features/modules/stockAdjust.mjs (rights.no-stock-adjust-right); apps/api/test/stockAdjust.routes.db.test.ts (keeps the menu to its own right) | - |
| STA-044 | Esc closes an unchanged form, otherwise goes to Employee | TR_TAG_CAN.cs:5364-5382 | `apps/web/components/TagCancelForm.tsx:362` | MISSING | - | Esc only clears the message on the web. |
| STA-045 | Alt keys and one button bar | TR_TAG_CAN.cs:1541-1594 | `apps/web/components/TagCancelForm.tsx:1391-1424` | SAME | apps/web/test/features/modules/stockAdjust.mjs (entry.one-action-bar-with-typed-date, keyboard.enter-walk-and-alt-s) | - |
| STA-046 | TagCanBill print and the print right | TR_TAG_CAN.cs:5386-5438 | `apps/api/src/routes/txn.ts:5149`; `apps/api/src/modules/stock/tagCancelBill.ts:34-171` | SAME | apps/web/test/features/modules/stockAdjust.mjs (print.tag-can-bill) | - |

Not reachable in Lite: the TAG TRFR and TAG ADJ books and the description help on F1 (Advance and Enterprise only).
