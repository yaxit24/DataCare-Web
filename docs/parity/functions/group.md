# Group

Desktop form `MS_GROUP.cs` (`MDI_FORM.cs:7537`), menu Master; web screen `/masters/groups`, routes `/masters/group-master`, table GROUP_MAST.
Field lengths and captions come from `DataCareNext.MS_GROUP.resx`.

## Fields

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MGR-001 | A new entry: Item Type Gold, everything else blank | MS_GROUP.cs:1642-1652; MS_GROUP.cs:1713-1735 | `apps/web/app/(app)/masters/groups/page.tsx:129-145`; `apps/web/app/(app)/masters/groups/page.tsx:194-215` | SAME | apps/web/test/features/modules/groupMaster.mjs (entry.defaults) | - |
| MGR-002 | Rate Display In Main Screen after Cancel or a save | MS_GROUP.cs:1713-1735 | `apps/web/app/(app)/masters/groups/page.tsx:144`; `apps/web/app/(app)/masters/groups/page.tsx:206` | DIFFERENT | - | Low. The desktop does not touch the tick, so the tick of the last opened group stays and is saved with the next new group. The web starts without a tick. |
| MGR-003 | Gr Code, 3 characters; fixed while a group is open | MS_GROUP.cs:1729-1730; MS_GROUP.cs:1806 | `apps/web/app/(app)/masters/groups/page.tsx:476-494` | SAME | apps/web/test/features/modules/groupMaster.mjs (field.every-field) | - |
| MGR-004 | Gr Name, 40 characters; Enter on a blank name is refused | MS_GROUP.cs:2091-2108 | `apps/web/app/(app)/masters/groups/page.tsx:500-515` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.refusals) | - |
| MGR-005 | Item Type: Gold, Silver, Diamond, Real Stone, Emitation, Other, Platinum | MS_GROUP.cs:1642-1648; MS_GROUP.cs:1747-1774 | `apps/web/app/(app)/masters/groups/page.tsx:59-67`; `apps/web/app/(app)/masters/groups/page.tsx:520-533`; `apps/api/src/modules/masters/groupMaster.ts:74-82` | SAME | apps/web/test/features/modules/groupMaster.mjs (field.every-field) | - |
| MGR-006 | Trade type from the balance groups; an unknown one opens the list | MS_GROUP.cs:2271-2304 | `apps/web/app/(app)/masters/groups/page.tsx:534-552`; `apps/api/src/modules/masters/groupMaster.ts:422-445` | SAME | apps/web/test/features/modules/groupMaster.mjs (lookup.trade-types-as-stored) | - |
| MGR-007 | Trade type longer than 2 characters | MS_GROUP.cs:1871; MS_GROUP.cs:1887 | `apps/api/src/modules/masters/groupMaster.ts:256-260` | WEB-CHANGE | - | The box takes 50 on both sides. The web refuses more than 2, because its item table keeps 2 characters; the desktop writes the text as typed. |
| MGR-008 | Gr Rate Touch, Purc Touch, Melting %, West %, Rate Tax %: 5 characters, 2 decimals | MS_GROUP.cs:2151-2193; MS_GROUP.cs:2328-2336 | `apps/web/app/(app)/masters/groups/page.tsx:433-452`; `apps/web/app/(app)/masters/groups/page.tsx:661-676` | SAME | apps/web/test/features/modules/groupMaster.mjs (formula.val-and-format) | Metal, money and tax. |
| MGR-009 | Sales Ac from the accounts of group 25 without 00099 | MS_GROUP.cs:2195-2231 | `apps/web/app/(app)/masters/groups/page.tsx:570-605`; `apps/api/src/modules/masters/groupMaster.ts:388-419` | SAME | apps/api/test/groupMaster.db.test.ts (lists the sales help of group 25 without 00099, the purchase help of group 30, and the trade types by name) | Money: the account the bills post to. |
| MGR-010 | Purchase Ac from the accounts of group 30 | MS_GROUP.cs:2233-2269 | `apps/web/app/(app)/masters/groups/page.tsx:607-642`; `apps/api/src/modules/masters/groupMaster.ts:388-419` | SAME | apps/api/test/groupMaster.db.test.ts (lists the sales help of group 25 without 00099, the purchase help of group 30, and the trade types by name) | Money. |
| MGR-011 | An account typed past the help is stored as typed; more than 10 characters refused on the web | MS_GROUP.cs:1849-1889 | `apps/api/src/modules/masters/groupMaster.ts:251-255` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.unknown-account-saved) | desktop-adaptations.md "Group master: account boxes"; the length refusal waits for the owner. |
| MGR-012 | A new group with an account chosen from the help | MS_GROUP.cs:2222; MS_GROUP.cs:2260 | `apps/web/app/(app)/masters/groups/page.tsx:570-642` | DIFFERENT | - | Low. The help sets the desktop's form to edit mode, so a user without the Edit right is refused on a new group ("You Have No Rights....."). The web lets that user save the new group. |
| MGR-013 | Hsn Code, 10 characters | MS_GROUP.cs:2318-2326 | `apps/web/app/(app)/masters/groups/page.tsx:648-659`; `apps/api/src/modules/masters/groupMaster.ts:262-263` | SAME | apps/web/test/features/modules/groupMaster.mjs (field.every-field) | Tax. |
| MGR-014 | Capital letters, no apostrophe | MS_GROUP.cs:1975-1988 | `apps/web/app/(app)/masters/groups/page.tsx:147`; `apps/api/src/modules/masters/groupMaster.ts:130` | SAME | apps/api/test/groupMaster.db.test.ts (saves a new group with Val of the boxes, upper-cased, the item type's letter and the user) | - |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MGR-015 | Edit without the Edit right: "You Have No Rights....." | MS_GROUP.cs:1844-1848 | `apps/web/app/(app)/masters/groups/page.tsx:303-304`; `apps/api/src/routes/groupMaster.ts:125-128` | SAME | apps/web/test/features/modules/groupMaster.mjs (rights.view-only) | - |
| MGR-016 | Both accounts, then code and name are needed, with the desktop texts | MS_GROUP.cs:1849-1861 | `apps/web/app/(app)/masters/groups/page.tsx:305-310`; `apps/api/src/modules/masters/groupMaster.ts:245-247` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.refusals) | - |
| MGR-017 | Code used by another name; name used by another code | MS_GROUP.cs:2006-2048 | `apps/web/app/(app)/masters/groups/page.tsx:266-294`; `apps/api/src/modules/masters/groupMaster.ts:293-304` | SAME | apps/web/test/features/modules/groupMaster.mjs (required.refusals) | - |
| MGR-018 | The row written, with the first user | MS_GROUP.cs:1862-1886 | `apps/api/src/modules/masters/groupMaster.ts:268-281`; `apps/api/src/modules/masters/groupMaster.ts:305-333` | SAME | apps/api/test/groupMaster.db.test.ts (write set: create, reopen, unchanged save, edit with its items, refused delete and delete leave exactly the desktop rows, and a sentinel stays (MS_GROUP.cs:1825-1954)) | - |
| MGR-019 | An edit keeps the day's rate and the averages of the group | MS_GROUP.cs:1862-1885 | `apps/api/src/modules/masters/groupMaster.ts:305-316` | WEB-CHANGE | - | Money. The desktop deletes the row and inserts a new one without GR_RATE, so after an edit the rate of the Daily Rate screen is gone from the group; the web keeps it. Pinned by {tb} (edit.keeps-the-day-rate, G227). |
| MGR-020 | All items of the group take its trade type, item type and Hsn | MS_GROUP.cs:1887-1888 | `apps/api/src/modules/masters/groupMaster.ts:334-343` | SAME | apps/web/test/features/modules/groupMaster.mjs (children.items-take-the-group) | Tax and stock. |
| MGR-021 | A group changed by someone else since it was opened | MS_GROUP.cs:1862 | `apps/api/src/modules/masters/groupMaster.ts:285-286`; `apps/api/src/modules/masters/groupMaster.ts:298` | WEB-CHANGE | - | The web refuses (409); on the desktop the last save wins. |
| MGR-022 | "Data Are Saved.", empty form, list read again | MS_GROUP.cs:1889-1890 | `apps/web/app/(app)/masters/groups/page.tsx:335-336` | SAME | apps/web/test/features/modules/groupMaster.mjs (create.footprint) | - |

