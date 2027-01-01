# Product

Desktop form `MS_PRODUCT.cs` opened as Product (`MDI_FORM.cs:7527`), menu Master; web screen `/masters/products`, routes `/masters/product-master`,
table PRODUCT_MAST. The same form is Counter and Scheme Master in other editions.

## Fields and save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MPR-001 | Code, 2 characters; fixed while a product is open | MS_PRODUCT.cs:2217-2261; MS_PRODUCT.cs:2339 | `apps/web/app/(app)/masters/products/page.tsx:291-314` | SAME | apps/web/test/features/modules/productMaster.mjs (field.every-field) | - |
| MPR-002 | Name, 40 characters; Enter on a blank name: "Please Insert Product Name ..." | MS_PRODUCT.cs:2434-2465 | `apps/web/app/(app)/masters/products/page.tsx:315-336` | SAME | apps/web/test/features/modules/productMaster.mjs (required.refusals); apps/api/test/mastersInUse.routes.db.test.ts (a product, a group and an employee renamed) | - |
| MPR-003 | Capital letters, no apostrophe | MS_PRODUCT.cs:2361-2377 | `apps/web/app/(app)/masters/products/page.tsx:302`; `apps/web/app/(app)/masters/products/page.tsx:325`; `apps/api/src/modules/masters/productMaster.ts:81` | SAME | apps/web/test/features/modules/productMaster.mjs (field.typing-rules) | - |
| MPR-004 | Edit without the Edit right: "You Have No Rights....." | MS_PRODUCT.cs:2583-2587 | `apps/web/app/(app)/masters/products/page.tsx:180-181`; `apps/api/src/routes/productMaster.ts:82-85` | SAME | apps/web/test/features/modules/productMaster.mjs (rights.view-only) | - |
| MPR-005 | "Enter Product Code.", "Enter Product Name.", "Please Insert Product Code 2 Digit..." | MS_PRODUCT.cs:2588-2620; MS_PRODUCT.cs:2648-2654 | `apps/web/app/(app)/masters/products/page.tsx:182-190`; `apps/api/src/modules/masters/productMaster.ts:157-160` | SAME | apps/api/test/productMaster.db.test.ts (refuses what MS_PRODUCT refuses, in its order and with its texts, and writes nothing) | - |
| MPR-006 | Code used by another name; name used by another code | MS_PRODUCT.cs:2395-2432; MS_PRODUCT.cs:2467-2504 | `apps/web/app/(app)/masters/products/page.tsx:145-172`; `apps/api/src/modules/masters/productMaster.ts:176-187` | SAME | apps/web/test/features/modules/productMaster.mjs (required.refusals) | - |
| MPR-007 | The row written: code, name, the user of this save, sent mark N | MS_PRODUCT.cs:2655-2658; MS_PRODUCT.cs:2230 | `apps/api/src/modules/masters/productMaster.ts:188-200` | SAME | apps/api/test/productMaster.db.test.ts (an edit writes the signed-in user, and needs the current version of an opened product) | - |
| MPR-008 | A product changed by someone else since it was opened | MS_PRODUCT.cs:2655-2656 | `apps/api/src/modules/masters/productMaster.ts:168-169`; `apps/api/src/modules/masters/productMaster.ts:181` | WEB-CHANGE | - | The web refuses (409); on the desktop the last save wins. |
| MPR-009 | "Data Are Saved.", empty form, list read again | MS_PRODUCT.cs:2659-2664 | `apps/web/app/(app)/masters/products/page.tsx:199-200` | SAME | apps/web/test/features/modules/productMaster.mjs (create.footprint) | - |

## Delete, list and print

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MPR-010 | Delete: the right, a chosen product, the question, then "You Cant Delete Record This Product Use in Itme Master...." or the default products (DM EM FN HM OG OR OS OT RD SN) | MS_PRODUCT.cs:2723-2730; MS_PRODUCT.cs:2769-2802 | `apps/web/app/(app)/masters/products/page.tsx:208-227`; `apps/api/src/modules/masters/productMaster.ts:209-239` | SAME | apps/web/test/features/modules/productMaster.mjs (delete.lifecycle); apps/api/test/productMaster.db.test.ts (deletes an unused product, refuses a blank code, a product an item uses and a default product); apps/api/test/mastersInUse.routes.db.test.ts (what vouchers use is not deleted) | - |
| MPR-011 | List Code and Name by code; the search finds names that start with the text | MS_PRODUCT.cs:2140; MS_PRODUCT.cs:2170-2215; MS_PRODUCT.cs:2506-2527 | `apps/api/src/modules/masters/productMaster.ts:108-121`; `apps/web/app/(app)/masters/products/page.tsx:118-121`; `apps/web/app/(app)/masters/products/page.tsx:358-394` | SAME | apps/web/test/features/modules/productMaster.mjs (lookup.search-list) | - |
| MPR-012 | Double click or Enter in the list opens the product; arrows go to the list, F1 to the search, Backspace shortens it | MS_PRODUCT.cs:2529-2546; MS_PRODUCT.cs:2806-2949 | `apps/web/app/(app)/masters/products/page.tsx:237-273` | SAME | apps/web/test/features/modules/productMaster.mjs (keyboard.desktop-keys) | - |
| MPR-013 | Print does nothing | MS_PRODUCT.cs:1914-1916 | `apps/web/app/(app)/masters/products/page.tsx:345-348` | SAME | apps/web/test/features/modules/productMaster.mjs (output.print-does-nothing) | - |
| MPR-014 | Cancel, Exit, Esc, Alt letters | MS_PRODUCT.cs:2342-2350; MS_PRODUCT.cs:2539-2542 | `apps/web/app/(app)/masters/products/page.tsx:237-250`; `apps/web/app/(app)/masters/products/page.tsx:348-356` | SAME | apps/web/test/features/modules/productMaster.mjs (keyboard.desktop-keys, keyboard.alt-letters, keyboard.esc-with-focus-on-the-page) | - |

Not reachable in Lite: 4 groups: the Counter form, the Scheme Master form with its pictures and app transfer, the server address panel (app scheme setting) and Stock Update.
