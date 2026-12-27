# Year Create

Desktop form `MS_YEAR.cs` (`MDI_FORM.cs:7338-7345`), menu Company; web screen `/masters/year-create`, route `/years`. The desktop
backs up the open year's database, restores it under the new year's name and deletes every dated row from it. The web keeps all
years in one database and only adds the year.

## Open and boxes

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| YCR-001 | Opens with the financial year that holds today, 01/04 to 31/03 | MS_YEAR.cs:1031-1047 | `apps/web/app/(app)/masters/year-create/page.tsx:116-144`; `apps/api/src/modules/masters/year.ts:67-83` | SAME | apps/web/test/features/modules/yearCreateDefaults.mjs (entry.date-defaults); apps/api/test/yearCreateOpening.routes.db.test.ts | - |
| YCR-002 | "Today" and an alternate-year company with no year yet | MS_YEAR.cs:993-1055 | `apps/api/src/modules/masters/year.ts:61-83` | WEB-CHANGE | - | desktop-adaptations.md "Year Create dates": the shop's day from the server. |
| YCR-003 | Start Month box, only for a company that counts alternate years | MS_YEAR.cs:884-893 | `apps/web/app/(app)/masters/year-create/page.tsx:253-266` | SAME | apps/web/test/features/modules/yearCreateDefaults.mjs (field.alternate-year-company-month-box, entry.first-year-alternate-company) | - |
| YCR-004 | A year code that exists shows its saved dates | MS_YEAR.cs:899-915; MS_YEAR.cs:1050-1053 | `apps/web/app/(app)/masters/year-create/page.tsx:49-59`; `apps/web/app/(app)/masters/year-create/page.tsx:106-111` | SAME | apps/web/test/features/modules/yearCreateDefaults.mjs (entry.existing-year-shows-its-dates) | - |
| YCR-005 | Dates when another year code is typed | MS_YEAR.cs:1079-1088 | `apps/web/app/(app)/masters/year-create/page.tsx:105-112` | SAME | apps/web/test/features/modules/yearCreateDefaults.mjs (entry.dates-stay-when-a-code-is-typed, entry.existing-year-shows-its-dates) | The dates stay when another code is typed; a year that exists shows its own. Save refuses dates that overlap another year of the company (B325, web only: [desktop-adaptations.md](../../handbook/web/desktop-adaptations.md) "Year change: C14"; `masterSaveFidelity.db.test.ts`). |
| YCR-006 | Opening and Closing Date boxes complete a partial date on Enter | MS_YEAR.cs:1096-1138 | `apps/web/app/(app)/masters/year-create/page.tsx:268-295` | SAME | `apps/web/test/features/modules/smallScreenRows.mjs` (rows.partial-dates-enter-and-escape) | - |
| YCR-007 | Alternate year: the start month follows the Opening Date | MS_YEAR.cs:1109-1112 | `apps/web/app/(app)/masters/year-create/page.tsx:279-283` | SAME | `apps/web/test/features/modules/yearCreateDefaults.mjs` (field.alternate-year-company-month-box) | - |
| YCR-008 | Enter moves on (not from an empty year code), Esc closes | MS_YEAR.cs:951-958; MS_YEAR.cs:1069-1090 | `apps/web/app/(app)/masters/year-create/page.tsx:182-207` | SAME | `apps/web/test/features/modules/smallScreenRows.mjs` (rows.partial-dates-enter-and-escape) | - |
| YCR-009 | Apostrophe not accepted, letters become capitals | MS_YEAR.cs:936-949 | `apps/web/app/(app)/masters/year-create/page.tsx:240-249` | SAME | apps/web/test/features/modules/yearCreateDefaults.mjs (field.year-code-capitals) | - |


