# Data Backup

Desktop form `UT_BKP.cs` (`MDI_FORM.cs:7388-7395`), menu Company, and the question of the main window's Exit; web screen
`/backup`, routes `/backup`, `/backup/last` and `/backup/restore`.

## Screen

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DBK-001 | Header, Backup Path, Select, Backup, progress | UT_BKP.cs:740-869; UT_BKP.cs:915-918 | `apps/web/app/(app)/backup/page.tsx:121-197` | SAME | apps/web/test/features/modules/dataBackup.mjs (entry.visible-backup-only) | - |
| DBK-002 | Select opens a folder list | UT_BKP.cs:925-936 | `apps/web/app/(app)/backup/page.tsx:51-55` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup": the browser's own Save dialog chooses the place. |
| DBK-003 | The last folder is remembered | UT_BKP.cs:1103; UT_BKP.cs:1214 | `apps/web/app/(app)/backup/page.tsx:139`; `apps/web/app/(app)/backup/page.tsx:142-148` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup": no folder is kept. |
| DBK-004 | "You Have No Print Rights....." first, then "Please Select Path and Try" | UT_BKP.cs:1203-1212 | `apps/web/app/(app)/backup/page.tsx:64-81`; `apps/api/src/routes/backupDownload.ts:1-40` | SAME | apps/web/test/features/modules/dataBackup.mjs (rights.desktop-print-handoff, required.missing-destination); apps/api/test/backupRoute.db.test.ts | - |
| DBK-005 | Cancel empties the path | UT_BKP.cs:1176-1179; UT_BKP.cs:1107-1124 | `apps/web/app/(app)/backup/page.tsx:57-62` | SAME | apps/web/test/features/modules/dataBackup.mjs (cancel.clears-selection) | - |
| DBK-006 | Exit and Esc | UT_BKP.cs:1126-1136; UT_BKP.cs:1162-1170 | `apps/web/app/(app)/backup/page.tsx:125-130`; `apps/web/app/(app)/backup/page.tsx:174-182` | SAME | apps/web/test/features/modules/dataBackup.mjs (keys.exit-and-escape-close) | - |

## Backup

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DBK-007 | What is saved | UT_BKP.cs:1223-1231; UT_BKP.cs:1240-1248 | `apps/api/src/routes/backupDownload.ts:1-60` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup": the desktop writes the year's database and the main database, the web one file with all years and locations of the open company, without passwords. |
| DBK-008 | File name Next, year, type, day and hour | UT_BKP.cs:1218; UT_BKP.cs:1235 | `apps/api/src/routes/backupDownload.ts:1-60` | SAME | apps/api/test/backupFilename.test.ts; apps/web/test/features/modules/dataBackup.mjs (output.browser-download-handoff) | The web's ending is .json.gz. |
| DBK-009 | A file of the same hour is replaced | UT_BKP.cs:1219-1222; UT_BKP.cs:1236-1239 | `apps/web/app/(app)/backup/page.tsx:91-101` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup": the browser decides, mostly a second file with (1). |
| DBK-010 | "Backup Process Complete." | UT_BKP.cs:1250 | `apps/web/app/(app)/backup/page.tsx:103` | SAME | apps/web/test/features/modules/dataBackup.mjs (create.download-and-audit) | - |
| DBK-011 | A backup that fails | UT_BKP.cs:1224; UT_BKP.cs:1241 | `apps/web/app/(app)/backup/page.tsx:104-114` | SAME | apps/web/test/features/modules/dataBackup.mjs (retry.failure-has-no-success); apps/web/test/features/modules/dataBackupRestore.mjs (download.broken-has-no-success) | - |
| DBK-012 | A desktop .BAK opened on the web, or the web's file on the desktop | UT_BKP.cs:1223 | `apps/web/components/BackupRestorePanel.tsx:1-40` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup": the two files do not fit each other; desktop data comes in by Data Import. |

## Restore

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DBK-013 | Restore button | UT_BKP.cs:857-859; UT_BKP.cs:1253-1273 | `apps/web/components/BackupRestorePanel.tsx:1-200` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup restore": never shown on the desktop, for administrators on the web. Money and stock: it replaces all rows of the company; apps/web/test/features/modules/dataBackupRestore.mjs, apps/api/test/backupRestoreRoute.db.test.ts. |

## Exit of the program

| ID | Function | Desktop | Web | Verdict | Proof | Note |
|---|---|---|---|---|---|---|
| DBK-014 | "Do your Want to Take Backup Now" when the program is closed | MDI_FORM.cs:10861-10885 | `apps/web/components/Shell.tsx:229`; `apps/web/app/(app)/backup/page.tsx:46` | SAME | apps/web/test/features/modules/dataBackup.mjs (exit.logout-asks-for-a-backup) | The question comes at Logout, the end of the program on the web: Yes opens Data Backup, whose Exit signs out; the answer is forgotten at the next login (desktop-adaptations.md "Masters and tools (C3)"). |
| DBK-015 | After that backup, Exit closes the program | UT_BKP.cs:1128-1131 | `apps/web/app/(app)/backup/page.tsx:174-182` | WEB-CHANGE | - | desktop-adaptations.md "Data Backup": no program to close. |

Not reachable in Lite: 1 branch, Dattach (`:899-901`, `:1288-1297`), shown only where a SQL data path is set.
