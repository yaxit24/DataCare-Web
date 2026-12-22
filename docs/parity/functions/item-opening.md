# Item Opening

Desktop form `TR_ITM_OPBL.cs` (book `000`, no book help); web screen `/txn/item-opening`, routes
`/stock/item-opening/type/:type` and `/stock/item-opening/rights`. One grid per metal type holds the opening stock of loose
items: every row is stock, metal and value.

## Open and grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| IOP-001 | Menu opens the form without a book question, cursor in Item Type | MDI_FORM.cs:7597-7604; TR_ITM_OPBL.cs:1235-1238 | `apps/web/app/(app)/txn/item-opening/page.tsx:252-257` | SAME | apps/web/test/features/modules/itemOpening.mjs (entry.type-grid) | - |
| IOP-002 | Item Type list: blank, Gold, Silver, Diamond, Real Stone, Emitation, Other, Platinum | TR_ITM_OPBL.cs:1227-1235 | `apps/web/app/(app)/txn/item-opening/page.tsx:458-476`; `packages/core/src/itemOpening.ts:8-16` | SAME | packages/core/test/itemOpening.test.ts (lists the seven desktop metal types in the combo order) | - |
| IOP-003 | Enter on the type lists every item of that type, ordered by type, group and name | TR_ITM_OPBL.cs:1273-1285; TR_ITM_OPBL.cs:1672-1678 | `apps/web/app/(app)/txn/item-opening/page.tsx:290-318`; `apps/api/src/modules/stock/itemOpening.ts:201-209` | SAME | apps/api/test/itemOpening.db.test.ts (lists every item of the type in the desktop order) | - |
| IOP-004 | Cursor then goes to Rtype of row 1 | TR_ITM_OPBL.cs:1679-1682 | `apps/web/app/(app)/txn/item-opening/page.tsx:294` | SAME | apps/web/test/features/modules/itemOpening.mjs (entry.type-grid, keyboard.desktop-keys) | - |
| IOP-005 | Columns Sr., ItCode, Item Name, Rtype, Pcs, GrWt, NetWt, Touch, West%, Fine, Rate, ItmAmt, LType, LRate, LbrAmt, OthAmt, NetAmt | TR_ITM_OPBL.cs:699-758 | `apps/web/app/(app)/txn/item-opening/page.tsx:40-58` | SAME | apps/web/test/features/modules/itemOpening.mjs (field.every-cell); WIN2-VERIFY-1.md row U223 | Narrower cells, recorded. |
| IOP-006 | Saved opening fills the row: pieces "0", weights "0.000", the rest "0.00"; zero cells blank except West% and LRate | TR_ITM_OPBL.cs:1286-1355 | `apps/web/app/(app)/txn/item-opening/page.tsx:142-168`; `apps/api/src/modules/stock/itemOpening.ts:221-262` | SAME | apps/web/test/features/modules/itemOpening.mjs (reopen.unchanged-imported) | - |
| IOP-007 | An opening of another year can fill this year's grid | TR_ITM_OPBL.cs:1286 | `apps/api/src/modules/stock/itemOpening.ts:229-235` | WEB-CHANGE | apps/web/test/features/modules/itemOpening.mjs (history.other-year) | desktop-adaptations.md "Item Opening": the web reads this year's book 000 only. |
| IOP-008 | Rows of the session's data type only | TR_ITM_OPBL.cs:1272; TR_ITM_OPBL.cs:1413 | `apps/api/src/modules/stock/itemOpening.ts:235`; `apps/api/src/modules/stock/itemOpening.ts:312-313` | SAME | apps/api/test/itemOpening.db.test.ts (data types) | - |
| IOP-009 | Cell lengths: ItCode 5, Rtype and LType 1, Item Name 100, Pcs 8, others 10 | TR_ITM_OPBL.cs:843-879 | `apps/web/app/(app)/txn/item-opening/page.tsx:40-58`; `apps/web/app/(app)/txn/item-opening/page.tsx:517` | SAME | apps/web/test/features/modules/itemOpening.mjs (field.every-cell) | - |
| IOP-010 | Item Name and Rtype can be typed over; only Rtype changes the calculation and neither is saved | TR_ITM_OPBL.cs:850-857; TR_ITM_OPBL.cs:1425-1446 | `apps/web/app/(app)/txn/item-opening/page.tsx:176-189`; `apps/web/app/(app)/txn/item-opening/page.tsx:345-360` | SAME | apps/web/test/features/modules/itemOpening.mjs (field.every-cell) | - |
| IOP-011 | Typing in capitals, apostrophe refused | TR_ITM_OPBL.cs:1538-1551 | `apps/web/app/(app)/txn/item-opening/page.tsx:228`; `apps/web/app/(app)/txn/item-opening/page.tsx:522` | SAME | apps/web/test/features/modules/itemOpening.mjs (keyboard.desktop-keys) | - |
| IOP-012 | Total line: Pcs, GrWt, NetWt, Fine, ItmAmt, NetAmt | TR_ITM_OPBL.cs:995-1022 | `apps/web/app/(app)/txn/item-opening/page.tsx:200-214`; `apps/web/app/(app)/txn/item-opening/page.tsx:535-543`; `packages/core/src/itemOpening.ts:128-141` | SAME | packages/core/test/itemOpening.test.ts (totals pieces, weights, fine, item amount and net amount) | - |