## Save

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| YCR-010 | New year row: company, year, dates, start month, old method, user | MS_YEAR.cs:1183-1230 | `apps/api/src/modules/masters/year.ts:200-215` | SAME | apps/web/test/features/modules/yearCreate.mjs (field.explicit-dates-route, create-reopen-duplicate) | - |
| YCR-011 | Alternate-year code is the year and start month | MS_YEAR.cs:1187-1193 | `apps/api/src/modules/masters/year.ts:166-167` | SAME | apps/web/test/features/modules/yearCreate.mjs (config.alternate-year-code) | - |
| YCR-012 | A year that exists is written again with the typed dates: "Year Is Already Exist...Now ReOpen Sofware..." | MS_YEAR.cs:1171-1201; MS_YEAR.cs:1391-1395 | `apps/api/src/modules/masters/year.ts:176-198` | SAME | apps/web/test/features/modules/yearCreate.mjs (edit.existing-year-rewrites-dates) | - |
| YCR-013 | "You Have No Rights....." without the Edit right on a year that exists | MS_YEAR.cs:1147-1151 | `apps/api/src/modules/masters/year.ts:177`; `apps/api/src/routes/txn.ts:6277-6299` | SAME | apps/web/test/features/modules/yearCreate.mjs (edit.existing-year-rewrites-dates) | - |
| YCR-014 | A new year without the Add right | MS_YEAR.cs:1140-1151 | `apps/api/src/modules/rbac/authorization.ts:95-168` | SAME | apps/api/test/rbac.authorization.test.ts | The earlier entry was wrong: adding needs only the menu on the web too, there is no Add right. |
| YCR-015 | "New Year are Created...Now ReOpen Sofware..." | MS_YEAR.cs:1369; MS_YEAR.cs:1388 | `apps/web/app/(app)/masters/year-create/page.tsx:353-372` | SAME | apps/web/test/features/modules/yearCreate.mjs (create-reopen-duplicate) | - |
| YCR-016 | The program closes after the message | MS_YEAR.cs:1395-1400 | `apps/web/app/(app)/masters/year-create/page.tsx:219-232` | WEB-CHANGE | - | desktop-adaptations.md "Year Create session": a "Switch to" button. |
| YCR-017 | New database with all masters, no vouchers | MS_YEAR.cs:1231-1388; MS_YEAR.cs:1403-1503 | `apps/api/src/modules/masters/year.ts:200-221` | WEB-CHANGE | apps/api/test/yearCreateKeepsData.db.test.ts (a new year adds its own row and nothing else; a year that holds vouchers keeps them) | desktop-adaptations.md "Year Create (WP-FX11)", No year is ever cleared, and "Year change (WP-P9)": one database; masters are shared, vouchers of other years are not shown in the new year. The desktop deletes the rows of all other years from the file it uses; not copied. No balance is carried until Balance TrFr runs. |
| YCR-018 | Backup of the year and main database before the new year is made | MS_YEAR.cs:1326-1332 | - | WEB-CHANGE | - | desktop-adaptations.md "Year Create (WP-FX11)": the web adds one row and changes no other data. |
| YCR-019 | Bank reconciliation dates in the new year | MS_YEAR.cs:1412 | `apps/api/src/modules/masters/year.ts:200-221` | WEB-CHANGE | apps/api/test/yearCreateKeepsData.db.test.ts (a new year adds its own row and nothing else) | desktop-adaptations.md "Year Create (WP-FX11)", No year is ever cleared: the old year keeps its bank reconciliation dates. |
| YCR-020 | First year of a new company: masters and settings of company 01 | MS_YEAR.cs:1357-1362; MS_YEAR.cs:1554-1596 | `apps/api/src/modules/masters/year.ts:215-220` | WEB-CHANGE | - | desktop-adaptations.md "Company provisioning: the Lite Estimate and Credit Note books". Lite itself makes no second company (CMP rows). |
| YCR-021 | Empty year code or a code longer than 9 | MS_YEAR.cs:1140-1201 | `apps/api/src/modules/masters/year.ts:150-152`; `apps/web/app/(app)/masters/year-create/page.tsx:350` | WEB-CHANGE | - | desktop-adaptations.md "Year Create (WP-FX11)": such a year is refused. |
| YCR-022 | Dates that do not fit the year code or are empty | MS_YEAR.cs:1195-1196 | `apps/api/src/modules/masters/year.ts:85-98` | WEB-CHANGE | - | desktop-adaptations.md "Year Create (WP-FX11)": such dates are refused or filled. |
| YCR-023 | Two saves of one year at the same time | MS_YEAR.cs:1155-1201 | `apps/api/src/modules/masters/year.ts:155-159` | SAME | apps/web/test/features/modules/yearCreate.mjs (concurrency.double-create, retry.repeat-create) | - |

## Bar

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| YCR-024 | Print: rights question, prints nothing | MS_YEAR.cs:961-968 | `apps/web/app/(app)/masters/year-create/page.tsx:374-379`; `apps/api/src/routes/txn.ts:6272` | SAME | apps/web/test/features/modules/yearCreate.mjs (year-create.print-right-no-output) | - |
| YCR-025 | Cancel puts the opening values back | MS_YEAR.cs:993-1055 | `apps/web/app/(app)/masters/year-create/page.tsx:146-160` | SAME | apps/web/test/features/modules/yearCreateBar.mjs (bar.cancel-restores-defaults) | - |
| YCR-026 | Exit | MS_YEAR.cs:922-925 | `apps/web/app/(app)/masters/year-create/page.tsx:382-383` | SAME | apps/web/test/features/modules/yearCreateBar.mjs (bar.exit-leaves) | - |
| YCR-027 | Delete | MS_YEAR.cs:970-991 | - | WEB-CHANGE | - | desktop-adaptations.md "Year Create Delete": it deletes a login, not a year. |

Not reachable in Lite: 3 branches, the UAE year (`:1026-1032`), the A and B company databases (`:1292-1305`, `:1374-1381`) and
"Import All Party from Ac Master" (`:1508-1552`), which needs a second company.
