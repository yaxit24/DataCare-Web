# Only Tag Entry

Desktop form `TR_TAG_OPBL.cs` on a `TAG GEN` book (`MDI_FORM.cs:8481-8489`), menu Other; web screen
`/txn/tag-opening?mode=TAG GEN`. It makes tags out of loose stock. Form, grid, stones, pictures, label print, checks and keys are
those of Tag Opening on both sides: every row of [tag-opening.md](tag-opening.md) (TOP) counts here too, except its stock row and
its rows about carried openings. This file holds only what the TAG GEN book does differently.

## Open and header

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| OTE-001 | Menu asks for a book of the kind TAG GEN | MDI_FORM.cs:8481-8489 | `apps/web/app/(app)/txn/tag-opening/page.tsx:220-223`; `apps/web/app/(app)/txn/tag-opening/page.tsx:1020-1025` | SAME | apps/web/test/features/modules/tagOpening.mjs (entry.menu-books) | - |
| OTE-002 | Stock item code and name, pieces, gross and net boxes show only for this book | TR_TAG_OPBL.cs:10124-10148 | `apps/web/app/(app)/txn/tag-opening/page.tsx:922-966` | DIFFERENT | - | Desktop shows name, pieces, gross and net as boxes beside the stock item code (`TR_TAG_OPBL.cs:10124-10132`). Web shows one line of text under it. ([audit](../web-change-audit.md), class D.) Recorded until then as: desktop-adaptations.md "Tag Opening and Only Tag Entry (WP-M2)", Stock item header: one line under the code. |
| OTE-003 | Enter in It Type goes to the stock item code | TR_TAG_OPBL.cs:12581-12585 | `apps/web/app/(app)/txn/tag-opening/page.tsx:905-916` | SAME | apps/web/test/features/modules/tagOpening.mjs (u265.date-enter-and-save-clears) | - |
| OTE-004 | Stock item help by It Type: ItemName, ItCode, Group | TR_TAG_OPBL.cs:12185-12208 | `apps/web/app/(app)/txn/tag-opening/page.tsx:939-953`; `apps/api/src/modules/stock/tagOpeningLinks.ts:338-440` | SAME | apps/web/test/features/modules/tagOpeningWpM2.mjs (wpm2.item-type-help); apps/api/test/tagOpeningWpM2.db.test.ts (U21) | - |
| OTE-005 | A known code goes to the first ItCode of the grid | TR_TAG_OPBL.cs:12210-12235 | `apps/web/app/(app)/txn/tag-opening/page.tsx:926-934`; `apps/web/app/(app)/txn/tag-opening/page.tsx:630-631` | SAME | apps/web/test/features/modules/tagOpening.mjs (u284.stock-item-enter-to-grid) | - |
| OTE-006 | Pieces, gross and net of the item in stock | TR_TAG_OPBL.cs:12221-12234 | `apps/api/src/modules/stock/tagOpeningLinks.ts:227-287` | SAME | apps/web/test/features/modules/tagOpeningWpM2.mjs (wpm2.stock-item-header); apps/api/test/tagOpeningWpM2.db.test.ts (U17) | Stock. Counted up to the voucher date in the open year on both. |
| OTE-007 | Balance of the stock item after reopening a saved voucher | TR_TAG_OPBL.cs:10219-10225 | `apps/web/app/(app)/txn/tag-opening/page.tsx:678` | SAME | apps/web/test/features/modules/tagOpeningDesktop.mjs (desktop.only-tag-entry-lot) | - |
| OTE-008 | Lot No with help, balance, stock item, touch, wastage and karigar of the lot | TR_TAG_OPBL.cs:12983-13082 | `apps/web/app/(app)/txn/tag-opening/page.tsx:555-595`; `apps/api/src/modules/stock/tagOpeningHelps.ts:188` | SAME | apps/web/test/features/modules/tagOpeningDesktop.mjs (desktop.only-tag-entry-lot); apps/api/test/tagOpeningHelps.db.test.ts (OTE-008) | Metal, only with PURC_LOT Y. |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| OTE-009 | "Stock item code Insert First..." | TR_TAG_OPBL.cs:10619-10624 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:544-546` | SAME | apps/api/test/tagOpeningWpM2.db.test.ts (U110); apps/api/test/tagOpeningStock.db.test.ts (Only Tag Entry needs the stock item) | - |
| OTE-010 | Tags heavier than the loose stock of the item | TR_TAG_OPBL.cs:10535-11138 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:537-621` | SAME | apps/api/test/tagOpeningStock.db.test.ts (Only Tag Entry needs the stock item, then writes I rows and one O row for the stock item) | Stock: neither side refuses; the loose stock goes below zero. |
| OTE-011 | MAIN_STOCK: one "in" row per tag, type I, and one "out" row of the stock item for the voucher's totals | TR_TAG_OPBL.cs:11118-11120; Ac_Stock.cs:22-36 | `apps/api/src/modules/stock/tagOpeningRows.ts:85` | SAME | apps/api/test/tagOpeningStock.db.test.ts; apps/web/test/features/modules/tagOpening.mjs (field.only-tag-entry-stock) | Stock and metal. |
| OTE-012 | Pieces 0 on a tag | Ac_Stock.cs:28-32; TR_TAG_OPBL.cs:10774 | `apps/api/src/modules/stock/tagOpeningRows.ts:86` | SAME | apps/api/test/tagOpeningKeepsColumns.db.test.ts (OTE-012) | Stock. |
| OTE-013 | Lot number saved with the voucher and shown again | TR_TAG_OPBL.cs:10694; TR_TAG_OPBL.cs:10211-10218 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:974` | SAME | apps/api/test/tagOpeningKeepsColumns.db.test.ts (OTE-013/014); apps/web/test/features/modules/tagOpeningDesktop.mjs (desktop.only-tag-entry-lot) | - |
| OTE-014 | LOT_DETL: one "out" row per tag for the lot | TR_TAG_OPBL.cs:11121-11123; Ac_Stock.cs:623-628 | `apps/api/src/modules/stock/tagOpeningPostings.ts:31` | SAME | apps/api/test/tagOpeningKeepsColumns.db.test.ts (OTE-013/014); apps/web/test/features/modules/tagOpeningDesktop.mjs (desktop.only-tag-entry-lot) | Metal, only with PURC_LOT Y. |
| OTE-015 | DM_DATA for the stones of the tag | TR_TAG_OPBL.cs:11124-11126; Ac_Stock.cs:727-731 | `apps/api/src/modules/stock/tagOpeningPostings.ts:49` | SAME | apps/api/test/tagOpeningKeepsColumns.db.test.ts (TOP-077) | Stones. |

## Delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| OTE-016 | Delete takes the tags out and puts the loose item back | TR_TAG_OPBL.cs:11230-11234 | `apps/api/src/modules/stock/stockVoucherLifecycle.ts:1200` | SAME | apps/api/test/tagOpeningHelps.db.test.ts (OTE-016) | Stock. |

Not reachable in Lite: 1 branch, the stock check of registration XX000XXXX (`:9037-9040`).