## Row calculation

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| IOP-013 | Blank net weight takes the gross weight | TR_ITM_OPBL.cs:945-948 | `packages/core/src/itemOpening.ts:81`; `apps/web/app/(app)/txn/item-opening/page.tsx:190` | SAME | packages/core/test/itemOpening.test.ts (takes the gross weight for a blank net weight) | - |
| IOP-014 | Fine = net x (touch + wastage) / 100 when touch and net are set, else net | TR_ITM_OPBL.cs:949-956 | `packages/core/src/itemOpening.ts:84` | SAME | packages/core/test/itemOpening.test.ts; WIN2-QA-2.md row "Item Opening" | - |
| IOP-015 | Item amount = pieces x rate for rate type P without fine, else fine x rate, else as typed | TR_ITM_OPBL.cs:957-964 | `packages/core/src/itemOpening.ts:86-88`; `apps/web/app/(app)/txn/item-opening/page.tsx:193` | SAME | packages/core/test/itemOpening.test.ts (prices a piece-rated item without fine; keeps a typed amount); apps/web/test/features/modules/itemOpening.mjs (formula.sequence) | - |
| IOP-016 | Labour by LType: P pieces, N net, K net / 1000, G gross, otherwise net; whole rupees, half to even | TR_ITM_OPBL.cs:965-984 | `packages/core/src/itemOpening.ts:92-102` | SAME | packages/core/test/itemOpening.test.ts (works labour by its type and rounds it half to even) | - |
| IOP-017 | Typed LbrAmt stays when LRate is 0 | TR_ITM_OPBL.cs:965 | `packages/core/src/itemOpening.ts:91-92`; `apps/web/app/(app)/txn/item-opening/page.tsx:194` | SAME | apps/web/test/features/modules/itemOpening.mjs (formula.sequence) | - |
| IOP-018 | NetAmt = ItmAmt + LbrAmt + OthAmt | TR_ITM_OPBL.cs:986-990 | `packages/core/src/itemOpening.ts:104` | SAME | packages/core/test/itemOpening.test.ts; WIN2-QA-2.md row "Item Opening" | - |
| IOP-019 | The row is worked out only when a number cell is left with Enter or a click, not with an arrow key | TR_ITM_OPBL.cs:887-920; TR_ITM_OPBL.cs:1592-1627 | `apps/web/app/(app)/txn/item-opening/page.tsx:171-197`; `apps/web/app/(app)/txn/item-opening/page.tsx:324-325` | WEB-CHANGE | apps/web/test/features/modules/itemOpening.mjs (keyboard.desktop-keys) | The page header records it: a cell left with an arrow or by Save keeps its value; the desktop drops the typed value. It is not in desktop-adaptations.md yet. |

