# Win(2) round 2, part 2: User login (E6), web report prints beside the desktop previews (W2, W2b), report-file number formats (W3), the system-default fields on desktop pictures (W4) (27-28 Dec 2026)

Follow-up of [WIN2-ROUND2-1](WIN2-ROUND2-1.md) (E1, E2, E3, LB, W1). This is the rest of round 2 of `PRACTICAL-TEST.md` section 6 that Win(2)
ran on 27-28 December: the User login lane E6, and three lanes the Mac asked for on issue #480 after W1: the web report prints set beside W1's
desktop Crystal previews (W2 on #663, W2b on #664) the exact number formats of the report files (W3, PR #668) and the Mac's follow-up question on its 130 system-default fields (W4). Lab data only (Next23 is
invented lab data, so voucher numbers and lab party names are shown). Asked, numbered and ruled on issue #480.

| Lane | What | Build tested |
|---|---|---|
| E6 | User login (type User, F1USER) through the 49 Lite menus: what is hidden, refused and allowed; save, edit, delete, print and an old date on Party and Cash Received | web `main` **3c050095**, company 01, location 01, 2026-27, as F1USER; desktop NextDm Lite (lab build July 2025): **from the source and the rights rows only** (the desktop does not start, see below) |
| W2 | web prints of Sales Report, Purchase Rpt, Order Report and Approval Rpt (#663) beside the W1 desktop previews; G340 | web `main` **3e654f86** (contains #663); desktop pictures are W1's (26-27 Dec, published in part 1) |
| W2b | web prints of the Ledger list, Stock Report Item, HuId Report and the Approval Isu voucher (#664), a second look at Tag Stock, Cash Bank and Gstr 3; U389, U390; the Sales Return check with credit notes = No | web `main` **6f702a0c** (contains #664 468f72ea0); desktop pictures are W1's |
| W3 | the number format of every field of the `unified/reports` files a Lite menu prints (U395), read with Crystal's own print engine from copies of the files | no web build; [PR #668](https://github.com/yaxit24/DataCare-Web/pull/668) (`docs/tools/rpt_formats.ps1`, `extraction_output/rpt_formats.json`), merged 28 Dec |
| W4 | the 130 number fields W3 found with "use system defaults" set: which of them a desktop picture already shows, and how they print (Mac question on #480 after #668) | paper work only: `rpt_formats.json`, `rpt_xml`, `RP_ALL.cs` and the desktop pictures already taken; no app started |

**The lab desktop is down since 27 Dec 20:20 (licence check, not worked around).** After E6's approved close and restart, NextDm stops at every
login, for F1USER and abc alike, right after the year is accepted: a box titled `DataCareNext` says the program is a demo version and names the
vendor's support number (`<vendor support number>`); its only button, OK, ends the program. The source says why: at login
`MS_OPNCOMP.cs:613-627` counts the voucher numbers in `AC_DATA`; above 30 it needs `LOCT_MAST.TRY_DATE` (company 01, location 00) to be today or
later. Next23 now holds 40 voucher numbers and TRY_DATE is empty. The copy that ran since 26 Dec had started before round 2 passed 30; E6's
restart met the check. This is the demo limit of this laptop's install (LAB-SETUP, proven from the source), not desktop business behaviour. The
Mac ruled on #480: **do not write TRY_DATE, change the clock or work around the box in any other way; only the owner decides about the licence.**
Nothing was written. Until the owner has fixed it (a trial date or a licensed setup), W2, W2b and W3 are web-only or file-only, set beside the
desktop pictures W1 had already taken, and E6's desktop half is read from the source and the NextMain rights rows (read-only). Pictures of the
box are not published (they show the vendor's number).

The results sheet (section 4 of `PRACTICAL-TEST.md`) gets an `R2 <commit>` result on the User Create line and on every report menu these lanes
printed; earlier results stay. Nothing was written to SQL Server or Postgres by a query (read-only SELECTs only); no desktop setting, book,
COL_MAST or PRINT_MAST changed; the web vouchers E6 made were deleted again through the screen.

## Summary

**No money, stock or tax fault was found in these five lanes.** E6 found no difference in rights; W2 and W2b found print-layout differences
only (place, order, zero, number format, colour, rules, page breaks), which the Mac takes; W3 gave the formats those prints need, and W4 checked the doubtful ones against the pictures.

| Lane | Result | Rows (Mac rulings on #480) |
|---|---|---|
| E6 (3c050095) | Web as F1USER: all 49 Lite pages open (48 in the side bar, Data Import after Ctrl+O, as for admin); only User Create is refused (`You Have No Rights.....`, decided P1-05); Party save, edit and delete PASS; an old-date Cash Received (01/04/2026) saves, edits, prints (View) and deletes with MAIN_USER F1USER. Desktop from the source: F1USER (type U) has a USER_SET row with all rights Y for every Lite caption, so nothing is hidden or refused; no old-date rule by user type (only LOCK_DATE and the open year); the User-type branches a Lite screen reaches are the User Create F1 password view and the Party short-name help (Admin only, the web already does the same), the login location help and two locks that are always off in Lite | **E6 accepted: PASS, no gap.** **U393** (Backup Data tells a User "Restore Data below", a section only administrators see): **fixed in #664**. Still there and known: the dashboard's trial-balance 403 for a User (C11). Desktop half BLOCKED by the demo licence check (above), owner decides |
| W2 (3e654f86) | **G340 PASS** (the bottom Print of Approval Rpt and Order Report opens the desktop-style print). Sales Report: title, both heading lines, book > bill > item > stone grouping, colours and page header SAME; Purchase Rpt: the web follows the repository's PurcReport layout; Order Report: headings, places, grouping, zeros and total SAME; Approval Rpt: the layout now matches (11 columns, grouping, zero cells), W1-04 settled | **U394** (apply the report files' "suppress if" rules: Tag No `N` blank and others), **U397** (page number at the right end of the title line, not the page corner), **U398b** (Order print: navy Pcs, single rule above `Total :`), **U399** (long names print smaller: written down in `desktop-adaptations.md`), **G341** (Approval print: a new page per party): **the Mac builds them**; **U395** (each field with its report-file number format): agreed, formats from W3; **U396, U398 closed**: the authority is `unified/reports/*.rpt` (the lab install has older SaleReport and PurcReport files), the `Lbr Amt` label and the Purchase layout stay; found by the Mac on the way: **U425** (Bill Wise Adjust listed the order's own advance) and **U426** (Sale With Order and Labour Work printed as plain tables) |
| W2b (6f702a0c) | **U389 PASS** (zero prints `-` on Ledger list lines and totals, Stock lines, HuId tag weights and Approval voucher Rate / Item Amt; Stock totals `0` / `0.000` and Approval Oth / Net `0.00` stay, as on the desktop); **U390 PASS** (Code and Item Name last on the Stock print); the HuId print opens in its own window; Ledger list columns, order, grouping and zeros SAME; Stock and HuId mostly SAME; Tag Stock, Cash Bank and Gstr 3 content SAME | **U399b** (the Approval Isu voucher print shows a STONE row the desktop's AprBill suppresses), **U400** (company, address and title on every page of the prints outside RP_ALL), **U397 widened** (page number also on Cash Bank and Gstr 3, missing there now), **U401** (colours and rules of the Ledger list, Tag Stock, HuId and Stock prints), **U402** (Cash Bank print as AcLedger.rpt, ruled Gstr 3 header), **U403** (AprBill frame and footer), **U406** (Ledger list silver weights: 2 decimals on a line, 3 in totals): **the Mac takes them all, the low ones too** (the owner wants the prints as the desktop's); **U404 no web change** (the lab's TagStkRpt.rpt; `unified/reports` is the authority, as U398); **U392 closed** (the Cash Bank title is the sources'); **the Sales Return check (credit notes = No) closed**: only returns with given items are listed, as the desktop (`RP_ALL.cs:7541`) |
| W3 (#668) | 112 report files, 3,832 field objects (2,343 number, 87 date, 1,397 string, 5 picture); the three-field check against W1's Sales Report picture explains Disc `0`, Tax blank at zero and stone weight `0.50` | **PR #668 merged**; the Mac checked it against another desktop picture (all 15 figures agree) and it proves U406. Route: Crystal's print engine `CRPE32.DLL` 8.5 from 32-bit PowerShell on copies of `unified/reports`; the .NET 13.0.31 engine fails (missing `ReportAppServer.CommLayer`), RAS and the COM `CrystalRuntime.Application` are absent: **only the Crystal 8.5 runtime is really installed on the lab laptop** (LAB-SETUP; it also explains A2's failing .NET master prints). Open for the Mac: 130 fields on system defaults (answered by W4), 434 with zero shown as `-` |
| W4 (paper) | 14 of the 130 fields print on a desktop picture we have, 116 do not (77 can never print: section suppressed or object hidden; 39 could, but no picture shows them). On all 14 the print follows the field's **own** decimals (pcs `1`, not `1.00`), zero prints `0` / `0.00`, the comma groups by three (`2,811,383.00`), so the flag did not bring in the Windows format (2 decimals, 3,2 grouping) on the lab laptop. Not explained: Approval InOut / Pending Oth Amt prints `1200.00` without the comma its stored format asks for. No negative value seen | answer to the Mac's question; no new row. Recommendation: do not treat id 17 as "use system defaults" in the web specs without a print that shows it; to check when the desktop is back: an Approval InOut line with Oth Amt of 1,000 or more, a negative (return) value, one more value of 1,00,000 or more |

**Rulings (Mac, #480):**
- **E6:** accepted, PASS, no gap. U393 fixed in #664. The lab desktop: stopping was right; no TRY_DATE write, no clock change, no other way
  round the box; it is a licence check and only the owner decides.
- **W2:** U394, U397, U398b, U399 and G341 agreed and built by the Mac (Rof Amt and the stone rows already follow their rule on Sales). U395
  agreed, waiting for W3's formats. U396 and U398 closed: `unified/reports/*.rpt` belongs to the March 2026 source and `rpt_xml` was made from
  it; the lab's `SaleReport.rpt` and `PurcReport.rpt` are older files. U425 and U426 found by the Mac. G340 PASS.
- **W2b:** accepted. The Mac takes U399b, U400, U397 (Cash Bank, Gstr 3), U401, U402, U403 and U406. U404: no web change. U392 and the return
  check: closed. U389 and U390 PASS.
- **W3:** #668 merged; the formats are the input for U395 and U406.
- **W4:** sent to the Mac as the answer to its question; no ruling yet.

**Desktop pictures used.** W2 and W2b set every web print beside the W1 desktop previews already published in part 1 (`evidence/round2/W1-*-desk.png`);
the links in the reports below go to those files. Pictures new in this part are web screens and web prints only, plus four desktop pictures of E6
(the main window before the close, the close, and the login steps up to the year).

**Known open after these lanes:** U394, U395, U397, U398b, U399, U399b, U400-U403, U406, G341, U425, U426 (Mac, in work); the desktop licence
check (owner). Closed: E6 (PASS), U393 (#664), G340 (PASS), U389 and U390 (PASS), U392, U396, U398, U404 (no web change), the Sales Return check.

**Lab setup.** Desktop lab build July 2025; down since 27 Dec 20:20 on the demo licence check above. The SAP Crystal Reports runtime that W1 used
for the desktop previews turns out to be the Crystal 8.5 runtime (CRPE32 + Crystl32.OCX), not SP31 (W3). Web dates are three years after the
desktop's (the lab years); lab-history rows from other lanes and older builds make report figures differ between the apps, so W2 and W2b compare
place, order, zero and number format, colour, rules, totals rows, page breaks and cut text, not figures. The web lab company 01 has no address
(CO_ADD1, CO_ADD2, CO_CITY, CO_STATE empty), so the web prints show no address line: lab data, not a print fault.

Redactions in this document: one realistic customer name typed on an old lab cash bill of 17/12 (web SL/00026, another lane's) is covered by a
white box marked "(name hidden)" in [`W2-sr-print-web.png`](../evidence/round2/W2-sr-print-web.png); the PDF and text copies of that print and of the two Sales Report
grids with credit notes = No are not published, because they hold that name. Every other picture was read by OCR and shows lab names only (lane-prefixed
names such as `C1 RAMESH`, `W1 KAPADIA`); the mobile numbers shown are invented lab mobiles (`98000000..`). The two pictures of the demo box
are not published (vendor's phone number); the box is described in words. E6's password and where the lab keeps it are left out. Web pictures are
the browser page only; desktop pictures show the DataCare window only, cropped above the taskbar.


## Lane E6

## E6 — User login (type User) through the 49 Lite menus: desktop and web (Win(2), round 2, 27 Dec 2026)

**BLOCKED (desktop), 27 Dec 2026 20:20-20:35 IST: after the approved close and restart, NextDm does not start for any
login, F1USER or abc.** After the year (2023-2024) is accepted it shows a box titled `DataCareNext` with the text
`This is Demo Virson Please Concat '<vendor support number>'` and one OK button; OK ends the program.
Cause, from the source (NextDm `unified/src/csharp_nextdm/DataCareNext/MS_OPNCOMP.cs:613-627`): at login, if
`SELECT VCH_NO FROM AC_DATA GROUP BY VCH_NO` returns **more than 30** rows and `LOCT_MAST.TRY_DATE` (company 01, location 00)
is not today or later, the box is shown and `Application.Exit()` follows. Read now (read-only): `Next23.AC_DATA` has **40**
distinct voucher numbers (00000-00040, no 00026) and `Next23.LOCT_MAST.TRY_DATE` for 01/00 is **NULL**. The running copy
started on 26 Dec passed the check when it started; the lab's round-2 vouchers have since raised the highest voucher
number past 30, so every new start now fails. The check does not depend on the user (the same box for abc and
for F1USER; its pictures are not published, as they show the vendor's number). **LAB-SETUP (proven from the source): the demo
or trial lock of this laptop's install, not desktop business behaviour.** The desktop writes `TRY_DATE = today + 10` on a
Company save (`MS_COMPANY.cs:6042`) and on a Lite Soft import (`UT_IMPORT.cs:8437`), and neither can be used while the program
does not start. Only the owner or lead can approve setting `Next23.LOCT_MAST.TRY_DATE` (CO_CODE 01, LC_CODE 00) to a date
today or later. Nothing was written by this lane.

**State left behind:** one NextDm process is still open with that box on screen (a `S_U` window behind it). The box was
left open, as the brief says to stop and report what the screen shows. Pressing OK ends the program, and the next start
shows the same box. **The desktop is NOT back as abc on company 01 2023-24 main window.** The lock was held by E6 until
this report and is released with it.

Sequence (all as approved for E6):
1. 20:16 main window as abc, no form open ([`E6-start-abc-main-desk.png`](../evidence/round2/E6-start-abc-main-desk.png)). A mouse click on the title-bar X did nothing
   ([`E6-close1-desk.png`](../evidence/round2/E6-close1-desk.png)). The window was then closed with the X button's own command (WM_SYSCOMMAND SC_CLOSE, `lanes/E6/closex.py`).
   That runs `MDI_FORM_FormClosed` -> `Application.Exit()` (`MDI_FORM.cs:12662-12670`) with no backup question. The ribbon Exit and Lite Soft were never touched.
2. 20:18 started through Explorer, Login Form, F1USER and its password, then
   company 01 (`DATACARE SOFTECH`, [`E6-login2-desk.png`](../evidence/round2/E6-login2-desk.png)), location 00 (`H/O MAIN BRANCH`), year 2023-2024 ([`E6-login3-desk.png`](../evidence/round2/E6-login3-desk.png))
   -> the demo box (picture not published). OK closed the program.
3. 20:24 restarted, abc: the program was gone before the year box answered (no box seen in the
   8 s wait). 20:27 restarted: the Login Form stayed for 33 s, then the window title changed to `S_U` with **no keys sent
   by this lane**, and the process ended. Not explained. No other lab script was running (process list checked). **Unexpected, recorded as a lab incident.**
4. 20:31 restarted, waited 75 s (the Login Form stayed), abc, 01, 00, 2023-2024 -> the same box (picture not published). Left open.

Because of this, the desktop half of the table below comes from the **source and the rights rows only** (NextMain
`USER_SET` / `LOGIN_MAST`, read-only). It is marked `src:`. The web half was run on the screen as F1USER.

### What decides a User login on each app

- **Desktop (Lite).** Every side-menu caption is checked against `USER_SET` (`LC_CODE` = login location, `USER_NAME`,
  `SUB_MENU` = caption, `FRM_VIEW = 'Y'`), else `You Have No Rights.....` (`MDI_FORM.cs:6965-6980`, `:7039-7046`, and the
  same text at `:13752`-`:14725` for the toolbar shortcuts). The menu list itself is MENU_DATA `SM_TYPE='L'` for every
  user (`MDI_FORM.cs:11153-11156`): nothing is hidden by the user type. Lite hides the rights grid in User Create
  (`MS_USER.cs:1489-1495`), and a new user gets every right Y (`MS_USER.cs:2002-2037`). NextMain now: F1USER `LOGIN_CATG U`,
  185 `USER_SET` rows, LC 00, all VIEW/EDIT/DELETE/PRINT `Y`. Each of the 49 Lite captions has its row with all four Y
  (MENU_DATA `Ledr Report` is named `Ledger Report` in USER_SET for every user, abc too, so it is not a User difference).
- **Desktop, user-type branches that a Lite screen reaches** (all others test another edition `MsSoftType` E/A, a single registration
  `SSRegSrNo`, or a setting a Lite shop cannot change):
  - User Create: F1 in Old Password shows the stored password to an Admin only (`MS_USER.cs:2156-2164`). Web: not
    ported, decided (USR-010).
  - Party: F1 on Ac Short lists short names to an Admin only (`MS_ACCT.cs:7238`), and the party help shows the Short column
    to an Admin only (`MS_ACCT.cs:8041`). Web: same (MPA-009, MPA-025, `partyMaster.ts:876`).
  - Login location help: an Admin may pick any location, a User only the login's (`MS_OPNCOMP.cs:48036-48058`). Lite has
    location 00 only.
  - Sales net weight, gross and labour cells locked for a non-Admin on a tag line when `SL_NWT_LOCK = 'Y'` (`TR_SALE.cs:9264-9302`).
    Karigar touch hidden from a non-Admin when `USER_KR_TOUCH_HIDE = 'Y'` (`TR_PURC.cs:8474`, `TR_TAG_OPBL.cs:5061`, `:9955`, `:10137`).
    Both settings are `N` in the lab (`CO_SET_NEW`). They are changed only in Admin Setting (`UT_SET_ADMIN.cs:2556`, `:2601`),
    which is not a Lite menu, and a User may not open it (`MDI_FORM.cs:7440-7443`, `User Cant Open This Form...`). So a Lite
    shop always has `N`, the installed value (E7). The web keeps USER_KR_TOUCH_HIDE for non-admins (`tag-opening/page.tsx:260`).
    For `SL_NWT_LOCK` the web locks the Net Wt cell for every user and line (`sales/page.tsx:218`, `SaleItemsGrid.tsx:615`), not only for
    non-Admins on tag lines. With the Lite value `N` nobody sees this, so it is recorded here and not filed.
- **Old date (desktop rule).** No rule by user type exists. A voucher may not be saved or deleted on or before
  `CO_SET.LOCK_DATE` (`You Cant Save and Delete This Voucher Becouse Lock Date is = ... ....`, e.g. `TR_SALE.cs:14897-14902`, `:16120-16123`, 64 forms), and its date
  must lie in the open year (`You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...`).
  Lab: LOCK_DATE 2000-04-04, LAST_DAY_LOCK N (`MS_OPNCOMP.cs:1506-1510` would move it to yesterday at each login).
  The same applies on the web (`cashBankLock.ts`, `fineJv.ts:82-84`). P6 found the same.
- **Web.** Rights per form from `USER_SET` (F1USER: 244 rows per location 00 and 01, all Y; `LOGIN_MAST` USER_UPDATE/DELETE/PRINT Y).
  These routes are administrator-only (`routePolicy.ts:1337-1360`): User Create, Company Reset, Backup Restore, Data Repair,
  voucher renumber, and the old single `POST /utilities/data-refresh` (the Data Refresh page does not use it: its checks go by the Print right,
  `routePolicyDataRefresh.ts`). All are recorded decisions: desktop-adaptations "User Create is for administrators" (P1-05),
  "Company reset ... Available to every web administrator", "Data Backup restore ... for administrators", "Data Refresh and Balance TrFr (WP-FX11)".

### Table: 49 Lite menus as F1USER

Desktop columns: shown / open / save / edit / delete / print / old date. `src:` = from source plus F1USER's USER_SET row,
not run on the screen (BLOCKED above). Web columns: shown / opens / what was seen, run on the screen at 1366x768 as F1USER on
company 01, location 01, 2026-2027 (main 3c050095). The web walk opened every page and pressed nothing (`lanes/E6/walk.mjs`,
`walk-web.json`). Save, edit, delete, print and old date were exercised on Party and Cash Received (`lanes/E6/fn.mjs`). On the
other menus `buttons:` lists the buttons a User gets, which are the same as an admin's because every right is Y.

| # | Menu | Desktop as User | Web as User | Web picture |
|---|---|---|---|---|
| 1 | Company > Company | src: Y / Y / not run (no company change) / - / - / - / - | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w01-company-web.png`](../evidence/round2/E6-w01-company-web.png) |
| 2 | Company > Year Create | src: Y / Y (USER_SET Y) / not run (forbidden) / - / - / - / - | Y / Y (opened only) / buttons: Print, Create Year, Exit / nothing pressed | [`E6-w02-yearcreate-web.png`](../evidence/round2/E6-w02-yearcreate-web.png) |
| 3 | Company > Balance TrFr | src: Y / Y (USER_SET Y) / not run (forbidden) / - / - / - / - | Y / Y (opened only) / buttons: Exit / nothing pressed | [`E6-w03-balancetrfr-web.png`](../evidence/round2/E6-w03-balancetrfr-web.png) |
| 4 | Company > Books | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Print, Delete, Exit | [`E6-w04-books-web.png`](../evidence/round2/E6-w04-books-web.png) |
| 5 | Company > User Create | src: Y / Y / Y / Y / Y / Y / -; F1 in Old Password shows a password to Admin only (MS_USER.cs:2156) | Y / page opens, list refused: `You Have No Rights.....` (403, decided P1-05 / USR-004) | [`E6-w05-usercreate-web.png`](../evidence/round2/E6-w05-usercreate-web.png) |
| 6 | Company > Data Refresh | src: Y / Y (USER_SET Y) / not run (forbidden) / - / - / - / - | Y / Y (opened only) / buttons: Book Types, Exit / nothing pressed | [`E6-w06-datarefresh-web.png`](../evidence/round2/E6-w06-datarefresh-web.png) |
| 7 | Company > Data Backup | src: Y / Y (USER_SET Y) / not run (forbidden) / - / - / - / - | Y / Y (opened only) / buttons: Backup, Exit / nothing pressed | [`E6-w07-databackup-web.png`](../evidence/round2/E6-w07-databackup-web.png) |
| 8 | ExtraTran > Approval Isu | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Save(off), Delete(off), Exit | [`E6-w08-approvalisu-web.png`](../evidence/round2/E6-w08-approvalisu-web.png) |
| 9 | ExtraTran > Approval Rtn | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Save(off), Delete(off), Exit | [`E6-w09-approvalrtn-web.png`](../evidence/round2/E6-w09-approvalrtn-web.png) |
| 10 | ExtraTran > Fine Jv Entry | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save(off), Exit | [`E6-w10-finejventry-web.png`](../evidence/round2/E6-w10-finejventry-web.png) |
| 11 | Master > Party | src: Y / Y / Y / Y / Y / Y / -; Ac Short F1 + Short column Admin only (MS_ACCT.cs:7238, :8041) | Y / Y / save Y `Data Are Saved.` / edit Y `Data Are Saved.` / delete Y `Delete Success.` / Print pressed: no panel seen in the capture (not settled) / - | [`E6-w11-party-web.png`](../evidence/round2/E6-w11-party-web.png) |
| 12 | Master > Address | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w12-address-web.png`](../evidence/round2/E6-w12-address-web.png) |
| 13 | Master > Product | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Print, Delete, Exit | [`E6-w13-product-web.png`](../evidence/round2/E6-w13-product-web.png) |
| 14 | Master > Group | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Print, Delete, Exit | [`E6-w14-group-web.png`](../evidence/round2/E6-w14-group-web.png) |
| 15 | Master > Item | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w15-item-web.png`](../evidence/round2/E6-w15-item-web.png) |
| 16 | Master > AutoItem | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Print, Delete, Exit | [`E6-w16-autoitem-web.png`](../evidence/round2/E6-w16-autoitem-web.png) |
| 17 | Master > Employee | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Print, Delete, Exit | [`E6-w17-employee-web.png`](../evidence/round2/E6-w17-employee-web.png) |
| 18 | Master > Tax | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Print, Delete, Exit | [`E6-w18-tax-web.png`](../evidence/round2/E6-w18-tax-web.png) |
| 19 | Master > Party Opening | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w19-partyopening-web.png`](../evidence/round2/E6-w19-partyopening-web.png) |
| 20 | Master > Item Opening | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w20-itemopening-web.png`](../evidence/round2/E6-w20-itemopening-web.png) |
| 21 | Master > Tag Opening | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Delete(off), Save, Exit | [`E6-w21-tagopening-web.png`](../evidence/round2/E6-w21-tagopening-web.png) |
| 22 | Other > Daily Rate | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w22-dailyrate-web.png`](../evidence/round2/E6-w22-dailyrate-web.png) |
| 23 | Other > Only Tag Entry | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Delete(off), Save, Exit | [`E6-w23-onlytagentry-web.png`](../evidence/round2/E6-w23-onlytagentry-web.png) |
| 24 | Other > Tag Cancel | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save(off), Delete(off), Exit | [`E6-w24-tagcancel-web.png`](../evidence/round2/E6-w24-tagcancel-web.png) |
| 25 | Other > Tag Print | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit | [`E6-w25-tagprint-web.png`](../evidence/round2/E6-w25-tagprint-web.png) |
| 26 | Other > Stock Adjust | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save(off), Delete(off), Exit | [`E6-w26-stockadjust-web.png`](../evidence/round2/E6-w26-stockadjust-web.png) |
| 27 | Other > Order Cancel | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save(off), Exit | [`E6-w27-ordercancel-web.png`](../evidence/round2/E6-w27-ordercancel-web.png) |
| 28 | Other > Data Import | src: Y / Y (USER_SET Y) / not run (forbidden) / - / - / - / - | Y (after Ctrl+O, as for admin, U276) / Y (opened only) / buttons: (page text only) / nothing pressed | [`E6-w28-dataimport-web.png`](../evidence/round2/E6-w28-dataimport-web.png) |
| 29 | Report > Ledger Report | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print | [`E6-w29-ledgerreport-web.png`](../evidence/round2/E6-w29-ledgerreport-web.png) |
| 30 | Report > Stock Report | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Exit | [`E6-w30-stockreport-web.png`](../evidence/round2/E6-w30-stockreport-web.png) |
| 31 | Report > Tag Stock | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Exit | [`E6-w31-tagstock-web.png`](../evidence/round2/E6-w31-tagstock-web.png) |
| 32 | Report > Sales Report | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Exit | [`E6-w32-salesreport-web.png`](../evidence/round2/E6-w32-salesreport-web.png) |
| 33 | Report > Purchase Rpt | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Exit | [`E6-w33-purchaserpt-web.png`](../evidence/round2/E6-w33-purchaserpt-web.png) |
| 34 | Report > Approval Rpt | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Delete, Print, Exit | [`E6-w34-approvalrpt-web.png`](../evidence/round2/E6-w34-approvalrpt-web.png) |
| 35 | Report > Order Report | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Exit | [`E6-w35-orderreport-web.png`](../evidence/round2/E6-w35-orderreport-web.png) |
| 36 | Report > Cash Bank | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Exit | [`E6-w36-cashbank-web.png`](../evidence/round2/E6-w36-cashbank-web.png) |
| 37 | Report > Gst Report | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Exit | [`E6-w37-gstreport-web.png`](../evidence/round2/E6-w37-gstreport-web.png) |
| 38 | Report > HuId Report | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print(off), Exit | [`E6-w38-huidreport-web.png`](../evidence/round2/E6-w38-huidreport-web.png) |
| 39 | Transaction > Purchase | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit, Delete(off) | [`E6-w39-purchase-web.png`](../evidence/round2/E6-w39-purchase-web.png) |
| 40 | Transaction > Purchase Rtn | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Import, Save, Exit, Delete(off) | [`E6-w40-purchasertn-web.png`](../evidence/round2/E6-w40-purchasertn-web.png) |
| 41 | Transaction > Sales Order | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Exit | [`E6-w41-salesorder-web.png`](../evidence/round2/E6-w41-salesorder-web.png) |
| 42 | Transaction > Sales | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Print, Save, Delete, Exit, + Credit note | [`E6-w42-sales-web.png`](../evidence/round2/E6-w42-sales-web.png) |
| 43 | Transaction > Sales Return | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Saved returns, Import, Print, Save, Delete, Exit | [`E6-w43-salesreturn-web.png`](../evidence/round2/E6-w43-salesreturn-web.png) |
| 44 | Transaction > Wh Sales | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Delete(off), Exit | [`E6-w44-whsales-web.png`](../evidence/round2/E6-w44-whsales-web.png) |
| 45 | Transaction > Cash Received | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / save Y (Print Menu) / edit Y (`Update #00019`) / delete Y (`Are You Sure To Delete This Voucher now?` -> `Delete Success.`) / View Y (receipt HTML) / old date 01/04/2026 Y (MAIN_USER F1USER) | [`E6-w45-cashreceived-web.png`](../evidence/round2/E6-w45-cashreceived-web.png) |
| 46 | Transaction > Cash Payment | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Exit | [`E6-w46-cashpayment-web.png`](../evidence/round2/E6-w46-cashpayment-web.png) |
| 47 | Transaction > Bank Received | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Exit | [`E6-w47-bankreceived-web.png`](../evidence/round2/E6-w47-bankreceived-web.png) |
| 48 | Transaction > Bank Payment | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Exit | [`E6-w48-bankpayment-web.png`](../evidence/round2/E6-w48-bankpayment-web.png) |
| 49 | Transaction > Contra Entry | src: Y / Y (USER_SET Y) / Y / Y / Y / Y / Y (no User rule; LOCK_DATE 2000-04-04) | Y / Y / buttons: Save, Exit | [`E6-w49-contraentry-web.png`](../evidence/round2/E6-w49-contraentry-web.png) |
Side bar on the web as F1USER: 48 entries in the desktop's tab order, and Data Import appears after Ctrl+O, as it does for admin
([`E6-web-home-web.png`](../evidence/round2/E6-web-home-web.png); header shows `F1USER`). The desktop shows all 49 captions to every user (MENU_DATA, no user filter).
So **hidden: none on either app. Refused: User Create on the web only (decided). Allowed: everything else on both apps.**

#### Web vouchers made by this lane (all deleted again through the screen)
- Party `E6 USER PARTY` (100246, group 20): saved `Data Are Saved.`, mobile 9800000606 edited `Data Are Saved.`, deleted
  `Are You Sure To Delete This Account now?` -> `Delete Success.` ([`E6-party-save-web.png`](../evidence/round2/E6-party-save-web.png), [`E6-party-edit-web.png`](../evidence/round2/E6-party-edit-web.png), [`E6-party-deleted-web.png`](../evidence/round2/E6-party-deleted-web.png)).
- Cash Received RCT **00019** dated **01/04/2026** (old date in 2026-27, typed on 27/12/2026): saved (Print Menu offered,
  [`E6-cash-saved-web.png`](../evidence/round2/E6-cash-saved-web.png)). AC_DATA rows: party Cr 606, CASH Dr 606, MAIN_USER `F1USER`. By my own wrong key, the first save took
  the first help row, party 100208 (another lane's `20C2 PUNE`), not my party ([`E6-cash-party-web.png`](../evidence/round2/E6-cash-party-web.png)). The
  edit as F1USER corrected the party to 100246 and the amount to 660 (`Update #00019`, [`E6-cash-edited-web.png`](../evidence/round2/E6-cash-edited-web.png)). Print -> View
  opened the receipt ([`E6-cash-view-web.png`](../evidence/round2/E6-cash-view-web.png): Vch Date 01/04/2026, E6 USER PARTY, Rs 660.00, SIX HUNDRED SIXTY). Deleted:
  `Are You Sure To Delete This Voucher now?` -> `Delete Success.` ([`E6-cash-deleted-web.png`](../evidence/round2/E6-cash-deleted-web.png)). 20C2 PUNE's ledger is back as it was.

### Findings

No new difference in rights. With every right Y (the Lite default, no rights grid), a type User login is allowed
everything an admin is on both apps. The exceptions are the decided web administrator-only routes and the Admin-only
password and short-name helps, which the web already copies or has decided.

Recorded, not filed:
- **Still reproduces (known, C11 / plan P4-P5 row):** the web dashboard asks for `/reports/trial-balance` (not a Lite menu)
  for a User login and gets 403. The Trial Balance tile shows `—` and the browser console logs a 403 on every return to the
  dashboard ([`E6-web-home-web.png`](../evidence/round2/E6-web-home-web.png), `dashboard/page.tsx:18`).
- **Wording, web only (no desktop counterpart):** on Backup Data a User reads `An administrator can restore it with Restore Data below.`
  The Restore Data section below is shown to administrators only ([`E6-w07-databackup-web.png`](../evidence/round2/E6-w07-databackup-web.png)). Proposed plan-row text if the lead wants it:
  "Backup Data note says 'Restore Data below' to a User login, who has no Restore section; say 'an administrator can restore it' without 'below' for a User."
- **Desktop could not be run as User (LAB-SETUP above).** Proposed lab note for the plan / results sheet: "E6 desktop half
  BLOCKED 27 Dec 20:20: NextDm demo check `MS_OPNCOMP.cs:613-627` (AC_DATA > 30 voucher numbers, LOCT_MAST.TRY_DATE NULL) ends every
  new start; desktop User behaviour taken from the source: all 49 Lite menus open with USER_SET Y; user-type branches only in
  MS_USER F1 (Old Password), MS_ACCT short-name help, login location help."

### How to repeat
- Desktop (after the owner fixes TRY_DATE): close NextDm with the window X (`lanes/E6/closex.py`). Start it through Explorer, log in with `lanes/E6/login.py F1USER`,
  then `d.py nkeys "01{ENTER}"`, `{ENTER}`, `{ENTER}`. Open each side menu by its caption, then save, edit, delete and print a small
  `E6 ...` voucher dated 01/04/2023. Expected by source: no `You Have No Rights.....` on any of the 49 Lite menus. User Create F1 in Old
  Password shows nothing. Party F1 on Ac Short shows nothing.
- Web: `node lanes/E6/walk.mjs` (49 pages, no button pressed). Run `STEP=party|cash|cashedit VCH=..|cashdel VCH=..|partydel node lanes/E6/fn.mjs`.

### Coverage
- Desktop: login as F1USER reached company, location and year, then BLOCKED (demo lock). Menus, save, edit, delete, print and old date
  come from the source only. Not done on screen: all 49 rows. Not attempted: Year Create, Balance TrFr, Data Refresh, Data Backup,
  Data Import, Company (lab rules).
- Web as F1USER: 49 of 49 pages opened (pictures `E6-w01-...` to `E6-w49-...`). Side bar checked. Refusal text checked (User Create only).
  Party save, edit and delete PASS. Old-date Cash Received save, edit, View and delete PASS. Print on Party pressed, but no
  panel was seen in the capture (P1 had it PASS). Not run on the web: pressing a Data Refresh check, and Company Ctrl+R (Company Reset note) as User. The
  session's auto-mode guard refused these commands as destructive (they would only have opened a read-only check or a note). Other menus' save, edit and delete
  as User were not exercised. The rights are identical Y rows, and P1 / F1 exercised Party, Sales, Daily Rate and Books as a User before.


## Lane W2

## W2 — Round 2: web report prints (main 3e654f86, #663) vs the W1 desktop print previews

Lane W2, 27 Dec 2026. Web only (the lab desktop is down; nothing done to it). Desktop pictures are W1's (`evidence\round2\W1-*-desk.png`,
captured 26-27 Dec on the July 2025 NextDm Lite build). Web on http://127.0.0.1:4001 = main 3e654f86. Same filters as W1, moved three years:
Sales Report 16-22/12/2026 (Sales Report button, credit notes **No**), Purchase Rpt 16-22/12/2026 (Purc Report), Order Report (defaults,
01/01/2010-27/12/2026), Approval Rpt > Approval Isu (defaults). Each web print opened with the bottom **Print** button (all four open a PDF in a
new tab: `/api/reports/<report>/export.pdf?...`); the PDF is rendered to PNG in Chromium's PDF viewer. Data differ by lab history, so figures are
not compared; place, order, zero format, colour, totals rows, page breaks and cut text are.
Driver: `lanes\W2\wprint.mjs` (copy of W1's, Print instead of PDF/Download for Approval/Order), `lanes\W2\srgrid.mjs`, `lanes\W2\pdfshot.mjs`.
No setting changed, nothing saved, one browser at a time, 1366x768.

**G340 (bottom Print on Approval and Order): PASS.** Print now opens the desktop-style print of the last run on both (Approval: `export.pdf?mode=issue`;
Order: `export.pdf?mode=report`), where W1 found it inert on e961c1ff.

**Picture privacy:** [`W2-sr-print-web.png`](../evidence/round2/W2-sr-print-web.png) has one realistic party name (another lane's bill 00026) covered. The PDF and text copies of this
print and of the grid hold that name and are not published; the PNGs are safe.

### 1. Sales Report — desktop [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png), [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png); web [`W2-sr-print-web.png`](../evidence/round2/W2-sr-print-web.png) (page 1), [`W2-sr-print-end-web.png`](../evidence/round2/W2-sr-print-end-web.png) (page 2)

| Item | Desktop | Web | Verdict |
|---|---|---|---|
| Company line, address line | `DATACARE SOFTECH`, address below | `Demo Jeweller`, address line empty (web CO_MAST 01 has no address = lab data) | SAME |
| Title | `Sales Report From 16/12/2023 To 22/12/2023`, bold, centred | `Sales Report From 16/12/2026 To 22/12/2026`, bold, centred | SAME |
| Page number | `1` at the right end of the **title line** (`{@CurPag}`, SaleReport.xml:711, Top 600 Left 10770) | `1` in the **top-right page corner**, above the company name (printHtml.ts:250 `@top-right counter(page)`) | DIFF (W2-05) |
| Heading lines | two lines: Net Amt / Disc / Tax / Bill Tot over Tag No / Item Code & Name / Pcs / GrossWt / Net Wt / Rate / L.Rate / LbrAmt / Net Amt | same two lines, same order | SAME |
| Row grouping | book heading (purple) > bill row (navy bold) > item rows (maroon) > stone sub-row (grey) | same | SAME |
| Colours / bold | book purple bold, bill navy bold, items maroon, stone grey | same | SAME |
| Tag No of a line without tag (stored `N` on both) | **blank** (00024, 00025, 00027, 00028, 00002, 00003) | **`N`** printed (00002, 00003, 00008 ...) | DIFF (W2-01) |
| Disc on the bill row | integer: `0`, `500`, `777` | `0.00`, `500.00`, `777.00` | DIFF (W2-02) |
| Tax zero on the bill row | blank (032 00002, 00003) | `0.00` | DIFF (W2-02) |
| LbrAmt zero on an item row | blank (026 00028) | `0.00` (SL 00010, 00011 ...) | DIFF (W2-02) |
| L.Rate zero on an item row | `0.00` | `0.00` | SAME |
| Stone sub-row weight | 2 decimals `0.50` | 3 decimals `0.500` | DIFF (W2-02) |
| Grand total row 1 (Net Amt, Disc, Tax, Bill Tot) | integers, no decimals: `573279 1277 16131 588134` | `1117363.00 2414.00 30276.09 1107325.00` | DIFF (W2-02) |
| Grand total row 2 | Pcs, GrossWt, NetWt, labour total `40493.00`, **no label** | same figures + bold label **`Lbr Amt`** before the labour total | DIFF (W2-03) |
| Long party name | cut at the box: `P1 SHREE MAHALAXMI JEWELLERS AND O` | printed whole in a smaller font (`P1 SHREE MAHALAXMI JEWELLERS AND ORNAMENTS TRADING`) | DIFF, decided in part (W2-07) |
| Page break | header repeated each page | header (company, title, two heading lines) repeated on page 2 | SAME |
| Sales Return book with credit notes = No | (no SRT voucher in the desktop period) | `SRT Sales Return` block printed; grid shows it too | not proven (see note N1) |

### 2. Purchase Rpt — desktop [`W1-pr-print-desk.png`](../evidence/round2/W1-pr-print-desk.png), [`W1-pr-print-end-desk.png`](../evidence/round2/W1-pr-print-end-desk.png); web [`W2-pr-print-web.png`](../evidence/round2/W2-pr-print-web.png), [`W2-pr-print-end-web.png`](../evidence/round2/W2-pr-print-end-web.png)

| Item | Desktop | Web | Verdict |
|---|---|---|---|
| Company / title | `DATACARE SOFTECH`, address, `Purchase Report From 16/12/2023 To 22/12/2023` | `Demo Jeweller`, `Purchase Report From 16/12/2026 To 22/12/2026` | SAME |
| Page number | right end of the title line | top-right corner | DIFF (W2-05) |
| Heading | **one line**: Tag No, Item Code & Name, Pcs, GrossWt, Net Wt, Rate, **Tax / Labour**, Net Amt | **two lines** as Sales: Net Amt / Disc / Tax / Bill Tot over Tag No ... Rate / L.Rate / LbrAmt / Net Amt | DIFF (W2-04, rpt version) |
| Bill row | date, vch, party, Net Amt (under Rate), Tax (under Tax/Labour), Bill Tot (under Net Amt); no Disc | date, vch, party, Net Amt, **Disc**, Tax, Bill Tot | DIFF (W2-04) |
| Item row | Tag, item, Pcs, Gwt, Nwt, Rate, labour amount, Net Amt; **no L.Rate** | Tag, item, Pcs, Gwt, Nwt, Rate, **L.Rate**, LbrAmt, Net Amt | DIFF (W2-04) |
| Grouping / colours | book purple > bill navy bold > items maroon | same | SAME |
| Tag `N` | blank on books 035/041/043 (stored blank), **`N` printed** on 048 Purchase Return (stored `N`) | `N` printed | SAME on 048 (lab rpt has no suppress); see W2-01 |
| Pcs zero (Old Gold lines) | blank (043 00004) | `0` | DIFF (W2-02) |
| Totals | **one** black bold row: Pcs 26, Gwt `146.07`, Nwt `145.67` (2 decimals), Net `881745`, Tax `21619`, Bill `903364` (integers); no labour total | two rows as Sales: amounts with decimals, then Pcs / Gwt / Nwt (3 decimals), label `Lbr Amt`, labour total | DIFF (W2-04 / W2-02) |

### 3. Order Report — desktop [`W1-ord-print-desk.png`](../evidence/round2/W1-ord-print-desk.png), [`W1-ord-print-end-desk.png`](../evidence/round2/W1-ord-print-end-desk.png); web [`W2-ord-print-web.png`](../evidence/round2/W2-ord-print-web.png), [`W2-ord-print-end-web.png`](../evidence/round2/W2-ord-print-end-web.png)

| Item | Desktop | Web | Verdict |
|---|---|---|---|
| Orientation, company, title | landscape, `Order Report From 01/01/2010 To 26/12/2026` | landscape, `Order Report From 01/01/2010 To 27/12/2026` | SAME |
| Page number | right end of title line | top-right corner | DIFF (W2-05) |
| Heading | line 1 bold Ord No, Ord Date, Customer Name, Advance Amt, Del.Date; line 2 It.Code ... Rt Booked | same, same order and places | SAME (the extra band row per order W1 saw on the old PDF is gone) |
| Row grouping | order row (navy bold) + rule, item rows under it | same | SAME |
| Item row colour | all black, Pcs black | all black but **Pcs navy blue** | DIFF (W2-06) |
| Lbr Amt / Other Amt zero | `0.00` | `0.00` | SAME |
| LbrRate zero, Advance zero | LbrRate blank; Advance `0.00` (00004) | no order with a zero LbrRate or zero advance in the web data | NOT TESTED |
| Total | double rule, `Total :` Pcs and Net Wt only (`16 1058.000`) | single rule, `Total :` Pcs and Net Wt only (`18 81.000`) | SAME content; rule DIFF (W2-06) |
| Long customer name | cut (`... AND ORNAMENTS T`) | whole, smaller font | as W2-07 |
| Customer blank on 00001-00003 | — | blank | lab data (W1, old-build rows) |

### 4. Approval Report (Approval Isu) — desktop [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png), [`W1-a-isu-last-desk.png`](../evidence/round2/W1-a-isu-last-desk.png); web [`W2-apr-print-web.png`](../evidence/round2/W2-apr-print-web.png) (3 pages)

| Item | Desktop | Web | Verdict |
|---|---|---|---|
| Title | `Party Wise Approval Issue From 01/01/2010 To 26/12/2026` | `... To 27/12/2026` | SAME |
| Page number | right of title line | top-right corner | DIFF (W2-05) |
| Columns | Vch No, Date, Party_Name, Tag No, Pcs, Gr Wt, Net Wt, ItmAmt, Lbr Amt, Oth Amt, BillAmt | same 11, same order (no BAND/STATUS columns any more) | SAME (W1-04 closed for layout) |
| Grouping | party (navy) > voucher heading (maroon: no, date, `Approval Issue`) > lines > voucher subtotal (maroon bold) > `Party Total :` (navy bold) | same | SAME |
| ItmAmt zero on a line | blank | blank | SAME |
| Lbr / Oth / BillAmt zero on a line | `0.00` | `0.00` | SAME |
| Voucher subtotal / Party Total BillAmt | no BillAmt; ItmAmt `0.00` | no BillAmt; ItmAmt `0.00` | SAME |
| Tag `N` | printed `N` | printed `N` | SAME |
| Grand total | none | none | SAME |
| **Page break** | **each party starts a new page** (9 pages, C1 RAMESH alone on page 1) | parties run on: C1 RAMESH, C8 KUMAR, V9, V10, Q2 on page 1; `F1 CUSTOMER ONE` and voucher `00018` heading at the foot of page 2, its lines on page 3 | DIFF (W2-08) |

### Findings (proposed plan rows; the lead numbers them)

#### W2-01 [U] Report prints ignore the .rpt "suppress if" formulas — Tag No `N` printed on the Sales Report
- Desktop blanks the Tag No of a tag-less line: `SaleReport.xml:1187` `EnableSuppress="{SL_DETL.TAG_NO}='N'"` (both apps store `N`: desktop
  SL_DETL 026/00022-00028, web SL/00008...). Web prints `N` ([`W2-sr-print-web.png`](../evidence/round2/W2-sr-print-web.png) vs [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png)). `rpt_print_forms.py` / printForms.ts
  carry no condition formulas, so the others are lost too: `SaleReport.xml:1073` (Rof Amt band when ROF_AMT = 0), `:1234` (stone section when
  OTH_AMT = 0), `PurcReport.xml:1035`, `:1149` (Tag `N`), `:1196`, `OrdDetlRpt.xml:741` (TOT_AMT = 0), `AprPan.xml:863`, `:936`.
- Proposed row: "Report prints (U391): apply each .rpt object/section Suppress formula (Tag No `N` blank on Sales and Purchase Report, Rof Amt row only
  when non-zero, stone rows only when Oth Amt non-zero, OrdDetlRpt TOT_AMT = 0). Verify: Sales Report print, a tag-less line shows a blank Tag No."
- Note: the lab's Purchase print shows `N` on book 048 — the lab's PurcReport.RPT is an older file (W2-04); the extraction rpt suppresses it.

#### W2-02 [U] Report prints use the grid's number format, not the .rpt field format (zero blank, integer totals)
- Desktop ([`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png), [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png), [`W1-pr-print-desk.png`](../evidence/round2/W1-pr-print-desk.png), [`W1-pr-print-end-desk.png`](../evidence/round2/W1-pr-print-end-desk.png)): Disc integer (`0`, `777`);
  Tax zero blank; line LbrAmt zero blank; Pcs zero blank; stone weight 2 decimals; grand-total amounts integers (`573279 1277 16131 588134`,
  Purchase `881745 21619 903364`), Purchase weight totals 2 decimals. Web prints `0.00`, `777.00`, `0`, `0.500`, `1117363.00` ... (`W2-sr-*`, `W2-pr-*`).
  Approval and Order zeros already match (ItmAmt blank, Lbr/Oth `0.00`).
- Cause: `extraction_output/rpt_xml/*.xml` hold no number format (decimals, suppress-if-zero), so printHtml uses `formatColumn` of the grid.
- Proposed row: "Report prints: each field prints with its .rpt format — decimals and 'suppress if zero' (Sales/Purchase: Disc 0 decimals,
  Tax / LbrAmt / Pcs zero blank, grand totals 0 decimals, stone weight 2 decimals). Needs the formats extracted from the .rpt (not in rpt_xml).
  Verify: Sales Report print of an estimate bill shows Tax blank and Disc `0`."

#### W2-03 [U] Sales Report grand total: web prints the label `Lbr Amt`; the lab desktop does not
- [`W2-sr-print-end-web.png`](../evidence/round2/W2-sr-print-end-web.png) vs [`W1-sr-print-end-desk.png`](../evidence/round2/W1-sr-print-end-desk.png). The extraction rpt has it unsuppressed (`SaleReport.xml:1448` Text7 `Lbr Amt`,
  EnableSuppress False), so the lab's `SaleReport.RPT` (install file dated 3 Sep 2020) differs from the extracted one. Mac to say which rpt is the
  authority; if the extraction is the newer package file, this is lab build, no web change. Low.

#### W2-04 [U] Purchase Rpt print layout: lab desktop = one heading line with `Tax / Labour`, web = the Sales two-line layout
- Desktop [`W1-pr-print-desk.png`](../evidence/round2/W1-pr-print-desk.png): one heading line (Tag No, Item Code & Name, Pcs, GrossWt, Net Wt, Rate, Tax / Labour, Net Amt), no Disc and no
  L.Rate, one black totals row. Web [`W2-pr-print-web.png`](../evidence/round2/W2-pr-print-web.png) follows `extraction_output/rpt_xml/PurcReport.xml` (headings GrossWt ... L.Rate, Disc,
  LbrAmt, Bill Tot — the Sales layout). The lab install's `C:\DataCareNextS\Report\PurcReport.RPT` is dated **7 Nov 2019** (AprPan/AprInOut/
  AprPartyWise also 2019, OrdDetlRpt 2020), so this is **LAB-SETUP (suspected): old rpt file in the lab install**, not proven. Mac to confirm which
  PurcReport.rpt the Jun 2026 package ships; if it is the extracted one, no web change.

#### W2-05 [U] Report prints: page number in the page corner instead of on the title line
- Desktop: `{@CurPag}` at the right end of the title line (`SaleReport.xml:711`, Top 600, Left 10770; same place on Purchase/Order/Approval
  pictures). Web: CSS `@top-right` page counter (`printHtml.ts:250`) above the company name; `rpt_print_forms.py` drops the `@CurPag` field.
- Proposed row: "Report prints: the page number at its .rpt place (title line, right), not the page corner. Verify: Sales Report print page 1."

#### W2-06 [U] Order Report print: Pcs on item rows in navy, desktop black; desktop double rule above `Total :`
- [`W2-ord-print-web.png`](../evidence/round2/W2-ord-print-web.png) vs [`W1-ord-print-desk.png`](../evidence/round2/W1-ord-print-desk.png) (Pcs `1` blue on every web item row; printForms OrdDetlRpt line item `pcs` has no colour, so
  the blue comes from elsewhere in printHtml). Desktop ends with two rules above `Total :` ([`W1-ord-print-end-desk.png`](../evidence/round2/W1-ord-print-end-desk.png)), web one
  ([`W2-ord-print-end-web.png`](../evidence/round2/W2-ord-print-end-web.png)). Low.

#### W2-07 [doc] Long party/customer names: web shrinks the font, desktop cuts the name
- Sales `P1 SHREE MAHALAXMI JEWELLERS AND O` (desktop) vs whole name in a smaller font (web); Order `... AND ORNAMENTS T` likewise. The #663
  commit says a wide text "runs on or prints smaller instead of losing its end", but `desktop-adaptations.md` (PDF, G54/U391/G340) names only
  numbers and mobile/Gst numbers. Proposed: add "a long name prints smaller" to that adaptation line (no code change).

#### W2-08 [G] Approval Report print: no new page per party
- Desktop starts each party on a new page ([`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png): C1 RAMESH alone on page 1 of 9). Source: `AprPartyWise.xml:551` — Area3, the
  group header of the first group `{APR_DETL.AC_CODE}` (`:253`), `EnableNewPageBefore="True"`; RP_ALL.cs:8082 opens AprPartyWise.RPT for Approval
  Isu. The web runs parties together ([`W2-apr-print-web.png`](../evidence/round2/W2-apr-print-web.png): five parties on page 1) and leaves `F1 CUSTOMER ONE` + voucher `00018` heading
  alone at the foot of page 2 with its lines on page 3. printHtml has no page-break handling (only `tr{break-inside:avoid}`, `printHtml.ts:252`).
  AprInOut.xml:607 and AprPan carry the same kind of NewPageBefore group flag.
- Proposed row: "Approval Rpt print (and every .rpt with a group 'New Page Before'): start that group on a new page; keep a group heading with its
  first line. Verify: Approval Isu print, each party on its own page."

#### Note N1 (not a finding) — Sales Report with credit notes = No still lists the Sales Return book
- Web grid and print show `SRT Sales Return` vouchers after answering No (lab text file, not published; request `mode=report`). Desktop's No branch
  uses SaleReport.RPT with `{SL_DATA.NET_AMT} <> 0` and no book filter (RP_ALL.cs:7535-7545), so a return voucher with NET_AMT <> 0 in SL_DATA would
  print there too; the desktop period has no return voucher to show it. Not proven either way; a lane with the desktop up can add one SRT voucher.

### Part 2 (#664: Ledger list, Stock Item, HuId, Approval voucher print)
Skipped: #664 is **not on main** (`origin/main` head still 3e654f86 after fetch at the end of this lane).


## Lane W2b

## W2b — Round 2 part 2: web report prints on main 6f702a0c (#664) vs the W1 desktop print previews

Lane W2b, 27-28 Dec 2026 (the clock passed midnight during the lane: Tag Stock title reads 28/12). **Web only**: the lab desktop is down
(licence check); it was not started, TRY_DATE and the clock were not touched. One read-only query went to the desktop SQL Server
(`APR_IDTL` of 018/00006-00007, for W2b-01). Desktop pictures are W1's (`evidence\round2\W1-*-desk.png`, July 2025 NextDm Lite, 26-27 Dec).
Web http://127.0.0.1:4001 = main **6f702a0c** (contains #664 468f72ea0). Same filters as W1/W2, moved three years: Ledger Report list (Run,
defaults 01/04-today), Stock Report Item (Gold, 01/04/2026-27/12/2026), HuId Stock Tag (Gold, from 01/04/2026), Tag Stock Stock Tag (Gold, from
01/04/2026), Cash Bank (CASH, 22/12/2026), Gst Report Gstr 3 (01-31/12/2026), Approval Isu voucher print of TUR/00006 (one line, zero
Rate/Item Amt, = desktop 018/00006) and TUR/00016 (P4's three tags with a stone, = desktop 018/00007). Each print opened with the screen's own
Print button (approval: the voucher's Print, `approval-issue-print`); PDFs rendered to PNG in Chromium's PDF viewer at 100 % (zoomed copies at
200 % where colours and rules matter). Data differ by lab history, so figures are not compared; title/heading lines, columns, grouping, totals,
zero and number format, colour/bold, rules, page breaks, cut text and page number place are.
Driver: `lanes\W2b\wprint.mjs` (W2's, plus keys `av<no>` and `srg`/`srg1`), `lanes\W2b\pdfshot.mjs`, `lanes\W2b\rptsum.py` (lists every object of a
`extraction_output/rpt_xml/*.xml` per section with place, colour, bold, suppress). Nothing saved, no setting changed, one browser at a time,
1366x768; no headless browser left running.

**Picture privacy:** no W2b PNG holds a realistic personal name (party names on them are lane-prefixed invented names such as `C1 RAMESH`,
`P1 RAMESH`, the same as on the published desktop pictures); nothing needed covering. **The text copy of the Sales Report grid with credit notes = No contains one realistic customer
name** (another lane's bill, the same one W2 covered): it is not published. The other text, PDF and HTML copies (not published here) hold only lane-prefixed names.

### 1. Ledger Report list — desktop [`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png) (p1), [`W1-led-last-desk.png`](../evidence/round2/W1-led-last-desk.png) (p2), [`W1-led-last2-desk.png`](../evidence/round2/W1-led-last2-desk.png) (Grand Total); web [`W2b-led-print-web.png`](../evidence/round2/W2b-led-print-web.png) (p1), [`W2b-led-print-p2-web.png`](../evidence/round2/W2b-led-print-p2-web.png) (p2), [`W2b-led-print-zoom-web.png`](../evidence/round2/W2b-led-print-zoom-web.png)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Company, address, title `Ledr Report As On dd/mm/yyyy` on page 1 | [`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png): centred, address line | [`W2b-led-print-web.png`](../evidence/round2/W2b-led-print-web.png): centred; address empty (web CO_MAST has none = lab data) | SAME |
| Company + address + title on **page 2** | [`W1-led-last-desk.png`](../evidence/round2/W1-led-last-desk.png): repeated (rpt PageHeader Section2) | [`W2b-led-print-p2-web.png`](../evidence/round2/W2b-led-print-p2-web.png): **only the column heading** repeats; no company, no title | DIFF (W2b-02) |
| Page number | `1` / `2` at the right end of the title line (`AcSummLdr.xml` Field2 `{@CurPag}` T735 L10650) | top-right page corner (`ledgerAcPrints.ts:133` `@top-right counter(page)`) | DIFF (W2b-03 / W2-05) |
| Columns and order | Ac Name, Debit Rs, Credit Rs, G Dr Wt, G Cr Wt, Sl Dr Wt, Sl Cr Wt | same 7, same order | SAME |
| Column heading colour | navy bold (rpt Text2-12 Navy B9) | black bold | DIFF (W2b-04) |
| Grouping | group heading `05 VEPARI` (maroon bold) > accounts > `Group Total :` | same order; heading **black** bold | grouping SAME, colour DIFF (W2b-04) |
| Account rows | indented (L552), a grey rule above each row (Detail Line3 Gray) | flush left, no rule between rows | DIFF (W2b-04) |
| Rule under the group heading | black rule (Line7) | none | DIFF (W2b-04) |
| `Group Total :` row | maroon bold, figures maroon bold 8 pt, short rule from the label (Line4 L2575) | black bold, full-width rule | DIFF (W2b-04) |
| `Grand Total :` row | navy bold, one rule above | black bold, rule above and below | DIFF (W2b-04) |
| Zero amount / weight on a line and in totals | `-` | `-` | **SAME** (U389 fixed) |
| Sl Dr Wt / Sl Cr Wt on an account line | 2 decimals `0.50`, `1.00` (totals 3: `1.500`) | 3 decimals `0.500`, `1.000` | DIFF (W2-02 family, W2b-05) |
| G Dr Wt / G Cr Wt, Debit / Credit | 3 / 2 decimals, no thousands separator | same | SAME |
| Nameless first group with 12,960 Dr | — | printed first, empty heading | lab data (W1: old-build sale posted `CARD A/C` as AC_CODE) |
| Long name | — | `P1 SHREE MAHALAXMI JEWELLERS AND ORNAMENTS TRADING` whole | as W2-07 |
| Page break | page 1 ends inside `20 SUNDRY DEBTORS`, page 2 starts at `25 SALES` | page 2 starts at `25 SALES` (more accounts on web) | SAME behaviour |

### 2. Stock Report Item — desktop [`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png); web [`W2b-stk-print-web.png`](../evidence/round2/W2b-stk-print-web.png), [`W2b-stk-print-zoom-web.png`](../evidence/round2/W2b-stk-print-zoom-web.png)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Company, title `Item Wise Stock From Date .. To ..`, no address | yes | yes | SAME |
| Page number | right end of the title line (`ItemStkRpt.xml` Field28 T500 L11070) | top-right corner | DIFF (W2b-03) |
| Columns and order | Op Pcs, Op Net, In Pcs, In Net, Out Pcs, Out Net, Cl. Pcs, Cl. Net, Code, Item Name | same, **Code and Item Name last** | **SAME** (U390 fixed) |
| Box: outer frame, vertical rules between Op / In / Out / Cl / Code | yes | yes | SAME |
| Heading text | black regular | black regular | SAME |
| Main group `Gold` navy bold; item group maroon bold | yes | yes | SAME |
| Rule under the main group heading (Line15) | yes (under `Gold`) | none | DIFF (W2b-04) |
| Item line, rule under each item | yes | yes | SAME |
| Rule above `Item Group Total` / `Main Group Total` | **red** (Line10 / Line11 Red) over a black one | black | DIFF (W2b-04) |
| `Item Group Total` maroon bold, `Main Group Total` navy bold | yes | yes | SAME |
| Zero on a line | `-` (C8GLD Op Pcs/Op Net, OG Out Pcs/Out Net) | `-` (C8GLD Op, OG Out) | **SAME** (U389) |
| Zero in a total | `0` / `0.000` (OLD GOLD Out) | `0` / `0.000` | SAME |
| Out Pcs of a line printed a little lower than the other figures | yes (rpt Field18 T94, others T30) | in line | desktop placement quirk, not to copy |
| Weights 3 decimals, pcs whole | yes | yes | SAME |

### 3. HuId Report — desktop [`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png), [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png); web [`W2b-huid-print-web.png`](../evidence/round2/W2b-huid-print-web.png), [`W2b-huid-print-end-web.png`](../evidence/round2/W2b-huid-print-end-web.png), [`W2b-huid-print-zoom-web.png`](../evidence/round2/W2b-huid-print-zoom-web.png)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Opens as | Crystal preview | a PDF in its own window (`export.pdf?view=stock...`; no download any more) | SAME (#664) |
| Company, address, title `Tag Wise Huid Report As on Date ..` | yes (address line) | yes (address empty = lab data) | SAME |
| Page number | right end of the title line (`TagHuIdRpt.xml` Field28 T750 L10800) | top-right corner | DIFF (W2b-03) |
| Columns and order | TagNo, Pcs, Gr Wt, Net Wt, HuId, HuWt, HuId2, HuWt2, HuId3, HuWt3, HuId4, HuWt4 | same | SAME |
| Heading colours | HuId1-4 red bold, rest black bold | same | SAME |
| Product heading maroon bold, group navy bold | yes | yes | SAME |
| Rule under the product heading (Line5) and under the group heading (Line6) | yes | none | DIFF (W2b-04) |
| Tag row: TagNo red, figures black | yes | yes | SAME |
| Rule between tag rows | none (Detail has no line) | grey rule under every tag row | DIFF (W2b-04) |
| Zero HuWt on a tag row | `-` | `-` | **SAME** (U389) |
| Zero Net Wt of a tag (web ORG000001, 5.250 / 0) | no such tag on the desktop | `-` | NOT TESTED |
| Group footer (navy bold, no caption), product `TOTAL :` (maroon), report `TOTAL :` (black bold); HuWt totals `0.000` | yes | yes | SAME |
| Tag counted once per BAR_DETL row (desktop 41 records vs grid 27) | doubled rows (desktop defect, W1-06) | rows of the grid once | not copied, as decided |
| Page break | 2 pages, header repeated | 34 tags fit one A4 page | not comparable here; header repeat see W2b-02 (source) |

Observation (not a print finding): web ORG100008 and ORG100034 are listed twice on HuId and Tag Stock, as in the web grid: MAIN_STOCK/BAR_DETL hold
their tag-making row (TOP/00005, TGN/00002) **and** a Sales Return row (SRT/00008, SRT/00010) while no SL_DETL sale of either tag exists (lab data:
a return of an unsold or deleted-sale tag). The desktop Tag Stock print lists returned tags twice too ([`W1-tag-print-desk.png`](../evidence/round2/W1-tag-print-desk.png): ORG00002, ORG00007,
ORG00014, ORG00018), so both apps behave alike.

### 4. Approval Isu voucher print (AprBill) — desktop [`W1-b-6view-desk.png`](../evidence/round2/W1-b-6view-desk.png) (018/00006), [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png) (018/00007); web [`W2b-av6-print-web.png`](../evidence/round2/W2b-av6-print-web.png) (TUR/00006), [`W2b-av16-print-web.png`](../evidence/round2/W2b-av16-print-web.png) (TUR/00016)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Title `Approval Issue` centred bold | yes | yes | SAME |
| Page number | `1` beside the title, top right (AprBill.xml Field4 T0 L10590) | none on screen; `@page @top-right` corner when printed (`approvalBill.ts:149`) | DIFF (W2b-03) |
| Company block left: name bold, address lines, `Mo : .. Ph :` | yes | yes (address and mobile empty = lab data) | SAME content |
| `ORIGINAL`, `Vch Date :`, `Vch No :` right | in three ruled cells (Line4, Line3, Line1) | plain lines, no cell rules | DIFF layout (W2b-06) |
| Party block: `Party :`, name, two address lines, `Mo :` | inside the frame (Line2 / Box2) | below the frame, outside any box | DIFF layout (W2b-06) |
| Columns and order | SNO, Item Name, Pcs., Gr Wt., Net Wt, Rate, Item Amt, Oth Amt, Net Amount | same 9, same order | SAME |
| Item table | boxed, vertical rule per column, grey heading band, fixed-height body down to the Total row | horizontal rules only, white heading, body as long as the lines | DIFF layout (W2b-06) |
| Line text weight | bold (GroupHeader Section9 B9) | regular | DIFF layout (W2b-06) |
| Line: `<tag> - <item>` | `ORG00021 - GOLD ORNAMETNS` | `V9TAG1 - GOLD ORNAMETNS` | SAME |
| Zero Rate / Item Amt on a line | `-` | `-` | **SAME** (U389) |
| Zero Oth Amt / Net Amount on a line | `0.00` | `0.00` | SAME |
| Total row: `Total :`, Pcs, Gr Wt, Net Wt, (Rate blank), Item Amt, Oth Amt, Net Amount; zero = `0.00` | yes | yes | SAME |
| **Stone (APR_IDTL) row under a line** | **none** (018/00007 has APR_IDTL SN 1 x 0.4 x 3000 = 1200, SQL; only Oth Amt `1,200.00` on line 1) | **`STONE 1 0.400 3,000.00 1,200.00 1,200.00`** row under line 1 | **DIFF (W2b-01)** |
| Number grouping | Rate/Item Amt/Net and totals without separator (`5704.00`, `141459.00`); line Oth Amt `1,200.00` | Indian grouping everywhere (`5,704.00`, `1,41,459.00`) | decided: Indian grouping is the web-wide adaptation (desktop-adaptations.md, Gstr section); not a finding |
| `Vch Desc :` | in the page footer, framed, near the page foot | right under the table, label bold | DIFF layout (W2b-06) |
| Signatures | `For : <company>` bold right, below it `Party signature.` left and `signature.` right on one line | `Party signature.` left and `For : <company>` right on one line, `signature.` under it | DIFF order (W2b-06) |

### 5. Tag Stock (re-look) — desktop [`W1-tag-print-desk.png`](../evidence/round2/W1-tag-print-desk.png), [`W1-tag-print-end-desk.png`](../evidence/round2/W1-tag-print-end-desk.png); web [`W2b-tag-print-web.png`](../evidence/round2/W2b-tag-print-web.png)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Company, address + `Ph-`, title `Tag Wise Stock As on Date ..` | yes | yes (address empty: `Ph-` alone) | SAME |
| Page number | right of the title line (`TagStkRpt.xml` Field28) | top-right corner | DIFF (W2b-03) |
| Columns and order | TagNo, Design, Size, Item Name, Tag Pcs, Item Pcs, Gross Wt, Net Wt | same | SAME |
| Product heading | maroon bold + rule under it (rpt Field5 Maroon, Line5) | bright blue `#00f` bold, no rule (`tagStockPrint.ts:218`) | DIFF (W2b-04) |
| Group heading | navy bold | bright blue `#00f` bold | DIFF (W2b-04) |
| TagNo column | indented under the group | at the left edge | DIFF layout, low (W2b-04) |
| Tag Pcs / Item Pcs on a tag row | maroon | black (extraction rpt: Black) | DIFF, rpt version (W2b-07) |
| Group footer | Tag Pcs **and** Item Pcs sums, navy bold, short rule from Tag Pcs | Item Pcs sum only (extraction rpt has no Tag Pcs sum), **black** bold, full rule | DIFF: colour W2b-04; Tag Pcs sum W2b-07 |
| `<PRODUCT> TOTAL :` | maroon, two pcs counts (`26 26`) | black bold, one count | DIFF: colour W2b-04; count W2b-07 |
| `TOTAL :` | black bold, `27 27` | black bold, one count `34` | colour SAME; count W2b-07 |
| Weights 3 decimals | yes | yes | SAME |
| Returned tag listed twice | yes (ORG00002 ...) | yes (ORG100008, ORG100034) | SAME (see the observation in section 3) |

### 6. Cash Bank (re-look) — desktop [`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png); web [`W2b-cb-print-web.png`](../evidence/round2/W2b-cb-print-web.png)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| Company + address centred, bold title, page no. right of title | yes | company and title **left-aligned**, address empty (lab), **no page number** | DIFF (W2b-03 page no.; W2b-05 alignment) |
| Title text | `Ledr Report From 22/12/2023 To 22/12/2023` | `Cash and Bank Report From 22/12/2026 To 22/12/2026` | web = both sources (`RP_CASH_BANK.cs:3580`, csharp and csharp_nextdm: `RptTitel = 'Cash and Bank Report From ..'` into AcLedger.RPT); the lab print differs = lab build/rpt. **W1-05 closes**, no web change |
| Headings | `Ac Name`, `Debit Rs`, `Credit Rs`, `Balance` only, navy bold (AcLedger.xml Section3) | `Type`, `Vch No`, `Date`, `Ac Name`, `Debit Rs`, `Credit Rs`, `Balance`, `Cr/Dr`, black, in a grid | DIFF (W2b-05) |
| Account band | `CASH ON HAND` navy bold 10 pt + rule | `CASH ON HAND (CASH)` black bold | DIFF (W2b-05) |
| Opening Balance | navy bold label and figure (Debit side) | black bold, grey band, Debit side | SAME place; colour DIFF (W2b-05) |
| Voucher row (type, no, date, account, Dr/Cr, balance + Dr/Cr), narration grey under it | yes, grey rule under each | yes, narration grey; each cell boxed | SAME content; layout DIFF (W2b-05) |
| `Transaction Total :` | regular black, short rule | bold, grid row | DIFF (W2b-05) |
| `Closing Balance :` figure under Credit and Balance + `Dr` | navy bold | black bold | SAME place; colour DIFF (W2b-05) |
| Number grouping | none (`83417.00`) | Indian (`2,28,460.00`) | decided web-wide adaptation |

### 7. Gstr 3 (re-look) — desktop [`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png); web [`W2b-gst3-print-web.png`](../evidence/round2/W2b-gst3-print-web.png)

| Item | Desktop picture | Web picture | Verdict |
|---|---|---|---|
| `FORM GSTR 3`, `Monthly Return` | yes | yes | SAME |
| Page number | `1` right of `FORM GSTR 3` | **none** | DIFF (W2b-03) |
| `YEAR : yyyy / MONTH : mm` | first row of the ruled header table | plain bold line above it | DIFF layout (W2b-05) |
| GST No / Legal name / Trade name block | ruled table (1, 2 a, 2 b) | same rows, no rules | DIFF layout (W2b-05) |
| Section titles `Detail Of Outward Supplies From GSTR - 1` / `Inward ... GSTR - 2` | yes | yes | SAME |
| Columns Sr No, Section Name, Total Taxable Value, Total IGST, Total CGST, Total SGST | yes | yes | SAME |
| Sr No | right-aligned, numbering continues into the inward table | left-aligned, numbering continues | content SAME; alignment low |
| Zero tax cell | `-` | `-` | SAME |
| Section total row | outside the grid, no rules, bold | inside the grid, bold | DIFF layout (W2b-05) |
| Payable Tax (empty) / Balance Tax rows, boxed | yes | yes | SAME |
| Number grouping | 3-digit (`1,322,147.00`); tax lines without separator (`1447.50`) | Indian grouping on every cell | decided (desktop-adaptations.md: "Indian digit grouping is the web-wide adaptation") |
| Declaration, Place / Date / signatory | below (cut in the desktop picture) | present | NOT COMPARED (not in the desktop picture) |

### Findings (proposed plan rows; the lead numbers them)

#### W2b-01 [U] Approval Isu voucher print: the web prints a stone (component) row under the line; AprBill suppresses it
- Severity: low-medium (the paper given to the customer with the goods).
- Scenario: Approval Isu, open TUR/00016 (P1 RAMESH, three P1 GOLD CHAIN tags, line 1 with a stone 1 pc 0.400 x 3,000 = 1,200), Print.
  Desktop: the same voucher 018/00007 (same tags and stone; `APR_IDTL` CO_BOOK 018 VCH_NO 00007 SR_NO 1: SN, 1, 0.4, 3000, 1200, read by SQL).
- Desktop (expected): three item lines only; the stone shows only as Oth Amt `1,200.00` on line 1 ([`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png)). Source:
  `extraction_output/rpt_xml/AprBill.xml:1162-1164` Detail **Section5** (`ITEM_MAST_IDTL.IT_NAME`, `APR_IDTL.IT_PCS/IT_GWT/IT_RATE/IT_AMT/IT_NET_AMT`)
  `EnableSuppress="True"`, no condition formula.
- Web (actual): a fourth row `STONE 1 0.400 3,000.00 1,200.00 1,200.00` under line 1 ([`W2b-av16-print-web.png`](../evidence/round2/W2b-av16-print-web.png); `web/apps/api/src/modules/tour/approvalBill.ts:82-125`
  builds "component rows"). Cause: `web/apps/api/report-specs/AprBill.spec.json` lost the section's suppress flag.
- Proposed row: "Approval Isu print (AprBill): no APR_IDTL component rows under a line — AprBill.xml Section5 is suppressed; the line's Oth Amt
  carries the stone. Verify: print TUR/00016 → three lines, no STONE row, line 1 Oth Amt 1,200.00, totals unchanged."
- Plan check: G340 / U389 covered the Approval Rpt and the zero cells, not this row; approval-isu.md print rows not covering it.

#### W2b-02 [U] Ledger list, Stock, HuId, Tag Stock and Cash Bank prints: company, address and title only on page 1
- Severity: low.
- Desktop: every page repeats company, address and title, then the column heading ([`W1-led-last-desk.png`](../evidence/round2/W1-led-last-desk.png), page 2; also [`W1-huid-print-last-desk.png`](../evidence/round2/W1-huid-print-last-desk.png)).
  Source: each rpt's PageHeader Section2 (`AcSummLdr.xml` Area2, `ItemStkRpt.xml`, `TagHuIdRpt.xml`, `TagStkRpt.xml`, `AcLedger.xml`).
- Web: page 2 of the Ledger list has only the column heading ([`W2b-led-print-p2-web.png`](../evidence/round2/W2b-led-print-p2-web.png)). The company/address/title are written once before the
  table (`web/apps/api/src/modules/reports/ledgerSummPrint.ts:65-71` `shell`; likewise `huidPrint.ts:174`, `stockReport/print.ts:395`,
  `tagStockPrint.ts:221`, `cashBankOutput.ts:255`); only `<thead>` repeats. The RP_ALL prints already repeat them (desktop-adaptations.md "PDF (G54,
  U391, G340)": "company, address and title on every page"). Measured on the Ledger list only (the other web prints fit on one page with lab data).
- Proposed row: "Report prints outside RP_ALL (Ledger list and the other ledger prints using `shell`, Stock, HuId, Tag Stock, Cash Bank): company,
  address and title on every page, as the rpt PageHeader. Verify: Ledger Report > Run > Print, page 2 starts with company and `Ledr Report As On ..`."

#### W2b-03 [U] Page number on the prints of section 1-7: corner instead of the title line, missing on Cash Bank and Gstr 3
- Extends W2-05 (RP_ALL prints) to these prints. Desktop: `{@CurPag}` at the right end of the title line on Ledger list, Stock, HuId, Tag Stock,
  Cash Bank (`AcLedger.xml` Field2 T735 L10680), Gstr 3, and beside the title on AprBill (pictures named in the tables). Web: top-right page
  corner (`ledgerAcPrints.ts:133`, `tagStockPrint.ts:213`, `approvalBill.ts:149`, stock / HuId alike); **no page number** on Cash Bank
  ([`W2b-cb-print-web.png`](../evidence/round2/W2b-cb-print-web.png)) and Gstr 3 ([`W2b-gst3-print-web.png`](../evidence/round2/W2b-gst3-print-web.png)).
- Proposed row (merge into W2-05's): "Every report print: the page number at the rpt's `@CurPag` place (right end of the title line), also on
  Cash Bank and Gstr 3. Verify: Ledger list page 2, Cash Bank and Gstr 3 prints show the number on the title line."

#### W2b-04 [U] Ledger list, Tag Stock, HuId and Stock prints: colours and rules not as the rpt
- Severity: low (look). #664 says these prints follow the file's "lines and colours" (desktop-adaptations.md Stock paragraph), D8 may cover the rest:
  lead to decide per item.
- Ledger list ([`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png) vs [`W2b-led-print-zoom-web.png`](../evidence/round2/W2b-led-print-zoom-web.png)): headings navy (web black); group heading maroon (black); Group Total maroon
  (black); Grand Total navy (black); grey rule above each account row and black rule under the group heading (none); accounts indented (flush).
  Source `AcSummLdr.xml` Section3-Section9; web `ledgerAcPrints.ts` `acSummLdrHtml` has no colours.
- Tag Stock ([`W1-tag-print-desk.png`](../evidence/round2/W1-tag-print-desk.png) vs [`W2b-tag-print-web.png`](../evidence/round2/W2b-tag-print-web.png)): product heading maroon + rule, group heading navy (web both `#00f`,
  `tagStockPrint.ts:218`); group footer navy, product total maroon (web black).
- HuId ([`W1-huid-print-desk.png`](../evidence/round2/W1-huid-print-desk.png) vs [`W2b-huid-print-zoom-web.png`](../evidence/round2/W2b-huid-print-zoom-web.png)): rules under product and group headings (none); no rule between tag rows (web
  grey rule under each).
- Stock ([`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png) vs [`W2b-stk-print-zoom-web.png`](../evidence/round2/W2b-stk-print-zoom-web.png)): red rule above Item Group Total / Main Group Total (web black); rule under the
  main group heading (none).
- Proposed row: "Ledger list, Tag Stock, HuId, Stock prints: heading/total colours and rules of the rpt (list above). Verify: the four prints show
  maroon group headings / totals, navy headings, the red total rule on Stock, no rule between HuId tag rows."

#### W2b-05 [U] Cash Bank and Gstr 3 prints: layout not as AcLedger.rpt / Gstr_3.rpt (content equal)
- Severity: low (D8 "same content, web layout" may cover it; recorded as asked).
- Cash Bank ([`W1-cb-print-desk.png`](../evidence/round2/W1-cb-print-desk.png) vs [`W2b-cb-print-web.png`](../evidence/round2/W2b-cb-print-web.png)): desktop centred company/address/title; headings only Ac Name, Debit Rs, Credit Rs,
  Balance in navy; account band navy bold; Opening and Closing Balance navy bold; Transaction Total regular; no cell grid. Web: left-aligned
  heading, extra headings Type / Vch No / Date / Cr/Dr, every cell boxed, all black, Transaction Total bold (`cashBankOutput.ts:255-257`).
- Gstr 3 ([`W1-gst3-print-desk.png`](../evidence/round2/W1-gst3-print-desk.png) vs [`W2b-gst3-print-web.png`](../evidence/round2/W2b-gst3-print-web.png)): YEAR/MONTH and the GST No / Legal name block are a ruled table on the desktop,
  plain lines on the web; the section total rows sit outside the grid on the desktop, inside on the web.
- Proposed row: "Cash Bank print as AcLedger.rpt (centred heading, four navy headings, no grid, navy Opening/Closing) and Gstr 3 header block ruled
  — or record both under D8. Verify: Cash Bank 22/12 print."

#### W2b-06 [U] Approval Isu voucher print: frame, cells and footer not as AprBill.rpt
- Severity: low (D8 may cover; the content is equal except W2b-01).
- Desktop ([`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png), [`W1-b-6view-desk.png`](../evidence/round2/W1-b-6view-desk.png); AprBill.xml PageHeader Section1, PageFooter Section8/Section2): ORIGINAL / Vch Date /
  Vch No in ruled cells; Party block inside the frame; item table boxed with a rule per column, grey heading band, body of fixed height down to the
  Total row; lines bold; `Vch Desc :` framed in the page footer; `For : <company>` above, then `Party signature.` and `signature.` on one line.
- Web ([`W2b-av16-print-web.png`](../evidence/round2/W2b-av16-print-web.png), [`W2b-av6-print-web.png`](../evidence/round2/W2b-av6-print-web.png)): one frame for company + ORIGINAL block without cells; Party outside; horizontal rules
  only; lines regular; Vch Desc right under the table; `Party signature.` beside `For : ..`, `signature.` below (`approvalBill.ts:149-166`).
- Proposed row: "Approval Isu print: AprBill frame — ruled ORIGINAL/date/no cells, party inside the frame, boxed column grid with grey heading,
  fixed body height, bold lines, Vch Desc and signatures in the page footer in the rpt order. Verify: print TUR/00016 against W1-b-7view-desk.png."

#### W2b-07 [U] Tag Stock print: the lab desktop sums Tag Pcs and prints the pcs maroon; the extracted TagStkRpt does not
- Desktop ([`W1-tag-print-desk.png`](../evidence/round2/W1-tag-print-desk.png), [`W1-tag-print-end-desk.png`](../evidence/round2/W1-tag-print-end-desk.png)): group footer `1 1`, product total `26 26`, `TOTAL : 27 27` (Tag Pcs and Item Pcs);
  pcs on tag rows maroon. `extraction_output/rpt_xml/TagStkRpt.xml`: group/product/report footers sum only `{@TagQty}` (Item Pcs), detail all
  black; the web follows it (`tagStockPrint.ts:69` "Tag Pcs is not summed"). The lab file `C:\DataCareNextS\Report\TagStkRpt.rpt` is dated
  5 Apr 2024.
- **LAB-SETUP (suspected): rpt version in the lab install**, like W2-03 / W2-04. Mac to say which TagStkRpt the package ships; if the extracted one,
  no web change; if the lab one, add the Tag Pcs sums and maroon pcs.

#### W2b-08 [U] Ledger list: Sl Dr Wt / Sl Cr Wt on an account line print 3 decimals; the desktop prints 2
- [`W1-led-ask-desk.png`](../evidence/round2/W1-led-ask-desk.png) (F1 SUPPLIER ONE `0.50`, P1 SONI SUPPLIERS `1.00`; Group Total `1.500`) vs [`W2b-led-print-web.png`](../evidence/round2/W2b-led-print-web.png) (`0.500`, `1.000`).
  The decimals are in the rpt's binary field format (not in AcSummLdr.xml). Add to W2-02's row: "Ledger list: silver weights on an account line
  2 decimals, totals 3."

### Sales Report, credit notes = No: the Sales Return book (Mac's extra check)

Web Sales Report 16/12/2026-22/12/2026, Sales Report, credit notes **No** (lab text file, not published) lists `SRT Sales Return` with
**00005** (20/12, NET 12,900), **00007** (20/12, NET 33,550) and **00012** (22/12, NET 25,000). Read-only SQL (`node scripts\sql-web.cjs`):

| SRT voucher | SL_DATA.NET_AMT | given items (SL_DETL, count / NET) | returned items (SL_DETL_RTN, count / NET) |
|---|---|---|---|
| 00005 | 12,900.00 | 1 / 12,900.00 | 3 / 70,950.00 |
| 00007 | 33,550.00 | 1 / 33,550.00 | — |
| 00012 | 25,000.00 | 1 / 25,000.00 | 1 / 30,400.00 |

(`SELECT "VCH_NO","NET_AMT",... FROM "SL_DATA" WHERE tenant_id='default' AND "CO_CODE"='01' AND "CO_BOOK"='SRT'`; given / returned counts from
`"SL_DETL"` / `"SL_DETL_RTN"` grouped by VCH_NO.) Each listed return has given items and NET_AMT = their sum, so it is listed as the desktop's
`{SL_DATA.NET_AMT} <> 0` would list it. Every pure return in the book (00003, 00004, 00006, 00008-00011, 00014: no given items) has NET_AMT 0 and is
not listed. **Verdict: closed** (note N1 of W2 settled for the current build).

Remark for the lead: SRT **00001** and **00002** (01/12/2026, C1 RAMESH) have NET_AMT 12,900 with **no** given items (one returned line of 12,900
each) and ARE listed in a 01/12/2026 run (lab text file). They meet the finding's condition, but they are the lab's first rows (1 Dec,
an old web build; TOT_AMT 13,287 with tax 387 as if a sale); every return saved later follows the rule. Recorded as old-build lab data, not a
current-build defect; no save of a new return was made here (web only, no data entry in this lane).

### Coverage
- Ledger list, Stock Item, HuId, Approval Isu voucher print (two vouchers), Tag Stock, Cash Bank, Gstr 3: printed on 6f702a0c through each
  screen's Print; compared item by item with W1's desktop pictures and with the rpt XML (`lanes\W2b\rptsum.py`).
- #664 checks: **U389 PASS** (zero `-` on Ledger list lines and totals, Stock lines, HuId tag weights, AprBill Rate / Item Amt; `0`/`0.000` kept in
  Stock totals and `0.00` on AprBill Oth/Net), **U390 PASS** (Stock Code and Item Name last), HuId print opens in its own window (PASS).
- W1-05 (Cash Bank title) closes: the web title is the sources'; the lab print's `Ledr Report` comes from the lab build / AcLedger.rpt.
- Not tested: page 2+ of Stock, HuId, Tag Stock, Cash Bank on the web (one page each with lab data; W2b-02 for those is from the code); zero Net Wt
  of a tag on the desktop HuId print; Gstr 3 declaration/signature block (not in the desktop picture).
- Pictures (all under `evidence\round2\`): [`W2b-led-grid-web.png`](../evidence/round2/W2b-led-grid-web.png), [`W2b-led-print-web.png`](../evidence/round2/W2b-led-print-web.png), [`W2b-led-print-p2-web.png`](../evidence/round2/W2b-led-print-p2-web.png), [`W2b-led-print-zoom-web.png`](../evidence/round2/W2b-led-print-zoom-web.png),
  [`W2b-stk-grid-web.png`](../evidence/round2/W2b-stk-grid-web.png), [`W2b-stk-print-web.png`](../evidence/round2/W2b-stk-print-web.png), [`W2b-stk-print-zoom-web.png`](../evidence/round2/W2b-stk-print-zoom-web.png), [`W2b-huid-grid-web.png`](../evidence/round2/W2b-huid-grid-web.png), [`W2b-huid-print-web.png`](../evidence/round2/W2b-huid-print-web.png),
  [`W2b-huid-print-end-web.png`](../evidence/round2/W2b-huid-print-end-web.png), [`W2b-huid-print-zoom-web.png`](../evidence/round2/W2b-huid-print-zoom-web.png), [`W2b-av6-open-web.png`](../evidence/round2/W2b-av6-open-web.png), [`W2b-av6-print-web.png`](../evidence/round2/W2b-av6-print-web.png), [`W2b-av16-open-web.png`](../evidence/round2/W2b-av16-open-web.png),
  [`W2b-av16-print-web.png`](../evidence/round2/W2b-av16-print-web.png), [`W2b-tag-grid-web.png`](../evidence/round2/W2b-tag-grid-web.png), [`W2b-tag-print-web.png`](../evidence/round2/W2b-tag-print-web.png), [`W2b-cb-grid-web.png`](../evidence/round2/W2b-cb-grid-web.png), [`W2b-cb-print-web.png`](../evidence/round2/W2b-cb-print-web.png), [`W2b-gst-after-web.png`](../evidence/round2/W2b-gst-after-web.png),
  [`W2b-gst3-print-web.png`](../evidence/round2/W2b-gst3-print-web.png) (the `-printfull-` copies of av6/av16/tag are the same pages full length).
- Files with a realistic personal name: the text copy of the credit-notes-No grid only (not published).


## Lane W3

## W3: exact field number formats from the report files (Mac task, #480, U395)

27 Dec 2026, Win(2) lane W3. The desktop app was not started; no licence, TRY_DATE or clock change. Nothing was downloaded or installed. Only copies of the report files were opened (scratch folder, deleted after each file).

### Which route loaded the files

| Route | Result |
|---|---|
| .NET engine `CrystalDecisions.CrystalReports.Engine.ReportDocument` (13.0.31 assemblies copied from `C:\DataCareNextS\`, 32-bit PowerShell, CLR 4.0.30319) | **Fails.** The assemblies load, but constructing `ReportDocument` throws `TypeInitializationException` → `FileNotFoundException: CrystalDecisions.ReportAppServer.CommLayer, Version=13.0.4000.0`. Same failure as A2 |
| RAS `ReportClientDocument` | **Not on the machine.** No `CrystalDecisions.ReportAppServer.ClientDoc.dll`, no `CommLayer`, nothing Crystal in the GAC (`GAC_MSIL`), no `SAP BusinessObjects` folder, no Crystal / SAP entry in the installed-programs list |
| COM `CrystalRuntime.Application` (RDC) | **Not registered.** The only Crystal COM class is `Crystal.CrystalReport` → `C:\Windows\SysWOW64\Crystl32.OCX` (8.0) |
| **Crystal print engine API `C:\Windows\SysWOW64\CRPE32.DLL` 8.5.0.217 (32-bit)** | **Works.** `PEOpenPrintJob` opens the `unified/reports` files (they are Crystal 8.5-format files). `PEGetNthObjectInSection`, `PEGetFieldObjectInfo`, `PEGetObjectFormat`, `PEGetObjectFormatFormula` give the section, object, data source and every format value. No data source is opened |

So the SAP SP31 runtime the earlier note mentions is **not** on this laptop; what is installed is the Crystal 8.5 runtime (CRPE32 + Crystl32.OCX). That also explains A2 (the .NET master prints fail, the OCX bill prints work).

### Output

- Script `docs/tools/rpt_formats.ps1` (report folder as a parameter; relaunches itself in 32-bit PowerShell), list `docs/tools/rpt_formats_lite.txt` (the files a Lite menu prints), output `extraction_output/rpt_formats.json`.
- **112 report files, 3,832 field objects** (2,343 with a number format, 87 dates, 1,397 strings, 5 pictures). `MainAcSumm.rpt` is not in `unified/reports` (listed as missing).
- Machine default (used only where `useSystemDefaults` is true): culture en-IN, 2 decimals, `.` decimal, `,` grouping with sizes 3,2, negative `-n`, short date `dd/MM/yyyy`.

#### How the format ids were named

`PEGetObjectFormat` takes a number, not a name, and the CR 8.5 header (`crpe.h`) is not on the machine. Names were fixed like this:

- **Common**: matched against `extraction_output/rpt_xml` (made with the .NET engine elsewhere) on 3,708 objects: id 1 = visible (exactly the opposite of `EnableSuppress` in every one), id 2 = horizontal alignment (exact match, 4 values), id 6 = can grow (exact). Id 52 holds only a formula; it is the suppress formula (SaleReport Tag No: `{SL_DETL.TAG_NO}='N'`, the U394 rule). 3,702 of 3,708 data sources are the same as in `rpt_xml`.
- **Number** (ids 18-30, 63-65, only on number fields): decimal places / rounding confirmed by the rounding enum (0 ↔ RoundToUnit 11, 2 ↔ RoundToHundredth 9, 3 ↔ RoundToThousandth 8, everywhere but 26 fields that have 2 decimals and RoundToUnit), thousand `,` / decimal `.` / currency symbol strings, and the three checks below. Id 65 holds `<Default Format>` or `-`: the CR designer's "Show zero values as"; not yet seen on a print.
- **Inferred, not proved**: id 16 = suppress if duplicated (False on all but 5 pictures), id 17 = use system defaults (True on every string, False on almost every number with its own format). Ids the script did not name are kept under `raw` in each record.
- Value types: CR 8.5 numbering (dates 10, strings 12, page number 6, pictures 15).

### The three-field check (W1 picture [`W1-sr-print-desk.png`](../evidence/round2/W1-sr-print-desk.png), Sales Report)

| Field | Desktop prints | Format in `SaleReport.rpt` | Explained? |
|---|---|---|---|
| Disc (`{@DiscAmt}`, GH2a Field28) | `0`, `777`, `500` | 0 decimals, RoundToUnit, suppress if zero **false** | **Yes**: zero prints `0`, no decimals |
| Tax (`{@TaxAmt}`, GH2a Field10) | blank at zero (W2) | 2 decimals, suppress if zero **true** | **Yes** |
| Stone weight (`{SL_IDTL.IT_GWT}`, Da Field21, x 6186 = Net Wt column) | `0.50`, `0.40` | **2 decimals**, RoundToHundredth, suppress if zero true | **Yes** |

Also explained by the same file: no thousands separators anywhere on the page (`42056.00`; useThousandsSeparator false on every SaleReport number), LbrAmt blank at zero (`SL_DETL.LBR_AMT` suppress if zero true) while L.Rate prints `0.00` (`LBR_RATE` false), grand totals Tax / Bill Tot whole numbers (`#TotTaxAmt`, `#TotBillAmt` 0 decimals). The lab's older `DataCareSetup_extracted/.../SaleReport.rpt` (the file the picture was printed from) has the same formats for all these fields. Approval Rpt and Order Rpt agree with W2's notes too (ItmAmt blank at zero; Lbr / Oth / Net `0.00`).

### Open points for the Mac

- 130 number fields have use-system-defaults true (for example AprPartyWise `ITM_PCS`). If that name is right, Crystal prints them with the Windows number format of the PC (here: 2 decimals and Indian grouping), not with the other values in the record. Not yet checked on a print.
- Id 65 `-` (zero shows as `-`) on 434 fields (AprInOut In/Out Pcs, stock and GST reports): check on a desktop print when the desktop is back.

PR #668 (branch `agent/win-rpt-formats`, commit a71e2ae67): CI all green (G5 harness skipped); merged on 28 Dec.


## Lane W4

## W4: the 130 "use system defaults" number fields on desktop pictures (Mac question #480, PR #668)

28 Dec 2026, Win(2) lane W4. Paper work only: the desktop was not started (licence check, see E6). Sources: `extraction_output/rpt_formats.json` (PR #668, read from the W3 worktree), `extraction_output/rpt_xml/*.xml` (column labels, section suppression), `unified/src/csharp/DataCareNext/RP_ALL.cs` (which button opens which .rpt), and the desktop pictures of the lab (all folders; the ones published in the repository are linked). Nothing in the repo was changed.

### Short answer

- 130 fields have id 17 (W3: "use system defaults") = true. **14 of them are printed on a desktop picture we have; 116 are not** (77 can never print: their section is suppressed or the object is hidden; 39 could print but no picture shows them).
- **Decimals: on all 14 the print follows the field's own decimal places, not the machine's 2.** Five int pcs fields with own 0 decimals print `1`, `2`, `0` (with the machine format they would print `1.00`). Fields with own 2 decimals print 2 decimals.
- **Grouping:** two fields with large values print a comma in groups of three: `1,200.00` (AprBill Oth Amt) and `2,811,383.00` (PurcItem book total). en-IN 3,2 grouping would print `28,11,383.00`. **Exception not explained:** AprInOut and AprPan Oth Amt (`{@TagOth}`, same format values: separator on, `,`) print `1200.00` with **no** comma. The lab install has the same AprInOut.rpt (same md5) and its AprPan.rpt gives the same Field20 format when read with W3's script (CRPE32, copies in the scratch folder, deleted afterwards).
- **Zero:** shown as `0` (0-decimal pcs) or `0.00`. Never blank and never `-` (all 130 have suppress-if-zero false, except SalesRtnA4 Da Field49/50/52, and "show zero as" `<Default Format>`).
- **Negative:** none of the 14 shows a negative value on any picture. Not seen.
- So for these fields, id 17 = true did **not** make Crystal use the Windows number format (2 decimals, 3,2 grouping) on the lab laptop. Either the name of id 17 is wrong, or Crystal 8.5 ignores it here. Decimals and the comma character match the field's own stored values. The only miss is the TagOth comma.
- All 130 have `useThousandsSeparator` = true, `thousandSymbol` `,` and `LeadingMinus` stored. Only 14 of them have been seen in print.

### Seen on a desktop picture (14)

| rpt | field | data source | picture | values printed | what they show |
|---|---|---|---|---|---|
| AprPartyWise | Da Field10 (Pcs), own 0 dec | `{APR_DETL.ITM_PCS}` (int) | [`W1-a-isu-desk.png`](../evidence/round2/W1-a-isu-desk.png), [`W1-a-isu-last-desk.png`](../evidence/round2/W1-a-isu-last-desk.png) (Party Wise Approval Issue) | `1` on every line | 0 decimals (own), not `1.00`; no zero / large / negative |
| AprBill | GH2a Field13 (Oth Amt), own 2 dec | `{APR_DETL.OTH_AMT}` | [`W1-b-7view-desk.png`](../evidence/round2/W1-b-7view-desk.png) (Approval Issue 00007) | `1,200.00`, `0.00`, `0.00` (total row `1200.00` is another field, #RTotal5, separator off) | 2 decimals; **comma grouping**; zero `0.00` |
| AprInOut | Da Field20 (Oth Amt), own 2 dec | `{@TagOth}` = APR_DETL.OTH_AMT on APR ISU | a lab desktop picture (not published); [`Q-appr-approval-inout-viewer-desk.png`](../evidence/finalqa/Q-appr-approval-inout-viewer-desk.png) | `0.00`, `1200.00`, `0.00`, `0.00`; `100.00` | 2 decimals; **no comma at 1200** (stored format says comma); zero `0.00` |
| AprPan | Da Field20 (Oth Amt), own 2 dec | `{@TagOth}` (+ on issue, - on return) | a lab desktop picture (not published) ([`Q-appr-approval-panding-viewer-desk.png`](../evidence/finalqa/Q-appr-approval-panding-viewer-desk.png) is empty) | `1200.00` | 2 decimals; **no comma**; no zero / negative on the page |
| PurcItem | Da Field10 (Pcs), own 0 dec | `{PR_DETL.ITM_PCS}` (int) | [`Q-purch2-item-wise-viewer-desk.png`](../evidence/finalqa/Q-purch2-item-wise-viewer-desk.png) (Item Wise Purchase Report) | `1`, `2` | 0 decimals (own) |
| PurcItem | GF1a Field19 (BillAmt book total), own 2 dec | `Sum({PR_DETL.NET_AMT},{PR_DATA.CO_BOOK})` | same | `2,811,383.00` (Gold Purchase Tax Total) | 2 decimals; comma in **groups of 3**, not en-IN `28,11,383.00` |
| AcPurcRpt | Da Field10 (Pcs), own 0 dec | `{PR_DETL.ITM_PCS}` (int) | [`Q-purch2-party-purc-viewer-desk.png`](../evidence/finalqa/Q-purch2-party-purc-viewer-desk.png) (Party Purchase Report; Party Purc = `btnAcPurc_Click` → AcPurcRpt.RPT, RP_ALL.cs:11204-11213) | `1` | 0 decimals (own) |
| CounterSale | Da Field17 (Pcs), own 0 dec | `{MAIN_STOCK.ITM_PCS}` (int) | [`Q-salesrpt-counter-sales-viewer-desk.png`](../evidence/finalqa/Q-salesrpt-counter-sales-viewer-desk.png) (Counter Wise Sales Report, RP_ALL.cs:11658-11667) | `1` on 9 lines | 0 decimals (own) |
| SaleRtnReport | GH3a Field15 (Pcs), own 2 dec | `{SL_DETL_RTN.ITM_PCS}` | [`Q-salesrpt-sales-report-yes-viewer-desk.png`](../evidence/finalqa/Q-salesrpt-sales-report-yes-viewer-desk.png) (Sales Return Report) | `1.00` on 7 lines | 2 decimals (own = machine, so it does not tell them apart) |
| SalesRtnA4Gst | GH2a Field8 (SNo), own 2 dec | `{SL_DETL_RTN.SR_NO}` | [`P6-r-view-desk.png`](../evidence/practical/P6-r-view-desk.png) (Credit Note CR-00009), [`F3-p6-b-view-desk.png`](../evidence/final/F3-p6-b-view-desk.png) (CR-00012) | `1.00` | 2 decimals (own = machine) |
| SalesRtnA4Gst | GH2a Field9 (Pcs), own 2 dec | `{SL_DETL_RTN.ITM_PCS}` | same two | `1.00` | 2 decimals (own = machine) |
| WhSalesBill | GH3a Field9 (Pcs.), own 0 dec | `{RATE_CUT_ISU_REC.ITM_PCS}` | [`P5-w1-view-desk.png`](../evidence/practical/P5-w1-view-desk.png) (Wh Sales 00006); [`P5-w2-view-desk.png`](../evidence/practical/P5-w2-view-desk.png) (00007, received line) | `2`, `1`; `0` | 0 decimals (own); **zero prints `0`** |
| WhSalesBill | GH3a Field13 (West), own 2 dec | `{RATE_CUT_ISU_REC.ITM_WEST_PRC}` | same | `1.00`, `1.00`; `0.00` | 2 decimals; zero `0.00` |
| WhSalesBill | GF2a Field65 (Gr Wt sub-total), own 2 dec | `Sum({RATE_CUT_ISU_REC.ITM_GWT},{RATE_CUT_ISU_REC.ENTRY_TYPE})` | same | `28.20`; `5.00` | 2 decimals (weights elsewhere 3); no zero / large |

Report → picture matches: by the title printed on the picture and the RptTitel the source sets (RP_ALL.cs), and by the column labels and positions in `rpt_xml` (the object's Left/Width under the column heading). AprBill / WhSalesBill / Credit Note pictures as named in W2b, F3, P5 and P6.

### Pictures exist, but the field does not print (the Mac's examples ItemStkRpt, OrdAdvAdj)

| rpt | 130-fields in it | picture | what is printed in those columns instead |
|---|---|---|---|
| ItemStkRpt | Da Field6/7/8/10/11, Db Field42/51 (section **suppressed**: Detail Section7, Section14) | [`W1-stk-print-desk.png`](../evidence/round2/W1-stk-print-desk.png) (also a lab desktop picture (not published), [`P7-stk-print-desk.png`](../evidence/practical/P7-stk-print-desk.png), [`F3-p7-stk-print-desk.png`](../evidence/final/F3-p7-stk-print-desk.png)) | item lines are GF3a sums (own 0 / 3 decimals, separator off, zero `-`): `4  18.500`, `-  -`, `-1  -5.000`, totals `0  0.000` (GF2a, `<Default Format>`) |
| OrdAdvAdj | Da Field12/13/14 (Detail Section5 **suppressed**) | [`Q-order-order-adjust-viewer-desk.png`](../evidence/finalqa/Q-order-order-adjust-viewer-desk.png) (also C7, a lab desktop picture (not published)) | order lines are GH1a sums Field15/16/17 (2 decimals, separator off): `5000.00  5000.00  0.00`; TOTAL RFa `15000.00  10000.00  5000.00` |

So for ItemStkRpt and OrdAdvAdj the 130-fields never reach the page. Their system-default flag does not change the print.

### Not seen on any picture (116)

#### A. Printable (section and object shown) but no desktop picture: 39

Bill views that failed on the lab laptop (0x800A5023 / 0x800A5036: [`P2-prt-view-desk.png`](../evidence/practical/P2-prt-view-desk.png) Purchase Return, a lab desktop picture (not published) / D4 Purchase, [`P4-so-view-desk.png`](../evidence/practical/P4-so-view-desk.png) and a lab desktop picture (not published) Sales Order, [`F2-p3-b1-view-desk.png`](../evidence/final/F2-p3-b1-view-desk.png) / [`P6-a3-view-desk.png`](../evidence/practical/P6-a3-view-desk.png) Sales) give no print for PrRtnBill, PurcBillA4, OrderBill / OrdVchImg, SalesBillHz / SalesBillVr. SalesQuotation's rpt_xml is cut short (parse error at line 2908), so its section state is not known; it is listed here.

| rpt | area | object | data source | own dec |
|---|---|---|---|---|
| AcPurcSummRpt | Da | Field10 | `{PR_DETL.ITM_PCS}` | 0 |
| AcPurcWhRpt | Da | Field10 | `{MAIN_STOCK.ITM_PCS}` | 0 |
| AcSaleWhRpt | Da | Field10 | `{MAIN_STOCK.ITM_PCS}` | 0 |
| BalanceHz | RFa | Field7 | `{@2Amt}` | 2 |
| ItemInOut | Da | Field17 | `{MAIN_STOCK.ITM_PCS}` | 0 |
| ItemInOutSumm | Da | Field17 | `{MAIN_STOCK.ITM_PCS}` | 0 |
| ItemLedger | GH1b | Field29 | `{@ResetGrWt}` | 2 |
| LedrInOut | Da | Field12 | `{@CrAmt}` | 2 |
| LedrInOutWh | Da | Field12 | `{@CrAmt}` | 2 |
| OrderBill | GH2a | Field12 | `{SL_ORD_DETL.LBR_RATE}` | 2 |
| OrderBill | GH2a | Field13 | `{SL_ORD_DETL.OTH_AMT}` | 2 |
| OrdVchImg | GH2a | Field12 | `{SL_ORD_DETL.LBR_RATE}` | 2 |
| OrdVchImg | GH2a | Field13 | `{SL_ORD_DETL.OTH_AMT}` | 2 |
| PrRtnBill | Da | Field8 | `{PR_DETL.SR_NO}` | 0 |
| PrRtnBill | Da | Field12 | `{PR_DETL.ITM_TOUCH}` | 2 |
| PrRtnBill | Da | Field13 | `{PR_DETL.ITM_WEST_PRC}` | 2 |
| PrRtnBill | Da | Field15 | `{PR_DETL.ITM_RATE}` | 2 |
| PrRtnBill | Da | Field16 | `{PR_DETL.NET_AMT}` | 2 |
| PurcBillA4 | Da | Field8 | `{PR_DETL.SR_NO}` | 0 |
| PurcBillA4 | Da | Field12 | `{PR_DETL.ITM_TOUCH}` | 2 |
| PurcBillA4 | Da | Field13 | `{PR_DETL.ITM_WEST_PRC}` | 2 |
| PurcBillA4 | Da | Field15 | `{PR_DETL.ITM_RATE}` | 2 |
| PurcBillA4 | Da | Field16 | `{PR_DETL.NET_AMT}` | 2 |
| RojMelCash | GH1a | Field9 | `{@OpenCashAmt}` | 2 |
| SalesBillHz | GH2a | Field12 | `{SL_DETL.LBR_RATE}` | 2 |
| SalesBillHz | GH2a | Field13 | `{SL_DETL.OTH_AMT}` | 2 |
| SalesBillVr | PHa | Field7 | `{@OpAmt}` | 2 |
| SalesBillVr | GF1p | Field54 | `{@ClAmt}` | 2 |
| SalesQuotation | PFb | Field75 | `{SL_DATA.CR_DAYS}` | 0 |
| SalesRtnA4 | GH3a | Field9 | `{RATE_CUT_ISU_REC.ITM_PCS}` | 0 |
| SalesRtnA4 | GH3a | Field12 | `{RATE_CUT_ISU_REC.LBR_RATE}` | 2 |
| SalesRtnA4 | Da | Field49 | `{LBR_ISU_IDTL.IT_PCS}` | 0 |
| SalesRtnA4 | Da | Field50 | `{LBR_ISU_IDTL.IT_GWT}` | 2 |
| SalesRtnA4 | Da | Field52 | `{LBR_ISU_IDTL.IT_AMT}` | 2 |
| SalesRtnA4 | PFg | Field54 | `{@ClAmt}` | 2 |
| WhSalesIsuRec | Da | Field9 | `{RATE_CUT_ISU_REC.ITM_PCS}` | 0 |
| WhSalesIsuRec | Da | Field13 | `{RATE_CUT_ISU_REC.ITM_WEST_PRC}` | 2 |
| WhSalesRtnBill | GH3a | Field9 | `{RATE_CUT_ISU_REC.ITM_PCS}` | 0 |
| WhSalesRtnBill | GH3a | Field13 | `{RATE_CUT_ISU_REC.ITM_WEST_PRC}` | 2 |

#### B. Never printed (section suppressed or object hidden in the rpt): 77

| rpt | area | object | data source | own dec | why |
|---|---|---|---|---|---|
| AcFineGold | GF1a | Field29 | `Sum ({@DrGold}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcFineGold | GF1a | Field30 | `Sum ({@CrGold}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcFineSilver | GF1a | Field29 | `Sum ({@DrGold}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcFineSilver | GF1a | Field30 | `Sum ({@CrGold}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcLedger | GH1a | Field24 | `{@ReSetAcBal}` | 2 | object hidden |
| AcLedgerSelected | GH2a | Field24 | `{@ReSetAcBal}` | 2 | object hidden |
| AcPurcRpt | Db | Field47 | `{@Pcs}` | 2 | section suppressed |
| AcPurcRpt | Db | Field48 | `{@Grwt}` | 2 | section suppressed |
| AcPurcRpt | Db | Field49 | `{@NetWt}` | 2 | section suppressed |
| AcPurcRpt | Db | Field50 | `{@Finewt}` | 2 | section suppressed |
| AcPurcRpt | Db | Field51 | `{@OtherTot}` | 2 | section suppressed |
| AcPurcRpt | Db | Field52 | `{@NetAmt}` | 2 | section suppressed |
| AcPurcSummRpt | Db | Field47 | `{@Pcs}` | 2 | section suppressed |
| AcPurcSummRpt | Db | Field48 | `{@Grwt}` | 2 | section suppressed |
| AcPurcSummRpt | Db | Field49 | `{@NetWt}` | 2 | section suppressed |
| AcPurcSummRpt | Db | Field50 | `{@Finewt}` | 2 | section suppressed |
| AcPurcSummRpt | Db | Field51 | `{@OtherTot}` | 2 | section suppressed |
| AcPurcSummRpt | Db | Field52 | `{@NetAmt}` | 2 | section suppressed |
| AcPurcWhRpt | Db | Field47 | `{@Pcs}` | 2 | section suppressed |
| AcPurcWhRpt | Db | Field48 | `{@Grwt}` | 2 | section suppressed |
| AcPurcWhRpt | Db | Field49 | `{@NetWt}` | 2 | section suppressed |
| AcPurcWhRpt | Db | Field50 | `{@Finewt}` | 2 | section suppressed |
| AcPurcWhRpt | Db | Field51 | `{@OtherTot}` | 2 | section suppressed |
| AcPurcWhRpt | Db | Field52 | `{@NetAmt}` | 2 | section suppressed |
| AcSaleWhRpt | Db | Field47 | `{@Pcs}` | 2 | section suppressed |
| AcSaleWhRpt | Db | Field48 | `{@Grwt}` | 2 | section suppressed |
| AcSaleWhRpt | Db | Field49 | `{@NetWt}` | 2 | section suppressed |
| AcSaleWhRpt | Db | Field50 | `{@Finewt}` | 2 | section suppressed |
| AcSaleWhRpt | Db | Field51 | `{@OtherTot}` | 2 | section suppressed |
| AcSaleWhRpt | Db | Field52 | `{@NetAmt}` | 2 | section suppressed |
| AcSumm | GF1a | Field27 | `Sum ({@DrRs}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcSumm | GF1a | Field28 | `Sum ({@CrRs}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcSumm | GF1a | Field29 | `Sum ({@DrGold}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcSumm | GF1a | Field30 | `Sum ({@CrGold}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcSumm | GF1a | Field31 | `Sum ({@DrSl}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcSumm | GF1a | Field32 | `Sum ({@CrSl}, {AC_GROUP.AC_GR})` | 2 | section suppressed |
| AcWithWtGold | GH1a | Field24 | `{@ReSetAcBal}` | 2 | object hidden |
| AcWithWtSumm | GH1a | Field24 | `{@ReSetAcBal}` | 2 | object hidden |
| BalanceHz | GH2a | Field13 | `{@RunTotal}` | 2 | section suppressed, object hidden |
| BalanceHz | RFa | Field6 | `{@1Amt}` | 2 | section suppressed |
| GroupStkRpt | Da | Field6 | `{@InQty}` | 2 | section suppressed |
| GroupStkRpt | Da | Field7 | `{@InNet}` | 2 | section suppressed |
| GroupStkRpt | Da | Field8 | `{@OutQty}` | 2 | section suppressed |
| GroupStkRpt | Da | Field10 | `{@ClQty}` | 2 | section suppressed |
| GroupStkRpt | Da | Field11 | `{@ClNet}` | 2 | section suppressed |
| GroupStkRpt | Db | Field42 | `{@PcsOpAmt}` | 2 | section suppressed |
| ItemLedger | GH1a | Field24 | `{@ReSetAcBal}` | 2 | object hidden |
| ItemLedger | Da | Field11 | `{@OpDrItm}` | 2 | object hidden |
| ItemLedger | Da | Field17 | `{@OpCrItm}` | 2 | object hidden |
| ItemStkRpt | Da | Field6 | `{@InQty}` | 2 | section suppressed |
| ItemStkRpt | Da | Field7 | `{@InNet}` | 2 | section suppressed |
| ItemStkRpt | Da | Field8 | `{@OutQty}` | 2 | section suppressed |
| ItemStkRpt | Da | Field10 | `{@ClQty}` | 2 | section suppressed |
| ItemStkRpt | Da | Field11 | `{@ClNet}` | 2 | section suppressed |
| ItemStkRpt | Db | Field42 | `{@PcsOpAmt}` | 2 | section suppressed |
| ItemStkRpt | Db | Field51 | `{@PcsClAmt}` | 2 | section suppressed |
| LedrInOut | Da | Field13 | `{@DrAmt}` | 2 | section suppressed |
| LedrInOutWh | Da | Field13 | `{@DrAmt}` | 2 | section suppressed |
| OrdAdvAdj | Da | Field12 | `{@OrdAmt}` | 2 | section suppressed |
| OrdAdvAdj | Da | Field13 | `{@OrdAdjAmt}` | 2 | section suppressed |
| OrdAdvAdj | Da | Field14 | `{@BalAmt}` | 2 | section suppressed |
| ProfitLossHz | GH2a | Field8 | `{@ResetDrNew}` | 2 | object hidden |
| ProfitLossHz | GH2a | Field9 | `{@RestetcrNew}` | 2 | object hidden |
| ProfitLossHz | GH4a | Field17 | `Sum ({@Amount}, {LEDR_AC_DATA.AC_CODE})` | 2 | object hidden |
| ProfitLossHz | GH4a | Field19 | `{@TradingDr}` | 2 | object hidden |
| ProfitLossHz | GH4a | Field20 | `{@TaradingCr}` | 2 | object hidden |
| ProfitLossHz | Da | Field24 | `{@Credite}` | 2 | section suppressed, object hidden |
| ProfitLossHz | Da | Field25 | `{@debit}` | 2 | section suppressed, object hidden |
| ProfitLossHz | Da | Field26 | `{@Amount}` | 2 | section suppressed, object hidden |
| TaxInOutRpt | Db | Field19 | `{@SaleVatAmt}` | 2 | section suppressed |
| TaxInOutRpt | Db | Field20 | `{@PurchaseVatAmt}` | 2 | section suppressed |
| TRialBalHz | GH2a | Field11 | `{@RunTotal}` | 2 | section suppressed, object hidden |
| WhSalesBillSumm | Da | Field9 | `{RATE_CUT_ISU_REC.ITM_PCS}` | 0 | section suppressed |
| WhSalesBillSumm | Da | Field13 | `{RATE_CUT_ISU_REC.ITM_WEST_PRC}` | 2 | section suppressed |
| WhSalesEmp | Da | Field9 | `{RATE_CUT_ISU_REC.ITM_PCS}` | 0 | section suppressed |
| WhSalesSumm | Da | Field9 | `{RATE_CUT_ISU_REC.ITM_PCS}` | 0 | section suppressed |
| WhSalesSumm | Da | Field13 | `{RATE_CUT_ISU_REC.ITM_WEST_PRC}` | 2 | section suppressed |

### Open points

- AprInOut / AprPan `{@TagOth}` prints `1200.00` (no comma), while AprBill `OTH_AMT` with the same stored values prints `1,200.00`. Not explained by the stored format or the machine format. To check on a print when the desktop is back: an AprInOut line with Oth Amt ≥ 1,000, and a negative TagOth (AprPan approval-return line).
- No negative value of any of the 130 is on a picture. Candidates when the desktop is back: AprPan TagOth on a return, WhSalesBill West% / Gr Wt on a return.
- No value ≥ 1,00,000 on a 130-field except PurcItem's book total (`2,811,383.00`, groups of 3). One more large value on another field (for example AprBill Oth Amt or WhSalesBill Gr Wt sum) would confirm the 3-digit grouping.
- Id 17 should not be called "use system defaults" in the web specs without a print that shows it. On the 14 fields seen, the field's own decimals win.
