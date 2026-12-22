# Only Tag Entry

Desktop form `TR_TAG_OPBL.cs` on a `TAG GEN` book (`MDI_FORM.cs:8481-8489`), menu Other; web screen
`/txn/tag-opening?mode=TAG GEN`. It makes tags out of loose stock. Form, grid, stones, pictures, label print, checks and keys are
those of Tag Opening on both sides: every row of [tag-opening.md](tag-opening.md) (TOP) counts here too, except its stock row and
its rows about carried openings. This file holds only what the TAG GEN book does differently.

## Open and header

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| OTE-001 | Menu asks for a book of the kind TAG GEN | MDI_FORM.cs:8481-8489 | `apps/web/app/(app)/txn/tag-opening/page.tsx:432-435`; `apps/web/app/(app)/txn/tag-opening/page.tsx:1138-1143` | SAME | apps/web/test/features/modules/tagOpening.mjs (entry.menu-books) | - |
| OTE-002 | Stock item code and name, pieces, gross and net boxes show only for this book | TR_TAG_OPBL.cs:10124-10148 | `apps/web/app/(app)/txn/tag-opening/page.tsx:1048-1088` | WEB-CHANGE | - | desktop-adaptations.md "Tag Opening and Only Tag Entry (WP-M2)", Stock item header: one line under the code. |
| OTE-003 | Enter in It Type goes to the stock item code | TR_TAG_OPBL.cs:12581-12585 | `apps/web/app/(app)/txn/tag-opening/page.tsx:1031-1042` | SAME | apps/web/test/features/modules/tagOpening.mjs (u265.date-enter-and-save-clears) | - |
| OTE-004 | Stock item help by It Type: ItemName, ItCode, Group | TR_TAG_OPBL.cs:12185-12208 | `apps/web/app/(app)/txn/tag-opening/page.tsx:1065-1076`; `apps/api/src/modules/stock/tagOpeningLinks.ts:313-415` | SAME | apps/web/test/features/modules/tagOpeningWpM2.mjs (wpm2.item-type-help); apps/api/test/tagOpeningWpM2.db.test.ts (U21) | - |
| OTE-005 | A known code goes to the first ItCode of the grid | TR_TAG_OPBL.cs:12210-12235 | `apps/web/app/(app)/txn/tag-opening/page.tsx:1052-1060`; `apps/web/app/(app)/txn/tag-opening/page.tsx:709-710` | SAME | apps/web/test/features/modules/tagOpening.mjs (u284.stock-item-enter-to-grid) | - |
| OTE-006 | Pieces, gross and net of the item in stock | TR_TAG_OPBL.cs:12221-12234 | `apps/api/src/modules/stock/tagOpeningLinks.ts:212-262` | SAME | apps/web/test/features/modules/tagOpeningWpM2.mjs (wpm2.stock-item-header); apps/api/test/tagOpeningWpM2.db.test.ts (U17) | Stock. Counted up to the voucher date in the open year on both. |
| OTE-007 | Balance of the stock item after reopening a saved voucher | TR_TAG_OPBL.cs:10219-10225 | `apps/web/app/(app)/txn/tag-opening/page.tsx:687-702` | DIFFERENT | - | The desktop shows only the name; the web shows the balance too, after this voucher's own weight went out. |
| OTE-008 | Lot No with help, balance, stock item, touch, wastage and karigar of the lot | TR_TAG_OPBL.cs:12983-13082 | `apps/web/app/(app)/txn/tag-opening/page.tsx:1146-1166` | MISSING | - | Metal, only with PURC_LOT Y: on the web a lot is plain text and brings nothing. |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| OTE-009 | "Stock item code Insert First..." | TR_TAG_OPBL.cs:10619-10624 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:522-524` | SAME | apps/api/test/tagOpeningWpM2.db.test.ts (U110); apps/api/test/tagOpeningStock.db.test.ts (Only Tag Entry needs the stock item) | - |
| OTE-010 | Tags heavier than the loose stock of the item | TR_TAG_OPBL.cs:10535-11138 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:515-770` | SAME | apps/api/test/tagOpeningStock.db.test.ts (Only Tag Entry needs the stock item, then writes I rows and one O row for the stock item) | Stock: neither side refuses; the loose stock goes below zero. |
| OTE-011 | MAIN_STOCK: one "in" row per tag, type I, and one "out" row of the stock item for the voucher's totals | TR_TAG_OPBL.cs:11118-11120; Ac_Stock.cs:22-36 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:684-755` | SAME | apps/api/test/tagOpeningStock.db.test.ts; apps/web/test/features/modules/tagOpening.mjs (field.only-tag-entry-stock) | Stock and metal. |
| OTE-012 | Pieces 0 on a tag | Ac_Stock.cs:28-32; TR_TAG_OPBL.cs:10774 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:699`; `apps/api/src/modules/stock/stockVoucherLifecycle.ts:737` | DIFFERENT | - | Stock: the web counts 1 piece in stock and takes 1 piece of the loose item, the desktop 0; the tag's own row says 0 on both. |
| OTE-013 | Lot number saved with the voucher and shown again | TR_TAG_OPBL.cs:10694; TR_TAG_OPBL.cs:10211-10218 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:565`; `apps/api/src/modules/stock/stockVoucherLifecycle.ts:1029-1076` | MISSING | - | Only with PURC_LOT Y: the web does not store it, so after reopening nobody sees which lot the tags came from. |
| OTE-014 | LOT_DETL: one "out" row per tag for the lot | TR_TAG_OPBL.cs:11121-11123; Ac_Stock.cs:623-628 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:756-764` | MISSING | - | Metal, only with PURC_LOT Y: the lot's open weight does not go down on the web, so the same lot can be tagged twice. |
| OTE-015 | DM_DATA for the stones of the tag | TR_TAG_OPBL.cs:11124-11126; Ac_Stock.cs:727-731 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:756-764` | MISSING | - | Stones: as in Tag Opening, the stone stock is not written. |

## Delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| OTE-016 | Delete takes the tags out and puts the loose item back | TR_TAG_OPBL.cs:11230-11234 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:1449-1453` | NOT-PROVEN | - | Stock: the code removes the voucher's MAIN_STOCK rows; no case deletes a TAG GEN voucher and checks the loose item. |

Not reachable in Lite: 1 branch, the stock check of registration VK142NEVK (`:9037-9040`).