## Keys

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| IOP-020 | Enter goes one cell right; from NetAmt to Pcs of the next row; on the last row it adds a row at ItCode | TR_ITM_OPBL.cs:1644-1666 | `apps/web/app/(app)/txn/item-opening/page.tsx:417-424` | SAME | apps/web/test/features/modules/itemOpening.mjs (keyboard.desktop-keys) | - |
| IOP-021 | Enter on an empty ItCode goes to Save | TR_ITM_OPBL.cs:1635-1640 | `apps/web/app/(app)/txn/item-opening/page.tsx:419` | SAME | apps/web/test/features/modules/itemOpening.mjs (keyboard.desktop-keys) | - |
| IOP-022 | Arrow keys move one cell | TR_ITM_OPBL.cs:1599-1628 | `apps/web/app/(app)/txn/item-opening/page.tsx:402-433` | SAME | apps/web/test/features/modules/itemOpening.mjs (keyboard.desktop-keys) | - |
| IOP-023 | Esc closes an unchanged screen, otherwise goes to Save | TR_ITM_OPBL.cs:1553-1570 | `apps/web/app/(app)/txn/item-opening/page.tsx:436-443` | SAME | apps/web/test/features/modules/itemOpening.mjs (keyboard.esc-with-focus-on-the-page) | Both compare total gross plus net weight only, so an amount-only change is lost on Esc on both. |

