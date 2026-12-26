# Group

Desktop form `MS_GROUP.cs` (`MDI_FORM.cs:7537`), menu Master; web screen `/masters/groups`, routes `/masters/group-master`, table GROUP_MAST.
Field lengths and captions come from `DataCareNext.MS_GROUP.resx`.

## Fields

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MGR-001 | A new entry: Item Type Gold, everything else blank | MS_GROUP.cs:1642-1652; MS_GROUP.cs:1713-1735 | `apps/web/app/(app)/masters/groups/page.tsx:129-145`; `apps/web/app/(app)/masters/groups/page.tsx:196-219` | SAME | apps/web/test/features/modules/groupMaster.mjs (entry.defaults) | - |
| MGR-002 | Rate Display In Main Screen after Cancel or a save | MS_GROUP.cs:1713-1735 | `apps/web/app/(app)/masters/groups/page.tsx:209` | SAME | apps/web/test/features/modules/groupMaster.mjs (cancel.keeps-the-rate-display-tick) | The tick stays after Cancel and after a save. |
| MGR-003 | Gr Code, 3 characters; fixed while a group is open | MS_GROUP.cs:1729-1730; MS_GROUP.cs:1806 | `apps/web/app/(app)/masters/groups/page.tsx:480-498` | SAME | apps/web/test/features/modules/groupMaster.mjs (field.every-field) | - |
| MGR-004 | Gr Name, 40 characters; Enter on a blank name is refused | MS_GROUP.cs:2091-2108 | `apps/web/app/(app)/masters/groups/page.tsx:504-519` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.refusals) | - |
| MGR-005 | Item Type: Gold, Silver, Diamond, Real Stone, Emitation, Other, Platinum | MS_GROUP.cs:1642-1648; MS_GROUP.cs:1747-1774 | `apps/web/app/(app)/masters/groups/page.tsx:59-67`; `apps/web/app/(app)/masters/groups/page.tsx:524-537`; `apps/api/src/modules/masters/groupMaster.ts:75-83` | SAME | apps/web/test/features/modules/groupMaster.mjs (field.every-field) | - |
| MGR-006 | Trade type from the balance groups; an unknown one opens the list | MS_GROUP.cs:2271-2304 | `apps/web/app/(app)/masters/groups/page.tsx:538-556`; `apps/api/src/modules/masters/groupMaster.ts:436-459` | SAME | apps/web/test/features/modules/groupMaster.mjs (lookup.trade-types-as-stored) | - |
| MGR-007 | Trade type longer than 2 characters | MS_GROUP.cs:1871; MS_GROUP.cs:1887 | `apps/api/src/modules/masters/groupMaster.ts:258`; `apps/api/src/modules/masters/groupMaster.ts:334-344` | SAME | apps/api/test/groupMaster.db.test.ts (MGR-007) | Up to 50 letters as typed. A group with items takes 2, the width of the item column; the desktop writes the group and then fails on its items. |
| MGR-008 | Gr Rate Touch, Purc Touch, Melting %, West %, Rate Tax %: 5 characters, 2 decimals | MS_GROUP.cs:2151-2193; MS_GROUP.cs:2328-2336 | `apps/web/app/(app)/masters/groups/page.tsx:437-456`; `apps/web/app/(app)/masters/groups/page.tsx:681-696` | SAME | apps/web/test/features/modules/groupMaster.mjs (formula.val-and-format) | Metal, money and tax. |
| MGR-009 | Sales Ac from the accounts of group 25 without 00099 | MS_GROUP.cs:2195-2231 | `apps/web/app/(app)/masters/groups/page.tsx:574-617`; `apps/api/src/modules/masters/groupMaster.ts:402-433` | SAME | apps/api/test/groupMaster.db.test.ts (lists the sales help of group 25 without 00099, the purchase help of group 30, and the trade types by name) | Money: the account the bills post to. |
| MGR-010 | Purchase Ac from the accounts of group 30 | MS_GROUP.cs:2233-2269 | `apps/web/app/(app)/masters/groups/page.tsx:619-662`; `apps/api/src/modules/masters/groupMaster.ts:402-433` | SAME | apps/api/test/groupMaster.db.test.ts (lists the sales help of group 25 without 00099, the purchase help of group 30, and the trade types by name) | Money. |
| MGR-011 | An account typed past the help is stored as typed; more than 10 characters refused on the web | MS_GROUP.cs:1849-1889 | `apps/api/src/modules/masters/groupMaster.ts:252-256` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.unknown-account-saved) | desktop-adaptations.md "Group master: account boxes"; the length refusal waits for the owner. |
| MGR-012 | A new group with an account chosen from the help | MS_GROUP.cs:2222; MS_GROUP.cs:2260 | `apps/web/app/(app)/masters/groups/page.tsx:307` | SAME | apps/web/test/features/modules/groupMaster.mjs (rights.account-from-the-help-needs-edit) | An account taken from the help asks for the Edit right at Save. |
| MGR-013 | Hsn Code, 10 characters | MS_GROUP.cs:2318-2326 | `apps/web/app/(app)/masters/groups/page.tsx:668-679`; `apps/api/src/modules/masters/groupMaster.ts:261-262` | SAME | apps/web/test/features/modules/groupMaster.mjs (field.every-field) | Tax. |
| MGR-014 | Capital letters, no apostrophe | MS_GROUP.cs:1975-1988 | `apps/web/app/(app)/masters/groups/page.tsx:147`; `apps/api/src/modules/masters/groupMaster.ts:131` | SAME | apps/api/test/groupMaster.db.test.ts (saves a new group with Val of the boxes, upper-cased, the item type's letter and the user) | - |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MGR-015 | Edit without the Edit right: "You Have No Rights....." | MS_GROUP.cs:1844-1848 | `apps/web/app/(app)/masters/groups/page.tsx:307-308`; `apps/api/src/routes/groupMaster.ts:126-129` | SAME | apps/web/test/features/modules/groupMaster.mjs (rights.view-only) | - |
| MGR-016 | Both accounts, then code and name are needed, with the desktop texts | MS_GROUP.cs:1849-1861 | `apps/web/app/(app)/masters/groups/page.tsx:309-314`; `apps/api/src/modules/masters/groupMaster.ts:246-248` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.refusals) | - |
| MGR-017 | Code used by another name; name used by another code | MS_GROUP.cs:2006-2048 | `apps/web/app/(app)/masters/groups/page.tsx:270-298`; `apps/api/src/modules/masters/groupMaster.ts:292-303` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.refusals) | - |
| MGR-018 | The row written, with the first user | MS_GROUP.cs:1862-1886 | `apps/api/src/modules/masters/groupMaster.ts:267-280`; `apps/api/src/modules/masters/groupMaster.ts:304-347` | SAME | apps/api/test/groupMaster.db.test.ts (write set: create, reopen, unchanged save, edit with its items, refused delete and delete leave exactly the desktop rows, and a sentinel stays (MS_GROUP.cs:1825-1954)) | - |
| MGR-019 | An edit keeps the day's rate and the averages of the group | MS_GROUP.cs:1862-1885 | `apps/api/src/modules/masters/groupMaster.ts:304-315` | WEB-CHANGE | - | Money. The desktop deletes the row and inserts a new one without GR_RATE, so after an edit the rate of the Daily Rate screen is gone from the group; the web keeps it. Pinned by {tb} (edit.keeps-the-day-rate, G227). |
| MGR-020 | All items of the group take its trade type, item type and Hsn | MS_GROUP.cs:1887-1888 | `apps/api/src/modules/masters/groupMaster.ts:348-357` | SAME | apps/web/test/features/modules/groupMaster.mjs (children.items-take-the-group) | Tax and stock. |
| MGR-021 | A group changed by someone else since it was opened | MS_GROUP.cs:1862 | `apps/api/src/modules/masters/groupMaster.ts:284-285`; `apps/api/src/modules/masters/groupMaster.ts:297` | WEB-CHANGE | - | The web refuses (409); on the desktop the last save wins. |
| MGR-022 | "Data Are Saved.", empty form, list read again | MS_GROUP.cs:1889-1890 | `apps/web/app/(app)/masters/groups/page.tsx:339-340` | SAME | apps/web/test/features/modules/groupMaster.mjs (create.footprint) | - |

