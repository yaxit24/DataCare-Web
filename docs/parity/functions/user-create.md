# User Create

Desktop form `MS_USER.cs` (`MDI_FORM.cs:7368-7376`), menu Company; web screen `/admin/users`, routes `/admin/users`. Decisions
D34 (passwords), D35 (delete), D36 (rights grid) are in the file `12-lineage-verification-2026-10-01.md` of the master parity plan.

## Open and buttons

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-001 | Boxes, tab order, User Type User or Admin, cursor in the name | MS_USER.cs:1056-1298; MS_USER.cs:1493-1501 | `apps/web/app/(app)/admin/users/page.tsx:312-405` | SAME | apps/web/test/features/modules/usersRights.mjs (entry.desktop-form) | - |
| USR-002 | Rights grid and Update User Right are hidden in Lite | MS_USER.cs:1486-1490 | `apps/web/app/(app)/admin/users/page.tsx:62`; `apps/web/app/(app)/admin/users/page.tsx:390`; `apps/api/src/routes/userMaster.ts:121-126` | SAME | apps/web/test/features/modules/usersRights.mjs (edition.lite-hides-rights); apps/api/test/userMaster.liteRights.test.ts | D36. |
| USR-003 | User Name box: empty line, then the users by name; a pick clears the boxes and goes to edit mode | MS_USER.cs:1504-1528; MS_USER.cs:1531-1568; MS_USER.cs:2470-2473 | `apps/web/app/(app)/admin/users/page.tsx:368-388`; `apps/web/app/(app)/admin/users/page.tsx:115-117` | SAME | apps/web/test/features/modules/usersRights.mjs (lookup.user-list-and-edit-mode) | A deleted user is not listed (D35). |
| USR-004 | Who may open it | MS_USER.cs:1303-1310 | `apps/api/src/routes/userMaster.ts:40-47` | WEB-CHANGE | - | docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md N231: the desktop goes by the View right of the menu, the web by the user type Admin. |
| USR-005 | Enter walks the boxes, Esc and Exit close | MS_USER.cs:1798-1805; MS_USER.cs:2150-2260 | `apps/web/app/(app)/admin/users/page.tsx:258-286` | SAME | apps/web/test/features/modules/usersRights.mjs (keyboard.enter-walk-and-esc) | - |
| USR-006 | Cancel | MS_USER.cs:2092-2113 | `apps/web/app/(app)/admin/users/page.tsx:94-113` | SAME | apps/web/test/features/modules/usersRights.mjs (create.write-set) | - |
| USR-007 | Print only checks the right and prints nothing | MS_USER.cs:1808-1814 | `apps/web/app/(app)/admin/users/page.tsx:233-236` | SAME | apps/web/test/features/modules/usersRights.mjs (output.print-no-report) | - |
| USR-008 | Menu Update | MS_USER.cs:2501-5135 | `apps/web/app/(app)/admin/users/page.tsx:391-407` | WEB-CHANGE | - | desktop-adaptations.md "User Create Menu Update": not ported. |
| USR-009 | Data Reset Pwd, a hidden box | MS_USER.cs:5184-5222 | `apps/web/app/(app)/admin/users/page.tsx:391-407` | WEB-CHANGE | - | desktop-adaptations.md "User Create Menu Update": not ported. |
| USR-010 | F1 in Old Password | MS_USER.cs:2156-2164 | `apps/web/app/(app)/admin/users/page.tsx:416-470` | WEB-CHANGE | - | docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md N231: not ported; the administrator gives a temporary password instead. |

## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-011 | Letters become capitals, no apostrophe, name at most 15 | MS_USER.cs:1783-1795; MS_USER.cs:1084 | `apps/web/lib/userCreate.ts:1-60`; `apps/web/app/(app)/admin/users/page.tsx:334-339` | SAME | apps/web/test/features/modules/usersRights.mjs (fields.typed-upper-and-admin-type); apps/web/test/userCreate.test.ts | - |
| USR-012 | Passwords become capitals, at most 15 | MS_USER.cs:1068; MS_USER.cs:1076; MS_USER.cs:1091; MS_USER.cs:1783-1795 | `apps/web/app/(app)/admin/users/page.tsx:288-301` | DIFFERENT | - | The web keeps the letters as typed. A user who creates a password in small letters on the desktop signs in with capitals; on the web with what was typed. Length up to 128 is D34. |
| USR-013 | "This User Name already Exist.Please Change User Name..." | MS_USER.cs:2128-2147 | `apps/web/app/(app)/admin/users/page.tsx:123-141` | SAME | apps/web/test/features/modules/usersRights.mjs (required.duplicate-name, concurrency.same-name-two-admins) | - |
| USR-014 | An existing name sets the User Type | MS_USER.cs:2475-2493 | `apps/web/app/(app)/admin/users/page.tsx:134-140` | SAME | apps/web/test/features/modules/usersRights.mjs (lookup.user-list-and-edit-mode) | - |
| USR-015 | "Please Enter User Name." | MS_USER.cs:1955-1966 | `apps/web/app/(app)/admin/users/page.tsx:177-180` | SAME | apps/web/test/features/modules/usersRights.mjs (required.blank-name) | - |
| USR-016 | "Password Not Match" | MS_USER.cs:2202-2215 | `apps/web/app/(app)/admin/users/page.tsx:151-158`; `apps/web/app/(app)/admin/users/page.tsx:181-184` | SAME | apps/web/test/features/modules/usersRights.mjs (required.confirm-mismatch) | - |
| USR-017 | "Please Insert Old Password" and "Old Password Doesn't Match" | MS_USER.cs:2219-2250 | `apps/web/app/(app)/admin/users/page.tsx:143-149` | SAME | apps/web/test/features/modules/usersRights.mjs (edit.change-password); apps/api/test/userMaster.routes.db.test.ts (T09) | The web tells a wrong one at Save. |
| USR-018 | Password rule | MS_USER.cs:1978; MS_USER.cs:1994 | `apps/api/src/modules/rbac/userMaster.ts:1-60` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (password-rule.d34) | D34, docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md: at least 8 characters and not a common one; the desktop takes any. |
| USR-019 | Empty New Password for an existing user | MS_USER.cs:1978 | `apps/web/app/(app)/admin/users/page.tsx:189-196` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (unchanged.reopen-save) | docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md N231, D34: the desktop stores an empty password, the web keeps the old one. |
| USR-020 | New user: login row with the first letter of the type | MS_USER.cs:1970-1998 | `apps/api/src/routes/userMaster.ts:77-91` | SAME | apps/web/test/features/modules/usersRights.mjs (create.write-set); apps/api/test/userMaster.routes.db.test.ts (T07) | - |
| USR-021 | New user gets every right for location 00 and this one | MS_USER.cs:2002-2037 | `apps/api/src/routes/userMaster.ts:77-91` | SAME | apps/web/test/features/modules/usersRights.mjs (rights-rows.seeded-all-y); apps/api/test/userMaster.routes.db.test.ts (T07) | - |
| USR-022 | Edit needs the Edit right; "You Have No Rights....." | MS_USER.cs:1836-1843; MS_USER.cs:1947 | `apps/api/src/routes/userMaster.ts:93-96` | SAME | apps/api/test/userMaster.routes.db.test.ts (T11) | - |
| USR-023 | "User Are Created.", form cleared, list read again | MS_USER.cs:1931-1943 | `apps/web/app/(app)/admin/users/page.tsx:206-207` | SAME | apps/web/test/features/modules/usersRights.mjs (create.write-set, unchanged.reopen-save) | - |
| USR-024 | Data types of a user | MS_USER.cs:777-1298 | `apps/web/app/(app)/admin/users/page.tsx:63-66`; `apps/web/app/(app)/admin/users/page.tsx:317-323` | SAME | apps/web/test/features/modules/usersRights.mjs (edition.lite-no-data-types) | desktop-adaptations.md "User Create data types (U278)": none in Lite. |

## Delete

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| USR-025 | "Please Select User For Delete.", the question, "Delete Success." | MS_USER.cs:2075-2086 | `apps/web/app/(app)/admin/users/page.tsx:215-231` | SAME | apps/web/test/features/modules/usersRights.mjs (delete.deactivate-and-revoke); apps/api/test/userMaster.routes.db.test.ts (T10) | - |
| USR-026 | What is deleted | MS_USER.cs:2081-2084 | `apps/api/src/routes/userMaster.ts:113-119` | DIFFERENT | - | Desktop deletes the user and his rights (`MS_USER.cs:2081-2084`). Web switches him off and keeps the rows, so the name stays in the list and cannot be used again. A planning decision (D35). ([audit](../web-change-audit.md), class D.) Recorded until then as: D35, docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md: the desktop deletes the user and the rights, the web switches the user off and keeps the rows. |
| USR-027 | The last administrator | MS_USER.cs:2079-2088 | `apps/api/src/routes/userMaster.ts:113-119` | WEB-CHANGE | apps/web/test/features/modules/usersRights.mjs (delete.last-admin-refused) | D35 and N169, docs/master-parity-plan-2026-09-29/12-lineage-verification-2026-10-01.md: the desktop deletes it, the web refuses. |

Not reachable in Lite: 3 branches, saving the rights grid (`:2263-2468`), its keys F1 and Ctrl+R (`:5137-5181`) and the grids of the
other editions (`:1574-1628`).
