# Desktop adaptations

The desktop source decides behaviour, and the web copies it by default. This page lists every place the web
deliberately does something else, and why. A difference that is not listed here is a gap, not an adaptation
(see [testing.md](testing.md)).

An entry names the desktop behaviour with its source lines, what the web does instead, the reason, and the
evidence. Owner rule (2026-11-27): features that exist only because the desktop is offline or single-PC get a
web version that suits a shared server; features no Lite business can reach are left dormant, not built.

Audit (2026-12-22): every deliberate difference of the function ledgers was judged by one rule in
[web-change-audit.md](../../parity/web-change-audit.md). An entry here whose ledger row is class D there is not justified and goes
back to the desktop way.

| Area                                                                            | Desktop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Web                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wh Sales interest fine                                                          | `PnlAcInt` (Month Int%, IntDay, IntFine) shows only when `CO_SET_NEW.OS_FINE_INT='Y'` (`TR_WH_SALE.cs:11871-11875`, `MS_OPNCOMP.cs:985,1119-1121`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Not built. The setting stays `SCHEMA_ONLY`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | No desktop screen writes `OS_FINE_INT`; only the vendor can turn it on in the database                                                                                                                                                                                                                                                                                                                                                                                                              |
| Wh Sales silver cut                                                             | `chkSilverCut` and `PnlSilverCut` show only when `MsMfgType='B'` (`TR_WH_SALE.cs:11842-11845`), set for one registration serial (`MS_OPNCOMP.cs:48527-48533`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Not built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A single-customer build option, not part of Lite                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Data Refresh                                                                    | About 190 wipe-and-rebuild routines (`MS_UPDATE.cs`); Stock first corrects the voucher lines with 51 `UPDATE`s (`:2695-2898`), then deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA, rebuilds them through 74 builders and corrects the rebuilt rows with six more (`:2671-3047`); Old Field is an upgrade script of 1,768 statements that ends the program (`:9412-32332`, `:16362`); no undo                                                                                                                                                                                                                                                              | Check and repair: Account per voucher family; **Stock is a check, area by area, of every voucher type the Lite edition makes (MAIN_STOCK, DM_DATA and LOT_DETL; 27 of the 74 builders, after the desktop's corrections), writes nothing, and names the 47 builders of other voucher types as not checked; a repair per area rebuilds only the vouchers that differ, off until the real-year replay (D11)**; **Old Field checks its 427 data statements against the session company's data and lists those that would change records; it changes and records nothing**; an applied Account, Stock, Approval Adj or Field Update run can be **undone**, within the session's own location and year; every screen text is plain wording                                                                                                                                                                                                                                                                                                                                                                                                                       | A shared server must not wipe live postings; Stock Apply follows only after a replay of the real year is clean (D11, plan G109); the rows below explain the corrections, the carried openings and Old Field; see [data-refresh.md](data-refresh.md)                                                                                                                                                                                                                                                 |
| Company credential panels                                                       | F1 or a double-click on the Company name opens `GroupBox1` (e-invoice GST portal and ASP logins) or, for UAE, `pnlUae` (client id and secret) (`MS_COMPANY.cs:6502-6521,7411-7421`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Not shown; F1 on the name does nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The panels hold integration credentials, not company identity, and the web keeps them off the screen (`web/apps/web/app/(app)/masters/companies/page.tsx` header)                                                                                                                                                                                                                                                                                                                                   |
| Company reset                                                                   | Ctrl+R shows "Reset Compnay" for six licences only (`MS_COMPANY.cs:6477-6480`); ticked and saved it sets `CO_MAST.RTGS_TYPE='Y'` (`:6116,6162`) and the next login clears the company (`Module_Schm.cs:60-230`, `MS_LOGIN.cs:581-593`)                                                                                                                                                                                                                                                                                                                                                                                                                           | Immediate clear of the company's data in one transaction, keeping the company; every web administrator; second confirmation; deleted rows archived                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | A shared server cannot leave a wipe pending until someone signs in, and the web has no operator backup step; see [Company reset](#company-reset)                                                                                                                                                                                                                                                                                                                                                    |
| Data Backup                                                                     | Local file backup, and a Restore button that is never shown (`UT_BKP.cs:859`, `:1216-1248`, `:1253-1273`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Snapshot download (packed JSON) with the desktop's file name; an administrator restores that file after a check and a typed confirmation, one company at a time; the server also backs up continuously                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | A hosted service has no local disk to back up, and a restore replaces a shared server's company data; see [Data Backup restore](#data-backup-restore) and [data-backup.md](data-backup.md)                                                                                                                                                                                                                                                                                                          |
| Data Import                                                                     | Five steps, no transaction, Jet OLEDB                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | One transaction, preview first, `mdb-reader`; Lite Soft importer only (D7)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | See the table in [data-import.md](data-import.md#deliberate-differences)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Licence and registration                                                        | Registration, expiry checks and save refusals                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Not ported; they come with SaaS plans (D5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Plans and licensing are a later phase                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Registry, INI, printer and image folders                                        | Per-PC settings in registry/INI, local printer setup, image folders                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Server-side settings and web prints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | No single-PC state in a shared service                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Crystal Reports prints                                                          | Crystal layouts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Web prints with the same fields, totals and order (D8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Content parity, not pixel copies                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Screen layout                                                                   | MDI forms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Layout that fits 1366x768 with the same fields, order and keyboard flow                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Web shell                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Menu rights rebuild                                                             | User Create "Menu Update" rebuilds `MENU_DATA` and rights                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Not ported; menus come from code (Q02 default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | The web derives menus from code                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Company Url Set                                                                 | `BtnUrlSet` / `tHttpPath`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Not ported (Q03 default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Desktop deployment setting                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Party Opening A/B merge                                                         | Hidden A/B merge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Not ported (Q05 default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Hidden desktop utility                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Card/UPI on Cash/Bank vouchers                                                  | `TR_CASH` has no such mode                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Card and UPI modes kept (D17)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Web addition owners want                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Business clock                                                                  | The shop PC's clock: the voucher date defaults to `Now` (`MS_OPNCOMP.cs:1366`), VCH_TIME is that date with `Now`'s time (`TR_SALE.cs:15054,15331`), DELETE_DATA and USER_DATA stamp `Now`                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The shop's wall clock in the business time zone (`BUSINESS_TIME_ZONE`, else `PRINT_TIME_ZONE`, else Asia/Kolkata), whatever zone the server runs in; see [Business clock](#business-clock)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Servers run in UTC: a voucher saved after midnight in India took the UTC day and clock (B37, B41)                                                                                                                                                                                                                                                                                                                                                                                                   |
| Company Lock Date                                                               | A double-click on the form's bottom panel shows the Lock Date box; Enter runs `UPDATE CO_SET SET LOCK_DATE` for the open company (`MS_COMPANY.cs:7253-7277`). The date goes through `DC_Main.SetDate`, which completes a partial entry to today's month and the financial year (`DC_Main.cs:1561-1680`)                                                                                                                                                                                                                                                                                                                                                          | Same reveal, Enter, message "Lock Date Is Set..." and refusals "Date Not Valid..." / "Month Not Valid...". The box is the shell's desktop date box, so a partial entry completes as `DC_Main.SetDate` does, a refused date clears it to the empty mask with the focus kept (`DC_Main.cs:1640-1678`) and so does a date that was set (U123). The box takes no edit while its save is under way (the desktop's update returns before the next key): it stays read-only, with the focus kept, until the answer is in. SetDate lets 31/04 and 29/02 of a common year through and the desktop then fails converting the date; the box refuses them with "Date Not Valid..."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The refusal of a date the desktop cannot convert is a desktop weakness not ported. The stored date and the period lock are identical (G40)                                                                                                                                                                                                                                                                                                                                                          |
| Year Create Delete                                                              | `BtnDelete` on the year form deletes the `LOGIN_MAST` and `USER_SET` rows whose user name equals the text of the year-code box (`MS_YEAR.cs:970-990`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Not ported. Year Create has no Delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | A desktop copy-paste defect: it deletes a login, not a year. The web keeps every year and readers filter on `CO_YEAR` (G41)                                                                                                                                                                                                                                                                                                                                                                         |
| User Create Menu Update                                                         | `btnMenuUpdate` rebuilds `MENU_DATA` and the users' `USER_SET` rows from the menu list (`MS_USER.cs:2504`, `:3486`); "Data Reset Pwd" (`tResetPwd`) is a hidden box                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Not ported (Q02 default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | The web derives menus and rights from code (`web/apps/web/lib/liteMenus.ts`, `web/apps/api/src/modules/rbac/routePolicy.ts`), so there is no menu table to rebuild; the reset-password box is dormant (G44)                                                                                                                                                                                                                                                                                         |
| Year Create session                                                             | After a year is created the desktop says "Now ReOpen Sofware..." and the program must be restarted (`MS_YEAR.cs:1361-1397`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | The message stays and a "Switch to <year>" button moves the session into the new year, with the same call as the shell's year box                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Restarting is an offline-program mechanic (Q11 default, U19)                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Year Create dates                                                               | The form opens with the financial year that contains today and its dates (`MS_YEAR.cs:993-1055`), keeps them when another year code is typed and saves the two boxes as they are (`MS_YEAR.cs:1195-1198`)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The server works the opening values out (`GET /years/defaults`): today is the shop's day in the business time zone, not the browser's, and the Start Month box follows the company's own `ALTER_YEAR` setting, known before it has a year row. The dates stay when another year code is typed, as on the desktop (YCR-005), and a year of that code and start month shows its stored dates (`DISPLAY_DATA`, `MS_YEAR.cs:899-915`, also when the form opens, `:1051-1053`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The desktop reads its own PC's clock; a browser or server in another zone near 1 April would open the wrong financial year, and a company with no year row cannot show its alternate-year setting through its years                                                                                                                                                                                                                                                                                 |
| New-year opening stock                                                          | The new year's database holds its opening stock as MAIN_STOCK rows dated the day before it opens: `ITOBL` rows from the Item Stock carry (`Ac_Stock.cs:11-17`) and `TAGOP` rows from the Tag Stock carry (`Ac_Stock.cs:22-29`, `BtmSchm.cs:2349-2362`)                                                                                                                                                                                                                                                                                                                                                                                                           | The carry posts no MAIN_STOCK row. The Stock Report builds the same rows for its year from the year's carried ITM_OPBL rows and the tags still in stock at the closing date (`web/apps/api/src/modules/shared/carriedStock.ts`); the next year's Item Stock carry, the closing stock of the Balance Sheet (`Ac_Final.cs:40`) and the stock fine of Year-End Close (B321) read the same rows. A carried tag has its own weights and amounts from `BAR_DETL`, as `TAGOP` does (B327). A carried item the shop changes on Item Opening has the new figures in ITM_OPBL and new minus carried in MAIN_STOCK (BOOK_NAME `ITM CORR`), which the readers of one year leave out (C9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | The web keeps every year in one database and its other stock readers (on-hand, Tag Stock) sum every year, so posted opening rows would count twice (Q9). Tags are implicit in the web (Q1, Q8), so a new year lists its open tags in the Stock Report whether or not Tag Stock was pressed (B125)                                                                                                                                                                                                   |
| Wh Sales approval and quotation books                                           | The save bills approval lines (`APR_DETL.ISU_REC = 'Y'`) and the delete gives them back only for `APR_DETL.CO_BOOK = '018'` (`TR_WH_SALE.cs:13343`, `:13573`), the template's one Approval Issue book, though the IsuNo help lists every `MAIN_BOOK = 'APR ISU'` book (`:16224`); the "Q" help reads `CO_BOOK = '434'`, its one Wh Quotation book (`:17436-17441`); the quotation's `RATE_CUT_DATA`, `RATE_CUT_ISU` and `SL_IDTL` rows are deleted after the sale's transaction commits (`:13359-13365`). The Rate Cut menu opens the same form (`MDI_FORM.cs:8113-8116`); Tour Sales runs statements of its own (`TR_TOUR_SALE.cs:11242-11249`, `:11381-11390`) | The one book of each is the company's, resolved in `BOOK_DATA` as the Gold / Silver URD purchase book resolves the desktop's 043 / 044 (`web/apps/api/src/modules/purchase/urdBook.ts`): the desktop's own number when the company has that book of the class (`APR ISU`, `WH QUOT`), else the company's first book of the class (`resolveStandardBookTx`). Only that Approval Issue book's lines are billed on save and given back on delete; a second Approval Issue book's are not (as the desktop: its approval can still be imported, and its lines stay open to be billed again). The "Q" help lists that one Wh Quotation book's vouchers, the import takes and the sale deletes only those; a second Wh Quotation book's quotation, and a Wh Sales or Rate Cut voucher, is neither listed, imported nor consumed. The quotation is deleted inside the sale's transaction, `RATE_CUT_REC` included; an approval-imported tag must still be open and belong to the bill's party. Wh Sales and Rate Cut run the order and approval statements, Tour Sales its own ("Tour Sales employee issue"); the quotation document and the bullion sale run none | Web companies number their books themselves (`seedCompany.ts`: `TUR`, `WHQ`) and the engineering standards forbid literal book codes ([standards §4](engineering-standards.md)): a literal `'018'` would stop billing approvals, and `'434'` listing quotations, in every web-provisioned company. One transaction leaves no orphan rows and no half-consumed quotation (WP-T4: G11, G13). A bill billed an approval in the Tour Sale and its delete marked the tags out on approval (WP-T4F: B129) |
| Wh Sales Party and Party Name Enter                                             | `tAcCode_KeyDown` sends the cursor to the party name for the walk-in account `00045` only, otherwise to the grid, row 1, TagNo (`TR_WH_SALE.cs:14683-14703`; `TR_TOUR_SALE.cs:12362`). Enter in Party Name asks "Creat New Addres ?": Yes opens the address panel (`PanelAdd`), No goes to the grid (`:15802-15833`)                                                                                                                                                                                                                                                                                                                                             | Which account is the walk-in comes from the account lookup (`isWalkIn`, `web/apps/api/src/modules/masters/walkInParty.ts`): `00045`, or `WALKIN`, the account a provisioned company holds the role under (`seedCompany.ts`, `dataImportLite.ts`), so a typed code and a code taken from the list behave alike and the screen holds no account code. Enter in Party Name asks the question as the desktop does (WHS-030); on Tour Sales the address boxes stand on the form                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | A web company's counter party is not numbered 00045 (U221)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Tour Sales employee issue                                                       | Save sets `BAR_DETL.EMP_ISU = 'N'` on every tag of the voucher; the delete sets `EMP_ISU = 'Y'` and `APP_TRFR = 'N'` on every tag (`TR_TOUR_SALE.cs:11248`, `:11387-11389`), though the form also sells tags straight from stock (`:8754`, `:8758`)                                                                                                                                                                                                                                                                                                                                                                                                              | `EMP_ISU` is written for the tags whose line names an employee-issue line only; an edit gives back only the lines it removes (the tags it keeps are not flagged); `APP_TRFR` is written by a delete only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A stock tag flagged `EMP_ISU = 'Y'` leaves every stock list (`EMP_ISU <> 'Y'`) and the Tour Sale's employee lines could not be re-issued after an edit (WP-T4F: B129)                                                                                                                                                                                                                                                                                                                               |
| Wh Sales order link location                                                    | The statements that deliver and undeliver an order line join `SL_ORD_DETL` on company, voucher, year, book and line, with no location (`TR_WH_SALE.cs:13341`, `:13571`; Tour Sales the same, `TR_TOUR_SALE.cs:11242`)                                                                                                                                                                                                                                                                                                                                                                                                                                            | The join also names the bill's location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Orders are numbered per location (the order help lists the bill's own, `:10295`): a same-number order of another location would be flagged too (WP-T4F: B129)                                                                                                                                                                                                                                                                                                                                       |
| Wh Sales line serial after an import                                            | Grid col 62 is stored as `RATE_CUT_ISU.OLD_SRNO` (`TR_WH_SALE.cs:13079`) and `SL_IDTL` hangs off it (`:13199-13205`). The Approval import copies `APR_DETL.OLD_SRNO` into it (`:16702`), the quotation import and the reopen the stored `OLD_SRNO` (`:17709`, `:12448`); a new row takes its row number in Add mode and the row above's + 1 in Edit mode (`CommPassAdd`, `:8363-8370`). After an import with a gap (an approval line billed or returned earlier) a new row can get a kept line's number, and the save then hangs both rows' detail rows on the last of them                                                                                      | Kept numbers stay; a new row's number is the desktop's unless a kept line already has it, then the next free number; two lines naming one number are refused (`lineOldSrNos`, `wholesaleDetailRows.ts`). Wh Sales, Wh Quotation and Rate Cut (the one TR_WH_SALE form, `MDI_FORM.cs:8113-8116`; Rate Cut since B146) carry col 62; Tour Sales and the bullion sale keep the row number                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | One number per line keeps each line's detail rows on that line; the desktop's collision moves stones onto another line (B144)                                                                                                                                                                                                                                                                                                                                                                       |
| Wh Sales and Tour Sales edit link flags                                         | The edit's save runs the save statements only (`TR_WH_SALE.cs:12935-13345`); a grid row deleted in the edit gives its source back at once and marks its tag `APR_ISU 'Y'`, `APP_TRFR 'R'` (`:10230-10236`; Tour Sales `EMP_ISU 'Y'`, `TR_TOUR_SALE.cs:8519-8527`)                                                                                                                                                                                                                                                                                                                                                                                                | The voucher is rewritten, so the delete statements run for the old rows (without `APP_TRFR`) and the save statements for the new: an unchanged save changes nothing, a removed row's source is open again and its tag flagged as above; `APP_TRFR 'R'` on a removed row is not written                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The web posts the whole voucher, not row deletes; nothing reads `APP_TRFR` (WP-T4F: B129)                                                                                                                                                                                                                                                                                                                                                                                                           |
| Wh Sales order and approval links on bookings                                   | `TR_WH_SALE` never touches `BUL_DATA`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | The web's booking draw-down on the same engine skips lines whose `ISU_*` names a `SALES ORDER`, `APR ISU` or (Tour Sales) `EMP ISU` book                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Those lines name an order, an approval or an employee issue, not a booking (WP-T4: B05, G11; WP-T4F: B129)                                                                                                                                                                                                                                                                                                                                                                                          |
| Wh Sales new-voucher employee and Conv %                                        | CLEAR_DATA fills Employee `001` (blank when `CO_SET.EMP_CODE_MANDATORY` is Y, the user's employee when `CO_SET_NEW.EMP_AS_USER` is Y) and Conv % `99.50` (`TR_WH_SALE.cs:12013-12020`, `:12146-12150`); the save writes `CONV_PRC` and `EMP_CODE` into `RATE_CUT_DATA`, `EMP_CODE` onto every `RATE_CUT_ISU` line and `MAIN_STOCK` (`:12973`, `:13027`, `:13154`; `Ac_Stock.cs:146`)                                                                                                                                                                                                                                                                             | The Conv % default is the blank voucher's own; the Employee comes from `GET /wholesale-sales/entry-helps`, one read that resolves the same three cases server-side (whose employee the user is), applied only while the box is still blank and again on every New. Rate Cut and Wh Quotation (the same form, `MDI_FORM.cs:8112`, `:8242`) read it from their own `GET /rate-cut/entry-helps` / `/wholesale-quotations/entry-helps`, Tour Sales from `GET /tour-sales/entry-helps` without the employee-as-user branch (`TR_TOUR_SALE.cs:9926-9934` never reads it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | The session's company settings and the user's `EMP_MAST` row are server-side; the read mirrors the Purchase entry helps (G01); each screen's read sits under its own form's right (WP-T4G: B219; WP-W1)                                                                                                                                                                                                                                                                                             |
| Ledger Report voucher zoom                                                      | A double click on a Detail or Voucher Summary row opens the entry form of about 55 book families (`RP_LEDR.cs:10667-11100`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Fifteen families open (Sales, Sales Return, Purchase, Purchase Return, Purchase HM, Fine Jv, Tag Transfer; since WP-S2 Cash Rec, Cash Pay, Bank Rec, Bank Pay, Contra, Wh Sales, Rate Cut, Order Cancel), and the web company's own Receipt and Payment books open as Cash Rec and Cash Pay; the others open nothing, with no message, until their screen reads the voucher address. WP-R1H adds Sales Order and, for a company with Sales With Hm Tax / Purc With Hm Tax = Y, the Hallmark Sale and Hallmark Purchase forms (`RP_LEDR.cs:10667-10707`); the Cash Bank report's double click (`RP_CASH_BANK.cs:3697-4132`) uses the same table; that dispatch has no rights text of its own (the opened form enforces its right), so the web answers the Ledger Report's "You Have No Rights..."                                                                                                                                                                                                                                                                                                                                                           | A screen that cannot open a voucher by number would open an empty form (WP-R1: G51, G110; WP-S2: G110)                                                                                                                                                                                                                                                                                                                                                                                              |
| Tag Stock Location box                                                          | `tLcCode` shows when `MsLcBoxShow` is set: edition E, several locations, signed in at the head office (`RP_TAG.cs:3311`, `MS_OPNCOMP.cs:1417-1428`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Never shown; the report is of the session location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Lite and Basic never set it; the old box leaked the code `scope-mismatch` when a code was typed (WP-R1: U128)                                                                                                                                                                                                                                                                                                                                                                                       |
| Data Refresh: builder side effects                                              | Before re-posting, the builders normalise source rows company-wide: `UPDATE SL_DATA SET RATE_UNFIX='N' WHERE RATE_UNFIX IS NULL` (Sales_Ledr `Ac_Ledr.cs:63`, SaleReturn_Ledr `:1323`), the same on `PR_DATA` (Purc_Ledr `:376`, Purc_Rtn_Ledr `:483`) and `UPDATE PR_DETL SET WITH_STOCK='Y' WHERE WITH_STOCK IS NULL` (`:484`)                                                                                                                                                                                                                                                                                                                                 | Not run. The Account check writes only AC_DATA, ROJ_MEL_DATA and TAX_DATA; it reads a NULL `RATE_UNFIX` as 'N' and never reads `WITH_STOCK`, so the derived postings are the ones the desktop would post after its update (tested in the family suites)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | A check-and-repair must not rewrite voucher source rows, and these updates are unscoped (every company and year)                                                                                                                                                                                                                                                                                                                                                                                    |
| Data Refresh: Sales Return GST register on books 099/199 and interstate returns | Sales_Rtn_GST skips books `099` and `199` on the IGST, hallmark and discount rows only (`Ac_Tax.cs:183`, `:185`, `:187`) and writes the CGST/SGST rows for every book (`:191-199`); its IGST row takes `TOT_AMT` from the sale-side columns (`:183`)                                                                                                                                                                                                                                                                                                                                                                                                             | The Sales Return check lists a taxed return on book 099/199, an interstate taxed return and any discounted return as `unverified`, never repaired                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The web return writer posts neither rule (B43), so such a voucher's register cannot be checked without guessing which one is right; the sale family follows Sales_GST's 099/199 rule (`saleRefresh.ts` `writesRegister`)                                                                                                                                                                                                                                                                            |
| Data Refresh: Stock corrections                                                 | The Stock button writes its corrections to the voucher lines (`UPDATE`s, `MS_UPDATE.cs:2695-2898`) and to the rebuilt stock rows (`:2826-3047`) before and after it rebuilds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The check makes the 21 that set a stock value to the lines as it reads them and to the rows it builds, in memory, never in the database, and only within the session's tenant and company. A correction whose result the line alone does not settle (a tag sharing its tag and serial with another, a serial of 0 the desktop renumbers, a lot whose product it refills, approvals while tagged tour returns exist) makes the voucher `unverified` with its desktop lines. The edition-only (`:2732-2742`, `:2826`) and registration-only (`:2817`, `:2840`, `:2841`, `:2883`) corrections are not made                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | A check writes nothing; on a shared server a correction must not reach another company or tenant; guessing an unsettled result could hide a difference (WP-D3F, G109; [data-refresh.md](data-refresh.md))                                                                                                                                                                                                                                                                                           |
| Data Refresh: Stock repair                                                      | The Stock button corrects every line, deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA of the year and rebuilds all of them in one press, with no preview, record or undo (`MS_UPDATE.cs:2671-3047`)                                                                                                                                                                                                                                                                                                                                                                                                                                                         | One repair per area (`stockRefreshApply.ts`): only the vouchers whose rows differ are rebuilt, their corrections written first (a line correction of a voucher whose stock already matches is not written; the desktop corrects every line), in one recorded transaction that keeps the replaced rows and line values and can be undone; `unverified` vouchers and orphan rows are never changed; a locked period, or a line of another voucher that takes its serial from a replaced row (`:2771-2785`), refuses the apply; on only per area after the real-year replay (D11), off for every area today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A shared server must not wipe live stock; rebuilding only what differs gives the same rows the desktop would write for those vouchers; the undo is the web's safer behaviour, the desktop has none (WP-D5, G47, G48)                                                                                                                                                                                                                                                                                |
| Data Refresh: Old Field on a new company                                        | The Old Field button runs its 1,768 upgrade statements on the whole database when an operator presses it (`MS_UPDATE.cs:9412-32332`), correcting the books, groups and accounts a company was created with                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Provisioning runs the 174 book, group and account statements once, in the desktop's order, on the rows it has just created (`oldFieldProvision.ts`); the button stays a read-only check (`oldFieldScan.ts`). `LAST_VISIT` is not filled with the 01/01/2000 placeholder (`:24816`) and opening-tag rows are not moved into the current year (`:23057`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | A web company is never an older version to upgrade, so a new company is created already as the desktop's is after Old Field; the web report reads a stored Last Visit before the latest voucher, and keeps every year in one database (WP-D6, G48)                                                                                                                                                                                                                                                  |
| Data Refresh: carried openings in the Stock check                               | `Itm_Opbl_Stk` builds stock rows for every ITM_OPBL line of the year (`Ac_Stock.cs:11-18`), those carried from the previous year included                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The check leaves out Item Opening lines carried by Balance TrFr (`ITM_OPBL.CARRIED_FROM`); a voucher of carried lines only is `unverified`. The `ITM CORR` rows of a changed one are neither compared nor deleted (C9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The web posts no stock rows for carried openings (row "New-year opening stock"), so they would show as rows missing on purpose (WP-D3F, G109)                                                                                                                                                                                                                                                                                                                                                       |
| Data Refresh: Old Field                                                         | `btnFildUpdate2_Click` runs 1,768 upgrade statements on the database with no preview, transaction or row count, then ends the program (`MS_UPDATE.cs:9412-32332`, `:16362`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Never run. The 427 statements that change or add business records are read against the session company's data as counting queries (values bound, names quoted, each under its own savepoint), and the preview lists by table how many records each kind of statement would change; the statement at `:23431` is not valid T-SQL (a missing comma) and is reported as such; there is no Apply                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | The web's migrations and seeds own its structure, and a script that ends the program cannot run on a shared server; the owner default of G109 is that web rows may not hold the empty values the script fills, so any that do are shown for review (WP-D3F)                                                                                                                                                                                                                                         |
| Cash Bank report                                                                | The form opens on account `00001`, refills its grid whenever it is activated again, writes "Total :" into the grid's last row and prints AcLedger.RPT from its own queries (`RP_CASH_BANK.cs:3117-3132,3315-3336,3541-3585`)                                                                                                                                                                                                                                                                                                                                                                                                                                     | The company's cash account when it has no `00001`, a refill on each committed box and a separate Total row (see Cash Bank report); the print runs the desktop's queries                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | A web-provisioned company names its cash account by role; there is no other window to return from; the web keeps every year in one database                                                                                                                                                                                                                                                                                                                                                         |
| Gst Report prints                                                               | The Lite edition hides the grid and the bottom buttons, and its Gstr 1, Gstr 2 and Gstr 3 buttons print the Crystal forms for the whole company (`RP_GST.cs:1698-1710,2640-2653,3148-3181,3479-3485`)                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Gstr 1, Gstr 2 and Gstr 3 save the same forms as PDFs for the whole company; the grids stay on the screen as Grid Gstr 1, 2 and 3 (see Gst Report statutory prints)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The grids were exposed on purpose for the Lite web; they have their own names                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Two users on one voucher, opening or day's rate                                 | One computer: whoever saves last replaces the rows (`TR_AC_OPBL.cs:2694`, `:2710`; `MS_RATE.cs:1867-1947`), with no check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The second save or delete is refused with "This ... was changed by someone else after you opened it. Reload it before saving or deleting."; what was typed stays                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Two operators on a shared server would overwrite each other's money and stock without a word ([web-conditions.md](web-conditions.md), `web/apps/api/test/webConditions.routes.db.test.ts`)                                                                                                                                                                                                                                                                                                          |
| Leaving an entry that is not saved                                              | The form has no Back or reload; Esc and the menu close it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Esc, the F-keys and the menu work as on the desktop. The browser's Back stays once and says so in a line; the browser itself asks before a reload or a close                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | A key or a gesture of the browser would drop a voucher the desktop cannot lose that way ([web-conditions.md](web-conditions.md), `web/apps/web/test/features/modules/webConditions.mjs`)                                                                                                                                                                                                                                                                                                            |

## Wh Sales interest fine and silver cut

Evidence that no Lite business uses either (2026-11-27, the owner's local desktop databases Next23, Next24,
Next24M and Next25, never committed):

- `OS_FINE_INT` is `N` for every company.
- None of the 45 `RATE_CUT_DATA` vouchers has a non-zero `INT_FINE`, `INT_PRC_FINE`, `SLV_FINE_CR`,
  `SLV_FINE_DR`, `SLV_AMT_CR` or `SLV_AMT_DR`.
- No `AC_DATA` row posts to the desktop interest account `00061`.

What already exists and stays: the `RATE_CUT_DATA` columns, `AC_MAST.AC_INT_PRC`, `CO_SET.INT_YEAR_DAYS`, and the
day-book rows 29/30 and 33-36 in `web/apps/api/src/modules/shared/rojmelWholesale.ts` (unit-tested, fed nothing).

If an imported company ever arrives with `OS_FINE_INT='Y'` or non-zero silver-cut values, build it from the study
in this order:

1. `AcFineInt` (`TR_WH_SALE.cs:14691-14707`) computes
   `INT_FINE = round(|gold balance| × IntPrc×12/100 × IntDay / INT_YEAR_DAYS, 3)`, where a year of 0 days is
   treated as 360. A blank IntDay is taken as the days since the party's last gold `AC_DATA` row.
2. The interest posts AC legs 53/54 one-sided to `00061` (`Ac_Ledr.cs:743-745`). The silver cut posts legs 57-60
   on BOOK_DETL SR8/SR9 (`Ac_Ledr.cs:751-757`); leg 59's condition has a desktop typo.
3. The silver-cut steps of `BILL_TOTAL` (`TR_WH_SALE.cs:15462-15593`) include two quirks that write the gold
   fields.

## Transaction shell (WP-A2)

The keys, captions, field order and focus copy the desktop. Only placement and size differ, so the screens fit
1366×768:

- **Action bar.** The desktop draws Print, Save, Cancel, Delete, Exit (`&Print &Save &Cancel &Delete E&xit`,
  `TR_SALE.cs:4877-4936`) at the bottom of each form. On the web the bar is fixed to the bottom of the work area
  (`VoucherChrome`), so it stays visible while the items grid scrolls. Alt+P/S/C/D/X press these buttons
  (`GlobalFormKeys`). The ◀ ▶ voucher steps moved from the bar to the start of the header band.
- **MDI shortcuts.** The desktop shows its F-key shortcuts in the MDI menu (`MDI_FORM.cs:5571-5601`). The web
  shows them as one compact strip (`FormKeyHints`); the keys are unchanged (`MDI_FORM.cs:12462-12525`). The strip
  is fitted to the width (WP-A2F, U101): it shows as many shortcuts as fit, in the desktop's key order, and lists
  the rest under **More** (a web control; the desktop lists its shortcuts in one MenuShort drop-down,
  `MDI_FORM.cs:5542-5627`). Nothing is clipped at 1366 or 1512 px, and all 18 accelerators the desktop binds (ten
  plain, eight with Ctrl, `MDI_FORM.cs:12458-12530`) work whether their button is in the row or under More. The
  drop-down's "F10 Reminder" entry is not on the strip: F10 is inert on the desktop (no VK 121 branch) and Reminder
  is not a Lite menu.
  In Lite the desktop hides F11 Rojmel and Ctrl+F2 Order Zoom, and those two keys and Ctrl+F12 Tag Estmate do nothing
  (`MDI_FORM.cs:5559`, `:11169`, `:14047-14075`, `:14157`, `:14653`); the web neither shows nor binds them there (U424).
  Ctrl+F5 Bill Wise Rec and Ctrl+F6 Rate Cut are left out in Lite too: their menus belong to Standard and Basic, and the
  web opens no screen outside the running edition, while the desktop's shortcut checks the user's right only
  (`MDI_FORM.cs:15937`, `:15966`).
- **Date box.** The voucher date is the typed `dd/MM/yyyy` box with `DC_Main.SetDate` on Enter
  (`DC_Main.cs:1561-1683`, `DesktopDateInput`), as on the desktop. The browser's native date picker is no longer
  used there.
- **Enter in the header (WP-A2F, B121).** As on the desktop, Enter on a valid date moves on to Ref No and Enter on
  Ref No moves on to the party (`SendKeys.Send("{TAB}")` in `mVchDate_KeyDown` and `tBillNo_KeyDown`:
  `TR_SALE.cs:17136-17160`, `:19450-19457`; `TR_PURC.cs:14441-14473`, `:15664-15671`; `TR_REP_REC.cs:5242-5266`,
  `:6165-6172`; tab order Date 1, Ref No 2, party 3). Employe, Bank and Vch Desc sit later in the desktop tab order
  (after the party and the grid, `TR_REP_REC.cs` TabIndex 11-13), so Ref No never goes to them; Employe and Bank
  move on and Vch Desc puts the focus on Save without pressing it (`TR_REP_REC.cs:5496-5543`,
  `TR_PHYSTK.cs:4784-4792`). The web draws Employe, Bank and Vch Desc in the header and the action bar right after
  it, so the flow is explicit (`web/apps/web/lib/voucherHeaderFlow.ts`) rather than the DOM order. "Into the screen" means the box
  the screen names with `data-header-next`, where the web lays the screen out in another order: the party on the
  four repair forms, the supplier on Consi Purc (the UAE rate boxes `TR_PR_SL_UAE.cs` Tabs through are not on the
  web, and its Consi No is hidden and read-only, `:4304-4312`), Scan tag on Physical Stock and Tag filter on
  Stone/Dm-Cf (the desktop date opens grid row 1 at TagNo, `TR_PHYSTK.cs:4379-4390`; the web enters a tag there).
  Otherwise it is the first text box after the shell, skipping the screen's own Voucher No box (Enter there sends
  the cursor back to the date): the party on Sales, Purchase and the two quotations. This covers the eleven screens
  that use the shared header; screens with their own date box (Hallmark Purchase, Sales Return, Sales Order,
  Cash/Bank, Contra, Fine JV, Approval, Tag Opening) take the shared box in their lanes (U08). Tab still visits the
  action bar after the header.
- **Save refusals (WP-A2F, U100).** The desktop shows a refusal as a MsgBox in front of the form
  (`Interaction.MsgBox`, e.g. `TR_SALE.cs:15076-15094`). A web screen draws its refusal (`.msg.err`) where its
  layout puts it, often under the items grid. After a save (a form submit or a press of a Save button, Alt+S
  included), the shell pins the screen's refusal box to the top of the work area (`ShellMessage`), whether or not it
  was on screen, and the work area makes room so the message covers nothing that was on screen. It is the screen's
  own box with its own text; a message after any other button stays where the screen draws it. **This is visual
  only, not the MsgBox's behaviour:** the form is not blocked, there is no OK to press, and the focus stays where it
  was, so the desktop's focus moves after some refusals (to the party after "Please Insert Party and try",
  `TR_SALE.cs:15079`, `TR_PURC.cs:12849`) are not made by the shell. The box goes back to its place as soon as it is
  no longer a refusal on the screen (removed, emptied, hidden, or turned into a success message), on Esc, or on a
  click on it. Sales and Purchase refuse an empty bill with the desktop texts ("Please Insert Party and try",
  "Please Insert Item Value Nat Amount = 0 and try", "Please Insert Party Entry And Try....."); the other writers'
  wording stays with their lanes (U100, U13).
- **Initial focus.** As on the desktop (`CurActCtrl = tVchNo`, `TR_SALE.cs:13989`, `TR_PURC.cs:11891`,
  `TR_CASH.cs:2601`), the cursor starts in Voucher No. A screen can name a different first field with
  `data-initial-focus`. Cancel (CLEAR_DATA) brings the cursor back there on every screen with the shared action bar (B445).
- **A print is seen at once (B446).** The desktop opens a print in a window of its own. The prints that the web shows in the
  page open over the form, above the action bar (Contra, Fine Jv, Purchase Rtn), until Close or the next thing typed; the
  printed list of a master stands under its form and the page goes to it.

## Company reset

Owner decisions 2026-11-27 and 2026-11-28. Desktop: Ctrl+R on Company → Company shows the "Reset Compnay" box only
where `MsMasterResetAllData='Y'`, a flag six registration serials set (`MS_OPNCOMP.cs:5077-5262`). Ticked and saved,
it stores `CO_MAST.RTGS_TYPE='Y'` (`MS_COMPANY.cs:6116,6162`). After the next login `MS_OPNCOMP.cs:1513,2010-2013`
runs `Module_Schm.CompnyRest` (`Module_Schm.cs:873-1060`, the same statements as `:60-230`): it deletes the flagged
company's vouchers, stock and masters table by table (`:83-222`) but keeps the default rows (account codes up to 99,
location 00, login and user set ABC, employee 001, table 001, balance groups up to 7, the current year) and puts
`AC_GROUP`, `BOOK_DETL`, `CO_SET` and `CONV_MAST` back to defaults (`:89,109,116,118`). Its last statements and
`MS_LOGIN.cs:581-593` also delete the `CO_MAST` row.

Web (`web/apps/api/src/modules/masters/companyReset.ts`, `web/apps/web/components/CompanyResetPanel.tsx`): **clear the
data, keep the company**, so the company afterwards looks like a freshly provisioned one with its own identity.

- **Immediate, not at the next login.** `POST /companies/:coCode/reset` runs in one transaction;
  `GET /companies/:coCode/reset/preview` shows what is kept and what is deleted first.
- **Kept as they are:** identity and settings (`CO_MAST`, `CO_SET`, `CO_SET_NEW`, `PRINT_MAST`, `E_MAST`), books
  (`BOOK_DATA`, `BOOK_DETL`), users and rights (`LOGIN_MAST`, `USER_SET`) and locations (`LOCT_MAST`, with this
  company's `TRY_DATE` cleared as `Module_Schm.cs:161` does). The desktop keeps only the default location, login and
  user set; the web keeps them all. `TAG_SET` (tag print settings) is deleted as on the desktop (`:209`); the web does
  not read it.
- **Kept in part:** one financial year (the caller's session year, or the company's latest year when it does not
  have that one); the accounts the desktop keeps (numeric code up to 99, `:90`) plus every account a kept book
  (`BOOK_DETL.AC_CODE`) or location (`LOCT_MAST.AC_CODE`) names, so no kept book posts to a missing account (the
  desktop instead moves some book legs to account 00075, `:109`); the account groups those accounts sit in; and
  employee 001 (`:136`) with every employee a kept book names (`BOOK_DATA.USER_EMP_CODE`).
- **Everything else** in the company scope (every table with `tenant_id` and `CO_CODE`) is deleted for the company,
  and `provisionCompanyTx` (`seedCompany`, `templatesOnly`) puts back the default masters a new company gets
  (account groups, template masters, system accounts, taxes, serials). It inserts only missing rows and never
  creates identity, settings, books, a location (it uses the company's own) or a year. The desktop's unscoped
  statements (`BOOK_IDTL`, `LOCT_MAST.TRY_DATE` of every company, `RATE_CUT_ISU_REC`, `TAG_PRINT_DATA`,
  `TAG_STOCK_PRINT`, `TEMP_AD_DATA`, `TEMP_ADD`) touch other companies and are not ported.
- **Resetting 01** also empties the source a company made through Company Master copies its parties and
  non-default masters from (`companyClone.ts`); new companies then get only what 01 still has.
- **No operator backup step** (the web is a hosted service). Every deleted row is copied, in the statement that
  deletes it, into the tenant-level `company_reset_archive` (forced RLS, append-only, outside the company scope and
  the company backup). Support can recover rows from it; there is no self-service undo.
- **Writers are held off and the apply is tied to the preview.** Every write transaction of a request in company C
  takes C's write key `pg_try_advisory_xact_lock_shared` (`withTxBudget`, `web/apps/api/src/modules/shared/companyWriteScope.ts`);
  the reset takes it exclusively (waiting up to 10 s for in-flight writes). While C is reset, a write to C is refused
  at once with a retryable 503 (`company-busy`); writes to other companies and tenants never touch the key. A write
  to C from a session in another company is not keyed (Company create/edit/delete share the company-identity lock
  with the reset; a reset rolls back if a kept table's row count moved). The reset refuses with "the data changed
  since you previewed it" unless the preview's `fingerprint` still matches: a hash of the rows it clears and of the
  kept columns that decide what stays (`BOOK_DETL`/`LOCT_MAST` account codes, `BOOK_DATA.USER_EMP_CODE`), so a login
  does not make a preview stale. It rolls back unless exactly the planned rows were deleted and only seeded rows were
  added. It runs in its own `maintenance` transaction budget (5 minutes; 50,000 rows and 20 MB of images took about
  2 s in the test). A deadlock or serialization failure answers the retryable 503 like a timeout.
- **Any company**, including 01 and the company the caller is working in, so a single-company Lite install can reset.
  Every other sign-in to the company ends (`auth_session` revoked with reason `company-reset`); the caller stays
  signed in and, after resetting the open company, returns to the dashboard.
- **Available to every web administrator**, not six licences. Non-administrators see a note only; the routes are
  administrator-only in the route registry and checked again in the handler.
- **Extra safeguards** (the Data Repair danger checks, `dataRepair.ts`): typed company code and name must match
  exactly; the caller re-enters their own password; a written reason of at least 12 characters; one reset per
  company at a time (advisory lock; a second is refused) under the company-identity lock. The run is recorded in
  `data_repair_run` (operation `company-reset`: who, when, why, kept year, rows deleted and archived per table).

### Recovering archived rows (support)

Run as the database owner, inside a transaction, for one tenant and one reset (`run_id` is the `row_id` of the
`data_repair_run` row with `operation_id='company-reset'`):

```sql
-- See what a reset removed, per table.
SELECT table_name, count(*) FROM company_reset_archive
 WHERE tenant_id = '<tenant>' AND run_id = <run_id> GROUP BY table_name ORDER BY table_name;

-- Put one table's rows back (here AC_MAST). jsonb_populate_record turns each archived row into a row of the table
-- (bytea columns were archived as '\x…' hex text and convert back on their own). List every column except row_id,
-- so new ids are taken, and skip rows that already exist (the seeded defaults) by the table's business key.
INSERT INTO "AC_MAST" (tenant_id, "CO_CODE", "LC_CODE", "AC_CODE", "AC_NAME" /* , …every column but row_id */)
SELECT r.tenant_id, r."CO_CODE", r."LC_CODE", r."AC_CODE", r."AC_NAME" /* , … */
  FROM company_reset_archive x, jsonb_populate_record(NULL::"AC_MAST", x.row_data) r
 WHERE x.tenant_id = '<tenant>' AND x.run_id = <run_id> AND x.table_name = 'AC_MAST'
   AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a WHERE a.tenant_id = r.tenant_id
                     AND a."CO_CODE" = r."CO_CODE" AND a."AC_CODE" = r."AC_CODE");
```

Restore parents before children (the company backup's table order, `orderedCompanyTables`). The reset test
(`companyReset.db.test.ts`) runs this recovery for `AC_DATA` and reads image bytes back the same way. The archive itself is never edited;
removing it needs `SET LOCAL app.allow_repair_purge = 'on'`.

## Company provisioning: print files and column setup for companies created before (B233, B234)

Desktop. A new company gets every `PRINT_MAST` and `COL_MAST` row of template company 01 (`NewCompParmCreat`,
`MS_YEAR.cs:1571-1572`, `:1585-1586`). Tag Print lists the company's TAG files and selects BarPrint10
(`UT_TAG_PRINT.cs:4925-4957`); Tag Cancel / Stock Adjust hide the `TAG_CAN_DETL` columns marked N, BagWt, Color, Ght%,
GhtWt, Lbr%, LCode, LotNo (`TR_TAG_CAN.cs:2710-2728`), and Tag Opening hides Touch, Fine, Lbr% ... (`TAG_DETL`).

Web. Provisioning copies both (the nine print files since B216, the 371 column rows since B234, `desktopColumnSetup.ts`).
The desktop has no upgrade step for companies that already exist; a web site has companies provisioned before those
changes, with neither. Two forward migrations, run once on deploy, give each such company the same rows:
`20261220110000_print_mast_backfill` and `20261220120000_col_mast_backfill`. Each inserts only for a company (CO_MAST,
not deleted) that has no row of that table at all, so a company with its own print files or column setup (an operator's
or a data import's) is left as it is; no existing row is changed and a second run inserts nothing. The column setup is
treated as one unit, as the desktop's DELETE-then-copy treats it.

## Company provisioning: the Lite Estimate and Credit Note books (G201, WP-C1G)

Desktop. A new company does not seed its books in code: `NewCompParmCreat` (`MS_YEAR.cs:1504`, called at `:1360`) deletes the
company's `BOOK_DATA` and `BOOK_DETL` and copies every row of template company 01 (`:1563-1566`, or of the company the operator
chose, `:1524-1527`). The one book the desktop adds by code is 346, in the Old Field upgrade script an operator runs from Data
Refresh against an old database (`btnFildUpdate2_Click`, `MS_UPDATE.cs:23668`: Credit Note, `CRNOT`, in, type T, series `CR`,
in use). The Lite template's enabled Sales-family books are 026 Gold Tax Invoice, 032 Estimate, 046 Sales Return,
346 Credit Note, 020 Sales Order and 081 Order Cancel. Where a family has more than one in-use book the book help lists them by name
(`CurBookHelp`, `DC_Main.cs:1489-1545`), which is the "Estimate, Gold Tax Invoice" on Sales and "Credit Note, Sales Return" on
Sales Return the Win(2) lab saw; one book is taken without asking.

Web. `seedCompany` gave a new company one book for each family (SL, SRT, SOR, ORC) and no Estimate (type M, no GST register row,
`Ac_Tax.cs:92`) and no Credit Note (type T, the book a Sales Return carries GST in, `TR_SALE_RTN.cs:10017-10030`). It now also
creates **032 Estimate** (`MIXSL`, `SALES`, out, type M) and **346 Credit Note** (`CRNOT`, `SALES RETURNE`, in, type T, series
`CR`), with the installer template's other settings (item type All, in use, data type A, `RESET_BOOK`, `TRFR_BOOK`,
`DATA_TRFR` and `WITH_MOBILE_ENTRY` `N`, `MENU_NAME` Sales / Sales Return, tables `SL_DATA` / `SL_DETL`). With two in-use books in
a family the web's `BookSelect`, like the desktop's book help, no longer takes one by itself: the Sales book box starts empty (the
page prefers `SAL`, which no seeded book has), and so does the Sales Return box for the original bill's book (the return's own box
still prefers `SRT`).

- **Codes.** The two books use the desktop's codes, so a company has `032` and `346` next to the web's own `SL` and `SRT`. The web
  books keep their codes, short names (`SL`, `SRT`, `SOR`, `SADJ`) and Order Cancel direction (`O`; the template's book 081 is `I`):
  vouchers already carry them, and renaming them is the open "decision for the lead" of plan row G201, not made here. A voucher in
  the new books carries the template's short name as `VCH_TYPE` (`MIXSL`, `CRNOT`).
- **Slots.** The installer gives 032 the slots of 026 and 346 those of 046. The web gives them the layouts of its own Sales and
  Sales Return books, which are the slots the web writers resolve: 032 slots 1 to 5 (sale, cash, round-off, order advance, discount;
  the template's slot 3 is kasar javk, the web's `ROUNDOFF`, as in `SL`), 346 slots 1 to 4 (slot 4, the kasar avak, is the web's
  `KASAR` since G370; see "Received kasar on a Sales Return" below). The template's slots 6 to 8 of 032 (labour income, cash
  purchase, scheme bonus) and 5 of 346 (discount) are read by no web writer of these families and are not seeded. Every slot row names its book and carries the book's type, as `MS_BOOK.cs:2628-2671` writes them.
- **Existing companies.** Provisioning only seeds an absent book, so a company provisioned before gets the books from the forward
  migration `20261202140000_lite_estimate_credit_note_books` when the release is deployed, and from Provision Company (Admin) for a
  company restored from an older backup. Where a company has the web's `SL` (and `SRT`) the migration adds 032 (and 346) at the same
  location with the sibling's usable slots (those of its own family and direction, which is what the account resolver reads) and
  its data type, so a bill in the Estimate posts where the sales book posts and the same users see it. A location whose `SL` has
  no usable slot 1 is not completed. It adds nothing where the code is already in use by any book or the name is already taken (any letter case; the Books master
  refuses a second book of one name), so an operator's own estimate or credit note stands alone and a retired book stays retired.
  Desktop-numbered companies have no `SL` or `SRT` and are never matched. A second run adds nothing. The desktop adds 346 to an old
  database only when the operator runs Data Refresh → Old Field (a separate item, G48); the web adds it for the companies it
  provisioned, next to their own return book.
- **Provisioning and the migration differ in one case.** Provisioning writes the standard layout, as it does for every web book; the
  migration copies the company's own `SL` / `SRT` slots and data type, which an operator may have changed.
- **Not done.** The Sales form's credit-note grid opens the Sales Return on book 346 when the sale's book is type T and on 046
  otherwise (`TR_SALE.cs:6469-6506`) with the bill's party and number. On the web F1 opens the Sales Return screen in a second tab, where
  the book, the party and the bill are picked (SAL-150). A new company's Credit Note book is type T, but the Sales
  Return screen still reverses GST in every book until B211 is done (WP-T2F).

## Balance TrFr: open items in one database (WP-C1G)

The Lite desktop's Balance TrFr shows buttons the WP-23 study left out; the Win(2) lab (batch 13, C6-01) found three whose
tables a Lite company writes. On the desktop each copies the closing year's open rows into the next year's database. The web
keeps every year in one database, so the first question for each is whether the web's readers already see last year's open
rows in the new year; where they do, the button runs the desktop's selection, writes nothing and gives the desktop's answer,
as Tag Stock, Sales Order and Approval do (Q1/Q8).

### Reports of the open year (WP-FX10)

A desktop report reads the database of one year: the year's own rows and the copies Balance Transfer put there. The web
copies nothing, so three reports add the rows of earlier years that the desktop would have copied
(`web/apps/api/src/modules/shared/carriedOpenRows.ts`), each once, from the voucher's own year:

- **HuId Report, Stock Tag:** the tags in stock when the year opened (`Rtl_BarData`, `BtmSchm.cs:2242-2562`). In Tag and
  Out Tag keep the year of the session, as their queries do (`RP_HUID.cs:1761`, `:1799`).
- **Approval Report:** the issue lines still out when the year opened (`Rtl_Approval`, `:3963-3969`). A line returned or
  sold in the open year was still out then, so it is listed with its state of today. Opened from the old year, a line that
  a later year took back is still out (B328): the desktop writes `ISU_REC = 'Y'` in the database of the return only
  (`TR_APR_ISU.cs:6414`), the web has one row and reads the year of the closing voucher (`approvalOutInYearSql`). Tag Stock,
  Apr Pending follows the same rule.
- **Order Report:** the orders whose advance was not used up when the year opened (`Rtl_Order`, `:2944`: the `+` rows of
  SL_ORD_ADJ less the others above 0). An order without an advance is not carried, as on the desktop, even when its goods
  are not delivered. The desktop does not copy the SL_ORD_ADJ rows (`MS_YEAR.cs:1483`); the web shows the adjustments of
  the order up to the open year.

### Closed years and one database (WP-FX15)

Every desktop screen reads the database of the open year, so a year that was closed keeps its figures for ever. On the web a
sum over AC_DATA needs an end as well as a start:

- **Account list and ledgers (DAY-001):** the legs of the session's year and, for party accounts only, the years before it
  (`accountLedgerShared.ts acDataScope`). A later year's vouchers are not in a closed year's list, which balances to zero.
- **Gold, Silver, Jama Udhar, In Out and Ac Purc prints:** rows up to the session's year (`shared/sessionYear.ts upToYear`),
  also when the typed dates reach into the next year.
- **Party balance bar:** the desktop's `MsAcBal` sums company, location, open year and Data Type (`DC_Main.cs:1451-1487`), with
  the opening that Balance TrFr put in that year. The web bar reads the same rows. On Sales, Sales Order, Cash and Bank it
  stops before the voucher's own date and time (`TR_SALE.cs:14274`, `TR_SALE_ORD.cs:8629`, `TR_CASH.cs:2275`), so a
  reopened voucher shows the balance before it. Party Opening has no such label on the desktop; the web shows the bar.

### Bill Os Trfr (G207)

Desktop. `btnBillOs_Click` (`BtmSchm.cs:4651`) asks nothing. In the next year's database it deletes the rows an earlier press
carried (`CO_YEAR <> <Transfer Year>`, `:4671`), reads the closing year's database for the bills still owed (`:4765`: grouped
by `BILL_LC`, `BILL_YRCD`, `BILL_DBCD`, `BILL_NO`, `BILL_HD_VCH_NO`, `BILL_AMT` and the bill book's name, kept when
`BILL_AMT - (SUM(REC_AMT) + SUM(KASAR_AMT)) > 0`) and copies every row of each such bill unchanged, its own `CO_YEAR` kept
(`:4758`, `:4808`); then "Process Are Complete...." (`:4849`). The copies are read by the bill receipt's open-bill list, which
has no year filter (`TR_BILL_TO.cs:5102`). The bill-wise outstanding report filters the session's year (`RP_OS.cs:5484`), so
it does not show them in the new year. No Lite menu reads `BILL_OS_DATA`; Lite Sales and Sales Return write it
(`TR_SALE.cs:15736-15781`, `TR_SALE_RTN.cs:13201-13372`).

Web. Last year's bill rows stay in the one database with their own year, and the web's open-bill list (`listOpenBills`,
`web/apps/api/src/modules/finance/billToBill.ts`) reads every year, so last year's open bills are there in the new year
without a copy; the session-year outstanding (`billOutstanding`, `web/apps/api/src/modules/reports/reports.ts`) shows a bill
in its own year only, as RP_OS does. A copy would list each open bill twice. The button follows Approval (TabIndex 1160),
asks nothing, runs the desktop selection (`openBills`, `web/apps/api/src/modules/ops/balanceTransferSelect.ts`; the closing
year's database is every row of the closing year and the years before it), writes nothing and answers "Process Are
Complete...." with the number of open bills; a second press gives the same answer. Tests: `balanceTransferOpenItems.db.test.ts`
(selection, two presses, the two readers), browser case `balance-transfer.bill-os.count-and-write-nothing`.

### Bill Orna Isu (G208)

Desktop. `BtnBillOrnaIsu_Click` (`BtmSchm.cs:4987-5012`) asks nothing and shows no message box. In the next year's database it
deletes the `SL_DATA` and `SL_DETL` an earlier press carried (`CO_YEAR <> <Transfer Year>`, `:4989-4990`), reads the closing
year's `SL_DATA` of the company and location with `ORNA_ISU = 'N'` (`:4991`), shows the caption "Orna Isu Panding" in the title
label (`:4995`) and copies each bill with its lines, their own year kept (`:5002`, `:5004`). The button is shown for every company:
the designer never hides it (`:1664-1672`, added to the form at `:1903`), and Load only sets it visible when `MsOsBillOrnaIsu = 'N'`
(`:2081-2084`), which it already is (the plan row and the Win(2) spec read that line as a condition; the lab's Lite desktop showed
the button). A bill is `'N'` when the company's `OS_BILL_ORNA_ISU` is `'N'` and the Sales box Bill Orna Isu is unticked
(`TR_SALE.cs:15316-15329`); the Lite Sales form hides that box (`:13983`, editions A and E), the web Sales screen has it
("Ornament Issued"). The copies are read by the bill receipt (`TR_BILL_TO`, not a Lite menu), which shows a bill's flag
(`TR_BILL_TO.cs:4596`, `:5123`) and, in editions A and E, sets it `'Y'` when the bill is paid (`:5632-5640`); no Lite menu reads
the flag.

Web. The bills stay in the one database with their year and flag; a copy of `SL_DATA` and `SL_DETL` would count each sale twice in
every sales reader. The button follows Bill Os Trfr (TabIndex 1163), asks nothing, counts the bills the desktop would carry
(`pendingOrnamentBills`, the closing year and the years before it), writes nothing and shows the caption "Orna Isu Panding", the
only text the desktop's run shows. Tests: `balanceTransferOpenItems.db.test.ts` (selection, two presses, every setting), browser
case `balance-transfer.bill-orna-isu.count-and-write-nothing`.

### Item Lot Trfr (G209)

Desktop. `btnLotTrfr_Click` (`BtmSchm.cs:5415-5445`) asks nothing. In the next year's database it deletes the `LOT_DETL` an
earlier press carried (`CO_YEAR <> <Transfer Year>`, `:5418`), reads the closing year's lots of the company and location, of the
session's data type unless it is C, dated up to the closing date (`:5419`: grouped by `LOT_NO`, `IT_CODE`, `IT_TYPE` with pieces
and weights signed by `IT_SIGN`, kept when the pieces are above 0), shows the caption "Lot Transfer" (`:5423`), writes one opening
row per lot (`:5432`: `CO_YEAR` the closing year, book `000`, `VCH_TYPE` `LOTOP`, dated the day before the Transfer Year opens)
and says "Process Are Complete...." (`:5443`). The lot helps that read them have no year filter (Stock Adjust
`TR_TAG_CAN.cs:4094-4098`, Tag Opening `TR_TAG_OPBL.cs:13193-13237`). Lite Purchase (`PrKr_Lot`, `Ac_Stock.cs:622-627`, called at
`TR_PURC.cs:13685-13687`) and Stock Adjust (`StkAdj_Lot`, `Ac_Stock.cs:642-646`) write `LOT_DETL`.

Web. The lot rows stay in the one database with their year, and the web's Stock Adjust lot help (`stockAdjustLots`,
`web/apps/api/src/modules/stock/stockAdjustLots.ts`) and the lot zoom read every year, so a lot opened last year shows in the new
year with what is left of it; the desktop's opening row would add its pieces again. The button follows Bill Orna Isu (TabIndex
1168), asks nothing, counts the lots the desktop would carry (`openLots`: the closing year and the years before it; a blank data
type is read as A, as the web's other readers do), writes nothing and answers "Process Are Complete....". One difference stays:
the desktop drops at the year end a lot whose pieces are used up while some weight is left (the carry keeps pieces above 0, the
help shows a lot whose weights are not 0); the web's help keeps showing such a lot in the new year. Tests:
`balanceTransferOpenItems.db.test.ts` (selection by type, date and year, two presses, the help), browser case
`balance-transfer.item-lot.count-and-write-nothing`.

## Data Backup restore

Lite finish plan, bug B12 (30 November 2026, WP-C3). Desktop: `UT_BKP` keeps a Restore button that is never shown
(`UT_BKP.cs:859`, `Visible = false`; Dattach is hidden too, `:899-901`). Its handler refuses without the Print right,
"You Have No Print Rights....." (`:1258-1261`), refuses without a chosen file, "Please Select Path and Try"
(`:1264-1267`), and then runs `RESTORE DATABASE <company database> FROM disk='<file>'` (`:1271`) with no further
question. It restores the company database only, never `NextMain`, and the file is the SQL Server `.BAK`.

Web (`web/apps/api/src/modules/ops/backupRestoreOps.ts`, `web/apps/web/components/BackupRestorePanel.tsx`): the
operator restores the **file** that Backup Data downloads, for **administrators**. Everything that makes the
result the same as the desktop's (the company's data is replaced by the file's, as `RESTORE DATABASE` does) is kept;
what differs, and why:

- **A check first, then a typed confirmation.** The desktop restores at once; the web replaces every row of a shared
  server's company (every year and location) in one transaction, so it checks the file (integrity, tenant, company,
  live schema) without writing, shows what would be replaced, and asks for the company code again, the operator's own
  password and a reason (at least 12 characters), as the company reset does. The messages "Please Select Path and
  Try" and "You Have No Print Rights....." are the desktop's.
- **Administrators, not the Print right.** The desktop's refusal text stays, but the right is administrator-only in
  the route policy (`POST /backup/restore`, a `delete` action because it deletes and rewrites the company's rows;
  `POST /backup/restore/preview`, a `read` action) and checked again before the archive is read. The Print right still
  gates taking a backup.
- **Only files this system made.** The desktop restores any `.BAK` it is given, and SQL Server checks the file
  itself. The archive's checksums are plain SHA-256 that anyone holding the file can compute again after changing a
  row, so the web also requires the archive's checksum in `company_backup_run`, the append-only ledger that Backup Data
  writes before it hands a file out (`backup-not-recorded` otherwise). A changed file, or one made by another
  installation, is not restored; the physical backup (`pg_dump`) is the way back in those cases.
- **Packed JSON (`.json.gz`), not `.BAK`.** The archive is the web's company backup (docs/handbook/web/data-backup.md): the
  company-scoped tables plus the tenant configuration section that stands for `NextMain`. The desktop never restores
  `NextMain`; the web loads that section only into tenant tables that have no row (they are shared by every company of
  the tenant and the section cannot tell two versions of a row apart), and never touches a table that has rows.
- **Passwords and keys stay.** An archive holds no password hash or integration key (D37). Its amendment of
  22 November also switched the restore off; the Lite finish plan (B12) supersedes that part. Before the delete the
  live `LOGIN_PWD`, `URL_PWD`, `MAIL_API`, `API_KEY`, `ASP_PWD` and `E_LOGIN_PWD` are read, and after the insert each
  goes back into the restored row with the same key; a login whose live row still requires a password change keeps
  that requirement. A restore is refused when it would leave the operator without an active administrator login of
  their name in the company, because the web resolves the principal from `LOGIN_MAST` on every request.
- **Replaced rows are archived.** The desktop overwrites the database. The web copies every row it deletes, in the
  statement that deletes it, into `company_reset_archive` under a `data_repair_run` row (operation `company-restore`),
  like the company reset; recover rows with the SQL in [Recovering archived rows](#recovering-archived-rows-support).
- **Readiness.** The database, role and row-level-security part of `/ready` must be green; otherwise a retryable 503.
- **The file is sent to the server first (B275).** The desktop's Restore reads a file of any size from the disk
  (`UT_BKP.cs:1253-1273`). The web has no size limit either: the browser sends the file once, in parts, with progress
  and Stop Sending, into a private temporary file of the session, and the free disk space of the server is the only
  limit. Only a file made before B275 (one JSON document, read in memory) keeps a limit, 256 MiB by default
  (`DATACARE_COMPANY_BACKUP_MAX_BYTES`, read when the API starts). The container-level recovery path (`pg_dump`) is
  unchanged.
- **A broken download says so (B275).** The desktop writes to a local disk. A web download can break on the way: then
  no file is saved, "Backup Process Complete." is not shown and nothing is recorded. After a success the page shows the
  file's checksum, which Data Refresh asks for.
- **Failures are opaque.** When the database refuses a row and the restore rolls back, the operator gets
  `422 backup-restore-failed` with a fixed text and the request id; the database's own message goes to the log.
- **Completion text.** The desktop shows none after a restore; the web shows "Restore Process Complete.", the
  counterpart of the Backup button's "Backup Process Complete." (`:1250`).
- **The shop's clock (B454).** The file name and the "taken" time of a restore show the day and hour of the shop
  (`web/apps/api/src/modules/shared/businessClock.ts`), as the desktop's `Now` on the shop's PC does (`:1216-1248`); the server itself runs in UTC.

Evidence: `backupRestoreRoute.db.test.ts`, the browser cases of `dataBackupRestore.mjs`, and
`web/scripts/restore-drill.mjs` (`docs/handbook/web/data-backup.md`, "Restore (B12)").

## Item Opening

The web reads and deletes less than the desktop does, on purpose:

- `DISPLAY_DATA` (`TR_ITM_OPBL.cs:1286`) selects `ITM_OPBL` with `CO_CODE`, `LC_CODE`, `IT_CODE` and `DATA_TYPE`, and takes
  the first row. An item that has an opening in another year can therefore fill this year's grid and be saved into
  this year. The web reads only this year's book `000` rows (`web/apps/api/src/modules/stock/itemOpening.ts`).
- Saving or deleting a type deletes `MAIN_STOCK` and `DM_DATA` rows of book `000` whose voucher number is the type
  letter (`:1453`). Book `000` also holds Tag Opening's `TAGOP` rows, so the web deletes only the `ITOBL` rows.

The grid's cells are narrower than the desktop's (WP-M2G, U223). The desktop's 17 columns, Sr to NetAmt, are 450 to
2300 twips wide, about 1130 px in all (`MSG_CLEAR`, `TR_ITM_OPBL.cs:694-783`), which fills a 1366 px window. The web keeps
its 232 px sidebar, so its work area is 1088 px wide at 1366x768: the cells use the shared `grid tight` table style and
each column has a box of 22 to 146 px, wide enough for nine characters in the weight cells and ten in the amount cells,
so all 17 columns and the Total row (ending with the NetAmt total) fit with no sideways scroll, also beside a classic
17 px scrollbar. The columns, their order, the keys and the figures are the desktop's.

## Party Opening contra

`OpStk_Val` (`TR_AC_OPBL.cs:3314-3360`) moves the opening of each `BAL_GR` closing account (`CLG_AC`) to its opening
account (`OP_AC`) with a book `017` journal voucher dated the year's opening date, and rewrites its ledger legs
(`Contra_Ledr`, `Ac_Ledr.cs:840-848`). The desktop runs it every time the Party Opening form loads; with more than one
location it first asks "Are You Sure To insert Opning blance Entry In Contra Data Location Wise...?" and No stops it.
The web does the same when the page loads (`POST /ac-opbl/contra-opening`, the question as a browser confirm) with
three differences:

- the `OP_DATA` row is read for the session's location, year and book `000` (the desktop reads any row of the company,
  so another location's or year's opening could be posted here);
- a `BAL_GR` row without a closing or an opening account is skipped (the desktop would write a row with a blank
  account);
- the run is one transaction under a lock, so two screens loading at once cannot number the same voucher twice.

Ledger legs are written only for a book `017` that is `MAIN_BOOK` `CONTRA` with `BOOK_INOUT` `O`, as the desktop's
`INSERT ... SELECT` joins on it; the `CONTRA_DATA` rows are written either way.

## Employee account create

F1 in the Employee account help sets `MsCreat` and opens the Party master window with group 10 (`MS_HELP.cs:2240-2253`,
`MS_EMP.cs:1659-1665`); when that window saves, `MS_EMP_Activated` (`MS_EMP.cs:1178-1190`) copies the new account into
the Employee boxes. The web has no MDI windows, so (owner question Q13, default) a modal on the Employee screen saves a
group 10 account through the Party master's own create route, with its rules and messages, and fills the same boxes.
F1 in the account box or the New Account button opens it.

## Account balance label on Contra, Fine Jv and Order Cancel

The desktop's `LOpAmt` label (`TR_CONTRA.cs:1975-2025`, `TR_SL_ORD_ADJ.cs:2674-2690`) shows `DC_Main.MsAcBal` for the
grid row's account: Sum(CR - DR) of this company, location and year before the voucher's own `ENTRY_TIME`, filtered to
the session data type unless it is All. The web reads it from `GET /party/:acCode/balance?asOf=`. A saved voucher sends
its stored date and time. A voucher not saved yet sends its date alone and the server completes it with the business
clock, because the voucher will be stamped with that clock (`voucherTimestamp`; [Business clock](#business-clock)), not
the browser's.

## Fine Jv row 1 after reopening

The desktop shows row 1's Sum CrFine and Sum DrFine (`TR_CONTRA.cs:2467-2513`). The web does the same, and row 1 then
follows the other rows (its own side holds the net that a save sends), because the web grid keeps one fine per row.

## Business clock

The desktop stamps the clock of the PC it runs on, which is in the shop. The voucher date defaults to today
(`DC_Main.MsSysDate = Now`, `MS_OPNCOMP.cs:1366`, `MDI_FORM.cs:11138`; `TR_SALE.cs:14012`). VCH_TIME is the voucher
date with the time of `Now` at the first save (`TR_SALE.cs:14013`, `:15054`, `:15331`) and keeps the saved time when
the voucher is reopened (`TR_SALE.cs:14242`). AC_DATA.ENTRY_TIME and MAIN_STOCK.ENTRY_TIME copy VCH_TIME
(`Ac_Ledr.cs:64`, `Ac_Stock.cs:28`). DELETE_DATA stamps DELETE_DATE and DELETE_TIME with `Now` (`TR_SALE.cs:16320`,
`TR_CASH.cs:3217`), and USER_DATA stamps EDIT_DATE and ENTRY_TIME with `Now` (`TR_SALE.cs:16220`,
`TR_SALE_RTN.cs:13541`, `TR_PURC.cs:13753`).

A web server has no shop clock and runs in UTC. The API reads "now" in the business time zone instead: the IANA zone
in `BUSINESS_TIME_ZONE`, else `PRINT_TIME_ZONE`, else Asia/Kolkata, whatever zone the server process runs in
(`web/apps/api/src/modules/shared/businessClock.ts`; `voucherDate` and `voucherTimestamp` in
`web/apps/api/src/modules/vouchers/lifecycle.ts`). It is one zone per deployment and read through `RuntimeConfig`, so
a zone the runtime does not know refuses start-up rather than silently using another (per-company zones come with the
SaaS phase). Every writer and every report "today" goes through this one clock; a test
(`web/apps/api/test/businessClockGuard.test.ts`) fails if a `new Date()`, `CURRENT_DATE` or `now()` regrows in a
writer or report module. The stored values are the shop's day and wall clock, as on the desktop. Before this, a sale
saved at 00:53 in India on 1 December took the UTC clock (19:23) on a UTC server; with the API in India Standard Time
it was stamped 30 November 19:23, and a voucher typed 01/12/2026 was stored on 30 November (B37, B41).

Company open's previous-day lock (`LAST_DAY_LOCK`, `MS_OPNCOMP.cs:1505`: `MsSysDate.AddDays(-1)`) and the fiscal year a
provisioned company opens with (`seedCompany`) read the same clock. They used to read the database's `current_date`
and the server's day: from 00:00 to 05:30 IST that locked the day before yesterday and left yesterday open, and on
1 April a company provisioned in those hours opened the previous fiscal year (B209). The API guard matches SQL clock
keywords in any case, because the lock's lower-case `current_date` slipped past an upper-case-only pattern.

One desktop weakness is not copied: USER_DATA.ENTRY_TIME is formatted `MM/dd/yyyy hh:mm`, a 12-hour clock without
AM/PM, so an edit at 15:10 is stored as 03:10. The web stores the 24-hour time.

Evidence: `web/apps/api/test/businessClock.test.ts`, `web/apps/api/test/voucherLifecycle.test.ts`, and the write-set
suite `web/apps/api/test/support/businessClockSuite.ts` (voucher stamps, the previous-day lock, the provisioned fiscal
year), run with the API process in UTC (`businessClock.db.test.ts`) and in Asia/Kolkata (`businessClockTz.db.test.ts`);
`web/apps/web/test/featureBusinessClock.test.mjs` for the feature suites' clock.

## Party Opening: locked code, clear after save, bill grid first

`DISPLAY_DATA` ends with `EntryMode = "E"` and `tAcCode.ReadOnly = true` (`TR_AC_OPBL.cs:2621-2622`), but only when the
party has an `OP_DATA` row (it returns first when there is none, `:2540-2543`). Save then says "Data Are Saved." and runs
`CLEAR_DATA` (`:2830-2831`): every text box blank, the three combos on Cr, the grid cleared, the opening list read
again, the cursor in Party Code (`:2474-2524`). The web does the same (B110: it used to keep the saved opening loaded
with an editable code, so retyping a code and saving copied one party's opening, bills and ledger legs to another),
with one difference:

- No statement of the desktop form sets `ReadOnly` back, so after the first opening has been loaded its code box stays
  read-only until the form is closed (a party can then only be chosen from the help that Enter opens on a blank code,
  or from the opening list). The web unlocks the box with the clear: Save, Delete and Cancel give it back, blank.
  While an opening is loaded it is a plain read-only box, with no lookup list.

The desktop's tab order is Party Code, the bill grid, Opening Amount, Gold, Silver, then Save (`TabIndex` 0-8,
`:1229-1455`), and Enter in Party Code loads the party and goes to the grid's first cell (`:3016-3030`); Enter on a
blank VchNo leaves the grid for Opening Amount (`:3088-3094`); Enter on the last Cr/Dr adds a row and goes to its VchNo
(`:3111-3122`). The web keeps the same order by putting the grid directly under Party Code (the desktop also shows the
opening list at the left and the heads at the right under the grid; the web keeps the heads at the left and the list at
the right). The form opens with the cursor in Party Code, and a row chosen in the opening list puts it back there
(`:2248`, `:3250-3256`).

Two more details of `tAcCode_KeyDown` (`:2959-3030`) are kept. Enter reads the account and runs `DISPLAY_DATA()` again
before the cursor enters the grid, also in the read-only code of a loaded opening, so Enter there reloads the saved
opening and drops what was typed since. A party chosen from the help list is loaded and the cursor stays in Party Code
(`DISPLAY_DATA(); tAcCode.Focus(); return;`, `:3007-3014`); only Enter on a code that exists goes on to the grid, which
for a loaded opening is the second Enter. The web's list is the lookup under the box (the shared help dialog is X06,
WP-X2): a party picked from it counts as chosen from the help unless the box already held its whole code. A failed read
of the next party (the desktop reads a local database and has no such case) leaves the loaded party on the screen under
its own code, so a Save cannot write one party's opening under another.

## Party and Item masters: action bar, Item layout, copy under a new code (WP-M1G)

- **Action bar (U131, U205, U208).** The desktop keeps Print, Save, Cancel, Delete and Exit together in `PnlBotam`, the
  panel along the bottom of the form (Party `MS_ACCT.cs:5175-5185`, `:5551`; Item `MS_ITEM.cs:2268-2273`). The web Party
  and Item forms are taller than a 1366x768 window, so the buttons sat below the fold. They are now the same fixed bar
  as the Address master (`web/apps/web/app/(app)/masters/MasterActionBar.tsx`). On the Item master a double click on the
  bar itself, not on a button, still shows the Item Wise Tag Value Update panel (`PnlBotam_DoubleClick`, `:3922-3934`).
- **Item layout (U205).** The form spec draws Item Type beside Item Code, Trade Type beside the group name and Stk Display
  beside Safe Name, but the desktop gives them tab indexes 106-143, after Bag Weight, so Tab and Enter skip them on the
  way down the form. The web draws them on those rows, at the right edge of the form, which saves the extra row they
  took under Bag Weight, and keeps them late in the markup, so Tab, Shift+Tab and Enter follow the desktop's order (Gr
  Code to Item Code, Item Code to Tag Type, Safe Name to Hsn Code, Bag Weight to Item Type, Trade Type, Stk Display). Only
  the picture differs: they sit at the right edge of their rows, not directly after the box. The two check boxes a
  company setting shows (Lot Wise Stock, Oth Item Wt Less In Wh Sal) come after them and only when a setting shows them.
- **Copy under a new code (U134).** `DISPLAY_DATA` makes only Product Code read-only (`:3043`), so the Item Code of an
  opened item takes typing, and `BtnSave_Click` deletes the row of the code in the box and inserts one (`:3225-3263`): a
  Save under another code writes a copy and leaves the old item. The web does the same with a `POST` and leaves the old
  row untouched. The copy is not a new item: `DISPLAY_DATA` reloads `MAIN_USER`, the Unicode name, Ac Item, Tag Oth Detail,
  Oth Detail Posting, the two settings boxes, Tax Free, App Item and the employee commission (`:2986-3040`) and Save writes
  them back (`:3252-3263`), so the web names the opened item and the version it opened (`copyOf`) and the copy carries those
  values; `MIN_STK`, the averages and the other columns the DataRow leaves out take the table defaults, as in the desktop.
  The one difference is the version check: a copy of an item changed or deleted since it was opened is refused with 409,
  where the desktop's later save wins.
- **Unit Name on a new entry (B201).** `CLEAR_DATA` selects index 0 of the list `AddCboItem` builds, which holds every
  `UNIT_NAME` of the company in order (`MS_ITEM.cs:3631-3648`, `:2861`). A unit-less item makes that first entry blank, so
  the box starts blank then; the web takes the first entry as it is, not the first unit that has a name.
- **Enter on an Item list row (U134).** The desktop's Enter puts the row's code in Product Code, runs `DISPLAY_DATA`
  for the item named in the Item Code box (its `CLEAR_DATA` blanks the boxes first) and puts the cursor in Group
  (`DGV_KeyDown`, `:3378-3383`); only a double click opens the row (`DGV_DoubleClick`, `:3390-3395`). The web does the
  same: Enter on a row with the Item Code box blank clears the entry, and with a code in the box reads that item again.
  This is not a difference; it replaces the earlier web rule that Enter opened the row.
- **The first key after a refusal is its OK (U132).** A desktop refusal is a modal `MsgBox` that the operator answers, and
  the form behind it never sees that key: the Esc that answers "Please Insert Item Name" does not also close the form
  (`MS_ITEM.cs:3603-3611` against `:3141-3150`) and Alt+S does not save. The web shows a banner above the form and has no OK
  to press, so the first key after it is the OK (`useRefusalBarrier`, listening on `window` in the capture phase, ahead of
  the Alt mnemonics and the screen's own keys; `MasterBanner` on the Address, Auto Item, Employee, Group, Item, Party,
  Product and Tax masters). The banner goes and the key does nothing else: Enter, Tab, Escape, the arrows, the function
  keys and any Alt, Ctrl or Meta chord are consumed. A modifier held down alone is not yet a key. One key goes on: a
  character typed into (or taken out of) a text box the operator can edit, because that is the correction, and the first
  digit of a corrected mobile or code must not be lost. Success texts ("Data Are Saved.") stay until the next action.

## Group master: account boxes (WP-M1G)

The desktop's Save checks only that the Sales and Purchase account boxes are not blank (`MS_GROUP.cs:1849-1853`) and writes
what they hold (`:1857-1889`); the Enter help is the only lookup, so an account code typed past it with Tab is stored as
typed (B137). The web does the same and no longer refuses an account that is not in the master. The one refusal it keeps
is a storage boundary and not a desktop rule: an account over 10 characters, the width of `SALE_AC` and `PURC_AC` in the
web table, is refused with "sales account must be at most 10 characters" (or "purchase account ...") instead of reaching
the database as an unexplained server error. The desktop's source gives `MaxLength` to the code box alone (`:1729`) and its
own database stops an over-long value with an overflow error (the real database's columns hold 8 characters). Awaiting the
owner's approval; remove the guard if the owner prefers the web table to take what the desktop attempts.

The Tax and Employee masters follow the same rule (WP-FX10): they store the account as typed (`MS_TAX.cs:1877`, `:1893`;
`MS_EMP.cs:1502`) and refuse only one that is over 10 characters (a Tax row: 8, as before).

## Party master: search, copy, main group (WP-FX10)

- **Copy under a new code (MPA-015).** Ctrl+E on an opened party, another code and Save writes a second party with the
  boxes of the first, which stays (`MS_ACCT.cs:6745-6751`, `:7760-7857`), as in the Item master (U134). One difference: when
  another party already has the typed code, the desktop deletes that party's row and writes the copy in its place; the web
  refuses with the text of a taken code.
- **Main group (MPA-021).** When the group code is changed without Enter the desktop keeps the old main group beside the
  new group (`:7770-7771`). The web takes the main group from the group master, so Trial, Balance Sheet and Profit and
  Loss put the party in the right part.
- **Old Year Ac Import, Ctrl+Y (MPA-059).** It copies the parties of another year's database (`:8979-9022`). One web
  database holds every year, so there is nothing to copy.

## Party Opening list (WP-M1G)

The opening list is the desktop's grid (`MSG_AC`, `TR_AC_OPBL.cs:2327-2339`): Sr., AcGr, Account Name, Dr Balance and
Cr Balance, with the account code as a hidden column (a click on a row still loads the party, `MSG_AC_DoubleClick`,
`:3250-3256`). After the parties come a blank row, `Total :` and `Differenc :` (`:2392-2417`), the difference under the
smaller side. An empty list shows the desktop's unbound row `{ 1, "", 0, 0 }` (`:2340`): numbered 1 with a "0" in
Account Name, the two zero balances blank as in every other row (`MSG_AC_CellFormatting`, `:2422-2445`). The balances
show exactly two decimals (amount) or three (fine), rounded on the exact decimal, and the difference is the exact decimal
difference of the two totals.

## Address master: action bar

The desktop keeps Save, Cancel, Delete, Exit and Print in `PnlBotam`, the panel along the bottom of the form
(`MS_ADD_MAST.cs:2960-3018`), whatever the length of the fields above it. The web form is taller than a 1366x768
window, so the buttons sat below the fold in the page's own scroll area (U111). They are now the shared shell's action bar
(`VoucherChrome` styling, fixed to the bottom of the work area, Print Save Cancel Delete Exit from the left, Alt+P, Alt+S,
Alt+C, Alt+D and Alt+X). A double click on the panel shows the desktop's `&Exel Import` button (`btnAcImport`,
`:4663-4666`); see the next section.

The combos (State, District, City, Area, Country, Group) complete a typed value from their list as the desktop's do
(`AutoCompleteMode`, `MS_ADD_MAST.cs:2688-2759`, `MS_ACCT.cs:4703-5082`): a typed GUJARAT is saved as the list's Gujarat, on
Address and Party alike (U387, `web/apps/web/lib/comboText.ts`). The web does it when the box is left.

## Exel Import of the Address, Party and Item masters

The hidden buttons are there: a double click on the bottom panel of the Address master (`MS_ADD_MAST.cs:4663-4666`,
MAD-028), Ctrl+O on the Party master (`MS_ACCT.cs:6752-6755`, MPA-058) and on the Item master (`MS_ITEM.cs:3151-3155`,
MIT-038). They ask the desktop's question, read the first sheet of an `.xls` or `.xlsx` file and say "Data is Import
Ok....". What differs:

- **Reading the file.** The desktop reads it through Excel's own database driver on the PC. The server reads both kinds itself,
  up to 8 MB and 20,000 rows. A file it cannot read is refused with the reason and nothing is written.
- **One transaction.** The desktop writes row by row and leaves a half list when it stops. The web writes all or nothing.
- **Codes.** The desktop counts the next code by hand and makes the second one a digit too long (`MS_ACCT.cs:8628-8976`,
  `MS_ADD_MAST.cs:4628-4660`). The web gives every row the code the form itself would give.
- **The first address.** The Address import's loop starts at 1 although the driver has already taken the header row away
  (`MS_ADD_MAST.cs:4647`), so the desktop loses the first address of every sheet without a word. The web imports it. A line
  with neither a name nor a mobile is passed over.
- **Product numbers.** A number that a product has already is passed over; the desktop stops there with a key error
  (`MS_ITEM.cs:3862-3909`).
- **The end.** The desktop closes the program (`Application.Exit`); the web signs out, as after Data Import.

## Cash/Bank grid edit, cheques and print copies (WP-V1)

- **Grid edit.** TR_CASH opens a saved voucher into its grid and Save in edit mode rewrites the whole grid
  (`TR_CASH.cs:2742-2834`, `:2995-3069`). The web does the same through `PUT /receipts|payments/multi/:vchNo`: the
  request is the grid, a cell it omits is empty, and the voucher keeps its number, hidden number, user and time.
- **Cheque print.** `btnChqPrint` (`TR_CASH.cs:3641-3697`) is visible on BANK PAY only and prints
  `ChqPrint<book>.RPT`, one cheque per CASH_DATA row (payee CHQ_PRINT_NAME, REC_AMT, upper-case words, VCH_DATE).
  The web shows **Print Cheques** on any payment in the bank layout and prints a web cheque slip (D8). A row with a zero
  amount prints no cheque, a row saved without a Chq Ac Name prints the account name, and the slip says "A/c Payee Only".
- **Copy labels.** The Print button opens the Print Menu and prints one copy per ticked box, ORIGINAL FOR RECIPIENT,
  DUPLICATE FOR SUPPLIER and TRIPLICATE FOR TRANSPORTER (`TR_CASH.cs:3330-3348`), the path a Lite shop runs, as
  `CO_SET.CRYSTAL_RPT` is empty there. The other path's CUSTOMER COPY and ACCOUNT COPY (`:3283-3300`) have no button; the
  print route still accepts them.
- **Clearing Dt** empty saves the voucher date as the desktop does.
- **Bank books (B106).** A web-provisioned company now gets the desktop's BANK REC and BANK PAY books (BKR, BKP; slot 1
  BANK, slot 2 KASAR, slot 3 BANKCHRG since B117; BOOK_TBL_NAME CASH_DATA, MS_UPDATE.cs:7821), and the Bank Received /
  Bank Payment menus pick them. A desktop CASH or BANK book always settles to its slot 1, as Cash_Ledr / Bank_Ledr do (Ac_Ledr.cs:565-610); the
  screen hides the bank picker for them. Only the web's generic RECEIPT / PAYMENT books (D17 card/UPI) still ask for
  the bank account and keep it in REC_AC_CODE.
- **F1 list (B107, U380)** is the shared help dialog with one line per CASH_DATA row (TR_CASH.cs:3406-3434), the newest
  line current.
- **Print after save (G101, U350).** TR_CASH clears the form and runs BtnPrint_Click after every save (TR_CASH.cs:3098-3104);
  the web does the same: the Print Menu opens for the saved voucher, the cursor in it, and Print opens the document in a
  new window. The MS_PRINT print/preview choice and printer settings are a local-printer mechanic (plan §1).

## Cash/Bank rules of the function ledger (WP-FX7)

- **Refused where the desktop stores.** A Kasar or Charges whose account is missing or is the settlement account itself
  (`Ac_Ledr.cs:571-574` posts one leg, or both to one account). It would leave an unbalanced ledger, so the web says why and
  writes nothing. A negative Amount, Kasar or Charges (`TR_CASH.cs:3014`, `:3041-3043`) and an employee code that is not in
  the master (`:3050`) are stored as typed, as on the desktop.
- **Nothing to save.** A new voucher whose Amount and Kasar totals add up to 0 is not written by the desktop, which says nothing
  (`TR_CASH.cs:2990`). The web does not write it either, and says so.
- **An opened voucher saved with nothing in it (CRC-070, CPY-067, BRC-075, BPY-077).** Both remove it: the desktop deletes the
  voucher's rows (`:2988-2989`) before it looks at the totals (`:2990`). The web writes `DELETE_DATA` as its Delete does, where the
  desktop's save logs nothing, and says that the voucher is deleted. It needs the edit right only, as on the desktop, and keeps
  the guards of the save and of Delete (employee, year, lock date of both dates). A row with a figure and no account is not
  empty: the desktop drops it, and the voucher with it; the web names the row and saves nothing.
- **Voucher number.** Enter on an unused number starts a new entry (`TR_CASH.cs:2838-2843`), but the server gives the number
  at the save, so a typed number is not kept. When the voucher got another number than the one shown, the saved line says
  "Current Voucher No has been changd New Voucher No is ..." (`:2962-2973`).
- **Kasar-only voucher.** The grid saves a voucher with Kasar and no Amount (`:3014`); it posts the kasar pair alone. The
  web's card and UPI receipts still need an Amount.
- **Blank cash limit.** `CO_SET.CASH_LIMIT` empty is 0, and 0 is no limit (`Ac_Image.cs:7715`, `:7719`; `TR_CASH.cs:2913`),
  on every form that reads it. The web used 200,000 for an empty setting before.
- **One right for the cash and the bank menu.** The web form catalogue has one entry for each direction; the desktop
  has four. This is not settled: rows CRC-119, CPY-116, BRC-129 and BPY-132 stay open.

## Cash/Bank follow-up: bank charges slot, one party in the bank layout, after a save, Delete (WP-V1F)

- **Bank charges account (B117).** The installer ships `00048 BANK CHARGES A/C` as slot 3 of every BANK REC and BANK PAY
  book (BOOK_IDTL SR_NO 3) and Bank_Ledr / Bank_Rojmel post the Charges counter leg to it (`Ac_Ledr.cs:597`, `:609`;
  `Ac_Rojmel.cs:205`, `:217`). The web chart names system accounts by role, so the account is `BANKCHRG` ("BANK CHARGES
  A/C", group 45 like the installer's) and BKR / BKP carry it in slot 3. A company provisioned before gets the account
  and the slot from the forward migration `20261202090000_bank_charges_slot` when the release is deployed, wherever the
  web-seeded BKR (BANK REC) or BKP (BANK PAY) book has no slot 3; the slots a company has, a slot 3 it set itself, a book
  of another family that reuses the code and a book the operator made are left as they are. Provisioning a company again
  (Admin → Provision Company, or boot for the demo company) does the same for a company restored from an older backup.
  Without slot 3 the desktop joins nothing and writes only the bank leg of the charges, an unbalanced voucher; the web
  refuses a voucher with Charges ("bank-charges account is not configured") and writes nothing. Lite import keeps the
  account with the other web system accounts (`SYSTEM_ACCOUNT_CODES`, which `dataImport.db.test.ts` requires of every
  seeded account).
- **The grid is the entry (U117).** The desktop has one grid (`TR_CASH.cs:1730-1828`), and a BANK REC / BANK PAY book always
  lays out Chq No, Clearing Dt and Charges (`:1754-1772`); the web form is that grid. An empty Clearing Date saves the voucher
  date (`:3022-3029`). The Mode box, which the desktop does not have, shows only where Card or UPI is switched on (D17): these
  two keep boxes for one party. There is no CHEQUE mode: a cheque is a BANK voucher with its Chq No, and an older voucher of
  the generic RECEIPT / PAYMENT books with a cheque number opens as BANK.
- **Payee (B118).** Picking the account of the last row of a BANK PAY voucher sets Chq Ac Name to the account name every
  time (`TR_CASH.cs:2297-2300`); BANK REC and the cash books leave the box alone. The one row of a voucher is that last row
  also when the voucher was read back (`DISPLAY_DATA` ends with `Rows -= 1`, `:2782-2826`), so a change of party on a saved
  cheque names its new payee. The pick on another row leaves that row's payee alone, as the desktop does.
- **After every save (B118, U116).** `CLEAR_DATA` runs after every successful save, a new voucher or an edit (`TR_CASH.cs:
3092-3103`): every box blank (`:2609-2619`), the voucher date back to the system date (`:2623`), Employee blank or, with
  Employee as User = Y, the user's own (`:2669-2673`), no voucher open, and the next number in Voucher No with the cursor in
  it (`:2674-2683`, `:2738`). The web does the same after Save, an edit, New and Delete. Voucher No is read-only until a
  double click and again once a voucher is shown (`:2837`, `:3428-3430`); Enter on the number moves to the date
  (`DISPLAY_DATA` finds no voucher, `:2840-2844`). The Mode and Book boxes, which the desktop does not have, stay as they
  were. The saved confirmation and the in-page print stay up.
- **Delete (U122).** The desktop checks the Lock Date, then the delete right (the voucher's own `USER_DELETE` = Y, or the
  form's `FRM_DELETE`), then asks "Are You Sure To Delete This Voucher now?" (`TR_CASH.cs:3207-3215`; `UsDelete` is read
  with the voucher, `:2765`, and `UserDelete` from `USER_SET`, `:2384`). The voucher read carries the company Lock Date
  (also for a payment saved in the legacy PAY_DATA) and whether every row of the voucher has `USER_DELETE` = Y, and the
  session carries the form's delete right, so the screen says "You Cant Save and Delete This Voucher Becouse Lock Date is
  = dd/MM/yyyy ...." or "You Have No Rights....." before it asks anything. The Recent vouchers' Delete, which the desktop
  does not have, reads the voucher first and runs the same checks (`VoucherList` takes an optional `confirmDelete`). The
  route decides again on the request: a lock or a missing right found there shows the same desktop text, never the error
  class name. The override is read from CASH_DATA, as the route reads it, so a legacy PAY_DATA voucher never has it.

## Purchase and Purchase Rtn (WP-T1)

- **Narration F1 list (U14).** TR_PURC lists the distinct VCH_DESC of its own table for every company
  (TR_PURC.cs:14859); TR_KR_ISU lists KR_DATA's even in PURC RETURN mode, where the voucher is saved into PR_DATA
  (TR_KR_ISU.cs:6043). The web lists PR_DATA of the session company for both screens, with the same length limit
  (CO_SET_NEW.VCH_DESC_HELP_LENT, 25 when 0). A company's help should not show another company's narrations, and the
  return's own narrations are the ones the operator typed before.
- **User request on F1 (U14).** F1 on the date of an opened voucher opens UT_USER_REQUEST (TR_PURC.cs:14448-14455,
  TR_KR_ISU.cs:5750-5757). The web shows a small dialog in the page that saves through the User Request utility
  (POST /utilities/user-requests), with book, voucher and party filled in. The desktop opens the form in every edition,
  but only Enterprise reads and grants the requests (the "UReq" label and RP_REMINDER show only when MsSoftType = 'E',
  MDI_FORM.cs:11249-11254, :15969, :16019-16043), and User Request is an Enterprise form. So the web offers the F1 only
  when the running edition includes Utilities/User Request (lib/userRequestGate.ts); in Lite the F1 does nothing,
  instead of saving a request nobody in that edition can see (D33).
- **Entry helps in one read.** The proposed employee (MsEmpAsUser), the tax help and the narration list come from one
  `GET /purchases/entry-helps` (or `/purchase-returns/entry-helps`) instead of three desktop queries.
- **Tax row (B113).** The desktop's tax row is a grid cell with an F1 help over TAX_MAST parent rows
  (TR_PURC.cs:15211, TR_KR_ISU.cs:6396). Purchase shows a Tax select over the same rows beside the editable Tax %; the
  picked code is sent, so two masters at one rate are told apart. Purchase Return takes the typed tax name and opens the
  help with name and % when it is not found, as the desktop does (`TR_KR_ISU.cs:6319-6376`, PRT-110).
- **BAR_DATA.RE_TRFR (B06).** TR_PURC writes RE_TRFR on the tags' BAR_DATA header (TR_PURC.cs:13317-13324); the web
  table has no such column, so the flag is not stored. DATA_TRFR 'N' is.
- **Tags of a purchase (B39, PUR-082).** Tags are given in the tag grid only, as on the desktop (TR_PURC.cs:8895-8898,
  NewTagNo :9302); its TagNo is filled by the program and cannot be typed, and no list of existing tags opens. A bill the web saved earlier with a tag on its
  item line keeps that tag and shows it, read-only, beside the item's name.
- **OLD ITEM SALES with no value (G03).** TR_PURC asks "You Want Save Whout Party fine Value or item Amount Value"
  (TR_PURC.cs:12891); the API refuses with that text unless the request carries `confirmNoPartyFine`, which a screen
  sets after the operator answers Yes (KarigarForm asks the question and resends). TR_PURC_HM refuses outright (TR_PURC_HM.cs:7769-7771).

### Purchase follow-up (WP-T1F)

- **Item row and L Type (U220, B205).** The row follows TR_PURC's mSG_PR in its Enter order (`TR_PURC.cs:6540-6970`):
  Item, Tag, Pcs, Gross, Oth Wt, Net Wt, Touch%, West %, Rate, L Type, L Rate, L Amt, Oth Amt; Fine and Amount are
  computed and are not stops. Typing Gross, Oth Wt, Bag Wt or Loss Wt sets Net Wt = Gross - (Oth + Bag + Loss)
  (`:7245-7303`). The stones of a line reach its Oth Wt and Oth Amt (`:5942-5960`). A new row's L Type is CO_SET.LBR_TYPE, blank -> G (`:6506`; `MS_OPNCOMP.cs:733-735`), and L Amt
  is Math.Round(basis x L Rate, 0) on G gross, N net + ghat, K (net + ghat) / 1000, P pieces (`:7449-7463`). The
  Hallmark Purchase, Purchase Quotation and Consignment Purchase screens still send the web's per-gram mode (N).
- **Totals (U220).** The desktop's totals panel sits beside the grid; the web shows the same rows (Net Amt, Disc Amt, the
  tax row with its rate, Tax Amt, Tcs Amt, Rof Amt, Total Amt) as one band under the item grid, so they stay on screen at
  1366x768 while the row is typed. Inter-state and URD moved to "More header fields": Inter-state follows the supplier's
  GST type (Ac_Tax derives it from the party).
- **Supplier Enter (U219).** Enter on the supplier goes to the first ItCode (`TR_PURC.cs:14790-14798`), or to the name for
  the cash purchase party 00050. The second Bill No box is gone: Ref No in the voucher header is the bill number
  (`tBillNo`, `:15664`).
- **After the save (B122).** `TR_PURC.cs:13777-13778` and `TR_KR_ISU.cs:5308-5309` clear the form and run BtnPrint_Click.
  The web clears the form and opens the Print Menu for the saved bill, as Sales does (U350); the MS_PRINT preview and
  printer choice are a local-printer mechanic.
- **Bill discount ledger (B207).** Purc_Ledr credits the party TOT_AMT + DISC_AMT (key 01), debits the purchase accounts
  with NET_AMT and posts the discount as party Dr 27 / slot 5 Cr 28 (`Ac_Ledr.cs:377`, `:410-421`, `:462-464`). The web
  numbers those two legs 27/28 as the source does; its other purchase keys follow the 2024-25 build (open question D10).
  A discount on a book with no slot-5 account is refused ("discount account is required (purchase book slot 5)"):
  the desktop's insert filters on `B.SR_NO = 5` and silently posts no pair, which leaves the voucher unbalanced.
- **Default L Type in the writer (B205).** An API line with a labour rate and no L Type takes CO_SET.LBR_TYPE (blank G),
  and every line stores that LBR_TYPE (the desktop row always carries MsLbrType, TR_PURC.cs:6506), also on a line with
  no labour. Before, such a line had labour 0 and LBR_TYPE NULL. No screen sends that shape: Purchase sends its L Type,
  Hallmark Purchase, Purchase Quotation and Consignment send per-gram (N). An unknown company code is read as G and
  stored upper case; the desktop keeps the raw MsLbrType and charges it on gross. Labour is Math.Round of the double
  product, as the desktop (1.1 x 195 = 215).
- **Tax Amt held after a discount (B217).** As TR_PURC BILL_TOTAL (`:15477-15490`), the screen computes Tax Amt again
  only when the net amount changes, or when a tax row is picked (`:15226-15299`); typing only the discount keeps the
  tax, and a reopened voucher keeps its stored tax (`:12151`). The screen sends that Tax Amt and the writer saves it
  (core `billTotals` takes it as `taxAmount`; Sales never sends one). No difference.
- **Tagged Purchase Rtn (B218).** The tag help lists tags in stock (`TR_KR_ISU.cs:3318-3330`); Purc Bill is optional,
  and a tag returned without it is taken from stock. The pick fills the row from the tag's karigar columns, as the PURC
  RETURN branch does (`:3398-3431`): Oth Wt, Net, Touch, West %, Fine, Oth Amt from KR_*, L Type from LBR_TYPE, L Rate
  and L Amt from KR_LBR_RATE / KR_LBR_AMT, and the counter (`:3408`); ItAmt is KR_COST or ITM_MRP when the tag has an
  MRP, else ITM_AMT (`:3433-3446`), and the rate is left to the operator. The stock-out row copies the counter, stock
  date, labour rate, wastage, design, size and ghat % of the line (Purc_Rtn_Stk, `Ac_Stock.cs:331`).
- **Purchase Rtn card account (B42).** The totals panel has the card's own account, as row 6 of the totals grid
  (`TR_KR_ISU.cs:5023`, `:6289-6305`), stored in `PR_DATA.CARD_AC`, which Purc_Rtn_Ledr legs 18/19 and Purc_Rtn_Rojmel
  row 07 read. A card amount without that account is refused, on the screen and in the API; the desktop saves it with a
  blank `CARD_AC` and posts the leg to no account (PRT-146).

### Purchase Rtn screen (PRT rows of `docs/parity/functions/purchase-return.md`)

- **Row figures.** Each cell is worked out as it is typed by core `purchaseReturnRowTotal` (CommPassTotal,
  `TR_KR_ISU.cs:3850-4075`), and the save stores the cells as they stand. The desktop also works a typed ItAmt or NetAmt
  back when the cursor only walks through the cell; the web does it when the cell is typed, so walking a row never moves
  a rounded rate.
- **Import of several lines (PRT-104).** The desktop calculates only the current grid row for each line it copies
  (`TR_KR_ISU.cs:6900`, `:3850-3913`), so every line after the first saves NET_AMT 0 and the voucher total is too low
  (measured, WIN2 D4). Not copied: every imported line has its NetAmt and counts in the total.
- **Rate type of a tag.** A purchased tag carries its item's rate type G, 1, K or P (`TR_PURC_HM.cs:5282`, `:8264`;
  `TR_PURC.cs:10208`, `:13010`) and the return prices by it (`TR_KR_ISU.cs:3462`). The web wrote the marker P or A
  until 22 Dec 2026. Migration `20261222140000_purchase_tag_rate_type` corrects a tag where the marker is certain (A, or P
  on a tag whose own purchase line says G, 1 or K); for a tag it leaves, the return takes the item's rate type when the
  tag says P or A. Vouchers that copied the marker from a tag are not rewritten.
- **Refusals the desktop does not have (safer).** A return with no line is refused (PRT-141: the desktop saves nothing,
  or empties a reopened voucher). A cheque or card amount without its account is refused (PRT-146: the desktop posts a
  leg with a blank account). An item group without a purchase account is refused on every book (PRT-147: the desktop
  drops the purchase leg on an A book). An edit is refused when the stored date is locked, not only the date on the
  screen (PRT-212).
- **Voucher number.** The server gives the number at the save; the double click that lets the desktop operator type an
  own number for a new voucher (PRT-225, `:5629-5631`) is not offered, because two operators could take the same one.
  When the number shown was taken meanwhile the screen says so with the desktop's text.
- **Per-voucher edit right (PRT-235).** `USER_UPDATE` 'Y' on one voucher (`:4926`) is set only by an Enterprise screen;
  the Lite web does not read it on a return.
- **New account (PRT-009).** The desktop opens Account Master from the party help (`:5832-5850`); F1 in
  the web's help opens a small New Account window over the bill, which is kept, and saves through Account Master's rules.
- **Web extras.** Inter-state shows what the supplier's GST type gives and cannot be typed, and a row
  that is not saved (no item, or no weight and no amount, `:5090`) is named after the save, where the desktop leaves it
  out without a word.

### Purchase entry figures (per-function ledger, Purchase)

- **Figures while typing.** TR_PURC works a row out when a cell is left (LeaveCell, `TR_PURC.cs:7045-7400`). The web
  runs the same calculation on every key, from the row as it stood when the cell was entered, so the end result is the
  desktop's and the totals are live. The day's fine rates and the item's defaults come over the network; a first item
  that answers after a rate was typed prices that rate again.
- **A sold tag on an edited purchase.** TR_PURC does not look at the sale when it saves an edit (`:12390-13380`). The web
  now saves the edit too, but the sold tag must keep its number, item, pieces and weights: the sale took exactly those
  out of stock. Otherwise it is refused, naming the tag.
- **Row without an item.** The desktop saves a row whose net weight plus net amount is not zero (`:12683`). The web asks
  for the item of such a row instead of saving a line without one.
- **TDS code without an account.** Purc_Ledr joins TAX_MAST for leg 15 (`Ac_Ledr.cs:436-438`) and posts nothing when the
  code has no TAX_AC, which leaves the voucher unbalanced. The web refuses the save and names the code, as it does for TCS.
- **Tax picked after the lines.** The desktop's help and a code typed blank set `OldNetAmt = 0` and work the tax out
  (`TR_PURC.cs:14809`, `:14818`). A tax whose name was typed whole does not (`:14828-14832`), and as the tax is worked out
  only when the net amount changes (`:15068-15073`) it stays 0.00 until the operator types it (seen on the desktop,
  27 Dec 2026). The web works it out each time a tax is picked.
- **Column Setup.** Hidden and renamed columns of COL_MAST `PURC_AC` (`:6266-6290`) apply to the main view. WthStk always
  shows, because its default N keeps a line out of stock (B260). A hidden column's stored value is kept on an edit (C10).
- **Narration in REMARK_DATA.** `Ac_Tax.Vch_Remark` runs after the commit (`:13280`); the web writes the row in the same
  transaction as the voucher.

### Purchase tag grid (WP-T1G, G200)

- **Tags carried under an item line.** TR_PURC's tag grid (`MSG`) is one list per voucher with no link to an item
  row (TR_PURC.cs:13297-13401). The web request carries each tag row under the item line it was typed after
  (`lines[i].tags`); the screen shows one tag grid in the desktop's cell order and files a new row under the item row
  the cursor came from. The rows written are the desktop's: one PR_DETL row per line (TAG_NO '', WITH_STOCK the typed
  cell, else N), BAR_DETL SR_NO = the tag's place in the grid, MAIN_STOCK SR_NO 2 / ISR_NO = BAR_DETL.SR_NO
  (Ac_Stock.cs:142). A reopened voucher hands each stored tag back to a line: the current line when the item matches,
  else the next line of that item, else the current line, so a voucher saved by the web reopens unchanged.
- **Lite cells only.** The grid shows the COL_MAST TAG_DETL columns of the Lite template plus LCode (seen on the Lite
  desktop): ItCode, TagNo, Counter, Design, Size, HuId, Pcs, GrWt, LsWt, NetWt, LCode, LType, LbrRate, LbrAmt, OthAmt,
  PrCost, Mrp, Image, KrCod. The hidden ones are saved 0, as their blank cells are, so fine = net weight and KR_FINE =
  the row's Fine (the Lite desktop saved KR_FINE 10 / 5.5, C2 spec). Image is not saved (no BAR_DETL column; the
  desktop opens the image capture). EMP_CODE is kept (migration 20261226130030), its hidden cell is not drawn.
- **Order-linked tags and HuId weights (PUR-098, 111, 144, 207, 213, 214).** OrdNo with its F1 help shows where the company
  switched the column on; the seven HuId boxes stand under the grid, as on the desktop.
- **Not built.** The per-row Ctrl+D delete of a stored tag before saving (TR_PURC.cs:10160-10210: the web deletes the row from the
  grid and the save rewrites the voucher).
  VCH_SRNO follows the web's one counter per location, as for Tag Opening.
- **Photograph of a tag (G212).** The panel follows the tag row the cursor was last on, keyed by TagNo and VCH_SRNO
  (`TR_PURC.cs:13951`). The desktop gives a new row its VCH_SRNO while it is typed (`:8772`); the web gives it at the save, so
  the photograph of a new tag is taken after the save, on the reopened bill.
- **SRNO_MAST per tag (B235).** Each saved grid tag gets the desktop's SRNO_MAST row (CO_CODE, LC_CODE, TAG_SRNO, VCH_SRNO,
  TAG_NO, IT_CODE), the row of the same TAG_SRNO + TAG_NO deleted first (NextDm `TR_PURC.cs:13052-13055`), and a voucher
  delete removes each tag's row by VCH_SRNO + TAG_NO (`:13462`); an edit rewrites them the same way, and a tag removed
  from the grid keeps its row, as on the desktop. Two differences, both architectural: the web's tag-serial counter
  stays in the same table as the row with a blank TAG_NO (one per company and location, partial unique index
  `uq_srno_mast_counter`), where the desktop takes MAX(TAG_SRNO) over the tag rows (`:8757`); and TAG_SRNO, which the
  desktop cuts as Mid(VCH_SRNO, 7, 6) from its twelve-digit id (`:8772`), is the web id (the bare serial) padded to six
  digits, while a desktop-shaped id from an import is still cut as Mid does (`srnoMastTags.ts`).
- **SRNO_MAST on the other screens (B145, B235 follow-up).** A TAG PURCHASE line (TR_PURC_HM, Tag Wise Purc) writes
  its tag's row only when the save rewrites the line (NextDm `TR_PURC_HM.cs:8195-8197`, `:8324-8327`), and its delete
  leaves the rows, as TR_PURC_HM has no delete statement for them. The Sales Return delete removes the row of each
  issued (SL_DETL) tag by VCH_SRNO + TAG_NO (`TR_SALE_RTN.cs:14959`), and the Tag Split delete that of each parent
  (LBR_ISU_DETL) tag (`TR_TAG_SPLIT.cs:10874`); neither save touches SRNO_MAST. Not ported: the Tag Wt Change delete
  (`TR_TAG_WT_DIFF.cs:8492`) keys on LBR_ISU_DETL.NEW_VCH_SRNO, and the web's Tag Weight Diff (Basic edition, not
  Lite) writes no LBR_ISU_DETL rows, so there is nothing to key it by. Data Refresh's hidden "SrNo Mast Update"
  (BtnCounter, `MS_UPDATE.cs:32465-32495`) is the `serial-master` data repair: it skips a blank TAG_NO (the counter's
  shape) and, as the web keeps every year in one database, reads the open year's BAR_DETL where the desktop reads its
  year database's.
- **TagNo on Enter.** `GET /purchases/next-tag-no` gives the number NewTagNo fills when the cursor leaves ItCode
  (TR_PURC.cs:9302, :11177-11302), past the serials of the other grid rows; the number is not reserved, as the desktop's
  is not. A blank TagNo is numbered at save with the same rule. A TAG PURCHASE book (TR_PURC_HM) has no tag grid and
  refuses one.
- **Esc on the Purchase form (PUR-272)** closes it only while the item lines, the tags and the money paid are as they were.
  The desktop compares the tag totals only (`TR_PURC.cs:13533-13535`), so there Esc drops a typed item row without a word;
  the web keeps the form open instead, as on Sales (SAL-658) and Sales Return (SRT-075). No figure depends on it.
- **Esc on the Sales Order (SOR-161)** closes it only while the item lines and the money are as they were. The desktop compares
  the totals of the item grid only (`OldValTot`, `NewValTot`, `TR_SALE_ORD.cs:9742-9768`), so there Esc drops a typed advance,
  cheque, card, UPI row, old metal row or an item code without weights, without a word; the web keeps the form open instead
  (`salesOrderEscape.ts`). No figure depends on it.

## Cash/Bank follow-up from the Win(2) desktop comparison: typed text, book balance, Time and Day, keys (WP-V1F round 2)

- **Typed text (U211, B204).** `TR_CASH_KeyPress` (`TR_CASH.cs:2862-2875`, the form's `KeyPreview`, `:1719`) replaces every key
  typed on the form with its upper-case and swallows key 39, the apostrophe, so a remark, a payee and a bank name are held in
  capitals without apostrophes. It is the rule of Contra and Fine Jv (`TR_CONTRA_KeyPress`; one function, `contraTyped` in
  `@datacare/core`). The screen applies it as the operator types in Narration, the grid Remark, Chq Ac Name and Bank Name (the
  card and UPI boxes share the bank-name state, so they hold capitals too), and the writer applies it to what it is sent:
  CASH_DATA.IT_DESC, CHQ_PRINT_NAME and BANK_NAME, and with the Remark the legs, the day book and REMARK_DATA that copy it
  (`Ac_Ledr.cs:565-610`, `Ac_Rojmel.cs:179-219`, `Ac_Tax.cs:684-686`; the kasar legs carry none). A voucher posted by another
  client therefore holds what the form would hold. Not typed text, so not changed: the account name (AC_NAME, picked from the
  master), the cheque number, PAN and the UPI id. One difference to know: the desktop fills the payee of a BANK PAY pick from
  the grid cell, which no key typed, so a picked name keeps its case there; the web's writer holds it in capitals as well. The
  desktop's account names are keyed through the same KeyPress (the masters have it too), so they are capitals already and the
  saved payee is the same. The Bank Name and Chq Ac Name boxes of BANK mode are saved since WP-V1F (U117; B204 is that fix and
  its casing).
- **Book balance (U202).** `CLEAR_DATA` (`TR_CASH.cs:2605-2738`) sums `CR_AMT - DR_AMT` of the AC_DATA rows of the book's
  `BOOK_DETL` slot 1 account, of this company and year, whose `ENTRY_TIME` is before now, of this location unless
  `MsAllBranchAcShow` is Y, of the session's data type (`:2694-2708`), and writes `Format(x, "0.00") + " : Cr Balance"` in
  red, `" : Dr Balance"` in blue, or `": Balance"` (`:2715-2727`); a book with no slot 1 keeps the starting `": Amt"` (`:2666`).
  The web asks `GET /receipts|payments/entry-state?coBook=` (one route per menu family, so the form's right decides; the same
  answer for both) and draws the label top right, on open, on a book change and after every save, update and delete (the
  desktop's CLEAR_DATA runs then). The figure is the desktop's `0.00` text, with no thousands separator: `1000.00 : Dr
Balance`, as the lab saw it. `MsAllBranchAcShow` is `CO_SET_NEW.BRANCH_ALL_AC_SHOW`.
- **Time and Day (U204).** `mTime` and `mDay` sit beside Vch Date (`TR_CASH.cs:1282-1283`, `:1364-1381`), read-only, last in
  the tab order, outside every Enter walk; the web draws them as read-only boxes with no cursor stop (WP-V2G's
  `ContraClockBoxes`, the pair Contra and Fine Jv draw). `mTime` is `Now` as "HH:mm:ss" when the form clears (`:2624`), and
  Save writes `VCH_TIME = mVchDate + " " + mTime` (`:3048`), so the voucher holds the clock the header showed. The web
  server is the one clock (Business clock, above): the same `entry-state` answer carries the shop's clock, the form sends it
  back with a create as `vchTime` (`HH:mm:ss`, refused otherwise; a clock ahead of the shop's now on the shop's today is the
  shop's now), and the writer stores it with the voucher date, the ledger legs copying it as ENTRY_TIME. An edit keeps the
  saved clock, and a voucher read back is shown with it (`DISPLAY_DATA`, `:2762-2763`). `mDay` is `Format(date, "dddd")`,
  filled when the form clears or a voucher is shown (`:2625`, `:2762`); a date typed after that leaves it, on the four
  Cash/Bank menus as on the desktop.
- **Enter walk (U203).** The desktop's walk is AcCode, It Desc (the Remark box under the grid), then in a BANK book Bank Name and
  Chq Ac Name (the boxes under the grid), Chq No, Clearing Dt, then Amount, Charges, Kasar and the next row's AcCode
  (`TEXT_ENTRY_KeyDown`, `TR_CASH.cs:2222-2326`; `tItDesc_KeyDown`, `tbankName_KeyDown`, `tChqPrintName_KeyDown`,
  `:3699-3797`); Ac Name is never a stop and Employee follows only Esc (`TR_CASH_KeyDown`, `:3229-3248`). The web follows it: the
  grid's columns are drawn in that order (Remark moves from the last column to the third), the grid hands the cursor to the Bank
  Name and Chq Ac Name boxes under it and back to the row's Chq No, and Employee sits under the entry, where the desktop has
  it. Ac Name takes another name of up to 50 letters by a click or an arrow key (`:1940-1943`, `:3040`). Two things the web does
  differently: a card or UPI receipt (D17) has one party and so no next row, and Enter on its Kasar goes to Save; and Esc closes
  a screen with nothing entered but, with something entered or a voucher open, goes to Employee (the desktop closes whenever
  the totals are unchanged, which would drop a typed remark). Time and Day, which the desktop's tab order has last, take no
  cursor.
- **A zero Amount (U215).** `TEXT_ENTRY_KeyDown` column 5 keeps the cursor in an Amount cell whose `Val` is 0 (`TR_CASH.cs:2305-2310`).
  The web does the same in one party's Amount and in the grid's; a row with no Amount is not walked past, and Save leaves
  such a row out (`:3014`).
- **Delete (U213).** After the lock date, the right and the question (`TR_CASH.cs:3207-3215`, U122) a delete that went through shows
  "Delete Success." (`:3224`, a `MsgBox`; the web's `alert`, as Contra's) and clears the form. The Recent vouchers' Delete, which
  the desktop does not have, keeps its inline "Deleted #n".
- **`<` and `>` (U214).** `BtnFirst` and `BtnLast` (`TR_CASH.cs:1488-1506`, `:3516-3550`) call the same handlers as Down and Up in
  Voucher No (`:3447-3470`); the web's pair, at the left of the bottom bar, presses those keys in the box, so the walk, the
  "Last Record..." note and the refusal to start a second step while one loads are the keys'. The pair is the one Contra
  and Fine Jv draw (WP-V2G, `ContraStepButtons`, see "Voucher steps" below); the Cash and Bank screens take it as it is.
- **After an update (U218).** Done with U116 in WP-V1F: an update runs `CLEAR_DATA` as a new save does (`TR_CASH.cs:3092-3103`).

## Contra and Fine Jv: book direction, F1 help, keys and typed text

- **Ledger legs follow the book's direction.** `Contra_Ledr` inserts the AC_DATA legs of a Contra voucher only for a
  book that is `MAIN_BOOK` `CONTRA` with `BOOK_INOUT` `O` (`Ac_Ledr.cs:842`, `:844`), and the Fine Jv legs only for a
  `FINE JV` book with `I` (`:846`, `:848`); `Contra_Rojmel` (`Ac_Rojmel.cs:336-344`) and `Vch_Remark` have no such
  condition. The web does the same on every save, edit and Data Refresh check. The installer's Contra book in use is
  `017 Contra Entry`, `BOOK_INOUT` `O`, and the web's seeded `CON` is outward too, so a cash deposit into the bank moves
  both balances. The inward `214 Contra Entry 1` is created not in use (`CUR_USE` `N`, `MS_UPDATE.cs:19237`). `CON` was
  seeded inward until 22 Dec 2026: migration `20261222110000_contra_book_outward` turns that book outward and posts the
  legs its saved vouchers never got. A balance already carried to a later year does not contain them; run Balance
  Transfer again for such a year. An imported desktop book keeps its own direction.
- **Row 1 side changed after rows exist.** The desktop leaves the later rows as they are until the totals fail on Save
  (`TR_CONTRA.cs:1526-1545`); on Contra, as on Fine Jv, the web turns the later rows with it, so a balanced grid stays
  balanced (CON-023).
- **Unknown employee.** Any typed employee code is stored, as on the desktop (`TR_CONTRA.cs:2803`; CON-046, FJV-050).
- **Unused voucher number.** Enter on a number no voucher has goes on to the date as a new entry (`:2599-2602`). The server
  numbers the save, so when the number is not the one shown the screen says the desktop's "Current Voucher No has been
  changd New Voucher No is ..." (`:2713-2724`) with the saved line, not before it.
- **After-save print.** The Print Menu opens after a save and from Print (`:2902`, `:3005`, U350), with Original, Duplicate and
  Triplicate (`:3070-3088`), printed as one document.
- **F1 help.** The desktop's help window (`TR_CONTRA.cs:3135-3156`) is the shared help dialog
  (`web/apps/web/components/VoucherLinesHelp.tsx`): one line per voucher, account and description with the summed CrFine and
  DrFine (CrAmt and DrAmt on Contra), the newest voucher current; Enter opens it. Three differences, all deliberate:
  - The web returns the Fine Jv help a page of vouchers at a time (`GET /fine-jv/list`: `coBook` required, `limit` and
    `after` optional, nothing else accepted) with the full identity of every line, as the engineering standards require
    of a list; the screen reads the pages until there are no more, so the operator sees the whole book as in the
    desktop's window. The fines travel as exact decimal text (`CR_FINE` and `DR_FINE` are NUMERIC(14,3)), never a float.
  - The account name is looked up once per row, the voucher's location first. The desktop joins `AC_MAST` on company
    and code alone (`:3140`) and numbers account codes per location (`MS_ACCT.cs:6016-6026`, `:6247-6260`), so a code
    held at two locations is joined twice: its sums double when the two names agree, and the voucher's line appears once
    per name when they differ. The web keeps the business outcome, not the join (desktop handbook section 8).
  - The lines of one voucher are ordered by account name and description; the desktop orders by voucher number only
    and leaves the order within a voucher to the server.

  A FINE JV book of either direction is listed, reopened and printed: the desktop tests only `FormMainBook` (`:3135-3137`)
  and reads `CONTRA_DATA` with no condition on `BOOK_INOUT` (`:2467`). Only posting needs the inward book (`Ac_Ledr.cs:846`).
  The web's recent-voucher list, which the desktop does not have, shows the weight a Fine Jv moved as its Total
  (`web/apps/api/src/modules/vouchers/list.ts`, the Fine Jv branch the work package owns), as exact decimal text.

- **Fine Jv grid.** Changing row 1's side re-derives the later rows' sides; the desktop gives a row the opposite of
  row 1's side only at the moment it adds the row (`CommPassAdd`, `TR_CONTRA.cs:1526-1545`). A voucher that reopens with later rows on both
  sides of row 1 keeps the sides it was saved with. Row 1 of that voucher shows both sums (`:2467`, `:2500-2517`) in two
  read-only boxes, because they are derived from the other rows, and the cursor stops in them as in every row: Enter on
  Item Type enters row 1's Cr/Dr (`:3419-3429`), which stays editable (only rows below row 1 are read-only, `:1625-1631`),
  and Enter then walks Cr/Dr, AcCode, It Desc, CrFine, DrFine and on to row 2 (`:2032-2068`). Editing row 1's side in
  that voucher changes the cell only, as on the desktop, whose Save writes from grid row 2 and never from row 1 (`:2761`).
- **Typed text.** `TR_CONTRA_KeyPress` (`TR_CONTRA.cs:2621-2633`) upper-cases each key and swallows the apostrophe, so
  the form can hold no other description. The screen applies the rule as the operator types, and the Contra and Fine Jv
  writers apply it to every description they are sent (`contraTyped` in `@datacare/core`), so a voucher posted by another
  client holds the same text. Two limits: an account name is master data, copied as the master holds it, and is not
  passed through the rule; and text that is already saved is not rewritten by anything but a save of that voucher, which
  applies the rule to the text it sends (a voucher saved lower case by an earlier version becomes capitals the next
  time it is saved, as if it had been retyped on the desktop form).
- **Voucher steps (`<` and `>`).** The desktop draws `BtnFirst` and `BtnLast` at the left of the bottom bar
  (`TR_CONTRA.cs:1231-1254`), and the voucher number box calls the same two handlers for Down and Up
  (`tVchNo_KeyDown`, `:3227-3234`). Both screens draw the same two buttons in the same place
  (these two forms are not on the shared voucher shell, whose ◀ ▶ sit at the head of the header band, see
  [Transaction shell](#transaction-shell-wp-a2)). A button presses its key in the Vch No box
  (`web/apps/web/components/ContraStepButtons.tsx`), so it takes the keyboard's walk (`GET /vouchers/neighbour`, which
  copies `BtnFirst_Click` and `BtnLast_Click`, `:3283-3342`) and leaves the cursor in the box, as `tVchNo.Focus()` does.
  One difference, accepted: the desktop's "Last Record..." is a message box, the web's is the grey note beside the Vch No
  box that the keys already use (N172). The Cash and Bank forms draw the same pair on their own desktop forms (U214), and
  the Cash Received, Cash Payment, Bank Received and Bank Payment screens take this component (WP-V1F round 2).
- **Enter and the save chord (U212).** The keys of these two forms that move the cursor on Enter (the date, the Cr/Dr
  cell, the amount and fine cells, Item Type) act on a plain Enter only. Ctrl+Enter and Cmd+Enter stay the web's save
  chord from every control (`KeyboardNav`; the desktop has none), so a handler that moves the cursor must not swallow
  them (`plainEnter` in `web/apps/web/lib/contraKeys.ts`).
- **Day and Time boxes (U212, U216).** `mTime` and `mDay` are read-only boxes right of Vch Date, Time first
  (`TR_CONTRA.cs:1126-1143`). On the desktop they are the last two stops of the tab order (TabIndex 1132 and 1133) and
  no Enter chain visits them: Enter in the date goes to grid row 1 on Contra and to Item Type on Fine Jv (`:3247-3281`,
  `:3419-3429`). The web draws them on both screens (`web/apps/web/components/ContraClock.tsx`) with two differences,
  each asked for in the plan and accepted here:
  - _No cursor stop._ The boxes take `tabIndex` -1, so Tab passes over them as Enter does; the desktop's Tab would reach
    them last. The Win(2) comparison asks for exactly this (`orchestration/compare/findings/WIN2-BATCH-1-2.md`, C3-05
    "Needed" and C3-11 "Fix hint": Day/Time `tabIndex={-1}`).
  - _Time is the server's clock._ `mTime` is `Now` when the form is cleared (`:2367-2368`), and the save writes
    `VCH_TIME = mVchDate + " " + mTime` on every row (`:2800-2801`, `:2868-2869`), which the ledger legs copy as
    `ENTRY_TIME` (`Ac_Ledr.cs:64`). So the box shows the clock that is stored. The web server is the one clock
    ([Business clock](#business-clock)): a blank form asks it (`GET /contra/clock` and `GET /fine-jv/clock`, answered to
    a user who may view the screen), a create sends the answer back as `vchTime`, and the server stores the voucher date
    with that clock. The clock is asked again after a save, a Cancel or a delete (CLEAR_DATA), a reopened voucher shows
    the clock it was saved with (`:2447-2449`), and an edit keeps it: a PUT that names `vchTime` is refused. A request
    that carries no clock, from another client, is stamped with the shop's clock at the save, as before. A clock ahead of
    the shop's now on the shop's today (a form opened before midnight, its date then typed over to the new day, saved
    after midnight) is stored as the shop's now, because the desktop's clock is never ahead of its save. The browser's
    own clock is never read. The balance label of an unsaved voucher still sends its date alone and takes the shop's now
    (see [Account balance label](#account-balance-label-on-contra-fine-jv-and-order-cancel)), which is later than the
    form's clock by the time the operator has taken to enter the voucher.
- **Saved date behind the lock (FJV-071).** The desktop tests the new date only (`TR_CONTRA.cs:2686-2690`); the web also
  refuses when the saved date of the voucher is locked.

## Lookup and help (WP-X2, WP-X2F)

The desktop has one help, the modal dialog `MS_HELP`: a code box looks the typed code up on Enter and opens the dialog
only when the code is not found, blank included, then fills the box from the operator's pick
(`MS_ITEM.cs:3081-3110`, `TR_PURC.cs:14619-14657`). What the web keeps and what it adds:

- **Help dialog.** `web/apps/web/components/HelpDialog.tsx` is MS_HELP: a modal over the form; headers are the column aliases
  without their type letter and the widths the call's `ColWidth`, 0 hiding a column (`MS_HELP.cs:1262-1289`); the
  first row is current (`HelpSelect = 1`, `:1243-1258`) and shown in the selection colour; typing goes to the
  upper-cased search box under the grid (`:250`, `:2280-2360`); Left and Right change the search column and clear the
  text, and clearing a text shows every row again with the first current (`:2162-2180` with `tSearchText_TextChanged`,
  `:1354`, `:1844-1851`); Enter takes the current row, or closes as no pick when there is none (`:2196-2222`); Esc
  closes (`:2236`). No key typed in it reaches the screen behind it. The search follows the company's
  `CO_SET.HELP_SERCH` (blank = `S`, `MS_OPNCOMP.cs:787-790`) in `web/apps/web/lib/msHelp.ts`: `S` keeps the rows whose current
  L/M column starts with the text (`:1778`), `M` those containing it (`:1887`), W columns a weight range of +0.3, other
  columns `>= Val(text)`; `W` and `A` only move the current row. The `Like '%x%'` branch at `:1672-1720` runs only after
  F1 in one registration's sale screen (`F1Search`, `TR_SALE.cs:17353`, `XX000XXXX`), so it is not ported. A filter
  that matches nothing leaves the grid as it was (`Count <= 0`). The Party master's, the Address master's
  (`MS_ADD_MAST.cs:3748-3771`, `:4558-4580`) and Tag Print's helps (`UT_TAG_PRINT.cs:4132-4188`, `:5238-5269`,
  `:5439-5574`) use it with their calls' columns and widths. It is modal, as `ShowDialog` is (`TR_PURC.cs:14657`): no
  key reaches the form behind it, the shell's Alt+P/S/C/D/X included; Tab, a click beside it and a focus the page moves
  leave the cursor in its search box; only a pick or Esc closes it. A help of more than 300 rows draws only the rows in
  view; every row is in it and its search reads them all. A call with `HelpSelect = 0`
  (`MS_HELP.cs:1239-1254`) opens on the **last** row, so Enter takes the newest voucher (seen on the running desktop, 27
  Dec 2026, U380). The web does the same on every Lite list that is called so: the F1 voucher lists, the approval, quotation
  and bill lists of Sales, Sales Return, Purchase Rtn and Wh Sales, the bill's lines on Sales Return and the order lines of
  Tag Opening. Tag Print's pick runs CLEAR_DATA before it sets Vch No
  (`UT_TAG_PRINT.cs:5256-5263`, `:5014-5042`): the grid, Gr Code, Pr Code and the Hm Id Update tick empty. The web
  keeps the Book, which the desktop's CLEAR_DATA blanks with every text box, so the next Enter loads the picked voucher.
- **F1 in a code box (U125).** `web/apps/web/components/LookupPicker.tsx` opens the same dialog on F1, on a blank Enter in
  a box marked `required` and on Enter on a typed code that is not found, as every desktop code box opens MS_HELP for an
  unknown code (`TR_PURC.cs:14619-14657`, `MS_GROUP.cs:2195-2231`, `MS_STK_LIMIT.cs:1324-1347`). It asks the box's
  source for `help=Y`, and the source answers the whole desktop help query in its ORDER BY, with no row limit
  (`requestedRows` and `lookupRowLimit`, `web/apps/api/src/modules/masters/lookup.ts`): the generic `/lookup/:entity` and
  the masters' own sources (the Item master's Pr Code and Gr Code, Auto Item's Gr Code, the Tax, Group, Employee and
  Books masters' account boxes, the Group master's trade type). The type-ahead still reads 20 rows and a report selector 50. The columns are the desktop call's, in its order and `ColWidth` (`web/apps/web/lib/lookupHelp.ts`). The voucher
  screens' party help shows AcName 270, AcCode 80, Group 170 (the group's name), Area 180, Address 220 (`AC_ADD1`), City
  160 and Mobile 110 over the desktop's accounts (`TR_PURC.cs:14632-14657`): with `CO_SET_NEW.BRANCH_ALL_AC_SHOW` 'Y'
  every account by location and name, at location 00 the location's accounts, at any other location the company's
  codes below 100 and the location's codes from 200, by name. A code that is not a number, which the desktop's
  `CAST(AC_CODE AS INT)` cannot read, is listed at its own location, as the Party master's list does. The Sales screen's
  party help is the desktop Sales help (`TR_SALE.cs:17695-17740`, B142): it asks `/lookup/accounts?form=sale` and shows
  Area 150, City 140 and PanNo 110 after Mobile, and leaves out the accounts of group 15 (loans and advances) unless the
  running edition is Standard (`MsSoftType` 'S', `AND A.AC_GR <> '15'`, `:17705`, `:17709`, `:17713`): the company's
  accounts with every branch shown, the accounts of location 00, and the location's own accounts from code 200, while
  the common codes below 100 keep every group (the first SELECT of the desktop's UNION). A missing edition is Lite, the
  default (`web/apps/api/src/modules/ops/runtimeConfig.ts`). The type-ahead of the same box is not the help: a typed code is looked up exactly with no
  group condition, so a group-15 account is still found by its code. The item help shows ItemName 300, ItCode
  100 and Group 250 (`TR_PURC.cs:10463-10471`); Item Stock Limits' labour code LbrCode 90, Category 250 and LbrValue 110
  from `LBR_MAST` by category and code (`MS_STK_LIMIT.cs:1324-1347`); the tag help of `/lookup/tags` TagNo, ItCode,
  GrWt, NetWt and Mrp (no ItName, DesignNo). F1 in the TagLot and ItmLot boxes of Stock Adjust lists every lot of the
  desktop query (`TR_TAG_CAN.cs:4089-4188`, B143); the repair screens' open lines, which are no Lite menu, still answer
  one page. A pick fills the code and leaves the cursor in the box with the code selected, and
  the next Enter goes on with the code found, as on the desktop (`tAcCode.Focus()`, `TR_PURC.cs:14686-14702`;
  `MS_ITEM.cs:3101-3115`). Web differences: Ctrl+F1 stays the shell's Daily Rate; a screen that takes F1 itself keeps
  it (the Employee master's F1 creates an account, `MS_HELP.cs:2240-2253`, `MS_EMP.cs:1659-1665`); when the help's rows
  cannot be read, an alert under the box says "The help could not be read: " and the reason, until the next help or
  the next key typed in the box.
- **Type-ahead list (web addition).** `LookupPicker` also shows the matching rows under the code box
  while the operator types, which the desktop does not. Its first row is a preview, never a pick: Enter on a blank
  code closes the list and moves on in an optional box, also outside a form (B127, as SendKeys {tab} does,
  `UT_TAG_PRINT.cs:5477-5480`), and in a box marked `required` it opens the help dialog, as a blank code opens MS_HELP on
  the desktop: the Item master's Pr Code and Gr Code, the Purchase supplier (`TR_PURC.cs:14619-14657`) and grid ItCode
  (`:10457-10473`), the Sales party (`TR_SALE.cs:17695-17732`), the Cash/Bank party and grid AcCode (`TR_CASH.cs:2216-2249`)
  and the Sales Order customer (`TR_SALE_ORD.cs:10447-10482`). B141 swept the other code boxes of the Lite screens against
  their `_KeyDown` handlers: every one that looks `<KEY> = <typed>` up and opens its help when it finds nothing, with no
  blank guard, is `required`. That is the Employee box of every voucher form (`tEmpCode_KeyDown`: `TR_CASH.cs:3599`,
  `TR_CONTRA.cs:3366`, `TR_SL_ORD_ADJ.cs:4098`, `TR_SALE.cs:17877`, `TR_SALE_RTN.cs:15750`, `TR_KR_ISU.cs:5992`,
  `TR_PURC.cs:14801`, `TR_WH_SALE.cs:14753`, `TR_APR_ISU.cs:7467`, `TR_TAG_OPBL.cs:12437`, `TR_TAG_CAN.cs:5879`), the
  Sales Return party, Purchase Rtn supplier, Wh Sales party and Approval party (`tAcCode_KeyDown`: `TR_SALE_RTN.cs:15651`,
  `TR_KR_ISU.cs:5863`, `TR_WH_SALE.cs:14559`, `TR_APR_ISU.cs:7355`), the Party Opening party (`TR_AC_OPBL.cs:2959`), the Tag
  Opening stock item (`TR_TAG_OPBL.cs:12375`), the Group, Employee, Tax and Auto Item masters' account, trade-type and
  group boxes (`MS_GROUP.cs:2195`, `:2233`, `:2271`; `MS_EMP.cs:1631`; `MS_TAX.cs:2026`; `MS_AUTO_ITEM.cs:3241`), the Ledger
  Report Account (`RP_LEDR.cs:8069`) and the Tag Stock Product and Group (`RP_TAG.cs:9582`, `:9544`). The boxes whose
  handler has a blank guard (`RP_TAG` Item and Book, the Ledger's Ac Group and Ref by, every `tLcCode`, and the RP_ALL, RP_GST
  and RP_CASH_BANK selectors) keep moving on from a blank Enter. The arrows make the list the operator's help, and Enter
  then takes its current row. Enter on a typed code takes the row whose code is that text, ranked first by the server
  (`web/apps/api/src/modules/masters/lookup.ts`), as the desktop looks the typed code up exactly before it lists anything (B140,
  `TR_PURC.cs:14628-14630`); a row the operator moved to with the arrows or the pointer is the one taken. Enter on a
  typed code before its list has arrived looks the code up exactly and opens the help dialog when it is not found. The
  list is at least 360 px wide and does not wrap, in place of the dialog's `ColWidth` sum.
  A read-only picker only shows its code: F1, focus and Enter open nothing (U113).
  The list opens when a key is typed and **not when the box takes the focus** (U200): the desktop's code box shows
  nothing until F1 or an Enter on a code that is not found (`tPrCode_KeyDown`, `MS_ITEM.cs:3081-3116`; `tAcCode_KeyDown`,
  `TR_SALE.cs:17695-17732`), and the Item master opens with the cursor in Pr Code (`CLEAR_DATA`, `MS_ITEM.cs:2845-2877`)
  and nothing over the boxes below. So a form that opens with the cursor in a code box, Enter-advance, Tab, a click and
  Cancel open no list; `openOnFocus` is off by default and a screen has to ask for the old behaviour. A code typed and
  followed by Enter before its list arrived (a scanner, a quick typist) is looked up exactly all the same
  (`resolvesTypedCode`, `web/apps/web/lib/lookupEnter.ts`), as it was when the list had opened on focus (G185).
  **Esc drops a lookup that is on its way.** The desktop's lookups are synchronous reads (`DC_Main.OpenRecordSetDc`,
  `DC_Main.cs:1232-1240`; the exact code lookup on Enter, `TR_TAG_OPBL.cs:8095-8157`, `TR_SALE.cs:17699-17732`) and Esc
  closes MS_HELP (`MS_HELP.cs:2230-2239`), so no desktop Esc meets an unanswered lookup. The web asks the server: Esc, or
  leaving the box, makes the answer of a type-ahead or of an Enter's exact lookup that has not come back dismissed, so it
  opens no list, picks no row, opens no help and does not reach the screen's own pick effects, even though the box is still
  focused and its text unchanged (a request generation in `LookupPicker`, which Esc, closing, blur and unmounting advance).
  Esc before the list has arrived keeps it from opening, and Enter then leaves the box to the form. **A lookup that cannot
  be answered** when Enter looks a typed code up (the desktop's read raises where the key is pressed) shows an alert under
  the box, "The code could not be looked up: " and the reason, like the help's alert above; nothing is picked, the typed
  code stays, and the next Enter asks again. Esc, a key typed in the box, or leaving it dismisses the alert, and the box
  then takes Enter as it does for a closed list.
- **Select on focus (U201).** A box that takes the focus has its whole value selected, so the next key replaces it, as
  the desktop's TextBox does when the cursor comes by Enter (`SendKeys {tab}`), Tab or `Focus()`: the Product master
  opens a name with `tPrName.Focus()` and nothing else (`MS_PRODUCT.cs:2944-2948`), and in the Win(2) lab the operator's
  first key replaced the name (desktop `X`, web `C5 TESTS PRODX`); the Sales party box says `SelectAll()` itself whenever
  the cursor comes back to it (`TR_SALE.cs:17337`, `:17415`, `:17767-17768`), so a code typed over the default party
  replaces it. One document listener (`web/apps/web/lib/selectOnFocus.ts`, mounted by `KeyboardNav` on every screen
  after sign-in) gives every screen this, since the browser selects only a box reached by Tab and the web moves the
  cursor with `focus()` (Enter-advance, an opened record, a cleared form). It leaves single-line text and number boxes
  only: a read-only or disabled box, a check box, a date, a select and a text area keep what the browser does. A click
  puts the caret where the mouse is, as a Windows TextBox does: the Win(2) row lists a click among the ways of getting the
  focus, but a click into the middle of a name to mend one letter would then replace the name with that letter. A grid cell takes the
  first click as the desktop's grids do, with its text selected (`MSG_ClickEvent`, `TR_SALE.cs:9118-9141`). A window
  that gets the focus back (Alt+Tab, another tab) leaves the text as it was. To go on from a value instead of replacing
  it the operator presses End, as on the desktop. **The help dialog's search box** (`data-keep-caret`) is a web
  adaptation of its own: the web gives the search box the focus back when a grid row is clicked
  (`web/apps/web/components/HelpDialog.tsx`), where the desktop's grid click only changes the search column
  (`MSG_Click`, `MS_HELP.cs:2394-2400`), and the box keeps what was typed in it, so the next key goes on from the text
  instead of replacing it. It is not desktop behaviour and is not cited as such.
- **Sidebar.** The desktop MDI marks the open form, and the opened form takes the cursor (`CurActCtrl = tVchNo`,
  `TR_SALE.cs:13989`): a sidebar link left focused by the click counts as free focus, so the shared initial focus
  still places the cursor (U112, `web/apps/web/lib/initialFocus.ts`). Menus that share a web path (Cash Received `/txn/receipt` and
  Bank Received `/txn/receipt?mode=BANK`) are told apart by their query (`web/apps/web/lib/navActive.ts`).
- **Party balance banner.** The banner over a party box is a web addition (the desktop shows `LOpAmt` per screen). It
  writes money `0.00` with its side and a zero balance with none, as `LOpAmt` does (`TR_SALE.cs:14469-14479`), and
  reads the ledger again after every successful save on the page (`web/apps/web/lib/dataChanged.ts`), so it never shows the figure
  from before the save.

## Sales Invoice tax cell (B100)

The desktop keeps a bill's tax by code: CLEAR_DATA opens a T book (or any book when `CO_SET_NEW.ESTMATE_TAX` is 'Y')
with `CO_SET.TAX_CODE`, '10' when blank (`TR_SALE.cs:14168-14184`, `MS_OPNCOMP.cs:704`, `:869-872`); the operator types
a tax name in the totals grid, an unknown name opens the help of every header row (`SR_NO = 0 ORDER BY TAX_CODE`), and
the pick sets the rate and the code (`TR_SALE.cs:18660-18724`); the save stores the code (`:15203`). The web keeps the
same rows, default, rate and stored code, and offers the header rows as a list (name shown, code order, type-ahead)
instead of a typed name with F1 help; the rate stays editable and keeps the code, as the desktop's cell does.

An empty name changes nothing on a T book: the desktop blanks the name cell and keeps the rate and the code
(`TR_SALE.cs:18709-18716` sets TAX FREE only when the book is not T). The web reproduces this by offering no blank
entry on a T book while the bill has a tax. The deliberate differences:

- **Empty name on a non-T book.** The desktop sets TAX FREE, 0.00 and code '00', which the save stores
  (`TR_SALE.cs:18709-18716`). The web has no such cell event: its blank entry leaves the code blank at 0%, and the
  operator picks TAX FREE when the code is wanted. Neither posts tax, and an estimate book writes no GST register row
  (`Ac_Tax.cs:92-98`).
- **The default needs a header row.** CLEAR_DATA takes the name and rate from `Rows[0]` of any `TAX_MAST` row of the
  code, with no `SR_NO` filter (`TR_SALE.cs:14170-14175`). The web opens with the default only when the code has its
  header row (`SR_NO = 0`); otherwise the bill opens with no tax, as when the code is missing (`:14172`). Every code the
  Tax master saves has one (`MS_TAX.cs:1871` writes `SR_NO = 0`), and the G82 migration
  (`20261002010000_tax_mast_parent_row`) gives one to a legacy single-row GST code 10 to 14.
- **No list yet.** A new bill holds no tax until the book's list answers (`GET /sales/taxes`); when the list cannot be
  read the page says why and the bill stays without tax. The desktop reads `TAX_MAST` directly in CLEAR_DATA, so it
  has no such state.

## Sales and Sales Order (WP-T3)

- **Tag scan rate (B35).** The desktop prices a no-MRP tag from the day's RATE_MAST row of the item's group, falling back
  to the rate view loaded at login (`TR_SALE.cs:12545-12579`, `MS_OPNCOMP.cs:1366-1386`). The web reads both from
  RATE_MAST in `GET /sales/tag-scan`: the voucher date's row, else today's row (the rate view is today's rows). Only
  XX000XXXX copies BAR_DETL.ITM_RATE (`:12541-12544`), a single-customer branch the web does not port.
- **Party amount limit (B13).** `TR_SALE.cs:14920-14966` runs only in the A and E editions (`MsSoftType`,
  `MDI_FORM.cs:11157-11193`); a Lite company (`MS_OPNCOMP.cs:612-652`) never sees it. No difference: the web runs it only when
  the deployment's `APP_EDITION` is A or E, and the ledger balance sums AC_DATA of every year up to the voucher date, as
  the desktop's query has no CO_YEAR filter (`:14937`).
- **Lbr% minimum (B14).** `TR_SALE.cs:13113-13130` shows the message and then keeps the typed percentage (only XX000XXXX
  and XX000XXXX keep the cell open). The web shows the same text when the Lbr% cell is left and keeps the value.
- **Sale line TOT_AMT (B25).** The current source writes grid column 35 (`TR_SALE.cs:15436`), which CommPassTotal sets to
  item + labour + other − discount (`:11548`, `:11559`) whenever the line's own Tax% (column 36) is 0. Only a line with
  its own Tax% treats column 35 as the tax-inclusive figure (`:11614`). The 2024-25 rows, where TOT_AMT is 1.03 × the
  web's on 3% bills, were written by an older build (D10); the web keeps the current source.
- **Sale OLD_GL / OLD_GL_AMT (B26).** The current writer fills them from the linked URD purchase (`TR_SALE.cs:16718-16725`)
  or the old-metal grid (`:19333-19352`), saved at `:15231` / `:15257`; the 15 real sales with 0 there and agreeing
  SL_PR_DETL rows are not reproduced by the current writer on fixtures (`saleLinkedOldPurchase.db.test.ts`); they are to
  be re-checked in the next real-year replay (plan §12).
- **Sale stock rows (B27).** MAIN_STOCK.SR_NO is 3 for a sale line and 4 for old metal in the current Sale_Stk
  (`Ac_Stock.cs:112-116`); the 2024-25 rows carry 1 / 2 (older build, D10). A company of type P (CO_MAST.CO_TYPE)
  takes the desktop's other branch (`:104-110`): row 1 against ITEM_MAST.AC_ITEM with no tag, serial, MRP, cost,
  employee or lot, old metal as row 2, and no approval row; `saleStockRows.ts` `saleStockSet`. VCH_SRNO and KR_NET_WT now come from the
  scanned tag instance (`TR_SALE.cs:12594`, `:12643`), as the desktop grid carries them to the save (`:15440`, `:15450`).
- **Columns the 2024-25 data leaves empty (U25).** The current source writes RATE_WITH from SL_AMT_TYPE (`:9161`,
  `:15432`), SL_DATA LBR_AMT / OTH_AMT as the line sums (`:15223-15224`), SL_DETL TBL_CODE '001' or the counter
  (`:15388-15399`), SL_ORD_DETL TAG_NO 'N' or the tag (`TR_SALE_ORD.cs:9208-9215`) and MAIN_STOCK ITM_LOT from the line
  (`Ac_Stock.cs:114`); the web follows the source. Since WP-T3G the line GST columns and line TAX_PRC follow it too
  (see "Sale line GST columns" below).
- **Sales Order last-year order (G07, Q14).** The desktop's Yes to "This Voucher Save In Last Year..." sets its flag and
  skips the lock-date refusal (`TR_SALE_ORD.cs:9017-9028`, `&& !flag`). The web does the same for a new order and for
  the new date of an edit; on an edit it still refuses moving a voucher whose saved date is in a locked period, which the
  desktop does not check.
- **Sales Order cash limit (G07).** As `TR_SALE_ORD.cs:8967-8974`, the check runs whatever the order's own cash, so a party
  already over CO_SET.CASH_LIMIT is refused even on an order without cash. The desktop counts AC_DATA against the literal
  cash account 00001 (`DC_Main.cs:2149-2165`); the web counts against the order book's BOOK_DETL slot 1, the account its
  cash leg posts to.
- **Defaulter list (B13).** Like the amount limit, the defaulter refusal sits inside the A / E `MsSoftType` block
  (`TR_SALE.cs:14920-14927`), so the web runs it only in those editions.
- **Labour basis (B114, B36, B120, G107).** The Sales grid shows the desktop's LType (column 25) and LbrAmt (column 27)
  cells. A new row takes the company LBR_TYPE (`:9135`), a scanned tag or an imported approval line brings its own
  (`:12586-12592`, `:20245-20257`), and the line is priced by it (G gross, N net, K per kg, P pieces, `:11084-11127`);
  a stored code outside G / N / K / P (approvals carry 'W') is kept and priced by CommPassTotal's default branch. A LbrAmt
  typed with no Making/g is a fixed labour amount, as a tag's LBR_AMT with no rate stays fixed. The save writes column 25
  whatever priced the amount (`:15425`), so a fixed amount keeps the LType beside it and a stored or imported blank cell
  stays blank (priced by the default branch, `:11099-11100`); only a new row's blank cell is the company type. LBR_RATE_GEN
  divides LBR_AMT by the desktop's own switch (`:11145-11186`): pieces for P, net (+ ghat unless LBR_WITH_GHT is N) for N,
  (net + ghat) / 1000 for K and the gross weight for every other code. No difference.
- **After the save (B122).** `TR_SALE.cs:16263-16264` clears the form and runs BtnPrint_Click. The web clears the form to the
  next number and opens the Print Menu for the saved bill (U333, U350); the MS_PRINT preview and printer choice are a
  local-printer mechanic.
- **Employee of a new bill (G108).** `TR_SALE.cs:14103-14111`: 001 unless CO_SET.EMP_CODE_MANDATORY = 'Y' (blank). With
  CO_SET_NEW.EMP_AS_USER = 'Y' it is the logged-in user's employee (EMP_MAST.USER_NAME, `MS_OPNCOMP.cs:1438-1446`), blank
  when the user has none (`:14110-14114`); the web reads it from `GET /sales/entry-helps`. The desktop also puts that
  employee in each new row's employee cell (`:9162`), and so does the web (SAL-032); a row without one saves the bill's.
- **GST register with a bill discount (B128).** TAX_DATA now carries SL_DATA.NET_AMT before the discount and DISC_AMT beside
  it (`Ac_Tax.cs:92-96`), and SL_DETL.IT_TAX_AMT / IT_DISC_AMT take the header tax and discount in the ratio of NET_AMT
  (`TR_SALE.cs:16138-16187`). The web spreads them in the save transaction; the desktop updates them after its commit.
  The report readers of TAX_DATA.NET_AMT (GSTR-3B taxable among them) are WP-R3's half of B128.
- **Tag weights and print name of a line (B231, B213).** TAG_GWT / TAG_NWT are the tag's weights and, on a line with no
  tag, the line's Gr Wt and Net Wt (`TR_SALE.cs:15409-15417`); the 2024-25 data, with 0 on 142 of 143 untagged lines, was
  written by an older build. A scanned tag's print name (column 75, saved as ITM_REMARK, `:15449`) is BAR_DETL.ITM_REMARK,
  else the item name (`:12487-12500`); the three registrations that always print the item name are not ported. The
  Hallmark Sale form writes neither tag weight (TR_SALE_HM has no TAG_GWT / TAG_NWT); the web's Hallmark Sale saves
  through the Sales writer and stores the Sales values.
- **Tag scan instance.** A typed number that several pieces in stock have opens the help over those pieces, as on the
  desktop (`TR_SALE.cs:12311-12342`, SAL-059). A piece is a tag record with a positive stock balance (`:12230-12234`); a
  row of the web's own TAG_STOCK stands only for a number that has no such piece. The desktop's MsCoStockMerge option (the help over every company of the location) is not
  ported; the web reads the session company.
- **Sales Order narration help (U14).** F1 on the description box lists earlier narrations only in the A and E editions
  (`TR_SALE_ORD.cs:10594`); Lite has no such help, so the web adds none.
- **User request from the order date (U14).** F1 on the date of a saved order opens UT_USER_REQUEST
  (`TR_SALE_ORD.cs:10326-10332`) in every edition; the desktop has no edition gate there. But only Enterprise reads and
  grants the requests (the "UReq" label, `MDI_FORM.cs:11249-11254`, `:16019-16043`), and the web's User Request route
  belongs to that edition, so a Lite save would be refused. The web offers the F1 only when the running edition includes
  Utilities/User Request (`web/apps/web/lib/userRequestGate.ts`, the same rule as Purchase / Purchase Rtn); in Lite the F1 on the
  order date does nothing. Where it is offered, it opens a dialog that writes through the User Request utility.
- **Sales item grid (U209).** The cells and the Enter walk follow TEXT_ENTRY_KeyDown (`TR_SALE.cs:11896-13173`): Tag, Item,
  Design, Size, Pcs, Gross, Ls Wt, Net Wt, Rate, Amount (computed, no stop), LType, Making/g, LbrAmt, Oth Amt, Tot Amt,
  Tax%, Net Amt (WP-T3G), then the next row; leaving Gross or Ls Wt sets Net Wt = Gross - Ls Wt (`:10440`, `:10482`). Touch% and Lbr% show
  after Oth Amt, off the Enter path, only when the company's column setup shows them (SAL-018, SAL-019). The Print Name box, HuId and the stone sub-grid
  (`:8003-8556`) are not on the web row; Print Name and HuId are in the full grid.
- **Card / cheque account (U210).** The desktop's totals grid asks for the account on the Card and Cheque rows and opens
  MS_HELP over AC_GR 02/19/22/23 (card) or 02/22/03/23 (cheque) by name (`TR_SALE.cs:18618-18650`). The web puts the
  account box beside each amount in Settlement; Enter on a non-zero amount moves to it and its list is that query
  (`GET /sales/settlement-accounts`). The cell only ever holds an account's code (the code of the AC_NAME typed, else the
  help's pick), so the web refuses a save whose card or cheque account is no AC_MAST code of the company with the
  desktop's own texts for a missing account (`:15034-15045`), before anything is written (B228).
- **One Save (U102).** The Sales form has one BtnSave (`TR_SALE.cs:4877-4936`); the web's is the shell bar's (Alt+S).
- **Sales Order tax by book type (B210).** As `TR_SALE_ORD.cs:8462-8477`, only a 'T' book opens with the company tax
  (CO_SET.TAX_CODE, '10' when blank); any other book's order opens TAX FREE, 0.00, code 00 (`:11054-11059`). The
  desktop leaves that row blank until the operator's Enter fills TAX FREE; the web opens with it filled (the same
  saved row). The Tax row lists every TAX_MAST row of the company, heads and their parts, as the cell's help does
  (`:11013`, no SR_NO filter), plus TAX FREE; a pick sets the rate and the code (`:11023-11026`), and the rate cannot be
  typed (`:10768`, SOR-140). On a T book the desktop's Enter on a blanked tax name writes nothing (`:11054-11062`
  only fill TAX FREE on other books), so the saved code and rate stay; the web's list cannot be blanked, which saves
  the same code and rate.
- **Sales Order grid and totals (U222, U239).** The row's cells follow the Lite grid's Enter order (ItCode, Design,
  Size, Pcs, GrWt, LsWt, NetWt, RtFix, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, DelDate, TotAmt;
  `TR_SALE_ORD.cs:7894-7900`). Remark is a box under the grid beside the item's name, visited after Size
  (`:7802-7806`, SOR-031). TotAmt and Tax% follow it (`:7906-7924`). DelDate takes dd/MM/yyyy and Enter stays in it until it holds a whole calendar date (the
  desktop's ten characters, `:7900-7905`; the web also refuses a non-date it could not save). The columns the desktop
  grid can show beyond these (Counter, Color, BagWt, Ght%, GhtWt, Touch, West%, Lbr%, Mrp) sit under the row, each only
  while the company's column setup shows it (SOR-104); the columns the desktop never shows are not offered. Leaving GrWt straight into NetWt leaves NetWt to the
  operator; otherwise GrWt / LsWt fill NetWt = GrWt - LsWt (`:6328`). Esc goes to the totals grid,
  which has the desktop's eleven rows and its Enter walk (`:10943-11289`, SOR-159). The UPI rows open with F1 on the UPI
  amount, the old metal rows with Enter on an Old Gold or Old Silver amount. Print, Cancel and Exit are refused while the
  UPI total is not the saved one (`:8890`); the desktop's refusals while its UPI panel is open can never be reached, as
  nothing sets `UpiEntry` to true (SOR-164).
- **Sales Order picture before the save (SOR-269).** The desktop writes the file at once under the design number; on the
  web the picture waits with the row and is stored right after the save, so an order that is never saved leaves none.
- **Sales Order line defaults (B221).** A new row opens with RtFix 'N' and LType MsLbrType (`:5537-5558`); the server
  fills a new line's blank PR_CODE, RATE_TYPE and IT_TYPE from ITEM_MAST (`:7796-7799`; a tagged line keeps the tag's),
  KR_NET_WT = GrWt - the stone grid's KrConWt (`:6332`) and KR_FINE as `:6500-6504`. KrGht (column 34) is not a field
  the order saves or the web shows, so it counts as 0. A request's LType is never changed by the server (it prices
  the labour), so an API client that sends none keeps the net-weight basis.
- **Sales Order linked URD purchase (G06).** On a T order book the Old Gold / Old Silver rows open the URD purchase
  (043 / 044) as the Sales screen does, with the order as the purchase's SL_BILL_* key (`TR_SALE_ORD.cs:11158-11240`).
  As for the sale, the web writes the purchase and the order in one transaction (the desktop saves the purchase
  first). A new purchase goes with the order's own right; changing a stored one needs the Purchase Edit right and
  removing one the Purchase Delete right (403 naming Purchase), as on the Sales Invoice (B389, below). The order stores the purchases' amount and net
  weight as OLD_GL_AMT / OLD_GL, OLD_SL_AMT / OLD_SL and counts them in ADV_AMT; the in-bill old metal grid is not
  offered on a T book. An edit that does not resend the purchase keeps it while its party and date still match the
  order; deleting the order deletes its linked purchases (`:9708-9716`). An order with linked purchases is editable
  (their amounts are rebuilt from the purchases); an order saved with old-metal amounts and no
  rows or purchase is editable too: a T book keeps the amounts, any other book sums the empty grid at the save, as
  `BILL_TOTAL` does (`:11310-11333`). The
  order and its linked purchases are read in one transaction. Without a linked purchase a T order refuses in-bill
  old metal rows and a typed old gold / silver amount or weight (the desktop never opens MSG_OLD on a T book,
  `:11226-11232`). The order delete removes the purchases without checking the Purchase delete right, as the desktop's
  raw delete and the Sales delete do; an edit that drops a metal does check it. With `PURC_WITH_HMTAX` Y the old gold
  purchase has the hallmark amount and its tax, the rows TR_PURC_HM adds (`:11145-11150`, `:11181`; SOR-152), on Sales
  too.
- **Sales Order row arithmetic (SOR-066, SOR-074, SOR-120 to SOR-133).** One pass (`web/packages/core/src/salesOrderLine.ts`)
  works the row out on the screen and again on the server from the same sequence of cell leaves, as `CommPassTotal`
  does (`TR_SALE_ORD.cs:6305-7156`): a typed ItAmt gives a blank rate, a typed TotAmt moves the labour, Mrp is the total,
  Tax% is inside the total. It differs in four places. A reopened row whose cells did not change keeps its saved
  figures. A typed OthAmt also moves the total of a row with a Tax%. The LType K rate is kept
  (next entry). Lbr% is shown again only on a row with a Tax% (SOR-125). The Enter walk that blanks hidden columns
  (`:5593-5622`) runs when a tag is picked.
- **Order of the save checks (CON-044, CPY-054, CRC-056, BPY-064, BRC-062).** The desktop checks the edit right last
  (`TR_CASH.cs:2944`, `TR_CONTRA.cs:2698`). The web server checks it first, before it reads the voucher, and the cash limit after
  the year. Every check and its text is kept; only a voucher with two faults may name the other one first.
- **Data Refresh keeps earlier years (DRF-015).** `MS_UPDATE.cs:2414` deletes `SL_ORD_ADJ` rows dated before the year,
  because a desktop year is its own database. The web keeps all years in one, so it deletes nothing there.
- **Fine Jv: a fine without an account (FJV-051).** `TR_CONTRA.cs:2765` leaves the row out of a voucher whose totals counted it
  (`:1505-1517`) and saves it out of balance. The web refuses the save, as on Contra (CON-054).
- **Sales Order labour per kilogram (SOR-121).** Enter on LbrAmt of an LType K row turns LbrRate into 0.00 on the
  desktop, and the order saves LBR_RATE 0 with LBR_AMT 500 (`TR_SALE_ORD.cs:6783`, `:6950-6967`: it divides by 1000
  where the amount, `:6866`, needs it multiplied; measured live, Win(2) D4, order 020/00004). The web does not copy
  this: a typed rate stays, a typed LbrAmt or TotAmt gives labour / weight x 1000, and the amount is the same.
- **Sales Order tagged rows (SOR-052, SOR-079, SOR-081).** Removing a saved tagged row frees the tag with the save, and
  only while the tag's order link is this order's; the desktop clears the link at Ctrl+D, before the save, and whoever
  holds it. A tag in SL_DETL is refused with the desktop's text at the save. A saved row can also take
  another tag: the row keeps its number and the first tag is released with the save.
- **Sales Order narration row (SOR-209).** REMARK_DATA is written with the order and removed with it (`:9567`, `:9726`),
  in the same transaction; a row left behind by an order deleted earlier on the web is replaced when its number is used
  again.
- **Sales Order advance spread and mobile (B220).** Every save sets ORD_REC_AMT = ROUND(line NET_AMT x ADV_AMT /
  NET_AMT, 2) (`TR_SALE_ORD.cs:9568-9593`, Tour Order `TR_TOUR_ORD.cs:7618-7645`), so an edit of the advance re-spreads
  it, rounding half to even as `Math.Round` on the decimal columns does (0.625 -> 0.62). The party pick fills Mobile
  from AC_MOBILE (`:10508-10510`), on an edit too; a save whose party is new (a new order, or an edit that changes the
  party) with a blank Mobile stores the party's. A saved line whose GrWt changes has KR_NET_WT / KR_FINE recomputed
  (`:6332`, `:6500-6504`) unless the request changes them itself.
- **Sales Order customer name (B212).** A typed code is looked up on Enter and a changed code replaces the name
  (`TR_SALE_ORD.cs:10505-10509`); an order saved with a blank name stores the account's AC_NAME, the text the box
  would show.
- **Sale line item columns (B213).** A line without its own PR_CODE, RATE_TYPE or Print Name saves the item's PR_CODE
  and RATE_TYPE (`TR_SALE.cs:12830-12833`) and its name as ITM_REMARK (`:13052`, `:19663`). KR_FINE of a tag-less
  line stays as sent (the plan marks its formula to confirm on the Lite desktop).
- **Template purchase books (G104).** A new web company gets the desktop template's 041 Gold Purchase Tax, 042 Silver
  Purchase Tax, 043 Gold URD Purchase and 044 Silver URD Purchase (MAIN_BOOK PURCHASE, BOOK_TYPE 'T', in use, as
  `MS_UPDATE.cs:24507-24519` keeps 043 / 044). Slot 1 is the metal's purchase account (043 OLDGOLD, 044 OLDSLVPR, the
  template's 00010 / 00011 roles). The Purchase screen then offers several PURCHASE books and the operator chooses, as
  CurBookHelp does on the desktop.
- **Purchase books of the Lite template (WP-FX15).** A new company also gets 035 to 039 (Gold, Silver, Old Gold, Old Silver and
  Other Purchase, type F), 049 Purches Return Silver and 348 Debit Note (type T, Purchase Rtn with GST). Migration
  `20261222170000_lite_purchase_books` gives existing companies what they lack and changes no book that is there. The
  installer keeps 348 out of use (`MS_UPDATE.cs:27493`) and without accounts; the web keeps it out of use too and gives it the
  accounts of PRT, so setting Cur In Use to Yes in Books is enough. Purchase Rtn still opens on PRT.

### Sales leftovers (WP-T3F)

- **Stone sub-grid columns (U209).** The desktop builds MSG_IDTL's columns from the company's TAG_IDTL column settings
  (COL_MAST, `TR_SALE.cs:8114-8130`). The Sales form shows LbrRate and LbrAmt as those settings say (SAL-105); the other
  columns the installer hides (DmSfNo and the rest, YES_NO 'N') are not on the web grid. On the Sales form
  Ctrl+D removes a row, as on the desktop (SAL-113); a row typed blank is not written (`:15561`).
- **A scanned tag's stones (U209).** The grid shows the tag's BAR_IDTL rows as the desktop does (`:12683-12712`); the
  save sends them only when the operator changed the grid (`stonesTyped`, an emptied grid then writes no row, as the
  desktop writes what its grid holds), otherwise the writer reads the same rows from BAR_IDTL, which writes the same
  SL_IDTL rows.
- **Stone item defaults (U209).** The desktop sets Rate = OTH_RATE and Con% = CON_PRC on the Enter that finds a typed
  item (`:8270-8281`), not on a pick from its help; the web sets them on either, as the help pick is followed by that
  Enter on the desktop.
- **Walk-in party (U240, U118).** The free-name accounts are 00045, 00040 and 00100 (`:19474-19480`); a web-provisioned
  company's WALKIN holds 00045's role (Wh Sales Party Enter, above), so it also asks `Creat New Addres ?`. The address
  panel is shown inline under the header instead of the floating PanelAdd.
- **Party Name F1 help and mobile search (U135).** F1 in the name box opens the ADD_MAST help and a 2- or 3-digit number
  typed on a free-name party opens the mobile search, as `tAcName_KeyDown` / `tAcName_TextChanged` do
  (`TR_SALE.cs:19484-19580`). The web box can be typed on any party (the desktop's is read-only outside the free-name
  accounts, `:19474-19480`), so the mobile search runs only on a free-name party, where the desktop can type. F1 inside
  the help (MsCreat) opens the Address master in a new browser tab instead of an MDI window beside the bill, so the bill
  being typed stays open; nothing is filled from it, as on the desktop (`:19514-19520`, `:19560-19566`).
- **Estimate bank lock (G205).** ESTMATE_BANK_LOCK makes the Card and Cheque amount boxes read-only outside a T book, as
  the desktop's cells are (`:18187-18194`); the API does not refuse an amount, as the desktop's save does not either.

## RP_ALL reports: Sales, Purchase, Approval, Order (WP-R2)

- **Session data type (B10).** Every Sales, Purchase and Order click handler ends its formula with
  `{BOOK_DATA.DATA_TYPE} = MsDataType` when the session type is A or B (`RP_ALL.cs:7653-7660` and the matching lines of
  each handler); Counter Sales tests `{MAIN_STOCK.DATA_TYPE}` (`RP_ALL.cs:11706-11712`). The web adds the same
  predicate from the server session's type (`web/apps/api/src/modules/reports/rpAll/dataType.ts`), never from the
  request. The comparison is exact, as Crystal's is: a book or stock row whose type is blank or NULL, or a voucher
  with no `BOOK_DATA` row, is listed only by an All session. (The web's other typed reports read a blank type as A,
  `web/apps/api/src/modules/reports/reportDataType.ts`; RP_ALL follows its own formula. Web-written books are always A
  or B, so a blank type comes only from imported data.)
- **City, Area and State on templates without a party master (B102, B103).** Item Wise and Group Sales append
  `{AC_MAST.AC_CITY}`, `AC_AREA` and `AC_STATE` (`RP_ALL.cs:7893-7901`, `:11965-11973`) and Group Purc `AC_CITY` and
  `AC_AREA` (`RP_ALL.cs:12175` btnGroupPurc), but `SalesItem`, `SalesRtnItem`, `SalesGroupWise` and `PurcGroupWise`
  contain no `AC_MAST` table, so what Crystal does with them is not in the source (verify: K04). The web applies
  them through the voucher's party master, as the handler asks, instead of refusing the run.
- **Staged reports read, not write (G53).** Wh Sales, Wh Summ, Emp WhSales and Labour Work first `DELETE` and
  re-`INSERT` `RATE_CUT_ISU_REC` for the whole company (`RP_ALL.cs:8924-8930`, `:11000-11006`, `:11276-11280`,
  `:12031-12037`), a table shared by every user of the company. The web reads the same rows (session location,
  year and dates of `RATE_CUT_ISU`/`RATE_CUT_REC` or `LBR_ISU_DETL`/`LBR_REC_DETL`) in one query and writes nothing
  (`web/apps/api/src/modules/reports/rpAll/salesMoreQuery.ts`). The filters and bands are the templates' (`WhSalesIsuRec`, `WhSalesSumm`, `WhSalesEmp`,
  `LbrWorkRpt`).
- **Bill-print buttons (G53).** Sales Bill, Cash/Bank Bill and Wh Summ's "Wh Sales Bill Print" Yes open one Crystal
  bill template over every selected voucher (`RP_ALL.cs:9005-9133`, `:9797-9895`, `:11009-11122`). The web lists the
  selected vouchers; Print All prints every one of them as one document (`GET /reports/sales-report/bills.html`, RSL-056),
  and Print on a row prints that one. Each is its voucher print (Sales Invoice with the `PRINT_MAST` file the desktop
  picks, Sales Return credit note, Wh Sales bill, Receipt/Payment voucher), D8. All four print the copy text
  "DUPLICATE FOR SUPPLIER": the desktop has two print paths chosen by `CO_SET.CRYSTAL_RPT` (`MS_OPNCOMP.cs:1018`, blank = `O`,
  `:1274`). The `N` path passes `MaPirntCopy = "'ACCOUNT COPY'"` (`RP_ALL.cs:9118`, `:9881`, `:11102`); the `O` path
  passes `InVoiceType = 'DUPLICATE FOR SUPPLIER'` (`:9124`, `:9888`, `:11108`). The installer leaves
  the setting blank, so a Lite company is on the `O` path. That print is
  refused without the voucher form's own Print right, as the voucher screens refuse it. `SalesRtnA4Print` (the
  return branch of Sales Bill) is not in the repository, so the web prints the credit notes of the selected bills
  that carry return lines. Cash/Bank Bill lists one row per voucher with its lines summed: `CashBankBill` prints one
  band per `CASH_DATA` line (`@VchGroup` includes `SR_NO`), while the web voucher print is the whole voucher with every
  line (`web/apps/api/src/modules/finance/financeVoucher.ts`), so one print per voucher shows each line once. The
  `PRINT_MAST` file name picks the web template where one exists and otherwise the default tax invoice, with the
  chosen file named in the response (`web/apps/api/src/modules/sales/salePrintChoice.ts`, WP-26); the Wh Sales bill has
  one web layout. Same content in a web layout (D8), not a copy of each Crystal file.
- **PDF (G54, U391, G340).** The desktop's report buttons open the Crystal preview (`RP_ALL.cs:7665-7677`); the web's fill
  the grid, and Print in the bottom panel opens the print of the last run as a PDF. It is drawn as the desktop's: company,
  address and title on every page, and every heading, value, sum and rule at the place, size and colour of the `.rpt` file
  (`docs/tools/rpt_print_forms.py` reads them from `extraction_output/rpt_xml`;
  `web/apps/api/src/modules/reports/rpAll/printHtml.ts` draws them), with the figures of the grid
  in the number format of their field (`extraction_output/rpt_formats.json`, U395: decimals, thousands in groups of three where
  the field has them, `-` or nothing for a zero), so a print may show 500 where the grid shows 500.00. The page
  number stands on the title line, on the registers there is none (U397), and where the file asks for it each party, book or employee starts on a new page
  (G341). Three differences: a number wider than its box is printed whole, where the desktop may cut or overlap it; a long
  mobile or Gst number runs on over free room; and a name too long for its box prints in smaller letters (down to 0.6 of
  the size), where the desktop cuts its end off (U399). The buttons that print bills (Sales Bill, Cash/Bank Bill, Purc Bill Print) have no list on the desktop; the web's
  list of them prints as a plain table.
- **Purchase Rpt buttons (U106).** PanelPurc's seven buttons run on click, with no prompt (`RP_ALL.cs:5021-5130`);
  Print, Cancel (`CLEAR_DATA`, `RP_ALL.cs:7208-7225`) and Exit sit in the bottom panel (`RP_ALL.cs:4284-4343`). The
  desktop's `BtnPrint_Click` is empty (`RP_ALL.cs:7267-7269`), as its report buttons already open the Crystal preview; the
  web's Print opens that print of the last run. The form opens with From = `MOp_dt`, the year's opening date, and To = today, as `RP_ALL_Load` falls
  through to `mFromDt.Text = MOp_dt` for this caption (`RP_ALL.cs:7175-7203`).
- **Cancel (CLEAR_DATA).** `CLEAR_DATA` blanks every TextBox and sets every MaskedTextBox to `MMask`
  (`RP_ALL.cs:7208-7225`), so From and To (`mFromDt`, `mToDt`) and lc Code (`tLcCode`) are cleared and the combo boxes
  keep their selection. The web clears From and To too, and a run with a blank date takes today, as `SetDate`
  completes a blank mask (`DC_Main.cs:1561-1570`). One difference: outside head office the lc box keeps the session
  location. The desktop clears that disabled box, and its next run then appends no location predicate
  (`RP_ALL.cs:7951`) and lists every location; the web never lets a report leave the session location (D9).
- **Alt mnemonics (U127).** Each report button shows its caption without the `&`, the access letter underlined, and
  Alt+letter clicks the first button with that letter after the focused control, wrapping, without moving the focus,
  as WinForms `ProcessMnemonic` does (`RP_ALL.cs:5360` "&Order Report", `:4290` "E&xit"). A caption whose mnemonic is a
  space (`"& Making Summ"`) has no letter.
- **Purchase Report print (WP-R2F).** The desktop does have a print for the Purchase Report: its three report buttons
  open the Crystal preview of `PurcReport`, `PurcSumm` and `PurcItem` (`RP_ALL.cs:7991-7993`, `:8052-8054`,
  `:8125-8127`), titled "Purchase Report From dd/MM/yyyy To dd/MM/yyyy" (`RP_ALL.cs:7985`); the bottom Print button
  is empty (`RP_ALL.cs:7267-7269`). The web prints the same layouts (see PDF above). The line of voucher totals under the
  web's grid is not on the paper.
- **HuId Report print (G61, U236).** The grid shows Pcs and its Total as whole numbers (`RP_HUID.cs:2068-2078`,
  format `{0}`); weights keep three decimals (D19). Print opens `TagHuIdRpt` (`RP_HUID.cs:2189-2240`); the web PDF now
  prints that layout, not the screen grid: columns TagNo, Pcs, Gr Wt, Net Wt, HuId, HuWt, HuId2-4 and their weights;
  one page with the company, its address and the title, then product and group headings (`PR_NAME`, `GR_NAME`); a caption-less group footer, "TOTAL :" product and
  report footers (`TagHuIdRpt.xml` Section3-Section14, `TagHuIdRpt.spec.json`), drawn from the
  Crystal file with its number formats (see "List prints" below); a zero weight of a tag prints `-` (U389). The desktop's print joins each row to every
  register row of the tag with the same gross weight, so a returned tag prints two to four times; the web prints the
  rows of the grid once.
- **Sales Reg totals (RSL-028, RSL-029).** `SalesSumm.xml` sums `SL_DATA.NET_AMT` and the other bill amounts over the
  joined item lines, so the desktop's DATE TOTAL and GRAND TOTAL hold a bill once for every item on it: a bill of 10,300
  with two items stands there as 20,600. That is a desktop defect; the web counts each bill once (architect decision,
  22 December 2026). The same layout groups on `VCH_NO` without the book, so two books with one bill number on one day
  print as one line, though both are in the totals; the web prints a line for each bill.
- **Bills that share a number stay whole (B426).** The Sales and Purchase reports order the rows of two bills with one
  number by book and location before the line number. Ordered by the line first, two bills of more than one item mixed,
  and each was headed, with its amounts, once for every item; the totals were right. It touched Sales Reg with two books
  in one shop, and every bill report run by the head office ("00") over all locations.
- **Employ (RSL-011).** The desktop takes the first three characters of the box as the code (`RP_ALL.cs:7843`); the web
  compares the whole code. The result is the same for the three-digit codes the Employee master gives; a longer imported
  code never matches on the desktop.
- **HuId Report print right (RHU-030).** The desktop tests the Print right for Excel only (`RP_HUID.cs:2189-2222`); the
  web refuses the print too, with "You Have No Print Rights.....".
- **Approval tag footer (G58).** AprInOut and AprPan print the tag's voucher, date, tag, design, item code and name
  in the tag footer beside its sums, with no caption, and suppress the tag header (`AprInOut.xml`/`AprPan.xml`
  Section9, Section7). A NULL tag groups with a blank tag and prints a blank Tag No (verify: K04). Weights print 3
  places, pieces 0 and money 2 (D19): the templates carry no number format the extraction can read, so the printed
  decimals stay open as G61 until a desktop run (K04).
- **The Purchase Report's head (G500).** The March file decides and the web stays, decided by the Mac, 1 Jan 2027. The page
  head of `extraction_output/rpt_xml/PurcReport.xml` (`:687-870`) has the same 13 captions at the same places as that of
  `extraction_output/rpt_xml/SaleReport.xml` (`:725-908`): in the March source the Purchase Report is a clone of the Sales
  Report's head, and it hides a Tag No of `N` (`PurcReport.xml:1149`). The web's print form is generated from that file. The
  lab desktop's `PurcReport.RPT` is the 2019 file (7 Nov 2019), with one head row (Tag No | Item Code & Name | Pcs | GrossWt
  | Net Wt | Rate | Tax / Labour | Net Amt) and `N` printed in Tag No. It is an older file, so the lab's picture is not the
  witness (Win(2) RDG3).
- **A long party is cut at its box (G398b; decided by the Mac, 1 Jan 2027).** SaleReport, SaleRtnReport and PurcReport
  print AC_NAME in Section4 Field7 at L2280, W4200, Arial 10 bold, CanGrow False (`SaleReport.xml:1033`). The web printed a party
  too long for it in smaller letters (U399), down to a tiny font (`P1 SHREE MAHALAXMI JEWELLERS AND ORNAMENTS TRADING`,
  `W13-sr-print-web.png`); the desktop cuts its end (`... JEWELLERS AND O`, `W1-sr-print-desk.png`). It is now cut at the box
  with whole letters at its own size, measured with Arial's own widths (`desktopPaper.ts` `textWidth`), so the cut falls where
  the desktop's does, within a letter (`... JEWELLERS AND`); `docs/tools/rpt_print_forms.py` marks the three fields (`CUT`),
  and the book names of the ledger halves (U411) are measured the same way. The other names of U399 still print smaller.
- **Bill Wise Adjust: Total Adv. blank on an Order Cancel line (G501).** OrdAdjBillWise prints `{SL_DATA.TOT_AMT}` on each
  adjustment line (`OrdAdjBillWise.xml:725` Field9, L6960, no suppress). A sales bill line prints the bill's total; an Order
  Cancel line (book 081) has no SL_DATA row, the field is NULL and the desktop leaves it blank
  (`Q-order-bill-wise-adjust-viewer-desk.png`). The web turned the NULL into 0 and printed `0.00`; `web/apps/api/src/modules/reports/rpAll/orderQuery.ts` now
  keeps it NULL, as it does for ORD_AMT.
- **A tag number or a HUID prints whole (G397; WEB-CHANGE, decided by the Mac, 1 Jan 2027).** On the desktop a field that
  cannot grow is cut at its box, and the web printed a text too wide for its box in smaller letters up to the next column
  (U399), reckoned from an estimate that left it a little too wide: on Approval Panding the tag ran into the Design
  (`AprPan.xml:1070` Field12 TAG_NO L2055 W945, Arial 9; Field11 DESIGN_NO at L2985; `ORG100009VD1`,
  `Z20-aprp-print-web.png`). A cut tag would be the number of another tag, and the clerk looks for pieces with these lists, so
  every tag number and HUID of the Crystal prints stands whole in its own box, in smaller letters measured with Arial's own
  widths (`desktopPaper.ts` `textWidth`) until it fits, and at 6 pt on a second line of the box when it does not fit even there
  (`ORG100009` prints at 8.2 pt on AprInOut). Where the file lets the box overlap the next column (AprPan's Tag No ends at
  L3000, its Design starts at L2985), the number also stops 90 twips (6 px) short of it, so the eye sees two values
  (decided by the Mac, 1 Jan 2027; the other fields keep U399's 30): 7.4 pt on AprPan
  (`orchestration/compare/evidence/G397/`, A4 before and after). A next text 90 twips or more behind the box changes nothing.
  On SaleReport, SaleRtnReport and PurcReport the Item column starts where the Tag No box ends (L1320), so the room is 1110
  twips: `ORG100009` (1011) prints at its own size, `ORG1000099` (1111) at 8.9 pt. SalesWithOrder, CounterSale (the next text
  45 twips past the box) and AprPartyWise (the next text inside the box) print a ten-letter tag smaller too, about 7.8 pt.
  `docs/tools/rpt_print_forms.py` marks these fields (`~`):
  the Tag No of SaleReport, SaleRtnReport, PurcReport, SalesWithOrder, CounterSale, AprPartyWise, AprInOut, AprPan, TagStkRpt,
  CntrTagStkRpt and TagHuIdRpt, and the four HUIDs of TagHuIdRpt. A long tag ran on over the next column on SalesWithOrder,
  CounterSale, AprInOut, AprPan and TagHuIdRpt; the HUIDs fit. The voucher bills put the tag in a table cell, which wraps and
  cuts nothing; the order prints print no tag.
- **Party Purchase beside Party Summ (1 Jan 2027, not a fault).** The eye list set `W13-ps-print-web.png` beside
  `Q-purch2-party-purc-viewer-desk.png`. The web picture is Party Summ (AcPurcSummRpt, whose lines are hidden, U442) taken
  before U477 / U478, when the voucher line still printed the party after the book; the desktop picture is Party Purc
  (AcPurcRpt). On today's main the Party Summ line prints the book alone with its Pcs visible (`W14-ps-print-web.png`), and
  AcPurcRpt prints the voucher band, then its item line `OG OLD GOLD` with its rule, as the desktop (Ledger → Ac Purc,
  `W14-lpR-print-web.png`; Purchase Report → Party Purc draws the same file's `vhead` and `line` bands, `web/apps/api/src/modules/reports/rpAll/printForms.ts`).

## Tag Opening and Only Tag Entry (WP-M2)

- **Removing a tag row.** The desktop's Ctrl+D removes a grid row at once: it checks the tag was not issued by another
  voucher ("You Cant Delete This Tag Because Tag Use in Book = … And VchNo = … Transection....") and writes that row's
  DELETE_DATA immediately, before the voucher is saved (`TR_TAG_OPBL.cs:7675-7703`). The web removes the row in the
  grid and does both inside the save that drops it, in the same transaction, so an unsaved removal leaves no audit row.
- **Stone grid.** MSG_IDTL is shown for the current tag row (the row whose cell last had focus), as the desktop shows
  the stones of the current row. Its arithmetic is the desktop's CommPassTotal_Idtl (`TR_TAG_OPBL.cs:4704-4957`,
  `@datacare/core` `tagStoneRow` / `tagStoneTotals`), run when a stone cell is left, after a stone row is removed and
  when the tag's LsWt or KrOthWt is left; the COL_MAST TAG_IDTL rows decide its column-dependent branches as on the
  desktop. One deliberate difference: the registration-only branches (MotiPs / MotiWt for XX000XXXX, `:4711-4721`;
  XX000XXXX, `:4839-4842`) are not ported.
- **Auto save / row print.** With TAG_VCH_AUTO_SAVE the desktop's TempSave keeps a temporary copy of the voucher after
  each row (`TR_TAG_OPBL.cs:9108-9111`); the web saves the voucher itself (a saved voucher is the web's recovery copy),
  and TAG_AUTO_PRINT prints that row's label from the saved voucher.
- **Removing a saved tag row** asks the desktop's question and checks the tag at once, as Ctrl+D does; only its
  DELETE_DATA row waits for the save (see above).
- **Tag numbers.** A blank tag number gets the desktop's PR_CODE + TAG_TYPE + location + five-digit product/type
  serial (`TR_TAG_OPBL.cs:9696-9785`), with TAG_SRNO, PR_CODE, TAG_TYPE and RATE_TYPE saved (`:11066-11070`). The
  setting variants (MsNewTagNo, MsTagRpt, MsRendomTag, MsVbImport, MsLastYearTagSires) are not ported. The tag id
  (VCH_SRNO) is the web's SRNO_MAST counter (the row with a blank TAG_NO).
- **Tag numbers: the last serial, and never one number for two tags (B364).** As on the desktop, the last serial is read
  from BAR_DETL in a company of blank type or P, so the number of a tag that was taken off its voucher is given again, and
  from SRNO_MAST in a company of another type, where that number stays used (`TR_TAG_OPBL.cs:9543-9559`,
  `TR_PURC.cs:10845-10858`; the Sales Return reads SRNO_MAST for P too, `TR_SALE_RTN.cs:4600-4607`). Two differences:
  - Two vouchers that are open at the same time show the same next number, and the desktop saves both tags with it. The web
    gives the second one the next free number at the save, on Tag Opening, Only Tag Entry and Purchase.
  - The desktop cuts the SRNO_MAST number after its third character and so counts the location number as part of the serial:
    outside location 00 every next number is a digit longer. The web counts what follows the location number.
- **SRNO_MAST per tag (B235).** Each saved tag gets the desktop's SRNO_MAST row, the row of the same TAG_SRNO + TAG_NO
  deleted first (NextDm `TR_TAG_OPBL.cs:10941-10953`): TAG_SRNO is the row's serial when the row has an SF_NO, else
  Mid(VCH_SRNO, 7, 6) as for Purchase (see the Purchase tag grid above); the delete removes each tag's row by TAG_NO +
  VCH_SRNO (`:11225`). A grid row without a tag number writes none, because that shape is the counter's.
- **Typed voucher number.** A new voucher is saved under the number typed in Vch No, refused when shorter than two
  characters, and moved to the next number with the desktop's message when another voucher has it
  (`TR_TAG_OPBL.cs:10748-10753`, `:10823-10835`, `:10887`). Only digits name a voucher on the web; other text takes the
  next number.
- **Row label print without auto save.** TagLastRowPrint copies the row from BAR_DETL (`TR_TAG_OPBL.cs:9189-9190`),
  so on the desktop it prints only a row that is already saved. The web does the same: with TAG_AUTO_PRINT on and
  TAG_VCH_AUTO_SAVE off, Enter on the last cell prints the row of an opened voucher and nothing for a new one.
- **Empty grid (U100).** The desktop saves a Tag Opening with no tag row without a message: it deletes the BAR_DATA,
  BAR_DETL and BAR_IDTL rows of the number, writes none and clears the form (`TR_TAG_OPBL.cs:10735-10990`,
  `:11236-11340`); its only refusal about the stock item is "Stock item code Insert First..." on Only Tag Entry
  (`:10813-10819`). The web refuses a save with no tag line ("tag opening requires at least one tag line"): a save of
  nothing would erase a saved voucher's tags without the delete audit. There is no desktop text to copy.

### Tag Opening: numbering the tags again (C5, TOP-088)

`BtnTagReNumber_Click` (`TR_TAG_OPBL.cs:13085-13148`) gives the tags of an opening from before the year new numbers, once, and
keeps the old number in SF_NO. The web has it as `Tag Re Number` on an opened voucher
(`web/apps/api/src/modules/stock/tagOpeningRenumber.ts`), with these differences:

- **A tag that has left the opening.** The desktop changes the opening only, so a sale, approval or order keeps a number no
  tag has, and the stock of both numbers is wrong. The web refuses the whole voucher and names the first such tag.
- **The series.** The desktop counts every row on from the series of the first row's product (`:13123-13144`), so a row of
  another product can get a number that exists. The web takes the next number of each row's own product, as the save does.
- **At once, with the pictures.** The desktop fills the grid and waits for Save, and has a second button for the pictures. The web
  changes the saved voucher in one step; the pictures move with their tags. Changes still on the screen are saved first.
- **The list of new and old numbers** opens on the screen; its Print, under the print right, opens the list as
  `TagReNumberVch.rpt` places it (U358). The desktop opens the print at once, from a button the support strip shows.
- **Left out:** stones from last year, tags from stock, and deleting a voucher whose tag is sold (`:13996-14417`). They are tools of
  the support staff, and the last one loses stock.

### Main row, Enter order and L Type (WP-M2G, U227)

- **Column order.** The grid's main row follows the desktop's column order (`MSG_CLEAR`, `TR_TAG_OPBL.cs:5060-5230`):
  Item, Tag No, Ctr, Design, Size, HuId, Pcs, Gross, Ls Wt, Net, LCode, Touch%, Fine, Lbr%, LType, LbrRate, LbrAmt,
  OthAmt, PrCost, MRP, Image, KrCod, and Enter walks it in that order, from the item cell, to a new row's item cell after the
  last one. The other columns (OrdNo, Style, Color, BagWt, the karigar weights, Ght%, GhtWt, West%, ItRate, ItAmt, TagCost,
  the margins, MainMrp, Remark) stand at their desktop place when the company's setup shows them. The company's column
  setup (`COL_MAST`, BOOK_NAME `TAG_DETL`) hides a column whose YES_NO is N and renames one by COL_NEW_NAME
  (`:5385-5400`); the Enter order skips a hidden cell (`MSG_EnterCell`, `:5657-5675`), and the Item cell is never hidden.
  A column the installer or the company hides is not on the screen, as on the desktop; its stored value is kept on an
  edit (C10). Differences: Fine is worked out and takes no cursor; the
  picture has its own panel beside the Image cell.
- **L Type.** A new row starts with the company's labour type, `CO_SET.LBR_TYPE`, `G` when it is blank
  (`CommPassAdd`, `:5555`; the item pick, `:8174`), and an item pick sets `P` for a piece-rated item. A row made before
  the company setup arrives takes it when it does. A reopened voucher keeps the type it was saved with, blank included.
- **Stone grid hand-off.** Enter on GrWt moves the cursor to the first cell of the row's stone grid, and Esc there, or
  Enter on an empty stone ItCode, returns it to the cell after GrWt (`:8909-8990`, `:4331-4340`, `:11440-11463`). A
  gross of zero keeps the cursor, unless the item is piece-rated (`:8781-8785`).
- **Labour code (LCode).** A code found in the labour master fills the cell its category names and works the row out
  (`:8993-9062`): 01 LbrRate, 02 Lbr%, 03 LbrAmt, 04 West%, 05 Ght%, 06 type K with LbrRate, 07 Mrp. With a code on the row
  West%, Lbr%, LbrRate, LbrAmt and Mrp take no typing (`MSG_EnterCell`, `:5754-5764`), and, as on the desktop, they
  remain stops of the Enter walk. A code that is being typed does not lock them until it is picked.
- **Item help.** Enter on an item cell that holds no known code opens the item help over the Item Type's items by name,
  ItemName, ItCode and Group (`:8101-8118`), the voucher grids' help; the type-ahead under the box stays a short list by
  code.
- **Save.** The button is named `Save` before and after the first save, as the desktop's (`BtnSave`); it was "Load
  Opening Stock" and "Update Opening".
- **Item of a saved tag.** It changes only within its group, the first two characters of the code (NextDm
  `TR_TAG_OPBL.cs:8015-8053`). The desktop's F1 help says the refusal once and then takes the picked item all the same
  (`:8024-8036`); the web refuses it there too. A tag that another voucher issued keeps its number.
- **Ghat weight in the fine.** The fine always counts GhtWt. The desktop leaves the fine as it was when Ght% changes
  after Touch was left, until a weight or touch cell is left again.
- **Saved date behind the lock (TOP-065).** The desktop looks at the date on the screen only (`:10583-10587`), so a voucher
  of a locked month can be moved out of it; the web also refuses when the saved date is locked, as on every other voucher.
- **Delete and stone stock.** The desktop's delete leaves the voucher's `DM_DATA` rows behind until Data Refresh rebuilds
  them (`:11220-11234`); the web removes them with the voucher.
- **Esc (TOP-085).** Esc closes the form while its rows are as they were opened. The desktop compares the totals of the grid
  only (`:11247-11250`), so there an item without a weight is lost; the web counts it as a change.

## Tag Cancel, Stock Adjust and Tag Opening follow-up (WP-M2F)

- **Vch No (U228).** The box is read-only as on the desktop (`TR_TAG_CAN.cs:1509`, `:4676`). Enter on a number runs
  DISPLAY_DATA (`:5667-5688`); the web knows the book's vouchers from the list it already read, so a number with no
  voucher goes to Vch Date with no request (`:4906-4910`), and Enter in the date goes to TagNo of row 1
  (`:5707-5719`). F1 opens the shared modal help with VchNo, VchDate, PartyName, VchDesc and User (`:5475-5504`).
  The `<`, `>` and Load buttons stay as the web's mouse paths.
- **After Save or Update (U229).** The form clears to the next voucher and opens the print choice
  (`TR_TAG_CAN.cs:5296-5306`, `:5386-5440`); the web also writes `Saved voucher NNNNN` (or the renumber notice) under
  the title, where it is seen at 1366x768, because the desktop's own confirmation is the cleared form. Tag Transfer
  clears too but has no print choice (it has no bill on the web). The Print button of an opened voucher stays.
- **Column setup (U230).** Both grids (and Tag Transfer) read COL_MAST `TAG_CAN_DETL` through the voucher list
  answer (`columns`): `YES_NO = 'N'` hides a column and `COL_NEW_NAME` renames its header (`:2710-2728`). Cells keep
  the desktop caption in their accessible names. A company with no rows shows every column; the demo company carries no
  rows, so the walk Size, Sign, Pcs, GrWt needs the lab company's three rows (BagWt, Ght%, GhtWt = N) added through
  Column Settings.
- **Cell helps (U231).** A blank or unknown ItCode opens the item help (`:4191-4228`); a typed Counter not in
  `TABLE_MAST` opens the location's counter help CounterL / CodeL (`:4229-4258`); a typed tag with no stock opens the
  stocked-tag help (`:3866-3935`), and so does Enter on a blank TagNo in Tag Cancel (U384); the box `Duplicate Tag No`
  (`:3933`) leaves the cursor in TagNo (U381). The web draws the refusal as a box under the title instead of a modal MsgBox.
- **Loose rows in Stock Adjust (U382, U383).** The desktop's stocked-tag help also lists stock without a tag, under the
  number `N`, and such a row can be picked into a line; a reopened loose line shows `N` in TagNo, and saving it again says
  " N This TagNo Has No Tag Id..." once per line and then saves. `N` is the desktop's own mark for "no tag"
  (`TR_TAG_CAN.cs:2828`), not a tag. The web's help lists tags only, a loose line has a blank TagNo, and the save is quiet;
  the saved rows are the same.
- **Page wording (U233).** The Tag Cancel / Stock Adjust page shows the title and the form only.

## Sales Return header and print (WP-T2)

- **Print Menu.** After a save the desktop clears the form and opens `MS_PRINT` (Original, Duplicate, Triplicate;
  View, Print, Exit, the cursor on Exit as `PRINT_FORM_BTN` is installed; `TR_SALE_RTN.cs:13612-13616`, `:15170-15266`,
  `MS_PRINT.cs:283-342`, `:398-411`). The web shows the same
  window in the centre of the screen; Print and View open the credit note (`GET /sales-returns/:vchNo/print`, `copy=O/D/T`) in a new
  window and the browser prints it, since the server has no local printer. Duplicate is ticked when `CO_SET.DUP_PRINT`
  is `Y`, as `MsSlDupPrint` does.
- **Returns saved before WP-T2.** Web returns saved before B04 kept their value in `NET_AMT`/`TOT_AMT` and left
  `RTN_*` at 0. The reopen, the credit note and the voucher list read the sale column when the `RTN_*` one is 0, so
  those vouchers still show their value; the next save of such a voucher writes the desktop shape. Reports that
  select by `RTN_NET_AMT <> 0` (`SaleRtnReport`) see them only after that save.
- **Blank date.** The desktop date box always holds a date (`CLEAR_DATA`, `:9969`). The web box can be cleared; a save
  with a blank or impossible date is refused with SetDate's "Date Not Valid..." instead of being dated by the server.
  B352: every voucher does the same. The desktop's other forms let the box be emptied too; Enter on it fills in today's
  day and month with the year of the open financial year (`DC_Main.cs:1561-1600`, case 1), and a save without that Enter
  fails converting the date, so nothing is saved. The web keeps the Enter, and says "Date Not Valid..." for the save.
- **UPI.** The desktop return has no UPI amount, so the box is shown only when an opened return already holds one
  (SRT-147). That amount stays in `UPI_AMT` and is taken off `RTN_BILL_OS`, as the ledger does.
- **Blank party (U100).** TR_SALE_RTN's save has no party check and, on an empty form, says "Please Insert Item Value
  and try" (`TR_SALE_RTN.cs:12398-12405`); its party box opens the help on a blank code, so the desktop cannot reach a
  save without one. The server cannot rely on the box, so a bill that has a value and no party is refused with "Please
  Insert Party and try", the text Sales and Purchase use for it (`TR_SALE.cs:15076-15081`), after the item-value check.

- **Refusals the desktop raises at the cell (U100, WP-M1).** Tag Opening says "Duplicate Entry" when a picked manufacturing
  line (Mfg No and Mfg Srno) is already on another row and clears the row (`TR_TAG_OPBL.cs:8196` NextDm, :8305 main); the web
  has no per-cell pick, so the save refuses the same pair on two rows with the same text. Sales says "Please Select Item
  Code In Row N and Try......" for a row with a weight, rate or MRP and no item code (`TR_SALE.cs:14848-14852` NextDm);
  the server numbers the rows it receives, so N is the position among the rows the page sends (it sends every non-empty
  row, so a spare empty row above would shift it). The check runs before the party check, as the desktop's does.

## Sales Return exchange, tags and postings (WP-T2G)

- **Items given and the Payment / Received grid (G202).** The web form has the desktop's top grid ("Items Given":
  TagNo, ItCode, ItName, Design, Size, HmId, Pcs, GrWt, OthWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt)
  above the "Returned Items" grid, and the totals grid with its Payment and Received columns, Ac Cr Amt and Ac Dr Amt
  (`TR_SALE_RTN.cs:5867-6050`, `:15820-15933`). The figures are BILL_TOTAL's (`:16381-16429`, core
  `saleReturnSettlement`, the function the writer posts). The web keeps its tender boxes below the grid; they go to the
  active column. Columns the Lite screen hides (Touch, West%, Ght%, Fine, Lbr%, Mrp, the karigar block) are not shown;
  a picked tag still carries them. A typed NetAmt
  gives the labour back (`:6982-7090`, SRT-130), with two differences, so that the row reopens as it was saved. A row left
  without labour has no labour rate. A K rate is worked per kg: the desktop divides by 1000 on this path (`:7051`, and
  `:5024` in the returned items) where `:4936` in the same form and `TR_SALE.cs:11043` multiply. The typed LbrAmt stays on
  the desktop; it is LBR_RATE that becomes 0, or a tiny figure when labour rates keep decimals, and in that second case a
  later pass over the row works LbrAmt from the rate again (`:6862`), which can reduce the amount.
- **Tag of an item given.** The TagNo cell lists the location's tags in stock (`available-tags`, the desktop tag help of
  `:8842`). A tag that exists only in the web's TAG_STOCK has no desktop stock and is refused at save. A tag given twice
  on one voucher is "Duplicate Tag No" (`:9313`). The karigar block of a tagged item given is the tag's (KR_NET_WT,
  KR_TOUCH, KR_FINE, as a sale line copies it); a typed item given has CommPassTotal's: KrNwt = GrWt and, with no karigar
  touch, KrFine = KrNwt (`:6687`, `:6758-6784`).
- **LType with a blank company labour type.** A new row of the items-given grid takes `CO_SET.LBR_TYPE`. When it is
  blank both hold 'G': the desktop sets it when the company opens (`MS_OPNCOMP.cs:745-748`, SRT-089).
- **No bill discount.** The desktop return has no discount row and saves `DISC_PRC` and `DISC_AMT` 0
  (`:12627-12631`). The web form has no Discount box and the API refuses a discount ("A sales return has no bill
  discount: TR_SALE_RTN saves DISC_AMT 0"), so an exchange's tax is always on the Payment net.
- **UPI on either side.** The desktop has no UPI column on the return, and a new return offers none. The UPI amount of an
  older web return is kept in `UPI_AMT` on the active side and posted as a web-only pair in the reserved key band (60/61 refunded, 62/63 received), taken off the outstanding
  like the other tenders.
- **The day book's GST row (SRT-220).** SaleReturn_RojMel names the literal account `00085` (`Ac_Rojmel.cs:608`), and so
  does the web. A company created on the web has that account under the code `GST`, so its row names `GST`; a company with
  neither gets the tax code's own account (`web/apps/api/src/modules/sales/saleReturnDayBook.ts`).
- **An imported line without a karigar fine (SRT-097).** The bill import takes the sold line's karigar touch, wastage and
  fine as the returned line's (`:16464-16470`), and so does the web when there is a karigar fine. A sold line can have
  KR_FINE 0 while the sale took its ITM_FINE out of the fine stock (Sale_Stk, `Ac_Stock.cs:108`; the stock report reads
  ITM_FINE going out and KR_FINE coming in, `RP_STOCK.cs:2896`). Only then the web takes the sale's own touch, wastage and
  ITM_FINE. The desktop has other ways to a fine: the F1 pick of a single sold line copies ITM_FINE (`:3929`), and leaving
  a cell of a row without touch and wastage sets the fine to net + ghat (`:4838`). Measured on the live desktop (Win(2)
  question 41, 26 December 2026): a whole-bill import saved untouched puts the sold fine back as 0, while the F1 pick and the
  walk through the cells restore it. The first is a desktop fault and is not copied; the web restores the fine in every case.
- **A NetAmt typed on a K line (SRT-117, SRT-130).** The labour takes the difference and its rate is worked per kg, so net 10
  and labour 500 give LbrRate 50,000. The desktop divides by 1000 here (`:5024`, `:7051`) where it multiplies elsewhere
  (`:4936`): measured, it shows and saves LbrRate 0, and 50,000 once ItRate is left again; the amount is 500 both times (Win(2)
  question 42). A desktop fault, not copied, in the received and the given grid.
- **Untaxed interstate returns reopen.** A reopened return takes its inter-state flag from the stored `AC_GST_TYPE`, so
  an exchange the customer paid (no IGST) can be edited.
- **Tags taken back (B214).** As on the desktop, every line taken back gets an id of its own when it is added or
  imported (`TR_SALE_RTN.cs:3801`, `:16644`), kept by a reopened line (`:10419`), and a BAR_DETL row ENTRY_TYPE 'P'
  with that id (`:13895-14229`), which SL_DETL_RTN and MAIN_STOCK carry too; BAR_DATA is written once (`:13073`). A sold
  tag that comes back is a new instance of its number, so the sold instance stays sold. Differences: the id is the web's
  location tag counter (SRNO_MAST, as for Tag Opening), not the desktop's number made of the company, location, year
  digit, month, day, hour, minute and row serial; the web numbers a new tag at save, so a blank TagNo cell means "make a
  new tag" (the desktop fills the cell when the item is chosen, `:4596-4604`) and 'N' is the loose marker, saved with its
  BAR_DETL 'N' row as an imported or reopened loose row is; the desktop's third state, a TagNo cell cleared by hand
  (SL_DETL_RTN 'N' without a BAR_DETL row, `:14323-14330`), has no web equivalent. The new tag number is always PR_CODE + IT_TYPE + the next
  five-digit serial of the product and tag type (`:4680-4722`), read from SRNO_MAST when the company has a CO_TYPE
  (`:4672-4678`, B364); the desktop's other branches of NewTagNo are not built: a repeated tag number when the company
  setting MsTagRpt is 'Y' (RepitTagNo, `:4668-4670`) and the four-digit serial of an imported data set (MsVbImport,
  `:4690`). The Lite run on Win(2) (046/00003) gave ORG00001, as the web does.
- **A sold tag comes back once (SRT-170).** As on the desktop, a tag is taken back with its bill or without one, whatever
  year or party it was sold in (`:3870-3890` limits only the F1 list). The desktop checks nothing else and also takes a tag
  that is in stock already or came back before, which puts one piece in stock twice; the web refuses those ("tag is not
  currently sold or was already returned"). A tag that is a line of the chosen bill must be out of stock and on no other
  return of that sale. Without its bill the number stands for the piece: none of that number may be in stock, and the last
  thing that happened to it must be a retail sale of the item. A number the company never moved (sold before its data
  starts) is taken. A bill whose piece came back without naming it is not deleted, as in [Linked returns](#linked-returns-wp-fx15)
  (`web/apps/api/src/modules/sales/saleReturnTagCheck.ts`).
- **One line of the bill, F1 or a typed tag (B261).** As on the desktop, F1 in the blank item cell of the Returned Items
  grid with the original bill chosen lists the bill's lines whose tag is on no return of it, with TagNo, ItName, gross,
  net, rate and labour rate, and the pick fills the row from its sale line, with the sale's own touch, wastage and fine
  (NextDm `TR_SALE_RTN.cs:3872-3966`). The Tag cell is plain text, as on the desktop
  (`:4449-4452`, `:4546-4556`); with the bill chosen, a typed tag that is an unreturned line of that bill also fills from the
  sale line, so a typed sold tag is never taken back at rate 0 (WIN2-WORKFLOW-1 W1-05). The list is the
  `remaining` answer of the existing Import route (`GET /sales-returns/import?remaining=1`), no new route.
- **A saved return is edited in its form.** The desktop edits a saved return by reopening it into the one form and
  saving it again, which deletes and rewrites every row, the tags and the items given included (`TR_SALE_RTN.cs:12500`,
  `:13014-13022`); the web form's Open and save does the same (`PUT /sales-returns/:vchNo`). The web's Saved
  metadata panel and its numeric profile, which change single fields without rewriting the voucher, leave a return with
  tag rows (every web return since B214) or items given (G202) to the form and say so.
- **An exchange on a Credit Note (346) (D11).** SAME, decided by the Mac, 1 Jan 2027. The desktop's BILL_TOTAL
  (`unified/src/csharp_nextdm/DataCareNext/TR_SALE_RTN.cs:16255-16277`) takes the net as return less new piece and works
  the tax, 3 % of the net, only when the net falls on the Payment side (the shop pays). When the customer pays the
  difference the tax is 0. Neither the new piece nor the return has a tax of its own. Win(2) D11 (November 2023 on the lab
  desktop):
  - New 10 g 60,000, return 4 g 24,000: tax 0, TAX_DATA `NET_AMT` 24,000 with tax 0, no tax legs.
  - New 4 g 24,000, return 10 g 60,000: tax 1,080 on the net of 36,000, TAX_DATA `NET_AMT` 60,000 with CGST 540 and SGST
    540, total 37,080, tax legs party Cr 1,080 / 00085 Dr 1,080.
  - The new piece is in no outward section of Gstr 1 and not in HSN: book 346's `MAIN_BOOK` is `SALES RETURNE`
    (`RP_GST.cs:2664-2718`).

  The web does the same for the same two kinds (Win(3), #751, `web/apps/web/test/features/modules/salesReturnKasar.mjs`).
  Customer pays (new 60,100, return 60,000): tax 0, and TAX_DATA `NET_AMT` 60,000 with tax 0, as the web stores it. Shop
  pays 36,000: tax and total as on the desktop. The new piece is treated the same. The one difference is B433: the web's HSN
  takes the 1,080 off too, where the desktop's reads 0. In plain words: a new piece given on a credit note carries no GST of
  its own; under GST, enter a credit note and a new bill.
  **U502 (WEB-CHANGE, decided by the Mac, 1 Jan 2027):** the form says so in one quiet line beside the tax box while a new piece
  stands on a tax book (`BOOK_TYPE` T); it blocks nothing and changes no figure.

## Sales Return entry (WP-FX3)

The Receive Item grid has the desktop's columns, arithmetic and stones (core `saleReturnGrid.ts`, CommPassTotal_Pr
`TR_SALE_RTN.cs:4770-5117`). What stays different:

- **Import button (SRT-228).** Import does what Enter on the bill number does: it brings the party and asks "All Sales Tag
  In This Voucher Import?" (`:16429`). The lines not yet returned are the F1 list of RecCode, as on the desktop.
- **Esc on the form (SRT-075).** The desktop compares the totals of the given items and the Kasar (`:15038-15040`). The web
  counts the received lines too, so Esc never drops a typed row.
- **Hallmark numbers on an import (SRT-231).** Each returned line gets the HmId 2 to 4 and the hallmark weights of its own
  sale line. The desktop copies those of the bill's first line to every line (`:16508-16517`), which puts the number of
  one piece on another.
- **A returned tag that was sold again (SRT-243).** Edit and Delete are refused with the tag number. The desktop removes
  the return's rows, which leaves the later sale without the tag it sold.
- **Hidden columns keep their values.** A column COL_MAST hides is not drawn, and its stored value is kept when the row is
  edited. The full grid button shows the hidden ones.
- **A tax amount typed over (SRT-136)** is kept with the voucher when it is reopened and saved again, while the net and the
  rate are the same. It is refused on a voucher without a tax, since its legs need the tax's account.
- **An unknown voucher number (SRT-238)** starts a new entry, as on the desktop, with the next free number in the box.
- **Save is never locked (SRT-266),** so the desktop's double-click on the narration, which unlocks it (`:16794-16797`),
  has no use.
- **Returns saved before WP-FX3** are not changed. They reopen with the labour type and amounts they were saved with. Their
  old `BILL_NO` stays until they are saved again.

## Ledger Report, Stock Report and Tag Stock (WP-R1)

**Ledger Report (`RP_LEDR`).**

- _Summary window._ No difference: the desktop's account summary reads neither date box. It sums every leg dated up to
  today (`MsSysDate`), or with "Opning Balance" those before the session year's opening date (`RP_LEDR.cs:6408`,
  `:6417`, `:6426`), and so does the web, with today read as the shop's day in the business time zone (B37). The From
  and To boxes, which open on the year opening and today (`:4595-4596`, from `GET /reports/account-ledger/defaults`),
  belong to the Ledger Detail and Voucher Summary views.
- _Run with an account (U487)._ The Report box and Run are the web's own. On Account Summary, Run with an account chosen
  opens that account for the dates on the screen (Ledger Detail, or Voucher Summary with "Vch Summ"), as Enter in the
  desktop's Ac Code box does (`:8069-8132`); without one it lists all accounts. Choosing Account Summary empties the box.
- _Back from a voucher (U342)._ The desktop's form stays open under the voucher and is filled again when that closes
  (`:6381-6401`). The web leaves the page, so it keeps the party, dates, view and search in memory and shows them when the operator
  comes back through Exit or the browser's Back; Ledger Report from the menu starts afresh (`ledgerReturn.ts`).
- _Voucher zoom._ Double click on a row opens its voucher where the web screen can open a voucher by number
  (`?vchNo=&coBook=`, Fine Jv `?vch=&book=`): Sales, Sales Return, Purchase, Purchase Return, Purchase HM, Fine Jv and
  Tag Transfer, and since WP-S2 Cash Received, Cash Payment, Bank Received, Bank Payment (the web company's Receipt and
  Payment books too), Contra, Wh Sales, Rate Cut and Order Cancel (`:10746-10815`). Bank Received and Bank Payment are
  the receipt and payment screens in bank mode (`?mode=BANK`), and the View right checked is that screen's, as when its
  menu opens it. The opened screen shows the voucher and puts the cursor in the date, as the form's _Activated does
  (`TR_CASH.cs:3384-3392`). Other families open nothing and say nothing (G110). Enter on a focused row does the same, a keyboard
  addition: the desktop's drill-down grids answer F1 only (the voucher description of an LD ADJUST row,
  `:11733-11780`), and a screen's controls must be reachable by keyboard (engineering-standards section 6). The web
  refuses when the user has no rights row at all for the target menu, where the desktop refuses only an explicit
  `FRM_VIEW = N` (`:10647-10651`): the fail-closed decision of the shared zoom handler (WP-15, `voucherZoom.ts`), which
  Tag Stock and HUID have used since. The desktop text "This Is a Opening Ledger Voucher You Cant Zoom ...." (`:10665`) belongs to a test,
  `Len(vch) < "00000"`, that can never be true, so it is not ported; the Op Balance row simply opens nothing.
- _Main (RLD-053)._ The button prints the balances up to To of every account that shares the Main Account code of the
  opened account, under "MAIN ACCOUNT WISE SUMMERY AS ON" (`:11648-11718`). The desktop hands the rows to
  `MainAcSumm.RPT`, which is on none of its installations we hold, so the web page has the columns of its sister
  `AcSummLdr`, which reads the same LEDR_AC_DATA rows (verify: K04).
- _Not offered in Lite._ Balance Type (a box with the one item `Dr`), Half Month Show and the OP_LDR opening-ledger
  union belong to Debit Ageing, which the desktop hides in Lite and Basic (`:4587-4589`); the web hides it the same
  way (N255), so the three have no screen to sit on. The Gold Col Show box appears for silver companies only
  (`CO_MAST.METAL_TYPE`, `:4555-4558`).
- _Remark and voucher identity._ The desktop picks the first remark of the book and number with no year (`:6894`,
  `:7178-7181`) because it opens one year's database; its Voucher Summary groups by book name, book, number and entry
  time (`:7716`). The web reads every year of one database, so a voucher is also told apart by its year: the same book
  and number in another year is another row with its own first remark, and the first remark is taken within the
  voucher's own year and location.
- _Date column._ Detail and Voucher Summary show the date part of `ENTRY_TIME`, as the desktop does (`:7097`, `:7915`;
  RLD-036); the period filter goes by the voucher date.
- _Closing tiles._ The four tiles over the grid are a web addition; they read the size with Cr or Dr, as the grid's
  Cr/Dr columns do (`:7038-7042`).

**Tag Stock (`RP_TAG`).**

- _Counter print_ (`BtnDelete_Click`, `:3254-3330`). The question text, the two templates and the title are the
  desktop's, and the layout is read from the templates themselves (`extraction_output/rpt_xml/CntrTagStkRpt.xml`,
  `CntrTagSumRpt.xml`): groups counter, product, item and TagNo, each ascending (`:229-238`); the tag line (Section8)
  is suppressed in the summary (`:675`); the item footer (Section10, Item Pcs, Gross, Net, no label) prints in neither, its
  Area9 being "Hide (Drill-Down OK)" (`:736`, `:794`, G204); the
  product footer (Section13) is suppressed in the summary, whose product line carries the four sums instead
  (Section4); the counter footer (Section11) has no label. Drawn from the files since U429. Offered for Tag Wise, like Summ.
- _Print right._ The desktop tests `UserPrint` in the Excel button only (`RP_TAG.cs:3257`); its Print (`:8578`), Summ
  (`:8755`) and Counter (`:3267`) buttons test nothing. The web checks the right on the server for every print route
  (engineering-standards section 8), so Print, Summ and Counter all need it, as Print and Summ have since WP-15: a user
  without the Print right cannot print the Counter, which the desktop would let through.
- _Checks._ Zero Tag Id (`:10169-10185`) and Tag Less 2 Time (`:3154-3262`) sit in the desktop's difference panel, which
  a double click on the bottom panel reveals (`:9650-9660`); the web has a Checks button, with the panel's other checks
  since WP-FX16 (`:9875-10110`). "Present Sl And Stock Both" is not offered: its click only clears the other boxes and
  lists nothing (`:9859-9869`). A row that fits both arms of the Zero Tag Id query is listed twice and counted twice in
  the footer, as the desktop's UNION ALL does (`:10180`). Tag Wt And Sl Wt Diff, and Duplicat Tag over the Stock or Mrp
  list, compare the tags of the list on screen, as the desktop does.
- _Tag Stock repairs (WP-FX16)._ Adjust (`:9746-9857`) and F1 in TagNo (`:10669-10692`) change stored vouchers. The
  desktop gives every wrong row the tag id of the last entry it reads, reads no company year, and deletes the line of a
  Tag Cancel voucher whose tag has no entry; two entries of one number, or a line of another year, then get a wrong id.
  The web changes a row only when one entry can be the right one, changes the voucher line and its stock row together,
  and lists every tag it left with the reason. No line is deleted. Adjust asks once before it starts and names the number of tags;
  both need the form's Edit right, which the desktop does not test.
- _Sort by a column heading (WP-FX16)._ Tag Stock and HuId Report sort by a click, ascending then descending; the Excel and
  CSV files follow the screen, and Print keeps its template's own order, as Crystal does. The rest of the DevExpress
  grid (dragging, filtering and grouping columns) is not offered.

**Stock Report (`RP_STOCK`).**

- _LC box._ The box shows only with `MsLcBoxShow` (edition E, head office), so it does not arise in Lite
  (`MS_OPNCOMP.cs:1417-1428`).
- _EMP ISU (not ported)._ When `APR_DETL` holds `EMP ISU` rows not yet received (`RP_STOCK.cs:4052`) the desktop's
  Print switches to ItmStkWithGrid over the on-screen grid (`:4052-4106`), and the grid's figures are adjusted for those
  rows and for the EMP ISU / EMP REC movements (`:4907-4995`). No Lite menu writes such rows (the desktop writes them
  from TR_TOUR, TR_TOUR_ORD and TR_TOUR_SALE only), no web writer does, and the Lite Soft importer reads no `APR_DETL`
  (`web/apps/api/src/modules/utilities/dataImportSource.ts`); only a future import from an edition with employee issue
  could bring them. Neither the print switch nor the adjustment is ported: the Stock Report shows the movement figures
  only (G112).
- _Print content (WP-R1H)._ Print builds the dimension's own template from MAIN_STOCK, as `BtnPrint_Click` does
  (`:4015-4246`): GroupStkRpt (Group), ProdStkRpt (Product), TableStkGwtRpt (Counter, with Gross Wt), SafeStkSumm (Safe,
  one total row per `ITEM_MAST.SAFE_NAME`) and ItemStkRpt (Item, Size, Design, Trading), with the group, sort and suppress
  definitions, the piece-rate footers (Section17 / Section18 when `RATE_TYPE = 'P'`) and the Op / In / Out / Cl formulas
  read from `extraction_output/rpt_xml/<template>.xml` (`web/apps/api/src/modules/reports/stockReport/print.ts`). The rows
  are the desktop's own record selection (`:4121-4165`). The page has the file's columns in their order (Code and
  Item Name last, but first on the counter print), its lines and colours; a zero prints `-`, but 0 and
  0.000 in the total of an item group (U389, U390). The Safe print is always SafeStkSumm: the question "Safe Wise Summ Report" is not asked, because
  its No answer opens SafeStkRpt (`:4170-4212`), which has no template file in the install (owner question).

**Hidden items (RST-052).** Under a group, product, safe, counter or design line the drill-down also lists the vouchers of
items marked "not displayed in stock", on the desktop (`RP_STOCK.cs:2896-2957`) as on the web, so it can add up to more than
the figure that was clicked.

**A report button pressed while a report loads.** The desktop runs the query in the button's click handler, with no
background worker and without switching the buttons off, so the next key or click waits in the message queue and runs
afterwards. The web starts the later report at once and shows only the last one pressed; an answer or an error of an earlier
press that arrives late is dropped.

- **Tag Stock Summ page number (1 Jan 2027, not a fault).** TagStkSummRpt and TagStkItemSumRpt print `{@CurPag}` at the right
  end of the title line (`TagStkSummRpt.xml:340`), and so does the web: the number stands in the page's own margin box
  (`@page`, `crystalPage.ts`), which exists on paper and in a PDF only. The Tag Stock prints open as an HTML page in a window
  (`web/apps/api/src/routes/tagStock.ts`), where the screen shows no number and no margin; the eye list's `Z20-tagsy` / `Z20-tagsn` pictures
  are such screens (1366 window), not A4 prints; an A4 PDF of the Summ print carries the `1` (browser case
  `output.summ-grouped`, `orchestration/compare/evidence/G398/after-TagStkSummRpt-page-number-1-a4-794.png`).

## Cash Bank report (WP-R3, B02)

The Cash Bank menu opens RP_CASH_BANK in its "Cash Bank" mode (`MDI_FORM.cs:8941-8950`). The same form is the Scheme
Ledger menu's screen in its scheme mode (`MDI_FORM.cs:9452-9460`); that menu is on the Scheme tab and Lite does not have it
(`web/apps/web/lib/liteMenus.ts`), so only the Cash Bank mode is built. The web keeps the form's boxes, grid columns,
figures and messages: From and To with `SetDate` on Enter (`:4641-4671`), Party Code, which accepts any `AC_MAST` code and
opens the help of the cash, bank, card and loan groups (`02, 03, 19, 21, 22, 23`) for an unknown one (`:3613-3696`), Book
(`:4685-4735`), the Op Balance row, the running balance, the Total row, Print, Excel, Cancel and Exit. The deliberate
differences:

- **Start account.** The desktop opens on `tAcCode.Text = "00001"` (`:3117-3119`). The web opens on `00001` when the
  company has it and otherwise on the first account of the CASH ON HAND group (`AC_GR` 21): a web-provisioned company
  names its cash account by role (code `CASH`, `seedCompany.ts`), not by the desktop's literal code.
- **Start dates.** Both dates start as today's date of the shop (`MsSysDate`, `:3103-3105`), which on the web is the
  business clock's day (WP-X3), not the browser's. The web keeps it inside the session year: a session opened in a past
  year starts on that year's last day, one in a coming year on its first, so the first screen is never a refusal.
- **Period.** `SetDate` completes a typed date and refuses only what is not a date, "Date Not Valid..." or "Month Not
  Valid..." (`DC_Main.cs:1561-1683`). Any two dates are taken, as on the desktop: From after To, or dates of another year,
  list no voucher (RCB-004). The web keeps every year in one database, so it lists the session year's rows and holds the
  opening to that year.
- **Refill.** The desktop fills the grid on load and Cancel, on Party Code and Book Enter and whenever the form is
  activated again (`:3125-3132`; returning from a voucher it opened). The web fills it on load and Cancel, when a
  date is accepted with Enter in To, on Enter in Party Code or Book (an unchanged code too), when a code is chosen
  from its help or typed and left for another box, and when the Book is blanked. The last of these is the shared
  picker's own way of resolving a typed code; the desktop has no handler for the cursor leaving a box, so a Party
  Code that is the account the grid already shows is not read again when the cursor only leaves it. The web has no
  window to return from.
- **Helps.** F1, Enter on a blank Party Code and Enter on a code that is not found open the shared MS_HELP dialog,
  modal over the form, with the whole help query in its ORDER BY (the request `help=Y`). Party Code lists the
  party help's seven columns, AcName, AcCode, Group, Area, Address, City and Mobile, over the cash, bank, card and
  loan accounts (`:3657-3667`); Book lists BookName and Book over the location's books (`:4693-4702`). A pick
  fills the code and the name and reads the grid (`:3688-3690`); Esc closes the help with no pick.
- **Total row.** The desktop writes "Total :" into the last row of the grid: a fresh row when the last row has a party
  name, the last data row itself when that party cell is empty (`:3315-3336`). The web always adds a separate Total
  row, and only when the period has a movement, as the desktop does (an Op Balance row alone gets none).
- **Zero amounts.** The Dr, Cr and Bal cells show a blank for 0 (`DGV_DETL_CellFormatting`, `:3343-3394`, which blanks
  a value whose text is "0"). The web blanks every zero amount, including a zero movement's two cells.
- **Years.** The desktop keeps one database per year, so its Op Balance (`:3160`) is that database's history. The web
  keeps every year in one database: the rows are the session year's (`CO_YEAR`), and the Op Balance is the account's
  history before From across years, with a carried opening copy (book `000`, BAL TRFR) left out so a year's history
  is not counted twice, and the shop's change of it (`OPBL CORR`) counted (`carriedOpening.ts`). With a Book the Op
  Balance is that book's rows of the session year only, as in the year's own database: the carried balance counts for
  book `000` and for no other (B331).
- **Data Type.** The session's Data Type (A or B) narrows the screen's opening and rows as in the desktop's queries
  (`:3160-3162`); All reads every row, and a blank `DATA_TYPE` reads as `A` (`reportDataType.ts`).
- **Print.** BtnPrint_Click prints AcLedger.RPT from its own queries, not from the grid (`:3541-3559`), and the web
  does the same (`cashBankPrintData.ts`). The opening is Σ(Cr − Dr) of the account before From with no Book, Data Type
  or year predicate (`:3541`). The records are the account's `AC_DATA` rows of the session year from From to To,
  narrowed by the Book box and, for an A or B session, by Data Type (`:3547-3559`): one printed line per row, never
  grouped (the screen groups by voucher, ledger key and counter account), in VCH_DATE, VCH_NO order, with the counter
  account's name and the row's description under it. Below come "Opening Balance :", "Transaction Total :" (the
  opening counted on its own side) and "Closing Balance :" as the layout's balancing figure (a Cr balance stands in the
  Debit column, a Dr balance in the Credit column). The web differs in one way: it leaves a carried opening copy out of the
  opening (see Years). The page is AcLedger.rpt's own (see "List prints" below): it names the account alone, and a record without
  money prints no line, only its description (Section6, `CR_AMT + DR_AMT = 0`).
- **Rights.** Only Excel reads `UserPrint` and refuses with "You Have No Print Rights....." (test `:2389`, message
  `:2540`); Print tests no right (`:3461`), so it needs only the View right. The web follows both.
- **Request keys.** The report's query keys are `partyCode`, `fromDate`, `toDate` and `bookCode`; the two help lists
  take `q` and `limit` or `help=Y`, and Print and its alias also `format`. A key the report does not know is refused with 400
  `invalid-request` and its name, not dropped (engineering standards section 3). The shared report filters' `acCode` and
  `lcCode`, and the scope resolver's `coBook` and `book` (the session's book, checked against the books the operator
  may use), are not this report's boxes: the Book box takes any book of the location, an old one too (`:4693-4702`).
- **Web additions the owner has not approved yet.** The desktop has no CSV button. The web adds one, with
  `GET /reports/cash-book/export.csv`, because every web report has a CSV beside its Excel; it carries the grid's rows
  and takes the Print right like Excel. `GET /reports/cash-book/export.pdf`, the old placeholder dataset's address, is
  kept as an alias of Print, with the Print right (the registry's `cash-book` slug stays: removing it lowers the
  `reports.runnableSlugs` floor of `web/parity/depth-parity-baseline.json`). Neither is desktop behaviour, and this
  package does not claim literal parity for them.
- **Not built: the double-click into the voucher.** The desktop opens the voucher of the clicked row in the form of its
  book family (`DGV_DETL_DoubleClick`, `:3697-4132`). It was left out while the Cash/Bank and Contra screens could not
  open a voucher from an address; since WP-S2 they can (`?vchNo=&coBook=`, as Purchase, Purchase Return, Sale Return,
  Wh Sales and Order Cancel; Sales from its own effect, Fine JV from `?vch=&book=`), so the report's double click is
  now plan item G113.

## Gst Report statutory prints (WP-R3, G57)

In the Lite edition (`MsSoftType = "L"`) the Gst Report form hides its grid and its bottom buttons, and the three middle
buttons call the print handlers: Gstr 1 runs `BtnGstr1_Click`, Gstr 2 `BtnPrint_Click` and Gstr 3 `BtnSave_Click`
(`RP_GST.cs:1704-1710,2640-2653,3148-3181,3479-3485`), which preview Gstr_1.RPT, Gstr_2.RPT and GSTR_3.RPT. The web's
Gstr 1, Gstr 2 and Gstr 3 do the same: they save the forms as PDFs (`GET /reports/gst-report/print`; RGS-013). The grids,
which Lite hides, are a web addition under their own names, Grid Gstr 1, Grid Gstr 2 and Grid Gstr 3 (WP-19).
Where a report only saves a PDF, a line on the screen gives the file's name, since no preview opens (U489); so in the
Ledger, Sales, Purchase and Order Report.

The content follows the layouts (`web/apps/api/report-specs/Gstr_*.spec.json`, grouping and sort order in
`extraction_output/rpt_xml/Gstr_*.xml`; number formats in `extraction_output/rpt_formats.json`): the form heading with
`YEAR : <year of From> / MONTH : <month of To>`, one line per bill group (CO_YEAR + CO_BOOK + VCH_NO + TAX_CODE + NET_AMT + ISR_NO, in VCH_DATE order) with the
first record's figures and the group's tax sums, the grand totals, the verification text and the signature block; Gstr 3
groups by party type, the outward supplies first, with the Payable and Balance Tax lines. Gstr 1 follows the Section
Type box (`RP_GST.cs:2025-2130`): B2B, B2CL, B2CS, CDNR, CDNUR, EXP and AT narrow the records and name the heading,
every other choice prints "Gstr 1 Total Entry". The web changes and the readings of the files (rows B224, B225,
B226 and U244):

- **The Gstr report files on the Win(2) Lite desktop (B224, B225, U244; RPT26, 1 Jan 2027).** The installed files can be
  read: the Crystal .NET engine and CRPE32 (Crystal 8.5), both 32-bit and read-only, dump their formulas, sections and
  field formats (`datacare-lab\lanes\G392\crformulas.ps1`, `datacare-lab\lanes\RPT26\crpe_dump.ps1`,
  `docs/tools/rpt_formats.ps1`; findings `datacare-lab\findings\RPT26.md`). `Report\Gstr_1.rpt` (25 Nov 2019) and
  `Report\Gstr_2.rpt` (13 Apr 2024) are older than the March 2026 files in `unified/reports`; `Report\Gstr_3.rpt` and
  `GSTR_3.rpt` have the same md5 as `unified/reports/Gstr_3.rpt`. The Lite company opens with `CRYSTAL_RPT` = `O`
  (`MS_OPNCOMP.cs:1272-1275`), so the three buttons print through the old Crystal control (`Cr.ReportFileName`,
  `RP_GST.cs:1773, :2012, :2171`); the `MsCrystalRptType = 'N'` branch is not the cause of any difference below.
  - _Gstr 2 Value Of Goods is the taxable value (B224): our own WEB-CHANGE, decided by the Mac on 1 Jan 2027._ The web
    prints `NET_AMT`, signed by `TAX_SIGN` as the March file signs its amounts; Total stays `TOT_AMT`; the Value grand
    total is the sum of the bills' `NET_AMT`, so it no longer equals the Total column's. The March file's `@GrossVal`
    (`Gstr_2.xml:262-266`) is the same formula as its `@TotAmt`, signed `TOT_AMT`, so two columns side by side would
    print one figure and "Value Of Goods" would carry the GST, while Gstr 1 of the same month prints the value without
    tax. That is the reason, not the lab's picture: the lab's older `Gstr_2.rpt` has `@GrossVal = NET_AMT` unsigned (and
    its tax and Total unsigned too), so the screen `C7-gst-gstr2-nosection-desk.png` shows an older file, not the March
    layout. A discount on the row is not read by the web's Gstr 2 goods value, unlike Gstr 1 (`NET_AMT - DISC_AMT`).
  - _Gstr 3 prints Outward first, Inward second, every figure positive, and Balance Tax = inward - outward (B225): this
    is the March file itself, and the web prints what the file prints._ The installed file is the March file, so the
    screen `C7-gst-gstr3-desk.png` is a print of `Gstr_3.rpt`. The formulas negate every row whose `TAX_SIGN` is not
    `'+'` (`Gstr_3.xml:225-254`), and the detail section is suppressed (Section10, `:1024-1025`), but every figure the
    print shows carries a format that drops the minus: the party-type lines (GH2 Field13-16) and the set totals (GF1
    Field17, 18, 19, 21) are `NotNegative`, Payable Tax (RFa Field22, 23, 24, 26) is suppressed when the sum is below zero, and Balance Tax
    (RFb Field11, 12, 20, 29) is suppressed when the sum is above zero and is `NotNegative`
    (`extraction_output/rpt_formats.json:1268-1288`). With the Win(2) rows the sum is 96,500.00 - 1,468,575.00 =
    -1,372,075.00, so Payable Tax is blank and Balance Tax prints 1,372,075.00, as the screen shows. The order comes from
    the sort: `@TaxInOutGroup` = `TAX_SIGN`, descending (`Gstr_3.xml:203, :297`). In the Windows word sort the hyphen
    ranks below the plus (`CompareString` `'-'` against `'+'` gives -1 for en-US and en-IN; only the ordinal order puts
    `'-'` above `'+'`), so descending puts `'+'`, the outward supplies, first. The lab's own print proves it: Win(2) D10
    (`orchestration/compare/findings/win2-d10-g391/D10-gstr3-desk.png`, March 2024, one sale 60,000 + 1,800 and one Credit
    Note 346 of 24,000 + 720) shows the outward supplies first, the credit note second as inward, positive, 24,000.00 / 720,
    and Payable Tax 36,000.00 with 540 + 540. The web (`assembleReturn`, `gstr3Html`) prints the same: outward first, the sets positive, Payable Tax
    from zero up and Balance Tax as the negated net from zero down. The desktop Gstr 3 selection (`BtnSave_Click`,
    `RP_GST.cs:2172-2176`) has `BOOK_TYPE = 'T'` and no `TRAN_TYPE` filter, so returns are in the print; a return follows
    the sign the desktop writes for it (`Ac_Tax.cs:183-201`: a sales return is `S` / `-`, `:233-246`: a purchase return is
    `P` / `+`), so a sales return counts with the inward supplies and a purchase return with the outward ones, as the
    file's `TAX_SIGN` grouping puts them. D10's print (above) shows exactly that placement for a sales return (Credit Note
    346): second, with the inward supplies, positive.
  - _A zero rate or amount prints `-` (U244)._ In the bill rows of Gstr 1 and Gstr 2 and in the summary lines of Gstr 3
    (the files' own number format: `zeroValueText` `-` in `extraction_output/rpt_formats.json`, not in `rpt_xml`).
    The Grand Total row, the set totals and the Payable and Balance Tax cells keep their numbers (for the zero totals of
    Gstr 1 and Gstr 2 see G502 below). Gstr 1 and Gstr 2 print no thousand separator (G502, below); Gstr 3 prints the
    formats of its file: `1,372,075.00`, a tax of a line without a comma, and `-` for every zero.
- **State Code (B226).** The joins to `STATE_MAST` compare the party's state with `STATE_NAME` as SQL Server does,
  without case and with trailing blanks ignored (`RP_GST.cs:2665, :3195, :3217`: `LEFT JOIN STATE_MAST ... ON
B.AC_STATE = C.STATE_NAME`). The desktop's installer ships `STATE_MAST` filled (37 states, one of them
  `'Arunachal Pradesh '` with a trailing blank) and only the UAE set-up rewrites it in code (`Mfg_Module.cs:1474-1502`);
  `MS_YEAR.cs:1504-1595` never copies it because the table has no `CO_CODE`. So the web fills the tenant's `STATE_MAST`
  from the installer's rows whenever company provisioning runs (`seedCompany` calls `seedDesktopStates`: insert-if-absent
  per `STATE_CODE` under a tenant lock, never rewriting a row the operator changed). A company made on the Company
  screen reads the tenant's list, which the tenant's first provisioning already filled; a tenant provisioned before this
  change is filled the next time provisioning runs for any of its companies (the admin provision route, a company
  reset, the boot of the demo tenant), and until then its prints keep printing a blank State Code. The same joins feed
  the grids (the B2B, B2CL, B2CS, CDNR, CDNUR, AT and ATADJ place of supply, and 3.2(1) of GSTR-3B).
- **Ladakh (state code 38).** The installer's list is older than this union territory, so a shop or a party there finds no
  state on the desktop. The web adds the one row (decided by the Mac, 2 Jan 2027); the other 37 stay as the installer has them.

- **Headings.** CDNR prints `Summary For CDNR(9B)` on both sides (`:2020`). The desktop's other branch, `Summary For
B2CS(7)` (`:2025`), runs only with `CRYSTAL_RPT` = N, which a Lite company does not have (`MS_OPNCOMP.cs:1283-1286`; RGS-022).
- **GST numbers.** Gstr_1.RPT and Gstr_2.RPT print "GST No :" with no field beside it, and Gstr_1.RPT has the "Gst No"
  caption with no field below it. The web prints the company's `CO_GST_NO` beside the label, as GSTR_3.RPT does, and the
  party's `AC_GSTNO` under the caption, as Gstr_2.RPT does. These values are a web addition beyond the layouts (WP-R3),
  kept by the Mac on 1 Jan 2027; the lab's older `Gstr_1.rpt` prints both numbers, the March file neither (RPT26).
- **Scope.** Lite prints are company-wide, as in the desktop: RP_GST shows the Location box only in the edition E and
  hides it otherwise (`:1698-1702`), and each print handler adds `{TAX_DATA.LC_CODE} = ..` only when that box is not
  blank (`:1779-1781`, `:2018-2020`, `:2175-2177`). The three prints therefore read every location of the session's
  company and year, whatever the location of the session; the Book and Party boxes narrow them as in the desktop. The
  grids keep reading the session's location (WP-19). GSTR_3.RPT links the book on company and book alone, which repeats
  a row for each location that has the book; the web links it on the row's own location, else company-wide.
- **Two locations, one bill number (B425, decided by the Mac, 1 Jan 2027).** `@VchGroup` (`Gstr_1.xml:309`,
  `Gstr_2.xml:310`) is year, book, number, tax code, `NET_AMT` and `ISR_NO`, without the location, and the prints cover
  the whole company. Two bills of two locations with one number and amount print there as one line: the value of the
  first, the tax of both. In the mock shop bill 00006 stood with 44,285.00 and 1,326.79 + 1,326.79 for two bills of
  44,285.00 (664.28 + 664.28) and 44,167.65 (662.52 + 662.52); with 00007 the Grand Total of the goods was 88,335.30 too
  low. The web makes the location part of a bill: two lines with the same number, no new column, the order as before and
  then by location. The grids and csv files do the same and count both bills. A shop of one location prints as before.
- **Parties without a master row.** The layouts join the party master with a left outer join (`Gstr_1.xml`), so a
  bill whose party has no `AC_MAST` row has a null `AC_GSTNO`, which fails both `<> ''` and `= ''` (`RP_GST.cs:2043`,
  `:2056`, `:2069`): the web leaves it out of the GSTIN sections (B2B, B2CL, B2CS, CDNR, CDNUR), and keeps it in Gstr 1
  Total Entry, in Gstr 2 and in Gstr 3 (an "Intra State Consumers" line). A master row whose `AC_GSTNO` is null or blank
  is unregistered: a web master leaves a blank number null, and the column has no default.
- **Bill discount (B128).** Gstr 1 B2B, B2CL and B2CS take `NET_AMT - DISC_AMT` once (`:2679-2683`, `:2772`) and HSN the
  item's amount less `IT_DISC_AMT` (`:2719`); CDNR, Gstr 2 and Gstr 3B read `NET_AMT` with no discount (`:3540`,
  `:3641`). The web's readers do the same. They rest on the Sales writer storing the desktop's rows, `SL_DATA.NET_AMT`
  before the bill discount with `DISC_AMT` beside it (`Ac_Tax.cs:92-96`), which is WP-T3's half of B128 (pull request
  #372). `gstDiscountedSale.db.test.ts` runs the whole chain, a saved discounted sale to the Gstr 1 print, and reports
  itself skipped until the writer on `main` stores those rows.
- **HSN, a party without a Gst Type (B430).** The HSN section calls every type but `L` interstate (`RP_GST.cs:2887`). No
  account of the installer has a blank type, and the web's own CASH ON HAND had one, so the tax of a cash bill stood under
  IGST while the bill and Gstr 3 said CGST and SGST. The web calls only `I` interstate here, as the tax rows are posted
  (`Ac_Tax.cs:229-250`), and a blank type joins the line of the local parties.
- **HSN, the GST of a credit note (B433).** WEB-CHANGE, decided by the Mac, 1 Jan 2027: the note's GST comes off with its
  goods. The desktop takes off `RTN_IT_TAX_AMT` (`RP_GST.cs:2719`), a column its Sales Return never fills, so a month with a
  sale of 60,000 and a note of 24,000 at 3 % read 36,000 with 1,800 of GST; the web reads 36,000 with 1,080. The GST is the
  note's own stored tax, CGST and SGST or IGST as the note has it, shared over its lines by their value, so that the lines
  add up to the note. A note in another month than its sale gives a minus line. Screen, Csv and workbook are alike. The Sales
  Return Register takes its tax from the same place (B435, `returnedLineTax.ts`).
- **Rights.** RP_GST reads `FRM_PRINT` (`:1501`) and never tests it, so these prints need only the View right. The
  exports the screen already had keep the Print right.
- **Request keys.** The print takes `doc`, `section`, `fromDate`, `toDate`, `bookCode`, `partyCode` and `format`; a key it
  does not know is refused with 400 `invalid-request` and its name. Any two dates are taken, as on the desktop: the forms and
  the grids hold what the session year has between them, or nothing (`:1721`, RGS-003).
- **Pages.** Gstr 3 is drawn from GSTR_3.RPT (see "List prints" below). Gstr 1 and Gstr 2 are web tables with the page
  number on every page and, from page 2, the short heading of the file's page header (`Gstr_1.xml` Section2: form, period,
  company).
- **Tax % follows the tax code (B113).** On Purchase, Hallmark Purchase and Purchase Rtn the Tax % box shows the rate of
  the picked tax master and is not typed; a rate with no code would be resolved by rate on the server, which two
  masters at one rate cannot answer. With no TAX_MAST code 10 a new voucher proposes no tax, as the desktop leaves the
  row unfilled (TR_PURC.cs:12045-12058, TR_KR_ISU.cs:4563-4577).
- **TAG PURCHASE tag numbers (B06).** TR_PURC_HM numbers a tag in the grid when the item is entered in a row with a
  blank tag cell (TR_PURC_HM.cs:5733-5736, NewTagNo :5824-5900). The web numbers the same rows at save with NewTagNo's
  default path (purchaseTagNumber.ts: PR_CODE + TAG_TYPE + location + the next BAR_DETL.TAG_SRNO, or SRNO_MAST for a
  company type other than blank/'P'; 4 digits with VB_IMPORT 'Y'), so the number shows after the save, not while
  typing. Not ported: the XX000XXXX registration's NewYearTagGen (:5830-5835, one licence) and the TAG_RPT gap reuse
  RepitTagNo (:5836-5840, :5903+), which refills numbers freed in TAG_SET; with TAG_RPT 'Y' the web still takes the
  next serial.
- **Random tag numbers (B06, not ported).** TR_PURC's NewTagNo (the plain form's tag grid, TR_PURC.cs:11177-11209) gives
  a random tag from Module_Save.RendomTagGen (Module_Save.cs:609-644: 5 or 7 random characters after an optional
  PR_CODE + TAG_TYPE prefix, retried until unused in BAR_DETL and TAG_SET) when MsRendomTag is 'Y'. The flag is read
  from CO_SET_NEW.RENDOM_TAG (MS_OPNCOMP.cs:1022-1023) but RendomTagSet then sets it to 'N' for every registration
  except ten named licences (MS_OPNCOMP.cs:1332, :5540-5585), and no settings screen writes it. No Lite company can
  turn it on, the web schema has no RENDOM_TAG column, and TR_PURC_HM (the TAG PURCHASE form) has no random branch at
  all (:5824-5900), so the web keeps NewTagNo's default path.
- **The Gstr 3 sum is negative when credit notes outweigh (D11, D10).** The installed `Gstr_3.rpt` is byte-identical to the
  repository's `unified/reports/Gstr_3.rpt` (md5 `4f84258d…`), and its suppress conditions show the sign of a sum that is
  printed without one: Payable Tax is hidden when `Sum({@GrossVal}) < 0` (`extraction_output/rpt_xml/Gstr_3.xml:1233`),
  Balance Tax when it is `> 0` (`:1336`). So the desktop's Gstr 3 takes a credit note as minus and prints the figure without
  the sign (`NotNegative`). D11 (November 2023, credit notes only) printed the inward line 84,000 / - / 540 / 540, Payable
  Tax blank and Balance Tax 84,000 / - / 540 / 540. D10 (one sale, one credit note) printed Payable Tax 36,000, which is
  60,000 less 24,000.
- **The Gstr 1 and Gstr 2 paper as the March files draw it (G502).** Lab finding (round 2, GSTR 1 on A4, pictures
  `E-gstr1-a4-p1..p4` against `D10-gstr1-desk`); the authority is the March `extraction_output/rpt_xml/Gstr_1.xml` and
  `Gstr_2.xml` (the lab's installed Gstr_1.rpt is the 2019 file, G392). The figures are unchanged.
  - _The Grand Total once, at the end._ It is the files' ReportFooter (`Gstr_1.xml:1503-1608`, `Gstr_2.xml:1423-1513`);
    the PageFooter is empty (`Gstr_1.xml:1706-1709`). The web had it in a `tfoot`, which the browser repeats at the foot of
    every printed page, so each page showed the full-period total as if it were that page's. It is now a body of its own
    after the last bill (a `thead` repeats, a second `tbody` does not), bold, without cell rules, over the rule `Line11`.
  - _The head in a closed grid._ `Box1` (`Gstr_1.xml:383-664`): the YEAR / MONTH band, then rows 1, 2a, 2b, 3a and 3b in
    ruled cells, the number of 2 and of 3 standing over its a and b, the value column from `Line18` (8280). `{@CurMonth}`
    prints in the label cell of 3b after "Aggregate Turnover - " (`Field14`, Left 3270), not in the value cell. Gstr 2 has
    rows 1 and 2 only (`Gstr_2.xml:374-561`). The company's GST number stays in the value cell of row 1 as before.
  - _The two-row tax head._ IGST, CGST and SGST over `Line21` (Top 765), Rate and Amount under it; Invoice, Date, Party
    Name, Gst No, Value Of Goods, Total and State Code stand over both rows (`Gstr_1.xml:817-1240`).
  - _The invoice number on one line._ The columns take the widths of the files' column rules (`Line2` 1313 ... `Line25`
    15435 of `Box2` 240-16275: the Invoice column is 6.69 % of the width), in a fixed table layout, and the Invoice and
    Date cells do not wrap.
  - _No thousand separator._ Every Gstr_1 and Gstr_2 figure has `useThousandsSeparator` false in
    `extraction_output/rpt_formats.json`, and D10 prints `60000.00`; the web printed the Indian grouping (`1,26,975.00`).
    Now `126975.00`, a minus leading. The Grand Total's CGST (`Field29` `Sum({@CGST})`) is `suppressIfZero`, so a zero
    CGST total is blank; the other zero totals print `0.00`, as D10's IGST total does.
  - _Browser case._ `gst-report.print.gstr1-paper-as-gstr1-xml` (`web/apps/web/test/features/modules/gstPaperCases.mjs`)
    prints 44 sales and 34 purchases to A4 through the screen's Gstr 1 and Gstr 2 buttons and reads the saved PDF with
    PDFium: the Grand Total stands on one page, the page of the last bill.
  - _Not changed here._ The lighter heading of pages 2 on (the file's page header Section2 is a box with the form,
    period and company; the web's is the `@page` heading) and the grey shading of the column head.

## Hallmark Sale (WP-T5)

The Hallmark Sale screen (`TR_SALE_HM`, D14) writes the same `SL_DATA` sale as the Sales Invoice through the shared
`/sales` routes, so it reuses the Sales Invoice pieces for what both forms have in common.

- **Totals grid as boxes.** TR_SALE_HM keeps the settlement in the totals grid `MSG2_TOTAL`, rows 6-16 (Total, Cheque,
  Card, Order, Old Gold, Old Silver, Scheme, Cash, Cash Paid, Kasar, Os; `TR_SALE_HM.cs:13095-13105`). The web shows the
  same rows in the same order as labelled boxes, with the Cheque No, bank name and the Cheque, Card and Scheme
  accounts beside their rows. The Os figure is the desktop's row-16 sum (`TR_SALE_HM.cs:13966`). The grid's Enter walk
  (`:13560-13716`) is not built yet (plan U32).
- **Account cells.** The desktop types an account name in the row's account cell and opens MS_HELP over the row's
  groups when the name is unknown (bank 02/22/03/23, card 19/22/23, scheme 04; `TR_SALE_HM.cs:13306-13338`). The web
  takes the account code with the same help, filtered by the same groups (`GET /sales/settlement-accounts`), and shows
  the picked name beside it. The stored columns (`BANK_AC`, `CARD_AC`, `SCHM_AC`, `CHQ_NO`, `BANK_NAME`) are the same.
- **No credit-note grid.** TR_SALE_HM has none and stores `CRNT_ADJ_AMT = 0` (`TR_SALE_HM.cs:11091`); the web offers
  none either. A Sales Invoice bill reopened here keeps its stored credit notes.
- **UPI grid.** The desktop opens the UPI panel with F2 on the Cash row (`TR_SALE_HM.cs:13264-13273`); the web shows the
  UPI grid below the settlement with a "+ UPI row" button. Its total is the UPI amount, as `MSG2_TOTAL[13, 1]` is.
- **Opening tax.** A new bill opens with the book's tax code like the Sales Invoice (`GET /sales/taxes`). TR_SALE_HM
  opens it only on a T book (`TR_SALE_HM.cs:10313-10329`) and does not read `CO_SET_NEW.ESTMATE_TAX`, so on an estimate
  book with ESTMATE_TAX 'Y' the web opens with the code where the desktop leaves the tax blank. The operator can
  change it; the posting follows the code on the bill either way.
- **Old metal, approval import and print** are the Sales Invoice's: the linked Gold / Silver URD purchase on a T book
  and the in-bill exchange grid elsewhere (`TR_SALE_HM.cs:13619-13703`), the Apr No import (`:14563-14660`), and the
  print-file choice with the HuId Print box and the print right (`:11837-11959`).
- **Hm Amt and Hm Tax.** Hm Amt is derived as the desktop derives it, `Math.Round` of the lines' HmAmt cells
  (`TR_SALE_HM.cs:13833`; a line cell is SL_DETL.HM_AMT, `:11264`); a reopened bill whose lines carry none keeps its
  stored header figure. The Hm Tax row is a list of the TAX_MAST header rows, blank by default, shown only when
  `SALES_WITH_HMTAX` is 'Y' (`TR_SALE_HM.cs:13484-13525`; MDI_FORM.cs:7922); the desktop types a name with F1 help.
  The stored HM_TAX_CODE / HM_TAX_PRC, the leg-12 account and the GST rows 10/20/30 follow the desktop
  (`:11082-11084`; Ac_Ledr.cs:101; Ac_Tax.cs:98-102).
- **No bill-discount spread (U25).** TR_SALE_HM's after-save spread writes SL_DETL.IT_TAX_AMT only
  (`TR_SALE_HM.cs:11660-11683`) and nothing in the form writes IT_DISC_AMT, so a hallmark line keeps the column default 0
  (MS_UPDATE.cs:19797), where the Sales Invoice spreads the header discount (`TR_SALE.cs:16166-16193`). Every Hallmark
  Sale command carries `hallmarkForm: true` (`@datacare/core` hallmarkSaleCommand) and the shared sale save then leaves
  IT_DISC_AMT at 0 on a create and an edit; a Sales Invoice bill saved again here loses its spread, as TR_SALE_HM's
  delete and re-insert of SL_DETL (`:11039`) does. Sale_Stk stores 0 + DISC_AMT as ITM_DISC at the save and at a Data
  Refresh alike (Ac_Stock.cs:114). Not an adaptation: recorded because the two forms share one writer.
- **Print file without a web template.** The desktop opens the chosen `cboPrintfile` Crystal report
  (`TR_SALE_HM.cs:11945-11953`). The web has no Crystal runtime (D8: same content, web layout), so each PRINT_MAST file
  name maps to a web template (`web/apps/api/src/modules/sales/salePrintChoice.ts`), and a name with no template prints the standard
  tax invoice; the response says which (`X-Print-Template: …; default`). HuId Print is unchecked on New and on every
  load, as CLEAR_DATA does (`:10228`), and the Recent-voucher Print link checks the print right first (`:11837-11841`).
- **Old Gold / Silver on a T book.** The desktop has one row per metal (`TR_SALE_HM.cs:13099-13100`); on a T book the
  web shows one combined figure beside the two linked-purchase buttons, which carry the per-metal amounts. The figure
  adds any in-bill exchange rows stored on the bill, as the writer does, so the Os shown is the BILL_OS saved.
- **Linked purchase in one transaction.** The desktop saves the URD purchase from its own form before the sale
  (`TR_SALE_HM.cs:13619-13695`); the web writes both in the sale's transaction (owner decision 2B), so an abandoned
  sale leaves no purchase behind.
- **Credit notes and emptied grids.** A hallmark save always stores no credit note (`CRNT_ADJ_AMT = 0`,
  `TR_SALE_HM.cs:11091`), also for a Sales Invoice bill reopened here; an emptied UPI or order grid clears UPI_DATA,
  UPI_AMT, SL_ORD_ADJ and ADV_AMT, as the desktop's delete-and-rewrite does (`:11439-11493`, `:11544-11575`).

## Prints: content parity (WP-P1, D8)

The desktop prints with Crystal files the repository does not hold, or holds only as extracted definitions. D8 asks
for the same content in a web layout. What the web does and where it differs:

- **Master prints (G30).** Party, Address, Employee, Tax and Group open UT_REPORT with `AcMast`, `PartyMast`,
  `EmpMast`, `TaxMast` and `GroupMast` and their record selection (`MS_ACCT.cs:6688-6702`, `MS_ADD_MAST.cs:3675-3689`,
  `MS_EMP.cs:1585-1599`, `MS_TAX.cs:1958-1972`, `MS_GROUP.cs:1810-1824`; `UT_REPORT.cs:254-255`). The five `.rpt`
  layouts are not in the repository (K01). `UT_REPORT` applies the record selection the form leaves behind
  (`DC_Main.RptFormula`); the web prints every row of the session company (the Address master also by location), the
  rows the Print list shows. **Print now** opens a server-built document (`GET /masters/<master>/print?format=html`,
  or `format=pdf`) with the company name, the report's name, the rows in the master's code order and the row count.
  **The columns and their captions are the web's own**, taken from the fields each master form shows; they are not
  the Crystal text, and no desktop print was compared with them. G30 therefore stays open in the plan until K01
  supplies the `.rpt` files.
- **Daily Rate print.** `RateRpt.rpt` prints a page number (`@CurPag`); the web's page has none (U362).
- **Wh Sales print file and copies (G14).** `PrintVchSet` (`TR_WH_SALE.cs:11929-11990`) fills the print-file list from
  `PRINT_MAST` and Set makes the default (`:17401-17410`); the web does both (`GET /wholesale-sales/print-files`,
  `POST …/default`), including the desktop's last fallback (`WhSalesBill`, or `RateCutItmBill` on a RATE CUT book).
  The web templates are WhSalesBill and RateCutItmBill (the same bill without the per-group Gr Wt subtotal, WP-P1F); another file name prints with WhSalesBill. The response says so
  (`X-Print-Template: wh-sales-bill; file=<name>; default`), as the Sales print choice does, and the print bar shows
  "No web layout for <file>: the WhSalesBill layout prints." while such a file is chosen. Print opens the Print
  Menu (Original, Duplicate ticked when `CO_SET.DUP_PRINT` is Y, Triplicate). The desktop sends one print job per
  ticked copy (`:13822-13838`); a browser window can open only once per click, so the web prints the ticked copies
  as one document, each copy on its own sheet with its ORIGINAL / DUPLICATE / TRIPLICATE caption. HuId Prn prints
  WhHuidPrint and Itm Img prints WhSalesImage in place of the bill, each with its own columns
  (`web/apps/api/src/modules/sales/wholesaleExtraPrints.ts`; WHS-411, WHS-412); with both boxes ticked the pictures follow the
  HuId list in one document. WhSalesImage's `@AcMobile` prints an empty number for a party with only a phone; the web prints the phone.
- **Tag labels (G29).** Each of QrPrint10, BarPrint10, BarPrint13 and GhatTagPrnt places its objects at the
  positions, sizes and font sizes of its Detail section, one label per section on the file's A4 margins
  (`extraction_output/rpt_xml/<file>.xml`; `tagLabelLayouts.ts`), with each object's suppress condition. Crystal's
  twips print as points (20 twips = 1 pt). Each file sorts its own labels as its `<SortFields>` say (TAG_NO; BarPrint13
  SR_NO, then TAG_NO, so there its Lable Skip rows, numbered 1..n, stand between the tags; both orders were measured on the live desktop).
  Every label keeps the height of its Detail section: a tag with many stones does not make it longer (measured on the live
  desktop, although the file says `EnableCanGrow`), and the stone lines that do not fit are not printed. BarPrint13's `Text1` is a literal holding the shop name of the client the file was
  made for (`BarPrint13.xml:380`, "SUVARN LAXMI JEW"); the web serves every company, so that slot prints the company's own
  name (`CO_MAST.CO_NAME`), like the shop-name field of the other three files. Acceptance on a physical label printer
  waits for K03.
- **Tag label barcode, QR and long texts (G29, WP-P5).** The barcode is not the "Free 3 of 9 Extended" font (copyright
  Matthew Welch; not shipped): its Code 39 bars are drawn, centred in the `{@TagNo}` box, on whole dots of a 203 or
  300 dpi printer. The font at 17 pt has a module of 0.407 pt, 1.15 dots at 203 dpi, and bars that fall between dots did
  not read back from a 203 dpi page. The QR keeps the desktop's error correction Q and 4-module quiet zone
  (`UT_TAG_PRINT.cs:5165-5168`), also on whole dots. A text longer than its box is set smaller, down to 3.5 pt, instead
  of cut, and the karigar code and shop name start after the tag number or QR they would print over; a text that fits
  and is clear keeps the file's size and place. The file's margins are inside the page and the browser's are 0, so the
  print dialog's margins, date and title cannot reach the labels.
- **Label printer setup (web addition, WP-P5).** Tag Print has a closed "Label printer setup" below the desktop's
  grid: a Test Label, a position adjustment in mm (default 0, the file's own position) and the printer's dpi, kept in
  this browser and used by Tag Print, Tag Opening and Only Tag Entry. Reason: the desktop printed through the Windows
  driver, where the shop set the offset and the driver knew the resolution; a browser gives a page neither. See
  [label-printer-setup.md](label-printer-setup.md).
- **Labels on a roll (web addition, C12).** The setup's Paper is "A4 page" as on the desktop until a shop chooses "Label
  roll"; the choice belongs to the browser of that computer. The desktop sets no paper itself: BtnPrint_Click only names the
  file (`UT_TAG_PRINT.cs:5174-5199`), and all four files say `PaperSize="PaperA4"` with a fixed bottom margin (their
  `<PrintOptions>`), so a shop with a roll had to make the driver fit. A browser cannot do that. On a roll the page is one
  label of the chosen or typed size; the file's objects keep their places to each other, shrink together where the printed
  part is smaller than the file, and have the gap beside the code on the tag's fold. Nothing is cut: a text that does not
  fit at 3.5 pt is set narrower. The G. and N. lines of QrPrint10 stand a little higher than in the file, where the labour line
  touches the N. line. A label with no room for a code of 0.12 mm bars is refused (`tagLabelRoll.ts`,
  `tagLabelSheet.ts`). Tag Opening and Only Tag Entry print with the same code and take the same choice. Proven as PDF pages
  whose codes read back at 203 dpi (`tagLabelRoll.test.ts`), not on a real printer (TPR-040).
- **Sale bill settlement and balances (G106).** The web sale bill is SalesBillA4Gst, the file TR_SALE prints for a T book
  (`web/apps/api/report-specs/SalesBillA4Gst.spec.json`, `extraction_output/rpt_xml/SalesBillA4Gst.xml`). Below the totals
  it has the footer sections Section25-34, each hidden when its own `SL_DATA` column is 0: Cash `@Cashamt`
  (`if AC_CODE = '00045' then TOT_AMT - ADV_AMT - OLD_GL_AMT - OLD_SL_AMT - KASAR_AMT else CASH_AMT`), Card, Chq with
  `@DrownBank`, Advance, Gold, Silver, Scheme, Cash Paid and Kasar; "Ref By :" with "Bill Outstanding :" has no condition
  and prints at 0.00. The file has no Total Received row and no UPI row (`@TotalRecAmt` is a formula no object uses), so
  neither prints and a UPI tender is not shown on the bill, as on the desktop. "Ledger Opening Bal :" and "Ledger Closing
  Bal :" (`OpAmt` / `ClAmt`, the party's Sum(CR_AMT - DR_AMT) before and after the voucher, `TR_SALE.cs:16503-16507`,
  `DC_Main.MsAcBal`, Cr when above 0, else Dr) are in the page header beside the invoice number and date, and are not
  printed for the counter party 00045. The web places them in the header table; the desktop places them at the top
  right. The sale print of book 099 (`SalesQuotation`, `TR_SALE.cs:16489-16490`) has the same tender sections and the
  same Section34 (`SalesQuotation.xml`), so it prints the same footer. The HUID print (`RtlHuidPrint`) is a plain list
  of HUIDs on the desktop; the web prints the bill with its HUID lines under the same footer and no balances
  (`TR_SALE.cs:16503-16507` passes none for it).
- **What the voucher bills keep of the web (U415-U419).** Figures, captions and address lines are the files' own
  (`web/apps/api/src/modules/documents/billFormats.ts`). The HSN summary under the lines is a web addition and stays; its
  figures have no separator, as the rest of the bill. The words of a GST bill (`@WordRuppes`) keep the count of the crores
  as lakhs when no lakh follows, so the desktop writes 2,00,50,000 as TWO CRORES TWO LAKHS ONLY; the web writes TWO CRORES
  FIFTY THOUSAND ONLY.
  Beside the company's lines the GST files print its State and no bill prints the PAN (U470). The tax per cent
  in a caption has two decimals (`CGST : 1.50% :`, U472): the formulas join the number without a format, which Crystal writes
  with two decimals by default; not seen on a desktop bill yet.
- **Voucher prints from Mac QA K5 (B132-B136).** The sale bill, Purchase Return (non-T book), Cash/Bank and Contra
  prints follow the field lists and formulas of SalesBillA4Gst, PrRtnBill, CashBankBill and ContraBill
  (`web/apps/api/report-specs/`). The sale bill prints each line's `SL_IDTL` rows under it (`ITEM_MAST_IDTL.IT_NAME`,
  Pcs, Gr Wt., Rate and Amount under their columns, as Section5 does); its totals add the lines only. Notes: the
  PrRtnBill `@AcGstNo` formula names no field and prints `Gst No : ` alone, as the desktop does; Cash/Bank prints every
  receipt of a multi-line voucher with row 1's party balances, because TR_CASH passes one OpAmt / ClAmt
  (`TR_CASH.cs:3099-3101`), and "Chq No :" only for a receipt with a cheque number (`{CASH_DATA.CHQ_NO} = ''`
  suppresses it); the group header, with Vch Date and Vch No, repeats per receipt on the desktop, the web prints the
  company block once.
- **"E.&O.E." on the web's footers (noted for G395).** No desktop layout prints it: no file in
  `extraction_output/rpt_xml/` has the words. It is a web addition: the default declaration of `billFooter`
  (`docChrome.ts`, "Certified that the particulars given above are true and correct. Subject to local jurisdiction.
  E.&O.E.") came with the first import of the web application (`f0d9b00ec`), and the documents' own declarations that end in
  it came with their prints (#84, #86, #87, #88 and later). The GST voucher bills (SalesBillA4Gst, SalesBillA4,
  SalesRtnA4Gst, PurcBillA4Gst, PrRtnBillGst) print `saleBillFooter` instead, the file's "Terms & conditions :" and
  "Certified that the particulars given above are true and correct" with no "E.&O.E." (B132). The words are left as they
  are.
- **Sales Return print (G10).** TR_SALE_RTN prints SalesRtnA4Gst on a T book and SalesRtnA4 on any other
  (`TR_SALE_RTN.cs:15198-15205`). The desktop first stages the sold and received lines into the shared table
  RATE_CUT_ISU_REC (`:15192-15196`); the web reads SL_DETL and SL_DETL_RTN directly and stages nothing. SalesRtnA4's
  "Cr Gold" and "Dr Gold" captions have no field placed under them, so the web prints the Paid Amt and Received Amt
  columns only. SalesRtnA4Gst's "Ledger Opening Bal :" and "Ledger Closing Bal :" are suppressed by
  `{SL_DATA.AC_CODE} = '00045' OR {@OsPrint} = 'N'` and `@OsPrint` is the constant `'N'` that no desktop form sets, so a
  credit note never shows them (TR_SALE_RTN passes OpAmt / ClAmt, `:13613-13621`, and the web does not print them
  either); it has the caption "Date Of Invoice :" with no field beside it, which the web prints empty. The total of
  Taxable Value and the amount in words read SL_DATA.NET_AMT and TOT_AMT, which a return leaves at 0, so the desktop
  prints 0.00 and no words; the web prints the return's own figures (U331). Its HSN summary
  is a web addition (the layout has none): each group takes its share of `SL_DATA.DISC_AMT`, the return's own discount
  (`TR_SALE_RTN.cs:12631` stores 0 for a desktop return), so the column adds up to the value taxed.
- **The Credit Note's company head (G395).** SalesRtnA4Gst prints the seller from CO_MAST: CO_NAME, CO_ADD1, `@CoAdd2`
  (CO_ADD2 ' , ' CO_ADD3), `@CoCity` (CO_CITY, Mo : CO_MOBILE, Ph : CO_PHONE), `@GstNo` ('GSTIN : ' CO_GST_NO) and
  CO_STATE (`SalesRtnA4Gst.xml:622-710`, `:1200`); SalesRtnA4 the same without `@GstNo` (`SalesRtnA4.xml:547-939`). The
  web prints these lines from the company master (`headLines` in `billFormats.ts`), as every other voucher bill does. A
  company whose master holds only its name, as the demo and test companies `seedCompany` provisions, prints the captions
  with empty values (`,`, `Mo : Ph :`, `GSTIN :`), as the desktop does for an empty master; the Company Master screen fills
  them. `web/apps/api/test/saleReturnPrint.test.ts` and the browser case `exchange.kasar-let-off-credit-note-book` check the
  head with a filled master.
- **WhSalesBill balance captions on one line, Vch Desc always printed (G398c).** The six captions (Oppning Bal, Closing Bal,
  OppningGold, Closing Gold, Oppning Silver, Closing Silver) are one-line text boxes of the file (`WhSalesBill.xml:2106-2215`,
  CanGrow False). The web's narrow balance column wrapped them onto two lines (`OppningGold` / `:`, `Z14-w2-print-web.png`);
  each now stays on one line. Section30 (`WhSalesBill.xml:1986`: `Vch Desc :` at :2003, VCH_DESC at :2015) is never
  suppressed, so the caption prints with an empty description too; the web hid the row. It now prints as a full-width row
  under the summary (after Bill Oustanding) and above the balances, in the file's order
  (`web/apps/api/src/modules/sales/wholesaleSaleBill.ts`). The frame, the colours and the ruled band of the desktop bill are
  not part of this change.
- **WhSalesBill Bill Total (G399, closed SAME, decided by the Mac, 1 Jan 2027).** On WhSalesBill, 'Bill Total' in the money
  columns is rate-cut money plus labour only (`@DrTot` = DR_AMT + SL_LBR_AMT, `WhSalesBill.xml:471`, Field26 :1703; web
  `wholesaleSaleBill.ts:178`); the desktop stores SL_LBR_AMT as the labour of every line, rated lines included
  (`TR_WH_SALE.cs:12991`), and the metal's value (labour included) stands in the Isu/Rec row (`@SlAmt` :522), so labour shows
  in both rows and they do not add up — as the desktop prints it. Bill Outstanding is this bill's money only (SL_BILL_OS,
  Field25 :1959).

## Approval Isu and Approval Rtn helps (WP-V3)

- **Header (U06).** The desktop puts the book name in the form banner and keeps Vch No, Vch Date and time on one row,
  with the location box and the hidden voucher number not shown (`TR_APR_ISU.cs:1877-1918`, `:2206`, `:2352-2358`).
  The web shows the book chooser and the year in the title row, and Vch No, F1, Vch Date, time and day (and on Approval
  Rtn the Isu No, Isu Year, Isu Book and F1) on one row. The Employee and Vch Desc boxes, which the desktop draws
  beside the totals (`:2209-2248`), sit in the second header row next to the party.
- **Lists (U15).** The voucher F1 (`BtnF1_Click`, `:6906-6933`), the Isu No F1 (`btnIsuNo_Click`, `:7572-7589`) and
  the Tag No help (`:4756-4777`) open as a dialog over the form with the desktop's columns. Until the shared MS_HELP
  dialog (X06, WP-X2) lands, these dialogs move with Up/Down and pick with Enter or a click; they do not filter by
  typing.
- **Pending-issue picker (G27), a deliberate web addition.** The desktop lists the issue, its party and `COUNT(*)` of
  its lines still out (`TagQtyM`), with year and book. The web shows that count as **Balance** and, as plan row G27
  asks, adds **Issued** (all lines of the issue) and **Adjusted** (lines returned or billed) beside it; the desktop shows
  neither column. The words "Issued / Adjusted / Balance" are the desktop's
  weight columns of the Consi Isu variant of the same form (`ItmNwtW`, `AdjWtW`, `BalWtW`, `:7543`); Approval Rtn
  counts lines, not weights.
- **Line source.** A return line keeps its own issue (IsuNo, Year, Book, SrNo) as the desktop grid does
  (`:6174-6237`), so one return may close lines of several issues of the party (the Tag No scan, `:4749`). The header
  Isu No is saved only when the operator chose one (`:6133`).
- **Excel (G26).** `btnExel_Click` drives Excel on the PC with the on-screen grid (`:8194-8290`). The web sends the
  grid on the screen, saved or not, and downloads an .xlsx with the same columns (0-34) under the same print right.
  Lines without an item code are left out. Grid captions follow the form's defaults, not a company's COL_MAST changes.
- **Picture (G25).** The approval books show the selected line's picture read only, saved or not: the design image when
  the line has a design and a design image id other than 'N' (`:7033-7065`), otherwise the tag picture (`:7081-7167`).
  Capture, select and delete (`BtnImgS`, `BtnImgC`, `BtnImgD`, `:7887-8030`) are shown only on the karigar-order books
  (`:5649-5653`), which are not Lite menus, so the web approval screens do not offer them either. Pictures come from
  the web's images (`ENTITY_IMAGE`: tag images, and Design Book images by `DESIGN_IMG_ID`), not from a local image
  folder or `MsHttpPath`. The web's `DESIGN_IMG_ID` is nullable where the desktop column is `NOT NULL DEFAULT 'N'`
  (`MS_UPDATE.cs`, `ALTER TABLE APR_DETL/BAR_DETL ADD DESIGN_IMG_ID`), so a blank id is read as 'N' and the tag picture
  is shown.
- **Isu No.** As on the desktop, Isu No, Isu Year and Isu Book are read-only (`:2296`, `:2305`, `:2314`): F1, or Enter
  while they are empty, opens the Isu No list; a pick fills them and returns to Isu No, and Enter there loads the issue
  (`:7582-7616`). An edit keeps the saved Isu No (`DISPLAY_DATA` `:5814`, Save `:6133`); a return whose lines were
  scanned across the party's issues keeps a blank one. An issue of an APR ISU book that is no longer in use
  (`CUR_USE = 'N'`) is still offered and accepted, as the desktop list and save do not check the book's state.

- _B226 seeding note._ The state seed runs on every provisioning pass (boot re-runs it for established companies), so a
  state an operator deleted on purpose returns, and a state renamed under another code appears twice. Harmless for Lite.

- **Ledger Report In Out / Ac Sale and Ac Purc prints (WP-R1I, G111).** The desktop clears the shared `FINE_DATA` table and
  refills it with six `INSERT...SELECT` statements before Crystal opens `LedrInOut` (`RP_LEDR.cs:9068-9276`); the web runs
  the same six selections as one read-only `UNION ALL` in `ledgerInOutSql.ts` and stages nothing (one database, RLS, two
  operators never share a table; the unscoped `DELETE FROM FINE_DATA` at `:9126` is not ported). The report parameters
  (`RptTitel`, `FromDate`, `ToDate`, `OpBal`, `ClBal`, `OpAmtBal`, `ClAmtBal`, `DataType`) are computed in memory and read
  gold and money at two decimals as the desktop does (`:9205-9217`). The three `MsMfgType = "J"` arms (GHAT REC, JDTR REC,
  FTNG/CHEDIYA/PARA, `:9167`) are not ported, as for the Gold print. `MsWorkType` is `CO_MAST.WORK_TYPE` (blank is R):
  W prints `AcSaleWhRpt` / `AcPurcWhRpt` straight from `MAIN_STOCK` (`:9082-9120`, `:10497-10535`) and relabels the
  button "Ac Sale" (`:4590-4593`). The "Branch - " title prefix needs `MsLcBoxShow`, which has no web setting
  (as for Tag Stock), so it is left off. Ac Purc has no print-right test on the desktop (`:10481`), so its exports
  need the view right only; In Out refuses with "You Have No Print Rights....." (`:9073`). `LedrInOutWh` and
  `AcPurcSummRpt` are not named by any RP_LEDR button, so no print reaches them.
  **Charges once (U476).** A Wh Sales, Rate Cut or Wh Sales Return voucher posts its labour and other charges to accounts of
  their own. The selection of the ledger lines leaves out only the groups 25 and 30 (`:9151`), and the stock row brings the
  same money in its `NET_AMT` (`Ac_Stock.cs:144`), so the desktop's half adds a charge of 200 as 400, against the ledger and
  against the closing balance it prints itself. The web prints it once, on its ledger line, when that line has exactly the
  sum of the voucher's item lines (`chargesOnce`, `ledgerInOut.ts`). The Lbr and Oth cells of the item line keep the
  figure, as on the desktop's page (`D2-inout-off-p1-desk.png`, U479); only its amount leaves it to the ledger line.
  The selections of these prints do not filter `CO_YEAR` (the desktop formulas do, `:9187`, `:10494`, `:10520`, one
  database per year): the web keeps every year in one database and every ledger print reads across years, bounded by the
  dates (WP-23), with the same carried-opening and party rules as the Ledger. An Ac Purc request with a blank account
  prints every party, as the desktop does when the box is empty (`:10527`); the drill-down always sends an account. The
  printed page follows the Crystal layouts (`ledgerInOutPrint.ts`: LedrInOut landscape with the Jma and Udr halves,
  AcSaleWhRpt / AcPurcWhRpt party and voucher groups, AcPurcRpt party / In-Out / voucher groups) and is rendered with the
  CSS page size so LedrInOut prints landscape; `format=html` on the export returns the page for the tests. Every party of
  Ac Sale and Ac Purc starts a page (U432). A return in Ac Purc prints its own figures without a minus sign on its lines, its
  voucher and its In / Out total; only the party and the report total take it off, as in the file. LedrInOut prints a
  dash in the Jma Wt and Udr Wt columns, because the file sets the fine of a line to 0 (U433, U479). One line differs from the file on
  purpose: when a voucher holds the same item twice at one touch, the file prints the labour, the other charge and the
  amount of the first record beside the weights of both, so the paper lacks money that its own total has; the web adds
  them up.
- _U32 Hallmark Sale totals walk (WP-S3)._ Kasar goes on to Employee, Bank Name and Narration, then Save, as the desktop
  does (`TR_SALE_HM.cs:13594-13600`, tEmpCode :12913, tBankName :14018, tVchDesc :12950); Bank Name is its own box, not part of the
  Cheque row. The Order Amt and Old Gold / Silver rows are read-only totals here (their amounts come from the order and
  old metal grids), so a non-zero one enters the first row of its grid and the walk ends there (the desktop returns to the
  totals grid after the grid; the web grid is left with Tab), and with no rows the walk skips it. On a T book the desktop
  opens the Gold / Silver URD Purchase form from the Old Gold / Silver row (:13644-13716); the web keeps its linked-purchase
  panel (WP-T1/T3 design) and the walk does not open it. F2 opens the UPI rows from the Cash Amt box here; on the desktop
  it is on the Cash row's first cell (:13720-13727). The Narration F1 list is for the A / E editions only (:12950) and is
  not built in Lite. Tag Opening's date F1 (`TR_TAG_OPBL.cs:11926`)
  opens UT_USER_REQUEST, which the Lite edition does not have, so it is not offered (`web/apps/web/lib/userRequestGate.ts`).

- **Purchase Invoice print (G04, WP-P1F).** The desktop opens one Crystal file per book (`TR_PURC.cs:13978-14062`):
  PurcBillA4Gst on a T book, PurcBillA4 otherwise. The web builds each as HTML from its spec (`purchasePrint.ts`) and
  prints one document per ticked Print Menu copy (`copies=OD`). Differences, all recorded:
  - The plain file always reads ORIGINAL, as the desktop's `@InVoiceTipe` formula does; the Gst file ledger balances
    are not printed (`@OsPrint = 'N'`), as on the desktop.
  - Closing balance (PUR-284): in PRINT mode the desktop overwrites the `Cr[1]` slot that held `ClAmt = ...` with
    `InVoiceType = ...` (`TR_PURC.cs:13613`, `:13658`), so a bill sent straight to the printer shows 0.00 (measured, WIN2
    D4). Not copied: the web prints the real closing balance.
  - Balances (PUR-285): Sum(CR - DR), then Cr above zero and Dr otherwise (`DC_Main.cs:1451-1466`). The number format of
    each field decides on the minus (`rpt_formats.json`): PurcBillA4 has NotNegative, so a debit prints "500.00 Dr"; only
    SalesBillVr, SalesRtnA4 and the closing silver of the wholesale bills keep it. No desktop paper seen yet. Silver has two
    decimals unless `SILVER_THREE_DIGIT` is Y (PUR-286). `MsAcBal`'s DATA_TYPE filter is not applied (a Lite company is 'C').
  - The item name falls back to the item code and the HSN to the group's HSN; the file prints ITEM_MAST.IT_NAME and
    ITEM_MAST.HSN_CODE only.
  - Not built: KrRecVch / KrRecVchGst (Karigar Receive, edition B), OldItmSaleVch (Old Item Sales, edition S), and the
    registration-specific `PurcBill<book>` file of one client (`SSRegSrNo = XX000XXXX`, `TR_PURC.cs:14056`).
- **Approval Isu / Rtn row arithmetic and save (WP-V3F: B215, U224).** The row calculation (`CommPassTotal`,
  `TR_APR_ISU.cs:3724-4314`) runs in the grid as each cell changes (`web/apps/web/lib/approvalRow.ts`) instead of when the cell is
  left, so a typed value shows its worked columns at once; the result is the same. A row with no Rate or no Labour rate
  keeps an Item Amt / Lbr Amt typed in the cell (the web grid has no separate lump-sum cell). The L Type of a new row is
  the company setting `MsLbrType`, read once `/settings` answers. After Save the form clears to a new voucher and the
  Print Menu opens as on the desktop (`:6430-6445`); the web also keeps the line `Saved - Approval Issue #n` above the
  form because the browser has no tab title to confirm the save.

- **Sale line Tot Amt / Tax% / Net Amt (WP-T3G: U209).** The cells are the desktop's columns 35-37 (`TR_SALE.cs:8950-8958`)
  at the end of the row's Enter path; Net Amt Enter starts the next row (`:13138`). The totals step of `CommPassTotal`
  (`:11290-11816`, core `saleLineTotalsStep`) runs when a cell is LEFT, as on the desktop, because a taxed row moves money
  out of the labour each time it runs; between leaves the row previews it. Not ported: the MRP branch (column 30
  non-zero prices the row from its MRP and clears rate, labour and Oth Amt, `:11270-11288`) and the per-registration
  branches (`XX000XXXX`, `XX000XXXX`); an MRP row keeps its cells as given. A labour amount the step wrote is sent as that
  amount with its derived rate beside it (the desktop's column 27 against its tracker 77); a later labour-cell or
  weight edit prices it from the rate again (`:10448`, `:11135`).
- **Sale line GST columns (WP-T3G: U25).** The Sale writes SL_DETL `ITM_CGST_AMT` / `ITM_SGST_AMT` / `ITM_IGST_AMT` as
  0 and line `TAX_PRC` 0 unless typed, as the desktop does (`TR_SALE.cs:15365-15491`, `:15437`). The web's own line
  readers that the desktop does not have for a sale (GSTR-1 HSN section, the HSN summary report and the e-invoice built
  from a sale voucher; the desktop's e-invoice reads its own E INVOICE book, `TR_SL_EBILL.cs:9422`) take the bill's rate
  for a 0 line and split the line's `IT_TAX_AMT` (the header tax spread, `:16138-16164`): all IGST when the header has
  IGST, else two halves (`web/apps/api/src/modules/shared/saleLineGst.ts`). Rows that carry their own columns (E INVOICE book) keep them.
- **One linked old-gold purchase per bill; a bill with several counts them all (B394, decided by the Mac, 1 Jan 2027).**
  The desktop's Old Gold / Silver cell opens TR_PURC, which looks up the purchase already linked to the bill
  (`PR_DATA.SL_BILL_NO` / `SL_BILL_DBCD`) and opens it for editing (`TR_PURC.cs:13724-13741`); the changed purchase is
  saved under its number and its amount goes into the cell (`TR_SALE.cs:16491-16496`). Win(2) saw this on the lab
  desktop (D8, bills A and B). The web does the same: another amount typed on the bill, or the Old Gold button, opens the
  linked purchase; the screen offers no second purchase (the "+ Another Old Gold purchase" button of WP-T3G is gone).
  A second purchase exists on the desktop only when the operator forces it (Cancel in the purchase, a new voucher, the
  bill picked in Sl Bil No's help). Then the desktop's cell shows the new purchase alone and the bill over-asks: bill
  total 53,972, purchases 20,000 + 5,000, the cell 5,000, O/S 48,972, while the customer owes 28,972 (D8, bill C). The
  web's Purchase menu never links a purchase to a sale (the link is set only by the bill's own Old Gold path), but a
  bill brought from the desktop, or sent through the API's list form, can hold several. The web does not copy the
  over-ask: the bill's Old Gold, OLD_GL_AMT / OLD_GL and the BILL_OS reduction count ALL its linked purchases
  (`billOldMetalCell`, `web/apps/api/src/modules/sales/linkedOldPurchaseSale.ts`), so path C reopened and saved on the
  web asks 53,972 − 25,000 = 28,972. Every purchase credits the party through its own Purc_Ledr. The purchases are
  written in the sale's transaction and linked by the exact SL_BILL_* key (owner decision 2B), not re-linked by date,
  party and amount at the sale save (`:16016-16024`). On a cash bill (00045) the desktop stores CASH_AMT as the whole
  total (53,972) while the bill shows the cash after old gold (33,972) (D8, bill B); the web stores the same grossed-up
  CASH_AMT (`TR_SALE.cs:15071-15080`, `linkedOldMetal.ts`), so it is left as it is.
- **Rights of the linked old-gold purchase (B389).** Not an adaptation: the web follows the desktop. The Old Gold / Old
  Silver cell of a sale or a sales order opens TR_PURC on 043 / 044 directly (`TR_SALE.cs:18756-18834`,
  `TR_SALE_ORD.cs:11127-11175`), without the View check the Purchase menu makes (`MDI_FORM.cs:7039`). TR_PURC reads
  Edit, Delete and Print of 'Purchase' (`TR_PURC.cs:10998-11005`); its Save checks Edit only in edit mode
  (`:12439-12441`) and its Delete checks Delete (`:13429-13431`). So a new linked purchase does not need any Purchase
  right; it goes with the sale's or the order's own right. Changing a saved one needs Purchase Edit; removing one needs
  Purchase Delete. A purchase sent back unchanged with the bill (the screen does this when the other metal changed) is
  left exactly as stored, and no right is asked. The window's reads (`GET /purchases/item-info`, `/entry-helps`,
  `/next-lot-no`, `/next-tag-no`) accept the View right of Purchase, the Sales Invoice or the Sales Order. A user who
  comes in through a sale's right gets only what the window draws: the tax help, the Column Setup, the item and the
  day's fine rates, without the party details or the narration list. That answer says `oldGoldWindowOnly`, and the
  Purchase screen, which opens on it, then shows "You Have No Rights....." and no form. The Purchase vouchers, their
  print and their save stay on the Purchase right (`web/apps/api/src/modules/rbac/oldGoldWindowReads.ts`). B394 (decided by the Mac,
  1 Jan 2027): a reopened bill's Old Gold edits its linked purchase, which needs Purchase Edit; without it the save says
  "You Have No Rights....." and the bill and the purchase stay as they were (`TR_PURC.cs:12439-12441`; a removal the same,
  `:13429-13431`). A reopened bill with no linked purchase yet takes its first one as a new entry (TR_PURC finds none and
  stays in Add mode, `:13724-13741`), so it goes with the bill's own right. A request that leaves a stored purchase out
  never removes it: only `remove`, which names each one, deletes, and that needs Purchase Delete. Still different: a
  user without Purchase View sees the bill's old gold amount and weight but the stored purchase does not open for them
  (the desktop has no View check there, so such a user with the Edit right could change it on the desktop). Decided by
  the Mac, 1 Jan 2027: it stays so, because in Lite a menu without View shows nothing of that menu; the bill itself still
  opens and saves unchanged for that user.
- **Ledger Report voucher-wise Gold and Silver summaries and the With Weight print (WP-R1J, G111, G52).** With "Vch Summ"
  ticked the desktop walks the voucher grid and runs twelve (Gold, `Gold_Summ` `RP_LEDR.cs:8437-8658`) or eleven (Silver,
  `Silver_Summ` `:8659-8870`) `INSERT` sources per voucher into the shared `FINE_DATA` table before Crystal opens
  `JmUdFineHzSummVch` / `JmUdFineHzSumm` or `JmUdFineSlSum` / `JmUdFineSlHz`. The web runs the same sources as one read-only
  `UNION ALL` joined to the voucher grid (`ledgerSummSql.ts`: one row per book, number and entry time, the Date being the
  entry date, `:7716`, `:7914`) and stages nothing (the unscoped `DELETE FROM FINE_DATA` at `:8440` and `:8665` is not
  ported). The sources are read for the voucher's own year, because the web keeps every year in one database. The
  `MsMfgType = "J"` rows (ISR 12-15, `:8571`) and the `XX000XXXX` OUTWORD / INWORD rows (ISR 17-18, `:8604`) are not
  ported, as for the Gold print. The Silver summary stops on an empty location (`:8667`) as the Silver print does.
  The Crystal null default is assumed for `{ITEM_MAST.IT_TYPE} <> 'G'` of `JmUdFineSlHz`: a row with no item (the money
  legs) is kept. Gold balances are formatted at two decimals (`:8607`), Silver at three when `SILVER_THREE_DIGIT` is Y,
  else two, and written at `0.000` (`:8826`, `:8856`). The Print question "Hz Repor With Gold and Silver...." (`:6226`)
  prints `AcWithWtSumm` ("Vch Summ" ticked) or `AcWithWtGold` over the account's `AC_DATA` rows; its title never carries
  "Branch - " because `MsLcBoxShow` is true only for the Enterprise head location (`MS_OPNCOMP.cs:1417-1426`). The main
  report's own Detail section of the Hz layouts (a second amount line under the sub-reports) is not drawn.
  On the desktop the two halves are separate reports whose lines run down independently; the web puts a line of each side in
  one row, so that a page can end between two rows (`ledgerHalvesPage.ts`, U433).
- **WhatsApp share button (X03, owner decision D6).** The desktop sends the bill itself: the Print button
  (`TR_SALE_HM.cs:11842-11846`) calls `WappReport` (`:12006-12033`), which sends `"Dear : " + party + " Bill No = " + vchNo +
" Total :" + total + " " + SmsDetail` (`:11612`; the Os Amt prefix only when `MsOsBillSms = Y`) to `MsCountryId + party
mobile` through a WhatsApp client, only when the mobile is longer than 5 characters, a second copy to the admin mobile
  (`:11848`, `:12036-12060`), and not on an edit (`:11619-11622`). The web sends nothing from the server (decision D6).
  Every voucher screen's recent-voucher list (`VoucherList`) carries a **WhatsApp** link beside Print: it opens
  `https://wa.me/<mobile>?text=<message>` in a new tab, with 91 added to a 10-digit mobile (`MsCountryId` defaults to 91,
  `MS_OPNCOMP.cs:1120-1123`; the web does not read `CO_SET.COUNTRY_ID`). The message is the desktop's text with the voucher
  type, the date and the company name added: `Dear : <party> <type> No = <no> Date : <dd/MM/yyyy> Total :<amount> - <company>`;
  the link carries nothing else. A party without a mobile (5 digits or fewer, as on the desktop) gets a disabled button with
  the tooltip "The party has no mobile number". Not built: the admin copy, the `Os Amt` and `SmsDetail` (`MSG_DETL`) parts,
  attachment, the on-print auto-send, and WhatsApp on the Print Menu dialog itself (the list row is the one shared place).
- **WhatsApp on Approval Isu and Rtn (AIS-015, decision D6).** With the Whatsapp box ticked the desktop's Print sends the bill
  to the party (`TR_APR_ISU.cs:6771-6781`). The web shows a **WhatsApp** link beside Print of an opened approval voucher, the
  same link as in the other vouchers' lists; it is greyed for a party without a mobile. Nothing is sent by itself.
- **Stones on a Tag Cancel line without a tag (TCN-042).** The desktop writes the blank tag id into a number column, so its
  whole save fails (`TR_TAG_CAN.cs:5227`). The web greys the stone grid of such a line and refuses it. Neither saves.
- **Sales Order: Lbr% worked out again from LbrRate (SOR-125), left out.** On a row without tax the desktop does it only while
  the Lbr% column is shown (`TR_SALE_ORD.cs:7149-7156`); the Lite setup hides it (`COL_MAST` SALE_ORDER Lbr% N). Where it is
  shown, the next cell takes the rounded percentage for a typed one and works the rate out from it (`:6803-6814`): with the
  rate 6000 a typed labour rate of 455 becomes 7.58 % and then 454.80. The web keeps the rate that was typed.
- **A Purchase column no Lite operator can reach (PUR-122), left out.** LesTch% has a width only on the OLD ITEM SALES grid
  (`TR_PURC.cs:6191-6193`). A desktop that is moved to the web keeps the stored value. NetFine shows when the company's
  setup shows it (`COL_MAST` PURC_AC NetFine, N in the Lite setup; PUR-070).
  Wh Sales' NetFine, on the issue and the receive grid (WHS-108, WHS-173), is left out because the Lite column setup hides
  it (`WH_ISU` and `WH_REC` NetFine N) and Lite has no menu that changes it.
- **Rows and columns of the Lite voucher grids (C10).** As on the desktop, Enter on the last cell opens the next row, Ctrl+D
  removes one after "This Row Record will Removed permantley ?" (`TR_SALE.cs:11825-11832`, `TR_PURC.cs:6398-6403`,
  `TR_CASH.cs:2104-2126`), and the company's column setup alone decides which columns show. The earlier web additions, the
  row's × button, "+ Add line" and "All columns", are gone; they stay on the menus outside Lite. A value of a column that
  is not shown comes back unchanged on an edit. On Sales the desktop
  empties the hidden cells of a row only when Enter walks over them; the web does so for a new row, and a row of the
  reopened bill keeps them.
- **The Print Menu after a save takes the cursor (U350).** MS_PRINT is a modal window (`ShowDialog`). The web's menu is a
  window in the centre of the screen, over the form, that keeps the cursor and gives it back to the form when it closes; after a save that is the voucher number box (`TR_SALE.cs:14069`). The document opens in a browser
  window, which the browser allows only from the operator's own key or click: that is Print in the menu.
- **Item grid scrolls in its own box (WP-S5, U02).** The desktop's item grid is a fixed control inside a 1366x768 form
  (`TR_SALE.cs`, `TR_PURC.cs`, `TR_SALE_ORD.cs`, `TR_KR_ISU.cs`, `TR_SALE_RTN.cs`, `TR_TAG_OPBL.cs`, `TR_APR_ISU.cs`) and
  scrolls inside itself. The web draws the grid in a box whose height follows the window (`web/apps/web/lib/itemsBox.ts`,
  `max(240px, 100vh - 360px)`; Tour / Tour Return and Tag Opening use their own limits), so added rows never push the action
  bar off the page. WP-L1 replaced the stacked panels with the desktop form layout (next entry).
- **Desktop form layout of the voucher screens (WP-L1, U02).** Sales, Purchase, Sales Return, Wh Sales, Sales Order,
  Purchase Return, Hallmark Sale, Tour, Tour Return and Company are laid out from their forms' `InitializeComponent`
  geometry (captions left of 22 px boxes, the grids at the desktop's place and height with their own scroll, e.g.
  `TR_SALE.cs:5059` MSG 1162x108, `TR_PURC.cs:4452/4586`, `TR_SALE_RTN.cs:2542/2676`, `TR_WH_SALE.cs:4922/5056`,
  `TR_APR_ISU.cs:2124`; the totals list beside the footer panels, `MSG2_TOTAL` `TR_SALE.cs:5205`, `TR_PURC.cs:4581`,
  `TR_SALE_RTN.cs:2671`, `TR_WH_SALE.cs:5051`), so each fits 1366x768 with no work-area scroll (`globals.css` `desk-form`,
  cases `voucher-shell.chrome.fits-1366x768.*`). Architecture-specific differences: the layout is CSS over the web's own DOM,
  so the tab and Enter order stay those of the web screens (already matched to the desktop's TabIndex) even where a panel
  is drawn elsewhere (Sales draws the grid above the settlement panel, whose boxes come first in the DOM); a grid box keeps a
  minimum of the desktop's height and grows with a taller window; a lookup list typed into a grid cell opens as a fixed
  overlay so the grid's box does not cut it off; the web-only live-rate and party-balance strip sits at the right of the
  title line; the recent-voucher list (`VoucherList`, the desktop's F1 list) opens from the action bar over the form, as the
  F1 window does; Sales Order's own web list "Recent Sales Orders" is a toggle under the form. The web-only panels that were
  already behind toggles (Sales "Settlement and invoice fields" and "Posting accounts and flags", Purchase "More header
  fields") stay behind them; no desktop field was dropped. Purchase's settlement hint text
  ("blank = full on credit") is not drawn in this layout. Sales (Win(2) round 4, U02): the web-only "Saved — Voucher #"
  note with its document buttons opens in one panel over the form above the action bar, with a Close button, instead of
  below the form; the print is the Print Menu's (`BtnPrint_Click`, `TR_SALE.cs:16263-16264`); the old metal exchange
  (`MSG_OLD` 710x73) draws its caption, Add button and "No exchange" note on one line and its grid only once it has a row, so
  the form also fits before a book is chosen and on an estimate book (cases
  `voucher-shell.chrome.fits-1366x768.sales-no-book`, `.sales-after-save`).
- **Year Create "Create Year" and Print on the shared bar (WP-S5, U04).** The desktop bar is Print, Save, Cancel, Delete, Exit
  (`MS_YEAR.cs:592-657`). The web's Save is captioned "Create Year" and sits in the shared bar with Print, Cancel and Exit
  (Alt+P/S/C/X); Delete is not offered (see "Year Create Delete"). Company has New and Edit as lead buttons of the same bar;
  it opens, as the desktop does, on a blank new company (see "Company opens on a new company").
- **Rate Unfixed only for UAE (WP-S5).** `chkRateUnFix` is invisible in the designer and shown only when `MCo_SName = "UAE"`
  (`TR_PURC_HM.cs:3703`, `:6941-6944`); the Purchase screen asks `GET /purchases/entry-helps` (`rateUnfixOffered`, from
  `CO_MAST.CO_SNAME`) and draws the box only then. A stored `RATE_UNFIX = 'Y'` still travels with the voucher. Sales does the
  same (`TR_SALE.cs:13741-13744`, `GET /sales/entry-helps`).
- **Letters in a figure box (B338).** The desktop reads a box with `Val`, so letters, a lone `-` or a lone `.` are 0. The
  Lite voucher screens read them with `vbVal` (`packages/core`). **Open, for the other editions:** screens that still read
  with `Number(v || 0)` (bullion, estimate, labour sale, melting, manufacturing, repair and others under `app/(app)/txn`)
  can break off when such text is typed.

- **Wh Sales after Save (B244, B147).** Like the desktop, Save and Update clear the form, Voucher No shows the book's
  next number, and BtnPrint_Click runs on the saved voucher (`CurPrnVch`, `CLEAR_DATA`, `BtnPrint_Click`,
  `TR_WH_SALE.cs:13427`, `:13438-13439` of the NextDm build; Rate Cut and Wh Quotation are the same form). A user without
  the print right gets "You Have No Print Rights.....". Otherwise the Print Menu opens over the cleared form for the
  saved voucher (`:13623`, U350), with the print file chosen last. The MS_PRINT dialog and printer choice are a
  local-printer mechanic. Wh Quotation has one layout, so its menu has no Duplicate.
- **Purchase refuses a hallmark charge without hallmark tax (WP-H3, B243).** With `PURC_WITH_HMTAX` N the Purchase menu
  opens TR_PURC (`MDI_FORM.cs:7866-7890`), which has no Hallmark Amt, Hallmark GST % or Hm Tax code (`HM_AMT` / `HM_TAX_*`
  are written only by `TR_PURC_HM.cs:7853-7856`), so the web screen shows none of them. The desktop cannot receive such a
  value at all; the web API refuses one on a PURCHASE book in that mode (`Hallmark charge is not allowed: this company
purchases without hallmark tax (Purchase With Hm Tax = N)`) instead of posting the HMEXP legs, so an older screen or
  another client cannot write what the desktop never does. TAG PURCHASE books and setting Y are unchanged.

## Win(2) final QA part 2 (U262-U268)

- **Party has no Lcs No box (U267, C5-21).** The source's `MS_ACCT` form has `tLcsNo` (TabIndex 17, `LCS_NO`), but the
  running Lite desktop draws no such box (Win(2) `Q-party-3-desk.png`: Pan No runs the full row, then State). The web
  copies the running Lite screen: no box and no Enter stop; a stored `LCS_NO` is read and saved back unchanged.
- **Tag Opening print choice (U265).** After a Save the desktop runs `CLEAR_DATA` and `BtnPrint_Click`
  (`TR_TAG_OPBL.cs:11133-11138`), whose `MS_PRINT` choice prints the label report once (it has no copy caption). The web
  opens the shared Print Menu; Print or View opens the saved voucher's labels once, whichever copies are ticked. The saved
  voucher number and its tag numbers are named under the form (B34), since the cleared grid no longer shows them. The row
  auto-save (U18, `TempSave`) keeps the voucher open, as before.
- **Wh Sales, safer answers (WP-FX6).** Where the desktop accepts or drops something without a word, the web says so and
  saves nothing: a receive row with a weight or value but no item (`TR_WH_SALE.cs:13240` leaves it out), a form with
  nothing in it, or with received or paid money alone (`:12914` clears it; G343), and a leg
  whose account the book does not have (`Ac_Ledr.cs:613-779` leaves it out, and the voucher does not balance). The two
  silver legs 07 and 14 are the exception: a book without the silver accounts posts none, as on the desktop.
- **New Print Insert refuses an empty name (WHS-055).** The desktop adds whatever the box holds to `PRINT_MAST` under company
  01, the list every company reads (`TR_WH_SALE.cs:17320-17328`), so an empty box leaves an empty print name there. The web
  asks for a name.
- **Wh Sales tag without its id (WHS-256).** On an opened voucher the desktop asks the operator to enter a tag again when the
  row lost the tag's internal id (`TR_WH_SALE.cs:12847-12856`); on a new one it looks the id up. The web finds the tag by its
  number at the save in both cases, under a lock, because other users may have moved it since the voucher was opened.
- **Wh Sales bill pictures (C8, WHS-369).** With `WH_BILL_IMG = Y` the desktop copies the pictures of the bill to
  `IMAGE_DATA` (`TR_WH_SALE.cs:13380-13417`) for its report to read. The web reads the same pictures when it prints: one
  shared scratch table would mix the prints of two users.
- **Wh Sales row stock and closing balance (WP-FX6).** `ItmStk` (`TR_WH_SALE.cs:11368-11422`) shows the first lot of the
  item when a row names a lot; the web counts the lot named. The closing balance of an opened voucher is read fresh; the
  desktop goes on from the figures it read when the voucher was opened.
- **Wh Sales hidden labour cells are blank (B248).** TR_WH_SALE hides each issue-grid column whose COL_MAST
  `WH_ISU` row says `YES_NO = 'N'` (`MSG_CLEAR`, `TR_WH_SALE.cs:8228-8245` of the NextDm Lite build; the installer company
  hides Lbr%, LType, LbrRate and LbrAmt) and `MSG_EnterCell` blanks every hidden cell the Enter path walks over
  (`:8423-8449`), so a tag's labour (`:10683-10685`) is gone once the row goes from ItAmt to OthAmt and the bill carries none.
  The web has no cell-by-cell walk, so it applies the end state: the Wh Sales / Rate Cut / Wh Quotation screens leave the
  hidden labour cells out of the grid and blank them on a picked tag (`GET .../entry-helps` `issueHiddenColumns`), and the
  API blanks them on every issue line it saves for those books (`wholesaleHiddenCells.ts`). A desktop operator who saved a
  row without walking past ItAmt could keep the tag's labour; the web never does. A company that shows the cells keeps the
  tag's labour.
- **Sales: a Lite MRP tag prices into the labour (B157).** TR_SALE hides the Sales grid's Mrp cell when COL_MAST
  `SALES` Mrp says `YES_NO = 'N'` (`MSG_CLEAR`, `TR_SALE.cs:8963-8979` of the NextDm Lite build; the installer company also
  hides Lbr%, LDisc% and LDiscAmt). A picked tag's Mrp (`:12481`) makes every CommPassTotal take the MRP branch (TotAmt =
  Mrp, ItRate / ItAmt / LbrAmt / LbrRate / OthAmt blank, `:11109-11165`); the Enter walk then blanks the hidden Mrp
  (`MSG_EnterCell`, `:9148-9154`) and the TotAmt leave puts the total in LbrAmt (`:11245-11252`), so the bill saves
  LBR_AMT = MRP, ITM_AMT 0, ITM_MRP 0 (Win(2)'s live Lite test, 25,000). The web has no cell-by-cell walk, so it applies the
  end state: the Sales screen leaves Mrp out of the row fields and shows the walked row on the tag pick
  (`GET /sales/entry-helps` `hiddenColumns`), and the API saves every grid tag line of a Sales book that way
  (`saleLiteMrp.ts`; approval and order-tag imports and reopened rows are not walked). A desktop operator who saved right
  after the pick, without walking past Mrp, would keep ITM_MRP with LBR_AMT 0; the web never does. A company that shows
  Mrp keeps the web's pricing as before. The same walk blanks every other hidden cell it crosses (cols 2-11 and 14-36 but
  4, 6, 8: `MSG_EnterCell` fires at each step, `:9143-9173`; Win(2) D2): the API saves every Sales grid line of a Lite
  deployment with the hidden Style, Bag, Ght%, GhtWt, Touch and West% blank and Fine = NetWt + GhtWt (`:10753-10760`),
  Counter and a shown RtWith kept. One difference remains: the web SL_DETL has no FIX_WEST_PRC column, so col 16 (saved 0 on
  the desktop) is not stored.
- **SL_ROW_CHANGE decides whether a tag row is walked (B265).** The hidden-cell blanking above (B248, B157) is the desktop's
  Enter walk, and `CO_SET.SL_ROW_CHANGE` switches it off for a picked tag: the setting is read for the open company
  (`MS_OPNCOMP.cs:673`), a blank one is 'N' (`:749-751`), and only an exact 'Y' counts. With 'Y' a tag picked on the grid's
  last row ends in a new row with the cursor in its TagNo (`TR_SALE.cs:12716-12733`, `TR_WH_SALE.cs:11004-11021`), so the
  picked row keeps every hidden cell of the tag (labour type, rate and amount, touch, ghat, Mrp). A tag picked on an earlier
  row, and a row without a tag, are walked as with 'N'. The web screens do the same (`GET .../entry-helps` `rowChange`) and
  the API leaves the tag lines of such a company as they come (`saleRowChange.ts`). A Sales row that keeps a hidden Mrp is
  priced at it (Tot Amt = Mrp, no rate, item amount, labour or other amount, NextDm `:11109-11165`). Differences: the web grid
  can hold spare blank rows, so a row with only blank rows below it counts as the last; and an API caller that sends a tag
  line under 'Y' is taken as the last-row case. New companies have 'N', as the installer's.
- **A used Sales Order is edited and deleted (B262, B264).** The desktop save (`TR_SALE_ORD.cs:8925-9650`) checks nothing, and
  the delete (`:9663-9692`) refuses only a reserved tag that is already sold; neither reads TAG_SALE, TAG_GEN, DESIGN_ISU or
  the sale's SL_ORD_ADJ `-` row. The web does the same: an edit keeps the flags and the `-` row, a delete leaves the `-` row
  behind, and each writes its audit entry as before. The desktop sale edit writes back the order rows it loaded without
  looking the order up (`TR_SALE.cs:14568-14590`, `:15506-15560`), so the web sale edit keeps the sale's own saved order row,
  for no more than it held, when the order is gone. A line added to a saved order takes the previous row's OLD_SRNO + 1
  (`TR_SALE_ORD.cs:5543-5550`). Tour Order keeps the web's refusal.
- **Long tag numbers on labels are shrunk (U283).** A tag number too wide for the label's tag box is printed in a smaller
  size so that all of it shows; the desktop's Crystal field has a fixed size and would clip it.
- **Approval Isu tag rate from the rate master (B249).** `TR_APR_ISU.cs:5073-5111` prices a picked tag from RATE_MAST:
  the voucher date's row of the item's group, else the rate view loaded at login (`DC_Main.RtView`, `MS_OPNCOMP.cs:1373-1392`).
  The web reads both in `GET /tour/tag-rate` with the rate view as the business day's rows, as Sales' tag scan does; the
  screen asks after the pick and works ItAmt / NetAmt from the answer.
- **Company opens on a new company (U273).** As on the desktop, Load ends with `BtnCancel_Click` = `CLEAR_DATA` and the
  cursor in Co Name (NextDm `MS_COMPANY.cs:5627-5628`, `:5633-5700`): add mode, the next Co Code (highest code + 1, two
  digits), every box blank, Report Hader Company, Work Type Retail, Metal Type Gold; Cancel clears to the same state
  (`:6641-6650`). The web keeps its New/Edit lead buttons (U04); a company of the list opens ready for typing, as on the
  desktop (`:5759-5846`, `:6294-6299`; CMP-005). Lite still refuses to save a second company.
- **Balance TrFr with no later year (U275).** The desktop says "There Are Not Found New Year Please Creat New Year And
  Try...." on activation (NextDm `BtmSchm.cs:2033-2066`) and leaves every button live; the web does the same, with the
  focus on "Ac Balence" (`:1334`, the desktop spelling). A button still asks its question; Yes then repeats the message
  and sends nothing, where the desktop would run its statements against a year database that does not exist (Ac
  Balence would first `UPDATE AC_MAST ... AC_MAIN_GR`). Nothing is written without a Transfer Year.
- **Data Import behind Ctrl+O (U276).** The desktop hides Other → Data Import each time it builds the tab and shows it on
  Ctrl+O (NextDm `MDI_FORM.cs:11707-11710`, `:12432-12436`). The web sidebar lists it after Ctrl+O and hides it again
  when the operator leaves for another screen (the web has no tab to rebuild); a screen that owns Ctrl+O (Company's Co
  Type unlock) keeps the key.
- **User Create data types (U278).** The desktop form has no data-type controls (`MS_USER.cs` InitializeComponent
  `:780-1298`, NextDm the same). Coordinator decision 21 Dec 2026: the Lite edition (code L) shows none, and a Lite user
  is saved with the defaults (all types, default All); the other editions keep the per-user Data types A / B / All and
  Default data type of the owner decision of 25 Nov 2026.
- **Dash for zero on four RP_ALL prints (U270).** Crystal's per-field "show zero values as" is not in the extracted .rpt
  XML, so the fields come from the Lite desktop prints (WIN2-QA-3 Q5-02): Purc Reg CASH / CARD / Kasar, Order Advance
  Card / Chq / OldGold / Old Silver, Sales Item Wise Other and MRP (and Bill Date dd/MM/yy), Approval InOut Panding print
  `-` (MRP rows nothing) where the desktop does (`zeroText` on the RP_ALL column). Totals whose zero the screens do not
  show keep their number.
- **Ledger Report drill-down Bill column and Ledger Date (G118, B149).** The desktop fills the Bill / BillNo cell from a
  DataView over PR_DATA, KR_DATA, MFG_DATA, SL_DATA, RATE_CUT_DATA filtered by book and voucher number only
  (`RP_LEDR.cs:6891`, `:7098-7104`, `:7915-7919`), inside one year's database; the web keeps every year in one database,
  so the bill is matched in the ledger line's own year as well (`accountLedgerDrill.ts`). The double click's From is
  AC_MAST.LAST_DATE when it is after the year's opening (`:6691-6724`); the web reads the party master's dd/MM/yyyy text
  (or an imported ISO date) and answers the moved From with the drill-down, which the From box takes.
- **Approval Adj over every year (B154).** `btnAprUpdate_Click` (NextDm `MS_UPDATE.cs:8242-8270`) filters no year: in
  the desktop that is the session year's database. The web keeps every year in one database and so re-marks the issue
  lines and tags of every year of the company and location. The desktop's last UPDATE joins BAR_DETL on company, tag and
  VCH_SRNO only, so it could mark a tag of the same number and serial in another location that its own reset never
  clears; the web joins the location too.
- **List prints (U397, U399b-U403, U406, U429-U433, G342).** Outside the four RP_ALL reports these pages are drawn from their Crystal files too, every
  text, figure, line and box at its place, size, colour and number format, with the company, address and title on every page:
  AcSummLdr, AcLedger (Ledger and Cash Bank), TagHuIdRpt, TagStkRpt, TagItmSumm, the five Stock Report files, GSTR_3, AprBill,
  the Tag Stock Summ and Counter prints, ItemLedger, AcWithWtSumm / AcWithWtGold, AcSaleWhRpt / AcPurcWhRpt / AcPurcRpt, LedrInOut
  and the prints of Gold, Silver and JmaUdr: the four JmUdFine files with Vch Summ ticked, JmUdFineHz / JmUdFine,
  JmUdFineSlHz / JmUdFineSl and JmUdAmt without it
  (`docs/tools/rpt_print_forms.py` writes `web/apps/api/src/modules/reports/listForms.ts`; `crystalPage.ts` draws it). The
  approval voucher prints no stone rows, because the file suppresses that section. The files' own
  number formats are kept where they look odd: the item line of Tag Stock Summ has its gross in two decimals under totals in
  three (`C7-rt-tag-summ-yes-viewer-desk.png`), and so have ItemLedger's Balance Gross and the Isu Gross of its opening and
  closing lines. On every print a total stands once, under the last line (U428).
  A right-hand heading too wide for its box prints in letters of the same height, 0.82 as wide, for the desktop's Arial
  Narrow (U409). A figure as wide as its box, which would touch the one before it, prints in narrower letters too (U410), and
  the short name of a book in a half of a ledger is cut at its box as on the desktop, `GLUR` for GLURD (U411,
  `V-G111-silver-hz-desk.png`).
- **Gold, Silver and JmaUdr with Vch Summ off (G342).** `ledgerFinePrintPage.ts` draws the five files. No figure is left out or
  added twice for these four faults of the files, which are not copied:
  - JmUdFine and JmUdFineSl print one line for a group of `{@ItemKey}` and add up its first record only
    (`JmUdFine.xml`, `OnChangeOfGroup`). Two money legs of one voucher, such as cash and bank of a receipt, have the same key
    (`RP_LEDR.cs:8274-8276`: SR_NO 10 or 11, ISR_NO 901 or 902), so the second leg is missing in the lines and in "Closing
    Balance". The web prints a line for every leg.
  - They join the stones of a bill (`SL_IDTL`) by the voucher, so a bill's stones repeat under each of its lines. The web prints
    them once, under the first line.
  - JmUdFine closes the Cr fine with the labour total (`{#RTotal5}` in `{@FilneCrTot}`) when the opening is not a Jama one;
    JmUdFineSl has the right field, `{#RTotal15}`, and the web uses that in both.
  - The two halves of JmUdAmt select from the From date on, also past the To date and of the other data type, while the totals
    under them take the chosen dates and type only. The web lists the rows that the totals add up.

  "Closing Balance" of JmUdAmt is the sum of the lines without the opening, as in the file. A zero in the lines of JmUdFine
  prints nothing; the file's number formats could not be read and no desktop picture of the three pages exists yet.

- **Data Backup Print right before the path (U162).** `BtnBkp_Click` reads the form's UserPrint before the path
  (`UT_BKP.cs:1203-1212`); the web screen asks the session's rights (`GET /me`) when Backup is pressed, then checks the
  destination, and the download route refuses again on its own.
- **Ledger Report, Stock Report InOut and Tag Stock prints from the Crystal layouts (G117, G120, G121, G122).** The
  desktop stages the grid in a shared table (`LEDR_AC_DATA`, `TAG_STOCK_PRINT`, `RP_LEDR.cs:6128-6164`,
  `RP_TAG.cs:8523`, `:8528-8540`) or hands Crystal a selection formula over `AC_DATA` / `MAIN_STOCK`
  (`RP_LEDR.cs:6353-6365`, `RP_STOCK.cs:5943-5973`); the web builds the same rows from the screen's own query and stages
  nothing. The pages follow `extraction_output/rpt_xml` AcSummLdr, AcLedger, ItemLedger, TagStkRpt and TagItmSumm
  (`ledgerAcPrints.ts`, `web/apps/api/src/modules/reports/stockReport/itemLedgerPrint.ts`, `tagStockPrint.ts`): sections, groups, captions, suppress rules,
  totals and number formats, and since U397 the Crystal positions and fonts (ItemLedger: U430); the page number is a CSS page-margin box. The AcLedger
  title is the Crystal-control path's "Ledr Report As On <To>" (`:6337-6343`), the one the Lite desktop printed
  (`C7-ledger-print-after-no-desk.png`); the summary print's title takes the To box (`:6175`) while its figures, like the
  grid's, run through today. ItemLedger's first column is the book's short name: the year's stock relation
  (`carriedStock.ts`) carries no `MAIN_STOCK.VCH_TYPE`. In Tag Summ the desktop's 'N' Crystal path names `TagStkRpt`
  over the summary rows (`RP_TAG.cs:8546-8565`), whose blank TagNo its own record selection drops, so it would print an
  empty page; the 'O' path and Summ (`:8755-8790`) print `TagItmSumm`, which the web prints for both buttons. Each
  Ledger layout and the InOut print also offer an Excel of the printed rows, as the In Out prints do; the Ledger layouts
  need the print right (`RP_LEDR.cs:6101`), the InOut print and its Excel the view right only (`RP_STOCK.cs:5855-5976`).
- **Purchase settlement legs: UPI (B252).** Purc_Ledr posts cheque 18/19 on
  `PR_DATA.BANK_AC` and card 20/21 on `PR_DATA.CARD_AC` (`Ac_Ledr.cs:444-450`). TR_PURC has no UPI cell and PR_DATA no
  UPI column, so the screen shows none and the server refuses a UPI amount on a purchase (PUR-171). A card amount without a card account is refused as on the
  desktop (`TR_PURC.cs:12414-12419`, PUR-177). Every other leg and day-book row takes the source's own code
  (`Ac_Ledr.cs:377-468`, `Ac_Rojmel.cs:119-175`; coordinator decision B255), not the older build of the 2024-25 data.
- **Sale on the walk-in party with old metal above the bill (B254).** `TR_SALE.cs:19359-19373` tests the cash party code
  `00045`; the web applies the same Os Amt 0 rule to the web-provisioned company's walk-in account `WALKIN`, which holds
  00045's role (`web/apps/api/src/modules/masters/walkInParty.ts`).
- **Gold and Silver, question No: the frame runs to the foot of the page (G398a).** The frame and the column rules of JmUdFine
  and JmUdFineSl start in the page header and end in the page footer (`JmUdFine.xml:596`, `:648-698`,
  `EndSectionName="Section15"`; the footer's Line12 closes the frame, `:1816`). On the desktop they run down to the foot of
  every page (`D2-gold-no-off-p1-desk.png`); the web stopped them, and the footer's rule, right under the closing
  (`Z20-lgNoff-print-web.png`). `crystalPage.ts` now draws them as one fixed layer, which the printer repeats on every sheet,
  from where they start in the heading to the footer's rule at the foot of the page, and keeps that foot free of lines
  (`html({ frame: true })`, used by `ledgerFinePrintPage.ts` only; the footer's rule is laid out in a cell, as a band is; the
  PDF renderer prints a table footer once, so on a full sheet the last line stands right above that rule; checked on A4 PDFs of
  four sheets of each file, `orchestration/compare/evidence/G398/`; `JmUdFineSl.xml:605`, `:657-707` end in its page
  footer the same way). The order prints keep their own engine
  (`orderReportLayout.ts`, G393).

## Built-in accounts under both codes (C13)

The desktop names some accounts by number in its source or its `TAX_MAST`. A company made on the web has the same
accounts under names; a company moved over from the desktop keeps the numbers, which are never renamed.

| Account                 | Number | Web                             | Desktop line             |
| ----------------------- | ------ | ------------------------------- | ------------------------ |
| Cash on hand            | 00001  | `CASH`                          | `BOOK_DETL` slot 2       |
| Purchase old gold       | 00010  | `OLDGOLD`                       | `GROUP_MAST.PURC_AC`     |
| TDS                     | 00013  | `TDS`                           | `Ac_Ledr.cs:112-114`     |
| Order advance           | 00020  | `ORDADV`                        | `Ac_Ledr.cs:131-133`     |
| Cash sales (cash party) | 00045  | `WALKIN`                        | `TR_SALE.cs:19125`       |
| TCS                     | 00081  | `TCS`                           | `Ac_Ledr.cs:96`          |
| GST                     | 00085  | `GST`, on a purchase `GSTINPUT` | `Ac_Ledr.cs:94, :397`    |
| Hallmark expense        | 00096  | `HMEXP`                         | `Ac_Ledr.cs:440`         |
| Hallmark income         | 00097  | `HMCHRG`                        | `Ac_Ledr.cs:107`         |
| Fine kasar              | 00098  | `FINEKSR`                       | `RP_LEDR.cs:8270, :8813` |
| Interest income         | 00061  | `INTINC`                        | `RP_LEDR.cs:8282, :8928` |

- **One list** (`web/packages/core/src/accountPairs.ts`) for the API and the screens. The cash party and the order counter
  party are the same party under either code: old metal against a sale of `WALKIN` is bought on 00050 and paid in cash as
  on 00045 (`TR_PURC.cs:13724-13740, :15087-15090`), and an order advance held on `ORDADV` gets its ledger pair.
- **A posting without a configured account** takes whichever code Party Master has
  (`web/apps/api/src/modules/masters/builtInAccounts.ts`). With neither, the save is refused and names the account; the
  web used to post to a code the company did not have.
- **Sales, Hallmark Sale and Sales Quotation** open on the company's own cash party.
- **Data Refresh** leaves a `WALKIN` bill of an older web version alone when it has a cash-paid ledger pair, which 00045
  never gets: open the bill and save it. Its old metal moves to 00050 with that save.
- **All other numbers in our code were read through on 27 December (lane E10).** Four places knew only the installer's:
  the Gold and Silver ledger prints left out the fine kasar of a Wh Sales bill, and its interest fine (B403); Party
  Opening wrote its contra pair to book 017, which a company made on the web does not have, so no ledger row followed: it
  now goes to the company's own outward Contra book, `CON`, with the next number of that book (B404); the Ac Code help of
  Tax did not list the TDS account (B405); a silver group made by Exel Import of Items named accounts 00004 and 00009
  instead of `SLVSALE` and `SLVPURC` (B406).

## Mac audit: reports and company utilities (WP-A4, U154-U161, G123)

- **RP_ALL band labels (U155).** A Crystal band prints its group label or total caption at the x-position the template
  gives that field (`C7-rt-ord-summ-no-viewer-desk.png`: the group `N` under "Design No", "Total :" beside Pcs). The web grid
  has no column of band names and prints the label in the line's first empty data cell (`web/apps/web/lib/rpAllLabel.ts`);
  the per-field x-positions are binary in the `.rpt` (Q08), so a caption can sit a column left of where Crystal puts it.
  The CSV / Excel export keeps its band column (`web/apps/api/src/modules/reports/rpAll/exportRows.ts`).
- **Year Create on an existing year (U160, coordinator decision 21 Dec).** `BtnSave_Click` deletes the year's row and
  inserts it again with the typed dates (`MS_YEAR.cs:1170-1201`); the web rewrites the same `YEAR_MAST` row in place with
  the same values (one database, the row keeps its identity). The desktop decides "new or existing" with
  `SELECT * FROM YEAR_MAST WHERE CO_YEAR = ...` without the company (`:1153-1167`, one year table per company database);
  the web asks within the company. Moving CL_DATE does not move saved vouchers: a voucher dated after the new closing date
  stays where it is, as on the desktop.
- **Cash Bank Excel total row (U159).** When the last grid row has no Party Name the desktop writes "Total :" into that
  row (`Rows.Count - 1`, `RP_CASH_BANK.cs:3315-3320`); the web keeps the movement and puts the total under it, as its grid
  does.
- **Order Cancel tag grid (G123).** The screen sends the tag grid as the operator left it; the server reads each row again
  from its order line (`TAG_SALE = 'N' AND TAG_STK_LESS = 'Y'`) and refuses a row whose line no longer holds its tag, so a
  grid that went stale while open cannot release a tag twice (`web/apps/api/src/modules/sales/orderCancelTags.ts`
  `orderTagsOfGridTx`). The typed cells then stand over the line's, as the desktop writes them (`TR_SL_ORD_ADJ.cs:3610-3652`).

## Rights per company and master columns (WP-SEC1)

- **Form rights belong to one company.** The desktop writes every `USER_SET` row with the literal company `'01'`
  (`MS_USER.cs:2012-2036`, `:2431`) and reads it by location and user name only (`MDI_FORM.cs:7041`). The web keeps every
  company in one table, writes the session company and reads, replaces and checks rights within it
  (`web/apps/api/src/modules/rbac/authorization.ts`, `formRights.ts`). Migration `20261222100000_user_rights_per_company`
  gives each active login that has no rights of its own in its company a copy of the ones it was using there. Run the same
  statement again after loading `USER_SET` rows from a desktop database: it adds only what is missing.
- **The user type comes from the login that signed in.** The desktop reads it once, at sign-in (`MS_LOGIN.cs:605-610`), and
  Company → Open keeps it (`MDI_FORM.cs:7473`). The web has a login per company: a user of the sign-in company stays a user
  in every company opened from it, also where the same name is an administrator; to work there as one, sign in to that
  company. The sign-in login must still be active (`web/apps/api/src/modules/rbac/authorization.ts`).
- **User Create is for administrators.** The desktop opens it for every login whose `USER_SET` row has the view right
  (`MDI_FORM.cs:6965-6980`), and a new user gets every right (`MS_USER.cs:2002-2037`), so any staff login could make itself
  an administrator there. On a web address that can be reached from outside the shop the routes are administrator-only; a
  User login gets the desktop's "You Have No Rights....." (practical test P1-05, 26 December 2026).
- **Master saves name their own columns.** `POST`/`PUT /masters/:name` accept the master's keys, required columns and form
  fields by their exact names and answer 400 `unknown-columns` to any other key. A CSV import leaves out the read-only
  columns an export carries and says so.
- **Stored credentials are write-only.** A master list answers `<COLUMN>_IS_SET` instead of an integration password or key;
  a save with the box left blank keeps the stored one, a typed value replaces it.
- **A refused entry is told in plain words.** The desktop shows the SQL Server text; the web says what to correct (too
  long, already used, not a number) and keeps the database's own text in the server log under the request id
  (`web/apps/api/src/modules/shared/databaseFault.ts`).

## Mac audit: Stock Report and Tag Stock lows (WP-A5, U150, U153)

- **Stock Report G / I / P (U150, RST-079, U338).** The desktop source previews every key (`KeyPreview`, NextDm
  `RP_STOCK.cs:2797`, `:3942-3978`), but on the running desktop a G, I or P typed in a code box is only text. The running
  program decides: in a text box the letter is text, anywhere else (the date boxes included) it runs Group, Item or
  Product. An open help or message takes its own keys. Up and
  Down go to the summary grid from every control (`:3997-4000`) except a drop-down, where they choose the option.
- **Stock Report Excel (U150).** The columns, the hidden ones included, the empty line, the serial numbers and the
  captions are the desktop grid's (`:3232-3297`; `web/apps/api/src/modules/reports/stockReport/excel.ts`), downloaded as a
  file instead of opened in Excel. Voucher number and date are text cells (dd/MM/yyyy), where Excel automation would
  convert the text itself. A result with no row writes the captions only; on the desktop the captions are there only when
  an earlier run on the same form left its columns.
- **Tag Stock bottom bar (U153).** The desktop's seven buttons stand in its order (`RP_TAG.cs:2230-2335`); the web's own CSV
  and Checks stand before them. Counter is not shown in Tag Summ, whose rows carry no tag and no counter for the
  counter templates to group; the desktop leaves the button there.
- **tag Wt Change (U153, coordinator decision: copy the desktop).** `BtnTagWtChange_Click` (`RP_TAG.cs:10188-10241`) prints
  `TagWtChangSplit.rpt` over the `LBR_ISU_DETL` lines of the book `TAG WT CHANGE`. No Lite menu writes that book and the web
  has no `LBR_ISU_DETL` table, so the web prints the page with its title, captions and GRAND TOTAL and no line, without a
  query. The company heading is printed as on the other Tag Stock pages. It needs the Print right, as every web print does;
  the desktop button tests none.

## Year change (WP-P9)

- **The desktop's year change is two menus.** Year Create restores a backup of the previous year's database and deletes
  every dated row from it, so it carries no balance (`MS_YEAR.cs:1361-1397`, `DeleteOldYear_Data` `:1403`); Balance TrFr
  then carries accounts of main group below `3` and the stock, orders and approvals still open (`BtmSchm.cs:2724-2812`).
  Sales, purchase, income and expense accounts start the new year at zero.
- **Year-End Close and `POST /years/carry-forward` are not in Lite.** No desktop edition has such a menu; `Ac_Final.cs`, whose
  closing they read, runs only from Final Reports (Standard). `/utilities/year-end` is therefore classified Standard
  (`docs/handbook/web-route-editions.json`), the carry-forward route has the same right, and Lite answers both with
  `edition-unavailable`. Both take only the company's own years and only the year after the closing one.
- **Year-End Close carries what Balance TrFr carries (G345; owner's decision 2026-12-31).** Year-End Close and the
  carry-forward route run Balance TrFr's own party carry: the accounts whose main group, from the account's AC_GROUP row
  first and else its own AC_MAST.AC_MAIN_GR, is below `3` (`BtmSchm.cs:2686`, `:2695-2709`; the B375 rule of
  `web/apps/api/src/modules/shared/partyAccounts.ts`), each written like the desktop's opening legs (`Ac_Ledr.cs:9-28
AcOp_Ledr`): SIGN blank on money, `+` on credit fine, `-` on debit fine, one row per metal and data type, dated the day
  before the year opens. Sales, purchase, the gold accounts `00003` / `00008`, KASAR, ROUNDOFF and every other account of
  main group `3` and up (or with no account) start at zero, as on the desktop; the opening is therefore not balanced by
  itself, as the desktop's is not. Until G345 the close also carried those accounts; a close now takes away the legs such
  a run wrote into the new year for them (book `000`, BOOK_NAME `BAL TRFR`, its `OPBL CORR` correction, or the legacy
  ACOP / `OPENING` / voucher `1`) and leaves every other row, hand-keyed openings included
  (`web/apps/api/src/modules/ops/yearEnd.ts`). The preview lists the same accounts with the same sums. The web-only
  guard that left the closing-valuation book `999` out of the close is gone with it: Balance TrFr counts every book, and
  the web writes no book `999`.
- **A carried opening the shop changes or deletes (POP-043, IOP-032; C9).** The desktop writes over the row of the new year's
  database (`TR_AC_OPBL.cs:2625-2840`, `TR_ITM_OPBL.cs:1414-1517`). The web has every year in one database, so the carried
  rows stay and new minus carried is posted beside them: AC_DATA legs with BOOK_NAME `OPBL CORR`, MAIN_STOCK rows with
  `ITM CORR`, in book `000` of the new year. OP_DATA and ITM_OPBL hold the new figures. A reader of the new year and one
  across years both show them; the closed year keeps its own. A delete is a correction down to zero, and an emptied
  carried item keeps an ITM_OPBL row of zeros. Balance TrFr again removes the correction, as the desktop's does
  (`web/apps/api/src/modules/shared/carriedOpening.ts`, `carriedStock.ts`).
- **An old-year voucher changed after the carry.** On both sides the carried rows stay until Balance TrFr runs again. The web's
  Ledger Report reads the parties of the earlier years, so it follows the change at once; the balance on a voucher screen
  and Party Opening follow after the next Balance TrFr. The desktop's follow only then, everywhere.
- **The operator is told that the carry is out of date (B326; C14).** The desktop says nothing. On the web the reply to a
  save, change or delete of a voucher names the new year when the voucher's year was already carried (header
  `X-Year-Carried`), and the page says "The balances of 2026-2027 were already carried to 2027-2028. Run Company > Balance
  TrFr again ..." until it is closed or Balance TrFr is opened. Data Refresh > Account > Party Opening in the new year
  lists each account whose carried opening is no longer the closing of the year before, with both figures, instead of
  counting it as a match; it never carries by itself (`web/apps/api/src/modules/ops/carriedYear.ts`). Party Opening works its
  location-wise contra opening out each time it opens (`TR_AC_OPBL.cs:2246`); that says so only when an amount moved (B453).

## Year change: C14

- **A code with a balance and no account in Party Master (B324).** The desktop's carry reads `AC_DATA LEFT JOIN AC_MAST` and
  keeps `B.AC_MAIN_GR < '3'` (`BtmSchm.cs:2695-2709`), so such a code has no main group and is dropped without a word. The
  web looks for them before it writes anything, names each one with its balance and stops; nothing is carried until the
  account exists. A code whose rows add up to nothing does not stop it.
- **Dates that overlap another year (B325).** Each desktop year is a database of its own and MS_YEAR does not compare dates
  (`MS_YEAR.cs:1140-1201`). Here the years of a company share one database, and a day may belong to one year only: Save is
  refused, for a new year and for a changed one, and names the year in the way.

## Sales: cash party, credit notes, item type (WP-FX4)

- **Cash party's Cash.** For the cash party (`00045`, on a web company `WALKIN`) Cash is `Round(Tot Amt - old metal - advance
  - kasar - UPI, 0)`, written again over a typed one (`TR_SALE.cs:19125-19148`; `web/packages/core/src/saleBill.ts`
`walkInCashFigures`). The desktop leaves a cheque, card, scheme or credit-note amount in that figure, so a card payment
would be booked as cash too; the web takes them off. Measured on the desktop (issue #480, question 17): a bill on
`00045`with a part card payment posts the full total as cash and the card on top, so the party ends in credit and the
cash book holds money that was never received. The architect decided on 22 Dec that the web does not copy it. The same
holds for a T-book bill with a linked URD purchase: its Cash, and the`CASH_AMT` it stores grossed up by the old metal,
are less the card, cheque, scheme and credit-note amounts (`web/apps/api/src/modules/sales/linkedOldMetal.ts`). The
bill print takes the same amounts and UPI off its "Cash Amount" row, where the file's `@Cashamt`leaves them in; a bill
moved over from the desktop with a card on`00045` therefore prints the cash less the card. Such a bill saved on the web
    before this keeps its stored figures until it is saved again.
- **Credit notes of a return book without a type.** The desktop help lists the returns of books whose `BOOK_TYPE` is the sale
  book's (F for an estimate, `TR_SALE.cs:6529-6540`). The web's own Sales Return book `SRT` was provisioned without a type
  while its Sales book is a T book, so a return book without a type offers its notes to every sale book. The server looks
  each note up again under a lock and stores the key it found, never the request's
  (`web/apps/api/src/modules/sales/saleCreditNotes.ts`).
- **Credit-note rows saved with a blank year and book.** They count as used on the return of the same number and location of
  the bill's own party; an edit of the bill writes the key. A row whose return is gone stays for no more than it held.
- **Item type of the sale book.** The desktop checks it in the grid's cells only; the web checks it again in the save. A line
  that comes from an order or an approval, or that the stored bill already has, is not checked, as the desktop fills those
  rows without the cell's lookup.

## Sales: where the web is safer (WP-FX12)

- **Rate from a typed item amount (SAL-202).** The desktop writes `amount / weight + ghat weight` into ItRate
  (`TR_SALE.cs:10858`), which adds grams to rupees, while the row is priced `(NetWt + GhtWt) x rate` (`:10799`). The web
  divides by NetWt + GhtWt (`web/packages/core/src/saleItemRate.ts`). Without a ghat weight both give the same rate.
- **Cash of a cash-party bill paid by UPI (SAL-558).** The save writes total less advance and kasar when Cash is blank
  (`TR_SALE.cs:15071-15080`) although the whole bill was paid by UPI, so the money is booked twice. The web stores the
  cash that was taken.
- **Old gold rows of F and R books.** `TR_SALE.cs:18843-18847` counts the in-bill rows only for book type M. On T the web
  refuses them unless the stored bill has them (use the linked URD Purchase); on F and R, which Lite does not have, it
  counts them rather than losing them from the bill.
- **Discount of the whole bill (SAL-541).** The desktop saves it and posts the item credits without the party's debit
  (`Ac_Ledr.cs:64`, `:90`), an unbalanced voucher. The web refuses it.
- **Tag without a serial (SAL-528).** The desktop looks it up on a new bill and refuses it on an edit
  (`TR_SALE.cs:14827-14844`). The web refuses any tag that is not in stock, with the desktop's text.
- **Lock date on an edit (SAL-534).** The desktop checks the new date only (`TR_SALE.cs:14897`), so a bill can be moved out
  of a locked period. The web checks the old date too.
- **Loose stock below zero (SAL-550)** is checked again in the save, not only when the row is typed.
- **Approval line of a removed row (SAL-049).** The desktop frees it at once, before the bill is saved
  (`TR_SALE.cs:11834-11842`); a bill that is then left unsaved keeps a line that is free. The web frees it in the save.
- **Outstanding row when an edit moves the bill to the cash party (SAL-579)** is removed; the desktop leaves the old
  party's (`TR_SALE.cs:15562-15564`).
- **Order line of a removed row (SAL-635)** is freed; the desktop leaves it sold (`TR_SALE.cs:15936`).
- **Deleting a bill (SAL-648, SAL-649).** The desktop also deletes card and member receipts of the bill
  (`TR_SALE.cs:16179-16195`). No Lite screen writes them; the web leaves imported ones alone.
- **Linked returns (SAL-691, PUR-292, WHS-417, WP-FX15).** See the next section.
- **Change log of an edit (SAL-636)** is written in every edition, not in Enterprise only. **An apostrophe (SAL-458)** can
  be typed.

## Linked returns (WP-FX15)

The desktop deletes or edits a bill without looking for a return of its goods (`TR_SALE.cs:16113-16330`,
`TR_PURC.cs:13415-13460`, `TR_WH_SALE.cs:13508-13600`). A sold piece that came back on a Credit Note is then in stock twice, and
a purchased piece that went back on a Debit Note is out of stock twice. The web refuses while the return stands and names it,
in any year (`web/apps/api/src/modules/shared/linkedReturns.ts`):

- **Delete** of a sale, a purchase or a Wh Sales with a return: "This bill cannot be deleted: its goods came back on Credit
  Note 00001 (book 346) of 30/03/2026. Delete that voucher first."
- **Edit** that takes a returned tag off, or brings a loose item below the weight that came back. Other changes are saved.
- **Approval Isu** needs nothing new: the desktop refuses the delete (`TR_APR_ISU.cs:6627-6643`) and the web the edit.

## Sales: where the web is safer (WP-FX14)

What Lite cannot reach, so it is not built:

- **Order tag of a "tag stock less" order (SAL-084).** `ORD_TAG_STK_LESS` is set only on the settings form of the higher
  editions (`UT_SETTING_MAIN.cs:9309`), which has no Lite menu; a new company has N (`MS_YEAR.cs:1531`).
- **Bills of the phone app (SAL-427, SAL-618).** F1 on the party of a new bill lists the bills of book 033 and of books
  marked for mobile entry (`TR_SALE.cs:17200`) and deletes the source bill at the save (`:15957-15960`). Only the phone app
  writes them and Lite has none. On the web F1 opens the party help.
- **A new print file (SAL-454).** The box adds the name of a Crystal file on the shop's PC to `PRINT_MAST`
  (`TR_SALE.cs:20393-20416`). The web prints its own templates.
- **Typed old gold and old silver weight (SAL-486).** A double click unlocks the two cells (`TR_SALE.cs:18030-18038`). On an
  estimate the next total writes them again from the exchange rows (`:19098-19118`); on a tax book they come from the linked
  purchase.

Where the web differs on purpose:

- **Loose pieces (SAL-060).** A piece that another bill has sold meanwhile is refused at the save, and so is one piece on two
  rows; the desktop sells it twice. A web bill saved before this change sold a loose piece without its serial, so that piece
  still shows in the list. Nothing in the data tells which piece it was, so no row was changed.
- **Order rates (SAL-102).** The help's `A AND B OR C AND D` (`TR_SALE.cs:12069`) also lists lines of other companies and
  locations. The web keeps both halves inside the bill's own.
- **PAN box (SAL-451)** fills a blank PAN only, never one that another user typed meanwhile.
- **Number taken by another user (SAL-546).** The desktop tells before it saves; the web gives the number inside the save, so
  the same message follows it.
- **Esc (SAL-658)** also compares the money taken, so a typed Cash is not lost. The desktop compares the item figures only.
- **Capitals (SAL-457)** apply to the Sales form as on the desktop. The desktop also swallows the apostrophe; the web takes it.
- **Bills with a hallmark charge (SAL-460, SAL-566)** from an earlier web version keep it and show its box. New bills have none.
- **Day-book codes (SAL-608).** A bill saved before has the older build's row codes until it is saved again. They only order
  the rows of one voucher; no figure depends on them.
- **Esc in the Old Gold / Old Silver window (B440)** closes it only while nothing was typed (`TR_PURC.cs:13494-13538`). The
  desktop compares the tag totals only, so there Esc drops a typed item row; the web counts the lines, the tags, the tax,
  the discount and the round off, as on Purchase (PUR-272). Cancel is the desktop's Exit: it closes the window as it is.
- **The "Saved" note leaves by itself (B443).** The web's note over the form (U02) goes with the first thing typed in the
  form, so it never covers the next bill; Close still takes it away. Cash and Bank vouchers use the same note.
- **The Pan No box (SAL-451, B450)** stands over the form, above the action bar; the desktop draws it in the form (`:5452`).

## Data Refresh and Balance TrFr (WP-FX11)

- **Vouchers dated before the year opens (DRF-009).** The desktop's Account button deletes the postings of every voucher of
  the book and posts again only those dated on or after the opening date (`Ac_Ledr.cs:28-58`, `Ac_Rojmel.cs:221-335`), so an
  order or wholesale voucher with an earlier date loses its ledger and day book. The web lists it as unverified and keeps
  its postings.
- **Older day-book row of a wholesale voucher (DRF-009).** An older desktop build wrote row 13 as a metal row; the present
  one writes money (`Ac_Rojmel.cs:247`). The web does not rewrite such a voucher.
- **Wh Sales Return is checked, not repaired (DRF-009).** The desktop's Account button posts these vouchers again
  (`MS_UPDATE.cs:2624-2626`). The desktop company has no `WH RTN` book, so no voucher of it exists to compare with; the web
  lists what differs and changes nothing until one has been seen.
- **Remarks (DRF-016).** The desktop deletes every remark of a book and writes those of its vouchers (`Ac_Tax.cs:534-760`).
  The web writes the missing and different ones and leaves a remark that no voucher has.
- **Support tools behind Ctrl+O (DRF-036 to DRF-041, DRF-043).** The desktop shows these one-press correction buttons to any operator who
  presses Ctrl+O on the form (`MS_UPDATE.cs:2283-2300`). The web has them on the Data Repair page for administrators, each with
  a preview and a record. Every one of them works in the open company only (B361 to B364). "Rebuild party opening balances"
  (`MS_UPDATE.cs:32662-32695`) reads one year on the desktop; the web has all years in one table, so of the earlier years it
  counts parties only, and an opening keyed for a trading account in the year itself stays (B387).
- **SrNo Mast Update and A Stock Set (DRF-042, DRF-044).** Ctrl+O shows these two on Data Refresh itself, because they only
  fill in what is missing (`MS_UPDATE.cs:31913-31942`, `:32489-32518`). The desktop's click asks for no right; here they are
  under the screen's Print right like the other actions (G225), show what they would do first, and can be undone.
- **Delete all tag stock (DRF-045).** `MS_UPDATE.cs:31871-31911` deletes the tags and loose openings of the location and turns
  tagged sales into loose ones, with no undo. It loses stock data, so the web does not have it.
- **Crm Data (DRF-046).** It belongs to the CRM pack, which Lite does not have.
- **Buttons and boxes without effect (DRF-007, DRF-027).** Save, Print and Delete on Data Refresh do nothing
  (`BtnSave_Click`, `BtnPrint_Click`, `BtnDelete_Click`, `MS_UPDATE.cs:2309-2332`), and the date boxes count only when posting by day is on, which the installer leaves off. The web
  has neither.
- **Balance TrFr, Ac Balence: Last Visit (BTR-013).** The desktop writes the last voucher date and book of the closing year on
  the party of the next year's database (`BtmSchm.cs:2658-2674`), where the Last Visit report later replaces them
  (`RP_CUST.cs:974-985`). The web has one party record for all years; a date written there would stand in the report of the new
  year instead of the party's latest voucher, so the carry writes none.
- **Balance TrFr, Item Stock: average touch (BTR-027).** The desktop stores the average touch on the item before it carries the
  stock (`BtmSchm.cs:2852`). The web works out the same touch for the opening fine and does not write the closing year's item
  (WP-23).
- **Balance TrFr, Approval: marks (BTR-040).** The desktop first sets the "returned" and "on approval" marks of the location
  again (`BtmSchm.cs:3934-3955`), because its copy goes by them. The web decides from the return, sale and wholesale lines
  themselves, so a wrong mark cannot lose or add a line, and the button writes nothing (WP-23 Q1, Q8). Approval Adj in Data
  Refresh sets the marks, with a preview and an undo.
- **Balance TrFr: other buttons (BTR-005, BTR-011).** Scheme, Dhiran, Loan, Time Ldr, Reparing, Vp, Order Traking and Bullion
  carry books that have no Lite menu; Print, Save and Delete do nothing. The web shows none of them.

## Year Create (WP-FX11)

- **No backup files (YCR-018).** The desktop builds the new year's database from a backup it makes of the open one
  (`MS_YEAR.cs:1326-1332`). The web adds one year row to its one database and changes no voucher, stock or balance, so there is
  nothing to restore; Data Backup stays the way to save a copy.
- **No year is ever cleared (YCR-017, YCR-019).** The desktop takes a data file of the target year that is already there as it
  is, and then deletes the rows of every other year, of all companies, from about 90 tables, and all bank reconciliation
  dates (`MS_YEAR.cs:1308-1336`, `:1403-1503`). In the web's one database that would lose those years, so it is not copied: a new
  year adds one year row; a year that exists, also one with vouchers, keeps all its data and only its own dates are
  written, with the Edit right.
- **Codes and dates that cannot work (YCR-021, YCR-022).** The desktop saves an empty year code and any two dates
  (`MS_YEAR.cs:1140-1201`). Every voucher is bounded by these dates, so the web refuses an empty or longer code and a closing date
  before the opening, and fills an empty date from the code.

## Masters and tools (C3)

- **Passwords (USR-012).** The desktop makes a password capitals and cuts it at 15 (`MS_USER.cs:1068-1091`, `:1783-1795`) and
  compares it as plain text. The web keeps a hash of what was typed, small letters included, up to 128 letters (D34): capitals
  only would make every password weaker, and nobody on the web has one from the desktop. Any 8 to 128 letters are taken, also
  `12345678` or the user's own name (owner decision, 1 Jan 2027); only where many shops sign in on the internet
  (`APP_MODE=saas`) are those refused (`web/apps/api/src/modules/auth/password.ts`).
- **Users, their rights and a pause (owner addition, 1 Jan 2027).** The list under User Create shows for each user what they may
  do and whether they are paused, and opens their rights. The desktop can only delete a user (`MS_USER.cs:2067-2093`). A paused
  user keeps name, password and rights, is signed out at once and cannot sign in (`web/apps/api/src/modules/rbac/userPause.ts`);
  nobody pauses themselves, and one administrator who can work always stays.
- **Another user's password (USR-012).** The password boxes of User Create show dots but are no password boxes for the browser,
  which offered the administrator's own saved password there and put it into the new user with one click.
- **Deleted users (USR-026).** The desktop deletes the user and the rights (`MS_USER.cs:2081-2084`). On the web the user leaves
  the list and every session ends at once; the name can be used again. The rows stay, switched off, because the web's record of
  who saved what names the user (D35).
- **Data Import, No on the question (DIM-027).** The desktop says "Process Are Complete...." and closes although nothing ran
  (`UT_IMPORT.cs:8422`, `:8443-8444`). The web stays on the screen and says nothing.
- **Buttons that do nothing (BTR-011, DRF-007).** Print, Save and Delete of Balance TrFr (`BtmSchm.cs:2622-2646`) and of Data
  Refresh (`MS_UPDATE.cs:2309-2332`) have empty handlers. The web leaves the buttons out.
- **The question at the end (DBK-014).** The desktop asks "Do your Want to Take Backup Now" at Exit (`MDI_FORM.cs:10861-10885`).
  A browser cannot ask when its window is closed, so the web asks at Logout. Yes opens Data Backup, and its Exit signs out.
- **Tags twice in stock (DRF-041).** The web gives the second piece a serial of its own in every table that names it, in one
  recorded step with a preview; the desktop writes them one by one (`MS_UPDATE.cs:8692-8858`).

## Party Opening and Item Opening (WP-FX11)

- **Row removal (POP-027).** Ctrl+D removes a bill row; the desktop has no key for it.
- **Esc after a changed bill text (POP-050).** The desktop compares the three opening boxes only and closes, losing the text
  (`TR_AC_OPBL.cs:2878-2900`). The web goes to Save.
- **Delete of one set of books (IOP-037).** The desktop's Item Opening delete goes by the metal type alone and removes the
  opening stock of data types A and B together (`TR_ITM_OPBL.cs:1513`). The web removes the session's data type only, as its save
  does.

## Tag Print (WP-FX11)

- **Saved hallmark numbers (TPR-029).** The desktop shows them only for a typed tag; for tags of a voucher or the stock the
  boxes are empty and Save writes the empty boxes over the stored numbers (`:5303-5349`, `:5051-5075`). That loses data, so
  the web shows and keeps them.
- **A label file of the shop's own (TPR-039).** The desktop prints any `.rpt` of its Report folder. The web has the layouts of the
  four standard files; another name prints as BarPrint10, and the screen says it.

## Company, Books and Daily Rate (WP-FX11)

- **Company: data type names (CMP-024).** The names of the data types A,
  B and C count only in editions A and E (`MDI_FORM.cs:12555-12630`), so Lite does not have the panel behind the double-click on
  Gst No.
- **Company: Gst No (CMP-011).** The desktop box takes 30 letters, its column 15 (`MS_UPDATE.cs:32386`). The web box takes 15.
- **Company and Books: two users (CMP-034, BKS-038).** The desktop's later save overwrites the earlier one
  (`MS_COMPANY.cs:5931-5975`, `MS_BOOK.cs:2625-2628`). The web refuses it and asks to open the record again.
- **Company: delete (CMP-042).** The desktop removes every row of another company at once (`MS_COMPANY.cs:6124-6267`). The web
  hides the company and purges it after 30 days.
- **Books: transaction and accounts (BKS-020, BKS-028).** The slot grid follows the chosen transaction at once, so the slots
  saved always belong to it; the desktop waits for Enter (`MS_BOOK.cs:2968`). An account code the company does not have is
  refused; the desktop saves it when the cell is left with an arrow key (`MS_BOOK.cs:2316-2340`), and vouchers of the book
  then post to no account.
- **Daily Rate: prices typed by hand (DRT-015, DRT-016).** Enter on the silver rate compares with the saved rate on the desktop
  (`MS_RATE.cs:2338-2349`): a second Enter overwrites a price typed by hand, and a rate typed back to the saved one leaves the
  prices of the wrong rate. The web compares with the rate the grid was last priced by, so neither happens.

## Reopened figures with more decimals (WP-FX17)

- **Tag Opening, Only Tag Entry and Wh Sales.** A reopened row shows weights as `0.000` and purity, rates and amounts as
  `0.00`, as the desktop does (`TR_TAG_OPBL.cs:10292-10379`, `TR_WH_SALE.cs:12443-12541`). A figure stored with more
  decimals (a touch of 91.666, a silver fine of 1.234) shows them all, and a save without a change writes it back. The
  desktop shortens the cell and saves the shortened figure, which loses weight; the web does not copy that.

## Approval, Order Cancel and Tag Cancel rows (WP-FX9)

The function ledgers in `docs/parity/functions` name each row. Everything not listed here follows the desktop.

- **Saved date and the lock date (AIS-055, ART-027, ORC-039, TCN-048).** The desktop compares the lock date with the date on
  the screen only, so a voucher of a closed period can be opened, dated past the lock and saved. The web tests the
  saved date too and refuses, on every voucher (`web/apps/api/src/modules/finance/lifecycle.ts`).
- **A voucher saved with every row taken off (AIS-063, ART-037, TCN-056).** Both delete it. The web writes `DELETE_DATA` as its
  Delete button does, where the desktop's save logs nothing, and an Approval Rtn emptied this way opens its issue lines
  again, where the desktop leaves them marked returned. It needs the edit right only, as on the desktop.
- **Rows the desktop drops or empties without a word.** A weight without an item (AIS-061) is saved by the desktop under a
  blank item; the web names the row and saves nothing. A stone without an item (AIS-068, `TR_APR_ISU.cs:2990`) is
  left out by the desktop; the web refuses the save.
- **An Approval Rtn line that is taken off (B363, ART-024).** Taking a line off with Ctrl+D, or deleting the return, opens the
  issue line again on the web. The desktop's own delete reopens the issue line (`TR_APR_ISU.cs:6666`); only a line taken off
  with Ctrl+D is forgotten, because the save has already removed the row that names it. Goods that can never be returned are a
  loss, not a rule.
- **A tag two users take (AIS-064, TCN-057).** The desktop saves both, so one tag goes out twice. The web refuses the second.
- **Approval links.** The web clears `BAR_DETL.APR_ISU` of a tag taken off an issue (AIS-072) and opens the issue line of a
  line taken off a return (ART-035); the desktop leaves both flags as they were. An issue line that came back or was
  billed cannot be taken off (AIS-073), a billed issue cannot be deleted before its bill (AIS-081), a return belongs to
  the party of its issue (ART-025) and a tag comes back only by its issue line (ART-020). The desktop tests none of these.
- **A return whose issue line or tag record is gone (ART-042)** is changed and deleted as on the desktop
  (`TR_APR_ISU.cs:6101-6103`, `:6664-6670`). One case stays refused: a row may not leave the return when its piece would then
  be neither in stock nor on an open issue line. The desktop takes it out of stock and no list shows it again
  (`web/apps/api/src/modules/tour/approvalReturnLinks.ts`).
- **Order Cancel amounts (ORC-020).** AdjAmt has no bound on either side. The web refuses an AdjAmt above the open advance only
  when another voucher used the advance after the screen showed it, so two operators do not pay one advance back twice.
- **Two orders on one Order Cancel.** The desktop never sets SR_NO (`TR_SL_ORD_ADJ.cs:3526-3582`), so the second row has the
  key of the first: the save stops with a key error and leaves the first row without its postings (seen on the desktop,
  27 Dec 2026). The web numbers the rows and saves both orders.
- **Order Cancel tags.** A voucher of tags alone also gets its `TEMP_BOOK_DATA` row (ORC-043); the desktop writes none, and its
  delete by hidden number can then take another voucher's row. The tags of a second order are added below those of the
  first (ORC-029), Ctrl+D also works in the order grid (ORC-026), and an edited voucher keeps the order line of each tag
  (ORC-053). The desktop overwrites the rows or the link, and the tag stays blocked.
- **`RE_TRFR` (ORC-046, TCN-059, PRT-164).** The web tables have no such column; only the branch transfer reads it, which Lite does not have.
- **A lot chosen on a tag's row of Stock Adjust (STA-020).** The desktop puts the item and weights of the lot over those of the
  tag (`TR_TAG_CAN.cs:4113-4137`), so the tag's own item stays in stock and another goes short. The web keeps the tag's and
  adds the lot number.

## Order Cancel: typed cells (WP-W3)

Every cell of both Order Cancel grids is typed as on the desktop (`TR_SL_ORD_ADJ.cs:1666-1713`, `:2286-2390`). The web keeps
these refusals (`web/apps/api/src/modules/sales/orderCancel.ts`, `orderCancelTags.ts`), each for a loss the desktop has:

- **An account of another party (ORC-017).** The desktop saves it without a word: the refund goes on that party's ledger and
  the order's own party keeps a credit. The web asks first and records the answer (owner decision 3B, as in the Sales Invoice).
- **An account the company does not have, or a blank one (ORC-017).** The desktop posts the debit to a code no ledger shows, or
  drops the row (`:3527`) while the operator believes the refund is booked. The web names the row and saves nothing.
- **An OrdAmt that cancels the AdjAmt out (ORC-017).** With OrdAmt typed as minus the AdjAmt the desktop leaves the row out
  (`:3507`, `:3527`): the cash is paid and booked nowhere. The web refuses the save.
- **A row with an account and no order (ORC-017).** The desktop pays it out while the order keeps its whole advance open, so it
  can be refunded a second time. The web asks for the order.
- **OrdNo of a row that holds an order line's tag (ORC-032).** It can be typed in a loose row only. The desktop marks the order
  line sold by the typed number and the hidden key together (`:3659`), so another order's line is closed and the tag's own
  order stays open for a tag that is back in stock.
- **A tag at a counter the location does not have (ORC-032).** The desktop puts the tag into stock at that counter (`:3650`),
  where no counter list or count finds it. A loose row's counter is saved as typed: it moves no stock.
- **A tag typed without the help's pick (ORC-032).** The desktop saves the row without the tag's instance number and order line, so
  the tag stays blocked by its order. The web asks for the pick.

## Remaining voucher and report rules (WP-FX13)

- **A purchase tag that is already sold (PUR-189).** Measured on the desktop: an edit of the purchase may give the sold tag
  another weight, and the difference stays as stock that does not exist. The web keeps the number, item, pieces and
  weights of a sold tag and refuses the save that changes them (`purchaseDesktopRows.ts`).
- **Returns in Gstr 3 (RGS-040).** Measured on the Lite desktop: a sales or purchase return writes no `TAX_DATA`, so Gstr 3
  leaves it out and shows more tax than is due. The web writes the rows and counts a sales return with the inward and a
  purchase return with the outward supplies (`gstPrintFigures.ts`).
- **Print right on reports (ROR-028, RPU-011, RLD-066).** The desktop buttons of Order Report and Purchase Rpt open the printable
  report with the menu right alone, and Ac Purc of the Ledger Report asks none (`RP_LEDR.cs:10481-10483`). On the web the report shows with the menu right; Print and every export need the
  Print right, as on the other reports.
- **Wh Sales: a new Conv % after Convrt Rate (WHS-224).** On the desktop Enter on Conv % gives a new rate but empties no box
  (`TR_WH_SALE.cs:16104-16112`), so an amount already worked out stays. 2 g at Convrt Rate 6200 is 12,400; with Conv % 99.5 the rate
  is 6231.16 and the amount still 12,400, 62 short. The web works the amount out again: 12,462. Amount, fine and rate always agree.
- **A tag of an earlier year in Tag Stock (RTG-034).** The year change of the desktop copies the tags in stock into an opening
  voucher of the new year (`CO_BOOK` 000, `BtmSchm.cs:2299-2301`), and a double click opens that copy (`RP_TAG.cs:8867-8908`). The
  web keeps all years in one database and makes no copy, so there is no such voucher and the double click does nothing. The tag's own
  voucher opens in the year it was made.
- **Stones of a purchase tag.** `MSG_IDTL` is always on the desktop form. The web shows it once the tag row has an item, so an
  empty form and a bill without tags fit 1366x768.
- **Voucher list of a form (F1).** Purchase, Purchase Rtn, Sales Order, Sales Return and Wh Sales open the desktop's help over
  the book. The Recent vouchers panel under the form is the web's own and stays.
- **Order counter party.** The desktop opens a new Sales Order on 00020; a company made on the web has the same party as
  `ORDADV`. Both are taken as the counter party, for the question about the address and for the cash limit.
- **A tax saved with an empty percentage (MTX-005).** The desktop deletes the old rows, then fails on the empty number, and the
  tax is gone (`MS_TAX.cs:1875-1876`). The web saves 0.

## Older-build years and part returns (WP-FX18)

- **Data Refresh, Account, on a year an older desktop build wrote (B269).** The desktop's Account button rebuilds every posting
  in the running program's shape. An older build kept the party and the cash account of a cash day-book row the other way
  round (`Ac_Rojmel.cs:181`, `:187` are the current order), and numbered the ledger lines of a sale differently
  (`Ac_Ledr.cs:90-94`). On such a year the web still shows the differences of Cash/Bank or Sales, says why they are not
  applied, and the server refuses the apply; no money depends on them. The other families keep working, and a year written by
  the current program or by the web is never refused (`accountRefreshOlderBuild.ts`).
- **Approval Rtn with less than went out (ART-019).** Both close the issue line in full (`TR_APR_ISU.cs:6412-6417`), so the rest
  is no longer offered on a return nor shown in a pending report. The desktop says nothing. The web first asks, naming the
  item and the weight or pieces that stay out; No saves nothing and puts the cursor back on the row. The server asks too: it
  refuses the save with 409 `approval-part-return` until the request carries `partReturnAck` with exactly those figures
  (`approvalPartReturn.ts`). An edit does not ask again for a rest that is already saved.

## Differences between the two NextDm builds

The desktop source in the repository is the March 2026 `NextDm.exe`; the test laptop runs the build of 12 July 2025.

- **GST register of a purchase with an other amount (PUR-240, B280).** The March 2026 build takes `OTH_AMT + OTH_TAX_AMT` off the
  bill total on tax row 1 only (`Ac_Tax.cs:122` against `:124`, `:126`). One bill then has two totals, and the GSTR 2 grid,
  which groups by the total (`RP_GST.cs:2642`), has two lines for it. The July 2025 build and real data hold the bill's total on
  both rows, and so does the web (`purchasePosting.ts`).

## Whole working days on both apps (practical test P3)

- **A sale on a date without a Daily Rate (B282).** The desktop takes the rate of the bill date, else the rates its session
  still holds: today's from login (`MS_OPNCOMP.cs:1373-1392`), those of a date typed in the main window
  (`MDI_FORM.cs:14126-14133`) or the last Daily Rate saved (`MS_RATE.cs:2001-2006`). The web takes the bill date's, else
  today's (`saleItemPick.ts`), on the Sales tag scan and item pick and on Approval Isu; the Apr No import, which reads the session's rates only, takes today's, else the bill date's (B342); the bill date's rates count although
  today has none (B285), as after a save on the desktop's Daily Rate. It does not price a bill with what happens to be left over from other work in the session.
- **Sales Report without the Cust Name box (G220).** The desktop has one form for all these reports. Its Cust Name filters only
  the reports read from the order tables (`RP_ALL.cs:8333-8335`, `:8399-8401`); on every other report Enter empties the box again
  (`:9645-9651`). The web has it on Order Report, where it works, and not on Sales Report, where it does nothing.
- **Two report viewers (PRT-256).** With CRYSTAL_RPT N the desktop prints the same layouts through its own viewer form
  (`TR_KR_ISU.cs:5390-5421`). The web has one print page for them.
- **A tag's photograph (B287).** One set of routes serves it for every form. It opens with the right of any form that shows a
  tag's photograph (`imageRights.ts`), as the desktop's image buttons sit on each form (`TR_TAG_OPBL.cs:11742`, `:11803`).
- **Contra and Fine Jv, a row that is removed (B368).** Ctrl+D on the desktop leaves the totals of the removed row standing, so
  the voucher saves although its two sides differ. The web works the totals out again and refuses it with the desktop's text.
- **Old Gold and Old Silver of a tax invoice, the × of a linked purchase (B366).** Only the web has this ×. It asks first,
  because the save then deletes the purchase. A typed 0 does what the desktop does: the bill saves 0 and the purchase stays
  posted and linked (`TR_SALE.cs:18756-18842`).
- **Order Cancel, the serial number of the adjustment (B370).** The web starts SL_ORD_ADJ.SR_NO at 1, the desktop at 0. It is
  used only to put the rows in order.
- **Sales Return, Purchase and Purchase Rtn, a row that is removed (U320, B362).** The desktop says "Please Save This Voucher
  Then Effect...." (Purchase Rtn: "Record is Deleted....") and corrects the totals only once the cursor has gone through a
  remaining row. Saved straight away, the header, the party and the purchase account keep the money of the removed row and the
  day book does not balance (`TR_PURC.cs:6403-6432`). The web corrects them at once.

## Sales and Wh Sales functions that work differently on the web

- **Print question of an old gold or silver purchase made from a bill (PUR-288).** TR_PURC saves that purchase at once and then
  asks "Old Gold Purchase Print... ?" or "Old Silver Purchase Print... ?", No first: No closes the purchase, Yes leaves it
  open for its Print button (`TR_PURC.cs:13283-13318`). On the web the purchase is written in one transaction with the bill
  or the order, so it has no number to print before. The question comes right after that save, once for each purchase entered
  or changed, and Yes opens its print (`OldPurchasePrintQuestion.tsx`).
- **Coming back to the bill from its old gold purchase (SAL-468).** The desktop opens a second form and reads its amount and
  weight when the bill's window is activated again (`TR_SALE.cs:16446-16521`). The web has a dialog over the bill, and Done
  puts both figures in the bill.
- **New column settings and a bill half made (B452).** A bill that is begun keeps the columns it was begun with when Settings is
  changed in between; the next bill has the new ones.
- **Double click on Description (SAL-660).** It makes Save usable again after a save attempt (`TR_SALE.cs:21265-21270`). The web
  Save is off only while a save runs and comes back by itself, so there is nothing to unlock.

## Purchase Return and Sales Order functions that work differently on the web

- **Time of a purchase return (PRT-004).** The desktop writes the time the form was cleared (`TR_KR_ISU.cs:4463`, `:5056`). The
  web shows that time, and the server writes its own at the save, so returns that several operators enter together stand in
  the order they were saved.
- **Message for the party after a purchase return (PRT-203).** The desktop prepares the text and sends nothing from this form
  (`TR_KR_ISU.cs:5170-5178`). The web leaves it out.
- **Picture rows of an order print (SOR-206).** The desktop copies the pictures to the scratch table IMAGE_DATA for its report
  viewer (`TR_SALE_ORD.cs:9316-9368`). The web reads the pictures when it prints and writes no copy.

## Printed lists of the masters (A2)

Print on Address, Employee, Group, Party and Tax loads `PartyMast`, `EmpMast`, `GroupMast`, `AcMast` and `TaxMast` (`MS_ADD_MAST.cs:3683`,
`MS_EMP.cs:1593`, `MS_GROUP.cs:1818`, `MS_ACCT.cs:6697`, `MS_TAX.cs:1966`). None of the five report files comes with the
desktop, so its Print ends in an error. The web prints its own list of the same records.

## Owner decisions of 27 December 2026

| What                                                                 | Desktop                                                                                                                                                                | Web                                                                                                                                        | Why                                                                                                                                                                                  |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Automatic TCS on a sale (SAL-431, 499, 501)                          | On a T book, when a named party's sales of the year pass 50 lakh, the bill takes tax code 20 by itself on the part above it (`TR_SALE.cs:18969-19012`, `:17556-17566`) | Not built. The TCS head, its % and its rupees can be picked and typed on any bill                                                          | Section 206C(1H) does not apply from 1 April 2025 (Income Tax Department, <https://www.incometaxindia.gov.in/w/tds-on-purchase-of-goods>). The owner confirms it with the accountant |
| Codes of the program's own accounts (DIM-017, 018, SAL-423, WHS-028) | Numbers: 00045 cash party, 00040, 00050 and so on                                                                                                                      | A shop made on the web keeps the web names (WALKIN, CASH, ...). A shop moved with its database keeps its numbers, and the web accepts both | Renaming accounts in a shop with data would change its books                                                                                                                         |
| Grids and Csv buttons of the Gst Report (RGS-014)                    | Hidden in Lite (`RP_GST.cs:1649-1655`)                                                                                                                                 | Shown                                                                                                                                      | Useful, and nothing of Lite is missing                                                                                                                                               |
| Party Opening: code locked after a load (POP-007)                    | Stays locked until the form is opened again (`TR_AC_OPBL.cs:2612`)                                                                                                     | The next clear unlocks it                                                                                                                  | The next party can be entered at once                                                                                                                                                |

## Owner decisions of 31 December 2026

- **The Print Menu closes with Esc (O2).** After Save every bill screen opens the Print Menu as `MS_PRINT` is: a small window in
  the centre (`MS_PRINT.cs:255-372`, `CenterScreen`, 332 x 190, `ShowDialog`), the cursor on the button `PRINT_FORM_BTN` names
  (`:398-411`), and the form behind it out of reach of the mouse and Tab until it closes. The desktop's window has no key that
  closes it; on the web Esc does what Exit does (owner decision, 31 Dec).
- **Settings in Lite (O1).** The Company group has a line Settings that is not a desktop menu (owner decision, 31 Dec). The
  desktop's Lite reads `CO_SET`, `CO_SET_NEW` and `COL_MAST` as the installer wrote them (`MS_OPNCOMP.cs:657-684`; `TR_SALE.cs:8963-8979`
  and the same loop on every voucher grid) and has no screen that changes them: `UT_SETTING` is a Basic menu. The page is for
  administrators only, on the server too, and changes two things:
  - **The columns of a voucher grid.** Only `COL_MAST.YES_NO` of the open company changes. The list holds the columns the web grid
    draws (`web/packages/core/src/shopSettings.ts`); item, tag, weights, rate and amounts are always there. A hidden column keeps
    its figures on a saved voucher (C10). A tag picked on a new row loses the figure of a hidden cell the Enter walk passes, as on
    the desktop (B148, B157). Three columns are not offered, because hiding them changes a saved voucher when it is saved
    again: Mrp of Sales and Fine of the received items (both on Sales Return), and RtFix of Sales Order, which a hidden column sets
    to Y (`TR_SALE_ORD.cs:9235-9245`).
  - **Ten settings:** `PRINT_FORM_BTN`, `DUP_PRINT`, `EMP_CODE_MANDATORY`, `NEGATIVE_STK_SALE`, `SL_NWT_LOCK`, `RATE_MAST_OPEN`,
    `CASH_LIMIT`, `PAN_CARD_VAL`, `SILVER_THREE_DIGIT` and `LEDR_BILL_COL`. Rounding, labour and tax settings are left out: a
    saved bill would be worked out differently when it is opened and saved again.
- **A half-made entry stays (O3).** The desktop's forms are windows of the main form (`MDI_FORM.cs:5747`), so an entry stays while
  another menu is used. On the web a menu closed the screen before it. The entry forms of Lite now stay in the memory of the
  browser tab, with an amber dot on their menu line, until the entry is saved, deleted, cancelled or left with Exit: Sales, Purchase,
  their returns, Sales Order, Wh Sales, Cash and Bank Received and Payment, Contra, Approval Issue and Return, Fine Jv, the
  openings of accounts, items and tags, Only Tag Entry, Tag Cancel, Stock Adjust and Order Cancel. Daily Rate, Tag Print and the
  masters do not wait. Different from the desktop: one entry waits per menu; when a report opens a voucher in a screen that holds
  an entry, a question comes first, starting on No; reload, Logout, the Exit of Data Backup after it, an import that ends the
  program, Restore Data, the reset of the open company, Change Password, and a change of company, branch, year or data type give the entries up,
  after a question that names them, the open one too. A screen that fails shows its message inside the program, so the others
  keep their entries. Nothing is written to the browser's storage.
- **The web app's own name and look (O11; owner decision, 31 Dec).** The web app is called HemaCloud. The desktop writes
  "DataCareNext" in its window titles and message boxes (`DC_Main.cs:839`) and "DataCare Next" in the refusal of one company too
  many (`MS_COMPANY.cs:5921`); the web writes its own name there and in the browser tab, on the sign-in and the top bar, and has
  its own icon and colours. One constant holds the name (`web/packages/core/src/appName.ts`), one file the drawing
  (`web/apps/web/lib/brandDrawing.ts`), and `globals.css` the colours. No calculation, posting, field, key, tab order or
  layout changes, and prints keep their colours and content. Not renamed: packages, database, environment names, the format mark
  inside backup files (older backups restore) and every citation of the desktop source.
  A new backup is offered as `HemaCloud26_R_ddMMyy_HH.json.gz`, the desktop's rule for `Next26_…` (`UT_BKP.cs:1216-1248`) with
  the new name; a file with the old name, or any other, restores.

## A master changed while vouchers use it (E4)

- **A tax with bills is deleted (B332).** Both sides delete it without asking (`MS_TAX.cs:1952`). The desktop's Gst Report then
  leaves its bills out without a word, because it asks for the head row of the tax master in its WHERE (`RP_GST.cs:2610`). The
  web keeps the bills, at the rate their own `TAX_DATA` rows hold.
- **A closed year's Gst return keeps its tax rate and Gst Type (B334).** The desktop's closed year has its own masters. The web
  has one set for all years, so once a later year exists the return of the earlier one reads the rate from the bills' own
  `TAX_DATA` rows and the Gst Type from their headers (`SL_DATA`, `PR_DATA`). The open year reads the masters, as `RP_GST` does.
  **Not kept, because no voucher holds it:** the Hsn of an item, and the GSTIN and state of a party. Changed today, they also show
  in the return of a closed year. The Gst Type of a labour bill is not stored either (`LBR_DATA`). Names follow the master.
- **The Gst Type of a party is changed (U354).** The desktop opens an old bill with the type it was saved with
  (`TR_SALE.cs:14095`) and saves it so, but writes its Gst register rows by the party's type of today (`Ac_Tax.cs`), so bill and
  register disagree. The web does not save that: it asks for the party again, which sets the type of today on both.

- **A party or item deleted while an entry waits (B359).** The desktop looks no party up at Save (`TR_CASH.cs:2995-3069`), and its
  delete counts ledger rows only (`MS_ACCT.cs:7983`), so with a second user a voucher can stand on a code no master has. On the
  web Cash and Bank, Sales Order and Wh Sales refuse the save with Contra's words; a voucher may keep a code it was saved with, so
  old and imported vouchers stay open to edit. The delete of a party or item also counts these vouchers when they have no ledger
  or stock row, for example an order without an advance.
  Sales, Purchase, both returns, Contra, Fine Jv and Goods out on approval refuse with the same words and hold the party in the
  same way (B360).

## A grouped number in a number box (B402)

`1,000.00` typed or pasted into a number box is 1000.00: the grouping, blanks and the rupee sign are left out as they go in,
and the box shows the plain number (`web/apps/web/lib/numberTyping.ts`). The desktop's `Conversion.Val` stops at the comma and
reads 1 (seen on the running desktop, 27 Dec 2026: GrWt 1.000, Mrp 1.00), which is not copied: it sells the line for almost
nothing. A text such as Description keeps its commas.

## The arrangement of the screens (U483)

Each Lite screen stands as the desktop draws it: the same boxes in the same places, the captions beside them, the totals grid
right or below, the report buttons in the desktop's rows and the action buttons on one bar at the foot. The Enter and Tab order
is the desktop's and does not follow the places. The colours are the web's own. What stays different, and why:

- **Heading.** The desktop writes the name of the chosen book over a voucher. The web shows the book in its own Book box, so
  the heading is the name of the menu.
- **More boxes than the desktop.** Book, Year, Location and Load stand on the voucher screens, because a browser page can be
  opened by its address; Report, Account and the dates stand on the Ledger Report, which the desktop reaches by a double click.
- **CSV and PDF** stand beside Print and Excel on the reports, because the web hands over a file and has no print preview window.
- **Settings left without Save (B449).** What was changed and not saved is dropped without a question when another menu is
  opened. The desktop has no such screen; Save is the only thing that keeps a change.
- **Recent vouchers** is a drawer at the foot; the desktop has a help window for it, which the web has too.

## Owner additions of 31 Dec to the Lite edition

The owner tried the web app with a jeweller who knows the desktop, and decided:

- **Menu.** The 49 menus and their captions stay; the groups stand as Company, Master, Transaction, Other, Report, and the
  entries of the desktop's ExtraTran tab (`MDI_FORM.cs:11249-11322`) stand in Transaction. A group folds by its heading.
- **Data view A, B, All.** The desktop switches it with Ctrl+A, Ctrl+B and Ctrl+C in its two largest editions
  (`MDI_FORM.cs:12555-12620`). Lite has it on the web. The Mac's Command key does the same.
- **Lbr% on Sales.** The installer hides the column (`COL_MAST`, `TR_SALE.cs:8963-8979`); a company made on the web shows it. A
  company that has its own setup keeps it. The labour is worked out when Lbr% is typed and stays when the amount changes later,
  as `CommPassTotal` does (`TR_SALE.cs:10999-11021`).
- **Stone grid of Sales.** The desktop's grid has no title, and its Con% is a factor (`TR_SALE.cs:8493-8499`). The web names the
  grid, says what Con% does and warns when the stones weigh more than the item. The figures are the desktop's.
- **Wh Sales balances.** The words Opening and Closing stand before the party's money, gold and silver, and a nil balance is
  written as 0; the desktop leaves the figure out (`TR_WH_SALE.cs:12316-12356`).
- **New Account in the account help.** F1 in the help makes a new account, as on the desktop (`MS_HELP.cs:2240-2253`); a button
  in the help says so and does the same.
- **Book list on opening.** Purchase, Purchase Rtn, Sales, Sales Rtn and Sales Order ask for the book by name when the company
  has several, as `CurBookHelp` does (`DC_Main.cs:1541-1562`). After Esc the web keeps the screen open with the Book box blank;
  the desktop does not open it. Typing a code or a name moves to the last book that starts with it and
  hides none, whatever the help search setting says (`MS_BOOKLIST.cs:545-660`).
- **Every help column can be searched.** The desktop reads a column by the last letter of its name, and a few of its names end in
  none it knows (`GrCode`, `KrCode`, `OrderDesc`): typing there finds nothing. The web names them as text (`GrCodeL`), so typing
  works and the header shows the whole word. A name without a known letter does not compile (`web/apps/web/lib/msHelp.ts`).
- **Sales below the stock not allowed.** With the setting on No the web refuses at the save, the desktop on the row
  (`TR_SALE.cs:10286-10311`). Both compare the loose gross weight with the open year's stock up to the voucher's date (`:13057`);
  the web also compares the net weight, and adds up the lines of one item.

## More than one company in Lite (O5)

Owner decision, 31 Dec (board #568). Money, stock and postings work as the desktop has them; each company keeps its own.

| What                                               | Desktop                                                                                                                                                                    | Web                                                                                                                                                                                                                                                                                                                                                                                                                                           | Why                                                                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| More than one company in Lite                      | Save refuses any code but 01: "You Cant Creat New Company For DataCare Next Lite Version" (`MS_COMPANY.cs:5911-5915`); Basic refuses a third company (`:5916-5925`)        | Lite has no limit for now. One constant, `COMPANY_LIMIT` in `web/packages/core/src/editions.ts`, holds the limit of every edition (Basic 2, the others none), so a plan can set one later; the refusal is then the desktop's Basic text with the edition's name                                                                                                                                                                               | Owner decision, 31 Dec                                                                                      |
| State of a new company                             | CLEAR_DATA leaves State Code and State blank (`MS_COMPANY.cs:5633-5700`)                                                                                                   | A new company opens with State Code 24 and State GUJARAT (STATE_MAST 24 GJ Gujarat); both can be changed and are saved as typed (CO_MAST.CO_STATE_CODE, CO_MAST.CO_STATE)                                                                                                                                                                                                                                                                     | Owner decision, 31 Dec                                                                                      |
| Masters of a new company in a shop made on the web | The new company copies location, books and accounts of location 00; with an old company chosen and Import All Party answered Yes, its parties too (`MS_YEAR.cs:1511-1591`) | The same copy. A shop made on the web keeps those rows under its own location (01), so the copy takes that one, and provisioning adds what the copy does not bring: the program's own accounts and the serial row. With no old company chosen the gold links still on the web's old default are mended (B376, below). No balances and no vouchers come across. A shop moved with its database has location 00 and is copied as on the desktop | The web needs it: without it the new company has no location, no books and no party, and cannot save a bill |
| Code of the next new company                       | Highest CO_MAST code plus one (`MS_COMPANY.cs:5691-5699`); a deleted company's code is free at once                                                                        | The same, counting a deleted company too: D38 keeps its rows 30 days, so its code stays taken until the purge                                                                                                                                                                                                                                                                                                                                 | D38 (soft delete)                                                                                           |
| Deleting the company that is open                  | Deletes it (`MS_COMPANY.cs:6104-6267`)                                                                                                                                     | Refused: "You cant Delete the company that is open. Open another company first."                                                                                                                                                                                                                                                                                                                                                              | D38: the session would stand on a company that is gone                                                      |

- **The question before a second set of books (WEB-CHANGE, decided by the Mac, 2 Jan 2027; WALK G503).** The desktop's
  Lite never made a second company: Save refused any code but 01 (`MS_COMPANY.cs:5911-5915`), and the form opens on a new
  company with the next code (Load ends with `BtnCancel_Click`, `:5627`; `CLEAR_DATA`, `:5691-5699`). Without the refusal
  an owner who types the shop's address into that form would make a second company. So before a NEW company is saved in a
  shop that already has one, the screen asks once: "This makes a new company 02 with its own books. Your shop 01 (name)
  stays as it is. Make the new company?", with the cursor on No. No goes back to the form with everything still typed;
  Yes saves. The first company and a change to an existing one ask nothing. It is asked on the screen only; the API stays
  as it is (`web/apps/web/lib/newCompanyQuestion.ts`). The sign-up's first step "Add your address" opens the company
  that is open (`/masters/companies?open=current`); the menu still opens on a new company, as the desktop does.

Opening the second company is the web's company box at the top and the Select page after sign-in, as for every edition. Each
company keeps its own users: a user of company 01 opens company 02 only when User Create in company 02 made that user
(`LOGIN_MAST` per company, `businessScope.ts`); the administrator opens every company. Bills are numbered per company and
book, the reports read the open company, and Data Backup writes the open company only
(`web/apps/api/test/liteSecondCompany.routes.db.test.ts`).

## Sales Gold and Purchase Gold accounts (O7, owner decision, 31 Dec)

The installer chart has **00003 SALES GOLD A/C** (group 25) and **00008 PURCHASE GOLD A/C** (group 30) beside the silver pair
00004 / 00009 (`AC_MAST`, seen on the running desktop: findings D7 number 5). The Item Group master's Sales Ac and Purchase Ac
helps list groups 25 and 30 (`MS_GROUP.cs:2195-2290`, both needed at Save `:1849`, stored in `GROUP_MAST.SALE_AC` /
`PURC_AC` `:1878-1879`); the Product and Item masters have no account. The installer's gold groups (916, GO, FGL ...) link
00003 / 00008, and `BOOK_DETL` SR_NO 1 of its gold books is 00003 (021, 026, 029, 032, 033, 101, Sales Return 046 / 047, Credit
Note 346) or 00008 (035, 041, 100, Purc Return 048, Tag Purchase 122, Karigar Receipt 052); Wh Sales 034, Rate Cut 064 and Tour
Sales 520 carry 00003 / 00008 in SR_NO 1 / 2.

A company made on the web had **SALES A/C** and **PURCHASE A/C** in their place, so its helps showed SALES SILVER A/C and
PURCHASE SILVER A/C and no gold account. Now:

| What                                    | Desktop                                                                                                                                                                                                 | Web                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A company made on the web               | Copies the installer chart (`MS_YEAR.cs:1560`)                                                                                                                                                          | Gets 00003 and 00008 under the installer's codes and columns. Its gold groups and trade types link them, and its books carry them in the slots the installer gives them (`seedCompany.ts`, `seedBookSlots.ts` `GOLD_SALES` / `GOLD_PURCHASE`)                                                                                                                                                                                                        |
| Where a new company posts               | A gold item's sale Cr 00003 and purchase Dr 00008 (its group's accounts); the party leg's contra, a G book's line, Wh Sales / Rate Cut / Tour Sales and Purc Return take the book's slot (`Ac_Ledr.cs`) | The same, since the groups and slots now name 00003 / 00008. The web's own Purchase (PR, Hallmark Purchase TPR) and Debit Note 348 books take 00008, as the installer's purchase and return books do                                                                                                                                                                                                                                                 |
| A company made before                   | -                                                                                                                                                                                                       | Migration `20261231174860_gold_accounts` adds the two accounts where the code is missing. No posting, account code, group link or book link is changed: what was linked to SALES or PURCHASE stays there, and the operator moves a group or book in its master if wanted. Migration `20270101060000_gold_accounts_location` and a restore put the two where the company's SALES / PURCHASE account stands, unless something is posted on them (B420) |
| SALES A/C and PURCHASE A/C              | The installer has 00099 SALES A/C (left out of the Sales Ac help by `AC_CODE <> '00099'`, `MS_GROUP.cs:2208`) and no PURCHASE A/C                                                                       | Both stay in every web company, in groups 25 and 30, and the helps list them, because older companies' groups, books and vouchers use them                                                                                                                                                                                                                                                                                                           |
| Odd installer links                     | 022 Silver Sales Book SR_NO 1 is 00003; 049 Purches Return Silver SR_NO 1 is 00011                                                                                                                      | 049 is copied as it is (00011, the web's OLDSLVPR). The web has no 022, so nothing is added for it                                                                                                                                                                                                                                                                                                                                                   |
| Other web books with PURCHASE in slot 1 | Karigar Issue has no gold account in slot 1; Jadtar Receipt 113 has 00008 in SR_NO 2                                                                                                                    | Karigar Issue, Jadtar Issue / Receipt and Item Lot keep the web's slot layout with PURCHASE in slot 1, as before; their slots are not the installer's (a separate difference, not changed here)                                                                                                                                                                                                                                                      |
| Lite import                             | `Lite_AcMast` keeps the installer accounts below 00101                                                                                                                                                  | A group ledger or opening on 00003 / 00008 keeps its code (`dataImportLite.ts` `INSTALLER_ACCOUNTS`), as 00050 does                                                                                                                                                                                                                                                                                                                                  |

## New company with no old company (B376)

The repair B376. The desktop's Company screen with **With Old Company Master** blank copies company 01's rows into the new
company, its settings among them: CO_SET, CO_SET_NEW, every COL_MAST row of 01, PRINT_MAST, TAX_MAST, AC_GROUP, BAL_GR, its
accounts below 00101, its books and slots, and the default groups, items and products (the else branch of NewCompParmCreat,
`MS_YEAR.cs:1557-1591`; `BOOK_DETL` `:1566`, `GROUP_MAST` `:1578`). On a desktop whose 01 is the installer's, the gold groups
and gold books are on 00003 / 00008 (findings D7 number 5).

The web makes the same copy. An older web 01 (made before O7, whose links O7 left on SALES / PURCHASE) passed SALES / PURCHASE
on, so a gold sale in the new company posted Cr SALES where the desktop posts Cr 00003.

| What                                                                                    | Desktop                    | Web                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No old company chosen, shop made on the web                                             | Copies 01's rows           | The same copy, and provisioning after it adds what 01 lacks (00003 / 00008, the program's own accounts, the location's branch account, which the copy's LOCT_MAST columns leave out). Then the links only: where the installer's template has 00003 / 00008 (gold groups 916, FGL, GO, ORD, SALE_AC / PURC_AC; trade type GO in BAL_GR; the gold book slots, `companyGoldLinks.ts`) and the copied value is the web's old default SALES / PURCHASE, the template's account is written, with its name in the book slot. Any other value is the shop's own choice and is copied |
| Renamed default group, changed book, settings (columns, employee rule, Duplicate print) | Come along                 | Come along                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| An old company chosen                                                                   | Copies that company's rows | The same, links as they stand (O5, B373)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| No old company chosen, shop moved with its database (location 00)                       | Copies 01's rows           | The same copy, nothing mended: the moved 01 holds the desktop's own links                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Company 01                                                                              | Untouched                  | Untouched                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Why: the web's old default SALES / PURCHASE on a gold link is no choice of the shop's but what the web gave before O7; the
desktop's company has 00003 / 00008 there, and the operator's Sales Gold / Purchase Gold ledgers and trading account carry the
gold sales and purchases as on the desktop (`companyScreenGoldLinks.routes.db.test.ts`: the sale Cr 00003, the purchase Dr
00008).

## User Create in Lite: rights per menu and the second user (O6)

Owner decision, 31 Dec (board #568): User Create complete with a second user, and rights per menu by clicking a user,
shown for each user, administrators only. Money, stock and postings are not touched.

| What                                                          | Desktop                                                                                                                                                                                                                                                                                                                                                                                | Web                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Why                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rights per menu in Lite                                       | Lite shows no rights screen: the grid `DGV` and "Update User Right" are hidden when MsSoftType = 'L' (`MS_USER.cs:1486-1492`); every new user gets every right Y (`:2012-2040`). The other editions' grid: SrNo, Main Menu, Sub Menu, View, Edit, Delete, Print (`:1645-1672`), one row per menu of the edition (`:1570-1574`), saved by "Update User Right" (`:1193`) into `USER_SET` | An administrator picks a user in User Name and sees one row per Lite menu (the 49 menus of `liteMenus.ts`, a heading row per main menu) with View, Edit, Delete, Print; "Update User Right" saves them and says "Data Are Update.". The rows are the user's `USER_SET` rows of the open company and location, read by the same rule as every screen and API call (first row of the menu's caption), so they really gate: no View hides the menu and refuses its calls, no Print refuses its print, no Delete its delete. A save replaces only the rows of the menus shown; the user's other rows stay. Two menus served by one screen (Tag Opening and Only Tag Entry) share one row, so their boxes move together                                                                                            | Owner decision, 31 Dec                                                                                                                                                                                                                                                                                                                                          |
| Rights chosen while the user is made (O12)                    | Save gives a new user every right, at location 00 and the open one (`MS_USER.cs:2012-2040`)                                                                                                                                                                                                                                                                                            | While an administrator types a new user in Lite, "Permissions" stands under User Type: Everything (as on the desktop, and the one it starts on), Sales counter, Purchase, Cash and Bank, Stock and Tags, Reports only, Nothing (tick below). It fills the table of rights per menu below, every box can be changed (then it reads "Own selection"), and the one Save writes the user and the rights together, at both locations. A menu that is not ticked gives no right. An Admin has every right, so there is nothing to choose. The choices are in `web/packages/core/src/rightsChoices.ts`; none but Everything ticks Delete or holds a menu of the Company tab. In both uses of the table Edit, Delete and Print tick View, View taken away clears them, and the row of a main menu ticks all its menus | Owner decision, 1 Jan 2027                                                                                                                                                                                                                                                                                                                                      |
| Place of the rights table (U469)                              | In the other editions the grid stands in the form beside the boxes, with a scroll bar of its own                                                                                                                                                                                                                                                                                       | In Lite the table stands to the right of the boxes and takes the height of the window: ten menus at 1366x768, with Save and its answer in sight. User Name stands under the boxes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Mac, 1 Jan 2027                                                                                                                                                                                                                                                                                                                                                 |
| Rights of a deleted user's name (O12)                         | Delete removes the rows of the user at every location (`:2082`)                                                                                                                                                                                                                                                                                                                        | The rows stay with the switched-off login (D35) and go when the name is made again, so nothing of the old selection is left at any location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Same result as the desktop                                                                                                                                                                                                                                                                                                                                      |
| Several pages of one desktop report (O12)                     | Sales Report, Purchase Rpt and Gst Report are one menu each, with one right                                                                                                                                                                                                                                                                                                            | The web has more pages behind each; the right of the menu decides for all of them, also for users whose saved rows name the pages (`web/apps/api/src/modules/rbac/formCatalog.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | One right, as on the desktop                                                                                                                                                                                                                                                                                                                                    |
| An address typed without the right (O12)                      | "You Have No Rights....." before the form opens (`MDI_FORM.cs:7028-7050`)                                                                                                                                                                                                                                                                                                              | The same words in place of the page (`web/apps/web/components/MenuRights.tsx`). The start page shows the figures and quick actions of the menus the user may open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Same rule, for typed addresses. User Create (Change my password) and Settings ("Only an administrator can open Settings.") answer in their own words. In Lite only: in the higher editions the form of a menu and the right its calls ask for are not matched one by one yet, so there the page and the API answer; the other editions come with their own turn |
| The first rate of the day and a user without Daily Rate (O12) | With no rate for the day the desktop opens Daily Rate by itself and does not ask for the View right (`MDI_FORM.cs:11350-11360`); the form asks only for Edit, and only to change a saved rate (`MS_RATE.cs:1886`). So any user can type the first rate                                                                                                                                 | The web asks for the right as for any menu: with "Daily Rate asked first" on and no rate for the day, a user without the Daily Rate menu stays on the start page, and somebody with the right types the rate                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Mac, 1 Jan 2027; no choice but Everything holds Daily Rate                                                                                                                                                                                                                                                                                                      |
| Who sees the rights                                           | The grid is part of User Create, which any user with the View right of its menu opens (`MS_USER.cs:1303-1310`)                                                                                                                                                                                                                                                                         | Administrators only: a user sees no grid, and the API refuses the rights routes to him (`/admin/users/:name/menu-rights`, routePolicy ADMIN_ONLY)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Owner decision, 31 Dec                                                                                                                                                                                                                                                                                                                                          |
| A user's own password                                         | A user who may open User Create types his name, old and new password and saves (`MS_USER.cs:1820-2065`)                                                                                                                                                                                                                                                                                | User Create stays with administrators (N231); a user's User Create shows "Change my password", which opens Change Password (current, new and confirm)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Owner decision, 31 Dec: change password through the screens with a second user                                                                                                                                                                                                                                                                                  |
| Small letters in the login name                               | The login box turns every typed letter into a capital (`MS_LOGIN.cs:309-321`)                                                                                                                                                                                                                                                                                                          | The sign-in matches the name without regard to case when no login has exactly the typed name, so "clerk6" signs in as CLERK6; two logins differing only in case sign neither in that way. The password is compared as typed (USR-012)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | B374: a user made on User Create (capitals) could not sign in typing small letters                                                                                                                                                                                                                                                                              |

## Print settings that the desktop overwrites (G356)

Decided by the Mac, 31 Dec (Z6). `MS_OPNCOMP.cs:1179-1190` overwrites MsPrintFormBtn (CO_SET.PRINT_FORM_BTN) when FONT_NAME is blank, FONT_STYLE_TYPE is 5 or more, or GRID_ROW_HIGHT is under 20. This is a fault of the desktop and is not copied: the web's Print Menu always starts on the button that PRINT_FORM_BTN names. On the installer template the three values are set, so the two apps agree there.

## The keyboard on the new screens (Z11)

- **Enter on Company / Settings (G349).** A web page of its own, decided by the Mac, 1 Jan 2027: the desktop's Lite has
  no such screen, so the page follows the rest of the app. Enter in a box or a list goes to the next box and saves
  nothing; only the Save button (a click, or Enter or Space on it) and Alt+S save (`web/apps/web/lib/settingsEnter.ts`).
- **Print Menu Tab order (G347).** Tab walks the MS_PRINT TabIndex order, Exit, Print, View, Original, Duplicate,
  Triplicate (`MS_PRINT.cs:282-354`), not the order on screen.
- **Company Master (B390, B391).** Web additions: Esc on the Company print list closes the list (not the form) and the
  cursor goes back to Print; the selected Company / Tax / Bank Detail tab is a Tab stop and Left / Right, Home and End
  choose a tab (the desktop strip's Ctrl+Tab is the browser's). The Lock Date box still opens only with a double-click
  on the footer, as on the desktop (G348).
- **User Create temporary password (B392).** The web's own box takes the cursor when it opens, Enter presses Reset, and
  Esc or Close shuts the box (not User Create) with the cursor back on its Reset password button.

## Linked old-gold purchase date on a back-dated bill (G360)

Decided by the owner (decision 2B, #480). WEB-CHANGE, no code change.

The desktop's TR_PURC dates the linked 043 old-gold purchase on the working date, not on the sale's date (CLEAR_DATA sets
the date from MsSysDate, `TR_PURC.cs:11530-11531`). On a back-dated sale the purchase is then later than the sale, and the
sale bill's Ledger Closing Bal leaves the old gold out. Seen on the desktop (findings D9 check 3): sale typed 02/02/2024,
working date 03/02/2024, purchase 9,000 dated 03/02/2024; the bill printed closing 38,232 Dr instead of 29,232 Dr.

The web dates the linked purchase on the sale's date (`web/apps/api/src/modules/sales/linkedOldPurchaseSale.ts:466`,
`vchDate: voucherDate(input.vchDate)`), so the closing on the sale bill includes it. A sale on the working date and an
edited sale work the same on both apps (the purchase is in the closing, or out of it, on both).

## Company template: book families, the TCS rate and what waits for the larger editions (Z21)

Findings Z21 compared a company the web seeds (`web/apps/api/src/modules/ops/seedCompany.ts`) with a new desktop company.
Decided by the Mac, 1 Jan 2027:

- **Tag Opening book TOP (G384).** The web seeds two Tag Opening books: IOP, MAIN_BOOK `OPSTK` (the desktop's family, book
  000), and TOP, MAIN_BOOK `TAG OPENING`, a name the desktop does not have. Where a reader asks for `OPSTK` as tag opening,
  `TAG OPENING` counts too: the Stock check of Data Refresh (Tag_Opbl_Stk and Dm_Tag_Detl, `Ac_Stock.cs:24-35`, `:743`) and
  Data Import's book 000 test (`dataImportWrite.ts` `TAG_OPENING_BOOKS`). The readers change, not the books, so companies made
  before are helped too (`web/apps/api/src/modules/utilities/stockRefreshWebBooks.ts`). Before this, the Stock check left every
  TOP voucher out: it raised no false alarm, and a damaged TOP stock row was not seen. Now a damaged row is **seen** in the
  check; it is not mended from the screen, because Apply stays off for the tag-opening area (decision D11: it needs the
  area's fixtures and a check on a shop's own data, and nobody needs it now).
- **Order Cancel direction (G383): closed, no fault.** The web's ORC is `O`, the desktop's 081 `I`. It has no effect: the
  returned tag comes back through BAR_DETL (`Ac_Stock.cs:618`), which Ord_Adj_Stk reads without a direction gate; the gated
  line (`:616`) reads BAR_CAN_DETL, which neither Order Cancel screen writes. A run on a mock shop confirmed that a web
  Order Cancel is checked and mended right, so the desktop's gate stays as it is.
- **TCS 0.1 % (G380).** WEB-CHANGE, decided by the Mac, 1 Jan 2027. The installer ships `TCS 0.075%` (code 20), which a new
  desktop company copies; the desktop's Old Field adds `TCS 0.1%` only where code 20 is missing (NextDm `MS_UPDATE.cs:21652-21667`),
  so a desktop company keeps 0.075 %. The web seeds 0.1 % on purpose.

What waits for the larger editions (not Lite; first thing when they are built):

| Item    | Desktop                                                                                              | Web seed                                        | Effect when the edition comes                                                                                                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G382    | Other Income 375, Other Expenses 355, Fine Sales 405, Fine Purchase 410 are BOOK_TYPE `T`            | OIN, OEX, FSL, FPR have BOOK_TYPE blank         | Gstr 1 / 2 / 3 keep only TAX_DATA of a `T` book (`RP_GST.cs:1723`, `:1962`, `:2119`; `gstPrintData.ts:169-175`): their GST never reaches the returns. The first thing to set at the turn of the larger editions |
| G381    | Closing, opening and clearing stock accounts 00021-00035, linked in BAL_GR CLOSING_AC, OP_AC, CLG_AC | None of the 15 accounts; the three columns NULL | Closing-stock legs of the final accounts (`Ac_Final.cs:88`, `:90`) and the Opening Contra post nothing                                                                                                          |
| G386    | 00042 KASAR AVAK (kasar received, group 41 direct income)                                            | KASAR and ROUNDOFF, both group 45               | Kasar received lands on an expense head; net profit is the same                                                                                                                                                 |
| G385    | 067 `DHIRAN RECEIVED`                                                                                | DHR `DHIRAN RECEIPT`                            | The ledger's fine-gold source (`ledgerFineSources.ts`) leaves web Dhiran receipts out                                                                                                                           |
| At risk | 088 Labour Work `I`; Karigar and Jadtar account slots; BUL and FPR directions                        | LBR `O`; slots mapped by role; BUL `I`, FPR `I` | To check when those screens are compared: the desktop's Labour_Stk and UPI legs gate on `I`                                                                                                                     |

## Received kasar on a Sales Return (G370, G371; decided by the Mac, 1 Jan 2027)

The installer's Sales Return 046 and Credit Note 346 carry slot 4 = 00042 KASAR AVAK (BOOK_DETL.json). SaleReturn_Ledr posts a
kasar the customer is let off on the receipt side of an exchange as 26 party Cr / 27 slot 4 Dr (`Ac_Ledr.cs:1377-1379`), and
SaleReturn_RojMel writes the refund kasar's day-book row 10 on slot 4 Cr (`Ac_Rojmel.cs:606`). The web's SRT and 346 had slots 1
to 3 only, so such an exchange was refused ("book SRT account row 4 is missing") and row 10 was not written.

WEB-CHANGE of the account only: a company the web provisions gives SRT and 346 slot 4 = `KASAR` (`seedBookSlots.ts`
`RETURN_BOOK_SLOTS`), the write-off account the web uses for the other books' kasar, in place of 00042. The forward migration
`20270101063060_return_books_kasar_slot` adds the row to an older company's SRT / 346 that has no slot 4; a company's own slot 4
stays. The refund kasar's ledger pair 28/29 stays on slot 3 (`Ac_Ledr.cs:1381-1383`), as on the desktop.
Restore top-up (G374, decided by the Mac, 1 Jan 2027): a backup from before the migration brings SRT / 346 back with slots 1-3, so
a restore adds the migration's slot 4 again to each of those books that had it just before, as B367 does for the gold accounts
(`web/apps/api/src/modules/ops/returnKasarSlots.ts`); a slot 4 the backup carries of its own stays.
Provision Company (G375): slot 4 is a late slot of SRT (`seedCompany.ts` `lateSlots`) and of 346 (`seedLiteSalesBooks.ts`), as
slot 3 is of BKR / BKP (B117), so provisioning again adds it to a book of that code and family that lacks it (for example after a
restore into a company that did not have it just before either); a slot 4 the company has, of any account, stays.

**Rule for data-only migrations (G375, decided by the Mac, 1 Jan 2027).** Every forward migration that only adds company data
(books, slots, accounts, tax codes, settings) needs a top-up on restore (as `goldAccounts.ts` B367 and `returnKasarSlots.ts`
G374), until the next schema change makes older backups unrestorable. A restore brings the backup's rows back and migrations do
not run again, so without the top-up a backup from before the migration takes its rows away again; a schema change ends the need,
because files from before it are then refused (`409 backup-schema-mismatch`, data-backup.md).

## A sold tag's weight in a purchase edit (G364)

WEB-CHANGE, decided by the Mac, 1 Jan 2027. The desktop lets a purchase be edited after one of its tags is sold and saves a
new weight for that tag without a message: BAR_DETL takes the new weight, the purchase's MAIN_STOCK `+` row takes it too and
the sale's `-` row keeps the old one, so the sold tag stays at -1.000 g in stock (Win(2) Z14 part 4; the desktop checks a sold
tag only on delete, `TR_PURC.cs:13434-13442`, and on an item-code change, `:10185`). The web keeps the sold tag as the sale
took it: a purchase edit that changes its item, pieces or weights, or drops its line, is refused in plain words ("Tag … is
already sold or issued, so its weight, pieces and item cannot be changed and its line cannot be removed. Nothing was saved.
…", `web/apps/api/src/modules/purchase/purchaseDesktopRows.ts` `soldTagKeptMessage`). The rest of such a purchase (rate,
party, another line) stays changeable, as on the desktop.

## Prints of Z20: separators, the bill number, Group rows, In Out (G387 to G390; decided by the Mac, 1 Jan 2027)

Win(2) Z20 set the prints the practical test had no desktop picture of beside fresh web prints
(`orchestration/compare/findings/WIN2-Z20.md`).

- **A system-default number prints grouped in threes (G387).** A field of a `.rpt` that uses the system defaults (id 17 in
  `extraction_output/rpt_formats.json`, with the separator stored on) prints with a thousands separator in groups of three on
  the app's own View: SalesRtnA4 `Os Bal` `-34,902.00 Dr` and `102,707.00 Cr` (the OCX viewer of the July 2025 build). Only the
  .NET export route of the lab leaves the separator out (`-34902.00 Dr` for the same voucher), so an export picture is no
  witness for a separator. U483 had taken two fields from export pictures; they now follow their file again, as SalesRtnA4's
  `Os Bal` does: SalesBillVr `Amt Bal` / `Os Bal` (`@OpAmt` PHa Field7, `@ClAmt` GF1p Field54) `-60,000.00 Dr`, and the TagCanBill
  line `Oth Amt` (GH2a Field13, `BAR_CAN_DETL.OTH_AMT`) `1,200.00`; the Oth Amt total (`#RTotal5`, own format) stays `1200.00`
  (`web/apps/api/src/modules/documents/billFormats.ts`). Decided by the Mac, 1 Jan 2027: follow the app's own View.
- **The bill number without a dash (G388).** `@RefNo` is `BOOK_SR_NAME & "-" & VCH_NO` (`SalesBillA4.xml:724-728`, the same on
  SalesBillA4Gst, PurcBillA4Gst, PrRtnBillGst). Where the book has no series the desktop prints nothing (a NULL series makes the
  whole string NULL: Estimate 032, Purchase Return 048) or `-00004` (an empty one). WEB-CHANGE, decided by the Mac, 1 Jan 2027:
  a bill without its number helps nobody, so the web prints the number alone, `00004` and `00013 / Ref No : F1/RTN/001`, on
  SalesBillA4, SalesBillA4Gst, SalesRtnA4Gst, PurcBillA4Gst and PrRtnBillGst (`seriesVchNo` in `billFormats.ts`). A book with
  a series prints `T1-00004` as before. The GST registers (Gstr 1 / 2) keep their file's join and are not part of this. The
  Invoice No column of the Purchase Report's bill view follows the same rule (decided by the Mac, 1 Jan 2027; "Prints of
  Win(2) G391" below).
- **Stock Report Group rows keep the group's name (G389).** The desktop's Group print (ItmStkWithGrid) labels the item-group
  rows with a product's code and name (`FN FINE` over FINE GOLD's figures), while its own grid says `FINE GOLD`. WEB-CHANGE,
  decided by the Mac, 1 Jan 2027: the web prints each group's own code and name, as the desktop's grid does.
- **In Out: the Oth cell of an item line (G390).** LedrInOut prints the item line in the group header of `@ItmTchGroup`
  (IT_CODE, touch and west; Section3 of the Jama and Udhar sub-reports, `LedrInOut.xml`). Its weights are sums over the group,
  but Lbr (`{FINE_DATA.LBR_AMT}`), Oth (`{FINE_DATA.OTH_AMT}`) and the amount (`{@NetAmt}`) are plain fields, which Crystal takes
  from the group's first record. Wh Sales 034/00008 (web WSALE 00022) has two F1GLD lines of the same touch and west, the tag
  8.250 g with Oth 0 and the loose 4.000 g with Oth 200 (the 200 is in the grid and in MAIN_STOCK on both apps, findings F3), so
  the desktop shows the first line's 0 as `-` and the web, which adds the group up, shows `200`. Not copied: the first record's
  figure depends on the order the lines were typed in, the same voucher typed the other way round would print 200 on the desktop
  too, and a group of one line (the usual case) prints the same on both. The 200 stands once in the amounts, on the
  `OTHER CHARGES` line (U476), as on the desktop. Answered for the Mac by Win(2), 1 Jan 2027
  (`web/apps/api/src/modules/reports/ledgerInOutPrint.ts`).

## Prints of Win(2) G391: the Purchase Report's Invoice No, A4 for the printer's own paper, the Tag Cancel sheet

Win(2) G391 looked at every Lite print at 1366 x 768 and on A4 and found no page cut.

- **The Purchase Report's Invoice No without a dash.** The Purchase Bill view of Purchase Rpt (PurcBillA4Gst, `RP_ALL.cs:9615-9683`)
  prints `@RefNo` = `BOOK_SR_NAME & "-" & VCH_NO` in its Invoice No column. WEB-CHANGE, decided by the Mac, 1 Jan 2027: the
  same rule as the bills of G388, a book without a series (BOOK_SR_NAME NULL or blank) prints the number alone, `00004` and
  `00004 / Ref No : B-9`, where the desktop prints nothing or `-00004`; a book with a series prints `PR-00004` as before
  (`seriesVchNo` in `web/apps/api/src/modules/documents/billFormats.ts`, used by
  `web/apps/api/src/modules/reports/rpAll/purchaseLayouts.ts`). The Sales Report has no bill view and no such column.
- **A4 for the printer's own paper (U500).** The order prints (OrderBill, OrderVch, TourOrdVch, OrdVchImg, TourOrdImg) take
  their page from the xml. Their PaperSize is DefaultPaperSize, the printer's own paper, and PageContentWidth / Height with the
  margins describe the US Letter page (816 x 1056 px) of the machine the files were saved on, so the web's "Save as PDF" gave
  a Letter page. Proposed by Win(2), agreed by the Mac, 1 Jan 2027: a file whose PaperSize is DefaultPaperSize prints on A4
  (A4 in India), in its own orientation (a landscape file on A4 landscape); its 768 px content stands in the middle of the
  794 px sheet. A file that names its paper keeps the xml's page (`printerPaper` in
  `web/apps/api/src/modules/reports/orderReportLayout.ts`). The other prints already print on A4 or on their file's paper.
- **The Tag Cancel sheet (U501).** TagCanBill (Tag Cancel and Stock Adjust) had no sheet width and spread across a wide window.
  Proposed by Win(2), agreed by the Mac, 1 Jan 2027: the sheet is at most 765 px wide (TagCanBill.xml PageContentWidth 11475 twips) in the
  middle of the window, as the other bills show their sheet (`web/apps/api/src/modules/stock/tagCancelBill.ts`). Nothing
  changes on paper: the A4 page is narrower than 765 px.
- **The order page as the xml draws it (G393, decided by the Mac, 1 Jan 2027).** The A4 picture of U500 showed the Sales
  Order's totals directly under the last item with a large empty space below, the item columns running through the totals
  and ending in the air at two heights, the frame open at mid page and no grey head row or blue captions. The xml of all
  five order prints (OrderBill, OrderVch, OrdVchImg, TourOrdVch, TourOrdImg) says three things the web did not read:
  the group footer Area8 (Net Amount, Tax, Total, the received-metal sub-report, Cash / Card / Chq) is
  `EnablePrintAtBottomOfPage="True"` (`OrderBill.xml:1629`); the item columns (Line6-Line9, Line12, Line14) start in the
  page header and end 15 twips into Section7 (`EndSectionName="Section7" Bottom="15"`, `OrderBill.xml:1004-1349`), the Lbr
  Rate and Net Amount columns (Line13, Line15) at the top of the page footer Section2, and the frame (Line18, Line20) 735
  twips into Section2, below Delevery; the head row box Box2 is Silver, Net Amount / Total Amount / Rupees / Delevery /
  Total Advance are Navy, the ledger balances Blue and the stone lines Gray. The web now stands the print-at-bottom sections
  at the foot of the order's last page directly above the page footer (a page without room for them gives them the next
  page), draws each line down or box that ends in another section from its start to that section's place, whatever stands
  between (to the foot of the page when its end section is on a later page, and on from the top of the next), and prints
  the xml's text, line and fill colours. On the printer's A4 the page is A4's height less the xml's margins, so the page
  footer stands at the foot of the sheet (`web/scripts/extract-order-report-specs.py`, `report-specs/*.spec.json`,
  `web/apps/api/src/modules/reports/orderReportLayout.ts`; pictures in `orchestration/compare/evidence/G393/`). The
  Vch Date label and its value stand where the xml puts them (label 6720-7815 twips, value from 7800): the desktop's
  space there comes from its narrower text, which is 83-88 % of the web's width on every text of the page, and is not
  copied here.
- **The desktop's paper (G394, decided by the Mac, 1 Jan 2027).** Not through the order renderer of G393: the bills already
  carry their figures, rules and tests in `docChrome.ts` and its children; what differed from the desktop was the paper. One
  shared framed page in HTML and CSS, "the desktop paper" (`web/apps/api/src/modules/documents/desktopPaper.ts`), takes the
  existing content: an A4 sheet (`@page{size:A4;margin:0}`) with the layout's page at the xml's margins and size
  (`PrintOptions`, `PageMargins`), a closed frame (square or rounded), the head repeated on every sheet, the item box
  filling the page (flex, `min-height`) with the Silver head row and the column rules running from the head row to the
  totals band, the totals band at the foot of the last sheet only, lines split over sheets as Crystal places them (a full
  sheet, then at most what leaves room for a group footer printed at the bottom of the page), and the xml's colours
  (Silver, Navy, Blue, Maroon, Gray). No formula engine, no new data binding. A bill takes it by one switch,
  `docShell({ paper: 'desktop' })`; the default, `paper: 'web'`, leaves every bill byte for byte as it was
  (`web/apps/api/test/desktopPaper.test.ts`), and no bill is switched: each waits for the owner's word. Only the two faults
  of the EYE list print on it now, directly:
  - TagCanBill (Tag Cancel and Stock Adjust): the half A4 page of TagCanBill.xml (11475 x 8199 twips, the rest of the
    sheet blank as the desktop prints it), the title and page number over the frame, the company box and the ORIGINAL /
    Vch Date / Vch No boxes, the party, the grey head row (Box2), the rules Line7-Line15 down to the Total band (Section7,
    printed at the bottom of the page), the Vch Desc box (Section8) closing the frame, For and the two signatures under
    it (Section2); 11 lines a sheet and 10 on the last, so 12 lines print on two sheets and 40 on four, the head on every
    sheet and the Total on the last (`web/apps/api/src/modules/stock/tagCancelBill.ts`). This replaces U501's sheet width.
  - OrderCancelVch (Order Cancel): one sheet a grid row (the group footer is printed at the bottom of the page), the
    11476 x 7835 twip page, the title over the rounded frame Box1 with no box of its own, the head and party boxes, the
    Rs box (Box2), the words under it, the Net Due band at the foot and the page footer with For, the stamp box (Box3)
    and the two signatures (`web/apps/api/src/modules/sales/orderCancelPrint.ts`). Several rows wait for a desktop
    picture.
    Pictures beside the desktop's, with 1, 12 and 40 lines: `orchestration/compare/evidence/G394/`. Not copied: the
    desktop's narrower text (the same 83-88 % as G393) and the wider gaps it leaves in `Mo :   Ph :`.
    The Mac's mends after review (1 Jan 2027):
  - The grey reaches the paper. A browser leaves backgrounds out when it prints unless the clerk ticks "Background
    graphics", and emulated print media does not show that. The desktop paper's sheet and the G393 order page
    (`.order-page` in `orderReportLayout.ts`) carry `-webkit-print-color-adjust:exact;print-color-adjust:exact`, so the
    Silver head row, the band and the coloured pieces print as they show. The browser cases print a real PDF with
    `printBackground: false` and check with PDFium that the head row's pixels are Silver (TagCanBill and OrderBill).
  - The web bills (`docShell`, `paper: 'web'`) are left as they are. Their blue head row (`table.items th`, background
    `#0b5cab`, white text) printed without "Background graphics" loses its blue, and its white captions (SNo, Item,
    HSN ...) print pale grey (the browser darkens light text when it drops the background): hard to read, not missing.
    Ticking "Background graphics" prints it blue.
  - A long text wraps instead of being cut. TagCanBill's `{@ItemName}` (Field17) and Vch Desc (Field39), and
    OrderCancelVch's Vch Desc (Field8), are `EnableCanGrow="True"`: on the desktop they wrap and their section grows. On
    the paper they wrap (a cell of class `w`; Vch Desc in Field39's 418 px or Field8's 622 px) and the split follows the
    height: `textLines` counts the lines of a text from Arial's widths in its column, a two-line name takes two of the
    sheet's 11 places, a grown Vch Desc takes the room of as many lines on every sheet, and a HUID line under a bill's
    name (`.hu`) takes a place of its own (`paperPages` with `places`, ready for the bills). 11 lines with a 50-letter
    name and a long Vch Desc print on two sheets (7 and 4 lines), each one A4 page, nothing cut. Pictures:
    `after-TagCanBill-11-lines-long-name-desc-sheet1.png` / `-sheet2.png`, and the PDF's head rows
    `after-TagCanBill-pdf-no-background-head-row.png` and `after-OrderBill-pdf-no-background-head-row.png`.
  - ORIGINAL and Vch Date stand in the middle of their boxes: the line height is now inside the `font:` shorthand, which
    had set it back to normal (`web/apps/api/test/support/paperCss.ts` finds the same order in any rule).
- **Every print keeps its colours without "Background graphics" (G396, decided by the Mac, 1 Jan 2027).** G394b printed a
  web bill to a real PDF as the browser prints by default (`printBackground: false`): the blue head row of the items
  table (`docChrome.ts` DOC_CSS, `#0b5cab` with white captions) lost its blue, and the white captions printed pale grey
  (the browser darkens light text when it drops the background): hard to read, not missing. Every print
  page of the web with a fill now carries `-webkit-print-color-adjust:exact;print-color-adjust:exact` on its `body` (the
  property is inherited, so fills set inline in the body are kept too): docShell's page (every web bill and voucher),
  the master lists (`masterPrint.ts`), the form layout page, the Crystal report page (`crystalPage.ts`), the Gstr prints
  (`gstPrintHtml.ts`), the GST Report print, the order page (`orderReportLayout.ts`), the report pages of `render.ts`,
  `reportEngine.ts`, `reports4.ts` and `web/apps/api/src/modules/reports/rpAll/reportHtml.ts`, and the estimate of `reportPdf.ts`; the report PDF of
  `reportPdf.ts` and the desktop paper of G394 (`desktopPaper.ts`, Tag Cancel and Order Cancel) had it already, and the
  order page of G393 has it from G394 on its sheet. Layout and figures are unchanged: each report baseline grew by the 58 bytes of the line
  only. The prints with no fill (the cheques, Daily Rate, the tag stock and tag label sheets) are unchanged. One check holds it (`web/apps/api/test/printColourAdjust.test.ts`): every source file that opens an HTML
  page must be in its list of prints, as coloured or colourless; every page of a coloured one must carry both lines; a
  colourless one must have no fill. A new print therefore fails until it is listed and, if it has a fill, given the line.
  The two screens that print the app screen itself (the Company master's print list, the Stone DM/CF print view) are
  listed there and not changed: forcing exact colours on the whole app screen would print its chrome. Browser cases print
  the sale on SalesBillA4Gst, the Credit Note (346), a purchase, a cash receipt and the Gstr 1 to a real PDF without
  background graphics and find the head row's fill and captions on the paper
  (`sales-report.print.bill-head-rows-without-background-graphics`,
  `gst-report.print.head-row-without-background-graphics`; crops before and after in
  `orchestration/compare/evidence/G396/`).

## Gstr 1 credit note sign (G392, decided by the Mac, 1 Jan 2027)

Win(2) D10 put one month on the Lite desktop with one sale and one credit note: Gold Tax Invoice 026/00053 of 60,000 + GST
1,800 and Credit Note 346/00016 of 24,000 + GST 720 (TAX_DATA `TAX_SIGN` `-`). The desktop's Gstr 1 prints the note as a plus
row, CR-00016 24,000.00 / CGST 360.00 / SGST 360.00 / 24,720.00, and a Grand Total of 84,000.00 / 1,260.00 / 1,260.00 /
86,520.00 (GST 2,520). The web prints the note as a minus line, -24,000.00 / -360.00 / -360.00 / -24,720.00, and a Grand Total
of 36,000.00 / 540.00 / 540.00 / 37,080.00 (GST 1,080), which is what the ledger, the note and the Gstr 3 Payable Tax of both
apps say (D10: Payable Tax 36,000.00 / 540.00 / 540.00).

Why the desktop prints plus: the lab's report file is older than the source, not its query.

- The source's layout has the sign rule. `unified/reports/Gstr_1.rpt` (md5 `1f28afa3…`, 115,389 bytes) and its extraction
  `extraction_output/rpt_xml/Gstr_1.xml`: `@CGST` (:248-252), `@IGST` (:267-271) and `@SGST` (:283-287) are
  `if {TAX_DATA.TAX_SIGN} = "+" then {TAX_DATA.TAX_AMT} else -{TAX_DATA.TAX_AMT}`, `@GrossVal` (:261-265) negates
  `NET_AMT - DISC_AMT` and `@TotAmt` (:302-305) negates `TOT_AMT` the same way. The bill line prints `@GrossVal`, `@TotAmt`
  and `Sum(@CGST / @SGST / @IGST, @VchGroup)`; the Grand Total is `#RTotal1` (sum of `@GrossVal`), `Sum(@CGST)`, `Sum(@SGST)`,
  `Sum(@IGST)` and `#RTotal0` (sum of `@TotAmt`) (:321, Section15). A row with `TAX_SIGN` `-` is a minus line.
- The source's query passes the rows as written. `BtnGstr1_Click` (`unified/src/csharp_nextdm/DataCareNext/RP_GST.cs:1942-2098`)
  loads `Report\Gstr_1.RPT` (:1957) with a selection formula on company, year, dates, `TRAN_TYPE = 'S'` and `BOOK_TYPE = 'T'`
  (:1960-1962) and the optional location, book, party and section filters; it neither negates nor drops returns, so the
  sign is the layout's alone.
- The lab desktop prints from `C:\DataCareNextS\Report\Gstr_1.rpt` (25 Nov 2019, md5 `8fb2c28b…`, 116,380 bytes; the same file
  as `C:\DataCareNextS-2020\Report`). Its formulas, read with the Crystal .NET runtime (read-only,
  `datacare-lab\lanes\G392\crformulas.ps1`, dumps `lab-Gstr_1.formulas.txt` and `march-Gstr_1.formulas.txt`), have no sign
  rule: `@CGST`, `@SGST`, `@IGST` are `IF TAX_TYPE = '…' THEN {TAX_DATA.TAX_AMT}`, `@GrossVal` is `NET_AMT - DISC_AMT` and
  `@TotAmt` is `TOT_AMT`. Every other formula and the totals are the same, except `@VchGroup` without `NET_AMT` and `ISR_NO`
  (B425) and the GSTIN fields the old file still carries. That is exactly D10's plus row and 84,000 / 2,520.
- What cannot be shown: the lab binary is the July 2025 `NextDm.exe`, whose source is not in the repository. Its query
  cannot be read, but the plus print is fully explained by the 2019 file's formulas on the rows D10 found in TAX_DATA.

Verdict: **SAME-AS-SOURCE.** The March 2026 source and its layout print the note as a minus line; only the lab's report file
(2019) is older. The web keeps its minus line (`gstPrintFigures.ts` `signed`). Case:
`web/apps/api/test/gstr1CreditNoteSign.routes.db.test.ts` saves the sale and the Credit Note 346 through `POST /sales` and
`POST /sales-returns` and holds the minus line and the Grand Total 36,000.00 / 540.00 / 540.00 / 37,080.00.

## The Book of a loaded voucher, and the date in a year that is over (U491, U492; decided by the Mac, 1 Jan 2027)

- **A loaded voucher keeps its Book (U491).** The desktop opens one form for one book (`CurBookHelp`,
  `DC_Main.cs:1541-1562`), so a voucher on the screen cannot be taken into another book. The web has a Book box on the
  form; while a saved voucher is loaded the box is locked, and Cancel frees it. Before, the screen kept "Loaded #" under the
  other book, Save answered "changed by someone else" and Delete "not found". Sales Order, Tag Cancel and Stock Adjust
  clear the form on another book instead, as before.
- **The date in a year that is over (U492).** Vouchers: SAME. Every voucher screen proposes today in every year
  (`MDI_FORM.cs:11138`, `TR_SALE.cs:14012`), and Save refuses a date outside the year (`TR_SALE.cs:15060`, "Voucher Date Not
  In Current Year"). A proposed 31 March would be saved without a word by a clerk who is still signed in to the old year on
  1 April. Reports: WEB-CHANGE. The dates of the Sales, Purchase, Tag Stock and HuId reports open on the year's last day in
  a year that is over, and on its first day in a year that has not begun (`openingDay` in `web/apps/web/lib/localDate.ts`; the
  two days come with `/me`, from `YEAR_MAST`, as the save guard reads them). A report writes nothing.

## Three lines for the clerk (U490, U493, U494)

Decided by the Mac, 1 Jan 2027. None is on the desktop; each only says something, and nothing that is stored changes.

- **Purchase (U490).** With WthStk N, the weight that no tag takes enters no stock (`Ac_Stock.cs:140`). A grey line under
  the tag grid says it: "1250.000 g of this purchase is not in stock". It is the net weight of the N lines less their tags.
- **Sales Order, Delete (U493).** When the order's advance is in a bill, the question first names the bill and the amount.
  Deleting stays allowed, as on the desktop (B262).
- **Balance TrFr, Ac Balence (U494).** After the run one line names the accounts left behind, with their balance: those
  that have a sale, a purchase or an order in the closing year and a group that is no party group (`BtmSchm.cs:2709`).
  What is carried stays as it is.

## The web's own lists: one year, one period, returns apart (B438, decided by the Mac, 1 Jan 2027)

The lists under `/reports/<name>` that no desktop menu has (`web/apps/api/src/modules/reports/reports.ts` to
`web/apps/api/src/modules/reports/reports8.ts`) read the signed-in year and the typed period. No Lite menu opens them; a typed
address does. Wrong before, adding up every year of the company: HSN Tax Summary, Sales by Item, Sales by Group, Top Items,
Purchase by Item, Cash Day Summary, Item Stock Ledger and Scheme / Member Adjustments. The simple GSTR-1 and the Party Statement
did not read the period.

- **Which bills.** The sales lists count the bills of the SALES books, as the Sales Register does. Purchase by Item, Purchase by
  Party and Monthly Purchase leave purchase returns out; GSTR-2 (Purchase) takes them off.
- **Every year on purpose.** The Cash Book and the Party Statement bring the balance forward from the first entry. The karigar
  lists show the metal still out. The tag lists (group, location, valuation, physical stock, size movement, old stock) show the
  tags on hand, one row a tag.

`web/apps/api/test/reportsOfOneYear.db.test.ts` asks every list of a shop with two years and of the same shop with one.

## Screens that leave nothing for Data Refresh (owner decision, 2 Jan 2027)

Data Refresh leaves the web. Where the desktop saves a row short and counts on its own Data Refresh to finish it, the web
screen now saves the row finished, with the values that refresh would write. Each is proved by saving through the screen's
writer and asking the refresh step, which then finds nothing.

- **Wh Sales remark.** TR_WH_SALE calls no `Vch_Remark`, so on the desktop the Account Ledger shows a wholesale voucher's
  narration only after Data Refresh > Account writes its REMARK_DATA row (`MS_UPDATE.cs:2354-2379`, `Ac_Tax.cs:534-760`). The
  web's save writes that row (SR_NO 0, the party's master name, the book's MAIN_BOOK, `VCH_DESC`), an edit writes it again and
  a delete removes it (`rateCut.ts`, REMARK_DATA in the write set). Test: `accountRefreshWholesaleSuite.ts`.
- **Order Cancel remark.** TR_SL_ORD_ADJ calls no `Vch_Remark` either. The web's save writes one REMARK_DATA row per line whose
  description is not blank, as the refresh's line-table branch does (SR_NO the line's, `Ac_Tax.cs:707`); edit and delete
  follow (`orderCancel.ts`). Test: `accountRefreshOrderCancelSuite.ts`.
- **Data Import tags and SRNO_MAST.** UT_IMPORT writes its tags with no SRNO_MAST row (`:8447-8692`); on the desktop Data
  Refresh's hidden SrNo Mast Update adds them (`MS_UPDATE.cs:32465-32495`). A company whose type is neither blank nor P takes
  the next tag serial from those rows (B364), so an imported tag's number could be given again. The import now adds the rows
  that button would, and its preview counts them (`srnoMastTags.ts` `insertMissingTagSerialsTx`). Test: `dataImport.db.test.ts`.
- **Sales Return tags and SRNO_MAST.** TR_SALE_RTN writes no SRNO_MAST row for a tag it takes back (its delete removes
  one, `:14959`); SrNo Mast Update adds it on the desktop. The web's save writes the returned tags' rows as Purchase and Tag
  Opening do (`salesReturn.ts`, `writeBarTagSerialsTx`); the return's edit and delete remove those rows with the voucher
  (`deleteVoucherBarSerialsTx`), as Purchase's delete removes its tags' rows (`TR_PURC.cs:13462`).
- **WEB-CHANGE: the approval mark after a deleted bill.** The desktop's Sales and Wh Sales delete mark every tag of the
  bill out on approval (`BAR_DETL.APR_ISU = 'Y'`, `TR_SALE.cs:16326-16330`, `TR_WH_SALE.cs:13571-13577`), also a tag sold
  straight from stock, and leave the mark to Approval Adj (`MS_UPDATE.cs:8818-8820`), which sets `Y` only for a tag an open
  approval line holds. A tag marked out with no open approval cannot be sold, so the web's delete and edit write what
  Approval Adj would (`web/apps/api/src/modules/shared/approvalTagFlag.ts`). Test: `wholeDay2Corrections.routes.db.test.ts` (enter and delete).
  The mark looks at no year, and needs none: the web copies no approval line into the next year, so a return or a bill in
  the new year closes the old year's own line (`ISU_REC` 'Y'). `wholeDay3NewYear.routes.db.test.ts` proves it for a tag
  out on approval when Balance TrFr carried it and closed in the new year by an Approval Return, by a Sales bill (the tag
  brought back by a Credit Note) and by a Wh Sales bill: sold from stock and that bill deleted, the tag is in stock, not
  out on approval, and sells again. (Lite has no Wh Sales Return; the Wh Sales bill's delete opens the approval again, as
  it should, and its Approval Return then closes it.)
- **The counter of a stock row.** A line saved with no counter leaves `MAIN_STOCK.TBL_CODE` blank on the desktop too; its
  Stock refresh writes `001` (`MS_UPDATE.cs:2896`, `:3047`). The Lite reports that read the counter of a stock row read a
  blank one as `001`: the Stock Report already did (`web/apps/api/src/modules/reports/stockReport/sql.ts`), Tag Stock Out and All (filter and column,
  `tagStock.ts`) and the Sales Report's Counter Sales (`web/apps/api/src/modules/reports/rpAll/salesMoreQuery.ts`) now do. Old rows need nothing.
- **What the Stock check's "minor" cells are, and who reads them.** After a day of every Lite voucher the check finds, on
  stock rows, only cells that are empty where the desktop's refresh writes its default. Each column was searched in the Lite
  readers (reports, sums, Excel sheets and prints):

  | Column (MAIN_STOCK) | Empty here, refresh writes | Lite readers found | Decision |
  | --- | --- | --- | --- |
  | TBL_CODE | `''` / `001` | Stock Report (reads blank as 001), Tag Stock Out and All (filter, column), Counter Sales (group), Tag Stock data checks (shown only) | the three readers read blank as `001` |
  | EMP_CODE | NULL / `''` | none in Lite (Graph Report and the order-tag reports are Standard, and read sale rows, which carry it) | recorded |
  | ITM_SIZE | NULL / `''` | Stock Report size group (coalesces to `''`), Tag Stock All size filter (only a typed size) | recorded |
  | ITM_LOT | NULL / `''` | Stock Report Item Lot (leaves out blank and NULL alike) | recorded |
  | ITM_DISC | NULL / `0` | none | recorded |

- **Two refresh corrections the web's save does not follow, because the desktop's save does not either.** The header
  discount of a sale: the desktop posts the stock row before it spreads the discount (`TR_SALE.cs:16127`, spread at
  `:16166-16193`), so its saved row holds the line's own discount and its refresh writes line plus spread (`Ac_Stock.cs:114`).
  The whole-day bill SL/00004 (a sale on an order with a header discount of 100): the desktop's save `ITM_DISC` 0, the
  desktop's refresh 100, the web 0, as the save. And a Tag Cancel line whose tag number has five characters or fewer: the
  refresh makes it `N` (`MS_UPDATE.cs:2731`), which would turn the cancelled tag into loose stock; the web keeps the tag.
- **BANK_RECONCILE is not needed on the web.** The Account button's first step rebuilds it from the ledger (accounts of groups
  02, 22 and 23). No Lite screen, report, print or export reads it (searched: `reports/`, `finance/`, `sales/`, `stock/`; its
  only readers carry a reconciled leg when a voucher is re-keyed, `saleBankClearing.ts`, `contraClearing.ts`). The proof
  leaves that step out; the Standard catalogue notes it at Bank Reconcile.
- **The proof.** At the end of each whole day (`wholeDay1Retail`, `wholeDay2Corrections`, `wholeDay3NewYear` in both years)
  nothing of Data Refresh finds anything to put right (`web/apps/api/src/modules/utilities/refreshFindings.ts`, which names what it leaves out and
  why). It runs in CI; a finding names a screen to mend.
- **Purchase tag data type: nothing to mend.** The desktop saves a purchased tag's `BAR_DETL.DATA_TYPE` blank (`TR_PURC.cs:13023`)
  and its Stock refresh makes it A (`MS_UPDATE.cs:2746`). The web's posting layer already stamps the book's data type on every
  BAR_DETL row it writes (`web/apps/api/src/modules/posting/dataType.ts`); `purchaseTagRateType.db.test.ts` proves it, so A Stock Set finds nothing.

## Data Refresh: left out on the web (owner decision, 2 Jan 2027)

Company > Data Refresh (`MS_UPDATE`) is not a screen of the web: "Data Refresh leaves the web app. Data Backup stays. On a
complete web app no shop needs it: a voucher saves whole or not at all, and our updates mend old rows themselves" (owner
decision, 2 Jan 2027). It is out of the Lite menu (48 of the desktop's 49 Lite menus; `editionNavLite.test.ts` names it),
out of the users' rights table, and no route of it or of the advanced Data Repair console answers a shop's session, its
administrator's included, in single and in saas alike: an old address is the usual "not found"
(`web/apps/api/test/dataRefreshLeftOut.test.ts`). Its checks and repairs stay for us as a command on the server,
`web/apps/api/src/data-refresh.ts` (`check`, `apply`, `undo`, `runs`, `list`; one shop and company at a time, the same preview,
record of the run and undo; `docs/handbook/web/data-refresh.md`, DEPLOY.md section 10). Why no shop needs it, action by
action, is the table in `docs/handbook/web/data-refresh.md`; the screens that left something for it were mended first
("Screens that leave nothing for Data Refresh", above), and the whole-day tests prove that its checks then find nothing.

The words that sent people there changed with it: Tag Stock's Adjust says "Tag Adjust Ok......" (the desktop adds "Please
First Data Refresh And Check", `RP_TAG.cs:9857`; the web's Adjust rewrites the stock row with the line); the backup screen
shows the file's checksum without "Data Refresh asks for it"; Estimate Reset ends with "Process complete." and no longer
links to Data Refresh.

**Estimate Reset without Data Refresh (recorded, not mended; Standard edition).** The desktop ends the reset with "Please
Data Refresh After This Porcess" (`UT_IMPORT.cs:6431`): its refresh builds the stock rows of the stock-adjust vouchers the
reset inserts and drops the stone, lot and remark rows of the vouchers it deletes. The web's reset
(`web/apps/api/src/modules/utilities/estimateReset.ts`) inserts the stock-adjust rows (`BAR_CAN_DATA`, `BAR_CAN_DETL`, book 163)
without their `MAIN_STOCK` rows and leaves the `DM_DATA`, `LOT_DETL` and `REMARK_DATA` rows of the vouchers it deletes. Estimate
Reset is not a Lite menu; before it reaches a shop of the Standard edition the reset must write and delete those itself
(`orchestration/editions/STANDARD.md`, build order item 8).

## A row with no rate for its group: one question at Save (G505)

WEB-CHANGE, decided by the Mac, 2 Jan 2027, option (b) narrow. On the desktop an item whose group has no rate on the bill's
day comes into the Sales grid with Rate and Amount blank (`TR_SALE.cs:12719-12756`, NextDm: the group's `RATE_MAST` row of the
bill date, else the rate view), and the bill saves the making alone without a word; the Daily Rate re-opened does not fill a
group made after it (`MS_RATE.cs:2314-2368`). The rate table stays as the desktop keeps it. The web asks once, at Save of a
Sales bill, not at the line, when a gold or silver row (`ITEM_MAST.IT_TYPE` G or S) has a net weight, no rate and no metal
amount and its group has no rate that day (no row, or 0; read the desktop's way: the bill date's row, else today's):
"Row 2, BNG, 15.300 g: there is no rate for DJB on 02/01/2027, so only the making is charged. Save the bill like this?"
Several rows make one question that names them (rows of one group share a clause). The cursor starts on No; No puts the
cursor in the first named row's Rate with everything kept as typed; Yes saves as before, with the same print and postings.

No question when the day has a rate and the box was emptied (a making-only bill on purpose), for an Mrp line (also a row
whose tag's MRP the Lite walk moved into LbrAmt and whose Mrp cell it blanked, B157, `TR_SALE.cs:8963-8979`; the row keeps
the MRP tag it was scanned from, `mrpTag`), for one priced by the piece (RtWith P, or the item's RATE_TYPE P), for a line with an amount typed, on a bill whose rate is left open (Rate
Unfix), and for a row of an old bill opened and saved with its item, tag, weight, rate, amount and MRP unchanged. An Estimate
asks too (the Mac, 2 Jan 2027): a Sales book that is not a tax invoice (the Lite Estimate, `BOOK_TYPE` M,
`seedLiteSalesBooks.ts`) only leaves the GST register out; it takes the tag out of stock and posts to the party, so the metal
is lost just the same.

- **Sales Return, items given: the same question.** A tag handed out with neither ITM_RATE nor MRP takes its group's day rate,
  and none leaves ItRate blank (`TR_SALE_RTN.cs:8855-8943`; `saleReturnHelps.ts` `tagDayRateTx`), so the row keeps its weight
  with no metal value as a Sales row does. The return asks the same question at Save; No goes to that row's ItRate. It has no
  Rate Unfix case.
- **Sales Order: no question.** The web's order tag scan takes the tag's own rate (`ITM_RATE`, `salesOrderTagScan.ts`) and
  reads no day rate (the desktop fills the order's rate from `RATE_MAST` only under one registration, `TR_SALE_ORD.cs:7630-7670`,
  and F1 in its Rate cell says "Please Insert Rate In Rate Master...and Try...." at `:7374-7394`). An order posts its advance,
  old metal and rate cut, not the goods; the goods are sold later on a Sales bill, where the question stands.

Code: `web/apps/web/lib/noRateQuestion.ts` (the rule and the words), `web/apps/web/app/(app)/txn/sales/useSaleNoRate.tsx`, the
Sales Return save, and `GET /rate?items=…&date=…` (`web/apps/api/src/modules/sales/saleDayRates.ts`). Tests:
`web/apps/web/test/noRateQuestion.test.ts`, `web/apps/api/test/saleDayRates.test.ts`, `saleDesktopRulesFx4.routes.db.test.ts`.
