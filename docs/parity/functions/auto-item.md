# AutoItem

Desktop form `MS_AUTO_ITEM.cs` opened as AutoItem (`MDI_FORM.cs:7547`), menu Master; web screen `/masters/auto-item`, routes `/masters/auto-item`.
One group is chosen and the items of the products marked Y are made (ITEM_MAST).

## Group and grid

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MAI-001 | Opens empty, cursor in Group Code | MS_AUTO_ITEM.cs:2150-2151; MS_AUTO_ITEM.cs:2230-2232; MS_AUTO_ITEM.cs:2241-2259 | `apps/web/app/(app)/masters/auto-item/page.tsx:105-129` | SAME | apps/web/test/features/modules/autoItem.mjs (entry.defaults) | - |
| MAI-002 | Group Code: Enter on an unknown or blank code opens the help with name, code, type, trade type, Hsn | MS_AUTO_ITEM.cs:3434-3459 | `apps/web/app/(app)/masters/auto-item/page.tsx:277-301`; `apps/api/src/modules/masters/autoItem.ts:79-106` | SAME | apps/web/test/features/modules/autoItem.mjs (lookup.group-help-and-grid, lookup.group-help-dialog) | - |
| MAI-003 | The help fills the Hsn code; a group code typed in full does not | MS_AUTO_ITEM.cs:3455-3458; MS_AUTO_ITEM.cs:3474-3478 | `apps/web/app/(app)/masters/auto-item/page.tsx:143-150`; `apps/web/app/(app)/masters/auto-item/groupHsn.ts:1-23` | SAME | apps/web/test/features/modules/autoItem.mjs (lookup.exact-code-keeps-hsn-blank) | Tax: items made after a typed code have no Hsn, on both sides. |
| MAI-004 | Hsn Code box | MS_AUTO_ITEM.cs:1220; MS_AUTO_ITEM.cs:3458; MS_AUTO_ITEM.cs:2901 | `apps/web/app/(app)/masters/auto-item/page.tsx:324-330` | WEB-CHANGE | - | The desktop box takes one typed character; the web box takes ten, so the Hsn can be typed. Recorded in the web source; add it to desktop-adaptations.md. |
| MAI-005 | Grid: every product except HM DM OG OS SN FN RD EM OT, by code; Y in red for a product the group has, else N | MS_AUTO_ITEM.cs:2614-2646 | `apps/api/src/modules/masters/autoItem.ts:109-133`; `apps/web/app/(app)/masters/auto-item/page.tsx:344-375` | SAME | apps/api/test/autoItem.db.test.ts (lists the products but the default ones by code, Y for those the group already has, with the rights) | - |
| MAI-006 | Columns Sr., Pr Code, Pr Name, MinStk, Y/N | MS_AUTO_ITEM.cs:1391-1700 | `apps/web/app/(app)/masters/auto-item/page.tsx:45-59`; `apps/web/app/(app)/masters/auto-item/page.tsx:333-342` | SAME | apps/web/test/features/modules/autoItem.mjs (main.content, field.every-field) | - |
| MAI-007 | Y/N takes Y or N: "Please Enter Y or N and Try Again..."; Enter goes to the next row's Y/N | MS_AUTO_ITEM.cs:3040-3239 | `apps/web/app/(app)/masters/auto-item/page.tsx:233-242` | SAME | apps/web/test/features/modules/autoItem.mjs (keyboard.desktop-keys) | - |
| MAI-008 | Enter in the last row adds a row for another product; a blank Pr Code goes to Save | MS_AUTO_ITEM.cs:3040-3239 | `apps/web/app/(app)/masters/auto-item/page.tsx:229-244` | SAME | apps/web/test/features/modules/autoItem.mjs (children.added-row) | - |
| MAI-009 | MinStk is shown as a whole number | MS_AUTO_ITEM.cs:1869-1956 | `apps/web/app/(app)/masters/auto-item/page.tsx:203-207` | SAME | apps/web/test/features/modules/autoItem.mjs (formula.min-stock-and-letters) | Stock. |
| MAI-010 | Arrows move, F1 copies the cell above, Esc goes from the grid to Save | MS_AUTO_ITEM.cs:2980-3026; MS_AUTO_ITEM.cs:3040-3239 | `apps/web/app/(app)/masters/auto-item/page.tsx:209-260` | SAME | apps/web/test/features/modules/autoItem.mjs (keyboard.desktop-keys) | - |