## Delete, list and print

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| MGR-023 | Delete: the right, a chosen group, "You Cant Delete Record This Group Code Use in Item Master....", the question | MS_GROUP.cs:1929-1952 | `apps/web/app/(app)/masters/groups/page.tsx:344-373`; `apps/api/src/modules/masters/groupMaster.ts:352-380` | SAME | apps/web/test/features/modules/groupMaster.mjs (delete.lifecycle); apps/api/test/groupMaster.db.test.ts (deletes an unused group, refuses a blank code and a group an item uses, and leaves another tenant alone) | - |
| MGR-024 | List Code and Name by code; the search finds names that start with the text | MS_GROUP.cs:1666-1710; MS_GROUP.cs:2050-2071 | `apps/api/src/modules/masters/groupMaster.ts:161-174`; `apps/web/app/(app)/masters/groups/page.tsx:221-224`; `apps/web/app/(app)/masters/groups/page.tsx:714-750` | SAME | apps/web/test/features/modules/groupMaster.mjs (entry.defaults) | - |
| MGR-025 | Double click or Enter in the list opens the group; F1 goes to the search | MS_GROUP.cs:2110-2139 | `apps/web/app/(app)/masters/groups/page.tsx:404-425` | SAME | apps/web/test/features/modules/groupMaster.mjs (keyboard.desktop-keys) | - |
| MGR-026 | Print asks the Print right | MS_GROUP.cs:1813-1817 | `apps/web/app/(app)/masters/groups/page.tsx:379`; `apps/api/src/routes/groupMaster.ts:62-76` | SAME | apps/web/test/features/modules/groupMaster.mjs (rights.view-only) | - |
| MGR-027 | Print: the sheet GroupMast, all groups of the company | MS_GROUP.cs:1818-1822 | `apps/web/app/(app)/masters/groups/page.tsx:376-386`; `apps/web/app/(app)/masters/groups/page.tsx:764-824`; `apps/api/src/modules/masters/groupMaster.ts:448-490` | ASK-WIN | - | The layout is not in the extracted files. Web columns: code, name, type, trade, touches, melting, west, accounts, Hsn, tax %, by code. Live desktop: Master, Group, Print; note the columns, their order and the sort. |
| MGR-028 | Esc closes, Alt letters of the five buttons | MS_GROUP.cs:2073-2081 | `apps/web/app/(app)/masters/groups/page.tsx:396-402` | SAME | apps/web/test/features/modules/groupMaster.mjs (keyboard.desktop-keys, keyboard.esc-with-focus-on-the-page) | - |

Not reachable in Lite: 1 group: the hidden box of the added touch (ADD_TOUCH).