## Delete, list and print

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MGR-023 | Delete: the right, a chosen group, "You Cant Delete Record This Group Code Use in Item Master....", the question | MS_GROUP.cs:1929-1952 | `apps/web/app/(app)/masters/groups/page.tsx:348-377`; `apps/api/src/modules/masters/groupMaster.ts:366-394` | SAME | apps/web/test/features/modules/groupMaster.mjs (delete.lifecycle); apps/api/test/groupMaster.db.test.ts (deletes an unused group, refuses a blank code and a group an item uses, and leaves another tenant alone) | - |
| MGR-024 | List Code and Name by code; the search finds names that start with the text | MS_GROUP.cs:1666-1710; MS_GROUP.cs:2050-2071 | `apps/api/src/modules/masters/groupMaster.ts:162-175`; `apps/web/app/(app)/masters/groups/page.tsx:225-228`; `apps/web/app/(app)/masters/groups/page.tsx:734-770` | SAME | apps/web/test/features/modules/groupMaster.mjs (entry.defaults) | - |
| MGR-025 | Double click or Enter in the list opens the group; F1 goes to the search | MS_GROUP.cs:2110-2139 | `apps/web/app/(app)/masters/groups/page.tsx:408-429` | SAME | apps/web/test/features/modules/groupMaster.mjs (keyboard.desktop-keys) | - |
| MGR-026 | Print asks the Print right | MS_GROUP.cs:1813-1817 | `apps/web/app/(app)/masters/groups/page.tsx:383`; `apps/api/src/routes/groupMaster.ts:63-77` | SAME | apps/web/test/features/modules/groupMaster.mjs (rights.view-only) | - |
| MGR-027 | Print: the sheet GroupMast, all groups of the company | MS_GROUP.cs:1818-1822 | `apps/web/app/(app)/masters/groups/page.tsx:380-390`; `apps/web/components/MasterPrintPanel.tsx`; `packages/core/src/masterPrints.ts:99-116`; `apps/api/src/modules/masters/groupMaster.ts:462-504` | WEB-CHANGE | `orchestration/compare/findings/WIN2-PRACTICAL-4.md` A2 | The desktop does not ship the layout `GroupMast.rpt`, so its Print fails there and there is nothing to copy; the web prints its own list. desktop-adaptations.md "Printed lists of the masters (A2)". |
| MGR-028 | Esc closes, Alt letters of the five buttons | MS_GROUP.cs:2073-2081 | `apps/web/app/(app)/masters/groups/page.tsx:400-406` | SAME | apps/web/test/features/modules/groupMaster.mjs (keyboard.desktop-keys, keyboard.esc-with-focus-on-the-page) | - |

Not reachable in Lite: 1 group: the hidden box of the added touch (ADD_TOUCH).
