# C6 Data Backup — desktop reference spec (`UT_BKP.cs`, form title "Backup Data", tab "Data Backup 133")

**Verifier notes (2 Dec 2026, checked against `unified/src/csharp/DataCareNext/` and `origin/main`; plan rows U245, U246, G207-G209 in `C6-VERIFY.md`):**

- Verified: Print-right text (`UT_BKP.cs:1205`), `Please Select Path and Try` (:1210, :1265), `Backup Process Complete.` (:1250), `De-Attach iS Complite` (:1295), the hidden Restore (`Visible = false` :859).
- Not re-read: the exact file-name pattern (:1216-1247); the web writes a `.json` archive (recorded, Q16-Q19, U103), so the BAK names do not matter for parity.

Screenshots: [`C6-backup-open-desk.png`](../../evidence/C6/C6-backup-open-desk.png), web [`C6-backup-open-web.png`](../../evidence/C6/C6-backup-open-web.png).

## 1. Screen
Controls top to bottom: `BtnF1` "Select" (`:925`); `Label1` "Backup Path" with `tSavePath` (opens with the last path from the registry `GetSetting("NEXT SOFTWARE","BACKUP_DATABASE","BACKUP_PATH","")`, `:1103`); `ProgressBar1` (hidden until a run); `btnBkp` "&Backup". Hidden: `BtnRestore` "&Restore" (`Visible = false`, `:859`), `btnAttach` (shown only when `DC_Main.MsSqlDataPath <> ""`, `:1099`; detaches NextMain and the data database, box "De-Attach iS Complite", exits the program, `:1288-1295`). Bottom bar Print/Save/Cancel/Delete do nothing; Exit closes.
Tab order: Select, Backup Path, Backup.

## 2. Flow
- Select opens the Windows `FolderBrowserDialog`; OK puts the folder in `tSavePath` (`:925-935`).
- Backup (`BtnBkp_Click :1198`):
  1. Print right of this menu not 'Y': MsgBox "You Have No Print Rights....." (`:1205`), stop.
  2. Path box empty: MsgBox "Please Select Path and Try" (`:1210`), stop.
  3. Show the progress bar, save the path in the registry, start `Timer1` (cosmetic: +5 per tick to 100 then hides; `:1275-1286`, unrelated to the real work).
  4. Delete a same-name file, then on the SQL Server run `BACKUP DATABASE <data db> TO DISK='<file>.BAK'` and `BACKUP DATABASE <main db> TO DISK=...`: two `.BAK` files written by the SQL Server service (the folder must be reachable by it).
  5. MsgBox "Backup Process Complete." (information icon, `:1250`).
- File names (`:1216-1247`): data database `<path>\Next<yy>_<ddMMyy>_<HH>.BAK`, yy = characters 3-4 of the working year ("2023-2024" -> "23"), date and hour of now; with a company Co Type: `Next<yy>_<CoType>_<ddMMyy>_<HH>.BAK`. Main database (menus, users, companies): `<path>\NextMain.BAK`, or `<path>\<SqlMain>.BAK` when a Co Type is set. A second backup in the same hour overwrites the first.
- No password, zip or checksum; no `RESTORE VERIFYONLY`; no check that the folder exists or is writable (failure shows the generic SQL error box).

## 3. Restore (hidden, never shown)
`BtnRestore_Click :1253`: same Print-right text; empty `OpenFileDialog1.FileName` -> "Please Select Path and Try"; then `RESTORE DATABASE <data db> FROM disk='<file>'`.

## 4. What is written
Nothing by the form. The backup holds every company and year of the data database and NextMain (LOGIN_MAST passwords stored as plain text, see `MS_USER.cs:1981`).

## 5. Edition
No Lite/Pro branch. `btnAttach` is an installer helper.
