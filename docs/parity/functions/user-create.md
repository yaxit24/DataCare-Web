# User Create

Desktop form `MS_USER.cs` (`MDI_FORM.cs:7368-7376`), menu Company; web screen `/admin/users`, routes `/admin/users`. Decisions
D34 (passwords), D35 (delete), D36 (rights grid) are in the file `12-lineage-verification-2026-10-01.md` of the master parity plan.

## Open and buttons

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-001 | Boxes, tab order, User Type User or Admin, cursor in the name | MS_USER.cs:1056-1298; MS_USER.cs:1493-1501 | `apps/web/app/(app)/admin/users/page.tsx:334-476` | SAME | apps/web/test/features/modules/usersRights.mjs (entry.desktop-form) | - |
| USR-002 | Rights grid and Update User Right in Lite | MS_USER.cs:1486-1490 | `apps/web/app/(app)/admin/users/page.tsx:72-73`; `apps/web/app/(app)/admin/users/page.tsx:474-475`; `apps/web/components/MenuRightsGrid.tsx:1-256`; `apps/api/src/routes/userMaster.ts:175-187` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (edition.lite-rights-admin-only, journey.second-user-walk); apps/api/test/userCreateLiteWalk.db.test.ts | desktop-adaptations.md "User Create in Lite: rights per menu and the second user (O6)": the desktop hides the grid in Lite; owner addition of 31 Dec, an administrator sees each user's rights per Lite menu. The rights routes of the other editions stay closed in Lite (apps/api/test/userMaster.liteRights.test.ts). |
| USR-003 | User Name box: empty line, then the users by name; a pick clears the boxes and goes to edit mode | MS_USER.cs:1504-1528; MS_USER.cs:1531-1568; MS_USER.cs:2470-2473 | `apps/web/app/(app)/admin/users/page.tsx:448-460`; `apps/web/app/(app)/admin/users/page.tsx:129-131` | SAME | apps/web/test/features/modules/usersRights.mjs (lookup.user-list-and-edit-mode) | A deleted user is not listed (D35). |
| USR-004 | Who may open it | MS_USER.cs:1303-1310 | `apps/api/src/routes/userMaster.ts:40-47` | WEB-CHANGE | - | docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md N231: the desktop goes by the View right of the menu, the web by the user type Admin. A user sees "Change my password" there instead (O6, desktop-adaptations.md "User Create in Lite: rights per menu and the second user (O6)"). |
| USR-005 | Enter walks the boxes, Esc and Exit close | MS_USER.cs:1798-1805; MS_USER.cs:2150-2260 | `apps/web/app/(app)/admin/users/page.tsx:277-306` | SAME | apps/web/test/features/modules/usersRights.mjs (keyboard.enter-walk-and-esc) | - |
| USR-006 | Cancel | MS_USER.cs:2092-2113 | `apps/web/app/(app)/admin/users/page.tsx:107-127` | SAME | apps/web/test/features/modules/usersRights.mjs (create.write-set) | - |
| USR-007 | Print only checks the right and prints nothing | MS_USER.cs:1808-1814 | `apps/web/app/(app)/admin/users/page.tsx:252-255` | SAME | apps/web/test/features/modules/usersRights.mjs (output.print-no-report) | - |
| USR-008 | Menu Update | MS_USER.cs:2501-5135 | `apps/web/app/(app)/admin/users/page.tsx:462-478` | WEB-CHANGE | - | desktop-adaptations.md "User Create Menu Update": not ported. |
| USR-009 | Data Reset Pwd, a hidden box | MS_USER.cs:5184-5222 | `apps/web/app/(app)/admin/users/page.tsx:462-478` | WEB-CHANGE | - | desktop-adaptations.md "User Create Menu Update": not ported. |
| USR-010 | F1 in Old Password | MS_USER.cs:2156-2164 | `apps/web/app/(app)/admin/users/page.tsx:487-541` | WEB-CHANGE | - | docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md N231: not ported; the administrator gives a temporary password instead. |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-011 | Letters become capitals, no apostrophe, name at most 15 | MS_USER.cs:1783-1795; MS_USER.cs:1084 | `apps/web/lib/userCreate.ts:1-60`; `apps/web/app/(app)/admin/users/page.tsx:434-439` | SAME | apps/web/test/features/modules/usersRights.mjs (fields.typed-upper-and-admin-type); apps/web/test/userCreate.test.ts | - |
| USR-012 | Passwords become capitals, at most 15 | MS_USER.cs:1068; MS_USER.cs:1076; MS_USER.cs:1091; MS_USER.cs:1783-1795 | `apps/web/app/(app)/admin/users/page.tsx:311` | WEB-CHANGE | apps/api/test/userMaster.routes.db.test.ts | desktop-adaptations.md "Masters and tools (C3)": a password keeps its small letters and may be longer than 15 (D34). |
| USR-013 | "This User Name already Exist.Please Change User Name..." | MS_USER.cs:2128-2147 | `apps/web/app/(app)/admin/users/page.tsx:137-159` | SAME | apps/web/test/features/modules/usersRights.mjs (required.duplicate-name, concurrency.same-name-two-admins) | - |
| USR-014 | An existing name sets the User Type | MS_USER.cs:2475-2493 | `apps/web/app/(app)/admin/users/page.tsx:148-154` | SAME | apps/web/test/features/modules/usersRights.mjs (lookup.user-list-and-edit-mode) | - |
| USR-015 | "Please Enter User Name." | MS_USER.cs:1955-1966 | `apps/web/app/(app)/admin/users/page.tsx:195-198` | SAME | apps/web/test/features/modules/usersRights.mjs (required.blank-name) | - |
| USR-016 | "Password Not Match" | MS_USER.cs:2202-2215 | `apps/web/app/(app)/admin/users/page.tsx:169-176`; `apps/web/app/(app)/admin/users/page.tsx:199-202` | SAME | apps/web/test/features/modules/usersRights.mjs (required.confirm-mismatch) | - |
| USR-017 | "Please Insert Old Password" and "Old Password Doesn't Match" | MS_USER.cs:2219-2250 | `apps/web/app/(app)/admin/users/page.tsx:161-167` | SAME | apps/web/test/features/modules/usersRights.mjs (edit.change-password); apps/api/test/userMaster.routes.db.test.ts (T09) | The web tells a wrong one at Save. |
| USR-018 | Password rule | MS_USER.cs:1978; MS_USER.cs:1994 | `apps/api/src/modules/rbac/userMaster.ts:1-61` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (password-rule.d34) | D34, docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md: at least 8 characters and not a common one; the desktop takes any. |
| USR-019 | Empty New Password for an existing user | MS_USER.cs:1978 | `apps/web/app/(app)/admin/users/page.tsx:207-214` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (unchanged.reopen-save) | docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md N231, D34: the desktop stores an empty password, the web keeps the old one. |
| USR-020 | New user: login row with the first letter of the type | MS_USER.cs:1970-1998 | `apps/api/src/routes/userMaster.ts:79-93` | SAME | apps/web/test/features/modules/usersRights.mjs (create.write-set); apps/api/test/userMaster.routes.db.test.ts (T07) | - |
| USR-021 | New user gets every right for location 00 and this one | MS_USER.cs:2002-2037 | `apps/api/src/routes/userMaster.ts:79-93` | SAME | apps/web/test/features/modules/usersRights.mjs (rights-rows.seeded-all-y); apps/api/test/userMaster.routes.db.test.ts (T07) | - |
| USR-022 | Edit needs the Edit right; "You Have No Rights....." | MS_USER.cs:1836-1843; MS_USER.cs:1947 | `apps/api/src/routes/userMaster.ts:95-99` | SAME | apps/api/test/userMaster.routes.db.test.ts (T11) | - |
| USR-023 | "User Are Created.", form cleared, list read again | MS_USER.cs:1931-1943 | `apps/web/app/(app)/admin/users/page.tsx:225-226` | SAME | apps/web/test/features/modules/usersRights.mjs (create.write-set, unchanged.reopen-save) | - |
| USR-024 | Data types of a user | MS_USER.cs:777-1298 | `apps/web/app/(app)/admin/users/page.tsx:70-73`; `apps/web/app/(app)/admin/users/page.tsx:339-345` | SAME | apps/web/test/features/modules/usersRights.mjs (edition.lite-no-data-types) | desktop-adaptations.md "User Create data types (U278)": none in Lite. |

## Delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-025 | "Please Select User For Delete.", the question, "Delete Success." | MS_USER.cs:2075-2086 | `apps/web/app/(app)/admin/users/page.tsx:234-250` | SAME | apps/web/test/features/modules/usersRights.mjs (delete.deactivate-and-revoke); apps/api/test/userMaster.routes.db.test.ts (T10) | - |
| USR-026 | What is deleted | MS_USER.cs:2081-2084 | `apps/api/src/modules/rbac/userMaster.ts:376` | WEB-CHANGE | apps/api/test/userMaster.routes.db.test.ts (D35); apps/api/test/userMaster.liteRights.test.ts | desktop-adaptations.md "Masters and tools (C3)": the user leaves the list and the name can be used again, as on the desktop; the rows stay switched off for the record (D35). |
| USR-027 | The last administrator | MS_USER.cs:2079-2088 | `apps/api/src/routes/userMaster.ts:116-122` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (delete.last-admin-refused) | D35 and N169, docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md: the desktop deletes it, the web refuses. |

## Rights per menu and the second user (O6, owner decision 31 Dec)

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-028 | Rights per menu of the picked user, View, Edit, Delete, Print, saved by Update User Right | MS_USER.cs:1645-1672; MS_USER.cs:1193; MS_USER.cs:1486-1492 | `apps/web/components/MenuRightsGrid.tsx:1-256`; `apps/api/src/modules/rbac/menuRights.ts:74-112` | WEB-CHANGE | apps/api/test/userCreateLiteWalk.db.test.ts; apps/web/test/features/modules/usersRights.mjs (journey.second-user-walk) | desktop-adaptations.md "User Create in Lite: rights per menu and the second user (O6)": owner addition, administrators only; a save replaces only the menus shown. |
| USR-029 | The rights gate the screens and the API: no View, no menu and no call; no Print, no print; no Delete, no delete | MS_USER.cs:1329-1333; TR_SALE.cs:16251-16255 | `apps/api/src/modules/rbac/authorization.ts:135-180`; `apps/api/src/modules/rbac/formRights.ts:132-165` | SAME | apps/api/test/userCreateLiteWalk.db.test.ts; apps/web/test/features/modules/usersRights.mjs (journey.second-user-walk) | - |
| USR-030 | A second user signs in typing small letters | MS_LOGIN.cs:309-321 | `apps/api/src/modules/auth/sessionContextLogin.ts:60-73` | SAME | apps/api/test/userCreateLiteWalk.db.test.ts; apps/web/test/features/modules/usersRights.mjs (journey.second-user-walk) | B374, fixed: the web matched the name exactly. The password is compared as typed (USR-012). |
| USR-031 | A user changes his own password | MS_USER.cs:1820-2065 | `apps/web/app/(app)/admin/users/page.tsx:476-481`; `apps/web/app/password-change/page.tsx:1-60` | WEB-CHANGE | apps/api/test/userCreateLiteWalk.db.test.ts; apps/web/test/features/modules/usersRights.mjs (journey.second-user-walk) | desktop-adaptations.md "User Create in Lite: rights per menu and the second user (O6)": User Create stays with administrators (N231); the user's screen links to Change Password. |
| USR-032 | Permissions of a new user chosen before its first Save | MS_USER.cs:2012-2040 | `apps/web/components/MenuRightsGrid.tsx:1-317`; `packages/core/src/rightsChoices.ts:14-139`; `apps/api/src/modules/rbac/userMaster.ts:115-380` | WEB-CHANGE | apps/api/test/newUserRights.db.test.ts; packages/core/test/rightsChoices.test.ts; apps/web/test/features/modules/newUserPermissions.mjs (permissions.choice-table-and-keys, permissions.sales-counter, permissions.purchase, permissions.cash-and-bank, permissions.stock-and-tags, permissions.reports-only) | desktop-adaptations.md "User Create in Lite: rights per menu and the second user (O6)": owner decision, 1 Jan 2027 (O12); Everything stays as on the desktop. |
| USR-033 | No View right, no form: "You Have No Rights....." | MDI_FORM.cs:7028-7050 | `apps/web/components/MenuRights.tsx:5-60`; `apps/api/src/modules/rbac/authorization.ts:135-190` | SAME | apps/web/test/features/modules/newUserPermissions.mjs (permissions.purchase and the other choices) | The web answers a typed address in the same words. |

Not reachable in Lite: 3 branches, saving the rights grid (`:2263-2468`), its keys F1 and Ctrl+R (`:5137-5181`) and the grids of the
other editions (`:1574-1628`).