## Save and the other buttons

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MAI-011 | Needs the Edit right once a group is shown | MS_AUTO_ITEM.cs:2669-2675; MS_AUTO_ITEM.cs:2648 | `apps/web/app/(app)/masters/auto-item/page.tsx:172`; `apps/api/src/routes/autoItem.ts:49-60` | SAME | apps/api/test/autoItem.db.test.ts (follows the clerk's view-only rights row: the grid and help, but no save) | - |
| MAI-012 | Makes an item for every Y row the group does not have: code = product + group, name = product name + group | MS_AUTO_ITEM.cs:2876-2920 | `apps/api/src/modules/masters/autoItem.ts:160-163`; `apps/api/src/modules/masters/autoItem.ts:177-227` | SAME | apps/api/test/autoItem.db.test.ts (makes the Y rows the group lacks as the desktop writes them, and leaves the rest) | Stock. |
| MAI-013 | The item's other columns: safe MAIN, unit GMS, rate per gram, type, trade type and Hsn of the boxes, MinStk, flags N | MS_AUTO_ITEM.cs:2891-2912 | `apps/api/src/modules/masters/autoItem.ts:202-225` | SAME | apps/api/test/autoItem.db.test.ts (makes the Y rows the group lacks as the desktop writes them, and leaves the rest); apps/api/test/autoItem.db.test.ts (gives a made item the desktop's defaults for the columns the grid never sets (B200)) | Tax and stock. |
| MAI-014 | An item the group already has stays as it is, also with N | MS_AUTO_ITEM.cs:2885-2890 | `apps/api/src/modules/masters/autoItem.ts:185-188` | SAME | apps/web/test/features/modules/autoItem.mjs (edit.n-keeps-existing) | - |
| MAI-015 | The code belongs to an item of another group | MS_AUTO_ITEM.cs:2878-2890 | `apps/api/src/modules/masters/autoItem.ts:189-192` | WEB-CHANGE | - | The desktop looks only at the items of this group and tries to insert the code a second time; the web refuses with the name of the other group. |
| MAI-016 | An added row with a product that is not in the product master | MS_AUTO_ITEM.cs:2885-2914 | `apps/api/src/modules/masters/autoItem.ts:193-201` | DIFFERENT | - | Low. The desktop makes the item with the typed code and name; the web refuses ("product ... is not in the product master"). Pinned by {ta} (refuses a code another group has, an added unknown product and an unknown group, writing nothing). |
| MAI-017 | "Data Are Saved." and an empty form, also when nothing was made | MS_AUTO_ITEM.cs:2922-2923 | `apps/web/app/(app)/masters/auto-item/page.tsx:174-192` | SAME | apps/api/test/autoItem.db.test.ts (writes nothing for a blank group or no Y row, and answers as saved) | - |
| MAI-018 | Print asks the Print right and prints nothing | MS_AUTO_ITEM.cs:2652-2659 | `apps/web/app/(app)/masters/auto-item/page.tsx:395-404` | SAME | apps/web/test/features/modules/autoItem.mjs (output.print-right-only) | - |
| MAI-019 | Delete asks the Delete right and deletes nothing | MS_AUTO_ITEM.cs:2927-2944 | `apps/web/app/(app)/masters/auto-item/page.tsx:418-426` | SAME | apps/web/test/features/modules/autoItem.mjs (delete.this-mode) | - |
| MAI-020 | Cancel, Exit, Esc | MS_AUTO_ITEM.cs:2946-2954; MS_AUTO_ITEM.cs:3003 | `apps/web/app/(app)/masters/auto-item/page.tsx:262-268`; `apps/web/app/(app)/masters/auto-item/page.tsx:407-431` | SAME | apps/web/test/features/modules/autoItem.mjs (keyboard.esc-with-focus-on-the-page) | - |

Not reachable in Lite: 4 groups: the same form as Labour Disc, Labour Update, Item Touch and Party Wise Labour.