## Save and delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| IOP-024 | "You Have No Rights....." on Save without the edit right | TR_ITM_OPBL.cs:1400-1403 | `apps/web/app/(app)/txn/item-opening/page.tsx:329`; `apps/api/src/routes/itemOpening.ts:52-53` | SAME | apps/web/test/features/modules/itemOpening.mjs (rights.view-only) | - |
| IOP-025 | "Please Select Metaltype...." | TR_ITM_OPBL.cs:1405-1408 | `apps/web/app/(app)/txn/item-opening/page.tsx:330`; `apps/api/src/modules/stock/itemOpening.ts:151-156` | SAME | apps/api/test/itemOpening.db.test.ts (refuses with the desktop messages) | - |
| IOP-026 | Save after the type was changed without Enter | TR_ITM_OPBL.cs:1414-1455 | `apps/web/app/(app)/txn/item-opening/page.tsx:331-335` | WEB-CHANGE | apps/web/test/features/modules/itemOpening.mjs (lookup.change-type) | Page header: refused. The desktop would replace the chosen type's whole opening with the other type's rows. Not in desktop-adaptations.md yet. |
| IOP-027 | ITM_OPBL: type's rows deleted, one row per grid row with gross + pieces not 0, SR_NO = grid row | TR_ITM_OPBL.cs:1414-1451 | `apps/api/src/modules/stock/itemOpening.ts:306-323`; `apps/api/src/modules/stock/itemOpening.ts:350-408` | SAME | apps/api/test/itemOpening.db.test.ts (saves the grid as ITM_OPBL rows in book 000); WIN2-QA-2.md row "Item Opening" | - |
| IOP-028 | A row with a weight and no item code | TR_ITM_OPBL.cs:1423-1431 | `apps/api/src/modules/stock/itemOpening.ts:341-349` | WEB-CHANGE | apps/web/test/features/modules/itemOpening.mjs (refusal.type-and-item) | Refused; the desktop writes stock for a blank item. Recorded in the module header, not in desktop-adaptations.md yet. |
| IOP-029 | MAIN_STOCK: one ITOBL row per line, + sign, dated the day before the year, karigar columns = item columns, no wastage, ISR_NO 1 (type A) or 2 (type B) | TR_ITM_OPBL.cs:1453-1455; Ac_Stock.cs:11-18 | `apps/api/src/modules/stock/itemOpening.ts:410-458` | SAME | apps/api/test/itemOpening.db.test.ts (ITOBL stock rows dated the day before the year); apps/web/test/features/modules/itemOpening.mjs (create.footprint); WIN2-QA-2.md row "Item Opening" | - |
| IOP-030 | DM_DATA: one row for items that post other details | TR_ITM_OPBL.cs:1456-1458; Ac_Stock.cs:721-724 | `apps/api/src/modules/stock/itemOpening.ts:459-491` | SAME | apps/api/test/itemOpening.db.test.ts (writes the other-detail row only for an item that posts other details) | - |
| IOP-031 | Stock delete also takes other rows of book 000 with the type letter | TR_ITM_OPBL.cs:1453; TR_ITM_OPBL.cs:1509 | `apps/api/src/modules/stock/itemOpening.ts:314-321` | WEB-CHANGE | apps/api/test/itemOpening.db.test.ts (leaves other types and Tag Opening rows alone) | desktop-adaptations.md "Item Opening". |
| IOP-032 | An opening carried by Balance TrFr can be changed or deleted | TR_ITM_OPBL.cs:1414-1455 | `apps/api/src/modules/stock/itemOpening.ts:362-376`; `apps/api/src/modules/stock/itemOpening.ts:508-510` | DIFFERENT | apps/api/test/itemOpening.db.test.ts (Balance TrFr carried rows neither block nor mark a B opening) | Desktop lets the shop change or delete a carried item opening (`TR_ITM_OPBL.cs:1414-1455`). Web refuses every save of that type and sends the operator to the closed year. An architect's decision, "owner may override". The operator is stuck when the closed year is wrong. May move with #556. ([audit](../web-change-audit.md), class D.) Recorded until then as: orchestration/work/WP-23/cases.md, "deliberate difference (architect, 2026-11-22, owner may override)"; not yet in desktop-adaptations.md. Stock: the desktop lets the shop correct a carried opening; the web refuses any save of the type while a carried row differs. |
| IOP-033 | "Data Are Saved." and the form clears | TR_ITM_OPBL.cs:1459-1460 | `apps/web/app/(app)/txn/item-opening/page.tsx:362-363` | SAME | apps/web/test/features/modules/itemOpening.mjs (create.footprint) | - |
| IOP-034 | Two operators on the same type | TR_ITM_OPBL.cs:1414 | `apps/api/src/modules/stock/itemOpening.ts:170-182` | WEB-CHANGE | apps/api/test/itemOpening.db.test.ts (refuses a save or delete from a stale read) | The later save is refused (accepted D17); the desktop overwrites. |
| IOP-035 | Delete: right, "Please Select Item For Delete.", "Are You Sure To Delete All Item Opening From This Record now?", "Delete Success." | TR_ITM_OPBL.cs:1499-1515 | `apps/web/app/(app)/txn/item-opening/page.tsx:371-394` | SAME | apps/web/test/features/modules/itemOpening.mjs (delete.type); apps/api/test/itemOpening.db.test.ts (refuses with the desktop messages) | - |
| IOP-036 | Delete removes stock, other details and the opening of the type | TR_ITM_OPBL.cs:1509-1513 | `apps/api/src/modules/stock/itemOpening.ts:498-514` | SAME | apps/api/test/itemOpening.db.test.ts (reaches stock on hand, and a delete takes it back out) | - |
| IOP-037 | Delete covers both data types | TR_ITM_OPBL.cs:1513 | `apps/api/src/modules/stock/itemOpening.ts:312-322` | WEB-CHANGE | - | The desktop deletes A's and B's opening of the type together; the web only the session's type, so one set of books cannot remove the other's stock (desktop-adaptations.md, WP-FX11). |
| IOP-038 | Lock date | TR_ITM_OPBL.cs:1380-1455 | `apps/api/src/modules/stock/itemOpening.ts:334-376` | NOT-PROVEN | - | Neither side tests the lock date here. |
| IOP-039 | Cancel clears the form | TR_ITM_OPBL.cs:1524-1526 | `apps/web/app/(app)/txn/item-opening/page.tsx:278-287` | SAME | apps/web/test/features/modules/itemOpening.mjs (keyboard.desktop-keys) | - |
| IOP-040 | Print only checks the right ("You Have No Print Rights.....") and prints nothing | TR_ITM_OPBL.cs:1371-1377 | `apps/web/app/(app)/txn/item-opening/page.tsx:396-399` | SAME | apps/web/test/features/modules/itemOpening.mjs (rights.view-only) | - |
| IOP-041 | Exit closes the form | TR_ITM_OPBL.cs:1519-1521 | `apps/web/app/(app)/txn/item-opening/page.tsx:554` | NOT-PROVEN | - | No test presses it. |

## Unreachable in Lite

None: the form has no edition or registration branch. Theme and font code gets no row.
